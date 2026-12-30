<!--
  The ship's display between the stars (RG2): the star ahead in the middle of the screen, diamonds at round distances from
  it, the two clocks, and where on the way the engines push, rest and turn over.
-->
<script lang="ts">
  import { reducedMotion } from "../../../chart-grammar/src/index.ts";
  import { spanWords, type FlightFiguresRead, type TubeInks } from "../../../ui-contract/src/index.ts";
  import ShipFrame from "./ShipFrame.svelte";
  import { starFrame, starGates } from "./cruise.ts";
  import type { Pt, Tube } from "./tube.ts";

  let { read, craft, w, h, glass = 0, seconds, still = reducedMotion(), called, figures = true, path = true, inks, vector }: {
    read: FlightFiguresRead;
    craft: string;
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
  } = $props();

  const leg = $derived(read.star!);
  const c = $derived(leg.course);
  const frame = $derived(starFrame(read, craft));
  const togo = $derived(c?.gone_m !== undefined ? Math.max(1, c.whole_m - c.gone_m) : null);
  const gates = $derived(togo && path ? starGates(togo, c!.whole_m) : []);
  /** How far along the passage a gate stands: 0 at the craft's own place, 1 far off at the star. By equal ratios of the way left. */
  const deep = (left: number) => Math.log10(togo! / left);
  const size = (left: number) => 0.62 * h * Math.pow(0.17, deep(left));
</script>

{#snippet scene(k: Tube)}
  {@const [cx, cy] = [w / 2, 0.45 * h]}
  {#if togo}
    <!-- The walls of the passage. -->
    {#each [[-1, 0], [1, 0], [0, -1], [0, 1]] as [a, b], i (i)}<path class="faint" d={k.draw([[cx + a! * 5 * k.u, cy + b! * 5 * k.u], [cx + a! * 0.62 * h, cy + b! * 0.62 * h]])} />{/each}
    {#each gates as g, i (g.left_m)}
      {@const r = size(g.left_m)}
      {#if r > 4.4 * k.u}
        <path class={i === 0 ? "thick" : ""} d={k.diamond(cx, cy, r)} opacity={Math.min(1, 1.15 - 0.07 * i) * Math.min(1, Math.max(0.15, (0.6 * h - r) / (0.2 * h)))} data-diamond />
        <path class="point" d={k.points([[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]])} />
        {@const before = i ? size(gates[i - 1]!.left_m) : 2 * h}
        {#if r > 9 * k.u && r < 0.52 * h && before - r > 2.7 * k.fs}<text class="small" text-anchor="start" transform={k.stand(cx + r * 0.5 + 1.2 * k.u, cy - r * 0.5)}>{g.says}</text>{/if}
      {/if}
    {/each}
  {:else}
    <!-- A jump has no place between its ends: nothing is drawn as if it had. -->
    {#each [8, 14, 22, 32] as r, i (r)}<path class="faint" stroke-dasharray="{k.u} {1.4 * k.u}" d={k.ring(cx, cy, r * k.u, 48)} opacity={0.5 - 0.1 * i} />{/each}
  {/if}
  <g class="target">
    <path class="thick" d={k.brackets(cx, cy, 3.6 * k.u)} />
    <path d={[0, 45, 90, 135].map((a) => { const [x, y] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]; const r = (a % 90 ? 0.9 : 1.8) * k.u; return k.draw([[cx - r * x, cy - r * y], [cx + r * x, cy + r * y]] as Pt[]); }).join("")} />
    <text text-anchor="middle" transform={k.stand(cx, cy + 3.6 * k.u + 1.2 * k.fs)}>{(leg.to?.name ?? "").toUpperCase()}</text>
  </g>
{/snippet}

{#snippet side(k: Tube, b: { x: number; y: number; w: number; h: number })}
  {#if c}
    {@const at = (t: number) => b.x + b.w * Math.min(1, Math.max(0, (t - c.from_s) / (c.to_s - c.from_s)))}
    {@const y = b.y + 0.3 * b.h}
    <path class="thin" d={k.draw([[b.x, y], [b.x + b.w, y]])} />
    {#each c.stretches.filter((s) => s.kind !== "coast") as s (s.from_s)}
      {@const [x0, x1] = [at(s.from_s), at(s.to_s)]}
      {@const n = Math.max(1, Math.round((x1 - x0) / (2.4 * k.u)))}
      <!-- Arrowheads the way the engines push it. -->
      {#each Array.from({ length: n }) as _, i (i)}
        {@const x = x0 + ((i + 0.5) * (x1 - x0)) / n}
        {@const a = (s.kind === "push" ? 1 : -1) * 0.7 * k.u}
        <path class={x < at(read.at_s) ? "thick" : "thin"} d={k.draw([[x - a, y - 1.2 * k.u], [x + a, y], [x - a, y + 1.2 * k.u]])} />
      {/each}
    {/each}
    <g class="target"><path class="thick" d={k.box(b.x + b.w - 1.1 * k.u, y - 2.4 * k.u, 2.2 * k.u, 4.8 * k.u)} /></g>
    <path class="solid" d={k.diamond(at(read.at_s), y - 3.6 * k.u, 1.4 * k.u)} />
    {#if c.aboard_s !== undefined}
      <text text-anchor="end" transform={k.stand(b.x + b.w + 3 * k.u, b.y + b.h - 1.1 * k.fs)}>{spanWords(c.aboard_s).toUpperCase()} ABOARD</text>
      <text class="dim" text-anchor="end" transform={k.stand(b.x + b.w + 3 * k.u, b.y + b.h + 0.1 * k.fs)}>{spanWords(read.at_s - c.from_s).toUpperCase()} AT HOME</text>
    {/if}
  {/if}
{/snippet}

<ShipFrame {frame} {w} {h} {glass} {seconds} {still} {called} {figures} {inks} {vector} {scene} {side} />
