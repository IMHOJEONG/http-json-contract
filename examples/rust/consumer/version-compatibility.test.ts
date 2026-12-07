import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient, JsonContractError } from "http-json-contract";
import { parsePreferences } from "./preferences.ts";

const baseUrl = process.env.API_BASE_URL;
const candidateUrl = process.env.CANDIDATE_API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
assert.ok(candidateUrl, "CANDIDATE_API_BASE_URL is required");
assert.notEqual(new URL(baseUrl).origin, new URL(candidateUrl).origin);
const baselineApi = createJsonContractClient({ baseUrl });
const candidateApi = createJsonContractClient({ baseUrl: candidateUrl });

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

test("a new theme field preserves what the existing consumer reads", async () => {
  const [baseline, candidate] = await Promise.all([
    baselineApi.get("/preferences", JSON.parse),
    candidateApi.get("/preferences", JSON.parse),
  ]);
  assert.equal(Object.hasOwn(baseline, "theme"), false);
  assert.equal(candidate.theme, "system");
  await expectCompatible("/preferences");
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
