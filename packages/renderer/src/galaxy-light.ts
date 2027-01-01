// The True galaxy on the one Light mechanism (UR2, one render engine design sections 4 and 5). The kernel's scene
// node (`scene_node`, crates/sse-kernel/src/galaxy_light.rs) gives each part's light in physical units: every ring's
// young and old stars, each its own star formation history through the sky's stellar population and behind its own
// dust; the bulge; and the streams, shells and mixed remains of every satellite the galaxy tore apart, each with its
// own galaxy's stars. This lays that light out as soft emitters (gpu-light-cloud.ts) and adds nothing: each part's
// emitters carry exactly its light, so the camera's meter and exposure read the galaxy as they read the web and a
// world (Alex, 18 Dec 2026: "Nebula and Galactic Glow being the same thing mechanically").
//
// Where inside a ring its light sits is the only stand-in (fudge register "True galaxy shapes"): young light gathers
// on the kernel's arm crests in clumps of star-forming clouds, old light follows faintly, the bar draws the inner
// stars into an oval, and the history's marks (galaxy-marks.ts: rings, a lopsided side, driven arms, knots of new
// stars, the warp) push it about. The outer disc is ragged where the history has disturbed it. Every weight is
// normalised within its ring, so the shapes move light and never make it.
//
// Units: kpc for places and widths; luminance cd/m² in visible light, and in the other bands the band's power over the
// same geometry (W/m²/sr), which the meter maps to grey.
import type { GalaxyChart, GalaxyLight, GalaxyLightPart, GasGlow, LightPart } from "../../ui-contract/src/index.ts";
import { brightnessAt, carried, heightAt, ringsAt, scarsAt, type DiscScars } from "./galaxy-marks.ts";
import type { Vec3 } from "./frames.ts";
import type { DustGrain, GivesWay, LightCloud } from "./gpu-light-cloud.ts";
import { aheadShare, keptShare, type SplitLook } from "./soft-volumes.ts";
import { widths, type VolumeKind } from "./near-volumes.ts";
import { STRANDS, STRAND_SIZE, strandTile, throughStrands } from "./galaxy-strands.ts";
import { middleLight } from "./multi-exposure.ts";
import { companionTurn, DISC, discAxes, dwarfAxes, dwarfLights, FLAT, keyedSpin, shareLights, spread, strew } from "./strewn.ts";
import { constant, SHEET_BANDS, VIEW_BANDS, type ViewBand } from "../../ui-contract/src/index.ts";

/** The view bands light is seen in (the sheet's view rows that some light row names; Mag is a field, not light). */
export type GalaxyBand = Exclude<ViewBand, "mag">;
const viewOf = (id: string | undefined) => SHEET_BANDS.find((v) => v.id === id)?.view_id;
const LIGHT_VIEWS = new Set(SHEET_BANDS.filter((b) => b.kind === "light").map((b) => viewOf(b.view)));
export const GALAXY_BANDS: readonly GalaxyBand[] = VIEW_BANDS.filter((b): b is GalaxyBand => LIGHT_VIEWS.has(b));

/** Luminous efficacy at 555 nm, lm/W (the SI definition of the candela): the kernel's seen watts to lumens. */
const KM = 683;
const KPC_M = 1e3 * constant("pc");

/**
 * Stand-in shapes (fudge register "True galaxy shapes"). Widths are shares of the disc's scale length, so a dwarf's arms
 * are as thick for its size as a giant's.
 */
export const GALAXY_SHAPES = {
  /** An arm crest's half-width. */
  arm_halfwidth_rd: 0.18,
  /** An arm stands clear of the disc beside it: along a crest the disc is thinned by up to `arm_clear`, but never by more
   * than `arm_gives` of the light the arm itself lays there. Thinned more, a faint arm would be a dark lane, and the disc
   * between the arms would pass for arms. */
  arm_clear: 0.8,
  arm_gives: 0.5,
  /** The share of a ring's light that sits on the arm crests, per unit of the chart's arm contrast: young light (blue
   * stars and their clouds, which trace the arms in blue light) and old light, whose density wave is weaker but real
   * (K-band arm amplitudes of 15 to 60 per cent, Rix and Zaritsky 1995). Laid along the crests as their own emitters, so
   * the arms stay as sharp as the crest and are never blurred by the disc's grid. */
  young_arm: 1,
  old_arm: 0.3,
  /** Young light on a crest is narrower than the crest (the clouds lie along the shock). */
  young_arm_width: 0.7,
  /** The bar's width as a share of its half-length (the chart's `bar_half_kpc`), and the share of the old light inside the
   * bar's reach that it holds (bars carry a few tens of per cent of the inner light; Aguerri et al. 2005). */
  bar_width: 0.2,
  bar_share: 0.85,
  /** Inside the bar's reach there is little gas but for two narrow lanes along its leading sides (Athanassoula 1992): the
   * share of the dust there that stays (the rest lies outside the bar, as the rest of the dust does), the share of what
   * stays that is in the lanes, and the lanes' way out from the bar's middle line and half-width over its half-length. */
  bar_dust: { kept: 0.15, in_lanes: 0.6, out: 0.17, wide: 0.035 },
  /** Clouds: star-forming clumps a few hundred parsecs across, three octaves of noise at these sizes, this deep (0
   * smooth, 1 fully broken), raised to `young_power` for young light so the knots stand out. */
  clump_rd: [0.5, 0.25, 0.12],
  clump_depth: 0.75,
  young_power: 2.5,
  /** The dust (UR3): each ring's own dust, whole, gathered into dark clouds that lie in front of half the disc's light.
   * This share of it (times the arm contrast) lies in a lane this far inside each crest (the concave side, where the
   * gas is shocked; Roberts 1969) and this wide; the rest is in clouds between the arms, noise at these sizes raised to
   * this power, so most of the disc is clear and the clouds are dark. */
  lane_rd: 0.14,
  lane_width_rd: 0.05,
  lane_share: 0.7,
  dust_clump_rd: [0.45, 0.2, 0.1],
  dust_power: 4,
  /** The clouds are drawn out along the arms this far each way (feathers and spurs, La Vigne et al. 2006). */
  dust_strand_rd: 0.3,
  dust_cell_rd: 0.11,
  dust_long: 1.1,
  dust_narrow: 0.45,
  /** The dust layer's height, kpc: thinner than the old stars, as measured edge on (Xilouris et al. 1999: about half). */
  dust_kpc: 0.12,
  /** Young stars are born in clusters, and hot ones light the gas round them into separate knots (Alex, 22 Dec 2026, with
   * Hubble's NGC 4414 and M51: "was hoping for more like these"). About this many of each over the disc, each ring's own
   * by its share of the young light; their light is spread so every decade of brightness holds the same sum (number
   * against brightness as L^-2: Zhang and Fall 1999 for young clusters' masses; M51's hydrogen knots are L^-2.25 bright
   * and L^-1.42 faint, Lee, Hwang and Lee 2011). */
  clusters: 9000,
  knots: 5000,
  /** The share of the young light in clusters (the rest has drifted apart), and of the glow in knots (the rest is spread,
   * from ionising light that leaks out of them): our own choice. */
  cluster_share: 0.45,
  glow_knots: 0.6,
  /** How much bluer the clusters are than the young light as a whole (blue up and red down by this share). */
  cluster_blue: 0.3,
  /** From the faintest to the brightest, and the widths of a middling one, in scale lengths: brighter is wider, by the
   * cube root of its light. */
  cluster_span: 200,
  cluster_rd: 0.0045,
  /** A cluster seen as its stars is as wide as real ones, kpc: half its light within 3 pc, and wider by its light to the
   * 0.24 (Brown and Gnedin 2021, 6,097 young clusters in 31 galaxies). A round bell's width is that over 1.18; the
   * middling one is twice as bright as the faintest. At the width above, which those still in their dust keep, the ones
   * the eye passed stood on the picture as discs. */
  cluster_kpc: 0.0025,
  cluster_wider: 0.24,
  knot_rd: 0.0085,
  /** They come in families: this many to one, strewn this far about its middle (scale lengths). */
  family: 7,
  family_rd: 0.055,
  /** Of each family, how many clusters are seen as the dust they light and not as stars: our own choice. */
  veiled: 2,
  /** How much more they gather where the young light is thickest: the power of its brightness over the mean. */
  gather: 1,
  /** How far they stray from the crest (its half-widths), and how far inside it the knots lie, next to the lane they are
   * born in. */
  stray: 0.8,
  knot_in: 0.35,
  /** Scale heights, kpc: young stars, the old thin disc, and the thick disc the history built (Bland-Hawthorn and
   * Gerhard 2016). The thick disc is as thick for its length as the Milky Way's (0.9 kpc over 2.6), so a great galaxy
   * stirred right through is a fat disc, not a line. */
  young_kpc: 0.1,
  thin_kpc: 0.3,
  /** The disc's scale length those heights go with, the Milky Way's (Bland-Hawthorn and Gerhard 2016), kpc: a smaller
   * companion's disc is thinner in step. */
  heights_rd_kpc: 2.6,
  thick_rd: 0.35,
  /** The thick disc of one ring: so many parts round it, and so many bells of height at each. */
  thick_parts: 14,
  thick_heights: 3,
  /** Past this many scale lengths a disturbed disc is ragged: its light broken by noise this deep at the strength of
   * the history's live marks. */
  ragged_from_rd: 2.2,
  ragged_depth: 0.7,
  /** Grid cells: about this many scale lengths across for old light, finer for young. */
  cell_rd: 0.35,
  /** Past this many scale lengths out the disc is laid in parts that widen with the distance: hardly any of its light is
   * there, and its thinnest gas can lie sixty scale lengths out. */
  coarser_from_rd: 4,
  young_cell_rd: 0.18,
  /** How much more than the gas the new stars gather in a splash's ring: the power of its lift (the same power by which
   * the arms' gas and new stars outdo the old, Meidt et al. 2021, 3 to 4). */
  ring_young: 3,
  /** A knot of new stars from a collision takes this share of its ring's young light at size 1. */
  knot_share: 0.04,
  /** The bulge as round Gaussians fitted to a de Vaucouleurs profile (Cappellari 2002), so it has no edge to be seen:
   * widths over its half-light radius and shares of its light; flattened to `bulge_flat` along the pole. */
  bulge_sigmas: [0.05, 0.13, 0.33, 0.8, 1.9, 4.6],
  bulge_shares: [0.036, 0.093, 0.197, 0.273, 0.248, 0.153],
  bulge_flat: 0.7,
  /** The bulge is cut into this many slices along the pole, so the dust plane crosses it: its near side is seen
   * through the lanes and its far side over them. */
  bulge_slices: 7,
} as const;

/**
 * How a galaxy's gas and dust clouds give way to smaller ones as the eye nears them (soft-volumes.ts; fudge register
 * "Clouds that split near the eye"). Our own choice, for the look: seven children about half as wide, five times over, take a cloud
 * three hundred parsecs long to ten.
 */
