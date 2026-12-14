import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || "127.0.0.1";
const MIME = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".woff2", "font/woff2"],
  [".ttf", "font/ttf"],
  [".dmg", "application/x-apple-diskimage"],
  [".zip", "application/zip"],
]);

function safePath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^\/+/, "");
  const resolved = path.resolve(ROOT, relative);
  if (resolved !== ROOT && !resolved.startsWith(`${ROOT}${path.sep}`)) return null;
  return resolved;
}

const server = http.createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end("Method not allowed");
    return;
  }
  const pathname = new URL(request.url || "/", `http://${HOST}:${PORT}`).pathname;
  if (pathname === "/" || pathname === "/website") {
    response.writeHead(302, { Location: "/website/" });
    response.end();
    return;
  }
  const target = safePath(pathname);
  if (!target) {
    response.writeHead(400);
    response.end("Bad path");
    return;
  }
  let stat;
  try {
    stat = fs.statSync(target);
    if (stat.isDirectory()) {
      const index = path.join(target, "index.html");
      if (fs.existsSync(index)) {
        response.writeHead(302, { Location: `${pathname.replace(/\/?$/, "/")}index.html` });
        response.end();
        return;
      }
      response.writeHead(404);
      response.end("Not found");
      return;
    }
  } catch {
    response.writeHead(404);
    response.end("Not found");
    return;
  }
  response.writeHead(200, {
    "Content-Type": MIME.get(path.extname(target).toLowerCase()) || "application/octet-stream",
    "Content-Length": stat.size,
    "Cache-Control": "no-cache",
  });
  if (request.method === "HEAD") {
    response.end();
    return;
  }
  fs.createReadStream(target).pipe(response);
});

server.listen(PORT, HOST, () => {
  console.log(`Type Foundry site: http://${HOST}:${PORT}/website/`);
  console.log(`Downloads:       http://${HOST}:${PORT}/release/`);
});
