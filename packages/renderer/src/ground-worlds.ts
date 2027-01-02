// The other worlds over a landing site, and what one of them does to the light when it stands before the star: where
// each body of the system is from this very spot (its parallax counted: an eclipse is a matter of a hundred
// kilometres), how big it looks, how much light it sends, and the question the kernel answers for an eclipse
// (`read_eclipse`). Places come from the one placing the system view's shadows use (system-3d `placedBodies`), and
// light's own travel time from eclipse.ts. Pure sums: gpu-ground-worlds.ts draws them.
import { seenFrom, turnOnto, type Placed } from "./eclipse.ts";

type V3 = [number, number, number];
/** A turn from the system's frame to the site's (x east, y north, z up), as rows. */
export type SiteTurn = readonly [V3, V3, V3];

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const len = (a: readonly number[]) => Math.hypot(a[0]!, a[1]!, a[2]!);
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const angle = (a: readonly number[], b: readonly number[]) => Math.atan2(len(cross(a, b)), dot(a, b));
export const turned = (t: SiteTurn, v: readonly number[]): V3 => [dot(t[0], v), dot(t[1], v), dot(t[2], v)];
/** A site's direction back in the system's frame. */
export const turnedBack = (t: SiteTurn, v: readonly number[]): V3 => [0, 1, 2].map((c) => t[0][c]! * v[0]! + t[1][c]! * v[1]! + t[2][c]! * v[2]!) as V3;

/**
 * The site's own frame in the system's, from the world's axes at the date (the kernel's: `x` toward longitude 0, `z`
 * the north pole), as `sunFromAxes` places the star by them. `ahead_deg` turns the world on from there, for an hour
 * moved by hand.
 */
export function siteTurnFromAxes(o: { axes: readonly [readonly number[], readonly number[]]; lat_deg: number; lon_deg: number; ahead_deg?: number }): SiteTurn {
  const [x, z] = o.axes;
  const y = cross(z, x);
  const f = (o.lat_deg * Math.PI) / 180;
  const l = ((o.lon_deg + (o.ahead_deg ?? 0)) * Math.PI) / 180;
  const mix = (a: number, b: number, c: number): V3 => [0, 1, 2].map((i) => a * x[i]! + b * y[i]! + c * z[i]!) as V3;
  return [mix(-Math.sin(l), Math.cos(l), 0), mix(-Math.sin(f) * Math.cos(l), -Math.sin(f) * Math.sin(l), Math.cos(f)), mix(Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f))];
}

/** A body over the site. */
export interface SiteWorld {
  id: string;
  /** Its middle from the site, metres, in the site's frame. */
  at_m: V3;
  /** The same, one long. */
  dir: V3;
  radius_m: number;
  /** Half the angle it spans, radians. */
  half: number;
  /** From its middle toward the star, one long, site's frame. */
  to_star: V3;
  /** How strongly the star lights it, over how strongly it lights the site. */
  sunlit: number;
  /** The share of its disc that is lit as seen from here. */
  lit: number;
  /** Its light here over the star's own, for a matt white ball (times what share of its light the world sends back). */
  ball: number;
  /** It hides part of the star from some of the sky's air over the site, or from the site. */
  near_star: boolean;
}

/**
 * What a matt ball sends here (Lambert), over the star's own light: `alpha` the angle at it between its star and the eye,
 * `half` half the angle it spans, `sunlit` how strongly its star lights it. Two thirds of what lands on its disc when full.
 */
export function ballLight(alpha: number, half: number, sunlit: number): Pick<SiteWorld, "lit" | "ball"> {
  const phase = (Math.sin(alpha) + (Math.PI - alpha) * Math.cos(alpha)) / Math.PI;
  return { lit: (1 + Math.cos(alpha)) / 2, ball: (2 / 3) * sunlit * Math.sin(half) ** 2 * phase };
}

export interface SiteSky {
  /** From the site to the star's middle, metres, site's frame. */
  star_m: V3;
  star_radius_m: number;
  worlds: SiteWorld[];
}

/** How far off the star's edge a body still shades air seen from the site: air some 400 km off, at the body's distance. */
const AIR_SEEN_M = 4e5;

/**
 * Every other body over a site. `turn` is the sky's own (`siteTurnFromAxes`, or night-sky.ts `siteSkyTurn` for a world
 * the kernel does not turn), `sun` the way the picture lights the site: the last small turn lays the star there, so a
 * body over the star in truth is over it in the picture. Null when the world or its star has no place.
 */
export function worldsOverSite(o: { placed: ReadonlyMap<string, Placed>; world: string; star: string; turn: SiteTurn; sun: readonly number[]; up_m?: number }): SiteSky | null {
  const me = o.placed.get(o.world);
  const star = o.placed.get(o.star);
  if (!me || !star || o.world === o.star) return null;
  const up = me.radius_m + (o.up_m ?? 0);
  const here: V3 = [0, 1, 2].map((c) => me.at_m[c]! + o.turn[2][c]! * up) as V3;
  const starSys = sub(star.at_m, here);
  const starFar = len(starSys);
  if (!(starFar > star.radius_m)) return null;
  const onto = turnOnto(turned(o.turn, starSys), o.sun);
  const toSite = (v: readonly number[]) => onto(turned(o.turn, v));
  const worlds: SiteWorld[] = [];
  for (const b of o.placed.values()) {
    if (b.id === o.world || b.id === o.star || !(b.radius_m > 0)) continue;
    const at = seenFrom(b, me);
    const v = sub(at, here);
    const d = len(v);
    const s = sub(star.at_m, at);
    const away = len(s);
    if (!(d > b.radius_m) || !(away > b.radius_m)) continue;
    const half = Math.asin(b.radius_m / d);
    const site = toSite(v);
    // The angle at the body between the star and the eye.
    const alpha = angle(s, [-v[0], -v[1], -v[2]]);
    const sunlit = (starFar / away) ** 2;
    worlds.push({
      id: b.id,
      at_m: site,
      dir: [site[0] / d, site[1] / d, site[2] / d],
      radius_m: b.radius_m,
      half,
      to_star: toSite([s[0] / away, s[1] / away, s[2] / away]),
      sunlit,
      ...ballLight(alpha, half, sunlit),
      near_star: d < starFar && angle(v, starSys) < half + Math.asin(star.radius_m / starFar) + Math.atan(AIR_SEEN_M / d),
    });
  }
  return { star_m: toSite(starSys), star_radius_m: star.radius_m, worlds };
}

