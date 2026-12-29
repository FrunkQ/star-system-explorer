// The light of an engine burning in space (TV12): what glows, how bright and what colour, from the kernel's figures for
// its jet (`ship_sums` `jets`). Pure numbers here; gpu-drive-light.ts draws them.
//
// In a vacuum a burning engine shows only what really gives off light or throws it back:
// - its bell's wall, where the wall sheds its heat by glowing (one cooled by its own fuel stays dark);
// - the hot gas in its throat, a little, since clear gas gives off little light;
// - grains in the exhaust (soot, alumina), glowing until they cool and then only lit by the star, thinning as they spread;
// - gas lit in its own lines (an ion drive's xenon);
// - for a drive that throws light itself, that light: seen from inside its beam, and otherwise only the little its
//   mirror scatters. A beam in empty space cannot be seen from the side, so nothing is drawn there.
import { constant, heatCounts, heatRgb, looksAt, nozzleOf, planck, type DriveJet } from "../../ui-contract/src/index.ts";
import { KM_LM_PER_W, lampRgb, luminousEfficacy, type Rgb } from "./lights.ts";
import { cieXyz, linesRgb } from "./line-colour.ts";
import { bellIn, formOf } from "./part-form.ts";
import { frameOf, type PlacedPart } from "./ship-build.ts";
import type { ShipPose } from "./ship-states.ts";
import { turnedBy } from "./space-stand.ts";
import { THERMAL_DECADES, THERMAL_IR_M } from "./true-look.ts";
import { Matrix4, Vector3 } from "three";

type V3 = [number, number, number];

/** An engine that burns: its jet, and its bell. */
export interface Burner extends Nozzle {
  jet: DriveJet;
}

/** An engine's bell in the build's frame. */
export interface Nozzle {
  /** The middle of its exit, metres. */
  exit: V3;
  /** The way its exhaust goes. */
  out: V3;
  /** Its exit's and throat's radii and its bell's length, metres. */
  r_m: number;
  throat_m: number;
  bell_m: number;
  /** Its wall where its own shape says it: rings from the lip in, each this far ahead of it and this wide (to its corners, when flat-sided), metres. */
  rings?: [ahead_m: number, r_m: number][];
  /** A flat-sided nozzle: how many sides round, and the way to its first corner. None is a round bell. */
  flat?: { sides: number; corner: V3 };
}

/** The bell as builder-shapes.ts draws it: its throat as a share of its exit, and its length as a share of the part's. */
export function bellOf(profile?: readonly (readonly [number, number])[] | null): { throat: number; long: number } {
  const p = profile && profile.length > 1 ? profile : null;
  const [ta, tr] = !p ? [0.7, 0.45] : p.length > 2 ? p[p.length - 2]! : [0.7, 0.4];
  return { throat: tr * 0.75, long: ta };
}

/**
 * The engines a burn lights: those that push the build forward (+x) with nothing of the ship in their way, so a stage's
 * engines wait until what is behind them has gone.
 */
export function burners(placed: readonly PlacedPart[], jets: readonly DriveJet[], pose: ShipPose | null = null): Burner[] {
  const by = new Map(jets.map((j) => [j.key, j]));
  return nozzlesAft(placed, pose, (key) => by.has(key)).map(({ key, ...n }) => ({ jet: by.get(key)!, ...n }));
}

