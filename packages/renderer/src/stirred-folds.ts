// A giant's folds by eddies acting in turn (track JB, package JB6; design handover/design/SSE4-jet-barriers-design.md
// section 12): the stirred picture without stepping. Each of the kernel's eddies, alone, turns cloud round its centre
// by an angle that depends only on the distance and on how long it has acted (Aref 1984's blinking vortex), so a
// pixel's cloud is found with a few exact rotations, latest-born eddy first, at each of the kernel's read ages. Every
// fact is the kernel's (`want: "carry"`: eddies, storms, jets and their holds, the read ages and their shares); the
// old cloud comes from the mixed face (mixed-face.ts). Presentation only: nothing reads it back.
//
// This is the processor version: the GPU pass runs the same sums, and the canvas tier draws with this one.

import { constant, drain } from "../../ui-contract/src/index.ts";
import type { TrueTexture } from "./true-look.ts";
import { latLon, REACH_R, unit, wrap, zonalWind, type CarryEddy, type CarryStorm, type CarryTable } from "./stirred-carry.ts";

const DEG = 180 / Math.PI;
const DAY_S = constant("day");
/** How far, degrees, the turns before a turner may have moved a place north or south: the filing's margin. */
const BIN_MARGIN_DEG = 4;

/** The carry table with JB3's ages (kernel `CarryTable`). */
export interface FoldTable extends CarryTable {
  stir_horizon_days?: number;
  read_ages_days?: number[];
  read_weights?: number[];
  old_weight?: number;
  /** The clock's rolling rate, campaign days per second of screen time (JB6, design 12.4). */
  roll_days_per_second?: number;
}

type V3 = [number, number, number];
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Turn `p` about the unit axis `c` by `ang` radians (right-handed about the outward axis: anticlockwise from above). */
function turnAbout(p: V3, c: V3, ang: number): V3 {
  const co = Math.cos(ang);
  const si = Math.sin(ang);
  const d = p[0] * c[0] + p[1] * c[1] + p[2] * c[2];
  const x: V3 = [c[1] * p[2] - c[2] * p[1], c[2] * p[0] - c[0] * p[2], c[0] * p[1] - c[1] * p[0]];
  return [p[0] * co + x[0] * si + c[0] * d * (1 - co), p[1] * co + x[1] * si + c[1] * d * (1 - co), p[2] * co + x[2] * si + c[2] * d * (1 - co)];
}

/** The quintic taper of a vortex between 2.5 and 3 radii and its slope in radii (kernel `taper`). */
function taper(x: number): [number, number] {
  const t = clamp((REACH_R - x) / 0.5, 0, 1);
  return [t * t * t * (10 + t * (6 * t - 15)), t > 0 && t < 1 ? (30 * t * t * (1 - t) * (1 - t)) / 0.5 : 0];
}

/**
 * A Gaussian vortex's turn rate at `x` of its radii, rad/s, for a stream function −q e^((1−x²)/2) taper(x) over
 * radius `r_m` (the carrying's own vortex): v / d, anticlockwise from above positive.
 */
export function turnRate(q: number, r_m: number, x: number): number {
  if (x >= REACH_R) return 0;
  const [w, dwNeg] = taper(x);
  const ex = Math.exp(0.5 * (1 - x * x));
  // v(d) = dψ/dd = (q e / r) (x w − dw/dx) with dw/dx = −dwNeg; the carrying's sign: positive q turns clockwise.
  const v = ((q * ex) / r_m) * (x * w + dwNeg);
  return x < 1e-9 ? -(q * ex * w) / (r_m * r_m) : -v / (x * r_m);
}

/** Seconds an eddy of sin² strength over [born, ends] acts at full strength within [t0, t1] (days in, seconds out). */
export function timeActed(born: number, ends: number, t0: number, t1: number): number {
  const a = Math.max(born, t0);
  const b = Math.min(ends, t1);
  const L = ends - born;
  if (!(b > a) || !(L > 0)) return 0;
  const F = (t: number) => 0.5 * (t - born) - (L / (4 * Math.PI)) * Math.sin((2 * Math.PI * (t - born)) / L);
  return (F(b) - F(a)) * DAY_S;
}

