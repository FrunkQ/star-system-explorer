// One store of every world's True look for the page (world pictures, "one picture, drawn once"): the face, its clouds
// and air, and its shape, each read once from the kernel (renderer true-air.ts `readTrueFace`) and kept by
// system and world. The system chart's True and the body card's globe both draw from it, so the card shows the very
// faces the main view wears, finer ground and all, and a world either reads is never read again by the other. Before
// this the card built its own picture from the level-0 tiles with a renderer of its own (Alex, 2 Dec: Callisto's card
// globe "should be identical" to the main view).
import { eruptionsHold, readRoughAir, readRoughFace, readSeaGlint, readTrueFace, readTrueShape, withFinerSteps, laidBytes, type AnyTile, type Composite, type LaidTile, type AirFlow, type AirShape, type CloudDecks, type EruptionFacts, type FaceReader, type GlintReader, type SeaGlint, type ShapeReader, type TrueShape, type TrueTexture } from "../../../renderer/src/index.ts";
import { countPictures, inSlices, PICTURE_DRAWN, reachStart, type SurfaceTile, type ViewContext, constant } from "../../../ui-contract/src/index.ts";
import { dropFiner, finerTiles } from "./finer-tiles.ts";
import { campaignAt, seasonKey } from "./ground-season.ts";

/** What reading a world's look needs: the kernel, and the workspace where the campaign's own chains put what they gave. */
type StoreContext = Pick<ViewContext, "session"> & Partial<Pick<ViewContext, "workspace">>;

/** Its clouds alone, its ground under them, and its air (VP-A3, VP-A4), its spin's flattening, its seas' glint and a giant's winds. */
export type TrueAir = {
  /** A giant's face: the kernel's date it is for, seconds (JB7). */
  faceAt_s?: number;
  /** A world's ground under clouds: the kernel's date its weather is for, seconds (Y5s). */
  skyAt_s?: number; quick?: boolean; flow?: AirFlow; ground?: TrueTexture; clouds?: TrueTexture; cloudsNext?: CloudDecks | null; air?: AirShape; flatten?: number; stretch?: [number, number, number]; sea?: SeaGlint };

const watchers = new Map<string, Set<() => void>>();
const note = (key: string) => {
  for (const f of watchers.get(key) ?? []) f();
};
/** Tell whoever watches `system|world` that its look has changed (a date's look: true-then.ts). */
export const noteTrue = note;
/** A Map that tells its watchers when an entry changes, so a second view drawing the same world follows it. */
class Watched<V> extends Map<string, V> {
  override set(key: string, value: V): this {
    const was = super.get(key);
    super.set(key, value);
    if (was !== value) note(key);
    return this;
  }
  override delete(key: string): boolean {
    const had = super.delete(key);
    if (had) note(key);
    return had;
  }
}

/** Faces read for True, by `system|world` (a string: why the world has none to show). */
export const trueSurfaces = new Watched<TrueTexture | string>();
/** VE1: its volcanoes at work, at the date last read for (`readEruptions`). */
export const trueEruptions = new Watched<EruptionFacts>();
/** What a world's True face could not show as it is (renderer true-air.ts). */
export const trueSaid = new Watched<string[]>();
/** Its clouds, ground under them, air and shape. */
export const trueAirs = new Watched<TrueAir>();
/**
 * A world's quick first face, from its coarse level-0 ground (`readRoughWorld`): drawn while the full face is read,
 * never in its place once it has come. Only a view's picture reads it; postcards and reference shots wait for the face.
 */
export const trueRough = new Watched<TrueTexture>();
/** OB1: the air of a world's quick first face, its gas alone: worn with `trueRough` and, like it, never in the full look's place. */
export const trueRoughAirs = new Watched<TrueAir>();
const roughAirReading = new Map<string, Promise<TrueAir | null>>();
/** The air to wear with a world's quick first face, once read (`readRoughWorld` asks for it); null for none. */
export const roughAir = (key: string): Promise<TrueAir | null> => roughAirReading.get(key) ?? Promise.resolve(null);

