// Galaxy type pictures (grand zoom GZ5 part 2, design section 7.3, step 2): a small picture of a galaxy made by rule
// from the kernel's own facts, for galaxies whose full chart has not been read. The broad type (the kernel's
// `classify` of the galaxy's state: dwarf, irregular, disc, barred, lenticular, elliptical) picks which parts it has;
// its half-light radius sets their size, its axis ratio and position angle tilt and turn it as seen from home, its
// B-V colour colours it, and its star formation lights blue knots. Two galaxies of one type differ by their own
// numbers and by a pattern keyed on their address (arm phase, knots, lumps).
//
// Light profiles are Sersic laws (Sersic 1963, Boletin de la Asociacion Argentina de Astronomia 6, 41),
// I(r) = I_e exp(-b_n ((r / R_e)^(1/n) - 1)), b_n from Ciotti and Bertin 1999 (A&A 352, 447, arXiv:astro-ph/9911078):
// n = 4 for a bulge or an elliptical (de Vaucouleurs), n = 1 for a disc (exponential). The shares of
// light between bulge and disc, the bar, the arm pitch and contrast are stand-ins (fudge GZ-F14); the young stars'
// share of the light comes from the same rates (`GALAXY_LIGHT` below), so a type picture and a dot in the web agree on
// how blue a galaxy of a given star formation looks. The galaxy being looked at is drawn from the kernel's own light
// (galaxy-light.ts); these rates serve only galaxies whose chart has not been read (UR4 moves them onto kernel rows).
import type { FarTorn, GalaxyMark } from "../../ui-contract/src/index.ts";
import { cloudNoise, GALAXY_SHAPES } from "./galaxy-light.ts";
import { brightnessAt, ringsAt, scarsAt, SCAR_SHAPES, type DiscScars } from "./galaxy-marks.ts";
import { LONGEST } from "./multi-exposure.ts";
import { starRgb, tempFromBV } from "./sky.ts";

/** Quick light rates for galaxies without a read chart. Old stars: L☉ per M☉ in V (a mass-to-light ratio of about
 * 2.5 for an old disc, Bell and de Jong 2001). Young stars: L☉ per M☉/yr (a population forming steadily for
 * 100 Myr, Starburst99, Leitherer et al. 1999). Colours of the two populations as stars of these temperatures. The
 * bar's width is a share of its half-length (stand-in, fudge GZ-F14). */
export const GALAXY_LIGHT = {
  old_l_per_m: 0.4,
  young_l_per_sfr: 2e9,
  old_k: 4800,
  young_k: 15000,
  bar_width: 0.3,
} as const;

/** What a type picture is drawn from: the kernel's `galaxies_seen` facts, cut to what is needed. */
export interface GalaxyTypeFacts {
  address: string;
  /** dwarf, irregular, disc, barred, lenticular or elliptical; anything else is drawn as a dwarf. */
  morphology: string;
  half_light_kpc: number;
  axis_ratio: number;
  position_angle_deg: number;
  /** B-V colour (Vega), or null. */
  b_v: number | null;
  stellar_mass_msun: number;
  sfr_msun_yr: number;
  /** GE7: what its last collisions left on it (the kernel's `galaxy_aftermath`), and when its light left it. */
  aftermath?: { marks: readonly GalaxyMark[]; torn?: readonly FarTorn[]; tails?: readonly FarTorn[]; at_gyr: number } | null;
}

/** The marks on a far galaxy's disc, by the same rule as its close picture, so the two agree. Null when it has none, or
 * no disc to carry them. */
export function typeScars(f: GalaxyTypeFacts): DiscScars | null {
  const T = GALAXY_TYPES[f.morphology] ?? GALAXY_TYPES.dwarf!;
  if (!f.aftermath?.marks.length || T.bulge >= 1) return null;
  return scarsAt(f.aftermath.marks, f.aftermath.at_gyr, Math.max(0.05, f.half_light_kpc) / sersicB(1));
}

