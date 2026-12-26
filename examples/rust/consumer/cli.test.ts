import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const manifest = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const library = Object.keys(manifest.dependencies).find(name => /(^|\/)http-json-contract$/.test(name));
assert.ok(library);
const cli = fileURLToPath(new URL("../bin/http-json-contract.mjs", import.meta.resolve(library)));
const config = `
import { createJsonContractClient, expectContract } from "http-json-contract";
console.log("private-debug");
const client = createJsonContractClient({ baseUrl: process.env.API_BASE_URL });
const common = { client, body: "json", parse: JSON.parse };
export default [
  { ...common, name: "Normal", request: { path: "/preferences", expectedStatus: 200 } },
  { ...common, name: "Todo 완료 상태", request: { path: "/todos/schema/report-fixture?trace=private-query", expectedStatus: 200 },
    assertionMode: "all", report: { allowedFieldPaths: ["todos[*].completed"] },
    assertResponse: [
      { name: "Open", check(data) { expectContract(data.todos[1].completed).at("todos[1].completed").toBeBoolean(); } },
      { name: "Hidden", check() { throw Error("private-message"); } }
    ] }
];`;

function fixture(t: TestContext, source = config) {
  const cwd = mkdtempSync(join(import.meta.dirname, "cli-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, "contract.mjs"), source);
  return cwd;
}

function run(cwd: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [cli, ...args, "--format", "json"], {
    encoding: "utf8", timeout: 15000, cwd,
  });
  assert.ifError(result.error);
  assert.doesNotMatch(result.stdout + result.stderr, /private-|schema-log-body-fixture|report-fixture/);
  return { code: result.status, report: JSON.parse(result.stdout) };
}

test("CLI runs a single exact contract and returns only safe structured failures", (t) => {
  const cwd = fixture(t);
  assert.deepEqual(run(cwd, "list").report.names, ["Normal", "Todo 완료 상태"]);
  const passing = run(cwd, "run", "--name", "Normal");
  assert.equal(passing.code, 0);
  assert.deepEqual(passing.report.summary, { passed: 1, failed: 0, waiting: 0 });
  const { code, report } = run(cwd, "run", "--name", "Todo 완료 상태");
  assert.equal(code, 1);
  assert.equal(report.version, 1);
  assert.equal(report.results.length, 1);
  const [row] = report.results;
  assert.equal(row.name, "Todo 완료 상태");
  assert.equal(row.phase, "assertion");
  assert.deepEqual(row.failure.assertionFailures, [
    { assertionName: "Open", diagnostic: { code: "TYPE_MISMATCH", path: "todos[*].completed", expected: "boolean", actual: "string" } },
    { assertionName: "Hidden" },
  ]);
  assert.deepEqual(run(cwd, "run").report.summary, { passed: 1, failed: 1, waiting: 0 });
  assert.equal(run(cwd, "run", "--name", "Todo").code, 2);
});

test("CLI rejects empty, ambiguous and unsafe watch configurations", (t) => {
  for (const source of ["export default []", 'export default [{name:"A"}, {name:"A"}]', 'throw Error("private-config")']) {
    assert.equal(run(fixture(t, source), "run").code, 2);
  }
  const write = fixture(t, 'export default [{ name: "write", request: { method: "POST" } }]');
  assert.equal(run(write, "watch").report.error, "WATCH_REQUIRES_READ_ONLY_REQUESTS");
});

test("watch recovers after a server restart and rereads edited parser imports", { timeout: 30000 }, async (t) => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json", connection: "close" });
    res.end('{"completed":false}');
  });
  // Node runs after hooks in registration order. Windows locks the child's cwd until exit.
  let child: ChildProcessWithoutNullStreams | undefined;
  t.after(async () => {
    try {
      if (child && child.exitCode === null && child.signalCode === null) {
        child.kill();
        await once(child, "exit");
      }
    } finally {
      server.close();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const cwd = fixture(t, `
import { createJsonContractClient, expectContract } from "http-json-contract";
import { parse } from "./parser.mjs";
export default [{
  client: createJsonContractClient({baseUrl:"http://127.0.0.1:${address.port}"}),
  name: "Toggle", body: "json", request: {path:"/todos",expectedStatus:200}, parse,
  assertResponse(todo) { expectContract(todo.completed).toBeBoolean(false); }
}];`);
  const parser = join(cwd, "parser.mjs");
  writeFileSync(parser, "export const parse = JSON.parse;");
  child = spawn(process.execPath, [cli, "watch", "--interval", "150", "--format", "json"], { cwd });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  async function status() {
    const line = await lines.next();
    assert.equal(line.done, false);
    const report = JSON.parse(line.value);
    return report.error ?? report.results[0].status;
  }
  assert.equal(await status(), "passed");
  server.close();
  await once(server, "close");
  assert.equal(await status(), "waiting");
  server.listen(address.port, "127.0.0.1");
  await once(server, "listening");
  assert.equal(await status(), "passed");
  writeFileSync(parser, "export const parse = ");
  assert.equal(await status(), "CONFIG_LOAD_FAILED");
  writeFileSync(parser, "export const parse = () => ({completed: 'false'});");
  assert.equal(await status(), "failed");
  writeFileSync(parser, "export const parse = JSON.parse;");
  assert.equal(await status(), "passed");
});

test("CLI rejects repeated selectors and options before loading the file", (t) => {
  const cwd = fixture(t, 'throw Error("must not load")');
  for (const args of [
    ["run", "--name", "critical", "--name=green"],
    ["run", "--file=missing.mjs", "--file", "contract.mjs"],
    ["run", "--format=text"],
    ["watch", "--interval=100", "--interval=200"],
  ]) {
    const result = run(cwd, ...args);
    assert.equal(result.code, 2);
    assert.equal(result.report.error, "INVALID_ARGUMENTS");
  }
});

test("CLI uses one stable name for selection, execution and reporting", (t) => {
  const cwd = fixture(t, config.replace('name: "Normal"', 'get name() { return ++reads === 1 ? "Normal" : "Changed" }')
    .replace("export default", "let reads = 0; export default"));
  const { code, report } = run(cwd, "run", "--name", "Normal");
  assert.equal(code, 0);
  assert.deepEqual(report.results, [{ name: "Normal", status: "passed" }]);
  const empty = fixture(t, 'const items = [{}]; items[Symbol.iterator] = function* () {}; export default items;');
  assert.equal(run(empty, "run").code, 2);
});

test("watch sends only the vetted GET and HEAD even when an earlier check edits shared requests",
  { timeout: 15000 }, async (t) => {
    const methods: string[] = [];
    const server = createServer((req, res) => {
      methods.push(req.method!);
      res.writeHead(204, { connection: "close" });
      res.end();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    let watcher: ChildProcessWithoutNullStreams | undefined;
    t.after(async () => {
      server.close();
      if (watcher && watcher.exitCode === null && watcher.signalCode === null) {
        watcher.kill();
        await once(watcher, "exit");
      }
    });
    const cwd = fixture(t, `
import { createJsonContractClient } from "http-json-contract";
const client = createJsonContractClient({baseUrl:"http://127.0.0.1:${address.port}"});
const second = {path:"/second", expectedStatus:204};
let reads = 0;
const third = {path:"/third", expectedStatus:204, get method() { return ++reads === 1 ? "HEAD" : "POST"; }};
export default [
  {name:"edit", body:"json", client:{request:async () => ({})},
    request:{path:"/",expectedStatus:200}, parse:JSON.parse, assertResponse(){second.method="POST"}},
  {name:"get", body:"empty", client, request:second},
  {name:"head", body:"empty", client, request:third},
];`);
    watcher = spawn(process.execPath, [cli, "watch", "--interval", "60000", "--format", "json"], { cwd });
    const lines = createInterface({ input: watcher.stdout });
    const [line] = await once(lines, "line");
    assert.deepEqual(JSON.parse(line).summary, { passed: 3, failed: 0, waiting: 0 });
    assert.deepEqual(methods, ["GET", "HEAD"]);
  });

test("CLI classifies unfinished execution separately from import and assertion timeouts", (t) => {
  const pending = '() => new Promise(() => {})';
  const load = run(fixture(t, "await new Promise(() => {}); export default []"), "run");
  assert.equal(load.code, 2);
  assert.equal(load.report.error, "CONFIG_LOAD_FAILED");
  const parse = run(fixture(t, config.replace("parse: JSON.parse", "parse: " + pending)), "run", "--name", "Normal");
  assert.equal(parse.code, 1);
  assert.equal(parse.report.error, "EXECUTION_INCOMPLETE");
  for (const timeout of ["", "assertionTimeoutMs: 40,"]) {
    const source = config.replace('name: "Normal"', 'name: "Normal", ' + timeout + ' assertResponse: ' + pending);
    const result = run(fixture(t, source), "run", "--name", "Normal");
    assert.equal(result.code, 1);
    assert.equal(result.report.results[0].phase, "assertion");
    assert.equal(result.report.results[0].failure.code, "TIMEOUT");
  }
});

test("CLI snapshots assertions, expected headers and redaction settings before the first request", (t) => {
  const cwd = fixture(t, `
import { createJsonContractClient, expectContract } from "http-json-contract";
const client = createJsonContractClient({baseUrl:process.env.API_BASE_URL});
const common = { client, body:"json", parse:JSON.parse, request:{path:"/preferences",expectedStatus:200} };
const checks = [{name:"Critical", check(){expectContract(false).at("private-key").toBeBoolean(true)}}];
const headers = {"x-required":"present"};
const report = {allowedFieldPaths:["public"]};
export default [
  {...common,name:"Setup",assertResponse(){
    checks[0].check=()=>{}; checks[0].name="private-name";
    delete headers["x-required"]; report.allowedFieldPaths.push("private-key");
  }},
  {...common,name:"Expected",assertResponse:checks,report},
  {...common,name:"Header",expectedResponseHeaders:headers},
];`);
  const all = run(cwd, "run");
  assert.equal(all.code, 1);
  assert.deepEqual(all.report.summary, { passed: 1, failed: 2, waiting: 0 });
  for (const [index, name, code] of [[1, "Expected", "RESPONSE_ASSERTION_FAILED"], [2, "Header", "MISSING_RESPONSE_HEADER"]] as const) {
    const single = run(cwd, "run", "--name", name);
    assert.equal(single.code, 1);
    assert.equal(single.report.results[0].failure.code, code);
    assert.deepEqual(all.report.results[index], single.report.results[0]);
  }
});

test("CLI rejects floating promise failures without logging their reasons", (t) => {
  for (const body of [
    'Promise.reject(Error("private-reason"))',
    '[false].forEach(async flag => { if (!flag) throw Error("private-value") })',
  ]) {
    const source = config.replace('name: "Normal"', 'name: "Normal", assertResponse(){' + body + '}');
    const result = run(fixture(t, source), "run", "--name", "Normal");
    assert.equal(result.code, 1);
    assert.equal(result.report.error, "UNHANDLED_REJECTION");
  }
});

test("CLI awaits returned work and distinguishes worker exit from a module load failure", (t) => {
  const check = (body: string) => run(fixture(t, config.replace('name: "Normal"',
    'name: "Normal", assertResponse(){' + body + '}')), "run", "--name", "Normal");
  const returned = check('return Promise.reject(Error("private-reason"))');
  assert.equal(returned.code, 1);
  assert.equal(returned.report.results[0].failure.code, "RESPONSE_ASSERTION_FAILED");
  const exit = check("process.exit(1)");
  assert.equal(exit.code, 1);
  assert.equal(exit.report.error, "EXECUTION_INCOMPLETE");
});
