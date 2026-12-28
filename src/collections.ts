import { getDiagnostic, valueType as actual } from "./expectation.js";
import type { ContractDiagnostic } from "./expectation.js";

export type ContractIssue =
  | ContractDiagnostic
  | { readonly code: "EMPTY_ARRAY" | "MISSING_FIELD" | "EMPTY_STRING" | "INVALID_KEY" | "CHECK_FAILED"; readonly path?: string }
  | { readonly code: "DUPLICATE_KEY"; readonly path?: string; readonly duplicateOf: number };

// Keep supplemental data outside v1 error objects and JSON. Use a separate key so a
// previously loaded v0.1.8 identity table does not need to change.
const key = Symbol.for("http-json-contract/issues/v1");
const realm = globalThis as typeof globalThis & { [key]?: WeakMap<object, readonly ContractIssue[]> };
const issues = realm[key] ?? new WeakMap<object, readonly ContractIssue[]>();
if (!realm[key] && Object.isExtensible(realm)) Object.defineProperty(realm, key, { value: issues });

export function rememberIssues(target: object, list: readonly ContractIssue[]) {
  if (list.length) issues.set(target, Object.freeze(list.map(item => Object.freeze({ ...item }))));
}

/** Recover bounded diagnostics from a thrown check, scenario error or formatted failure. */
export function getContractIssues(error: unknown): readonly ContractIssue[] {
  return error !== null && typeof error === "object" ? issues.get(error) ?? [] : [];
}

function fail(list: ContractIssue[]): never {
  const error = new Error("Contract checks failed");
  rememberIssues(error, list);
  throw error;
}

function field(name: string) {
  if (typeof name !== "string" || !name.trim()) throw new TypeError("Expected a field name");
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : "[*]";
}

function read(row: object, name: string): unknown {
  return Object.getOwnPropertyDescriptor(row, name)?.value;
}

function isRecord(row: unknown): row is object {
  return typeof row === "object" && row !== null && !Array.isArray(row);
}

export interface ContractObjectChecks {
  required(names: readonly string[]): ContractObjectChecks;
  nonEmptyString(name: string): ContractObjectChecks;
  string(name: string): ContractObjectChecks;
  boolean(name: string): ContractObjectChecks;
}

export function expectContractObject(row: unknown): ContractObjectChecks {
  if (!isRecord(row)) fail([{ code: "TYPE_MISMATCH", expected: "object", actual: actual(row) }]);
  const typed = (name: string, expected: "string" | "boolean") => {
    const path = field(name);
    const value = read(row, name);
    if (typeof value !== expected) fail([{ code: "TYPE_MISMATCH", path, expected, actual: actual(value) }]);
    return value;
  };
  const checks: ContractObjectChecks = {
    required(names) {
      if (!Array.isArray(names) || !names.length) throw new TypeError("Expected required fields");
      const missing: ContractIssue[] = [];
      const seen = new Set<string>();
      for (const name of names) {
        if (seen.has(name)) continue;
        seen.add(name);
        const path = field(name);
        if (read(row, name) === undefined) missing.push({ code: "MISSING_FIELD", path });
        if (missing.length === 20) break;
      }
      if (missing.length) fail(missing);
      return checks;
    },
    string(name) { typed(name, "string"); return checks; },
    boolean(name) { typed(name, "boolean"); return checks; },
    nonEmptyString(name) {
      const value = typed(name, "string") as string;
      if (!value.trim()) fail([{ code: "EMPTY_STRING", path: field(name) }]);
      return checks;
    },
  };
  return checks;
}

export interface ContractArrayChecks<T> {
  nonEmpty(): ContractArrayChecks<T>;
  uniqueBy(name: string): ContractArrayChecks<T>;
  each(check: (item: T, index: number) => void | ContractObjectChecks): void;
}

export function expectContractArray<T>(value: readonly T[], options?: { maxIssues?: number }): ContractArrayChecks<T>;
export function expectContractArray(value: unknown, options?: { maxIssues?: number }): ContractArrayChecks<unknown>;
export function expectContractArray(value: unknown, { maxIssues = 20 } = {}): ContractArrayChecks<unknown> {
  if (!Number.isSafeInteger(maxIssues) || maxIssues < 1 || maxIssues > 1000) throw new RangeError("maxIssues must be 1..1000");
  if (!Array.isArray(value)) fail([{ code: "TYPE_MISMATCH", expected: "array", actual: actual(value) }]);
  const items: readonly unknown[] = value;
  const checks: ContractArrayChecks<unknown> = {
    nonEmpty() {
      if (!items.length) fail([{ code: "EMPTY_ARRAY" }]);
      return checks;
    },
    uniqueBy(name) {
      const label = field(name);
      const found: ContractIssue[] = [];
      const seen = new Map<unknown, number>();
      for (const [index, item] of items.entries()) {
        const path = "[" + index + "]" + (label === "[*]" ? "" : ".") + label;
        const id = isRecord(item) ? read(item, name) : undefined;
        const first = seen.get(id);
        if (id === undefined) found.push({ code: "MISSING_FIELD", path });
        else if (!(typeof id === "string" && id.trim()) && !Number.isSafeInteger(id)) found.push({ code: "INVALID_KEY", path });
        else if (first !== undefined) found.push({ code: "DUPLICATE_KEY", path, duplicateOf: first });
        else seen.set(id, index);
        if (found.length === maxIssues) break;
      }
      if (found.length) fail(found);
      return checks;
    },
    each(check) {
      if (typeof check !== "function") throw new TypeError("Expected an item check");
      const found: ContractIssue[] = [];
      const length = items.length;
      for (let index = 0; index < length && found.length < maxIssues; index++) {
        try {
          const result = check(items[index], index);
          if (result !== undefined && typeof (result as unknown as Promise<unknown>)?.then === "function") {
            void Promise.resolve(result).catch(() => {});
            throw new TypeError("each requires a synchronous check");
          }
          if (result !== undefined && typeof result?.required !== "function") throw new TypeError("Invalid check result");
        } catch (error) {
          const nested = getContractIssues(error);
          const diagnostic = getDiagnostic(error);
          const failures: readonly ContractIssue[] = nested.length ? nested : diagnostic ? [diagnostic] : [{ code: "CHECK_FAILED" }];
          for (const issue of failures) {
            const prefix = "[" + index + "]";
            const path = issue.path ?? "";
            const suffix = !path || path.startsWith("[") ? path : "." + path;
            found.push({ ...issue, path: diagnostic && path.startsWith(prefix) ? path : prefix + suffix });
            if (found.length === maxIssues) break;
          }
        }
      }
      if (found.length) fail(found);
    },
  };
  return checks;
}
