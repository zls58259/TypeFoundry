import type {
  Contour,
  FontInfo,
  Glyph,
  GlyphCategory,
  Layer,
  ParsedFont,
  Project,
} from "../shared/types.ts";
import { categoryForCodepoint, createGlyph, makeMaster, uid } from "./model.ts";
import { APP_VERSION, LEGACY_PROJECT_SCHEMAS, PROJECT_SCHEMA } from "../shared/brand.ts";

export type ImportScope = "basic" | "latin" | "all";

export const BASIC_LATIN_START = 0x20;
export const BASIC_LATIN_END = 0x7e;
const LATIN1_END = 0xff;

export function isInImportScope(cp: number, scope: ImportScope): boolean {
  if (scope === "all") return true;
  if (cp >= BASIC_LATIN_START && cp <= BASIC_LATIN_END) return true;
  if (scope === "latin") return cp >= 0xa0 && cp <= LATIN1_END;
  return false;
}

function normalizeContours(contours: ParsedGlyphContours): Contour[] {
  return contours.map((c, i) => ({
    id: `ct_${i}_${Math.random().toString(36).slice(2, 8)}`,
    closed: c.closed,
    nodes: c.nodes.map((n) => ({ ...n })),
  }));
}

type ParsedGlyphContours = Omit<Contour, "id">[];

function fontInfoFromParsed(parsed: ParsedFont): FontInfo {
  return {
    familyName: parsed.names.familyName || "Imported",
    styleName: parsed.names.styleName || "Regular",
    version: parsed.names.version || "Version 1.000",
    copyright: parsed.names.copyright || "",
    designer: parsed.names.designer || "",
    license: "",
    unitsPerEm: parsed.upem,
    ascender: parsed.metrics.ascender,
    descender: parsed.metrics.descender,
    capHeight: parsed.metrics.capHeight,
    xHeight: parsed.metrics.xHeight,
    italicAngle: parsed.metrics.italicAngle,
  };
}

export type ImportProjectOptions = {
  scope?: ImportScope;
  familyName?: string;
  styleName?: string;
  weight?: number;
  metaName?: string;
};

export function projectFromParsedFont(parsed: ParsedFont, options: ImportProjectOptions = {}): Project {
  const scope = options.scope ?? "basic";
  const weight = options.weight ?? parsed.metrics.weightClass ?? 400;
  const master = makeMaster(options.styleName ?? parsed.names.styleName ?? "Regular", weight);
  const now = new Date().toISOString();
  const font = fontInfoFromParsed(parsed);
  if (options.familyName) font.familyName = options.familyName;
  if (options.styleName) font.styleName = options.styleName;

  const project: Project = {
    schema: PROJECT_SCHEMA,
    version: 1,
    meta: {
      name: options.metaName ?? font.familyName,
      createdAt: now,
      modifiedAt: now,
      appVersion: APP_VERSION,
      sampleText: "Hamburgefontsiv",
    },
    font,
    masters: [master],
    instances: [{ id: uid("i"), name: font.styleName, styleName: font.styleName, weight }],
    glyphOrder: [],
    glyphs: {},
    kerning: [],
  };

  for (const parsedGlyph of parsed.glyphs) {
    const include =
      scope === "all" ||
      parsedGlyph.id === 0 ||
      parsedGlyph.unicodes.some((cp) => isInImportScope(cp, scope));
    if (!include) continue;
    const name = parsedGlyph.id === 0 ? ".notdef" : parsedGlyph.name;
    if (project.glyphs[name]) continue;
    if (name !== ".notdef" && parsedGlyph.unicodes.length === 0) {
      // Keep unencoded glyphs only in "all" scope (components are already flattened).
      if (scope !== "all") continue;
    }
    const glyph = createGlyph(name, project.masters, parsedGlyph.unicodes);
    glyph.category = parsedGlyph.unicodes.length
      ? categoryForCodepoint(parsedGlyph.unicodes[0])
      : "Other";
    const layer = glyph.layers[master.id];
    layer.width = parsedGlyph.width;
    layer.contours = normalizeContours(parsedGlyph.contours);
    project.glyphs[name] = glyph;
    project.glyphOrder.push(name);
  }

  // Ensure .notdef is first.
  if (!project.glyphs[".notdef"]) {
    project.glyphs[".notdef"] = createGlyph(".notdef", project.masters, []);
    project.glyphOrder.unshift(".notdef");
  } else {
    project.glyphOrder = [".notdef", ...project.glyphOrder.filter((n) => n !== ".notdef")];
  }

  for (const pair of parsed.kerning) {
    if (!project.glyphs[pair.left] || !project.glyphs[pair.right]) continue;
    project.kerning.push({
      left: pair.left,
      right: pair.right,
      values: { [master.id]: pair.value },
    });
  }

  if (options.metaName) project.meta.name = options.metaName;
  return project;
}

export type ImportMasterOptions = {
  weight?: number;
  name?: string;
};

