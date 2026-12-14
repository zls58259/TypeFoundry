import { electronBinary, projectRoot } from "./lib/electron.mjs";
import { spawn } from "node:child_process";

const root = projectRoot();
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronBinary(), [root], { stdio: "inherit", env });
child.on("exit", (code) => process.exit(code ?? 0));
