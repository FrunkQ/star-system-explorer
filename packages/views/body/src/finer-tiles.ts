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
import { backgroundHeld, BuildTimes, countPictures, inSlices, overPictureBudget, pictureBudget, pictureRoom, picturesKept, sayNumber, SLICE_MS, WarmCache, type SurfaceTile, type WarmHost } from "../../../ui-contract/src/index.ts";
import { type AnyTile, composePatchSteps, laidBytes, type LaidTile, type PatchPicture, tilesFacing, type TileKey } from "../../../renderer/src/texture-ladder.ts";
import { AHEAD_HALF_TILES, aheadPlan, aheadShare, aimAhead, levelSpacing, wantedAt, speedCap, stackPlan, stackSignature, STACK_HALF_TILES, STACK_LEVELS, STACK_N, STACK_TILES, type GroundStack, type StackLevel, type StackView } from "../../../renderer/src/ground-stack.ts";
import { normal16Steps } from "../../../renderer/src/texture-ladder-gpu.ts";
import { stainTilesSteps, type StainHue } from "../../../renderer/src/stain-look.ts";
import { floorFromRefusal } from "../../../renderer/src/surface-patch.ts";
import { groundRowsOf, readGroundOptics, withGroundSteps, type MatterReader } from "../../../renderer/src/ground-optics.ts";
import { liquidOf, withLiquid } from "../../../renderer/src/liquid-optics.ts";
import { grown, type LivingReader } from "../../../renderer/src/living-look.ts";

/** Tiles per request: about a second of kernel time on the sample Sol in the browser, so a click waits at most that. */
export const FINER_BATCH = 4;
/** The deepest level read for a globe: 2 (1024 samples a face with the kernel's 256-sample tiles, COMPOSE_MAX). */
export const FINER_MAX_LEVEL = 2;
/** The level warmed ahead when idle. */
export const WARM_LEVEL = 1;
/** The page counts as idle this long after the last press, key or wheel. */
export const IDLE_MS = 4000;
/**
 * What finer tiles the page may keep, bytes, as laid on their worlds' pictures (half a MB each at 256 samples; the
 * kernel's own tile, six times that, goes once it is laid). Enough for the worlds on screen at level 2 on their seen
 * side and a few more at level 1; worlds warmed ahead go first. Within the page's one picture budget as well.
 */
export const FINER_BUDGET_BYTES = 160e6;
/** What one tile holds once laid, bytes. */
const LAID_TILE_BYTES = 256 * 256 * 8;
/**
 * MEM1: a world is warmed only while its whole level 1 still leaves this share of the budgets free, so what is warmed
 * is not what must go next. Without it the worlds of a system were warmed, given up all at once over the budget, and
 * warmed again for as long as the page was open.
 */
export const WARM_FREE = 0.25;
/** About what one tile holds, bytes, for the budget. */
export const tileBytes = (samples: number) => samples * samples * 48;

