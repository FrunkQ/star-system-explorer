// Y5b: one sky store (sky backdrop design section 3 item 1). A sky is read once per place and date, kept for the
// session, and every view draws from that one copy: the system's True and its 3D, the globe, Land, the Window, its
// sky panel and the black hole. It fills in steps, brightest first, so there is a picture at once: the stars to
// magnitude 4 (a few hundred, under a second), then to the naked-eye limit. Each step is a kernel fact
// (`sky_from_here` in its drawing form, `points`); the order is only which fact is asked for first. A view that opens
// on a place already kept gets its whole sky at once.
//
// Stars are regenerated from the seed, so nothing here is saved: memory only, oldest place dropped first, counted with
// the world pictures (picture-memory.ts). Nothing here names a particular generated star (CC6 redraws them; real
// catalogues claim slots later), so the store needs no change when either lands.

import { countPictures, overPictureBudget } from "./picture-memory.ts";

/** The band a star's light is taken in (the eye's), and the one its colour index is taken against. */
export const SKY_EYE = "V";
export const SKY_BLUE = "B";
/** The bands every kept sky carries: B and V for the stars' colour and light, Ks for the Window's infrared. */
export const SKY_BANDS = [SKY_BLUE, SKY_EYE, "Ks"] as const;
/**
 * The steps a sky fills in, faintest limit last (Vega V magnitudes). 6.5 is the naked eye's limit (5,059 stars in g3).
 * 5.5 sits between so the sky deepens as the eye adjusts, not in one jump (Alex 19 Dec: "fading in over time is fine as
 * long as it is a background task. It should look like your eyes adjusting"); it is about a third of the 6.5 read.
 */
export const SKY_STEPS = [4, 5.5, 6.5] as const;
/** The deepest sky the store reads: everything fainter is the glow's (`sky_glow` at the same limit). */
export const SKY_LIMIT = SKY_STEPS[SKY_STEPS.length - 1]!;
/**
 * Each star step, the glow and the nebulae are each asked in this many parts (`part`: for stars and nebulae the
 * octants round the observer, for the glow a run of its pixels), each one short picture read behind every click and
 * edit, then put together. The parts are exactly the one read's sky, so a click or an edit waits for one part at most, never a whole step (the naked-eye step is about 10 s in one
 * read in the cloud; an edit queued behind it, walk "body pictures", 5 Dec).
 */
export const SKY_PARTS = 8;
/** Places kept at once; the oldest shown is dropped first. */
export const SKY_PLACES = 8;
/**
 * Y5d, the dome: the glow's HEALPix resolution (3,072 pixels of about 3.7 degrees, 5 s in wasm; nside 32 is 12.5 s
 * and 1.1 MB), and the faintest galaxy listed (V; 136 galaxies in g3, read in about 3 s once the halo walk is warm).
 * The band is soft at any scale; the galaxies to 10 carry about a thousandth of the glow's light (g3, from the Sun's
 * place), so fainter ones are lost in it.
 */
export const SKY_GLOW_NSIDE = 16;
export const SKY_GALAXY_LIMIT = 10;

/** The glow of every star fainter than the sky's limit (kernel `sky_glow`), mag per square arcsecond per band. */
export interface KeptGlow {
  nside: number;
  mag_arcsec2: Record<string, Float32Array>;
  at_ms: number;
}

/** What a part of the glow says of the strands it leaves out (kernel `sky_glow` with `strands_apart`). */
export interface StrandTables {
  steps_kpc: Float32Array;
  /** Three numbers a pixel. */
  dirs: Float32Array;
  /** By pixel, step and band: the share of the pixel's own light one solar mass a cubic kiloparsec adds. */
  light: Float32Array;
  /** The strands themselves, with the first part: 8 numbers a box, 12 a bead, eight beads a box. */
  boxes?: Float32Array;
  beads?: Float32Array;
}
/** Adds up the strands' light for a picture (renderer strand-light.ts). */
export interface StrandLight {
  /** Per pixel of a part and band: the share the strands add. The parts come in order, the beads with the first. */
  add(part: StrandTables): Promise<Float32Array>;
  done(): void;
}

