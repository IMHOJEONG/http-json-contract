import { register } from "./identity.js";
type SchemaPathSegment = PropertyKey | { readonly key: PropertyKey };

interface SchemaIssue {
  readonly path?: readonly SchemaPathSegment[];
}

type SchemaResult<T> =
  | { readonly value: T; readonly issues?: undefined }
  | { readonly issues: readonly SchemaIssue[] };

/** The validation part of the Standard Schema v1 interface. */
export interface JsonContractSchema<T> {
  readonly "~standard": {
    readonly version: 1;
    readonly validate: (input: unknown) => SchemaResult<T> | Promise<SchemaResult<T>>;
  };
}

function fieldPath(issue: SchemaIssue): string {
  let path = "";
  for (const segment of issue.path ?? []) {
    const key = typeof segment === "object" ? segment.key : segment;
    if (typeof key === "number" && Number.isSafeInteger(key) && key >= 0) {
      path += `[${key}]`;
    } else if (typeof key === "string" && /^[A-Za-z_$][\w$]*$/.test(key)) {
      path += path ? `.${key}` : key;
    } else {
      path += "[*]";
    }
  }
  return path || "$";
}

export class SchemaValidationError extends Error {
  readonly paths: readonly string[];

  constructor(issues: readonly SchemaIssue[]) {
    super("response did not match the schema");
    this.paths = [...new Set(issues.map(fieldPath))];
    register(this, "schema");
  }
}

export class SchemaJsonSyntaxError extends SyntaxError {
  constructor(cause: unknown) {
    super("response body is not valid JSON", { cause });
    register(this, "syntax");
  }
}

/** Adapt a Standard Schema to the client's existing response parser interface. */
export function parseWithSchema<T>(schema: JsonContractSchema<T>): (body: string) => Promise<T> {
  return async (body) => {
    let input: unknown;
    try {
      input = JSON.parse(body);
    } catch (cause) {
      throw new SchemaJsonSyntaxError(cause);
    }
    const result = await schema["~standard"].validate(input);
    if (result.issues) throw new SchemaValidationError(result.issues);
    return result.value;
  };
}