/** The nozzles that push the build forward with nothing of the ship in their way, of the engines `asked` for. */
export function nozzlesAft(placed: readonly PlacedPart[], pose: ShipPose | null = null, asked: (key: string) => boolean = () => true): (Nozzle & { key: string })[] {
  const at = new Vector3();
  const stands = placed.map((q) => {
    const { c, m } = frameOf(q);
    const [middle, x] = [new Vector3(...c), new Vector3(m[0], m[1], m[2])];
    const moved: Matrix4 | undefined = pose?.moved.get(q.key);
    if (moved) (middle.applyMatrix4(moved), x.transformDirection(moved));
    const [y, z] = [new Vector3(m[3], m[4], m[5]), new Vector3(m[6], m[7], m[8])];
    if (moved) (y.transformDirection(moved), z.transformDirection(moved));
    return { q, middle, x, y, z };
  });
  return stands.flatMap(({ q, middle, x, y, z }) => {
    if (q.part.kind !== "engine" || !asked(q.key) || x.x < 0.7) return [];
    const [R, L] = [q.part.shape.radius_m, q.part.shape.length_m];
    const exit = middle.clone().addScaledVector(x, -L / 2);
    const blocked = stands.some((o) => {
      if (o.q === q || o.q.part.kind === "engine") return false;
      at.copy(o.middle).sub(exit);
      const along = -at.dot(x);
      const off = Math.sqrt(Math.max(0, at.lengthSq() - along * along));
      return along > 0 && off < R * 0.5;
    });
    if (blocked) return [];
    const stand = { key: q.key, exit: exit.toArray() as V3, out: x.clone().negate().toArray() as V3 };
    const nozzle = nozzleOf(q.part.shape.solids)?.stations;
    if (nozzle) {
      const rings = nozzle.map((s): [number, number] => [s.at * L, Math.max(...s.corners.map((c) => Math.hypot(...c))) * R]);
      const [cy, cz] = nozzle[0]!.corners[0]!;
      const corner = y.clone().multiplyScalar(cy).addScaledVector(z, cz).normalize().toArray() as V3;
      const [long, narrow] = rings[rings.length - 1]!;
      return [{ ...stand, r_m: rings[0]![1], throat_m: narrow, bell_m: long, rings, flat: { sides: nozzle[0]!.corners.length, corner } }];
    }
    const form = formOf(q.part);
    const own = form && bellIn(form, q.part.shape);
    if (own) {
      const [dx, dy, dz] = own.lip;
      const lip = middle.clone().addScaledVector(x, dx).addScaledVector(y, dy).addScaledVector(z, dz);
      const [long, narrow] = own.rings[own.rings.length - 1]!;
      return [{ ...stand, exit: lip.toArray() as V3, r_m: own.rings[0]![1], throat_m: narrow, bell_m: long, rings: own.rings }];
    }
    const b = bellOf(q.part.shape.profile);
    return [{ ...stand, r_m: R, throat_m: R * b.throat, bell_m: L * b.long }];
  });
}

