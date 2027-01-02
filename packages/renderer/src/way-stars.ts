// The real stars on the way in to a system (GZ7, the Local stars rung): from a few thousand parsecs out down to the
// system's edge, every star the kernel lists as seen from the way, each at its own place, so the camera flies in among
// them and they pass it. They are drawn in the galaxy's own picture (Galaxy3D), as one light cloud of points under the
// same meter, so the galaxy's light and its stars are one scene with no join between them.
//
// Nothing here is invented: the stars are `sky_from_here`'s, asked for from places along the way (a far eye sees only
// the brightest, a near one the faint ones close by) and from the system itself (the very stars System True then has
// behind it), and `local_stars`' for every star within a few parsecs, however faint. The same star found twice is one
// star, by its address. Presentation only: never read by physics, never in the state hash.
import { constant, mergeParts, SKY_BLUE, SKY_EYE, SKY_PARTS, shareOfSun, skyStore, skyToGalaxy, turnBy, turnThen, readLocalStars, tempFromBV, type KeptSky, type LocalStar, type SkyRaw, type ViewSession } from "../../ui-contract/src/index.ts";
import type { LightCloud } from "./gpu-light-cloud.ts";
import type { Vec3 } from "./frames.ts";
import { luxOfStar, starLuxAtTop } from "./lights.ts";
import { glareLadder, glareTotal } from "./finish-glare.ts";
import { LONG_CLIP, LONG_STARS, starTint } from "./stars-behind.ts";
import { DOME_LONG_WHITE } from "./sky-dome.ts";

/** How far from the system the eye stands for each read on the way, pc: nearest first, each about four times the one before, so a star
 * that comes into sight on the way is on the list by the time the camera is where it can be seen. */
export const WAY_EYES_PC = [25, 80, 300, 1200] as const;
/** How faint a star is listed from there, V: a little brighter than the eye's limit (6.5), which takes several times as long. */
export const WAY_LIMIT = 5.5;
/** Every star this near the system, however faint, pc. */
export const WAY_NEAR_PC = 20;
/** The most of those listed. */
const WAY_NEAR_MOST = 5000;

/** Stars about a target: places in parsecs from it (the galaxy's own axes: x and y in the disc, z its pole), and the
 * light each gives at one parsec, lux in red, green and blue. */
export interface WayStars {
  key: string;
  n: number;
  address: string[];
  at_pc: Float32Array;
  lux_1pc: Float32Array;
  /** The target's own light at a parsec. */
  target_lux: Vec3;
}

/** One list of stars as seen from a place: what `sky_from_here` gives in its drawing form. `dir` runs from the eye to
 * the star along the galaxy's own axes. */
export interface SeenFromPlace {
  xyz_pc: Vec3;
  address: readonly string[];
  dir: ArrayLike<number>;
  distance_pc: ArrayLike<number>;
  mag: Readonly<Record<string, ArrayLike<number>>>;
  sun_mag_v: number;
}

/** The target's own star or stars: power in Suns and temperature. */
export interface WayTarget {
  luminosity_lsun: number;
  teff_k: number;
}

const PC_M = constant("pc");
const PC_AU = constant("pc") / constant("au");
/** A star's light at a parsec, lux, from its power and temperature (no dust: it is near). */
export const luxAtPc = (s: WayTarget) => starLuxAtTop((s.luminosity_lsun * constant("L_sun")) / (4 * Math.PI * PC_M * PC_M), s.teff_k);
/** The Sun's, where a system's own star is not known. */
const sunAtPc = () => luxOfStar() / (PC_AU * PC_AU);

/**
 * One list out of several, about `target_pc` (galactocentric). `seen` in order of trust: the first to hold a star says
 * how bright it is (its own dust along the way), so give the nearest eye first. `near` is about the target already, in its
 * own axes (x toward the galaxy's centre), and only adds what no eye listed. The target's own light is at the middle.
 */
