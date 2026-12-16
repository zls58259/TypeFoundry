import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const iconDir = path.join(root, "assets", "icon");
const svg = fs.readFileSync(path.join(iconDir, "icon.svg"), "utf8");
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1024px;height:1024px;background:transparent;overflow:hidden}
svg{display:block;width:1024px;height:1024px}
</style></head><body>${svg}</body></html>`;
const temporary = fs.mkdtempSync(path.join(os.tmpdir(),"tf-icon-"));
const htmlPath = path.join(temporary, "icon.html");
fs.writeFileSync(htmlPath, html);

const chrome =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const base = path.join(iconDir, "icon-1024.png");
const frame = path.join(temporary, "icon.png");
const render = spawnSync(
  chrome,
  [
    "--headless=new",
    `--user-data-dir=${path.join(temporary,"profile")}`,
    "--no-first-run",
    "--disable-gpu",
    "--hide-scrollbars",
    "--default-background-color=00000000",
    "--window-size=1024,1024",
    `--screenshot=${frame}`,
    `file://${htmlPath}`,
  ],
  { stdio: "ignore", timeout:15000 },
);
// Some Chrome builds leave the isolated headless process alive after the PNG is complete.
if (!fs.existsSync(frame)) throw render.error || new Error("Chrome did not render the icon");
const bytes = fs.readFileSync(frame);
if (bytes.length < 32 || bytes.readUInt32BE(16)!==1024 || bytes.readUInt32BE(20)!==1024 ||
    bytes.subarray(-8,-4).toString()!=="IEND") throw new Error("Incomplete app icon");
fs.copyFileSync(frame,base);
fs.rmSync(temporary,{recursive:true,force:true});

const iconset = path.join(iconDir, "TypeFoundry.iconset");
fs.rmSync(iconset, { recursive: true, force: true });
fs.mkdirSync(iconset, { recursive: true });
const sizes = [
  [16, "icon_16x16.png"],
  [32, "icon_16x16@2x.png"],
  [32, "icon_32x32.png"],
  [64, "icon_32x32@2x.png"],
  [128, "icon_128x128.png"],
  [256, "icon_128x128@2x.png"],
  [256, "icon_256x256.png"],
  [512, "icon_256x256@2x.png"],
  [512, "icon_512x512.png"],
  [1024, "icon_512x512@2x.png"],
];
for (const [size, name] of sizes) {
  execFileSync("sips", ["-z", String(size), String(size), base, "--out", path.join(iconset, name)], {
    stdio: "ignore",
  });
}
const icns = path.join(iconDir, "TypeFoundry.icns");
execFileSync("iconutil", ["-c", "icns", iconset, "-o", icns], { stdio: "inherit" });
console.log(`icon: ${icns}`);