/** Keyed `${system}|${body}`: every finer tile read so far (level 0 stays with each screen's own read). */
const kept = new Map<string, Map<string, AnyTile>>();
/** The kernel's picture key each world's finer tiles were read under (KR2c). */
const pictures = new Map<string, string | undefined>();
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
export function finerTiles(key: string): AnyTile[] {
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

export interface FinerReader extends Partial<MatterReader>, LivingReader {
  surfaceTilesAt(system: string, body: string, keys: readonly TileKey[]): Promise<{ ok: true; tiles: SurfaceTile[]; refused?: readonly { why: string }[] } | { ok: false; code: string; message: string }>;
  /** KR2c: the key of what the world's picture is drawn from (`ViewSession.pictureKey`). */
  pictureKey?(system: string, body: string): Promise<string | undefined>;
}

/** Tiles as read, with bare ground's measured colour laid on when the session can read the sheet (ground-optics.ts). */
async function grounded(session: FinerReader, system: string, body: string, read: SurfaceTile[]): Promise<SurfaceTile[]> {
  // What grows on it, laid on where the session can read it (VG3, living-look.ts).
  const tiles = await grown(session, system, body, read);
  // A sea coloured by its own liquid's optics (renderer liquid-optics.ts), as the world's record said when its globe was read.
  const wet = liquidOf(undefined, tiles[0]?.address);
  if (!session.readMatter) return withLiquid(tiles, wet);
  return withLiquid(await inSlices(withGroundSteps(tiles, await readGroundOptics(session as MatterReader, groundRowsOf(undefined, tiles[0]?.address)))), wet);
}

// ------------------------------------------------------------------ how deep, on this device

/** The time of the second world's seen side at level 1, ms (this visit only). */
export const finerTimes = new BuildTimes();
/** The first world timed, whose reads carry start-up work: its time is not kept, and no later read of it is the second world's. */
let firstTimed: string | null = null;
let timed = false;
/** Level 1 of the side in view slower than this (ms, the second world's, so start-up work is not counted) stops live views at level 1. */
export const SLOW_MS = 6000;
/** Slower than this, live views keep level 0 (Alex: "even they can be skipped if it's going to take 10+ secs"). */
export const TOO_SLOW_MS = 12000;

export type GroundQuality = "auto" | "canvas" | "light" | "full" | "ultra";

/**
 * The deepest level live views read, and whether the page may warm other worlds when idle: from the Quality choice
 * (render settings) and, on Auto, from this device's own measured reads, the second one counted.
 */
export function groundDepth(q: GroundQuality, measured_ms: number | null): { level: number; warm: boolean; focus: boolean; why: string } {
  if (q === "canvas") return { level: 0, warm: false, focus: false, why: "Quality is 2D canvas: worlds keep their coarse ground, nothing read in the background." };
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

/** The measured time that counts: the second world's, alone, once it is in. */
export function measuredGround(): number | null {
  return timed ? finerTimes.estimate("ground.level1", 0).ms : null;
}

// ------------------------------------------------------------------ the one reader

export type Got = (tiles: AnyTile[]) => void | readonly LaidTile[] | Promise<void | readonly LaidTile[]>;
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
  /** Lays them on the world's picture and gives back what the picture now holds of them; the next are read once it has. */
  got: Got;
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
export function wantFiner(session: FinerReader, system: string, body: string, level: number, toward: readonly number[], px: number, got: Got): void {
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

/** Whether one more world may be warmed to WARM_LEVEL (`WARM_FREE`). */
function roomToWarm(): boolean {
  const world = 24 * LAID_TILE_BYTES;
  return cache.bytes + world <= (1 - WARM_FREE) * FINER_BUDGET_BYTES && pictureRoom(world + WARM_FREE * pictureBudget());
}

const idle = (now: number) => now - lastInput >= IDLE_MS;
/** Warming allowed now: idle, the depth allows it, the device is not held back (warmPlan's rules), and no live view (Land) holds it (settle.ts `holdBackground`). */
const mayWarm = (now: number) => idle(now) && depth.warm && !(host.hot || host.data_saver || host.memory_over) && !backgroundHeld();

/** OB1: worlds in view whose first face is being read now. */
let facesInView = 0;
/** A world in view is having its first face read: nothing is read ahead until the release is called (twice lets go once). */
export function readingInView(): () => void {
  facesInView++;
  let held = true;
  return () => {
    if (held) (held = false), facesInView--;
  };
}

/**
 * May a world off screen (or a speck) have its first face read now? Only on the same terms as warming (quiet for
 * IDLE_MS, the depth allows it, the device not held back) and with no world on screen waiting for its first face or finer ground, so
 * the worlds in view, and any other kernel read, never queue behind a world nobody is looking at.
 */
export function mayReadAhead(now = performance.now()): boolean {
  return mayWarm(now) && facesInView === 0 && ![...jobs.values()].some((j) => j.px > 0);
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
    if (j.px === 0 && !kept.has(key) && !roomToWarm()) {
      jobs.delete(key);
      continue;
    }
    // KR2c: the finer tiles kept are the world's as the kernel's picture key names it; an edit to the world gives a
    // new key, and its old tiles go (read again for the world as it is now). An edit elsewhere keeps them.
    const pk = await j.session.pictureKey?.(j.system, j.body);
    if (pictures.has(key) && pictures.get(key) !== pk) {
      cache.forget(key);
      deep.delete(key);
      for (const r of [...refused]) if (r.startsWith(`${key}|`)) refused.delete(r);
      if (kept.delete(key)) for (const f of dropListeners) f(key);
    }
    pictures.set(key, pk);
    const todo = nextTiles(key, j.level, j.toward, j.px === 0);
    if (!todo.length) {
      jobs.delete(key);
      continue;
    }
    if (todo[0]!.level === 1 && j.started === undefined && !timed && key !== firstTimed) j.started = now;
    const r = await j.session.surfaceTilesAt(j.system, j.body, todo);
    if (!r.ok) {
      jobs.delete(key);
      continue;
    }
    if (!key.startsWith(`${keptSystem}|`)) continue;
    let m = kept.get(key);
    if (!m) kept.set(key, (m = new Map()));
    const tiles = await grounded(j.session, j.system, j.body, r.tiles);
    for (const t of tiles) m.set(tileKey(t.key), t);
    for (const k of todo) if (!m.has(tileKey(k))) refused.add(`${key}|${tileKey(k)}`);
    const held = () => [...m.values()].reduce((a, t) => a + ("samples" in t ? tileBytes(t.samples) : laidBytes([t])), 0);
    const live = jobs.get(key) ?? j;
    cache.keep({ key, bytes: held(), warm: live.px === 0, level: null });
    // The side in view at level 1 done: time it (the first two worlds set the depth on Auto).
    if (live.started !== undefined && todo[0]!.level === 1 && !nextTiles(key, 1, live.toward, false).length) {
      if (firstTimed === null) firstTimed = key;
      else if (!timed && key !== firstTimed) {
        finerTimes.record("ground.level1", performance.now() - live.started);
        timed = true;
      }
      live.started = undefined;
    }
    if (tiles.length) {
      const laid = await live.got(finerTiles(key));
      // MEM1: the picture holds them now as it draws them; the kernel's tiles go.
      if (Array.isArray(laid) && kept.get(key) === m) for (const t of laid as readonly LaidTile[]) if (m.has(tileKey(t.key))) m.set(tileKey(t.key), t);
      if (kept.get(key) === m) cache.keep({ key, bytes: held(), warm: live.px === 0, level: null });
    }
    // Past the budget: worlds warmed ahead go first, then the least recently seen. Past the page's own budget only what
    // was warmed ahead goes: a world on screen would be read again at once, and given up again, without end.
    const past = Math.max(cache.bytes - FINER_BUDGET_BYTES, overPictureBudget() ? Math.min(cache.warmBytes, picturesKept().total - pictureBudget()) : 0);
    if (past > 0)
      for (const gone of cache.shed(past, 0)) {
        if (gone === key) cache.keep({ key, bytes: held(), warm: live.px === 0, level: null });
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
  pictures.clear();
  refused.clear();
  jobs.clear();
  keptSystem = "";
  timed = false;
  firstTimed = null;
  lastInput = -Infinity;
  depth = groundDepth("auto", null);
  host = { hot: false, data_saver: false, memory_over: false, asked: false };
  cache.shed(Infinity, 0);
  resetNear();
}

/** Forget the stack's near tiles (tests and the speed tests: each pass starts cold). Floors named stay known. */
export function resetNear(): void {
  deep.clear();
  nearUsed.clear();
}

// ------------------------------------------------------------------ the stack of fact levels under a close camera (DN1)

/** Keyed `${system}|${body}`: fact-level tiles read so far round close cameras, by tile key (all levels), as the kernel gave them. */
const deep = new Map<string, Map<string, SurfaceTile>>();
/** The kernel's fact floor per world, once a refusal has named it: no tile deeper than this is asked for. */
const floors = new Map<string, number>();
/**
 * What the near tiles may hold, bytes (design 3.1: the store's "near" rung, under the one picture budget). About 40
 * tiles: six levels of four round the eye, and the levels just left behind, so turning back is instant.
 */
export const NEAR_BUDGET_BYTES = 40 * tileBytes(256);
/**
 * A tile the kernel refused for a reason other than the fact floor is asked again after this long (ms): a Solar
 * System world's measured heights arrive as files fetched on first touch, and until then its tiles are "not yet"
 * (L7). The level above shows meanwhile; nothing is drawn as a hole.
 */
export const STACK_RETRY_MS = 2000;
/** A level is laid again once the eye is past this share of its half-width from its centre (a quarter tile in). */
export const STACK_KEEP_INNER = 0.5;
/** A level is drawn under the eye while the eye is inside this share of its half-width (its eased edge starts at 0.86). */
export const STACK_SHOW_INNER = 0.85;
/** OB2: a level over the ground ahead is laid again once it shows less than this share of the ground that wants it, where a new place for it would show more. */
export const AHEAD_KEEP_SHARE = 0.6;
/** Most of a frame a level's laying may take before it lets the page draw (ms). */
export const STACK_SLICE_MS = SLICE_MS;
/** Order tiles were last wanted, for dropping the oldest past the budget. */
const nearUsed = new Map<string, number>();
let nearTick = 0;
countPictures("ground-near", () => {
  let b = 0;
  for (const m of deep.values()) for (const t of m.values()) b += tileBytes(t.samples);
  return b;
});

/** The fact-level tiles held for a world (all levels), so Land's ground reads none twice. */
export function nearTiles(key: string): ReadonlyMap<string, SurfaceTile> {
  return deep.get(key) ?? new Map();
}

/**
 * Keep tiles a screen read for itself in the near rung (Land's ground round its site), as read from the kernel:
 * neither stained nor grounded, as the stack keeps them. The way back up then reads none of them again.
 */
export function keepNear(key: string, tiles: readonly SurfaceTile[]): void {
  let m = deep.get(key);
  if (!m) deep.set(key, (m = new Map()));
  for (const t of tiles) {
    m.set(tileKey(t.key), t);
    nearUsed.set(`${key}|${tileKey(t.key)}`, ++nearTick);
  }
  trimNear();
}

/** The fact floor a refusal has named for a world, if any. */
export function nearFloor(key: string): number | null {
  return floors.get(key) ?? null;
}

function trimNear(): void {
  let bytes = 0;
  const all: { key: string; tk: string; used: number; b: number }[] = [];
  for (const [key, m] of deep) for (const [tk, t] of m) {
    const b = tileBytes(t.samples);
    bytes += b;
    all.push({ key, tk, used: nearUsed.get(`${key}|${tk}`) ?? 0, b });
  }
  if (bytes <= NEAR_BUDGET_BYTES) return;
  all.sort((a, b) => a.used - b.used);
  for (const x of all) {
    if (bytes <= NEAR_BUDGET_BYTES) break;
    deep.get(x.key)?.delete(x.tk);
    nearUsed.delete(`${x.key}|${x.tk}`);
    bytes -= x.b;
  }
}

/** What the stack reader measured, for the page's checks and the speed tests (DN1 measures before DN2 tunes). */
export const stackTimes = new BuildTimes();

/** A stack reader's report after each level laid: which levels are live and laid, and the last read's cost. */
export interface StackReport {
  stack: GroundStack;
  /** Live levels, coarse to fine. */
  live: number[];
  /** Levels laid for the current view. */
  laid: number[];
  floor: number | null;
  /** While moving faster than the kernel can follow: the finest spacing drawn, m (DN2's speed cap); null when uncapped. */
  capped_m: number | null;
}

/**
 * The stack of fact levels for one world under a close camera (DN1, design SSE4-way-down-design.md 3.1): told where
 * the eye looks down (`aim`), it reads the live levels' tiles coarse first, FINER_BATCH a request, and lays each
 * level once its tiles are in, a few rows a frame, calling `got` with the stack after each. It keeps going while the
 * eye moves (no settling pause): after every request it looks at the newest aim again, so a level the eye has left is
 * never finished. Tiles are kept in the near rung (NEAR_BUDGET_BYTES), so coming back reads nothing; a level whose
 * centre has not moved is not laid again. Reads go through the same session as every other tile read, one request at
 * a time, so a click waits at most one request behind it.
 */
export function nearStack(session: FinerReader, system: string, body: string, radius_m: number, samples: number, opts: { n?: number; stains?: readonly StainHue[]; got: (r: StackReport) => void; finestCap?: () => number; measured?: (m: { kind: "read" | "lay"; level: number; ms: number; tiles: number; wall_ms?: number }) => void }) {
  const key = `${system}|${body}`;
  let m = deep.get(key);
  if (!m) deep.set(key, (m = new Map()));
  const n = opts.n ?? STACK_N.high;
  let view: StackView | null = null;
  let stopped = false;
  let running: Promise<void> | null = null;
  /** Laid pictures by level id (the snapped centre), the last few kept, and the tiles each was laid from. */
  const laid = new Map<string, PatchPicture>();
  const laidFrom = new Map<string, { keys: string[]; from: Set<string> }>();
  /** The near tiles as this world's picture wears them: its measured ground colour and its stains laid on. */
  const prepared = new Map<string, SurfaceTile>();
  /** Tiles refused for now (not the floor), by key: when to ask again. */
  const notYet = new Map<string, number>();
  let retry: ReturnType<typeof setTimeout> | null = null;
  const waiting = (k: TileKey) => (notYet.get(tileKey(k)) ?? 0) > performance.now();
  const missing = (k: TileKey) => !m!.has(tileKey(k)) && !refused.has(`${key}|${tileKey(k)}`) && !waiting(k);
  let shown = "";
  const frame = () => new Promise<void>((r) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
  /**
   * The laid picture at a level that covers the eye's point within `inner` of its half-width (the newest first):
   * a level is kept while the eye is inside it and laid again only once the eye nears its edge, and it stays drawn
   * meanwhile, so a moving eye never sees a level blink out while the next is laid.
   */
  const covering = (level: number, toward: readonly number[], inner: number): PatchPicture | null => {
    const pics = [...laid.values()].reverse();
    for (const p of pics) {
      if (p.level !== level) continue;
      const k = p.centre[0] * toward[0]! + p.centre[1] * toward[1]! + p.centre[2] * toward[2]!;
      if (k <= 0) continue;
      const a = (p.east[0] * toward[0]! + p.east[1] * toward[1]! + p.east[2] * toward[2]!) / k;
      const b = (p.north[0] * toward[0]! + p.north[1] * toward[1]! + p.north[2] * toward[2]!) / k;
      if (Math.max(Math.abs(a), Math.abs(b)) <= inner * p.half) return p;
    }
    return null;
  };
  /** OB2: the laid picture of a level that shows the most of the ground ahead, and how much. */
  const aheadBest = (level: number): { p: PatchPicture | null; share: number } => {
    let best: { p: PatchPicture | null; share: number } = { p: null, share: 0 };
    const v = view?.ahead;
    if (!v?.length) return best;
    const want = wantedAt(v, radius_m, samples, Math.min(floors.get(key) ?? 30, opts.finestCap?.() ?? 30));
    for (const p of laid.values()) {
      if (p.level !== level || p.n !== 2 * n) continue;
      const share = aheadShare(p, v, want);
      if (share > best.share) best = { p, share };
    }
    return best;
  };
  const report = (plan: StackLevel[]) => {
    let levels = plan.map((l) => laid.get(l.id) ?? (view?.ahead ? aheadBest(l.level).p : view ? covering(l.level, view.toward, STACK_SHOW_INNER) : null));
    // OB2: a view that has tipped from the ground below to the ground ahead (or back) keeps what it wore until the first
    // level of the new kind is laid: the two are not drawn together, their pictures being of two sizes.
    const size = view?.ahead ? 2 * n : n;
    levels = levels.map((p) => (p && p.n === size ? p : null));
    if (plan.length && shown && !levels.some((p) => p)) return;
    const stack: GroundStack = { levels, signature: stackSignature(levels) };
    if (stack.signature === shown) return;
    shown = stack.signature;
    opts.got({ stack, live: plan.map((l) => l.level), laid: plan.filter((_, i) => levels[i]).map((l) => l.level), floor: floors.get(key) ?? null, capped_m: cappedAt });
  };
  /** The kernel's tile rate as this reader measured it (tiles a second), and a level's laying time (ms). */
  let tileMs: number | null = null;
  let layMs = 60;
  let cappedAt: number | null = null;
  async function pump() {
    for (;;) {
      if (stopped || !view) return;
      // A world whose ground moved on (dropFiner) starts again: its old tiles and pictures are gone.
      const cur = deep.get(key);
      if (cur !== m) {
        if (cur) m = cur;
        else deep.set(key, (m = new Map()));
        laid.clear();
        laidFrom.clear();
        prepared.clear();
      }
      const floorCap = Math.min(floors.get(key) ?? 30, opts.finestCap?.() ?? 30);
      // DN2: moving, ask only for what the kernel can make in time (the speed cap), centred where the eye will be
      // once a level is made (aim ahead). The picture shows what covers the eye now.
      // Squares twice as wide need about twice the tiles for the same speed.
      const now = view;
      const moveCap = speedCap((view.v_m_s ?? 0) * (view.ahead ? 2 : 1), radius_m, samples, tileMs ? 1000 / tileMs : null);
      const cap = Math.min(floorCap, moveCap);
      const lead_s = tileMs ? (STACK_TILES * tileMs + layMs) / 1000 : 0;
      const ahead = { ...view, toward: aimAhead(view.toward, view.velocity ?? null, lead_s) };
      const planOf = (v: StackView, c: number) => (now.ahead ? aheadPlan(now.ahead, radius_m, samples, c) : stackPlan(v, radius_m, samples, c));
      const plan = planOf(ahead, cap);
      const wanted = cap === floorCap ? plan : planOf(view, floorCap);
      cappedAt = moveCap < floorCap && (wanted.at(-1)?.level ?? 0) > (plan.at(-1)?.level ?? 0) && plan.length ? levelSpacing(plan.at(-1)!.level, radius_m, samples) : null;
      report(now.ahead ? plan : stackPlan(view, radius_m, samples, cap));
      for (const l of plan) for (const k of l.keys) nearUsed.set(`${key}|${tileKey(k)}`, ++nearTick);
      // The first level, coarse first, with tiles still to read; else the first not yet laid.
      const need = plan.find((l) => l.keys.some(missing));
      if (need) {
        const todo = need.keys.filter(missing).slice(0, FINER_BATCH);
        const t0 = performance.now();
        const r = await session.surfaceTilesAt(system, body, todo);
        if (!r.ok) return;
        for (const t of r.tiles) {
          const tk = tileKey(t.key);
          m!.set(tk, t);
          notYet.delete(tk);
          // A level laid before this tile came (it was "not yet") is laid again with it.
          for (const [id, f] of laidFrom) if (f.keys.includes(tk) && !f.from.has(tk)) (laid.delete(id), laidFrom.delete(id));
        }
        let floor: number | null = null;
        for (const x of r.refused ?? []) floor ??= floorFromRefusal(x.why);
        if (floor !== null) floors.set(key, Math.min(floors.get(key) ?? 30, floor));
        else for (const k of todo) if (!m!.has(tileKey(k))) notYet.set(tileKey(k), performance.now() + STACK_RETRY_MS);
        if (r.tiles.length) stackTimes.record(`stack.read.L${need.level}`, (performance.now() - t0) / r.tiles.length);
        opts.measured?.({ kind: "read", level: need.level, ms: performance.now() - t0, tiles: r.tiles.length });
        if (r.tiles.length) tileMs = tileMs === null ? (performance.now() - t0) / r.tiles.length : 0.7 * tileMs + (0.3 * (performance.now() - t0)) / r.tiles.length;
        trimNear();
        continue;
      }
      // Laid again only once the eye has left the middle of what is laid at that level (hysteresis).
      const lay = plan.find((l) => !laid.has(l.id) && (now.ahead ? aheadBest(l.level).share < AHEAD_KEEP_SHARE : !covering(l.level, ahead.toward, STACK_KEEP_INNER)));
      if (!lay) {
        // Tiles refused for now under the eye: look again once they may have come.
        const soonest = Math.min(...plan.flatMap((l) => l.keys.map((k) => notYet.get(tileKey(k)) ?? Infinity)));
        if (Number.isFinite(soonest) && !retry) retry = setTimeout(() => ((retry = null), view && this_.aim(view)), Math.max(50, soonest - performance.now()));
        return;
      }
      const raw = lay.keys.map((k) => m!.get(tileKey(k))).filter((t): t is SurfaceTile => !!t);
      const unready = raw.filter((t) => !prepared.has(tileKey(t.key)));
      if (unready.length) {
        const got = await grounded(session, system, body, unready);
        for (const t of opts.stains?.length ? await inSlices(stainTilesSteps(got, opts.stains)) : got) prepared.set(tileKey(t.key), t);
      }
      const tiles = raw.map((t) => prepared.get(tileKey(t.key)) ?? t);
      // Prepared copies only for the tiles still held.
      if (prepared.size > 3 * STACK_LEVELS * STACK_TILES) for (const k of [...prepared.keys()]) if (!m!.has(k)) prepared.delete(k);
      const t0 = performance.now();
      let busy = 0;
      const [size, half] = now.ahead ? [2 * n, AHEAD_HALF_TILES] : [n, STACK_HALF_TILES];
      const steps = (function* () {
        const p = yield* composePatchSteps(tiles, lay.centre, radius_m, size, half, { east: lay.east, north: lay.north });
        // Made ready for the GPU here too, a few rows a frame, so laying it is a copy.
        return p && { ...p, normal16: yield* normal16Steps(p) };
      })();
      let s = steps.next();
      let slice = performance.now();
      while (!s.done) {
        if (performance.now() - slice > STACK_SLICE_MS) {
          busy += performance.now() - slice;
          await frame();
          if (stopped) return;
          slice = performance.now();
        }
        s = steps.next();
      }
      busy += performance.now() - slice;
      stackTimes.record("stack.lay", busy);
      layMs = 0.7 * layMs + 0.3 * (performance.now() - t0);
      stackTimes.record("stack.lay.wall", performance.now() - t0);
      opts.measured?.({ kind: "lay", level: lay.level, ms: busy, tiles: tiles.length, wall_ms: performance.now() - t0 });
      // A level with no tile at all (refused everywhere) is laid as nothing, never asked again for this centre.
      laidFrom.set(lay.id, { keys: lay.keys.map(tileKey), from: new Set(raw.map((t) => tileKey(t.key))) });
      laid.set(lay.id, s.value ?? { n: size, rgba: new Uint8Array(size * size * 4), normal: new Float32Array(size * size * 3), centre: lay.centre, east: [0, 1, 0], north: [0, 0, 1], half: 1, level: lay.level, signature: `none:${lay.id}` });
      // Keep the pictures of the live levels and a few just left (turning back is instant), no more.
      const most = now.ahead ? 2 * STACK_LEVELS : 3 * STACK_LEVELS;
      if (laid.size > most) for (const id of [...laid.keys()].slice(0, laid.size - most)) (laid.delete(id), laidFrom.delete(id));
    }
  }
  const this_ = {
    /** Where the eye looks down now (null: not close; the stack stays as last laid). */
    aim(v: StackView | null) {
      view = v;
      if (!v || stopped || running) return;
      running = pump().finally(() => (running = null));
    },
    /** Whether a level (by its id, ground-stack.ts `levelCentre`) is laid and held (the speed tests). */
    isLaid(id: string) {
      return laid.has(id);
    },
    /** Whether a level is drawn under the eye's point, clear of its eased edge (the speed tests' "ready"). */
    covers(level: number, toward: readonly number[]) {
      return !!covering(level, toward, STACK_SHOW_INNER);
    },
    /** Resolves when the reader has nothing left to do for the current aim (tests, speed tests). */
    async settled() {
      while (running) await running;
    },
    stop() {
      stopped = true;
      if (retry) clearTimeout(retry);
    },
  };
  return this_;
}
