// The postcard sets this page can show (PC6): the base set (packs/base-presentation/postcards.json, served beside
// the shell by scripts/build-shell.sh, not on the stack) and then any the stack's packs carry. Read once per stack; the wall shows
// them and held screens take their grounds from them. A set kept for a pack's own world (the History of spaceflight
// pack's "Missions", TL6) is placed in the system that pack's flight logs are held in (`setsHere`), and a pack opened
// from a `?spaceflight=` folder, which is not on the stack, adds its sets too.
import { placeSet, postcardSetsOn, setPack, type PackDoc, type PostcardSet, type SetHere } from "../../../ui-contract/src/index.ts";

export const postcardSets = $state<{ list: PostcardSet[]; problems: string[] }>({ list: [], problems: [] });

let presentation: Promise<PackDoc | null> | null = null;
const here = () => document.baseURI.replace(/[^/#?]*([#?].*)?$/, "");
let readFor = "";
let lastStack: readonly PackDoc[] = [];
let place: { here: SetHere; extra: PackDoc | null } | null = null;

/** Where the pack holding the flight logs is held now (the system and its star's birth), with that pack's document
 * when it is opened from a folder rather than the stack; null when the view is elsewhere. Reads the sets again if it
 * changed. */
export function setsHere(here: SetHere | null, extra: PackDoc | null = null): void {
  const next = here ? { here, extra } : null;
  const same = (place?.here.system ?? "") === (next?.here.system ?? "") && place?.here.birth_s === next?.here.birth_s && (place?.extra ?? null) === (next?.extra ?? null);
  if (same) return;
  place = next;
  void loadSets(lastStack);
}

/** Read the sets on this stack (again only when the stack, or where its own world is held, changes). */
export async function loadSets(stack: readonly PackDoc[]): Promise<void> {
  lastStack = stack;
  const at = place;
  const key = [...stack.map((p) => `${p.id}@${p.version}`), at ? `${at.here.system}@${at.here.birth_s}` : "", at?.extra ? `${at.extra.id}@${at.extra.version}` : ""].join("|");
  if (key === readFor) return;
  readFor = key;
  // The base set is a file of its own beside the base presentation pack.
  presentation ??= fetch(here() + "packs/base-postcards.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((s) => (s ? setPack("sse.base-presentation", s) : null))
    .catch(() => null);
  const pres = await presentation;
  const extra = at?.extra && !stack.some((p) => p.id === at.extra!.id) ? [at.extra] : [];
  const r = postcardSetsOn([...(pres ? [pres] : []), ...stack, ...extra]);
  if (readFor !== key) return;
  postcardSets.list = at ? r.sets.map((x) => placeSet(x, at.here)) : r.sets;
  postcardSets.problems = r.problems;
}
