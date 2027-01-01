<!--
  How much fuel to load for a launch or a landing (FU1): what is burned and what is left over at each load, the loads
  that don't get there shaded, and the one to take marked. The kernel flies every load, a few at a time, so the lines
  grow as they come. A pointer over it reads one load; the table under it holds them all. Presentation only.
-->
<script lang="ts">
  import { flyLoads, fuelDrawing, fuelSays, loadSays, namedLoads, tonnesWords, type FuelLoads, type FuelLoadsAsk, type FuelReader, type FuelTrip } from "../../ui-contract/src/index.ts";

  let { reader, trip, ask = {}, aboard_kg, note, onload }: {
    reader: FuelReader;
    trip: FuelTrip;
    ask?: FuelLoadsAsk;
    /** What it has aboard now. */
    aboard_kg?: number;
    /** What the answer rests on, where the place or the craft is not one somebody chose. */
    note?: string;
    onload?: (l: FuelLoads | null) => void;
  } = $props();

  const TALL = 220;
  const SETTLE_MS = 350;
  let loads = $state.raw<FuelLoads | null>(null);
  let failed = $state<string | null>(null);
  let wide = $state(0);
  let over = $state<number | null>(null);
  // Asked again only when a figure changed: the page makes the trip afresh at every tick.
  const key = $derived(JSON.stringify([trip, ask]));
  $effect(() => {
    const [what, how] = JSON.parse(key) as [FuelTrip, FuelLoadsAsk];
    let live = true;
    loads = null;
    failed = null;
    over = null;
    const timer = setTimeout(async () => {
      const r = await flyLoads(reader, what, how, () => live, (l) => (loads = l));
      if (!live || !r) return;
      if (r.ok) onload?.(r.loads);
      else failed = r.message;
    }, SETTLE_MS);
    return () => ((live = false), clearTimeout(timer));
  });
  const pic = $derived(loads && wide > 0 ? fuelDrawing(loads, wide, TALL, aboard_kg) : null);
  const spot = $derived(pic && over !== null ? (pic.points[over] ?? null) : null);
  const says = $derived(loads?.done ? fuelSays(loads, aboard_kg) : []);
  const chosen = $derived(loads ? namedLoads(loads) : null);
  function point(e: PointerEvent & { currentTarget: SVGSVGElement }) {
    if (!pic) return;
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    over = pic.points.reduce((b, p, i) => (Math.abs(p.x - x) < Math.abs(pic.points[b]!.x - x) ? i : b), 0);
  }
  function keys(e: KeyboardEvent) {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by || !pic) return;
    e.preventDefault();
    over = Math.max(0, Math.min(pic.points.length - 1, (over ?? (by > 0 ? -1 : pic.points.length)) + by));
  }
</script>

