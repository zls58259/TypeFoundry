import { ByteWriter } from "./binary.ts";
import type { Bounds } from "../geometry.ts";

export type NameSpec = {
  familyName: string;
  styleName: string;
  uniqueId: string;
  fullName: string;
  version: string;
  postScriptName: string;
  copyright: string;
  license: string;
};

export type Os2Spec = {
  upem: number;
  weightClass: number;
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
  averageWidth: number;
  firstChar: number;
  lastChar: number;
  isBold: boolean;
  isItalic: boolean;
  codepoints: number[];
  italicAngle: number;
};

function i64(w: ByteWriter, value: number): void {
  const v = Math.max(0, Math.floor(value));
  w.u32(Math.floor(v / 0x100000000));
  w.u32(v >>> 0);
}

export function buildHead(spec: {
  upem: number;
  bbox: { xMin: number; yMin: number; xMax: number; yMax: number };
  isBold: boolean;
  isItalic: boolean;
  created: number;
  modified: number;
}): Uint8Array {
  const w = new ByteWriter();
  w.u32(0x00010000);
  w.u32(0x00010000);
  w.u32(0); // checksum adjustment, patched later
  w.u32(0x5f0f3cf5);
  w.u16(0x0003); // baseline at y=0, lsb at x=0
  w.u16(spec.upem);
  i64(w, spec.created);
  i64(w, spec.modified);
  w.i16(spec.bbox.xMin);
  w.i16(spec.bbox.yMin);
  w.i16(spec.bbox.xMax);
  w.i16(spec.bbox.yMax);
  w.u16((spec.isBold ? 0x01 : 0) | (spec.isItalic ? 0x02 : 0));
  w.u16(8);
  w.i16(2);
  w.i16(1); // long loca
  w.i16(0);
  return w.toUint8Array();
}

export function buildHhea(spec: {
  ascender: number;
  descender: number;
  lineGap: number;
  advanceWidthMax: number;
  minLeftSideBearing: number;
  minRightSideBearing: number;
  xMaxExtent: number;
  italicAngle: number;
  numberOfHMetrics: number;
}): Uint8Array {
  const w = new ByteWriter();
  w.u32(0x00010000);
  w.i16(spec.ascender);
  w.i16(spec.descender);
  w.i16(spec.lineGap);
  w.u16(spec.advanceWidthMax);
  w.i16(spec.minLeftSideBearing);
  w.i16(spec.minRightSideBearing);
  w.i16(spec.xMaxExtent);
  w.i16(1000);
  w.i16(Math.round(Math.tan((spec.italicAngle * Math.PI) / 180) * 1000));
  w.i16(0);
  for (let i = 0; i < 4; i++) w.i16(0);
  w.i16(0);
  w.u16(spec.numberOfHMetrics);
  return w.toUint8Array();
}

export function buildMaxp(spec: {
  numGlyphs: number;
  maxPoints: number;
  maxContours: number;
}): Uint8Array {
  const w = new ByteWriter();
  w.u32(0x00010000);
  w.u16(spec.numGlyphs);
  w.u16(spec.maxPoints);
  w.u16(spec.maxContours);
  w.u16(0);
  w.u16(0);
  w.u16(1);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  return w.toUint8Array();
}

export function buildHmtx(
  entries: { advance: number; lsb: number }[],
): Uint8Array {
  const w = new ByteWriter();
  for (const e of entries) {
    w.u16(Math.max(0, Math.min(0xffff, Math.round(e.advance))));
    w.i16(Math.round(e.lsb));
  }
  return w.toUint8Array();
}

function utf16be(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out[i * 2] = code >>> 8;
    out[i * 2 + 1] = code & 0xff;
  }
  return out;
}

export function buildName(spec: NameSpec): Uint8Array {
  const entries: { id: number; value: string }[] = [
    { id: 0, value: spec.copyright || "Copyright Type Foundry project" },
    { id: 1, value: spec.familyName },
    { id: 2, value: spec.styleName },
    { id: 3, value: spec.uniqueId },
    { id: 4, value: spec.fullName },
    { id: 5, value: spec.version },
    { id: 6, value: spec.postScriptName },
  ];
  if (spec.license) entries.push({ id: 13, value: spec.license });

  const strings = entries.map((e) => utf16be(e.value));
  let stringOffset = 6 + entries.length * 12;
  const w = new ByteWriter();
  w.u16(0);
  w.u16(entries.length);
  w.u16(stringOffset);
  let offset = 0;
  for (let i = 0; i < entries.length; i++) {
    const s = strings[i];
    w.u16(3);
    w.u16(1);
    w.u16(0x0409);
    w.u16(entries[i].id);
    w.u16(s.length);
    w.u16(offset);
    offset += s.length;
  }
  for (const s of strings) w.bytesRaw(s);
  return w.toUint8Array();
}

