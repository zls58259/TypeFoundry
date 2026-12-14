/** Shared glyph naming rules used by TTF import and new-library creation. */

const ASCII_NAMES: Record<number, string> = {
  0x20: "space",
  0x21: "exclam",
  0x22: "quotedbl",
  0x23: "numbersign",
  0x24: "dollar",
  0x25: "percent",
  0x26: "ampersand",
  0x27: "quotesingle",
  0x28: "parenleft",
  0x29: "parenright",
  0x2a: "asterisk",
  0x2b: "plus",
  0x2c: "comma",
  0x2d: "hyphen",
  0x2e: "period",
  0x2f: "slash",
  0x3a: "colon",
  0x3b: "semicolon",
  0x3c: "less",
  0x3d: "equal",
  0x3e: "greater",
  0x3f: "question",
  0x40: "at",
  0x5b: "bracketleft",
  0x5c: "backslash",
  0x5d: "bracketright",
  0x5e: "asciicircum",
  0x5f: "underscore",
  0x60: "grave",
  0x7b: "braceleft",
  0x7c: "bar",
  0x7d: "braceright",
  0x7e: "asciitilde",
};

export function friendlyGlyphName(cp: number | undefined, gid = -1): string {
  if (gid === 0) return ".notdef";
  if (cp == null) return `glyph${String(gid).padStart(3, "0")}`;
  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0x30 && cp <= 0x39)) {
    return String.fromCodePoint(cp);
  }
  if (ASCII_NAMES[cp]) return ASCII_NAMES[cp];
  const hex = cp.toString(16).toUpperCase();
  return `uni${hex.padStart(4, "0")}`;
}

/** Ensure a name is unique within the provided set; returns the adjusted name. */
export function uniqueGlyphName(base: string, used: Set<string>): string {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let i = 1;
  while (used.has(`${base}.${i}`)) i++;
  const next = `${base}.${i}`;
  used.add(next);
  return next;
}
