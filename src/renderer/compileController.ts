import { ProjectTasks } from "./projectTasks.ts";
import { serializeProject } from "../core/project.ts";
import type { CompileResult } from "../core/compile.ts";
import { compileProject } from "../core/compile.ts";
import type { Project } from "../shared/types.ts";
import type { Store } from "./store.ts";

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class CompileController {
  private store: Store;
  private timer: number | null = null;
  private token = 0;
  private lastProject: Project | null = null;
  private lastLocation = Number.NaN;
  private familyCounter = 0;
  private currentFamily = "";
  private currentFace: FontFace | null = null;
  private busy = false;
  private tasks = new ProjectTasks();
  private disposed = false;
  private retired = new Map<FontFace, number>();
  private lastSession = -1;
  private unsubscribe: () => void;

  constructor(store: Store) {
    this.store = store;
    this.unsubscribe = store.subscribe(() => this.onStoreChange());
    this.schedule(0);
  }

  dispose(): void {
    this.disposed = true;
    this.tasks.dispose();
    this.unsubscribe();
    if (this.currentFace) document.fonts.delete(this.currentFace);
    for (const [face, timer] of this.retired) {
      window.clearTimeout(timer);
      document.fonts.delete(face);
    }
    this.retired.clear();
    if (this.timer != null) window.clearTimeout(this.timer);
  }

  private onStoreChange(): void {
    const { project, ui } = this.store.getState();
    if (!ui.booted) return;
    if (this.lastSession !== this.store.session || project !== this.lastProject || ui.location !== this.lastLocation) {
      this.lastSession = this.store.session;
      this.lastProject = project;
      this.lastLocation = ui.location;
      const count = project.glyphOrder.length;
      this.schedule(count > 5000 ? 180 : count > 1500 ? 115 : 85);
    }
  }

  async serialize(project: Project, session: number, compact = false): Promise<string> {
    const reply = await this.tasks.run(project, session, {kind:"save", compact});
    if (!reply) return serializeProject(project, compact);
    if ("json" in reply) return reply.json;
    throw new Error("error" in reply ? reply.error : "项目序列化失败");
  }

  schedule(delay = 90): void {
    if (this.disposed) return;
    this.token++;
    if (this.timer != null) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      void this.compileNow();
    }, delay);
  }

  async compileNow(): Promise<void> {
    if (this.disposed) return;
    if (this.busy) {
      this.schedule(60);
      return;
    }
    const { project, ui } = this.store.getState();
    if (!ui.booted || !project.glyphs) return;
    this.busy = true;
    const token = ++this.token;
    const session = this.store.session;
    this.lastSession = session;
    this.lastProject = project;
    this.lastLocation = ui.location;
    const stale = () => this.disposed || token !== this.token || session !== this.store.session ||
      this.store.getState().project !== project || this.store.getState().ui.location !== ui.location;
    this.store.setCompile({ status: "compiling", error: null });
    try {
      const reply = await this.tasks.run(project, session, {kind:"preview", location:ui.location});
      if (stale()) return;
      if (reply && !("result" in reply)) throw new Error("error" in reply ? reply.error : "预览编译失败");
      const result = reply?.result ?? compileProject(project, ui.location);
      const bytes = result.bytes as Uint8Array<ArrayBuffer>;
      const hash = reply?.hash ?? toHex(await crypto.subtle.digest("SHA-256", bytes));
      if (stale()) return;
      const family = `GFPreview${++this.familyCounter}`;
      const face = new FontFace(family, bytes);
      await face.load();
      if (stale()) return;
      document.fonts.add(face);
      const previousFace = this.currentFace;
      this.currentFace = face;
      this.currentFamily = family;
      document.documentElement.style.setProperty("--preview-font", `"${family}"`);
      if (previousFace) {
        // Remove the previous face after the browser has adopted the new family.
        const timer = window.setTimeout(() => {
          this.retired.delete(previousFace);
          if (this.currentFace !== previousFace) document.fonts.delete(previousFace);
        }, 1200);
        this.retired.set(previousFace, timer);
      }
      this.store.setCompile({
        status: "ok",
        ms: result.stats.ms,
        warnings: result.warnings,
        error: null,
        family,
        hash,
        bytes: result.bytes.length,
        glyphs: result.stats.glyphCount,
        weight: ui.location,
        styleName: result.styleName,
      });
    } catch (error) {
      if (stale()) return;
      this.store.setCompile({
        status: "error",
        error: (error as Error).message,
        warnings: [],
      });
    } finally {
      this.busy = false;
    }
  }

  get family(): string {
    return this.currentFamily;
  }

  get face(): FontFace | null {
    return this.currentFace;
  }

  /** Compile for export without touching the live preview. */
  compileForExport(
    familyName: string,
    styleName: string,
    weightClass: number,
    location?: number,
  ): CompileResult {
    const { project, ui } = this.store.getState();
    return compileProject(project, location ?? ui.location, { familyName, styleName, weightClass });
  }
}
