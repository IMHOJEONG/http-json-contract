import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient, runContractScenario, type JsonContractScenario } from "http-json-contract";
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
  { name: "omitted status", request: { path: "/preferences" } },
  { name: "string status", request: { path: "/preferences", expectedStatus: "200" } },
  { name: "fractional status", request: { path: "/preferences", expectedStatus: 200.5 } },
  { name: "informational status", request: { path: "/preferences", expectedStatus: 103 } },
  { name: "out-of-range status", request: { path: "/preferences", expectedStatus: 600 } },
  { name: "unknown body mode", body: "text" },
  { name: "missing JSON parser", parse: undefined },
  { name: "parser in empty mode", body: "empty", request: { path: "/empty-response", expectedStatus: 200 } },
  { name: "a non-record header expectation", expectedResponseHeaders: [["Location", "/preferences"]] },
  { name: "a non-string header expectation", expectedResponseHeaders: { Location: 10 } },
  { name: "an invalid header name", expectedResponseHeaders: { "invalid name": "value" } },
  { name: "a duplicate header expectation", expectedResponseHeaders: { Location: "first", location: "second" } },
  { name: "an invalid header value", expectedResponseHeaders: { Location: "fixture-value\r\nsecond" } },
  { name: "a JSON header expectation on a client without metadata", expectedResponseHeaders: { Location: "/preferences" }, client: { request: client.request } },
];

for (const { name, ...overrides } of invalidScenarios) {
  test(`rejects a JavaScript scenario with ${name} before performing I/O`, async (context) => {
    const fetch = context.mock.method(globalThis, "fetch");
    const scenario = { ...validScenario, ...overrides } as unknown as JsonContractScenario;
    await assert.rejects(runContractScenario(scenario), TypeError);
    assert.equal(fetch.mock.callCount(), 0);
  });
}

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
      assert.ok(error instanceof Error);
      assert.deepEqual(JSON.parse(error.message), {
        testName: "create preferences",
        code,
        method: "POST",
        path: "/preferences",
        expectedStatus: 201,
        status: 201,
        headerName: "location",
      });
      assert.equal(error.cause, undefined);
      return true;
    });
    assert.equal(parserCalls, 1);
  });
}
