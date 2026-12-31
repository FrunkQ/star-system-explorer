// The campaign's tags, kept current for every screen (TG10): one read of the kernel's `tags_in` after the campaign, its
// record or its packs change, so the card, Find, the lit map and Your tags all say the same.
import type { TagsRead, ViewSession } from "../../../ui-contract/src/index.ts";

/** Writes come in runs (a paste, a pack stacked): read once they have stopped for this long, in milliseconds. */
const SETTLE_MS = 60;

/** Read now and after every change, until the returned function is called. A read overtaken by a newer one is dropped. */
export function followTags(session: ViewSession, put: (r: TagsRead | null) => void): () => void {
  let live = true;
  let n = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const read = async () => {
    const mine = ++n;
    const r = await session.tagsIn?.();
    if (live && mine === n) put(r?.ok ? r.tags : null);
  };
  const stop = session.watch?.(() => {
    clearTimeout(timer);
    timer = setTimeout(() => void read(), SETTLE_MS);
  });
  void read();
  return () => {
    live = false;
    clearTimeout(timer);
    stop?.();
  };
}