const scale = (c: Readonly<Rgb>, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
const plus = (a: Readonly<Rgb>, b: Readonly<Rgb>): Rgb => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/** A colour's luminance (linear sRGB). */
export const luminance = (c: Readonly<Rgb>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** The light of a surface at `t_k` giving off `share` of a black body's, cd/m² by colour. */
export function heatLight(t_k: number, share = 1): Rgb {
  if (!(t_k > 500) || !(share > 0)) return [0, 0, 0];
  return scale(lampRgb(t_k), (share * luminousEfficacy(t_k) * constant("sigma_SB") * t_k ** 4) / Math.PI);
}
/** What the eye makes of `w` watts in these lines, lumens by colour. */
export function lineLight(w: number, at: readonly (readonly [number, number])[]): Rgb {
  const c = linesRgb(at.map(([nm, p]) => ({ at_m: nm * 1e-9, power_w: p })));
  const lm = KM_LM_PER_W * w * at.reduce((s, [nm, p]) => s + (nm < 380 || nm > 780 ? 0 : p * cieXyz(nm)[1]), 0);
  return luminance(c) > 0 ? scale(c, lm / luminance(c)) : [0, 0, 0];
}


/** What takes an engine's light in: how a hot face's and a set of lines' light come out in its own measure. */
export interface Seeing {
  /** The light of a face at `t_k` giving off `share` of a black body's, for each m² and steradian. */
  heat(t_k: number, share: number): Rgb;
  /** `w` watts in these lines, all ways together. */
  lines(w: number, at: readonly (readonly [number, number])[]): Rgb;
  /** Whether a gas plume is drawn. */
  gas: boolean;
}
const grey = (x: number): Rgb => [x, x, x];
/** The eye: candela and lumens. */
export const BY_EYE: Seeing = { heat: heatLight, lines: lineLight, gas: true };
/** All of it, as what it falls on takes it in: watts. */
export const AS_HEAT: Seeing = {
  heat: (t, share) => grey((share * constant("sigma_SB") * t ** 4) / Math.PI),
  lines: (w, at) => grey(w * at.reduce((s, [, p]) => s + p, 0)),
  gas: true,
};
/**
 * True's infrared, in its star's own brightness: heat at 10 µm, and a drive of light at its own wavelength, through a
 * filter a tenth of that wide. A gas plume's bands are not worked out, so none is drawn (fudge register, F-TV12-infrared).
 */
export const inInfrared = (star_k: number): Seeing => ({
  heat: (t, share) => grey((share * planck(THERMAL_IR_M, t)) / planck(THERMAL_IR_M, star_k)),
  lines: (w, at) => grey(at.reduce((s, [nm, p]) => (nm < IR_FROM_NM ? s : s + (w * p) / (planck(nm * 1e-9, star_k) * nm * 1e-9 * FILTER)), 0)),
  gas: false,
});
const IR_FROM_NM = 3000;
const FILTER = 0.1;
/** A brightness in its star's in infrared's false colour: the heat that would look as bright (ui-contract heat-ramp.ts). */
export const starHeat = (x: number, star_k: number): Rgb => heatRgb(looksAt(x, star_k));
/** The same as an engine is drawn, over full where it is hot (heat-ramp.ts `heatCounts`). */
export const engineHeat = (x: number, star_k: number): Rgb => {
  const t = looksAt(x, star_k);
  return heatRgb(t).map((v) => v * heatCounts(t)) as Rgb;
};
/** The same as a composite's grey (true-look.ts `thermalGrey`). */
export const starGrey = (x: number): number => Math.max(0, Math.min(1, 1 + Math.log10(Math.max(x, 1e-30)) / THERMAL_DECADES));

/**
 * How hot the bell is at a radius, from its mean: less heat reaches it as the gas thins toward the exit (Bartz 1957:
 * the heat goes as the bore's area to the power −0.9), and each ring sheds its own by glowing. Never past what a bell
 * can be made of.
 */
export function bellHeat(wall_k: number, r: number, throat: number, exit: number): number {
  const mean = Math.sqrt((throat * throat + exit * exit) / 2);
  return Math.min(Math.max(wall_k, HOTTEST_BELL_K), wall_k * (mean / Math.max(r, throat)) ** 0.45);
}
/** The hottest a bell is run at, K: near where rhenium and tungsten lose their strength. */
export const HOTTEST_BELL_K = 2700;

/** The plume as it is drawn: thinning from the exit as it spreads. All lengths metres. */
export interface Plume {
  /** Light it gives off at the exit's middle, cd/m² for each metre looked through, by colour. */
  glow: Rgb;
  /** How far on its glow is down to a third; Infinity: it only thins. */
  fade_m: number;
  /** The share of the star's light it throws back for each metre looked through, there. */
  scatter: number;
  /** How its light goes with its thinning: 1, as its grains; 2, where two particles must meet. */
  meets: 1 | 2;
}
/** How fast the plume widens: the tangent of the angle most of it keeps within (fudge register, F-TV12-plume-shape). */
export const PLUME_SPREAD = 0.36;

/** A jet held in by air, in place of a vacuum's free spread: its radius at up to {@link JET_AT} distances behind the nozzle, metres, the nearest first, and how far its glow lasts in it. */
export interface JetInAir {
  wide: readonly (readonly [number, number])[];
  fade_m: number;
}
export const JET_AT = 6;
/** The jet's widths as the drawing holds them, in its exit's radii: always {@link JET_AT} of them, the last leg carried straight on. Null: a vacuum. */
export function jetWidths(air: JetInAir | null | undefined, r_m: number): [number, number][] | null {
  const at = (air?.wide ?? []).filter(([z, r]) => z >= 0 && r > 0).slice(0, JET_AT).map(([z, r]): [number, number] => [z / r_m, r / r_m]);
  if (!at.length) return null;
  if (at[0]![0] > 0) at.unshift([0, 1]);
  at.length = Math.min(at.length, JET_AT);
  while (at.length < JET_AT) {
    const [b, a] = [at[at.length - 1]!, at[at.length - 2] ?? at[at.length - 1]!];
    const long = Math.max(b[0] - a[0], 1);
    at.push([b[0] + long, b[1] + Math.max(0, ((b[1] - a[1]) / long) * long)]);
  }
  return at;
}

/** Everything that shines on one burning engine at `throttle`, in light a camera of the eye's band sees. */
export interface BurnLight {
  /** The bell's light at the throat and the lip, cd/m². */
  bell: [Rgb, Rgb];
  throat: Rgb;
  /** A drive of light: its face from off its beam, and from within it, cd/m². */
  face: Rgb;
  beam: Rgb;
  /** The beam's half-angle, radians. */
  beam_rad: number;
  plume: Plume | null;
  /** The whole engine as one lamp far off, candela: from straight behind, from the side, and what the plume gives every way. */
  aft_cd: Rgb;
  side_cd: Rgb;
  round_cd: Rgb;
  beam_cd: Rgb;
}

const dark = (): Rgb => [0, 0, 0];

export function burnLight(b: Burner, throttle: number, by: Seeing = BY_EYE): BurnLight {
  const { jet, r_m: R, throat_m: rt } = b;
  const on = Math.max(0, Math.min(1, throttle));
  // The heat on the wall goes with the thrust, and what it glows at with its fourth root.
  const wall = on > 0 && jet.wall_k ? jet.wall_k * on ** 0.25 : 0;
  const bell: [Rgb, Rgb] = wall ? [by.heat(bellHeat(wall, rt, rt, R), 1), by.heat(bellHeat(wall, R, rt, R), 1)] : [dark(), dark()];
  // Through the throat its gas shows over the hot wall beyond it; where the gas is not known, the wall alone.
  const gas = jet.throat ? jet.throat.share : 0;
  const throat = on > 0 && jet.throat ? plus(by.heat(jet.throat.k, gas), scale(bell[0], 1 - gas)) : bell[0];
  let aft = scale(throat, Math.PI * rt * rt);
  let side = dark();
  if (wall) {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const r = rt + ((i + 0.5) / n) * (R - rt);
      const L = by.heat(bellHeat(wall, r, rt, R), 1);
      aft = plus(aft, scale(L, (2 * Math.PI * r * (R - rt)) / n));
      side = plus(side, scale(L, (2 * r * b.bell_m) / n));
    }
  }
  let plume: Plume | null = null;
  let round = dark();
  if (on > 0 && jet.grains && by.gas) {
    const g = jet.grains;
    const tau = g.tau * on;
    // Where the grains hide one another only the near ones are seen.
    const seen = tau > 0 ? (1 - Math.exp(-tau)) / tau : 1;
    const glow = scale(by.heat(g.k, 1), ((1 - g.albedo) * tau * seen) / (2 * R));
    plume = { glow, fade_m: g.fade_m, scatter: (g.albedo * tau * seen) / (2 * R), meets: 1 };
    round = scale(glow, Math.PI * R * R * g.fade_m);
  }
  if (on > 0 && jet.lines && by.gas) {
    const lm = by.lines(jet.lines.w * on, jet.lines.at);
    round = scale(lm, 1 / (4 * Math.PI));
    // Spread through a plume that gives light by meetings: its volume so weighted is a cone's first few radii.
    plume = { glow: scale(round, PLUME_SPREAD / (0.5 * Math.PI * R ** 3)), fade_m: Infinity, scatter: 0, meets: 2 };
  }
  let [face, beam] = [dark(), dark()];
  let beam_cd = dark();
  let beam_rad = 0;
  if (on > 0 && jet.beam) {
    const { w, um, half_deg, stray } = jet.beam;
    const lm = by.lines(w * on, [[um * 1000, 1]]);
    const area = Math.PI * R * R;
    beam_rad = (half_deg * Math.PI) / 180;
    face = scale(lm, stray / (Math.PI * area));
    beam_cd = scale(lm, (1 - stray) / (Math.PI * beam_rad * beam_rad));
    beam = scale(beam_cd, 1 / area);
    aft = plus(aft, scale(face, area));
  }
  return { bell, throat, face, beam, beam_rad, plume, aft_cd: aft, side_cd: side, round_cd: round, beam_cd };
}

/** The share of a beam's light sent `angle` off its middle line. */
export const inBeam = (angle: number, half: number) => (half > 0 ? Math.exp(-((angle / half) ** 2)) : 0);

/** A burning engine far off is a point: its light toward an eye that stands along `to` (from it, unit), candela by colour. */
export function towards(l: BurnLight, out: Readonly<V3>, to: Readonly<V3>): Rgb {
  const c = Math.max(-1, Math.min(1, out[0] * to[0] + out[1] * to[1] + out[2] * to[2]));
  const s = Math.sqrt(1 - c * c);
  return plus(plus(scale(l.aft_cd, Math.max(0, c)), scale(l.side_cd, s)), plus(l.round_cd, scale(l.beam_cd, inBeam(Math.acos(c), l.beam_rad))));
}

/** A ship's burning engines as one lamp for what stands near: its light's middle, the way they push, and their sum. */
export interface BurnLamp {
  at: V3;
  out: V3;
  aft: Rgb;
  round: Rgb;
  beam: Rgb;
  beam_rad: number;
  /** As near as it can be taken for a point, metres. */
  soft_m: number;
}
export function burnLamp(bs: readonly { b: Burner; l: BurnLight }[]): BurnLamp | null {
  const w = bs.map(({ l }) => Math.max(1e-30, luminance(l.aft_cd) + luminance(l.side_cd) + luminance(l.round_cd) + luminance(l.beam_cd)));
  const sum = w.reduce((a, x) => a + x, 0);
  if (!(sum > 1e-20)) return null;
  const mean = (f: (b: Burner) => V3): V3 => [0, 1, 2].map((i) => bs.reduce((a, x, n) => a + f(x.b)[i]! * w[n]!, 0) / sum) as V3;
  const out = mean((b) => b.out);
  const k = Math.hypot(...out) || 1;
  const all = (f: (l: BurnLight) => Rgb) => bs.reduce((a, x) => plus(a, f(x.l)), dark());
  const widest = Math.max(...bs.map((x) => x.b.r_m));
  return {
    at: mean((b) => b.exit),
    out: [out[0] / k, out[1] / k, out[2] / k],
    aft: all((l) => l.aft_cd),
    round: all((l) => plus(l.round_cd, scale(l.side_cd, Math.PI / 4))),
    beam: all((l) => l.beam_cd),
    beam_rad: Math.max(...bs.map((x) => x.l.beam_rad)),
    soft_m: widest,
  };
}

/** A burning ship among others: its lamp, where it is from the eye and which way it throws its light, in the drawing's true places. */
export interface LitBy {
  lamp: BurnLamp;
  at: V3;
  out: V3;
}
interface Burning {
  rel: Readonly<V3>;
  per_m: number;
  axes: Readonly<[V3, V3, V3]>;
  burn?: number | undefined;
  model: { placed: readonly PlacedPart[]; jets?: readonly DriveJet[]; pose: ShipPose | null; centre_m: V3; radius_m: number };
}
const lampsHeld = { eye: new WeakMap<object, { throttle: number; lamp: BurnLamp | null }>(), heat: new WeakMap<object, { throttle: number; lamp: BurnLamp | null }>() };
/** The ships among these that burn, as lamps: for the eye, or for the heat they give. */
export function burning(things: readonly Burning[], as: "eye" | "heat" = "eye"): LitBy[] {
  return things.flatMap((t) => {
    if (!(t.burn! > 0) || !t.model.jets?.length) return [];
    let h = lampsHeld[as].get(t.model);
    if (h?.throttle !== t.burn) lampsHeld[as].set(t.model, (h = { throttle: t.burn!, lamp: burnLamp(burners(t.model.placed, t.model.jets, t.model.pose).map((b) => ({ b, l: burnLight(b, t.burn!, as === "heat" ? AS_HEAT : BY_EYE) }))) }));
    if (!h?.lamp) return [];
    const p = turnedBy(t.axes as [V3, V3, V3], [0, 1, 2].map((i) => h.lamp!.at[i]! - t.model.centre_m[i]!) as V3);
    return [{ lamp: h.lamp, at: [0, 1, 2].map((i) => t.rel[i]! + p[i]! * t.per_m) as V3, out: turnedBy(t.axes as [V3, V3, V3], h.lamp.out) }];
  });
}
/** Which of them light this one the most, the strongest first. */
export function litMost(lit: readonly LitBy[], t: Burning): LitBy[] {
  const on = (l: LitBy) => {
    const d = [0, 1, 2].map((i) => t.rel[i]! - l.at[i]!) as V3;
    const far = Math.hypot(...d) || 1e-30;
    const c = Math.max(-1, Math.min(1, (d[0] * l.out[0] + d[1] * l.out[1] + d[2] * l.out[2]) / far));
    const cd = luminance(l.lamp.aft) * Math.max(0, c) + luminance(l.lamp.round) + luminance(l.lamp.beam) * inBeam(Math.acos(c), l.lamp.beam_rad);
    return cd / Math.max(far / t.per_m, t.model.radius_m) ** 2;
  };
  return lit.map((l) => ({ l, k: on(l) })).filter((x) => x.k > 0).sort((a, b) => b.k - a.k).map((x) => x.l);
}