/** The galaxies seen from the place, brightest first (kernel `sky_from_here` with `galaxies`). */
export interface KeptGalaxies {
  n: number;
  address: string[];
  /** Galactic unit directions, three numbers a galaxy. */
  dir: Float32Array;
  half_light_arcmin: Float32Array;
  axis_ratio: Float32Array;
  position_angle_deg: Float32Array;
  /** For its card (Y5e): how far, how long its light took, and its shape in words. */
  distance_mpc: Float32Array;
  lookback_myr: Float32Array;
  morphology: string[];
  mag: Record<string, Float32Array>;
  at_ms: number;
}

/**
 * Y5n2: the glowing regions round hot young stars seen from the place, brightest first (kernel `sky_from_here` with
 * `nebulae`; sky nebulae design). Each is made from the stars that light it: a glow (99 when it has none) and a blue
 * haze as eye magnitudes with a linear colour of unit luminance, three numbers a region, and the angular radii of the
 * glow and of the dusty shell, whose V extinction through one wall dims what lies behind it.
 */
export interface KeptNebulae {
  n: number;
  address: string[];
  dir: Float32Array;
  distance_pc: Float32Array;
  phase: string[];
  age_myr: Float32Array;
  glow_radius_deg: Float32Array;
  glow_mag: Float32Array;
  glow_rgb: Float32Array;
  shell_radius_deg: Float32Array;
  shell_a_v: Float32Array;
  haze_mag: Float32Array;
  haze_rgb: Float32Array;
  /** The same through the camera recipe (light counted by its energy, 400 to 700 nm): what a long exposure shows. */
  glow_camera_mag: Float32Array;
  glow_camera_rgb: Float32Array;
  haze_camera_mag: Float32Array;
  haze_camera_rgb: Float32Array;
  /** 1 where the glow is a thin shell, bright at its rim (a planetary nebula or a supernova remnant), 0 where it fills a ball. */
  glow_shell: Uint8Array;
  /** The decoration seed (the kernel's 16 hex digits, low 32 bits): wisps only, never facts. */
  seed: Uint32Array;
  why: string[][];
  at_ms: number;
}

type M3 = [[number, number, number], [number, number, number], [number, number, number]];

/** The kept stars as columns, brightest first in V: one entry a star in each. */
export interface SkyPoints {
  n: number;
  address: string[];
  /** Galactic unit directions, three numbers a star (x toward l 0, b 0; z the north galactic pole). */
  dir: Float32Array;
  distance_pc: Float32Array;
  light_time_yr: Float32Array;
  teff_k: Float32Array;
  luminosity_lsun: Float32Array;
  double: Uint8Array;
  pinned: Uint8Array;
  /** Vega magnitudes per band, through each star's own dust. */
  mag: Record<string, Float32Array>;
}

/** One step as it arrived: stars `0..n` reach `limit_mag`; `at_ms` is when (performance clock), for the fade. */
export interface SkyStep {
  limit_mag: number;
  n: number;
  at_ms: number;
}

export interface KeptSky {
  key: string;
  /** The system asked for, and where the sky is seen from: its own place, or the Sun's when it has none. */
  observer: string | null;
  from: "system" | "sun";
  xyz_pc: [number, number, number] | null;
  /** The system's frame in the galaxy (null: none known, so the stars are laid square on its frame). */
  frame: { to_galactic: M3; evidence?: string } | null;
  /** The star of the galaxy's own it is seen from, if any: the system's, or the one it was put at. */
  star?: string;
  points: SkyPoints;
  /** The Sun's photosphere from 1 au in each band: the light that makes white read white in True. */
  sun_mag: Record<string, number>;
  steps: SkyStep[];
  limit_mag: number;
  truncated: boolean;
  /** Every step is in. */
  done: boolean;
  bytes: number;
  /** How long each step's read took, ms (the measurement readout). */
  read_ms: number[];
  /** Y5d: the dome's two facts, once a view that draws the dome has asked (the band comes last). */
  glow?: KeptGlow;
  galaxies?: KeptGalaxies;
  /** Y5n2: the glowing regions, read with the galaxies. */
  nebulae?: KeptNebulae;
}

/** What the store needs of a session: its universe, to key by, and the kernel's sky read. */
export interface SkyReader {
  readonly universe: Readonly<{ id: string; seed: string }>;
  skyFromHere(ask: Record<string, unknown>): Promise<{ ok: true; sky: unknown } | { ok: false; code: string; message: string }>;
  /** The glow (Y3); a reader without it gets no dome. */
  skyGlow?(ask: Record<string, unknown>): Promise<{ ok: true; glow: unknown } | { ok: false; code: string; message: string }>;
}

