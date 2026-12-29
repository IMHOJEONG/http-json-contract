import { contractIssuesTruncated, getContractIssues, rememberIssues, type ContractIssue } from "./collections.js";
export { collectContractIssues, contractIssuesTruncated, expectContractArray, expectContractObject, getContractIssues,
  type ContractIssue, type ContractArrayChecks, type ContractObjectChecks } from "./collections.js";
import { matches, register } from "./identity.js";
import { ContractConfigurationError } from "./configuration.js";
import { getDiagnostic, summarizeDiagnostic, type ContractDiagnostic } from "./expectation.js";
import { ContractCheckFailed, type ContractMatrixPair, type ContractMatrixResult } from "./matrix.js";
import { SchemaJsonSyntaxError, SchemaValidationError } from "./schema.js";

export { ContractConfigurationError } from "./configuration.js";
export { expectContract, type ContractDiagnostic, type ContractExpectation } from "./expectation.js";
export { runContractMatrix, type ContractMatrixPair, type ContractMatrixResult } from "./matrix.js";
export { parseWithSchema, type JsonContractSchema } from "./schema.js";

export interface JsonContractOptions {
  baseUrl: string | URL;
  timeoutMs?: number;
  parserTimeoutMs?: number;
  maxResponseBytes?: number;
}

export interface JsonContractRequest {
  path: string;
  method?: string;
  headers?: RequestInit["headers"];
  json?: unknown;
  expectedStatus?: number;
  signal?: AbortSignal;
}

export interface JsonContractClient {
  get<T>(path: string, parse: (body: string) => T | Promise<T>): Promise<T>;
}

export interface JsonContractResponseMetadata {
  readonly status: number;
  readonly headers: Headers;
}

export interface JsonContractRequestClient extends JsonContractClient {
  request<T>(
    options: JsonContractRequest,
    parse: (body: string) => T | Promise<T>,
  ): Promise<T>;
  requestWithoutBody(
    options: JsonContractRequest,
  ): Promise<JsonContractResponseMetadata>;
}

export interface JsonContractResponse<T> extends JsonContractResponseMetadata {
  readonly data: T;
}

export interface JsonContractMetadataClient extends JsonContractRequestClient {
  requestWithMetadata<T>(
    options: JsonContractRequest,
    parse: (body: string) => T | Promise<T>,
  ): Promise<JsonContractResponse<T>>;
}

export type JsonContractErrorCode =
  | "INVALID_REQUEST"
  | "REQUEST_FAILED"
  | "TIMEOUT"
  | "UNEXPECTED_STATUS"
  | "UNEXPECTED_CONTENT_TYPE"
  | "UNEXPECTED_RESPONSE_BODY"
  | "RESPONSE_TOO_LARGE"
  | "RESPONSE_BODY_ERROR"
  | "PARSER_ERROR";

export type JsonContractFailurePhase = "json" | "schema" | "parser";

interface FailureDetails {
  method: string;
  path: string;
  origin?: string;
  expectedStatus: number;
  status?: number;
  contentType?: string | null;
  cause?: unknown;
  phase?: JsonContractFailurePhase;
  aborted?: true;
}

export class JsonContractError extends Error {
  readonly code: JsonContractErrorCode;
  readonly method: string;
  readonly path: string;
  readonly origin?: string;
  readonly expectedStatus: number;
  readonly status: number | undefined;
  readonly contentType: string | null | undefined;
  readonly phase?: JsonContractFailurePhase;
  declare readonly aborted?: true;

  constructor(
    code: JsonContractErrorCode,
    message: string,
    details: FailureDetails,
  ) {
    const origin = details.origin ? ` (origin: ${details.origin})` : "";
    super(`${details.method} ${details.path}: ${message}${origin}`, {
      cause: details.cause,
    });
    this.name = "JsonContractError";
    register(this, "http");
    this.code = code;
    this.method = details.method;
    this.path = details.path;
    this.origin = details.origin;
    this.expectedStatus = details.expectedStatus;
    this.status = details.status;
    this.contentType = details.contentType;
    this.phase = details.phase;
    if (details.aborted) this.aborted = true;
  }
}

export type JsonContractFailure =
  | { readonly testName: string; readonly code: "UNKNOWN_ERROR" }
  | {
    readonly testName: string;
    readonly code: JsonContractErrorCode;
    readonly method: string;
    readonly path: string;
    readonly origin: string | undefined;
    readonly expectedStatus: number;
    readonly status: number | undefined;
    readonly phase?: JsonContractFailurePhase;
    readonly fieldPaths?: readonly string[];
    readonly aborted?: true;
  };

export interface ContractResponseHeaderFailure {
  readonly code: "MISSING_RESPONSE_HEADER" | "UNEXPECTED_RESPONSE_HEADER";
  readonly headerName: string;
}

export interface ContractAssertionFailure {
  readonly assertionName?: string;
  readonly diagnostic?: ContractDiagnostic;
}

export type JsonContractScenarioFailure =
  | JsonContractFailure
  | { readonly testName: string; readonly code: "CHECK_RETURNED_FALSE"; readonly scope: "flow" | "matrix" }
  | {
    readonly testName: string;
    readonly code: "INVALID_CONTRACT_CONFIGURATION";
    readonly phase: "configuration";
    readonly scope: ContractConfigurationError["scope"];
    readonly field: ContractConfigurationError["field"];
  }
  | ResponseScenarioFailure;

type ResponseScenarioFailure = {
  readonly testName: string;
  readonly method: string;
  readonly path: string;
  readonly expectedStatus: number;
  readonly status: number;
} & (
  | (ContractResponseHeaderFailure & { readonly headerFailures?: readonly ContractResponseHeaderFailure[] })
  | ({
    readonly phase: "assertion";
    readonly assertionName?: string;
  } & (
    | { readonly code: "RESPONSE_ASSERTION_FAILED" | "TIMEOUT" }
    | { readonly code: "REQUEST_FAILED"; readonly aborted: true }
  ))
);

export class JsonContractScenarioError extends Error {
  readonly failure: JsonContractScenarioFailure;

  constructor(failure: JsonContractScenarioFailure) {
    const report = summarizeScenarioFailure(failure);
    super(JSON.stringify(report));
    this.name = "JsonContractScenarioError";
    register(this, "scenario");
    this.failure = report;
    rememberIssues(this, getContractIssues(report), contractIssuesTruncated(report));
  }
}

