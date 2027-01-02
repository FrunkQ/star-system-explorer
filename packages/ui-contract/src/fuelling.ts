// How much to load for one hard burn off a surface or down to one (FU1, kernel `plan_ascent` and `plan_descent` asked
// with `loads`): the same flight planned again at a range of fuel loads. Too little and it does not get there; each
// tonne more is a tonne to lift or to stop as well. The kernel flies every load and names the ones worth knowing; this
// is the answer's shape, how a screen asks for it a few flights at a time, how it reads, and where its lines go.
import { drawn, roundTo, sayNumber } from "./figures.ts";
import type { Json } from "./json.ts";
import type { AscentAsk } from "./launching.ts";
import type { LandingDeck } from "./landing.ts";
import { KG_PER_T } from "./manifest.ts";

/** One load, flown. */
export interface FuelFlown {
  load_kg: number;
  ok: boolean;
  /** The flight's own word for how it ended. */
  ends: string;
  /** How it slowed down on the way to the ground. */
  how?: string;
  used_kg: number;
  left_kg: number;
  /** Share of full push its engines were held to (absent: all of it). */
  push?: number;
  why?: string;
}
export interface FuelLoads {
  way: "up" | "down";
  flown: FuelFlown[];
  most_kg: number;
  tanks_kg: number;
  dry_kg: number;
  reserve: number;
  leave_kg: number;
  done: boolean;
  burns_nothing: boolean;
  /** Places in `flown`: the lightest that gets there, the lightest that also leaves the reserve, the one that leaves most
   * and the heaviest that gets there. */
  least?: number;
  fill?: number;
  most_left?: number;
  heaviest?: number;
}
export interface FuelLoadsAsk {
  /** The most it could have aboard (default its full tanks), the share to be left, and the least to be left. */
  most_kg?: number;
  reserve?: number;
  leave_kg?: number;
}
/** One burn: a rocket off the ground, or a craft down to it. */
export type FuelTrip =
  | ({ way: "up"; rocket: AscentAsk["rocket"] | { ship: unknown } } & FuelPlace)
  | ({ way: "down"; lander: string | Record<string, unknown>; deck?: LandingDeck } & FuelPlace);
interface FuelPlace {
  system: string;
  body: string;
  lat_deg: number;
  lon_deg: number;
  branch?: string;
}
export type FuelAnswer = { ok: true; loads: FuelLoads } | { ok: false; code: string; message: string };
export interface FuelReader {
  fuelLoads?(trip: FuelTrip, ask: FuelLoadsAsk & { flown?: FuelFlown[]; flights?: number }): Promise<FuelAnswer>;
}

/** Flights asked for at once: a climb is some hundreds of trial climbs, a landing only a few. Few enough that the page's other reads get their turn. */
const AT_ONCE = { up: 1, down: 4 } as const;

/** Fly the whole range, handing over what is known after each few flights. `live` false stops it. */
export async function flyLoads(reader: FuelReader, trip: FuelTrip, ask: FuelLoadsAsk, live: () => boolean, onpart: (l: FuelLoads) => void): Promise<FuelAnswer | null> {
  if (!reader.fuelLoads) return { ok: false, code: "no_kernel", message: "nothing here can fly it" };
  let flown: FuelFlown[] = [];
  for (;;) {
    const r = await reader.fuelLoads(trip, { ...ask, flown, flights: AT_ONCE[trip.way] });
    if (!live()) return null;
    if (!r.ok) return r;
    onpart(r.loads);
    if (r.loads.done) return r;
    // An answer that flew nothing new would go round for ever.
    if (r.loads.flown.length <= flown.length) return { ok: false, code: "no_progress", message: "the loads could not all be flown" };
    flown = r.loads.flown;
  }
}

/** A load as near as it is known: within a few in a hundred. */
const t = (kg: number): string => {
  const near = roundTo(kg, kg >= 100 * KG_PER_T ? 3 : 2);
  return near < KG_PER_T ? `${sayNumber(near, 0, { upTo: 0 })} kg` : `${sayNumber(near / KG_PER_T, 0, { upTo: 1 })} t`;
};
const at = (l: FuelLoads, i: number | undefined): FuelFlown | null => (i === undefined ? null : (l.flown[i] ?? null));
/** The named loads, those there are. */
export const namedLoads = (l: FuelLoads) => ({ least: at(l, l.least), fill: at(l, l.fill), most_left: at(l, l.most_left), heaviest: at(l, l.heaviest) });

