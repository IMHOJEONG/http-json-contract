import { getAssertionDetails } from "http-json-contract";
import type { ContractAssertionFailure, ContractReport, JsonContractScenarioFailure } from "http-json-contract";

const reasons = {
  CHECK_RETURNED_FALSE: "Contract check returned false",
  INVALID_CONTRACT_CONFIGURATION: "Contract configuration is invalid",
  INVALID_REQUEST: "HTTP request configuration is invalid",
  REQUEST_FAILED: "HTTP request failed",
  TIMEOUT: "HTTP request or response processing timed out",
  UNEXPECTED_STATUS: "HTTP status did not match",
  UNEXPECTED_CONTENT_TYPE: "Response media type did not match",
  UNEXPECTED_RESPONSE_BODY: "Expected an empty response body",
  RESPONSE_TOO_LARGE: "Response exceeded the body size limit",
  RESPONSE_BODY_ERROR: "Response body could not be read",
  PARSER_ERROR: "Consumer rejected the response body",
  MISSING_RESPONSE_HEADER: "Required response header was missing",
  UNEXPECTED_RESPONSE_HEADER: "Response header did not match",
  RESPONSE_ASSERTION_FAILED: "Consumer behavior assertion failed",
  UNKNOWN_ERROR: "Contract check failed",
} satisfies Record<JsonContractScenarioFailure["code"], string>;

function tableCell(value: string) {
  return value.replace(/[\r\n]+/g, " ").replace(
    /[&<>|\\`\[\]*_~]/g,
    (character) => `&#${character.charCodeAt(0)};`,
  );
}

function describeAssertion({ assertionName, diagnostic }: ContractAssertionFailure) {
  const fields = [];
  if (assertionName) fields.push(tableCell(assertionName));
  if (diagnostic) {
    if (diagnostic.path) fields.push(tableCell(diagnostic.path));
    fields.push(`expected ${diagnostic.expected}, received ${diagnostic.actual}`);
  }
  return fields.join(" · ") || "Unnamed check";
}

function describeFailure(failure: JsonContractScenarioFailure) {
  let reason = reasons[failure.code];
  if (failure.code === "PARSER_ERROR" && failure.phase === "json") {
    reason = "Response body was not valid JSON";
  } else if (failure.code === "PARSER_ERROR" && failure.phase === "schema") {
    reason = "Response body failed schema validation";
  }
  if ("phase" in failure && failure.phase === "assertion") {
    const details = getAssertionDetails(failure);
    if (failure.code === "TIMEOUT") reason = "Consumer response assertion timed out";
    if (failure.code === "REQUEST_FAILED") reason = "Consumer response assertion was cancelled";
    if (failure.code !== "RESPONSE_ASSERTION_FAILED" || !details.assertionFailures) {
      if (failure.assertionName || details.diagnostic) reason += " · " + describeAssertion(details);
    }
    if (details.assertionFailures) {
      if (failure.code !== "RESPONSE_ASSERTION_FAILED") reason += " · Earlier failures";
      reason += " · " + details.assertionFailures.map(describeAssertion).join("<br>");
    }
  }
  if (failure.code === "UNEXPECTED_STATUS") {
    reason += ` (expected HTTP ${failure.expectedStatus}, received ${failure.status ?? "none"})`;
  } else if ("status" in failure && failure.status !== undefined) {
    reason += ` (HTTP ${failure.status})`;
  }
  return `${reason} (\`${failure.code}\`)`;
}

export function formatDeploymentSummary(report: ContractReport, requireRollback: boolean) {
  const { passed, failed, skipped } = report.summary;
  const policyName = requireRollback ? "Server-first deployment with server-only rollback" : "Server-first deployment";
  const lines = [
    "",
    "### Rust × TypeScript deployment contract",
    "",
    `**${policyName}** · ${report.ok ? "Passed" : "Failed"}`,
    "",
    `${passed} passed · ${failed} failed · ${skipped} not run`,
    "",
  ];

  const issues = report.pairs.filter((pair) => pair.kind !== "passed");
  if (issues.length === 0) return lines.join("\n") + "\n";

  lines.push(
    "| Rust server | TypeScript app | Policy | Failed step | Reason |",
    "| --- | --- | --- | --- | --- |",
  );
  for (const pair of issues) {
    const step = pair.kind === "failed" ? pair.steps?.find(({ status }) => status === "failed") : undefined;
    const stage = step ? tableCell(step.name) : "—";
    const reason = pair.kind === "failed" ? describeFailure(pair.failure)
      : pair.kind === "missing" ? "Combination was not run" : "Combination has duplicate results";
    lines.push(`| ${tableCell(pair.server)} | ${tableCell(pair.consumer)} | ${pair.required ? "Required" : "Optional"} | ${stage} | ${reason} |`);
  }
  return lines.join("\n") + "\n\n";
}