/**
 * The parts each type is drawn with (fudge GZ-F14, stand-ins): bulge share of the light, the bulge's half-light
 * radius over the galaxy's, arms (count, pitch in degrees, contrast), a bar (half-length over the galaxy's half-light
 * radius), and how lumpy the light is (0 smooth, 1 fully broken).
 */
export const GALAXY_TYPES: Record<string, { bulge: number; bulge_re: number; arms: number; pitch_deg: number; arm_contrast: number; bar: number; lumps: number }> = {
  elliptical: { bulge: 1, bulge_re: 1, arms: 0, pitch_deg: 0, arm_contrast: 0, bar: 0, lumps: 0 },
  lenticular: { bulge: 0.5, bulge_re: 0.35, arms: 0, pitch_deg: 0, arm_contrast: 0, bar: 0, lumps: 0 },
  disc: { bulge: 0.15, bulge_re: 0.2, arms: 2, pitch_deg: 20, arm_contrast: 0.7, bar: 0, lumps: 0.15 },
  barred: { bulge: 0.2, bulge_re: 0.2, arms: 2, pitch_deg: 18, arm_contrast: 0.7, bar: 0.6, lumps: 0.15 },
  irregular: { bulge: 0, bulge_re: 0.2, arms: 0, pitch_deg: 0, arm_contrast: 0, bar: 0, lumps: 0.7 },
  dwarf: { bulge: 0, bulge_re: 0.2, arms: 0, pitch_deg: 0, arm_contrast: 0, bar: 0, lumps: 0.25 },
};

/** b_n of a Sersic law, so R_e holds half the light (Ciotti and Bertin 1999, arXiv:astro-ph/9911078, their asymptotic series to 1/n). */
export function sersicB(n: number): number {
  return 2 * n - 1 / 3 + 4 / (405 * n) + 46 / (25515 * n * n);
}

/** A Sersic law's whole light over I_e R_e^2: 2 pi n e^b b^(-2n) Gamma(2n), for n = 1 and n = 4 only. */
function sersicTotal(n: 1 | 4): number {
  const b = sersicB(n);
  const gamma = n === 1 ? 1 : 5040; // Gamma(2) and Gamma(8)
  return 2 * Math.PI * n * Math.exp(b) * Math.pow(b, -2 * n) * gamma;
}

const seedOf = (key: string) => {
  let v = 2166136261;
  for (const ch of key) v = Math.imul(v ^ ch.charCodeAt(0), 16777619);
  return v >>> 0;
};

/** A colour temperature from the kernel's B-V (Ballesteros 2012, by the sky's one copy, `tempFromBV`); unknown reads as the Sun's 0.65. */
export function bvTemperature(b_v: number | null): number {
  return tempFromBV(Math.min(2, b_v ?? 0.65));
}

/** The young stars' share of a galaxy's visible light, by the True galaxy's own light laws. */
export function youngShare(stellar_mass_msun: number, sfr_msun_yr: number): number {
  const old = GALAXY_LIGHT.old_l_per_m * Math.max(0, stellar_mass_msun);
  const young = GALAXY_LIGHT.young_l_per_sfr * Math.max(0, sfr_msun_yr);
  return old + young > 0 ? young / (old + young) : 0;
}

export interface GalaxyTypePicture {
  /** RGBA, `width` square, light on black with alpha as brightness (for drawing over space). */
  rgba: Uint8ClampedArray;
  width: number;
  /** Half the picture's width in kpc: the picture spans this far each way from the galaxy's centre. */
  extent_kpc: number;
  /** GE7: how many times longer the stars of torn companions are exposed than the galaxy; 0 when none are in it. */
  longer: number;
}

/** How far out the picture reaches, in half-light radii: past where a disc's light has fallen a hundredfold. */
export const PICTURE_REACH_RE = 4;

/**
 * Light (linear, before the stretch) at a point of the sky picture, kpc from the centre, x to the right and y up on
 * the page. Exported for tests: the bulge and disc shares, the arms and the knots are all read here.
 */
