import type { Project, Glyph } from "../shared/types.ts";
import type { CompileResult } from "../core/compile.ts";

export type Update = { full: Project } | {
  fields: Partial<Omit<Project,"glyphs">>;
  changed: [string,Glyph][];
  removed: string[];
};

export function diffProject(previous: Project | null, project: Project): Update {
  if (!previous) return { full: project };
  const { glyphs, ...rest } = project;
  const fields = Object.fromEntries(Object.entries(rest).filter(([k,v]) => previous[k as keyof Project] !== v));
  const changed: [string,Glyph][] = [];
  const removed: string[] = [];
  if (glyphs !== previous.glyphs) {
    for (const name of project.glyphOrder) {
      if (glyphs[name] !== previous.glyphs[name]) changed.push([name, glyphs[name]]);
    }
    if (previous.glyphOrder !== project.glyphOrder) {
      for (const name of previous.glyphOrder) if (!Object.hasOwn(glyphs,name)) removed.push(name);
    }
  }
  return {fields, changed, removed};
}

// Only the worker owns and mutates this mirror. Unchanged layers retain identity.
export function applyUpdate(mirror: Project | null, update: Update): Project {
  if ("full" in update) return update.full;
  if (!mirror) throw new Error("缺少项目快照");
  for (const name of update.removed) delete mirror.glyphs[name];
  for (const [name,glyph] of update.changed) {
    Object.defineProperty(mirror.glyphs,name,{value:glyph,enumerable:true,writable:true,configurable:true});
  }
  return Object.assign(mirror,update.fields);
}

export type Job = {kind:"preview"; location:number} | {kind:"save"; compact:boolean};
export type Request = {id:number; session:number; update:Update; job:Job};
export type Reply = {id:number; session:number} & (
  {result:CompileResult; hash:string} | {json:string} | {error:string}
);
