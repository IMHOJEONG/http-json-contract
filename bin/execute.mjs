import { setImmediate } from "node:timers/promises";
import { parentPort, workerData } from "node:worker_threads";
import { pathToFileURL } from "node:url";
import { getContractIssues, validateContractScenario, formatScenarioFailure, runContractScenarioWithOptions } from "../dist/index.js";

function failurePhase(failure) {
  if (failure.phase) return failure.phase;
  if ("headerName" in failure) return "headers";
  if (failure.code === "UNEXPECTED_STATUS") return "status";
  if (failure.code === "UNEXPECTED_CONTENT_TYPE") return "content-type";
  if (failure.code === "PARSER_ERROR") return "parser";
  return failure.status === undefined ? "request" : "body";
}

// Take the JSON wire snapshot once, including user-defined toJSON methods.
// Keep serialization errors in the client INVALID_REQUEST path, not CONFIG_LOAD_FAILED.
function snapshotBody(value) {
  if (value === undefined) return;
  try {
    const serialized = JSON.stringify(value);
    if (serialized !== undefined) {
      // Keep an explicitly supplied JSON.rawJSON integer lossless on supporting engines.
      return JSON.parse(serialized, (_key, item, context) =>
        typeof item === "number" && JSON.rawJSON && context?.source && JSON.stringify(item) !== context.source
          ? JSON.rawJSON(context.source) : item);
    }
  } catch { /* invalid or circular JSON */ }
  return { toJSON() { throw new TypeError("Invalid JSON request"); } };
}

function snapshotHeaders(value) {
  if (value === undefined) return;
  try { return new Headers(value); }
  catch { return { [Symbol.iterator]() { throw new TypeError("Invalid request headers"); } }; }
}

// Copy declarative settings before any scenario runs. Functions and AbortSignals
// retain their identity. Callback closures still belong to the caller.
function snapshot(input, name) {
  const { client, body, parse, request, expectedResponseHeaders, report, assertResponse,
    assertionTimeoutMs, assertionMode } = input;
  const expected = expectedResponseHeaders;
  const allowed = report?.allowedFieldPaths;
  return {
    name, client, body, parse, assertionTimeoutMs, assertionMode,
    request: request && typeof request === "object" ? {
      path: request.path, method: request.method, expectedStatus: request.expectedStatus,
      signal: request.signal, headers: snapshotHeaders(request.headers), json: snapshotBody(request.json),
    } : request,
    expectedResponseHeaders: expected && typeof expected === "object" &&
      !Array.isArray(expected) && !(expected instanceof Headers) ? { ...expected } : expected,
    report: report && {
      pathTemplate: report.pathTemplate, includeFieldPaths: report.includeFieldPaths,
      allowedFieldPaths: Array.isArray(allowed) ? [...allowed] : allowed,
    },
    assertResponse: Array.isArray(assertResponse)
      ? Array.from(assertResponse, item => ({ name: item?.name, check: item?.check }))
      : assertResponse,
  };
}

function observe(scenario, select, record) {
  if (scenario.body !== "json" || typeof scenario.parse !== "function" || typeof select !== "function") return false;
  const parse = scenario.parse;
  scenario.parse = async (raw) => {
    const data = await parse(raw);
    const value = select(data);
    if (typeof value?.then === "function") {
      void Promise.resolve(value).catch(() => {});
      throw new TypeError("Expected a synchronous watchValue");
    }
    record(typeof value === "boolean" ? value : value === null ? "null" : Array.isArray(value) ? "array" : typeof value);
    return data;
  };
  return true;
}

