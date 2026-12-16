// Shared by SVG thumbnails, the editing canvas and CSS.
export const ink = {
  light:{accent:"#00796C",canvas:"#ffffff"},
  dark:{accent:"#69E1CB",canvas:"#171819"}
} as const;

export function installTheme() {
  const sheet = document.createElement("style");
  sheet.textContent = Object.entries(ink).map(([mode,p]) =>
    'html[data-theme="'+mode+'"]{--accent:'+p.accent+';--canvas:'+p.canvas+';}'
  ).join("\n");
  document.head.append(sheet);
}
