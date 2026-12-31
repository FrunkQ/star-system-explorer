# SZ2: a kernel named by its hash, with a bucket behind it

Thread "Shrink the engine file", row 6 of the size review of 27 Dec 2026 (project files
`sse4/audits/size-review-2026-12-27.md`). Alex, 27 Dec 21:41 UTC: "sounds like a plan".

## What changed

1. **The kernel's file name is its hash**: `/kernel/wasm/<sha256>.wasm`, and `.js` for its glue
   (`scripts/hash-kernel.mjs`). `builtin/index.json`, which a page always reads fresh, says which. Browsers keep the file
   for good and never ask again until it changes, and glue and wasm can't come from two builds.
2. **The worker checks the bytes against the hash before it runs them**, and stops with a plain error if they differ.
3. **The site's Worker serves a kernel the site's files don't hold from the R2 bucket bound as `KERNELS`**, and keeps it at
   the edge. A kernel among the site's files never reaches the Worker. With no bucket bound the answer is the site's 404,
   as before.
4. **Cloudflare's build of `main` or `release` puts its kernel in the bucket** before the deploy
   (`scripts/keep-kernel.mjs`), with the build's own token. A failure is a warning: the site still has its own copy.
5. **A miss is never kept.** The rule that marks hashed files "keep for a year" marks their 404s too, so a browser that
   asked at a bad moment would have kept the failure. The Worker now sends those with `no-store`, for the built-in bundles
   as well, where the fault was already live.

6. **The device check finishes sooner.** The two cores that run the hashes and the core contract now take up area contracts
   once they are done: 77 and 76 s before, 65 s after, in Chromium on 4 cores. On 28 Dec WebKit ran past the job's
   180 s on a slow runner (170 s on main on another). The limit is unchanged.

The 25 MiB check stands as it was. A kernel over it would now work from the bucket, but shipping one is Alex's decision:
the build would then have to leave it out of `dist/`, and a failed upload would have to stop the deploy.

## Checked

`wrangler dev` with the real Worker and the built site, in Chromium: the app opens with the kernel among the site's files
and no bucket bound, and with the kernel only in a local bucket. The rules are held by `tests/ui/worker.test.ts`.

## For the next person

- The bucket is `sse4-kernels`, made by Alex on 27 Dec: private, no public address. `wrangler.jsonc` binds it twice, at the
  top level and under `env.production`. Create a bucket before binding it: a deploy that names a missing one fails.
- Nothing is deleted from the bucket yet; `SZ4-bucket-clear-out.md` has the rule and its report. A kernel is about 22 MB and only a change to it adds one.
- The page's code is kept too since SZ3, and what the kernel reads (`builtin/`) since SZ4.