const FACE_RUNNING_S = 2 * constant("day");
const FACE_REST_S = constant("day") / 4;
/**
 * Whether a kept look is for too different a date to be worn at `at_s` (the kernel's date in view). A giant's face is one
 * date's stirred picture: read again a couple of days on while the clock runs, and a quarter of a day once it rests (or
 * after a quick read). Clouds over a ground are one day's weather: kept while the clock runs, read again once it rests.
 * Kept for a whole month of the world's year, they were whatever day another card had first asked for (1 Jan 2027).
 */
export function faceStale(a: Pick<TrueAir, "faceAt_s" | "skyAt_s" | "quick"> | undefined, at_s: number, running: boolean): boolean {
  if (a?.faceAt_s !== undefined) {
    const off = Math.abs(at_s - a.faceAt_s);
    return running ? off >= FACE_RUNNING_S : off >= FACE_REST_S || !!a.quick;
  }
  return !running && a?.skyAt_s !== undefined && Math.abs(at_s - a.skyAt_s) >= FACE_REST_S;
}

/** Call `f` whenever `system|world`'s look changes; returns the way to stop. */
export function onTrue(key: string, f: () => void): () => void {
  let s = watchers.get(key);
  if (!s) watchers.set(key, (s = new Set()));
  s.add(f);
  return () => {
    s!.delete(f);
    if (!s!.size) watchers.delete(key);
  };
}

/** Face pictures with finer tiles laid over them, by the ones they were laid over: the last laying of each. */
const laidOver = new WeakMap<Composite, { fine: string; out: Promise<TrueTexture> }>();
/**
 * `now`'s picture with finer tiles over it. A world's face and the ground under its clouds are often the same faces:
 * they are laid once and shared (MEM1; each was laid for itself, and held twice).
 */
async function finer<T extends TrueTexture>(now: T, fine: readonly AnyTile[]): Promise<T> {
  if (!now.faces) return now;
  const key = fine.map((t) => `${t.key.face}/${t.key.level}/${t.key.x}/${t.key.y}:${t.hash}`).join("|");
  let on = laidOver.get(now.faces);
  if (on?.fine !== key) laidOver.set(now.faces, (on = { fine: key, out: inSlices(withFinerSteps(now, fine)) }));
  const { faces } = await on.out;
  return faces === now.faces ? now : { ...now, faces: faces! };
}

// What the worlds' looks hold, counted in the page's one picture budget. Never dropped here: they are what is drawn.
countPictures("true", () => {
  const seen = new Set<Composite>();
  let n = 0;
  const add = (t?: TrueTexture | string) => {
    if (!t || typeof t === "string") return;
    n += t.data.byteLength;
    if (t.faces && !seen.has(t.faces)) (seen.add(t.faces), (n += laidBytes(t.faces.tiles)));
  };
  for (const t of trueSurfaces.values()) add(t);
  for (const t of trueRough.values()) add(t);
  for (const a of trueAirs.values()) (add(a.ground), add(a.clouds));
  return n;
});

/** The tiles a world's look is laid from now, as it holds them; none for a look with no ground of its own. */
export function laidTiles(key: string): readonly LaidTile[] {
  const t = trueSurfaces.get(key);
  return (trueAirs.get(key)?.ground?.faces ?? (t && typeof t !== "string" ? t.faces : undefined))?.tiles ?? [];
}

/**
 * Lays finer tiles (VP3 part 2) over a world's face and over the ground under its clouds, between the page's frames
 * (OB8). Either is laid again if the world's look has changed meanwhile; the new ones are given back, null for one that
 * is as it was.
 */
