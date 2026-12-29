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

const truncationKey = Symbol.for("http-json-contract/truncated/v1");
const shared = globalThis as typeof globalThis & { [truncationKey]?: WeakSet<object> };
const truncated = shared[truncationKey] ?? new WeakSet<object>();
if (!shared[truncationKey] && Object.isExtensible(shared)) Object.defineProperty(shared, truncationKey, { value: truncated });

/** True when diagnostics or checks were omitted because the budget was exhausted. */
export function contractIssuesTruncated(error: unknown): boolean {
  return typeof error === "object" && error !== null && truncated.has(error);
}

export function rememberIssues(target: object, list: readonly ContractIssue[], incomplete = false) {
  if (incomplete) truncated.add(target);
  if (list.length) issues.set(target, Object.freeze(list.map(item => Object.freeze({ ...item }))));
}

/** Recover bounded diagnostics from a thrown check, scenario error or formatted failure. */
export function getContractIssues(error: unknown): readonly ContractIssue[] {
  return error !== null && typeof error === "object" ? issues.get(error) ?? [] : [];
}

function fail(list: ContractIssue[], incomplete = false): never {
  const error = new Error("Contract checks failed");
  rememberIssues(error, list, incomplete);
  throw error;
}

// Checks are synchronous. Restore the parent budget even on a throw, before
// another callback or any queued promise can run.
let budget: number | undefined;
const chains = new WeakSet<object>();

function limit(requested = budget ?? 20) {
  if (!Number.isSafeInteger(requested) || requested < 1 || requested > 1000) throw new RangeError("maxIssues must be 1..1000");
  return Math.min(requested, budget ?? 1000);
}

function invoke(check: () => unknown, remaining: number, row = false) {
  const previous = budget;
  budget = remaining;
  try {
    const result = check();
    if (result === undefined) return;
    if (typeof (result as Promise<unknown>)?.then === "function") {
      void Promise.resolve(result).catch(() => {});
      throw new TypeError("Expected a synchronous check");
    }
    if (row ? typeof (result as ContractObjectChecks)?.required !== "function" : !chains.has(result as object)) {
      throw new TypeError("Invalid check result");
    }
  } finally {
    budget = previous;
  }
}

function diagnostics(error: unknown): readonly ContractIssue[] {
  const nested = getContractIssues(error);
  return nested.length ? nested : [getDiagnostic(error) ?? { code: "CHECK_FAILED" }];
}

/** Run independent synchronous checks in order, throwing a single bounded failure. */
export function collectContractIssues(
  checks: readonly (() => void | ContractObjectChecks | ContractArrayChecks<unknown>)[],
  options: { maxIssues?: number } = {},
): void {
  const max = limit(options.maxIssues);
  const plan = Array.isArray(checks) ? Array.from(checks) : [];
  if (!plan.length || plan.some(check => typeof check !== "function")) throw new TypeError("Expected nonempty checks");
  const found: ContractIssue[] = [];
  let incomplete = false;
  for (const check of plan) {
    const remaining = max - found.length;
    if (!remaining) fail(found, true);
    try {
      invoke(check, remaining);
    } catch (error) {
      const list = diagnostics(error);
      incomplete ||= contractIssuesTruncated(error) || list.length > remaining;
      found.push(...list.slice(0, remaining));
    }
  }
  if (found.length) fail(found, incomplete);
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
      const max = limit();
      for (const name of names) {
        if (seen.has(name)) continue;
        seen.add(name);
        const path = field(name);
        if (read(row, name) === undefined) missing.push({ code: "MISSING_FIELD", path });
        if (missing.length > max) fail(missing.slice(0, max), true);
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
  chains.add(checks);
  return checks;
}

export interface ContractArrayChecks<T> {
  nonEmpty(): ContractArrayChecks<T>;
  uniqueBy(name: string): ContractArrayChecks<T>;
  each(check: (item: T, index: number) => void | ContractObjectChecks): void;
}

export function expectContractArray<T>(value: readonly T[], options?: { maxIssues?: number }): ContractArrayChecks<T>;
export function expectContractArray(value: unknown, options?: { maxIssues?: number }): ContractArrayChecks<unknown>;
export function expectContractArray(value: unknown, options: { maxIssues?: number } = {}): ContractArrayChecks<unknown> {
  const maxIssues = limit(options.maxIssues);
  if (!Array.isArray(value)) fail([{ code: "TYPE_MISMATCH", expected: "array", actual: actual(value) }]);
  const items: readonly unknown[] = value;
  const checks: ContractArrayChecks<unknown> = {
    nonEmpty() {
      if (!items.length) fail([{ code: "EMPTY_ARRAY" }]);
      return checks;
    },
    uniqueBy(name) {
      const max = limit(maxIssues);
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
        if (found.length === max) fail(found, index + 1 < items.length);
      }
      if (found.length) fail(found);
      return checks;
    },
    each(check) {
      if (typeof check !== "function") throw new TypeError("Expected an item check");
      const found: ContractIssue[] = [];
      const length = items.length;
      const max = limit(maxIssues);
      let incomplete = false;
      for (let index = 0; index < length; index++) {
        const remaining = max - found.length;
        if (!remaining) fail(found, true);
        try {
          invoke(() => check(items[index], index), remaining, true);
        } catch (error) {
          const failures = diagnostics(error);
          const diagnostic = getDiagnostic(error);
          incomplete ||= contractIssuesTruncated(error) || failures.length > remaining;
          for (const issue of failures.slice(0, remaining)) {
            const prefix = "[" + index + "]";
            const path = issue.path ?? "";
            const suffix = !path || path.startsWith("[") ? path : "." + path;
            found.push({ ...issue, path: diagnostic && path.startsWith(prefix) ? path : prefix + suffix });
          }
        }
      }
      if (found.length) fail(found, incomplete);
    },
  };
  chains.add(checks);
  return checks;
}
