import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkRequiredContractPairs,
  ContractConfigurationError,
  ContractFlowError,
  createContractReport,
  createJsonContractClient,
  formatContractFailure,
  formatScenarioFailure,
  JsonContractScenarioError,
  runContractFlow,
  runContractMatrix,
  runContractScenario,
  type ContractMatrixResult,
} from "http-json-contract";
import { parsePreferences } from "./preferences.ts";
import { formatDeploymentSummary } from "./deployment-summary.ts";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const client = createJsonContractClient({ baseUrl });
const pair = { server: "Rust fixture", consumer: "Existing TS parser" };
const normal = () => runContractScenario({
  name: "Read preferences", client, body: "json", parse: parsePreferences,
  request: { path: "/preferences", expectedStatus: 200 },
});
const changed = () => runContractScenario({
  name: "Keep opt-out", client, body: "json", parse: parsePreferences,
  request: { path: "/preferences?rename_field=true&trace=fixture-private-query", expectedStatus: 200 },
  assertResponse(data) { assert.equal(data.emailNotifications, false, "fixture-private-assertion"); },
});

test("keeps a scenario assertion failure in a required matrix pair", async () => {
  const results = await runContractMatrix({
    servers: [{ name: pair.server, value: client }],
    consumers: [{ name: pair.consumer, value: parsePreferences }],
    check: changed,
  });
  assert.deepEqual(checkRequiredContractPairs(results, [pair]), [{
    ...pair, kind: "failed", failure: { testName: pair.server + " × " + pair.consumer, code: "UNKNOWN_ERROR" },
  }]);
  assert.deepEqual(createContractReport(results, [pair], { pathTemplate: "/preferences/:case" }).pairs, [{
    ...pair, required: true, kind: "failed", failure: {
      testName: "Keep opt-out", code: "RESPONSE_ASSERTION_FAILED", phase: "assertion",
      method: "GET", path: "/preferences/:case", expectedStatus: 200, status: 200,
    },
  }]);
});

test("preserves an assertion timeout in the deployment report and job summary", { timeout: 5_000 }, async () => {
  const results = await runContractMatrix({
    servers: [{ name: pair.server, value: client }],
    consumers: [{ name: pair.consumer, value: parsePreferences }],
    check: () => runContractFlow([
      {
        name: "Verify preferences",
        run: () => runContractScenario({
          name: "Check preference behavior", client, body: "json", parse: parsePreferences,
          request: { path: "/preferences", expectedStatus: 200 },
          assertionTimeoutMs: 25,
          assertResponse: () => new Promise<void>(() => {}),
        }),
      },
      { name: "Read metadata", run: normal },
    ]),
  });
  const report = createContractReport(results, [pair], { requireNonEmptyPolicy: true });
  const [failed] = report.pairs;
  assert.ok(failed?.kind === "failed");
  assert.equal(report.ok, false);
  assert.deepEqual(failed.failure, {
    testName: "Check preference behavior", code: "TIMEOUT", phase: "assertion",
    method: "GET", path: "/preferences", expectedStatus: 200, status: 200,
  });
  assert.deepEqual(failed.steps?.map(({ status }) => status), ["failed", "skipped"]);
  assert.match(formatDeploymentSummary(report, false), /Verify preferences \| Consumer response assertion timed out \(HTTP 200\)/);
});

test("stops a flow at its failing step and keeps the later step and CI counts", async () => {
  let laterCalls = 0;
  let flowError: ContractFlowError | undefined;
  await assert.rejects(runContractFlow([
    { name: "Initial read", run: normal },
    { name: "Read after change", run: changed },
    { name: "Read metadata", run() { laterCalls++; } },
  ]), (error) => {
    assert.ok(error instanceof ContractFlowError);
    assert.deepEqual(error.result.summary, { passed: 1, failed: 1, skipped: 1 });
    flowError = error;
    return true;
  });
  assert.equal(laterCalls, 0);

  const passed = { ...pair, server: "Rust baseline" };
  const missing = { ...pair, server: "Rust not run" };
  const report = createContractReport([
    { ...passed, ok: true },
    { ...pair, ok: false, error: flowError },
  ], [passed, pair, missing]);
  assert.equal(report.ok, false);
  assert.deepEqual(report.summary, { passed: 1, failed: 1, skipped: 1 });
  assert.deepEqual(report.pairs.map(({ kind }) => kind), ["passed", "failed", "missing"]);
  const failed = report.pairs.find(({ kind }) => kind === "failed");
  assert.ok(failed && failed.kind === "failed");
  assert.equal(failed.failure.code, "RESPONSE_ASSERTION_FAILED");
  assert.deepEqual(failed.steps?.map(({ name, status }) => [name, status]), [
    ["Initial read", "passed"], ["Read after change", "failed"], ["Read metadata", "skipped"],
  ]);
  assert.doesNotMatch(JSON.stringify(report), /fixture-private/);
});