export function typeLight(f: GalaxyTypeFacts, x: number, y: number, sc: DiscScars | null = typeScars(f)): { old: number; young: number } {
  const T = GALAXY_TYPES[f.morphology] ?? GALAXY_TYPES.dwarf!;
  const re = Math.max(0.05, f.half_light_kpc);
  const q = Math.min(1, Math.max(0.08, f.axis_ratio));
  // Turned by the position angle (measured from up toward the left, as the sky does), then stretched back to the
  // galaxy's own plane along its minor axis.
  const pa = (f.position_angle_deg * Math.PI) / 180;
  const u = x * Math.cos(pa) + y * Math.sin(pa);
  const v = -x * Math.sin(pa) + y * Math.cos(pa);
  // A lumpy galaxy's light is lopsided: its middle sits off the picture's by a keyed share of R_e.
  const seed0 = seedOf(f.address);
  const off = T.lumps >= 0.5 ? 0.3 * re : 0;
  const X = v - off * Math.cos(seed0 % 628 / 100);
  const Y = u / q - off * Math.sin(seed0 % 628 / 100);
  const r = Math.hypot(X, Y);
  const seed = seedOf(f.address);
  // The bulge is rounder than the disc it sits in (it is a spheroid): its own axis ratio is pulled toward 1.
  const qb = T.bulge >= 1 ? q : 1 - (1 - q) * 0.3;
  const rb = Math.hypot(v, u / qb);
  const reB = re * T.bulge_re;
  const bulge = T.bulge > 0 ? (T.bulge * Math.exp(-sersicB(4) * (Math.pow(rb / reB, 0.25) - 1))) / (sersicTotal(4) * reB * reB * qb) : 0;
  let disc = 0;
  let arm = 0;
  if (T.bulge < 1) {
    disc = ((1 - T.bulge) * Math.exp(-sersicB(1) * (r / re - 1))) / (sersicTotal(1) * re * re * q);
    if (T.arms > 0) {
      const phi = Math.atan2(Y, X);
      const r0 = re * (T.bar > 0 ? T.bar : 0.25);
      const phase0 = (seed % 6283) / 1000;
      const wind = Math.log(Math.max(r, 1e-6) / r0) / Math.tan((T.pitch_deg * Math.PI) / 180);
      const c = 0.5 + 0.5 * Math.cos(T.arms * (phi - wind) + phase0);
      // Arms start at the bar's end (or a quarter of R_e) and fade in over the next half R_e.
      const on = Math.min(1, Math.max(0, (r - r0) / (0.5 * re)));
      arm = Math.pow(c, 4) * on;
      disc *= 1 - T.arm_contrast * on + T.arm_contrast * 2.2 * arm;
    }
    if (T.bar > 0) {
      const lb = re * T.bar;
      const wb = lb * GALAXY_LIGHT.bar_width;
      disc += ((1 - T.bulge) * 0.25 * Math.exp(-0.5 * ((X / lb) ** 4 + (Y / wb) ** 2))) / (sersicTotal(1) * re * re * q);
    }
    if (T.lumps > 0) {
      const n = 0.5 * cloudNoise(seed, X, Y, 0.7 * re) + 0.3 * cloudNoise(seed ^ 0x9e3779b9, X, Y, 0.3 * re) + 0.2 * cloudNoise(seed ^ 0x27d4eb2f, X, Y, 0.12 * re);
      disc *= 1 - T.lumps + T.lumps * 2 * n;
    }
  }
  // GE7: a splash's ring and its emptied middle, and a side left heavier.
  const gather = sc ? ringsAt(sc, r) : 1;
  if (sc) disc *= brightnessAt(sc, r, Math.atan2(Y, X), true);
  // Young stars: knots where the gas is, on the arms of a spiral, anywhere in the disc of a lumpy galaxy.
  const share = youngShare(f.stellar_mass_msun, f.sfr_msun_yr);
  let young = 0;
  if (share > 0 && T.bulge < 1) {
    const k = cloudNoise(seed ^ 0x5bd1e995, X, Y, 0.08 * re);
    const knot = Math.pow(Math.max(0, k - 0.55) / 0.45, 2);
    const ring = Math.min(1, Math.max(0, gather - 1) / SCAR_SHAPES.ring.lift);
    const where = Math.max(ring, T.arms > 0 ? arm : 0.5 + T.lumps * 0.5);
    const blue = share / Math.max(1e-6, 1 - share);
    young = blue * disc * where * knot * 6 * gather ** (GALAXY_SHAPES.ring_young - 1);
    // A burst's knots, each with a share of the young light where it sits, so they thin out with the disc.
    if (sc?.knots.length) {
      const w = 0.12 * sc.disc_kpc;
      const has = sc.knots.map((k) => GALAXY_SHAPES.knot_share * k.size * Math.exp(-k.r_kpc / sc.disc_kpc));
      const share_of = Math.min(0.6, sc.knots.reduce((a, k) => a + GALAXY_SHAPES.knot_share * k.size, 0)) / has.reduce((a, h) => a + h, 0);
      const each = ((1 - T.bulge) * blue * share_of) / (2 * Math.PI * w * w * q);
      for (const [i, k] of sc.knots.entries()) young += each * has[i]! * Math.exp(-0.5 * (((X - k.r_kpc * Math.cos(k.phi)) ** 2 + (Y - k.r_kpc * Math.sin(k.phi)) ** 2) / (w * w)));
    }
  }
  return { old: bulge + disc, young };
}

