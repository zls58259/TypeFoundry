import fs from "node:fs";
import path from "node:path";

/** The four app-owned files worth carrying across an app rename. Caches and
 * Chromium session storage are deliberately excluded. */
export const LEGACY_DATA_FILES = [
  "prefs.json",
  "project-library.json",
  "autosave.json",
  "ai-config.json",
] as const;

/** Newest legacy directory first. */
export const LEGACY_APP_DATA_DIRS = ["Font Club", "GlyphForge"] as const;
export const MIGRATION_MARKER = "migrated-to-typefoundry.json";

export type MigrationResult = {
  migrated: string[];
  skipped: string[];
  sources: Record<string, string>;
  skippedReason?: "same-path" | "missing-source" | "already-migrated";
};

/**
 * Copy app-owned files from the previous product directories into the new one.
 * Per file, the newest available legacy directory wins. Never overwrites the
 * new directory and never deletes a source directory, so rollback stays safe.
 */
export function migrateLegacyUserData(legacyDirs: readonly string[], userDataDir: string): MigrationResult {
  const target = path.resolve(userDataDir);
  const sources = [...new Set(legacyDirs.map((dir) => path.resolve(dir)))];
  if (!sources.length || sources.every((source) => source === target)) {
    return { migrated: [], skipped: [], sources: {}, skippedReason: "same-path" };
  }
  if (!sources.some((source) => fs.existsSync(source))) {
    return { migrated: [], skipped: [], sources: {}, skippedReason: "missing-source" };
  }

  const markerPath = path.join(target, MIGRATION_MARKER);
  if (fs.existsSync(markerPath)) {
    return {
      migrated: [],
      skipped: [...LEGACY_DATA_FILES],
      sources: {},
      skippedReason: "already-migrated",
    };
  }

  fs.mkdirSync(target, { recursive: true });
  const migrated: string[] = [];
  const skipped: string[] = [];
  const copiedFrom: Record<string, string> = {};
  for (const name of LEGACY_DATA_FILES) {
    const to = path.join(target, name);
    if (fs.existsSync(to)) {
      skipped.push(name);
      continue;
    }
    const from = sources
      .filter((source) => source !== target)
      .map((source) => path.join(source, name))
      .find((candidate) => fs.existsSync(candidate));
    if (!from) {
      skipped.push(name);
      continue;
    }
    try {
      fs.copyFileSync(from, to);
      migrated.push(name);
      copiedFrom[name] = from;
    } catch (error) {
      skipped.push(name);
      console.warn(`[migration] could not copy ${name}: ${(error as Error).message}`);
    }
  }

  if (migrated.length) {
    try {
      fs.writeFileSync(
        markerPath,
        JSON.stringify(
          {
            migratedAt: new Date().toISOString(),
            files: migrated,
            sources: copiedFrom,
          },
          null,
          2,
        ),
        "utf8",
      );
    } catch (error) {
      console.warn(`[migration] could not write marker: ${(error as Error).message}`);
    }
  }
  return { migrated, skipped, sources: copiedFrom };
}
