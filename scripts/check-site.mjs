import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = path.join(ROOT, "website");
const errors = [];
const warnings = [];
const htmlPath = path.join(SITE, "index.html");
const html = fs.readFileSync(htmlPath, "utf8");
const css = fs.readFileSync(path.join(SITE, "styles.css"), "utf8");
const main = fs.readFileSync(path.join(SITE, "main.js"), "utf8");
const config = fs.readFileSync(path.join(SITE, "site-config.js"), "utf8");

const required = ["main", "features", "ai", "workflow", "download", "faq"];
for (const id of required) {
  if (!new RegExp(`id=["']${id}["']`).test(html)) errors.push(`missing #${id}`);
}

for (const token of ["viewport", "description", "og:image", "twitter:card", "application/ld+json"]) {
  if (!html.includes(token)) errors.push(`missing meta/SEO token: ${token}`);
}
if (!/lang=["']zh-CN["']/.test(html)) errors.push("html lang is not zh-CN");
if (!main.includes("downloadMap")) errors.push("main.js does not map download config");
if (!main.includes("window.TYPEFOUNDRY_SITE")) errors.push("main.js does not read TYPEFOUNDRY_SITE");
if (!config.includes("window.TYPEFOUNDRY_SITE")) errors.push("site-config missing TYPEFOUNDRY_SITE");
if (/GlyphForge|Font Club|字形工坊|字体俱乐部/i.test(html)) errors.push("old product name still visible in index.html");
if (!css.includes("prefers-reduced-motion")) errors.push("missing reduced-motion CSS");
if (!html.includes("menu-toggle")) errors.push("missing mobile menu toggle");
if (!fs.existsSync(path.join(SITE, "assets", "yong-blueprint.svg"))) errors.push("missing yong blueprint SVG");
if (/--paper:\s*#f2efe8/i.test(css)) errors.push("old light paper palette still present");
if (/<script[^>]+src=["']https?:/i.test(html)) errors.push("external script found");
if (/@import\s+url\(["']?https?:/i.test(css)) errors.push("external CSS import found");

function localRefs(text, base) {
  const refs = [];
  const re = /(?:src|href)=["']([^"'#?]+)["']/gi;
  let match;
  while ((match = re.exec(text))) {
    const ref = match[1];
    if (/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(ref)) continue;
    if (ref.startsWith("#")) continue;
    refs.push({ ref, dir: base });
  }
  const cssRe = /url\(["']?([^)"']+)["']?\)/gi;
  while ((match = cssRe.exec(text))) {
    const ref = match[1];
    if (/^(?:data:|https?:|%23|#)/i.test(ref)) continue;
    refs.push({ ref, dir: base });
  }
  return refs;
}

const refs = [
  ...localRefs(html, SITE),
  ...localRefs(css, SITE),
];
const seen = new Set();
for (const { ref, dir } of refs) {
  if (ref.startsWith("../")) {
    const resolved = path.resolve(dir, ref);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    if (!fs.existsSync(resolved)) warnings.push(`release/download not present in repo: ${ref}`);
    continue;
  }
  const clean = ref.replace(/^\.\//, "");
  const resolved = path.resolve(dir, clean);
  if (seen.has(resolved)) continue;
  seen.add(resolved);
  if (!fs.existsSync(resolved)) errors.push(`missing local asset: ${ref}`);
}

// Keep release configuration, HTML fallbacks, and advertised version synchronized.
const context = { window: {} };
vm.runInNewContext(config, context, { timeout: 1000 });
const release = context.window.TYPEFOUNDRY_SITE || {};
const packageVersion = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
if (release.version !== packageVersion) errors.push("site version does not match package version");
if (!release.platform || !release.siteUrl) errors.push("missing platform or site URL");
const linkConfig = {
  windows: "downloadWindows",
  mac: "downloadMac",
  macChecksum: "macChecksum",
  release: "releaseNotes",
};
const found = new Set();
for (const match of html.matchAll(/<a\b[^>]*data-download="([^"]+)"[^>]*>/g)) {
  const key = match[1];
  const url = match[0].match(/href="([^"]+)"/)?.[1];
  if (!linkConfig[key] || !release[linkConfig[key]]) {
    errors.push(`unknown or missing download configuration: ${key}`);
    continue;
  }
  found.add(key);
  if (url !== release[linkConfig[key]]) errors.push(`static download URL out of sync: ${key}`);
  if (!url?.includes(`/v${packageVersion}`)) errors.push(`download URL version out of sync: ${key}`);
  if (!main.includes(`config.${linkConfig[key]}`)) errors.push(`missing JS download mapping: ${key}`);
}
for (const key of Object.keys(linkConfig)) {
  if (!found.has(key)) errors.push(`missing download link: ${key}`);
}
for (const match of html.matchAll(/data-version>([^<]+)</g)) {
  if (match[1] !== `v${packageVersion}`) errors.push(`version fallback out of sync: ${match[1]}`);
}
if (!release.downloadWindows?.endsWith(".exe") || !release.downloadMac?.endsWith(".zip")) {
  errors.push("Windows/macOS download extensions do not match");
}
if (!html.includes(`"softwareVersion": "${packageVersion}"`)) errors.push("SEO version out of sync");

for (const item of warnings) console.warn(`[site] warning: ${item}`);
if (errors.length) {
  for (const item of errors) console.error(`[site] error: ${item}`);
  process.exit(1);
}
console.log(`[site] OK: ${required.length} sections, ${seen.size} local references checked${warnings.length ? `, ${warnings.length} release warnings` : ""}`);
