export interface JsonContractOptions {
  baseUrl: string | URL;
  timeoutMs?: number;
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
  | "RESPONSE_BODY_ERROR"
  | "PARSER_ERROR";

interface FailureDetails {
  method: string;
  path: string;
  origin?: string;
  expectedStatus: number;
  status?: number;
  contentType?: string | null;
  cause?: unknown;
}

export class JsonContractError extends Error {
  readonly code: JsonContractErrorCode;
  readonly method: string;
  readonly path: string;
  readonly origin?: string;
  readonly expectedStatus: number;
  readonly status: number | undefined;
  readonly contentType: string | null | undefined;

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
        await reader.cancel().catch(() => {});
        return true;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function createJsonContractClient({
  baseUrl,
  timeoutMs = 5_000,
}: JsonContractOptions): JsonContractMetadataClient {
  const base = new URL(baseUrl);
  if (
    !["http:", "https:"].includes(base.protocol) ||
    base.href !== base.origin + "/"
  ) {
    throw new TypeError("baseUrl must be an HTTP(S) origin");
  }
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2_147_483_647
  ) {
    throw new RangeError(
      "timeoutMs must be an integer between 1 and 2147483647",
    );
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
        signal,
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
      response = await fetch(httpRequest);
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
      await response.body?.cancel().catch(() => {});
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
    const mediaType = contentType?.split(";", 1)[0]?.trim().toLowerCase();
    // RFC 6838 allows punctuation such as ! and ^ in media subtype names.
    if (
      mediaType !== "application/json" &&
      !/^application\/[a-z0-9!#$&^_.+-]+\+json$/.test(mediaType ?? "")
    ) {
      await response.body?.cancel().catch(() => {});
      throw new JsonContractError(
        "UNEXPECTED_CONTENT_TYPE",
        `expected JSON, received ${contentType ?? "no content type"}`,
        responseDetails,
      );
    }

    const bytes = await readResponseBody(
      () => response.arrayBuffer(),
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
      const data = await parse(raw);
      return { data, status: response.status, headers: response.headers };
    } catch (cause) {
      throw new JsonContractError(
        "PARSER_ERROR",
        "consumer parser rejected the response",
        { ...responseDetails, cause },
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
