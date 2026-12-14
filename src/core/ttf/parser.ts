import type { Contour, Node, ParsedFont, ParsedGlyph } from "../../shared/types.ts";
import { computeNodeType } from "../geometry.ts";
import { ByteReader, i16, u16, u32 } from "./binary.ts";
import { friendlyGlyphName } from "../names.ts";

export class TTFError extends Error {}

type Table = { offset: number; length: number };
type RawPoint = { x: number; y: number; onCurve: boolean };

function fail(message: string): never {
  throw new TTFError(message);
}

function tableMap(bytes: Uint8Array): Map<string, Table> {
  if (bytes.length < 12) fail("文件太小，不是有效字体");
  const r = new ByteReader(bytes, 0);
  const version = r.u32();
  if (version === 0x4f54544f) fail("暂不支持 OTF/CFF 字体，请使用 TrueType（.ttf）字体。");
  if (version === 0x74746366) fail("暂不支持 TTC 字体集合，请先拆分为单个 .ttf。");
  if (version !== 0x00010000 && version !== 0x74727565) fail("不是有效的 TrueType 字体。");
  const numTables = r.u16();
  r.skip(6);
  const map = new Map<string, Table>();
  for (let i = 0; i < numTables; i++) {
    const tag = r.tag();
    r.u32();
    const offset = r.u32();
    const length = r.u32();
    if (offset + length > bytes.length) fail(`字体表 ${tag} 越界`);
    map.set(tag, { offset, length });
  }
  return map;
}

function required(map: Map<string, Table>, tag: string): Table {
  const t = map.get(tag);
  if (!t) fail(`字体缺少必要表 ${tag}`);
  return t;
}

function parseName(bytes: Uint8Array, table: Table): Map<number, string> {
  const out = new Map<number, string>();
  const dv = new DataView(bytes.buffer, bytes.byteOffset + table.offset, table.length);
  if (table.length < 6) return out;
  const count = dv.getUint16(2, false);
  const stringOffset = dv.getUint16(4, false);
  for (let i = 0; i < count; i++) {
    const base = 6 + i * 12;
    if (base + 12 > table.length) break;
    const platform = dv.getUint16(base, false);
    const encoding = dv.getUint16(base + 2, false);
    const nameId = dv.getUint16(base + 6, false);
    const length = dv.getUint16(base + 8, false);
    const offset = dv.getUint16(base + 10, false);
    if (stringOffset + offset + length > table.length) continue;
    const start = stringOffset + offset;
    let text = "";
    if (platform === 3 && (encoding === 1 || encoding === 10)) {
      for (let j = 0; j + 1 < length; j += 2) {
        text += String.fromCharCode((dv.getUint8(start + j) << 8) | dv.getUint8(start + j + 1));
      }
    } else if (platform === 1 || platform === 0) {
      for (let j = 0; j < length; j++) text += String.fromCharCode(dv.getUint8(start + j));
    } else {
      continue;
    }
    if (text && !out.has(nameId)) out.set(nameId, text);
  }
  return out;
}

type CmapResult = { map: Map<number, number> };

