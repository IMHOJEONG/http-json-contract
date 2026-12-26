import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createContractReport, createJsonContractClient, expectContract, formatScenarioFailure,
  getAssertionDetails, JsonContractScenarioError, runContractScenarioWithOptions, runContractFlow, runContractScenario, type JsonContractScenarioFailure,
} from "http-json-contract";
import { formatDeploymentSummary } from "./deployment-summary.ts";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl);
const scenario = {
  name: "Todo checks",
  client: createJsonContractClient({ baseUrl }),
  request: { path: "/todos/schema/additive?key=private-query", expectedStatus: 200 },
  body: "json",
  parse: (raw: string): { todos: { completed: unknown }[] } => JSON.parse(raw),
} as const;

for (const mode of [undefined, "first", "all"] as const) {
  test(`assertion mode ${mode ?? "default"} uses one response and keeps declaration order`, async () => {
    const calls: string[] = [];
    await assert.rejects(runContractScenarioWithOptions({
      ...scenario,
      parse(raw) { calls.push("parse"); return scenario.parse(raw); },
      assertResponse: [
        { name: "First", async check() { await Promise.resolve(); calls.push("A"); throw Error("private-async"); } },
        { name: "OK", check() { calls.push("B"); } },
        { name: "Last", check() { calls.push("C"); throw Error("private-sync"); } },
      ],
    }, { assertionMode: mode }), (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      const failure = error.failure;
      assert.equal(failure.code, "RESPONSE_ASSERTION_FAILED");
      assert.equal(failure.assertionName, "First");
      assert.doesNotMatch(error.message, /private/);
      if (mode === "all") {
        assert.deepEqual(getAssertionDetails(failure).assertionFailures, [{ assertionName: "First" }, { assertionName: "Last" }]);
      } else {
        assert.equal("assertionFailures" in failure, false);
      }
      const pair = { server: "Rust", consumer: "TS" };
      const report = createContractReport([{ ...pair, ok: false, error }], [pair]);
      assert.equal(report.ok, false);
      assert.equal(report.summary.failed, 1);
      assert.deepEqual(report.pairs[0], { ...pair, required: true, kind: "failed", failure });
      return true;
    });
    assert.deepEqual(calls, mode === "all" ? ["parse", "A", "B", "C"] : ["parse", "A"]);
  });
}

test("all mode accepts added Rust fields when every check succeeds", async () => {
  await runContractScenarioWithOptions({
    ...scenario,
    assertResponse: [
      { name: "Size", check(data) { assert.equal(data.todos.length, 2); } },
      { name: "Toggle", async check(data) { assert.equal(data.todos[1]?.completed, false); } },
    ],
  }, { assertionMode: "all" });
});

for (const cause of ["abort", "timeout"]) {
  test(`all mode keeps earlier failures and stops on ${cause}`, { timeout: 5000 }, async () => {
    const controller = new AbortController();
    let rejectLate!: (reason: Error) => void;
    let later = false;
    await assert.rejects(runContractScenarioWithOptions({
      ...scenario,
      request: { ...scenario.request, signal: controller.signal },
      assertionTimeoutMs: cause === "timeout" ? 40 : undefined,
      assertResponse: [
        { name: "Earlier", check() { throw Error("private-earlier"); } },
        { name: "Pending", check() {
          if (cause === "abort") controller.abort("private-reason");
          return new Promise<void>((_, reject) => { rejectLate = reject; });
        } },
        { name: "Later", check() { later = true; } },
      ],
    }, { assertionMode: "all" }), (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      const failure = error.failure;
      assert.ok("phase" in failure && failure.phase === "assertion");
      assert.equal(failure.code, cause === "timeout" ? "TIMEOUT" : "REQUEST_FAILED");
      assert.equal(failure.assertionName, "Pending");
      assert.deepEqual(getAssertionDetails(failure).assertionFailures, [{ assertionName: "Earlier" }]);
      assert.doesNotMatch(error.message, /private/);
      return true;
    });
    rejectLate(new Error("late"));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(later, false);
  });
}

for (const [variant, actual] of [
  ["renamed", "missing"], ["missing-completed", "missing"],
  ["null-completed", "null"], ["string-completed", "string"],
]) {
  test(`reports ${variant} as ${actual} without coercing a checkbox state`, async () => {
    await assert.rejects(runContractScenario({
      name: scenario.name, client: scenario.client, body: "json", parse: scenario.parse,
      request: { ...scenario.request, path: "/todos/schema/" + variant },
      assertResponse(data) { expectContract(data.todos[1]?.completed).at("todos[1].completed").toBeBoolean(); },
    }), (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      const failure = error.failure;
      assert.equal(failure.code, "RESPONSE_ASSERTION_FAILED");
      assert.deepEqual(getAssertionDetails(failure).diagnostic, {
        code: "TYPE_MISMATCH", path: "todos[1].completed", expected: "boolean", actual,
      });
      assert.equal("assertionFailures" in failure, false);
      return true;
    });
  });
}

