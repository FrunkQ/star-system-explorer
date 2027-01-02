// The sea as the kernel describes it (W-sea2 to W-sea4, contract in handover/status/surface-timelapse.md): a few
// numbers per region, the same keys at a landing site (weather `report`, `data.sea`) and per climate band on the
// globe (`survey.climate.sea.bands[]`). Every key is optional: one the kernel has not sent yet is listed as missing,
// and the drawing keeps its older look for it and says so. Nothing here is physics of its own: the deep colour,
// the absorption and the liquid's refractive index are the kernel's; the drawing only fades the sea floor through
// the water by Beer's law and splits light at the surface by Fresnel's equations, both of which are optics of the
// picture, not of the world.

import { liquidBody } from "../../ui-contract/src/index.ts";

export type RGB = [number, number, number];

/** One wave train as the kernel draws it from its spectrum (capillary-gravity dispersion, the liquid's own). */
export interface WaveTrain {
  wavelength_m: number;
  amplitude_m: number;
  period_s: number;
  /** Direction it travels, degrees from east, anticlockwise (as the wind's `dir`). */
  dir_deg: number;
}

export interface SeaOptics {
  /** The three wavelengths the colour numbers are given at, nm (red, green, blue). */
  bands_nm?: RGB;
  /** The liquid's absorption, per metre, at bands_nm. */
  absorb_per_m?: RGB;
  /** Its backscattering, per metre, at bands_nm. */
  backscatter_per_m?: RGB;
  /** Refractive index of the liquid (visible light). */
  refractive_index?: number;
  /** Reflectance of deep water, linear, from R∞ ≈ 0.33 b_b/(a + b_b) (Gordon and Morel; the kernel's). */
  deep_rgb?: RGB;
  trains?: WaveTrain[];
  /** The shortest wave that survives the liquid's viscosity, m (the finest ripple drawn). */
  ripple_cutoff_m?: number;
  superfluid?: boolean;
  liquid_note?: string;
  /** Share of the surface white with breaking crests, 0 to 1. */
  whitecap_fraction?: number;
  /** Reflectance of the froth. */
  foam_albedo?: number;
  /** Streaks of froth lie along the wind: degrees from east. */
  streak_dir_deg?: number;
  /** Significant wave height and peak period (kept from W-sea). */
  wave_m?: number;
  period_s?: number;
}

/** Which keys each drawing step needs, by the kernel package that sends them. */
export const SEA_STEPS = {
  colour: ["deep_rgb", "absorb_per_m", "refractive_index"],
  waves: ["trains"],
  froth: ["whitecap_fraction", "foam_albedo"],
} as const satisfies Record<string, readonly (keyof SeaOptics)[]>;

const num = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
const rgb = (x: unknown): RGB | undefined => {
  if (!Array.isArray(x) || x.length !== 3) return undefined;
  const v = x.map(num);
  return v.every((n) => n !== undefined) ? (v as RGB) : undefined;
};

