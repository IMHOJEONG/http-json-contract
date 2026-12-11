import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createJsonContractClient,
  formatContractFailure,
  JsonContractError,
  type JsonContractRequestClient,
} from "http-json-contract";
import { parsePreferences } from "./preferences.ts";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const api = createJsonContractClient({ baseUrl });
const preferences = { locale: "en-US", emailNotifications: false };

const createPreferenceRequest = {
  path: "/preferences",
  method: "POST",
  headers: { "x-contract-client": "typescript" },
  json: preferences,
  expectedStatus: 201,
};

test("sends a JSON body and custom headers and parses the 201 response", async () => {
  const client: JsonContractRequestClient = {
    get: api.get,
    request: api.request,
    requestWithoutBody: api.requestWithoutBody,
  };
  const result = await client.request(createPreferenceRequest, parsePreferences);
  assert.deepEqual(result, preferences);
});

test("returns parsed data, status, and Location with a JSON response", async () => {
  const response = await api.requestWithMetadata(
    createPreferenceRequest,
    async (body) => parsePreferences(body),
  );
  assert.equal(response.data.emailNotifications, false);
  assert.deepEqual(response.data, preferences);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("location"), "/preferences");
});

test("detects a missing Location with the same 201 status and JSON data", async () => {
  const response = await api.requestWithMetadata(
    { ...createPreferenceRequest, path: "/preferences?omit_location=true" },
    parsePreferences,
  );
  assert.equal(response.status, 201);
  assert.deepEqual(response.data, preferences);
  assert.throws(
    () =>
      assert.equal(response.headers.get("location"), "/preferences", "Location"),
    {
      code: "ERR_ASSERTION",
      actual: null,
      expected: "/preferences",
      message: /Location/,
    },
  );
});

test("accepts an expected 422 with a problem+json body", async () => {
  const result = await api.request(
    { ...createPreferenceRequest, headers: {}, expectedStatus: 422 },
    JSON.parse,
  );
  assert.deepEqual(result, { code: "missing_client" });
});

test("accepts vendor +json media types with RFC subtype characters", async () => {
  const result = await api.get("/vendor-json", JSON.parse);
  assert.deepEqual(result, { code: "vendor_example" });
});

const duplicateContentTypes = {
  mixed: "application/json; charset=utf-8, text/plain",
  identical: "application/json; charset=utf-8, application/json; charset=utf-8",
  "after-quoted": 'application/json; profile="a,b", text/plain',
};

for (const [scenario, contentType] of Object.entries(duplicateContentTypes)) {
  test("rejects duplicate Content-Type values: " + scenario, async () => {
    const path = "/content-type/" + scenario;
    let parsed = false;
    await assert.rejects(
      api.get(path, (body) => {
        parsed = true;
        return JSON.parse(body);
      }),
      { code: "UNEXPECTED_CONTENT_TYPE", path, status: 200, contentType },
    );
    assert.equal(parsed, false);
  });
}

for (const [scenario, contentType] of Object.entries({
  "missing-value": "application/json; charset",
  "empty-value": "application/json; charset=",
  "after-value": 'application/json; profile="a,b" trailing',
})) {
  test("rejects malformed Content-Type parameters: " + scenario, async () => {
    const path = "/content-type/" + scenario;
    let parsed = false;
    await assert.rejects(
      api.get(path, (body) => {
        parsed = true;
        return JSON.parse(body);
      }),
      { code: "UNEXPECTED_CONTENT_TYPE", path, status: 200, contentType },
    );
    assert.equal(parsed, false);
  });
}

test("accepts RFC 9110 parameters, including quoted delimiters and an empty segment", async () => {
  const result = await api.get("/content-type/parameters", JSON.parse);
  assert.deepEqual(result, { code: "content_type_example" });
});

test("accepts a comma inside a quoted Content-Type parameter", async () => {
  const result = await api.get("/content-type/quoted", JSON.parse);
  assert.deepEqual(result, { code: "content_type_example" });
});

test("accepts an escaped quote before a comma in a Content-Type parameter", async () => {
  const result = await api.get("/content-type/escaped", JSON.parse);
  assert.deepEqual(result, { code: "content_type_example" });
});

test("reports the expected and actual status without including the query", async () => {
  await assert.rejects(
    api.request(
      {
        ...createPreferenceRequest,
        path: "/preferences?source=test",
        expectedStatus: 200,
      },
      parsePreferences,
    ),
    {
      name: "JsonContractError",
      code: "UNEXPECTED_STATUS",
      method: "POST",
      path: "/preferences",
      expectedStatus: 200,
      status: 201,
    },
  );
});

