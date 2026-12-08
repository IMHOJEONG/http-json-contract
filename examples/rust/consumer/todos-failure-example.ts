import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient } from "http-json-contract";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const api = createJsonContractClient({ baseUrl });

for (const view of ["compact", "full"]) {
  test(`GET /todos (${view})`, async () => {
    await api.get(`/todos?${new URLSearchParams({ view })}`, JSON.parse);
  });
}
