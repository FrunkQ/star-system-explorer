// A craft held over a world on her engines with a line let down into its air (HL1): where she, the line and what hangs
// on it are, moment by moment, from the kernel's run (`hang_line`). Nothing is made up here: her rock and the line's
// shapes are the kernel's, and how far she is thrown about is its jolts added up, less the slow drift a pilot takes out.
import { constant, type HangMoment, type HangRun, type LineHangs } from "../../ui-contract/src/index.ts";

export type V3 = [number, number, number];

/** Seconds over which the end of a run is laid into its start, so it goes round without a jump. */
const JOIN_S = 4;
/** What her pilot takes out: a wander slower than this, s. */
const STEADIED_S = 1.5;
const G = constant("g0");

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerp3 = (a: Readonly<V3>, b: Readonly<V3>, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

/** How far each moment's jolts have thrown her from her steady way, m. */
export function thrown(run: Pick<HangRun, "moments" | "step_s">): V3[] {
  const [dt, w] = [run.step_s, 1 / STEADIED_S];
  const [x, v]: [V3, V3] = [[0, 0, 0], [0, 0, 0]];
  return run.moments.map(({ jolt_g }) => {
    for (let k = 0; k < 3; k++) {
      v[k] = v[k]! + (jolt_g[k]! * G - 2 * w * v[k]! - w * w * x[k]!) * dt;
      x[k] = x[k]! + v[k]! * dt;
    }
    return [...x];
  });
}

/** What is drawn at a moment. Places are x the way she flies, y to her left, z up, from where the line is made fast in steady flight. */
export interface HeldNow {
  /** Lean the way she flies and to her left, radians. */
  lean: number;
  left: number;
  /** Where the line is made fast now. */
  at: V3;
  line: V3[];
  /** Which way what hangs on its end is turned: from its middle to where it is made fast. */
  end_way: V3;
  jolt_g: number;
  /** How hard she is pushed along herself now, over what she is in steady flight: what her hull bears goes with it. */
  bears: number;
  pull_n: number;
  /** Seconds into the run. */
  t_s: number;
}

/** A smooth way through four places, `t` of the way from the second to the third. */
const between4 = (p: Readonly<V3>, a: Readonly<V3>, b: Readonly<V3>, q: Readonly<V3>, t: number): V3 =>
  [0, 1, 2].map((k) => {
    const [m0, m1] = [(b[k]! - p[k]!) / 2, (q[k]! - a[k]!) / 2];
    return (2 * t ** 3 - 3 * t ** 2 + 1) * a[k]! + (t ** 3 - 2 * t ** 2 + t) * m0 + (-2 * t ** 3 + 3 * t ** 2) * b[k]! + (t ** 3 - t ** 2) * m1;
  }) as V3;

const unit = (a: Readonly<V3>): V3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};
/** Turned from one way to another, `k` of the way round. */
function turned(a: Readonly<V3>, b: Readonly<V3>, k: number): V3 {
  const w = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  const s = Math.sin(w);
  if (s < 1e-4) return k < 0.5 ? [...a] : [...b];
  const [p, q] = [Math.sin((1 - k) * w) / s, Math.sin(k * w) / s];
  return unit([p * a[0] + q * b[0], p * a[1] + q * b[1], p * a[2] + q * b[2]]);
}

/** Between shapes told apart in time: each weight keeps its speed through every shape, never stopping at one. */
function shapeAt(run: HangRun, t: number): V3[] {
  const x = Math.min(run.shapes.length - 1, Math.max(0, t / run.shape_step_s));
  const i = Math.min(run.shapes.length - 1, Math.floor(x));
  const s = (j: number) => run.shapes[Math.max(0, Math.min(run.shapes.length - 1, j))]!;
  const [o, a, b, c] = [s(i - 1), s(i), s(i + 1), s(i + 2)];
  const t1 = x - i;
  return a.map((_, j) => between4(o[j]!, a[j]!, b[j]!, c[j]!, t1));
}

