import { parentPort, workerData } from "node:worker_threads";
import { pathToFileURL } from "node:url";
import { formatScenarioFailure, runContractScenario } from "../dist/index.js";

function failurePhase(failure) {
  if (failure.phase) return failure.phase;
  if ("headerName" in failure) return "headers";
  if (failure.code === "UNEXPECTED_STATUS") return "status";
  if (failure.code === "UNEXPECTED_CONTENT_TYPE") return "content-type";
  if (failure.code === "PARSER_ERROR") return "parser";
  return failure.status === undefined ? "request" : "body";
}

async function execute({ command, name, file }) {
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
  if (name !== undefined && !entries.has(name)) return invalid("UNKNOWN_SCENARIO");

  // Validate the entire selection before the first request. Never re-read a shared
  // request's method after a parser or an earlier check has had a chance to edit it.
  const selected = [];
  for (const [label, input] of entries) {
    if (name !== undefined && name !== label) continue;
    const { client, body, parse, expectedResponseHeaders, report, assertResponse, assertionTimeoutMs, assertionMode } = input;
    let { request } = input;
    if (command === "watch" && request && typeof request === "object") {
      const { method = "GET", path, headers, json, expectedStatus, signal } = request;
      if (typeof method !== "string" || !["GET", "HEAD"].includes(method.toUpperCase())) {
        return invalid("WATCH_REQUIRES_READ_ONLY_REQUESTS");
      }
      request = Object.freeze({ method, path, headers, json, expectedStatus, signal });
    }
    selected.push({ name: label, client, body, parse, request, expectedResponseHeaders, report,
      assertResponse, assertionTimeoutMs, assertionMode });
  }
  if (!selected.length || (name !== undefined && selected.length !== 1)) return invalid("INVALID_SCENARIOS");
  executing = true;
  const results = [];
  for (const scenario of selected) {
    const { name, report } = scenario;
    try {
      if (scenario.assertResponse !== undefined && scenario.assertionTimeoutMs === undefined) {
        scenario.assertionTimeoutMs = 5000;
      }
      await runContractScenario(scenario, { assertionMode: scenario.assertionMode });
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
      results.push({ name, status: waiting ? "waiting" : "failed", phase: failurePhase(failure), failure });
    }
  }
  const summary = { passed: 0, failed: 0, waiting: 0 };
  for (const { status } of results) summary[status]++;
  return { version: 1, ok: results.length > 0 && summary.passed === results.length, summary, results };
}

// A pending Promise without active handles can let Node exit before a report exists.
// Do not confuse that with a broken configuration import or print Node's TLA warning.
let executing = false;
function incomplete() {
  process.off("beforeExit", incomplete);
  parentPort.postMessage({ version: 1, ok: false, error: executing ? "EXECUTION_INCOMPLETE" : "CONFIG_LOAD_FAILED" });
}
process.once("beforeExit", incomplete);
execute(workerData).then((report) => {
  process.off("beforeExit", incomplete);
  parentPort.postMessage(report);
}, incomplete);
