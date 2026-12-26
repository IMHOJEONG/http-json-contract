import type { ContractDiagnostic } from "./expectation.js";

// One identity table per JS realm, including nested installs and the two registry names.
// Only errors created by the library are registered, and none are retained strongly.
type Kind = "http" | "scenario" | "configuration" | "flow" | "check" | "schema" | "syntax";
interface Identities {
  errors: WeakMap<Error, Kind>;
  diagnostics: WeakMap<object, ContractDiagnostic>;
}
const key = Symbol.for("http-json-contract/identity/v1");
const realm = globalThis as typeof globalThis & { [key]?: Identities };
const identities = realm[key] ?? {
  errors: new WeakMap<Error, Kind>(),
  diagnostics: new WeakMap<object, ContractDiagnostic>(),
};
if (!realm[key] && Object.isExtensible(realm)) Object.defineProperty(realm, key, { value: identities });

export const diagnostics = identities.diagnostics;

export function register(error: Error, kind: Kind) {
  identities.errors.set(error, kind);
}

export function matches<T extends Error>(
  value: unknown, constructor: new (...args: never[]) => T, kind: Kind,
): value is T {
  return value instanceof constructor || (value instanceof Error && identities.errors.get(value) === kind);
}
