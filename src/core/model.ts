import type {
  Anchor,
  Component,
  Contour,
  FontInfo,
  Glyph,
  GlyphCategory,
  KerningPair,
  Layer,
  Master,
  Node,
  Project,
} from "../shared/types.ts";
import { APP_VERSION, PROJECT_SCHEMA } from "../shared/brand.ts";

let counter = 0;

export function uid(prefix = "id"): string {
  counter = (counter + 1) % 0xffff;
  const time = Date.now().toString(36);
  const rand = Math.floor(Math.random() * 0xffffff).toString(36);
  return `${prefix}_${time}${counter.toString(36)}${rand}`;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function emptyLayer(width = 0): Layer {
  return { width, contours: [], components: [], anchors: [] };
}

export function createNode(x: number, y: number, type: Node["type"] = "corner"): Node {
  return { x, y, inX: 0, inY: 0, outX: 0, outY: 0, type };
}

export function createContour(nodes: Node[] = [], closed = true): Contour {
  return { id: uid("ct"), closed, nodes };
}

export function createComponent(ref: string, a = 1, b = 0, c = 0, d = 1, e = 0, f = 0): Component {
  return { id: uid("cp"), ref, a, b, c, d, e, f };
}

export function createAnchor(name: string, x: number, y: number): Anchor {
  return { id: uid("an"), name, x, y };
}

export const DEFAULT_FONT_INFO: FontInfo = {
  familyName: "Untitled",
  styleName: "Regular",
  version: "Version 1.000",
  copyright: "",
  designer: "",
  license: "",
  unitsPerEm: 1000,
  ascender: 800,
  descender: -200,
  capHeight: 700,
  xHeight: 500,
  italicAngle: 0,
};

export function categoryForCodepoint(cp: number): GlyphCategory {
  if ((cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x20000 && cp <= 0x3134f)) {
    return "Han";
  }
  if (cp >= 0x300 && cp <= 0x36f) return "Mark";
  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a)) return "Letter";
  if (cp >= 0x30 && cp <= 0x39) return "Number";
  if (cp === 0x20 || cp === 0xa0) return "Separator";
  if (cp >= 0xc0 && cp <= 0x24f) return "Letter";
  if ((cp >= 0x21 && cp <= 0x2f) || (cp >= 0x3a && cp <= 0x40) || (cp >= 0x5b && cp <= 0x60) || (cp >= 0x7b && cp <= 0x7e)) {
    return "Punctuation";
  }
  return "Symbol";
}

export function unicodeLabel(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
}

export function displayGlyphName(glyph: Glyph): string {
  if (glyph.unicodes.length > 0) {
    const ch = String.fromCodePoint(glyph.unicodes[0]);
    if (ch.trim().length > 0) return ch;
  }
  return glyph.name;
}

export function makeMaster(name: string, weight: number, id = uid("m")): Master {
  return { id, name, weight };
}

export function createGlyph(name: string, masters: Master[], unicodes: number[] = []): Glyph {
  const layers: Record<string, Layer> = {};
  for (const m of masters) layers[m.id] = emptyLayer();
  return {
    name,
    unicodes,
    category: unicodes.length ? categoryForCodepoint(unicodes[0]) : "Other",
    export: true,
    layers,
  };
}

export function createEmptyProject(familyName = "Untitled"): Project {
  const master = makeMaster("Regular", 400);
  const now = new Date().toISOString();
  const project: Project = {
    schema: PROJECT_SCHEMA,
    version: 1,
    meta: {
      name: familyName,
      createdAt: now,
      modifiedAt: now,
      appVersion: APP_VERSION,
      sampleText: "Hamburgefontsiv",
    },
    font: { ...DEFAULT_FONT_INFO, familyName },
    masters: [master],
    instances: [{ id: uid("i"), name: "Regular", styleName: "Regular", weight: 400 }],
    glyphOrder: [".notdef", "space", "H", "o"],
    glyphs: {},
    kerning: [],
  };
  for (const name of project.glyphOrder) {
    const unicodes = name === ".notdef" ? [] : name === "space" ? [0x20] : name === "H" ? [0x48] : [0x6f];
    project.glyphs[name] = createGlyph(name, project.masters, unicodes);
    project.glyphs[name].export = true;
    if (name === "H") {
      project.glyphs[name].layers[master.id].width = 760;
    } else if (name === "o") {
      project.glyphs[name].layers[master.id].width = 575;
    } else if (name === "space") {
      project.glyphs[name].layers[master.id].width = 240;
    }
  }
  return project;
}