/** Read the kernel's sea numbers (any object carrying the agreed keys), keeping only well-formed ones. */
export function readSeaOptics(raw: unknown): { optics: SeaOptics; missing: { colour: string[]; waves: string[]; froth: string[] } } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const optics: SeaOptics = {};
  const set = <K extends keyof SeaOptics>(k: K, v: SeaOptics[K] | undefined) => {
    if (v !== undefined) optics[k] = v;
  };
  set("bands_nm", rgb(o.bands_nm));
  set("absorb_per_m", rgb(o.absorb_per_m));
  set("backscatter_per_m", rgb(o.backscatter_per_m));
  set("refractive_index", num(o.refractive_index));
  set("deep_rgb", rgb(o.deep_rgb));
  if (Array.isArray(o.trains)) {
    const trains = o.trains
      .map((t) => (t && typeof t === "object" ? (t as Record<string, unknown>) : {}))
      .map((t) => ({ wavelength_m: num(t.wavelength_m), amplitude_m: num(t.amplitude_m), period_s: num(t.period_s), dir_deg: num(t.dir_deg) }))
      .filter((t): t is WaveTrain => t.wavelength_m !== undefined && t.wavelength_m > 0 && t.amplitude_m !== undefined && t.period_s !== undefined && t.period_s > 0 && t.dir_deg !== undefined)
      .slice(0, MAX_TRAINS);
    if (trains.length) optics.trains = trains;
  }
  set("ripple_cutoff_m", num(o.ripple_cutoff_m));
  if (typeof o.superfluid === "boolean") optics.superfluid = o.superfluid;
  if (typeof o.liquid_note === "string" && o.liquid_note) optics.liquid_note = o.liquid_note;
  set("whitecap_fraction", num(o.whitecap_fraction));
  set("foam_albedo", num(o.foam_albedo));
  set("streak_dir_deg", num(o.streak_dir_deg));
  set("wave_m", num(o.wave_m));
  set("period_s", num(o.period_s));
  const miss = (keys: readonly (keyof SeaOptics)[]) => keys.filter((k) => optics[k] === undefined) as string[];
  return { optics, missing: { colour: miss(SEA_STEPS.colour), waves: miss(SEA_STEPS.waves), froth: miss(SEA_STEPS.froth) } };
}

/** The most wave trains a shader sums (the kernel sends at most this many). */
export const MAX_TRAINS = 6;

/**
 * Fresnel reflectance of unpolarised light at a surface from a medium of index 1 into one of index n, at the cosine
 * of the angle of incidence (the mean of the s and p reflectances). Total internal reflection cannot happen from
 * above, so for n ≥ 1 this is always below 1.
 */
export function fresnel(n: number, cosI: number): number {
  const c = Math.min(1, Math.max(0, cosI));
  const s2 = 1 - c * c;
  const st2 = s2 / (n * n);
  if (st2 >= 1) return 1;
  const ct = Math.sqrt(1 - st2);
  const rs = (c - n * ct) / (c + n * ct);
  const rp = (n * c - ct) / (n * c + ct);
  return 0.5 * (rs * rs + rp * rp);
}

/** The tilts a rough sea's mirroring is summed over: how many, and how far out, in the waves' own spread along the look. */
export const TILTS = { looks: 6, across: 2.4 };

/**
 * What level water with undrawn waves of mean square slope `s2` mirrors, seen `down` (the sine of the angle the look goes
 * down by): the share of light it throws back, and how high above level (a sine) that light came from. Each slope counts by
 * how much of it the eye sees, and where the light came from also by how much it mirrors. Far off an eye sees mostly the
 * waves' near faces, so a rough sea mirrors far less than a flat one, and the sky higher up: it is darker than the sky
 * beyond it, and the horizon shows (slopes: Cox and Munk 1954; the same mean of a sea's reflectance: Bruneton, Neyret and
 * Holzschuch 2010, Computer Graphics Forum 29, 487).
 */
export function roughMirror(n: number, down: number, s2: number, looks = TILTS.looks): { share: number; up: number } {
  const sd = Math.sqrt(s2 / 2);
  const flat = Math.sqrt(1 - down * down);
  let [seen, back, x, z] = [0, 0, 0, 0];
  for (let i = 0; i < looks; i++) {
    const t = TILTS.across * ((2 * (i + 0.5)) / looks - 1);
    const long = Math.hypot(sd * t, 1);
    const m = [(-sd * t) / long, 1 / long] as const;
    const faces = Math.max(0, down * m[1] - flat * m[0]);
    const w = faces * Math.exp((-t * t) / 2);
    const mirrored = w * fresnel(n, faces);
    seen += w;
    back += mirrored;
    x += mirrored * (flat + 2 * faces * m[0]);
    z += mirrored * Math.abs(-down + 2 * faces * m[1]);
  }
  return { share: back / seen, up: z / Math.hypot(x, z) };
}

