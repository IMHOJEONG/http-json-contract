import { SchemaJsonSyntaxError, SchemaValidationError } from "./schema.js";

export { runContractMatrix, type ContractMatrixResult } from "./matrix.js";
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
    this.code = code;
    this.method = details.method;
    this.path = details.path;
    this.origin = details.origin;
    this.expectedStatus = details.expectedStatus;
    this.status = details.status;
    this.contentType = details.contentType;
    this.phase = details.phase;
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
  };

export interface JsonContractFailureOptions {
  /** A static route template, such as `/todos/:id`, to display in place of the request path. */
  readonly pathTemplate?: string;
  /** Include schema field paths, which can contain keys from the response. Defaults to true. */
  readonly includeFieldPaths?: boolean;
}

/** Return selected fields for reports without copying error messages or causes. */
export function formatContractFailure(
  testName: string,
  error: unknown,
  { pathTemplate, includeFieldPaths = true }: JsonContractFailureOptions = {},
): JsonContractFailure {
  if (!(error instanceof JsonContractError)) return { testName, code: "UNKNOWN_ERROR" };
  return {
    testName,
    code: error.code,
    method: error.method,
    path: (pathTemplate ?? error.path).split(/[?#]/, 1)[0] ?? "",
    origin: error.origin,
    expectedStatus: error.expectedStatus,
    status: error.status,
    ...(error.phase === undefined ? {} : { phase: error.phase }),
    ...(includeFieldPaths && error.cause instanceof SchemaValidationError
      ? { fieldPaths: error.cause.paths }
      : {}),
  };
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

function validateTimeout(name: string, value: number): void {
  if (!Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
    throw new RangeError(name + " must be an integer between 1 and 2147483647");
  }
}

class ParserTimeoutError extends Error {}

async function parseResponse<T>(
  parse: (body: string) => T | Promise<T>,
  body: string,
  timeoutMs: number | undefined,
): Promise<T> {
  if (timeoutMs === undefined) return parse(body);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new ParserTimeoutError("response parser timed out")), timeoutMs);
  });
  try {
    return await Promise.race([parse(body), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function readResponseBody<T>(
  read: () => Promise<T>,
  signal: AbortSignal,
  details: FailureDetails,
): Promise<T> {
  try {
    return await read();
  } catch (cause) {
    throw new JsonContractError(
      signal.aborted ? "TIMEOUT" : "RESPONSE_BODY_ERROR",
      signal.aborted ? "request timed out" : "could not read the response body",
      { ...details, cause },
    );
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
  signal: AbortSignal,
  details: FailureDetails,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!body) return new Uint8Array();

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    for (;;) {
      const chunk = await readResponseBody(() => reader.read(), signal, details);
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
  }: JsonContractRequest) {
    const url = new URL(path, base);
    if (
      !path.startsWith("/") ||
      url.origin !== base.origin ||
      url.username ||
      url.password ||
      url.href.includes("#")
    ) {
      throw new TypeError(
        "path must be a same-origin URL path without a fragment",
      );
    }

    const requestDetails = {
      method,
      path: url.pathname,
      origin: url.origin,
      expectedStatus,
    };
    if (
      !Number.isInteger(expectedStatus) ||
      expectedStatus < 200 ||
      expectedStatus > 599
    ) {
      throw new JsonContractError(
        "INVALID_REQUEST",
        "expectedStatus must be an integer between 200 and 599",
        requestDetails,
      );
    }

    const signal = AbortSignal.timeout(timeoutMs);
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
      // Passing the original signal preserves abort propagation when Fetch copies the request.
      response = await fetch(httpRequest, { signal });
    } catch (cause) {
      throw new JsonContractError(
        signal.aborted ? "TIMEOUT" : "REQUEST_FAILED",
        signal.aborted ? "request timed out" : "request failed",
        { ...requestDetails, cause },
      );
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

    return { response, signal, responseDetails };
  }

  const requestWithMetadata: JsonContractMetadataClient["requestWithMetadata"] = async (
    options,
    parse,
  ) => {
    const { response, signal, responseDetails } = await send(options);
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
            signal,
            responseDetails,
          )
        : await readLimitedResponseBody(
            response.body,
            maxResponseBytes,
            signal,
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
      const data = await parseResponse(parse, raw, parserTimeoutMs);
      return { data, status: response.status, headers: response.headers };
    } catch (cause) {
      if (cause instanceof ParserTimeoutError) {
        throw new JsonContractError("TIMEOUT", cause.message, {
          ...responseDetails, cause, phase: "parser",
        });
      }
      const phase = cause instanceof SchemaJsonSyntaxError
        ? "json"
        : cause instanceof SchemaValidationError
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
      const { response, signal, responseDetails } = await send(options);
      const body = response.body;
      if (
        body &&
        (await readResponseBody(() => hasBodyBytes(body), signal, responseDetails))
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