export const GALAXY_CLOUDS: { gas: SplitLook; knot: SplitLook; veil: SplitLook; cluster: SplitLook; dust: SplitLook; most: number } = {
  gas: { children: 7, apart: 0.75, clumpy: 1, hues: 0.55, deepest: 5, from: 0.2 },
  /** The nebulae: small and bright, so they show what they are made of sooner. */
  knot: { children: 7, apart: 0.7, clumpy: 1, hues: 0.55, deepest: 3, from: 0.012 },
  /** Clusters still in the cloud that made them light its dust: blue nebulae. Sooner than the gas: whole, each is a pale ball. */
  veil: { children: 7, apart: 0.7, clumpy: 1, hues: 0.2, deepest: 2, from: 0.004 },
  /** Young clusters come apart into stars at one go, while they are still about a pixel wide: a star is a point at any
   * distance, and all of a cluster's light in one round bell burns out to a hard white ball, however little of it is left
   * whole. As unequal as young stars are, so a few carry most of the light. Points cost next to no pixels, so they take little room. */
  cluster: { children: 16, apart: 0.9998, clumpy: 1.5, hues: 0.2, deepest: 1, from: 0.0003, room: 0.15 },
  dust: { children: 7, apart: 0.75, clumpy: 1, deepest: 5, from: 0.1 },
  /** At most this many near clouds of each kind at once, whatever is flown through. */
  most: 1200,
};