<section class="fuel-loads" data-fuel-loads={loads?.done ? "done" : failed ? "failed" : "flying"} data-fuel-way={trip.way} data-fuel-fill={chosen?.fill ? Math.round(chosen.fill.load_kg) : undefined} data-fuel-least={chosen?.least ? Math.round(chosen.least.load_kg) : undefined} aria-label="How much fuel to load">
  {#if failed}<p class="warn" role="status">{failed}</p>{/if}
  {#if says.length}<p class="says" role="status" data-fuel-says><b>{says[0]}</b> {says.slice(1).join(" ")}</p>
  {:else if !failed}<p class="quiet" role="status">Flying it at different fuel loads… {loads ? `${loads.flown.length} flown` : ""}</p>{/if}
  {#if !loads?.burns_nothing && !(loads?.done && !chosen?.least)}
    <div class="wide" bind:clientWidth={wide}>
      {#if pic && loads}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <svg width={pic.width} height={pic.height} viewBox="0 0 {pic.width} {pic.height}" role="img" tabindex="0" aria-label="Fuel burned and fuel left over, in tonnes, against fuel loaded. {says.join(" ")}" onpointermove={point} onpointerdown={point} onpointerleave={() => (over = null)} onkeydown={keys}>
          {#each pic.fails as s, i (i)}
            <rect class="fails" x={s.x} y={pic.plot.top} width={s.width} height={pic.plot.bottom - pic.plot.top} />
            {#if s.label}<text class="dim" x={s.x + s.width / 2} y={(pic.plot.top + pic.plot.bottom) / 2} text-anchor="middle">{s.label}</text>{/if}
          {/each}
          {#each pic.ys as y (y.label)}<line class="grid" x1={pic.plot.left} x2={pic.plot.right} y1={y.at} y2={y.at} /><text class="dim" x={pic.plot.left - 6} y={y.at + 4} text-anchor="end">{y.label}</text>{/each}
          <line class="axis" x1={pic.plot.left} x2={pic.plot.right} y1={pic.plot.bottom} y2={pic.plot.bottom} />
          {#each pic.xs as x (x.label)}<text class="dim" x={x.at} y={pic.plot.bottom + 15} text-anchor="middle">{x.label}</text>{/each}
          <text class="dim" x={(pic.plot.left + pic.plot.right) / 2} y={pic.height - 4} text-anchor="middle">Fuel loaded, tonnes</text>
          {#each pic.burned as d, i (i)}<path class="burned" {d} />{/each}
          {#each pic.left as d, i (i)}<path class="left" {d} />{/each}
          {#each pic.names as n (n.line)}<text x={n.x} y={n.y}>{n.text}</text>{/each}
          {#each pic.marks as m, i (m.id)}
            <line class="mark {m.id}" x1={m.x} x2={m.x} y1={pic.plot.top - 4} y2={pic.plot.bottom} data-fuel-mark={m.id} />
            <text class={m.id} x={m.x + (m.x > pic.width - 110 ? -5 : 5)} y={i ? pic.plot.top + 10 : pic.plot.top - 8} text-anchor={m.x > pic.width - 110 ? "end" : "start"}>{m.label}</text>
          {/each}
          {#if spot}
            <line class="cross" x1={spot.x} x2={spot.x} y1={pic.plot.top} y2={pic.plot.bottom} />
            {#if spot.burned_y !== null}<circle class="burned" cx={spot.x} cy={spot.burned_y} r="4.5" />{/if}
            {#if spot.left_y !== null}<circle class="left" cx={spot.x} cy={spot.left_y} r="4.5" />{/if}
          {/if}
        </svg>
      {/if}
    </div>
    <p class="quiet read" data-fuel-read>{spot && loads ? loadSays(loads, spot.f) : note ?? ""}</p>
    {#if loads?.done}
      <details>
        <summary>Every load flown</summary>
        <table>
          <thead><tr><th>Loaded</th><th>Burned</th><th>Left over</th><th>Ends</th></tr></thead>
          <tbody>{#each loads.flown as f (f.load_kg)}<tr><td>{tonnesWords(f.load_kg / 1000)}</td><td>{tonnesWords(f.used_kg / 1000)}</td><td>{f.ok ? tonnesWords(f.left_kg / 1000) : ""}</td><td>{f.ends.replace(/-/g, " ")}{f.push !== undefined ? `, engines held to ${Math.round(f.push * 100)}%` : ""}</td></tr>{/each}</tbody>
        </table>
      </details>
    {/if}
  {/if}
</section>

<style>
  .fuel-loads {
    min-width: 0;
    max-width: 640px;
    font-size: 13px;
  }
  p {
    margin: 4px 0;
  }
  .quiet {
    color: var(--sse-ink-muted);
  }
  .read {
    min-height: 1.4em;
  }
  .warn {
    color: var(--sse-alert);
  }
  svg {
    display: block;
    touch-action: pan-y;
  }
  text {
    fill: var(--sse-ink);
    font-size: 12px;
  }
  text.dim {
    fill: var(--sse-ink-muted);
  }
  .grid {
    stroke: var(--sse-rule);
    stroke-width: 1;
  }
  .axis {
    stroke: var(--sse-ink-muted);
  }
  .fails {
    fill: var(--sse-rule);
    opacity: 0.45;
  }
  path {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  path.burned {
    stroke: var(--sse-ink-muted);
    stroke-dasharray: 5 4;
  }
  path.left {
    stroke: var(--sse-ink);
  }
  .mark.fill {
    stroke: var(--sse-accent);
    stroke-width: 2;
  }
  .mark.aboard {
    stroke: var(--sse-ink);
    stroke-width: 1;
    stroke-dasharray: 2 3;
  }
  .cross {
    stroke: var(--sse-ink-muted);
    stroke-width: 1;
  }
  circle {
    stroke: var(--sse-ground);
    stroke-width: 2;
  }
  circle.burned {
    fill: var(--sse-ink-muted);
  }
  circle.left {
    fill: var(--sse-ink);
  }
  table {
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 2px 12px 2px 0;
    text-align: left;
    font-weight: 400;
  }
  th {
    color: var(--sse-ink-muted);
  }
  summary {
    cursor: pointer;
    color: var(--sse-ink-muted);
  }
</style>
