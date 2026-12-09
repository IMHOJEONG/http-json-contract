import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient, formatContractFailure, parseWithSchema } from "http-json-contract";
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

const cases = {
  "GET /todos (schema failure)": parse,
  "GET /todos (parser failure)": (raw: string) => {
    // Synthetic values exercise the log even when a parser includes raw details in its error.
    throw new Error(`Could not parse ${raw} with ${authorization} and trace ${query}`);
  },
};

for (const [name, parser] of Object.entries(cases)) {
  test(name, async () => {
    try {
      await api.request(request, parser);
    } catch (error) {
      throw new Error(JSON.stringify(formatContractFailure(name, error)));
    }
  });
}