export async function layFiner(key: string, fine: readonly AnyTile[]): Promise<{ face: TrueTexture | null; air: TrueAir | null }> {
  const out: { face: TrueTexture | null; air: TrueAir | null } = { face: null, air: null };
  if (!fine.length) return out;
  for (;;) {
    const now = trueSurfaces.get(key);
    if (!now || typeof now === "string") break;
    const t = await finer(now, fine);
    if (trueSurfaces.get(key) !== now) continue;
    if (t !== now) trueSurfaces.set(key, (out.face = t));
    break;
  }
  for (;;) {
    const now = trueAirs.get(key)?.ground;
    if (!now?.faces) break;
    const ground = await finer(now, fine);
    // Its clouds may have moved on while it was laid: only the ground is put in.
    const a = trueAirs.get(key);
    if (a?.ground !== now) continue;
    if (ground !== now) trueAirs.set(key, (out.air = { ...a, ground }));
    break;
  }
  return out;
}

const reading = new Map<string, { picture: string | undefined; read: Promise<void> }>();
/** The kernel's picture key each kept look was read under (KR2c). */
const truePictures = new Map<string, string | undefined>();
/** The picture key each world's latest read was asked under. */
const wanted = new Map<string, string | undefined>();
/** Each world's latest read, counted: a stirred picture is taken only from the latest. */
const readGen = new Map<string, number>();
/** What a reader of one world's look may want to know on the way (the system chart's season and stirred-still hooks). */
export interface TrueReadHooks {
  /** Each surface tile answer as it arrives. */
  tiles?: (r: { tiles: SurfaceTile[] }) => void;
  /** A giant's stirred still, when its GPU has built it (WS5), after it has taken the unstirred face's place. */
  stirred?: (was: TrueTexture, still: TrueTexture) => void;
  /** Only the quick stirred picture is wanted (JB7: the clock is running, and a fresh face comes in a moment). */
  quick?: boolean;
  /** The kernel's date to read the face for, seconds (JB7: the picture clock's); absent, the campaign's now. */
  at_s?: number;
  /**
   * The world's year, s (`yearOf`): its ground is asked under the same season as the body card's (surface.ts
   * `loadGround`), so the session hands both the one read. Without it the two asked under different keys and the
   * world's ground crossed from the kernel twice, the second behind the background reads (Alex, 9 Dec).
   */
  year_s?: number;
  /** The world's ground alone, as soon as it is laid, before its clouds and air: a view may show it meanwhile. */
  ground?: (ground: TrueTexture) => void;
  /** Today's clouds over the world's quick coarse face, as soon as they are read (OB2): the face and its air. */
  sky?: (tex: TrueTexture, air: TrueAir) => void;
}

/**
 * Every giant's stirred picture as it takes the face's place in the store, whoever read the world (the side globe or
 * the background warm-up often reads it before the system chart asks, and then the chart's own hooks are never
 * called): a view that copied the face out listens here to take the new one.
 */
/**
 * Whether the picture clock is running (the system chart notes it): every read of a giant then makes only its quick
 * stirred picture, whoever asks, so traced stills for dates already passed never queue on the GPU (JB7).
 */
let clockRunning = false;
export function noteClockRunning(running: boolean): void {
  clockRunning = running;
}

const stirredListeners = new Set<(key: string, was: TrueTexture, still: TrueTexture) => void>();
export function onStirred(fn: (key: string, was: TrueTexture, still: TrueTexture) => void): () => void {
  stirredListeners.add(fn);
  return () => void stirredListeners.delete(fn);
}

/** How a world's shape is drawn: a locked moon's three axes, or how much its spin flattens it; round when it is not known. */
const drawnShape = (shape: TrueShape | string): Pick<TrueAir, "flatten" | "stretch"> => (typeof shape === "string" ? {} : shape.stretch ? { stretch: shape.stretch } : { flatten: shape.f });

const roughReading = new Map<string, Promise<void>>();
/** Worlds whose coarse ground came back empty or refused: their quick face is not asked for again. */
const roughNone = new Set<string>();
/**
 * A world's quick first face into `trueRough`, once, unless its face is already in the store (Alex: always a picture,
 * a "fast crap one" first is fine). Mars's coarse ground comes in about 1.2 s natively where the full face's ground
 * takes 2.7 s and its air more; a giant has none (its face is its cloud decks). Concurrent asks share the read.
 */
