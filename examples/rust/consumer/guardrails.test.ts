import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createJsonContractClient, JsonContractScenarioError, runContractScenario,
  type JsonContractScenarioFailure,
} from "http-json-contract";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl);
const client = createJsonContractClient({ baseUrl, parserTimeoutMs: 10 });
const common = { name: "Guard", client, request: { path: "/preferences", expectedStatus: 200 }, body: "json", parse: JSON.parse } as const;

test("dynamic assertions and check getters are read once before dispatch", async () => {
  const fail = () => { throw Error("must run"); };
  let reads = 0;
  await assert.rejects(runContractScenario({
    ...common, get assertResponse() { return ++reads === 1 ? fail : undefined; },
  }), (e) => e instanceof JsonContractScenarioError && e.failure.code === "RESPONSE_ASSERTION_FAILED");
  assert.equal(reads, 1);
  let entries = 0;
  await assert.rejects(runContractScenario({
    ...common, assertResponse: [{ name: "Required", get check() { return ++entries === 1 ? fail : () => {}; } }],
  }), (e) => e instanceof JsonContractScenarioError && e.failure.code === "RESPONSE_ASSERTION_FAILED" && e.failure.assertionName === "Required");
  assert.equal(entries, 1);
});

for (const behavior of ["return", "throw"]) {
  test("synchronous parser deadline takes precedence over a late " + behavior, async () => {
    await assert.rejects(client.get("/preferences", () => {
      const until = performance.now() + 40;
      while (performance.now() < until) { /* simulate synchronous CPU work */ }
      if (behavior === "throw") throw Error("private");
      return 1;
    }), { code: "TIMEOUT", phase: "parser", status: 200 });
  });
}

test("restoring malformed header details keeps the original failure and valid siblings", () => {
  const original = { testName: "Headers", method: "GET", path: "/", expectedStatus: 200, status: 200,
    code: "MISSING_RESPONSE_HEADER", headerName: "etag" } as const;
  const good = { code: "UNEXPECTED_RESPONSE_HEADER", headerName: "cache-control" };
  const bad = { code: good.code, headerName: { raw: "private" } };
  const getter = { code: good.code, get headerName() { throw Error("must not run"); } };
  for (const raw of [1, [null], [bad], [getter], [{ ...good, code: "private" }]]) {
    const error = new JsonContractScenarioError({ ...original, headerFailures: raw } as unknown as JsonContractScenarioFailure);
    assert.deepEqual(error.failure, original);
  }
  const mixed = { ...original, headerFailures: [bad, good, getter] };
  const error = new JsonContractScenarioError(mixed as unknown as JsonContractScenarioFailure);
  assert.deepEqual(error.failure, { ...original, headerFailures: [good] });
  assert.doesNotMatch(error.message, /private/);
});
