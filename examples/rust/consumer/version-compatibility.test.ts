import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkRequiredContractPairs,
  createJsonContractClient,
  JsonContractError,
  runContractMatrix,
} from "http-json-contract";
import { parsePreferences, parsePreferencesV2 } from "./preferences.ts";

const baseUrl = process.env.API_BASE_URL;
const candidateUrl = process.env.CANDIDATE_API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
assert.ok(candidateUrl, "CANDIDATE_API_BASE_URL is required");
assert.notEqual(new URL(baseUrl).origin, new URL(candidateUrl).origin);
const baselineApi = createJsonContractClient({ baseUrl });
const candidateApi = createJsonContractClient({ baseUrl: candidateUrl });
const expectedPreferences = { locale: "ko-KR", emailNotifications: false };

async function expectCompatible(candidatePath: string) {
  const [baseline, updated] = await Promise.all([
    baselineApi.get("/preferences", parsePreferences),
    candidateApi.get(candidatePath, parsePreferences),
  ]);
  assert.equal(updated.locale, baseline.locale, "locale");
  assert.equal(
    updated.emailNotifications,
    baseline.emailNotifications,
    "emailNotifications",
  );
}

test("Rust v1 with TypeScript v1 preserves the existing preferences", async () => {
  const result = await baselineApi.get("/preferences", parsePreferences);
  assert.deepEqual(result, expectedPreferences);
});

test("Rust v2 with TypeScript v1 accepts the added theme field", async () => {
  const [baseline, candidate] = await Promise.all([
    baselineApi.get("/preferences", JSON.parse),
    candidateApi.get("/preferences", JSON.parse),
  ]);
  assert.equal(Object.hasOwn(baseline, "theme"), false);
  assert.equal(candidate.theme, "system");
  await expectCompatible("/preferences");
});

test("Rust v1 with TypeScript v2 fails because theme is required", async () => {
  await assert.rejects(baselineApi.get("/preferences", parsePreferencesV2), {
    name: "JsonContractError",
    code: "PARSER_ERROR",
    origin: new URL(baseUrl).origin,
    status: 200,
    cause: new Error("Invalid preferences theme"),
  });
});

test("Rust v2 with TypeScript v2 reads the required theme", async () => {
  const result = await candidateApi.get("/preferences", parsePreferencesV2);
  assert.deepEqual(result, { ...expectedPreferences, theme: "system" });
});

test("runs all four deployment combinations and keeps the failed pair", async () => {
  const results = await runContractMatrix({
    servers: [
      { name: "Rust v1", value: baselineApi },
      { name: "Rust v2", value: candidateApi },
    ],
    consumers: [
      { name: "TypeScript v1", value: parsePreferences },
      { name: "TypeScript v2", value: parsePreferencesV2 },
    ],
    async check({ server, consumer }) {
      assert.equal((await server.value.get("/preferences", consumer.value)).locale, "ko-KR");
    },
  });
  assert.deepEqual(results.map(({ server, consumer, ok }) => [server, consumer, ok]), [
    ["Rust v1", "TypeScript v1", true],
    ["Rust v1", "TypeScript v2", false],
    ["Rust v2", "TypeScript v1", true],
    ["Rust v2", "TypeScript v2", true],
  ]);
  const failed = results[1];
  assert.ok(failed && !failed.ok);
  assert.ok(failed.error instanceof JsonContractError);
  assert.equal(failed.error.code, "PARSER_ERROR");
  assert.equal(failed.error.origin, new URL(baseUrl).origin);
});

const namedVersions = [{ name: "v1", value: 1 }, { name: "v2", value: 2 }] as const;
const duplicateNames = [namedVersions[0], { name: "v1", value: 2 }] as const;

for (const { servers, consumers, axis } of [
  { servers: duplicateNames, consumers: namedVersions, axis: "Server" },
  { servers: namedVersions, consumers: duplicateNames, axis: "Consumer" },
]) {
  test(`rejects duplicate ${axis.toLowerCase()} names before checking any deployment pair`, async () => {
    let checkCount = 0;
    await assert.rejects(runContractMatrix({
      servers,
      consumers,
      check() { checkCount += 1; },
    }), { name: "TypeError", message: `${axis} names must be unique` });
    assert.equal(checkCount, 0);
  });
}

