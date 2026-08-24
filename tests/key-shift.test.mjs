import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_KEY_SHIFT,
  MIN_KEY_SHIFT,
  clampKeyShift,
  formatKeyShift,
} from "../packages/audio-engine/src/key-shift.ts";

test("key shift is limited to a stable karaoke range", () => {
  assert.equal(MIN_KEY_SHIFT, -6);
  assert.equal(MAX_KEY_SHIFT, 6);
  assert.equal(clampKeyShift(-20), -6);
  assert.equal(clampKeyShift(20), 6);
  assert.equal(clampKeyShift(2.6), 3);
  assert.equal(clampKeyShift(Number.NaN), 0);
});

test("key shift labels are short and unambiguous", () => {
  assert.equal(formatKeyShift(0), "原調");
  assert.equal(formatKeyShift(3), "+3");
  assert.equal(formatKeyShift(-2), "-2");
});