/** Smooth value noise in 0..1 at a point (kpc), from a seed: the clouds' stand-in. */
export function cloudNoise(seed: number, x: number, y: number, size: number): number {
  const h = (i: number, j: number) => {
    let v = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ seed;
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const u = x / size;
  const w = y / size;
  const i = Math.floor(u);
  const j = Math.floor(w);
  const fu = u - i;
  const fw = w - j;
  const su = fu * fu * (3 - 2 * fu);
  const sw = fw * fw * (3 - 2 * fw);
  const a = h(i, j) + (h(i + 1, j) - h(i, j)) * su;
  const b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * su;
  return a + (b - a) * sw;
}

/** A name's own seed for the keyed draws. */
export const seedOf = (key: string) => {
  let v = 2166136261;
  for (const ch of key) v = Math.imul(v ^ ch.charCodeAt(0), 16777619);
  return v >>> 0;
};

/** An arm's crest: its points, and its strength against the galaxy's strongest arm (1). */
interface Crest {
  at: [number, number][];
  heft: number;
}

/** Each arm's strength against the strongest: its set's contrast shared between that set's arms. All 1 when they are
 * alike, or when the kernel says nothing of them. */
function heftsOf(chart: GalaxyChart): number[] {
  const s = chart.arm_strengths;
  if (!s || s.length !== chart.arms.length) return chart.arms.map(() => 1);
  // Arms of one set carry the same contrast, and each its even part of it.
  const each = s.map((v) => v / s.filter((o) => o === v).length);
  const most = Math.max(...each);
  return each.map((v) => (most > 0 ? v / most : 1));
}

/** How near a point is to an arm crest, 0..1 (a Gaussian across the nearest crest point), less for a weaker arm. */
function armNear(x: number, y: number, half: number, dense: Crest[]): number {
  let best = 0;
  const lim = 9 * half * half;
  for (const { at, heft } of dense) {
    for (const [ax, ay] of at) {
      const d2 = (ax - x) ** 2 + (ay - y) ** 2;
      if (d2 > lim) continue;
      const v = heft * Math.exp((-0.5 * d2) / (half * half));
      if (v > best) best = v;
    }
  }
  return best;
}

/** How many times wider the disc's parts are at `r` than within it. */
const coarser = (r: number, rd: number) => Math.max(1, r / (GALAXY_SHAPES.coarser_from_rd * rd));

/** Crest points filled in so no gap is wider than half the arm's width (more, far out). */
function denseArms(arms: readonly (readonly [number, number][])[], half: number, hefts: readonly number[], rd: number): Crest[] {
  return arms.map((arm, i) => {
    const out: [number, number][] = [];
    for (let n = 0; n < arm.length; n++) {
      const [r, phi] = arm[n]!;
      const x = r * Math.cos(phi);
      const y = r * Math.sin(phi);
      out.push([x, y]);
      const next = arm[n + 1];
      if (!next) continue;
      const x2 = next[0] * Math.cos(next[1]);
      const y2 = next[0] * Math.sin(next[1]);
      const steps = Math.floor(Math.hypot(x2 - x, y2 - y) / ((half / 2) * coarser(r, rd)));
      for (let s = 1; s < steps; s++) out.push([x + ((x2 - x) * s) / steps, y + ((y2 - y) * s) / steps]);
    }
    return { at: out, heft: hefts[i]! };
  });
}

/** The crest points lying between two radii, each with the crest's direction there, the gap to the next point and its
 * arm's strength. */
function crestIn(dense: Crest[], r0: number, r1: number): { x: number; y: number; r: number; phi: number; tx: number; ty: number; step: number; heft: number }[] {
  const out: ReturnType<typeof crestIn> = [];
  for (const { at: arm, heft } of dense) {
    for (let n = 0; n < arm.length; n++) {
      const [x, y] = arm[n]!;
      const r = Math.hypot(x, y);
      if (r < r0 || r >= r1) continue;
      const a = arm[Math.max(0, n - 1)]!;
      const b = arm[Math.min(arm.length - 1, n + 1)]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      out.push({ x, y, r, phi: Math.atan2(y, x), tx: dx / len, ty: dy / len, step: len / 2, heft });
    }
  }
  return out;
}

/** A flat Gaussian on the disc drawn out along a direction (tx, ty): widths along it, across it and a height. */
function alongCov(tx: number, ty: number, sa: number, sc: number, sz: number): Emit["c"] {
  const a = sa * sa;
  const b = sc * sc;
  return [a * tx * tx + b * ty * ty, a * ty * ty + b * tx * tx, sz * sz, (a - b) * tx * ty, 0, 0];
}

/** A part's light in a band: its whole output (lumens in visible light, W otherwise) and its colour at Y = 1. */
/** A part's light in a band (lumens in visible, W otherwise) and its colour at unit luminance. */
export function partIn(p: LightPart, band: GalaxyBand): { out: number; rgb: [number, number, number] } {
  if (band === "visible") {
    const [r, g, b] = p.linear_srgb;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b || 1;
    return { out: p.seen_w * KM, rgb: [r / y, g / y, b / y] };
  }
  return { out: Math.max(0, p.bands[band]), rgb: [1, 1, 1] };
}

/** A gas glow's light in visible, lumens, and its colour at unit luminance; null when it gives the eye nothing. */
function glowIn(g: GasGlow | undefined): { out: number; rgb: [number, number, number] } | null {
  if (!g || !(g.seen_w > 0)) return null;
  const [r, gr, b] = g.linear_srgb;
  const y = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
  if (!(y > 0)) return null;
  return { out: g.seen_w * KM, rgb: [r / y, gr / y, b / y] };
}

/** The galaxy's dust, ready for the GPU (gpu-light-cloud.ts `DustCloud`): clouds that take light away. Places in kpc. */
export interface GalaxyDust {
  at: Float32Array;
  sigma: Float32Array;
  shape: Float32Array;
  /** Optical depth through the middle of a round cloud of width sigma, in what the picture's r, g and b show. */
  depth: Float32Array;
  /** Its fine threads, laid along the arms (galaxy-strands.ts). */
  grain: DustGrain;
  /** Each cloud's whole V optical depth over its area, kpc²; the sum is the rings' own. */
  area: Float64Array;
}

/** The galaxy's light, ready for the GPU (gpu-light-cloud.ts) and the meter. Places in kpc. */
export interface GalaxyLightCloud {
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  shape: Float32Array;
  /** Each emitter's whole output (lumens in visible light), 64-bit for its sums. */
  lum: Float64Array;
  /** The same as this camera takes it in, for its meter: a telescope's filters lift the hydrogen line and spread the
   * colours, and a meter that read the eye's light instead blew the nebulae white from close by. */
  taken: Float64Array;
  /** How many of the emitters, the first ones, are the galaxy's own. */
  own: number;
  /** 1 for each emitter that is the disc's old stars: what its tails take. Those born since stay in the disc. */
  old: Uint8Array;
  /** Whose light each emitter is: 0 old stars, 1 young ones, 2 lit gas. */
  kind: Uint8Array;
  /** 1 for each small thing of its own: a cluster or a knot, which moves and is never drawn out. */
  small: Uint8Array;
  /** The mean brightness of the brightest heavy companion's inner half, cd/m²; 0 with none. */
  heavy_cd: number;
  /** The rest, which a composite exposes for longer (multi-exposure.ts): the companion galaxies, then the streams and
   * shells of what it tore apart, each a run of emitters. */
  apart: { kind: "companions" | "dwarfs" | "streams"; from: number; to: number }[];
  /** The whole galaxy's output in this band and how much each kind of part carries. */
  total: number;
  /** `glow`: the rings' gas glow, inside `disc`. */
  shares: { disc: number; bulge: number; remains: number; satellites: number; glow: number };
  band: GalaxyBand;
  /** The dark clouds in front of it; null in a band dust does not touch, or from a node that says nothing of dust. */
  dust: GalaxyDust | null;
  /** The gas and dust clouds that split near the eye (near-volumes.ts); null in a band that shows neither. */
  soft: { glow: VolumeKind[]; dark: VolumeKind[] } | null;
  /** Furthest light from the centre, kpc (the remains reach past the disc). */
  reach_kpc: number;
}

interface Emit {
  /** The disc's old stars: what a passing galaxy pulls out. */
  old?: boolean;
  kind?: 0 | 1 | 2;
  x: number;
  y: number;
  z: number;
  /** Covariance, kpc² (xx yy zz xy xz yz). */
  c: [number, number, number, number, number, number];
  out: number;
  rgb: [number, number, number];
  /** The picture's own weight on it (a telescope's hydrogen filter); its light as metered stays `out`. */
  boost?: number;
  /** What it splits as near the eye; left out: it does not. */
  soft?: "gas" | "knot" | "veil" | "cluster";
  /** How much brighter it shines than it is seen, per channel: what the dark clouds in front take back. */
  lift?: [number, number, number];
}

/** A flat Gaussian on the disc at angle phi: radial and along-the-ring widths and a height. */
function discCov(phi: number, sr: number, st: number, sz: number): Emit["c"] {
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const a = sr * sr;
  const b = st * st;
  return [a * c * c + b * s * s, a * s * s + b * c * c, sz * sz, (a - b) * c * s, 0, 0];
}

/** A colour at luminance 1 made bluer by a share, its luminance kept. */
function bluer(c: readonly [number, number, number], by: number): [number, number, number] {
  const r = c[0] * (1 - by);
  const b = c[2] * (1 + by);
  return [r, (1 - 0.2126 * r - 0.0722 * b) / 0.7152, b];
}

/** A keyed draw, 0 to 1. */
function keyed(seed: number, i: number, k: number): number {
  let v = Math.imul(i + 1, 374761393) ^ Math.imul(k + 1, 668265263) ^ Math.imul(seed, 2246822519);
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  v = Math.imul(v ^ (v >>> 15), 2654435761);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
}

/**
 * How high one part of a disc stands, of a disc whose light (or dust) falls off by e in each `scale` of height: a
 * falling exponential is a sum of bells whose variances themselves fall off exponentially (Andrews and Mallows 1974),
 * so each part draws its own bell. Edge on the disc then has a bright thin middle and faint wide wings, not one bell's
 * flat slab. No part is thinner than a third of the scale, where single ones would show.
 */
function standing(scale: number, draw: number): number {
  return scale * Math.max(1 / 3, Math.sqrt(-2 * Math.log(1 - 0.88 * draw)));
}

/**
 * A space telescope's picture in place of the eye's (Alex, 22 Dec 2026: "right wavelengths enabled (they should be by
 * default) as this is what people expect to see"). Only what its filters do, and none of it moves light about:
 * - `line`: hydrogen's red line has its own narrow filter, and that exposure is laid over the broad ones at the same
 *   weight for starlight, so the line stands this much stronger against the stars (the broad filter's width over the
 *   narrow one's: Hubble's F555W and F658N).
 * - `filters_um`: its red, green and blue filters (F814W, F555W, F435W) stand further apart than the eye's cones, so the
 *   same star shows more colour. Starlight's colour runs with 1/wavelength, so what the eye sees between its own blue
 *   and red (`eye_um`) is carried on to theirs.
 * - `white`: sunlight is white (blue over red in the Sun's own light, 5772 K, as a screen shows it), as astronomers'
 *   pictures are commonly balanced.
 * - `dust`: what dust takes in those filters over what it takes in green (Cardelli, Clayton and Mathis 1989).
 */
export const TELESCOPE = { line: 15, filters_um: [0.814, 0.555, 0.435], eye_um: [0.61, 0.45], white: 1, dust: [0.6, 1, 1.32], stretch: 0.2 } as const;

/** Starlight's colour through the telescope's three filters, at a luminance of 1. */
export function telescopeColour(c: readonly [number, number, number]): [number, number, number] {
  if (!(c[0] > 0 && c[2] > 0)) return [...c];
  const [i, v, b] = TELESCOPE.filters_um;
  const slope = Math.log(c[2] / c[0] / TELESCOPE.white) / (1 / TELESCOPE.eye_um[1] - 1 / TELESCOPE.eye_um[0]);
  const red = Math.exp(slope * (1 / i - 1 / v));
  const blue = Math.exp(slope * (1 / b - 1 / v));
  const y = 0.2126 * red + 0.7152 + 0.0722 * blue;
  return [red / y, 1 / y, blue / y];
}

/** Weights normalised so they sum to 1 (all equal if none is positive). */
function normalise(w: number[]): number[] {
  const s = w.reduce((a, v) => a + Math.max(0, v), 0);
  return s > 0 ? w.map((v) => Math.max(0, v) / s) : w.map(() => 1 / Math.max(1, w.length));
}

/**
 * The galaxy's emitters in a band, from the chart (arms, bar, marks) and its light node. Deterministic: the same chart
 * and node give the same emitters on every device. With `turned` (radians, the disc's pattern from where it is today) they
 * are laid in the disc's own turning frame, to be drawn turned by as much: its clouds then go round with its arms, and
 * the discs of two dates lie arm on arm. `coarse`: a small galaxy's cells are this many times wider and its clusters and
 * knots as many times fewer, squared. `flat`: a small galaxy's disc is this many times thinner than a great one's, and
 * its cells all stand as high as each other: they are few and wide, so cells of many heights showed one by one, as bars
 * across its arms.
 */
export function galaxyLightCloud(given: GalaxyChart, light: GalaxyLight, band: GalaxyBand = "visible", opts: { telescope?: boolean; turned?: number; coarse?: number; flat?: number } = {}): GalaxyLightCloud {
  const S = GALAXY_SHAPES;
  const back = opts.turned ?? 0;
  const coarse = opts.coarse ?? 1;
  const flat = opts.flat ?? 1;
  const even = opts.flat !== undefined;
  const chart: GalaxyChart = back ? { ...given, arms: given.arms.map((arm) => arm.map(([r, phi]): [number, number] => [r, phi - back])), bar_angle_deg: given.bar_angle_deg == null ? given.bar_angle_deg : given.bar_angle_deg - (back * 180) / Math.PI } : given;
  const rd = Math.max(chart.disc_kpc, 0.1);
  const sc: DiscScars = scarsAt(chart.assembly?.marks ?? [], chart.at_gyr, rd);
  const seed = seedOf(chart.key || chart.halo || "galaxy");
  const half = S.arm_halfwidth_rd * rd;
  const dense = denseArms(chart.arms, half, heftsOf(chart), rd);
  const c = chart.arm_contrast;
  // The kernel's own bar (GA1): a barred galaxy need have no arms to start from its ends.
  const bar = chart.bar_half_kpc ? { half: chart.bar_half_kpc, angle: ((chart.bar_angle_deg ?? 0) * Math.PI) / 180 } : null;
  const clumps = S.clump_rd.map((f) => f * rd);
  const cloud = (x: number, y: number) => 0.5 * cloudNoise(seed, x, y, clumps[0]!) + 0.3 * cloudNoise(seed + 1, x, y, clumps[1]!) + 0.2 * cloudNoise(seed + 2, x, y, clumps[2]!);
  // How disturbed the history leaves the disc now: the live marks' union.
  const disturbed = 1 - sc.live.reduce((a, l) => a * (1 - Math.min(1, l.strength)), 1);
  // The share of the old disc's stars that its history heated into a thick disc: the kernel's own tally of their mass
  // where the chart has it, else the mark's strength. Their light is taken in the same share (older stars give a little
  // less, so this is on the thick side).
  const discStars = (chart.now?.stars ?? 0) - (chart.now?.bulge ?? 0);
  const thickMass = chart.assembly?.thick_disc_msun;
  const thick = Math.min(1, sc.thick > 0 && thickMass !== undefined && discStars > 0 ? thickMass / discStars : sc.thick);
  /** Past `ragged_from_rd` a disturbed disc is broken up, arms and all: mean-keeping, holes where the noise is low and
   * the light heaped where it is high. */
  const ragged = (x: number, y: number, r: number) => {
    if (!(r > S.ragged_from_rd * rd && disturbed > 0)) return 1;
    const rag = cloudNoise(seed + 11, x, y, 1.5 * rd) * 0.6 + cloudNoise(seed + 12, x, y, 0.6 * rd) * 0.4;
    const k2 = Math.min(1, (r - S.ragged_from_rd * rd) / (2 * rd));
    return Math.max(0.05, 1 - S.ragged_depth * disturbed * k2 * (1 - 2 * rag));
  };
  const out: Emit[] = [];
  let disc = 0;
  let bulge = 0;
  let remains = 0;
  let satellites = 0;
  let glowed = 0;
  let heavy_cd = 0;
  const children = light.children ?? [];
  // Each population's surface brightness at its rings' middles, so a ring's light falls across it as its neighbours
  // say (log-linear between middles) instead of lying flat in steps: it moves light inside a ring, never between rings.
  const profile = (young: boolean) => {
    const pts: [number, number][] = [];
    for (const ch of children) {
      if (ch.part !== "ring") continue;
      const o = partIn(young ? ch.young : ch.old, band).out;
      const area = Math.PI * (ch.outer_kpc ** 2 - ch.inner_kpc ** 2);
      if (o > 0 && area > 0) pts.push([0.5 * (ch.inner_kpc + ch.outer_kpc), Math.log(o / area)]);
    }
    return (r: number) => {
      if (pts.length === 0) return 1;
      let k = 0;
      while (k < pts.length - 2 && pts[k + 1]![0] < r) k++;
      const [ra, la] = pts[k]!;
      const [rb, lb] = pts[Math.min(k + 1, pts.length - 1)]!;
      const t = rb > ra ? (r - ra) / (rb - ra) : 0;
      return Math.exp(la + (lb - la) * Math.max(-1, Math.min(2, t)));
    };
  };
  const slope = { young: profile(true), old: profile(false) };
  const dust = dustOf(chart, light, band, { telescope: !!opts.telescope, coarse, flat, rd, seed, dense, brightness: (r, phi) => brightnessAt(sc, r, phi), height: (r, phi) => heightAt(sc, r, phi), bar, rings: sc.rings });
  // A ring's light comes from the kernel already dimmed by its dust spread evenly. The dark clouds now take light away
  // where they are, so each population is lifted, channel by channel, by what they take on average seen face on: the
  // ring's light as seen stays the kernel's, and the clouds only move it (dark in the lanes, brighter between).
  const lift = (from: number) => {
    if (!dust) return;
    let whole = 0;
    const seen = [0, 0, 0];
    for (let i = from; i < out.length; i++) {
      const e = out[i]!;
      const t = dust.through(e.x, e.y);
      whole += e.out;
      for (let k = 0; k < 3; k++) seen[k]! += e.out * 0.5 * (1 + throughStrands(t * dust.ratio[k]!));
    }
    if (!(whole > 0)) return;
    const up = seen.map((v) => whole / v);
    for (let i = from; i < out.length; i++) out[i]!.lift = up as [number, number, number];
  };
  const youngAll = children.reduce((a, ch) => a + (ch.part === "ring" ? Math.max(0, partIn(ch.young, band).out) : 0), 0) || 1;
  const line = opts.telescope ? TELESCOPE.line : 1;
  /** Whether this one of the clusters is still in the dust it lights. */
  const veiled = (i: number) => i % S.family < S.veiled;
  /** Many small sources sharing `whole`, placed by the light `from`, kept between two radii. */
  const scatter = (from: readonly Emit[], whole: number, count: number, width_rd: number, inward: number, ring: number, salt: number, rgb: Emit["rgb"], r0: number, r1: number, own: (i: number, l: number) => number | null = () => null): boolean => {
    const n = Math.round(count);
    if (n < 1 || !(whole > 0)) {
      if (whole > 0) for (const e of from.slice()) out.push({ ...e, out: whole / from.length, rgb });
      return false;
    }
    const sums: number[] = [];
    let all = 0;
    // Stars are born where the gas is thickest: the brighter the young light's place, the more than its share are there.
    const thick = from.map((e) => e.out / Math.sqrt(Math.max(1e-12, e.c[0] * e.c[1] - e.c[3] * e.c[3])));
    const mean = thick.reduce((a, v) => a + v, 0) / Math.max(1, thick.length) || 1;
    from.forEach((e, i) => sums.push((all += Math.max(0, e.out) * (thick[i]! / mean) ** S.gather)));
    const lot = (i: number, k: number) => keyed(seed + salt, ring * 8191 + i, k);
    // Evenly through the shares of a dN/dL as L^-2 law: L = 1 / (1 - u (1 - 1/span)).
    const l = Array.from({ length: n }, (_, i) => 1 / (1 - lot(i, 0) * (1 - 1 / S.cluster_span)));
    const sum = l.reduce((a, v) => a + v, 0);
    for (let i = 0; i < n; i++) {
      const home = Math.floor(i / S.family);
      const want = lot(home, 5) * all;
      let a = 0;
      let b = sums.length - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        sums[m]! < want ? (a = m + 1) : (b = m);
      }
      const e = from[a]!;
      // A Gaussian stray with the parent's own shape on the disc.
      const g = S.stray * Math.sqrt(-2 * Math.log(1 - 0.999 * lot(home, 6)));
      const t = 2 * Math.PI * lot(home, 7);
      const near = S.family_rd * rd * Math.sqrt(-2 * Math.log(1 - 0.999 * lot(i, 2)));
      const turn = 2 * Math.PI * lot(i, 3);
      const sx = Math.sqrt(e.c[0]);
      const k = e.c[3] / sx;
      const x = e.x + g * Math.cos(t) * sx + near * Math.cos(turn);
      const y = e.y + g * (Math.cos(t) * k + Math.sin(t) * Math.sqrt(Math.max(0, e.c[1] - k * k))) + near * Math.sin(turn);
      // Back inside its own ring, so a ring's light stays in the ring.
      const r = Math.hypot(x, y) || 1e-6;
      const back = (Math.max(r0, Math.min(r1, r)) - inward) / r;
      const f = back > 0 ? back : 1;
      const w = own(i, l[i]!) ?? width_rd * rd * Math.cbrt(l[i]!);
      const high = 2 * lot(i, 4) - 1;
      out.push({ x: x * f, y: y * f, z: e.z + flat * S.young_kpc * Math.sign(high) * -Math.log(1 - 0.98 * Math.abs(high)), c: [w * w, w * w, w * w, 0, 0, 0], out: (whole * l[i]!) / sum, rgb });
    }
    return true;
  };
  // A splash's ring carries light from one of the disc's rings to the next; the disc's whole is kept.
  const hoops = children.flatMap((ch) => (ch.part === "ring" ? [ch] : []));
  const spans = hoops.map((h) => [h.inner_kpc, h.outer_kpc] as const);
  const moved = {
    old: carried(sc, spans, hoops.map((h) => partIn(h.old, band).out)),
    young: carried(sc, spans, hoops.map((h) => partIn(h.young, band).out), S.ring_young),
  };
  const glowIns = hoops.map((h) => (band === "visible" ? (glowIn(h.glow)?.out ?? 0) : 0));
  const glowMoved = carried(sc, spans, glowIns, S.ring_young);
  for (const [hoop, ch] of hoops.entries()) {
    const r0 = ch.inner_kpc;
    const r1 = ch.outer_kpc;
    for (const [pop, young] of [[ch.old, false], [ch.young, true]] as const) {
      const { out: had, rgb } = partIn(pop, band);
      const total = had * (young ? moved.young : moved.old)[hoop]!;
      if (!(total > 0)) continue;
      disc += total;
      const firstPop = out.length;
      const cell = (young ? S.young_cell_rd * coarse : S.cell_rd) * rd * coarser(0.5 * (r0 + r1), rd);
      const nr = Math.max(1, Math.round((r1 - r0) / cell));
      const cells: { x: number; y: number; r: number; phi: number; dr: number; dphi: number; arm: number; w: number }[] = [];
      for (let ir = 0; ir < nr; ir++) {
        const ra = r0 + ((r1 - r0) * ir) / nr;
        const rb = r0 + ((r1 - r0) * (ir + 1)) / nr;
        const r = Math.max(0.02, 0.5 * (ra + rb));
        const nphi = Math.max(6, Math.round((2 * Math.PI * r) / cell));
        // Each ring's grid starts at its own keyed angle, so cells never line up into spokes.
        const turn = cloudNoise(seed + 7, r, young ? 1 : 0, 1) * 2 * Math.PI;
        for (let k = 0; k < nphi; k++) {
          const phi = turn + (2 * Math.PI * (k + 0.5)) / nphi;
          const x = r * Math.cos(phi);
          const y = r * Math.sin(phi);
          const arm = armNear(x, y, half, dense);
          const cl = 1 - S.clump_depth + S.clump_depth * 2 * cloud(x, y);
          // The grid holds the light between the crests (the crests' own share is laid along them below), so the arm
          // only thins it, once its share is known: a crest's grid cell gives way to the crest's emitters.
          let w = (young ? Math.pow(Math.max(0, cl), S.young_power) : 0.8 + 0.4 * cl) * (young ? slope.young : slope.old)(r);
          if (bar && r < bar.half * 1.2 && r >= bar.half && !young) {
            const t = phi - bar.angle;
            const along = r * Math.cos(t);
            const across = r * Math.sin(t);
            const inBar = Math.exp(-0.5 * (across / (S.bar_width * bar.half)) ** 2) * (Math.abs(along) < bar.half ? 1 : Math.exp(-((Math.abs(along) - bar.half) / (0.1 * bar.half))));
            w *= 0.5 + 1.5 * inBar;
          }
          w *= brightnessAt(sc, r, phi) * (young ? ringsAt(sc, r) ** (S.ring_young - 1) : 1) * ragged(x, y, r);
          cells.push({ x, y, r, phi, dr: rb - ra, dphi: (2 * Math.PI) / nphi, arm, w });
        }
      }
      // Knots of new stars on the disturbed side take a share of their ring's young light.
      let knotShare = 0;
      const firstKnot = out.length;
      if (young) {
        for (const kn of sc.knots) {
          if (kn.r_kpc < r0 || kn.r_kpc >= r1) continue;
          const s = Math.min(0.25, S.knot_share * kn.size);
          knotShare += s;
          out.push({ x: kn.r_kpc * Math.cos(kn.phi), y: kn.r_kpc * Math.sin(kn.phi), z: heightAt(sc, kn.r_kpc, kn.phi), c: discCov(kn.phi, 0.12 * rd, 0.12 * rd, flat * S.young_kpc), out: 0, rgb });
          out[out.length - 1]!.out = s * total;
        }
        // At most 0.6 of a ring's young light in its knots; the knots shrink together so the ring's sum is kept.
        if (knotShare > 0.6) {
          for (let i = firstKnot; i < out.length; i++) out[i]!.out *= 0.6 / knotShare;
          knotShare = 0.6;
        }
      }
      let drawn = 0;
      // Heights in turn, not at random: neighbours along the ring then have every height between them, and edge on no
      // column of tall ones stands up out of the disc.
      const first = keyed(seed + (young ? 81 : 82), ch.index, 0);
      const tall = () => standing(flat * (young ? S.young_kpc : S.thin_kpc), even ? 0.5 : (first + 0.6180339887 * drawn++) % 1);
      // The thick disc is its own people, laid apart from the thin one: one disc of the heights' mean was a fat slab that
      // hid the bulge edge on (UR3f), and thick parts strewn among the thin stood up alone as lumps. Its stars are old and
      // move every way, so it follows no arm: even wide parts round the ring, each place with the whole fall of height.
      if (!young && thick > 0) {
        const rm = 0.5 * (r0 + r1);
        const n = S.thick_parts;
        const pw = normalise(Array.from({ length: n }, (_, i) => brightnessAt(sc, rm, (2 * Math.PI * i) / n)));
        for (let i = 0; i < n; i++) {
          const phi = (2 * Math.PI * i) / n;
          for (let k = 0; k < S.thick_heights; k++) {
            const h = standing(S.thick_rd * rd, (k + 0.5) / S.thick_heights);
            const wide = Math.max(0.6 * h, 0.6 * (r1 - r0));
            out.push({ x: rm * Math.cos(phi), y: rm * Math.sin(phi), z: heightAt(sc, rm, phi), c: discCov(phi, wide, Math.max(wide, (4.4 * rm) / n), h), out: (thick * total * pw[i]!) / S.thick_heights, rgb });
          }
        }
      }
      // The crests: each crest point in this ring takes an even part of the ring's arm share (young light broken into
      // knots by the clouds), as an emitter drawn out along the crest and as wide as it across.
      let laid = young ? knotShare : thick;
      const crest = crestIn(dense, r0, r1);
      if (crest.length > 0 && c > 0) {
        const share = Math.min(0.8, (young ? S.young_arm : S.old_arm) * c) * (1 - laid);
        const across = half * (young ? S.young_arm_width : 1.6);
        const cw = normalise(crest.map((p) => p.heft * (young ? Math.pow(Math.max(0, 1 - S.clump_depth + S.clump_depth * 2 * cloud(p.x, p.y)), S.young_power) : 1) * brightnessAt(sc, p.r, p.phi) * ragged(p.x, p.y, p.r)));
        for (let i = 0; i < crest.length; i++) {
          const p = crest[i]!;
          out.push({ x: p.x, y: p.y, z: heightAt(sc, p.r, p.phi), c: alongCov(p.tx, p.ty, Math.max(p.step, across), across, tall()), out: share * cw[i]! * total, rgb });
        }
        laid += share;
        const cover = cells.reduce((a, q) => a + q.w * q.arm, 0) / (cells.reduce((a, q) => a + q.w, 0) || 1);
        const clear = Math.min(S.arm_clear, (S.arm_gives * share * half) / (cover * across || 1));
        for (const q of cells) q.w *= 1 - clear * q.arm;
      }
      // The bar: inside its reach half the old light lies along it, an oval as wide as `bar_width` of its length.
      const rm = 0.5 * (r0 + r1);
      if (bar && !young && rm < bar.half) {
        // It tapers to its end, as bars do, or it would stop square.
        const share = S.bar_share * (1 - (rm / bar.half) ** 8) * (1 - laid);
        const tx = Math.cos(bar.angle);
        const ty = Math.sin(bar.angle);
        for (const sgn of [1, -1]) out.push({ x: sgn * rm * tx, y: sgn * rm * ty, z: 0, c: alongCov(tx, ty, Math.max(0.6 * (r1 - r0), 0.05 * bar.half), S.bar_width * bar.half, flat * S.thin_kpc), out: 0.5 * share * total, rgb });
        laid += share;
      }
      const w = normalise(cells.map((q) => q.w));
      for (let i = 0; i < cells.length; i++) {
        const q = cells[i]!;
        const share = w[i]! * (1 - laid);
        if (!(share > 0)) continue;
        // Old stars that rise high also stray wide: a tall part is no narrower than its height's half.
        const h = tall();
        const least = young ? 0 : 0.6 * h;
        out.push({ x: q.x, y: q.y, z: heightAt(sc, q.r, q.phi), c: discCov(q.phi, Math.max(least, 0.6 * q.dr), Math.max(least, 0.6 * q.r * q.dphi), h), out: share * total, rgb });
      }
      // Clusters: the young light just laid gives up a share of itself to many small bright ones, each placed at random
      // where that light lies (so they follow the arms, the clouds and the marks) and strayed a little from it.
      const from = young ? out.slice(firstPop) : [];
      if (young) {
        for (const e of from) e.out *= 1 - S.cluster_share;
        // The youngest are the bluest and still together: what the clusters have over the rest in blue, the rest lacks.
        const hot = band === "visible" ? bluer(rgb, S.cluster_blue) : rgb;
        const rest = rgb.map((v, k) => (v - S.cluster_share * hot[k]!) / (1 - S.cluster_share)) as Emit["rgb"];
        for (const e of from) e.rgb = rest;
        const n = out.length;
        const apart = scatter(from, S.cluster_share * total, (S.clusters / coarse ** 2) * (total / youngAll), S.cluster_rd, 0, ch.index, 51, hot, r0, r1, (i, l) => (veiled(i) ? null : S.cluster_kpc * (l / 2) ** S.cluster_wider));
        // Too little light for even one cluster stays a smooth patch, up to a kiloparsec wide. It is no cluster: marked as
        // one, a few hundred of them out at the rim asked to come apart first and left no room for the clusters flown past.
        if (apart) for (let i = n; i < out.length; i++) out[i]!.soft = veiled(i - n) ? "veil" : "cluster";
      }
      // The ring's gas glow (the kernel's hydrogen lines from its young stars' ionising light, one line glow block)
      // lies where its young light lies: most in small separate knots just inside the crest, the rest spread as the
      // young stars that have drifted are. Hα is the eye's only strong line here, so the knots are pink.
      const own = young && band === "visible" ? glowIn(ch.glow) : null;
      const g = own && { ...own, out: own.out * glowMoved[hoop]! };
      if (g) {
        disc += g.out;
        glowed += g.out;
        const each = ((1 - S.glow_knots) * g.out) / ((1 - S.cluster_share) * total);
        for (const e of from) if (e.out > 0) out.push({ ...e, out: e.out * each, rgb: g.rgb, boost: line, soft: "gas" });
        const n = out.length;
        const apart = scatter(from, S.glow_knots * g.out, (S.knots / coarse ** 2) * (total / youngAll), S.knot_rd, S.knot_in * half, ch.index, 61, g.rgb, r0, r1);
        for (let i = n; i < out.length; i++) (out[i]!.boost = line), (out[i]!.soft = apart ? "knot" : "gas");
      }
      lift(firstPop);
      if (!young) for (let i = firstPop; i < out.length; i++) out[i]!.old = true;
      else for (let i = firstPop; i < out.length; i++) out[i]!.kind = out[i]!.soft === "gas" || out[i]!.soft === "knot" ? 2 : 1;
    }
  }
  const dwarfs: Emit[] = [];
  /** Companions heavy enough to be discs: as bright as the galaxy itself, and shown as it is. */
  const companions: Emit[] = [];
  const streams: Emit[] = [];
  // The lights of the strewn stars, shared among the satellites they came from.
  const strands = children.flatMap((ch) => (ch.part === "remains" && ch.kind !== "mixed remains" ? [ch] : []));
  const lights = shareLights(strands.map((ch) => partIn(ch.per_msun, band).out * ch.stars_msun));
  for (const ch of children) {
    if (ch.part === "bulge") {
      const { out: total, rgb } = partIn(ch.light, band);
      if (!(total > 0)) continue;
      bulge += total;
      for (let i = 0; i < S.bulge_sigmas.length; i++) {
        const s = S.bulge_sigmas[i]! * Math.max(0.05, ch.half_kpc);
        // Slices along the pole, each `thin` of the whole height, their middles spread so the sum has the whole's height.
        const n = S.bulge_slices;
        const sz = s * S.bulge_flat;
        const thin = 0.4;
        const mid = (j: number) => (j - (n - 1) / 2) / ((n - 1) / 2);
        const w = normalise(Array.from({ length: n }, (_, j) => Math.exp(-0.5 * (2.2 * mid(j)) ** 2)));
        const var1 = w.reduce((a, v, j) => a + v * mid(j) ** 2, 0);
        const span = sz * Math.sqrt((1 - thin * thin) / var1);
        for (let j = 0; j < n; j++) out.push({ x: 0, y: 0, z: span * mid(j), c: [s * s, s * s, (thin * sz) ** 2, 0, 0, 0], out: S.bulge_shares[i]! * total * w[j]!, rgb });
      }
    } else if (ch.part === "satellite") {
      // A whole dwarf, flattened a little as dwarfs are, some of its stars showing (strewn.ts).
      const { out: total, rgb } = partIn(ch.light, band);
      if (!(total > 0)) continue;
      satellites += total;
      const [x, y, z] = ch.at_kpc;
      const h = Math.max(0.02, ch.half_kpc);
      const own = seedOf(ch.address);
      if (ch.light.seen_w >= DISC.over_w) {
        // A heavy one is a disc, drawn as the galaxy is, turned its own way.
        heavy_cd = Math.max(heavy_cd, middleLight(total, h, KPC_M));
        const disc = companionDisc(own, h, band, false);
        const mix = companionMix(ch.light, children, band);
        const [e, f, n] = discAxes(ch.spin ?? keyedSpin(own), companionTurn(light.at_s));
        const share = [1 - mix.young, mix.young, mix.glow];
        const hue = [mix.old_rgb(rgb), mix.young_rgb, mix.glow_rgb];
        for (let i = 0; i < disc.lum.length; i++) {
          const k = disc.kind[i]!;
          const o = disc.lum[i]! * share[k]! * total;
          if (!(o > 0)) continue;
          if (k === 2) satellites += o;
          const at = (j: 0 | 1 | 2) => disc.at[3 * i]! * e[j] + disc.at[3 * i + 1]! * f[j] + disc.at[3 * i + 2]! * n[j];
          companions.push({ x: x + at(0), y: y + at(1), z: z + at(2), c: turnedCov(disc.shape, 6 * i, e, f, n), out: o, rgb: [0, 1, 2].map((j) => hue[k]![j]! * disc.hue[3 * i + j]!) as Emit["rgb"], ...(k === 2 ? { boost: line } : {}) });
        }
        continue;
      }
      const [e, f, n] = dwarfAxes(own, ch.spin);
      for (const l of dwarfLights(own)) {
        const s = l.size * h;
        const at = (j: 0 | 1 | 2) => h * (l.at[0] * e[j] + l.at[1] * f[j] + l.at[2] * n[j]);
        dwarfs.push({ x: x + at(0), y: y + at(1), z: z + at(2), c: spread(s * s, s * s, 0, (l.grain ? s * s : (FLAT * s) ** 2), e, f, n), out: l.share * total, rgb });
      }
    } else if (ch.part === "remains") {
      const { out: per, rgb } = partIn(ch.per_msun, band);
      if (!(per > 0)) continue;
      if (ch.kind !== "mixed remains") {
        for (const s of strew(ch.blobs, lights[strands.indexOf(ch)]!, seed ^ seedOf(ch.from))) {
          remains += per * s.stars;
          streams.push({ x: s.at[0], y: s.at[1], z: s.at[2], c: s.c, out: per * s.stars, rgb });
        }
      }
      for (const b of ch.blobs) {
        if (ch.kind !== "mixed remains" && (b[10] ?? -1) >= 0) continue;
        const o = per * (b[9] ?? 0);
        if (!(o > 0)) continue;
        remains += o;
        // What has mixed all round is the galaxy's own halo by now; a stream or a shell is still a thing of its own.
        (ch.kind === "mixed remains" ? out : streams).push({ x: b[0]!, y: b[1]!, z: b[2]!, c: [b[3]!, b[4]!, b[5]!, b[6]!, b[7]!, b[8]!], out: o, rgb });
      }
    }
  }
  const own = out.length;
  for (const e of companions) out.push(e);
  const heavy = out.length;
  for (const e of dwarfs) out.push(e);
  const middle = out.length;
  for (const e of streams) out.push(e);
  const n = out.length;
  const at = new Float32Array(3 * n);
  const sigma = new Float32Array(n);
  const rgb = new Float32Array(3 * n);
  const shape = new Float32Array(6 * n);
  const lum = new Float64Array(n);
  const taken = new Float64Array(n);
  const old = Uint8Array.from(out, (e) => (e.old ? 1 : 0));
  const kind = Uint8Array.from(out, (e) => e.kind ?? 0);
  const small = Uint8Array.from(out, (e) => (e.soft && e.soft !== "gas" ? 1 : 0));
  let reach = 0;
  const tint = opts.telescope && band === "visible" ? telescopeColour : (c: Emit["rgb"]) => c;
  for (let i = 0; i < n; i++) {
    const e = out[i]!;
    at.set([e.x, e.y, e.z], 3 * i);
    shape.set(e.c, 6 * i);
    const [xx, yy, zz, xy, xz, yz] = e.c;
    const det = xx * (yy * zz - yz * yz) - xy * (xy * zz - yz * xz) + xz * (xy * yz - yy * xz);
    // The width for the light's sum is the geometric mean of the axes, det^(1/6).
    const s = Math.cbrt(Math.sqrt(Math.max(det, 1e-18)));
    sigma[i] = s;
    // A round Gaussian's luminance over its middle: L / (4π · 2π σ²) (as web-light.ts; the shape keeps the whole light).
    const sm = s * KPC_M;
    const i0 = e.out / (8 * Math.PI * Math.PI * sm * sm);
    const up = e.lift ?? [1, 1, 1];
    // A line is one filter's colour already.
    const c3 = e.boost ? e.rgb : tint(e.rgb);
    const b = i0 * (e.boost ?? 1);
    rgb.set([c3[0] * b * up[0], c3[1] * b * up[1], c3[2] * b * up[2]], 3 * i);
    lum[i] = e.out;
    taken[i] = opts.telescope && band === "visible" ? (((c3[0] * up[0] + c3[1] * up[1] + c3[2] * up[2]) * (e.boost ?? 1)) / 3) * e.out : e.out;
    reach = Math.max(reach, Math.hypot(e.x, e.y, e.z) + 2 * s);
  }
  const total = disc + bulge + remains + satellites;
  const of = (x: number) => x / (total || 1);
  const dark = dust?.cloud ?? null;
  // The gas, the clusters and the dust split; the starlight between them stays smooth.
  const soft = band !== "visible" ? null : {
    glow: (["gas", "knot", "veil", "cluster"] as const).map((k) => ({ at, sigma, shape, value: rgb, wide: widths(shape, (i) => out[i]!.soft === k), look: GALAXY_CLOUDS[k], plain: k === "cluster", seed: seed ^ 71 })),
    dark: dark ? [{ at: dark.at, sigma: dark.sigma, shape: dark.shape, value: dark.depth, wide: widths(dark.shape, () => true), look: GALAXY_CLOUDS.dust, seed: seed ^ 72 }] : [],
  };
  return { soft, at, sigma, rgb, shape, lum, taken, own, old, kind, small, heavy_cd, apart: [{ kind: "companions" as const, from: own, to: heavy }, { kind: "dwarfs" as const, from: heavy, to: middle }, { kind: "streams" as const, from: middle, to: n }].filter((g) => g.to > g.from), total, shares: { disc: of(disc), bulge: of(bulge), remains: of(remains), satellites: of(satellites), glow: of(glowed) }, band, dust: dark, reach_kpc: reach };
}

