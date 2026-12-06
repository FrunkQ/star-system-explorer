// Finer surface tiles for the worlds of the system on screen (VP3 part 2, PQ0), read a few at a time and kept for
// every screen that draws a world, so nothing is built twice.
//
// PQ0 (Alex's crisp craters, 30 Nov): every world drawn large wants the tile level that meets its pixels
// (renderer ground-wants.ts, noted by the GPU drawing for any view). One reader for the page serves them, largest on
// screen first, nearest the viewer first, one small request at a time so a click never waits long behind it. It
// starts at once: no settling pause, and it does not wait for every other world's first face. When the page is idle
// it prepares the system's other worlds at level 1, behind anything on screen, and never on a device that is hot,
// saving data, past its memory, or set to Light. What is read is kept in memory for the system in view only (a
// WarmCache: worlds warmed ahead go first, then the least recently seen), and dropped when the system changes.
//
// The first two worlds' reads are timed (BuildTimes): on a device where level 1 of the side in view takes too long,
// live views stop at level 1, or keep level 0, and the performance readout says which and why (Quality, Auto).
import { backgroundHeld, BuildTimes, sayNumber, WarmCache, type SurfaceTile, type WarmHost } from "../../../ui-contract/src/index.ts";
import { composePatch, patchFor, type GroundAsk, type PatchPicture, tilesFacing, type TileKey } from "../../../renderer/src/texture-ladder.ts";
import { floorFromRefusal } from "../../../renderer/src/surface-patch.ts";
import { groundRowsOf, readGroundOptics, withGround, type MatterReader } from "../../../renderer/src/ground-optics.ts";

/** Tiles per request: about a second of kernel time on the sample Sol in the browser, so a click waits at most that. */
export const FINER_BATCH = 4;
/** The deepest level read for a globe: 2 (1024 samples a face with the kernel's 256-sample tiles, COMPOSE_MAX). */
export const FINER_MAX_LEVEL = 2;
/** The level warmed ahead when idle. */
export const WARM_LEVEL = 1;
/** The page counts as idle this long after the last press, key or wheel. */
export const IDLE_MS = 4000;
/**
 * What finer tiles the page may keep, bytes (the tiles as held: about 3 MB each at 256 samples). Enough for the
 * worlds on screen at level 2 on their seen side and a few more at level 1; worlds warmed ahead go first.
 */
export const FINER_BUDGET_BYTES = 400e6;
/** About what one tile holds, bytes, for the budget. */
export const tileBytes = (samples: number) => samples * samples * 48;

/** Keyed `${system}|${body}`: every finer tile read so far (level 0 stays with each screen's own read). */
const kept = new Map<string, Map<string, SurfaceTile>>();
/** Tiles the kernel refused (no surface there): not asked again this session. */
const refused = new Set<string>();
const tileKey = (k: TileKey) => `${k.face}/${k.level}/${k.x}/${k.y}`;
const cache = new WarmCache();
/** The system whose worlds are kept. */
let keptSystem = "";
/** Told when a world's finer tiles are given up (budget or a new system), so its picture goes back to level 0. */
const dropListeners = new Set<(key: string) => void>();

/**
 * Forget a world's finer and deep tiles (keyed `${system}|${body}`), so they are read again: its ground has moved on to
 * another season (ground-season.ts).
 */
export function dropFiner(key: string): void {
  drop(key);
  deep.delete(key);
  for (const r of [...refused]) if (r.startsWith(`${key}|`)) refused.delete(r);
}

/** The finer tiles read so far for a world, in a stable order. */
export function finerTiles(key: string): SurfaceTile[] {
  const m = kept.get(key);
  return m ? [...m.values()] : [];
}

/** Listen for worlds whose finer tiles were given up. Returns the unsubscribe. */
export function onFinerDropped(fn: (key: string) => void): () => void {
  dropListeners.add(fn);
  return () => dropListeners.delete(fn);
}

function drop(key: string): void {
  cache.forget(key);
  jobs.delete(key);
  if (!kept.delete(key)) return;
  for (const f of dropListeners) f(key);
}

/** Keep only `system`'s worlds (people are in one system at a time; a few dozen worlds at most). */
export function keepSystem(system: string): void {
  if (system === keptSystem) return;
  keptSystem = system;
  for (const key of [...kept.keys()]) if (!key.startsWith(`${system}|`)) drop(key);
  for (const j of [...jobs.keys()]) if (!j.startsWith(`${system}|`)) jobs.delete(j);
}

export interface FinerReader extends Partial<MatterReader> {
  surfaceTilesAt(system: string, body: string, keys: readonly TileKey[]): Promise<{ ok: true; tiles: SurfaceTile[]; refused?: readonly { why: string }[] } | { ok: false; code: string; message: string }>;
}