/** What the kernel's `read_eclipse` gives for a site (sse_light::eclipse::Eclipse). */
export interface EclipseRead {
  covered: number;
  light: V3;
  sky?: { around: number; up: number[]; share: V3[]; ground: V3 };
  corona: [number, number][];
  why: string[];
}

/** The question for the kernel, or null when nothing stands near the star. Places rounded to the metre. */
export function eclipseAsk(id: string, sky: SiteSky, o: { world_radius_m: number; air?: { scale_height_m: number; tau: readonly number[] } | null; umbra?: (body: string) => readonly number[] | undefined }): Record<string, unknown> | null {
  const near = sky.worlds.filter((w) => w.near_star).sort((a, b) => b.half - a.half).slice(0, 8);
  if (!near.length) return null;
  const whole = (v: V3) => v.map((x) => Math.round(x));
  return {
    id,
    star: { at_m: whole(sky.star_m), radius_m: sky.star_radius_m },
    bodies: near.map((w) => ({ at_m: whole(w.at_m), radius_m: w.radius_m, ...(o.umbra?.(w.id) ? { umbra: [...o.umbra(w.id)!] } : {}) })),
    world_radius_m: o.world_radius_m,
    ...(o.air && o.air.tau.some((t) => t > 0) ? { air: { scale_height_m: o.air.scale_height_m, tau: [...o.air.tau] } } : {}),
  };
}

/** Rows of the kernel's table the drawing keeps. */
export const ECLIPSE_ROWS = 6;
/** The least share kept, so its logarithm holds. */
const LEAST = 1e-9;

/** An eclipse as the ground's drawing takes it. */
export interface EclipseLight {
  /** The star's direct light left, per colour. */
  light: V3;
  /** The sky's light left on level ground. */
  ground: V3;
  /** The whole face is hidden: its corona shows. */
  total: boolean;
  /** Sine of each row's height, lowest first; and the logarithm of the share left there: its mean, and how it leans east and north. */
  up: number[];
  mean: V3[];
  east: V3[];
  north: V3[];
  corona: [number, number][];
}

/** The kernel's answer as the drawing takes it: each row's shares as their logarithms' mean and one wave round the sky. */
export function eclipseLight(e: EclipseRead): EclipseLight {
  const s = e.sky;
  const up = s ? s.up.slice(0, ECLIPSE_ROWS) : [0, 0.2, 0.4, 0.6, 0.8, 1];
  const row = (q: number, f: (a: number) => number): V3 => {
    if (!s) return [0, 0, 0];
    const out: V3 = [0, 0, 0];
    for (let i = 0; i < s.around; i++) {
      const v = s.share[q * s.around + i]!;
      const k = f((2 * Math.PI * i) / s.around) / s.around;
      for (let c = 0; c < 3; c++) out[c] = out[c]! + k * Math.log(Math.max(LEAST, v[c]!));
    }
    return out;
  };
  return {
    light: e.light,
    ground: s?.ground ?? [1, 1, 1],
    total: e.covered >= 1,
    up,
    mean: up.map((_, q) => row(q, () => 1)),
    east: up.map((_, q) => row(q, (a) => 2 * Math.cos(a))),
    north: up.map((_, q) => row(q, (a) => 2 * Math.sin(a))),
    corona: e.corona,
  };
}

/** The share of the sky's light left along a direction, one colour (the drawing's twin, for the meter). */
export function skyLeftAlong(e: EclipseLight, d: readonly number[], c: number): number {
  const flat = Math.hypot(d[0]!, d[1]!) || 1;
  const at = (q: number) => e.mean[q]![c]! + (e.east[q]![c]! * d[0]! + e.north[q]![c]! * d[1]!) / flat;
  let v = at(0);
  for (let q = 1; q < e.up.length; q++) v += (at(q) - at(q - 1)) * Math.max(0, Math.min(1, (d[2]! - e.up[q - 1]!) / (e.up[q]! - e.up[q - 1]!)));
  return Math.min(1, Math.exp(v));
}

/** The corona's brightness over the star's own disc's, `r` of its radii from its middle: between the kernel's distances by their logarithms. */
export function coronaAt(e: EclipseLight, r: number): number {
  const i = Math.max(1, e.corona.findIndex(([x]) => x >= r));
  const [a, b] = [e.corona[i - 1], e.corona[i]];
  if (!a || !b) return a?.[1] ?? 0;
  const f = Math.log(r / a[0]) / Math.log(b[0] / a[0]);
  return a[1] * (b[1] / a[1]) ** f;
}

/** How much narrower than this a body is, in the picture's pixels, before it is drawn as a point of light. */
export const WORLD_PICTURE_PX = 3;