test("reports the media type when the server returns plain text", async () => {
  await assert.rejects(api.get("/health", JSON.parse), {
    code: "UNEXPECTED_CONTENT_TYPE",
    status: 200,
    contentType: /^text\/plain\b/,
  });
});

test("preserves the cause from an asynchronous consumer parser", async () => {
  const cause = new Error("invalid preferences");
  await assert.rejects(
    api.get("/preferences", async () => {
      throw cause;
    }),
    (error) => {
      assert.ok(error instanceof JsonContractError);
      assert.equal(error.code, "PARSER_ERROR");
      assert.equal(error.status, 200);
      assert.equal(error.cause, cause);
      return true;
    },
  );
});

test("reports a parser timeout separately from transport timeouts", { timeout: 3_000 }, async () => {
  const client = createJsonContractClient({ baseUrl, parserTimeoutMs: 25 });
  let rejectParser: ((reason: Error) => void) | undefined;
  const path = "/preferences";
  await assert.rejects(
    client.get(path, () => new Promise((_resolve, reject) => {
      rejectParser = reject;
    })),
    (error) => {
      assert.ok(error instanceof JsonContractError);
      assert.equal(error.phase, "parser");
      assert.deepEqual(formatContractFailure("GET /preferences", error), {
        testName: "GET /preferences",
        code: "TIMEOUT",
        phase: "parser",
        method: "GET",
        origin: new URL(baseUrl).origin,
        path,
        status: 200,
        expectedStatus: 200,
      });
      return true;
    },
  );
  assert.ok(rejectParser, "the parser started");
  rejectParser(new Error("late parser failure"));
  await new Promise<void>((resolve) => setImmediate(resolve));
});

test("returns parser results and preserves parser errors before the deadline", async () => {
  const client = createJsonContractClient({ baseUrl, parserTimeoutMs: 1_000 });
  assert.deepEqual(
    await client.get("/preferences", async (body) => parsePreferences(body)),
    await api.get("/preferences", parsePreferences),
  );

  const cause = new Error("parser rejected before timing out");
  await assert.rejects(client.get("/preferences", () => {
    throw cause;
  }), { code: "PARSER_ERROR", cause });
});

test("an enabled parser deadline still reports a stalled request as a transport timeout", async () => {
  const client = createJsonContractClient({ baseUrl, timeoutMs: 100, parserTimeoutMs: 15 });
  let parsed = false;
  await assert.rejects(client.get("/slow", () => {
    parsed = true;
  }), (error) => {
    assert.ok(error instanceof JsonContractError);
    assert.equal(error.code, "TIMEOUT");
    assert.equal(error.phase, undefined);
    return true;
  });
  assert.equal(parsed, false);
});

test("rejects invalid parserTimeoutMs values at client creation", () => {
  for (const parserTimeoutMs of [0, -1, 1.5, Infinity, NaN, 2_147_483_648]) {
    assert.throws(() => createJsonContractClient({ baseUrl, parserTimeoutMs }), {
      name: "RangeError",
      message: /parserTimeoutMs/,
    });
  }
});

test("reports JSON serialization errors before sending the request", async () => {
  await assert.rejects(
    api.request({ ...createPreferenceRequest, json: { big: 1n } }, JSON.parse),
    (error) => {
      assert.ok(error instanceof JsonContractError);
      assert.equal(error.code, "INVALID_REQUEST");
      assert.ok(error.cause instanceof TypeError);
      return true;
    },
  );
});

test("reports a timeout when the server does not send a response", async () => {
  const impatient = createJsonContractClient({ baseUrl, timeoutMs: 100 });
  await assert.rejects(impatient.get("/slow", JSON.parse), {
    code: "TIMEOUT",
    method: "GET",
    path: "/slow",
  });
});

test("reports a timeout after receiving the headers of a JSON response", async () => {
  const impatient = createJsonContractClient({ baseUrl, timeoutMs: 1_000 });
  await assert.rejects(impatient.get("/stalled-response", JSON.parse), {
    code: "TIMEOUT",
    path: "/stalled-response",
    status: 200,
    contentType: "application/json",
  });
});

test("reports a response body error before calling the consumer parser", async () => {
  let parsed = false;
  await assert.rejects(
    api.get("/corrupt-response", () => {
      parsed = true;
    }),
    (error) => {
      assert.ok(error instanceof JsonContractError);
      assert.equal(error.code, "RESPONSE_BODY_ERROR");
      assert.equal(error.status, 200);
      assert.equal(error.contentType, "application/json");
      assert.ok(error.cause instanceof Error);
      return true;
    },
  );
  assert.equal(parsed, false);
});

test("preserves Korean, emoji, and a literal replacement character in UTF-8 JSON", async () => {
  assert.equal(await api.get("/unicode-response", JSON.parse), "한글 😀 �");
});