/** One `sky_from_here` read in its drawing form (`points`), as the store reads it. */
export type SkyRaw = {
  observer?: { star?: string | null; xyz_pc?: [number, number, number] };
  system_frame?: { to_galactic?: M3; evidence?: string } | null;
  points: { n: number; address: string[]; dir: number[]; distance_pc: number[]; light_time_yr: number[]; teff_k: number[]; luminosity_lsun: number[]; double: boolean[]; pinned: boolean[]; mag: Record<string, number[]> };
  sun_mag: Record<string, number>;
  limit_mag: number;
  truncated?: boolean;
};
type Raw = SkyRaw;

/**
 * A star step's parts as one read: every part's stars, brightest first in V and then by address (the kernel's own
 * order, to the columns' rounding), cut where any part was cut. Place, frame and the Sun's light are the same in every part.
 */
export function mergeParts(parts: readonly Raw[]): Raw {
  const first = parts[0];
  if (!first) throw new Error("a sky read needs at least one part");
  if (parts.length === 1) return first;
  const rows: [number, number][] = [];
  parts.forEach((p, k) => {
    for (let i = 0; i < p.points.n; i++) rows.push([k, i]);
  });
  const eye = (r: [number, number]) => parts[r[0]]!.points.mag[SKY_EYE]?.[r[1]] ?? 99;
  const addr = (r: [number, number]) => parts[r[0]]!.points.address[r[1]]!;
  rows.sort((a, b) => eye(a) - eye(b) || (addr(a) < addr(b) ? -1 : addr(a) > addr(b) ? 1 : 0));
  const col = <T>(f: (p: Raw["points"]) => T[]) => rows.map(([k, i]) => f(parts[k]!.points)[i]!);
  const dir = rows.flatMap(([k, i]) => parts[k]!.points.dir.slice(3 * i, 3 * i + 3));
  const mag = Object.fromEntries(Object.keys(first.points.mag).map((b) => [b, col((p) => p.mag[b] ?? [])]));
  return {
    ...first,
    points: { n: rows.length, address: col((p) => p.address), dir, distance_pc: col((p) => p.distance_pc), light_time_yr: col((p) => p.light_time_yr), teff_k: col((p) => p.teff_k), luminosity_lsun: col((p) => p.luminosity_lsun), double: col((p) => p.double), pinned: col((p) => p.pinned), mag },
    truncated: parts.some((p) => !!p.truncated),
  };
}

/** The kernel's columns as typed arrays. */
export function readPoints(p: Raw["points"]): SkyPoints {
  return {
    n: p.n,
    address: p.address,
    dir: Float32Array.from(p.dir),
    distance_pc: Float32Array.from(p.distance_pc),
    light_time_yr: Float32Array.from(p.light_time_yr),
    teff_k: Float32Array.from(p.teff_k),
    luminosity_lsun: Float32Array.from(p.luminosity_lsun),
    double: Uint8Array.from(p.double, (x) => (x ? 1 : 0)),
    pinned: Uint8Array.from(p.pinned, (x) => (x ? 1 : 0)),
    mag: Object.fromEntries(Object.entries(p.mag).map(([b, v]) => [b, Float32Array.from(v)])),
  };
}

type RawGalaxy = { address: string; dir: number[]; half_light_arcmin?: number; axis_ratio?: number; position_angle_deg?: number; distance_mpc?: number; lookback_myr?: number; morphology?: unknown; magnitudes?: { band: string; m_vega: number }[] };

/** The kernel's galaxy list as columns (only what the dome and a press need). */
export function readGalaxies(list: RawGalaxy[], bands: readonly string[], at_ms: number): KeptGalaxies {
  const n = list.length;
  const mag: Record<string, Float32Array> = {};
  for (const b of bands) mag[b] = Float32Array.from(list, (g) => g.magnitudes?.find((m) => m.band === b)?.m_vega ?? 99);
  return {
    n,
    address: list.map((g) => g.address),
    dir: Float32Array.from(list.flatMap((g) => [g.dir[0] ?? 0, g.dir[1] ?? 0, g.dir[2] ?? 0])),
    half_light_arcmin: Float32Array.from(list, (g) => g.half_light_arcmin ?? 0),
    axis_ratio: Float32Array.from(list, (g) => g.axis_ratio ?? 1),
    position_angle_deg: Float32Array.from(list, (g) => g.position_angle_deg ?? 0),
    distance_mpc: Float32Array.from(list, (g) => g.distance_mpc ?? 0),
    lookback_myr: Float32Array.from(list, (g) => g.lookback_myr ?? 0),
    morphology: list.map((g) => (typeof g.morphology === "string" ? g.morphology : "")),
    mag,
    at_ms,
  };
}

