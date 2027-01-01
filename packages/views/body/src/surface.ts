// A world's level-0 surface tiles and air, as the Body globe draws them, kept per system and body for the page's life
// (they take about a second to build). Shared by the Body view and the body card's pictures, so a world is built once.
import { groundHeldBy, trimGround, type SurfaceTile, type ViewContext } from "../../../ui-contract/src/index.ts";
import { campaignAt, seasonal, seasonKey } from "./ground-season.ts";
import { onTrue, readTrueWorld, trueAirs, trueSurfaces } from "./true-store.ts";
import { airFactsOf, airFromOptics, airRequest, grown, groundRowsOf, liquidOf, readGroundOptics, withLiquid, readStains, stainTiles, withGasAbsorb, withGround, type AirFacts, type AirFlow, type TrueTexture } from "../../../renderer/src/index.ts";

export type Surface = { tiles: SurfaceTile[]; regime?: string; refused: number; air: AirFacts | null; /** The world's outermost layer as the kernel names it ("solid", "cloud-deck"...), when it says. */ kind?: string; /** Why the sea on its record is not a liquid one, in words, when it is not. */ sea_gone?: string; /** How long tides would take to lock it, seconds, where a day set by hand is kept instead. */ held_from_lock_s?: number };

// One picture per world, with the season it was read for (PQ15b, ground-season.ts) and the kernel's key of what it is
// drawn from (KR2c, `pictureKey`): a new key is a new picture (an edit to this world), an edit elsewhere keeps it.
const cache = new Map<string, Kept>();
/**
 * How many worlds' pictures are kept (with air, and ground alone, each): the least recently shown dropped first (Alex,
 * 1 Dec: "oldest visited world gets dumped"). Before 2 Dec 2026 nothing was ever dropped. The shell sets it from the
 * background pictures' count for the device (warm-worlds.ts `warmCount`) with room for a few worlds visited besides.
 */
let surfaceKeep = 16;
/** Kept however tight the page's picture budget is: the world shown and the one before it. */
const SURFACE_LEAST = 2;
export function keepSurfaces(worlds: number): void {
  surfaceKeep = Math.max(4, Math.floor(worlds));
  trim(cache);
  trim(groundKept);
}
/** Most recently shown last: a hit moves the world to the end, and the front is dropped past `surfaceKeep`. */
function touch<V>(m: Map<string, V>, key: string, v: V): void {
  m.delete(key);
  m.set(key, v);
  trim(m);
  // MEM1: and within the page's one budget for pictures, whatever the count allows.
  trimGround();
}
function trim<V>(m: Map<string, V>): void {
  while (m.size > surfaceKeep) m.delete(m.keys().next().value!);
}
const pending = new Map<string, Promise<Surface | string>>();
// Kept per kernel as well: a postcard's visit (shell postcards/visiting.ts) reads the same addresses on a kernel of its own.
const kernels = new WeakMap<object, number>();
let kernelCount = 0;
// Keyed by the session's universe record, one frozen object per kernel's session however views are handed it.
const keyOf = (session: Pick<ViewContext["session"], "universe">, system: string, address: string) => {
  const u = session.universe ?? kernels;
  let n = kernels.get(u);
  if (n === undefined) kernels.set(u, (n = ++kernelCount));
  return `${n}|${system}|${address}`;
};

/** The surface already built for this body on this session's kernel, if any (no work): with its air once read, else its ground alone; the last season read. */
export function surfaceKept(ctx: Pick<ViewContext, "session">, system: string, address: string): Surface | undefined {
  const key = keyOf(ctx.session, system, address);
  return (cache.get(key) ?? groundKept.get(key))?.surface;
}

/** True once this body's air has been read (its kept surface is final for its season); false while only its ground is in hand. */
export function airRead(ctx: Pick<ViewContext, "session">, system: string, address: string): boolean {
  return cache.has(keyOf(ctx.session, system, address));
}

// One picture per world, with the season it was read for (PQ15b, ground-season.ts): a newer season replaces it.
type Kept = { season: string; picture: string | undefined; surface: Surface };
const groundKept = new Map<string, Kept>();
const groundPending = new Map<string, Promise<Surface | string>>();
groundHeldBy({
  *tiles() {
    for (const m of [cache, groundKept]) for (const k of m.values()) yield* k.surface.tiles;
  },
  give: () => {
    if (cache.size + groundKept.size <= SURFACE_LEAST) return false;
    const m = groundKept.size > 1 || !cache.size ? groundKept : cache;
    return m.delete(m.keys().next().value!);
  },
});
/** A kept picture still good: drawn from the same world (its picture key), and for this season or a world with nothing seasonal on its ground. */
const fresh = (k: Kept | undefined, season: string, picture: string | undefined, m?: Map<string, Kept>, key?: string): Surface | undefined => {
  if (!k || k.picture !== picture || (k.season !== season && seasonal(k.surface.tiles))) return undefined;
  k.season = season;
  if (m && key !== undefined) touch(m, key, k);
  return k.surface;
};

/**
 * A body's ground alone for the campaign's season now (`air` null; `year_s` the world's year, for its season's
 * length, a Julian year when undefined): the globe draws from this at once, and its air is laid on when
 * `loadSurface` has read it. Every caller passes the world's year (`yearOf`), never leaves it out: the season key
 * hangs on it, and a caller that left it out (the background builder did) read a seasonal world's ground a second
 * time under another key, so the Body globe was handed identical tiles anew when the air landed and the phone
 * prepared the whole world again (the render check's badge press waited past 30 s). On the walk test's Body screen the air's optics queued behind 57 other kernel reads,
 * so a globe that waited for its air waited 8 s (CI: past 30 s) with its own tiles in hand.
 */