/**
 * Light coming back up out of water `depth_m` deep over a floor of reflectance `floor`: the deep water's own
 * reflectance where the water is thick, the floor where it is thin, faded by the round trip down and up through
 * the absorbing liquid, exp(−2 a z) per channel (Beer–Lambert; the diffuse path length is taken as the depth, a
 * fudge-register row). Without the kernel's numbers, the floor alone (the older look).
 */
export function seaBody(o: SeaOptics, depth_m: number, floor: RGB): RGB {
  return liquidBody(o, depth_m, floor);
}

/** Cox and Munk (1954) found a slick, which stills the waves shorter than about 30 cm, to leave under half the mean square slope: at least this share of it is in ripples finer than any train drawn. */
const IN_RIPPLES = 0.5;

/**
 * The ripples drawn close to, between the shortest train and the finest: lengths a step apart, each with the same share of the slopes (as
 * Phillips's saturated seas have for each step in length), fanned about the wind. Where each lies is a picture choice (fudge register, SEA-night).
 */
export const RIPPLES = {
  lengths_m: [1.1, 0.47, 0.2, 0.085],
  turns: [0, 0.9, -1.15],
  /** Each length's fan is turned on from the last by this. */
  askew: 0.37,
  /** The share of the ripples' slopes in them; the rest are finer still. */
  drawn: 0.85,
  /** No crest runs straight, or even, for long: each is bent by two longer waves, one within the other, and comes in groups. */
  bend: { over: 0.23, by: 1.6, again: 0.137, more: 2.3 },
  /** How far a group rises and falls about its mean, and how long it is in waves. */
  groups: { by: 0.8, over: 0.19 },
  /** The share of the slopes too fine to draw that is dealt out patch by patch as glitter. */
  glitter: 0.8,
} as const;

/** The mean square slope of the waves finer than the trains drawn: what the whole sea's `slope_variance` (the kernel's `sse.light.sea_glint`) has over the trains' own. */
export function ripplesLeft(slope_variance: number, trains: readonly TrainDraw[]): number {
  return Math.max(slope_variance - trains.reduce((v, t) => v + (t.a * t.k) ** 2 / 2, 0), IN_RIPPLES * slope_variance);
}

/** A disc of light `half` radians across its half is spread as by this much more mean square slope: a facet's tilt turns its reflection twice as far. */
export const discSlopes = (half: number): number => Math.sin(Math.min(half, Math.PI / 2)) ** 2 / 8;

/**
 * What water of normal `n` sends toward `v` of light from `l` (unit vectors from the water), per unit of that light square
 * on: F(θ) p(tan β) / (4 μ cos⁴β) with Cox and Munk's Gaussian slopes, as eclipse.ts `glintBrdf`, `s2` the mean square slope of
 * the waves not drawn. Here the eye may stand on the shore, where the near waves hide the far ones' backs, so the facets seen and lit
 * are Smith's share of them (his function for these slopes as fitted by Walter et al. 2007, EGSR, equation for Beckmann's G1;
 * used for the sea by Ross, Dion and Potvin 2005, J. Opt. Soc. Am. A 22, 2442). One law for every light: the star, another
 * star, a moon, a bright planet.
 */
export function seaGlint(n: readonly number[], l: readonly number[], v: readonly number[], s2: number, index: number): number {
  const d = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const [ml, mv] = [d(n, l), Math.max(1e-3, d(n, v))];
  if (!(ml > 0)) return 0;
  const sum = [l[0]! + v[0]!, l[1]! + v[1]!, l[2]! + v[2]!];
  const long = Math.hypot(...sum) || 1;
  const h = sum.map((x) => x / long);
  const cb2 = Math.max(1e-2, d(n, h)) ** 2;
  const facets = Math.exp(-(1 - cb2) / cb2 / s2) / (Math.PI * s2 * cb2 * cb2);
  const hidden = (m: number) => {
    const a = m / Math.sqrt(s2 * Math.max(1e-6, 1 - m * m));
    return a < 1.6 ? (1 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a) : 0;
  };
  return (fresnel(index, d(v, h)) * facets) / (4 * mv * (1 + hidden(mv) + hidden(Math.max(1e-3, ml))));
}

