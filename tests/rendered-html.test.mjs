import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";

test("renders the AI Karaoke Studio product shell", async () => {
  const wasm = await stat(new URL("../dist/client/wasm/ort-wasm-simd-threaded.asyncify.wasm", import.meta.url));
  assert.ok(wasm.size > 20 * 1024 * 1024);
  const aiWorker = await stat(new URL("../dist/client/workers/local-separator.js", import.meta.url));
  assert.ok(aiWorker.size > 100 * 1024 && aiWorker.size < 1024 * 1024);
  const aiWorkerSource = await readFile(new URL("../dist/client/workers/local-separator.js", import.meta.url), "utf8");
  assert.match(aiWorkerSource, /type:\s*"booted"/);
  assert.match(aiWorkerSource, /wasm\/ort-wasm-simd-threaded\.asyncify\.wasm/);
  const clientFiles = await readdir(new URL("../dist/client", import.meta.url), { recursive: true });
  assert.deepEqual(
    clientFiles.filter((path) => path.endsWith(".wasm")).sort(),
    ["wasm/ort-wasm-simd-threaded.asyncify.wasm"],
  );
  const browserScripts = await Promise.all(
    clientFiles
      .filter((path) => path.startsWith("_next/static/chunks/") && path.endsWith(".js"))
      .map((path) => readFile(new URL(`../dist/client/${path}`, import.meta.url), "utf8")),
  );
  const browserBundle = browserScripts.join("\n");
  assert.match(browserBundle, /workers\/local-separator\.js/);
  assert.match(browserBundle, /createObjectURL/);
  assert.match(browserBundle, /麥克風自由開關/);
  assert.match(browserBundle, /升降 Key/);
  assert.match(browserBundle, /速度不變/);
  assert.match(browserBundle, /pitchSemitones/);
  assert.match(browserBundle, /載入本機 AI/);
  assert.match(browserBundle, /目前僅用中央聲道抑制/);
  assert.doesNotMatch(browserBundle, /HYBRID/);
  assert.match(browserBundle, /AI 分離需要 WebGPU/);
  assert.match(browserBundle, /AI 引擎建立逾時/);
  const serverFiles = await readdir(new URL("../dist/server", import.meta.url), { recursive: true });
  assert.equal(serverFiles.some((path) => path.endsWith(".wasm")), false);
  assert.equal(
    clientFiles.some((path) => path.includes("soundtouch-processor") && path.endsWith(".js")),
    true,
  );

  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("cross-origin-embedder-policy"), "require-corp");
  const csp = response.headers.get("content-security-policy") ?? "";
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /huggingface\.co/);
  assert.match(csp, /hf\.co/);
  assert.match(csp, /'wasm-unsafe-eval'/);
  assert.match(csp, /worker-src 'self' blob:/);
  const html = await response.text();
  assert.match(html, /<title>AI Karaoke｜即時伴唱與音軌分離<\/title>/i);
  assert.match(html, /即時 AI KTV/);
  assert.match(html, /AI 音軌分離/);
  assert.match(html, /麥克風自由開關/);
  assert.match(html, /升降 Key/);
  assert.match(html, /未開啟/);
  assert.match(html, /本機運算・音訊不上傳/);
  assert.doesNotMatch(html, /等待 AI Worker/);

  const removedApiResponse = await worker.fetch(
    new Request("http://localhost/api/uploads/initiate", { method: "POST" }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
  assert.equal(removedApiResponse.status, 404);

});
