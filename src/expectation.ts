import { diagnostics } from "./identity.js";

const jsonTypes = ["boolean", "string", "number", "array", "object", "null"] as const;
type JsonType = typeof jsonTypes[number];
type ActualType = JsonType | "missing" | "non-json";

export type ContractDiagnostic = { readonly path?: string } & (
  | { readonly code: "TYPE_MISMATCH"; readonly expected: JsonType; readonly actual: ActualType }
  | { readonly code: "VALUE_MISMATCH"; readonly expected: boolean; readonly actual: boolean }
);

// Only trust diagnostics created here. A thrown parser or assertion error may contain response data.
function mismatch(diagnostic: ContractDiagnostic): never {
  const error = new Error("Response expectation failed");
  diagnostics.set(error, diagnostic);
  throw error;
}

export function getDiagnostic(error: unknown): ContractDiagnostic | undefined {
  return typeof error === "object" && error !== null ? diagnostics.get(error) : undefined;
}

/** Rebuild public reports from known fields, including when constructed by JavaScript callers. */
export function summarizeDiagnostic(diagnostic: { code: unknown; expected: unknown; actual: unknown }, path?: string): ContractDiagnostic | undefined {
  const field = typeof path === "string" ? { path } : {};
  const { code, expected, actual } = diagnostic;
  if (code === "VALUE_MISMATCH" && typeof expected === "boolean" && typeof actual === "boolean") {
    return { code, expected, actual, ...field };
  }
  const isType = (value: unknown): value is JsonType => jsonTypes.some((type) => type === value);
  if (code === "TYPE_MISMATCH" && isType(expected) &&
      (actual === "missing" || actual === "non-json" || isType(actual))) {
    return { code, expected, actual, ...field };
  }
}

export function valueType(value: unknown): ActualType {
  if (value === undefined) return "missing";
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  switch (typeof value) {
    case "number": return Number.isFinite(value) ? "number" : "non-json";
    case "string": return "string";
    case "boolean": return "boolean";
    case "object": return "object";
    default: return "non-json";
  }
}

export interface ContractExpectation {
  /** Label the value with a static field path. Does not read properties or traverse the input. */
  at(path: string): ContractExpectation;
  /** Pass a boolean to compare and report the exact state. Without it only the type is checked. */
  toBeBoolean(): void;
  toBeBoolean(expected: boolean): void;
  toBeString(): void;
  toBeNumber(): void;
  toBeArray(): void;
  toBeObject(): void;
  toBeNull(): void;
}

function expectation(value: unknown, path?: string): ContractExpectation {
  function check(expected: JsonType) {
    const actual = valueType(value);
    if (actual !== expected) mismatch({ code: "TYPE_MISMATCH", path, expected, actual });
  }

  return {
    at(label) {
      if (typeof label !== "string" || !label.trim()) throw new TypeError("Expected a non-empty field path");
      return expectation(value, label);
    },
    toBeBoolean(expected?: boolean) {
      if (arguments.length > 0 && typeof expected !== "boolean") throw new TypeError("Expected a boolean state");
      check("boolean");
      if (expected === undefined) return;
      if (typeof value === "boolean" && value !== expected) {
        mismatch({ code: "VALUE_MISMATCH", path, expected, actual: value });
      }
    },
    toBeString: () => check("string"),
    toBeNumber: () => check("number"),
    toBeArray: () => check("array"),
    toBeObject: () => check("object"),
    toBeNull: () => check("null"),
  };
}

/** Check parsed values without coercing them or including arbitrary response data in errors. */
export function expectContract(value: unknown): ContractExpectation {
  return expectation(value);
}
