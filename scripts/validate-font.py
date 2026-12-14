#!/usr/bin/env python3
"""Validate a Type Foundry-exported TTF with fontTools.

Usage: python scripts/validate-font.py path/to/font.ttf [--json]
Exit code 0 means the font parsed and all required tables/structures were found.
"""
import json
import sys

REQUIRED = ["head", "hhea", "maxp", "hmtx", "cmap", "loca", "glyf", "name", "OS/2", "post"]

def count_kerning(font):
    if "kern" in font:
        total = 0
        for table in font["kern"].kernTables:
            total += len(getattr(table, "kernTable", {}) or {})
        if total:
            return total
    if "GPOS" in font:
        total = 0
        try:
            lookups = font["GPOS"].table.LookupList.Lookup
            for lookup in lookups:
                for sub in lookup.SubTable:
                    if lookup.LookupType == 2:
                        if getattr(sub, "Format", 0) == 1:
                            total += sum(len(ps.PairValueRecord) for ps in sub.PairSet)
                        elif getattr(sub, "Format", 0) == 2:
                            total += sum(len(c1) for c1 in getattr(sub, "Class1Record", []))
        except Exception:
            pass
        return total
    return 0

def main():
    if len(sys.argv) < 2:
        print("usage: validate-font.py <font.ttf>", file=sys.stderr)
        return 2
    path = sys.argv[1]
    report = {"path": path, "ok": False, "errors": []}
    try:
        from fontTools.ttLib import TTFont
    except Exception as exc:
        print(f"fontTools is not available: {exc}", file=sys.stderr)
        return 2
    try:
        font = TTFont(path, lazy=False)
        report["tables"] = sorted(font.keys())
        missing = [tag for tag in REQUIRED if tag not in font]
        if missing:
            report["errors"].append(f"missing tables: {missing}")
        report["numGlyphs"] = font["maxp"].numGlyphs
        report["unitsPerEm"] = font["head"].unitsPerEm
        report["family"] = font["name"].getDebugName(1)
        report["style"] = font["name"].getDebugName(2)
        cmap = font.getBestCmap() or {}
        report["cmapCount"] = len(cmap)
        report["hasA"] = 65 in cmap
        report["hasO"] = 111 in cmap
        report["hanCodepoints"] = sum(1 for cp in cmap if 0x4E00 <= cp <= 0x9FFF)
        report["kerningPairs"] = count_kerning(font)
        report["hasGPOS"] = "GPOS" in font
        report["hasKern"] = "kern" in font
        report["weightClass"] = font["OS/2"].usWeightClass
        report["ascender"] = font["hhea"].ascender
        report["descender"] = font["hhea"].descender
        if not report["numGlyphs"] or report["numGlyphs"] < 2:
            report["errors"].append("font has no glyphs")
        glyf = font["glyf"]
        cjk = report["hanCodepoints"] >= 100
        if cjk:
            # A CJK library is primarily judged by its Han coverage and outlines.
            sample_cp = next((cp for cp in (0x6C38, 0x4E00, 0x4E16) if cp in cmap), None)
            if sample_cp is None:
                report["errors"].append("CJK font has no sampled Han codepoint")
            else:
                g = font["glyf"][cmap[sample_cp]]
                if getattr(g, "numberOfContours", 0) <= 0:
                    report["errors"].append(f"glyph U+{sample_cp:04X} has no contours")
        else:
            if not report["hasA"]:
                report["errors"].append("cmap is missing U+0041")
            if not report["hasO"]:
                report["errors"].append("cmap is missing U+006F")
            if report["kerningPairs"] <= 0:
                report["errors"].append("font has no kerning pairs")
            if 65 in cmap:
                g = glyf[cmap[65]]
                if getattr(g, "numberOfContours", 0) <= 0:
                    report["errors"].append("glyph A has no contours")
        # Ensure decompilation of every glyph succeeds.
        for name in font.getGlyphOrder():
            _ = glyf[name]
        report["ok"] = not report["errors"]
    except Exception as exc:
        report["errors"].append(str(exc))
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["ok"] else 1

if __name__ == "__main__":
    sys.exit(main())
