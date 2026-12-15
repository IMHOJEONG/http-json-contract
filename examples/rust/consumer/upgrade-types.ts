import { formatContractFailure, type JsonContractErrorCode, type JsonContractFailure, type RequiredContractPairFailure } from "http-json-contract";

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
