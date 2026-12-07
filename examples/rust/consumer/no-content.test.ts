import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient } from "http-json-contract";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const api = createJsonContractClient({ baseUrl });

test("checks the status and headers of a 204 DELETE response", async () => {
  const response = await api.requestWithoutBody({
    path: "/documents/42",
    method: "DELETE",
    expectedStatus: 204,
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
});

test("checks representation headers from HEAD without parsing JSON", async () => {
  const response = await api.requestWithoutBody({
    path: "/documents",
    method: "HEAD",
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("ETag"), '"docs-v1"');
  assert.equal(response.headers.get("cache-control"), "max-age=60");
});

test("accepts a 200 response with an empty body", async () => {
  const response = await api.requestWithoutBody({ path: "/empty-response" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-length"), "0");
});

test("reports a status mismatch for a response without a body", async () => {
  await assert.rejects(
    api.requestWithoutBody({ path: "/documents/42", method: "DELETE" }),
    { code: "UNEXPECTED_STATUS", expectedStatus: 200, status: 204 },
  );
});

test("reports a JSON response where the contract expects no body", async () => {
  await assert.rejects(api.requestWithoutBody({ path: "/documents" }), {
    code: "UNEXPECTED_RESPONSE_BODY",
    method: "GET",
    path: "/documents",
    status: 200,
  });
});

test("distinguishes a broken response stream from a nonempty body", async () => {
  await assert.rejects(api.requestWithoutBody({ path: "/corrupt-response" }), {
    code: "RESPONSE_BODY_ERROR",
    path: "/corrupt-response",
    status: 200,
  });
});

test("reports a timeout when the body stalls after the HTTP 200 headers", async () => {
  const impatient = createJsonContractClient({ baseUrl, timeoutMs: 1_000 });
  await assert.rejects(
    impatient.requestWithoutBody({ path: "/stalled-response" }),
    { code: "TIMEOUT", path: "/stalled-response", status: 200 },
  );
});
