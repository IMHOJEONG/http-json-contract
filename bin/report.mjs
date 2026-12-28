import { readFileSync, appendFileSync } from "node:fs";

// A malformed selector must never turn a replay into a full run.
export function failedNames(path) {
  const report = JSON.parse(readFileSync(path, "utf8"));
  if (report?.version !== 1 || report.ok !== false || !Array.isArray(report.results)) throw new Error();
  const seen = new Set();
  const failed = [];
  const counts = { passed: 0, failed: 0, waiting: 0 };
  for (const { name, status, failure, phase } of report.results) {
    if (typeof name !== "string" || !name.trim() || seen.has(name) ||
        !["passed", "failed", "waiting"].includes(status)) throw new Error();
    if (status === "passed" ? failure !== undefined || phase !== undefined :
        typeof failure?.code !== "string" || !failure.code || typeof phase !== "string" || !phase) throw new Error();
    seen.add(name);
    counts[status]++;
    if (status === "failed") failed.push(name);
  }
  if (!failed.length || Object.keys(counts).some(key => report.summary?.[key] !== counts[key])) throw new Error();
  return failed;
}

export function replay(settings, name) {
  const quote = value => "'" + (settings.shell === "powershell"
    ? value.replace(/['\u2018-\u201b]/g, char => char + char)
    : value.replaceAll("'", "'\\''")) + "'";
  if (/[\x00-\x1f\x7f\u2028\u2029]/.test(settings.source + name)) return;
  const file = settings.source === "contract.mjs" ? "" : " --file=" + quote(settings.source);
  return "npx http-json-contract run" + file + " --name=" + quote(name);
}

function cell(value) {
  // Only render labels, stages and codes. Escape Markdown and HTML metacharacters.
  return value.replace(/[^\p{L}\p{N} _-]/gu, char => "&#" + char.codePointAt(0) + ";");
}

export function githubSummary(report) {
  const path = process.env.GITHUB_STEP_SUMMARY;
  const lines = ["## HTTP JSON contracts", ""];
  if (report.error) lines.push(cell(report.error));
  else {
    lines.push("| Contract | Status | Phase | Cause |", "| --- | --- | --- | --- |");
    for (const { name, status, phase, failure } of report.results) {
      lines.push("| " + [name, status, phase ?? "-", failure?.code ?? "-"].map(cell).join(" | ") + " |");
    }
  }
  appendFileSync(path, lines.join("\n") + "\n\n", "utf8");
}