export interface JsonContractFailureOptions {
  /** A static route template, such as `/todos/:id`, to display in place of the request path. */
  readonly pathTemplate?: string;
  /** Include schema and assertion field paths, which can contain keys from the response. Defaults to true. */
  readonly includeFieldPaths?: boolean;
  /** Report only these exact paths or paths with numeric indexes written as `[*]`. */
  readonly allowedFieldPaths?: readonly string[];
}

function reportOptions(input: JsonContractFailureOptions = {}, strict = false): JsonContractFailureOptions {
  const { pathTemplate, includeFieldPaths, allowedFieldPaths } = input ?? {};
  const allowed = Array.isArray(allowedFieldPaths) ? Array.from(allowedFieldPaths) : allowedFieldPaths;
  const label = (value: unknown) => typeof value === "string" && !!value.trim() && !/[\x00-\x1f\x7f]/.test(value);
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      (pathTemplate !== undefined && !label(pathTemplate)) ||
      (includeFieldPaths !== undefined && typeof includeFieldPaths !== "boolean") ||
      (allowed !== undefined && (!Array.isArray(allowed) || !allowed.every(label)))) {
    if (strict) throw new ContractConfigurationError("scenario", "request", "Invalid report settings");
    return { pathTemplate: "[redacted]", includeFieldPaths: false };
  }
  return { pathTemplate, includeFieldPaths, allowedFieldPaths: allowed };
}

function selectFieldPaths(paths: readonly string[], allowed: readonly string[], alreadyReported = false): string[] {
  const matchingPaths = new Set(paths);
  return [...new Set(allowed)].filter((path) => {
    if (!path.includes("[*]") || (alreadyReported && matchingPaths.has(path))) return matchingPaths.has(path);
    const escaped = path.split("[*]").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const pattern = new RegExp(`^${escaped.join(String.raw`\[\d+\]`)}$`);
    return paths.some((actual) => pattern.test(actual));
  });
}