test("allows the same labels on the server and consumer axes", async () => {
  const results = await runContractMatrix({
    servers: namedVersions,
    consumers: namedVersions,
    check() {},
  });
  assert.deepEqual(results.map(({ server, consumer, ok }) => [server, consumer, ok]), [
    ["v1", "v1", true],
    ["v1", "v2", true],
    ["v2", "v1", true],
    ["v2", "v2", true],
  ]);
});

test("reports missing and failed required pairs without including optional failures or raw errors", () => {
  const rawError = new Error("raw response fixture");
  const failures = checkRequiredContractPairs([
    { server: "v1", consumer: "old", ok: true },
    { server: "v1", consumer: "new", ok: false, error: rawError },
    { server: "shadow", consumer: "old", ok: false, error: rawError },
  ], [
    { server: "v1", consumer: "old" },
    { server: "v2", consumer: "new" },
    { server: "v1", consumer: "new" },
  ]);
  assert.deepEqual(failures, [
    { server: "v2", consumer: "new", kind: "missing" },
    { server: "v1", consumer: "new", kind: "failed", failure: {
      testName: "v1 × new",
      code: "UNKNOWN_ERROR",
    } },
  ]);
});

test("reports conflicting results for a required pair regardless of their order", () => {
  const pair = { server: "stable", consumer: "current" };
  const pass = { ...pair, ok: true } as const;
  const fail = { ...pair, ok: false, error: new Error("synthetic response") } as const;

  assert.deepEqual(checkRequiredContractPairs([pass, fail], [pair]), [{ ...pair, kind: "ambiguous" }]);
  assert.deepEqual(checkRequiredContractPairs([fail, pass], [pair]), [{ ...pair, kind: "ambiguous" }]);
  assert.deepEqual(checkRequiredContractPairs([pass, pass], [pair]), [{ ...pair, kind: "ambiguous" }]);
});

test("validates the boolean status of matrix results restored from JSON", () => {
  const pair = { server: "stable", consumer: "current" };
  const readResult = (ok?: unknown) => JSON.parse(JSON.stringify([{ ...pair, ok }]));

  assert.deepEqual(checkRequiredContractPairs(readResult(true), [pair]), []);
  assert.deepEqual(checkRequiredContractPairs(readResult(false), [pair]), [{
    ...pair, kind: "failed", failure: { testName: "stable × current", code: "UNKNOWN_ERROR" },
  }]);
  for (const invalid of ["false", 0, null, undefined]) {
    assert.throws(() => checkRequiredContractPairs(readResult(invalid), [pair]), {
      name: "TypeError", message: "Contract matrix result ok must be a boolean",
    });
  }
});

test("renaming emailNotifications changes the old consumer's opt-out behavior", async () => {
  await assert.rejects(expectCompatible("/preferences?rename_field=true"), {
    code: "ERR_ASSERTION",
    message: /^emailNotifications\b/,
    expected: false,
    actual: true,
  });
});

test("identifies which server failed for the same request path and status", async () => {
  const servers = [
    { client: baselineApi, origin: new URL(baseUrl).origin },
    { client: candidateApi, origin: new URL(candidateUrl).origin },
  ];

  await Promise.all(
    servers.map(({ client, origin }) =>
      assert.rejects(
        client.request(
          { path: "/preferences?trace=example", expectedStatus: 201 },
          parsePreferences,
        ),
        (error) => {
          assert.ok(error instanceof JsonContractError);
          assert.equal(error.code, "UNEXPECTED_STATUS");
          assert.equal(error.path, "/preferences");
          assert.equal(error.origin, origin);
          assert.equal(
            error.message,
            `GET /preferences: expected HTTP 201, received 200 (origin: ${origin})`,
          );
          return true;
        },
      ),
    ),
  );
});
