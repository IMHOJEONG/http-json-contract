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
  Zod: parseWithSchema(z.object({
    flags: z.record(z.string(), z.boolean()),
    todos: z.array(z.object({ completed: z.boolean() })),
  })),
  Valibot: parseWithSchema(v.object({
    flags: v.record(v.string(), v.boolean()),
    todos: v.array(v.object({ completed: v.boolean() })),
  })),
};
const recordRequest = { ...request, path: `/todos/schema/record-report-fixture?trace=${query}` };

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
  ...Object.entries(recordParsers).flatMap(([validator, parser]) => [
    {
      name: `GET /todos (${validator} record failure)`,
      parser,
      request: recordRequest,
      options: { pathTemplate: "/todos/schema/:example", includeFieldPaths: false },
    },
    {
      name: `GET /todos (${validator} allowed paths)`,
      parser,
      request: recordRequest,
      options: { pathTemplate: "/todos/schema/:example", allowedFieldPaths: ["todos[*].completed"] },
    },
  ]),
];

for (const { name, parser, request, options } of cases) {
  test(name, async () => {
    try {
      await api.request(request, parser);
    } catch (error) {
      if (options) {
        const fullReport = formatContractFailure(name, error);
        assert.ok(
          "fieldPaths" in fullReport && fullReport.fieldPaths?.includes("flags.schemaLogDynamicKeyFixture") &&
            fullReport.fieldPaths.includes("todos[0].completed") && fullReport.fieldPaths.includes("todos[1].completed"),
          "The record fixture must produce a dynamic key error and two array item errors",
        );
      }
      throw new Error(JSON.stringify(formatContractFailure(name, error, options)));
    }
  });
}