function parseCmap(bytes: Uint8Array, table: Table): CmapResult {
  const dv = new DataView(bytes.buffer, bytes.byteOffset + table.offset, table.length);
  if (table.length < 4) fail("cmap 表损坏");
  const count = dv.getUint16(2, false);
  let best = -1;
  let bestScore = -1;
  for (let i = 0; i < count; i++) {
    const base = 4 + i * 8;
    if (base + 8 > table.length) break;
    const platform = dv.getUint16(base, false);
    const encoding = dv.getUint16(base + 2, false);
    const offset = dv.getUint32(base + 4, false);
    if (offset + 2 > table.length) continue;
    const format = dv.getUint16(offset, false);
    let score = 0;
    if (platform === 3 && encoding === 10 && format === 12) score = 100;
    else if (platform === 3 && encoding === 1 && format === 4) score = 90;
    else if (platform === 0 && format === 12) score = 80;
    else if (platform === 0 && format === 4) score = 70;
    else if (format === 4) score = 40;
    else if (format === 12) score = 50;
    else if (format === 6) score = 20;
    if (score > bestScore) {
      bestScore = score;
      best = offset;
    }
  }
  if (best < 0) fail("字体没有可用的 Unicode cmap 表");
  const format = dv.getUint16(best, false);
  const map = new Map<number, number>();
  if (format === 4) {
    const segCountX2 = dv.getUint16(best + 6, false);
    const segCount = segCountX2 / 2;
    const endCodes = best + 14;
    const startCodes = endCodes + segCount * 2 + 2;
    const deltas = startCodes + segCount * 2;
    const rangeOffsets = deltas + segCount * 2;
    for (let i = 0; i < segCount; i++) {
      const end = dv.getUint16(endCodes + i * 2, false);
      const start = dv.getUint16(startCodes + i * 2, false);
      const delta = dv.getInt16(deltas + i * 2, false);
      const rangeOffset = dv.getUint16(rangeOffsets + i * 2, false);
      if (start === 0xffff) continue;
      for (let cp = start; cp <= end; cp++) {
        let gid: number;
        if (rangeOffset === 0) {
          gid = (cp + delta) & 0xffff;
        } else {
          const addr = rangeOffsets + i * 2 + rangeOffset + (cp - start) * 2;
          if (addr + 2 > table.length) continue;
          gid = dv.getUint16(addr, false);
          if (gid !== 0) gid = (gid + delta) & 0xffff;
        }
        if (gid !== 0) map.set(cp, gid);
      }
    }
  } else if (format === 12) {
    const nGroups = dv.getUint32(best + 12, false);
    for (let i = 0; i < nGroups; i++) {
      const base = best + 16 + i * 12;
      if (base + 12 > table.length) break;
      const start = dv.getUint32(base, false);
      const end = dv.getUint32(base + 4, false);
      const startGid = dv.getUint32(base + 8, false);
      for (let cp = start; cp <= end && cp - start < 0x10000; cp++) {
        map.set(cp, startGid + (cp - start));
      }
    }
  } else if (format === 6) {
    const first = dv.getUint16(best + 6, false);
    const n = dv.getUint16(best + 8, false);
    for (let i = 0; i < n; i++) {
      const gid = dv.getUint16(best + 10 + i * 2, false);
      if (gid) map.set(first + i, gid);
    }
  } else {
    fail(`暂不支持 cmap 格式 ${format}`);
  }
  return { map };
}

function f2dot14(dv: DataView, offset: number): number {
  return dv.getInt16(offset, false) / 16384;
}

function decodeSimpleGlyph(
  data: DataView,
  start: number,
  end: number,
  contourCount: number,
): Contour[] {
  let p = start + 10;
  const endPts: number[] = [];
  for (let i = 0; i < contourCount; i++) {
    endPts.push(data.getUint16(p, false));
    p += 2;
  }
  const numPoints = endPts.length ? endPts[endPts.length - 1] + 1 : 0;
  const instructionLength = data.getUint16(p, false);
  p += 2 + instructionLength;
  const flags: number[] = [];
  while (flags.length < numPoints) {
    if (p >= end) break;
    const flag = data.getUint8(p++);
    flags.push(flag);
    if (flag & 0x08) {
      let repeat = data.getUint8(p++);
      while (repeat > 0 && flags.length < numPoints) {
        flags.push(flag);
        repeat--;
      }
    }
  }
  const xs: number[] = new Array(numPoints).fill(0);
  const ys: number[] = new Array(numPoints).fill(0);
  let x = 0;
  for (let i = 0; i < numPoints; i++) {
    const flag = flags[i];
    if (flag & 0x02) {
      const dx = data.getUint8(p++);
      x += flag & 0x10 ? dx : -dx;
    } else if (!(flag & 0x10)) {
      x += data.getInt16(p, false);
      p += 2;
    }
    xs[i] = x;
  }
  let y = 0;
  for (let i = 0; i < numPoints; i++) {
    const flag = flags[i];
    if (flag & 0x04) {
      const dy = data.getUint8(p++);
      y += flag & 0x20 ? dy : -dy;
    } else if (!(flag & 0x20)) {
      y += data.getInt16(p, false);
      p += 2;
    }
    ys[i] = y;
  }
  const points: RawPoint[] = [];
  for (let i = 0; i < numPoints; i++) {
    points.push({ x: xs[i], y: ys[i], onCurve: (flags[i] & 0x01) !== 0 });
  }
  const contours: Contour[] = [];
  let from = 0;
  for (const last of endPts) {
    const slice = points.slice(from, last + 1);
    from = last + 1;
    if (slice.length < 2) continue;
    const contour = pointsToContour(slice);
    if (contour) contours.push(contour);
  }
  return contours;
}

