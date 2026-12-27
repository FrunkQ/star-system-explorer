// Crags round a thing that hides among them (pack `groups`, `peaks` on a thing), where the world's own hills are too
// smooth to hide it: a broken ridge round three sides of it, spurs down from the ridge's tops, and a few tops beyond.
// They are groundworks like any other, one a ridge or spur so that where two meet the higher stands, and are passed off
// as natural: the game master reads that they were raised, and players do not.
import { spotBeside, type DesignGroup, type GroundSpot } from "../../ui-contract/src/index.ts";
import type { DamWork } from "./settle-dam.ts";
import { heightAt, type Patch } from "./surface-patch.ts";

export type Peaks = NonNullable<DesignGroup["things"][number]["peaks"]>;

/** The ridge stands this much further off along the thing than beside it: what hides there is longer than it is wide. */
const LONGER = 1.35;
/** Degrees of the ring left open, in front of the thing: the way in, and the way it can be seen from. */
const OPEN_DEG = 80;
/** Tops along the ridge, and steps from one to the next. */
const TOPS = 7;
const STEPS = 6;
/** How low the ridge falls between two tops, as a share of them. */
const PASS = 0.5;
/** The crest's half width, m, and how far its side runs out, as a share of its distance: short of the thing itself. */
const CREST_M = 6;
const SIDE = 0.72;
/** A crag is steeper the higher it goes: a broad foot this share of its height, and the rest on it with a side this share as wide. */
const FOOT = 0.45;
const STEEP = 0.45;
/** The patch of ground read for them reaches this many times the ridge's distance. */
export const PEAKS_REACH = 3.6;

/** A number from 0 to 1 that is always the same for the same step: crags are uneven, and a set put down twice is one set. */
const uneven = (n: number): number => {
  let h = Math.imul(n + 1, 0x9e3779b1) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** The crags round a spot, its patch of ground read round that spot; `faces_deg` is the way the thing faces. */
export function peaksRound(p: Patch, at: GroundSpot, faces_deg: number, want: Peaks, radius_m: number): DamWork[] {
  const { high_m, off_m } = want;
  const f = (faces_deg * Math.PI) / 180;
  type P = { x: number; y: number; up: number };
  /** A point ahead of the thing and to its right, m, as metres east and north. */
  const place = (ahead: number, right: number, up: number): P => ({ x: ahead * Math.sin(f) + right * Math.cos(f), y: ahead * Math.cos(f) - right * Math.sin(f), up });
  const work = (line: P[], side_m: number): DamWork => ({
    name: "crags",
    kind: "raised ground",
    natural: "",
    shape: {
      line: line.map((q) => spotBeside(at, radius_m, q.x, q.y)).map((s): [number, number] => [s.lat_deg, s.lon_deg]),
      half_width_m: CREST_M,
      side_m,
      change: { to_m: line.map((q) => Math.round((heightAt(p, q.x, q.y) + q.up) * 10) / 10) },
      only: "fill",
    },
  });
  /** On the ring, `turn` radians from dead ahead, `out` times as far off as the ridge. */
  const ring = (turn: number, out: number, up: number) => place(off_m * LONGER * out * Math.cos(turn), off_m * out * Math.sin(turn), up);
  const n = (TOPS - 1) * STEPS;
  const turnAt = (i: number) => ((OPEN_DEG / 2 + ((360 - OPEN_DEG) * i) / n) * Math.PI) / 180;
  const tops = Array.from({ length: TOPS }, (_, k) => high_m * (0.62 + 0.38 * uneven(k)));
  const ridge: P[] = [];
  for (let i = 0; i <= n; i++) {
    const k = Math.min(TOPS - 2, Math.floor(i / STEPS));
    const t = i / STEPS - k;
    // Straight up to each top from the pass between: a crag comes to a point.
    const dip = PASS + (1 - PASS) * Math.abs(2 * t - 1);
    const rough = i % STEPS ? 0.8 + 0.35 * uneven(100 + i) : 1;
    // Its two ends come down to the ground.
    const end = i === 0 || i === n ? 0.35 : 1;
    // Never nearer than the ridge should be: the side reaches as far in as it may.
    ridge.push(ring(turnAt(i), i % STEPS ? 1 + 0.2 * uneven(200 + i) : 1, (tops[k]! * (1 - t) + tops[k + 1]! * t) * dip * rough * end));
  }
  const side = off_m * SIDE;
  const crag = (line: P[], side_m: number): DamWork[] => [work(line.map((q) => ({ ...q, up: q.up * FOOT })), side_m), work(line, side_m * STEEP)];
  const works = crag(ridge, side);
  for (let k = 1; k < TOPS - 1; k++) {
    const turn = turnAt(k * STEPS);
    const bend = 0.35 * (uneven(300 + k) - 0.5);
    works.push(...crag([1, 1.3, 1.65, 2.05].map((out, i) => ring(turn + bend * i, out, tops[k]! * [1, 0.72, 0.5, 0.12][i]! * (i ? 0.85 + 0.3 * uneven(400 + 4 * k + i) : 1))), side * 0.8));
  }
  // Tops of their own beyond the ridge, so that it is one of many.
  for (let k = 0; k < 4; k++) {
    const turn = turnAt((k + 0.5) * (n / 4));
    const q = ring(turn, 2.1 + 0.5 * uneven(500 + k), high_m * (0.6 + 0.5 * uneven(600 + k)));
    const lean = 0.5 * off_m * (0.6 + uneven(700 + k));
    const way = turn + Math.PI / 2 + uneven(800 + k) - 0.5;
    const r = { x: q.x + lean * Math.cos(way), y: q.y + lean * Math.sin(way), up: q.up * 0.6 };
    works.push(...crag([q, r], side));
  }
  return works;
}