interface Turner {
  lat: number;
  /** Centre's longitude on a day. */
  lonAt: (day: number) => number;
  r_m: number;
  /** Stream function scale at full strength, m²/s, signed as the carrying's q. */
  q: number;
  born: number;
  ends: number;
  /** Ellipse: length along the band over width (storms); 1 for eddies. */
  k: number;
  /** Seconds acted at full strength for a window [t0, t1], days. */
  acted: (t0: number, t1: number) => number;
  /** The cores holding it: latitude, width (degrees), hold. */
  holds: { lat: number; w: number; h: number }[];
  storm: boolean;
}

/** Texels per turner in the GPU's table, and the most holds each carries (as the eddies' own, JB1). */
export const TURNER_TEXELS = 5;
export const MOST_HOLDS = 4;

/** The folds' facts as float arrays for the GPU (`Folds.pack`). */
export interface FoldPack {
  count: number;
  turners: Float32Array;
  binStarts: Float32Array;
  list: Float32Array;
  ages: Float32Array[];
  u: Float32Array;
  uStep: number;
}

/** A giant's folds: the kernel's carry table filed for the per-pixel sum. */
export class Folds {
  readonly t: FoldTable;
  readonly a: number;
  readonly ages: number[];
  readonly weights: number[];
  readonly oldWeight: number;
  /** Eddies, then storms, latest born first, those acting within the oldest read age only. */
  private turners: Turner[];
  /** Per degree of latitude from −90°, the turners (indices into `turners`, in its order) that may reach it. */
  private bins: Int32Array[];
  /** Per read age: each turner's time acted (s), its moment's offset from the age's start (s), and its centre's longitude then. */
  private perAge = new Map<number, { T: Float64Array; s: Float64Array; lon: Float64Array; shieldM: Float64Array }>();

  /**
   * The folds as float textures for the GPU pass (stirred-folds-gpu.ts): per turner five texels (lat, radius m, q,
   * ellipse k; storm, holds, then up to four holds as lat, width, hold), the latitude filing (start, count per degree)
   * and its list, per read age a texel per turner (time acted s, moment s, centre's longitude, how far it turns cloud
   * before the nearest storm's outline m), and the rows' wind.
   */
  pack(): FoldPack {
    const n = this.turners.length;
    const turners = new Float32Array(n * TURNER_TEXELS * 4);
    this.turners.forEach((v, i) => {
      const o = i * TURNER_TEXELS * 4;
      turners.set([v.lat, v.r_m, v.q, v.k, v.storm ? 1 : 0, Math.min(v.holds.length, MOST_HOLDS)], o);
      v.holds.slice(0, MOST_HOLDS).forEach((h, k) => turners.set([h.lat, h.w, h.h], o + 6 + 3 * k));
    });
    const binStarts = new Float32Array(180 * 2);
    const list: number[] = [];
    this.bins.forEach((b, k) => {
      binStarts.set([list.length, b.length], k * 2);
      for (const x of b) list.push(x);
    });
    const ages = this.ages.map((age) => {
      const x = this.ofAge(age);
      const out = new Float32Array(Math.max(n, 1) * 4);
      for (let i = 0; i < n; i++) out.set([x.T[i]!, x.s[i]!, x.lon[i]!, Math.min(x.shieldM[i]!, 1e30)], i * 4);
      return out;
    });
    return { count: n, turners, binStarts, list: Float32Array.from(list.length ? list : [0]), ages, u: Float32Array.from(this.t.u_m_s), uStep: this.t.u_step_deg };
  }

