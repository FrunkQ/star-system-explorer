// The stars a galaxy tore from others, marked on its chart (GE3b): a scatter of dots along each stream and shell, laid by
// the rule True strews them by (strewn.ts), and the turning edge of each shell as an arc. From above and from the side,
// at one true scale. Paths only; the view inks them.
import { drawn, type GalaxyLightPart, type GalaxyShell } from "../../ui-contract/src/index.ts";
import type { Frame } from "./galaxy-marks.ts";
import { keyed01, shareLights, strew, type Strewn } from "./strewn.ts";

export const TORN_MARKS = {
  /** Dots for all of a galaxy's torn stars together, reached at `most_msun` and fewer by equal steps of the logarithm
   * down to none at `least_msun`: a trace of a stream looks like one. And the fewest for one satellite's. */
  dots: 2400,
  most_msun: 1e8,
  fewest: 30,
  /** A satellite's stars under this, M☉, are left off: fewer than a faint star cluster holds. */
  least_msun: 1e4,
  /** The picture reaches out to where this share of the torn stars lie, and no farther than so many times the disc. */
  within: 0.9,
  reach: 8,
  /** A shell's arc is drawn from this share of its satellite's shell stars up. */
  shell_share: 0.04,
} as const;

export interface TornStars {
  /** One for each satellite and shape. */
  of: { from: string; kind: "stream" | "shell"; stars_msun: number; dots: Strewn[]; shells: GalaxyShell[] }[];
  stream_msun: number;
  shell_msun: number;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
};

/** The torn stars that still show as streams or shells; null for a galaxy with none. */
export function tornStars(parts: readonly GalaxyLightPart[]): TornStars | null {
  const these = parts.flatMap((p) => (p.part === "remains" && p.kind !== "mixed remains" && p.stars_msun >= TORN_MARKS.least_msun ? [{ ...p, kind: p.kind }] : []));
  if (!these.length) return null;
  const sum = (kind: string) => these.reduce((a, p) => a + (p.kind === kind ? p.stars_msun : 0), 0);
  const { dots, fewest, least_msun, most_msun } = TORN_MARKS;
  const much = Math.min(1, Math.log(these.reduce((a, p) => a + p.stars_msun, 0) / least_msun) / Math.log(most_msun / least_msun));
  const n = shareLights(these.map((p) => p.stars_msun), dots * much, fewest);
  return {
    of: these.map((p, i) => ({ from: p.from, kind: p.kind, stars_msun: p.stars_msun, dots: strew(p.blobs, n[i]!, hash(p.from), 1), shells: p.shells ?? [] })),
    stream_msun: sum("stream"),
    shell_msun: sum("shell"),
  };
}

/** How far out a picture of them all reaches, kpc: past the disc's edge, to where most of the stars lie. */
export function tornReach(t: TornStars, outer_kpc: number): number {
  const far = t.of.flatMap((s) => s.dots.map((d) => [Math.hypot(...d.at), d.stars] as const)).sort((a, b) => a[0] - b[0]);
  const all = far.reduce((a, d) => a + d[1], 0);
  let passed = 0;
  let r = outer_kpc;
  for (const [d, stars] of far) {
    passed += stars;
    r = d;
    if (passed >= TORN_MARKS.within * all) break;
  }
  return Math.min(TORN_MARKS.reach * outer_kpc, Math.max(1.15 * outer_kpc, 1.1 * r));
}

export type TornSide = "above" | "side";

/** One satellite's marks: its dots in three sizes, small to large, and its shells' arcs (`share` of its shell stars). */
export interface TornPath {
  from: string;
  kind: "stream" | "shell";
  dots: [string, string, string];
  arcs: { d: string; width: number; share: number }[];
}

/** The marks in a frame: from above (y up), or from the side (looking along the disc, its pole up). */
export function tornPaths(t: TornStars, side: TornSide, f: Frame): TornPath[] {
  const up = side === "above" ? 1 : 2;
  const X = (x: number) => f.cx + x * f.k;
  const Y = (y: number) => f.cy - y * f.k;
  const w = 2 * f.cx;
  const h = 2 * f.cy;
  return t.of.map((s, k) => {
    const dots: [string, string, string] = ["", "", ""];
    for (const [i, d] of s.dots.entries()) {
      const x = X(d.at[0]);
      const y = Y(d.at[up]!);
      if (x < 0 || y < 0 || x > w || y > h) continue;
      const pick = keyed01(k, i, 7);
      dots[pick < 0.7 ? 0 : pick < 0.93 ? 1 : 2] += `M${drawn(x)} ${drawn(y)}h0`;
    }
    const all = s.shells.reduce((a, g) => a + g.stars_msun, 0);
    const arcs = s.shells
      .filter((g) => g.stars_msun >= TORN_MARKS.shell_share * all)
      .map((g) => ({ d: arcOf(g, up, X, Y), width: Math.max(1, g.thick_kpc * f.k), share: g.stars_msun / all }))
      .filter((a) => a.d);
    return { from: s.from, kind: s.kind, dots, arcs };
  });
}

/** Where a shell's cap is seen edge on: the part of its sphere's outline that lies inside the cap. */
function arcOf(g: GalaxyShell, up: 1 | 2, X: (x: number) => number, Y: (y: number) => number, steps = 180): string {
  const least = Math.cos((g.half_angle_deg * Math.PI) / 180);
  const inside = (a: number) => Math.cos(a) * g.dir[0] + Math.sin(a) * g.dir[up] >= least;
  // Begun at the middle of the arc's far side, so an arc is never cut where the circle closes.
  const from = Math.atan2(g.dir[up], g.dir[0]) - Math.PI;
  let d = "";
  let pen = false;
  for (let i = 0; i <= steps; i++) {
    const a = from + (2 * Math.PI * i) / steps;
    const on = inside(a);
    if (on) d += `${pen ? "L" : "M"}${drawn(X(g.radius_kpc * Math.cos(a)))} ${drawn(Y(g.radius_kpc * Math.sin(a)))}`;
    pen = on;
  }
  return d.includes("L") ? d : "";
}