/** A shape (`xx yy zz xy xz yz`, from `o`) laid along three axes. */
const turnedCov = (c: ArrayLike<number>, o: number, e: readonly number[], f: readonly number[], n: readonly number[]): Emit["c"] => spread(c[o]!, c[o + 1]!, c[o + 3]!, c[o + 2]!, e, f, n);

/** What share of a companion's light its young stars give, the glow of the gas they light over all its starlight, and
 * their colours: as much for its new stars as the galaxy's own give for its. */
export function companionMix(light: LightPart, children: readonly GalaxyLightPart[], band: GalaxyBand): { young: number; glow: number; young_rgb: Emit["rgb"]; glow_rgb: Emit["rgb"]; old_rgb(all: Emit["rgb"]): Emit["rgb"] } {
  let [made, lit, glowing] = [0, 0, 0];
  const young_rgb: Emit["rgb"] = [0, 0, 0];
  const glow_rgb: Emit["rgb"] = [0, 0, 0];
  for (const ch of children) {
    if (ch.part !== "ring") continue;
    const y = partIn(ch.young, band);
    const g = band === "visible" ? glowIn(ch.glow) : null;
    made += ch.young.star_formation_kg_s ?? 0;
    lit += y.out;
    glowing += g?.out ?? 0;
    for (let k = 0; k < 3; k++) (young_rgb[k]! += y.out * y.rgb[k]!), (glow_rgb[k]! += (g?.out ?? 0) * (g?.rgb[k] ?? 0));
  }
  const whole = partIn(light, band).out;
  const makes = light.star_formation_kg_s ?? 0;
  const per = made > 0 && makes > 0 && whole > 0 ? makes / made / whole : 0;
  const young = Math.min(0.9, lit * per);
  const mean = (c: Emit["rgb"], by: number) => (by > 0 ? (c.map((v) => v / by) as Emit["rgb"]) : ([1, 1, 1] as Emit["rgb"]));
  const own = mean(young_rgb, lit);
  return { young, glow: glowing * per, young_rgb: own, glow_rgb: mean(glow_rgb, glowing), old_rgb: (all) => all.map((v, k) => Math.max(0.05 * v, v - young * own[k]!) / (1 - young)) as Emit["rgb"] };
}