  /** What each turner does within an age, which no pixel changes. */
  private ofAge(age: number) {
    let x = this.perAge.get(age);
    if (x) return x;
    const day = this.t.day;
    const t0 = day - age;
    const n = this.turners.length;
    x = { T: new Float64Array(n), s: new Float64Array(n), lon: new Float64Array(n), shieldM: new Float64Array(n).fill(1e30) };
    for (let i = 0; i < n; i++) {
      const v = this.turners[i]!;
      const T = v.acted(t0, day);
      if (T <= 0) continue;
      const tm = 0.5 * (Math.max(v.born, t0) + Math.min(v.ends, day));
      x.T[i] = T;
      x.s[i] = (tm - t0) * DAY_S;
      x.lon[i] = v.lonAt(tm);
      // How far this eddy turns cloud: out to the nearest living storm's outline at its moment. A storm's shield is
      // a distance from the eddy's centre, as a held jet's is, so the turn stays a function of radius (area kept)
      // and cloud inside a storm is never turned by an eddy.
      if (!v.storm) {
        const c = unit(v.lat, x.lon[i]!);
        for (const st of this.storms) {
          if (!(tm >= st.born && tm < st.ends)) continue;
          const cs = unit(st.lat_deg, wrap(st.lon_deg + st.drift_deg_d * (tm - st.day_ref)));
          const d = Math.acos(clamp(c[0] * cs[0] + c[1] * cs[1] + c[2] * cs[2], -1, 1)) * this.a;
          x.shieldM[i] = Math.min(x.shieldM[i]!, d - 0.5 * Math.max(st.size_km, 1) * 1000 * Math.max(st.aspect, 1));
        }
      }
    }
    if (this.perAge.size > 8) this.perAge.clear();
    this.perAge.set(age, x);
    return x;
  }
  private storms: CarryStorm[];

  constructor(t: FoldTable) {
    this.t = t;
    this.a = t.radius_m;
    const tau = t.renewal_days;
    const ah = t.stir_horizon_days ?? 2 * tau;
    this.ages = t.read_ages_days ?? [ah / 6, ah / 2, (5 * ah) / 6];
    this.weights = t.read_weights ?? this.ages.map((_, k) => Math.exp((-ah * k) / 3 / tau) - Math.exp((-ah * (k + 1)) / 3 / tau));
    this.oldWeight = t.old_weight ?? Math.exp(-ah / tau);
    const a = this.a;
    const eddyTurner = (e: CarryEddy, i: number): Turner => {
      const r = 0.5 * e.size_km * 1000;
      const hh = e.lat_deg >= 0 ? 1 : -1;
      return {
        lat: e.lat_deg,
        lonAt: (day) => wrap(e.lon_deg + ((e.drift_m_s * (day - e.born) * DAY_S) / (a * Math.max(Math.cos(e.lat_deg / DEG), 1e-6))) * DEG),
        r_m: r,
        q: e.sense * hh * t.turn * e.strength * r,
        born: e.born,
        ends: e.ends,
        k: 1,
        acted: (t0, t1) => timeActed(e.born, e.ends, t0, t1),
        holds: (t.eddy_holds?.[i] ?? []).map((x) => ({ lat: t.cores[x.core]!.lat_deg, w: t.cores[x.core]!.width_deg, h: x.hold })),
        storm: false,
      };
    };
    const stormTurner = (s: CarryStorm): Turner => {
      const r = 0.5 * Math.max(s.size_km, 1) * 1000;
      const h = s.lat_deg >= 0 ? 1 : -1;
      return {
        lat: s.lat_deg,
        lonAt: (day) => wrap(s.lon_deg + s.drift_deg_d * (day - s.day_ref)),
        r_m: r,
        q: s.sense * h * t.turn * s.strength * r,
        born: s.born,
        ends: s.ends,
        k: s.aspect > 0 ? Math.sqrt(s.aspect) : 1,
        acted: (t0, t1) => Math.max(0, Math.min(s.ends, t1) - Math.max(s.born, t0)) * DAY_S,
        holds: [],
        storm: true,
      };
    };
    const eddies = t.eddies.map(eddyTurner).map((x, i) => ({ x, i }));
    // Latest born first, ties by the table's order: the same order on every device and every frame.
    eddies.sort((p, q) => q.x.born - p.x.born || p.i - q.i);
    const oldest = Math.max(...this.ages, 0);
    const acting = (v: Turner) => v.ends > t.day - oldest && v.born < t.day;
    this.turners = [...eddies.map((e) => e.x), ...t.storms.map(stormTurner).sort((p, q) => q.born - p.born)].filter(acting);
    this.storms = t.storms;
    // Filed by latitude: each turner in every degree its reach covers, with a margin for how far the turns before
    // it may have moved a place.
    const lists: number[][] = Array.from({ length: 180 }, () => []);
    this.turners.forEach((v, i) => {
      const reach = ((REACH_R * v.r_m * v.k) / a) * DEG + BIN_MARGIN_DEG;
      const lo = Math.max(0, Math.floor(v.lat - reach + 90));
      const hi = Math.min(179, Math.floor(v.lat + reach + 90));
      for (let b = lo; b <= hi; b++) lists[b]!.push(i);
    });
    this.bins = lists.map((l) => Int32Array.from(l));
  }

