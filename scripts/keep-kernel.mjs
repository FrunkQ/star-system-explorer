// Keep this build's kernel in the site's kernel bucket (R2), under its own hash, before the deploy that names it. The
// Worker serves a kernel from there when the site's own files do not hold it: the last build's, still wanted by a page
// that was starting as a deploy landed, or one too big to be a site file. Nothing is ever deleted or replaced: a name is its bytes.
//
// Only Cloudflare's own build of main or release does this, with the build's own token (Workers Builds gives it R2
// access); no secret of ours is read. While the kernel is among the site's files too, a failed upload is a warning: the
// site works without the bucket. Usage: node scripts/keep-kernel.mjs dist
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

const dist = process.argv[2] ?? "dist";
const branch = process.env.WORKERS_CI_BRANCH ?? "";
const { kernel } = JSON.parse(readFileSync(join(dist, "kernel/builtin/index.json"), "utf8"));
const files = [[kernel.wasm, "application/wasm"], [kernel.glue, "text/javascript"]];
const bucket = /"binding": "KERNELS", "bucket_name": "([a-z0-9-]+)"/.exec(readFileSync("wrangler.jsonc", "utf8"))?.[1];
if (process.env.WORKERS_CI !== "1" || !["main", "release"].includes(branch)) {
  console.log("kernel bucket: not Cloudflare's build of main or release, nothing kept");
} else if (!bucket) {
  console.log("kernel bucket: wrangler.jsonc names none yet, nothing kept");
} else {
  try {
    for (const [path, type] of files) {
      execFileSync("npx", ["wrangler", "r2", "object", "put", `${bucket}/${basename(path)}`, "--file", join(dist, "kernel", path), "--content-type", type, "--remote"], { stdio: "inherit" });
    }
    console.log(`kernel bucket: kept ${kernel.sha256} in ${bucket}`);
  } catch (e) {
    console.warn(`kernel bucket: WARNING, not kept (${e.message}); the site still carries its own copy`);
  }
}
