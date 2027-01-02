<!-- The true shape of a small body's path (R4, Alex 1 Jan 2027: "all those looked near circular"): the readable chart
     squeezes distances, and that rounds off even the longest. Here one scale serves both ways, with the star where it
     is and the worlds' orbits that lie inside. -->
<script lang="ts">
  import type { SceneSubject } from "../../../ui-contract/src/index.ts";

  let { subject, others }: { subject: SceneSubject; others: readonly SceneSubject[] } = $props();
  const number = (s: SceneSubject, field: string) => Number(s.facts.find((f) => f.field === field)?.value ?? NaN);
  const e = $derived(number(subject, "eccentricity"));
  const size = $derived(subject.orbit?.a_au ?? NaN);
  // In units of half the path's length, its middle at the centre and its star at one focus.
  const half = $derived(Math.sqrt(Math.max(0, 1 - e * e)));
  const tall = $derived(Math.max(half, 0.2) + 0.06);
  const worlds = $derived(others.filter((s) => s.kind === "planet" && !s.small && s.parent === subject.parent && s.orbit && s.orbit.a_au < size * (1 + e)).map((s) => ({ id: s.address, name: s.label, r: s.orbit!.a_au / size })));
</script>

{#if e >= 0.25 && e < 1 && size > 0}
  <figure data-path-shape={e}>
    <svg viewBox="-1.06 {-tall} 2.12 {2 * tall}" role="img" aria-label="The true shape of its path, long and narrow, with its star near one end">
      {#each worlds as w (w.id)}<circle class="world" cx={-e} cy="0" r={w.r}><title>{w.name}</title></circle>{/each}
      <ellipse class="path" cx="0" cy="0" rx="1" ry={half} />
      <circle class="star" cx={-e} cy="0" r="0.025" />
    </svg>
    <figcaption>Its path at its true shape{worlds.length ? ", with the orbits of the worlds it crosses or comes inside" : ""}. A chart on the Readable scale squeezes distances, so there it looks rounder.</figcaption>
  </figure>
{/if}

<style>
  figure { margin: 4px 0 12px; }
  svg { display: block; width: 100%; max-height: 180px; overflow: hidden; }
  circle, ellipse { fill: none; vector-effect: non-scaling-stroke; stroke-width: var(--sse-line, 1px); }
  .world { stroke: var(--sse-rule); }
  .path { stroke: var(--sse-accent-ink); stroke-width: 1.5px; }
  .star { fill: var(--sse-ink); }
  figcaption { margin-top: 4px; font-size: 13px; color: var(--sse-ink-muted); }
</style>