  /**
   * Where the cloud at `lat`, `lon` on the table's date was `age` days before, in that day's frame: moved back along
   * its row, then turned back by each eddy and storm in turn. Each turner acts once, at the middle of its time within
   * the age, in the frame of its centre; the band's shear moves the place relative to the centre before and after,
   * so a dead eddy's fold is drawn out along the band.
   */
  /**
   * The drift of the storm whose outline holds a place on the table's date, degrees of longitude a second, or NaN
   * outside every storm. Cloud inside a storm goes round in it and drifts with it, not with its row: the storm is
   * carried as one piece (as `flowFace` carries it), and the band's shear never tears it apart.
   */
  stormRate(lat: number, lon: number, scale = 1): number {
    const day = this.t.day;
    let p: V3 | undefined;
    for (const st of this.storms) {
      if (!(day >= st.born && day < st.ends)) continue;
      const cLon = wrap(st.lon_deg + st.drift_deg_d * (day - st.day_ref));
      if ((Math.abs(st.lat_deg - lat) / DEG) * this.a > scale * 0.5 * Math.max(st.size_km, 1) * 1000 * Math.max(st.aspect, 1)) continue;
      p ??= unit(lat, lon);
      const c = unit(st.lat_deg, cLon);
      const r = scale * 0.5 * Math.max(st.size_km, 1) * 1000;
      const k = st.aspect > 0 ? Math.sqrt(st.aspect) : 1;
      const cp = Math.cos(st.lat_deg / DEG);
      const e: V3 = [-Math.sin(cLon / DEG), Math.cos(cLon / DEG), 0];
      const n: V3 = [-Math.sin(st.lat_deg / DEG) * Math.cos(cLon / DEG), -Math.sin(st.lat_deg / DEG) * Math.sin(cLon / DEG), cp];
      const d = Math.acos(clamp(p[0] * c[0] + p[1] * c[1] + p[2] * c[2], -1, 1)) * this.a;
      const pe = p[0] * e[0] + p[1] * e[1] + p[2] * e[2];
      const pn = p[0] * n[0] + p[1] * n[1] + p[2] * n[2];
      const len = Math.hypot(pe, pn) || 1;
      if (Math.hypot((d * pe) / len / k, ((d * pn) / len) * k) < r) return st.drift_deg_d / DAY_S;
    }
    return NaN;
  }

