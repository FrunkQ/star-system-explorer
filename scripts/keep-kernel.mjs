// Keep this build's kernel, and the page's own code, in the site's kernel bucket (R2) before the deploy that names them.
// The Worker serves a file from there when the site's own files do not hold it (worker/index.js):
//   <sha256>.wasm, .js      the last build's kernel, still wanted by a page that was starting as a deploy landed, or one
//                           too big to be a site file
//   assets/<name>-<hash>    an earlier build's page code, wanted by a page left open across a deploy. A page fetches much
//                           of its code only when a view needs it, and even a deploy that changes nothing else renames
//                           about eight of those files, because the build's commit is written into them.
//   builtin/<hash>-<name>   what that build's kernel reads (packs, names, measured surfaces), under the same names
//   builds/<channel>/<time>-<commit>.json   what this build needs there, as full bucket keys, so that a clear-out can
//                           tell which files no build in use wants (worker/clear-out.js: a report only, so far)
// Nothing is deleted, and nothing but its upload date changes when a file is put again: a name is its bytes.
//
// Only Cloudflare's own build of main or release does this, with the build's own token (Workers Builds gives it R2
// access); no secret of ours is read. While the kernel is among the site's files too, a failed upload is a warning: the
// site works without the bucket. Usage: node scripts/keep-kernel.mjs dist
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const dist = process.argv[2] ?? "dist";
const branch = process.env.WORKERS_CI_BRANCH ?? "";
const JS = "text/javascript";
const { kernel } = JSON.parse(readFileSync(join(dist, "kernel/builtin/index.json"), "utf8"));
const files = [
  [basename(kernel.wasm), join(dist, "kernel", kernel.wasm), "application/wasm"],
  [basename(kernel.glue), join(dist, "kernel", kernel.glue), JS],
  // Fonts are left out, as in the Worker: they do not change, and a page has a fallback.
  ...readdirSync(join(dist, "assets"))
    .filter((f) => /-[A-Za-z0-9_-]{8}\.(js|css)$/.test(f))
    .map((f) => [`assets/${f}`, join(dist, "assets", f), f.endsWith(".js") ? JS : "text/css"]),
  // What the kernel reads, by the names in the page's own index: an open page may not have asked for them all yet.
  ...readdirSync(join(dist, "kernel/builtin/files"))
    .map((f) => [`builtin/${f}`, join(dist, "kernel/builtin/files", f), f.endsWith(".json") ? "application/json" : "application/octet-stream"]),
];
const bucket = /"binding": "KERNELS", "bucket_name": "([a-z0-9-]+)"/.exec(readFileSync("wrangler.jsonc", "utf8"))?.[1];
const put = ([key, file, type]) => run("npx", ["wrangler", "r2", "object", "put", `${bucket}/${key}`, "--file", file, "--content-type", type, "--remote"]);
if (process.env.WORKERS_CI !== "1" || !["main", "release"].includes(branch)) {
  console.log(`kernel bucket: not Cloudflare's build of main or release, nothing kept (${files.length} files would be)`);
} else if (!bucket) {
  console.log("kernel bucket: wrangler.jsonc names none yet, nothing kept");
} else {
  const failed = [];
  const keep = (f) => put(f).catch((e) => failed.push(`${f[0]}: ${String(e.stderr || e.message).trim().slice(0, 400)}`));
  // The list goes first: a build can want an old name again, and a clear-out between its upload and its list would not
  // know. It also goes alone (npx may have to fetch wrangler, which two at once would both try), then a few at a time.
  const { channel, commit } = JSON.parse(readFileSync(join(dist, "build.json"), "utf8"));
  const written = new Date().toISOString();
  const list = join(mkdtempSync(join(tmpdir(), "kernel-bucket-")), "list.json");
  writeFileSync(list, JSON.stringify({ channel, commit, written, files: files.map(([key]) => key) }));
  await keep([`builds/${channel}/${written.replace(/[-:.]/g, "")}-${commit}.json`, list, "application/json"]);
  const rest = [...files];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let f; (f = rest.shift()); ) await keep(f);
  }));
  if (failed.length) console.warn(`kernel bucket: WARNING, ${failed.length} of ${files.length + 1} not kept; the site still carries its own copies\n${failed.join("\n")}`);
  console.log(`kernel bucket: kept ${files.length + 1 - failed.length} of ${files.length + 1} files in ${bucket} (kernel ${kernel.sha256})`);
}
