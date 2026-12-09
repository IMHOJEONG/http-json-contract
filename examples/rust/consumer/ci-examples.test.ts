import assert from "node:assert/strict";
import { test } from "node:test";
import { runConsumerExample } from "./run-consumer-example.ts";

test("keeps response, authorization, and query values out of real failure logs", () => {
  const example = new URL("./schema-failure-example.ts", import.meta.url);
  const { status, log } = runConsumerExample(example);
  assert.equal(status, 1);
  assert.match(log, /^not ok \d+ - GET \/todos \(schema failure\)$/m);
  assert.match(log, /^not ok \d+ - GET \/todos \(parser failure\)$/m);
  assert.equal(Array.from(log.matchAll(/"code":"PARSER_ERROR"/g)).length, 2);
  assert.match(log, /"path":"\/todos\/schema\/report-fixture"/);
  assert.match(log, /"phase":"schema"/);
  assert.match(log, /"fieldPaths":\["todos\[1\]\.completed"\]/);
  assert.ok(process.env.API_BASE_URL, "API_BASE_URL is required");
  assert.ok(log.includes(`"origin":"${new URL(process.env.API_BASE_URL).origin}"`));
  assert.equal(
    /schema-log-(?:body|auth|query)-fixture/i.test(log),
    false,
    "The failure log exposed a synthetic body, authorization, or query value",
  );
});

test("fails CI only when a required deployment combination breaks", () => {
  const example = new URL("./deployment-policy-example.ts", import.meta.url);
  const permitted = runConsumerExample(example, { REQUIRE_SERVER_ROLLBACK: "0" });
  assert.equal(permitted.status, 0, permitted.log);
  assert.match(permitted.log, /^ok \d+ - all required deployment combinations pass$/m);

  const rollback = runConsumerExample(example, { REQUIRE_SERVER_ROLLBACK: "1" });
  assert.equal(rollback.status, 1);
  assert.match(rollback.log, /^not ok \d+ - all required deployment combinations pass$/m);
  assert.match(rollback.log, /"testName":"GET \/preferences \(Rust v1 × TypeScript v2\)"/);
  assert.match(rollback.log, /"code":"PARSER_ERROR"/);
});