type Seen = { mag: number; rgb: number[] } | null | undefined;
type RawNebula = { address: string; dir: number[]; mag?: number; shape?: string; distance_pc?: number; phase?: string; age_myr?: number; glow_radius_deg?: number; glow?: Seen; shell_radius_deg?: number; shell_a_v?: number; haze?: Seen; glow_camera?: Seen; haze_camera?: Seen; seed?: string; why?: string[] };

/** The kernel's nebula list as columns. */
export function readNebulae(list: RawNebula[], at_ms: number): KeptNebulae {
  const rgb = (s: Seen) => (s && Array.isArray(s.rgb) ? [s.rgb[0] ?? 0, s.rgb[1] ?? 0, s.rgb[2] ?? 0] : [0, 0, 0]);
  return {
    n: list.length,
    address: list.map((x) => x.address),
    dir: Float32Array.from(list.flatMap((x) => [x.dir[0] ?? 0, x.dir[1] ?? 0, x.dir[2] ?? 0])),
    distance_pc: Float32Array.from(list, (x) => x.distance_pc ?? 0),
    phase: list.map((x) => x.phase ?? ""),
    age_myr: Float32Array.from(list, (x) => x.age_myr ?? 0),
    glow_radius_deg: Float32Array.from(list, (x) => x.glow_radius_deg ?? 0),
    glow_mag: Float32Array.from(list, (x) => x.glow?.mag ?? 99),
    glow_rgb: Float32Array.from(list.flatMap((x) => rgb(x.glow))),
    shell_radius_deg: Float32Array.from(list, (x) => x.shell_radius_deg ?? 0),
    shell_a_v: Float32Array.from(list, (x) => x.shell_a_v ?? 0),
    haze_mag: Float32Array.from(list, (x) => x.haze?.mag ?? 99),
    haze_rgb: Float32Array.from(list.flatMap((x) => rgb(x.haze))),
    glow_camera_mag: Float32Array.from(list, (x) => x.glow_camera?.mag ?? 99),
    glow_camera_rgb: Float32Array.from(list.flatMap((x) => rgb(x.glow_camera))),
    haze_camera_mag: Float32Array.from(list, (x) => x.haze_camera?.mag ?? 99),
    haze_camera_rgb: Float32Array.from(list.flatMap((x) => rgb(x.haze_camera))),
    glow_shell: Uint8Array.from(list, (x) => (x.shape === "shell" ? 1 : 0)),
    seed: Uint32Array.from(list, (x) => parseInt((x.seed ?? "0").slice(-8), 16) >>> 0),
    why: list.map((x) => (Array.isArray(x.why) ? x.why.filter((w) => typeof w === "string") : [])),
    at_ms,
  };
}

function bytesOf(p: SkyPoints): number {
  let b = p.dir.byteLength + p.distance_pc.byteLength + p.light_time_yr.byteLength + p.teff_k.byteLength + p.luminosity_lsun.byteLength + p.double.byteLength + p.pinned.byteLength;
  for (const v of Object.values(p.mag)) b += v.byteLength;
  for (const a of p.address) b += a.length * 2 + 16;
  return b;
}

function domeBytes(k: KeptSky): number {
  let b = 0;
  for (const v of Object.values(k.glow?.mag_arcsec2 ?? {})) b += v.byteLength;
  const g = k.galaxies;
  if (g) {
    b += g.dir.byteLength + g.half_light_arcmin.byteLength * 5;
    for (const m of g.morphology) b += m.length * 2 + 16;
    for (const v of Object.values(g.mag)) b += v.byteLength;
    for (const a of g.address) b += a.length * 2 + 16;
  }
  const n = k.nebulae;
  if (n) {
    b += n.dir.byteLength * 5 + n.distance_pc.byteLength * 11;
    for (const a of n.address) b += a.length * 2 + 16;
    for (const w of n.why) for (const x of w) b += x.length * 2 + 16;
  }
  return b;
}

