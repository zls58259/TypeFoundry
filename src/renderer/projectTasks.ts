import {diffProject, type Job, type Reply, type Request} from "./projectSync.ts";
import type {Project} from "../shared/types.ts";

// Serialize requests so the mirror always advances from the last acknowledged snapshot.
export class ProjectTasks {
  private worker?: Worker;
  private previous: Project | null = null;
  private session = -1;
  private sequence = 0;
  private queue = Promise.resolve();
  private cancel?: () => void;
  private closed = false;
  private disabled = false;

  run(project:Project, session:number, job:Job):Promise<Reply | null> {
    const task = this.queue.then(async () => {
      for (let attempt=0; attempt<2 && !this.closed && !this.disabled; attempt++) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          const worker = this.worker ??= new Worker("./project.worker.js");
          const id = ++this.sequence;
          const update = diffProject(session === this.session ? this.previous : null,project);
          const reply = await new Promise<Reply>((resolve,reject) => {
            const fail = () => reject(new Error("后台任务中断"));
            this.cancel = fail;
            timer = setTimeout(fail, 60000);
            worker.onerror = worker.onmessageerror = fail;
            worker.onmessage = ({data}:MessageEvent<Reply>) => {
              if (data.id === id && data.session === session) resolve(data);
              else fail();
            };
            worker.postMessage({id,session,job,update} satisfies Request);
          });
          this.session = session;
          this.previous = "error" in reply ? null : project;
          return reply;
        } catch (err) {
          this.reset();
          if (attempt === 1) {
            this.disabled = true;
            console.warn("后台线程不可用，切换至本地执行",err);
          }
        } finally {
          clearTimeout(timer);
          this.cancel = undefined;
          if (this.worker) this.worker.onmessage = this.worker.onerror = this.worker.onmessageerror = null;
        }
      }
      return null;
    });
    this.queue = task.then(()=>undefined,()=>undefined);
    return task;
  }

  private reset() {
    this.worker?.terminate();
    this.worker = undefined;
    this.previous = null;
  }

  dispose() {
    this.closed = true;
    this.cancel?.();
    this.reset();
  }
}