function pointsToContour(points: RawPoint[]): Contour | null {
  // Insert implied on-curve points between consecutive off-curve points.
  const expanded: RawPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const cur = points[i];
    const next = points[(i + 1) % points.length];
    expanded.push(cur);
    if (!cur.onCurve && !next.onCurve) {
      expanded.push({ x: (cur.x + next.x) / 2, y: (cur.y + next.y) / 2, onCurve: true });
    }
  }
  let start = expanded.findIndex((p) => p.onCurve);
  if (start < 0) return null;
  const ordered = [...expanded.slice(start), ...expanded.slice(0, start)];
  const onCurves = ordered.map((p, i) => ({ p, i })).filter(({ p }) => p.onCurve);
  if (onCurves.length < 2) return null;
  const nodes: Node[] = onCurves.map(({ p }) => ({
    x: p.x,
    y: p.y,
    inX: 0,
    inY: 0,
    outX: 0,
    outY: 0,
    type: "corner",
  }));
  for (let i = 0; i < onCurves.length; i++) {
    const startIdx = onCurves[i].i;
    const endIdx = onCurves[(i + 1) % onCurves.length].i;
    const controls: RawPoint[] = [];
    if (endIdx > startIdx) {
      for (let j = startIdx + 1; j < endIdx; j++) if (!ordered[j].onCurve) controls.push(ordered[j]);
    } else {
      for (let j = startIdx + 1; j < ordered.length; j++) if (!ordered[j].onCurve) controls.push(ordered[j]);
      for (let j = 0; j < endIdx; j++) if (!ordered[j].onCurve) controls.push(ordered[j]);
    }
    if (controls.length === 0) {
      nodes[i].outX = 0;
      nodes[i].outY = 0;
      nodes[(i + 1) % nodes.length].inX = 0;
      nodes[(i + 1) % nodes.length].inY = 0;
    } else {
      const q = controls[0];
      const p0 = nodes[i];
      const p2 = nodes[(i + 1) % nodes.length];
      const c1 = { x: p0.x + (2 / 3) * (q.x - p0.x), y: p0.y + (2 / 3) * (q.y - p0.y) };
      const c2 = { x: p2.x + (2 / 3) * (q.x - p2.x), y: p2.y + (2 / 3) * (q.y - p2.y) };
      p0.outX = c1.x - p0.x;
      p0.outY = c1.y - p0.y;
      p2.inX = c2.x - p2.x;
      p2.inY = c2.y - p2.y;
    }
  }
  for (const n of nodes) n.type = computeNodeType(n);
  return { id: `import_${Math.random().toString(36).slice(2, 9)}`, closed: true, nodes };
}

