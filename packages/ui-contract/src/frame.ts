/**
 * The one frame round the map (track UF, one render engine design sections 14 and 17): what a level's view hands the
 * frame, and the frame's own sums. The frame never changes; a level only fills it. A view publishes its fill on the
 * workspace (`Workspace.frame`) and the shell draws the frame's places from it: the words line, the scale bar, the
 * time bar and the tool rail's Home. Everything here is presentation: no number is worked out twice, the view says
 * what its picture already knows.
 */
import { constant } from "./sheet.ts";
import { sayNumber } from "./figures.ts";

/** A named moment on the time bar's line of marks (17.4): an era, a merger, a burst, the time now. */
export interface FrameMark {
  /** Where it is, in the level's own time unit (`FrameTime.unit`). */
  t: number;
  label: string;
  /** "now" is drawn as the diamond with the date; "era" a tick; "event" a dot. Authored marks are in the accent. */
  kind: "now" | "era" | "event";
  authored?: boolean;
}

/** The level's time, as the time bar draws it (17.4): the date, jog to the mark before or after, Run, the sprung
 * shuttle and the line of marks. Live while winding only what display time can move; the kernel works out the moment
 * the user lets go, once. */
export interface FrameTime {
  /** The time in view, in `unit`. */
  at: number;
  /** The span the line of marks covers (and the date may be typed within), in `unit`. */
  min: number;
  max: number;
  /** The level's time unit: "gyr" for cosmic time after the Big Bang. */
  unit: "gyr";
  marks: FrameMark[];
  /** The shuttle's three rates each way, in `unit` a second, slowest first (the level's `time` on its `look`). */
  rates: readonly [number, number, number];
  /** Run's pace, in `unit` a second. */
  run: number;
  /** Run's paces to choose from, in `unit` a second, with their words; `run` is the one chosen. Left out: only `run`. */
  paces?: readonly { rate: number; label: string }[];
  /** Choose one of `paces`. */
  pace?(rate: number): void;
  /** Where Run starts when it is pressed at the end of the line (left out: it stays there). */
  again?: number;
  /** Go to a moment (worked out once, there). */
  go(t: number): void;
  /** The level can show every moment as it passes (one read places everything for all time): told the time shown each
   * frame while it runs or is wound, and `go` only where it comes to rest. */
  follow?(t: number): void;
  /** Read only (Play from Web to Galaxy, 17.5): the date and the marks show, nothing moves time. */
  readOnly?: boolean;
  /** Still being worked out at the time asked (the kernel's read in flight). */
  busy?: boolean;
}

/** What a level's view hands the frame. */
export interface FrameFill {
  /** One line: what this picture is and how it was made. */
  words: string;
  /** Set while the picture is still coarser than it will be ("Refining…" heads the words line, 17.9). */
  refining?: boolean;
  /** Metres one CSS pixel spans at the target's distance; null where the picture has no one scale (a tilted chart). */
  m_per_px?: number | null;
  /** The picture is on a dark ground whatever its style (a chart of space), so what lies over it is drawn light. */
  dark?: boolean;
  /** The level's time, or null where the level has none of its own yet. */
  time?: FrameTime | null;
  /** The level's time is the campaign's own clock in human time (the World level, UF3, until the time pipeline's
   * happenings give it marks: eclipses and seasons ahead, design 14.9): the frame keeps the time ruler, or the Play
   * desk's clock, in the time bar's place. */
  campaignClock?: boolean;
  /** The picture is a way down being flown: what was last done (a base put there) no longer sits over its figures. */
  flying?: boolean;
  /** The tool rail's Measure, where the level has one (System's flat chart): whether it is out, and its press. Absent:
   * Measure is quiet here. */
  measure?: { on: boolean; press(): void };
  /** The tool rail's Home: ring home and level the view. Absent: Home is quiet here. */
  home?: () => void;
  /** The world in view has no ground to stand on, so its last level is the Depths, entered at the cloud tops (one render
   * engine design 21.2, Alex 19 Dec 09:50, question 26). Read from the world's own column, never its class name. */
  depths?: boolean;
}

// ------------------------------------------------------------------------------------------------------- scale bar

/** The scale bar's unit ladder (17.6), largest first: the unit picks itself from the bar's length. */
export type ScaleUnit = "Mpc" | "kpc" | "ly" | "pc" | "AU" | "lmin" | "km" | "ls" | "m" | "cm" | "mm";

const LY_M = () => constant("c") * constant("yr_julian");
const UNIT_M: Record<ScaleUnit, () => number> = {
  Mpc: () => constant("pc") * 1e6,
  kpc: () => constant("pc") * 1e3,
  pc: () => constant("pc"),
  ly: LY_M,
  AU: () => constant("au"),
  lmin: () => constant("c") * 60,
  ls: () => constant("c"),
  km: () => 1e3,
  m: () => 1,
  cm: () => 0.01,
  mm: () => 0.001,
};
const UNIT_WORDS: Record<ScaleUnit, [string, string]> = {
  Mpc: ["megaparsec", "megaparsecs"],
  kpc: ["kiloparsec", "kiloparsecs"],
  pc: ["parsec", "parsecs"],
  ly: ["light year", "light years"],
  AU: ["AU", "AU"],
  lmin: ["light minute", "light minutes"],
  ls: ["light second", "light seconds"],
  km: ["km", "km"],
  m: ["m", "m"],
  cm: ["cm", "cm"],
  mm: ["mm", "mm"],
};
/** The other common unit for the same size, a press away (17.6). */
const OTHER: Partial<Record<ScaleUnit, ScaleUnit>> = { Mpc: "ly", kpc: "ly", ly: "pc", pc: "ly", AU: "lmin", lmin: "AU", km: "ls", ls: "km" };