export function wayStars(key: string, target_pc: Vec3, seen: readonly SeenFromPlace[], near: readonly LocalStar[] = [], own: readonly WayTarget[] = []): WayStars {
  const have = new Set<string>();
  const address: string[] = [];
  const at: number[] = [];
  const lux: number[] = [];
  const add = (a: string, x: number, y: number, z: number, lum: number, teff: number) => {
    if (have.has(a) || !(lum > 0)) return;
    have.add(a);
    address.push(a);
    at.push(x, y, z);
    const c = starTint(teff);
    lux.push(lum * c[0], lum * c[1], lum * c[2]);
  };
  const light = own.length ? own : [null];
  const target_lux: Vec3 = [0, 0, 0];
  for (const s of light) {
    const c = starTint(s ? s.teff_k : constant("T_sun"));
    for (let k = 0; k < 3; k++) target_lux[k]! += (s ? luxAtPc(s) : sunAtPc()) * c[k]!;
  }
  // The star of the system is the target itself, not a neighbour.
  for (const s of near) if (s.centre) have.add(s.address);
  const sun1 = luxOfStar();
  for (const s of seen) {
    const V = s.mag[SKY_EYE];
    const B = s.mag[SKY_BLUE];
    if (!V) continue;
    const turn = skyToGalaxy(s.xyz_pc);
    const [ox, oy, oz] = [s.xyz_pc[0] - target_pc[0], s.xyz_pc[1] - target_pc[1], s.xyz_pc[2] - target_pc[2]];
    for (let i = 0; i < s.address.length; i++) {
      const d = s.distance_pc[i]!;
      const [x, y, z] = turnBy(turn, [s.dir[3 * i]!, s.dir[3 * i + 1]!, s.dir[3 * i + 2]!]);
      add(s.address[i]!, ox + x * d, oy + y * d, oz + z * d, sun1 * shareOfSun(V[i]!, s.sun_mag_v) * d * d, tempFromBV(B ? B[i]! - V[i]! : 0.65));
    }
  }
  const here = skyToGalaxy(target_pc);
  for (const s of near) add(s.address, ...turnBy(here, s.xyz_pc), luxAtPc(s), s.teff_k);
  return { key, n: address.length, target_lux, address, at_pc: Float32Array.from(at), lux_1pc: Float32Array.from(lux) };
}

export type WayReader = Pick<ViewSession, "universe" | "skyFromHere" | "skyAt" | "localStars">;

/** Where a system is in its galaxy, and which way its own axes lie there: at its own star or the one it
 * was put at (its star slot, GZ13); or, for a system with neither, at the Sun's place, where its sky is
 * seen from everywhere else. */
export interface WayPlace {
  pc: Vec3;
  from: KeptSky["from"];
  /** The star of the galaxy's own that it is, which is not drawn again as a neighbour. */
  star?: string;
  /** The system's axes to the galaxy's own, those `pc` is along. One with no frame known is laid square on its sky's. */
  to_galaxy: NonNullable<KeptSky["frame"]>["to_galactic"];
}
const lies = (pc: Vec3, frame: { to_galactic?: WayPlace["to_galaxy"] } | null | undefined): WayPlace["to_galaxy"] => (frame?.to_galactic ? turnThen(skyToGalaxy(pc), frame.to_galactic) : skyToGalaxy(pc));
export async function wayPlace(s: WayReader, system: string): Promise<WayPlace | null> {
  const kept = skyStore.peek(s, system);
  if (kept?.xyz_pc && kept.from === "system") return { pc: kept.xyz_pc, from: "system", ...(kept.star ? { star: kept.star } : {}), to_galaxy: lies(kept.xyz_pc, kept.frame) };
  // The same read as the store's, asked for no stars and in its turn: the store's own waits behind every picture.
  const read = async (observer?: string) => {
    const got = await s.skyFromHere({ limit_mag: NO_STARS, band: SKY_EYE, bands: [SKY_EYE], galaxies: false, points: true, ...(observer ? { observer } : {}) });
    const raw = got.ok ? (got.sky as unknown as SkyRaw) : null;
    const at = raw?.observer;
    return at?.xyz_pc ? { pc: at.xyz_pc, ...(at.star ? { star: at.star } : {}), to_galaxy: lies(at.xyz_pc, raw!.system_frame) } : null;
  };
  const own = await read(system);
  if (own) return { ...own, from: "system" };
  const sun = await read();
  return sun ? { ...sun, from: "sun" } : null;
}
/** A limit brighter than any star: a sky read that only says where it is from. */
const NO_STARS = -8;

