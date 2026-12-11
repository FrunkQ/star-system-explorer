// The stars over a landing site, and the eye that adapts to see them (Land, night): the sky store's stars (Y5b, one
// copy for every view; their light from the kernel's V magnitudes, stars-behind.ts `seenLights`) turned onto the
// site's sky by the same conventions that place the sun there (surface-sky.ts `sunAt`, `sunDirection`), and an exposure
// that follows the light about the eye, so a dark sky shows its stars and a lit one hides them, as an eye's does.
import { constant } from "../../ui-contract/src/index.ts";
import { skyRadiance, sunDirection, sunTransmittance } from "./surface-sky.ts";
import { toSystem, type SystemFrame } from "./sky.ts";
import { starTint } from "./stars-behind.ts";

type V3 = [number, number, number];

/** The system's frame from the kernel: only its matrix to galactic is read here. */
export type SiteSkyFrame = Pick<SystemFrame, "to_galactic">;

/** A star as the sky store gives it (stars-behind.ts `SeenLight`): galactic unit direction, and its light per channel as a share of the Sun's from 1 au. */
export interface SiteSkyStar {
  dir: V3;
  share: V3;
}

export interface SiteStar {
  /** Direction in the site's frame (x east, y north, z up). */
  dir: V3;
  /** Its light at the site per channel, as a share of the home star's at the top of the air. */
  light: V3;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The stars over a site at a moment. The world's pole leans toward the frame's reference direction by its tilt, as
 * the sun's declination assumes (`sunAt`); each star's declination is its angle from the world's equator and its hour
 * angle the sun's plus the difference of their right ascensions, so the stars turn with the sun round the same pole.
 * A world turning backwards (`retrograde`) runs its sky the other way. `host_lsun` and `orbit_m` set the home star's
 * light at the world, against which each star's light is taken.
 */
export function starsOverSite(o: {
  stars: readonly SiteSkyStar[];
  frame: SiteSkyFrame;
  tilt_deg: number;
  orbit_phase_deg: number;
  sun_hour_deg: number;
  lat_deg: number;
  retrograde?: boolean;
  host_lsun: number;
  orbit_m: number;
}): SiteStar[] {
  const turn = siteTurn(o);
  // The home star's light at the world as a share of the Sun's from 1 au (the reference the stars' shares are in).
  const au = constant("au") / o.orbit_m;
  const home = o.host_lsun * au * au;
  const k = home > 0 ? 1 / home : 0;
  return o.stars.map((s) => ({ dir: turn(toSystem(o.frame as SystemFrame, s.dir) as V3), light: [s.share[0] * k, s.share[1] * k, s.share[2] * k] }));
}

/**
 * The one turn from the system's frame onto a site's sky (x east, y north, z up), shared by the stars and the system's
 * own bodies so both turn with the sun round the same pole (`starsOverSite` above says how).
 */
export function siteTurn(o: { tilt_deg: number; orbit_phase_deg: number; sun_hour_deg: number; lat_deg: number; retrograde?: boolean }): (v: V3) => V3 {
  const eps = (Math.abs(o.tilt_deg > 90 ? 180 - o.tilt_deg : o.tilt_deg) * Math.PI) / 180;
  const pole: V3 = [Math.sin(eps), 0, Math.cos(eps)];
  const e1: V3 = [Math.cos(eps), 0, -Math.sin(eps)];
  const e2: V3 = [0, 1, 0];
  const phi = (o.orbit_phase_deg * Math.PI) / 180;
  const sun: V3 = [-Math.cos(phi), -Math.sin(phi), 0];
  const ra = (v: V3) => Math.atan2(dot(v, e2), dot(v, e1));
  const raSun = ra(sun);
  const sign = o.retrograde ? -1 : 1;
  return (v) => {
    const dec = (Math.asin(Math.max(-1, Math.min(1, dot(v, pole)))) * 180) / Math.PI;
    const hour = o.sun_hour_deg + (sign * (raSun - ra(v)) * 180) / Math.PI;
    return sunDirection(o.lat_deg, hour, dec);
  };
}

/** A body of the system as the sky sum needs it (system-3d `Body3D` has these fields). */
export interface SkyBodyIn {
  id: string;
  parent: string | null;
  name: string;
  star?: boolean;
  a_m: number | null;
  phase_deg: number;
  phase_known: boolean;
  radius_m?: number | null;
  t_k?: number | null;
  luminosity_w?: number;
  bond_albedo?: number;
}

/** A body of the system in a site's sky. */
export interface SiteBody {
  id: string;
  name: string;
  star: boolean;
  /** Direction in the site's frame (x east, y north, z up). */
  dir: V3;
  /** Its light at the site per channel, as a share of the home star's at the top of the air (as `SiteStar`). */
  light: V3;
  distance_m: number;
  /** Half the angle it spans, radians. */
  radius_rad: number;
  /** The share of its disc that is lit as seen from here (a world); 1 for a star. */
  lit: number;
}

/**
 * The system's other bodies in a site's sky (Alex, 11 Dec 2026, on the ground at dusk: "we do see the other system
 * objects ... from the ground too?"): every body but the one stood on and the home star, each where it truly is from
 * the world, by the same rule as the rest of the system in True (system-3d bodies.ts `restOfSystem`: each body its
 * distance and phase in its parent's plane, down from the star), turned onto the site's sky by `siteTurn`, so the
 * stars, the sun and the worlds keep one sky. A world's light is the home star's reflected off a Lambert sphere: its
 * Bond albedo (0.3 when not on record: fudge register) times 2/3 for its geometric albedo, times its disc's size and
 * the Lambert phase law at the angle the star, the world and the eye make. Another star shines by its own output. A
 * body whose place is spread for display (`phase_known` false) is left out: a made-up place would tell a lie.
 */
export function bodiesOverSite(o: { bodies: readonly SkyBodyIn[]; from: string; tilt_deg: number; orbit_phase_deg: number; sun_hour_deg: number; lat_deg: number; retrograde?: boolean; host_lsun: number; star_tint: V3 }): SiteBody[] {
  const byId = new Map(o.bodies.map((b) => [b.id, b]));
  const at = new Map<string, V3 | null>();
  const place = (b: SkyBodyIn, depth = 0): V3 | null => {
    if (at.has(b.id)) return at.get(b.id)!;
    let p: V3 | null = null;
    if (b.parent === null) p = [0, 0, 0];
    else if (depth < 16 && b.phase_known && b.a_m !== null && b.a_m > 0) {
      const up = byId.get(b.parent);
      const base = up ? place(up, depth + 1) : null;
      const t = (b.phase_deg * Math.PI) / 180;
      p = base ? [base[0] + b.a_m * Math.cos(t), base[1] + b.a_m * Math.sin(t), base[2]] : null;
    }
    at.set(b.id, p);
    return p;
  };
  const me = byId.get(o.from);
  const eye = me ? place(me) : null;
  if (!eye) return [];
  const sunAt = Math.hypot(eye[0], eye[1], eye[2]);
  if (!(sunAt > 0)) return [];
  const turn = siteTurn(o);
  const lSun = constant("L_sun");
  const out: SiteBody[] = [];
  for (const b of o.bodies) {
    if (b.id === o.from || b.parent === null) continue;
    const p = place(b);
    const r = b.radius_m ?? 0;
    if (!p || !(r > 0)) continue;
    const v: V3 = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const d = Math.hypot(v[0], v[1], v[2]);
    if (!(d > r)) continue;
    const dir = turn([v[0] / d, v[1] / d, v[2] / d]);
    let share = 0;
    let lit = 1;
    let tint: V3 = o.star_tint;
    if (b.star) {
      if (!(b.luminosity_w && b.luminosity_w > 0) || !(o.host_lsun > 0)) continue;
      share = (b.luminosity_w / (o.host_lsun * lSun)) * (sunAt / d) ** 2;
      if (b.t_k && b.t_k > 0) tint = starTint(b.t_k);
    } else {
      const fromStar = Math.hypot(p[0], p[1], p[2]);
      if (!(fromStar > 0)) continue;
      // The phase angle: from the body, between the star and the eye.
      const alpha = Math.acos(Math.max(-1, Math.min(1, (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / (fromStar * d))));
      lit = (1 + Math.cos(alpha)) / 2;
      const phase = (Math.sin(alpha) + (Math.PI - alpha) * Math.cos(alpha)) / Math.PI;
      const geometric = (2 / 3) * (b.bond_albedo ?? 0.3);
      share = (sunAt / fromStar) ** 2 * geometric * (r / d) ** 2 * phase;
    }
    if (!(share > 0)) continue;
    out.push({ id: b.id, name: b.name, star: !!b.star, dir, light: [share * tint[0], share * tint[1], share * tint[2]], distance_m: d, radius_rad: Math.asin(Math.min(1, r / d)), lit });
  }
  return out;
}

/** How much brighter than the day the eye lets the night become (a dark-adapted eye gains about this much). */
export const ADAPT_RANGE = 1e5;

/**
 * The exposure for the light about the eye: `day` (the exposure for a sunlit scene) times how much darker the scene is
 * than with the sun 45° up, capped at ADAPT_RANGE. The scene's light is the zenith sky's plus sunlit ground of albedo
 * 0.1, so an airless world in daylight stays at the day's exposure (its ground is bright, its stars too faint to show)
 * and any world at night opens up until its stars show. A stand-in for the eye's adaptation (fudge register).
 */
export function adaptedExposure(day: number, o: { sun_z: number; tau_green: number; radius_m: number; scale_height_m: number }): number {
  const light = (muS: number) => skyRadiance(o.tau_green, 1, muS, muS, o.radius_m, o.scale_height_m) + (Math.max(0, muS) * sunTransmittance(o.tau_green, muS, o.radius_m, o.scale_height_m) * 0.1) / Math.PI;
  const ref = light(Math.SQRT1_2);
  const now = light(o.sun_z);
  return day * Math.min(ADAPT_RANGE, ref / Math.max(now, ref / ADAPT_RANGE));
}


/**
 * The stars' light on level ground, per unit of the home star's light (red, green, blue): each star above the horizon
 * by the cosine of its height (the stars of `starsOverSite`, flattened as the ground view keeps them: dirs x, y, z
 * with z up; light per star). Only the catalogued stars the sky draws: the faint unresolved rest, the galaxy's glow and
 * airglow are left out, so this is a floor on a moonless night's light (fudge register, "Starlight on the ground").
 */
export function starsOnGround(stars: { dirs: ArrayLike<number>; light: ArrayLike<number> } | null | undefined): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  if (!stars) return out;
  for (let i = 0; i + 2 < stars.dirs.length; i += 3) {
    const z = stars.dirs[i + 2]!;
    if (!(z > 0)) continue;
    out[0] += stars.light[i]! * z;
    out[1] += stars.light[i + 1]! * z;
    out[2] += stars.light[i + 2]! * z;
  }
  return out;
}

/**
 * The light of a moonless sky on level ground beyond the stars the sky draws: integrated starlight of the faint stars
 * and the galaxy's diffuse light, about 3e-4 lux in the Sun's part of the galaxy's disc, airglow left out (Roach and
 * Gordon 1973, The Light of the Night Sky; Leinert et al. 1998, A&AS 127, 1). An estimate taken as the same for every
 * world (fudge register, "Starlight on the ground").
 */
export const NIGHT_SKY_LUX = 3e-4;

/**
 * The night sky's light on level ground per unit of the home star's light (red, green, blue): the drawn stars
 * (`starsOnGround`), and no less than NIGHT_SKY_LUX in white over the star's lux at the top of the air (`lux`).
 */
export function nightSkyOnGround(stars: { dirs: ArrayLike<number>; light: ArrayLike<number> } | null | undefined, lux: number): [number, number, number] {
  const s = starsOnGround(stars);
  const floor = lux > 0 ? NIGHT_SKY_LUX / lux : 0;
  return [Math.max(s[0], floor), Math.max(s[1], floor), Math.max(s[2], floor)];
}
