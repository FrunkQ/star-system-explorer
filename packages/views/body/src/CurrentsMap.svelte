<!--
  OC1: a world's warm and cold ocean currents as a small diagram (Alex, 6 Dec:
  "diagrammatic views and maps should show the warm and cold current flows").
  The kernel works the gyres out once from the climate's wind and the map's
  basins (`survey.climate.currents`); this only draws them: a flat map of
  latitude and longitude, each line in the direction its water flows, warm
  red, cold blue, the slight ones grey. Read-only and illustrative.
-->
<script lang="ts">
  import { currentTone, type CurrentLine } from "../../../ui-contract/src/index.ts";

  let { lines }: { lines: CurrentLine[] } = $props();

  const W = 360;
  const H = 180;
  const x = (lon: number) => lon + 180;
  const y = (lat: number) => 90 - lat;
  // A line crossing the map's edge at ±180° is cut there, not drawn across.
  function paths(l: CurrentLine): string[] {
    const out: string[] = [];
    let d = "";
    let prev: number | null = null;
    for (const [la, lo] of l.points) {
      const jump = prev !== null && Math.abs(lo - prev) > 180;
      if (d && jump) {
        out.push(d);
        d = "";
      }
      d += `${d ? "L" : "M"}${x(lo)} ${y(la)} `;
      prev = lo;
    }
    if (d) out.push(d);
    return out;
  }
  const drawn = $derived(lines.filter((l) => l.points.length >= 2).map((l) => ({ l, tone: currentTone(l.warm_k), d: paths(l) })));
  const warm = $derived(drawn.some((c) => c.tone === "warm"));
  const cold = $derived(drawn.some((c) => c.tone === "cold"));
</script>

<figure class="currents" data-currents={drawn.length}>
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="Warm and cold ocean currents on a flat map of the world">
    <defs>
      {#each ["warm", "cold", "mild"] as t (t)}
        <marker id="cur-{t}" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L6 3 L0 6 z" class="head {t}" />
        </marker>
      {/each}
    </defs>
    <rect x="0" y="0" width={W} height={H} class="sea" />
    {#each [-60, -30, 0, 30, 60] as la (la)}<line x1="0" x2={W} y1={y(la)} y2={y(la)} class={la === 0 ? "eq" : "grid"} />{/each}
    {#each drawn as c, i (c.l.gyre + c.l.part + i)}
      {#each c.d as d, k (k)}
        <path {d} class="line {c.tone}" marker-end={k === c.d.length - 1 ? `url(#cur-${c.tone})` : undefined} data-current={c.tone} data-part={c.l.part} />
      {/each}
    {/each}
  </svg>
  <figcaption>
    {#if warm}<span class="key warm">warm current</span>{/if}
    {#if cold}<span class="key cold">cold current</span>{/if}
    <span class="muted">gyres driven by the wind; arrows show the flow</span>
  </figcaption>
</figure>

<style>
  .currents {
    margin: 0.5rem 0;
  }
  svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .sea {
    fill: var(--sse-ground-raised);
  }
  .grid {
    stroke: var(--sse-grid);
    stroke-width: 0.4;
  }
  .eq {
    stroke: var(--sse-rule);
    stroke-width: 0.6;
  }
  .line {
    fill: none;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .line.warm,
  .head.warm {
    stroke: var(--sse-map-1);
    fill: var(--sse-map-1);
  }
  .line.cold,
  .head.cold {
    stroke: var(--sse-map-2);
    fill: var(--sse-map-2);
  }
  .line.mild,
  .head.mild {
    stroke: var(--sse-ink-muted);
    fill: var(--sse-ink-muted);
  }
  .line.warm,
  .line.cold,
  .line.mild {
    fill: none;
  }
  /* Cold runs dashed so the two read apart where a theme has no colour. */
  .line.cold {
    stroke-dasharray: 3 2;
  }
  figcaption {
    font-size: 0.8em;
    display: flex;
    gap: 0.8em;
    flex-wrap: wrap;
  }
  .key::before {
    content: "";
    display: inline-block;
    width: 1em;
    height: 0.2em;
    margin-right: 0.3em;
    vertical-align: middle;
  }
  .key.warm::before {
    background: var(--sse-map-1);
  }
  .key.cold::before {
    background: repeating-linear-gradient(90deg, var(--sse-map-2) 0 0.3em, transparent 0.3em 0.45em);
  }
  .muted {
    opacity: 0.7;
  }
</style>