export async function readRoughWorld(ctx: StoreContext, system: string, address: string): Promise<void> {
  const key = `${system}|${address}`;
  const face = trueSurfaces.get(key);
  if (face || trueRough.has(key) || roughNone.has(key) || !ctx.session.coarseGround) return;
  const on = roughReading.get(key);
  if (on) return on;
  // Its air is asked for beside its ground, not after it: the kernel answers it before anything the full face asks for.
  if (!roughAirReading.has(key))
    roughAirReading.set(
      key,
      // OB3: its shape too. Drawn round first, a world moved under its clouds when its flattening came with the full look.
      Promise.all([readRoughAir(ctx.session as unknown as FaceReader, system, address), readTrueShape(ctx.session as unknown as ShapeReader, system, address).catch(() => "")])
        .then(([air, shape]) => {
          const a: TrueAir = { ...(air ? { air } : {}), ...drawnShape(shape) };
          if (Object.keys(a).length) trueRoughAirs.set(key, a);
          return trueRoughAirs.get(key) ?? null;
        })
        .catch(() => null),
    );
  const p = (async () => {
    const r = await ctx.session.coarseGround!(system, address);
    // None to show: not asked again this page (the full read says why).
    if (!r.ok || !r.tiles.length) return void roughNone.add(key);
    const f = trueSurfaces.get(key);
    if (f && typeof f !== "string") return;
    const tex = await readRoughFace(ctx.session as unknown as FaceReader, r.tiles, r.record ?? null, address, r.kind);
    const now = trueSurfaces.get(key);
    if (tex && !(now && typeof now !== "string")) trueRough.set(key, tex);
  })().catch(() => {}).finally(() => roughReading.delete(key));
  roughReading.set(key, p);
  return p;
}

/**
 * Read one world's True look into the store, once: its face (ground, clouds and air, or a giant's decks),
 * shape and seas' glint, with any finer ground already read laid over it. Concurrent asks share the read; a world
 * already in the store is not read again.
 */
