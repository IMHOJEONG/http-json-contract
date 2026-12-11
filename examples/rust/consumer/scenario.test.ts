import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient, runContractScenario, type JsonContractScenario } from "http-json-contract";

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
];

for (const { name, ...overrides } of invalidScenarios) {
  test(`rejects a JavaScript scenario with ${name} before performing I/O`, async (context) => {
    const fetch = context.mock.method(globalThis, "fetch");
    const scenario = { ...validScenario, ...overrides } as unknown as JsonContractScenario;
    await assert.rejects(runContractScenario(scenario), TypeError);
    assert.equal(fetch.mock.callCount(), 0);
  });
}