  place(lat: number, lon: number, age: number, storm = this.stormRate(lat, lon)): [number, number] {
    const t = this.t;
    const a = this.a;
    const rowShift = (la: number, u: number, s: number) => ((u * s) / (a * Math.max(Math.cos(la / DEG), 1e-6))) * DEG;
    const held = !Number.isNaN(storm);
    // Back along its row to the start of the age, in that day's frame (inside a storm, along the storm's drift).
    let pla = lat;
    let plo = wrap(lon - (held ? storm * age * DAY_S : rowShift(lat, zonalWind(t, lat), age * DAY_S)));
    const list = this.bins[clamp(Math.floor(lat + 90), 0, 179)]!;
    const ag = this.ofAge(age);
    // The row's wind over its cosine at the place's latitude, deg/s, renewed only when a turn moves it.
    let rate = held ? storm : rowShift(pla, zonalWind(t, pla), 1);
    for (let li = 0; li < list.length; li++) {
      const vi = list[li]!;
      const T = ag.T[vi]!;
      if (T <= 0) continue;
      const v = this.turners[vi]!;
      // Quick reject by latitude: nothing turns beyond its reach.
      if ((Math.abs(v.lat - pla) / DEG) * a > REACH_R * v.r_m * v.k) continue;
      const s = ag.s[vi]!;
      // The place at the turner's moment: carried on by its row from the start of the age.
      const lonAct = wrap(plo + rate * s);
      const cLon = ag.lon[vi]!;
      // Quick reject by longitude, with room for the sphere's convergence near the turner.
      let dl = lonAct - cLon;
      dl -= 360 * Math.round(dl / 360);
      const cmin = Math.max(Math.cos((Math.max(Math.abs(v.lat), Math.abs(pla)) + 1) / DEG), 1e-3);
      if (Math.abs(dl) * cmin > ((REACH_R * v.r_m * v.k) / a) * DEG * 1.05) continue;
      const p = unit(pla, lonAct);
      const c = unit(v.lat, cLon);
      const sig = Math.acos(clamp(p[0] * c[0] + p[1] * c[1] + p[2] * c[2], -1, 1));
      const d = sig * a;
      // Its distance in radii, in the turner's ellipse for a storm.
      let x = d / v.r_m;
      let ex = 0;
      let ny = 0;
      if (v.k !== 1 && d > 0) {
        const cp = Math.cos(v.lat / DEG);
        const e: V3 = [-Math.sin(cLon / DEG), Math.cos(cLon / DEG), 0];
        const n: V3 = [-Math.sin(v.lat / DEG) * Math.cos(cLon / DEG), -Math.sin(v.lat / DEG) * Math.sin(cLon / DEG), cp];
        const pe = p[0] * e[0] + p[1] * e[1] + p[2] * e[2];
        const pn = p[0] * n[0] + p[1] * n[1] + p[2] * n[2];
        const len = Math.hypot(pe, pn) || 1;
        ex = (d * pe) / len;
        ny = (d * pn) / len;
        x = Math.hypot(ex / v.k, ny * v.k) / v.r_m;
      }
      if (x >= REACH_R) continue;
      // Held jets: a turn keeps its radius, so cloud inside a fully held core's distance stays inside.
      let g = 1;
      for (const hcore of v.holds) {
        const dc = (Math.abs(hcore.lat - v.lat) / DEG) * a;
        const w = (hcore.w / DEG) * a;
        g *= 1 - hcore.h * smooth((d - (dc - w)) / w);
      }
      if (!v.storm) {
        const D = ag.shieldM[vi]!;
        const w = 0.5 * v.r_m;
        g *= 1 - smooth((d - (D - w)) / w);
      }
      if (g <= 0) continue;
      const ang = turnRate(v.q, v.r_m, x) * T * g;
      let q: V3;
      if (v.k === 1) q = turnAbout(p, c, ang);
      else {
        // In the ellipse's round frame, turned, and back: area kept.
        const cs = Math.cos(ang);
        const sn = Math.sin(ang);
        const X = ex / v.k;
        const Y = ny * v.k;
        const X2 = (X * cs - Y * sn) * v.k;
        const Y2 = (X * sn + Y * cs) / v.k;
        const dd = Math.hypot(X2, Y2);
        const la2 = v.lat + (Y2 / a) * DEG;
        const lo2 = cLon + (X2 / (a * Math.max(Math.cos(la2 / DEG), 1e-6))) * DEG;
        q = dd > 0 ? unit(la2, lo2) : c;
      }
      const [qla, qlo] = latLon(q);
      // Back to the start of the age from its new row.
      pla = qla;
      if (!held) rate = rowShift(qla, zonalWind(t, qla), 1);
      plo = wrap(qlo - rate * s);
    }
    // The face draws each storm where it stands on the table's date, so cloud inside one is read in the storm's own
    // frame: carried forward with it again, only its turning left.
    if (held) plo = wrap(plo + storm * age * DAY_S);
    return [pla, plo];
  }

