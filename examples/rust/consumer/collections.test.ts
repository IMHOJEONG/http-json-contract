import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createContractReport, createJsonContractClient, defineContracts, expectContractArray,
  expectContractObject, formatScenarioFailure, getContractIssues, JsonContractScenarioError,
  runContractMatrix, runContractScenario, validateContractScenario,
} from "http-json-contract";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl);
const client = createJsonContractClient({ baseUrl });
const parse = (raw: string): { todos: unknown[] } => JSON.parse(raw);

function issues(check: () => unknown) {
  try { check(); } catch (error) {
    assert.doesNotMatch(String(error), /secret/);
    return getContractIssues(error);
  }
  assert.fail("expected a failed check");
}

test("list keys preserve numeric vs string identity and never report actual IDs", () => {
  expectContractArray([{ id: 1 }, { id: "1" }]).nonEmpty().uniqueBy("id");
  assert.deepEqual(issues(() => expectContractArray([]).nonEmpty()), [{ code: "EMPTY_ARRAY" }]);
  assert.deepEqual(issues(() => expectContractArray([
    { id: "secret" }, { id: null }, { id: "secret" }, {}, { id: Number.MAX_SAFE_INTEGER + 1 }, { id: " " },
  ]).uniqueBy("id")), [
    { code: "INVALID_KEY", path: "[1].id" },
    { code: "DUPLICATE_KEY", path: "[2].id", duplicateOf: 0 },
    { code: "MISSING_FIELD", path: "[3].id" },
    { code: "INVALID_KEY", path: "[4].id" },
    { code: "INVALID_KEY", path: "[5].id" },
  ]);
});

test("collection checks bound sparse rows and do not interpret rejected async checks as passes", () => {
  assert.throws(() => expectContractArray([], { maxIssues: 0 }), RangeError);
  assert.equal(issues(() => expectContractArray(Array(40)).each(row => expectContractObject(row))).length, 20);
  assert.deepEqual(issues(() => expectContractArray([{}, {}], { maxIssues: 2 })
    .each(row => expectContractObject(row).required(["id", "id", "title", "done"]))), [
      { code: "MISSING_FIELD", path: "[0].id" }, { code: "MISSING_FIELD", path: "[0].title" },
    ]);
  // @ts-expect-error Returning promises from synchronous per-row checks is unsupported.
  assert.deepEqual(issues(() => expectContractArray([{}]).each(async () => { throw Error("secret"); })),
    [{ code: "CHECK_FAILED", path: "[0]" }]);
});

test("required own fields distinguish absent, null, blank and wrong-type values without invoking getters", () => {
  let reads = 0;
  const obj = { get id() { reads++; return "secret"; }, title: " ", done: null };
  expectContractObject(obj).required(["done"]).string("title");
  assert.deepEqual(issues(() => expectContractObject(obj).required(["id", "constructor"])),
    [{ code: "MISSING_FIELD", path: "id" }, { code: "MISSING_FIELD", path: "constructor" }]);
  assert.equal(reads, 0);
  assert.deepEqual(issues(() => expectContractObject(obj).boolean("done")),
    [{ code: "TYPE_MISMATCH", path: "done", expected: "boolean", actual: "null" }]);
  assert.deepEqual(issues(() => expectContractObject(obj).nonEmptyString("title")), [{ code: "EMPTY_STRING", path: "title" }]);
});

test("Rust duplicate IDs remain a v1 assertion failure with separately filtered issues", async () => {
  const [scenario] = defineContracts([{
    name: "Todo IDs", client, request: { path: "/todos/schema/duplicate-id", expectedStatus: 200 },
    body: "json", parse, report: { allowedFieldPaths: ["[*].id"] },
    assertResponse(data) { expectContractArray(data.todos).nonEmpty().uniqueBy("id"); },
  }]);
  validateContractScenario(scenario);
  await assert.rejects(runContractScenario(scenario), (error) => {
    assert.ok(error instanceof JsonContractScenarioError);
    assert.equal(error.failure.code, "RESPONSE_ASSERTION_FAILED");
    assert.deepEqual(getContractIssues(error), [{ code: "DUPLICATE_KEY", duplicateOf: 0, path: "[*].id" }]);
    const hidden = formatScenarioFailure("Todo IDs", error, { includeFieldPaths: false });
    assert.deepEqual(getContractIssues(hidden), [{ code: "DUPLICATE_KEY", duplicateOf: 0 }]);
    assert.doesNotMatch(JSON.stringify(hidden), /DUPLICATE_KEY|issues/);
    return true;
  });
});

test("Rust Serde supports flattened fields, renamed enum, omitted vs null and exact u64 string", async () => {
  const data: unknown = await client.get("/todos/wire", JSON.parse);
  expectContractObject(data).required(["todoId", "state", "note"]).nonEmptyString("todoId");
  assert.deepEqual(data, { todoId: "18446744073709551615", state: "in_progress", note: null });
});

test("one server change affects checkbox consumers independently of ID-only consumers", async () => {
  const pairs = await runContractMatrix({
    servers: [{ name: "added", value: "additive" }, { name: "changed", value: "renamed" }],
    consumers: [{ name: "List", value: false }, { name: "Checkbox", value: true }],
    check: ({ server, consumer }) => runContractScenario({
      name: consumer.name, client, body: "json", parse,
      request: { path: "/todos/schema/" + server.value, expectedStatus: 200 },
      assertResponse({ todos }) {
        expectContractArray(todos).nonEmpty().uniqueBy("id").each(row => {
          if (consumer.value) expectContractObject(row).boolean("completed");
        });
      },
    }),
  });
  const report = createContractReport(pairs, pairs, { requireNonEmptyPolicy: true });
  assert.equal(report.ok, false);
  assert.deepEqual(report.summary, { passed: 3, failed: 1, skipped: 0 });
  const failed = report.pairs.filter(pair => pair.kind !== "passed");
  assert.deepEqual(failed.map(pair => [pair.server, pair.consumer]), [["changed", "Checkbox"]]);
});