async function execute({ command, name, file, failed, validate: dryRun, failFast, compare, format }) {
  const { default: scenarios } = await import(pathToFileURL(file).href);
  const invalid = (error) => ({ version: 1, ok: false, error });
  if (!Array.isArray(scenarios) || !scenarios.length) return invalid("INVALID_SCENARIOS");
  // Read each name once, including when a project supplies getters.
  const entries = new Map();
  for (const scenario of scenarios) {
    const label = scenario?.name;
    if (typeof label !== "string" || !label.trim() || /[\x00-\x1f\x7f]/.test(label) ||
        entries.has(label)) return invalid("INVALID_SCENARIO_NAME");
    entries.set(label, scenario);
  }
  if (!entries.size) return invalid("INVALID_SCENARIOS");
  if (command === "list") return { version: 1, ok: true, names: [...entries.keys()] };
  const names = name === undefined ? failed : [name];
  if (names?.some(label => !entries.has(label))) return invalid("UNKNOWN_SCENARIO");
  const selection = names && new Set(names);
  let observation;

  // Validate the entire selection before the first request. Never re-read a shared
  // request's method after a parser or an earlier check has had a chance to edit it.
  const selected = [];
  for (const [label, input] of entries) {
    if (selection && !selection.has(label)) continue;
    const scenario = snapshot(input, label);
    const { request } = scenario;
    if (command === "watch" && request && typeof request === "object") {
      const { method = "GET" } = request;
      if (typeof method !== "string" || !["GET", "HEAD"].includes(method.toUpperCase())) {
        return invalid("WATCH_REQUIRES_READ_ONLY_REQUESTS");
      }
      request.method = method;
      Object.freeze(request);
    }
    if (compare && !observe(scenario, input.watchValue, value => { observation = value; })) {
      return invalid("INVALID_WATCH_VALUE");
    }
    if (dryRun) {
      try { validateContractScenario(scenario, { assertionMode: scenario.assertionMode }); }
      catch { return invalid("INVALID_SCENARIO"); }
    }
    selected.push(scenario);
  }
  if (!selected.length || (name !== undefined && selected.length !== 1)) return invalid("INVALID_SCENARIOS");
  if (dryRun) return { version: 1, ok: true, names: selected.map(item => item.name) };
  executing = true;
  parentPort.postMessage({ type: "executing" });
  const results = [];
  for (const scenario of selected) {
    const { name, report } = scenario;
    try {
      if (scenario.assertResponse !== undefined && scenario.assertionTimeoutMs === undefined) {
        scenario.assertionTimeoutMs = 5000;
      }
      await runContractScenarioWithOptions(scenario, { assertionMode: scenario.assertionMode });
      results.push({ name, status: "passed" });
    } catch (error) {
      const failure = formatScenarioFailure(name, error, {
        pathTemplate: report?.pathTemplate ?? "[redacted]",
        includeFieldPaths: report?.includeFieldPaths ?? !!report?.allowedFieldPaths,
        allowedFieldPaths: report?.allowedFieldPaths,
      });
      delete failure.origin;
      const waiting = command === "watch" && failure.code === "REQUEST_FAILED" &&
        failure.status === undefined && !failure.aborted;
      const issues = getContractIssues(failure);
      results.push({ name, status: waiting ? "waiting" : "failed", phase: failurePhase(failure), failure,
        ...(format === "text" && issues.length ? { issues } : {}) });
    }
    // Node emits unhandledRejection after microtasks. Check before reporting
    // success or starting another scenario, without echoing a rejection reason.
    await setImmediate();
    if (unhandled) return invalid("UNHANDLED_REJECTION");
    if (failFast && results.at(-1).status === "failed") break;
  }
  const summary = { passed: 0, failed: 0, waiting: 0 };
  for (const { status } of results) summary[status]++;
  return { version: 1, ok: results.length > 0 && summary.passed === results.length, summary, results, ...(compare ? { observation } : {}) };
}

// A pending Promise without active handles can let Node exit before a report exists.
// Do not confuse that with a broken configuration import or print Node's TLA warning.
let executing = false;
let unhandled = false;
process.on("unhandledRejection", () => { unhandled = true; });
function incomplete() {
  process.off("beforeExit", incomplete);
  parentPort.postMessage({ version: 1, ok: false, error: executing ? "EXECUTION_INCOMPLETE" : "CONFIG_LOAD_FAILED" });
}
process.once("beforeExit", incomplete);
execute(workerData).then((report) => {
  process.off("beforeExit", incomplete);
  parentPort.postMessage(report);
}, incomplete);
