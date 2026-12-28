import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ContractConfigurationError, createContractReport, createJsonContractClient, JsonContractScenarioError, runContractScenario, runContractScenarioWithOptions,
  type JsonContractScenario,
} from "http-json-contract";
import { parsePreferences } from "./preferences.ts";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const client = createJsonContractClient({ baseUrl });
const validScenario: JsonContractScenario = {
  name: "preferences response",
  client,
  request: { path: "/preferences", expectedStatus: 200 },
  body: "json",
  parse: JSON.parse,
};

const invalidScenarios = [
  { name: "omitted request options", field: "request", request: undefined },
  { name: "omitted status", field: "expectedStatus", request: { path: "/preferences" } },
  { name: "string status", field: "expectedStatus", request: { path: "/preferences", expectedStatus: "200" } },
  { name: "fractional status", field: "expectedStatus", request: { path: "/preferences", expectedStatus: 200.5 } },
  { name: "informational status", field: "expectedStatus", request: { path: "/preferences", expectedStatus: 103 } },
  { name: "out-of-range status", field: "expectedStatus", request: { path: "/preferences", expectedStatus: 600 } },
  { name: "unknown body mode", field: "body", body: "text" },
  { name: "missing JSON parser", field: "parse", parse: undefined },
  { name: "parser in empty mode", field: "parse", body: "empty", request: { path: "/empty-response", expectedStatus: 200 } },
  { name: "an empty check list", field: "assertResponse", assertResponse: [] },
  { name: "a blank check", field: "assertResponse", assertResponse: [{ name: "  ", check() {} }] },
  { name: "a missing check", field: "assertResponse", assertResponse: [{ name: "Missing" }] },
  { name: "duplicate checks", field: "assertResponse", assertResponse: Array(2).fill({ name: "Same", check() {} }) },
  { name: "a non-function response assertion", field: "assertResponse", assertResponse: true },
  { name: "a response assertion in empty mode", field: "assertResponse", body: "empty", parse: undefined, assertResponse() {} },
  { name: "an assertion timeout without an assertion", field: "assertionTimeoutMs", assertionTimeoutMs: 100 },
  { name: "an assertion mode without an assertion", field: "assertResponse", assertionMode: "all" },
  { name: "an unknown assertion mode", field: "assertResponse", assertionMode: "any", assertResponse() {} },
  { name: "a zero assertion timeout", field: "assertionTimeoutMs", assertionTimeoutMs: 0, assertResponse() {} },
  { name: "a fractional assertion timeout", field: "assertionTimeoutMs", assertionTimeoutMs: 1.5, assertResponse() {} },
  { name: "an assertion timeout above the timer range", field: "assertionTimeoutMs", assertionTimeoutMs: 2_147_483_648, assertResponse() {} },
  { name: "a non-record header expectation", field: "expectedResponseHeaders", expectedResponseHeaders: [["Location", "/preferences"]] },
  { name: "a non-string header expectation", field: "expectedResponseHeaders", expectedResponseHeaders: { Location: 10 } },
  { name: "an invalid header name", field: "expectedResponseHeaders", expectedResponseHeaders: { "invalid name": "value" } },
  { name: "a duplicate header expectation", field: "expectedResponseHeaders", expectedResponseHeaders: { Location: "first", location: "second" } },
  { name: "an invalid header value", field: "expectedResponseHeaders", expectedResponseHeaders: { Location: "fixture-value\r\nsecond" } },
  { name: "a JSON header expectation on a client without metadata", field: "client", expectedResponseHeaders: { Location: "/preferences" }, client: { request: client.request } },
  { name: "a JSON scenario without a client", field: "client", client: undefined },
  { name: "an empty-body scenario on a client without that method", field: "client", body: "empty", parse: undefined, client: { request: client.request } },
];

