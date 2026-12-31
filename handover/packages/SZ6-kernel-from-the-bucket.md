# SZ6: a kernel over 25 MiB comes from the bucket (31 Dec 2026)

Cloudflare takes no site file over 25 MiB. The kernel was 22.42 MiB on 31 Dec and growing about half a MiB a day. Alex, 31 Dec:
"Yes, serve it from the bucket".

**Under 25 MiB nothing changes.** Over it, `scripts/keep-kernel.mjs` in Cloudflare's build:

1. puts the kernel in the bucket, reads it back and compares its hash (three tries);
2. takes it out of `dist/`. Its glue stays, and the Worker already answers for a kernel the site lacks (SZ2).

If step 1 fails, the build fails, the deploy never runs and the site stays as it was. A preview build does the same for its
kernel alone.

`scripts/check-kernel-size.sh` now only warns when the kernel passes 25 MiB. Any other file still fails there.

The Worker fills the edge's copy by reading the bucket a second time. It used to clone the answer, and a clone holds in memory
all that a slow reader has not taken: harmless for a rare old kernel, not for every first visit.

## Checked

- `tests/ui/clear-out.test.ts`: the limit to the byte, the upload read back, a failed and a damaged upload, a preview.
  `tests/ui/worker.test.ts`: the edge's copy.
- A real kernel padded to 26.12 MiB, with a local bucket: `wrangler deploy --dry-run` refuses the site with it in, and accepts
  it after the script; in Chromium the app opens and the check page runs, on the kernel from the bucket. (The test config sends
  `/kernel/*` to the Worker first, see SZ4.)

## For the next person

- Not seen on the live site: a kernel from the bucket, how fast it is, and that Cloudflare compresses it on the way (its docs
  list `application/wasm`). Ask for an earlier build's kernel with `fetch()` from a page on the site.
- A rollback in Cloudflare works while the old kernel is in the bucket. The clear-out must never remove one in use.
- With the bucket down, a browser that has not kept the kernel cannot start the app. Alex accepted this on the card.
- `npx wrangler deploy` by hand from a local build is refused over 25 MiB: only Cloudflare's build moves the kernel.
- Splitting the kernel in two would make first visits faster: trial in project files, `sse4/audits/size-review-reads/split-trial/`.
