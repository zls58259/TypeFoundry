import {contourSegments} from "../core/geometry.ts";
import {glyphContentBounds,resolvedContours} from "./canvas/render.ts";
import type { ProjectLibraryRequest } from "../shared/ipc.ts";
import type { Project } from "../shared/types.ts";
import { stripProjectExtension } from "../shared/projectPath.ts";

export function basename(file: string): string {
  return file.split(/[\\/]/).pop() ?? file;
}

export function projectLibraryRequest(project: Project, path: string): ProjectLibraryRequest {
  return {
    path,
    specimen: projectSpecimen(project),
    name: project.meta.name || stripProjectExtension(basename(path)),
    familyName: project.font.familyName || "",
    glyphCount: project.glyphOrder.length,
    masterCount: project.masters.length,
    sampleText: project.meta.sampleText || "",
  };
}

// A small local vector thumbnail avoids reopening every project in the library.
export function projectSpecimen(project: Project, preferred?: string): string | undefined {
  const master = project.masters[0]?.id;
  if (!master) return;
  const sample = new Set(Array.from(preferred || project.meta.sampleText || "").slice(0,12).map(c=>c.codePointAt(0)));
  let fallback;
  for (const name of project.glyphOrder) {
    const glyph = project.glyphs[name];
    const layer = glyph?.layers[master];
    if (!layer || name === ".notdef" || (!layer.contours.length && !layer.components?.length)) continue;
    fallback ??= glyph;
    if (glyph.unicodes.some(cp=>sample.has(cp))) {fallback=glyph;break;}
  }
  if (!fallback) return;
  const bounds=glyphContentBounds(project,fallback,master);
  if(bounds.empty) return;
  const w=bounds.xMax-bounds.xMin, h=bounds.yMax-bounds.yMin;
  const k=86/Math.max(1,w,h);
  const point=({x,y}:{x:number;y:number})=>
    (50+(x-bounds.xMin-w/2)*k).toFixed(2)+" "+(50-(y-bounds.yMin-h/2)*k).toFixed(2);
  const {own,components}=resolvedContours(project,fallback,master);
  let d="";
  for (const contour of [...own,...components.map(c=>c.contour)]) {
    if(!contour.nodes.length)continue;
    d+="M"+point(contour.nodes[0]);
    for(const seg of contourSegments(contour)){
      d+=seg.line?"L"+point(seg.d):"C"+[seg.c1,seg.c2,seg.d].map(point).join(" ");
      if(d.length>12000)return;
    }
    if(contour.closed)d+="Z";
  }
  return d || undefined;
}