/** A heavy companion's disc in its own axes (it turns about +z), kpc. Each kind of light (`kind`, as the galaxy's own)
 * sums to 1, and `hue` is each emitter's colour over its kind's. */
export interface CompanionDisc {
  at: Float32Array;
  sigma: Float32Array;
  shape: Float32Array;
  lum: Float64Array;
  hue: Float32Array;
  kind: Uint8Array;
  small: Uint8Array;
  dust: GalaxyDust | null;
}

const discs = new Map<string, CompanionDisc>();
/** How many companions' discs are kept once laid. */
const DISCS_KEPT = 24;

/**
 * A companion heavy enough to be a disc (strewn.ts `DISC`), laid by the galaxy's own drawing: an exponential disc of its
 * half-light radius with a small bulge, two arms, and, where its gas is told, dust. `area_kpc2`: its dust's V depth over
 * its whole area.
 */
export function companionDisc(seed: number, half_kpc: number, band: GalaxyBand, telescope: boolean, dust?: { by: NonNullable<GalaxyLight["dust"]>; area_kpc2: number } | null): CompanionDisc {
  const key = `${seed}|${half_kpc}|${band}|${telescope}|${dust ? `${dust.area_kpc2}|${JSON.stringify(dust.by)}` : ""}`;
  const had = discs.get(key);
  if (had) return had;
  const rd = half_kpc / 1.678;
  const bulge = DISC.bulge_share;
  const inside = (r: number) => 1 - (1 + r) * Math.exp(-r);
  const all = inside(DISC.rings * DISC.ring_rd);
  const white = (w: number): LightPart => ({ seen_w: w / KM, linear_srgb: [1, 1, 1], bands: Object.fromEntries(GALAXY_BANDS.map((b) => [b, w])) as LightPart["bands"], star_formation_kg_s: 0, stars_msun: 0, gas_msun: 0 });
  const children: GalaxyLightPart[] = Array.from({ length: DISC.rings }, (_, i) => {
    const [a, b] = [i * DISC.ring_rd, (i + 1) * DISC.ring_rd];
    const share = (inside(b) - inside(a)) / all;
    // Gas lies twice as far out as the stars.
    const gas = (inside(b / 2) - inside(a / 2)) / inside((DISC.rings * DISC.ring_rd) / 2);
    const tau_v = dust ? (dust.area_kpc2 * gas) / (Math.PI * (b * b - a * a) * rd * rd) : 0;
    return { part: "ring", index: i, inner_kpc: a * rd, outer_kpc: b * rd, tau_v, metal_ratio: 1, old: white((1 - bulge) * share), young: white(share), glow: { ionising_per_s: 0, power_w: 0, seen_w: share / KM, linear_srgb: [1, 1, 1], lines: [] } };
  });
  children.push({ part: "bulge", half_kpc: DISC.bulge_half * half_kpc, light: white(bulge) });
  // It turns towards +φ, so its arms trail to -φ.
  const wind = 1 / Math.tan((DISC.pitch_deg * Math.PI) / 180);
  const from = 2 * Math.PI * keyed(seed, 0, 31);
  const arms = [0, 1].map((k) => Array.from({ length: 60 }, (_, i): [number, number] => ((r) => [r * rd, from + k * Math.PI - wind * Math.log(r)])(0.5 * (DISC.arm_ends_rd / 0.5) ** (i / 59))));
  const chart = { key: `companion/${seed}`, halo: "", disc_kpc: rd, arms, arm_contrast: DISC.arms, at_gyr: 0, assembly: null } as unknown as GalaxyChart;
  const c = galaxyLightCloud(chart, { at_s: 0, children, ...(dust ? { dust: dust.by } : {}) } as unknown as GalaxyLight, band, { telescope, coarse: DISC.coarse, flat: Math.min(1, rd / GALAXY_SHAPES.heights_rd_kpc) });
  const hue = new Float32Array(c.rgb.length);
  for (let i = 0; i < c.lum.length; i++) {
    const i0 = c.lum[i]! / (8 * Math.PI * Math.PI * (c.sigma[i]! * KPC_M) ** 2);
    for (let k = 0; k < 3; k++) hue[3 * i + k] = i0 > 0 ? c.rgb[3 * i + k]! / i0 : 0;
  }
  const made = { at: c.at, sigma: c.sigma, shape: c.shape, lum: c.lum, hue, kind: c.kind, small: c.small, dust: c.dust };
  if (discs.size >= DISCS_KEPT) discs.delete(discs.keys().next().value!);
  discs.set(key, made);
  return made;
}

