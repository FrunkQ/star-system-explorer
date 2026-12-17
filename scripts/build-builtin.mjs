// BP1: write the browser kernel's built-in files into <dir>/builtin/, beside the kernel glue.
// Every file in crates/sse-builtin/files.txt goes into one of four bundles under a content-hashed name, so a host may cache it for ever,
// and index.json maps each repository path to its bundle. Only the index is fetched fresh on each visit, so a pack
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
// KS1 (Alex 17 Dec, "yes" to coarse fetches): the start-up files travel as four bundles (physics, Sol, reference and
// atlas, the rest), each a JSON object of path to text under a content-hashed name, so a first visit makes four
// requests instead of sixty. A change to one file re-downloads only its own bundle.
const BUNDLES = [
  ["physics", (p) => p.startsWith("packs/base-physics/")],
  ["sol", (p) => p.startsWith("packs/base-sol/")],
  ["reference", (p) => p.startsWith("packs/base-reference/") || p.startsWith("packs/base-atlas/")],
  ["rest", () => true],
];
const files = {};
let bytes = 0;
const groups = new Map(BUNDLES.map(([name]) => [name, {}]));
for (const p of paths) {
  const text = readFileSync(join(root, p), "utf8");
  const [name] = BUNDLES.find(([, takes]) => takes(p));
  groups.get(name)[p] = text;
}
for (const [name, members] of groups) {
  const keys = Object.keys(members);
  if (!keys.length) continue;
  const body = JSON.stringify(members);
  const sha256 = createHash("sha256").update(body).digest("hex");
  const url = `files/${sha256.slice(0, 16)}-${name}.json`;
  writeFileSync(join(out, url), body);
  for (const p of keys) {
    const one = Buffer.byteLength(members[p]);
    files[p] = { bundle: url, sha256: createHash("sha256").update(members[p]).digest("hex"), bytes: one };
    bytes += one;
  }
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
  `built-in files: ${paths.length} in ${[...groups.values()].filter((g) => Object.keys(g).length).length} bundles (${(bytes / 1e6).toFixed(2)} MB), on demand ${onDemand.length} (${(lazyBytes / 1e6).toFixed(2)} MB) in ${out}`,
);