/** The star a step's fade belongs to: the first step whose stars include `i`. */
export function stepOf(steps: readonly SkyStep[], i: number): number {
  for (let s = 0; s < steps.length; s++) if (i < steps[s]!.n) return s;
  return steps.length - 1;
}

type Listener = (sky: KeptSky) => void;
/** When a read runs: with what the page waits for, after that but ahead of the world pictures, or behind them all. */
type SkyTurn = "soon" | "first" | "behind";
const now = () => (typeof performance !== "undefined" ? performance.now() : 0);

type GlowRun = { nside: number; bands: { band: string; mag_arcsec2: number[] }[]; strands?: StrandTables };

export class SkyStore {
  /**
   * Opens what adds up the glow's strands off the kernel (the renderer sets it); null, or an answer of null where
   * there is no graphics card for it, and the kernel reads them itself.
   */
  strandLight: (() => Promise<StrandLight | null>) | null = null;
  #kept = new Map<string, KeptSky>();
  #reading = new Map<string, Promise<void>>();
  #listeners = new Map<string, Set<Listener>>();

  static key(r: SkyReader, observer: string | null): string {
    return `${r.universe.id}|${r.universe.seed}|${observer ?? "sun"}`;
  }

  /** The sky kept for a place, if any (no read). */
  peek(r: SkyReader, observer: string | null): KeptSky | undefined {
    return this.#kept.get(SkyStore.key(r, observer));
  }

  /**
   * The sky from a system (or the Sun's place for null): `on` hears it now if any is kept, then again as each step
   * arrives. Reads only what is not kept yet, once for every view that asks. `soon`: in its turn with what the page is
   * waiting for, and straight to `upTo` with no brighter step first; `first`: behind that, ahead of the world pictures;
   * else it waits behind every picture. Returns the call
   * that stops listening.
   */
  read(r: SkyReader, observer: string | null, on: Listener, opts: { onError?: (message: string) => void; upTo?: number; dome?: boolean; soon?: boolean; first?: boolean } = {}): () => void {
    const key = SkyStore.key(r, observer);
    let set = this.#listeners.get(key);
    if (!set) this.#listeners.set(key, (set = new Set()));
    set.add(on);
    const hit = this.#kept.get(key);
    if (hit) {
      this.#touch(key);
      on(hit);
    }
    this.#want(r, observer, key, opts.upTo ?? SKY_LIMIT, !!opts.dome, opts.soon ? "soon" : opts.first ? "first" : "behind", opts.onError);
    return () => void set!.delete(on);
  }

  /** The sky from a place once it reaches `limit` (a view that draws only the whole sky, not its steps). */
  until(r: SkyReader, observer: string | null, limit: number = SKY_LIMIT, soon = false, first = false): Promise<KeptSky> {
    return new Promise((ok, no) => {
      let done = false;
      let stop: (() => void) | undefined;
      const end = () => void ((done = true), stop?.());
      stop = this.read(r, observer, (k) => void (!done && k.limit_mag >= limit && (end(), ok(k))), { upTo: limit, soon, first, onError: (m) => void (end(), no(new Error(m))) });
      if (done) stop();
    });
  }