/** The sea in words for the HUD and the card: what the kernel said about the liquid, and what is still to come. */
export function seaWords(o: SeaOptics, missing: ReturnType<typeof readSeaOptics>["missing"]): string {
  const parts: string[] = [];
  if (o.liquid_note) parts.push(o.liquid_note.replace(/\.$/, ""));
  if (o.superfluid) parts.push("superfluid");
  if (o.deep_rgb && o.absorb_per_m) {
    const a = o.absorb_per_m;
    const reddest = a[0] >= a[2] ? "red" : "blue";
    parts.push(`light fades through it fastest in ${reddest} (${fmt(Math.max(a[0], a[2]))} per metre)`);
  }
  const waiting = [missing.colour.length ? "its own colour" : "", missing.waves.length ? "its own waves" : "", missing.froth.length ? "froth" : ""].filter(Boolean);
  if (waiting.length) parts.push(`waiting on the kernel for ${waiting.join(", ")}`);
  return parts.length ? `${parts.join("; ")}.` : "";
}

/** Two significant figures, as a plain number (figures through ui-contract once its plain-number helper lands). */
const fmt = (x: number) => {
  if (!(x > 0)) return "0";
  const e = Math.floor(Math.log10(x)) - 1;
  return String(e < 0 ? Math.round(x * 10 ** -e) / 10 ** -e : Math.round(x / 10 ** e) * 10 ** e);
};

/** One train as the shader draws it: wavenumber (rad/m), amplitude (m), angular frequency (rad/s), heading (rad from east), phase. */
export interface TrainDraw {
  k: number;
  a: number;
  w: number;
  dir: number;
  phase: number;
}

/**
 * Each train's starting phase. The kernel gives a spectrum, not where each crest stands at the universe's time 0,
 * so the phases are spread by the golden angle so that trains never line up (fudge register: a picture choice).
 */
const PHASE_STEP = Math.PI * (3 - Math.sqrt(5));

/**
 * The trains the shader sums, always MAX_TRAINS of them (unused ones have amplitude 0). The kernel's own trains when
 * it sends them (W-sea3: wavelength, amplitude, period, heading, from the liquid's own dispersion); otherwise the
 * older stand-in, `fallback` (V10k: trains round the wind scaled to the significant height, deep-water ω² = g k).
 */
export function trainsToDraw(o: SeaOptics, fallback: TrainDraw[]): { trains: TrainDraw[]; source: "kernel" | "stand-in" } {
  const pad = (ts: TrainDraw[]) => [...ts, ...Array.from({ length: Math.max(0, MAX_TRAINS - ts.length) }, () => ({ k: 0, a: 0, w: 0, dir: 0, phase: 0 }))].slice(0, MAX_TRAINS);
  if (!o.trains?.length) return { trains: pad(fallback), source: "stand-in" };
  return {
    trains: pad(
      o.trains.map((t, i) => ({
        k: (2 * Math.PI) / t.wavelength_m,
        a: Math.max(0, t.amplitude_m),
        w: (2 * Math.PI) / t.period_s,
        dir: (t.dir_deg * Math.PI) / 180,
        phase: (i * PHASE_STEP) % (2 * Math.PI),
      })),
    ),
    source: "kernel",
  };
}

/**
 * The wind-sea drawn on the water (V10k): a few long-crested deep-water wave trains round the wind's direction, each
 * with its own wavelength and the deep-water dispersion ω² = g k, scaled so their combined variance is the kernel's
 * significant height (Hs = 4σ). Wavelength ratio to the peak, angle from the wind (radians), share of amplitude and
 * phase. A stand-in for a full spectrum (fudge register).
 */