  /** The face read for a pixel: Σ w_k face(place_k) + old share × mixed face at the oldest place, linear light. */
  draw(face: TrueTexture, mixed: TrueTexture | null, width: number, height: number): TrueTexture {
    return this.drawFrom(
      (k, i) => this.place(-90 + (180 * (Math.floor(i / width) + 0.5)) / height, -180 + (360 * ((i % width) + 0.5)) / width, this.ages[k]!),
      face,
      mixed,
      width,
      height,
    );
  }

  /** What `drawFrom` reads: the face and it without its storms, then the mixed face (or the face) and it without its storms. A row a step. */
  *pictures(face: TrueTexture, mixed: TrueTexture | null): Generator<void, [TrueTexture, TrueTexture, TrueTexture, TrueTexture], void> {
    const free = yield* this.withoutStorms(face, mixed ?? face);
    return [face, free, mixed ?? face, mixed ? yield* this.withoutStorms(mixed, mixed) : free];
  }

  /** The picture from where each pixel `i` (row by row from the south) reads at each age `k` (on the GPU: giant-picture-gpu.ts). */
  drawFrom(placeOf: (k: number, i: number) => [number, number], face: TrueTexture, mixed: TrueTexture | null, width: number, height: number): TrueTexture {
    // The face draws each storm where it stands on the table's date. Cloud outside every storm is read from a face
    // with the storms taken out (each row's colour in their place), so a place carried back along its row never
    // reads a storm's colour from where the storm stands today and draws it out as a streak; cloud inside a storm is
    // read from the face itself, in the storm's own frame (`place`).
    const [, freeFace, oldFace, freeMixed] = drain(this.pictures(face, mixed));
    const out = new Uint8Array(width * height * 4);
    const acc = [0, 0, 0, 0];
    const px = [0, 0, 0, 0];
    const mean = [0, 0, 0];
    let mw = 0;
    // The oldest age's places, and which pixels a storm holds.
    const n = width * height;
    const held = new Uint8Array(n);
    const last = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
      held[i] = Number.isNaN(this.stormRate(-90 + (180 * (Math.floor(i / width) + 0.5)) / height, -180 + (360 * ((i % width) + 0.5)) / width)) ? 0 : 1;
      last.set(placeOf(this.ages.length - 1, i), i * 2);
    }
    for (let y = 0; y < height; y++) {
      const cw = Math.cos((-90 + (180 * (y + 0.5)) / height) / DEG);
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        acc.fill(0);
        const inside = held[i]!;
        for (let k = 0; k < this.ages.length; k++) {
          const at = k === this.ages.length - 1 ? [last[i * 2]!, last[i * 2 + 1]!] : placeOf(k, i);
          readLinear(inside ? face : freeFace, at[0]!, at[1]!, px);
          for (let c = 0; c < 4; c++) acc[c]! += this.weights[k]! * px[c]!;
        }
        // The old cloud, most of the picture, over the whole pixel: a fold thinner than one would else show as beads.
        const near = (xx: number, yy: number) => {
          const j = clamp(yy, 0, height - 1) * width + ((xx + width) % width);
          return held[j] === inside ? j : i;
        };
        const taps = oldTaps(last, i, near(x - 1, y), near(x + 1, y), near(x, y - 1), near(x, y + 1));
        for (const [la, lo] of taps) {
          readLinear(inside ? oldFace : freeMixed, la, lo, px);
          for (let c = 0; c < 4; c++) acc[c]! += (this.oldWeight * px[c]!) / taps.length;
        }
        const o = i * 4;
        for (let c = 0; c < 3; c++) {
          out[o + c] = toSrgb(acc[c]!);
          mean[c]! += cw * out[o + c]!;
        }
        out[o + 3] = Math.round(clamp(acc[3]!, 0, 255));
        mw += cw;
      }
    }
    return { width, height, data: out, mean: [mean[0]! / mw, mean[1]! / mw, mean[2]! / mw] };
  }

  /**
   * A picture with each living storm (out to half as far again as its outline, where its drawing fades) replaced by
   * its row's colour away from every storm, read from `rows` (the mixed face: one colour a row outside the storms).
   */
  private *withoutStorms(f: TrueTexture, rows: TrueTexture): Generator<void, TrueTexture, void> {
    const data = f.data.slice();
    let any = false;
    for (let y = 0; y < f.height; y++) {
      yield;
      const lat = -90 + (180 * (y + 0.5)) / f.height;
      let row = -1;
      for (let x = 0; x < f.width; x++) {
        const lon = -180 + (360 * (x + 0.5)) / f.width;
        if (Number.isNaN(this.stormRate(lat, lon, 1.5))) continue;
        if (row < 0) {
          // The row's colour: the first pixel of the row (in `rows`'s own size) clear of every storm, else as it is.
          const ry = clamp(Math.floor(((lat + 90) / 180) * rows.height), 0, rows.height - 1);
          row = ry * rows.width;
          for (let rx = 0; rx < rows.width; rx++)
            if (Number.isNaN(this.stormRate(lat, -180 + (360 * (rx + 0.5)) / rows.width, 1.5))) {
              row = ry * rows.width + rx;
              break;
            }
        }
        data.set(rows.data.subarray(row * 4, row * 4 + 4), (y * f.width + x) * 4);
        any = true;
      }
    }
    return any ? { ...f, data } : f;
  }
}

