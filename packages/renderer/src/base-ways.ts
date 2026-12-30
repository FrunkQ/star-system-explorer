// The roads of a base (BM1; Alex 25 Dec 2026: "have ability to have roads and tracks between areas and vehicle garages"):
// each way asked for is found a line that goes round what stands there and joins a way already laid where that is
// shorter, as real ones do. The result is points a GM can move (FloorPlan.svelte) and strips the ground draws
// (ground-tracks.ts). Pure numbers; metres east and north of the base's middle.
import type { BuiltWay } from "./ship-build.ts";

/** Something a way goes round: a disc. */
export interface Blocked {
  x: number;
  y: number;
  r: number;
}

export interface WayAsked {
  from: readonly [number, number];
  to: readonly [number, number];
  kind: BuiltWay["kind"];
}

/** How far apart a way's turns are looked for, m, and what a stretch already laid costs next to open ground. */
const STEP_M = 5;
const LAID_COST = 0.35;
const RANK: Record<BuiltWay["kind"], number> = { path: 0, track: 1, road: 2 };

const key = (i: number, k: number) => `${i},${k}`;

/** Lay the ways asked for, widest first. A way starts and ends inside what it joins, so those two are never in its way. */
export function routeWays(asked: readonly WayAsked[], blocked: readonly Blocked[]): BuiltWay[] {
  const laid = new Map<string, number>();
  const out: BuiltWay[] = [];
  for (const w of [...asked].sort((a, b) => RANK[b.kind] - RANK[a.kind])) {
    const at = (p: readonly [number, number]): [number, number] => [Math.round(p[0] / STEP_M), Math.round(p[1] / STEP_M)];
    const [a, b] = [at(w.from), at(w.to)];
    // What the two ends stand in is left out of what is gone round.
    const round = blocked.filter((q) => ![w.from, w.to].some(([x, y]) => Math.hypot(q.x - x, q.y - y) < q.r + 1));
    const [lo, hi] = [0, 1].map((f) => [0, 1].map((d) => (f ? Math.max(a[d]!, b[d]!) + 16 : Math.min(a[d]!, b[d]!) - 16))) as [[number, number], [number, number]];
    // Room to go right round whatever reaches into that ground, however wide it is (a mine's pit).
    const wide = new Set(round);
    for (let more = true; more; ) {
      more = false;
      for (const q of wide) {
        const [w0, w1, w2, w3] = [Math.floor((q.x - q.r) / STEP_M) - 2, Math.ceil((q.x + q.r) / STEP_M) + 2, Math.floor((q.y - q.r) / STEP_M) - 2, Math.ceil((q.y + q.r) / STEP_M) + 2];
        if (w0 > hi[0] || w1 < lo[0] || w2 > hi[1] || w3 < lo[1]) continue;
        wide.delete(q);
        more = true;
        [lo[0], hi[0], lo[1], hi[1]] = [Math.min(lo[0], w0), Math.max(hi[0], w1), Math.min(lo[1], w2), Math.max(hi[1], w3)];
      }
    }
    const shut = (i: number, k: number) => i < lo[0] || i > hi[0] || k < lo[1] || k > hi[1] || round.some((q) => Math.hypot(q.x - i * STEP_M, q.y - k * STEP_M) < q.r + 3);
    // The cheapest way over the grid (A*, its open list a plain heap).
    const best = new Map<string, number>([[key(...a), 0]]);
    const came = new Map<string, [number, number]>();
    const heap: { f: number; c: [number, number] }[] = [{ f: 0, c: a }];
    const push = (x: { f: number; c: [number, number] }) => {
      heap.push(x);
      for (let i = heap.length - 1; i > 0; ) {
        const p = (i - 1) >> 1;
        if (heap[p]!.f <= heap[i]!.f) break;
        [heap[p], heap[i]] = [heap[i]!, heap[p]!];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0]!;
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          const [l, r] = [2 * i + 1, 2 * i + 2];
          let m = i;
          if (l < heap.length && heap[l]!.f < heap[m]!.f) m = l;
          if (r < heap.length && heap[r]!.f < heap[m]!.f) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i]!, heap[m]!];
          i = m;
        }
      }
      return top;
    };
    const done = new Set<string>();
    let found = false;
    while (heap.length) {
      const { c } = pop();
      const k0 = key(...c);
      if (done.has(k0)) continue;
      done.add(k0);
      if (c[0] === b[0] && c[1] === b[1]) {
        found = true;
        break;
      }
      for (const [di, dk] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const) {
        const n: [number, number] = [c[0] + di, c[1] + dk];
        const kn = key(...n);
        if (done.has(kn) || (shut(...n) && !(n[0] === b[0] && n[1] === b[1]))) continue;
        const g = best.get(k0)! + Math.hypot(di, dk) * ((laid.get(kn) ?? -1) >= 0 ? LAID_COST : 1);
        if (g >= (best.get(kn) ?? Infinity)) continue;
        best.set(kn, g);
        came.set(kn, c);
        push({ f: g + LAID_COST * Math.hypot(n[0] - b[0], n[1] - b[1]), c: n });
      }
    }
    let cells: [number, number][] = [b];
    if (found) for (let c = b; came.has(key(...c)); ) (c = came.get(key(...c))!), cells.unshift(c);
    else cells = [a, b];
    // Where it runs along a way as wide or wider, that way serves: only what is new is laid.
    const rank = RANK[w.kind];
    const old = cells.map((c) => (laid.get(key(...c)) ?? -1) >= rank);
    const pts = cells.map(([i, k], n): [number, number] => (n === 0 ? [...w.from] : n === cells.length - 1 ? [...w.to] : [i * STEP_M, k * STEP_M]) as [number, number]);
    let stretch: [number, number][] = [];
    const close = () => {
      if (stretch.length > 1) out.push({ kind: w.kind, points: pulled(stretch, round) });
      stretch = [];
    };
    pts.forEach((p, n) => {
      if (old[n] && old[n - 1]) {
        close();
        stretch = [p];
      } else stretch.push(p);
    });
    close();
    for (const c of cells) laid.set(key(...c), Math.max(rank, laid.get(key(...c)) ?? -1));
  }
  return out;
}

