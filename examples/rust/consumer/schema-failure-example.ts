import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createJsonContractClient,
  formatContractFailure,
  parseWithSchema,
  type JsonContractFailureOptions,
  type JsonContractRequest,
} from "http-json-contract";
import * as v from "valibot";
import { z } from "zod";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const api = createJsonContractClient({ baseUrl });
const query = "schema-log-query-fixture";
const authorization = "Bearer schema-log-auth-fixture";
const request = {
  path: `/todos/schema/report-fixture?trace=${query}`,
  headers: { authorization },
};

const parse = parseWithSchema(z.object({
  todos: z.array(z.object({ completed: z.boolean() })),
}));

const recordParsers = {
  Zod: parseWithSchema(z.object({ flags: z.record(z.string(), z.boolean()) })),
  Valibot: parseWithSchema(v.object({ flags: v.record(v.string(), v.boolean()) })),
};

const cases: {
  name: string;
  parser: (body: string) => unknown;
  request: JsonContractRequest;
  options?: JsonContractFailureOptions;
}[] = [
  { name: "GET /todos (schema failure)", parser: parse, request },
  {
    name: "GET /todos (parser failure)",
    request,
    parser: (raw: string) => {
      // Synthetic values exercise the log even when a parser includes raw details in its error.
      throw new Error(`Could not parse ${raw} with ${authorization} and trace ${query}`);
    },
  },
  ...Object.entries(recordParsers).map(([validator, parser]) => ({
    name: `GET /todos (${validator} record failure)`,
    parser,
    request: { ...request, path: `/todos/schema/record-report-fixture?trace=${query}` },
    options: { pathTemplate: "/todos/schema/:example", includeFieldPaths: false },
  })),
];

for (const { name, parser, request, options } of cases) {
  test(name, async () => {
    try {
      await api.request(request, parser);
    } catch (error) {
      if (options?.includeFieldPaths === false) {
        const fullReport = formatContractFailure(name, error);
        assert.ok(
          "fieldPaths" in fullReport && fullReport.fieldPaths?.includes("flags.schemaLogDynamicKeyFixture"),
          "The record fixture must produce a schema error at the dynamic key",
        );
      }
      throw new Error(JSON.stringify(formatContractFailure(name, error, options)));
    }
  });
}