for (const { name, field, assertionMode, ...overrides } of invalidScenarios) {
  test(`rejects a JavaScript scenario with ${name} before performing I/O`, async (context) => {
    const fetch = context.mock.method(globalThis, "fetch");
    const scenario = { ...validScenario, ...overrides } as unknown as JsonContractScenario;
    await assert.rejects(runContractScenarioWithOptions(scenario, { assertionMode: assertionMode as "all" }), (error) => {
      assert.ok(error instanceof TypeError);
      assert.ok(error instanceof ContractConfigurationError);
      assert.equal(error.name, "TypeError");
      assert.equal(error.code, "INVALID_CONTRACT_CONFIGURATION");
      assert.equal(error.scope, "scenario");
      assert.equal(error.field, field);
      return true;
    });
    assert.equal(fetch.mock.callCount(), 0);
  });
}

type TodoList = { todos: { id: number; completed: boolean }[] };

function parseTodos(body: string): TodoList {
  return JSON.parse(body) as TodoList;
}

test("a typed response assertion accepts added fields from Rust", async () => {
  await runContractScenario({
    name: "additive Todo response",
    client,
    request: { path: "/todos/schema/additive", expectedStatus: 200 },
    body: "json",
    parse: async (body) => parseTodos(body),
    expectedResponseHeaders: { "content-type": "application/json" },
    async assertResponse(data) {
      const completionStates: boolean[] = data.todos.map((todo) => todo.completed);
      assert.deepEqual(completionStates, [true, false]);
    },
  });
});

for (const variant of ["renamed", "string-completed", "null-completed", "missing-completed"]) {
  test(`detects a behavior change after successfully parsing the ${variant} JSON`, async () => {
    let assertions = 0;
    await assert.rejects(runContractScenario({
      name: "Todo checkbox states",
      client,
      request: { path: `/todos/schema/${variant}?trace=fixture-query`, expectedStatus: 200 },
      body: "json",
      parse: parseTodos,
      report: { pathTemplate: "/todos/schema/:variant" },
      assertResponse(data) {
        assertions++;
        assert.deepEqual(data.todos.map(({ completed }) => completed), [true, false], "fixture-assertion-message");
      },
    }), (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      assert.deepEqual(error.failure, {
        testName: "Todo checkbox states",
        code: "RESPONSE_ASSERTION_FAILED",
        phase: "assertion",
        method: "GET",
        path: "/todos/schema/:variant",
        expectedStatus: 200,
        status: 200,
      });
      assert.deepEqual(JSON.parse(error.message), error.failure);
      assert.equal(error.cause, undefined);
      return true;
    });
    assert.equal(assertions, 1);
  });
}

test("awaits a rejected async assertion and omits its message and cause", async () => {
  await assert.rejects(runContractScenario({
    ...creation,
    async assertResponse() {
      await Promise.resolve();
      throw new Error("fixture-async-assertion-message");
    },
  }), (error) => {
    assert.ok(error instanceof JsonContractScenarioError);
    assert.equal(error.failure.code, "RESPONSE_ASSERTION_FAILED");
    assert.equal(error.message.includes("fixture-async-assertion-message"), false);
    assert.equal(error.cause, undefined);
    return true;
  });
});

