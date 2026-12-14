import { ByteWriter } from "./binary.ts";

export type GposPair = { left: number; right: number; value: number };

type PairSet = { first: number; pairs: { second: number; value: number }[] };

function clampI16(v: number): number {
  return Math.max(-32768, Math.min(32767, Math.round(v)));
}

function buildCoverage1(glyphs: number[]): Uint8Array {
  const w = new ByteWriter();
  w.u16(1);
  w.u16(glyphs.length);
  for (const g of glyphs) w.u16(g);
  return w.toUint8Array();
}

function buildPairPos(pairs: GposPair[]): Uint8Array {
  const byFirst = new Map<number, { second: number; value: number }[]>();
  for (const pair of pairs) {
    if (pair.left === pair.right && pair.value === 0) continue;
    const list = byFirst.get(pair.left) ?? [];
    list.push({ second: pair.right, value: clampI16(pair.value) });
    byFirst.set(pair.left, list);
  }
  const pairSets: PairSet[] = [...byFirst.entries()]
    .map(([first, list]) => ({
      first,
      pairs: list.sort((a, b) => a.second - b.second),
    }))
    .sort((a, b) => a.first - b.first)
    .filter((ps) => ps.pairs.length > 0);
  if (!pairSets.length) return new Uint8Array();

  const coverage = buildCoverage1(pairSets.map((ps) => ps.first));
  const pairSetBytes = pairSets.map((ps) => {
    const w = new ByteWriter();
    w.u16(ps.pairs.length);
    for (const p of ps.pairs) {
      w.u16(p.second);
      w.i16(p.value);
    }
    return w.toUint8Array();
  });

  const headerSize = 10 + pairSets.length * 2;
  const coverageOffset = headerSize;
  let offset = coverageOffset + coverage.length;
  const pairSetOffsets: number[] = [];
  for (const bytes of pairSetBytes) {
    pairSetOffsets.push(offset);
    offset += bytes.length;
  }

  if (pairSetOffsets.some((o) => o > 0xffff) || coverageOffset > 0xffff) {
    // Too many pairs for a format-1 PairPos table; fall back to the legacy kern table.
    return new Uint8Array();
  }
  const w = new ByteWriter();
  w.u16(1);
  w.u16(coverageOffset);
  w.u16(0x0004);
  w.u16(0);
  w.u16(pairSets.length);
  for (const o of pairSetOffsets) w.u16(o);
  w.bytesRaw(coverage);
  for (const bytes of pairSetBytes) w.bytesRaw(bytes);
  return w.toUint8Array();
}

/** Build a minimal GPOS table with one PairPos lookup and the `kern` feature. */
export function buildGPOS(pairs: GposPair[]): Uint8Array | null {
  const pairPos = buildPairPos(pairs);
  if (pairPos.length === 0) return null;

  // LookupList
  const lookupHeader = 6 + 2; // type, flag, subTableCount, subtable offset
  const lookup = new ByteWriter();
  lookup.u16(2);
  lookup.u16(0);
  lookup.u16(1);
  lookup.u16(lookupHeader);
  lookup.bytesRaw(pairPos);
  const lookupBytes = lookup.toUint8Array();

  const lookupList = new ByteWriter();
  lookupList.u16(1);
  lookupList.u16(4);
  lookupList.bytesRaw(lookupBytes);
  const lookupListBytes = lookupList.toUint8Array();

  // Feature list
  const feature = new ByteWriter();
  feature.u16(0);
  feature.u16(1);
  feature.u16(0);
  const featureBytes = feature.toUint8Array();
  const featureList = new ByteWriter();
  featureList.u16(1);
  featureList.tag("kern");
  featureList.u16(8);
  featureList.bytesRaw(featureBytes);
  const featureListBytes = featureList.toUint8Array();

  // Script list: DFLT and latn, both referencing feature index 0.
  const langSys = new ByteWriter();
  langSys.u16(0);
  langSys.u16(0xffff);
  langSys.u16(1);
  langSys.u16(0);
  const langSysBytes = langSys.toUint8Array();
  const script = new ByteWriter();
  script.u16(4);
  script.u16(0);
  script.bytesRaw(langSysBytes);
  const scriptBytes = script.toUint8Array();
  const scriptList = new ByteWriter();
  scriptList.u16(2);
  scriptList.tag("DFLT");
  scriptList.u16(14);
  scriptList.tag("latn");
  scriptList.u16(14 + scriptBytes.length);
  scriptList.bytesRaw(scriptBytes);
  scriptList.bytesRaw(scriptBytes);
  const scriptListBytes = scriptList.toUint8Array();

  const headerSize = 10;
  const scriptOffset = headerSize;
  const featureOffset = scriptOffset + scriptListBytes.length;
  const lookupOffset = featureOffset + featureListBytes.length;
  const w = new ByteWriter();
  w.u32(0x00010000);
  w.u16(scriptOffset);
  w.u16(featureOffset);
  w.u16(lookupOffset);
  w.bytesRaw(scriptListBytes);
  w.bytesRaw(featureListBytes);
  w.bytesRaw(lookupListBytes);
  return w.toUint8Array();
}

/** Build a legacy kern table (version 0, format 0) for maximum compatibility. */
export function buildKernTable(pairs: GposPair[]): Uint8Array | null {
  const valid = pairs
    .filter((p) => p.left !== p.right || p.value !== 0)
    .map((p) => ({ left: p.left, right: p.right, value: clampI16(p.value) }))
    .sort((a, b) => a.left - b.left || a.right - b.right);
  if (!valid.length || valid.length > 10000) return null;
  const n = valid.length;
  const maxPow2 = 2 ** Math.floor(Math.log2(n));
  const searchRange = maxPow2 * 6;
  const entrySelector = Math.floor(Math.log2(n));
  const rangeShift = n * 6 - searchRange;
  const w = new ByteWriter();
  w.u16(0);
  w.u16(1);
  w.u16(0);
  w.u16(14 + n * 6);
  w.u16(1);
  w.u16(n);
  w.u16(searchRange);
  w.u16(entrySelector);
  w.u16(rangeShift);
  for (const p of valid) {
    w.u16(p.left);
    w.u16(p.right);
    w.i16(p.value);
  }
  return w.toUint8Array();
}
