// What the ship's display says at one moment (RG2), whatever the flight is doing. The climb, the cruise, the deep-space
// leg, an orbit and (when it joins) the landing each fill in the same frame, so the figures stand in the same places from
// the pad to the ground of another world and one screen can be left on it for a whole voyage. Every figure is the
// kernel's; an estimate says it is one.
import { sayNumber } from "../../../ui-contract/src/index.ts";

export interface TapeMark {
  v: number;
  says: string;
  /** In the screen's second colour: what the flight is after, or what is wrong. */
  red?: boolean;
}
export interface Tape {
  title: string;
  value: number;
  says: string;
  /** How many tens the tape shows either side of the figure, and the least it can show. */
  decades: number;
  least: number;
  /** Nothing lies past this, so the scale stops there. */
  most?: number;
  /** How a mark on the scale is said. */
  short: (v: number) => string;
  /** What the scale counts in, where the figure's own unit is not it: marks are at round numbers of these. */
  unit?: number;
  marks: TapeMark[];
  /** Lines under it. */
  under: { says: string; bad?: boolean; dim?: boolean }[];
}
export interface Bar {
  id: string;
  says: string;
  v: number;
  bad?: boolean;
  /** Said instead of the share. */
  text?: string;
}
export interface DisplayAlarm {
  id: string;
  level: "watch" | "danger";
  says: string;
  why: string;
}
export type DisplayPhase = "pad" | "climb" | "orbit" | "cruise" | "stars" | "drift" | "landing" | "ground";
export interface DisplayFrame {
  phase: DisplayPhase;
  craft: string;
  doing: string;
  /** Top right: the time that matters most now, and one line under it. */
  clock: string;
  about: string;
  left: Tape | null;
  right: Tape | null;
  bars: Bar[];
  /** What happens next, and in how long. */
  next: { says: string; in_s: number; in: string } | null;
  alarms: DisplayAlarm[];
  notes: string[];
}

/** A whole number of the scale's own units, short: 20k, 500, 0.2. */
export const short = (v: number): string => (v >= 1e9 ? `${round(v / 1e9)}G` : v >= 1e6 ? `${round(v / 1e6)}M` : v >= 1000 ? `${round(v / 1000)}k` : `${round(v)}`);
/** A number to so many figures that count, still a number. */
export function sig(v: number, n: number): number {
  if (!v || !Number.isFinite(v)) return v;
  const e = n - 1 - Math.floor(Math.log10(Math.abs(v)));
  return e >= 0 ? Math.round(v * 10 ** e) / 10 ** e : Math.round(v / 10 ** -e) * 10 ** -e;
}
const round = (v: number) => sig(v, 3);
/** A share in hundredths, finer where little is left. */
export const share = (v: number): string => `${v >= 0.0005 && v < 0.0995 ? sayNumber(100 * v, 3, { decimals: 1 }) : Math.round(100 * v)}%`;
/** A clock of minutes and seconds, or of hours past an hour. */
export function ticking(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const two = (n: number) => String(n).padStart(2, "0");
  return t >= 3600 ? `${Math.floor(t / 3600)}:${two(Math.floor((t % 3600) / 60))}:${two(t % 60)}` : `${Math.floor(t / 60)}:${two(t % 60)}`;
}