const seenOf = (raw: SkyRaw, xyz: Vec3): SeenFromPlace => ({ xyz_pc: xyz, address: raw.points.address, dir: raw.points.dir, distance_pc: raw.points.distance_pc, mag: raw.points.mag, sun_mag_v: raw.sun_mag[SKY_EYE] ?? 0 });

/**
 * The stars on the way in to a system. `toward(width_m)` is the line of sight, target to eye, where the picture is that
 * wide (the journey's own), in the galaxy's axes; `half_tan` the tangent of half the field of view. Null: only the stars the
 * place's own sky has, for a hand that may come in from anywhere.
 */
export async function readWayStars(s: WayReader, system: string, place: WayPlace, toward: ((width_m: number) => Vec3) | null, half_tan: number): Promise<WayStars> {
  const near = await s.localStars?.({ ...(place.star ? { centre: place.star } : {}), radius_pc: WAY_NEAR_PC, limit: WAY_NEAR_MOST });
  const list = near?.ok ? (readLocalStars(near.local)?.stars ?? []) : [];
  const seen: SeenFromPlace[] = [];
  // The system's own sky, read into the app's store in its turn if it is not there yet: the system's own screen shows it at
  // the end of the way in. Read here for the way alone, it was read again there, behind every picture, and the last seconds
  // of the zoom had no stars (27 Dec 2026).
  const kept = await skyStore.until(s, system, WAY_LIMIT, true).catch(() => undefined);
  const own = kept && kept.from === place.from && kept.limit_mag >= WAY_LIMIT ? kept : null;
  if (own) seen.push({ xyz_pc: place.pc, address: own.points.address, dir: own.points.dir, distance_pc: own.points.distance_pc, mag: own.points.mag, sun_mag_v: own.sun_mag[SKY_EYE] ?? 0 });
  for (const d of toward ? (own ? WAY_EYES_PC : [0, ...WAY_EYES_PC]) : own ? [] : [0]) {
    const to = !toward ? ([0, 0, 1] as Vec3) : toward(2 * Math.max(d, 1) * PC_M * half_tan);
    // To the parsec, so the same way in is the same read again.
    const eye: Vec3 = d > 0 ? [Math.round(place.pc[0] + to[0] * d), Math.round(place.pc[1] + to[1] * d), Math.round(place.pc[2] + to[2] * d)] : place.pc;
    const parts = await Promise.all(Array.from({ length: SKY_PARTS }, (_, part) => s.skyAt?.({ position_pc: eye, limit_mag: WAY_LIMIT, part })));
    const got = parts.flatMap((g) => (g?.ok ? [g.sky as unknown as SkyRaw] : []));
    if (got.length) seen.push(seenOf(mergeParts(got), eye));
  }
  const centre = list.find((x) => x.centre);
  return wayStars(`way:${s.universe.id}:${s.universe.seed}:${system}`, place.pc, seen, list, centre ? [centre] : []);
}

/**
 * The stars as light clouds in the galaxy's picture (kiloparsecs), seen by an eye `eye_kpc` from the target: the
 * neighbours, each no brighter than a long exposure's brightest, and the target itself, which goes on brightening until
 * the finish's glare makes it the sun the system's own screen then shows.
 */
