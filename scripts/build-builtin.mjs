// BP1: write the browser kernel's built-in files into <dir>/builtin/, beside the kernel glue.
// Every file in crates/sse-builtin/files.txt is copied under a content-hashed name, so a host may cache it for ever,
// and index.json maps each repository path to its file. Only the index is fetched fresh on each visit, so a pack
// change reaches browsers without a new kernel download (dist/_headers marks builtin/files/ immutable). Usage: node scripts/build-builtin.mjs <dir>
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = process.argv[2];
if (!dir) {
  console.error("usage: node scripts/build-builtin.mjs <dir>");
  process.exit(2);
}
const paths = readFileSync(join(root, "crates/sse-builtin/files.txt"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));
const out = join(dir, "builtin");
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "files"), { recursive: true });
const files = {};
let bytes = 0;
for (const p of paths) {
  const body = readFileSync(join(root, p));
  const sha256 = createHash("sha256").update(body).digest("hex");
  const url = `files/${sha256.slice(0, 16)}-${basename(p)}`;
  writeFileSync(join(out, url), body);
  files[p] = { url, sha256, bytes: body.length };
  bytes += body.length;
}
// L7: the on-demand files (measured heights) sit beside them, marked so the shell fetches one only when the kernel
// asks for it (packages/kernel-client/src/builtin.ts).
const onDemand = readFileSync(join(root, "crates/sse-builtin/on-demand.txt"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));
let lazyBytes = 0;
for (const p of onDemand) {
  const body = readFileSync(join(root, p));
  const sha256 = createHash("sha256").update(body).digest("hex");
  const url = `files/${sha256.slice(0, 16)}-${basename(p)}`;
  writeFileSync(join(out, url), body);
  files[p] = { url, sha256, bytes: body.length, on_demand: true };
  lazyBytes += body.length;
}
writeFileSync(join(out, "index.json"), JSON.stringify({ schema: "sse.builtin/1", files }, null, 1) + "\n");
console.log(
  `built-in files: ${paths.length} (${(bytes / 1e6).toFixed(2)} MB), on demand ${onDemand.length} (${(lazyBytes / 1e6).toFixed(2)} MB) in ${out}`,
);