/**
 * GE7: the light of the companions it tore apart at a point of the sky picture, in `typeLight`'s units (the galaxy's own
 * whole light is 1): each star as bright as one of the host's (fudge GE7-far-torn). The kernel's blobs, turned and tilted as
 * the disc is; `pixel_kpc` widens them to what one pixel can hold. Null when none shows.
 */
export function tornLight(f: GalaxyTypeFacts, pixel_kpc: number): ((x: number, y: number) => number) | null {
  const blobs = [...(f.aftermath?.torn ?? []), ...(f.aftermath?.tails ?? [])].flatMap((t) => t.blobs);
  if (!blobs.length) return null;
  const q = Math.min(1, Math.max(0.08, f.axis_ratio));
  const pa = (f.position_angle_deg * Math.PI) / 180;
  const [c, s] = [Math.cos(pa), Math.sin(pa)];
  // The disc's own axes on the page, x to the right and y up, as `typeLight` lays them: its X along the long axis, its Y
  // foreshortened along the short one, and its height, which a tilt brings into view.
  const up = Math.sqrt(1 - q * q);
  const px = [-s, q * c, up * c] as const;
  const py = [c, q * s, up * s] as const;
  const wide = pixel_kpc ** 2 / 12;
  const flat = blobs.map((b) => {
    const [x, y, z, xx, yy, zz, xy, xz, yz, stars] = b as [number, number, number, number, number, number, number, number, number, number];
    const over = (a: readonly [number, number, number], d: readonly [number, number, number]) =>
      a[0] * d[0] * xx + a[1] * d[1] * yy + a[2] * d[2] * zz + (a[0] * d[1] + a[1] * d[0]) * xy + (a[0] * d[2] + a[2] * d[0]) * xz + (a[1] * d[2] + a[2] * d[1]) * yz;
    const [A, B, C] = [over(px, px) + wide, over(py, py) + wide, over(px, py)];
    const det = A * B - C * C;
    return { x: px[0] * x + px[1] * y + px[2] * z, y: py[0] * x + py[1] * y + py[2] * z, a: B / det, b: A / det, c: C / det, top: stars / (2 * Math.PI * Math.sqrt(det)) };
  });
  return (x, y) => {
    let sum = 0;
    for (const g of flat) {
      const [dx, dy] = [x - g.x, y - g.y];
      const far = g.a * dx * dx - 2 * g.c * dx * dy + g.b * dy * dy;
      if (far < 40) sum += g.top * Math.exp(-0.5 * far);
    }
    return sum;
  };
}

