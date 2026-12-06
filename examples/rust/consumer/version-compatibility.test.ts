import assert from "node:assert/strict";
import { test } from "node:test";
import { createJsonContractClient } from "http-json-contract";
import { parsePreferences } from "./preferences.ts";

const baseUrl = process.env.API_BASE_URL;
assert.ok(baseUrl, "API_BASE_URL is required");
const api = createJsonContractClient({ baseUrl });

async function expectCompatible(candidate: string) {
  const [baseline, updated] = await Promise.all([
    api.get("/v1/preferences", parsePreferences),
    api.get(candidate, parsePreferences),
  ]);
  assert.equal(updated.locale, baseline.locale, "locale");
  assert.equal(
    updated.emailNotifications,
    baseline.emailNotifications,
    "emailNotifications",
  );
}

test("a new theme field preserves what the existing consumer reads", async () => {
  const raw = await api.get("/v2/preferences", JSON.parse);
  assert.equal(raw.theme, "system");
  await expectCompatible("/v2/preferences");
});

test("renaming emailNotifications changes the old consumer's opt-out behavior", async () => {
  await assert.rejects(expectCompatible("/v2/preferences?rename_field=true"), {
    code: "ERR_ASSERTION",
    message: /^emailNotifications\b/,
    expected: false,
    actual: true,
  });
});
