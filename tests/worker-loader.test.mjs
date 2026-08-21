import assert from "node:assert/strict";
import test from "node:test";
import {
  createLocalSeparatorWorker,
  terminateLocalSeparatorWorker,
} from "../packages/audio-engine/src/local-separator-worker-loader.ts";

test("loads the production AI script into a same-origin Blob Worker", async (context) => {
  const originalFetch = globalThis.fetch;
  const originalWorker = globalThis.Worker;
  const originalCreateObjectUrl = URL.createObjectURL;
  const originalRevokeObjectUrl = URL.revokeObjectURL;
  const calls = { fetch: null, worker: null, revoked: [], terminated: false };

  class WorkerMock {
    constructor(url, options) {
      calls.worker = { url, options };
    }
    addEventListener() {}
    terminate() { calls.terminated = true; }
  }

  globalThis.fetch = async (url, options) => {
    calls.fetch = { url, options };
    return new Response("x".repeat(100_001), { status: 200 });
  };
  globalThis.Worker = WorkerMock;
  URL.createObjectURL = () => "blob:https://example.test/ai-worker";
  URL.revokeObjectURL = (url) => calls.revoked.push(url);
  context.after(() => {
    globalThis.fetch = originalFetch;
    globalThis.Worker = originalWorker;
    URL.createObjectURL = originalCreateObjectUrl;
    URL.revokeObjectURL = originalRevokeObjectUrl;
  });

  const worker = await createLocalSeparatorWorker("local-ai-test");
  assert.equal(calls.fetch.url, "/workers/local-separator.js");
  assert.deepEqual(calls.fetch.options, { cache: "no-cache", credentials: "same-origin" });
  assert.deepEqual(calls.worker, {
    url: "blob:https://example.test/ai-worker",
    options: { type: "module", name: "local-ai-test" },
  });

  terminateLocalSeparatorWorker(worker);
  assert.equal(calls.terminated, true);
  assert.deepEqual(calls.revoked, ["blob:https://example.test/ai-worker"]);
});
