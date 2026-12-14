import { ByteWriter } from "./binary.ts";
import { checksum } from "./binary.ts";
import { buildCmap, buildGDEF, buildHead, buildHhea, buildHmtx, buildMaxp, buildName, buildOS2, buildPost, sanitizePostScriptName, type NameSpec } from "./tables.ts";
import { buildGPOS, buildKernTable, type GposPair } from "./gpos.ts";

export type BuildGlyph = {
  name: string;
  unicodes: number[];
  advance: number;
  lsb: number;
  bbox: { xMin: number; yMin: number; xMax: number; yMax: number };
  data: Uint8Array;
  pointCount: number;
  contourCount: number;
};

export type BuildFontSpec = {
  familyName: string;
  styleName: string;
  version: string;
  copyright: string;
  designer: string;
  license: string;
  upem: number;
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
  italicAngle: number;
  weightClass: number;
  isBold: boolean;
  isItalic: boolean;
  glyphs: BuildGlyph[];
  kerning: GposPair[];
  created?: Date;
  modified?: Date;
};

const MAC_EPOCH_OFFSET = 2082844800;

function macTime(date: Date): number {
  return Math.floor(date.getTime() / 1000) + MAC_EPOCH_OFFSET;
}

function align4(n: number): number {
  return (n + 3) & ~3;
}

function searchFields(n: number): { searchRange: number; entrySelector: number; rangeShift: number } {
  let maxPow2 = 1;
  let entrySelector = 0;
  while (maxPow2 * 2 <= n) {
    maxPow2 *= 2;
    entrySelector++;
  }
  return {
    searchRange: maxPow2 * 16,
    entrySelector,
    rangeShift: n * 16 - maxPow2 * 16,
  };
}

function assembleSfnt(tables: Map<string, Uint8Array>): Uint8Array {
  const tags = [...tables.keys()].sort();
  const numTables = tags.length;
  const { searchRange, entrySelector, rangeShift } = searchFields(numTables);
  const headerSize = 12 + 16 * numTables;
  let offset = headerSize;
  const records: { tag: string; checksum: number; offset: number; length: number }[] = [];
  for (const tag of tags) {
    const data = tables.get(tag)!;
    offset = align4(offset);
    records.push({ tag, checksum: checksum(data), offset, length: data.length });
    offset += align4(data.length);
  }
  const total = offset;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000, false);
  view.setUint16(4, numTables, false);
  view.setUint16(6, searchRange, false);
  view.setUint16(8, entrySelector, false);
  view.setUint16(10, rangeShift, false);
  let dir = 12;
  for (const rec of records) {
    out.set([...rec.tag].map((c) => c.charCodeAt(0)), dir);
    view.setUint32(dir + 4, rec.checksum >>> 0, false);
    view.setUint32(dir + 8, rec.offset, false);
    view.setUint32(dir + 12, rec.length, false);
    out.set(tables.get(rec.tag)!, rec.offset);
    dir += 16;
  }
  const head = records.find((r) => r.tag === "head");
  if (head) {
    const sum = checksum(out);
    const adjustment = (0xb1b0afba - sum) >>> 0;
    view.setUint32(head.offset + 8, adjustment, false);
  }
  return out;
}

