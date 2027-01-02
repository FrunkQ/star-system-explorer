// Starlight in the air. Stars light a world from all over its sky, and its gas and haze scatter that light as they do a
// sun's: a thick haze takes most of it on the way to the ground, and glows with it. The air's tables (ground-air.ts)
// know what sunlight from any one direction does, so an even sky is that added up over every direction above the
// horizon, each patch of the sky a faint sun. No new physics, and nothing taken per world. Without it the ground on
// Titan's night side was lit as if the haze were not there, under a sky of plain black (15 January 2027, 72 N 110 W).
import { skyOnGround, skyRadiance, sunThrough, type GroundAir } from "./ground-air.ts";

type Rgb = [number, number, number];

/** What the air makes of an even night sky, per unit of the light that sky throws on level ground with no air (red, green, blue). */
export interface NightAir {
  /** What reaches level ground, straight and scattered. */
  ground: Rgb;
  /** How bright the air itself looks, per steradian, at the heights up the sky of `NIGHT_KNOTS`. */
  sky: [Rgb, Rgb, Rgb, Rgb];
}

/** Heights up the sky (the sine of the angle) at which the air's glow is worked out: even steps of its square root, as it changes fastest at the horizon. */
export const NIGHT_KNOTS = [0, 1 / 9, 4 / 9, 1] as const;
/** Patches of the sky added up, of equal size. */
const PATCHES = 48;

const last = new WeakMap<GroundAir, { z: number; air: NightAir }>();

/** The air's answer to an even night sky for an eye at height `z0` (m), worked out again only for another air or a quarter of a scale height's climb. */
export function nightAir(ga: GroundAir, z0 = 0): NightAir {
  const step = (ga.shape.scale_height * ga.radius_m) / 4;
  const z = Math.round(Math.max(0, z0) / step) * step;
  const had = last.get(ga);
  if (had?.z === z) return had.air;
  const ground: Rgb = [0, 0, 0];
  const sky: NightAir["sky"] = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const [T, E, S] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < PATCHES; i++) {
    const mu = 1 - (i + 0.5) / PATCHES;
    const s = Math.sqrt(1 - mu * mu);
    const from = [s * Math.cos(golden * i), s * Math.sin(golden * i), mu];
    // An even sky throwing 1 on level ground is 1/π bright, so a patch of 2π/PATCHES sends this much straight on.
    const k = 2 / PATCHES;
    sunThrough(ga, 0, mu, T);
    skyOnGround(ga, mu, 0, E);
    for (let c = 0; c < 3; c++) ground[c]! += k * (mu * T[c]! + E[c]!);
    NIGHT_KNOTS.forEach((up, n) => {
      skyRadiance(ga, z, [Math.sqrt(1 - up * up), 0, up], from, S, 12);
      for (let c = 0; c < 3; c++) sky[n]![c]! += k * S[c]!;
    });
  }
  const air: NightAir = { ground, sky };
  last.set(ga, { z, air });
  return air;
}

/** The air's glow a height `up` the sky (the sine), one colour: between the knots as the shader goes between them. */
export function nightGlowAt(air: NightAir, up: number, c: number): number {
  const u = Math.sqrt(Math.min(1, Math.max(0, up))) * 3;
  const k = Math.min(2, Math.floor(u));
  return air.sky[k]![c]! + (air.sky[k + 1]![c]! - air.sky[k]![c]!) * (u - k);
}