/** A stretch drawn tight: it goes straight from a turn to the farthest one that can be seen from it. */
function pulled(p: readonly [number, number][], round: readonly Blocked[]): [number, number][] {
  const seen = (a: readonly [number, number], b: readonly [number, number]) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l2 = dx * dx + dy * dy || 1;
    return round.every((q) => {
      const t = Math.max(0, Math.min(1, ((q.x - a[0]) * dx + (q.y - a[1]) * dy) / l2));
      return Math.hypot(a[0] + t * dx - q.x, a[1] + t * dy - q.y) > q.r + 2.5;
    });
  };
  const out: [number, number][] = [p[0]!];
  for (let i = 0; i < p.length - 1; ) {
    let k = p.length - 1;
    while (k > i + 1 && !seen(p[i]!, p[k]!)) k--;
    out.push(p[k]!);
    i = k;
  }
  return eased(out);
}

/** A line's points with every one that lies on the way between its neighbours left out (Ramer, Douglas and Peucker). */
function eased(p: readonly [number, number][], off = 2.2): [number, number][] {
  if (p.length < 3) return p.map((q) => [round1(q[0]), round1(q[1])]);
  const [a, b] = [p[0]!, p.at(-1)!];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let far = 0;
  let at = 0;
  p.forEach((q, i) => {
    const d = Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / l;
    if (d > far) [far, at] = [d, i];
  });
  if (far <= off) return [a, b].map((q) => [round1(q[0]), round1(q[1])]);
  return [...eased(p.slice(0, at + 1), off).slice(0, -1), ...eased(p.slice(at), off)];
}
const round1 = (x: number) => Math.round(x * 10) / 10;
