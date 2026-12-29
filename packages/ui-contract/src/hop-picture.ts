// A hop drawn from the side (HP3): the kernel's own path to scale, its burns marked, and what each trip takes from the
// tanks. Where the lines go on the page, and nothing else: every figure is the kernel's.
import { say } from "./figures.ts";
import type { HopPlan, HopSample } from "./hop.ts";
import { KG_PER_T, tonnesWords } from "./manifest.ts";

type Flown = NonNullable<HopPlan["hop"]>;

export interface HopSpan {
  burning: boolean;
  from_s: number;
  to_s: number;
  d: string;
}

/** A place on the path worth a word: where the engines stop, or start again. */
export interface HopMark {
  x: number;
  y: number;
  lit: boolean;
  t_s: number;
  label: string;
  anchor: "start" | "end";
  /** Where the words stand: over the path, on its outer side. */
  lx: number;
  ly: number;
}

export interface HopDrawing {
  width: number;
  height: number;
  ground: { x1: number; y1: number; x2: number; y2: number };
  spans: HopSpan[];
  marks: HopMark[];
  /** Every kept moment, where it is drawn, for the pointer. */
  points: { x: number; y: number; at: HopSample }[];
}

/** Room over the path for its words, under it for the ground's line, and at each side for a dot. */
const OVER = 34;
const UNDER = 6;
const SIDE = 6;
/** A gap in a burn shorter than this share of the trip is not worth a word of its own. */
const SHORT = 0.03;
/** About how wide a mark's words are, in full and cut short for a drawing narrower than `NARROW`, and a line of them. */
const LABEL = { full: 146, short: 80 };
const NARROW = 480;
const LINE = 14;

/** The moments either side of a change, and the one between them at which the kernel says it happened. */
function between(h: Flown, a: HopSample, b: HopSample): HopSample {
  const e = h.events.find((x) => x.t_s > a.t_s && x.t_s <= b.t_s && ["cutoff", "brake", "burn"].includes(x.kind));
  const f = e && b.t_s > a.t_s ? (e.t_s - a.t_s) / (b.t_s - a.t_s) : 1;
  return { ...b, t_s: a.t_s + f * (b.t_s - a.t_s), height_m: a.height_m + f * (b.height_m - a.height_m), downrange_km: a.downrange_km + f * (b.downrange_km - a.downrange_km) };
}

/** The path cut where the engines start and stop. */
function pieces(h: Flown): { burning: boolean; at: HopSample[] }[] {
  const out: { burning: boolean; at: HopSample[] }[] = [];
  for (const s of h.telemetry) {
    const last = out[out.length - 1];
    if (last && last.burning === s.thrust > 0) last.at.push(s);
    else if (last) {
      const edge = between(h, last.at[last.at.length - 1]!, s);
      last.at.push(edge);
      out.push({ burning: s.thrust > 0, at: [edge, s] });
    } else out.push({ burning: s.thrust > 0, at: [s] });
  }
  return out;
}

const start = (p: { at: HopSample[] }) => p.at[0]!.t_s;
const end = (p: { at: HopSample[] }) => p.at[p.at.length - 1]!.t_s;

/** The burns, one after another: those with hardly a pause between are one. */
export function hopBurns(h: Flown): { from_s: number; to_s: number; burning_s: number }[] {
  const all = pieces(h);
  const long = h.outcome.duration_s;
  const out: { from_s: number; to_s: number; burning_s: number }[] = [];
  for (const p of all) {
    if (!p.burning) continue;
    const last = out[out.length - 1];
    const s = end(p) - start(p);
    if (last && start(p) - last.to_s < SHORT * long) {
      last.to_s = end(p);
      last.burning_s += s;
    } else out.push({ from_s: start(p), to_s: end(p), burning_s: s });
  }
  return out;
}

/**
 * The path drawn to scale in a box this wide and at most this tall; `flip` draws it from right to left, as a trip back
 * is. Null when it never left the ground.
 */