export async function readTrueWorld(ctx: StoreContext, system: string, address: string, label: string, hooks: TrueReadHooks = {}): Promise<void> {
  const key = `${system}|${address}`;
  // KR2c: kept while the kernel's key of what the world is drawn from holds. An edit to this world gives a new key and
  // a new read (its old face shown until the new one lands, its finer ground dropped: it was the old world's); an edit
  // elsewhere keeps it. Before, a world's True look was kept for the page whatever changed (the duplicated-systems
  // review's stale picture).
  const picture = await ctx.session.pictureKey?.(system, address);
  if (trueSurfaces.has(key)) {
    if (truePictures.get(key) === picture) return;
    dropFiner(key);
  }
  const on = reading.get(key);
  if (on && on.picture === picture) return on.read;
  wanted.set(key, picture);
  const p = (async () => {
    // Ground, then today's clouds and haze; a giant is its cloud decks (renderer true-air.ts).
    const k = ctx.session as unknown as FaceReader;
    const season = seasonKey(await campaignAt(ctx.session), hooks.year_s);
    // The session's own methods, bound to it (they use its private state).
    const reader = new Proxy(k, {
      get: (t, p) =>
        p === "surfaceTiles"
          ? async (a: string, b: string) => {
              const r = await ctx.session.surfaceTiles(a, b, undefined, season);
              if (r.ok) hooks.tiles?.(r);
              return r;
            }
          : typeof (t as unknown as Record<string | symbol, unknown>)[p] === "function"
            ? ((t as unknown as Record<string | symbol, (...x: unknown[]) => unknown>)[p]!).bind(t)
            : (t as unknown as Record<string | symbol, unknown>)[p],
    });
    const quick = hooks.quick ?? clockRunning;
    // A giant's coloured decks first (9 Dec 2026): shown while its storms, curls and stirring are worked out, only where
    // nothing of this world is shown yet (an older face of an edited world stays until the new one is whole) and while
    // this read is still the one wanted. Its finer ground is none: a giant has no ground.
    const first = (l: { tex: TrueTexture }) => {
      if (trueSurfaces.has(key) || wanted.get(key) !== picture) return;
      trueSurfaces.set(key, l.tex);
    };
    // The ground alone goes to the asker only while this is still the world's read wanted.
    // With finer tiles already read it is laid between frames, and dropped if the whole look comes first.
    let whole = false;
    const ground = hooks.ground
      ? async (g: TrueTexture) => {
          const laid = finerTiles(key).length ? await finer(g, finerTiles(key)) : g;
          if (!whole && wanted.get(key) === picture) hooks.ground!(laid);
        }
      : undefined;
    // OB2: the clouds are read before the whole ground where the quick coarse face is what is shown, and go on over it.
    const rough = trueSurfaces.has(key) ? undefined : trueRough.get(key);
    const { flatten, stretch } = (rough && (await roughAirReading.get(key))) || {};
    const early = { ...(flatten !== undefined ? { flatten } : {}), ...(stretch ? { stretch } : {}) };
    const sky = (l: { tex: TrueTexture; ground?: TrueTexture; clouds?: TrueTexture; air?: AirShape }) => {
      if (trueSurfaces.has(key) || wanted.get(key) !== picture) return;
      const a: TrueAir = { ...(l.ground ? { ground: l.ground } : {}), ...(l.clouds ? { clouds: l.clouds } : {}), ...(l.air ? { air: l.air } : {}), ...early };
      trueRoughAirs.set(key, a);
      hooks.sky?.(l.tex, a);
    };
    // Its shape is asked for now, not after its face: at the end of the line it held a finished face back.
    const shapeRead = readTrueShape(ctx.session as unknown as ShapeReader, system, address);
    shapeRead.catch(() => {});
    const f = await readTrueFace(reader, system, address, { first, ...(rough ? { rough, sky } : {}), ...(quick ? { quick: true } : {}), ...(hooks.at_s !== undefined ? { at_s: hooks.at_s } : {}), ...(ground ? { ground } : {}) });
    if (typeof f !== "string") trueSaid.set(key, f.said);
    const gen = (readGen.get(key) ?? 0) + 1;
    readGen.set(key, gen);
    let stored: TrueTexture | string | undefined;
    let pending: { still: TrueTexture; final: boolean } | null = null;
    let flush = () => {};
    // A giant's stirred pictures as they are built (JB5): the folds first, then the traced still, each taking the
    // place of what is shown, unless the world has been read again meanwhile; the folds never replace the still.
    if (typeof f !== "string" && (f.stirred || f.stirredSoon)) {
      let last = false;
      // A stirred picture that comes before the face is stored waits for it (it was dropped, and the grey disc stayed:
      // AC-ProArt, 4 Dec), then takes its place.
      // Taken while this read is still the world's latest (another read of it since, for a new date, wins), whatever
      // has been laid over the face meanwhile: matching the picture itself refused the re-render after a stop
      // (AC-ProArt, 4 Dec).
      const put = (still: TrueTexture, final: boolean) => {
        if (!stored) return void (pending = { still, final });
        const was = trueSurfaces.get(key);
        if (typeof stored === "string" || !was || typeof was === "string" || readGen.get(key) !== gen) return;
        if (final) last = true;
        else if (last) return;
        trueSurfaces.set(key, still);
        hooks.stirred?.(was, still);
        for (const fn of stirredListeners) fn(key, was, still);
      };
      void f.stirredSoon?.then((still) => void (still && put(still, false)));
      void f.stirred?.then((still) => void (still && put(still, true)));
      flush = () => {
        const p = pending;
        pending = null;
        if (p) put(p.still, p.final);
      };
    }
    // How much its spin flattens it (TA6), or a locked moon's three axes (P10b).
    const shape = await shapeRead;
    // The campaign's own chains that start when True draws a world, after the kernel's (CT2).
    if (ctx.workspace) void reachStart(ctx.session, ctx.workspace, PICTURE_DRAWN, address);
    if (typeof shape !== "string") trueSaid.set(key, [...(trueSaid.get(key) ?? []), `${label}: ${shape.said}.`]);
    const flat = drawnShape(shape);
    // Its seas' glint, from the kernel (EC2): only a face that shows liquid ground asks.
    const wet = typeof f !== "string" && !!(f.ground ?? f.tex).faces?.faces.some((x) => !!x?.wet);
    const sea = wet ? await readSeaGlint(ctx.session as unknown as GlintReader, system, address) : null;
    const seaOf = sea ? { sea } : {};
    // A giant's winds, read with its face: a view that turns it may carry its bands and storms by them (VP-A1).
    // With the kernel's date it was read for (JB7: the view rolls it from there, the chart reads it again away from it).
    const flowOf = typeof f !== "string" && f.flow ? { flow: f.flow, ...(f.at_s !== undefined ? { faceAt_s: f.at_s } : {}), ...(quick ? { quick: true } : {}) } : {};
    // Clouds over a ground are one day's weather: the date goes with them, so a view at another date reads them again.
    const skyOf = typeof f !== "string" && !f.flow && f.clouds && !f.clouds.clear && f.sky_at_s !== undefined ? { skyAt_s: f.sky_at_s } : {};
    if (typeof f !== "string" && (f.clouds || f.air || f.flow || "flatten" in flat || "stretch" in flat || sea)) trueAirs.set(key, { ...flowOf, ...skyOf, ...(f.ground ? { ground: f.ground } : {}), ...(f.clouds ? { clouds: f.clouds } : {}), ...(f.air ? { air: f.air } : {}), ...flat, ...seaOf });
    // The face last, with finer tiles already read on this page (VP3 part 2) laid over it, so a watcher that sees the
    // face sees its air and shape with it.
    // Read while the clock runs (JB7), a giant's face waits for its folds rather than showing its mixed face between
    // two stirred ones.
    const quickFace = typeof f !== "string" && quick && f.stirredSoon ? await f.stirredSoon : null;
    stored = typeof f === "string" ? f : await finer(quickFace ?? f.tex, finerTiles(key));
    whole = true;
    // A read for a world as it was before a later edit never lands over the newer one's.
    if (wanted.get(key) !== picture) return;
    truePictures.set(key, picture);
    trueSurfaces.set(key, stored);
    await layFiner(key, finerTiles(key));
    flush();
  })().finally(() => {
    if (reading.get(key)?.read === p) reading.delete(key);
  });
  reading.set(key, { picture, read: p });
  return p;
}