export function wayClouds(w: WayStars, eye_kpc: Vec3, scale: number, pixel_sr: number): LightCloud[] {
  let g = clouds.get(w);
  if (!g) {
    const most = Math.max(...w.target_lux, 1e-30);
    // Light at a kiloparsec: a millionth of that at a parsec.
    clouds.set(w, (g = { points: w.at_pc.map((x) => x / 1e3), points_rgb: w.lux_1pc.map((x) => x / 1e6), tint: Float32Array.from(w.target_lux, (x) => x / most), lux: most / 1e6 }));
  }
  const all: LightCloud = { key: w.key, at: NONE, sigma: NONE, rgb: NONE, points: g.points, points_rgb: g.points_rgb, points_most: LONG_CLIP, points_least: (wayLeast(Math.hypot(...eye_kpc) * 1e3) * scale) / pixel_sr, origin: eye_kpc, scale, pixel_sr };
  // The target as a soft spot a pixel or so across, not one pixel: that one's glare beats as it passes from pixel to pixel.
  const d2 = eye_kpc[0] ** 2 + eye_kpc[1] ** 2 + eye_kpc[2] ** 2;
  if (!(d2 > 0)) return [all];
  const full = ((g.lux / d2) * scale) / pixel_sr;
  const light = (full * TARGET_CLIP) / (full + TARGET_CLIP);
  const px = Math.sqrt(d2 * pixel_sr);
  const spot = (name: string, sigma_px: number, of: number): LightCloud => ({ key: `${w.key}:target${name}`, at: MIDDLE, sigma: ONE, rgb: g!.tint, size: px * sigma_px, origin: eye_kpc, scale: of / (2 * Math.PI * sigma_px ** 2), pixel_sr });
  // Its glare is drawn here, in the finish's own steps, and the spot is kept too dim for the finish to glare it again: the
  // finish reads its glare from small copies of the picture, where so small a light swells and shrinks as it crosses their
  // pixels (measured by a sixth, several times a second: the Sun pulsed on the way in).
  const glare = glareLadder((Math.sqrt(pixel_sr) * 180) / Math.PI);
  return [all, spot("", SPOT_PX, Math.min(light * (1 - glareTotal(glare)), SPOT_MOST)), ...glare.map((r, k) => spot(`:glare${k}`, Math.hypot(r.sigma_px, SPOT_PX), light * r.weight))];
}
/** From how far off, parsecs, the listed stars fainter than `WAY_LIMIT` begin to show, and where all of them do. */
const FAINT_PC = [80, 12] as const;
/** The Sun's magnitude from an astronomical unit, V (Willmer 2018), and the faintest shown close in. */
const SUN_V = -26.76;
const FAINT_V = 14;
/**
 * The least light, lux, a star is drawn for from `pc` off the target. Every star brighter than `WAY_LIMIT` is listed all the
 * way, but the fainter ones only about the target: drawn from far off they were a round ball of stars about the Sun. There
 * they are left to the galaxy's smooth light, as they are everywhere else, and come up as the camera gets in among them.
 */
export function wayLeast(pc: number): number {
  const k = Math.max(0, Math.min(1, Math.log(FAINT_PC[0] / Math.max(pc, 1e-9)) / Math.log(FAINT_PC[0] / FAINT_PC[1])));
  return luxOfStar() * 10 ** (-0.4 * (WAY_LIMIT + (FAINT_V - WAY_LIMIT) * k - SUN_V));
}
/** The most light the target may have, in pixels filled to white, as `LONG_CLIP` is for the rest: a drawing's choice, at
 * which its glare is as wide as the system's own screen draws its star's where the journey hands over to it. */
export const TARGET_CLIP = 30000;
/** The most of it in the spot itself. */
const SPOT_MOST = 30;
/** The soft spot's width (sigma), pixels. */
const SPOT_PX = 0.8;
const NONE = new Float32Array(0);
const MIDDLE = new Float32Array(3);
const ONE = Float32Array.of(1);
const clouds = new WeakMap<WayStars, { points: Float32Array; points_rgb: Float32Array; tint: Float32Array; lux: number }>();

/** Out among the stars the exposure is longer than over the system, so that more of them show: as many as this fill their
 * pixels. It comes back to the system's own (`LONG_STARS`) as the target's light takes over the picture. */
export const WAY_STARS = 1000;
/** Where it does, parsecs from the target. */
const NEARS_PC = [1, 0.01] as const;

/**
 * The scale (cd/m² to the picture's linear units) of a long exposure of these stars from an eye `eye_pc` from the target:
 * close in, the `LONG_STARS`th brightest just fills its pixel to white, the rule System True's stars are shown by (stars-behind.ts
 * `longGain`), so the last of the way in and the system's own sky are one exposure. Counted in tenths of a stop. `at_most`: no
 * more than this many, where the list is part read and its bright stars are not all in it.
 */
