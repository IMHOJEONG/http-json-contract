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
  const names = new Set();
  for (const scenario of scenarios) {
    if (typeof scenario?.name !== "string" || !scenario.name.trim() || /[\x00-\x1f\x7f]/.test(scenario.name) ||
        names.has(scenario.name)) return invalid("INVALID_SCENARIO_NAME");
    names.add(scenario.name);
  }
  if (command === "list") return { version: 1, ok: true, names: [...names] };
  if (name !== undefined && !names.has(name)) return invalid("UNKNOWN_SCENARIO");
  const selected = scenarios.filter(item => name === undefined || item.name === name);
  if (command === "watch" && selected.some(item => !["GET", "HEAD"].includes((item.request?.method ?? "GET").toUpperCase()))) {
    return invalid("WATCH_REQUIRES_READ_ONLY_REQUESTS");
  }
  const results = [];
  for (const scenario of selected) {
    const { name, report } = scenario;
    try {
      await runContractScenario(scenario);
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
  return { version: 1, ok: summary.passed === results.length, summary, results };
}

parentPort.postMessage(await execute(workerData));
