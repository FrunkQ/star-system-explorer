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
import type { GalaxyChart, GalaxyLight, GasGlow, LightPart } from "../../ui-contract/src/index.ts";
import { brightnessAt, heightAt, scarsAt, type DiscScars } from "./galaxy-marks.ts";
import type { Vec3 } from "./frames.ts";
import { constant, SHEET_BANDS, VIEW_BANDS, type ViewBand } from "../../ui-contract/src/index.ts";

/** The view bands light is seen in (the sheet's view rows that some light row names; Mag is a field, not light). */
export type GalaxyBand = Exclude<ViewBand, "mag">;
const viewOf = (id: string | undefined) => SHEET_BANDS.find((v) => v.id === id)?.view_id;
const LIGHT_VIEWS = new Set(SHEET_BANDS.filter((b) => b.kind === "light").map((b) => viewOf(b.view)));
export const GALAXY_BANDS: readonly GalaxyBand[] = VIEW_BANDS.filter((b): b is GalaxyBand => LIGHT_VIEWS.has(b));
/** Bands whose light dust grains (about 0.1 µm) absorb strongly, so a dust lane darkens them: every light row lying
 * between 10 nm and 1 µm (Draine 2003, ARA&A 41, 241: extinction falls steeply past 1 µm). From the sheet's Bands. */
const DUSTY = new Set(SHEET_BANDS.filter((b) => b.kind === "light" && (b.from_m ?? 0) >= 1e-8 && (b.to_m ?? Infinity) <= 1e-6).map((b) => viewOf(b.view)));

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
  /** The share of a ring's light that sits on the arm crests, per unit of the chart's arm contrast: young light (blue
   * stars and their clouds, which trace the arms in blue light) and old light, whose density wave is weaker but real
   * (K-band arm amplitudes of 15 to 60 per cent, Rix and Zaritsky 1995). Laid along the crests as their own emitters, so
   * the arms stay as sharp as the crest and are never blurred by the disc's grid. */
  young_arm: 1,
  old_arm: 0.3,
  /** Young light on a crest is narrower than the crest (the clouds lie along the shock). */
  young_arm_width: 0.7,
  /** The bar's width as a share of its half-length (where the arms start), and the share of the old light inside the
   * bar's reach that it holds (bars carry a few tens of per cent of the inner light; Aguerri et al. 2005). */
  bar_width: 0.3,
  bar_share: 0.5,
  /** Clouds: star-forming clumps a few hundred parsecs across, three octaves of noise at these sizes, this deep (0
   * smooth, 1 fully broken), raised to `young_power` for young light so the knots stand out. */
  clump_rd: [0.5, 0.25, 0.12],
  clump_depth: 0.75,
  young_power: 2.5,
  /** The dust lane lies this far inside each crest (concave side, Roberts 1969) and dims what sits there by up to
   * `lane_dim` of the ring's mean. */
  lane_rd: 0.12,
  lane_dim: 0.6,
  /** Scale heights, kpc: young stars, the old thin disc, and the thick disc the history built (Bland-Hawthorn and
   * Gerhard 2016). */
  young_kpc: 0.1,
  thin_kpc: 0.3,
  thick_kpc: 0.9,
  /** Past this many scale lengths a disturbed disc is ragged: its light broken by noise this deep at the strength of
   * the history's live marks. */
  ragged_from_rd: 2.2,
  ragged_depth: 0.7,
  /** Grid cells: about this many scale lengths across for old light, finer for young. */
  cell_rd: 0.35,
  young_cell_rd: 0.18,
  /** A knot of new stars from a collision takes this share of its ring's young light at size 1. */
  knot_share: 0.04,
  /** The bulge as three round Gaussians (a multi-Gaussian stand-in for a de Vaucouleurs profile; Cappellari 2002):
   * widths over its half-light radius and shares of its light; flattened to `bulge_flat` along the pole. */
  bulge_sigmas: [0.25, 0.75, 2.0],
  bulge_shares: [0.25, 0.45, 0.3],
  bulge_flat: 0.7,
} as const;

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

const seedOf = (key: string) => {
  let v = 2166136261;
  for (const ch of key) v = Math.imul(v ^ ch.charCodeAt(0), 16777619);
  return v >>> 0;
};

