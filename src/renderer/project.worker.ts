import { compileProject } from "../core/compile.ts";
import { serializeProject } from "../core/project.ts";
import type { Project } from "../shared/types.ts";
import { applyUpdate, type Request, type Reply } from "./projectSync.ts";

let mirror: Project | null = null;
let active = -1;
const send = (reply: Reply, transfer: Transferable[] = []) =>
  (self as unknown as {postMessage(r:Reply,t:Transferable[]):void}).postMessage(reply,transfer);

self.onmessage = async ({data}: MessageEvent<Request>) => {
  const {id,session,job,update} = data;
  try {
    mirror = applyUpdate(session === active ? mirror : null,update);
    active = session;
    if (job.kind === "save") {
      send({id,session,json:serializeProject(mirror,job.compact)});
      return;
    }
    const result = compileProject(mirror,job.location);
    const digest = await crypto.subtle.digest("SHA-256",result.bytes as Uint8Array<ArrayBuffer>);
    const hash = Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
    send({id,session,result,hash},[result.bytes.buffer as ArrayBuffer]);
  } catch (error) {
    send({id,session,error:String(error)});
  }
};
