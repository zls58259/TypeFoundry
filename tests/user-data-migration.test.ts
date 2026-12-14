import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  LEGACY_APP_DATA_DIRS,
  LEGACY_DATA_FILES,
  MIGRATION_MARKER,
  migrateLegacyUserData,
} from "../src/main/userDataMigration.ts";

function tempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("prefers Font Club over GlyphForge per file and skips caches", () => {
  const root = tempDir("typefoundry-migration-");
  const fontClub = path.join(root, "Font Club");
  const glyphForge = path.join(root, "GlyphForge");
  const target = path.join(root, "Type Foundry");
  fs.mkdirSync(fontClub, { recursive: true });
  fs.mkdirSync(glyphForge, { recursive: true });
  for (const name of LEGACY_DATA_FILES) {
    fs.writeFileSync(path.join(fontClub, name), `fontclub:${name}`);
    fs.writeFileSync(path.join(glyphForge, name), `glyphforge:${name}`);
  }
  fs.mkdirSync(path.join(fontClub, "Cache"), { recursive: true });
  fs.writeFileSync(path.join(fontClub, "Cache", "cache.bin"), "cache");

  const result = migrateLegacyUserData([fontClub, glyphForge], target);
  assert.deepEqual(result.migrated.sort(), [...LEGACY_DATA_FILES].sort());
  assert.equal(fs.readFileSync(path.join(target, "prefs.json"), "utf8"), "fontclub:prefs.json");
  assert.equal(fs.existsSync(path.join(target, "Cache")), false);
  assert.equal(fs.existsSync(path.join(target, MIGRATION_MARKER)), true);
  assert.equal(fs.existsSync(fontClub), true);
  assert.equal(fs.existsSync(glyphForge), true);
});

test("falls back to GlyphForge when Font Club lacks the file", () => {
  const root = tempDir("typefoundry-migration-");
  const fontClub = path.join(root, "Font Club");
  const glyphForge = path.join(root, "GlyphForge");
  const target = path.join(root, "Type Foundry");
  fs.mkdirSync(fontClub);
  fs.mkdirSync(glyphForge);
  fs.writeFileSync(path.join(fontClub, "prefs.json"), "fontclub");
  fs.writeFileSync(path.join(glyphForge, "autosave.json"), "glyphforge");

  const result = migrateLegacyUserData([fontClub, glyphForge], target);
  assert.deepEqual(result.migrated.sort(), ["autosave.json", "prefs.json"]);
  assert.equal(fs.readFileSync(path.join(target, "prefs.json"), "utf8"), "fontclub");
  assert.equal(fs.readFileSync(path.join(target, "autosave.json"), "utf8"), "glyphforge");
});

test("never overwrites existing new data", () => {
  const root = tempDir("typefoundry-migration-");
  const oldDir = path.join(root, "Font Club");
  const target = path.join(root, "Type Foundry");
  fs.mkdirSync(oldDir);
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(oldDir, "prefs.json"), "old");
  fs.writeFileSync(path.join(target, "prefs.json"), "new");

  const result = migrateLegacyUserData([oldDir], target);
  assert.deepEqual(result.migrated, []);
  assert.equal(fs.readFileSync(path.join(target, "prefs.json"), "utf8"), "new");
  assert.equal(fs.existsSync(path.join(target, MIGRATION_MARKER)), false);
});

test("is a no-op when the source is missing or already migrated", () => {
  const root = tempDir("typefoundry-migration-");
  const oldDir = path.join(root, "Font Club");
  const target = path.join(root, "Type Foundry");
  assert.equal(migrateLegacyUserData([oldDir], target).skippedReason, "missing-source");

  fs.mkdirSync(oldDir);
  fs.writeFileSync(path.join(oldDir, "prefs.json"), "old");
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(target, MIGRATION_MARKER), "{}");
  const result = migrateLegacyUserData([oldDir], target);
  assert.equal(result.skippedReason, "already-migrated");
  assert.equal(fs.existsSync(path.join(target, "prefs.json")), false);
});

test("keeps Font Club ahead of GlyphForge in the migration order", () => {
  assert.deepEqual([...LEGACY_APP_DATA_DIRS], ["Font Club", "GlyphForge"]);
});