export function hopDrawing(h: Flown, wide: number, tall: number, flip = false): HopDrawing | null {
  const t = h.telemetry;
  if (t.length < 2) return null;
  const xs = t.map((s) => s.downrange_km * 1000);
  const ys = t.map((s) => s.height_m);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const room = wide - 2 * SIDE;
  // One scale both ways: a hop that goes high looks high.
  const k = Math.min(room / Math.max(x1 - x0, 1), (tall - OVER - UNDER) / Math.max(y1 - y0, 1));
  const left = SIDE + 0.5 * (room - k * (x1 - x0));
  const height = OVER + k * (y1 - y0) + UNDER;
  const X = (s: HopSample) => {
    const x = left + k * (s.downrange_km * 1000 - x0);
    return flip ? wide - x : x;
  };
  const Y = (s: HopSample) => OVER + k * (y1 - s.height_m);
  const r = (n: number) => Math.round(n * 10) / 10;
  const all = pieces(h);
  const spans = all.map((p) => ({ burning: p.burning, from_s: start(p), to_s: end(p), d: p.at.map((s, i) => `${i ? "L" : "M"}${r(X(s))} ${r(Y(s))}`).join("") }));
  const burns = hopBurns(h);
  const edge = (t_s: number) => all.flatMap((p) => p.at).find((s) => s.t_s >= t_s)!;
  const narrow = wide < NARROW;
  const label_w = narrow ? LABEL.short : LABEL.full;
  const mark = (t_s: number, lit: boolean): HopMark => {
    const s = edge(t_s);
    const [x, y] = [r(X(s)), r(Y(s))];
    const label = `${narrow ? "" : "Engines "}${lit ? "on" : "off"} at ${clock(t_s)}`;
    // Away from the middle of the trip, where the path is lower: the words never lie on it.
    const right = lit !== flip;
    const tight = right ? x > wide - label_w : x < label_w;
    const lx = tight ? (right ? wide : 0) : right ? x + 4 : x - 4;
    return { x, y, lit, t_s, label, anchor: right === tight ? "end" : "start", lx, ly: y - 10 };
  };
  // Words that reach over the path stand above the highest of it under them.
  const reach = (m: HopMark) => (m.anchor === "end" ? [m.lx - label_w, m.lx] : [m.lx, m.lx + label_w]) as [number, number];
  const clear = (m: HopMark): HopMark => {
    const [from, to] = reach(m);
    const under = t.filter((s) => X(s) >= from && X(s) <= to).map(Y);
    return { ...m, ly: Math.max(LINE, Math.min(m.ly, ...under.map((y) => y - 6))) };
  };
  const marks = burns.flatMap((b, i) => [...(i ? [clear(mark(b.from_s, true))] : []), ...(i < burns.length - 1 ? [clear(mark(b.to_s, false))] : [])]);
  // Two sets of words over a short coast would meet: the second goes a line up.
  marks.forEach((b, i) => {
    const a = marks[i - 1];
    if (!a) return;
    const [p, q] = [reach(a), reach(b)];
    if (p[0] < q[1] && q[0] < p[1] && Math.abs(a.ly - b.ly) < LINE) b.ly = a.ly - LINE;
  });
  const [a, b] = [t[0]!, t[t.length - 1]!];
  return { width: wide, height: Math.ceil(height), ground: { x1: r(X(a)), y1: r(Y(a)), x2: r(X(b)), y2: r(Y(b)) }, spans, marks, points: t.map((at) => ({ x: X(at), y: Y(at), at })) };
}

/** Time since it left: "124 s", or "5 min 39 s" once that is easier to read. */
function clock(t_s: number): string {
  const s = Math.round(t_s);
  return s < 180 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** The burns in words: "Burns 124 s to leave, coasts 3 min 35 s, burns 123 s to stop." */
export function hopBurnWords(h: Flown): string {
  const all = hopBurns(h);
  const words = all.flatMap((b, i) => {
    const before = all[i - 1];
    const why = all.length < 2 ? "" : i === 0 ? " to leave" : i === all.length - 1 ? " to stop" : "";
    return [...(before ? [`coasts ${clock(b.from_s - before.to_s)}`] : []), `burns ${clock(b.burning_s)}${why}`];
  });
  return words.length ? `${words.join(", ").replace("b", "B")}.` : "";
}

/** One moment under the pointer, over the ground it left. */
export function hopMomentWords(s: HopSample, from_m: number): string {
  const doing = s.thrust > 0 ? `${say(s.thrust, "share").text} thrust` : "coasting";
  return `${clock(s.t_s)}: ${say(Math.max(0, s.height_m - from_m), "length").text} up, ${say(s.speed_m_s, "speed").text}, ${doing}, ${tonnesWords(s.mass_kg / KG_PER_T)} in all.`;
}

export interface FuelPart {
  kind: "out" | "back" | "left" | "room";
  label: string;
  kg: number;
  /** Share of a full tank. */
  share: number;
}

/** What is in the tanks, by where it goes: burned there, burned back, left at the end, and the room over it. */
export function hopFuel(p: HopPlan, aboard_kg: number, full_kg: number): FuelPart[] {
  const o = p.hop?.outcome;
  if (!o || !(full_kg > 0)) return [];
  const back = p.back?.hop.outcome.propellant_used_kg ?? 0;
  const parts: [FuelPart["kind"], string, number][] = [
    ["out", "Burned going", o.propellant_used_kg],
    ["back", "Burned coming back", back],
    ["left", "Left at the end", aboard_kg - o.propellant_used_kg - back],
    ["room", "Room in the tanks", full_kg - aboard_kg],
  ];
  return parts.filter((x) => x[2] > 1e-3 * full_kg).map(([kind, label, kg]) => ({ kind, label, kg, share: kg / full_kg }));
}
