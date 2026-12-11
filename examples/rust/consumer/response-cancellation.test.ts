import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient, formatContractFailure } from "http-json-contract";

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

test("does not serialize a body or call Fetch for an already cancelled request", async (context) => {
  const fetch = context.mock.method(globalThis, "fetch");
  const api = createJsonContractClient({ baseUrl });
  let serialized = false;
  await assert.rejects(api.request({
    path: "/preferences",
    method: "POST",
    signal: AbortSignal.abort(),
    json: { toJSON() { serialized = true; throw new Error("unexpected serialization"); } },
  }, JSON.parse), {
    code: "REQUEST_FAILED",
    aborted: true,
  });
  assert.equal(serialized, false);
  assert.equal(fetch.mock.callCount(), 0);
});

test("reports caller cancellation before headers without exposing the abort reason", async () => {
  const controller = new AbortController();
  const api = createJsonContractClient({ baseUrl });
  const request = api.request({ path: "/slow", signal: controller.signal }, JSON.parse);
  controller.abort(new DOMException("abort-reason-fixture", "TimeoutError"));

  await assert.rejects(request, (error) => {
    assert.deepEqual(formatContractFailure("GET slow", error), {
      testName: "GET slow",
      code: "REQUEST_FAILED",
      method: "GET",
      path: "/slow",
      origin: new URL(baseUrl).origin,
      expectedStatus: 200,
      status: undefined,
      aborted: true,
    });
    return true;
  });
});

for (const mode of ["JSON", "limited JSON", "empty"] as const) {
  test(`reports caller cancellation during ${mode} response body reads`, async (context) => {
    const controller = new AbortController();
    const fetch = globalThis.fetch;
    context.mock.method(globalThis, "fetch", async (...args: Parameters<typeof fetch>) => {
      const response = await fetch(...args);
      setImmediate(() => controller.abort());
      return response;
    });
    const api = createJsonContractClient({ baseUrl, maxResponseBytes: mode === "limited JSON" ? 16 : undefined });
    const request = { path: "/stalled-response", signal: controller.signal };
    const result = mode === "empty" ? api.requestWithoutBody(request) : api.request(request, JSON.parse);
    await assert.rejects(result, { code: "REQUEST_FAILED", status: 200, aborted: true });
  });
}

test("reports the client timeout when a caller signal stays active", async () => {
  const controller = new AbortController();
  const api = createJsonContractClient({ baseUrl, timeoutMs: 100 });
  await assert.rejects(api.request({ path: "/slow", signal: controller.signal }, JSON.parse), (error) => {
    const report = formatContractFailure("GET slow", error);
    assert.equal(report.code, "TIMEOUT");
    assert.equal("aborted" in report, false);
    return true;
  });
  assert.equal(controller.signal.aborted, false);
});

for (const completion of ["success", "failure"] as const) {
  test(`cancels a pending parser before its late ${completion}`, { timeout: 3_000 }, async () => {
    const controller = new AbortController();
    const client = createJsonContractClient({ baseUrl, parserTimeoutMs: completion === "failure" ? 2_000 : undefined });
    let notifyStarted!: () => void;
    const started = new Promise<void>((resolve) => { notifyStarted = resolve; });
    let settleParser!: () => void;
    const request = client.request({ path: "/preferences", signal: controller.signal }, () => {
      return new Promise<string>((resolve, reject) => {
        settleParser = completion === "success"
          ? () => resolve("late parser result")
          : () => reject(new Error("late parser failure"));
        notifyStarted();
      });
    });
    await started;
    const reason = new Error("abort-reason-fixture");
    controller.abort(reason);
    try {
      await assert.rejects(request, (error) => {
        assert.deepEqual(formatContractFailure("parse preferences", error), {
          testName: "parse preferences",
          code: "REQUEST_FAILED",
          method: "GET",
          path: "/preferences",
          origin: new URL(baseUrl).origin,
          expectedStatus: 200,
          status: 200,
          phase: "parser",
          aborted: true,
        });
        assert.ok(error instanceof Error);
        assert.equal(error.cause, reason);
        return true;
      });
    } finally {
      settleParser();
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  });
}

test("keeps the transport timeout separate from a pending parser", { timeout: 3_000 }, async (context) => {
  const transport = new AbortController();
  const caller = new AbortController();
  context.mock.method(AbortSignal, "timeout", () => transport.signal);
  const client = createJsonContractClient({ baseUrl });
  const result = await client.request({ path: "/preferences", signal: caller.signal }, async (body) => {
    transport.abort(new DOMException("transport expired", "TimeoutError"));
    await new Promise<void>((resolve) => setImmediate(resolve));
    return JSON.parse(body);
  });
  assert.equal(caller.signal.aborted, false);
  assert.equal(result.locale, "ko-KR");
});

test("retains a parser timeout that occurs before caller cancellation", { timeout: 3_000 }, async () => {
  const caller = new AbortController();
  const client = createJsonContractClient({ baseUrl, parserTimeoutMs: 25 });
  await assert.rejects(client.request({ path: "/preferences", signal: caller.signal }, () => new Promise(() => {})), {
    code: "TIMEOUT", phase: "parser", status: 200,
  });
  assert.equal(caller.signal.aborted, false);
  caller.abort();
});

for (const [first, sharedReason] of [
  ["caller", false], ["timeout", false], ["caller", true], ["timeout", true],
] as const) {
  test(`classifies ${first}-first cancellation with ${sharedReason ? "shared" : "distinct"} reasons`, async (context) => {
    const caller = new AbortController();
    const timeout = new AbortController();
    context.mock.method(AbortSignal, "timeout", () => timeout.signal);
    context.mock.method(globalThis, "fetch", async (_request: Request, options: RequestInit) => {
      const reasons = { caller, timeout };
      const firstReason = new DOMException("first", "TimeoutError");
      const secondReason = sharedReason ? firstReason : new DOMException("second", "TimeoutError");
      reasons[first].abort(firstReason);
      reasons[first === "caller" ? "timeout" : "caller"].abort(secondReason);
      options.signal?.throwIfAborted();
      throw new Error("Fetch signal did not abort");
    });

    const api = createJsonContractClient({ baseUrl });
    await assert.rejects(api.request({ path: "/slow", signal: caller.signal }, JSON.parse), (error) => {
      const report = formatContractFailure("GET slow", error);
      assert.equal(report.code, first === "caller" ? "REQUEST_FAILED" : "TIMEOUT");
      assert.equal("aborted" in report, first === "caller");
      return true;
    });
  });
}
