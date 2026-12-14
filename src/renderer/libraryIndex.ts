import type { Glyph, Project } from "../shared/types.ts";
import { isDrawn, isGlyphEdited, libraryCodepoints, libraryCoverage } from "../core/library.ts";

import {categoryForCodepoint} from "../core/model.ts";

function summarize(glyph: Glyph, master: string) {
  const {name, category, unicodes} = glyph;
  return {name, category, unicodes, drawn:isDrawn(glyph,master), edited:isGlyphEdited(glyph,master)};
}

function build(project: Project, master: string) {
  const rows = project.glyphOrder.map(n=>summarize(project.glyphs[n],master));
  const counts = new Map<string, number>();
  let undrawnCount=0, editedCount=0, uneditedCount=0;
  for (const row of rows) {
    counts.set(row.category,(counts.get(row.category) ?? 0)+1);
    if (row.name === ".notdef") continue;
    if (!row.drawn) undrawnCount++;
    if (row.edited) editedCount++;
    else uneditedCount++;
  }
  // Match libraryCoverage's first-glyph rule for duplicate Unicode assignments.
  const codepoints = libraryCodepoints(project);
  const owners = new Map<number,string>();
  if (codepoints.length) {
    const included = new Set(codepoints);
    for (const glyph of Object.values(project.glyphs)) {
      for (const cp of glyph.unicodes) {
        if (included.has(cp) && !owners.has(cp)) owners.set(cp,glyph.name);
      }
    }
  }
  return {codepoints, owners, rows, counts, undrawnCount, editedCount, uneditedCount, coverage:libraryCoverage(project,master)};
}

// Keep one index for the active master. Outline-only edits leave filter inputs stable.
let cache: {project: Project; master: string; index: ReturnType<typeof build>} | undefined;
export function libraryIndex(project: Project, master: string) {
  const prev = cache?.project;
  if (cache && prev && master === cache.master && prev.glyphOrder === project.glyphOrder &&
      prev.meta.library === project.meta.library) {
    const index = cache.index;
    if (prev.glyphs === project.glyphs) return index;
    const changes: number[] = [];
    let rows: typeof index.rows | undefined;
    for (let i=0;i<project.glyphOrder.length;i++) {
      const name = project.glyphOrder[i];
      if (prev.glyphs[name] === project.glyphs[name]) continue;
      const old = index.rows[i], next = summarize(project.glyphs[name],master);
      if (next.name !== old.name || next.category !== old.category || next.unicodes !== old.unicodes) {
        return rebuild(project,master);
      }
      if (next.drawn !== old.drawn || next.edited !== old.edited) {
        rows ??= index.rows.slice();
        rows[i] = next;
        changes.push(i);
      }
    }
    let updated = index;
    if (rows) {
      const coverage = index.coverage && {...index.coverage, byCategory:{...index.coverage.byCategory}};
      updated = {...index, rows, coverage};
      let findNext = false;
      for (const i of changes) {
        const old = index.rows[i], next = rows[i];
        if (coverage) {
          for (const cp of next.unicodes) {
            if (index.owners.get(cp) !== next.name) continue;
            const delta = Number(next.drawn) - Number(old.drawn);
            const edited = Number(next.edited) - Number(old.edited);
            coverage.edited += edited;
            coverage.unedited -= edited;
            coverage.drawn += delta;
            if (delta) {
              const category = categoryForCodepoint(cp);
              const stats = coverage.byCategory[category];
              coverage.byCategory[category] = {...stats, drawn:stats.drawn + delta};
              findNext = true;
            }
          }
        }
        if (next.name === ".notdef") continue;
        updated.undrawnCount += Number(old.drawn)-Number(next.drawn);
        updated.editedCount += Number(next.edited)-Number(old.edited);
        updated.uneditedCount += Number(old.edited)-Number(next.edited);
      }
      if (coverage && findNext) {
        coverage.nextUndrawn = index.codepoints.find(cp => {
          const owner = index.owners.get(cp);
          return !owner || !isDrawn(project.glyphs[owner],master);
        }) ?? null;
      }
    }
    cache = {project,master,index:updated};
    return updated;
  }
  return rebuild(project,master);
}

function rebuild(project:Project,master:string) {
  const index = build(project,master);
  cache = {project,master,index};
  return index;
}