/** How fast the crests open: d ln r / dφ, signed by the way they wind, averaged over the arms (0.2 with no arms). */
function pitchOf(chart: GalaxyChart): number {
  let s = 0;
  let n = 0;
  const hefts = heftsOf(chart);
  for (const [i, arm] of chart.arms.entries()) {
    const a = arm[0];
    const b = arm[arm.length - 1];
    if (!a || !b || a[1] === b[1] || !(a[0] > 0 && b[0] > 0)) continue;
    s += (hefts[i]! * Math.log(b[0] / a[0])) / (b[1] - a[1]);
    n += hefts[i]!;
  }
  return n ? s / n : 0.2;
}

interface DustShape {
  telescope: boolean;
  coarse: number;
  flat: number;
  rd: number;
  seed: number;
  dense: Crest[];
  brightness: (r: number, phi: number) => number;
  height: (r: number, phi: number) => number;
  bar: { half: number; angle: number } | null;
  rings: DiscScars["rings"];
}

/**
 * The rings' dust as dark clouds: each ring's whole dust (its face-on V depth times its area) shared between the lanes
 * along the crests' inner side and the clouds between, so the shapes move dust and never make it.
 */
function dustOf(chart: GalaxyChart, light: GalaxyLight, band: GalaxyBand, q: DustShape): { cloud: GalaxyDust; ratio: [number, number, number]; through: (x: number, y: number) => number } | null {
  const S = GALAXY_SHAPES;
  const d = light.dust;
  if (!d) return null;
  // What the node says of this band: a depth for each screen channel, one for the whole band, or nothing.
  const said = (d as Partial<Record<GalaxyBand, number | readonly [number, number, number]>>)[band] ?? 0;
  const ratio: [number, number, number] = typeof said === "number" ? [said, said, said] : q.telescope ? [said[1] * TELESCOPE.dust[0], said[1], said[1] * TELESCOPE.dust[2]] : [...said];
  if (!(ratio[0] > 0)) return null;
  const { rd, seed } = q;
  const clouds: { x: number; y: number; z: number; c: Emit["c"]; area: number }[] = [];
  // The lane: each crest point moved inward by `lane_rd`.
  const lanes = q.dense.map((arm): Crest => ({
    heft: arm.heft,
    at: arm.at.map(([x, y]): [number, number] => {
      const f = Math.max(0.2, 1 - (S.lane_rd * rd) / Math.max(1e-6, Math.hypot(x, y)));
      return [x * f, y * f];
    }),
  }));
  const sizes = S.dust_clump_rd.map((f) => f * rd);
  const noise = (x: number, y: number) => 0.45 * cloudNoise(seed + 21, x, y, sizes[0]!) + 0.35 * cloudNoise(seed + 22, x, y, sizes[1]!) + 0.2 * cloudNoise(seed + 23, x, y, sizes[2]!);
  // The disc's turning draws clouds out along the arms: the noise is averaged a little way along the spiral's own
  // direction (its pitch from the crests), which leaves strands and spurs, not round spots.
  const pitch = pitchOf(chart);
  /** The way the arms run at a place: a unit direction. */
  const along = (x: number, y: number): [number, number] => {
    const r = Math.hypot(x, y) || 1e-6;
    const l = Math.hypot(1, pitch);
    return [(pitch * x - y) / r / l, (pitch * y + x) / r / l];
  };
  // Each cloud is long along the arms and narrow across, overlapping its neighbours.
  const strand = (x: number, y: number, cell: number) => alongCov(...along(x, y), S.dust_long * cell, S.dust_narrow * cell, standing(q.flat * S.dust_kpc, keyed(seed + 84, clouds.length, 0)));
  /** A cloud's own height: off the disc's middle by up to its layer's, so the lane is ragged edge on. */
  const lifted = (r: number, phi: number) => q.height(r, phi) + q.flat * S.dust_kpc * (2 * keyed(seed + 85, clouds.length, 0) - 1);
  const steps = [-1, -0.6, -0.2, 0.2, 0.6, 1];
  const cloudy = (x: number, y: number) => {
    const [tx, ty] = along(x, y);
    const l = S.dust_strand_rd * rd;
    let v = 0;
    for (const s of steps) v += noise(x + s * l * tx, y + s * l * ty);
    // Averaging narrows the noise about its middle: put its spread back before the power.
    const n = 0.5 + 1.9 * (v / steps.length - 0.5);
    return Math.pow(2 * Math.max(0, n), S.dust_power);
  };
  const dusty = (light.children ?? []).flatMap((ch) => (ch.part === "ring" && ch.tau_v > 0 ? [{ a: ch.inner_kpc, b: ch.outer_kpc, whole: ch.tau_v * Math.PI * (ch.outer_kpc ** 2 - ch.inner_kpc ** 2) }] : []));
  // A splash's ring gathers the dust with the gas.
  const splashed = carried(q, dusty.map((p) => [p.a, p.b] as const), dusty.map((p) => p.whole));
  dusty.forEach((p, i) => (p.whole *= splashed[i]!));
  const bar = q.bar;
  const inBar = (p: { a: number; b: number }) => !!bar && 0.5 * (p.a + p.b) < bar.half;
  const sum = (inside: boolean) => dusty.reduce((s, p) => s + (inBar(p) === inside ? p.whole : 0), 0);
  const [held, free] = [sum(true), sum(false)];
  // What the bar has cleared lies outside it, in the other rings' own shares.
  const outside = free > 0 ? 1 + ((1 - S.bar_dust.kept) * held) / free : 1;
  for (const p of dusty) {
    const { a, b } = p;
    // plumbing: dust area, kpc².
    let whole = p.whole * (inBar(p) ? (free > 0 ? S.bar_dust.kept : 1) : outside);
    if (bar && inBar(p)) {
      // The leading side: the disc turns towards -φ (its arms trail to +φ).
      const [tx, ty] = [Math.cos(bar.angle), Math.sin(bar.angle)];
      const along = 0.5 * (a + b);
      const off = S.bar_dust.out * bar.half * Math.min(1, along / (0.3 * bar.half));
      for (const s of [1, -1]) {
        const [x, y] = [s * (along * tx + off * ty), s * (along * ty - off * tx)];
        clouds.push({ x, y, z: lifted(along, Math.atan2(y, x)), c: alongCov(tx, ty, 0.6 * (b - a), S.bar_dust.wide * bar.half, standing(q.flat * S.dust_kpc, keyed(seed + 86, clouds.length, 0))), area: 0.5 * S.bar_dust.in_lanes * whole });
      }
      whole *= 1 - S.bar_dust.in_lanes;
    }
    const lane = crestIn(lanes, a, b);
    const share = lane.length ? Math.min(0.8, S.lane_share * chart.arm_contrast) : 0;
    const across = S.lane_width_rd * rd;
    const lw = normalise(lane.map((p) => p.heft * (0.3 + cloudy(p.x, p.y)) * q.brightness(p.r, p.phi)));
    lane.forEach((p, i) => clouds.push({ x: p.x, y: p.y, z: lifted(p.r, p.phi), c: alongCov(p.tx, p.ty, Math.max(p.step, across), across, standing(q.flat * S.dust_kpc, keyed(seed + 83, clouds.length, 0))), area: whole * share * lw[i]! }));
    const cell = S.dust_cell_rd * q.coarse * rd * coarser(0.5 * (a + b), rd);
    const nr = Math.max(1, Math.round((b - a) / cell));
    const cells: { x: number; y: number; r: number; phi: number; dr: number; dphi: number; w: number }[] = [];
    for (let ir = 0; ir < nr; ir++) {
      const r = a + ((b - a) * (ir + 0.5)) / nr;
      const nphi = Math.max(6, Math.round((2 * Math.PI * r) / cell));
      const turn = cloudNoise(seed + 27, r, 0, 1) * 2 * Math.PI;
      for (let k = 0; k < nphi; k++) {
        const phi = turn + (2 * Math.PI * (k + 0.5)) / nphi;
        const x = r * Math.cos(phi);
        const y = r * Math.sin(phi);
        cells.push({ x, y, r, phi, dr: (b - a) / nr, dphi: (2 * Math.PI) / nphi, w: cloudy(x, y) * q.brightness(r, phi) });
      }
    }
    // The clear cells (under a twentieth of the mean) are left clear: their dust goes to the clouds.
    const mean = cells.reduce((s, p) => s + p.w, 0) / cells.length;
    const full = cells.filter((p) => p.w >= 0.05 * mean);
    const w = normalise(full.map((p) => p.w));
    full.forEach((p, i) => clouds.push({ x: p.x, y: p.y, z: lifted(p.r, p.phi), c: strand(p.x, p.y, cell), area: whole * (1 - share) * w[i]! }));
  }
  const n = clouds.length;
  if (n === 0) return null;
  const grain: DustGrain = { tile: { bytes: strandTile().bytes, size: STRAND_SIZE, top: STRANDS.top }, round: STRANDS.round, across: STRANDS.across, pitch, finer: STRANDS.finer, layings: STRANDS.layings };
  const cloud: GalaxyDust = { grain, at: new Float32Array(3 * n), sigma: new Float32Array(n), shape: new Float32Array(6 * n), depth: new Float32Array(3 * n), area: new Float64Array(n) };
  // Binned by place, so the depth in front of a point sums only what is near it. Each cloud is in the grid whose bins
  // are as wide as its reach, so it is in nine bins at most: far out one reaches a hundred of the finest bins across.
  const bin = 0.5 * rd;
  const grids = new Map<number, Map<number, number[]>>();
  const keyOf = (ix: number, iy: number) => ix * 0x400000 + iy;
  clouds.forEach((e, i) => {
    cloud.at.set([e.x, e.y, e.z], 3 * i);
    cloud.shape.set(e.c, 6 * i);
    const flat = e.c[0] * e.c[1] - e.c[3] * e.c[3];
    const s = Math.cbrt(Math.sqrt(Math.max(flat * e.c[2], 1e-18)));
    cloud.sigma[i] = s;
    const t = e.area / (2 * Math.PI * s * s);
    cloud.depth.set([t * ratio[0], t * ratio[1], t * ratio[2]], 3 * i);
    cloud.area[i] = e.area;
    const reach = 3 * Math.sqrt(Math.max(e.c[0], e.c[1]));
    const wide = bin * 2 ** Math.max(0, Math.ceil(Math.log2(reach / bin)));
    let bins = grids.get(wide);
    if (!bins) grids.set(wide, (bins = new Map()));
    for (let iy = Math.floor((e.y - reach) / wide); iy <= Math.floor((e.y + reach) / wide); iy++)
      for (let ix = Math.floor((e.x - reach) / wide); ix <= Math.floor((e.x + reach) / wide); ix++) {
        const key = keyOf(ix, iy);
        const at = bins.get(key);
        at ? at.push(i) : bins.set(key, [i]);
      }
  });
  const through = (x: number, y: number) => {
    let t = 0;
    for (const [wide, bins] of grids)
      for (const i of bins.get(keyOf(Math.floor(x / wide), Math.floor(y / wide))) ?? []) {
        const e = clouds[i]!;
        const [xx, yy, , xy] = e.c;
        const det = xx * yy - xy * xy;
        const dx = x - e.x;
        const dy = y - e.y;
        const g = (yy * dx * dx - 2 * xy * dx * dy + xx * dy * dy) / det;
        if (g < 9) t += (e.area / (2 * Math.PI * Math.sqrt(det))) * Math.exp(-0.5 * g);
      }
    return t;
  };
  return { cloud, ratio, through };
}

