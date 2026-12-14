/** Shared data types for Type Foundry. Coordinates are in font units, y-up. */
import type { AiStyleMetrics, AiStylePlan } from "./ai.ts";

export type Vec2 = { x: number; y: number };

export type NodeType = "corner" | "smooth";

/** A bezier node. `in`/`out` are handle offsets relative to the point. */
export type Node = {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  type: NodeType;
  /** Optional live corner rounding inset, in font units. 0/undefined = sharp. */
  cornerRadius?: number;
};

export type Contour = {
  id: string;
  closed: boolean;
  nodes: Node[];
};

export type Component = {
  id: string;
  /** Referenced glyph name. */
  ref: string;
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
};

export type Anchor = {
  id: string;
  name: string;
  x: number;
  y: number;
};

export type Layer = {
  width: number;
  contours: Contour[];
  components: Component[];
  anchors: Anchor[];
};

export type GlyphCategory =
  | "Han"
  | "Letter"
  | "Number"
  | "Punctuation"
  | "Symbol"
  | "Mark"
  | "Separator"
  | "Other";

export type Glyph = {
  name: string;
  unicodes: number[];
  category: GlyphCategory;
  export: boolean;
  /** True after the user modifies the outline, metrics, anchors or components. */
  edited?: boolean;
  /** Keyed by master id. */
  layers: Record<string, Layer>;
};

export type Master = {
  id: string;
  name: string;
  weight: number;
};

export type Instance = {
  id: string;
  name: string;
  styleName: string;
  weight: number;
};

export type KerningPair = {
  left: string;
  right: string;
  /** Keyed by master id. */
  values: Record<string, number>;
};

export type FontInfo = {
  familyName: string;
  styleName: string;
  version: string;
  copyright: string;
  designer: string;
  license: string;
  unitsPerEm: number;
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
  italicAngle: number;
};

export type LibraryMeta = {
  presetId: string;
  presetLabel: string;
  charsetCount: number;
  /** "noto" | "roboto" | "none" | "custom" */
  seed: string;
  createdAt: string;
  /** Present for custom character sets; presets derive their set from code. */
  customCodepoints?: number[];
};

export type ProjectMeta = {
  name: string;
  createdAt: string;
  modifiedAt: string;
  appVersion: string;
  sampleText: string;
  /** Bundled read-only demo project. */
  isSample?: boolean;
  library?: LibraryMeta;
  /** Optional provenance for the most recent AI-assisted batch. */
  ai?: {
    styleName: string;
    description: string;
    plan: AiStylePlan;
    model: string;
    source: "noto" | "roboto" | "mixed";
    glyphCount: number;
    appliedAt: string;
    /** Names of user-designed examples used to learn the style, if any. */
    learnedFrom?: string[];
    /** Local measurements of those examples. */
    metrics?: AiStyleMetrics;
  };
};

export type Project = {
  schema: "typefoundry/project";
  version: 1;
  meta: ProjectMeta;
  font: FontInfo;
  masters: Master[];
  instances: Instance[];
  glyphOrder: string[];
  glyphs: Record<string, Glyph>;
  kerning: KerningPair[];
};

export type Weight = number;

/** Compile warnings are user-facing and stable enough to display. */
export type CompileWarning = {
  code:
    | "incompatible"
    | "duplicate-unicode"
    | "missing-component"
    | "component-cycle"
    | "empty-font"
    | "kerning-missing-glyph"
    | "missing-notdef"
    | "large-font"
    | "invalid-width"
    | "no-codepoints";
  glyph?: string;
  message: string;
};

export type GlyphIssue = {
  glyph: string;
  code: "contours" | "nodes" | "closed" | "components" | "anchors";
  message: string;
};

export type CompatibilityReport = {
  compatible: number;
  incompatible: number;
  total: number;
  issues: { glyph: string; detail: GlyphIssue[] }[];
};

export type ParsedGlyph = {
  id: number;
  name: string;
  unicodes: number[];
  width: number;
  /** Cubic contours, already flattened from composites. */
  contours: Omit<Contour, "id">[];
};

export type ParsedFont = {
  upem: number;
  glyphs: ParsedGlyph[];
  glyphOrder: string[];
  names: {
    familyName: string;
    styleName: string;
    fullName: string;
    postScriptName: string;
    version: string;
    copyright: string;
    designer: string;
  };
  metrics: {
    ascender: number;
    descender: number;
    capHeight: number;
    xHeight: number;
    italicAngle: number;
    weightClass: number;
  };
  kerning: { left: string; right: string; value: number }[];
};
