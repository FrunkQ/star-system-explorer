// The campaign's tags, kept current for every screen (TG10): one read of the kernel's `tags_in` after the campaign, its
// record or its packs change, so the card, Find, the lit map and Your tags all say the same.
import { imageRefs, shownTags, type TagPicture, type TagsRead, type ViewSession } from "../../../ui-contract/src/index.ts";
import { tagPictures } from "../../../chart-grammar/src/tag-pictures.ts";

/** Writes come in runs (a paste, a pack stacked): read once they have stopped for this long, in milliseconds. */
const SETTLE_MS = 60;
/** What the worlds hold is counted after a longer quiet: it is the slower read, and only its tags wait for it. */
const COUNT_MS = 600;

/** Read now and after every change, until the returned function is called. A read overtaken by a newer one is dropped.
 *  The resource tags are put on by a flow that starts when a system's worlds are counted, so the `system` in view is counted too. */
export function followTags(session: ViewSession, put: (r: TagsRead | null) => void, system?: string): () => void {
  let live = true;
  let n = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let counting: ReturnType<typeof setTimeout> | undefined;
  let counted = "";
  let images: Record<string, TagPicture> = {};
  const read = async () => {
    const mine = ++n;
    const r = await session.tagsIn?.();
    if (!r?.ok) return void (live && mine === n && put(null));
    // The pictures the tags name come with them (TG16), from the campaign's own and those that ship.
    images = await tagPictures(imageRefs(r.tags), images);
    if (live && mine === n) put(shownTags({ ...r.tags, images }));
  };
  const count = async () => {
    const r = system ? await session.inventory?.(system) : undefined;
    if (!live || !r?.ok) return;
    const now = JSON.stringify(r.worlds.map((w) => [w.body, w.labels]));
    if (now !== counted) await read();
    counted = now;
  };
  const countSoon = () => {
    clearTimeout(counting);
    counting = setTimeout(() => void count(), COUNT_MS);
  };
  const stop = session.watch?.(() => {
    countSoon();
    clearTimeout(timer);
    timer = setTimeout(() => void read(), SETTLE_MS);
  });
  void read();
  countSoon();
  return () => {
    live = false;
    clearTimeout(counting);
    clearTimeout(timer);
    stop?.();
  };
}
