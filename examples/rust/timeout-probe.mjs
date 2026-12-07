import { setInterval, clearInterval } from "node:timers";

new Request(process.env.API_BASE_URL);
const dispatcher = globalThis[Symbol.for("undici.globalDispatcher.1")];
if (!dispatcher) throw new Error("Undici dispatcher not found");
const originalDispatch = dispatcher.dispatch;
dispatcher.dispatch = function(options, handler) {
  console.log(JSON.stringify({ dispatcherBodyTimeoutMs: options.bodyTimeout }));
  return originalDispatch.call(this, options, handler);
};
import { createJsonContractClient } from "./dist/index.js";
const originalTimeout = AbortSignal.timeout;
const originalFetch = globalThis.fetch;
const client = createJsonContractClient({
  baseUrl: process.env.API_BASE_URL,
  maxResponseBytes: 64,
  timeoutMs: 1000,
});
const causes = error => {
  const chain = [];
  for (let reason = error; reason; reason = reason.cause) {
    chain.push({ name: reason.name, code: reason.code });
  }
  return chain;
};
console.log(JSON.stringify({ node: process.version, undici: process.versions.undici, os: process.platform }));
try {
  for (const [label, forceGc, passRootSignal] of [
    ["control", false, false],
    ["force-gc", true, false],
    ["force-gc-root-signal", true, true],
  ]) {
    const startedAt = performance.now();
    let deadlineAt;
    let rootSignal;
    AbortSignal.timeout = milliseconds => {
      rootSignal = originalTimeout(milliseconds);
      rootSignal.addEventListener("abort", () => {
        deadlineAt = Math.round(performance.now() - startedAt);
      }, { once: true });
      return rootSignal;
    };
    globalThis.fetch = passRootSignal
      ? (request, options) => originalFetch(request, { ...options, signal: rootSignal })
      : originalFetch;
    const gcTimer = forceGc ? setInterval(() => global.gc(), 40) : undefined;
    try {
      await client.get("/stalled-response", JSON.parse);
      throw new Error("Expected the response to time out");
    } catch (error) {
      if (error.code !== "TIMEOUT") throw error;
      console.log(JSON.stringify({ label, deadlineAt, elapsedMs: Math.round(performance.now() - startedAt), causes: causes(error) }));
    } finally {
      clearInterval(gcTimer);
      globalThis.fetch = originalFetch;
      AbortSignal.timeout = originalTimeout;
    }
  }
} finally {
  await dispatcher.destroy();
}