/** Reads of the old cloud across a pixel each way (the GPU's too: giant-picture-gpu.ts). */
export const OLD_TAPS = 4;
/**
 * Where a pixel's old cloud is read: `OLD_TAPS` squared places spread evenly over it, each between the
 * pixel's own read place (lat, lon in turn) and those of its neighbours on that side: a fold that turns back at the pixel
 * is followed both ways. The pixel itself stands in for a neighbour it cannot be read across to.
 */
export function oldTaps(at: ArrayLike<number>, i: number, west: number, east: number, south: number, north: number): [number, number][] {
  const to = (j: number): [number, number] => [at[j * 2]! - at[i * 2]!, wrap(at[j * 2 + 1]! - at[i * 2 + 1]!)];
  const [w, e, s, n] = [to(west), to(east), to(south), to(north)];
  const out: [number, number][] = [];
  for (let v = 0; v < OLD_TAPS; v++)
    for (let u = 0; u < OLD_TAPS; u++) {
      const [fu, fv] = [(u + 0.5) / OLD_TAPS - 0.5, (v + 0.5) / OLD_TAPS - 0.5];
      const [ew, ns] = [fu < 0 ? w : e, fv < 0 ? s : n];
      const [x, y] = [Math.abs(fu), Math.abs(fv)];
      out.push([clamp(at[i * 2]! + x * ew[0] + y * ns[0], -90, 90), wrap(at[i * 2 + 1]! + x * ew[1] + y * ns[1])]);
    }
  return out;
}

const LIN = new Float64Array(256).map((_, v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
});
const toSrgb = (l: number) => {
  const c = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(Math.max(l, 0), 1 / 2.4) - 0.055;
  return Math.round(clamp(c, 0, 1) * 255);
};

/** The face at a place, bilinear, colour in linear light and alpha as is. */
function readLinear(f: TrueTexture, lat: number, lon: number, out: number[]): void {
  const x = ((wrap(lon) + 180) / 360) * f.width - 0.5;
  const y = clamp(((lat + 90) / 180) * f.height - 0.5, 0, f.height - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const y1 = Math.min(y0 + 1, f.height - 1);
  out.fill(0);
  for (const [xx, yy, w] of [
    [x0, y0, (1 - fx) * (1 - fy)],
    [x0 + 1, y0, fx * (1 - fy)],
    [x0, y1, (1 - fx) * fy],
    [x0 + 1, y1, fx * fy],
  ] as const) {
    if (w === 0) continue;
    const o = (yy * f.width + (((xx % f.width) + f.width) % f.width)) * 4;
    for (let c = 0; c < 3; c++) out[c]! += w * LIN[f.data[o + c]!]!;
    out[3]! += w * f.data[o + 3]!;
  }
}
