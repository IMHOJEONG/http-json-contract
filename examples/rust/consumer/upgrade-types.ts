import {
  defineContracts, expectContractArray, expectContractObject, expectContract, formatContractFailure, runContractScenario, runContractScenarioWithOptions, JsonContractScenarioError, type JsonContractScenarioFailure,
  type JsonContractScenario, type ContractConfigurationError, type JsonContractErrorCode, type JsonContractFailure, type JsonContractRequestClient, type RequiredContractPairFailure,
} from "http-json-contract";

// v0.1.7 consumers can exhaustively map configuration errors without adding a key.
export const knownConfigurationFields = {
  request: true, expectedStatus: true, body: true, parse: true, assertResponse: true,
  assertionTimeoutMs: true, expectedResponseHeaders: true, client: true, steps: true,
  servers: true, consumers: true, check: true, results: true, required: true,
} satisfies Record<ContractConfigurationError["field"], true>;

const previousErrorMessages = {
  INVALID_REQUEST: "Invalid request",
  REQUEST_FAILED: "Request failed",
  TIMEOUT: "Request timed out",
  UNEXPECTED_STATUS: "Unexpected status",
  UNEXPECTED_CONTENT_TYPE: "Unexpected content type",
  UNEXPECTED_RESPONSE_BODY: "Unexpected response body",
  RESPONSE_BODY_ERROR: "Could not read the response body",
  PARSER_ERROR: "Parser rejected the response",
};

// @ts-expect-error The v0.1.2 mapping is missing RESPONSE_TOO_LARGE.
previousErrorMessages satisfies Record<JsonContractErrorCode, string>;

export const errorMessages = {
  ...previousErrorMessages,
  RESPONSE_TOO_LARGE: "Response body exceeds the byte limit",
} satisfies Record<JsonContractErrorCode, string>;

// v0.1.6 callers can still narrow to HTTP failures by excluding UNKNOWN_ERROR.
export function httpStatus(failure: JsonContractFailure) {
  if (failure.code === "UNKNOWN_ERROR") return;
  return failure.status;
}

export function legacyStatus(error: unknown, pair: RequiredContractPairFailure) {
  return httpStatus(pair.kind === "failed" ? pair.failure : formatContractFailure("HTTP", error));
}

// A compiler that cannot resolve the assertion input can silently turn it into any.
export function assertParserInference(client: JsonContractRequestClient) {
  return runContractScenarioWithOptions({
    name: "Todo state", client, body: "json",
    request: { path: "/todos", expectedStatus: 200 },
    parse: async (raw: string): Promise<{ completed: boolean }> => JSON.parse(raw),
    assertResponse: [{
      name: "Checkbox",
      check(todo) {
        expectContract(todo.completed).at("completed").toBeBoolean(false);
        // @ts-expect-error The parser only exposes completed.
        type RenamedField = typeof todo.is_completed;
      },
    }],
  }, { assertionMode: "all" });
}

// Adding an optional property would also break exhaustive key maps in v0.1.7 clients.
export const previousScenarioKeys = {
  name: true, client: true, request: true, body: true, parse: true, assertResponse: true,
  assertionTimeoutMs: true, expectedResponseHeaders: true, report: true,
} satisfies Record<keyof JsonContractScenario, true>;

export function legacyRunner(scenario: JsonContractScenario, expected?: boolean) {
  const extended = { ...scenario, assertionMode: "soft" as const };
  void runContractScenario(extended);
  void [scenario].map(runContractScenario);
  // @ts-expect-error Type-only checks take no argument, value checks require a boolean.
  expectContract(true).toBeBoolean(expected);
}

// The published assertion branch is also used as a key set and with application metadata.
type PreviousAssertion = Extract<JsonContractScenarioFailure, { phase: "assertion" }>;
export const previousFailureKeys = {
  testName: true, method: true, path: true, status: true, expectedStatus: true,
  code: true, phase: true, assertionName: true,
} satisfies Record<keyof PreviousAssertion, true>;

export function restoreLegacyFailure(failure: PreviousAssertion) {
  const extended = { ...failure, assertionFailures: 1, diagnostic: "checkbox" };
  return new JsonContractScenarioError(extended);
}

export function typedContracts(client: JsonContractRequestClient) {
  const parseTodos = (raw: string): { completed: boolean }[] => JSON.parse(raw);
  return defineContracts([
    {
      name: "Todos", client, body: "json", request: { path: "/todos", expectedStatus: 200 },
      parse: parseTodos,
      assertResponse(rows) {
        expectContractArray(rows).each(row => {
          expectContractObject(row).boolean("completed");
          const done: boolean = row.completed;
          // @ts-expect-error The parser does not return is_completed.
          void row.is_completed;
          void done;
        });
      },
      watchValue: rows => rows[0]?.completed,
    },
    {
      name: "Preference", client, body: "json", request: { path: "/preferences", expectedStatus: 200 },
      parse: async (raw: string): Promise<{ locale: string }> => JSON.parse(raw),
      watchValues: {
        english: data => data.locale === "en",
        // @ts-expect-error Multi-field comparisons infer the individual parser output.
        missing: data => data.completed,
      },
      assertResponse(data) {
        const locale: string = data.locale;
        // @ts-expect-error The second parser returns a different shape.
        void data.completed;
        void locale;
      },
    },
    { name: "Empty", client, body: "empty", request: { path: "/empty", expectedStatus: 204 } },
  ]);
}