/** The unit the ladder picks for a length in metres: the largest whose one is no more than the length (with light
 * years taking over from AU at a tenth of a light year, and metres below a kilometre, down to millimetres). */
export function scaleUnit(m: number): ScaleUnit {
  if (m >= UNIT_M.Mpc()) return "Mpc";
  if (m >= UNIT_M.kpc()) return "kpc";
  if (m >= 0.1 * LY_M()) return "ly";
  if (m >= 0.01 * UNIT_M.AU()) return "AU";
  if (m >= 1e3) return "km";
  if (m >= 1) return "m";
  return m >= 0.01 ? "cm" : "mm";
}

/** A round number of 1, 2 or 5 times a power of ten, no more than `x`. */
export function roundDown125(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) return 0;
  const p = 10 ** Math.floor(Math.log10(x));
  const f = x / p;
  return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p;
}

export interface FrameScale {
  /** The bar's length on screen, CSS pixels. */
  px: number;
  /** Its length in `unit`, a round number. */
  value: number;
  unit: ScaleUnit;
  /** "50 kpc"; "1 light year". */
  words: string;
  /** The unit a press changes it to, or null where there is no other. */
  other: ScaleUnit | null;
}

/** The scale bar for a picture where one CSS pixel spans `m_per_px` metres: a round number of the chosen unit that is
 * at most `maxPx` long. `alt` asks for the other unit of the same size (a press on the bar). Null when the picture
 * gives no usable scale. */
export function frameScale(m_per_px: number | null | undefined, maxPx = 140, alt = false): FrameScale | null {
  if (!m_per_px || !(m_per_px > 0) || !Number.isFinite(m_per_px)) return null;
  const most = m_per_px * maxPx;
  const picked = scaleUnit(most);
  const unit = alt ? (OTHER[picked] ?? picked) : picked;
  const per = UNIT_M[unit]();
  const value = roundDown125(most / per);
  if (!(value > 0)) return null;
  const px = (value * per) / m_per_px;
  const [one, many] = UNIT_WORDS[unit];
  return { px, value, unit, words: `${sayNumber(value, 3)} ${value === 1 ? one : many}`, other: OTHER[picked] ?? null };
}

// ------------------------------------------------------------------------------------------------------- time bar

/** Jog (17.4): the mark before (`dir` −1) or after (+1) the time in view, never an arbitrary stride. Null at the end.
 * Marks closer than `eps` to the time in view count as where you are. */
export function jogTo(marks: readonly FrameMark[], at: number, dir: -1 | 1, eps = 1e-6): FrameMark | null {
  const ts = [...marks].sort((a, b) => a.t - b.t);
  if (dir > 0) return ts.find((m) => m.t > at + eps) ?? null;
  for (let i = ts.length - 1; i >= 0; i--) if (ts[i]!.t < at - eps) return ts[i]!;
  return null;
}

/** The shuttle's notch for a push of `f` (−1 to 1) from its middle: −3 to 3, 0 in the dead middle. Further is faster. */
export function shuttleNotch(f: number): -3 | -2 | -1 | 0 | 1 | 2 | 3 {
  const a = Math.abs(f);
  const n = a < 0.15 ? 0 : a < 0.45 ? 1 : a < 0.8 ? 2 : 3;
  return (Math.sign(f) * n) as -3 | -2 | -1 | 0 | 1 | 2 | 3;
}

/** Where a wind arrives: from `at`, at the notch's rate for `seconds`, kept inside the span. */
export function windTo(time: Pick<FrameTime, "min" | "max" | "rates">, at: number, notch: number, seconds: number): number {
  if (!notch) return at;
  const rate = time.rates[Math.min(3, Math.abs(notch)) - 1]! * Math.sign(notch);
  return Math.min(time.max, Math.max(time.min, at + rate * seconds));
}

/** The date in words, for the level's unit. */
export function frameDate(t: number, unit: FrameTime["unit"]): string {
  if (unit === "gyr") return t < 1 ? `${sayNumber(t * 1000, 3)} million years after the Big Bang` : `${sayNumber(t, 3, { upTo: 2 })} billion years after the Big Bang`;
  return String(t);
}

/** Where a moment sits along the line of marks, 0 at its start and 1 at its end. */
export const markAt = (time: Pick<FrameTime, "min" | "max">, t: number): number => (time.max > time.min ? Math.min(1, Math.max(0, (t - time.min) / (time.max - time.min))) : 0);
