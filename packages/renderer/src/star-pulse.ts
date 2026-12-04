// A pulsating star on the campaign clock (XO19, exotic objects design 15.4 and 15.5). Every number is the kernel's
// (read_light_curve): whether a heat valve works in the star, each mode's period from the star's own density, its
// swing, the shape of its curve, its own phase offset and the mean it divides out. This file only repeats the one
// block `sse.star.pulse_curve` at a date, so the drawn star swells, brightens and whitens together exactly as the
// kernel says, and keeps the one safety rule for anything that flickers: never more than three beats a second on the
// screen, and a steady star when the viewer asks for reduced motion.
import { constant, sayNumber, type Json } from "../../ui-contract/src/index.ts";
import { FLASHES_PER_SECOND_MAX } from "./star-events.ts";

/** One mode as the kernel gives it (`sse_activity::pulse::Mode`). */
export interface PulseMode {
  order: number;
  kind: string;
  period_s: number;
  radius_swing: number;
  temperature_swing: number;
  phase_offset: number;
  r21: number;
  r31: number;
  phi21: number;
  phi31: number;
  shift: number;
  norm: number;
  lag: number;
  light_mean: number;
  light_peak_to_peak: number;
  visible_peak_to_peak_mag: number;
}

/** What the kernel says of a star's pulsation (`sse_activity::pulse::Pulsation`), the parts drawing needs. */
export interface Pulse {
  valve: string | null;
  label: string | null;
  pulsates: boolean;
  modes: PulseMode[];
  light_peak_to_peak: number;
  visible_peak_to_peak_mag: number;
  why: string[];
}

/** The star now over its steady self. */
export interface PulseNow {
  light: number;
  radius: number;
  teff: number;
  /** The first mode's phase, turns, 0 at its greatest heat. */
  phase: number;
  /** Held steady: reduced motion, or the beat is faster than the screen may flash. */
  held: "calm" | "fast" | null;
}

const TAU = 2 * Math.PI;
const frac = (x: number) => x - Math.floor(x);

/** A mode's phase at star time t, turns: the fraction part of t / period + its offset (the kernel's rule). */
export function phaseAt(md: PulseMode, t: number): number {
  return frac(t / md.period_s + frac(md.phase_offset));
}

/** `sse.star.pulse_curve` at a phase: radius and temperature over their means, and light over its beat's mean. */
export function curveAt(md: PulseMode, ph: number): { r: number; t: number; l: number } {
  const x = TAU * ph;
  const y = x + TAU * md.shift;
  const s = (Math.sin(y) + md.r21 * Math.sin(2 * y + md.phi21) + md.r31 * Math.sin(3 * y + md.phi31)) / md.norm;
  const r = 1 - md.radius_swing * Math.cos(x + TAU * md.lag);
  const t = 1 + md.temperature_swing * s;
  return { r, t, l: (r * r * t * t * t * t) / md.light_mean };
}

/** Beats a second on the screen for the fastest mode, at `clock` star seconds per screen second. */
export function beatsPerSecond(p: Pulse, clock: number): number {
  return p.modes.reduce((m, md) => Math.max(m, Math.abs(clock) / md.period_s), 0);
}

/**
 * The star at star time t: modes multiplied (each over its own beat's mean), temperature from light and radius by
 * Stefan-Boltzmann, as the kernel's `state_at`. Held at its steady self under reduced motion, or when the beat would
 * pass more than three times a second on the screen at this clock.
 */
export function pulseAt(p: Pulse | undefined, t: number, clock = 0, calm = false): PulseNow {
  if (!p?.pulsates || !p.modes.length) return { light: 1, radius: 1, teff: 1, phase: 0, held: null };
  const first = phaseAt(p.modes[0]!, t);
  if (calm) return { light: 1, radius: 1, teff: 1, phase: first, held: "calm" };
  if (beatsPerSecond(p, clock) > FLASHES_PER_SECOND_MAX) return { light: 1, radius: 1, teff: 1, phase: first, held: "fast" };
  let l = 1;
  let r = 1;
  for (const md of p.modes) {
    const c = curveAt(md, phaseAt(md, t));
    l *= c.l;
    r *= c.r;
  }
  return { light: l, radius: r, teff: Math.pow(l / (r * r), 0.25), phase: first, held: null };
}

const DAY = constant("day");
const HOUR = DAY / 24;
const span = (s: number) => (s < 2 * HOUR ? `${sayNumber((60 * s) / HOUR, 2, { decimals: 0 })} minutes` : s < 2 * DAY ? `${sayNumber(s / HOUR, 2, { decimals: 1 })} hours` : `${sayNumber(s / DAY, 2, { decimals: 1 })} days`);

/** The card's line: "Pulsating: helium valve, 5.4 days" (exotic objects design 15.5), or null for a steady star. */
export function pulseLine(p: Pulse | undefined): string | null {
  if (!p?.pulsates || !p.modes.length || !p.valve) return null;
  const valve = p.valve === "slow-iron" ? "slow iron valve" : `${p.valve} valve`;
  return `Pulsating: ${valve}, ${span(p.modes[0]!.period_s)}`;
}

/** Words for the note beside a view. */
export function narratePulse(p: Pulse | undefined, now: PulseNow): string {
  const line = pulseLine(p);
  if (!line || !p) return "";
  const what = `${line}${p.label ? ` (${p.label})` : ""}: it swells, brightens and whitens together, ${Math.round(100 * (p.light_peak_to_peak - 1))}% in light, ${sayNumber(p.visible_peak_to_peak_mag, 2, { decimals: 2 })} magnitudes in visible light, its period from its own density.`;
  if (now.held === "calm") return `${what} Held steady for reduced motion.`;
  if (now.held === "fast") return `${what} At this speed it would beat more than ${FLASHES_PER_SECOND_MAX} times a second, so it is drawn steady; slow the clock to watch it.`;
  return what;
}

/** The pulsation from one star of a `read_light_curve` answer, or undefined for a steady star. */
export function pulseFrom(one: Json | undefined): Pulse | undefined {
  const p = (one as { pulsation?: Pulse } | undefined)?.pulsation;
  return p && p.pulsates && p.modes?.length ? p : undefined;
}

/**
 * One beat of the first mode for the card's small chart: light and radius against phase, each scaled to fill the
 * height, as SVG polyline points (w by h). Size and light out of step, as the kernel's quarter-beat lag puts them.
 */
export function beatPoints(md: PulseMode, w: number, h: number, n = 60): { light: string; radius: string } {
  const rows = Array.from({ length: n + 1 }, (_, k) => ({ x: (k / n) * w, ...curveAt(md, k / n) }));
  const line = (pick: (c: { r: number; l: number }) => number) => {
    const v = rows.map(pick);
    const lo = Math.min(...v);
    const hi = Math.max(...v);
    const span = hi - lo || 1;
    return rows.map((c, i) => `${Math.round(c.x * 10) / 10},${Math.round((h - 2 - ((v[i]! - lo) / span) * (h - 4)) * 10) / 10}`).join(" ");
  };
  return { light: line((c) => c.l), radius: line((c) => c.r) };
}
