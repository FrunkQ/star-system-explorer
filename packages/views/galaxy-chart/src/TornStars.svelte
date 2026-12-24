<svelte:options namespace="svg" />
<!--
  GE3b: the stars a galaxy tore from others, inked: dots along each stream and shell, and each shell's turning edge.
  The paths are the renderer's (torn-marks.ts). Streams and shells differ in shape as well as in ink.
-->
<script lang="ts">
  import type { TornPath } from "../../../renderer/src/index.ts";

  let { marks }: { marks: TornPath[] } = $props();
</script>

<g class="torn" data-torn>
  {#each marks as m (`${m.from}|${m.kind}`)}
    <g class={m.kind} data-torn-kind={m.kind}>
      {#each m.arcs as a, i (i)}<path class="arc" d={a.d} style="stroke-width: {a.width}; stroke-opacity: {0.12 + 0.3 * a.share}" />{/each}
      {#each m.dots as d, i (i)}{#if d}<path class="dots" {d} style="stroke-width: {[1.1, 1.7, 2.6][i]}" />{/if}{/each}
    </g>
  {/each}
</g>

<style>
  .torn { pointer-events: none; }
  .dots { fill: none; stroke: var(--sse-ink); stroke-linecap: round; stroke-opacity: 0.8; }
  .shell .dots { stroke: var(--sse-accent); }
  .arc { fill: none; stroke: var(--sse-accent); }
</style>