export async function loadGround(ctx: ViewContext, system: string, address: string, year_s: number | undefined): Promise<Surface | string> {
  const at = keyOf(ctx.session, system, address);
  const season = seasonKey(await campaignAt(ctx.session), year_s);
  const picture = await ctx.session.pictureKey?.(system, address);
  const hit = fresh(cache.get(at), season, picture, cache, at) ?? fresh(groundKept.get(at), season, picture, groundKept, at);
  if (hit) return hit;
  const key = `${at}|${season}|${picture ?? ""}`;
  const on = groundPending.get(key);
  if (on) return on;
  const p = (async (): Promise<Surface | string> => {
    const r = await ctx.session.surfaceTiles(system, address, undefined, season);
    if (!r.ok) return r.message;
    const kind = (r as { kind?: unknown }).kind;
    // Bare ground in its measured colour where the kernel weathers it (renderer ground-optics.ts, VP3 part 5), then
    // stained by what the kernel says coats it (TRUE4, stain-look.ts), as System True draws it.
    const record = (r as { record?: unknown }).record;
    const { sea_gone: gone, held_from_lock_s: held } = (record ?? {}) as { sea_gone?: unknown; held_from_lock_s?: unknown };
    // What grows on it laid over that (VG3, living-look.ts).
    // A sea coloured by its own liquid's optics from the kernel (renderer liquid-optics.ts); clear where the sheet has none.
    const tiles = await grown(ctx.session, system, address, withLiquid(stainTiles(withGround(r.tiles, await readGroundOptics(ctx.session, groundRowsOf(record, address))), await readStains(ctx.session, record)), liquidOf(record, address)));
    const v: Surface = { tiles, regime: r.regime, refused: r.refused.length, air: null, ...(typeof kind === "string" ? { kind } : {}), ...(typeof gone === "string" ? { sea_gone: gone } : {}), ...(typeof held === "number" ? { held_from_lock_s: held } : {}) };
    touch(groundKept, at, { season, picture, surface: v });
    return v;
  })().finally(() => groundPending.delete(key));
  groundPending.set(key, p);
  return p;
}

/**
 * The surface of one body with its air for the campaign's season now: from the cache, else built once on its ground
 * (concurrent asks share the build). A world kept for another season is read again only if its ground has something
 * seasonal on it. A string is the kernel's refusal. `year_s` as for `loadGround`.
 */
export async function loadSurface(ctx: ViewContext, system: string, address: string, year_s: number | undefined): Promise<Surface | string> {
  const at = keyOf(ctx.session, system, address);
  const season = seasonKey(await campaignAt(ctx.session), year_s);
  const picture = await ctx.session.pictureKey?.(system, address);
  const hit = fresh(cache.get(at), season, picture, cache, at);
  if (hit) return hit;
  const key = `${at}|${season}|${picture ?? ""}`;
  const on = pending.get(key);
  if (on) return on;
  const p = (async (): Promise<Surface | string> => {
    const ground = await loadGround(ctx, system, address, year_s);
    if (typeof ground === "string") return ground;
    // The air the atmosphere pass draws: the kernel's surface pressure, temperature, gravity and gas mix.
    const rs = await ctx.session.resolvedSystem(system);
    const surf = rs.ok ? (rs.result.surfaces.find((x) => x.address === address) as Parameters<typeof airFactsOf>[1]) : undefined;
    const facts = rs.ok ? airFactsOf(rs.result.facts[address], surf) : null;
    // The optics themselves come from the kernel (light track, read_air_optics).
    const req = facts ? airRequest(address, facts) : null;
    if (facts && req) {
      const ao = await ctx.session.readAirOptics([req.air]);
      // LT3: with its gases' absorption (methane's red bands on the ice giants), for the rim's long paths.
      facts.optics = ao.ok && ao.airs[0] ? await withGasAbsorb(ctx.session, address, facts, airFromOptics(ao.airs[0] as Parameters<typeof airFromOptics>[0], req)) : null;
    }
    const v: Surface = { ...ground, air: facts };
    touch(cache, at, { season, picture, surface: v });
    groundKept.delete(at);
    return v;
  })().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

// A giant's True face (VP3 part 3): the same face the system chart wears (renderer true-air.ts `readTrueFace`), kept
// beside the surface so the Body globe and the card show its cloud decks, not the grey stand-in its tiles give. Only a
// world the face reader marks as decks (`decks: true`, its outermost layer a cloud deck) gets one; any other world
// keeps its tiles' own colours and relief.
export type Decks = { tex: TrueTexture; flow?: AirFlow };
/** Whether a surface is a giant's cloud deck (the kernel's outermost layer), so its decks are worth reading. */
export const isDecks = (s: Surface | null | undefined): boolean => s?.kind === "cloud-deck";

/**
 * A giant's decks as the one True store holds them (true-store.ts), told to `fn` now and each time a better face takes
 * their place there (its coloured decks first, then its storms and stirring); returns the way to stop. The store reads
 * the world if no view has yet. Before 9 Dec 2026 the Body screen and the card read a giant's face a second time for
 * themselves (`loadDecks`), the whole read over again behind the store's, so their globes stayed on the grey deck
 * tiles for tens of seconds after the system chart already had the colours.
 */
export function followDecks(ctx: Pick<ViewContext, "session">, system: string, address: string, label: string, fn: (d: Decks | null) => void): () => void {
  const key = `${system}|${address}`;
  const tell = () => {
    const t = trueSurfaces.get(key);
    const flow = trueAirs.get(key)?.flow;
    fn(t && typeof t !== "string" ? { tex: t, ...(flow ? { flow } : {}) } : null);
  };
  const stop = onTrue(key, tell);
  tell();
  void readTrueWorld(ctx, system, address, label);
  return stop;
}
