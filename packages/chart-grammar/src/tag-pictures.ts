// The pictures tags name, ready to draw (TG16). A tag says which picture it carries, never holds it: `asset:<id>` is
// one of the campaign's own (kept once in its file, however many tags wear it) and `builtin:<id>` ships with the app.
import { BUILTIN_LOGOS, getAsset, type TagPicture } from "../../ui-contract/src/index.ts";
import { dataUri } from "./own-logos.ts";

/** The pictures named, leaving out any not held. `have`: those already to hand, never read again (a picture never changes under its name). */
export async function tagPictures(refs: readonly string[], have: Readonly<Record<string, TagPicture>> = {}): Promise<Record<string, TagPicture>> {
  const out: Record<string, TagPicture> = {};
  for (const ref of refs) {
    const [kind, id] = [ref.slice(0, ref.indexOf(":")), ref.slice(ref.indexOf(":") + 1)];
    if (have[ref]) out[ref] = have[ref];
    else if (kind === "builtin") {
      const b = BUILTIN_LOGOS.find((l) => l.id === id);
      if (b) out[ref] = { src: b.logo, ...(b.mono ? { mono: true } : {}) };
    } else if (kind === "asset") {
      const blob = (await getAsset(id).catch(() => null))?.blob;
      if (blob) out[ref] = { src: await dataUri(blob) };
    }
  }
  return out;
}
