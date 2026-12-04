<!--
  One course row's picture (TV15, ship flight design 8A): the path round the star seen from above, and beside it
  (below it on a phone) the trip as a line along time with each burn a bar as tall as its push. Dotted is waiting,
  a hollow red bar is braking in the air, dots are dated hazards, the faint line is the fuel left. Never a thumbnail.
  Presentation only: every figure is the kernel's.
-->
<script lang="ts">
  import { pathGeometry, stripGeometry, type CourseRow } from "../../../ui-contract/src/index.ts";

  let { row, track, start_s }: { row: CourseRow; track?: readonly [number, number, number][]; start_s: number } = $props();
  const SIZE = 112;
  const SW = 320;
  const SH = 52;
  const path = $derived(pathGeometry(track, row.ends, SIZE));
  const strip = $derived(stripGeometry(row, SW, SH, start_s));
</script>

<div class="picture" data-course-picture={row.family}>
  <svg class="path" viewBox="0 0 {SIZE} {SIZE}" width={SIZE} height={SIZE} role="img" aria-label="The path round the star, seen from above">
    {#each path.orbits as r, i (i)}<circle class="orbit" cx={SIZE / 2} cy={SIZE / 2} {r} />{/each}
    <circle class="star" cx={SIZE / 2} cy={SIZE / 2} r="4" />
    {#if path.toLeave}<circle class="target-then" cx={path.toLeave[0]} cy={path.toLeave[1]} r="2" />{/if}
    {#if path.path}<path class="track" d={path.path} data-track />{/if}
    {#if path.from}<circle class="from" cx={path.from[0]} cy={path.from[1]} r="4" />{/if}
    {#if path.toArrive}<circle class="to" cx={path.toArrive[0]} cy={path.toArrive[1]} r="5" /><circle class="to-ring" cx={path.toArrive[0]} cy={path.toArrive[1]} r="9" />{/if}
  </svg>
  <svg class="strip" viewBox="-4 0 {SW + 8} {SH + 18}" width={SW + 8} height={SH + 18} role="img" aria-label="The trip along time, each burn a bar as tall as its push">
    <path class="fuel" d={strip.fuel} />
    {#each strip.spans as s, i (i)}
      {#if s.kind === "wait"}<line class="wait" x1={s.x} x2={s.x + s.width} y1={SH} y2={SH} />
      {:else if s.kind === "coast"}<line class="coast" x1={s.x} x2={s.x + s.width} y1={SH} y2={SH} />
      {:else if s.kind === "air"}<rect class="air" x={s.x} y={SH - s.height} width={s.width} height={s.height} data-span="air" />
      {:else}<rect class="burn" x={s.x} y={SH - s.height} width={s.width} height={s.height} data-span="burn" />{/if}
    {/each}
    {#each strip.hazards as z, i (i)}<circle class="hazard" cx={z.x} cy={SH} r="3"><title>{z.text}</title></circle>{/each}
    <text x="0" y={SH + 15}>{strip.startLabel}</text>
    <text x={SW} y={SH + 15} text-anchor="end">{strip.endLabel}</text>
  </svg>
</div>

<style>
  .picture {
    display: flex;
    gap: 16px;
    align-items: center;
    min-width: 0;
  }
  .path {
    flex: none;
  }
  .strip {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
    height: auto;
  }
  .orbit {
    fill: none;
    stroke: var(--sse-rule);
  }
  .star {
    fill: var(--sse-accent);
  }
  .track {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 2;
  }
  .from {
    fill: var(--sse-ink-muted);
  }
  .to {
    fill: var(--sse-alert, var(--sse-accent));
  }
  .to-ring {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1.5;
  }
  .target-then {
    fill: var(--sse-ink-muted);
  }
  .wait {
    stroke: var(--sse-ink-muted);
    stroke-dasharray: 3 3;
    stroke-width: 1.5;
  }
  .coast {
    stroke: var(--sse-ink);
    stroke-width: 1.5;
  }
  .burn {
    fill: var(--sse-accent);
  }
  .air {
    fill: none;
    stroke: var(--sse-alert, var(--sse-accent));
    stroke-width: 1.5;
  }
  .hazard {
    fill: var(--sse-ink);
    stroke: var(--sse-ground);
  }
  .fuel {
    fill: none;
    stroke: var(--sse-rule);
    stroke-dasharray: 1 3;
  }
  text {
    fill: var(--sse-ink-muted);
    font-size: 11px;
  }
  @media (max-width: 640px) {
    .picture {
      flex-direction: column;
      align-items: stretch;
    }
    .path {
      align-self: center;
    }
  }
</style>
