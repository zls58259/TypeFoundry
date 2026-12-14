import fs from "node:fs";
import path from "node:path";
import { buildSampleProject } from "../src/core/sample.ts";
import { compileProject } from "../src/core/compile.ts";
import { serializeProject } from "../src/core/project.ts";

const root = path.resolve(import.meta.dirname, "..");
const sourceDir = path.join(root, "assets", "sample", "source");
const regular = fs.readFileSync(path.join(sourceDir, "Roboto-Regular.ttf"));
const bold = fs.readFileSync(path.join(sourceDir, "Roboto-Bold.ttf"));

const built = buildSampleProject(new Uint8Array(regular), new Uint8Array(bold));
const samplePath = path.join(root, "assets", "sample", "typefoundry-sample.typefoundry");
fs.writeFileSync(samplePath, serializeProject(built.project), "utf8");

console.log(
  `sample: ${built.project.glyphOrder.length} glyphs, ${built.project.masters.length} masters, compatible ${built.compatible}/${built.compatible + built.incompatible}`,
);

fs.mkdirSync(path.join(root, "artifacts"), { recursive: true });
for (const weight of [400, 550, 700]) {
  const t0 = performance.now();
  const result = compileProject(built.project, weight, {
    familyName: "Type Foundry Sample",
    styleName: weight === 400 ? "Regular" : weight === 700 ? "Bold" : "Medium",
  });
  const out = path.join(root, "artifacts", `sample-${weight}.ttf`);
  fs.writeFileSync(out, result.bytes);
  console.log(
    `compiled ${weight}: ${result.stats.glyphCount} glyphs, ${result.stats.cmapCount} cps, ${result.stats.kerningPairs} kerns, ${result.stats.bytes} bytes, ${result.stats.ms}ms (wall ${(performance.now() - t0).toFixed(1)}ms), warnings ${result.warnings.length}`,
  );
  for (const w of result.warnings.slice(0, 8)) console.log(`  ! ${w.code}: ${w.message}`);
}

console.log(`wrote ${samplePath}`);