test("reports successful flow steps and rejected configurations without executing them", async () => {
  const result = await runContractFlow([{ name: "Read", run: normal }]);
  assert.deepEqual(result, {
    ok: true, steps: [{ name: "Read", status: "passed" }], summary: { passed: 1, failed: 0, skipped: 0 },
  });
  let calls = 0;
  const duplicate = { name: "Same name", run() { calls++; } };
  await assert.rejects(runContractFlow([duplicate, duplicate]), (error) => {
    assert.ok(error instanceof TypeError);
    assert.ok(error instanceof ContractConfigurationError);
    assert.equal(error.scope, "flow");
    assert.equal(error.field, "steps");
    return true;
  });
  assert.equal(calls, 0);
});

test("keeps a scenario setup error through a flow, matrix and JSON report", async () => {
  let laterCalls = 0;
  const results = await runContractMatrix({
    servers: [{ name: pair.server, value: client }],
    consumers: [{ name: pair.consumer, value: parsePreferences }],
    async check() {
      await runContractFlow([
        {
          name: "Read preferences with contract",
          run: () => runContractScenario({
            name: "Setup failure",
            client,
            body: "json",
            parse: parsePreferences,
            request: { path: "/preferences?trace=fixture-private-configuration", expectedStatus: 200 },
            expectedResponseHeaders: { Location: "fixture-private-configuration\r\ninvalid" },
          }),
        },
        { name: "Read metadata", run() { laterCalls++; } },
      ]);
    },
  });
  assert.equal(laterCalls, 0);
  const expectedFailure = {
    testName: "Read preferences with contract", code: "INVALID_CONTRACT_CONFIGURATION",
    phase: "configuration", scope: "scenario", field: "expectedResponseHeaders",
  };
  const report = createContractReport(results, [pair]);
  assert.equal(report.ok, false);
  assert.deepEqual(report.pairs, [{
    ...pair, required: true, kind: "failed", failure: expectedFailure,
    steps: [
      { name: "Read preferences with contract", status: "failed", failure: expectedFailure },
      { name: "Read metadata", status: "skipped" },
    ],
  }]);
  assert.doesNotMatch(JSON.stringify(report), /fixture-private-configuration|Expected response headers/);
});

test("can report an invalid matrix result without reclassifying an unrelated TypeError", () => {
  const results = [{ ...pair, ok: "false" }] as unknown as ContractMatrixResult[];
  assert.throws(() => createContractReport(results, [pair]), (error) => {
    assert.ok(error instanceof TypeError);
    assert.deepEqual(formatScenarioFailure("Build CI report", error), {
      testName: "Build CI report", code: "INVALID_CONTRACT_CONFIGURATION",
      phase: "configuration", scope: "matrix", field: "results",
    });
    return true;
  });
  assert.deepEqual(formatContractFailure("Run CI", new TypeError("unrelated")), {
    testName: "Run CI", code: "UNKNOWN_ERROR",
  });
});

test("counts optional and ambiguous pairs without changing the required policy", () => {
  const optional = { ...pair, server: "Optional" };
  const duplicate = { ...pair, server: "Duplicate" };
  const results = [
    { ...pair, ok: true },
    { ...optional, ok: false, error: new Error("private fixture") },
    { ...duplicate, ok: true }, { ...duplicate, ok: true },
  ] as const;
  const report = createContractReport(results, [pair]);
  assert.equal(report.ok, true);
  assert.deepEqual(report.summary, { passed: 1, failed: 2, skipped: 0 });
  assert.deepEqual(report.pairs.map(({ required, kind }) => [required, kind]), [
    [true, "passed"], [false, "failed"], [false, "ambiguous"],
  ]);
  assert.equal(createContractReport(results, [pair, duplicate]).ok, false);
  assert.doesNotMatch(JSON.stringify(report), /private fixture/);
});