export function wayExposure(w: WayStars, eye_pc: Vec3, pixel_sr: number, at_most = Infinity): number {
  const d = Math.hypot(...eye_pc);
  const near = Math.max(0, Math.min(1, Math.log(NEARS_PC[0] / Math.max(d, 1e-12)) / Math.log(NEARS_PC[0] / NEARS_PC[1])));
  const most = WAY_STARS * (LONG_STARS / WAY_STARS) ** near;
  const PER = 10;
  const bins = new Uint32Array(200 * PER);
  const mid = bins.length / 2;
  for (let i = 0; i < w.n; i++) {
    const [x, y, z] = [w.at_pc[3 * i]! - eye_pc[0], w.at_pc[3 * i + 1]! - eye_pc[1], w.at_pc[3 * i + 2]! - eye_pc[2]];
    const l = (w.lux_1pc[3 * i]! + w.lux_1pc[3 * i + 1]! + w.lux_1pc[3 * i + 2]!) / 3 / Math.max(1e-30, x * x + y * y + z * z);
    if (l > 0) bins[Math.max(0, Math.min(bins.length - 1, Math.round(Math.log2(l) * PER + mid)))]!++;
  }
  let left = Math.min(most, w.n, at_most);
  for (let b = bins.length - 1; b >= 0; b--) if ((left -= bins[b]!) <= 0) return pixel_sr / 2 ** ((b - mid) / PER);
  return 0;
}

/**
 * What the camera's meter reads of these stars and the target, cd/m²: the light of those in the frame, spread over it, as
 * the meter reads a far cloud of the galaxy. The thinly strewn stars hold it steady; the target's own light grows as the
 * inverse square of the way left, and close in it is what shortens the exposure. `gas_cd`: what the meter reads of the galaxy,
 * against which one star passed counts for little (`PASSER_MOST`): flown past close by, its few pixels would be the brightest
 * thing in the frame for one picture, and the whole view flashed dark (the PC's film, 27 Dec 2026).
 *
 * The target counts by how far ahead it is, wherever it stands across the picture: at the end the camera goes over from it to
 * its world, and the exposure is held as it leaves. Metered only in the frame, the whole galaxy lit up in one picture.
 */
export function wayMeter(w: WayStars, eye_pc: Vec3, view: { forward: Vec3; up: Vec3; fovY: number; aspect: number }, gas_cd = Infinity): { stars: number; target: number } {
  const { forward: f, up: u } = view;
  const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const ty = Math.tan(view.fovY / 2);
  const tx = ty * view.aspect;
  const omega = 4 * Math.asin(Math.sin(Math.atan(tx)) * Math.sin(Math.atan(ty)));
  const lux = (x: number, y: number, z: number, of: ArrayLike<number>, k: number) => {
    const ahead = x * f[0] + y * f[1] + z * f[2];
    if (!(ahead > 0) || Math.abs(x * r[0] + y * r[1] + z * r[2]) > ahead * tx || Math.abs(x * u[0] + y * u[1] + z * u[2]) > ahead * ty) return 0;
    return (0.2126 * of[k]! + 0.7152 * of[k + 1]! + 0.0722 * of[k + 2]!) / (x * x + y * y + z * z);
  };
  const most = PASSER_MOST * gas_cd * omega;
  let stars = 0;
  for (let i = 0; i < w.n; i++) stars += Math.min(most, lux(w.at_pc[3 * i]! - eye_pc[0], w.at_pc[3 * i + 1]! - eye_pc[1], w.at_pc[3 * i + 2]! - eye_pc[2], w.lux_1pc, 3 * i));
  const ahead = -(eye_pc[0] * f[0] + eye_pc[1] * f[1] + eye_pc[2] * f[2]);
  return { stars: stars / omega, target: ahead > 0 ? lux(ahead * f[0], ahead * f[1], ahead * f[2], w.target_lux, 0) / omega : 0 };
}
/**
 * The least scale the galaxy's gas and smooth starlight are drawn at among the stars, where the meter reads them at
 * `gas_cd`: they stay a faint wash as bright, near enough, as the band behind the system's own screen
 * (`DOME_LONG_WHITE`, which is its brightest hundredth: the middling part of the frame is put at half of that). Half and
 * no less, because the finish's tone curve shows faint light as its square (Khronos PBR Neutral below 0.08): at a fifth
 * the wash came out 1 of 255 and still read as black (the PC's film, 27 Dec 2026).
 */
export const wayGasScale = (gas_cd: number): number => (gas_cd > 0 ? DOME_LONG_WHITE / 2 / gas_cd : 0);
/** The most one star passed adds to the meter, against the galaxy's own reading. */
const PASSER_MOST = 0.02;

