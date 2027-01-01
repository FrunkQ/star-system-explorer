// World pictures drawn in the background (Alex, 2 Dec 2026: "start at the 'most used' planets and render each in the
// background... We dont want the click to make image - it should be there... automagically"). Once a system is open
// and the page has been quiet a moment, its worlds' pictures (ground, then air: surface.ts `loadSurface`) are built one
// at a time, most used first, so a world chosen later already has its picture. The world chosen now is never waiting
// on this: the card builds it at once (BodyPicture.svelte), and every picture read queues behind clicks and edits
// (session.ts `#picture`). One world at a time, so a chosen world waits at most for the half-world read under way.
//
// "Most used" is this browser's own count of how often each world was chosen (kept in local storage, a convenience
// only: a private window starts from nothing). Worlds never chosen follow in a plain order that suits a first visit:
// planets before moons, then nearest the star first, a moon by its planet's place, then its own.
import { backgroundHeld, makePictureRoom, type SceneSubject, type ViewContext } from "../../../ui-contract/src/index.ts";
import { loadSurface, surfaceKept, airRead } from "./surface.ts";
import { yearOf } from "./ground-season.ts";
import { readTrueWorld, trueSurfaces } from "./true-store.ts";

/** Worlds whose True look was asked for here and could not be read: not asked again this page. */
const trueTried = new Set<string>();
const trueDone = (system: string, address: string) => trueSurfaces.has(`${system}|${address}`) || trueTried.has(`${system}|${address}`);

/** Local storage key for the counts of worlds chosen. */
export const USE_KEY = "sse4.world-use";
/** How many worlds' counts are kept: the least chosen go first past this. */
export const USE_KEEP = 200;

export type Uses = Readonly<Record<string, number>>;

const useKey = (system: string, address: string) => `${system}|${address}`;

/** The counts of worlds chosen in this browser (empty where storage is blocked). */
export function worldUses(store: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Uses {
  try {
    const v = JSON.parse(store?.getItem(USE_KEY) ?? "{}") as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Uses) : {};
  } catch {
    return {};
  }
}

/** Count one more choice of a world (a world kept chosen, not every pass of the pointer). */
export function noteWorldChosen(system: string, address: string, store: Pick<Storage, "getItem" | "setItem"> | undefined = globalThis.localStorage): void {
  try {
    const all: Record<string, number> = { ...worldUses(store) };
    const k = useKey(system, address);
    all[k] = (all[k] ?? 0) + 1;
    const keys = Object.keys(all);
    if (keys.length > USE_KEEP) for (const drop of keys.sort((a, b) => all[a]! - all[b]!).slice(0, keys.length - USE_KEEP)) delete all[drop];
    store?.setItem(USE_KEY, JSON.stringify(all));
  } catch {
    // Storage blocked or full: the order falls back to the plain one.
  }
}

/** The worlds whose pictures are worth building: bodies on an orbit that are not stars, belts or zones. */
export const pictureWorlds = (subjects: readonly SceneSubject[]): SceneSubject[] => subjects.filter((s) => s.orbit && s.kind !== "star" && s.kind !== "belt" && s.kind !== "zone");

/**
 * The order worlds' pictures are built in: the chosen world first, then most chosen, then planets before moons, then
 * nearest the star (a moon by its planet's distance, then its own). Stable for ties, so the same system always warms
 * in the same order.
 */
export function warmOrder(subjects: readonly SceneSubject[], system: string, selected: string | null, uses: Uses): SceneSubject[] {
  const by = new Map(subjects.map((s) => [s.address, s]));
  const worlds = pictureWorlds(subjects);
  const host = (s: SceneSubject) => (s.parent ? by.get(s.parent) : undefined);
  const isMoon = (s: SceneSubject) => {
    const h = host(s);
    return !!h && h.kind !== "star";
  };
  const placeOf = (s: SceneSubject): [number, number] => {
    const own = s.orbit?.a_au ?? Infinity;
    return isMoon(s) ? [host(s)?.orbit?.a_au ?? Infinity, own] : [own, 0];
  };
  const rank = worlds.map((s, i) => ({ s, i, chosen: s.address === selected ? 0 : 1, use: uses[useKey(system, s.address)] ?? 0, moon: isMoon(s) ? 1 : 0, place: placeOf(s) }));
  rank.sort((a, b) => a.chosen - b.chosen || b.use - a.use || a.moon - b.moon || a.place[0] - b.place[0] || a.place[1] - b.place[1] || a.i - b.i);
  return rank.map((r) => r.s);
}