/** What to load, in a line or two. `aboard_kg`: what it has now. */
export function fuelSays(l: FuelLoads, aboard_kg?: number): string[] {
  const n = namedLoads(l);
  const gets = l.way === "up" ? "reach orbit" : "land";
  if (l.burns_nothing) return [`It needs no fuel to ${gets} here.`];
  const why = l.flown.at(-1)?.why?.split("; ")[0]?.replace(/\.$/, "");
  if (!n.least) return [l.done ? `No load was found that lets it ${gets} here${l.most_kg < l.tanks_kg * 0.999 ? ` with up to ${t(l.most_kg)} aboard` : ""}${why ? `: ${why}` : ""}.` : ""].filter(Boolean);
  const out: string[] = [];
  if (n.fill) out.push(`Load about ${t(n.fill.load_kg)}: it burns ${t(n.fill.used_kg)} to ${gets} and has ${t(n.fill.left_kg)} left.`);
  else {
    // None leaves the usual spare: the one that leaves most is the one to take.
    const best = n.most_left ?? n.least;
    out.push(`Load about ${t(best.load_kg)}: it gets there with ${t(best.left_kg)} left, the most any load leaves.`, `No load leaves ${Math.round(l.reserve * 100)}% spare.`);
  }
  out.push(`With less than about ${t(n.least.load_kg)} it can't ${gets}.`);
  const top = l.flown.at(-1)!;
  if (n.heaviest && n.heaviest !== top) out.push(`With more than about ${t(n.heaviest.load_kg)} it's too heavy.`);
  // Worth saying only where full tanks leave clearly less than a lighter load does.
  if (n.most_left && n.heaviest && n.most_left.load_kg < n.heaviest.load_kg * 0.97 && n.most_left.left_kg > n.heaviest.left_kg * 1.02) {
    const next = l.flown[l.flown.indexOf(n.most_left) + 1];
    const brakes = n.most_left.how !== "engines-from-orbit" && next?.how === "engines-from-orbit";
    out.push(brakes ? `Past about ${t(n.most_left.load_kg)} it's too heavy for the air to slow it, so its engines do all the braking and it has less left.` : `Past about ${t(n.most_left.load_kg)}, extra fuel only carries itself and it has less left.`);
  }
  if (aboard_kg !== undefined) {
    const has = `It has ${t(aboard_kg)} aboard`;
    out.push(aboard_kg < n.least.load_kg ? `${has}: not enough.` : n.heaviest && aboard_kg > n.heaviest.load_kg * 1.02 ? `${has}: too much.` : `${has}: enough.`);
  }
  return out;
}

/** One flown load in words, for the pointer. */
export function loadSays(l: FuelLoads, f: FuelFlown): string {
  if (f.ok) return `${t(f.load_kg)} loaded: burns ${t(f.used_kg)}, ${t(f.left_kg)} left.`;
  const end = f.ends.replace(/-/g, " ");
  return `${t(f.load_kg)} loaded: ${l.way === "up" && end === "stays on the pad" ? "too heavy to leave the ground" : end}.`;
}

export interface FuelDrawing {
  width: number;
  height: number;
  /** The burned and left lines, over the loads that get there: one path for each unbroken run. */
  burned: string[];
  left: string[];
  /** Spans of loads that do not get there. */
  fails: { x: number; width: number; label: string | null }[];
  points: { x: number; burned_y: number | null; left_y: number | null; f: FuelFlown }[];
  /** Where the lines are named, at their ends. */
  names: { text: string; x: number; y: number; line: "burned" | "left" }[];
  marks: { x: number; label: string; id: "fill" | "aboard" }[];
  xs: { at: number; label: string }[];
  ys: { at: number; label: string }[];
  plot: { left: number; right: number; top: number; bottom: number };
}

/** A round step that cuts `span` into about `n`. */
function step(span: number, n: number): number {
  const raw = span / n;
  const ten = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((k) => k * ten >= raw) ?? 10) * ten;
}
const CHAR_PX = 6.6;
const LINE_PX = 14;