/** How bright the target is on the picture, in pixels filled to white (`wayClouds` stops it at `TARGET_CLIP`). */
export const targetLight = (w: WayStars, eye_pc: Vec3, scale: number, pixel_sr: number): number => ((Math.max(...w.target_lux) / Math.max(1e-30, eye_pc[0] ** 2 + eye_pc[1] ** 2 + eye_pc[2] ** 2)) * scale) / pixel_sr;

/** A star a journey may point at: a campaign system with a name that the GM is not hiding (Alex, 27 Dec 2026). */
export interface WayNamed {
  /** The star, as the lists give it. */
  address: string;
  name: string;
}
/** One of them in the picture: where it is, in picture heights right of and above the middle. */
export interface WayPointer extends WayNamed {
  at: [number, number];
  /** How far it is from the target, pc. */
  far_pc: number;
}
/** The most pointed at: the closest few to the target. */
const POINTERS = 4;
/** How far apart two pointers must be, or one and the target's own, picture heights: side by side they need more room than one
 * over the other, as their words lie along the line. */
const POINTERS_APART = 0.12;
const WORDS_HIGH = 0.08;
const WORDS_WIDE = 0.5;
/**
 * The named stars to point at from an eye `eye_pc` from the target: the closest few to it, where they are in the picture and
 * show. Every other star is drawn and left without a word. `seen_lux`: the least light that shows; `middle`: where the camera's
 * axis lies in the picture, shares of its width and height.
 */
export function wayPointers(w: WayStars, named: readonly WayNamed[], eye_pc: Vec3, view: { forward: Vec3; up: Vec3; fovY: number; aspect: number }, seen_lux = 0, middle: readonly [number, number] = [0.5, 0.5]): WayPointer[] {
  const { forward: f, up: u } = view;
  const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const ty = 2 * Math.tan(view.fovY / 2);
  const see = (x: number, y: number, z: number): { at: [number, number]; ahead: number } => {
    const ahead = x * f[0] + y * f[1] + z * f[2];
    return { ahead, at: [(x * r[0] + y * r[1] + z * r[2]) / ahead / ty, (x * u[0] + y * u[1] + z * u[2]) / ahead / ty] };
  };
  const few = named
    .flatMap((n) => {
      const i = w.address.indexOf(n.address);
      return i < 0 ? [] : [{ ...n, i, far_pc: Math.hypot(w.at_pc[3 * i]!, w.at_pc[3 * i + 1]!, w.at_pc[3 * i + 2]!) }];
    })
    .sort((a, b) => a.far_pc - b.far_pc || (a.address < b.address ? -1 : 1))
    .slice(0, POINTERS);
  const near = (p: readonly number[], q: readonly number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!) < POINTERS_APART || (Math.abs(p[1]! - q[1]!) < WORDS_HIGH && Math.abs(p[0]! - q[0]!) < WORDS_WIDE);
  const target = see(-eye_pc[0], -eye_pc[1], -eye_pc[2]);
  const taken: (readonly number[])[] = target.ahead > 0 ? [target.at] : [];
  const out: WayPointer[] = [];
  for (const { i, address, name, far_pc } of few) {
    const [x, y, z] = [w.at_pc[3 * i]! - eye_pc[0], w.at_pc[3 * i + 1]! - eye_pc[1], w.at_pc[3 * i + 2]! - eye_pc[2]];
    const { at, ahead } = see(x, y, z);
    if (!(ahead > 0) || Math.abs(at[0] + (middle[0] - 0.5) * view.aspect) > 0.42 * view.aspect || Math.abs(at[1] + 0.5 - middle[1]) > 0.4) continue;
    if ((w.lux_1pc[3 * i]! + w.lux_1pc[3 * i + 1]! + w.lux_1pc[3 * i + 2]!) / 3 / (x * x + y * y + z * z) < seen_lux || taken.some((p) => near(p, at))) continue;
    taken.push(at);
    out.push({ address, name, at, far_pc });
  }
  return out;
}

/** What a journey in among the stars is told of each picture. */
export interface WayFrame {
  /** The target's share of the light the camera's meter reads: over a half, it sets the exposure. */
  starlight: number;
  /** `targetLight` at this exposure. */
  target: number;
  pointers: WayPointer[];
}
