// Name the site's kernel by its own bytes (size review, 27 Dec 2026): <dir>/sse_wasm.js and sse_wasm_bg.wasm move to
// <dir>/wasm/<SHA-256>.js and .wasm, and <dir>/builtin/index.json, the one file a page always reads fresh, says which.
// So a browser keeps a kernel for ever and never re-checks it, the glue always belongs to the wasm it came with, and the
// Worker can serve a kernel that is not among the site's files from its bucket (worker/index.js, scripts/keep-kernel.mjs).
// Usage: node scripts/hash-kernel.mjs <dir>, after build-builtin.mjs has written the index.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node scripts/hash-kernel.mjs <dir>");
  process.exit(2);
}
const wasm = readFileSync(join(dir, "sse_wasm_bg.wasm"));
const sha256 = createHash("sha256").update(wasm).digest("hex");
rmSync(join(dir, "wasm"), { recursive: true, force: true });
mkdirSync(join(dir, "wasm"));
renameSync(join(dir, "sse_wasm_bg.wasm"), join(dir, `wasm/${sha256}.wasm`));
renameSync(join(dir, "sse_wasm.js"), join(dir, `wasm/${sha256}.js`));
const at = join(dir, "builtin/index.json");
const index = JSON.parse(readFileSync(at, "utf8"));
index.kernel = { glue: `wasm/${sha256}.js`, wasm: `wasm/${sha256}.wasm`, sha256, bytes: wasm.length };
writeFileSync(at, JSON.stringify(index, null, 1) + "\n");
console.log(`kernel ${sha256.slice(0, 16)}: ${(wasm.length / 1048576).toFixed(2)} MiB in ${dir}/wasm`);
