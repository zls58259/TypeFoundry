import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { electronBinary, projectRoot } from "./lib/electron.mjs";

const root = projectRoot();
const build = spawn(process.execPath, [path.join(root, "scripts", "build.mjs"), "--dev"], {
  cwd: root,
  stdio: "inherit",
});
build.on("exit", (code) => {
  if (code !== 0) process.exit(code ?? 1);
  if (!fs.existsSync(path.join(root, "dist", "renderer", "index.html"))) {
    console.error("build output missing");
    process.exit(1);
  }
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronBinary(), [root], { cwd: root, stdio: "inherit", env });
  child.on("exit", (childCode) => process.exit(childCode ?? 0));
});