/** Tiles as read, with bare ground's measured colour laid on when the session can read the sheet (ground-optics.ts). */
async function grounded(session: FinerReader, tiles: SurfaceTile[]): Promise<SurfaceTile[]> {
  if (!session.readMatter) return tiles;
  return withGround(tiles, await readGroundOptics(session as MatterReader, groundRowsOf(undefined, tiles[0]?.address)));
}

// ------------------------------------------------------------------ how deep, on this device

/** Times of the first worlds' seen side at level 1, ms (this visit only). */
export const finerTimes = new BuildTimes();
let timed = 0;
/** Level 1 of the side in view slower than this (ms, the second world's, so start-up work is not counted) stops live views at level 1. */
export const SLOW_MS = 6000;
/** Slower than this, live views keep level 0 (Alex: "even they can be skipped if it's going to take 10+ secs"). */
export const TOO_SLOW_MS = 12000;

export type GroundQuality = "auto" | "light" | "full" | "ultra";

/**
 * The deepest level live views read, and whether the page may warm other worlds when idle: from the Quality choice
 * (render settings) and, on Auto, from this device's own measured reads, the second one counted.
 */
export function groundDepth(q: GroundQuality, measured_ms: number | null): { level: number; warm: boolean; focus: boolean; why: string } {
  if (q === "light") return { level: 1, warm: false, focus: false, why: "Quality is Light: worlds sharpen to 1 km-class ground, not the finest." };
  if (q === "full" || q === "ultra") return { level: FINER_MAX_LEVEL, warm: true, focus: true, why: `Quality is ${q === "full" ? "Full" : "Ultra"}: the finest ground for every world drawn large.` };
  if (measured_ms === null) return { level: FINER_MAX_LEVEL, warm: true, focus: true, why: "Finest ground for every world drawn large; this device's speed at reading ground is measured on the first two worlds." };
  const s = sayNumber(measured_ms / 1000, 3, { decimals: 1 });
  if (measured_ms > TOO_SLOW_MS) return { level: 0, warm: false, focus: false, why: `Ground kept coarse: reading the finer ground of one world's near side took ${s} s on this device.` };
  if (measured_ms > SLOW_MS) return { level: 1, warm: false, focus: true, why: `Ground sharpened one step, not two, except for a world zoomed in on: the finer ground of one world's near side took ${s} s on this device.` };
  return { level: FINER_MAX_LEVEL, warm: true, focus: true, why: `Finest ground for every world drawn large (one world's near side took ${s} s here).` };
}

/**
 * A world zoomed in on (Alex: "Focussing"): drawn at least this wide (pixels), it reads one level deeper than its pixels
 * alone want, up to the finest, even where the measured depth holds other worlds back (not on Light, not where ground
 * is kept coarse). The PQ0 shoot (2 Dec, a laptop iGPU): Mercury at a third of the screen stayed soft at level 1 once
 * the device was measured slow, while the Moon read to level 2 showed crisp rims.
 */
export const FOCUS_PX = 300;

/** The level a world is read to: its pixels' `level` within the depth in force, a world in focus one deeper, a world warmed ahead WARM_LEVEL. */
export function readLevel(level: number, px: number): number {
  if (px >= FOCUS_PX && depth.focus) return Math.min(level + 1, FINER_MAX_LEVEL);
  return Math.min(level, FINER_MAX_LEVEL, px > 0 ? depth.level : WARM_LEVEL);
}

/** The measured time that counts: the second world's, once two have been timed (the first carries start-up work). */
export function measuredGround(): number | null {
  return timed >= 2 ? finerTimes.estimate("ground.level1", 0).ms : null;
}

// ------------------------------------------------------------------ the one reader

interface Job {
  session: FinerReader;
  system: string;
  body: string;
  /** Deepest level wanted. */
  level: number;
  /** Toward the viewer, body frame (pole on z). */
  toward: readonly number[];
  /** Disc size on screen (px); 0 for a world warmed ahead. */
  px: number;
  got: (tiles: SurfaceTile[]) => void;
  /** When its first level-1 tile was asked for, for the timing. */
  started?: number;
}
const jobs = new Map<string, Job>();
let pumping: Promise<void> | null = null;
let lastInput = -Infinity;
/** Why warming holds back now (the device's state), set by the page. */
let host: WarmHost = { hot: false, data_saver: false, memory_over: false, asked: false };
let depth = groundDepth("auto", null);

