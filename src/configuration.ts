import { register } from "./identity.js";
type ContractConfigurationScope = "scenario" | "flow" | "matrix";

type ContractConfigurationField =
  | "request" | "expectedStatus" | "body" | "parse" | "assertResponse" | "assertionTimeoutMs"
  | "expectedResponseHeaders" | "client" | "steps" | "servers" | "consumers" | "check" | "results" | "required";

/** A contract configuration error, compatible with callers that catch TypeError. */
export class ContractConfigurationError extends TypeError {
  readonly code = "INVALID_CONTRACT_CONFIGURATION";

  constructor(
    readonly scope: ContractConfigurationScope,
    readonly field: ContractConfigurationField,
    message: string,
  ) {
    super(message);
    register(this, "configuration");
  }
}