test("rejects an empty required policy for deployment and allows observation reports", () => {
  const results = [{ ...pair, ok: false, error: new Error("fixture-private-failure") }] as const;
  const observation = createContractReport(results, []);
  assert.equal(observation.ok, true);
  assert.deepEqual(observation.summary, { passed: 0, failed: 1, skipped: 0 });
  for (const candidates of [results, []]) {
    assert.throws(() => createContractReport(candidates, [], { requireNonEmptyPolicy: true }), (error) => {
      assert.ok(error instanceof ContractConfigurationError);
      assert.deepEqual(formatScenarioFailure("Deployment policy", error), {
        testName: "Deployment policy", code: "INVALID_CONTRACT_CONFIGURATION", phase: "configuration",
        scope: "matrix", field: "required",
      });
      return true;
    });
  }
  assert.equal(createContractReport([{ ...pair, ok: true }], [pair], { requireNonEmptyPolicy: true }).ok, true);
});

test("keeps already masked schema paths and reapplies stricter report settings", () => {
  const failure = {
    testName: "Schema contract", code: "PARSER_ERROR", phase: "schema", method: "GET",
    path: "/todos/fixture-private-path?trace=fixture-private-query", status: 200,
    expectedStatus: 200, origin: undefined, fieldPaths: ["todos[*].completed"],
    rawBody: "fixture-private-body",
  } as const;
  const error = new JsonContractScenarioError(failure);
  assert.doesNotMatch(error.message, /fixture-private-(?:query|body)/);
  const results = [{ ...pair, ok: false, error }] as const;
  const [reported] = createContractReport(results, [pair], {
    pathTemplate: "/todos/:id", allowedFieldPaths: ["todos[*].completed"],
  }).pairs;
  assert.ok(reported?.kind === "failed" && "fieldPaths" in reported.failure);
  assert.deepEqual(reported.failure.fieldPaths, ["todos[*].completed"]);
  assert.doesNotMatch(JSON.stringify(reported), /fixture-private/);
  const strict = createContractReport(results, [pair], { includeFieldPaths: false });
  assert.doesNotMatch(JSON.stringify(strict), /fieldPaths/);
});

for (const [mode, predicate] of [["sync", () => false], ["async", async () => false]] as const) {
  for (const scope of ["flow", "matrix"] as const) {
    test(mode + " false fails a " + scope + " check", async () => {
      let skipped = 0;
      const results = await runContractMatrix({
        servers: [{ name: pair.server, value: 1 }, { name: "Next", value: 2 }],
        consumers: [{ name: pair.consumer, value: 1 }],
        check: ({ server }) => server.value === 2 ? true : scope === "matrix" ? predicate() : runContractFlow([
          { name: "Predicate", run: predicate },
          { name: "Later", run() { skipped++; } },
        ]),
      });
      assert.deepEqual(results.map(({ ok }) => ok), [false, true]);
      const report = createContractReport(results, [pair]);
      assert.equal(report.ok, false);
      const failed = report.pairs[0]!;
      assert.ok(failed.kind === "failed");
      assert.equal(failed.failure.code, "CHECK_RETURNED_FALSE");
      assert.equal(skipped, 0);
      if (scope === "flow") assert.equal(failed.steps?.[1]?.status, "skipped");
    });
  }
}

for (const field of ["required", "results"] as const) {
  test("rejects missing, blank or non-string pair names and sparse arrays in " + field, () => {
    for (const key of ["server", "consumer"]) {
      for (const value of [undefined, null, 1, "", "  "]) {
        const bad = { ...pair, ok: true as const, [key]: value };
        for (const fn of [createContractReport, checkRequiredContractPairs]) {
          assert.throws(() => fn(field === "results" ? [bad] : [], field === "required" ? [bad] : [pair]),
            { code: "INVALID_CONTRACT_CONFIGURATION", field });
        }
      }
    }
    assert.throws(() => createContractReport(field === "results" ? Array(1) : [],
      field === "required" ? Array(1) : [pair]), { code: "INVALID_CONTRACT_CONFIGURATION", field });
  });
}

