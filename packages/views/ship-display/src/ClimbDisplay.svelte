<!--
  The ship's display on the way up (RG2): diamonds up the real path to orbit, over the ship's own picture where there is
  one, or over the world's edge and rings on its ground where there is not.
-->
<script lang="ts">
  import { reducedMotion } from "../../../chart-grammar/src/index.ts";
  import { ascentAt } from "../../../renderer/src/index.ts";
  import type { TubeInks } from "../../../ui-contract/src/index.ts";
  import ShipFrame from "./ShipFrame.svelte";
  import { behindWorld, climbFrame, climbGates, climbLens, climbWorld, type Climb } from "./climb.ts";
  import { eyeOf, type Lens, type Pt, type Tube } from "./tube.ts";

  let { climb, craft, world: world_name = "", t_s, w, h, glass = 0, seconds, still = reducedMotion(), called, figures = true, path = true, inks, vector, lens = null }: {
    climb: Climb;
    craft: string;
    /** What the world it leaves is called. */
    world?: string;
    t_s: number;
    w: number;
    h: number;
    glass?: number;
    seconds: number;
    still?: boolean;
    called?: boolean;
    figures?: boolean;
    path?: boolean;
    inks?: TubeInks;
    /** Drawn by the beam, with no raster. */
    vector?: boolean;
    /** The picture's own eye where this lies over one; null: the display draws the world itself. */
    lens?: Lens | null;
  } = $props();

  const frame = $derived(climbFrame(climb, craft, t_s, world_name));
  const look = $derived(lens ?? climbLens(climb, t_s));
  const eye = $derived(eyeOf(look, w, h));
  const world = $derived(lens ? null : climbWorld(climb, look.eye));
  const gates = $derived(path ? climbGates(climb, t_s, climb.plan.rocket.width_m * 1.6) : []);
  const now = $derived(ascentAt(climb.plan.ascent.telemetry, t_s));
  const all = $derived(climb.plan.ascent.telemetry.filter((x) => x.t_s >= 0 && (climb.orbit_s === null || x.t_s <= climb.orbit_s)));
</script>

{#snippet scene(k: Tube)}
  {#if world}
    <g data-climb-world>
      {#each world.rings as r, i (i)}<path class="faint" d={k.pieces(r.map(eye.point))} />{/each}
      <path d={k.pieces(world.edge.map(eye.point))} />
    </g>
  {/if}
  {#each gates as g, i (g.t_s)}
    {@const last = i === gates.length - 1 && climb.orbit_s !== null}
    {@const ps = g.corners.map(eye.point)}
    {#if !last}<path class={i === 0 ? "thick" : ""} d={k.draw(ps, true)} opacity={0.4 + 0.6 * g.near} data-diamond /><path class="point" d={k.points(ps)} opacity={0.4 + 0.6 * g.near} />
    {:else if ps[0] && ps[2]}
      {@const [x, y] = [(ps[0][0] + ps[2][0]) / 2, (ps[0][1] + ps[2][1]) / 2]}
      {@const r = Math.min(0.4 * h, Math.max(3 * k.u, Math.abs(ps[0][0] - ps[2][0]) / 2))}
      <g class="target" data-orbit-ahead>
        <path class="thick" stroke-dasharray={behindWorld(climb, look.eye, [0, 1, 2].map((n) => (g.corners[0][n]! + g.corners[2][n]!) / 2) as [number, number, number]) ? `${k.u} ${0.7 * k.u}` : undefined} d={k.brackets(x, y, r)} />
        <text class="small" text-anchor="middle" transform={k.stand(x, y + r + 1.1 * k.fs)}>ORBIT</text>
      </g>
    {/if}
  {/each}
  <!-- Where its nose points. -->
  <path class="thick" d={k.draw([[w / 2 - 4 * k.u, h / 2], [w / 2 - 1.4 * k.u, h / 2]]) + k.draw([[w / 2 + 1.4 * k.u, h / 2], [w / 2 + 4 * k.u, h / 2]]) + k.draw([[w / 2, h / 2 - 1.2 * k.u], [w / 2, h / 2 - 2.6 * k.u]])} />
{/snippet}

{#snippet side(k: Tube, b: { x: number; y: number; w: number; h: number })}
  {@const far = Math.max(1, ...all.map((s) => s.downrange_km))}
  {@const high = Math.max(climb.target_m, ...all.map((s) => s.altitude_m)) * 1.12}
  {@const at = (s: { downrange_km: number; altitude_m: number }): Pt => [b.x + b.w * Math.sqrt(Math.max(0, s.downrange_km) / far), b.y + b.h * (1 - s.altitude_m / high)]}
  <path class="thin" d={k.draw([[b.x, b.y + b.h], [b.x + b.w, b.y + b.h]])} />
  <g class="target">
    <path stroke-dasharray="{k.u} {0.7 * k.u}" d={k.draw([[b.x, at({ downrange_km: 0, altitude_m: climb.target_m })[1]], [b.x + b.w, at({ downrange_km: 0, altitude_m: climb.target_m })[1]]])} />
    <text class="small" text-anchor="start" transform={k.stand(b.x, at({ downrange_km: 0, altitude_m: climb.target_m })[1] - 0.5 * k.fs)}>ORBIT</text>
  </g>
  <path d={k.draw(all.map(at))} />
  {#each climb.steps.filter((s) => s.says === "STAGE") as s (s.t_s)}
    {@const p = at(ascentAt(climb.plan.ascent.telemetry, s.t_s))}
    <path d={k.draw([[p[0], p[1] - 0.9 * k.u], [p[0], p[1] + 0.9 * k.u]])} />
  {/each}
  {@const p = at(now)}
  <path class="solid" d={k.diamond(p[0], p[1], 1.4 * k.u)} />
{/snippet}

<ShipFrame {frame} {w} {h} {glass} {seconds} {still} {called} {figures} {inks} {vector} {scene} {side} />
