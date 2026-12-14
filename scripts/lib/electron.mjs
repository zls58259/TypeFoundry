import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const ELECTRON_VERSION = "43.3.0";

export function projectRoot() {
  return ROOT;
}

function findCachedZip() {
  const cacheRoot = path.join(os.homedir(), "Library", "Caches", "electron");
  const wanted = `electron-v${ELECTRON_VERSION}-darwin-arm64.zip`;
  if (!fs.existsSync(cacheRoot)) return null;
  const stack = [cacheRoot];
  while (stack.length) {
    const dir = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile() && entry.name === wanted) return full;
    }
  }
  return null;
}

/** Returns the Electron.app path used for development runs. */
export function ensureElectron() {
  const local = path.join(ROOT, ".electron", "Electron.app");
  if (fs.existsSync(local)) return local;

  const installed = path.join(ROOT, "node_modules", "electron", "dist", "Electron.app");
  if (fs.existsSync(installed)) return installed;

  const zip = findCachedZip();
  if (!zip) {
    throw new Error(
      `未找到 Electron ${ELECTRON_VERSION} 缓存（~/Library/Caches/electron）。\n` +
        `请联网执行 npx @electron/get 或设置 ELECTRON_MIRROR 后重试。`,
    );
  }
  const out = path.join(ROOT, ".electron");
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  execFileSync("unzip", ["-q", zip, "-d", out], { stdio: "inherit" });
  return path.join(out, "Electron.app");
}

export function electronBinary() {
  return path.join(ensureElectron(), "Contents", "MacOS", "Electron");
}

/** Directory containing the Electron zip, for electron-packager --electron-zip-dir */
export function electronZipDir() {
  const zip = findCachedZip();
  if (!zip) throw new Error("未找到 Electron 缓存 zip，无法打包。");
  return path.dirname(zip);
}

export function runElectron(args, env = {}) {
  const bin = electronBinary();
  const cleanEnv = { ...process.env, ...env };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;
  execFileSync(bin, args, { stdio: "inherit", env: cleanEnv });
}
