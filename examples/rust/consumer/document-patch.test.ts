import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient, parseWithSchema } from "http-json-contract";
import { z } from "zod";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const api = createJsonContractClient({ baseUrl });
const parse = parseWithSchema(z.object({ summary: z.string().nullable() }));

test("omitting summary in a PATCH preserves its value", async () => {
  const result = await api.request({ path: "/documents/42", method: "PATCH", json: {} }, parse);
  assert.deepEqual(result, { summary: "Intro" });
});

test("setting summary to null in a PATCH clears its value", async () => {
  const result = await api.request({
    path: "/documents/42",
    method: "PATCH",
    json: { summary: null },
  }, parse);
  assert.deepEqual(result, { summary: null });
});
