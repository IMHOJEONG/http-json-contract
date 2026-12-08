import assert from "node:assert/strict";
import { test } from "node:test";
import { runConsumerExample } from "./run-consumer-example.ts";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");

test("identifies both failed todos cases while omitting their queries from the errors", (context) => {
  const run = runConsumerExample(new URL("./todos-failure-example.ts", import.meta.url));
  assert.equal(run.status, 1, "Expected the two example tests to fail");

  const { log } = run;
  assert.equal(
    /\/todos\?|view(?:=|%3d)/i.test(log),
    false,
    "The Node test report exposed a request query",
  );
  const failedCases = Array.from(
    log.matchAll(/^not ok \d+ - (.+)$/gm),
    (match) => match[1]?.trim(),
  );
  assert.deepEqual(failedCases, ["GET /todos (compact)", "GET /todos (full)"]);

  const lines = log.split(/\r?\n/).map((line) => line.trim());
  const errors = lines.filter((line) => line.startsWith("error: "));
  const codes = lines.filter((line) =>
    /^code: ['"]?UNEXPECTED_STATUS['"]?$/.test(line),
  );
  const expectedError =
    `GET /todos: expected HTTP 200, received 503 (origin: ${new URL(baseUrl).origin})`;
  assert.equal(errors.length, 2);
  assert.equal(codes.length, 2);
  assert.ok(
    errors.every(
      (line) => line.includes(expectedError) && !/\b(compact|full)\b/.test(line),
    ),
    "Expected both error messages to contain the query-free path and HTTP status",
  );

  for (const name of failedCases) {
    context.diagnostic(`${name} | UNEXPECTED_STATUS | ${expectedError}`);
  }
});