/** The page's input clock: warming waits for IDLE_MS of quiet. */
export function noteInput(now = performance.now()): void {
  lastInput = now;
}
/** The device's state for warming (design 6A), and the Quality choice. */
export function setGroundHost(h: Partial<WarmHost>, q: GroundQuality): void {
  host = { ...host, ...h };
  depth = groundDepth(q, measuredGround());
}
/** The depth in force and why, for the readout and the view's note. */
export const groundDepthNow = () => depth;

/**
 * Ask for a world's finer ground: on screen (`px` its disc) to `level`, or warmed ahead (`px` 0) to WARM_LEVEL when
 * idle. A newer ask for the same world replaces the older; the reader starts if it is not running.
 */
export function wantFiner(session: FinerReader, system: string, body: string, level: number, toward: readonly number[], px: number, got: (tiles: SurfaceTile[]) => void): void {
  keepSystem(system);
  const key = `${system}|${body}`;
  const was = jobs.get(key);
  const lv = readLevel(level, px);
  if (lv <= 0) return void jobs.delete(key);
  if (px > 0 && !cache.has(key)) cache.keep({ key, bytes: 0, warm: false, level: null });
  else cache.onScreen(key, px > 0);
  // A world on screen is never downgraded to a warm ask by the idle sweep.
  if (was && was.px > 0 && px === 0) return;
  jobs.set(key, { session, system, body, level: lv, toward, px, got, ...(was?.started !== undefined ? { started: was.started } : {}) });
  // Started on the next turn, so asks made together (every world of one frame) are ordered before the first read.
  pumping ??= Promise.resolve()
    .then(pump)
    .finally(() => (pumping = null));
}

/**
 * A world still on screen but drawn too small for finer ground (its note wants level 0, so it is not among the
 * ground wants): its on-screen ask is dropped. Without this an ask made while it was large (a fly-in) kept reading
 * its deepest level after it shrank; on Alex's PC Mars at 40 px read 56 level-2 tiles (30 s, 135 MB).
 */
export function finerNotWanted(system: string, body: string): void {
  const key = `${system}|${body}`;
  if ((jobs.get(key)?.px ?? 0) > 0) jobs.delete(key);
}

/** The next tiles a job wants: the shallowest level not yet read on the side in view, nearest first; for a warm ask the whole globe. */
export function nextTiles(key: string, level: number, toward: readonly number[], whole: boolean, max = FINER_BATCH): TileKey[] {
  const m = kept.get(key);
  const have = (k: TileKey) => !!m?.has(tileKey(k)) || refused.has(`${key}|${tileKey(k)}`);
  for (let l = 1; l <= level; l++) {
    let todo = tilesFacing(toward, l, Infinity).filter((k) => !have(k));
    if (!todo.length && whole) {
      const n = 1 << l;
      for (let face = 0; face < 6; face++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!have({ face, level: l, x, y })) todo.push({ face, level: l, x, y });
    }
    if (todo.length) return (todo = todo.slice(0, max));
  }
  return [];
}

const idle = (now: number) => now - lastInput >= IDLE_MS;
/** Warming allowed now: idle, the depth allows it, the device is not held back (warmPlan's rules), and no live view (Land) holds it (settle.ts `holdBackground`). */
const mayWarm = (now: number) => idle(now) && depth.warm && !(host.hot || host.data_saver || host.memory_over) && !backgroundHeld();

/**
 * May a world off screen (or a speck) have its first face read now? Only on the same terms as warming (quiet for
 * IDLE_MS, the depth allows it, the device not held back) and with no world on screen waiting for finer ground, so
 * the worlds in view, and any other kernel read, never queue behind a world nobody is looking at.
 */
export function mayReadAhead(now = performance.now()): boolean {
  return mayWarm(now) && ![...jobs.values()].some((j) => j.px > 0);
}

function pick(now: number): Job | null {
  let best: Job | null = null;
  for (const j of jobs.values()) {
    if (j.px === 0 && !mayWarm(now)) continue;
    if (!best || j.px > best.px) best = j;
  }
  return best;
}