for (const [interruption, lateCompletion] of [
  ["cancel", "resolve"], ["cancel", "reject"], ["timeout", "reject"],
] as const) {
  test(`ends an async assertion on ${interruption} before a late ${lateCompletion}`, { timeout: 5_000 }, async () => {
    const controller = new AbortController();
    const timedOut = interruption === "timeout";
    let notifyStarted!: () => void;
    const started = new Promise<void>((resolve) => { notifyStarted = resolve; });
    let settleAssertion!: () => void;
    const result = runContractScenario({
      ...validScenario,
      client,
      request: { path: "/preferences?trace=fixture-assertion-query", expectedStatus: 200, signal: controller.signal },
      expectedResponseHeaders: { "content-type": "application/json" },
      assertionTimeoutMs: timedOut ? 25 : undefined,
      assertResponse() {
        return new Promise<void>((resolve, reject) => {
          settleAssertion = lateCompletion === "resolve" ? resolve : () => reject(new Error("fixture-late-assertion"));
          notifyStarted();
        });
      },
    });
    const checked = assert.rejects(result, (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      assert.deepEqual(error.failure, {
        testName: validScenario.name,
        code: timedOut ? "TIMEOUT" : "REQUEST_FAILED",
        phase: "assertion",
        method: "GET",
        path: "/preferences",
        expectedStatus: 200,
        status: 200,
        ...(timedOut ? {} : { aborted: true }),
      });
      assert.deepEqual(JSON.parse(error.message), error.failure);
      assert.equal(error.cause, undefined);
      return true;
    });
    try {
      await Promise.race([started, checked]);
      if (!timedOut) controller.abort(new Error("fixture-assertion-cancellation"));
      await checked;
      assert.equal(controller.signal.aborted, !timedOut);
    } finally {
      settleAssertion?.();
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  });
}

test("starts the assertion timeout after the parser completes", { timeout: 5_000 }, async () => {
  // Parsing must outlast the entire assertion budget. Leave room for CI scheduling
  // inside the assertion, where even a synchronous check can be preempted.
  const assertionTimeoutMs = 100;
  const events: string[] = [];
  await runContractScenario({
    ...validScenario,
    async parse(body) {
      await new Promise<void>((resolve) => setTimeout(resolve, 2 * assertionTimeoutMs));
      const preferences = parsePreferences(body);
      events.push("parsed");
      return preferences;
    },
    assertionTimeoutMs,
    assertResponse(data) {
      assert.equal(data.emailNotifications, false);
      events.push("asserted");
    },
  });
  assert.deepEqual(events, ["parsed", "asserted"]);
});

test("an untyped predicate returning false cannot pass as a response assertion", async () => {
  await assert.rejects(runContractScenario({
    ...validScenario,
    assertResponse: () => false,
  } as unknown as JsonContractScenario), (error) => {
    assert.ok(error instanceof JsonContractScenarioError);
    assert.equal(error.failure.code, "RESPONSE_ASSERTION_FAILED");
    return true;
  });
});

test("reports a parser rejection structurally without running the response assertion", async () => {
  let asserted = false;
  await assert.rejects(runContractScenario({
    ...validScenario,
    parse() { throw new Error("fixture-parser-message"); },
    assertResponse() { asserted = true; },
  }), (error) => {
    assert.ok(error instanceof JsonContractScenarioError);
    assert.equal(error.failure.code, "PARSER_ERROR");
    assert.deepEqual(JSON.parse(error.message), error.failure);
    assert.equal(error.message.includes("fixture-parser-message"), false);
    assert.equal(error.cause, undefined);
    return true;
  });
  assert.equal(asserted, false);
});

const creation = {
  name: "create preferences",
  client,
  request: {
    path: "/preferences",
    method: "POST",
    expectedStatus: 201,
    headers: { "x-contract-client": "typescript" },
    json: { locale: "en-US", emailNotifications: false },
  },
  body: "json",
  parse: parsePreferences,
} as const;

test("checks response headers case-insensitively for JSON and HEAD scenarios", async () => {
  await runContractScenario({ ...creation, expectedResponseHeaders: { LoCaTiOn: " /preferences " } });
  await runContractScenario({
    name: "document metadata",
    client,
    request: { path: "/documents", method: "HEAD", expectedStatus: 200 },
    body: "empty",
    expectedResponseHeaders: { ETag: '"docs-v1"', "Cache-Control": "max-age=60" },
  });
});

for (const { query, code } of [
  { query: "omit_location=true", code: "MISSING_RESPONSE_HEADER" },
  { query: "location_with_query=true", code: "UNEXPECTED_RESPONSE_HEADER" },
]) {
  test(`reports ${code} without including either header value or the request query`, async () => {
    let parserCalls = 0;
    const scenario: JsonContractScenario = {
      ...creation,
      request: { ...creation.request, path: `/preferences?${query}&trace=fixture-request-query` },
      expectedResponseHeaders: { Location: "/preferences?token=fixture-expected-location-value" },
      parse(body: string) {
        parserCalls++;
        return parsePreferences(body);
      },
    };
    await assert.rejects(runContractScenario(scenario), (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      assert.deepEqual(error.failure, {
        testName: "create preferences",
        code,
        method: "POST",
        path: "/preferences",
        expectedStatus: 201,
        status: 201,
        headerName: "location",
      });
      assert.deepEqual(JSON.parse(error.message), error.failure);
      assert.equal(error.cause, undefined);
      return true;
    });
    assert.equal(parserCalls, 1);
  });
}

for (const [variant, cacheControlCode] of [
  ["missing", "MISSING_RESPONSE_HEADER"],
  ["mixed", "UNEXPECTED_RESPONSE_HEADER"],
] as const) {
  test(`reports every required header violation from a real Rust ${variant} response`, async () => {
    await assert.rejects(runContractScenario({
      name: "document cache headers",
      client,
      request: { path: `/documents/cache-headers/${variant}`, method: "HEAD", expectedStatus: 200 },
      body: "empty",
      expectedResponseHeaders: { ETag: '"docs-v1"', "Cache-Control": "max-age=60" },
    }), (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      const failure = {
        testName: "document cache headers",
        code: cacheControlCode,
        headerName: "cache-control",
        method: "HEAD",
        path: `/documents/cache-headers/${variant}`,
        expectedStatus: 200,
        status: 200,
        headerFailures: [
          { code: cacheControlCode, headerName: "cache-control" },
          { code: "MISSING_RESPONSE_HEADER", headerName: "etag" },
        ],
      };
      assert.deepEqual(error.failure, failure);
      assert.deepEqual(JSON.parse(error.message), failure);
      const pair = { server: "Rust", consumer: "TypeScript" };
      const report = createContractReport([{ ...pair, ok: false, error }], [pair]);
      assert.deepEqual(report.pairs, [{ ...pair, required: true, kind: "failed", failure }]);
      assert.doesNotMatch(JSON.stringify(report), /max-age|docs-v1/);
      return true;
    });
  });
}

for (const cause of ["timeout", "abort"]) {
  test("named checks stop after " + cause + " even if a pending check resolves later", { timeout: 5000 }, async () => {
    const controller = new AbortController();
    let resume!: () => void;
    let later = false;
    await assert.rejects(runContractScenario({
      ...validScenario, body: "json", parse: parsePreferences,
      request: { path: "/preferences", expectedStatus: 200, signal: controller.signal },
      assertionTimeoutMs: cause === "timeout" ? 25 : undefined,
      assertResponse: [
        { name: "Pending", check() {
          if (cause === "abort") controller.abort();
          return new Promise<void>((resolve) => { resume = resolve; });
        } },
        { name: "Later", check() { later = true; } },
      ],
    }), (error) => {
      assert.ok(error instanceof JsonContractScenarioError);
      assert.equal(error.failure.code, cause === "timeout" ? "TIMEOUT" : "REQUEST_FAILED");
      assert.ok("assertionName" in error.failure && error.failure.assertionName === "Pending");
      return true;
    });
    resume();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(later, false);
  });
}

test("a parser cannot remove a validated check while the request is pending", async () => {
  const checks = [{ name: "Retained", check() { throw new Error("private"); } }];
  await assert.rejects(runContractScenario({
    ...validScenario, body: "json",
    parse(raw) {
      checks.length = 0;
      return parsePreferences(raw);
    },
    assertResponse: checks,
  }), (error) => {
    assert.ok(error instanceof JsonContractScenarioError);
    assert.ok("assertionName" in error.failure && error.failure.assertionName === "Retained");
    return true;
  });
});
