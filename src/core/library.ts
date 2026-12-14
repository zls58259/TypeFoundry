import type {
  Contour,
  Glyph,
  GlyphCategory,
  Layer,
  ParsedFont,
  ParsedGlyph,
  Project,
  Vec2,
} from "../shared/types.ts";
import { APP_VERSION, PROJECT_SCHEMA } from "../shared/brand.ts";
import { categoryForCodepoint, createGlyph, makeMaster, uid } from "./model.ts";
import { friendlyGlyphName, uniqueGlyphName } from "./names.ts";
import { LIBRARY_PRESETS, presetById, presetCodepoints, type LibraryPreset, isHanCodepoint } from "./charsets.ts";

export type SeedFonts = {
  regular?: ParsedFont;
  bold?: ParsedFont;
};

export type SeedMode = "none" | "sample" | "full";

export type CreateLibraryOptions = {
  presetId: string;
  familyName?: string;
  styleName?: string;
  useSeed?: boolean;
  /** For Chinese libraries, sample seeds only the preview/starter characters. */
  seedMode?: SeedMode;
  secondMaster?: boolean;
  customCodepoints?: number[];
  unitsPerEm?: number;
};

/** Starter characters used when seeding a Chinese library in "sample" mode. */
export const CJK_STARTER_TEXT = "永字八法汉字设计你好世界中国文字体美术排版印刷常用标准";

export function starterCodepoints(): number[] {
  return [...new Set([...CJK_STARTER_TEXT].map((ch) => ch.codePointAt(0)).filter((cp): cp is number => cp != null))];
}

export type LibraryCreation = {
  project: Project;
  codepointCount: number;
  seededCount: number;
  masterCount: number;
};

export type CategoryStat = { total: number; present: number; drawn: number };

export type LibraryCoverage = {
  presetId: string;
  presetLabel: string;
  total: number;
  present: number;
  drawn: number;
  edited: number;
  unedited: number;
  missing: number;
  byCategory: Record<GlyphCategory, CategoryStat>;
  missingCodepoints: number[];
  nextUndrawn: number | null;
};

/** User-edited state, with a content fallback for legacy/imported projects. */
export function isGlyphEdited(glyph: Glyph | undefined, masterId: string): boolean {
  if (!glyph) return false;
  if (glyph.edited != null) return glyph.edited;
  return isDrawn(glyph, masterId);
}

export function isDrawn(glyph: Glyph | undefined, masterId: string): boolean {
  if (!glyph) return false;
  const layer = glyph.layers[masterId];
  if (!layer) return false;
  if (layer.contours.length > 0 || layer.components.length > 0) return true;
  // Space/separators are intentionally outline-free but count as designed if they
  // carry a nonzero advance width.
  const allSeparators =
    glyph.unicodes.length > 0 &&
    glyph.unicodes.every((cp) => cp === 0x20 || cp === 0xa0 || cp === 0x3000);
  return allSeparators && layer.width > 0;
}

export function defaultWidthForCodepoint(cp: number, upm: number): number {
  if (isHanCodepoint(cp)) return upm;
  if (cp === 0x20 || cp === 0xa0 || cp === 0x3000) return Math.round(upm * 0.25);
  if (
    (cp >= 0x21 && cp <= 0x2f) ||
    (cp >= 0x3a && cp <= 0x40) ||
    (cp >= 0x5b && cp <= 0x60) ||
    (cp >= 0x7b && cp <= 0x7e) ||
    (cp >= 0x2000 && cp <= 0x206f) ||
    (cp >= 0x3000 && cp <= 0x303f) ||
    (cp >= 0xff00 && cp <= 0xffef)
  ) {
    return Math.round(upm * 0.4);
  }
  if (cp >= 0x30 && cp <= 0x39) return Math.round(upm * 0.5);
  return Math.round(upm * 0.56);
}