/**
 * Which way the dark clouds and the light are put in order for this camera (gpu-light-cloud.ts `order`). Every line of
 * sight to a thin disc runs through its height one way, so the order is by height, sharp however the disc is tilted;
 * as the camera comes down to the disc's own plane the order turns to depth along the view.
 */
export function dustOrder(eye: Vec3, forward: Vec3, disc_kpc: number): { toward: Vec3; half: number } {
  const h = 0.3;
  const k = h / Math.max(1e-3, Math.abs(eye[2]));
  const v: Vec3 = [-forward[0] * k, -forward[1] * k, eye[2] < 0 ? -1 : 1];
  const len = Math.hypot(v[0], v[1], v[2]);
  const toward: Vec3 = [v[0] / len, v[1] / len, v[2] / len];
  return { toward, half: h * Math.abs(toward[2]) + 2 * disc_kpc * Math.hypot(toward[0], toward[1]) };
}

/** The meter's lines of sight over the frame, across and down, and how wide an emitter over its distance is met by them
 * (dark clouds are met from further off: they are what stands between the eye and the rest). */
const METER_RAYS = [7, 5] as const;
const METER_NEAR = 0.12;
const METER_NEAR_DARK = 0.04;
/** The one way of reading gives over to the other while a cloud comes this many times nearer, done at the width above. */
const METER_OVER = 1.6;
/** The steps in distance the meter puts dust before or behind light in: so many, each twice as far as the last. */
const METER_STEPS = 16;
const METER_FIRST = 0.002;
/** The power the lines are averaged at: at a half, a black cloud over half the frame let the other half burn out. */
const METER_MEAN = 0.7;

/** What the meter reads: emitters and, if there are any, the dark clouds among them. */
export interface Metered {
  at: Float32Array;
  lum: Float64Array;
  sigma: Float32Array;
  shape?: Float32Array;
  dust?: { at: Float32Array; sigma: Float32Array; shape: Float32Array; depth: Float32Array; gives?: GivesWay | null } | null;
  /** How the emitters give way to the near clouds, where there are any (near-volumes.ts). */
  gives?: GivesWay | null;
}

/** The near clouds as they are drawn this frame, which the meter reads in place of what gave way to them. */
export type MeteredNear = Pick<LightCloud, "at" | "sigma" | "rgb" | "shape" | "weight" | "phase" | "origin" | "live"> & { dust?: { at: Float32Array; sigma: Float32Array; shape: Float32Array; depth: Float32Array; weight?: Float32Array; phase?: Float32Array } | null };

/**
 * What the camera's meter reads of a light cloud, cd/m² (or the band's own units over a steradian): the light reaching
 * the eye along lines of sight over the frame. `unit_m` is the cloud's unit in metres. Far emitters are read whole,
 * their light over the frame's solid angle; near an emitter, or inside it, its light comes from all round, so it is
 * read line by line. Near dark clouds dim what is behind them on each line, as they do in the picture. The lines are
 * put together by a mean between that of their square roots and the plain one (`METER_MEAN`): with an even picture that is its luminance, and neither one
 * bright nebula nor one black cloud coming into the frame swings the whole picture.
 */
export function cloudMeter(w: Metered, unit_m: number, view: { eye: Vec3; forward: Vec3; up: Vec3; fovY: number; aspect: number }, near: MeteredNear | null = null): number {
  const { eye, forward: f, up: u } = view;
  const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const ty = Math.tan(view.fovY / 2);
  const tx = ty * view.aspect;
  const omega = 4 * Math.asin(Math.sin(Math.atan(tx)) * Math.sin(Math.atan(ty)));
  // Lines of sight spread evenly over the frame, close enough together that a near emitter falls smoothly over them.
  const [nx, ny] = METER_RAYS;
  const n = nx * ny;
  const rays = new Float64Array(3 * n);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = tx * ((2 * i + 1) / nx - 1);
      const b = ty * ((2 * j + 1) / ny - 1);
      const l = Math.hypot(1, a, b);
      for (let k = 0; k < 3; k++) rays[3 * (j * nx + i) + k] = (f[k]! + a * r[k]! + b * u[k]!) / l;
    }
  // By line and by step in distance: the light given there and the depth of dust there.
  const light = new Float64Array(n * METER_STEPS);
  const depth = new Float64Array(n * METER_STEPS);
  const step = (d: number) => Math.max(0, Math.min(METER_STEPS - 1.001, Math.log2(Math.max(d, 1e-9) / METER_FIRST) - 0.5));
  /** One Gaussian on every line that meets it: `put` its column (over its middle's place) at its step. */
  const meet = (S: Float32Array | null, o: number, s: number, x: number, y: number, z: number, amount: number, into: Float64Array, drawnWhole = false) => {
    const xx = S ? S[o]! : s * s;
    const yy = S ? S[o + 1]! : s * s;
    const zz = S ? S[o + 2]! : s * s;
    const xy = S ? S[o + 3]! : 0;
    const xz = S ? S[o + 4]! : 0;
    const yz = S ? S[o + 5]! : 0;
    const a = yy * zz - yz * yz;
    const b = xx * zz - xz * xz;
    const c = xx * yy - xy * xy;
    const e = xz * yz - xy * zz;
    const g = xy * yz - xz * yy;
    const h = xy * xz - xx * yz;
    const det = xx * a + xy * e + xz * g;
    if (!(det > 0)) return;
    const px = a * x + e * y + g * z;
    const py = e * x + b * y + h * z;
    const pz = g * x + h * y + c * z;
    const pp = px * x + py * y + pz * z;
    for (let q = 0; q < n; q++) {
      const k0 = rays[3 * q]!;
      const k1 = rays[3 * q + 1]!;
      const k2 = rays[3 * q + 2]!;
      const kp = px * k0 + py * k1 + pz * k2;
      const kk = a * k0 * k0 + b * k1 * k1 + c * k2 * k2 + 2 * (e * k0 * k1 + g * k0 * k2 + h * k1 * k2);
      const off = (pp - (kp * kp) / kk) / det;
      if (off > 18) continue;
      // The Gaussian along the line, whole, times the share of it that is ahead (a logistic for a bell's sum).
      // It lies, on average, where the part of it ahead has its middle (the eye may be inside it).
      const mid = kp / kk;
      // Shared between the two steps it lies between, so nothing jumps from one to the next as the eye moves.
      const s = step(0.5 * (mid + Math.sqrt(mid * mid + (2.5 * det) / kk)));
      const o = q * METER_STEPS + Math.floor(s);
      const column = ((amount / Math.sqrt(kk)) * Math.exp(-0.5 * off)) / (drawnWhole ? 1 : 1 + Math.exp((-1.702 * kp) / Math.sqrt(kk * det)));
      into[o]! += column * (1 - (s % 1));
      into[o + 1]! += column * (s % 1);
    }
  };
  /** Could the frame's lines meet it at all? (Its middle within the frame's cone, or within reach of it.) */
  const wide = Math.hypot(tx, ty);
  const inCone = (x: number, y: number, z: number, d2: number, reach: number) => {
    const d = x * f[0] + y * f[1] + z * f[2];
    return d > -reach && Math.sqrt(Math.max(0, d2 - d * d)) - Math.max(0, d) * wide < reach * Math.hypot(1, wide);
  };
  const widest = (S: Float32Array | undefined, o: number, s: number) => (S ? Math.sqrt(S[o]! + S[o + 1]! + S[o + 2]!) : s);
  const far = new Float64Array(METER_STEPS);
  /** How far one this wide, this far off, has come over from the far reading to the near one (0 to 1). */
  const over = (s: number, d2: number, from: number) => Math.max(0, Math.min(1, 1 + Math.log(s / from / Math.sqrt(Math.max(d2, 1e-30))) / Math.log(METER_OVER)));
  /** What a volume that gives way keeps for itself at this distance (the shader's own rule). */
  const kept = (g: GivesWay | null | undefined, i: number, d2: number) => (g && g.within[i]! > 0 ? keptShare(g.within[i]! / g.ease / Math.sqrt(Math.max(d2, 1e-30)), { from: 1 }) : 1);
  /** One emitter, from its middle's place about the eye. */
  const emitter = (x: number, y: number, z: number, d2: number, s: number, shape: Float32Array | undefined, i: number, lum: number, drawnWhole = false) => {
    const lines = over(s, d2, METER_NEAR);
    if (lines < 1) {
      // Far: all its light comes from its middle, let in evenly as that crosses the frame's edge. It is put at its own
      // distance among the dust: put behind all of it, a cloud's light leapt up as it came near enough for the lines.
      const d = x * f[0] + y * f[1] + z * f[2];
      const wide = 0.5 + (d * tx - Math.abs(x * r[0] + y * r[1] + z * r[2])) / (4 * s);
      const high = 0.5 + (d * ty - Math.abs(x * u[0] + y * u[1] + z * u[2])) / (4 * s);
      if (d > 0 && wide > 0 && high > 0) {
        const o = step(Math.sqrt(d2));
        const got = ((1 - lines) * Math.min(1, wide) * Math.min(1, high) * lum) / d2;
        far[Math.floor(o)]! += got * (1 - (o % 1));
        far[Math.floor(o) + 1]! += got * (o % 1);
      }
    }
    if (lines > 0 && inCone(x, y, z, d2, 6 * widest(shape, 6 * i, s))) meet(shape ?? null, 6 * i, s, x, y, z, (lines * lum) / (2 * Math.PI), light, drawnWhole);
  };
  const darken = (x: number, y: number, z: number, d2: number, s: number, shape: Float32Array, i: number, amount: number, drawnWhole = false) => {
    const lines = over(s, d2, METER_NEAR_DARK);
    if (lines > 0 && inCone(x, y, z, d2, 6 * widest(shape, 6 * i, s))) meet(shape, 6 * i, s, x, y, z, lines * amount * s * s, depth, drawnWhole);
  };
  for (let i = 0; i < w.lum.length; i++) {
    const x = w.at[3 * i]! - eye[0];
    const y = w.at[3 * i + 1]! - eye[1];
    const z = w.at[3 * i + 2]! - eye[2];
    const d2 = x * x + y * y + z * z;
    const own = kept(w.gives, i, d2);
    if (own > 0) emitter(x, y, z, d2, w.sigma[i]!, w.shape, i, own * w.lum[i]!);
  }
  const dark = w.dust;
  if (dark)
    for (let i = 0; i < dark.sigma.length; i++) {
      const x = dark.at[3 * i]! - eye[0];
      const y = dark.at[3 * i + 1]! - eye[1];
      const z = dark.at[3 * i + 2]! - eye[2];
      const d2 = x * x + y * y + z * z;
      const own = kept(dark.gives, i, d2);
      if (own > 0) darken(x, y, z, d2, dark.sigma[i]!, dark.shape, i, own * dark.depth[3 * i + 1]!);
    }
  if (near) {
    // Each is drawn whole on every line that crosses it (what lies round the eye is their fog, already halved).
    // Their places are about their own middle, as is the eye (`origin`).
    const [ox, oy, oz] = near.origin;
    // A middle of brightness b over a width s is this much light in all.
    const whole = (8 * Math.PI * Math.PI * unit_m * unit_m) / 3;
    for (let i = 0; i < (near.live?.count ?? near.sigma.length); i++) {
      const x = near.at[3 * i]! - ox;
      const y = near.at[3 * i + 1]! - oy;
      const z = near.at[3 * i + 2]! - oz;
      const s = near.sigma[i]!;
      const shows = (near.phase?.[4 * i + 3] ?? 0) < 0 ? 1 : aheadShare(x * f[0] + y * f[1] + z * f[2], widest(near.shape, 6 * i, s));
      if (shows > 0) emitter(x, y, z, x * x + y * y + z * z, s, near.shape, i, shows * (near.rgb[3 * i]! + near.rgb[3 * i + 1]! + near.rgb[3 * i + 2]!) * whole * s * s * (near.weight?.[i] ?? 1), true);
    }
    const nd = near.dust;
    if (nd)
      for (let i = 0; i < (near.live?.dark ?? nd.sigma.length); i++) {
        const x = nd.at[3 * i]! - ox;
        const y = nd.at[3 * i + 1]! - oy;
        const z = nd.at[3 * i + 2]! - oz;
        const shows = (nd.phase?.[4 * i + 3] ?? 0) < 0 ? 1 : aheadShare(x * f[0] + y * f[1] + z * f[2], widest(nd.shape, 6 * i, nd.sigma[i]!));
        if (shows > 0) darken(x, y, z, x * x + y * y + z * z, nd.sigma[i]!, nd.shape, i, shows * nd.depth[3 * i + 1]! * (nd.weight?.[i] ?? 1), true);
      }
  }
  let sum = 0;
  for (let q = 0; q < n; q++) {
    // From the furthest step to the eye: half of a step's own dust stands before its own light.
    let seen = 0;
    for (let k = METER_STEPS - 1; k >= 0; k--) {
      const t = Math.exp(-0.5 * depth[q * METER_STEPS + k]!);
      seen = (seen * t + light[q * METER_STEPS + k]! + far[k]! / omega) * t;
    }
    sum += seen ** METER_MEAN;
  }
  return (sum / n) ** (1 / METER_MEAN) / (4 * Math.PI * unit_m * unit_m);
}

