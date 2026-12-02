// A world's level-0 surface tiles and air, as the Body globe draws them, kept per system and body for the page's life
// (they take about a second to build). Shared by the Body view and the body card's pictures, so a world is built once.
import type { SurfaceTile, ViewContext } from "../../../ui-contract/src/index.ts";
import { campaignAt, seasonal, seasonKey } from "./ground-season.ts";
import { airFactsOf, airFromOptics, airRequest, readGroundOptics, readStains, readTrueFace, stainTiles, withGround, type AirFacts, type AirFlow, type FaceReader, type TrueTexture } from "../../../renderer/src/index.ts";

export type Surface = { tiles: SurfaceTile[]; regime?: string; refused: number; air: AirFacts | null; /** The world's outermost layer as the kernel names it ("solid", "cloud-deck"...), when it says. */ kind?: string };

// One picture per world, with the season it was read for (PQ15b, ground-season.ts).
const cache = new Map<string, { season: string; surface: Surface }>();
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

/** The surface already built for this body on this session's kernel, if any (no work): the last season read. */
export function surfaceKept(ctx: Pick<ViewContext, "session">, system: string, address: string): Surface | undefined {
  return cache.get(keyOf(ctx.session, system, address))?.surface;
}

/**
 * The surface of one body for the campaign's season now (`year_s`: the world's year, for its season's length; a
 * Julian year when not given): from the cache, else built once (concurrent asks share the build). A world kept for
 * another season is read again only if its ground has something seasonal on it. A string is the kernel's refusal.
 */
export async function loadSurface(ctx: ViewContext, system: string, address: string, year_s?: number): Promise<Surface | string> {
  const at = keyOf(ctx.session, system, address);
  const season = seasonKey(await campaignAt(ctx.session), year_s);
  const hit = cache.get(at);
  if (hit && (hit.season === season || !seasonal(hit.surface.tiles))) {
    hit.season = season;
    return hit.surface;
  }
  const key = `${at}|${season}`;
  const on = pending.get(key);
  if (on) return on;
  const p = (async (): Promise<Surface | string> => {
    const r = await ctx.session.surfaceTiles(system, address);
    if (!r.ok) return r.message;
    // The air the atmosphere pass draws: the kernel's surface pressure, temperature, gravity and gas mix.
    const rs = await ctx.session.resolvedSystem(system);
    const surf = rs.ok ? (rs.result.surfaces.find((x) => x.address === address) as Parameters<typeof airFactsOf>[1]) : undefined;
    const facts = rs.ok ? airFactsOf(rs.result.facts[address], surf) : null;
    // The optics themselves come from the kernel (light track, read_air_optics).
    const req = facts ? airRequest(address, facts) : null;
    if (facts && req) {
      const ao = await ctx.session.readAirOptics([req.air]);
      facts.optics = ao.ok && ao.airs[0] ? airFromOptics(ao.airs[0] as Parameters<typeof airFromOptics>[0], req) : null;
    }
    const kind = (r as { kind?: unknown }).kind;
    // Bare ground in its measured colour where the kernel weathers it (renderer ground-optics.ts, VP3 part 5), then
    // stained by what the kernel says coats it (TRUE4, stain-look.ts), as System True draws it.
    const record = (r as { record?: unknown }).record;
    const tiles = stainTiles(withGround(r.tiles, await readGroundOptics(ctx.session)), await readStains(ctx.session, record));
    const v: Surface = { tiles, regime: r.regime, refused: r.refused.length, air: facts, ...(typeof kind === "string" ? { kind } : {}) };
    // One season's picture per world: it replaces the one before (few, small pictures).
    cache.set(at, { season, surface: v });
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
const decks = new Map<string, Decks | null>();
const decksPending = new Map<string, Promise<Decks | null>>();

/** The decks already read for this body (undefined: not asked yet; null: not a giant, or none could be read). */
export function decksKept(system: string, address: string): Decks | null | undefined {
  return decks.get(`${system}|${address}`);
}

/** Whether a surface is a giant's cloud deck (the kernel's outermost layer), so its decks are worth reading. */
export const isDecks = (s: Surface | null | undefined): boolean => s?.kind === "cloud-deck";

/** A giant's decks, read once (concurrent asks share the read); null for a world with ground. */
export function loadDecks(ctx: ViewContext, system: string, address: string): Promise<Decks | null> {
  const key = `${system}|${address}`;
  if (decks.has(key)) return Promise.resolve(decks.get(key)!);
  const on = decksPending.get(key);
  if (on) return on;
  const p = (async () => {
    const look = await readTrueFace(ctx.session as unknown as FaceReader, system, address);
    const v = typeof look !== "string" && (look as { decks?: boolean }).decks === true ? { tex: look.tex, ...(look.flow ? { flow: look.flow } : {}) } : null;
    decks.set(key, v);
    return v;
  })()
    .catch(() => null)
    .finally(() => decksPending.delete(key));
  decksPending.set(key, p);
  return p;
}