const eruptionsOf = new Map<string, { picture: string | undefined; said: EruptionFacts | null }>();
const eruptionsReading = new Map<string, Promise<void>>();
/**
 * VE1: a world's volcanoes at a date, into `trueEruptions`: read again only once the date leaves the time the kernel
 * says the same plumes stand, or the world is edited. Asked after its ground is read, which the answer is free on. A
 * second asker while one read is under way waits for that one.
 */
export function readEruptions(ctx: StoreContext, system: string, address: string, at_s: number): Promise<void> {
  const key = `${system}|${address}`;
  const under = eruptionsReading.get(key);
  if (under) return under;
  const p = (async () => {
    if (!ctx.session.readEruptions) return;
    const picture = await ctx.session.pictureKey?.(system, address);
    // A quiet world's answer runs out too: its vents may wake.
    const had = eruptionsOf.get(key);
    if (had && had.picture === picture && (!had.said || eruptionsHold(had.said, at_s))) return;
    const r = await ctx.session.readEruptions(system, address, at_s);
    eruptionsOf.set(key, { picture, said: r.ok ? r.read : null });
    if (r.ok && (r.read.floors.length || r.read.plumes.length)) trueEruptions.set(key, r.read);
    else trueEruptions.delete(key);
  })().finally(() => eruptionsReading.delete(key));
  eruptionsReading.set(key, p);
  return p;
}
