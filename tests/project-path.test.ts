import test from "node:test";
import assert from "node:assert/strict";
import {
  ensureProjectExtension,
  hasProjectExtension,
  stripProjectExtension,
} from "../src/shared/projectPath.ts";

test("recognizes new and both legacy project extensions", () => {
  assert.equal(hasProjectExtension("A.typefoundry"), true);
  assert.equal(hasProjectExtension("A.fontclub"), true);
  assert.equal(hasProjectExtension("A.glyphforge"), true);
  assert.equal(hasProjectExtension("A.json"), false);
});

test("preserves legacy extensions and appends the new extension when absent", () => {
  assert.equal(ensureProjectExtension("/tmp/A.typefoundry"), "/tmp/A.typefoundry");
  assert.equal(ensureProjectExtension("/tmp/A.fontclub"), "/tmp/A.fontclub");
  assert.equal(ensureProjectExtension("/tmp/A.glyphforge"), "/tmp/A.glyphforge");
  assert.equal(ensureProjectExtension("/tmp/A"), "/tmp/A.typefoundry");
});

test("strips any project extension", () => {
  assert.equal(stripProjectExtension("A.typefoundry"), "A");
  assert.equal(stripProjectExtension("A.fontclub"), "A");
  assert.equal(stripProjectExtension("A.glyphforge"), "A");
  assert.equal(stripProjectExtension("A.json"), "A.json");
});
