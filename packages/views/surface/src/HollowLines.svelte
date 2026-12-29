<script lang="ts">
  // Where the caves run under the ground, drawn on it as their outlines from above while a tool that works down there is
  // in hand: nothing of them shows otherwise. What was dug, and the hollow in hand, are drawn solid; natural caves dotted.
  import type { CaveLine } from "../../../ui-contract/src/index.ts";
  import type { DugHollow } from "../../../renderer/src/index.ts";
  let { caves, drawn, at, w, h, eye, heading, pitch }: { caves: readonly CaveLine[]; drawn: readonly DugHollow[]; at: (x: number, y: number) => [number, number] | null; w: number; h: number; eye: readonly number[]; heading: number; pitch: number } = $props();
  /** Lines are laid on the ground in pieces this long, m, and only this near. */
  const STEP = 8;
  const NEAR = 1500;
  type P = { x: number; y: number };
  /** The two walls of a line on the ground, or the round of a single point. */
  function outline(ps: readonly P[], half: number): P[][] {
    if (ps.length === 1) return [Array.from({ length: 33 }, (_, i) => ({ x: ps[0]!.x + half * Math.cos((i * Math.PI) / 16), y: ps[0]!.y + half * Math.sin((i * Math.PI) / 16) }))];
    return ps.slice(1).flatMap((b, i) => {
      const a = ps[i]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (!(l > 0)) return [];
      const n = Math.min(400, Math.ceil(l / STEP));
      return [-1, 1].map((s) => {
        const [ox, oy] = [(-(b.y - a.y) / l) * half * s, ((b.x - a.x) / l) * half * s];
        return Array.from({ length: n + 1 }, (_, k) => ({ x: a.x + (k / n) * (b.x - a.x) + ox, y: a.y + (k / n) * (b.y - a.y) + oy }));
      });
    });
  }
  /** As a path in the picture, broken where it passes behind the eye or out of reach. */
  function path(lines: P[][]): string {
    let d = "";
    for (const line of lines) {
      let pen = "M";
      for (const p of line) {
        const q = Math.hypot(p.x - eye[0]!, p.y - eye[1]!) < NEAR ? at(p.x, p.y) : null;
        if (!q || Math.abs(q[0]) > 4 * w || Math.abs(q[1]) > 4 * h) pen = "M";
        else ((d += `${pen}${Math.round(q[0] * 10) / 10} ${Math.round(q[1] * 10) / 10}`), (pen = "L"));
      }
    }
    return d;
  }
  const dug = $derived(new Set(drawn.map((k) => k.id)));
  const natural = $derived((void [heading, pitch], path(caves.filter((c) => !dug.has(c.id)).flatMap((c) => c.points.slice(1).flatMap((b, i) => outline([c.points[i]!, b], c.points[i]!.half_m))))));
  const made = $derived((void [heading, pitch], path(drawn.flatMap((k) => outline(k.points, k.half_m)))));
</script>

<svg width={w} height={h} aria-hidden="true" data-hollow-lines={caves.length}>
  <path class="under" d={natural + made} />
  <path d={natural} stroke-dasharray="2 5" data-natural-caves />
  <path d={made} data-dug-hollows />
</svg>

<style>
  svg {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  path {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 2;
    stroke-linecap: round;
  }
  .under {
    stroke: var(--sse-ground);
    stroke-width: 4;
    opacity: 0.45;
  }
</style>