for (const field of ["servers", "consumers"] as const) {
  test("validates every entry before running the matrix for " + field, async () => {
    let calls = 0;
    const axis = [{ name: "valid", value: true }] as const;
    for (const entries of [[], Array(1), [...axis, null], [...axis, {}], [...axis, { name: "  " }]]) {
      await assert.rejects(runContractMatrix({
        servers: axis, consumers: axis, [field]: entries,
        check() { calls++; },
      }), { code: "INVALID_CONTRACT_CONFIGURATION", field });
    }
    assert.equal(calls, 0);
  });
}

test("names the first broken assertion in the report and escapes the Actions summary", async () => {
  const calls: string[] = [];
  const results = await runContractMatrix({
    servers: [{ name: pair.server, value: client }],
    consumers: [{ name: pair.consumer, value: parsePreferences }],
    check: () => runContractScenario({
      name: "Read", client, body: "json", parse: parsePreferences,
      request: {
        path: "/preferences?trace=private-query", expectedStatus: 200,
        headers: { authorization: "Bearer private-token", cookie: "session=private-cookie" },
      },
      report: { pathTemplate: "/:resource" },
      assertResponse: [
        { name: "First", async check(data) { await Promise.resolve(); calls.push(typeof data.emailNotifications); } },
        { name: "Checkbox | state", check(data) {
          throw new Error("private-message " + JSON.stringify(data), { cause: new Error("private-cause") });
        } },
        { name: "Later", check() { calls.push("unexpected"); } },
      ],
    }),
  });
  assert.deepEqual(calls, ["boolean"]);
  const report = createContractReport(results, [pair]);
  assert.match(JSON.stringify(report), /"assertionName":"Checkbox [|] state"/);
  const summary = formatDeploymentSummary(report, false);
  assert.match(summary, /Checkbox &#124; state/);
  assert.match(JSON.stringify(report), /"path":"\/:resource"/);
  const error = results[0]?.ok === false ? results[0].error : undefined;
  assert.ok(error instanceof JsonContractScenarioError);
  for (const output of [error.message, JSON.stringify(error.failure), JSON.stringify(report), summary]) {
    assert.doesNotMatch(output, /private-|\/preferences|emailNotifications|ko-KR/);
  }
});

test("a running flow cannot replace or remove later steps", async () => {
  const later = { name: "Required", run: () => false };
  const steps = [{ name: "First", run() {
    steps.pop();
    later.run = () => true;
    later.name = "Changed";
  } }, later];
  await assert.rejects(runContractFlow(steps), error => {
    assert.ok(error instanceof ContractFlowError);
    assert.deepEqual(error.result.steps.map(s => [s.name, s.status]), [["First", "passed"], ["Required", "failed"]]);
    return true;
  });
});

test("every matrix combination uses the original names and value references", async () => {
  const last = { name: "B", value: 2 };
  const consumers = [{ name: "A", value: 1 }, last] as const;
  const servers = [{ name: "v1", value: 1 }, { name: "v2", value: 2 }] as const;
  const results = await runContractMatrix({ servers, consumers, check({ server, consumer }) {
    Object.assign(server, { name: "changed" });
    last.name = "new";
    last.value = 3;
    Reflect.set(consumers, "length", 1);
    return consumer.value !== 2;
  } });
  assert.deepEqual(results.map(p => [p.server, p.consumer, p.ok]), [
    ["v1", "A", true], ["v1", "B", false], ["v2", "A", true], ["v2", "B", false],
  ]);
});

test("required pair decisions read changing result properties once", () => {
  let reads = 0;
  const item = { ...pair, get ok() { return ++reads !== 1; }, error: Error("hidden") } as ContractMatrixResult;
  assert.equal(createContractReport([item], [pair], { requireNonEmptyPolicy: true }).ok, false);
  assert.equal(reads, 1);
  reads = 0;
  assert.equal(checkRequiredContractPairs([item], [pair])[0]?.kind, "failed");
  assert.equal(reads, 1);
});
