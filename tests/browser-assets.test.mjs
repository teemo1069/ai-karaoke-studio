import assert from "node:assert/strict";
import test from "node:test";
import { browserAssetBaseUrl, browserAssetUrl } from "../packages/audio-engine/src/browser-assets.ts";

test("resolves browser assets under the deployed GitHub Pages project", (context) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { baseURI: "https://teemo1069.github.io/ai-karaoke-studio/" },
  });
  context.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else delete globalThis.document;
  });

  assert.equal(
    browserAssetUrl("/workers/local-separator.js"),
    "https://teemo1069.github.io/ai-karaoke-studio/workers/local-separator.js",
  );
  assert.equal(browserAssetBaseUrl(), "https://teemo1069.github.io/ai-karaoke-studio/");
});