export function parseTTF(input: ArrayBuffer | Uint8Array): ParsedFont {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const tables = tableMap(bytes);
  const headT = required(tables, "head");
  const maxpT = required(tables, "maxp");
  const hheaT = required(tables, "hhea");
  const hmtxT = required(tables, "hmtx");
  const locaT = required(tables, "loca");
  const glyfT = required(tables, "glyf");
  const cmapT = required(tables, "cmap");

  const head = new DataView(bytes.buffer, bytes.byteOffset + headT.offset, headT.length);
  const upem = head.getUint16(18, false);
  const indexToLocFormat = head.getInt16(50, false);
  if (upem < 16 || upem > 16384) fail(`不支持的 unitsPerEm: ${upem}`);

  const maxp = new DataView(bytes.buffer, bytes.byteOffset + maxpT.offset, maxpT.length);
  const numGlyphs = maxp.getUint16(4, false);

  const hhea = new DataView(bytes.buffer, bytes.byteOffset + hheaT.offset, hheaT.length);
  const ascender = hhea.getInt16(4, false);
  const descender = hhea.getInt16(6, false);
  const numberOfHMetrics = hhea.getUint16(34, false);

  const advances: number[] = [];
  const hmtxView = new DataView(bytes.buffer, bytes.byteOffset + hmtxT.offset, hmtxT.length);
  let lastAdvance = 0;
  for (let i = 0; i < numGlyphs; i++) {
    if (i < numberOfHMetrics) {
      if (i * 4 + 4 > hmtxT.length) break;
      lastAdvance = hmtxView.getUint16(i * 4, false);
    }
    advances.push(lastAdvance);
  }

  const locaView = new DataView(bytes.buffer, bytes.byteOffset + locaT.offset, locaT.length);
  const loca: number[] = [];
  if (indexToLocFormat === 0) {
    for (let i = 0; i <= numGlyphs; i++) loca.push(locaView.getUint16(i * 2, false) * 2);
  } else {
    for (let i = 0; i <= numGlyphs; i++) loca.push(locaView.getUint32(i * 4, false));
  }

  const cmap = parseCmap(bytes, cmapT);
  const cmapByGid = new Map<number, number[]>();
  for (const [cp, gid] of cmap.map) {
    const list = cmapByGid.get(gid) ?? [];
    list.push(cp);
    cmapByGid.set(gid, list);
  }

  const glyfStart = glyfT.offset;
  const glyfEnd = glyfT.offset + glyfT.length;
  const glyfView = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

  const contourCache = new Map<number, Contour[]>();
  const decoding = new Set<number>();

  function decodeGlyph(gid: number): Contour[] {
    if (contourCache.has(gid)) return contourCache.get(gid)!;
    if (decoding.has(gid)) return [];
    if (gid < 0 || gid >= numGlyphs) return [];
    const start = loca[gid];
    const end = loca[gid + 1];
    if (end <= start || start + 10 > glyfT.length) {
      contourCache.set(gid, []);
      return [];
    }
    decoding.add(gid);
    let contours: Contour[] = [];
    try {
      const numberOfContours = glyfView.getInt16(glyfStart + start, false);
      if (numberOfContours >= 0) {
        contours = decodeSimpleGlyph(glyfView, glyfStart + start, glyfStart + end, numberOfContours);
      } else {
        // composite
        let p = glyfStart + start + 10;
        let guard = 0;
        while (guard++ < 32) {
          const flags = glyfView.getUint16(p, false);
          p += 2;
          const componentGid = glyfView.getUint16(p, false);
          p += 2;
          const argsAreWords = (flags & 0x0001) !== 0;
          const argsAreXY = (flags & 0x0002) !== 0;
          let arg1 = 0;
          let arg2 = 0;
          if (argsAreWords) {
            arg1 = glyfView.getInt16(p, false);
            arg2 = glyfView.getInt16(p + 2, false);
            p += 4;
          } else {
            arg1 = glyfView.getInt8(p);
            arg2 = glyfView.getInt8(p + 1);
            p += 2;
          }
          let a = 1;
          let b = 0;
          let c = 0;
          let d = 1;
          if (flags & 0x0008) {
            const scale = f2dot14(glyfView, p);
            p += 2;
            a = scale;
            d = scale;
          } else if (flags & 0x0040) {
            a = f2dot14(glyfView, p);
            d = f2dot14(glyfView, p + 2);
            p += 4;
          } else if (flags & 0x0080) {
            a = f2dot14(glyfView, p);
            b = f2dot14(glyfView, p + 2);
            c = f2dot14(glyfView, p + 4);
            d = f2dot14(glyfView, p + 6);
            p += 8;
          }
          const e = argsAreXY ? arg1 : 0;
          const f = argsAreXY ? arg2 : 0;
          const sub = decodeGlyph(componentGid);
          for (const contour of sub) {
            contours.push({
              ...contour,
              nodes: contour.nodes.map((n) => ({
                x: a * n.x + c * n.y + e,
                y: b * n.x + d * n.y + f,
                inX: a * n.inX + c * n.inY,
                inY: b * n.inX + d * n.inY,
                outX: a * n.outX + c * n.outY,
                outY: b * n.outX + d * n.outY,
                type: n.type,
              })),
            });
          }
          if (!(flags & 0x0020)) break;
        }
      }
    } finally {
      decoding.delete(gid);
    }
    contourCache.set(gid, contours);
    return contours;
  }

  const usedNames = new Set<string>();
  const glyphs: ParsedGlyph[] = [];
  const glyphOrder: string[] = [];
  for (let gid = 0; gid < numGlyphs; gid++) {
    const unicodes = (cmapByGid.get(gid) ?? []).sort((a, b) => a - b);
    let name = friendlyGlyphName(unicodes[0], gid);
    let unique = name;
    let suffix = 1;
    while (usedNames.has(unique)) unique = `${name}.${suffix++}`;
    usedNames.add(unique);
    glyphOrder.push(unique);
    glyphs.push({
      id: gid,
      name: unique,
      unicodes,
      width: advances[gid] ?? 0,
      contours: decodeGlyph(gid),
    });
  }

  let familyName = "Imported Font";
  let styleName = "Regular";
  let fullName = familyName;
  let postScriptName = "ImportedFont-Regular";
  let version = "Version 1.000";
  let copyright = "";
  let designer = "";
  let license = "";
  const nameTable = tables.get("name");
  if (nameTable) {
    const names = parseName(bytes, nameTable);
    familyName = names.get(1) ?? familyName;
    styleName = names.get(2) ?? styleName;
    fullName = names.get(4) ?? `${familyName} ${styleName}`;
    postScriptName = names.get(6) ?? postScriptName;
    version = names.get(5) ?? version;
    copyright = names.get(0) ?? "";
    designer = names.get(9) ?? "";
    license = names.get(13) ?? "";
  }

  let weightClass = 400;
  let capHeight = Math.round(upem * 0.7);
  let xHeight = Math.round(upem * 0.5);
  let italicAngle = 0;
  const os2T = tables.get("OS/2");
  if (os2T && os2T.length >= 64) {
    const os2 = new DataView(bytes.buffer, bytes.byteOffset + os2T.offset, os2T.length);
    weightClass = os2.getUint16(4, false) || 400;
    if (os2T.length >= 90) {
      xHeight = os2.getInt16(86, false) || xHeight;
      capHeight = os2.getInt16(88, false) || capHeight;
    }
  }
  const postT = tables.get("post");
  if (postT && postT.length >= 8) {
    const post = new DataView(bytes.buffer, bytes.byteOffset + postT.offset, postT.length);
    italicAngle = post.getInt32(4, false) / 65536;
  }

  const kerning: { left: string; right: string; value: number }[] = [];
  const kernT = tables.get("kern");
  if (kernT && kernT.length >= 4) {
    const kern = new DataView(bytes.buffer, bytes.byteOffset + kernT.offset, kernT.length);
    const versionK = kern.getUint16(0, false);
    if (versionK === 0) {
      const nTables = kern.getUint16(2, false);
      let p = 4;
      for (let t = 0; t < nTables && p + 6 <= kernT.length; t++) {
        const subVersion = kern.getUint16(p, false);
        const length = kern.getUint16(p + 2, false);
        const coverage = kern.getUint16(p + 4, false);
        const format = coverage >> 8;
        if (format === 0 && (coverage & 1) && subVersion === 0 && p + 14 <= kernT.length) {
          const nPairs = kern.getUint16(p + 6, false);
          let q = p + 14;
          for (let i = 0; i < nPairs && q + 6 <= p + length && q + 6 <= kernT.length; i++) {
            const leftGid = kern.getUint16(q, false);
            const rightGid = kern.getUint16(q + 2, false);
            const value = kern.getInt16(q + 4, false);
            const left = glyphOrder[leftGid];
            const right = glyphOrder[rightGid];
            if (left && right && value !== 0) kerning.push({ left, right, value });
            q += 6;
          }
        }
        p += Math.max(6, length);
      }
    }
  }

  return {
    upem,
    glyphs,
    glyphOrder,
    names: { familyName, styleName, fullName, postScriptName, version, copyright, designer },
    metrics: { ascender, descender, capHeight, xHeight, italicAngle, weightClass },
    kerning,
  };
}

/** Read the raw numeric table tags; useful for diagnostics and tests. */
export function fontTableTags(input: ArrayBuffer | Uint8Array): string[] {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  return [...tableMap(bytes).keys()].sort();
}

export { u16, i16, u32 };