/**
 * The same light seen face on as a small picture (RGBA, row 0 at +y), for a device with no GPU and for the charts that
 * show a galaxy as a picture (Galaxies nearby): each emitter splatted as its face-on Gaussian, mapped on a log scale
 * `decades` deep below the brightest pixel. A picture of the same emitters, never a second painter.
 */
export function lightFacePicture(cloud: GalaxyLightCloud, width: number, outer_kpc: number, decades = 4): Uint8ClampedArray {
  const lin = new Float32Array(width * width * 3);
  const px = (2 * outer_kpc) / width;
  /** Every pixel a flat Gaussian covers, with its height there (1 at its middle). */
  const splat = (x0: number, y0: number, xx: number, yy: number, xy: number, det: number, put: (o: number, g: number) => void) => {
    const reach = 2.5 * Math.sqrt(Math.max(xx, yy));
    const i0 = Math.max(0, Math.floor((x0 - reach + outer_kpc) / px));
    const i1 = Math.min(width - 1, Math.floor((x0 + reach + outer_kpc) / px));
    const j0 = Math.max(0, Math.floor((outer_kpc - (y0 + reach)) / px));
    const j1 = Math.min(width - 1, Math.floor((outer_kpc - (y0 - reach)) / px));
    for (let j = j0; j <= j1; j++) {
      const dy = outer_kpc - (j + 0.5) * px - y0;
      for (let k = i0; k <= i1; k++) {
        const dx = -outer_kpc + (k + 0.5) * px - x0;
        const q = (yy * dx * dx - 2 * xy * dx * dy + xx * dy * dy) / det;
        if (q <= 12.5) put(3 * (j * width + k), Math.exp(-0.5 * q));
      }
    }
  };
  // The dark clouds' depth over each pixel, seen from above: light at the disc's middle has half of itself behind them.
  const deep = cloud.dust ? new Float32Array(width * width * 3) : null;
  const d = cloud.dust;
  if (d && deep)
    for (let i = 0; i < d.sigma.length; i++) {
      const xx = Math.max(d.shape[6 * i]!, (0.5 * px) ** 2);
      const yy = Math.max(d.shape[6 * i + 1]!, (0.5 * px) ** 2);
      const xy = d.shape[6 * i + 3]!;
      const det = Math.max(xx * yy - xy * xy, 1e-12);
      const keep = (d.sigma[i]! * d.sigma[i]!) / Math.sqrt(det);
      splat(d.at[3 * i]!, d.at[3 * i + 1]!, xx, yy, xy, det, (o, g) => {
        for (let c = 0; c < 3; c++) deep[o + c]! += d.depth[3 * i + c]! * keep * g;
      });
    }
  // The light through it, its dust in threads finer than a pixel here.
  if (deep) for (let i = 0; i < deep.length; i++) deep[i] = throughStrands(deep[i]!);
  for (let i = 0; i < cloud.lum.length; i++) {
    const xx = Math.max(cloud.shape[6 * i]!, (0.5 * px) ** 2);
    const yy = Math.max(cloud.shape[6 * i + 1]!, (0.5 * px) ** 2);
    const xy = cloud.shape[6 * i + 3]!;
    const det = Math.max(xx * yy - xy * xy, 1e-12);
    // Its middle's brightness times its round area: its whole light as it shines, before the dark clouds.
    const keep = (cloud.sigma[i]! * cloud.sigma[i]!) / Math.sqrt(det);
    const behind = 0.5 - 0.5 * Math.tanh(cloud.at[3 * i + 2]! / 0.3);
    splat(cloud.at[3 * i]!, cloud.at[3 * i + 1]!, xx, yy, xy, det, (o, g) => {
      for (let c = 0; c < 3; c++) lin[o + c]! += cloud.rgb[3 * i + c]! * keep * g * (deep ? 1 - behind + behind * deep[o + c]! : 1);
    });
  }
  let hi = 0;
  for (let k = 0; k < lin.length; k += 3) hi = Math.max(hi, 0.2126 * lin[k]! + 0.7152 * lin[k + 1]! + 0.0722 * lin[k + 2]!);
  const floor = hi / Math.pow(10, decades);
  const out = new Uint8ClampedArray(width * width * 4);
  const enc = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
  for (let k = 0, p = 0; k < lin.length; k += 3, p += 4) {
    const y = 0.2126 * lin[k]! + 0.7152 * lin[k + 1]! + 0.0722 * lin[k + 2]!;
    if (!(y > floor)) continue;
    // A power on the level keeps the faint outer disc visible without flattening the centre.
    const b = Math.pow(Math.log10(y / floor) / decades, 2.2) / y;
    out[p] = enc(lin[k]! * b);
    out[p + 1] = enc(lin[k + 1]! * b);
    out[p + 2] = enc(lin[k + 2]! * b);
    out[p + 3] = 255;
  }
  return out;
}

/** Words for the band: what is drawn, from what. */
export function galaxyLightWords(cloud: GalaxyLightCloud): string {
  const pc = (x: number) => `${Math.round(100 * x)}%`;
  const parts = `the disc ${pc(cloud.shares.disc)}, the bulge ${pc(cloud.shares.bulge)}${cloud.shares.remains > 0.0005 ? `, the streams and shells of torn satellites ${pc(cloud.shares.remains)}` : ""}${cloud.shares.satellites > 0.0005 ? `, the dwarf galaxies still round it ${pc(cloud.shares.satellites)}` : ""}`;
  switch (cloud.band) {
    case "visible":
      return `Visible light in true colour, metered by the camera: every ring's stars by its own history of star formation (young stars blue, gathering in the arms' clouds; old stars warm)${cloud.dust ? ", behind the dust in its own gas, gathered in dark lanes inside the arms and dark clouds between them, which take the blue first" : ", dimmed by the dust in its own gas"}; the gas round the young stars glowing pink in hydrogen as their ultraviolet lights it${cloud.shares.glow > 0 ? ` (${pc(cloud.shares.glow)} of the light)` : ""}; ${parts}.`;
    case "infrared":
      return `Near infrared (2.2 µm), mapped grey and metered: the old stars' mass, seen through the dust; ${parts}.`;
    case "ultraviolet":
      return `Near ultraviolet (U, 0.36 µm), mapped grey and metered: the young stars, deep in the dust of the arms; ${parts}.`;
    case "xray":
      return `X-rays (0.5 to 8 keV), mapped grey and metered: binaries with a young star where stars form, old binaries where the stars are; ${parts}.`;
    default:
      return `Radio at 21 cm, mapped grey and metered: the hydrogen gas itself, gathered in the arms' clouds.`;
  }
}
