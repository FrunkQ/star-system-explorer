<!--
  GE3b: what the galaxy tore apart, whole and to scale, from above and from the side: streams and shells reach far
  past the disc, which the face-on chart is cut to.
-->
<script lang="ts">
  import { tornPaths, tornReach, type TornStars as Torn } from "../../../renderer/src/index.ts";
  import { discEdge, sayNumber, sci, type GalaxyChart } from "../../../ui-contract/src/index.ts";
  import TornStars from "./TornStars.svelte";

  let { chart, torn }: { chart: GalaxyChart; torn: Torn } = $props();
  const W = 250;
  const outer = $derived(discEdge(chart.rings) ?? chart.disc_kpc * 5);
  const reach = $derived(tornReach(torn, outer));
  const f = $derived({ cx: W / 2, cy: W / 2, k: W / 2 / reach, outer_kpc: reach });
  const from = $derived(new Set(torn.of.map((s) => s.from)).size);
  const words = $derived([torn.stream_msun > 0 ? `${sci(torn.stream_msun)} M☉ on streams` : "", torn.shell_msun > 0 ? `${sci(torn.shell_msun)} M☉ on shells, whose arcs are where the stars turn back` : ""].filter(Boolean).join(" and "));
</script>

<figure data-torn-figure>
  <div class="two">
    {#each [["above", "From above"], ["side", "From the side"]] as const as [side, label] (side)}
      <svg viewBox="0 0 {W} {W}" role="img" aria-label="{label}: {words}" data-torn-side={side}>
        {#if side === "above"}<circle class="disc" cx={f.cx} cy={f.cy} r={outer * f.k} />{:else}<ellipse class="disc" cx={f.cx} cy={f.cy} rx={outer * f.k} ry={Math.max(1, 0.04 * outer * f.k)} />{/if}
        <TornStars marks={tornPaths(torn, side, f)} />
        <text x="8" y="16">{label}</text>
      </svg>
    {/each}
  </div>
  <figcaption>
    Stars torn from {from} smaller galax{from === 1 ? "y" : "ies"}: {words}. Each picture is {sayNumber(2 * reach, 2)} kpc across, to scale; the dots show where the stars lie, not single stars.
  </figcaption>
</figure>

<style>
  figure { margin: 0.5em 0 0; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 0.4em; }
  svg { display: block; width: 100%; height: auto; background: var(--sse-chart-ground); }
  .disc { fill: var(--sse-ink-faint); fill-opacity: 0.35; stroke: var(--sse-ink-muted); stroke-width: 0.7; }
  text { fill: var(--sse-ink-muted); font-size: 11px; }
  figcaption { color: var(--sse-ink-muted); font-size: 0.8em; line-height: 1.4; margin-top: 0.3em; }
</style>