test("reports multiple safe diagnostics through a flow, a required pair and the Actions summary", async () => {
  const pair = { server: "Rust", consumer: "TS" };
  await assert.rejects(runContractFlow([
    { name: "Read", run: () => runContractScenarioWithOptions({
      ...scenario,
      request: { path: "/todos/schema/report-fixture?trace=private-query", expectedStatus: 200 },
      report: { allowedFieldPaths: ["todos[*].completed"] },
      assertResponse: [
        { name: "State | first", check(data) {
          expectContract(data.todos[0]?.completed).at("todos[0].completed").toBeBoolean(false);
        } },
        { name: "State | next", async check(data) {
          expectContract(data.todos[1]?.completed).at("todos[1].completed").toBeBoolean();
        } },
        { name: "Hidden", check() { expectContract(null).at("private-key").toBeString(); } },
        { name: "Custom", check() {
          throw { diagnostic: { code: "TYPE_MISMATCH", actual: "private-text" }, message: "private-error" };
        } },
      ],
    }, { assertionMode: "all" }) },
    { name: "Write", run() { assert.fail("must be skipped"); } },
  ]), (error) => {
    assert.ok(error instanceof Error);
    const results = [{ ...pair, ok: false, error }] as const;
    const report = createContractReport(results, [pair], { allowedFieldPaths: ["todos[*].completed"] });
    const row = report.pairs[0];
    assert.ok(row?.kind === "failed");
    assert.equal(row.steps?.[1]?.status, "skipped");
    const failure = row.failure;
    assert.equal(failure.code, "RESPONSE_ASSERTION_FAILED");
    assert.equal(failure.assertionName, "State | first");
    assert.deepEqual(getAssertionDetails(failure).assertionFailures, [
      { assertionName: "State | first", diagnostic: {
        code: "VALUE_MISMATCH", path: "todos[*].completed", expected: false, actual: true,
      } },
      { assertionName: "State | next", diagnostic: {
        code: "TYPE_MISMATCH", path: "todos[*].completed", expected: "boolean", actual: "string",
      } },
      { assertionName: "Hidden", diagnostic: { code: "TYPE_MISMATCH", expected: "string", actual: "null" } },
      { assertionName: "Custom" },
    ]);
    assert.deepEqual(getAssertionDetails(failure).diagnostic, getAssertionDetails(failure).assertionFailures?.[0]?.diagnostic);
    const summary = formatDeploymentSummary(report, false);
    assert.match(summary, /State &#124; first.*expected false, received true/);
    assert.match(summary, /State &#124; next.*expected boolean, received string/);
    assert.match(summary, /Hidden.*Custom/);
    for (const output of [error.message, JSON.stringify(report), summary]) {
      assert.doesNotMatch(output, /schema-log-body-fixture|private-|todos\[\d+\]/);
    }
    const hidden = createContractReport(results, [pair], { includeFieldPaths: false });
    assert.doesNotMatch(JSON.stringify(hidden), /todos\[/);
    return true;
  });
});

test("redacts diagnostic paths on the initial error and when formatting an existing failure", async () => {
  for (const hide of [true, false]) {
    await assert.rejects(runContractScenarioWithOptions({
      ...scenario, report: { includeFieldPaths: !hide },
      assertResponse: [{ name: "Field", check() { expectContract("private-value").at("private-key").toBeNumber(); } }],
    }, { assertionMode: "all" }), (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      assert.equal(error.message.includes("private-key"), !hide);
      assert.doesNotMatch(error.message, /private-value/);
      const formatted = formatScenarioFailure("safe", error, { includeFieldPaths: false });
      assert.doesNotMatch(JSON.stringify(formatted), /private-/);
      assert.equal(formatted.code, "RESPONSE_ASSERTION_FAILED");
      assert.deepEqual(getAssertionDetails(formatted).diagnostic, { code: "TYPE_MISMATCH", expected: "number", actual: "string" });
      assert.equal(getAssertionDetails(formatted).assertionFailures?.length, 1);
      return true;
    });
  }
});

test("public scenario errors discard untrusted diagnostic content at both levels", () => {
  const error = new JsonContractScenarioError({
    testName: "External", method: "GET", path: "/todos", expectedStatus: 200, status: 200,
    code: "RESPONSE_ASSERTION_FAILED", phase: "assertion",
    diagnostic: { code: "TYPE_MISMATCH", expected: "string", actual: "private-body" },
    assertionFailures: [
      { assertionName: "State", diagnostic: { code: "VALUE_MISMATCH", expected: true, actual: "private-id" } },
      { assertionName: "Type", diagnostic: {
        code: "TYPE_MISMATCH", expected: "number", actual: "null", raw: "private-body",
      } },
    ],
  } as unknown as JsonContractScenarioFailure);
  assert.doesNotMatch(error.message, /private-/);
  assert.equal(error.failure.code, "RESPONSE_ASSERTION_FAILED");
  assert.equal(getAssertionDetails(error.failure).diagnostic, undefined);
  assert.deepEqual(getAssertionDetails(error.failure).assertionFailures, [
    { assertionName: "State" },
    { assertionName: "Type", diagnostic: { code: "TYPE_MISMATCH", expected: "number", actual: "null" } },
  ]);
});

test("JSON expectations distinguish arrays, null, finite numbers and boolean states", () => {
  expectContract(true).toBeBoolean();
  expectContract(false).toBeBoolean(false);
  expectContract(0).toBeNumber();
  expectContract("").toBeString();
  expectContract(null).toBeNull();
  expectContract([]).toBeArray();
  expectContract({}).toBeObject();
  assert.throws(() => expectContract([]).toBeObject());
  assert.throws(() => expectContract(null).toBeObject());
  assert.throws(() => expectContract(NaN).toBeNumber());
  assert.throws(() => expectContract("private-value").toBeBoolean(), { message: "Response expectation failed" });
  assert.throws(() => expectContract(undefined).at(" ").toBeString(), TypeError);
});

test("v0.1.7 scenario metadata cannot change the default execution policy", async () => {
  for (const assertionMode of ["soft", "all"]) {
    const seen: number[] = [];
    const legacy = {
      ...scenario, assertionMode,
      assertResponse: [
        { name: "Stop", check() { seen.push(1); throw Error(); } },
        { name: "Not reached", check() { seen.push(2); } },
      ],
    };
    await assert.rejects(runContractScenario(legacy), (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      assert.equal(error.failure.code, "RESPONSE_ASSERTION_FAILED");
      assert.equal("assertionFailures" in error.failure, false);
      return true;
    });
    assert.deepEqual(seen, [1]);
  }
});

test("an explicitly missing expected state cannot become a type-only check", () => {
  const check = expectContract(false);
  check.toBeBoolean();
  check.toBeBoolean(false);
  assert.throws(() => Reflect.apply(check.toBeBoolean, check, [undefined]), TypeError);
});

test("a synchronous overrun stops all checks and preserves previous failures", async () => {
  let later = false;
  await assert.rejects(runContractScenarioWithOptions({
    ...scenario, assertionTimeoutMs: 30,
    assertResponse: [
      { name: "Before", check() { throw Error(); } },
      { name: "Slow", check() { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 65); } },
      { name: "After", check() { later = true; } },
    ],
  }, { assertionMode: "all" }), (error) => {
    assert.ok(error instanceof JsonContractScenarioError);
    const failure = error.failure;
    assert.ok("phase" in failure && failure.phase === "assertion");
    assert.equal(failure.code, "TIMEOUT");
    assert.equal(failure.assertionName, "Slow");
    assert.deepEqual(getAssertionDetails(failure).assertionFailures, [{ assertionName: "Before" }]);
    return true;
  });
  assert.equal(later, false);
});

test("legacy failure metadata cannot replace an assertion failure or leak a nested object", () => {
  const failure = {
    testName: "Restored", method: "GET", path: "/todos", status: 200, expectedStatus: 200,
    code: "RESPONSE_ASSERTION_FAILED", phase: "assertion", assertionName: "Checkbox",
  } as const;
  for (const value of [1, [null], ["legacy"], [{ assertionName: { id: "private-id" } }],
    [{ diagnostic: { code: "VALUE_MISMATCH", expected: "private", actual: false } }]]) {
    const input = { ...failure, assertionFailures: value, diagnostic: "private-legacy" };
    const error = new JsonContractScenarioError(input);
    assert.deepEqual(error.failure, failure);
    assert.deepEqual(formatScenarioFailure("restore", error), failure);
    assert.deepEqual(JSON.parse(error.message), failure);
  }
});

test("diagnostics do not invoke accessors or discard valid siblings in a restored list", () => {
  const hidden = { get diagnostic(): never { throw Error("private-accessor"); } };
  const restored = {
    testName: "Restored", method: "GET", path: "/todos", status: 200, expectedStatus: 200,
    code: "RESPONSE_ASSERTION_FAILED", phase: "assertion",
    get diagnostic(): never { throw Error("private-accessor"); },
    assertionFailures: [null, hidden, { assertionName: "Valid" }, { assertionName: { raw: "private" } }],
  } as const;
  const error = new JsonContractScenarioError(restored);
  assert.deepEqual(getAssertionDetails(error.failure), { assertionFailures: [{ assertionName: "Valid" }] });
  assert.doesNotMatch(error.message, /private/);
});

test("callback metadata cannot opt a v0.1.7 runner into all mode", async () => {
  const calls: string[] = [];
  const input = { ...scenario, assertResponse: [
    { name: "Stop", check() { calls.push("first"); throw Error(); } },
    { name: "Later", check() { calls.push("later"); } },
  ] };
  const invoke = (fn: (item: typeof input, metadata: { assertionMode: "all" }) => Promise<void>) =>
    fn(input, { assertionMode: "all" });
  await assert.rejects(invoke(runContractScenario), JsonContractScenarioError);
  assert.deepEqual(calls, ["first"]);
  calls.length = 0;
  await assert.rejects(invoke(runContractScenarioWithOptions), JsonContractScenarioError);
  assert.deepEqual(calls, ["first", "later"]);
});
