// The campaign's tags, kept current for every screen (TG10): one read of the kernel's `tags_in` after the campaign, its
// record or its packs change, so the card, Find, the lit map and Your tags all say the same.
import { imageRefs, shownTags, type TagPicture, type TagsRead, type ViewSession } from "../../../ui-contract/src/index.ts";
import { tagPictures } from "../../../chart-grammar/src/tag-pictures.ts";

/** Writes come in runs (a paste, a pack stacked): read once they have stopped for this long, in milliseconds. */
const SETTLE_MS = 60;

/** Read now and after every change, until the returned function is called. A read overtaken by a newer one is dropped. */
export function followTags(session: ViewSession, put: (r: TagsRead | null) => void): () => void {
  let live = true;
  let n = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let images: Record<string, TagPicture> = {};
  const read = async () => {
    const mine = ++n;
    const r = await session.tagsIn?.();
    if (!r?.ok) return void (live && mine === n && put(null));
    // The pictures the tags name come with them (TG16), from the campaign's own and those that ship.
    images = await tagPictures(imageRefs(r.tags), images);
    if (live && mine === n) put(shownTags({ ...r.tags, images }));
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