async function pump(): Promise<void> {
  for (;;) {
    const now = performance.now();
    const j = pick(now);
    if (!j) {
      // Only warm asks left, waiting for quiet: look again shortly (they stay queued).
      if ([...jobs.values()].some((x) => x.px === 0)) {
        await new Promise((r) => setTimeout(r, 1000));
        if (jobs.size) continue;
      }
      return;
    }
    const key = `${j.system}|${j.body}`;
    const todo = nextTiles(key, j.level, j.toward, j.px === 0);
    if (!todo.length) {
      jobs.delete(key);
      continue;
    }
    if (todo[0]!.level === 1 && j.started === undefined) j.started = now;
    const r = await j.session.surfaceTilesAt(j.system, j.body, todo);
    if (!r.ok) {
      jobs.delete(key);
      continue;
    }
    if (!key.startsWith(`${keptSystem}|`)) continue;
    let m = kept.get(key);
    if (!m) kept.set(key, (m = new Map()));
    const tiles = await grounded(j.session, r.tiles);
    for (const t of tiles) m.set(tileKey(t.key), t);
    for (const k of todo) if (!m.has(tileKey(k))) refused.add(`${key}|${tileKey(k)}`);
    const bytes = [...m.values()].reduce((a, t) => a + tileBytes(t.samples), 0);
    const live = jobs.get(key) ?? j;
    cache.keep({ key, bytes, warm: live.px === 0, level: null });
    // The side in view at level 1 done: time it (the first two worlds set the depth on Auto).
    if (live.started !== undefined && todo[0]!.level === 1 && !nextTiles(key, 1, live.toward, false).length) {
      if (timed < 2) {
        finerTimes.record("ground.level1", performance.now() - live.started);
        timed++;
      }
      live.started = undefined;
    }
    if (tiles.length) live.got(finerTiles(key));
    // Past the budget: worlds warmed ahead go first, then the least recently seen.
    if (cache.bytes > FINER_BUDGET_BYTES)
      for (const gone of cache.shed(cache.bytes - FINER_BUDGET_BYTES, 0)) {
        if (gone === key) cache.keep({ key, bytes, warm: live.px === 0, level: null });
        else drop(gone);
      }
  }
}

/** Resolves when the reader has nothing left it may do now (tests). */
export const finerSettled = async (): Promise<void> => {
  while (pumping) await pumping;
};

/** Forget everything (tests). */
export function resetFiner(): void {
  kept.clear();
  refused.clear();
  jobs.clear();
  keptSystem = "";
  timed = 0;
  lastInput = -Infinity;
  depth = groundDepth("auto", null);
  host = { hot: false, data_saver: false, memory_over: false, asked: false };
  cache.shed(Infinity, 0);
}

// ------------------------------------------------------------------ the deep patch under a close camera (VP3 part 4)

/** Keyed `${system}|${body}`: deep tiles read so far, by tile key (all levels). */
const deep = new Map<string, Map<string, SurfaceTile>>();
/** The kernel's fact floor per world, once a refusal has named it: no tile deeper than this is asked for. */
const floors = new Map<string, number>();

/**
 * Read the deep patch for what the camera looks down on (`ask`: the body-frame direction under it and the ground's
 * metres a screen pixel there), FINER_BATCH tiles a request, nearest first, and hand back its picture. The level
 * is the coarsest fine enough for the pixels (texture-ladder.ts `patchFor`), never past the kernel's fact floor (a
 * refusal names it, and it is kept for the world). `wanted()` is asked before each request; null when there is
 * nothing deeper than the globe's own faces to read, or nothing was read.
 */
export async function readDeep(session: FinerReader, system: string, body: string, ask: GroundAsk, radius_m: number, samples: number, wanted: () => boolean): Promise<PatchPicture | null> {
  const key = `${system}|${body}`;
  let m = deep.get(key);
  if (!m) deep.set(key, (m = new Map()));
  let plan = patchFor(ask, radius_m, samples, floors.get(key) ?? 30);
  if (!plan.keys.length) return null;
  for (let pass = 0; pass < 2; pass++) {
    const todo = plan.keys.filter((k) => !m!.has(tileKey(k)) && !refused.has(`${key}|${tileKey(k)}`));
    let floor: number | null = null;
    for (let i = 0; i < todo.length; i += FINER_BATCH) {
      if (!wanted()) return null;
      const r = await session.surfaceTilesAt(system, body, todo.slice(i, i + FINER_BATCH));
      if (!r.ok) return null;
      for (const t of await grounded(session, r.tiles)) m.set(tileKey(t.key), t);
      for (const x of r.refused ?? []) floor ??= floorFromRefusal(x.why);
      if (floor !== null) break;
      for (const k of todo.slice(i, i + FINER_BATCH)) if (!m.has(tileKey(k))) refused.add(`${key}|${tileKey(k)}`);
    }
    if (floor === null) break;
    // Below the fact floor: read at the floor instead (the detail ladder draws below it).
    floors.set(key, floor);
    plan = patchFor(ask, radius_m, samples, floor);
    if (!plan.keys.length) return null;
  }
  if (!wanted()) return null;
  const tiles = plan.keys.map((k) => m!.get(tileKey(k))).filter((t): t is SurfaceTile => !!t);
  return composePatch(tiles, ask.toward, radius_m);
}