export function buildOS2(spec: Os2Spec): Uint8Array {
  const w = new ByteWriter();
  w.u16(4);
  w.i16(Math.round(spec.averageWidth));
  w.u16(spec.weightClass);
  w.u16(5); // medium width
  w.u16(0); // installable embedding
  w.i16(Math.round(spec.upem * 0.65));
  w.i16(Math.round(spec.upem * 0.6));
  w.i16(0);
  w.i16(Math.round(spec.upem * 0.075));
  w.i16(Math.round(spec.upem * 0.65));
  w.i16(Math.round(spec.upem * 0.6));
  w.i16(0);
  w.i16(Math.round(spec.upem * 0.05));
  w.i16(Math.round(spec.upem * 0.25));
  w.i16(0); // yStrikeoutPosition
  w.i16(0); // sFamilyClass
  // panose (10)
  w.u8(2);
  w.u8(0);
  w.u8(spec.isBold ? 7 : 5);
  w.u8(0);
  w.u8(0);
  w.u8(0);
  w.u8(0);
  w.u8(0);
  w.u8(0);
  w.u8(0);
  // unicode ranges: Basic Latin + Latin-1 + Latin Ext A + general punctuation
  let range1 = 0;
  let range2 = 0;
  let range3 = 0;
  let range4 = 0;
  for (const cp of spec.codepoints) {
    if (cp <= 0x007f) range1 |= 1 << 0;
    if (cp >= 0x0080 && cp <= 0x00ff) range1 |= 1 << 1;
    if (cp >= 0x0100 && cp <= 0x017f) range1 |= 1 << 2;
    if (cp >= 0x0180 && cp <= 0x024f) range1 |= 1 << 3;
    if (cp >= 0x0300 && cp <= 0x036f) range1 |= 1 << 6;
    if (cp >= 0x0370 && cp <= 0x03ff) range1 |= 1 << 7;
    if (cp >= 0x0400 && cp <= 0x04ff) range1 |= 1 << 9;
    if (cp >= 0x2000 && cp <= 0x206f) range1 |= 1 << 31;
    if (cp >= 0x20a0 && cp <= 0x20cf) range2 |= 1 << 0;
    if (cp >= 0x3000 && cp <= 0x303f) range2 |= 1 << 16;
    if (cp >= 0x3040 && cp <= 0x309f) range2 |= 1 << 17;
    if (cp >= 0x30a0 && cp <= 0x30ff) range2 |= 1 << 18;
    if (cp >= 0x4e00 && cp <= 0x9fff) range2 |= 1 << 27;
    if (cp > 0xffff) range2 |= 1 << 25; // Non-Plane 0
  }
  w.u32(range1 >>> 0);
  w.u32(range2 >>> 0);
  w.u32(range3 >>> 0);
  w.u32(range4 >>> 0);
  w.tag("GFOR");
  let fsSelection = 0;
  if (spec.isItalic) fsSelection |= 1 << 0;
  if (spec.isBold) fsSelection |= 1 << 5;
  if (!spec.isBold && !spec.isItalic) fsSelection |= 1 << 6;
  w.u16(fsSelection);
  w.u16(spec.firstChar & 0xffff);
  w.u16(spec.lastChar > 0xffff ? 0xffff : spec.lastChar & 0xffff);
  w.i16(spec.ascender);
  w.i16(spec.descender);
  w.i16(0);
  w.u16(Math.max(0, Math.min(0xffff, spec.ascender)));
  w.u16(Math.max(0, Math.min(0xffff, -spec.descender)));
  let codePageRange1 = 1; // Latin 1
  if (spec.codepoints.some((cp) => cp >= 0x4e00 && cp <= 0x9fff)) codePageRange1 |= 1 << 18; // GB2312
  if (spec.codepoints.some((cp) => cp >= 0x3040 && cp <= 0x30ff)) codePageRange1 |= 1 << 17; // JIS
  w.u32(codePageRange1 >>> 0);
  w.u32(0);
  w.i16(spec.xHeight);
  w.i16(spec.capHeight);
  w.u16(0);
  w.u16(0x20);
  w.u16(2);
  return w.toUint8Array();
}

export function buildPost(italicAngle: number): Uint8Array {
  const w = new ByteWriter();
  w.u32(0x00030000);
  w.u32(Math.round(italicAngle * 65536));
  w.i16(-(Math.round(1000 * 0.1)));
  w.i16(Math.round(1000 * 0.05));
  w.u32(0); // isFixedPitch
  w.u32(0); // minMemType42
  w.u32(0); // maxMemType42
  w.u32(0); // minMemType1
  w.u32(0); // maxMemType1
  return w.toUint8Array();
}