/** GE7: how bright the thickest of a torn companion's stars are put, over the picture's brightest point. At their own
 * brightness they are lost in the galaxy's; so, as in the close picture's Multi-exposure (multi-exposure.ts), they are
 * exposed longer, and the view says so (`longer`). Our own choice: about a quarter of the way up the picture's stretch. */
export const TORN_AT = 0.1;
/** Read from this far out, half-light radii. */
const TORN_FROM_RE = 1.5;

/**
 * How deep the picture's log stretch reaches below its brightest pixel, decades: shallower than the charted True
 * galaxy's, because a picture a few pixels across shows its middle and shape best, as a short exposure would (fudge
 * GZ-F14).
 */
export const TYPE_DECADES = 2.2;

/**
 * A galaxy's type picture, `width` pixels square, spanning PICTURE_REACH_RE half-light radii each way. Shown on a
 * log stretch `TYPE_DECADES` deep from its brightest pixel.
 */
export function galaxyTypePicture(f: GalaxyTypeFacts, width = 64): GalaxyTypePicture {
  const extent = PICTURE_REACH_RE * Math.max(0.05, f.half_light_kpc);
  const old = starRgb(bvTemperature(f.b_v));
  const blue = starRgb(15000);
  const scars = typeScars(f);
  const torn = tornLight(f, (2 * extent) / width);
  const lin = new Float32Array(width * width * 3);
  const faint = new Float32Array(torn ? width * width : 0);
  let peak = 0;
  let thick = 0;
  for (let j = 0; j < width; j++)
    for (let i = 0; i < width; i++) {
      const x = (((i + 0.5) / width) * 2 - 1) * extent;
      const y = (1 - ((j + 0.5) / width) * 2) * extent;
      // Faded over the picture's outer quarter, so its square edge never shows (a long-winged elliptical reaches it).
      const rr = Math.hypot(x, y) / extent;
      const fade = rr <= 0.75 ? 1 : rr >= 1 ? 0 : 1 - ((rr - 0.75) / 0.25) ** 2 * (3 - 2 * ((rr - 0.75) / 0.25));
      const l0 = typeLight(f, x, y, scars);
      if (torn) {
        const v = (faint[j * width + i] = torn(x, y) * fade);
        // Read off the galaxy's bright middle, where nothing of theirs could be told apart.
        if (rr * PICTURE_REACH_RE > TORN_FROM_RE) thick = Math.max(thick, v);
      }
      const l = { old: l0.old * fade, young: l0.young * fade };
      const k = (j * width + i) * 3;
      for (let c = 0; c < 3; c++) lin[k + c] = l.old * old[c]! + l.young * blue[c]!;
      peak = Math.max(peak, lin[k]!, lin[k + 1]!, lin[k + 2]!);
    }
  const longer = thick > 0 ? Math.max(1, Math.min(LONGEST, (TORN_AT * peak) / thick)) : 0;
  // Where they lie thicker over the middle they ease off short of hiding it.
  const cap = 2 * TORN_AT * peak;
  const soft = (v: number) => v / (1 + v / cap);
  if (longer > 0) for (let p = 0; p < faint.length; p++) for (let c = 0; c < 3; c++) peak = Math.max(peak, (lin[p * 3 + c]! += soft(longer * faint[p]!) * old[c]!));
  const rgba = new Uint8ClampedArray(width * width * 4);
  const decades = TYPE_DECADES;
  for (let p = 0; p < width * width; p++) {
    const r = lin[p * 3]!;
    const g = lin[p * 3 + 1]!;
    const b = lin[p * 3 + 2]!;
    const m = Math.max(r, g, b);
    if (m <= 0 || peak <= 0) continue;
    const level = Math.pow(Math.max(0, 1 + Math.log10(m / peak) / decades), 2.2);
    rgba[p * 4] = enc((r / m) * level);
    rgba[p * 4 + 1] = enc((g / m) * level);
    rgba[p * 4 + 2] = enc((b / m) * level);
    rgba[p * 4 + 3] = enc(level);
  }
  return { rgba, width, extent_kpc: extent, longer };
}

/** Linear light to an 8-bit sRGB value. */
const enc = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