export const WAVE_TRAINS: readonly (readonly [number, number, number, number])[] = [
  [1, 0, 0.6, 0],
  [0.62, 0.45, 0.4, 1.7],
  [1.5, -0.35, 0.45, 4.1],
  [0.4, -0.8, 0.25, 2.9],
];
/** The peak train's amplitude for a significant height: Σ (A·share)²/2 = (Hs/4)². */
export function waveAmplitude(wave_m: number): number {
  const sum = WAVE_TRAINS.reduce((t, w) => t + w[2] * w[2], 0);
  return (Math.max(0, wave_m) / 4) * Math.sqrt(2 / sum);
}

/** The stand-in trains for a significant height and peak period (V10k), in the form the shader draws. */
export function standInTrains(wave_m: number, period_s: number, dir_rad: number, gravity_m_s2: number): TrainDraw[] {
  if (!(wave_m > 0 && period_s > 0)) return [];
  const kPeak = (4 * Math.PI * Math.PI) / (gravity_m_s2 * period_s * period_s);
  const a = waveAmplitude(wave_m);
  return WAVE_TRAINS.map(([len, ang, share, ph]) => {
    const k = kPeak / len;
    return { k, a: a * share, w: Math.sqrt(gravity_m_s2 * k), dir: dir_rad + ang, phase: ph };
  });
}

/** The trains a sea is drawn with, for the shader and for whatever floats on it: the kernel's own, or the stand-in. */
export const trainsOf = (sea: { wave_m: number; period_s: number; dir_rad: number; gravity_m_s2: number; optics?: SeaOptics } | null | undefined): TrainDraw[] =>
  trainsToDraw(sea?.optics ?? {}, sea ? standInTrains(sea.wave_m, sea.period_s, sea.dir_rad, sea.gravity_m_s2) : []).trains;

/** Where water is too shallow for its waves they stand no higher than this share of its depth (fudge register, FL3). */
export const SHOAL = 0.4;

/**
 * How far waves lift the surface at a place and time, m, and its slope east and north: the sum the shader draws, for
 * whatever floats on it to ride. `share` is how much of a wave so long is drawn there (all of it when left out).
 */
export function swellAt(trains: readonly TrainDraw[], x: number, y: number, t_s: number, depth_m = Infinity, share: (wavelength_m: number) => number = () => 1): { rise_m: number; east: number; north: number } {
  let [rise, east, north, most] = [0, 0, 0, 0];
  for (const t of trains) {
    if (!(t.a > 0 && t.k > 0)) continue;
    const s = share((2 * Math.PI) / t.k);
    const [dx, dy] = [Math.cos(t.dir), Math.sin(t.dir)];
    const at = t.k * (x * dx + y * dy) - t.w * t_s + t.phase;
    most += t.a;
    rise += s * t.a * Math.sin(at);
    ((east += s * t.a * t.k * Math.cos(at) * dx), (north += s * t.a * t.k * Math.cos(at) * dy));
  }
  const low = most > 0 ? Math.min(1, (SHOAL * depth_m) / most) : 0;
  return { rise_m: low * rise, east: low * east, north: low * north };
}

/** Froth as the shader draws it: the share of the surface white, its reflectance and the streaks' heading (rad). */
export function frothToDraw(o: SeaOptics, wind_dir_rad: number): { cover: number; albedo: number; dir: number } | null {
  if (o.whitecap_fraction === undefined || o.foam_albedo === undefined) return null;
  return { cover: Math.min(1, Math.max(0, o.whitecap_fraction)), albedo: Math.min(1, Math.max(0, o.foam_albedo)), dir: o.streak_dir_deg !== undefined ? (o.streak_dir_deg * Math.PI) / 180 : wind_dir_rad };
}