function reportPath(path: string, pathTemplate?: string): string {
  return (pathTemplate ?? path).split(/[?#]/, 1)[0] ?? "";
}

export interface ContractAssertionDetails extends ContractAssertionFailure {
  readonly assertionFailures?: readonly ContractAssertionFailure[];
}

// Extensions may be unrelated metadata from a 0.1.7 caller. Never invoke getters
// or carry arbitrary values into the serialized report.
function ownValue(input: unknown, key: string): unknown {
  if (input === null || typeof input !== "object") return undefined;
  return Object.getOwnPropertyDescriptor(input, key)?.value;
}

function summarizeAssertion(input: unknown, options: JsonContractFailureOptions = {}): ContractAssertionFailure {
  const name = ownValue(input, "assertionName");
  const label = typeof name === "string" ? { assertionName: name } : {};
  const diagnostic = ownValue(input, "diagnostic");
  const originalPath = ownValue(diagnostic, "path");
  let path = options.includeFieldPaths === false || typeof originalPath !== "string" ? undefined : originalPath;
  if (path !== undefined && options.allowedFieldPaths) {
    path = selectFieldPaths([path], options.allowedFieldPaths, true)[0];
  }
  const safe = summarizeDiagnostic({
    code: ownValue(diagnostic, "code"),
    expected: ownValue(diagnostic, "expected"),
    actual: ownValue(diagnostic, "actual"),
  }, path);
  return safe ? { ...label, diagnostic: safe } : label;
}

/** Read optional diagnostics without changing the keys of JsonContractScenarioFailure. */
export function getAssertionDetails(
  failure: JsonContractScenarioFailure, options: JsonContractFailureOptions = {},
): ContractAssertionDetails {
  if (!("phase" in failure) || failure.phase !== "assertion") return {};
  options = reportOptions(options);
  const primary = summarizeAssertion(failure, options);
  const raw = ownValue(failure, "assertionFailures");
  if (!Array.isArray(raw)) return primary;
  const assertionFailures: ContractAssertionFailure[] = [];
  for (const key of Object.keys(raw)) {
    if (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= raw.length) continue;
    const item = ownValue(raw, key);
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const entry = summarizeAssertion(item, options);
    // An unnamed check throwing an ordinary exception is represented by {}.
    if (entry.assertionName !== undefined || entry.diagnostic || !Object.keys(item).length) {
      assertionFailures.push(entry);
    }
  }
  return assertionFailures.length ? { ...primary, assertionFailures } : primary;
}

/** Return selected fields for reports without copying error messages or causes. */
export function formatContractFailure(
  testName: string,
  error: unknown,
  options: JsonContractFailureOptions = {},
): JsonContractFailure {
  const { pathTemplate, includeFieldPaths = true, allowedFieldPaths } = reportOptions(options);
  if (!matches(error, JsonContractError, "http")) {
    const legacy = legacyRequestFailure(error);
    if (!legacy) return { testName, code: "UNKNOWN_ERROR" };
    return formatContractFailure(testName, legacy, { pathTemplate, includeFieldPaths, allowedFieldPaths });
  }
  const paths = includeFieldPaths && matches(error.cause, SchemaValidationError, "schema")
    ? error.cause.paths
    : undefined;
  const fieldPaths = paths && allowedFieldPaths ? selectFieldPaths(paths, allowedFieldPaths) : paths;
  return {
    testName,
    code: error.code,
    method: error.method,
    path: reportPath(error.path, pathTemplate),
    origin: error.origin,
    expectedStatus: error.expectedStatus,
    status: error.status,
    ...(error.phase === undefined ? {} : { phase: error.phase }),
    ...(fieldPaths === undefined ? {} : { fieldPaths }),
    ...(error.aborted ? { aborted: true } : {}),
  };
}

// Defer inference to the parser without requiring the NoInfer intrinsic in TypeScript 5.3.
type AssertionInput<T> = [T][T extends unknown ? 0 : never];
type ResponseAssertion<T> = (data: AssertionInput<T>) => void | Promise<void>;

export interface NamedResponseAssertion<T> {
  readonly name: string;
  readonly check: ResponseAssertion<T>;
}

export type JsonContractScenario<T = unknown> = {
  readonly name: string;
  readonly client: Pick<JsonContractRequestClient, "request" | "requestWithoutBody">;
  readonly request: JsonContractRequest & { readonly expectedStatus: number };
  readonly report?: JsonContractFailureOptions;
} & (
  | {
    readonly body: "json";
    readonly parse: (body: string) => T | Promise<T>;
    readonly assertResponse?: ResponseAssertion<T> | readonly NamedResponseAssertion<T>[];
    /** Maximum time to wait for the response assertion, measured after parsing and header checks. */
    readonly assertionTimeoutMs?: number;
  } & (
    | { readonly expectedResponseHeaders?: never }
    | {
      readonly client: Pick<JsonContractMetadataClient, "requestWithMetadata">;
      readonly expectedResponseHeaders: Readonly<Record<string, string>>;
    }
  )
  | {
    readonly body: "empty";
    readonly parse?: never;
    readonly assertResponse?: never;
    readonly assertionTimeoutMs?: never;
    readonly expectedResponseHeaders?: Readonly<Record<string, string>>;
  }
);

export type DefinedContract<T = unknown> = JsonContractScenario<T> & {
  readonly assertionMode?: "first" | "all";
  /** Select one boolean for an opt-in CLI watch comparison. */
  readonly watchValue?: (data: AssertionInput<T>) => unknown;
};

/** Multiple independent CLI comparison selectors with static, public labels. */
export type MultiWatchContract<T = unknown> = DefinedContract<T> & {
  readonly watchValues: Readonly<Record<string, (data: AssertionInput<T>) => unknown>>;
  readonly watchValue?: never;
};

// A nonempty tuple gives TS 5.3 a separate parser inference site for every entry.
type ContractList<T extends readonly unknown[]> = {
  readonly [K in keyof T]: (DefinedContract<T[K]> | MultiWatchContract<T[K]>) & { parse?: (raw: string) => T[K] | Promise<T[K]> };
};

export function defineContracts<T extends readonly [unknown, ...unknown[]]>(contracts: ContractList<T>): ContractList<T> {
  return contracts;
}

function isFinalHttpStatus(status: number): boolean {
  return Number.isInteger(status) && status >= 200 && status <= 599;
}

function prepareExpectedResponseHeaders(input: Readonly<Record<string, string>>): Headers {
  const headers = new Headers();
  if (typeof input !== "object" || input === null || Array.isArray(input) || input instanceof Headers) {
    throw new ContractConfigurationError("scenario", "expectedResponseHeaders", "Expected response headers must be a record of names and values");
  }
  for (const [name, value] of Object.entries(input)) {
    if (typeof value !== "string") {
      throw new ContractConfigurationError("scenario", "expectedResponseHeaders", "Expected response header values must be strings");
    }
    try {
      if (headers.has(name)) throw new TypeError();
      headers.set(name, value);
    } catch {
      throw new ContractConfigurationError("scenario", "expectedResponseHeaders", "Expected response headers must have valid, unique names and valid values");
    }
  }
  return headers;
}

// v0.1.7 predates the identity table. Recover only bounded HTTP metadata.
// Use a local request or a redacted path, never a foreign message, URL or body.
function legacyRequestFailure(error: unknown, scenario?: JsonContractScenario<unknown>["request"]): JsonContractError | undefined {
  if (!(error instanceof Error) || matches(error, JsonContractError, "http") ||
      Object.getPrototypeOf(error)?.constructor?.name !== "JsonContractError") return;
  const fields = Object.getOwnPropertyDescriptors(error);
  const { code, expectedStatus, status, phase, aborted } = fields as Record<string, PropertyDescriptor>;
  if (fields.name?.value !== "JsonContractError" || !isFinalHttpStatus(expectedStatus?.value) ||
      (scenario && expectedStatus?.value !== scenario.expectedStatus) ||
      !status || (status.value !== undefined && !isFinalHttpStatus(status.value))) return;
  const known: readonly JsonContractErrorCode[] = [
    "INVALID_REQUEST", "REQUEST_FAILED", "TIMEOUT", "UNEXPECTED_STATUS", "UNEXPECTED_CONTENT_TYPE",
    "UNEXPECTED_RESPONSE_BODY", "RESPONSE_TOO_LARGE", "RESPONSE_BODY_ERROR", "PARSER_ERROR",
  ];
  if (!known.includes(code?.value)) return;
  const method = fields.method?.value;
  const knownMethod = ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].includes(method);
  return new JsonContractError(code?.value, "contract request failed", {
    method: scenario ? scenario.method ?? "GET" : knownMethod ? method : "[redacted]",
    path: scenario ? reportPath(scenario.path) : "[redacted]", expectedStatus: expectedStatus?.value,
    status: status.value, aborted: aborted?.value === true ? true : undefined,
    phase: ["parser", "json", "schema"].includes(phase?.value) ? phase?.value : undefined,
  });
}

export interface ContractScenarioOptions {
  /** Collect failures sequentially on one response. The default stops at the first failure. */
  readonly assertionMode?: "first" | "all";
}

/** The 0.1.7 callback ignores any extra arguments supplied by a test runner. */
export function runContractScenario<T>(scenario: JsonContractScenario<T>): Promise<void> {
  return runContractScenarioWithOptions(scenario, {});
}

function requestUrl(path: string, base: URL) {
  if (typeof path !== "string" || !path.startsWith("/") || /^\/[\\/]/.test(path) || /[\t\r\n]/.test(path)) {
    throw new TypeError("path must be a same-origin URL path without a fragment");
  }
  const url = new URL(path, base);
  if (url.origin !== base.origin || url.username || url.password || url.href.includes("#")) {
    throw new TypeError("path must be a same-origin URL path without a fragment");
  }
  return url;
}

/** Validate the declarative parts of a scenario without invoking the client or the parser. */
export function validateContractScenario<T>(input: JsonContractScenario<T>, options: ContractScenarioOptions = {}): void {
  const { scenario } = prepareScenario(input, options);
  const { path, method, headers, json, signal } = scenario.request;
  try {
    const url = requestUrl(path, new URL("https://contract.invalid"));
    const body = JSON.stringify(json);
    if (json !== undefined && body === undefined) throw new Error();
    new Request(url, { method, headers, body, signal });
  } catch {
    throw new ContractConfigurationError("scenario", "request", "Invalid HTTP request options");
  }
}

function prepareScenario<T>(input: JsonContractScenario<T>, options: ContractScenarioOptions) {
  const request = input?.request;
  if (typeof request !== "object" || request === null) {
    throw new ContractConfigurationError("scenario", "request", "A contract scenario requires request options");
  }
  // Read user-supplied accessors only once. Never validate one assertion and execute another.
  const { assertResponse, client, name, body, parse, assertionTimeoutMs, expectedResponseHeaders, report } = input;
  const scenario = {
    name, body, client, parse, assertionTimeoutMs, expectedResponseHeaders, report: reportOptions(report, true),
    request: { path: request.path, method: request.method, expectedStatus: request.expectedStatus,
      signal: request.signal, headers: request.headers, json: request.json },
    assertResponse: Array.isArray(assertResponse)
      ? Array.from(assertResponse, item => ({ name: item?.name, check: item?.check }))
      : assertResponse,
  } as JsonContractScenario<T>;
  if (!isFinalHttpStatus(scenario.request.expectedStatus)) {
    throw new ContractConfigurationError("scenario", "expectedStatus", "A contract scenario requires an explicit HTTP status from 200 through 599");
  }
  if (scenario.body !== "json" && scenario.body !== "empty") {
    throw new ContractConfigurationError("scenario", "body", 'A contract scenario body must be "json" or "empty"');
  }
  if (scenario.body === "json" && typeof scenario.parse !== "function") {
    throw new ContractConfigurationError("scenario", "parse", "A JSON contract scenario requires a parser");
  }
  if (scenario.body === "empty" && scenario.parse !== undefined) {
    throw new ContractConfigurationError("scenario", "parse", "An empty-body contract scenario cannot have a parser");
  }
  const assertions = scenario.assertResponse;
  if (assertions !== undefined && (scenario.body !== "json" || typeof assertions !== "function")) {
    if (scenario.body !== "json" || !Array.isArray(assertions) || !assertions.length ||
        [...assertions].some((item) => typeof item?.name !== "string" || !item.name.trim() ||
          typeof item.check !== "function") || new Set(assertions.map((item) => item.name)).size !== assertions.length) {
      throw new ContractConfigurationError("scenario", "assertResponse", "Expected a JSON assertion or uniquely named checks");
    }
  }
  const mode = options?.assertionMode;
  if (mode !== undefined && (assertions === undefined || (mode !== "first" && mode !== "all"))) {
    throw new ContractConfigurationError("scenario", "assertResponse", 'assertionMode requires "first" or "all" with assertResponse');
  }
  if (scenario.assertionTimeoutMs !== undefined &&
      (scenario.assertResponse === undefined || !isValidTimeout(scenario.assertionTimeoutMs))) {
    throw new ContractConfigurationError(
      "scenario",
      "assertionTimeoutMs",
      "A response assertion timeout requires assertResponse and an integer between 1 and 2147483647",
    );
  }
  const expectedHeaders = scenario.expectedResponseHeaders === undefined
    ? undefined
    : prepareExpectedResponseHeaders(scenario.expectedResponseHeaders);
  if (scenario.body === "json" && scenario.expectedResponseHeaders !== undefined &&
      typeof scenario.client?.requestWithMetadata !== "function") {
    throw new ContractConfigurationError("scenario", "client", "A JSON scenario with expected response headers requires requestWithMetadata");
  }
  if (scenario.body === "empty" && typeof scenario.client?.requestWithoutBody !== "function") {
    throw new ContractConfigurationError("scenario", "client", "An empty-body contract scenario requires requestWithoutBody");
  }
  if (scenario.body === "json" && scenario.expectedResponseHeaders === undefined &&
      typeof scenario.client?.request !== "function") {
    throw new ContractConfigurationError("scenario", "client", "A JSON contract scenario requires request");
  }

  return { scenario, expectedHeaders, mode };
}

/** Explicitly opt in to a different assertion policy. */
export function runContractScenarioWithOptions<T>(
  scenario: JsonContractScenario<T> & { readonly body: "json" }, options: ContractScenarioOptions,
): Promise<void>;
export function runContractScenarioWithOptions<T>(
  scenario: JsonContractScenario<T>, options: ContractScenarioOptions,
): Promise<void>;
export async function runContractScenarioWithOptions<T>(
  input: JsonContractScenario<T>, options: ContractScenarioOptions,
): Promise<void> {
  const { scenario, expectedHeaders, mode } = prepareScenario(input, options);
  const details = <Code extends string>(code: Code, status: number) => ({
    testName: scenario.name,
    code,
    method: scenario.request.method ?? "GET",
    path: reportPath(scenario.request.path, scenario.report?.pathTemplate),
    expectedStatus: scenario.request.expectedStatus,
    status,
  });

  async function requestResponse<R>(request: () => Promise<R>): Promise<R> {
    try {
      return await request();
    } catch (error) {
      const failure = legacyRequestFailure(error, scenario.request) ?? error;
      throw new JsonContractScenarioError(formatContractFailure(scenario.name, failure, scenario.report));
    }
  }

  function checkHeaders(response: JsonContractResponseMetadata) {
    if (expectedHeaders === undefined) return;
    const headerFailures: ContractResponseHeaderFailure[] = [];
    for (const [headerName, expected] of expectedHeaders) {
      const actual = response.headers.get(headerName);
      if (actual === expected) continue;
      headerFailures.push({
        code: actual === null ? "MISSING_RESPONSE_HEADER" : "UNEXPECTED_RESPONSE_HEADER",
        headerName,
      });
    }
    const [first] = headerFailures;
    if (first) {
      throw new JsonContractScenarioError({
        ...details(first.code, response.status),
        headerName: first.headerName,
        ...(headerFailures.length > 1 ? { headerFailures } : {}),
      });
    }
  }

  if (scenario.body === "empty") {
    checkHeaders(await requestResponse(() => scenario.client.requestWithoutBody(scenario.request)));
    return;
  }

  const { request, parse, assertResponse, assertionTimeoutMs } = scenario;

  const checks = typeof assertResponse === "function"
    ? [{ name: undefined, check: assertResponse }]
    : assertResponse;
  let data: T;
  let status = request.expectedStatus;
  if (scenario.expectedResponseHeaders !== undefined) {
    const { client } = scenario;
    const response = await requestResponse(() => client.requestWithMetadata(request, parse));
    checkHeaders(response);
    ({ data, status } = response);
  } else {
    data = await requestResponse(() => scenario.client.request(request, parse));
  }

  if (!checks) return;
  const failures: ContractAssertionFailure[] = [];
  const issues: ContractIssue[] = [];
  let incomplete = false;
  function assertionError(failure: JsonContractScenarioFailure) {
    rememberIssues(failure, issues, incomplete);
    return new JsonContractScenarioError(failure);
  }
  const collected = () => mode === "all" && failures.length > 0 ? { assertionFailures: failures } : {};
  let active: string | undefined;
  let stopped = false;
  // Timers cannot fire while a synchronous check is occupying the event loop.
  const deadline = assertionTimeoutMs === undefined ? undefined : performance.now() + assertionTimeoutMs;
  function checkDeadline() {
    if (request.signal?.aborted) throw new ResponseCheckCancelledError(request.signal);
    if (deadline !== undefined && performance.now() >= deadline) {
      throw new ResponseCheckTimeoutError("response assertion timed out");
    }
  }
  try {
    await waitForResponseCheck(async () => {
      for (const { name, check } of checks) {
        if (stopped) return;
        checkDeadline();
        active = name;
        try {
          if (await check(data) !== undefined) throw new TypeError("A response assertion must return void");
        } catch (error) {
          if (stopped) return;
          checkDeadline();
          const nested = getContractIssues(error);
          const remaining = 1000 - issues.length;
          incomplete ||= contractIssuesTruncated(error) || nested.length > remaining;
          issues.push(...filterIssues(nested.slice(0, remaining), scenario.report));
          failures.push(summarizeAssertion({ assertionName: name, diagnostic: getDiagnostic(error) }, scenario.report));
          if (mode !== "all") break;
        }
        checkDeadline();
      }
    }, assertionTimeoutMs, request.signal, "response assertion timed out");
  } catch (error) {
    stopped = true;
    const label = active === undefined ? {} : { assertionName: active };
    if (error instanceof ResponseCheckCancelledError) {
      throw assertionError({
        ...details("REQUEST_FAILED", status), ...label, ...collected(), phase: "assertion", aborted: true,
      });
    }
    throw assertionError({
      ...details(error instanceof ResponseCheckTimeoutError ? "TIMEOUT" : "RESPONSE_ASSERTION_FAILED", status),
      ...label, ...collected(), phase: "assertion",
    });
  }
  if (failures.length) {
    throw assertionError({
      ...details("RESPONSE_ASSERTION_FAILED", status), ...failures[0], ...collected(), phase: "assertion",
    });
  }
}

export interface ContractFlowStep {
  readonly name: string;
  readonly run: () => void | boolean | Promise<void | boolean>;
}

export type ContractFlowStepResult =
  | { readonly name: string; readonly status: "passed" | "skipped" }
  | { readonly name: string; readonly status: "failed"; readonly failure: JsonContractScenarioFailure };

interface ContractResultCounts {
  readonly passed: number;
  readonly failed: number;
  readonly skipped: number;
}

export interface ContractFlowResult {
  readonly ok: boolean;
  readonly steps: readonly ContractFlowStepResult[];
  readonly summary: ContractResultCounts;
}

export class ContractFlowError extends Error {
  constructor(readonly result: ContractFlowResult) {
    super(JSON.stringify(result));
    this.name = "ContractFlowError";
    register(this, "flow");
  }
}

function isHeaderFailure(failure: JsonContractScenarioFailure): failure is Extract<JsonContractScenarioFailure, ContractResponseHeaderFailure> {
  return failure.code === "MISSING_RESPONSE_HEADER" || failure.code === "UNEXPECTED_RESPONSE_HEADER";
}

function isHeaderName(value: unknown): value is string {
  return typeof value === "string" && /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(value);
}

function filterIssues(items: readonly ContractIssue[], options: JsonContractFailureOptions = {}): ContractIssue[] {
  return items.map(({ path, ...item }) => {
    if (options.includeFieldPaths === false || !path) return item;
    const allowed = options.allowedFieldPaths;
    const visible = allowed ? selectFieldPaths([path], allowed, true)[0] : path;
    return visible ? { ...item, path: visible } : item;
  });
}

function summarizeScenarioFailure(failure: JsonContractScenarioFailure, options: JsonContractFailureOptions = {}) {
  options = reportOptions(options);
  const summary = summarizeFailureFields(failure, options);
  rememberIssues(summary, filterIssues(getContractIssues(failure), options), contractIssuesTruncated(failure));
  return summary;
}

function summarizeFailureFields(
  failure: JsonContractScenarioFailure,
  options: JsonContractFailureOptions = {},
): JsonContractScenarioFailure {
  if (failure.code === "UNKNOWN_ERROR") return { testName: failure.testName, code: failure.code };
  if (failure.code === "INVALID_CONTRACT_CONFIGURATION") {
    const { testName, code, phase, scope, field } = failure;
    return { testName, code, phase, scope, field };
  }
  if (failure.code === "CHECK_RETURNED_FALSE") {
    return { testName: failure.testName, code: failure.code, scope: failure.scope };
  }
  const details = <Code extends string>(code: Code) => ({
    testName: failure.testName,
    code,
    method: failure.method,
    path: reportPath(failure.path, options.pathTemplate),
  });
  const { expectedStatus } = failure;
  if (isHeaderFailure(failure)) {
    const headerFailures: ContractResponseHeaderFailure[] = [];
    const raw = ownValue(failure, "headerFailures");
    if (Array.isArray(raw)) {
      for (const key of Object.keys(raw)) {
        if (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= raw.length) continue;
        const item = ownValue(raw, key);
        const code = ownValue(item, "code");
        const headerName = ownValue(item, "headerName");
        if ((code === "MISSING_RESPONSE_HEADER" || code === "UNEXPECTED_RESPONSE_HEADER") &&
            isHeaderName(headerName)) headerFailures.push({ code, headerName });
      }
    }
    const name = ownValue(failure, "headerName");
    return {
      ...details(failure.code), expectedStatus, status: failure.status, headerName: isHeaderName(name) ? name : "[redacted]",
      ...(headerFailures.length ? { headerFailures } : {}),
    };
  }
  if ("phase" in failure && failure.phase === "assertion") {
    const response = {
      expectedStatus, status: failure.status, phase: failure.phase,
      ...getAssertionDetails(failure, options),
    };
    if (failure.code === "REQUEST_FAILED") {
      return { ...details(failure.code), ...response, aborted: true };
    }
    return { ...details(failure.code), ...response };
  }

  const paths = options.includeFieldPaths === false ? undefined : failure.fieldPaths;
  const fieldPaths = paths && options.allowedFieldPaths
    ? selectFieldPaths(paths, options.allowedFieldPaths, true)
    : paths;
  return {
    ...details(failure.code),
    origin: failure.origin,
    expectedStatus,
    status: failure.status,
    ...(failure.phase === undefined ? {} : { phase: failure.phase }),
    ...(fieldPaths === undefined ? {} : { fieldPaths }),
    ...(failure.aborted ? { aborted: true } : {}),
  };
}

/** Include scenario, callback and configuration errors without widening the HTTP-only formatter. */
export function formatScenarioFailure(
  testName: string, error: unknown, options?: JsonContractFailureOptions,
): JsonContractScenarioFailure {
  if (matches(error, ContractConfigurationError, "configuration")) {
    return { testName, code: error.code, phase: "configuration", scope: error.scope, field: error.field };
  }
  if (matches(error, ContractCheckFailed, "check")) return { testName, code: "CHECK_RETURNED_FALSE", scope: error.scope };
  return matches(error, JsonContractScenarioError, "scenario")
    ? summarizeScenarioFailure(error.failure, options)
    : formatContractFailure(testName, error, options);
}

/** Execute in order and keep later steps visible as skipped if a step fails. */
export async function runContractFlow(
  steps: readonly ContractFlowStep[],
  options?: JsonContractFailureOptions,
): Promise<ContractFlowResult> {
  steps = Array.isArray(steps) ? Array.from(steps, step => ({ name: step?.name, run: step?.run })) : [];
  if (steps.length === 0 ||
      steps.some((step) => typeof step?.name !== "string" || !step.name.trim() || typeof step.run !== "function")) {
    throw new ContractConfigurationError("flow", "steps", "A contract flow requires uniquely named steps with a run function");
  }
  const names = steps.map(({ name }) => name);
  if (new Set(names).size !== names.length) {
    throw new ContractConfigurationError("flow", "steps", "A contract flow requires uniquely named steps with a run function");
  }

  const results: ContractFlowStepResult[] = [];
  for (const [index, { name, run }] of steps.entries()) {
    try {
      if (await run() === false) throw new ContractCheckFailed("flow");
      results.push({ name, status: "passed" });
    } catch (error) {
      results.push({ name, status: "failed", failure: formatScenarioFailure(name, error, options) });
      const skipped = names.slice(index + 1);
      results.push(...skipped.map((name) => ({ name, status: "skipped" as const })));
      throw new ContractFlowError({
        ok: false, steps: results, summary: { passed: index, failed: 1, skipped: skipped.length },
      });
    }
  }
  return { ok: true, steps: results, summary: { passed: results.length, failed: 0, skipped: 0 } };
}

type UnresolvedPair = { readonly kind: "missing" } | { readonly kind: "ambiguous" };

export type RequiredContractPairFailure = ContractMatrixPair & (
  | UnresolvedPair
  | { readonly kind: "failed"; readonly failure: JsonContractFailure }
);

type ScenarioPairFailure = ContractMatrixPair & (
  | UnresolvedPair
  | {
    readonly kind: "failed";
    readonly failure: JsonContractScenarioFailure;
    readonly steps?: readonly ContractFlowStepResult[];
  }
);

type ReportedPair = ScenarioPairFailure | (ContractMatrixPair & { readonly kind: "passed" });

export interface ContractReport {
  readonly version: 1;
  readonly ok: boolean;
  readonly summary: ContractResultCounts;
  readonly pairs: readonly (ReportedPair & { readonly required: boolean })[];
}

export interface ContractReportOptions extends JsonContractFailureOptions {
  /** Reject empty required-pair lists when using the report to gate a deployment. */
  readonly requireNonEmptyPolicy?: boolean;
}

const pairKey = ({ server, consumer }: ContractMatrixPair) => JSON.stringify([server, consumer]);

function validatePairs(pairs: readonly ContractMatrixPair[], field: "required" | "results") {
  if (!Array.isArray(pairs) || [...pairs].some((pair) =>
    typeof pair?.server !== "string" || !pair.server.trim() ||
    typeof pair.consumer !== "string" || !pair.consumer.trim())) {
    throw new ContractConfigurationError("matrix", field, "Each pair requires non-empty server and consumer names");
  }
}

function snapshotRequired(input: readonly ContractMatrixPair[]) {
  const pairs = Array.isArray(input)
    ? Array.from(input, pair => ({ server: pair?.server, consumer: pair?.consumer })) : input;
  validatePairs(pairs, "required");
  return pairs;
}

function snapshotResults(input: readonly ContractMatrixResult[]): ContractMatrixResult[] {
  if (!Array.isArray(input)) throw new ContractConfigurationError("matrix", "results", "Expected matrix results");
  const results = Array.from(input, item => {
    const pair = { server: item?.server, consumer: item?.consumer };
    const ok = item?.ok;
    if (typeof ok !== "boolean") {
      throw new ContractConfigurationError("matrix", "results", "Contract matrix result ok must be a boolean");
    }
    return ok ? { ...pair, ok } : { ...pair, ok, error: item.error };
  });
  validatePairs(results, "results");
  return results;
}

function indexMatrixResults(results: readonly ContractMatrixResult[]) {
  const indexed = new Map<string, ContractMatrixResult | "ambiguous">();
  for (const result of results) {
    const key = pairKey(result);
    indexed.set(key, indexed.has(key) ? "ambiguous" : result);
  }
  return indexed;
}

function reportPair(
  results: ReadonlyMap<string, ContractMatrixResult | "ambiguous">,
  { server, consumer }: ContractMatrixPair,
  options?: JsonContractFailureOptions,
): ReportedPair {
  const pair = { server, consumer };
  const result = results.get(pairKey(pair));
  if (!result) return { ...pair, kind: "missing" };
  if (result === "ambiguous") return { ...pair, kind: "ambiguous" };
  if (result.ok) return { ...pair, kind: "passed" };

  const name = `${server} × ${consumer}`;
  if (matches(result.error, ContractFlowError, "flow")) {
    const steps: ContractFlowStepResult[] = result.error.result.steps.map((step) =>
      step.status === "failed"
        ? { name: step.name, status: step.status, failure: summarizeScenarioFailure(step.failure, options) }
        : { name: step.name, status: step.status },
    );
    const failed = steps.find((step) => step.status === "failed");
    return { ...pair, kind: "failed", failure: failed?.failure ?? { testName: name, code: "UNKNOWN_ERROR" }, steps };
  }
  return { ...pair, kind: "failed", failure: formatScenarioFailure(name, result.error, options) };
}

/** Report missing, ambiguous, and failed required pairs in the requested order. */
export function checkRequiredContractPairs(
  results: readonly ContractMatrixResult[],
  required: readonly ContractMatrixPair[],
  options?: JsonContractFailureOptions,
): RequiredContractPairFailure[] {
  required = snapshotRequired(required);
  results = snapshotResults(results);
  const indexed = indexMatrixResults(results);
  const failures: RequiredContractPairFailure[] = [];
  for (const { server, consumer } of required) {
    const result = indexed.get(pairKey({ server, consumer }));
    if (!result || result === "ambiguous") {
      failures.push({ server, consumer, kind: result ?? "missing" });
    } else if (!result.ok) {
      const failure = formatContractFailure(server + " × " + consumer, result.error, options);
      failures.push({ server, consumer, kind: "failed", failure });
    }
  }
  return failures;
}

/** Produce a JSON-safe report for CI. Missing required pairs count as skipped and fail the policy. */
export function createContractReport(
  results: readonly ContractMatrixResult[],
  required: readonly ContractMatrixPair[],
  options?: ContractReportOptions,
): ContractReport {
  required = snapshotRequired(required);
  results = snapshotResults(results);
  if (options?.requireNonEmptyPolicy && required.length === 0) {
    throw new ContractConfigurationError("matrix", "required", "Deployment policy requires at least one required combination");
  }
  const indexed = indexMatrixResults(results);
  const requiredKeys = new Set(required.map(pairKey));
  const uniquePairs = new Map([...required, ...results].map((pair) => [pairKey(pair), pair]));
  const pairs = [...uniquePairs].map(([id, pair]) => ({
    ...reportPair(indexed, pair, options), required: requiredKeys.has(id),
  }));
  const summary = { passed: 0, failed: 0, skipped: 0 };
  for (const { kind } of pairs) {
    if (kind === "passed") summary.passed++;
    else if (kind === "missing") summary.skipped++;
    else summary.failed++;
  }
  return { version: 1, ok: pairs.every((pair) => !pair.required || pair.kind === "passed"), summary, pairs };
}

const httpToken = "[!#$%&'*+.^_`|~0-9A-Za-z-]+";
const httpQuotedString = String.raw`"(?:[\t\x20-\x21\x23-\x5B\x5D-\x7E\x80-\xFF]|\\[\t\x20-\x7E\x80-\xFF])*"`;
const mediaTypeParameter = new RegExp(
  String.raw`[\t ]*;[\t ]*(?:${httpToken}=(?:${httpToken}|${httpQuotedString}))?`,
  "y",
);

function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;

  const value = contentType.replace(/^[\t ]+|[\t ]+$/g, "");
  const parameterStart = value.indexOf(";");
  const mediaType = (parameterStart === -1 ? value : value.slice(0, parameterStart))
    .replace(/[\t ]+$/, "")
    .toLowerCase();
  // RFC 6838 allows punctuation such as ! and ^ in media subtype names.
  if (
    mediaType !== "application/json" &&
    !/^application\/[a-z0-9!#$&^_.+-]+\+json$/.test(mediaType)
  ) {
    return false;
  }

  if (parameterStart === -1) return true;
  // Consume RFC 9110 parameters in order. A comma between combined header values
  // is invalid here, while quoted commas and escaped characters remain valid.
  mediaTypeParameter.lastIndex = parameterStart;
  while (mediaTypeParameter.lastIndex < value.length) {
    if (!mediaTypeParameter.test(value)) return false;
  }
  return true;
}

function isValidTimeout(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 2_147_483_647;
}

function validateTimeout(name: string, value: number): void {
  if (!isValidTimeout(value)) {
    throw new RangeError(name + " must be an integer between 1 and 2147483647");
  }
}

class ResponseCheckTimeoutError extends Error {}

class ResponseCheckCancelledError extends Error {
  constructor(signal: AbortSignal) {
    super("request was cancelled", { cause: signal.reason });
  }
}

async function waitForResponseCheck<T>(
  check: () => T | Promise<T>,
  timeoutMs: number | undefined,
  signal: AbortSignal | undefined,
  timeoutMessage: string,
): Promise<T> {
  if (signal?.aborted) throw new ResponseCheckCancelledError(signal);
  if (timeoutMs === undefined && signal === undefined) return check();

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const interruptions: Promise<never>[] = [];
  if (signal !== undefined) {
    interruptions.push(new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(new ResponseCheckCancelledError(signal));
      signal.addEventListener("abort", onAbort, { once: true });
    }));
  }
  if (timeoutMs !== undefined) {
    interruptions.push(new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new ResponseCheckTimeoutError(timeoutMessage)), timeoutMs);
    }));
  }
  try {
    const result = Promise.resolve().then(() => {
      if (signal?.aborted) throw new ResponseCheckCancelledError(signal);
      return check();
    });
    return await Promise.race([result, ...interruptions]);
  } finally {
    clearTimeout(timer);
    if (onAbort !== undefined) signal?.removeEventListener("abort", onAbort);
  }
}