/** What a world's ground holds with its colours laid on, as the card keeps it: the kernel's channels and 12 bytes a sample of colour. */
export const GROUND_BYTES = 17e6;
/** What a world's look holds once its ground is laid: 8 bytes a sample. */
export const LOOK_BYTES = 6 * 256 * 256 * 8;

/**
 * How many worlds a system warms ahead, by the device's memory (`navigator.deviceMemory`, GB, where the browser says):
 * so a phone warms a few and a desktop most of a system, as far as the page's picture budget has room (`warmWorlds`).
 */
export function warmCount(memory_gb: number | undefined): number {
  if (memory_gb === undefined || memory_gb <= 2) return 4;
  if (memory_gb <= 4) return 6;
  if (memory_gb <= 8) return 12;
  return 24;
}

export interface WarmHooks {
  /** Stop between worlds: the system, the seat or the stage changed. */
  stopped: () => boolean;
  /** May a world nobody is looking at be read now (quiet page, device not held back: finer-tiles.ts `mayReadAhead`). */
  mayRead: () => boolean;
  /** Wait a moment before asking `mayRead` again (a timer in the page, at once in tests). */
  pause: (ms: number) => Promise<void>;
  /** The chosen world now, read each step so a new choice goes first. */
  selected: () => string | null;
  /** How many worlds to warm (`warmCount`). */
  count: number;
  /** Called after each world is built (tests, the readout). */
  built?: (address: string) => void;
  /** Called as a world's drawing starts, and with null when the builder stops (the page marks it for tests). */
  building?: (address: string | null) => void;
}

/**
 * Build a system's world pictures in the background, one world at a time, in `warmOrder`, until `count` are kept or
 * the hooks say stop. A world already kept (with its air) is skipped; a refusal is not retried this visit.
 */
export async function warmWorlds(ctx: Pick<ViewContext, "session">, system: string, subjects: readonly SceneSubject[], hooks: WarmHooks): Promise<number> {
  const tried = new Set<string>();
  let built = 0;
  for (;;) {
    if (hooks.stopped()) return built;
    // A live view in front (Land, flying down or standing): nothing is built, not even the chosen world, whose card is
    // not on screen, until it lets go (settle.ts `holdBackground`).
    if (backgroundHeld()) {
      await hooks.pause(500);
      continue;
    }
    const order = warmOrder(subjects, system, hooks.selected(), worldUses()).slice(0, hooks.count);
    const next = order.find((s) => !tried.has(s.address) && !(surfaceKept(ctx, system, s.address) && airRead(ctx, system, s.address) && trueDone(system, s.address)));
    if (!next) return built;
    // The chosen world is the card's to build at once; the rest wait for a quiet page.
    if (next.address !== hooks.selected() && !hooks.mayRead()) {
      await hooks.pause(500);
      continue;
    }
    tried.add(next.address);
    hooks.building?.(next.address);
    // MEM1: its ground is made ready for the card while the page's picture budget has room for it and for the looks
    // still to come; past that only its look is read, which is what every view draws, so nothing made ahead pushes out
    // a world made before it.
    const left = order.filter((s) => !trueDone(system, s.address)).length;
    const room = next.address === hooks.selected() || makePictureRoom(2 * GROUND_BYTES + left * LOOK_BYTES);
    const v = room ? await loadSurface(ctx as ViewContext, system, next.address, yearOf(subjects, next.address)).catch((e: unknown) => String(e)) : null;
    // Then its True look into the one store (true-store.ts), so the card's globe, its map, Sizes and the system view
    // all find it drawn: its ground is in hand by now, so this reads its air, shape and seas on top.
    // OB1: a world that has come into view since goes first: Mercury's and Venus's looks, begun while the page was quiet,
    // held up Earth's clouds for seconds after a press went beside a craft over it.
    while (next.address !== hooks.selected() && !hooks.stopped() && !hooks.mayRead()) await hooks.pause(100);
    if (hooks.stopped()) return built;
    if (typeof v !== "string") await readTrueWorld(ctx, system, next.address, next.label, { year_s: yearOf(subjects, next.address) }).catch(() => void trueTried.add(`${system}|${next.address}`));
    hooks.building?.(null);
    if (typeof v !== "string") (built++, hooks.built?.(next.address));
  }
}
