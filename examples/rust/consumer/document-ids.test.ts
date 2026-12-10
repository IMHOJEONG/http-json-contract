import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient, formatContractFailure, parseWithSchema } from "http-json-contract";
import { z } from "zod";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const api = createJsonContractClient({ baseUrl });
const numericPath = "/documents/ids/numeric";
const expectedIds = ["9007199254740991", "9007199254740992", "9007199254740993"];

test("a number schema accepts two distinct Rust u64 IDs that round to the same number", async () => {
  const parseNumbers = parseWithSchema(z.array(z.object({ id: z.number() })));
  const documents = await api.get(numericPath, (body) => {
    const wireIds = Array.from(body.matchAll(/"id"\s*:\s*(\d+)(?=\s*[,}])/g), (match) => match[1]);
    assert.deepEqual(wireIds, expectedIds, "Rust serialized the three distinct u64 values as numbers");
    return parseNumbers(body);
  });
  assert.deepEqual(documents.map(({ id }) => id), [
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
    Number.MAX_SAFE_INTEGER + 1,
  ]);
});

test("a safe integer schema reports both unsafe Rust u64 IDs", async () => {
  const parseSafeIntegers = parseWithSchema(z.array(z.object({ id: z.int().nonnegative() })));
  await assert.rejects(api.get(numericPath, parseSafeIntegers), (error) => {
    const report = formatContractFailure("GET numeric document IDs", error);
    assert.deepEqual(report, {
      testName: "GET numeric document IDs",
      code: "PARSER_ERROR",
      method: "GET",
      path: numericPath,
      origin: new URL(baseUrl).origin,
      expectedStatus: 200,
      status: 200,
      phase: "schema",
      fieldPaths: ["[1].id", "[2].id"],
    });
    return true;
  });
});

test("preserves Rust u64 IDs as decimal strings and rejects numeric IDs", async () => {
  const parseStringIds = parseWithSchema(z.array(z.object({ id: z.string().regex(/^(0|[1-9]\d*)$/) })));
  const documents = await api.get("/documents/ids", parseStringIds);
  assert.deepEqual(documents.map(({ id }) => id), expectedIds);
  await assert.rejects(api.get(numericPath, parseStringIds), { code: "PARSER_ERROR", phase: "schema" });
});
