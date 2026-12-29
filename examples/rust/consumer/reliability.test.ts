import assert from "node:assert/strict";
import { test } from "node:test";
import {
  collectContractIssues, contractIssuesTruncated, createJsonContractClient, expectContract, expectContractArray,
  expectContractObject, formatScenarioFailure, getContractIssues, JsonContractScenarioError,
  runContractScenario, validateContractScenario,
} from "http-json-contract";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl);
const client = createJsonContractClient({ baseUrl });
const scenario = {
  name: "Rows", client, body: "json", parse: (raw: string): { todos: unknown[] } => JSON.parse(raw),
  request: { path: "/todos/schema/multiple-issues", expectedStatus: 200 },
  assertResponse({ todos }: { todos: unknown[] }) {
    collectContractIssues([
      () => expectContractArray(todos).nonEmpty().uniqueBy("id"),
      () => expectContractArray(todos).each(row => expectContractObject(row).string("title")),
      () => expectContractArray(todos).each(row => expectContractObject(row).boolean("completed")),
    ]);
  },
} as const;

test("Rust response yields three independent diagnostics, with no new v1 fields", async () => {
  await assert.rejects(runContractScenario(scenario), error => {
    assert.ok(error instanceof JsonContractScenarioError);
    assert.equal(error.failure.code, "RESPONSE_ASSERTION_FAILED");
    assert.equal(contractIssuesTruncated(error), false);
    assert.deepEqual(getContractIssues(error), [
      { code: "DUPLICATE_KEY", path: "[1].id", duplicateOf: 0 },
      { code: "TYPE_MISMATCH", path: "[1].title", expected: "string", actual: "null" },
      { code: "TYPE_MISMATCH", path: "[1].completed", expected: "boolean", actual: "string" },
    ]);
    const report = formatScenarioFailure("Rows", error, { allowedFieldPaths: ["[*].completed"] });
    assert.deepEqual(getContractIssues(report).map(i => i.path), [undefined, undefined, "[*].completed"]);
    assert.deepEqual(JSON.parse(JSON.stringify(report)), {
      testName: "Rows", code: "RESPONSE_ASSERTION_FAILED", method: "GET", path: scenario.request.path,
      expectedStatus: 200, status: 200, phase: "assertion",
    });
    return true;
  });
});

test("nested required fields share the caller's budget and signal actual cutoffs", () => {
  for (const maxIssues of [1, 20, 25, 50, 1000]) {
    assert.throws(() => expectContractArray([{}], { maxIssues }).each(row =>
      expectContractObject(row).required(Array.from({ length: 25 }, (_, i) => "k" + i))), error => {
      assert.equal(getContractIssues(error).length, Math.min(25, maxIssues));
      assert.equal(contractIssuesTruncated(error), maxIssues < 25);
      return true;
    });
  }
});

test("bounded nested checks preserve truncation across scenario and formatter boundaries", async () => {
  let reached = false;
  await assert.rejects(runContractScenario({ ...scenario, assertResponse() {
    collectContractIssues([
      () => expectContractArray(Array(100000)).each(row => expectContractObject(row)),
      () => { reached = true; },
    ], { maxIssues: 3 });
  } }), error => {
    assert.ok(error instanceof JsonContractScenarioError);
    for (const item of [error, error.failure, formatScenarioFailure("Rows", error)]) {
      assert.equal(getContractIssues(item).length, 3);
      assert.equal(contractIssuesTruncated(item), true);
    }
    assert.equal(reached, false);
    return true;
  });
});

test("synchronous collector rejects false, async and empty checks and strips exception messages", () => {
  assert.throws(() => collectContractIssues([]));
  assert.throws(() => collectContractIssues([() => {}], { maxIssues: 1001 }), RangeError);
  collectContractIssues([() => expectContractArray([{ id: 0 }, { id: "0" }]).uniqueBy("id")]);
  type Check = Parameters<typeof collectContractIssues>[0][number];
  // @ts-expect-error Only synchronous checks are accepted.
  const rejected: Check = async () => { throw Error("private"); };
  // @ts-expect-error False is not a successful check.
  const incorrect: Check = () => false;
  assert.throws(() => collectContractIssues([
    () => { throw Error("private"); },
    rejected, incorrect,
    () => expectContract(null).at("flags").toBeBoolean(),
  ]), error => {
    assert.deepEqual(getContractIssues(error).map(i => i.code), ["CHECK_FAILED", "CHECK_FAILED", "CHECK_FAILED", "TYPE_MISMATCH"]);
    assert.doesNotMatch(String(error), /private/);
    return true;
  });
});

test("invalid disclosure options fail before dispatch and standalone formatters redact", async () => {
  let sent = 0;
  for (const report of [{ includeFieldPaths: "false" }, { allowedFieldPaths: [null] }, { pathTemplate: 4 },
    { allowedFieldPaths: new Array(1) }, { allowedFieldPaths: ["ok", ""] }, { pathTemplate: "bad\nline" }]) {
    const input = { ...scenario, report, client: { request() { sent++; } } } as unknown as typeof scenario;
    assert.throws(() => validateContractScenario(input), /Invalid report/);
    await assert.rejects(runContractScenario(input), /Invalid report/);
  }
  assert.equal(sent, 0);
  await assert.rejects(runContractScenario(scenario), error => {
    const safe = formatScenarioFailure("Rows", error, { includeFieldPaths: "false" as unknown as boolean });
    assert.ok(getContractIssues(safe).every(issue => !issue.path));
    assert.doesNotMatch(JSON.stringify(safe), /multiple-issues/);
    return true;
  });
});

test("request URL validation rejects ambiguous paths in both dry run and client", async () => {
  for (const path of ["//contract.invalid/todos", "/\\contract.invalid/todos", "/\t/todos", "/todos#"]) {
    assert.throws(() => validateContractScenario({ ...scenario, request: { path, expectedStatus: 200 } }));
    await assert.rejects(async () => client.get(path, JSON.parse), /same-origin/);
  }
  validateContractScenario({ ...scenario, request: { path: "/todos?next=https://example.test", expectedStatus: 200 } });
});