test("rejects malformed UTF-8 before calling the JSON parser", async () => {
  let parsed = false;
  await assert.rejects(
    api.get("/invalid-utf8", (body) => {
      parsed = true;
      return JSON.parse(body);
    }),
    (error) => {
      assert.ok(error instanceof JsonContractError);
      assert.equal(error.code, "RESPONSE_BODY_ERROR");
      assert.equal(error.status, 200);
      assert.equal(error.contentType, "application/json");
      assert.match(error.message, /invalid UTF-8/);
      assert.ok(error.cause instanceof TypeError);
      return true;
    },
  );
  assert.equal(parsed, false);
});

test("accepts response bodies below and at the byte limit and rejects one byte over", async () => {
  const expected = "한글 😀 �";
  const byteLength = Buffer.byteLength(JSON.stringify(expected));
  const below = createJsonContractClient({ baseUrl, maxResponseBytes: byteLength + 1 });
  const exact = createJsonContractClient({ baseUrl, maxResponseBytes: byteLength });
  const over = createJsonContractClient({ baseUrl, maxResponseBytes: byteLength - 1 });

  assert.equal(await below.get("/unicode-response", JSON.parse), expected);
  assert.equal(await exact.get("/unicode-response", JSON.parse), expected);
  await assert.rejects(over.get("/unicode-response", JSON.parse), {
    code: "RESPONSE_TOO_LARGE",
    status: 200,
    path: "/unicode-response",
  });
});

test("stops reading an oversized stream before it ends or times out", async () => {
  const path = "/oversized-stream";
  const preview = await fetch(new URL(path, baseUrl), {
    signal: AbortSignal.timeout(1_000),
  });
  try {
    assert.equal(preview.headers.get("content-length"), null);
  } finally {
    await preview.body?.cancel();
  }

  const limited = createJsonContractClient({ baseUrl, maxResponseBytes: 12 });
  let parsed = false;
  await assert.rejects(
    limited.request({ path }, (body) => {
      parsed = true;
      return JSON.parse(body);
    }),
    {
      code: "RESPONSE_TOO_LARGE",
      status: 200,
      path,
      message: /12-byte limit/,
    },
  );
  assert.equal(parsed, false);
});

test("applies the byte limit to the decompressed gzip response", async () => {
  const expected = "한글 😀".repeat(24);
  const path = "/gzip-response";
  const exact = createJsonContractClient({
    baseUrl,
    maxResponseBytes: Buffer.byteLength(JSON.stringify(expected)),
  });
  const response = await exact.requestWithMetadata({ path }, JSON.parse);
  assert.equal(response.data, expected);
  assert.equal(response.headers.get("content-encoding"), "gzip");
  assert.equal(response.headers.get("content-length"), "36");

  const limited = createJsonContractClient({ baseUrl, maxResponseBytes: 64 });
  await assert.rejects(limited.requestWithMetadata({ path }, JSON.parse), {
    code: "RESPONSE_TOO_LARGE",
    status: 200,
    path,
  });
});

for (const mode of ["transport signal only", "with an active caller signal"] as const) {
  test(`honors the one-second limited body timeout during garbage collection ${mode}`, { timeout: 7_000 }, async (context) => {
    const collectGarbage = globalThis.gc;
    assert.ok(collectGarbage, "Run the tests with node --expose-gc");
    const caller = mode === "with an active caller signal" ? new AbortController() : undefined;
    const limited = createJsonContractClient({
      baseUrl,
      maxResponseBytes: 64,
      timeoutMs: 1_000,
    });
    const startedAt = performance.now();
    let collections = 0;
    const gcTimer = setInterval(() => {
      collectGarbage();
      collections++;
    }, 40);

    try {
      await assert.rejects(limited.request({ path: "/delayed-response", signal: caller?.signal }, JSON.parse), {
        code: "TIMEOUT",
        status: 200,
        path: "/delayed-response",
      });
    } finally {
      clearInterval(gcTimer);
    }

    const elapsedMs = Math.round(performance.now() - startedAt);
    context.diagnostic(
      `Body timeout (${mode}) returned in ${elapsedMs} ms after ${collections} forced collections`,
    );
    if (caller !== undefined) assert.equal(caller.signal.aborted, false);
    assert.ok(collections > 0, "Expected GC while reading the response body");
    assert.ok(
      elapsedMs >= 900 && elapsedMs < 3_000,
      `Expected a one-second body timeout, got ${elapsedMs} ms`,
    );
  });
}

test("rejects invalid maxResponseBytes values at client creation", () => {
  for (const maxResponseBytes of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => createJsonContractClient({ baseUrl, maxResponseBytes }), {
      name: "RangeError",
      message: "maxResponseBytes must be a positive safe integer",
    });
  }
});
