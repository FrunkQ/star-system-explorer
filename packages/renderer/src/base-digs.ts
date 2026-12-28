// The hole a mine leaves and the heap beside it (BM3; Alex, 26 Dec 2026: "use teh dam and terraforming tools top create mine
// extractions and spoil tips"). The kernel says how much rock was taken and how much was tipped (`base_sums`); this gives
// each its shape as records of dug ground (`set_groundwork`), in metres from the thing's own middle. A pit goes down in
// benches, one record each, widest first; a tip is one heap. Pure numbers.

/** One record of ground worked, round a spot: metres taken away (below 0) or added over a disc, fading out past it. */
export interface Dig {
  half_width_m: number;
  side_m: number;
  by_m: number;
}

/** Authored for the picture and marked as such (fudge register, BM3-digs): how wide a pit's floor is for its rim, how steep it is
 * overall, how high one bench stands and how steep its face is, m down for each m along. */
const PIT = { floor: 0.35, fall: 1, bench_m: 15, most: 8, face: 2.2 } as const;
/** A heap's flat top is as wide as its side is long, and its side is this much longer than it is high: loose rock stands no steeper. */
const HEAP_SIDE = 1.8;

/** Over what share of a disc of its fade a work's change adds up: the fade is x²(3 − 2x) from its far edge in. */
const moved = (d: Dig) => Math.PI * Math.abs(d.by_m) * (d.half_width_m ** 2 + d.half_width_m * d.side_m + 0.3 * d.side_m ** 2);

/** The benches of a pit that has given so much rock, widest first. */
export function pitOf(m3: number): Dig[] {
  const benches = (rim: number): Dig[] => {
    const deep = rim * (1 - PIT.floor) * PIT.fall;
    const n = Math.min(PIT.most, Math.max(1, Math.round(deep / PIT.bench_m)));
    const by = deep / n;
    const side = by / PIT.face;
    return Array.from({ length: n }, (_, i) => ({ half_width_m: rim - ((rim * (1 - PIT.floor)) / n) * i - side, side_m: side, by_m: -by }));
  };
  // Its volume goes as its rim cubed but for the rounding of its benches: a few steps settle it.
  let rim = Math.cbrt(m3);
  for (let i = 0; i < 24; i++) rim *= Math.cbrt(m3 / benches(rim).reduce((t, d) => t + moved(d), 0));
  return benches(rim).map((d) => ({ half_width_m: tenth(d.half_width_m), side_m: tenth(d.side_m), by_m: tenth(d.by_m) }));
}

/** The heap so much loose rock makes. */
export function tipOf(m3: number): Dig {
  const high = Math.cbrt(m3 / (Math.PI * 2.3 * HEAP_SIDE ** 2));
  return { half_width_m: tenth(HEAP_SIDE * high), side_m: tenth(HEAP_SIDE * high), by_m: tenth(high) };
}

/** How far out from its middle ground is worked, m. */
export const digReach = (digs: readonly Dig[]): number => Math.max(...digs.map((d) => d.half_width_m + d.side_m));
const tenth = (x: number) => Math.round(x * 10) / 10;
