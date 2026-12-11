import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createJsonContractClient,
  formatContractFailure,
  parseWithSchema,
} from "http-json-contract";
import * as v from "valibot";
import { z } from "zod";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const api = createJsonContractClient({ baseUrl });

const parsers = {
  Zod: parseWithSchema(z.object({
    todos: z.array(z.object({ id: z.number(), completed: z.boolean() })),
  })),
  Valibot: parseWithSchema(v.object({
    todos: v.array(v.object({ id: v.number(), completed: v.boolean() })),
  })),
};

for (const [name, parse] of Object.entries(parsers)) {
  test(`${name} accepts an additive field in a real Rust response`, async () => {
    const baseline = await api.get("/todos/schema/baseline", parse);
    const raw = await api.get("/todos/schema/additive", JSON.parse);
    assert.equal(raw.todos[1].priority, 0);
    assert.deepEqual(await api.get("/todos/schema/additive", parse), baseline);
    const completed: boolean = baseline.todos[0]!.completed;
    assert.equal(completed, true);
  });

  for (const change of ["renamed", "string-completed"]) {
    test(`${name} reports the field path for the ${change} response`, async () => {
      const path = `/todos/schema/${change}`;
      const testName = `GET ${path} (${name})`;
      await assert.rejects(
        api.request({
          path: `${path}?trace=trace-example`,
          headers: { authorization: "Bearer test-only" },
        }, parse),
        (error) => {
          assert.deepEqual(formatContractFailure(testName, error), {
            testName,
            code: "PARSER_ERROR",
            phase: "schema",
            method: "GET",
            path,
            origin: new URL(baseUrl).origin,
            status: 200,
            expectedStatus: 200,
            fieldPaths: ["todos[1].completed"],
          });
          return true;
        },
      );
    });
  }
}

test("identifies malformed JSON before calling the schema validator", async () => {
  let validated = false;
  const parse = parseWithSchema({
    "~standard": {
      version: 1,
      validate() {
        validated = true;
        return { value: undefined };
      },
    },
  });
  await assert.rejects(api.get("/invalid-json", parse), (error) => {
    assert.deepEqual(formatContractFailure("GET /invalid-json", error), {
      testName: "GET /invalid-json",
      code: "PARSER_ERROR",
      phase: "json",
      method: "GET",
      path: "/invalid-json",
      origin: new URL(baseUrl).origin,
      status: 200,
      expectedStatus: 200,
    });
    return true;
  });
  assert.equal(validated, false);
});

test("honors exact allowlisted paths and gives full field omission precedence", async () => {
  const name = "GET /todos/schema/renamed";
  await assert.rejects(api.get("/todos/schema/renamed", parsers.Zod), (error) => {
    const exact = formatContractFailure(name, error, {
      allowedFieldPaths: ["todos[0].completed", "todos[1].completed"],
    });
    assert.deepEqual("fieldPaths" in exact && exact.fieldPaths, ["todos[1].completed"]);
    const unmatched = formatContractFailure(name, error, { allowedFieldPaths: ["todos[0].completed"] });
    assert.deepEqual("fieldPaths" in unmatched && unmatched.fieldPaths, []);
    const hidden = formatContractFailure(name, error, { includeFieldPaths: false, allowedFieldPaths: ["todos[*].completed"] });
    assert.equal("fieldPaths" in hidden, false);
    return true;
  });
});

test("matches individual numeric indexes in an allowlisted path without treating object keys as indexes", async () => {
  const parse = parseWithSchema({
    "~standard": {
      version: 1,
      validate: () => ({ issues: [
        { path: ["teams", 0, "todos", 1, "completed"] },
        { path: ["teams", 1, "todos", 0, "completed"] },
        { path: ["flags", "opaque-key-fixture"] },
        { path: ["teams", "1", "notes"] },
      ] }),
    },
  });
  await assert.rejects(api.get("/todos/schema/baseline", parse), (error) => {
    const path = "teams[0].todos[*].completed";
    const report = formatContractFailure("nested paths", error, {
      allowedFieldPaths: [path, "flags[*]", "teams[*].notes", path],
    });
    assert.deepEqual("fieldPaths" in report && report.fieldPaths, [path]);
    return true;
  });
});

test("preserves async schema transformations and their output type", async () => {
  const parse = parseWithSchema(z.string().transform(async (text) => text.length));
  const size: number = await api.get("/unicode-response", parse);
  assert.equal(size, "한글 😀 �".length);
});

test("excludes custom parser messages and causes from the report", async () => {
  await assert.rejects(api.get("/todos/schema/baseline?trace=example", () => {
    throw new Error("example response detail");
  }), (error) => {
    const report = formatContractFailure("GET /todos", error);
    assert.deepEqual(report, {
      testName: "GET /todos",
      code: "PARSER_ERROR",
      method: "GET",
      path: "/todos/schema/baseline",
      origin: new URL(baseUrl).origin,
      status: 200,
      expectedStatus: 200,
    });
    return true;
  });
});
