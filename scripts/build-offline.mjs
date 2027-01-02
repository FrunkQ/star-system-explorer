// The list of every file one build of the app is made of, and the worker that can keep them on a device (OF1).
//   <dir>/offline.json   { commit, channel, headers, size, files: [{ path, sha256, bytes, send }] }
//   <dir>/sw.js          packages/shell/app/sw.js with that list's own SHA-256 written in
// `send` is about what the file costs to download: its size compressed, where a site compresses it. `headers` is the
// fingerprint of the site's own headers, kept with each file, so a changed security policy is fetched afresh.
// Run after everything else is in <dir> and before the kernel is taken out of it (scripts/keep-kernel.mjs).
// SSE_KEEPING=off|on stands in for keeping.json in a test.
// Usage: node scripts/build-offline.mjs <dir>
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { buildStamp } from "./build-stamp.mjs";
import { CSP } from "./site-csp.mjs";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node scripts/build-offline.mjs <dir>");
  process.exit(2);
}
/** Not part of the app: the cross-device check page, and what says which build the site itself is on. */
const LEFT_OUT = /^(harness\/|_headers$|build\.json$|offline\.json$|sw\.js$)|\.map$/;
const PACKED = /\.(woff2?|png|jpe?g|webp|avif|gz|mp3|ogg)$/;
const sha = (b) => createHash("sha256").update(b).digest("hex");

const files = readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => join(e.parentPath, e.name).slice(join(dir, "/").length).replaceAll("\\", "/"))
  .filter((p) => !LEFT_OUT.test(p))
  .sort()
  .map((path) => {
    const b = readFileSync(join(dir, path));
    return { path, sha256: sha(b), bytes: b.length, send: PACKED.test(path) ? b.length : Math.min(b.length, gzipSync(b).length) };
  });
const headers = join(dir, "_headers");
const { commit, channel } = buildStamp();
const list = { commit, channel, headers: sha(existsSync(headers) ? readFileSync(headers) : CSP).slice(0, 16), size: files.reduce((n, f) => n + f.send, 0), files };
// The switch on our side: with keep false, every kept copy lets go (packages/shell/app/sw-let-go.js) and none is offered.
const app = (f) => readFileSync(new URL(`../packages/shell/app/${f}`, import.meta.url), "utf8");
const keep = process.env.SSE_KEEPING ? process.env.SSE_KEEPING !== "off" : JSON.parse(app("keeping.json")).keep === true;
const text = JSON.stringify(keep ? list : { ...list, off: true });
writeFileSync(join(dir, "offline.json"), text);
writeFileSync(join(dir, "sw.js"), keep ? app("sw.js").replace("__LIST__", sha(text)) : app("sw-let-go.js"));
console.log(`offline: ${files.length} files, ${(list.size / 1e6).toFixed(1)} MB to download, ${(files.reduce((n, f) => n + f.bytes, 0) / 1e6).toFixed(1)} MB kept`);
