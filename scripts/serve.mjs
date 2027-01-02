// Minimal static server: node scripts/serve.mjs <dir> [port]. Port 0 takes a free one; the first line says which
// (tests/ui/harness.mjs reads it, so a test never waits on a guess or collides with another on a random port).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize, resolve } from "node:path";
import { appendFileSync } from "node:fs";
import { CSP } from "./site-csp.mjs";
const root = resolve(process.argv[2] ?? ".");
const port = Number(process.argv[3] ?? 8080);
const types = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".jsonl": "text/plain", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".woff": "font/woff" };
// Every answer carries the live site's content security policy. With CSP_LOG=<file>, each violation the browser
// reports is appended to that file as one JSON line, for a sweep of the screens under the policy.
const log = process.env.CSP_LOG;
const policy = log ? `${CSP}; report-uri /__csp-report` : CSP;
const server = createServer(async (req, res) => {
  if (log && req.method === "POST" && req.url === "/__csp-report") {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => (appendFileSync(log, b.replace(/\n/g, " ") + "\n"), res.writeHead(204).end()));
    return;
  }
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const p = normalize(join(root, path));
  // A folder's address (ending in "/") serves its index.html; on Windows `normalize` turns that slash into a backslash.
  const file = path.endsWith("/") ? join(p, "index.html") : p;
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  let body;
  try { body = await readFile(file); } catch { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "content-security-policy": policy }).end(body);
});
// An idle connection stays open for the length of a test. Node lets one go after about six seconds, and a test's own read
// (`route.fetch`) that takes it up in that moment fails with "socket hang up" (fresh.e2e.mjs in Firefox, 28 Dec 2026).
server.keepAliveTimeout = 600_000;
server.listen(port, () => console.log(`serving ${root} at http://localhost:${server.address().port}/`));