interface RequestSignals {
  readonly signal: AbortSignal;
  readonly timeout: AbortSignal;
  abortSource?: "timeout" | "caller";
}

function requestError(
  signals: RequestSignals,
  details: FailureDetails,
  cause: unknown,
  code: "REQUEST_FAILED" | "RESPONSE_BODY_ERROR",
  message: string,
): JsonContractError {
  if (!signals.signal.aborted) return new JsonContractError(code, message, { ...details, cause });
  const timedOut = signals.abortSource === undefined
    ? signals.timeout.aborted && signals.signal.reason === signals.timeout.reason
    : signals.abortSource === "timeout";
  if (timedOut) {
    return new JsonContractError("TIMEOUT", "request timed out", { ...details, cause });
  }
  return new JsonContractError("REQUEST_FAILED", "request was cancelled", {
    ...details, cause, aborted: true,
  });
}

async function readResponseBody<T>(
  read: () => Promise<T>,
  signals: RequestSignals,
  details: FailureDetails,
): Promise<T> {
  try {
    return await read();
  } catch (cause) {
    throw requestError(signals, details, cause, "RESPONSE_BODY_ERROR", "could not read the response body");
  }
}

async function hasBodyBytes(body: ReadableStream<Uint8Array>): Promise<boolean> {
  const reader = body.getReader();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return false;
      if (chunk.value.byteLength > 0) {
        // A cloned response can keep the cancellation promise pending.
        void reader.cancel().catch(() => {});
        return true;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

async function readLimitedResponseBody(
  body: ReadableStream<Uint8Array> | null,
  maxResponseBytes: number,
  signals: RequestSignals,
  details: FailureDetails,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!body) return new Uint8Array();

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    for (;;) {
      const chunk = await readResponseBody(() => reader.read(), signals, details);
      if (chunk.done) break;

      byteLength += chunk.value.byteLength;
      if (byteLength > maxResponseBytes) {
        void reader.cancel().catch(() => {});
        throw new JsonContractError(
          "RESPONSE_TOO_LARGE",
          `response body exceeded the ${maxResponseBytes}-byte limit`,
          details,
        );
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export function createJsonContractClient({
  baseUrl,
  timeoutMs = 5_000,
  parserTimeoutMs,
  maxResponseBytes,
}: JsonContractOptions): JsonContractMetadataClient {
  const base = new URL(baseUrl);
  if (
    !["http:", "https:"].includes(base.protocol) ||
    base.href !== base.origin + "/"
  ) {
    throw new TypeError("baseUrl must be an HTTP(S) origin");
  }
  validateTimeout("timeoutMs", timeoutMs);
  if (parserTimeoutMs !== undefined) {
    validateTimeout("parserTimeoutMs", parserTimeoutMs);
  }
  if (
    maxResponseBytes !== undefined &&
    (!Number.isSafeInteger(maxResponseBytes) || maxResponseBytes < 1)
  ) {
    throw new RangeError("maxResponseBytes must be a positive safe integer");
  }

  async function send({
    path,
    method = "GET",
    headers: inputHeaders,
    json,
    expectedStatus = 200,
    signal: callerSignal,
  }: JsonContractRequest) {
    const url = requestUrl(path, base);

    const requestDetails = {
      method,
      path: url.pathname,
      origin: url.origin,
      expectedStatus,
    };
    if (!isFinalHttpStatus(expectedStatus)) {
      throw new JsonContractError(
        "INVALID_REQUEST",
        "expectedStatus must be an integer between 200 and 599",
        requestDetails,
      );
    }

    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = callerSignal === undefined ? timeout : AbortSignal.any([callerSignal, timeout]);
    const signals: RequestSignals = { signal, timeout };
    if (signal.aborted) {
      throw requestError(signals, requestDetails, signal.reason, "REQUEST_FAILED", "request failed");
    }
    if (callerSignal !== undefined) {
      // Record the source at the abort event, before a second signal can affect the reason observed downstream.
      signal.addEventListener("abort", () => {
        signals.abortSource = timeout.aborted && signal.reason === timeout.reason ? "timeout" : "caller";
      }, { once: true });
    }
    let httpRequest: Request;
    try {
      const headers = new Headers(inputHeaders);
      if (!headers.has("accept")) headers.set("accept", "application/json");

      let body: string | undefined;
      if (json !== undefined) {
        body = JSON.stringify(json);
        if (body === undefined) {
          throw new TypeError("json must serialize to a JSON value");
        }
        if (!headers.has("content-type")) {
          headers.set("content-type", "application/json");
        }
      }

      httpRequest = new Request(url, {
        method,
        headers,
        body,
        redirect: "manual",
      });
    } catch (cause) {
      throw new JsonContractError(
        "INVALID_REQUEST",
        "could not prepare the request",
        { ...requestDetails, cause },
      );
    }

    requestDetails.method = httpRequest.method;
    let response: Response;
    try {
      signal.throwIfAborted();
      // Passing the original signal preserves abort propagation when Fetch copies the request.
      response = await fetch(httpRequest, { signal });
    } catch (cause) {
      throw requestError(signals, requestDetails, cause, "REQUEST_FAILED", "request failed");
    }

    const { status } = response;
    const contentType = response.headers.get("content-type");
    const responseDetails = { ...requestDetails, status, contentType };
    if (status !== expectedStatus) {
      void response.body?.cancel().catch(() => {});
      throw new JsonContractError(
        "UNEXPECTED_STATUS",
        `expected HTTP ${expectedStatus}, received ${status}`,
        responseDetails,
      );
    }

    return { response, signals, responseDetails };
  }

  const requestWithMetadata: JsonContractMetadataClient["requestWithMetadata"] = async (
    options,
    parse,
  ) => {
    const { response, signals, responseDetails } = await send(options);
    const { contentType } = responseDetails;
    if (!isJsonContentType(contentType)) {
      void response.body?.cancel().catch(() => {});
      throw new JsonContractError(
        "UNEXPECTED_CONTENT_TYPE",
        `expected JSON, received ${contentType ?? "no content type"}`,
        responseDetails,
      );
    }

    const bytes =
      maxResponseBytes === undefined
        ? await readResponseBody(
            () => response.arrayBuffer(),
            signals,
            responseDetails,
          )
        : await readLimitedResponseBody(
            response.body,
            maxResponseBytes,
            signals,
            responseDetails,
          );

    let raw: string;
    try {
      raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (cause) {
      throw new JsonContractError(
        "RESPONSE_BODY_ERROR",
        "invalid UTF-8 in the JSON response body",
        { ...responseDetails, cause },
      );
    }

    try {
      const deadline = parserTimeoutMs === undefined ? undefined : performance.now() + parserTimeoutMs;
      // A synchronous parser can hold the event loop past the timer, on success or failure.
      const data = await waitForResponseCheck(async () => {
        try {
          return await parse(raw);
        } finally {
          if (options.signal?.aborted) throw new ResponseCheckCancelledError(options.signal);
          if (deadline !== undefined && performance.now() >= deadline) {
            throw new ResponseCheckTimeoutError("response parser timed out");
          }
        }
      }, parserTimeoutMs, options.signal, "response parser timed out");
      return { data, status: response.status, headers: response.headers };
    } catch (cause) {
      if (cause instanceof ResponseCheckCancelledError) {
        throw new JsonContractError("REQUEST_FAILED", cause.message, {
          ...responseDetails, cause: cause.cause, phase: "parser", aborted: true,
        });
      }
      if (cause instanceof ResponseCheckTimeoutError) {
        throw new JsonContractError("TIMEOUT", cause.message, {
          ...responseDetails, cause, phase: "parser",
        });
      }
      const phase = matches(cause, SchemaJsonSyntaxError, "syntax")
        ? "json"
        : matches(cause, SchemaValidationError, "schema")
          ? "schema"
          : undefined;
      throw new JsonContractError(
        "PARSER_ERROR",
        "consumer parser rejected the response",
        { ...responseDetails, cause, phase },
      );
    }
  };

  const request: JsonContractRequestClient["request"] = async (options, parse) => {
    const { data } = await requestWithMetadata(options, parse);
    return data;
  };

  return {
    request,
    requestWithMetadata,
    async requestWithoutBody(options) {
      const { response, signals, responseDetails } = await send(options);
      const body = response.body;
      if (
        body &&
        (await readResponseBody(() => hasBodyBytes(body), signals, responseDetails))
      ) {
        throw new JsonContractError(
          "UNEXPECTED_RESPONSE_BODY",
          "expected a response without a body",
          responseDetails,
        );
      }

      return { status: response.status, headers: response.headers };
    },
    get(path, parse) {
      return request({ path }, parse);
    },
  };
}
