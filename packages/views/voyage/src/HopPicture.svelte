<!--
  One trip of a hop seen from the side (HP3): the path to one scale both ways, thick where the engines burn and dotted
  where it coasts, with the moments they stop and start. A pointer over it reads that moment. Presentation only.
-->
<script lang="ts">
  import { hopBurnWords, hopDrawing, hopMomentWords, type HopPlan } from "../../../ui-contract/src/index.ts";

  let { hop, title, flip = false }: { hop: NonNullable<HopPlan["hop"]>; title: string; /** The trip back: drawn from right to left. */ flip?: boolean } = $props();
  const TALL = 190;
  let wide = $state(0);
  const pic = $derived(wide > 0 ? hopDrawing(hop, wide, TALL, flip) : null);
  let at = $state<number | null>(null);
  const spot = $derived(at !== null && pic ? pic.points[at] : null);
  const words = $derived(spot ? hopMomentWords(spot.at, hop.telemetry[0]!.height_m) : hopBurnWords(hop));
  function point(e: PointerEvent & { currentTarget: SVGSVGElement }) {
    if (!pic) return;
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    pic.points.forEach((p, i) => Math.abs(p.x - x) < Math.abs(pic.points[best]!.x - x) && (best = i));
    at = best;
  }
</script>

<figure data-hop-picture={flip ? "back" : "there"} bind:clientWidth={wide}>
  <figcaption>{title}</figcaption>
  {#if pic}
    <svg width={pic.width} height={pic.height} viewBox="0 0 {pic.width} {pic.height}" role="img" aria-label="{title}, seen from the side. {hopBurnWords(hop)}" onpointermove={point} onpointerdown={point} onpointerleave={() => (at = null)}>
      <line class="ground" {...pic.ground} />
      {#each pic.spans as s, i (i)}<path class={s.burning ? "burn" : "coast"} d={s.d} data-span={s.burning ? "burn" : "coast"} />{/each}
      {#each pic.marks as m, i (i)}
        <circle class="mark" cx={m.x} cy={m.y} r="4" />
        <text x={m.lx} y={m.ly} text-anchor={m.anchor}>{m.label}</text>
      {/each}
      {#if spot}<circle class="spot" cx={spot.x} cy={spot.y} r="5" />{/if}
    </svg>
  {/if}
  <p data-hop-burns>{words}</p>
</figure>

<style>
  figure {
    margin: 0;
    min-width: 0;
  }
  figcaption {
    font-weight: 600;
  }
  svg {
    display: block;
    touch-action: pan-y;
  }
  .ground {
    stroke: var(--sse-ink-muted);
    stroke-width: 1;
  }
  .burn,
  .coast {
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .burn {
    stroke: var(--sse-accent);
    stroke-width: 4;
  }
  .coast {
    stroke: var(--sse-ink);
    stroke-width: 1.5;
    stroke-dasharray: 2 5;
  }
  .mark {
    fill: var(--sse-accent);
    stroke: var(--sse-ground);
    stroke-width: 1.5;
  }
  .spot {
    fill: var(--sse-ground);
    stroke: var(--sse-ink);
    stroke-width: 2;
  }
  text {
    fill: var(--sse-ink);
    font-size: 12px;
  }
  p {
    margin: 4px 0 0;
    min-height: 2.6em;
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
</style>
