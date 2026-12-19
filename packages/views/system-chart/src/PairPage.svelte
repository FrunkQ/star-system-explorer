<!--
  A double world's own Chart page at true scale (pair-page.ts): each world's disc at its true radius, their true
  distance apart, both on their orbits round the shared centre, which is marked with a cross. The Chart flips to it
  from the star's or the planet's page and back (Alex, 19 Dec 2026: the Chart flips pages, never blends). A press on a
  world chooses it, as on any page.
-->
<script lang="ts">
  import { Ink } from "../../../chart-grammar/src/index.ts";
  import { say } from "../../../ui-contract/src/index.ts";
  import type { PairPage } from "./pair-page.ts";

  let { page, w, h, selection, onselect, onback }: { page: PairPage; w: number; h: number; selection: string | null; onselect: (address: string) => void; onback: () => void } = $props();

  const km = (m: number) => say(m, "length").text;
  const members = $derived([page.primary, page.secondary]);
  const words = $derived(
    `${page.primary.label} and ${page.secondary.label} at true scale: ${km(page.apart_m)} apart, centre to centre. They go round a shared centre ${km(page.pair.centre_m)} from ${page.primary.label}'s, outside it${page.centre_between ? ", in the space between them" : ""}.`,
  );
  function key(e: KeyboardEvent, address: string) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onselect(address);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onback();
    }
  }
</script>

<svg width={w} height={h} viewBox="0 0 {w} {h}" role="group" aria-label={`${page.primary.label} and ${page.secondary.label} at true scale`} data-pair-page={page.pair.primary}>
  {#each members as m (m.address)}
    <Ink circle={{ cx: page.centre.x, cy: page.centre.y, r: m.from_centre_m * page.k }} tone="faint" dash="dashed" />
  {/each}
  <g class="centre" aria-hidden="true" data-pair-centre>
    <line x1={page.centre.x - 7} y1={page.centre.y} x2={page.centre.x + 7} y2={page.centre.y} />
    <line x1={page.centre.x} y1={page.centre.y - 7} x2={page.centre.x} y2={page.centre.y + 7} />
  </g>
  {#each members as m (m.address)}
    <g class="world" class:sel={selection === m.address} role="button" tabindex="0" aria-label={`${m.label}, ${km(m.radius_m)} in radius`} aria-pressed={selection === m.address} data-address={m.address} data-true-r={Math.round(m.r * 100) / 100} onclick={() => onselect(m.address)} onkeydown={(e) => key(e, m.address)}>
      <circle cx={m.x} cy={m.y} r={Math.max(m.r, 6)} class="hit" />
      <circle cx={m.x} cy={m.y} r={m.r} class="disc" />
      <text x={m.x} y={m.y + m.r + 16} text-anchor="middle">{m.label}</text>
    </g>
  {/each}
</svg>
<div class="frame" role="group" aria-label="Chart frame" data-chart-overlay>
  <button type="button" onclick={onback}>‹ Moons of {page.primary.label}</button>
  <span>{words}</span>
</div>
<div class="legend" data-chart-overlay><span data-scale-note>True scale: sizes and distances in proportion, {km(1 / page.k)} a pixel</span></div>

<style>
  svg {
    display: block;
  }
  .centre line {
    stroke: var(--sse-accent, currentColor);
    stroke-width: 1.5;
  }
  .disc {
    fill: var(--sse-ink);
    stroke: none;
  }
  .hit {
    fill: transparent;
    stroke: none;
  }
  .world {
    cursor: pointer;
  }
  .world.sel .disc {
    fill: var(--sse-accent, var(--sse-ink));
  }
  .world:focus-visible {
    outline: none;
  }
  .world:focus-visible .disc {
    stroke: var(--sse-accent, currentColor);
    stroke-width: 2;
  }
  text {
    font-family: var(--sse-font-display);
    font-style: italic;
    font-size: 14px;
    fill: var(--sse-ink);
  }
  .frame {
    position: absolute;
    left: 92px;
    right: 16px;
    top: calc(var(--viewbar-h, 68px) + 16px);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .frame button {
    min-height: 36px;
    padding: 0 12px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 13px;
    cursor: pointer;
  }
  /* Wraps short of the side card, which sits over the stage's right edge. */
  .frame span {
    max-width: 34rem;
  }
  .legend {
    position: absolute;
    left: 24px;
    bottom: 16px;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
</style>