export function buildGDEF(): Uint8Array {
  const w = new ByteWriter();
  w.u32(0x00010000);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  w.u16(0);
  return w.toUint8Array();
}

type CmapEntry = { cp: number; gid: number };

function log2floor(n: number): number {
  let p = 0;
  while (1 << (p + 1) <= n) p++;
  return p;
}

function buildFormat4(entries: CmapEntry[]): Uint8Array | null {
  const runs: { start: number; end: number; gids: number[] }[] = [];
  for (const entry of entries) {
    if (entry.cp > 0xfffe) continue;
    const last = runs[runs.length - 1];
    if (last && entry.cp === last.end + 1) {
      last.end = entry.cp;
      last.gids.push(entry.gid);
    } else {
      runs.push({ start: entry.cp, end: entry.cp, gids: [entry.gid] });
    }
  }
  const segCount = runs.length + 1;
  const glyphIdCount = runs.reduce((n, r) => n + r.gids.length, 0);
  const length = 16 + 8 * segCount + 2 * glyphIdCount;
  if (length > 0xffff) return null;
  const searchRange = 2 * (1 << log2floor(segCount));
  const entrySelector = log2floor(segCount);
  const rangeShift = 2 * segCount - searchRange;

  const w = new ByteWriter();
  w.u16(4);
  w.u16(length);
  w.u16(0);
  w.u16(segCount * 2);
  w.u16(searchRange);
  w.u16(entrySelector);
  w.u16(rangeShift);
  for (const run of runs) w.u16(run.end);
  w.u16(0xffff);
  w.u16(0);
  for (const run of runs) w.u16(run.start);
  w.u16(0xffff);
  for (let i = 0; i < runs.length; i++) w.u16(0);
  w.u16(1);
  let glyphIndexStart = 0;
  for (let i = 0; i < runs.length; i++) {
    const offset = 2 * (segCount - i) + 2 * glyphIndexStart;
    w.u16(offset);
    glyphIndexStart += runs[i].gids.length;
  }
  w.u16(0);
  for (const run of runs) for (const gid of run.gids) w.u16(gid);
  return w.toUint8Array();
}

function buildFormat12(entries: CmapEntry[]): Uint8Array {
  const groups: { start: number; end: number; startGid: number }[] = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && entry.cp === last.end + 1 && entry.gid === last.startGid + (last.end - last.start) + 1) {
      last.end = entry.cp;
    } else {
      groups.push({ start: entry.cp, end: entry.cp, startGid: entry.gid });
    }
  }
  const w = new ByteWriter();
  w.u16(12);
  w.u16(0);
  w.u32(16 + groups.length * 12);
  w.u32(0);
  w.u32(groups.length);
  for (const g of groups) {
    w.u32(g.start);
    w.u32(g.end);
    w.u32(g.startGid);
  }
  return w.toUint8Array();
}

export function buildCmap(entries: CmapEntry[]): Uint8Array {
  const sorted = [...entries].filter((e) => e.cp >= 0 && e.cp <= 0x10ffff).sort((a, b) => a.cp - b.cp);
  const fmt4 = buildFormat4(sorted);
  const fmt12 = buildFormat12(sorted);
  const w = new ByteWriter();
  w.u16(0);
  // Format 4 has a 16-bit length limit; very large CJK sets fall back to format 12 only.
  w.u16(fmt4 ? 2 : 1);
  if (fmt4) {
    w.u16(3);
    w.u16(1);
    w.u32(20);
    w.u16(3);
    w.u16(10);
    w.u32(20 + fmt4.length);
    w.bytesRaw(fmt4);
  } else {
    w.u16(3);
    w.u16(10);
    w.u32(12);
  }
  w.bytesRaw(fmt12);
  return w.toUint8Array();
}

export function boundsFromGlyphs(bounds: Bounds[]): { xMin: number; yMin: number; xMax: number; yMax: number } {
  const valid = bounds.filter((b) => !b.empty);
  if (!valid.length) return { xMin: 0, yMin: 0, xMax: 0, yMax: 0 };
  return {
    xMin: Math.floor(Math.min(...valid.map((b) => b.xMin))),
    yMin: Math.floor(Math.min(...valid.map((b) => b.yMin))),
    xMax: Math.ceil(Math.max(...valid.map((b) => b.xMax))),
    yMax: Math.ceil(Math.max(...valid.map((b) => b.yMax))),
  };
}

export function sanitizePostScriptName(name: string): string {
  const out = name.replace(/[^A-Za-z0-9.-]/g, "").replace(/^[^A-Za-z]+/, "");
  return (out || "TypeFoundryFont").slice(0, 63);
}
