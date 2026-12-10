import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient } from "http-json-contract";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");

const cases = [
  { path: "/stalled-status", code: "UNEXPECTED_STATUS", status: 502, empty: false },
  { path: "/stalled-media-type", code: "UNEXPECTED_CONTENT_TYPE", status: 200, empty: false },
  { path: "/oversized-stream", code: "UNEXPECTED_RESPONSE_BODY", status: 200, empty: true },
];

for (const { path, code, status, empty } of cases) {
  test(`reports ${code} before an unread response clone can finish`, { timeout: 6_000 }, async (context) => {
    const fetch = globalThis.fetch;
    const held: { clone?: Response; signal?: AbortSignal } = {};
    context.mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) => {
      const response = await fetch(...args);
      held.signal = args[1]?.signal ?? undefined;
      held.clone = response.clone();
      return response;
    });

    const client = createJsonContractClient({ baseUrl, timeoutMs: 3_000 });
    try {
      const request = empty ? client.requestWithoutBody({ path }) : client.get(path, JSON.parse);
      await assert.rejects(request, { code, path, status });
      assert.ok(held.signal, "Fetch received the request timeout signal");
      assert.equal(held.signal.aborted, false, "The contract error must precede the timeout");
    } finally {
      await held.clone?.body?.cancel().catch(() => {});
    }
    assert.equal(held.signal.aborted, false, "Cancelling both branches must release the stream before the timeout");
  });
}
