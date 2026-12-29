import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const executable = "json-contract-example" + (process.platform === "win32" ? ".exe" : "");
const binary = fileURLToPath(new URL("../examples/rust/target/debug/" + executable, import.meta.url));

test("Chrome loads the Rust demo, reruns both contracts and detects eight failure cases", { timeout: 60000 }, async (t) => {
  const server = spawn(binary, [], {
    env: { ...process.env, BIND_ADDR: "127.0.0.1:0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  let browser;
  t.after(async () => {
    try {
      await browser?.close();
    } finally {
      if (server.exitCode === null && server.signalCode === null && server.kill()) await once(server, "exit");
    }
  });
  const lines = createInterface({ input: server.stdout });
  const [origin] = await Promise.race([
    once(lines, "line"),
    once(server, "exit").then(() => { throw Error("Demo server exited before readiness"); }),
  ]);
  assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  const problems = [];
  const scripts = new Set();
  const calls = [];
  page.on("pageerror", error => problems.push(error.message));
  const received = new Map();
  page.on("requestfailed", request => {
    const path = new URL(request.url()).pathname;
    const reason = request.failure()?.errorText;
    // The status and media type examples deliberately cancel the body after headers.
    if (reason === "net::ERR_ABORTED" &&
        ((path === "/todos" && received.get(request) === 503) ||
         (path === "/health" && received.get(request) === 200))) return;
    problems.push({ path, reason });
  });
  page.on("response", response => {
    received.set(response.request(), response.status());
    const path = new URL(response.url()).pathname;
    if (path.startsWith("/assets/")) {
      if (!response.ok()) problems.push(path + " HTTP " + response.status());
      if (path.endsWith(".js")) scripts.add(path);
    }
    if (path === "/v2/preferences") calls.push(response.url());
  });

  assert.equal((await page.goto(origin)).status(), 200);
  assert.deepEqual(problems, []);
  assert.ok(scripts.has("/assets/src/identity.js"), "Missing identity module");
  const report = async () => JSON.parse(await page.locator("#ci-json").textContent());
  async function verifyBoth() {
    await page.locator('#normal [data-tone="pass"][data-band]').waitFor();
    await page.locator('#renamed [data-tone="fail"][data-band]').waitFor();
    const result = await report();
    assert.deepEqual(result.summary, { passed: 1, failed: 1, skipped: 0 });
    assert.equal(result.pairs[0].kind, "passed");
    assert.equal(result.pairs[1].failure.code, "RESPONSE_ASSERTION_FAILED");
    assert.equal(result.pairs[1].failure.phase, "assertion");
    assert.equal(await page.locator("#renamed [data-after]").textContent(), "알림 켜짐");
  }
  await verifyBoth();
  await page.locator("#deployment-results").waitFor();
  const policies = JSON.parse(await page.locator("#deployment-json").textContent());
  assert.equal(policies.serverFirst.ok, true);
  assert.equal(policies.serverRollback.ok, false);

  // Clear the previous dual result first so stale DOM cannot pass the rerun check.
  await page.locator("#normal [data-run]").click();
  await page.locator('#normal [data-tone="pass"][data-band]').waitFor();
  assert.deepEqual((await report()).summary, { passed: 1, failed: 0, skipped: 1 });
  calls.length = 0;
  await page.locator("#run-all").click();
  await verifyBoth();
  assert.deepEqual(calls.map(url => new URL(url).search), ["", "?rename_field=true"]);

  for (const [value, code] of Object.entries({
    status: "UNEXPECTED_STATUS", mediaType: "UNEXPECTED_CONTENT_TYPE", json: "PARSER_ERROR",
    multiple: "RESPONSE_ASSERTION_FAILED", duplicate: "RESPONSE_ASSERTION_FAILED", location: "MISSING_RESPONSE_HEADER", cacheMissing: "MISSING_RESPONSE_HEADER", cacheMixed: "UNEXPECTED_RESPONSE_HEADER",
  })) {
    await page.selectOption("#failure-case", value);
    await page.locator("#failure-picker button").click();
    await page.locator('#failure-results [data-tone="pass"]').waitFor();
    assert.equal(await page.locator("#failure-code").textContent(), code);
    for (const id of ["expected", "actual", "reason"]) {
      assert.ok((await page.locator("#failure-" + id).textContent()).trim());
    }
    if (value === "multiple") {
      assert.match(await page.locator("#failure-actual").textContent(), /3건/);
      assert.match(await page.locator("#failure-reason").textContent(), /중복.*title.*null.*completed.*string/);
    }
    if (value === "duplicate") assert.match(await page.locator("#failure-actual").textContent(), /todos\[1\]\.id/);
    if (value.startsWith("cache")) assert.equal(await page.locator("#failure-header-list li").count(), 2);
  }
  assert.deepEqual(problems, []);
  t.diagnostic("Chrome " + browser.version() + " loaded " + scripts.size + " modules and verified the rerun");
});
