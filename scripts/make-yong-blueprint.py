#!/usr/bin/env python3
"""Generate a static pen-anchor blueprint of 永 from the bundled CJK seed font.

The glyph outline is derived from TypeFoundryCNSSeed-Regular.ttf (Noto Sans SC
reference, SIL OFL 1.1). No font file is copied into the website.
"""
from __future__ import annotations

from pathlib import Path
from xml.sax.saxutils import escape

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONT = ROOT / "assets" / "seed" / "TypeFoundryCNSSeed-Regular.ttf"
OUT = ROOT / "website" / "assets" / "yong-blueprint.svg"
CODEPOINT = 0x6C38
VIEW = 1000
PAD = 92
LIME = "#c8ff3d"
GREY = "#626a70"
DIM = "#343b40"

font = TTFont(FONT)
cmap = font.getBestCmap()
name = cmap[CODEPOINT]
glyph_set = font.getGlyphSet()
glyph = glyph_set[name]
upm = font["head"].unitsPerEm

# The actual outline is generated in font units; the outer group flips Y and
# fits it into the 1000x1000 artboard with padding.
svg_pen = SVGPathPen(glyph_set)
glyph.draw(svg_pen)
path_d = svg_pen.getCommands()

recording = DecomposingRecordingPen(glyph_set)
glyph.draw(recording)
anchors: list[tuple[float, float]] = []
controls: list[tuple[float, float]] = []
handles: list[tuple[float, float, float, float]] = []

last: tuple[float, float] | None = None
for operation, points in recording.value:
    if operation == "moveTo":
        last = points[-1]
        anchors.append(last)
    elif operation == "lineTo":
        anchors.append(points[-1])
        last = points[-1]
    elif operation == "qCurveTo":
        # qCurveTo points end with the on-curve point; preceding points are
        # quadratic controls. None denotes an implied on-curve point.
        controls_for_segment = points[:-1]
        end = points[-1]
        for control in controls_for_segment:
            if control is not None:
                controls.append(control)
                if last is not None:
                    handles.append((last[0], last[1], control[0], control[1]))
        if end is not None:
            anchors.append(end)
            last = end
    elif operation == "curveTo":
        # DecomposingRecordingPen normally emits qCurveTo for TTF, but handle
        # cubic sources defensively.
        for control in points[:-1]:
            controls.append(control)
            if last is not None:
                handles.append((last[0], last[1], control[0], control[1]))
        anchors.append(points[-1])
        last = points[-1]
    elif operation == "closePath":
        last = None

# Fit the glyph bounding box into the artboard.
raw_glyph = font["glyf"][name]
bounds = (
    getattr(raw_glyph, "xMin", 0),
    getattr(raw_glyph, "yMin", 0),
    getattr(raw_glyph, "xMax", upm),
    getattr(raw_glyph, "yMax", upm),
)
x0, y0, x1, y1 = bounds
scale = min((VIEW - PAD * 2) / max(1, x1 - x0), (VIEW - PAD * 2) / max(1, y1 - y0))
tx = (VIEW - (x1 - x0) * scale) / 2 - x0 * scale
ty = (VIEW - (y1 - y0) * scale) / 2 + y1 * scale

def sx(x: float) -> float:
    return tx + x * scale

def sy(y: float) -> float:
    return ty - y * scale

parts: list[str] = []
parts.append(f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {VIEW} {VIEW}" role="img" aria-label="永字钢笔锚点与贝塞尔手柄蓝图">
<title>永 — pen anchor blueprint</title>
<desc>Outline derived from Noto Sans SC reference glyph U+6C38, SIL OFL 1.1.</desc>
<style>
  .grid {{ stroke: {DIM}; stroke-width: 1; }}
  .grid.major {{ stroke: #485157; }}
  .outline {{ fill: rgba(198, 209, 215, .035); stroke: {GREY}; stroke-width: 2.2; }}
  .guide {{ stroke: {DIM}; stroke-width: 1; stroke-dasharray: 4 8; }}
  .handle {{ stroke: {LIME}; stroke-width: 1.1; opacity: .62; }}
  .anchor {{ fill: #070809; stroke: {LIME}; stroke-width: 2; }}
  .control {{ fill: {LIME}; opacity: .75; }}
  .label {{ fill: {GREY}; font: 10px "SF Mono", Menlo, monospace; letter-spacing: .12em; }}
  .strong {{ fill: {LIME}; font: 11px "SF Mono", Menlo, monospace; letter-spacing: .1em; }}
  .tiny {{ fill: #4d555a; font: 8px "SF Mono", Menlo, monospace; letter-spacing: .08em; }}
</style>
<g>
  <!-- coordinate grid -->
  <g class="grid" opacity=".6">''')
for i in range(0, VIEW + 1, 50):
    cls = "grid major" if i % 200 == 0 else "grid"
    parts.append(f'    <line class="{cls}" x1="{i}" y1="0" x2="{i}" y2="{VIEW}" />')
    parts.append(f'    <line class="{cls}" x1="0" y1="{i}" x2="{VIEW}" y2="{i}" />')
parts.append('''  </g>
  <!-- baseline / em box -->
  <line class="guide" x1="50" y1="900" x2="950" y2="900" />
  <line class="guide" x1="500" y1="50" x2="500" y2="950" />
  <text class="label" x="58" y="884">BASELINE / 0</text>
  <text class="label" x="58" y="74">U+6C38</text>
  <text class="tiny" x="58" y="92">永 / PEN ANCHORS / UPM 1000</text>
  <text class="strong" x="814" y="84"><tspan>BEZIER</tspan></text>
  <text class="tiny" x="814" y="100">ANCHOR STUDY 01</text>
  <g transform="translate({tx:.3f},{ty:.3f}) scale({scale:.6f},{-scale:.6f})">''')
# Outline needs different transform because raw path units.
outline_transform = f'translate({tx:.3f},{ty:.3f}) scale({scale:.6f},{-scale:.6f})'
parts.append(f'    <path class="outline" transform="{outline_transform}" d="{escape(path_d)}" />')
parts.append('  </g>')
# Handles in screen coords
for x1h, y1h, x2h, y2h in handles:
    parts.append(f'  <line class="handle" x1="{sx(x1h):.2f}" y1="{sy(y1h):.2f}" x2="{sx(x2h):.2f}" y2="{sy(y2h):.2f}" />')
for x, y in controls:
    parts.append(f'  <circle class="control" cx="{sx(x):.2f}" cy="{sy(y):.2f}" r="2.4" />')
for index, (x, y) in enumerate(anchors):
    px, py = sx(x), sy(y)
    parts.append(f'  <rect class="anchor" x="{px - 4:.2f}" y="{py - 4:.2f}" width="8" height="8" />')
    if index in (0, 4, 9, 15):
        parts.append(f'  <text class="tiny" x="{px + 9:.2f}" y="{py - 8:.2f}">P{index + 1:02d}</text>')
parts.append(f'''  <text class="label" x="58" y="946">STROKE STUDY / {len(anchors):02d} ANCHORS · {len(controls):02d} HANDLES</text>
  <text class="tiny" x="890" y="946" text-anchor="end">SIL OFL 1.1 · NOTO SANS SC REFERENCE</text>
</g>
</svg>
''')
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text("\n".join(parts), encoding="utf-8")
print(f"wrote {OUT} ({len(anchors)} anchors, {len(controls)} handles)")
