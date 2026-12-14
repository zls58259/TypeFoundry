import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const OUT = path.join(ROOT, "dist");
const DEV = process.argv.includes("--dev");

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "renderer"), { recursive: true });
fs.mkdirSync(path.join(OUT, "main"), { recursive: true });
fs.mkdirSync(path.join(OUT, "preload"), { recursive: true });

const shared = {
  bundle: true,
  sourcemap: DEV ? "inline" : false,
  minify: !DEV,
  logLevel: "info",
  define: { "process.env.NODE_ENV": JSON.stringify(DEV ? "development" : "production") },
};

await esbuild.build({
  ...shared,
  entryPoints: [path.join(ROOT, "src/main/main.ts")],
  outfile: path.join(OUT, "main/main.cjs"),
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
});

await esbuild.build({
  ...shared,
  entryPoints: [path.join(ROOT, "src/preload/preload.ts")],
  outfile: path.join(OUT, "preload/preload.cjs"),
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
});

await esbuild.build({
  ...shared,
  entryPoints: [path.join(ROOT, "src/renderer/main.tsx")],
  outfile: path.join(OUT, "renderer/renderer.js"),
  platform: "browser",
  format: "iife",
  target: "chrome140",
  jsx: "automatic",
  loader: { ".png": "dataurl", ".svg": "text", ".woff2": "dataurl" },
});

await esbuild.build({
  ...shared,
  entryPoints: [path.join(ROOT, "src/renderer/project.worker.ts")],
  outfile: path.join(OUT, "renderer/project.worker.js"),
  platform: "browser", format: "iife", target: "chrome140",
});

fs.copyFileSync(path.join(ROOT, "src/renderer/index.html"), path.join(OUT, "renderer/index.html"));

const sampleAssets = path.join(ROOT, "assets", "sample");
if (fs.existsSync(sampleAssets)) {
  fs.cpSync(sampleAssets, path.join(OUT, "assets", "sample"), { recursive: true });
}
const seedAssets = path.join(ROOT, "assets", "seed");
if (fs.existsSync(seedAssets)) {
  fs.cpSync(seedAssets, path.join(OUT, "assets", "seed"), { recursive: true });
}

fs.writeFileSync(
  path.join(OUT, "package.json"),
  JSON.stringify(
    {
      name: pkg.name,
      productName: "Type Foundry",
      version: pkg.version,
      main: "main/main.cjs",
      description: pkg.description,
    },
    null,
    2,
  ),
);

console.log(`built ${DEV ? "dev" : "prod"} bundle -> dist/`);
