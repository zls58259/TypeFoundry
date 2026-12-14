import type { Contour, Glyph, ParsedFont, ParsedGlyph, Project } from "../shared/types.ts";
import type { ReferenceSource } from "./store.ts";
import { parseTTF } from "../core/ttf/parser.ts";

export type ReferenceKind = "noto" | "roboto";

export type ReferenceGlyph = {
  contours: Contour[];
  /** Width in project font units. */
  width: number;
  source: ReferenceKind;
  sourceLabel: string;
};

const FONT_LABEL: Record<ReferenceKind, string> = {
  noto: "Noto Sans SC",
  roboto: "Roboto",
};

const seedKind = (kind: ReferenceKind): "chinese-regular" | "english-regular" =>
  kind === "noto" ? "chinese-regular" : "english-regular";

const fontCache = new Map<ReferenceKind, Promise<ParsedFont>>();
const indexCache = new WeakMap<ParsedFont, Map<number, ParsedGlyph>>();

function loadFont(kind: ReferenceKind): Promise<ParsedFont> {
  let promise = fontCache.get(kind);
  if (!promise) {
    promise = window.typefoundry
      .readSeed(seedKind(kind))
      .then((bytes) => parseTTF(bytes));
    fontCache.set(kind, promise);
    promise.catch(() => fontCache.delete(kind));
  }
  return promise;
}

function indexFor(font: ParsedFont): Map<number, ParsedGlyph> {
  let index = indexCache.get(font);
  if (!index) {
    index = new Map();
    for (const glyph of font.glyphs) {
      for (const cp of glyph.unicodes) if (!index.has(cp)) index.set(cp, glyph);
    }
    indexCache.set(font, index);
  }
  return index;
}

function findGlyph(font: ParsedFont, cps: number[]): ParsedGlyph | undefined {
  const index = indexFor(font);
  for (const cp of cps) {
    const glyph = index.get(cp);
    if (glyph) return glyph;
  }
  return undefined;
}

function isCjkReference(cp: number): boolean {
  return (
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x20000 && cp <= 0x3134f) ||
    (cp >= 0x2e80 && cp <= 0x2fff) ||
    (cp >= 0x3000 && cp <= 0x303f) ||
    (cp >= 0xff00 && cp <= 0xffef)
  );
}

function chooseKinds(source: ReferenceSource, glyph: Glyph): ReferenceKind[] {
  if (source === "noto") return ["noto"];
  if (source === "roboto") return ["roboto"];
  const preferred: ReferenceKind = glyph.unicodes.some(isCjkReference) ? "noto" : "roboto";
  return preferred === "noto" ? ["noto", "roboto"] : ["roboto", "noto"];
}

function scaledContours(glyph: ParsedGlyph, scale: number): Contour[] {
  return glyph.contours.map((contour, contourIndex) => ({
    id: `ref_${contourIndex}`,
    closed: contour.closed,
    nodes: contour.nodes.map((node) => ({
      x: node.x * scale,
      y: node.y * scale,
      inX: node.inX * scale,
      inY: node.inY * scale,
      outX: node.outX * scale,
      outY: node.outY * scale,
      type: node.type,
    })),
  }));
}

/**
 * Resolve the standard-font reference glyph for the current project glyph.
 * Returns null when no reference glyph exists; throws only if a seed font cannot load/parse.
 */
export async function getReferenceGlyph(
  project: Project,
  glyph: Glyph,
  source: ReferenceSource,
): Promise<ReferenceGlyph | null> {
  if (!glyph.unicodes.length || glyph.name === ".notdef") return null;
  for (const kind of chooseKinds(source, glyph)) {
    const font = await loadFont(kind);
    const parsedGlyph = findGlyph(font, glyph.unicodes);
    if (!parsedGlyph || !parsedGlyph.contours.length) continue;
    const scale = project.font.unitsPerEm / font.upem;
    return {
      contours: scaledContours(parsedGlyph, scale),
      width: parsedGlyph.width * scale,
      source: kind,
      sourceLabel: FONT_LABEL[kind],
    };
  }
  return null;
}
