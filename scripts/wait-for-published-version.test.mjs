import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const script = fileURLToPath(new URL("./wait-for-published-version.mjs", import.meta.url));
const version = "0.1.4";

async function lookup(replies, { name = "http-json-contract", wait = 8_000, preferOffline = false } = {}) {
  const scratch = await mkdtemp(join(tmpdir(), "contract-registry-"));
  const requests = [];
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const expected = path === "/" + name;
    const reply = replies[Math.min(requests.length, replies.length - 1)];
    requests.push(path);
    const status = expected ? reply.status : 404;
    if (status === 401) response.setHeader("WWW-Authenticate", 'Basic realm="local fixture"');
    response.writeHead(status, { "content-type": "application/json" });
    const servedVersion = reply.version ?? version;
    response.end(JSON.stringify(status === 200 ? {
      name,
      "dist-tags": { latest: servedVersion },
      versions: { [servedVersion]: { name, version: servedVersion } },
    } : { error: "registry fixture" }));
  });

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const registry = "http://127.0.0.1:" + server.address().port;
    const npmrc = join(scratch, "user.npmrc");
    await writeFile(npmrc, name.startsWith("@") ? "@imhojeong:registry=" + registry + "\n" : "");

    const started = performance.now();
    const result = await exec(process.execPath, [script, name, version, registry, npmrc, String(wait), "200"], {
      cwd: scratch,
      env: { ...process.env, npm_config_cache: join(scratch, "cache"), NO_PROXY: "127.0.0.1",
        ...(preferOffline ? { npm_config_prefer_offline: "true" } : {}) },
      timeout: 10_000,
    }).then(
      ({ stdout, stderr }) => ({ status: 0, output: stdout + stderr }),
      ({ code, stdout, stderr }) => ({ status: code, output: stdout + stderr }),
    );
    assert.ok(requests.every((path) => path === "/" + name),
      JSON.stringify({ requests, output: result.output }));
    return { ...result, requests: requests.length, elapsedMs: performance.now() - started };
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(scratch, { recursive: true, force: true });
  }
}

for (const misses of [1, 2]) {
  test(`finds the exact version on attempt ${misses + 1} after HTTP 404`, async () => {
    const result = await lookup([...Array(misses).fill({ status: 404 }), { status: 200 }]);
    assert.equal(result.status, 0, result.output);
    assert.equal(result.requests, misses + 1);
    assert.match(result.output, /Found published http-json-contract@0\.1\.4/);
  });
}

test("keeps waiting when a scoped package only has the previous version", async () => {
  const result = await lookup([{ status: 200, version: "0.1.3" }, { status: 200 }], {
    name: "@imhojeong/http-json-contract",
  });
  assert.equal(result.status, 0, result.output);
  assert.equal(result.requests, 2);
  assert.match(result.output, /Found published @imhojeong\/http-json-contract@0\.1\.4/);
});

test("refreshes cached version metadata even when npm prefers offline installs", async () => {
  const result = await lookup([{ status: 200, version: "0.1.3" }, { status: 200 }], {
    name: "@imhojeong/http-json-contract", preferOffline: true,
  });
  assert.equal(result.status, 0, JSON.stringify(result));
  assert.equal(result.requests, 2);
});

test("stops at the deadline when the exact version stays unavailable", async () => {
  const wait = 3_200;
  const result = await lookup([{ status: 404 }], { wait });
  assert.equal(result.status, 1, result.output);
  // A retry can exhaust the remaining budget while npm starts, before another HTTP request arrives.
  assert.ok(result.requests >= 1, result.output);
  assert.match(result.output, /Waiting for .* to appear in the registry \(E404\)/);
  assert.ok(result.elapsedMs >= wait, `Exited after ${result.elapsedMs} ms: ${result.output}`);
  const timeout = `Timed out waiting for http-json-contract@${version} after ${wait} ms (E404)`;
  assert.ok(result.output.includes(timeout), result.output);
});

for (const status of [401, 403, 500]) {
  test("stops after one request on HTTP " + status, async () => {
    const result = await lookup([{ status }]);
    assert.equal(result.status, 1, result.output);
    assert.equal(result.requests, 1);
    assert.match(result.output, new RegExp("\\(E" + status + "\\)"));
  });
}