/** Hanging straight: along the line's last length. */
const hangs = (line: readonly Readonly<V3>[]): V3 => {
  const [a, b] = [line[line.length - 2]!, line[line.length - 1]!];
  return unit([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
};

export class HeldMotion {
  readonly #h: LineHangs;
  readonly #run: HangRun | null;
  readonly #thrown: V3[];
  readonly loop_s: number;

  constructor(h: LineHangs) {
    this.#h = h;
    this.#run = h.run && h.run.moments.length > 1 && h.run.shapes.length > 1 ? h.run : null;
    this.#thrown = this.#run ? thrown(this.#run) : [];
    this.loop_s = this.#run ? Math.max(JOIN_S, this.#run.moments.length * this.#run.step_s - JOIN_S) : 0;
  }

  #along(j: Readonly<V3>): number {
    const lean = (this.#h.ship.lean_deg * Math.PI) / 180;
    return j[0] * Math.sin(lean) + j[2] * Math.cos(lean);
  }

  #one(run: HangRun, t: number): HeldNow {
    const x = Math.min(run.moments.length - 1.001, Math.max(0, t / run.step_s));
    const [i, k] = [Math.floor(x), x - Math.floor(x)];
    const [a, b]: [HangMoment, HangMoment] = [run.moments[i]!, run.moments[i + 1]!];
    const rad = Math.PI / 180;
    return {
      lean: (this.#h.ship.lean_deg + lerp(a.rock_deg[0], b.rock_deg[0], k)) * rad,
      left: lerp(a.rock_deg[1], b.rock_deg[1], k) * rad,
      at: lerp3(this.#thrown[i]!, this.#thrown[i + 1]!, k),
      line: shapeAt(run, t),
      end_way: turned(a.end_way, b.end_way, k),
      jolt_g: lerp(Math.hypot(...a.jolt_g), Math.hypot(...b.jolt_g), k),
      bears: 1 + lerp(this.#along(a.jolt_g), this.#along(b.jolt_g), k) / (this.#h.ship.felt_g || 1),
      pull_n: lerp(a.pull_n, b.pull_n, k),
      t_s: t,
    };
  }

  /** At `t` seconds of the picture's clock; null: flying steadily, nothing shaking her. */
  at(t: number | null): HeldNow {
    const steady: HeldNow = { lean: (this.#h.ship.lean_deg * Math.PI) / 180, left: 0, at: [0, 0, 0], line: this.#h.line.shape_m, end_way: hangs(this.#h.line.shape_m), jolt_g: 0, bears: 1, pull_n: this.#h.line.pull_n, t_s: 0 };
    if (t === null || !this.#run) return steady;
    const u = ((t % this.loop_s) + this.loop_s) % this.loop_s;
    const a = this.#one(this.#run, u);
    if (u >= JOIN_S) return a;
    // The run's last seconds fade into its first.
    const z = this.#one(this.#run, u + this.loop_s);
    const k = u / JOIN_S;
    const e = k * k * (3 - 2 * k);
    return { lean: lerp(z.lean, a.lean, e), left: lerp(z.left, a.left, e), at: lerp3(z.at, a.at, e), line: a.line.map((p, j) => lerp3(z.line[j]!, p, e)), end_way: turned(z.end_way, a.end_way, e), jolt_g: lerp(z.jolt_g, a.jolt_g, e), bears: lerp(z.bears, a.bears, e), pull_n: lerp(z.pull_n, a.pull_n, e), t_s: u };
  }
}

/** East, north and up of a place in her own directions, flying `heading_deg` clockwise from north. */
export function toEast([x, y, z]: Readonly<V3>, heading_deg: number): V3 {
  const h = (heading_deg * Math.PI) / 180;
  const [s, c] = [Math.sin(h), Math.cos(h)];
  return [x * s - y * c, x * c + y * s, z];
}

/**
 * Which way each axis of her build points, east, north and up: x to her nose, and the side the line is made fast on
 * (`clock`, a unit in the build's y and z) turned away from where she flies.
 */
export function heldAxes(now: Pick<HeldNow, "lean" | "left">, heading_deg: number, clock: readonly [number, number]): [V3, V3, V3] {
  const [sl, cl, st, ct] = [Math.sin(now.lean), Math.cos(now.lean), Math.sin(now.left), Math.cos(now.left)];
  const nose: V3 = [sl * ct, st, cl * ct];
  // Square to her nose, in the upright plane she flies in when she does not rock to the side.
  const b0: V3 = [-cl, 0, sl];
  const d = b0[0] * nose[0] + b0[1] * nose[1] + b0[2] * nose[2];
  const back = [b0[0] - d * nose[0], b0[1] - d * nose[1], b0[2] - d * nose[2]] as V3;
  const long = Math.hypot(...back);
  for (let k = 0; k < 3; k++) back[k] = back[k]! / long;
  // The third way: the build's x crossed with the line's side is minus its other side.
  const side: V3 = [-(nose[1] * back[2] - nose[2] * back[1]), -(nose[2] * back[0] - nose[0] * back[2]), -(nose[0] * back[1] - nose[1] * back[0])];
  const [cy, cz] = clock;
  const axis = (p: number, q: number): V3 => toEast([p * back[0] + q * side[0], p * back[1] + q * side[1], p * back[2] + q * side[2]], heading_deg);
  return [toEast(nose, heading_deg), axis(cy, cz), axis(cz, -cy)];
}

/** Where a line runs, drawn smooth between the weights it is followed as: `per` points for each. */
export function smoothLine(line: readonly Readonly<V3>[], per: number): V3[] {
  const out: V3[] = [];
  const n = line.length;
  for (let i = 0; i + 1 < n; i++) {
    const [p, a, b, q] = [line[Math.max(0, i - 1)]!, line[i]!, line[i + 1]!, line[Math.min(n - 1, i + 2)]!];
    for (let j = 0; j < per; j++) {
      const t = j / per;
      out.push(
        between4(p, a, b, q, t),
      );
    }
  }
  out.push([...line[n - 1]!] as V3);
  return out;
}

/** How far down the line the eye looks ahead on a ride down it, m; and over how much of it its own way is evened out: more the faster it goes, m each way, still and at its fastest. */
const AHEAD_M = 260;
const EVENED_M = [40, 160] as const;
const ease = (x: number) => {
  const k = Math.max(0, Math.min(1, x));
  return k * k * k * (k * (6 * k - 15) + 10);
};

/**
 * A ride down the line, `u` from 0 (at `from`, looking `looks`) to 1 (at `to` beside its end, looking `ends`): where
 * the eye is and which way it looks, in her own directions, along the line as it lies at this moment. `along`: how
 * much of the line is behind it.
 */
export function rideDown(line: readonly Readonly<V3>[], u: number, from: V3, looks: V3, to: V3, ends: V3): { eye: V3; look: V3; along: number } {
  const n = line.length - 1;
  const piece = Math.hypot(...line[1]!.map((v, k) => v - line[0]![k]!)) || 1;
  const s = ease(u) * n;
  const at = (x: number): V3 => {
    const q = Math.max(0, Math.min(n, x));
    const i = Math.min(n - 1, Math.floor(q));
    return lerp3(line[i]!, line[i + 1]!, q - i);
  };
  const fast = Math.min(1, 16 * (u * (1 - u)) ** 2);
  const even = (x: number, wide = lerp(EVENED_M[0], EVENED_M[1], fast)): V3 => {
    const w = wide / piece;
    const sum: V3 = [0, 0, 0];
    for (let j = -4; j <= 4; j++) at(x + (j / 4) * w).forEach((v, k) => (sum[k] = sum[k]! + v / 9));
    return sum;
  };
  const [off, on] = [ease(u / 0.3), ease((u - 0.75) / 0.25)];
  // Over the line and a little to one side, so it runs away under the eye.
  const over = even(s).map((v, k) => v + [0, -1.2, 3.2][k]!) as V3;
  const eye = lerp3(lerp3(from, over, off), to, on);
  const ahead = even(s + AHEAD_M / piece, EVENED_M[1]);
  const down = unit(ahead.map((v, k) => v - over[k]!) as V3);
  return { eye, look: turned(turned(unit(looks), down, off), unit(ends), on), along: s / n };
}
