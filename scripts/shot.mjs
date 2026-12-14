import { electronBinary, projectRoot } from "./lib/electron.mjs";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = projectRoot();
const outDir = path.join(root, "artifacts");
fs.mkdirSync(outDir, { recursive: true });

if (!fs.existsSync(path.join(root, "dist", "renderer", "index.html"))) {
  const build = spawnSync(process.execPath, [path.join(root, "scripts", "build.mjs")], {
    stdio: "inherit",
    cwd: root,
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const env = { ...process.env, GF_SHOT_DIR: outDir };
delete env.ELECTRON_RUN_AS_NODE;

const extra = process.argv.slice(2);
const child = spawnSync(electronBinary(), [root, ...extra], { stdio: "inherit", env });
process.exit(child.status ?? 0);
