<!--
  What the HUD adds on the way down (TV11, ship flight design 9.3): the Trajectory gates, diamonds set on the kernel's
  own path ahead that fly past as the craft follows it, and the Horizon, the level line of the ground below with a short
  ladder. Both are the real path and the real level through the picture's own camera, in every style.
-->
<script lang="ts">
  import { upAt } from "../../../renderer/src/index.ts";

  type V3 = readonly [number, number, number];
  let { lens, w, h, radius_m, gates, horizon, colour }: { lens: { eye: V3; fwd: V3; up: V3; fov_deg: number }; w: number; h: number; radius_m: number; gates: { at: V3; in_s: number }[]; horizon: boolean; colour?: string } = $props();

  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a: V3): V3 => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const right = $derived(norm(cross(lens.fwd, lens.up)));
  const top = $derived(cross(right, lens.fwd));
  const focal = $derived(h / 2 / Math.tan((lens.fov_deg * Math.PI) / 360));
  /** Where a direction from the eye falls on the picture, or null behind it. */
  const seen = (d: V3): [number, number] | null => {
    const z = dot(d, lens.fwd);
    return z > 1e-3 * Math.hypot(...d) ? [w / 2 + (dot(d, right) / z) * focal, h / 2 - (dot(d, top) / z) * focal] : null;
  };
  const marks = $derived(
    gates.flatMap((g) => {
      const p = seen([g.at[0] - lens.eye[0], g.at[1] - lens.eye[1], g.at[2] - lens.eye[2]]);
      if (!p || Math.abs(p[0] - w / 2) > w || Math.abs(p[1] - h / 2) > h) return [];
      // Its size is how soon it is reached: a gate two seconds off is half the size of one a second off.
      const s = Math.min(h, (h * 0.11) / Math.max(0.12, g.in_s));
      return [{ x: p[0], y: p[1], s, o: Math.min(1, g.in_s * 1.5) * Math.max(0.25, 1 - g.in_s / 16) }];
    }),
  );
  /** The level line and rungs every 10° either side, turned with the picture. */
  const rungs = $derived.by(() => {
    if (!horizon) return [];
    const up = upAt(lens.eye, radius_m);
    const side = norm(cross(lens.fwd, up));
    const ahead = cross(up, side);
    return [-20, -10, 0, 10, 20].flatMap((deg) => {
      const a = (deg * Math.PI) / 180;
      const wide = deg === 0 ? 0.34 : 0.1;
      const at = (s: number): V3 => [0, 1, 2].map((k) => ahead[k]! * Math.cos(a) + up[k]! * Math.sin(a) + side[k]! * s) as unknown as V3;
      const ends = [-wide, -wide / 3, wide / 3, wide].map((s) => seen(at(s)));
      return ends.every((e) => e) ? [{ deg, ends: ends as [number, number][] }] : [];
    });
  });
</script>

<svg class="film-hud" viewBox="0 0 {Math.max(1, w)} {Math.max(1, h)}" style:color={colour} aria-hidden="true" data-film-hud data-gates={marks.length}>
  {#each marks as m, i (i)}
    <path d="M{m.x} {m.y - m.s}L{m.x + m.s} {m.y}L{m.x} {m.y + m.s}L{m.x - m.s} {m.y}Z" opacity={m.o} data-gate />
  {/each}
  {#each rungs as r (r.deg)}
    <path d="M{r.ends[0]}L{r.ends[1]}M{r.ends[2]}L{r.ends[3]}" stroke-dasharray={r.deg < 0 ? "6 4" : undefined} data-rung={r.deg} />
    {#if r.deg}<text x={r.ends[3]![0] + 5} y={r.ends[3]![1] + 4}>{Math.abs(r.deg)}</text>{/if}
  {/each}
</svg>

<style>
  .film-hud {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    color: var(--sse-accent);
  }
  path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    vector-effect: non-scaling-stroke;
  }
  text {
    fill: currentColor;
    font-size: 11px;
  }
</style>
