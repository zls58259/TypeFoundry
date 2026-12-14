import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { electronZipDir, projectRoot } from "./lib/electron.mjs";

const root = projectRoot();
const release = path.join(root, "release");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const appName = "Type Foundry";
const artifactBase = "TypeFoundry";
const version = pkg.version;

console.log("• building renderer and main");
execFileSync(process.execPath, [path.join(root, "scripts", "build.mjs")], { cwd: root, stdio: "inherit" });

const iconPath = path.join(root, "assets", "icon", "TypeFoundry.icns");
if (!fs.existsSync(iconPath)) {
  console.log("• generating app icon");
  execFileSync(process.execPath, [path.join(root, "scripts", "make-icon.mjs")], {
    cwd: root,
    stdio: "inherit",
  });
}

fs.rmSync(release, { recursive: true, force: true });
fs.mkdirSync(release, { recursive: true });

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const packager = path.join(root, "node_modules", ".bin", "electron-packager");
const args = [
  path.join(root, "dist"),
  appName,
  "--platform=darwin",
  "--arch=arm64",
  "--electron-version=43.3.0",
  `--electron-zip-dir=${electronZipDir()}`,
  `--out=${release}`,
  "--overwrite",
  "--prune=true",
  `--extend-info=${path.join(root, "assets", "Info.extend.plist")}`,
  "--app-bundle-id=com.typefoundry.app.preview014",
  `--app-version=${version}`,
  "--app-copyright=Type Foundry contributors",
  `--icon=${iconPath}`,
];
console.log("• packaging", appName);
const result = spawnSync(packager, args, { cwd: root, stdio: "inherit", env });
if (result.status !== 0) {
  console.error("packaging failed");
  process.exit(result.status ?? 1);
}

const appPath = path.join(release, `${appName}-darwin-arm64`, `${appName}.app`);
if (!fs.existsSync(appPath)) {
  console.error(`packaged app not found: ${appPath}`);
  process.exit(1);
}

// The packager writes CFBundleDisplayName from --name; restore the bilingual
// product name before signing.
try {
  execFileSync("plutil", [
    "-replace",
    "CFBundleDisplayName",
    "-string",
    "Type Foundry｜铸字工场",
    path.join(appPath, "Contents", "Info.plist"),
  ]);
} catch (error) {
  console.warn(`! could not set display name: ${error instanceof Error ? error.message : String(error)}`);
}

// Ship license texts inside the app bundle so DMG/zip include them.
try {
  const licenses = path.join(appPath, "Contents", "Resources", "Licenses");
  fs.mkdirSync(path.join(licenses, "fonts"), { recursive: true });
  fs.copyFileSync(path.join(root, "LICENSE"), path.join(licenses, "LICENSE.txt"));
  fs.copyFileSync(path.join(root, "THIRD_PARTY_NOTICES.md"), path.join(licenses, "THIRD_PARTY_NOTICES.md"));
  const chromium = path.join(release, `${appName}-darwin-arm64`, "LICENSES.chromium.html");
  if (fs.existsSync(chromium)) fs.copyFileSync(chromium, path.join(licenses, "LICENSES.chromium.html"));
  for (const pkg of ["react", "react-dom", "scheduler", "immer", "electron"]) {
    const file = path.join(root, "node_modules", pkg, "LICENSE");
    if (fs.existsSync(file)) fs.copyFileSync(file, path.join(licenses, `${pkg}-LICENSE.txt`));
  }
  fs.copyFileSync(path.join(root, "assets", "sample", "OFL-Roboto.txt"), path.join(licenses, "fonts", "OFL-Roboto.txt"));
  fs.copyFileSync(path.join(root, "assets", "seed", "OFL-NotoSansSC.txt"), path.join(licenses, "fonts", "OFL-NotoSansSC.txt"));
  fs.copyFileSync(path.join(root, "assets", "sample", "NOTICE.md"), path.join(licenses, "fonts", "NOTICE-Roboto.md"));
  fs.copyFileSync(path.join(root, "assets", "seed", "NOTICE.md"), path.join(licenses, "fonts", "NOTICE-NotoSansSC.md"));
} catch (error) {
  console.warn(`! could not bundle licenses: ${error instanceof Error ? error.message : String(error)}`);
}

// Pull in test overrides? No: test hooks are env-only and disabled by default.
try {
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--deep", "--strict", appPath], { stdio: "inherit" });
  console.log("• ad-hoc code signature verified");
} catch {
  console.warn("! ad-hoc signing failed (the app still runs locally after right-click open)");
}

if (process.argv.includes("--app-only")) {
  console.log("App:", appPath);
  process.exit(0);
}

const zipPath = path.join(release, `${artifactBase}-${version}-mac-arm64.zip`);
try {
  execFileSync("ditto", ["-c", "-k", "--sequesterRsrc", "--keepParent", appPath, zipPath], { stdio: "inherit" });
  console.log(`• zip: ${zipPath}`);
} catch {
  console.warn("! zip creation failed");
}

try {
  const dmgPath = path.join(release, `${artifactBase}-${version}-mac-arm64.dmg`);
  execFileSync(
    "hdiutil",
    ["create", "-volname", appName, "-srcfolder", appPath, "-ov", "-format", "UDZO", dmgPath],
    { stdio: "ignore" },
  );
  console.log(`• dmg: ${dmgPath}`);
} catch {
  console.warn("! dmg creation failed");
}

console.log(`\nApp: ${appPath}`);
console.log(`Run: open "${appPath}"`);
