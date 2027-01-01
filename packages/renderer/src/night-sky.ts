// The stars over a landing site, and the eye that adapts to see them (Land, night): the sky store's stars (Y5b, one
// copy for every view; their light from the kernel's V magnitudes, stars-behind.ts `seenLights`) turned onto the
// site's sky by the same conventions that place the sun there (surface-sky.ts `sunAt`, `sunDirection`), and an exposure
// that follows the light about the eye, so a dark sky shows its stars and a lit one hides them, as an eye's does.
import { constant } from "../../ui-contract/src/index.ts";
import { skyRadiance, sunDirection, sunTransmittance } from "./surface-sky.ts";
import { toSystem, type SystemFrame } from "./sky.ts";
import { domeSample, type SkyDome } from "./sky-dome.ts";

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
  /** The sky's turn where the kernel turns the world by date (ground-worlds.ts `siteTurnFromAxes`); it stands in place of the tilt, the phase and the hour. */
  turn?: readonly (readonly [number, number, number])[];
}): SiteStar[] {
  const eps = (Math.abs(o.tilt_deg > 90 ? 180 - o.tilt_deg : o.tilt_deg) * Math.PI) / 180;
  const pole: V3 = [Math.sin(eps), 0, Math.cos(eps)];
  const e1: V3 = [Math.cos(eps), 0, -Math.sin(eps)];
  const e2: V3 = [0, 1, 0];
  const phi = (o.orbit_phase_deg * Math.PI) / 180;
  const sun: V3 = [-Math.cos(phi), -Math.sin(phi), 0];
  const ra = (v: V3) => Math.atan2(dot(v, e2), dot(v, e1));
  const raSun = ra(sun);
  const sign = o.retrograde ? -1 : 1;
  // The home star's light at the world as a share of the Sun's from 1 au (the reference the stars' shares are in).
  const home = homeShare(o.host_lsun, o.orbit_m);
  const out: SiteStar[] = [];
  for (const s of o.stars) {
    const v = toSystem(o.frame as SystemFrame, s.dir) as V3;
    const k = home > 0 ? 1 / home : 0;
    const light: V3 = [s.share[0] * k, s.share[1] * k, s.share[2] * k];
    if (o.turn) {
      out.push({ dir: o.turn.map((r) => dot(r as V3, v)) as V3, light });
      continue;
    }
    const dec = (Math.asin(Math.max(-1, Math.min(1, dot(v, pole)))) * 180) / Math.PI;
    const hour = o.sun_hour_deg + (sign * (raSun - ra(v)) * 180) / Math.PI;
    out.push({ dir: sunDirection(o.lat_deg, hour, dec), light });
  }
  return out;
}

/**
 * The turn that takes a direction in the system's frame to the site's sky, as rows (site = turn · system): the same
 * rule as each star's (`starsOverSite`), applied to the three axes, so the sky's dome (sky-dome.ts) sits exactly where
 * its stars do.
 */
export function siteSkyTurn(o: Omit<Parameters<typeof starsOverSite>[0], "stars" | "frame" | "host_lsun" | "orbit_m">): [V3, V3, V3] {
  const axes: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const at = starsOverSite({ ...o, stars: axes.map((dir) => ({ dir, share: [0, 0, 0] as V3 })), frame: { to_galactic: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, host_lsun: 1, orbit_m: constant("au") }).map((s) => s.dir);
  return [0, 1, 2].map((r) => at.map((d) => d[r]!) as V3) as [V3, V3, V3];
}

/**
 * The night sky's own light along a direction over the site, before the air, per unit of the home star's light: what
 * the camera's meter counts of a sky it is pointed at (green, as the meter reads). The drawn stars count as their mean
 * over the sky (`on_ground`, their light on level ground, over π), and the dome (sky-dome.ts) as it is drawn there, by
 * its turn and gain. Without a dome yet, `on_ground` alone, which then holds the whole sky's estimate.
 */
export function nightSkyAlong(on_ground: number, sky: { dome: Pick<SkyDome, "width" | "height" | "data">; turn: readonly (readonly [number, number, number])[]; gain: number } | null | undefined): (d: readonly number[]) => number {
  const stars = on_ground / Math.PI;
  if (!sky) return () => stars;
  const { dome, turn: t, gain } = sky;
  const rgb: [number, number, number] = [0, 0, 0];
  return (d) => {
    // Site to dome: the turn's transpose.
    domeSample(dome, t[0]![0] * d[0]! + t[1]![0] * d[1]! + t[2]![0] * d[2]!, t[0]![1] * d[0]! + t[1]![1] * d[1]! + t[2]![1] * d[2]!, t[0]![2] * d[0]! + t[1]![2] * d[1]! + t[2]![2] * d[2]!, rgb);
    return stars + rgb[1] * gain;
  };
}

/** The home star's light at a world as a share of the Sun's from 1 au: what turns the sky's shares into the site's. */
export function homeShare(host_lsun: number, orbit_m: number): number {
  const au = constant("au") / orbit_m;
  return host_lsun * au * au;
}

/** How much brighter than the day the eye lets the night become (a dark-adapted eye gains about this much). */
export const ADAPT_RANGE = 1e5;

/**
 * The light a star's disc lays on level ground, over what it would from straight overhead: its height (`sun_z`, a sine)
 * averaged over the part of it above the horizon. A star half set still lights the land; taken as a point it was gone
 * at that moment, and an airless world's picture opened for the dead of night with the star still in it (Mercury).
 */
export function discHeight(sun_z: number, r: number): number {
  const s = Math.sin(Math.min(Math.PI / 2, Math.max(0, r)));
  if (sun_z >= s) return sun_z;
  if (sun_z <= -s) return 0;
  // The mean over a disc of max(0, z + s x), x across it: the cap's integral.
  const c = -sun_z / s;
  const q = Math.sqrt(1 - c * c);
  return (sun_z * (Math.acos(c) - c * q) + (2 / 3) * s * q ** 3) / Math.PI;
}

/**
 * The exposure for the light about the eye: `day` (the exposure for a sunlit scene) times how much darker the scene is
 * than with the sun 45° up, capped at ADAPT_RANGE. The scene's light is the zenith sky's plus sunlit ground of albedo
 * 0.1, so an airless world in daylight stays at the day's exposure (its ground is bright, its stars too faint to show)
 * and any world at night opens up until its stars show. A stand-in for the eye's adaptation (fudge register).
 */
export function adaptedExposure(day: number, o: { sun_z: number; /** The star's angular radius, radians; absent: a point. */ sun_radius?: number; tau_green: number; radius_m: number; scale_height_m: number }): number {
  const light = (muS: number) => skyRadiance(o.tau_green, 1, muS, muS, o.radius_m, o.scale_height_m) + (discHeight(muS, o.sun_radius ?? 0) * sunTransmittance(o.tau_green, muS, o.radius_m, o.scale_height_m) * 0.1) / Math.PI;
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