function copyContours(glyph: ParsedGlyph | undefined, scale: number): Contour[] {
  if (!glyph) return [];
  return glyph.contours.map((contour, ci) => ({
    id: `ct_${uid("seg")}_${ci}`,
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

function indexByCodepoint(parsed: ParsedFont | undefined): Map<number, ParsedGlyph> {
  const map = new Map<number, ParsedGlyph>();
  if (!parsed) return map;
  for (const glyph of parsed.glyphs) {
    for (const cp of glyph.unicodes) {
      if (!map.has(cp)) map.set(cp, glyph);
    }
  }
  return map;
}

function findNotdef(parsed: ParsedFont | undefined): ParsedGlyph | undefined {
  return parsed?.glyphs.find((glyph) => glyph.id === 0 || glyph.name === ".notdef");
}

function presetFamily(preset: LibraryPreset): string {
  if (preset.kind === "chinese") return "我的中文字体";
  if (preset.kind === "english") return "My English";
  return "Untitled";
}

export function createLibraryProject(
  options: CreateLibraryOptions,
  seeds: SeedFonts = {},
): LibraryCreation {
  const preset = presetById(options.presetId);
  const seedMode: SeedMode = options.seedMode ?? (options.useSeed === false ? "none" : preset.kind === "chinese" ? "sample" : "full");
  const useSeed = seedMode !== "none" && Boolean(seeds.regular);
  const primarySeed = useSeed ? seeds.regular : undefined;
  const secondSeed =
    useSeed && options.secondMaster && preset.kind === "english" && seeds.bold ? seeds.bold : undefined;
  const upm = options.unitsPerEm ?? primarySeed?.upem ?? preset.upm;
  const scale = primarySeed && primarySeed.upem > 0 ? upm / primarySeed.upem : 1;
  const familyName = (options.familyName || presetFamily(preset)).trim() || presetFamily(preset);
  const styleName = (options.styleName || "Regular").trim() || "Regular";
  const primaryIndex = indexByCodepoint(primarySeed);
  const secondIndex = indexByCodepoint(secondSeed);

  let codepoints = options.customCodepoints?.length
    ? [...new Set(options.customCodepoints)].sort((a, b) => a - b)
    : presetCodepoints(preset);
  codepoints = codepoints.filter((cp) => cp >= 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff));

  const now = new Date().toISOString();
  const master1 = makeMaster(primarySeed?.names.styleName?.trim() || "Regular", 400);
  const masters = [master1];
  let master2 = options.secondMaster ? makeMaster("Bold", 700) : null;
  if (master2) masters.push(master2);

  const copyright =
    primarySeed?.names.copyright ||
    (preset.seed === "noto"
      ? "Contains outlines derived from Noto Sans SC (Copyright 2014-2021 Adobe), SIL Open Font License 1.1."
      : preset.seed === "roboto"
        ? "Contains outlines derived from Roboto (Copyright 2011 The Roboto Project Authors), SIL Open Font License 1.1."
        : "");
  const license = !useSeed
    ? ""
    : preset.seed === "noto"
      ? "Seed outlines from Noto Sans SC, SIL Open Font License 1.1. Subset renamed to Type Foundry CN Seed. See assets/seed/OFL-NotoSansSC.txt."
      : preset.seed === "roboto"
        ? "Seed outlines from Roboto, SIL Open Font License 1.1. See assets/sample/OFL-Roboto.txt."
        : "";

  const font = {
    familyName,
    styleName,
    version: "Version 1.000",
    copyright,
    designer: primarySeed?.names.designer || "",
    license,
    unitsPerEm: upm,
    ascender: primarySeed ? Math.round(primarySeed.metrics.ascender * scale) : Math.round(upm * 0.8),
    descender: primarySeed ? Math.round(primarySeed.metrics.descender * scale) : Math.round(upm * -0.2),
    capHeight: primarySeed ? Math.round(primarySeed.metrics.capHeight * scale) : Math.round(upm * 0.7),
    xHeight: primarySeed ? Math.round(primarySeed.metrics.xHeight * scale) : Math.round(upm * 0.5),
    italicAngle: primarySeed?.metrics.italicAngle ?? 0,
  };

  const notdefSeed = findNotdef(primarySeed);
  const notdefLayer = (seedGlyph: ParsedGlyph | undefined): Layer => ({
    width: seedGlyph ? Math.round(seedGlyph.width * scale) : Math.round(upm * 0.5),
    contours: copyContours(seedGlyph, scale),
    components: [],
    anchors: [],
  });

  const glyphs: Record<string, Glyph> = {};
  const glyphOrder: string[] = [];
  const usedNames = new Set<string>();
  const notdef = createGlyph(".notdef", masters, []);
  notdef.category = "Other";
  notdef.edited = false;
  for (const master of masters) notdef.layers[master.id] = notdefLayer(notdefSeed);
  glyphs[".notdef"] = notdef;
  glyphOrder.push(".notdef");
  usedNames.add(".notdef");

  const sampleText = preset.sampleText || "Hamburgefontsiv";
  const sampleSeedSet = new Set([
    ...starterCodepoints(),
    ...[...sampleText].map((ch) => ch.codePointAt(0)).filter((cp): cp is number => cp != null),
  ]);
  const seedForCp = (cp: number): boolean => {
    if (!useSeed) return false;
    if (preset.kind !== "chinese") return true;
    if (seedMode === "full") return true;
    if (seedMode === "sample") return sampleSeedSet.has(cp);
    return false;
  };
  let seededCount = 0;
  for (const cp of codepoints) {
    const base = friendlyGlyphName(cp);
    const name = uniqueGlyphName(base, usedNames);
    const glyph = createGlyph(name, masters, [cp]);
    glyph.category = categoryForCodepoint(cp);
    glyph.edited = false;
    const primary = seedForCp(cp) ? primaryIndex.get(cp) : undefined;
    const secondary = seedForCp(cp) ? secondIndex.get(cp) ?? primary : undefined;
    if (primary) seededCount++;
    const primaryLayer = glyph.layers[master1.id];
    if (primary) {
      primaryLayer.width = Math.round(primary.width * scale);
      primaryLayer.contours = copyContours(primary, scale);
    } else {
      primaryLayer.width = defaultWidthForCodepoint(cp, upm);
    }
    if (master2) {
      const layer = glyph.layers[master2.id];
      if (secondSeed && secondary) {
        layer.width = Math.round(secondary.width * scale);
        layer.contours = copyContours(secondary, scale);
      } else if (primary) {
        layer.width = primaryLayer.width;
        layer.contours = copyContours(primary, scale);
      } else {
        layer.width = primaryLayer.width;
      }
    }
    glyphs[name] = glyph;
    glyphOrder.push(name);
  }

  const seedNote = !useSeed
    ? "none"
    : preset.seed === "noto"
      ? seedMode === "sample"
        ? "noto-sample"
        : "noto-full"
      : preset.seed === "roboto"
        ? "roboto"
        : "none";
  const charsetCount = codepoints.length;
  const library = {
    presetId: preset.id,
    presetLabel: preset.label,
    charsetCount,
    seed: seedNote,
    createdAt: now,
    ...(options.customCodepoints?.length ? { customCodepoints: codepoints } : {}),
  };

  const project: Project = {
    schema: PROJECT_SCHEMA,
    version: 1,
    meta: {
      name: familyName,
      createdAt: now,
      modifiedAt: now,
      appVersion: APP_VERSION,
      sampleText,
      isSample: false,
      library,
    },
    font,
    masters,
    instances: [
      { id: uid("i"), name: styleName, styleName, weight: 400 },
      ...(master2 ? [{ id: uid("i"), name: "Bold", styleName: "Bold", weight: 700 }] : []),
    ],
    glyphOrder,
    glyphs,
    kerning: [],
  };
  return { project, codepointCount: charsetCount, seededCount, masterCount: masters.length };
}

export function libraryCodepoints(project: Project): number[] {
  const library = project.meta.library;
  if (!library) return [];
  if (library.customCodepoints?.length) {
    return [...new Set(library.customCodepoints)].sort((a, b) => a - b);
  }
  return presetCodepoints(presetById(library.presetId));
}

export function libraryCoverage(project: Project, masterId?: string): LibraryCoverage | null {
  const library = project.meta.library;
  if (!library) return null;
  const master = masterId ?? project.masters[0]?.id;
  const cps = libraryCodepoints(project);
  const byCp = new Map<number, Glyph>();
  for (const glyph of Object.values(project.glyphs)) {
    for (const cp of glyph.unicodes) if (!byCp.has(cp)) byCp.set(cp, glyph);
  }
  const byCategory = {} as Record<GlyphCategory, CategoryStat>;
  const cats: GlyphCategory[] = ["Han", "Letter", "Number", "Punctuation", "Symbol", "Mark", "Separator", "Other"];
  for (const category of cats) byCategory[category] = { total: 0, present: 0, drawn: 0 };
  let present = 0;
  let drawn = 0;
  let edited = 0;
  let unedited = 0;
  const missingCodepoints: number[] = [];
  let nextUndrawn: number | null = null;
  for (const cp of cps) {
    const category = categoryForCodepoint(cp);
    byCategory[category].total++;
    const glyph = byCp.get(cp);
    if (glyph) {
      present++;
      byCategory[category].present++;
      if (isGlyphEdited(glyph, master)) edited++;
      else unedited++;
      if (isDrawn(glyph, master)) {
        drawn++;
        byCategory[category].drawn++;
      } else if (nextUndrawn == null) {
        nextUndrawn = cp;
      }
    } else {
      missingCodepoints.push(cp);
      if (nextUndrawn == null) nextUndrawn = cp;
    }
  }
  return {
    presetId: library.presetId,
    presetLabel: library.presetLabel,
    total: cps.length,
    present,
    drawn,
    edited,
    unedited,
    missing: cps.length - present,
    byCategory,
    missingCodepoints,
    nextUndrawn,
  };
}

export function applyLibraryPreset(
  project: Project,
  presetId: string,
  customCodepoints?: number[],
): void {
  const preset = presetById(presetId);
  const cps = customCodepoints?.length ? [...new Set(customCodepoints)].sort((a, b) => a - b) : undefined;
  project.meta.library = {
    presetId: preset.id,
    presetLabel: preset.label,
    charsetCount: cps?.length ?? presetCodepoints(preset).length,
    seed: "custom",
    createdAt: new Date().toISOString(),
    ...(cps ? { customCodepoints: cps } : {}),
  };
  project.meta.sampleText = preset.sampleText || project.meta.sampleText;
}

export function libraryLabel(project: Project): string {
  return project.meta.library?.presetLabel ?? "未关联字符集";
}