/** How near a point is to an arm crest, 0..1 (a Gaussian across the nearest crest point). */
function armNear(x: number, y: number, half: number, dense: [number, number][][]): number {
  let best = 0;
  const lim = 9 * half * half;
  for (const arm of dense) {
    for (const [ax, ay] of arm) {
      const d2 = (ax - x) ** 2 + (ay - y) ** 2;
      if (d2 > lim) continue;
      const v = Math.exp((-0.5 * d2) / (half * half));
      if (v > best) best = v;
    }
  }
  return best;
}

/** Crest points filled in so no gap is wider than half the arm's width. */
function denseArms(arms: readonly (readonly [number, number][])[], half: number): [number, number][][] {
  return arms.map((arm) => {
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
      const steps = Math.floor(Math.hypot(x2 - x, y2 - y) / (half / 2));
      for (let s = 1; s < steps; s++) out.push([x + ((x2 - x) * s) / steps, y + ((y2 - y) * s) / steps]);
    }
    return out;
  });
}

/** The crest points lying between two radii, each with the crest's direction there and the gap to the next point. */
function crestIn(dense: [number, number][][], r0: number, r1: number): { x: number; y: number; r: number; phi: number; tx: number; ty: number; step: number }[] {
  const out: { x: number; y: number; r: number; phi: number; tx: number; ty: number; step: number }[] = [];
  for (const arm of dense) {
    for (let n = 0; n < arm.length; n++) {
      const [x, y] = arm[n]!;
      const r = Math.hypot(x, y);
      if (r < r0 || r >= r1) continue;
      const a = arm[Math.max(0, n - 1)]!;
      const b = arm[Math.min(arm.length - 1, n + 1)]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      out.push({ x, y, r, phi: Math.atan2(y, x), tx: dx / len, ty: dy / len, step: len / 2 });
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
function partIn(p: LightPart, band: GalaxyBand): { out: number; rgb: [number, number, number] } {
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

/** The galaxy's light, ready for the GPU (gpu-light-cloud.ts) and the meter. Places in kpc. */
export interface GalaxyLightCloud {
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  shape: Float32Array;
  /** Each emitter's whole output (lumens in visible light), 64-bit for the meter. */
  lum: Float64Array;
  /** The whole galaxy's output in this band and how much each kind of part carries. */
  total: number;
  /** `glow`: the rings' gas glow, inside `disc`. */
  shares: { disc: number; bulge: number; remains: number; satellites: number; glow: number };
  band: GalaxyBand;
  /** Furthest light from the centre, kpc (the remains reach past the disc). */
  reach_kpc: number;
}

interface Emit {
  x: number;
  y: number;
  z: number;
  /** Covariance, kpc² (xx yy zz xy xz yz). */
  c: [number, number, number, number, number, number];
  out: number;
  rgb: [number, number, number];
}

/** A flat Gaussian on the disc at angle phi: radial and along-the-ring widths and a height. */
function discCov(phi: number, sr: number, st: number, sz: number): Emit["c"] {
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  const a = sr * sr;
  const b = st * st;
  return [a * c * c + b * s * s, a * s * s + b * c * c, sz * sz, (a - b) * c * s, 0, 0];
}

/** Weights normalised so they sum to 1 (all equal if none is positive). */
function normalise(w: number[]): number[] {
  const s = w.reduce((a, v) => a + Math.max(0, v), 0);
  return s > 0 ? w.map((v) => Math.max(0, v) / s) : w.map(() => 1 / Math.max(1, w.length));
}

/**
 * The galaxy's emitters in a band, from the chart (arms, bar, marks) and its light node. Deterministic: the same chart
 * and node give the same emitters on every device.
 */
export function galaxyLightCloud(chart: GalaxyChart, light: GalaxyLight, band: GalaxyBand = "visible"): GalaxyLightCloud {
  const S = GALAXY_SHAPES;
  const rd = Math.max(chart.disc_kpc, 0.1);
  const sc: DiscScars = scarsAt(chart.assembly?.marks ?? [], chart.at_gyr, rd);
  const seed = seedOf(chart.key || chart.halo || "galaxy");
  const half = S.arm_halfwidth_rd * rd;
  const dense = denseArms(chart.arms, half);
  const c = chart.arm_contrast;
  const a0 = chart.arms[0]?.[0];
  const bar = chart.barred && a0 ? { half: a0[0], angle: a0[1] } : null;
  const clumps = S.clump_rd.map((f) => f * rd);
  const cloud = (x: number, y: number) => 0.5 * cloudNoise(seed, x, y, clumps[0]!) + 0.3 * cloudNoise(seed + 1, x, y, clumps[1]!) + 0.2 * cloudNoise(seed + 2, x, y, clumps[2]!);
  // How disturbed the history leaves the disc now: the live marks' union.
  const disturbed = 1 - sc.live.reduce((a, l) => a * (1 - Math.min(1, l.strength)), 1);
  const thick = Math.min(1, sc.thick);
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
  for (const ch of children) {
    if (ch.part !== "ring") continue;
    const r0 = ch.inner_kpc;
    const r1 = ch.outer_kpc;
    for (const [pop, young] of [[ch.old, false], [ch.young, true]] as const) {
      const { out: total, rgb } = partIn(pop, band);
      if (!(total > 0)) continue;
      disc += total;
      const firstPop = out.length;
      const cell = (young ? S.young_cell_rd : S.cell_rd) * rd;
      const nr = Math.max(1, Math.round((r1 - r0) / cell));
      const cells: { x: number; y: number; r: number; phi: number; dr: number; dphi: number; w: number }[] = [];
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
          // The lane: the crest seen from a little further out lies on the crest's inner side.
          const f = 1 + (S.lane_rd * rd) / r;
          const lane = Math.max(0, armNear(x * f, y * f, half, dense) - arm);
          const cl = 1 - S.clump_depth + S.clump_depth * 2 * cloud(x, y);
          // The grid holds the light between the crests (the crests' own share is laid along them below), so the arm
          // only thins it here: a crest's grid cell gives way to the crest's emitters.
          let w = (young ? Math.pow(Math.max(0, cl), S.young_power) : 0.8 + 0.4 * cl) * (1 - 0.8 * arm) * (young ? slope.young : slope.old)(r);
          if (DUSTY.has(band)) w *= 1 - S.lane_dim * c * lane;
          if (bar && r < bar.half * 1.2 && r >= bar.half && !young) {
            const t = phi - bar.angle;
            const along = r * Math.cos(t);
            const across = r * Math.sin(t);
            const inBar = Math.exp(-0.5 * (across / (S.bar_width * bar.half)) ** 2) * (Math.abs(along) < bar.half ? 1 : Math.exp(-((Math.abs(along) - bar.half) / (0.1 * bar.half))));
            w *= 0.5 + 1.5 * inBar;
          }
          w *= brightnessAt(sc, r, phi) * ragged(x, y, r);
          cells.push({ x, y, r, phi, dr: rb - ra, dphi: (2 * Math.PI) / nphi, w });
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
          out.push({ x: kn.r_kpc * Math.cos(kn.phi), y: kn.r_kpc * Math.sin(kn.phi), z: heightAt(sc, kn.r_kpc, kn.phi), c: discCov(kn.phi, 0.12 * rd, 0.12 * rd, S.young_kpc), out: 0, rgb });
          out[out.length - 1]!.out = s * total;
        }
        // At most 0.6 of a ring's young light in its knots; the knots shrink together so the ring's sum is kept.
        if (knotShare > 0.6) {
          for (let i = firstKnot; i < out.length; i++) out[i]!.out *= 0.6 / knotShare;
          knotShare = 0.6;
        }
      }
      const hz = young ? S.young_kpc : S.thin_kpc * (1 - thick) + S.thick_kpc * thick;
      // The crests: each crest point in this ring takes an even part of the ring's arm share (young light broken into
      // knots by the clouds), as an emitter drawn out along the crest and as wide as it across.
      let laid = knotShare;
      const crest = crestIn(dense, r0, r1);
      if (crest.length > 0 && c > 0) {
        const share = Math.min(0.8, (young ? S.young_arm : S.old_arm) * c) * (1 - laid);
        const across = half * (young ? S.young_arm_width : 1);
        const cw = normalise(crest.map((p) => (young ? Math.pow(Math.max(0, 1 - S.clump_depth + S.clump_depth * 2 * cloud(p.x, p.y)), S.young_power) : 1) * brightnessAt(sc, p.r, p.phi) * ragged(p.x, p.y, p.r)));
        for (let i = 0; i < crest.length; i++) {
          const p = crest[i]!;
          out.push({ x: p.x, y: p.y, z: heightAt(sc, p.r, p.phi), c: alongCov(p.tx, p.ty, Math.max(p.step, across), across, hz), out: share * cw[i]! * total, rgb });
        }
        laid += share;
      }
      // The bar: inside its reach half the old light lies along it, an oval as wide as `bar_width` of its length.
      const rm = 0.5 * (r0 + r1);
      if (bar && !young && rm < bar.half) {
        const share = S.bar_share * (1 - laid);
        const tx = Math.cos(bar.angle);
        const ty = Math.sin(bar.angle);
        for (const sgn of [1, -1]) out.push({ x: sgn * rm * tx, y: sgn * rm * ty, z: 0, c: alongCov(tx, ty, Math.max(0.6 * (r1 - r0), 0.05 * bar.half), S.bar_width * bar.half, hz), out: 0.5 * share * total, rgb });
        laid += share;
      }
      const w = normalise(cells.map((q) => q.w));
      for (let i = 0; i < cells.length; i++) {
        const q = cells[i]!;
        const share = w[i]! * (1 - laid);
        if (!(share > 0)) continue;
        out.push({ x: q.x, y: q.y, z: heightAt(sc, q.r, q.phi), c: discCov(q.phi, 0.6 * q.dr, 0.6 * q.r * q.dphi, hz), out: share * total, rgb });
      }
      // The ring's gas glow (the kernel's hydrogen lines from its young stars' ionising light, one line glow block)
      // lies where its young light lies: each young emitter gains the same share of the glow, its colour the two
      // lights mixed by lumens. Hα is the eye's only strong line here, so the arms' knots turn pink.
      const g = young && band === "visible" ? glowIn(ch.glow) : null;
      if (g) {
        disc += g.out;
        glowed += g.out;
        const k = g.out / total;
        for (let i = firstPop; i < out.length; i++) {
          const e = out[i]!;
          const add = e.out * k;
          const sum = e.out + add;
          e.rgb = [(e.out * e.rgb[0] + add * g.rgb[0]) / sum, (e.out * e.rgb[1] + add * g.rgb[1]) / sum, (e.out * e.rgb[2] + add * g.rgb[2]) / sum];
          e.out = sum;
        }
      }
    }
  }
  for (const ch of children) {
    if (ch.part === "bulge") {
      const { out: total, rgb } = partIn(ch.light, band);
      if (!(total > 0)) continue;
      bulge += total;
      for (let i = 0; i < S.bulge_sigmas.length; i++) {
        const s = S.bulge_sigmas[i]! * Math.max(0.05, ch.half_kpc);
        out.push({ x: 0, y: 0, z: 0, c: [s * s, s * s, (s * S.bulge_flat) ** 2, 0, 0, 0], out: S.bulge_shares[i]! * total, rgb });
      }
    } else if (ch.part === "satellite") {
      // A whole dwarf: two round Gaussians holding its light, a core and a wider skirt, together with about half the
      // light inside its half-light radius (a two-Gaussian stand-in for an exponential profile; fudge row "True galaxy
      // shapes"), flattened a little as dwarfs are.
      const { out: total, rgb } = partIn(ch.light, band);
      if (!(total > 0)) continue;
      satellites += total;
      const [x, y, z] = ch.at_kpc;
      for (const [k, share] of [[0.45, 0.5], [1.1, 0.5]] as const) {
        const s = k * Math.max(0.02, ch.half_kpc);
        out.push({ x, y, z, c: [s * s, s * s, (0.7 * s) ** 2, 0, 0, 0], out: share * total, rgb });
      }
    } else if (ch.part === "remains") {
      const { out: per, rgb } = partIn(ch.per_msun, band);
      if (!(per > 0)) continue;
      for (const b of ch.blobs) {
        const o = per * (b[9] ?? 0);
        if (!(o > 0)) continue;
        remains += o;
        out.push({ x: b[0]!, y: b[1]!, z: b[2]!, c: [b[3]!, b[4]!, b[5]!, b[6]!, b[7]!, b[8]!], out: o, rgb });
      }
    }
  }
  const n = out.length;
  const at = new Float32Array(3 * n);
  const sigma = new Float32Array(n);
  const rgb = new Float32Array(3 * n);
  const shape = new Float32Array(6 * n);
  const lum = new Float64Array(n);
  let reach = 0;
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
    rgb.set([e.rgb[0] * i0, e.rgb[1] * i0, e.rgb[2] * i0], 3 * i);
    lum[i] = e.out;
    reach = Math.max(reach, Math.hypot(e.x, e.y, e.z) + 2 * s);
  }
  const total = disc + bulge + remains + satellites;
  const of = (x: number) => x / (total || 1);
  return { at, sigma, rgb, shape, lum, total, shares: { disc: of(disc), bulge: of(bulge), remains: of(remains), satellites: of(satellites), glow: of(glowed) }, band, reach_kpc: reach };
}

/**
 * What the camera's meter reads of a light cloud, cd/m² (or the band's own units over a steradian): the light reaching
 * the eye from everything in the frame over the frame's solid angle (a meter's linear mean). `unit_m` is the cloud's
 * unit in metres; inside an emitter its light comes from all round, so it is counted from its own width.
 */
export function cloudMeter(w: { at: Float32Array; lum: Float64Array; sigma: Float32Array }, unit_m: number, view: { eye: Vec3; forward: Vec3; up: Vec3; fovY: number; aspect: number }): number {
  const { eye, forward: f, up: u } = view;
  const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const ty = Math.tan(view.fovY / 2);
  const tx = ty * view.aspect;
  let lux = 0;
  for (let i = 0; i < w.lum.length; i++) {
    const x = w.at[3 * i]! - eye[0];
    const y = w.at[3 * i + 1]! - eye[1];
    const z = w.at[3 * i + 2]! - eye[2];
    const d = x * f[0] + y * f[1] + z * f[2];
    const s = w.sigma[i]!;
    if (d <= -2 * s) continue;
    // An emitter partly in the frame counts while its middle is within two widths of it.
    const dd = Math.max(d, 1e-9);
    if (Math.abs(x * r[0] + y * r[1] + z * r[2]) > dd * tx + 2 * s || Math.abs(x * u[0] + y * u[1] + z * u[2]) > dd * ty + 2 * s) continue;
    const d2 = Math.max(x * x + y * y + z * z, s * s) * unit_m * unit_m;
    lux += w.lum[i]! / (4 * Math.PI * d2);
  }
  const omega = 4 * Math.asin(Math.sin(Math.atan(tx)) * Math.sin(Math.atan(ty)));
  return lux / omega;
}

/**
 * The same light seen face on as a small picture (RGBA, row 0 at +y), for a device with no GPU and for the charts that
 * show a galaxy as a picture (Galaxies nearby): each emitter splatted as its face-on Gaussian, mapped on a log scale
 * `decades` deep below the brightest pixel. A picture of the same emitters, never a second painter.
 */
export function lightFacePicture(cloud: GalaxyLightCloud, width: number, outer_kpc: number, decades = 4): Uint8ClampedArray {
  const lin = new Float32Array(width * width * 3);
  const px = (2 * outer_kpc) / width;
  for (let i = 0; i < cloud.lum.length; i++) {
    const x0 = cloud.at[3 * i]!;
    const y0 = cloud.at[3 * i + 1]!;
    const xx = Math.max(cloud.shape[6 * i]!, (0.5 * px) ** 2);
    const yy = Math.max(cloud.shape[6 * i + 1]!, (0.5 * px) ** 2);
    const xy = cloud.shape[6 * i + 3]!;
    const det = Math.max(xx * yy - xy * xy, 1e-12);
    const reach = 2.5 * Math.sqrt(Math.max(xx, yy));
    const norm = cloud.lum[i]! / (2 * Math.PI * Math.sqrt(det));
    const c = [cloud.rgb[3 * i]!, cloud.rgb[3 * i + 1]!, cloud.rgb[3 * i + 2]!];
    const cy = 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]! || 1;
    const i0 = Math.max(0, Math.floor((x0 - reach + outer_kpc) / px));
    const i1 = Math.min(width - 1, Math.floor((x0 + reach + outer_kpc) / px));
    const j0 = Math.max(0, Math.floor((outer_kpc - (y0 + reach)) / px));
    const j1 = Math.min(width - 1, Math.floor((outer_kpc - (y0 - reach)) / px));
    for (let j = j0; j <= j1; j++) {
      const dy = outer_kpc - (j + 0.5) * px - y0;
      for (let k = i0; k <= i1; k++) {
        const dx = -outer_kpc + (k + 0.5) * px - x0;
        const q = (yy * dx * dx - 2 * xy * dx * dy + xx * dy * dy) / det;
        if (q > 12.5) continue;
        const v = norm * Math.exp(-0.5 * q);
        const o = 3 * (j * width + k);
        lin[o]! += (v * c[0]!) / cy;
        lin[o + 1]! += (v * c[1]!) / cy;
        lin[o + 2]! += (v * c[2]!) / cy;
      }
    }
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
      return `Visible light in true colour, metered by the camera: every ring's stars by its own history of star formation (young stars blue, gathering in the arms' clouds; old stars warm), dimmed by the dust in its own gas; the gas round the young stars glowing pink in hydrogen as their ultraviolet lights it${cloud.shares.glow > 0 ? ` (${pc(cloud.shares.glow)} of the light)` : ""}; ${parts}.`;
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
