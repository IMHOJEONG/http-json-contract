import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runConsumerExample } from "./run-consumer-example.ts";

test("keeps response values and opted-out schema keys out of real failure logs", () => {
  const example = new URL("./schema-failure-example.ts", import.meta.url);
  const { status, log } = runConsumerExample(example);
  assert.equal(status, 1);
  assert.equal(
    /schema-log-(?:body|auth|query)-fixture|schemaLogDynamicKeyFixture|record-report-fixture/i.test(log),
    false,
    "The failure log exposed a synthetic request or response value",
  );
  assert.match(log, /^not ok \d+ - GET \/todos \(schema failure\)$/m);
  assert.match(log, /^not ok \d+ - GET \/todos \(parser failure\)$/m);
  assert.equal(Array.from(log.matchAll(/"code":"PARSER_ERROR"/g)).length, 6);
  assert.match(log, /"path":"\/todos\/schema\/report-fixture"/);
  assert.match(log, /"phase":"schema"/);
  assert.match(log, /"fieldPaths":\["todos\[1\]\.completed"\]/);
  assert.ok(process.env.API_BASE_URL, "API_BASE_URL is required");
  assert.ok(log.includes(`"origin":"${new URL(process.env.API_BASE_URL).origin}"`));

  for (const validator of ["Zod", "Valibot"]) {
    const name = `GET /todos (${validator} record failure)`;
    const report = log.split(/\r?\n/).find((line) => line.includes(`"testName":"${name}"`));
    assert.ok(report, `Expected a failure report for ${validator}`);
    assert.match(report, /"code":"PARSER_ERROR"/);
    assert.match(report, /"path":"\/todos\/schema\/:example"/);
    assert.match(report, /"status":200,"phase":"schema"/);
    assert.doesNotMatch(report, /"fieldPaths"/);

    const allowed = log.split(/\r?\n/).find((line) =>
      line.includes(`"testName":"GET /todos (${validator} allowed paths)"`),
    );
    assert.ok(allowed, `Expected an allowlisted failure report for ${validator}`);
    assert.match(allowed, /"fieldPaths":\["todos\[\*\]\.completed"\]/);
  }
});

test("fails CI only for a required deployment combination and writes JSON and job summaries", (context) => {
  const example = new URL("./deployment-policy-example.ts", import.meta.url);
  const directory = mkdtempSync(join(tmpdir(), "contract-report-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const reportFile = join(directory, "rollback.json");
  const permittedSummary = join(directory, "server-first.md");
  const rollbackSummary = join(directory, "rollback.md");
  const permitted = runConsumerExample(example, { REQUIRE_SERVER_ROLLBACK: "0", CONTRACT_SUMMARY_FILE: permittedSummary });
  assert.equal(permitted.status, 0, permitted.log);
  assert.match(permitted.log, /^ok \d+ - all required deployment combinations pass$/m);
  const permittedMarkdown = readFileSync(permittedSummary, "utf8");
  assert.match(permittedMarkdown, /\*\*Server-first deployment\*\* · Passed/);
  assert.match(permittedMarkdown, /Rust v1 \| TypeScript v2 \| Optional \| Read preferences \| Consumer rejected the response body \(HTTP 200\) \(\`PARSER_ERROR\`\)/);

  const rollback = runConsumerExample(example, {
    REQUIRE_SERVER_ROLLBACK: "1",
    CONTRACT_REPORT_FILE: reportFile,
    CONTRACT_SUMMARY_FILE: rollbackSummary,
  });
  assert.equal(rollback.status, 1);
  assert.match(rollback.log, /^not ok \d+ - all required deployment combinations pass$/m);
  assert.match(rollback.log, /"kind":"failed"/);
  assert.match(rollback.log, /"testName":"Rust v1 × TypeScript v2"/);
  assert.match(rollback.log, /"code":"PARSER_ERROR"/);
  const rollbackMarkdown = readFileSync(rollbackSummary, "utf8");
  assert.match(rollbackMarkdown, /\*\*Server-first deployment with server-only rollback\*\* · Failed/);
  assert.match(rollbackMarkdown, /Rust v1 \| TypeScript v2 \| Required \| Read preferences \| Consumer rejected the response body \(HTTP 200\) \(\`PARSER_ERROR\`\)/);
  assert.doesNotMatch(rollbackMarkdown, /Invalid preferences theme|127\.0\.0\.1|\/preferences/);
  const { ok, summary, pairs } = JSON.parse(readFileSync(reportFile, "utf8"));
  assert.equal(ok, false);
  assert.deepEqual(summary, { passed: 3, failed: 1, skipped: 0 });
  assert.deepEqual(pairs.find((pair: { kind: string }) => pair.kind === "failed").steps.map(
    ({ status }: { status: string }) => status,
  ), ["failed", "skipped"]);
});

test("detects proxy authentication regressions and hides the request values", () => {
  const example = new URL("./auth-proxy-example.ts", import.meta.url);
  const normal = runConsumerExample(example, {
    SIMULATE_PROXY_REGRESSION: "0", SIMULATE_AUTHENTICATED_REJECTION: "0",
  });
  const regression = runConsumerExample(example, {
    SIMULATE_PROXY_REGRESSION: "1", SIMULATE_AUTHENTICATED_REJECTION: "0",
  });
  const rejected = runConsumerExample(example, {
    SIMULATE_PROXY_REGRESSION: "0", SIMULATE_AUTHENTICATED_REJECTION: "1",
  });

  for (const { log } of [normal, regression, rejected]) {
    assert.equal(
      /auth-proxy-(?:todo-id|query-value)-fixture|auth-contract-example-token/.test(log),
      false,
      "The test output exposed a synthetic ID, query value, or authorization token",
    );
    assert.match(log, /^ok \d+ - Rust returns an empty 401 without authentication$/m);
  }
  assert.equal(normal.status, 0, normal.log);
  assert.match(normal.log, /^ok \d+ - proxy returns JSON 200 with authentication$/m);
  assert.match(normal.log, /^ok \d+ - proxy returns JSON 401 without authentication$/m);
  assert.equal(regression.status, 1);
  assert.match(regression.log, /^ok \d+ - proxy returns JSON 200 with authentication$/m);
  assert.deepEqual(regression.log.match(/^not ok \d+ - .+$/gm), [
    "not ok 3 - proxy returns JSON 401 without authentication",
  ]);
  assert.match(regression.log, /"code":"UNEXPECTED_STATUS"/);
  assert.match(regression.log, /"path":"\/api\/todos\/:id"/);
  assert.match(regression.log, /"expectedStatus":401,"status":500/);

  assert.equal(rejected.status, 1);
  assert.match(rejected.log, /^ok \d+ - proxy returns JSON 401 without authentication$/m);
  assert.deepEqual(rejected.log.match(/^not ok \d+ - .+$/gm), [
    "not ok 2 - proxy returns JSON 200 with authentication",
  ]);
  assert.match(rejected.log, /"expectedStatus":200,"status":401/);
});
