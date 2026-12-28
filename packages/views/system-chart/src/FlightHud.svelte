<!--
  The Flight HUD's Flight element (TV6, ship flight design section 9.1): the followed ship's figures, read by the
  kernel's `flight_figures` at the date shown from the same log the chart draws it from. Δv in the tanks against what
  the plan still needs; the next burn, when and how long; speed and range to the target; braking distance at full
  thrust against that range, the one figure that says "we are committed"; g now and the most ahead. With the HUD's
  "Why?" ticked, each figure says the block that worked it out and what it was given. A HUD layer, not a card: it says
  nothing the ship's card does not lead to, and goes with the HUD.
-->
<script lang="ts">
  import { clockWords, figureBar, figureValue, hudFigures, whyWords, type FlightFiguresRead } from "../../../ui-contract/src/index.ts";

  let { figures, name, why = false, doing }: { figures: FlightFiguresRead; name: string; why?: boolean; /** What a held craft is doing, its carrier called by its name: the kernel says its address. */ doing?: string } = $props();
  const rows = $derived(hudFigures(figures));
</script>

<section class="hud" aria-label="Flight figures for {name}" data-flight-hud={figures.construct} data-at-s={figures.at_s}>
  <h3><span class="k">Flight computer</span> <span class="who">{name}</span></h3>
  <p class="doing">{doing ?? figures.words}</p>
  <dl>
    {#each rows as f (f.id)}
      {@const bar = figureBar(f)}
      <div class="row" data-figure={f.id} data-value={f.value} class:over={bar?.over} title={f.words}>
        <dt>{f.label}</dt>
        <dd>{figureValue(f)}{#if f.id === "next_burn" && f.length_s}<span class="sub">, lasts {clockWords(f.length_s)}</span>{/if}</dd>
        {#if bar}<div class="bar" aria-hidden="true"><span style:transform="scaleX({bar.share})"></span></div>{/if}
        {#if why}<p class="why" data-why={f.id}>{whyWords(f)}{#if f.why.block}<span class="block"> ({f.why.block})</span>{/if}</p>{/if}
      </div>
    {/each}
  </dl>
  {#each figures.notes as n (n)}<p class="note">{n}</p>{/each}
</section>

<style>
  .hud {
    position: absolute;
    /* Bottom left of the chart, clear of the card on the right and the view controls' folds above. */
    left: var(--sse-space-3, 12px);
    bottom: 52px;
    width: min(320px, calc(100% - 24px));
    max-height: 55%;
    overflow: auto;
    padding: var(--sse-space-2, 8px) var(--sse-space-3, 12px);
    background: color-mix(in srgb, var(--sse-ground) 88%, transparent);
    border: 1px solid var(--sse-line, currentColor);
    border-radius: var(--sse-radius, 6px);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 13px;
    z-index: 1;
    animation: in 180ms ease-out;
  }
  @keyframes in {
    from {
      opacity: 0;
      transform: translateY(2px);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .hud {
      animation: none;
    }
  }
  h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
  }
  .k {
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .doing {
    margin: 2px 0 6px;
    color: var(--sse-ink-muted);
  }
  dl {
    margin: 0;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0 8px;
    padding: 3px 0;
  }
  dt {
    color: var(--sse-ink-muted);
  }
  dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .sub {
    color: var(--sse-ink-muted);
  }
  .bar {
    grid-column: 1 / -1;
    height: 4px;
    margin-top: 3px;
    background: color-mix(in srgb, var(--sse-ink) 12%, transparent);
    border-radius: 2px;
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--sse-accent);
    transform-origin: left;
    transition: transform 200ms ease-out;
  }
  .over dd,
  .over dt {
    color: var(--sse-warn, var(--sse-accent-ink));
  }
  .over .bar span {
    background: var(--sse-warn, var(--sse-accent-ink));
  }
  .why {
    grid-column: 1 / -1;
    margin: 2px 0 0;
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .block {
    font-family: var(--sse-font-mono, monospace);
  }
  .note {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
</style>