/** Add a parsed font as an additional master, matching glyphs by unicode then name. */
export function importAsMaster(project: Project, parsed: ParsedFont, options: ImportMasterOptions = {}): Project {
  if (parsed.upem !== project.font.unitsPerEm) {
    throw new Error(
      `Units per em 不一致：项目 ${project.font.unitsPerEm}，导入字体 ${parsed.upem}。请先统一 UPM。`,
    );
  }
  const weight = options.weight ?? parsed.metrics.weightClass ?? 400;
  const master = makeMaster(options.name ?? parsed.names.styleName ?? `Weight ${weight}`, weight);
  project.masters.push(master);
  project.masters.sort((a, b) => a.weight - b.weight);
  const used = new Set<string>();

  const byUnicode = new Map<number, (typeof parsed.glyphs)[number]>();
  const byName = new Map<string, (typeof parsed.glyphs)[number]>();
  for (const pg of parsed.glyphs) {
    if (pg.unicodes.length) for (const cp of pg.unicodes) byUnicode.set(cp, pg);
    byName.set(pg.name, pg);
  }

  for (const glyph of Object.values(project.glyphs)) {
    let match = glyph.unicodes.map((cp) => byUnicode.get(cp)).find(Boolean);
    if (!match) match = byName.get(glyph.name);
    const layer: Layer = { width: 0, contours: [], components: [], anchors: [] };
    if (match) {
      used.add(match.name);
      layer.width = match.width;
      layer.contours = normalizeContours(match.contours);
    }
    glyph.layers[master.id] = layer;
  }

  project.instances.push({
    id: uid("i"),
    name: parsed.names.styleName ?? `Weight ${weight}`,
    styleName: parsed.names.styleName ?? `Weight ${weight}`,
    weight,
  });

  // Import kerning values for this master where both glyphs exist.
  const pairIndex = new Map<string, (typeof project.kerning)[number]>();
  for (const p of project.kerning) pairIndex.set(`${p.left}\u0000${p.right}`, p);
  for (const k of parsed.kerning) {
    if (!project.glyphs[k.left] || !project.glyphs[k.right]) continue;
    const key = `${k.left}\u0000${k.right}`;
    let pair = pairIndex.get(key);
    if (!pair) {
      pair = { left: k.left, right: k.right, values: {} };
      for (const m of project.masters) pair.values[m.id] = 0;
      project.kerning.push(pair);
      pairIndex.set(key, pair);
    }
    pair.values[master.id] = k.value;
  }
  return project;
}

export function roundProject(project: Project): Project {
  const copy: Project = structuredClone(project);
  const r = (n: number) => Math.round(n * 1000) / 1000;
  for (const glyph of Object.values(copy.glyphs)) {
    for (const layer of Object.values(glyph.layers)) {
      layer.width = r(layer.width);
      for (const contour of layer.contours) {
        for (const n of contour.nodes) {
          n.x = r(n.x);
          n.y = r(n.y);
          n.inX = r(n.inX);
          n.inY = r(n.inY);
          n.outX = r(n.outX);
          n.outY = r(n.outY);
          if (typeof n.cornerRadius === "number" && Number.isFinite(n.cornerRadius)) {
            n.cornerRadius = r(n.cornerRadius);
          }
        }
      }
      for (const a of layer.anchors) {
        a.x = r(a.x);
        a.y = r(a.y);
      }
      for (const c of layer.components) {
        c.e = r(c.e);
        c.f = r(c.f);
      }
    }
  }
  for (const pair of copy.kerning) {
    for (const key of Object.keys(pair.values)) pair.values[key] = Math.round(pair.values[key]);
  }
  return copy;
}

export function serializeProject(project: Project, compact = false): string {
  return JSON.stringify(roundProject(project), null, compact ? 0 : 2);
}

export function deserializeProject(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`项目 JSON 解析失败：${(error as Error).message}`);
  }
  const p = raw as Partial<Project> & { schema?: string };
  const rawSchema = (raw as { schema?: string } | null)?.schema;
  if (
    !p ||
    (rawSchema !== PROJECT_SCHEMA &&
      !LEGACY_PROJECT_SCHEMAS.includes(rawSchema as (typeof LEGACY_PROJECT_SCHEMAS)[number]))
  ) {
    throw new Error("不是 Type Foundry 项目文件");
  }
  if (p.version !== 1) throw new Error(`不支持的项目版本：${String(p.version)}`);
  if (!Array.isArray(p.masters) || p.masters.length === 0) throw new Error("项目缺少主控");
  if (!p.glyphs || !p.glyphOrder) throw new Error("项目缺少字形数据");
  const project = { ...(p as Project), schema: PROJECT_SCHEMA };
  project.kerning ??= [];
  project.instances ??= [];
  for (const master of project.masters) {
    for (const glyph of Object.values(project.glyphs)) {
      if (!glyph.layers[master.id]) {
        glyph.layers[master.id] = { width: 0, contours: [], components: [], anchors: [] };
      }
    }
  }
  project.glyphOrder = project.glyphOrder.filter((name) => Boolean(project.glyphs[name]));
  const ordered = new Set(project.glyphOrder);
  for (const name of Object.keys(project.glyphs)) {
    if (!ordered.has(name)) project.glyphOrder.push(name);
  }
  return project;
}
