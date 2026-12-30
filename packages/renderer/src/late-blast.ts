// The last seconds of a landing as the ground's own camera shows them (Alex, 30 Dec 2026: "needs a quick last blast to
// retro to slow final apprach to look natural. just an effect rather than full physics"). The kernel's burn slows the
// craft evenly all the way down, which is thrifty and looks mechanical. Here it keeps its speed for longer, fires hard
// close over the ground, and sinks the last little way slowly. It lights, it touches down and it goes at touchdown when and
// as the kernel says; only the heights between are the picture's. No figure read out anywhere is changed. Fudge register, FILM-blast.
import type { DescentSample } from "../../ui-contract/src/index.ts";

export interface LateBlast {
  /** The second of the flight it parts from the kernel's heights, and the second the hard burn begins. */
  from_s: number;
  fires_s: number;
  /** The height the picture shows it at, metres over where it lands. */
  height(t_s: number): number;
  /** What the flame shows, as a multiple of the kernel's thrust. */
  burn(t_s: number): number;
  /** How hard the ground is shaken, 0 to 1. */
  kick(t_s: number): number;
}

/** It parts from the kernel this many of the craft's own sizes up, or where its engines light if that is lower. */
const FROM_SIZES = 6.5;
/** Of the time left there: how much the hard burn takes, and how much the slow end. */
const BURN_SHARE = 0.25;
const SINK_SHARE = 0.21;
/** The slow end begins at this share of the height it parted at. */
const SINK_FROM = 0.03;
/** It touches at this share of the slow end's mean speed: at one steady speed it was set down, not landed. */
const TOUCHES = 0.35;
/** The flame before, at the start and at the end of the hard burn, and while it sinks. */
const [EASED, HARD, HARD_END, SINKS] = [0.7, 1.9, 1.3, 0.8];

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Null where it lands without engines, or so fast or so short a way that there is no room for one. */
export function lateBlast(tel: readonly DescentSample[], size_m: number): LateBlast | null {
  const end = tel[tel.length - 1];
  const lit = tel.findIndex((s) => s.thrust > 0);
  if (!end || lit < 0 || !(end.thrust > 0)) return null;
  const top = Math.min(FROM_SIZES * size_m, tel[lit]!.altitude_m);
  const i = tel.findIndex((s, k) => k > 0 && k >= lit && s.altitude_m <= top);
  if (i < 1) return null;
  const [a, b] = [tel[i - 1]!, tel[i]!];
  const f = a.altitude_m > b.altitude_m ? Math.min(1, Math.max(0, (a.altitude_m - top) / (a.altitude_m - b.altitude_m))) : 1;
  const from_s = a.t_s + (b.t_s - a.t_s) * f;
  const h0 = a.altitude_m + (b.altitude_m - a.altitude_m) * f;
  const v0 = Math.abs(a.vertical_m_s + (b.vertical_m_s - a.vertical_m_s) * f);
  const left = end.t_s - from_s;
  const [burn_s, sink_s] = [BURN_SHARE * left, SINK_SHARE * left];
  const fall_s = left - burn_s - sink_s;
  const h2 = SINK_FROM * h0;
  // Its speeds where the burn begins and ends, each stretch slowing evenly; the last goes on slowing to the touch.
  const v3 = Math.min(Math.abs(end.vertical_m_s), (TOUCHES * h2) / sink_s);
  const v2 = (2 * h2) / sink_s - v3;
  const v1 = (2 * (h0 - h2) - v0 * fall_s - v2 * burn_s) / (fall_s + burn_s);
  if (!(left > 1.5) || !(v1 > 2 * v2) || !(v1 <= v0)) return null;
  const fires_s = from_s + fall_s;
  const sinks_s = fires_s + burn_s;
  const h1 = h0 - ((v0 + v1) / 2) * fall_s;
  const fell = (h: number, v: number, to: number, over_s: number, t: number) => h - v * t - ((to - v) * t * t) / (2 * over_s);
  return {
    from_s,
    fires_s,
    height(t) {
      if (t >= end.t_s) return 0;
      if (t >= sinks_s) return Math.max(0, fell(h2, v2, v3, sink_s, t - sinks_s));
      if (t >= fires_s) return fell(h1, v1, v2, burn_s, t - fires_s);
      return fell(h0, v0, v1, fall_s, Math.max(0, t - from_s));
    },
    burn(t) {
      const eased = 1 + (EASED - 1) * smooth(from_s, from_s + 0.6, t);
      const hard = HARD + (HARD_END - HARD) * smooth(fires_s + 0.2, sinks_s, t);
      const on = eased + (hard - eased) * smooth(fires_s - 0.03, fires_s + 0.12, t);
      return on + (SINKS - on) * smooth(sinks_s - 0.15, sinks_s + 0.25, t);
    },
    kick: (t) => (t < fires_s ? 0 : Math.exp((fires_s - t) / 0.45) * smooth(fires_s, fires_s + 0.06, t)),
  };
}