/** Where everything goes, in a picture `width` by `height`. */
export function fuelDrawing(l: FuelLoads, width: number, height: number, aboard_kg?: number): FuelDrawing {
  const plot = { left: 48, right: Math.max(120, width - 66), top: 22, bottom: height - 34 };
  const most = Math.max(l.most_kg, 1);
  const good = l.flown.filter((f) => f.ok);
  const high = Math.max(1, ...good.map((f) => Math.max(f.used_kg, f.left_kg))) * 1.05;
  const X = (kg: number) => plot.left + ((plot.right - plot.left) * kg) / most;
  const Y = (kg: number) => plot.bottom - ((plot.bottom - plot.top) * kg) / high;
  const runs: FuelFlown[][] = [];
  const fails: FuelDrawing["fails"] = [];
  let from = 0;
  l.flown.forEach((f, i) => {
    const before = l.flown[i - 1];
    if (f.ok) {
      if (!before?.ok) runs.push([]);
      runs.at(-1)!.push(f);
    }
    // A span that fails runs to the middle of the gap beside one that does not.
    if (before && before.ok !== f.ok) {
      const edge = (before.load_kg + f.load_kg) / 2;
      if (!before.ok) fails.push({ x: X(from), width: X(edge) - X(from), label: null });
      from = edge;
    }
  });
  const last = l.flown.at(-1);
  if (last && !last.ok) fails.push({ x: X(from), width: X(most) - X(from), label: null });
  for (const s of fails) {
    const low = s.x <= plot.left + 0.5;
    const words = !good.length ? (l.done ? "No load gets there" : "") : low ? "Too little" : s.x + s.width >= plot.right - 0.5 ? "Too heavy" : "";
    if (words && s.width > words.length * CHAR_PX + 8) s.label = words;
  }
  const line = (r: FuelFlown[], y: (f: FuelFlown) => number) => r.map((f, i) => `${i ? "L" : "M"}${drawn(X(f.load_kg))} ${drawn(Y(y(f)))}`).join("");
  const end = good.at(-1);
  const names: FuelDrawing["names"] = end ? [{ text: "Burned", x: X(end.load_kg) + 8, y: Y(end.used_kg) + 4, line: "burned" }, { text: "Left over", x: X(end.load_kg) + 8, y: Y(end.left_kg) + 4, line: "left" }] : [];
  // Two names never lie on each other.
  const [a, b] = names;
  if (a && b && Math.abs(a.y - b.y) < LINE_PX) {
    const [hi, lo] = a.y <= b.y ? [a, b] : [b, a];
    const push = (LINE_PX - (lo.y - hi.y)) / 2;
    (hi.y -= push), (lo.y += push);
  }
  const fill = namedLoads(l).fill ?? (l.done ? namedLoads(l).most_left : null);
  const marks: FuelDrawing["marks"] = [
    ...(fill ? [{ x: X(fill.load_kg), label: `Load ${t(fill.load_kg)}`, id: "fill" as const }] : []),
    ...(aboard_kg !== undefined && aboard_kg <= most ? [{ x: X(aboard_kg), label: "Aboard now", id: "aboard" as const }] : []),
  ];
  const ticks = (top: number, n: number) => {
    const s = step(top / KG_PER_T, n);
    return Array.from({ length: Math.floor(top / KG_PER_T / s + 1e-9) + 1 }, (_, i) => i * s);
  };
  return {
    width,
    height,
    burned: runs.map((r) => line(r, (f) => f.used_kg)),
    left: runs.map((r) => line(r, (f) => f.left_kg)),
    fails,
    points: l.flown.map((f) => ({ x: X(f.load_kg), burned_y: f.ok ? Y(f.used_kg) : null, left_y: f.ok ? Y(f.left_kg) : null, f })),
    names,
    marks,
    xs: ticks(most, width < 420 ? 3 : 6).map((v) => ({ at: X(v * KG_PER_T), label: sayNumber(v, 0, { upTo: 3 }) })),
    ys: good.length ? ticks(high, 4).map((v) => ({ at: Y(v * KG_PER_T), label: sayNumber(v, 0, { upTo: 3 }) })) : [],
    plot,
  };
}

/** The kernel's own request for it. */
export function fuelRequest(trip: FuelTrip, loads: FuelLoadsAsk & { flown?: FuelFlown[]; flights?: number }): Record<string, Json> {
  const { way, ...rest } = trip;
  return { op: way === "up" ? "plan_ascent" : "plan_descent", quick: true, ...(rest as unknown as Record<string, Json>), loads: loads as unknown as Json };
}