export function buildFont(spec: BuildFontSpec): Uint8Array {
  if (spec.glyphs.length === 0) throw new Error("buildFont: no glyphs");
  const glyphCount = spec.glyphs.length;
  const dataPerGlyph = spec.glyphs.map((g) => {
    const padded = new Uint8Array(align4(g.data.length));
    padded.set(g.data, 0);
    return padded;
  });
  const glyphData = new ByteWriter();
  const loca: number[] = [];
  for (const data of dataPerGlyph) {
    loca.push(glyphData.length);
    glyphData.bytesRaw(data);
  }
  loca.push(glyphData.length);
  const locaBytes = new ByteWriter();
  for (const off of loca) locaBytes.u32(off);

  const fontBBox = {
    xMin: Math.min(...spec.glyphs.map((g) => g.bbox.xMin)),
    yMin: Math.min(...spec.glyphs.map((g) => g.bbox.yMin)),
    xMax: Math.max(...spec.glyphs.map((g) => g.bbox.xMax)),
    yMax: Math.max(...spec.glyphs.map((g) => g.bbox.yMax)),
  };
  const created = spec.created ?? new Date();
  const modified = spec.modified ?? created;

  const cmapEntries = spec.glyphs.flatMap((g, gid) => g.unicodes.map((cp) => ({ cp, gid })));
  const codepoints = [...new Set(cmapEntries.map((e) => e.cp))].sort((a, b) => a - b);

  const advances = spec.glyphs.map((g) => Math.max(0, Math.round(g.advance)));
  const averageWidth =
    advances.filter((a) => a > 0).reduce((sum, a) => sum + a, 0) /
    Math.max(1, advances.filter((a) => a > 0).length);

  const name: NameSpec = {
    familyName: spec.familyName,
    styleName: spec.styleName,
    uniqueId: `${spec.familyName} ${spec.styleName} ${spec.version} Type Foundry`,
    fullName: `${spec.familyName} ${spec.styleName}`.trim(),
    version: spec.version,
    postScriptName: sanitizePostScriptName(`${spec.familyName}-${spec.styleName}`),
    copyright: spec.copyright,
    license: spec.license,
  };

  const minLsb = Math.min(...spec.glyphs.map((g) => g.lsb));
  const minRsb = Math.min(
    ...spec.glyphs.map((g) => {
      if (g.data.length === 0) return g.advance;
      return g.advance - g.lsb - (g.bbox.xMax - g.bbox.xMin);
    }),
  );
  const xMaxExtent = Math.max(
    ...spec.glyphs.map((g) => (g.data.length === 0 ? g.advance : g.lsb + (g.bbox.xMax - g.bbox.xMin))),
  );

  const tables = new Map<string, Uint8Array>();
  tables.set(
    "head",
    buildHead({
      upem: spec.upem,
      bbox: fontBBox,
      isBold: spec.isBold,
      isItalic: spec.isItalic,
      created: macTime(created),
      modified: macTime(modified),
    }),
  );
  tables.set(
    "hhea",
    buildHhea({
      ascender: spec.ascender,
      descender: spec.descender,
      lineGap: 0,
      advanceWidthMax: Math.max(...advances),
      minLeftSideBearing: minLsb,
      minRightSideBearing: minRsb,
      xMaxExtent,
      italicAngle: spec.italicAngle,
      numberOfHMetrics: glyphCount,
    }),
  );
  tables.set(
    "maxp",
    buildMaxp({
      numGlyphs: glyphCount,
      maxPoints: Math.max(...spec.glyphs.map((g) => g.pointCount)),
      maxContours: Math.max(...spec.glyphs.map((g) => g.contourCount)),
    }),
  );
  tables.set(
    "hmtx",
    buildHmtx(spec.glyphs.map((g) => ({ advance: g.advance, lsb: g.lsb }))),
  );
  tables.set("cmap", buildCmap(cmapEntries));
  tables.set("loca", locaBytes.toUint8Array());
  tables.set("glyf", glyphData.toUint8Array());
  tables.set("name", buildName(name));
  tables.set(
    "OS/2",
    buildOS2({
      upem: spec.upem,
      weightClass: spec.weightClass,
      ascender: spec.ascender,
      descender: spec.descender,
      capHeight: spec.capHeight,
      xHeight: spec.xHeight,
      averageWidth,
      firstChar: codepoints.length ? codepoints[0] : 0,
      lastChar: codepoints.length ? codepoints[codepoints.length - 1] : 0,
      isBold: spec.isBold,
      isItalic: spec.isItalic,
      codepoints,
      italicAngle: spec.italicAngle,
    }),
  );
  tables.set("post", buildPost(spec.italicAngle));
  tables.set("GDEF", buildGDEF());

  if (spec.kerning.length) {
    const gpos = buildGPOS(spec.kerning);
    if (gpos) tables.set("GPOS", gpos);
    const kern = buildKernTable(spec.kerning);
    if (kern) tables.set("kern", kern);
  }
  return assembleSfnt(tables);
}