export function cloneProject(p: Project): Project {
  return structuredClone(p);
}

export function layerOf(glyph: Glyph, masterId: string): Layer {
  return glyph.layers[masterId] ?? emptyLayer();
}

export function ensureLayer(glyph: Glyph, masterId: string, width = 0): Layer {
  let layer = glyph.layers[masterId];
  if (!layer) {
    layer = emptyLayer(width);
    glyph.layers[masterId] = layer;
  }
  return layer;
}

export function renameGlyph(project: Project, oldName: string, newName: string): void {
  const clean = newName.trim();
  if (!clean || clean === oldName) return;
  if (project.glyphs[clean]) throw new Error(`字形名称已存在：${clean}`);
  const glyph = project.glyphs[oldName];
  if (!glyph) return;
  delete project.glyphs[oldName];
  glyph.name = clean;
  project.glyphs[clean] = glyph;
  project.glyphOrder = project.glyphOrder.map((n) => (n === oldName ? clean : n));
  for (const g of Object.values(project.glyphs)) {
    for (const layer of Object.values(g.layers)) {
      for (const component of layer.components) {
        if (component.ref === oldName) component.ref = clean;
      }
    }
  }
  for (const pair of project.kerning) {
    if (pair.left === oldName) pair.left = clean;
    if (pair.right === oldName) pair.right = clean;
  }
}

export function deleteGlyph(project: Project, name: string): void {
  if (name === ".notdef") return;
  delete project.glyphs[name];
  project.glyphOrder = project.glyphOrder.filter((n) => n !== name);
  for (const g of Object.values(project.glyphs)) {
    for (const layer of Object.values(g.layers)) {
      layer.components = layer.components.filter((c) => c.ref !== name);
    }
  }
  project.kerning = project.kerning.filter((p) => p.left !== name && p.right !== name);
}

export function addKerningPair(project: Project, left: string, right: string, value = 0): KerningPair {
  const existing = project.kerning.find((p) => p.left === left && p.right === right);
  if (existing) return existing;
  const pair: KerningPair = { left, right, values: {} };
  for (const m of project.masters) pair.values[m.id] = value;
  project.kerning.push(pair);
  return pair;
}

/** Scale all geometry/metrics so a UPM change keeps visual size. */
export function scaleProjectUpem(project: Project, nextUpem: number): void {
  const prev = project.font.unitsPerEm;
  if (!nextUpem || nextUpem === prev) return;
  const s = nextUpem / prev;
  for (const glyph of Object.values(project.glyphs)) {
    glyph.edited = true;
    for (const layer of Object.values(glyph.layers)) {
      layer.width = round3(layer.width * s);
      for (const contour of layer.contours) {
        for (const n of contour.nodes) {
          n.x = round3(n.x * s);
          n.y = round3(n.y * s);
          n.inX = round3(n.inX * s);
          n.inY = round3(n.inY * s);
          n.outX = round3(n.outX * s);
          n.outY = round3(n.outY * s);
        }
      }
      for (const component of layer.components) {
        component.e = round3(component.e * s);
        component.f = round3(component.f * s);
      }
      for (const anchor of layer.anchors) {
        anchor.x = round3(anchor.x * s);
        anchor.y = round3(anchor.y * s);
      }
    }
  }
  for (const pair of project.kerning) {
    for (const m of project.masters) {
      if (pair.values[m.id] != null) pair.values[m.id] = Math.round(pair.values[m.id] * s);
    }
  }
  project.font.unitsPerEm = nextUpem;
  project.font.ascender = Math.round(project.font.ascender * s);
  project.font.descender = Math.round(project.font.descender * s);
  project.font.capHeight = Math.round(project.font.capHeight * s);
  project.font.xHeight = Math.round(project.font.xHeight * s);
}

export function projectGlyphList(project: Project): Glyph[] {
  return project.glyphOrder
    .map((name) => project.glyphs[name])
    .filter((g): g is Glyph => Boolean(g));
}

export function categoryLabel(cat: GlyphCategory): string {
  switch (cat) {
    case "Han":
      return "汉字";
    case "Letter":
      return "字母";
    case "Number":
      return "数字";
    case "Punctuation":
      return "标点";
    case "Symbol":
      return "符号";
    case "Mark":
      return "附标";
    case "Separator":
      return "分隔";
    default:
      return "其他";
  }
}
