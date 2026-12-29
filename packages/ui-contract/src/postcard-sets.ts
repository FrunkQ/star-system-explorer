// Postcard sets as pack data (PC6, SSE4-postcards-design.md sections 7 and 12A point 6): `sse.postcards/1` in a
// pack's `provides.other.postcard_sets`, a list of named sets of postcards. The base presentation pack carries the
// base set (served beside the shell, not on the stack, so no state hash changes); a universe pack carries its own,
// and the last set on the stack with pictures is that universe's default. A set's postcards travel as clips with their
// origin (or as addresses), so each draws live where it is opened, and each carries its stamp so a held screen can
// show it without drawing. A later pack's set with the same id replaces the earlier one. Presentation only.
//
// A set may be kept for whichever campaign holds the pack's own world (travelogues TL6: the History of spaceflight
// pack's "Missions"): its `here` names that system as the pack's flight logs name it, and its cards' dates count from
// the universe's present as the pack's do. Such a card's world is "here", and it is placed in a campaign by `placeSet`
// with the system the pack's logs are held in, exactly as the logs are; until then it is not reachable.
import type { PackDoc } from "./physics.ts";
import { checkPostcard, type Postcard } from "./postcard.ts";
import { ageYears } from "./clock.ts";
import { fromPresent } from "./present.ts";

export const POSTCARD_SET_SCHEMA = "sse.postcards/1";

export interface PostcardSet {
  id: string;
  title: string;
  /** The pack it came from. */
  pack: string;
  cards: Postcard[];
  /** Kept for the campaign that holds the pack's own world: that system as the pack names it (its flight logs' name). */
  here?: string;
  /** Its cards are one story in order, so each says how long after the last it is (Alex, 28 Dec 2026). */
  story?: true;
}

/** The least worth saying between two cards of a story, seconds: an hour. */
const LATER_FROM_S = 3600;

/**
 * How long after the last dated card before it each card of a story is, seconds, by its id: read from the cards' own
 * dates on the universe's one clock, never written by hand. None for a set that tells no story, for a card with no
 * date, and where less than an hour passed or the story steps back.
 */
export function laterThan(set: PostcardSet): Map<string, number> {
  const out = new Map<string, number>();
  if (!set.story) return out;
  let last: number | undefined;
  for (const c of set.cards) {
    const at = c.bookmark.at_s;
    if (at === undefined) continue;
    if (last !== undefined && at - last >= LATER_FROM_S) out.set(c.id, at - last);
    last = at;
  }
  return out;
}

/** Where a campaign holds a pack's own world: the system, and its star's birth second (a card's date is its age). */
export interface SetHere {
  system: string;
  birth_s: bigint;
}

/** Put a set kept for the pack's own world into the campaign that holds it: each "here" card's scope becomes the
 * system, a selection and the camera inside the pack's system move with it, and the card's date is its route's start (seconds from
 * the present) read as the star's age. Every other card, and every other set, is unchanged. */
export function placeSet(set: PostcardSet, at: SetHere): PostcardSet {
  const own = set.here;
  if (!own) return set;
  const move = (a: string | null) => (a === own ? at.system : a?.startsWith(`${own}/`) ? at.system + a.slice(own.length) : a);
  const cards = set.cards.map((c): Postcard => {
    const b = c.bookmark;
    if (c.world.how !== "here" || b.scope !== own) return c;
    const at_yr = ageYears(fromPresent(b.route?.from_s ?? 0), at.birth_s);
    const look = b.pose?.look && "at" in b.pose.look ? { look: { at: move(b.pose.look.at)! } } : {};
    const pose = b.pose ? { pose: { ...b.pose, about: move(b.pose.about)!, ...look } } : {};
    return { ...c, bookmark: { ...b, scope: at.system, selected: move(b.selected), at_yr, ...pose } };
  });
  return { ...set, cards };
}

/** A set kept as a file of its own beside a pack (the base set is): read as that pack carrying it. */
export function setPack(pack: string, set: unknown): PackDoc {
  return { id: pack, version: "0", provides: { other: { postcard_sets: [set] } } } as unknown as PackDoc;
}

/** The postcard sets on a stack of packs, in order, and what was wrong with any (one line each). */
export function postcardSetsOn(packs: readonly PackDoc[]): { sets: PostcardSet[]; problems: string[] } {
  const sets: PostcardSet[] = [];
  const problems: string[] = [];
  for (const p of packs) {
    const raw = (p.provides?.other as { postcard_sets?: unknown } | undefined)?.postcard_sets;
    if (raw === undefined) continue;
    if (!Array.isArray(raw)) {
      problems.push(`${p.id}: postcard_sets must be a list`);
      continue;
    }
    for (const s of raw) {
      const o = (s ?? {}) as { schema?: unknown; id?: unknown; title?: unknown; cards?: unknown; here?: unknown; story?: unknown };
      if (o.schema !== POSTCARD_SET_SCHEMA || typeof o.id !== "string" || !o.id || !Array.isArray(o.cards)) {
        problems.push(`${p.id}: a postcard set needs schema ${POSTCARD_SET_SCHEMA}, an id and a list of cards`);
        continue;
      }
      const cards: Postcard[] = [];
      for (const c of o.cards) {
        const r = checkPostcard(c);
        if (r.ok) cards.push(r.postcard);
        else problems.push(`${p.id}/${o.id}: ${r.why}`);
      }
      const set: PostcardSet = { id: o.id, title: typeof o.title === "string" && o.title.trim() ? o.title.trim() : o.id, pack: p.id, cards, ...(typeof o.here === "string" && o.here ? { here: o.here } : {}), ...(o.story === true ? { story: true as const } : {}) };
      const at = sets.findIndex((x) => x.id === set.id);
      if (at >= 0) sets.splice(at, 1);
      sets.push(set);
    }
  }
  return { sets, problems };
}
