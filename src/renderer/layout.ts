export type Dimension = "left" | "right" | "bottom";
export type Appearance = "system" | "light" | "dark";
export type Layout = {
  left: number; right: number; bottom: number;
  sidebar: boolean; inspector: boolean;
};
export const defaults: Layout = {left:232, right:272, bottom:150, sidebar:true, inspector:true};
export const limits = {left:[208,340], right:[256,380], bottom:[112,360]} as const;
export function constrain(key: Dimension, n: number): number {
  const [min,max] = limits[key];
  return Number.isFinite(n) ? Math.min(max,Math.max(min,Math.round(n))) : defaults[key];
}
export function readPreferences() {
  let data: Record<string,unknown> = {};
  try { data = JSON.parse(localStorage.getItem("gf.workspace") || "{}") || {}; } catch {}
  const layout = {...defaults};
  for (const key of ["left","right","bottom"] as const) layout[key]=constrain(key,Number(data[key] ?? defaults[key]));
  layout.sidebar = data.sidebar !== false;
  layout.inspector = data.inspector !== false;
  const appearance: Appearance = data.appearance === "dark" || data.appearance === "light" ? data.appearance : "system";
  return {layout, appearance, previewOpen:data.previewOpen !== false};
}
export function resolveTheme(mode: Appearance) {
  return mode === "system" ? (typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
}
