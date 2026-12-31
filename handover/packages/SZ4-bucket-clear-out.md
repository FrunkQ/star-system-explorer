# SZ4: what the kernel bucket could do without (28 Dec 2026)

The bucket `sse4-kernels` grows with every deploy (up to about 32 MB each, 16 to 30 deploys a day). This works out which
files no page could still need. **It only reports. Nothing in it can delete.** Deleting waits for Alex's yes to the days
below, once there is a real report to show him.

## The rule (`worker/clear-out.js`)

- Each build uploads a list of every bucket file it needs, before the files themselves (`scripts/keep-kernel.mjs`):
  `builds/<channel>/<time>-<commit>.json`.
- A file goes when every build that lists it stopped being served more than 14 days ago (30 for the release), plus one
  day's grace.
- The newest three builds of each channel stay whatever their age. A file on no list stays 90 days from its upload: builds
  before this one have no list.
- No file goes within 14 days of an upload. Every build uploads all it needs again, so this covers a list that got lost.
- Anything unknown removes nothing: a list that does not read, a bucket listing that stops half way, notes over two days
  old, the served build having no list (and for that channel's days after), more than 900 lists.

"Stopped being served" is read from the site itself. Each hour a timer in each site's Worker compares `/build.json` with
the lists and notes when it first found each one not served (`clear-out/<channel>.json`). So a build whose deploy failed
does not count as a replacement, and a rollback puts the old build back in use.

Once a day the beta writes `clear-out/report.json`: what the rule would remove today, and what it would at 30 days for both
channels. No web request can start the timer or read the bucket's lists.

## Also here: the kernel's own files

A page left open across a deploy could ask for a pack bundle or a measured surface whose name the new site no longer has.
They are now kept under `builtin/` and served like the page's code (asked for by the thread that built SZ3).

## Checked

- `tests/ui/clear-out.test.ts`: the rule, rollbacks, failed deploys, lost and broken lists, and the upload order.
  `tests/ui/worker.test.ts`: the kernel's own files.
- `wrangler dev` with a local bucket: the timer writes its notes and the report; a page's fetch gets a kept file, and a file
  nobody kept is a 404 that is never stored. The test config sent `/kernel/*` to the Worker first, because wrangler 4.177
  answers every missing file itself as if it were a page being opened. The live site does not: files kept by SZ3 answer 200.
- `wrangler deploy --dry-run` for both sites. Never run against the live bucket.

## For the next person

- To switch deleting on: Alex's yes first. Then remove what `removable` returns (R2 takes 1,000 names a call), and each list
  only once its own files are gone or wanted by another. `clear-out.test.ts` holds that nothing deletes: change it then.
- Since SZ6 a kernel over 25 MiB is in the bucket and nowhere else: a wrong delete would stop the site, not only an old page.
- Lists are never removed, so at 30 deploys a day the report stops itself after about a month. Decide before then.
- A deleted file can still be answered from an edge or browser cache. Do not test a delete by asking for the file.
