import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";

test("GitHub Pages build is the complete app and never redirects to ChatGPT Sites", async () => {
  const root = new URL("../dist-pages/", import.meta.url);
  const html = await readFile(new URL("index.html", root), "utf8");
  assert.match(html, /<title>AI Karaoke｜即時伴唱與音軌分離<\/title>/);
  assert.match(html, /\/ai-karaoke-studio\/assets\//);
  assert.doesNotMatch(html, /http-equiv=["']refresh/i);
  assert.doesNotMatch(html, /chatgpt\.site/i);

  const files = await readdir(root, { recursive: true });
  assert.equal(files.includes("worklets/pcm-capture-processor.js"), true);
  assert.equal(files.includes("workers/local-separator.js"), true);
  assert.equal(files.includes("wasm/ort-wasm-simd-threaded.asyncify.wasm"), true);
  assert.equal(files.includes("taiwan-cinema-karaoke.webp"), true);
  assert.equal(files.includes(".nojekyll"), true);
  assert.equal(
    files.some((path) => path.includes("soundtouch-processor") && path.endsWith(".js")),
    true,
    "the tempo-preserving pitch worklet must be deployed",
  );

  const worker = await stat(new URL("workers/local-separator.js", root));
  const wasm = await stat(new URL("wasm/ort-wasm-simd-threaded.asyncify.wasm", root));
  assert.ok(worker.size > 100 * 1024);
  assert.ok(wasm.size > 20 * 1024 * 1024);

  const scripts = await Promise.all(
    files.filter((path) => path.startsWith("assets/") && path.endsWith(".js"))
      .map((path) => readFile(new URL(path, root), "utf8")),
  );
  const bundle = scripts.join("\n");
  assert.match(bundle, /workers\/local-separator\.js/);
  assert.match(bundle, /worklets\/pcm-capture-processor\.js/);
  assert.match(bundle, /升降 Key/);
  assert.match(bundle, /速度不變/);
  assert.match(bundle, /pitchSemitones/);
  assert.doesNotMatch(bundle, /chatgpt\.site/i);
});