  /** Read what is missing up to `upTo` (and the dome, once the stars are whole), once: a read already going is waited for, then asked again. */
  #want(r: SkyReader, observer: string | null, key: string, upTo: number, dome: boolean, turn: SkyTurn, onError?: (message: string) => void): void {
    const hit = this.#kept.get(key);
    const domeDue = dome && upTo >= SKY_LIMIT && !!r.skyGlow && !(hit?.galaxies && hit.nebulae);
    if (hit && hit.limit_mag >= upTo && !domeDue) return;
    // One wanted now does not wait for one that waits for a quiet moment: that may be a long time coming.
    const going = turn === "behind" ? key : `${key}|${turn}`;
    const busy = this.#reading.get(going) ?? (turn === "behind" ? this.#reading.get(`${key}|first`) : undefined);
    if (busy) return void busy.then(() => this.#want(r, observer, key, upTo, dome, turn, onError));
    // A view that stops listening (its screen closed) stops the reads still to come: each is seconds of kernel time
    // on a slow device, and a later view that asks picks up from what is kept.
    const p = this.#fill(r, observer, key, upTo, turn)
      .then(() => (domeDue && this.#heard(key) ? this.#fillDome(r, observer, key, turn === "soon") : undefined))
      .catch((e: unknown) => onError?.(e instanceof Error ? e.message : String(e)))
      .finally(() => this.#reading.delete(going));
    this.#reading.set(going, p);
  }

  /** The whole sky from a place: stars, glow, galaxies and nebulae (or as much of the dome as `has` asks for). */
  untilDome(r: SkyReader, observer: string | null, has: (k: KeptSky) => boolean = (k) => !!k.nebulae, soon = false): Promise<KeptSky> {
    return new Promise((ok, no) => {
      let done = false;
      let stop: (() => void) | undefined;
      const end = () => void ((done = true), stop?.());
      stop = this.read(r, observer, (k) => void (!done && has(k) && (end(), ok(k))), { dome: true, soon, onError: (m) => void (end(), no(new Error(m))) });
      if (done) stop();
    });
  }

  /** The bytes every kept sky holds. */
  bytes(): number {
    let b = 0;
    for (const s of this.#kept.values()) b += s.bytes;
    return b;
  }

  /** Forget every kept sky (a new universe, or a star catalogued or visited changes what the sky holds). */
  clear(): void {
    this.#kept.clear();
  }

  /** Is any view still listening for this place? */
  #heard(key: string): boolean {
    return (this.#listeners.get(key)?.size ?? 0) > 0;
  }

  #touch(key: string) {
    const s = this.#kept.get(key);
    if (!s) return;
    this.#kept.delete(key);
    this.#kept.set(key, s);
  }

  /** Replace a place's kept sky, drop the oldest over the limits, and tell its listeners. */
  #keep(key: string, kept: KeptSky): void {
    this.#kept.delete(key);
    this.#kept.set(key, kept);
    while (this.#kept.size > SKY_PLACES || (this.#kept.size > 1 && overPictureBudget())) this.#kept.delete(this.#kept.keys().next().value!);
    for (const l of this.#listeners.get(key) ?? []) l(kept);
  }

  /**
   * Y5d: the dome's facts, after the stars: the glow of every star fainter than the limit at the same place, then the
   * galaxies. A system seen from the Sun's place shares the Sun's dome, read once.
   */
  async #fillDome(r: SkyReader, observer: string | null, key: string, soon: boolean): Promise<void> {
    const lane = soon ? {} : { behind: true };
    const have = this.#kept.get(key);
    if (!have || (have.galaxies && have.nebulae) || !r.skyGlow) return;
    if (have.from === "sun" && observer !== null) {
      const sun = await this.untilDome(r, null, (k) => !!k.galaxies, soon);
      this.#keep(key, { ...(this.#kept.get(key) ?? have), glow: sun.glow!, galaxies: sun.galaxies!, ...(sun.nebulae ? { nebulae: sun.nebulae } : {}) });
      if (sun.nebulae || !this.#heard(key)) return;
      const withNebulae = await this.untilDome(r, null, undefined, soon);
      return this.#keep(key, { ...(this.#kept.get(key) ?? have), nebulae: withNebulae.nebulae! });
    }
    const bands = [SKY_BLUE, SKY_EYE];
    let kept = have;
    if (!kept.glow) {
      const ask = { ...lane, ...(kept.xyz_pc ? { position_pc: kept.xyz_pc } : {}), limit_mag: SKY_LIMIT, band: SKY_EYE, bands, nside: SKY_GLOW_NSIDE };
      const runs = (await this.#glowOnGpu(r, ask)) ?? (await glowRuns(r, ask));
      const glow: KeptGlow = { nside: runs[0]!.nside, mag_arcsec2: Object.fromEntries(runs[0]!.bands.map((b, i) => [b.band, Float32Array.from(runs.flatMap((g) => g.bands[i]!.mag_arcsec2))])), at_ms: now() };
      kept = { ...(this.#kept.get(key) ?? kept), glow };
      kept.bytes = bytesOf(kept.points) + domeBytes(kept);
      this.#keep(key, kept);
    }
    if (!this.#heard(key)) return;
    if (!kept.galaxies) {
      const s = await r.skyFromHere({ ...lane, ...(kept.from === "system" && observer ? { observer } : {}), limit_mag: SKY_GALAXY_LIMIT, band: SKY_EYE, bands, stars: false, galaxies: true });
      if (!s.ok) throw new Error(s.message);
      const list = ((s.sky as { galaxies?: RawGalaxy[] }).galaxies ?? []).filter((g) => Array.isArray(g.dir));
      kept = { ...(this.#kept.get(key) ?? kept), galaxies: readGalaxies(list, bands, now()) };
      kept.bytes = bytesOf(kept.points) + domeBytes(kept);
      this.#keep(key, kept);
    }
    // Y5n2: the glowing regions last, on their own read (about as long as the naked-eye stars'), so the band and
    // galaxies are not held back for them; the dome is baked again when they come.
    if (!this.#heard(key)) return;
    const nebulae: RawNebula[] = [];
    const from = kept.from === "system" && observer ? { observer } : {};
    for (const n of await eachPart(!soon, (part) => r.skyFromHere({ ...lane, ...from, limit_mag: SKY_GALAXY_LIMIT, band: SKY_EYE, bands, stars: false, galaxies: false, nebulae: true, part }))) {
      if (!n.ok) throw new Error(n.message);
      nebulae.push(...((n.sky as { nebulae?: RawNebula[] }).nebulae ?? []).filter((x) => Array.isArray(x.dir)));
    }
    // Brightest first, then by address: the kernel's own order in one read.
    nebulae.sort((a, b) => (a.mag ?? 99) - (b.mag ?? 99) || (a.address < b.address ? -1 : a.address > b.address ? 1 : 0));
    kept = { ...(this.#kept.get(key) ?? kept), nebulae: readNebulae(nebulae, now()) };
    kept.bytes = bytesOf(kept.points) + domeBytes(kept);
    this.#keep(key, kept);
  }

  /** The glow with its strands added up by `strandLight`; null where it cannot, for the kernel's own. */
  async #glowOnGpu(r: SkyReader, ask: Record<string, unknown>): Promise<GlowRun[] | null> {
    const gpu = (await this.strandLight?.().catch(() => null)) ?? null;
    if (!gpu) return (this.strandLight = null);
    try {
      return await glowRuns(r, { ...ask, strands_apart: true }, async (run) => {
        if (!(run.strands?.light instanceof Float32Array)) throw new Error("the kernel gave no strands");
        const adds = await gpu.add(run.strands);
        run.bands.forEach((b, i) => (b.mag_arcsec2 = b.mag_arcsec2.map((m, p) => m - 2.5 * Math.log10(1 + adds[p * run.bands.length + i]!))));
      });
    } catch (e) {
      console.warn(`the glow's strands are left to the kernel: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    } finally {
      gpu.done();
    }
  }

  async #fill(r: SkyReader, observer: string | null, key: string, upTo: number, turn: SkyTurn): Promise<void> {
    const soon = turn === "soon";
    const have = this.#kept.get(key);
    let from: "system" | "sun" = have?.from ?? (observer ? "system" : "sun");
    let reached = have?.limit_mag ?? -Infinity;
    for (const limit of SKY_STEPS) {
      // Steps in order until one covers `upTo` (a view asking for 5 gets the 6.5 step, and cuts it).
      if (reached >= upTo) break;
      if (reached >= limit || (soon && limit < upTo)) continue;
      if (reached > -Infinity && !this.#heard(key)) break;
      reached = limit;
      const ask = { ...(soon ? {} : { behind: turn === "first" ? turn : true }), limit_mag: limit, band: SKY_EYE, bands: [...SKY_BANDS], galaxies: false, points: true };
      const t0 = now();
      const prev = this.#kept.get(key);
      let kept: KeptSky;
      const res = from === "system" ? await inParts(r, { ...ask, observer }) : null;
      // A system with no place in the galaxy yet (the Solar System has the Sun's): the Sun's sky, laid square (fudge register). Every such
      // system shares the one kept copy of the Sun's sky, read once.
      if (res && !res.ok) from = "sun";
      if (from === "sun" && observer !== null) {
        const sun = await this.until(r, null, limit, soon, turn === "first");
        kept = { ...sun, key, observer, from, steps: [...(prev?.steps ?? []), { limit_mag: limit, n: sun.points.n, at_ms: now() }], limit_mag: sun.limit_mag, done: sun.limit_mag >= SKY_LIMIT, read_ms: [...(prev?.read_ms ?? []), Math.round(now() - t0)], bytes: 0 };
      } else {
        const got = res ?? (await inParts(r, ask));
        if (!got.ok) throw new Error(got.message);
        const raw = got.sky as Raw;
        const ms = now() - t0;
        const points = readPoints(raw.points);
        kept = {
          key,
          observer,
          from,
          xyz_pc: raw.observer?.xyz_pc ?? null,
          ...(raw.observer?.star ? { star: raw.observer.star } : {}),
          frame: raw.system_frame && Array.isArray(raw.system_frame.to_galactic) ? { to_galactic: raw.system_frame.to_galactic, ...(raw.system_frame.evidence ? { evidence: raw.system_frame.evidence } : {}) } : null,
          points,
          sun_mag: raw.sun_mag,
          steps: [...(prev?.steps ?? []), { limit_mag: limit, n: points.n, at_ms: now() }],
          limit_mag: limit,
          truncated: !!raw.truncated,
          done: limit >= SKY_LIMIT,
          bytes: bytesOf(points),
          read_ms: [...(prev?.read_ms ?? []), Math.round(ms)],
        };
      }
      // One read beside this, wanted sooner, may have more by now, its glow and galaxies too: what is kept never grows less.
      const by_now = this.#kept.get(key);
      if (by_now && by_now.limit_mag >= kept.limit_mag) kept = by_now;
      reached = kept.limit_mag;
      if (kept !== by_now) this.#keep(key, by_now ? { ...kept, ...(by_now.glow ? { glow: by_now.glow } : {}), ...(by_now.galaxies ? { galaxies: by_now.galaxies } : {}), ...(by_now.nebulae ? { nebulae: by_now.nebulae } : {}) } : kept);
    }
  }
}

/**
 * The parts in their order. Behind clicks and edits they are all asked at once, and go side by side where the kernel has
 * workers. In their turn with clicks they are asked one by one, so that a click waits for one part and not for the sky.
 */
async function eachPart<T>(behind: boolean, read: (part: number) => Promise<T>, from = 0): Promise<T[]> {
  const parts = Array.from({ length: SKY_PARTS - from }, (_, i) => from + i);
  if (behind) return Promise.all(parts.map(read));
  const got: T[] = [];
  for (const part of parts) got.push(await read(part));
  return got;
}

/** The glow in `SKY_PARTS` parts, each the next run of the map's pixels, so they are laid end to end. */
async function glowRuns(r: SkyReader, ask: Record<string, unknown>, each?: (run: GlowRun) => Promise<void>): Promise<GlowRun[]> {
  const runs: GlowRun[] = [];
  const read = (part: number) => r.skyGlow!({ ...ask, part });
  const add = async (g: Awaited<ReturnType<typeof read>>) => {
    if (!g.ok) throw new Error(g.message);
    const run = g.glow as GlowRun;
    await each?.(run);
    runs.push(run);
  };
  // Where something is done with each, the first shows whether it can be.
  if (each) await add(await read(0));
  for (const g of await eachPart(!!ask.behind, read, runs.length)) await add(g);
  return runs;
}

/** One star step, asked in `SKY_PARTS` parts (each behind clicks and edits) and merged. */
async function inParts(r: SkyReader, ask: Record<string, unknown>): Promise<{ ok: true; sky: Raw } | { ok: false; code: string; message: string }> {
  const parts: Raw[] = [];
  const read = (part: number) => r.skyFromHere({ ...ask, part });
  // Not every system has a place to see from: the first part alone says so.
  const first = ask.observer ? [await read(0)] : [];
  if (first[0] && !first[0].ok) return first[0];
  for (const got of [...first, ...(await eachPart(!!ask.behind, read, first.length))]) {
    if (!got.ok) return got;
    parts.push(got.sky as Raw);
  }
  return { ok: true, sky: mergeParts(parts) };
}

/** The one store for the page. */
export const skyStore = new SkyStore();
countPictures("sky", () => skyStore.bytes());

/**
 * A star's light at the eye in a band as a share of the Sun's from 1 au in that band (the light that makes white read
 * white in True): 10^(−0.4 (m − m_sun)). Both magnitudes are the kernel's, through the same blackbody sum, so this
 * is a ratio of two kernel facts and no light is worked out here.
 */
export function shareOfSun(mag: number, sun_mag: number): number {
  return Math.pow(10, -0.4 * (mag - sun_mag));
}
