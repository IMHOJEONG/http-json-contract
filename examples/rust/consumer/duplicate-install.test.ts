import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createJsonContractClient as legacyClient } from "legacy-hjc";
import * as api from "http-json-contract";

const manifest = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const packageName = Object.keys(manifest.dependencies).find(name => /(^|\/)http-json-contract$/.test(name))!;

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl);
const request = { path: "/preferences?trace=private-query", expectedStatus: 201 };
const scenario = { name: "Status", request, body: "json", parse: JSON.parse } as const;

test("the v0.1.7 client retains HTTP failure codes in a v0.1.8 scenario", async () => {
  await assert.rejects(api.runContractScenario({ ...scenario, client: legacyClient({ baseUrl }) }), (error) => {
    const failure = api.formatScenarioFailure("HTTP", error);
    assert.equal(failure.code, "UNEXPECTED_STATUS");
    assert.equal(failure.status, 200);
    assert.equal(failure.path, "/preferences");
    assert.doesNotMatch(JSON.stringify(failure), /private-query/);
    return true;
  });
});

test("another installation preserves HTTP status, diagnostics and flow errors without copying raw values", async (t) => {
  const dir = mkdtempSync(join(import.meta.dirname, "nested-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  const entry = import.meta.resolve(packageName);
  cpSync(fileURLToPath(new URL(".", entry)), dir, { recursive: true });
  const other: typeof api = await import(pathToFileURL(join(dir, "index.js")).href);
  assert.notEqual(other.JsonContractError, api.JsonContractError);
  const client = other.createJsonContractClient({ baseUrl });
  await assert.rejects(api.runContractScenario({ ...scenario, client }), (error) => {
    const failure = other.formatScenarioFailure("HTTP", error);
    assert.equal(failure.code, "UNEXPECTED_STATUS");
    assert.equal(failure.status, 200);
    return true;
  });
  await assert.rejects(other.runContractFlow([{
    name: "Read", run: () => api.runContractScenario({
      ...scenario, client, request: { ...request, expectedStatus: 200 },
      assertResponse() { other.expectContract("private-body").at("private-key").toBeBoolean(); },
    }),
  }]), (error) => {
    const pair = { server: "Rust", consumer: "TS" };
    const report = api.createContractReport([{ ...pair, ok: false, error }], [pair], { includeFieldPaths: false });
    const row = report.pairs[0];
    assert.ok(row?.kind === "failed" && row.failure.code === "RESPONSE_ASSERTION_FAILED");
    assert.deepEqual(api.getAssertionDetails(row.failure).diagnostic, { code: "TYPE_MISMATCH", expected: "boolean", actual: "string" });
    assert.doesNotMatch(JSON.stringify(report), /private-/);
    return true;
  });
});

test("direct formatting of v0.1.7 errors preserves status and never trusts foreign paths", async () => {
  await assert.rejects(legacyClient({ baseUrl }).request(request, JSON.parse), (error) => {
    const http = api.formatContractFailure("Direct", error);
    assert.equal(http.code, "UNEXPECTED_STATUS");
    assert.equal(http.status, 200);
    assert.equal(http.expectedStatus, 201);
    assert.equal(http.path, "[redacted]");
    assert.equal(http.origin, undefined);
    const formatted = api.formatScenarioFailure("Direct", error, { pathTemplate: "/:resource" });
    assert.deepEqual(formatted, { ...http, path: "/:resource" });
    assert.doesNotMatch(JSON.stringify(formatted), /private-query|preferences/);
    return true;
  });
  const foreign = Object.assign(new Error("private"), { name: "JsonContractError", code: "TIMEOUT" });
  assert.equal(api.formatContractFailure("Other", foreign).code, "UNKNOWN_ERROR");
});

test("published v0.1.9 consumers can swap in the new runner without changing their parser", async () => {
  const previous = await import("previous-hjc");
  const [input] = previous.defineContracts([{
    name: "Upgrade", client: previous.createJsonContractClient({ baseUrl: baseUrl! }),
    body: "json", request: { path: "/todos/schema/duplicate-id", expectedStatus: 200 },
    parse: (body: string): { todos: unknown[] } => JSON.parse(body),
    assertResponse(data) { previous.expectContractArray(data.todos).nonEmpty().uniqueBy("id"); },
  }]);
  for (const run of [previous.runContractScenario, api.runContractScenario]) {
    await assert.rejects(run(input), error => {
      const failure = api.formatScenarioFailure("Upgrade", error);
      assert.equal(failure.code, "RESPONSE_ASSERTION_FAILED");
      assert.deepEqual(api.getContractIssues(failure), [{ code: "DUPLICATE_KEY", path: "[1].id", duplicateOf: 0 }]);
      return true;
    });
  }
});
