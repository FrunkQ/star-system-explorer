<!--
  A craft held over a world on her engines with a line let down into its air (HL1): how she flies, what the line bears
  and what shakes them, every figure the kernel's (`hang_line`), and the three places to watch from.
-->
<script lang="ts">
  import { say, sayNumber, type LineHangs } from "../../../ui-contract/src/index.ts";
  import type { HeldSeat } from "./held-view.ts";

  let { name, hangs, why, seat, sit, ride, riding, along, lies, decks }: { name: string; hangs: LineHangs | null; why: string | null; seat: HeldSeat; sit: (to: HeldSeat) => void; /** Go down the line, fast. */ ride: () => void; riding: boolean; /** How much of the line is behind the eye on a ride, 0 to 1. */ along: number | null; /** The line as it lies now, m from her. */ lies: [number, number, number][] | null; /** The layers it hangs through, m over her. */ decks: { name: string; from_m: number; to_m: number }[] } = $props();
  const length = (m: number) => say(m, "length", { class: "planet", what: "height" }).text;
  const share = (x: number) => `${sayNumber(100 * x, 2)}%`;
  const SEATS: [HeldSeat, string][] = [
    ["beside", "Beside her"],
    ["aboard", "On her hull"],
    ["end", "At the line's end"],
  ];
  // The chart: the whole line from the side, across and down to one scale.
  const chart = $derived.by(() => {
    if (!hangs) return null;
    const [back, down] = [hangs.ship.ahead_m, hangs.ship.above_end_m];
    const [w, h] = [Math.max(back, 0.5 * down) * 1.16, down * 1.22];
    return { left: -Math.max(back, 0.5 * down) * 1.08, top: -0.08 * down, w, h };
  });
  const line = $derived(lies ?? hangs?.line.shape_m ?? []);
  const eye = $derived(along === null || !line.length ? null : line[Math.round(along * (line.length - 1))]!);
</script>

<div class="held" data-held>
  <span class="seats" role="group" aria-label="Watch from">
    {#each SEATS as [id, label] (id)}<button type="button" aria-pressed={seat === id} onclick={() => sit(id)} data-held-seat={id}>{label}</button>{/each}
    <button type="button" aria-pressed={riding} disabled={!hangs || !!why} onclick={ride} data-held-ride>Ride down the line</button>
  </span>
  {#if why}
    <p data-held-why>{name} cannot be held there: {why}.</p>
  {:else if !hangs}
    <p>Working out how {name} flies there…</p>
  {:else}
    {#if chart}
      <svg viewBox="{chart.left} {chart.top} {chart.w} {chart.h}" role="img" aria-label="The whole line from the side as it lies now, across and down to one scale" data-held-chart>
        {#each decks as d, i (i)}
          <rect x={chart.left} width={chart.w} y={-d.from_m} height={d.from_m - d.to_m} class="deck" />
          <text x={chart.left + 0.01 * chart.w} y={Math.min(-d.from_m, chart.top + 0.97 * chart.h) + 0.05 * chart.h} font-size={0.05 * chart.h}>{d.name}</text>
        {/each}
        <polyline points={line.map((p) => `${p[0]},${-p[2]}`).join(" ")} />
        <circle cx={line[0]?.[0] ?? 0} cy={-(line[0]?.[2] ?? 0)} r={0.018 * chart.h} />
        {#if eye}<circle cx={eye[0]} cy={-eye[2]} r={0.028 * chart.h} class="eye" data-held-eye />{/if}
      </svg>
    {/if}
    <dl>
      <div><dt>Flying</dt><dd>{sayNumber(hangs.ship.speed_m_s, 3)} m/s, leaning {sayNumber(hangs.ship.lean_deg, 2)}°</dd></div>
      <div><dt>Over the line's end</dt><dd>{length(hangs.ship.above_end_m)}</dd></div>
      <div><dt>Line's pull</dt><dd title={hangs.run ? `${sayNumber(hangs.run.pull_least_n / 1000, 2)} to ${sayNumber(hangs.run.pull_most_n / 1000, 2)} kN as it is shaken` : ""}>{sayNumber(hangs.line.pull_n / 1000, 2)} kN, breaks at {sayNumber(hangs.line.parts_at_n / 1000, 2)} kN</dd></div>
      <div><dt>Felt aboard</dt><dd>{sayNumber(hangs.ship.felt_g, 3)} g{hangs.run ? `, jolts up to ${sayNumber(hangs.run.jolt_most_g, 2)} g` : ""}</dd></div>
      <div><dt>Hull</dt><dd>{share(hangs.ship.hull_load)} of its limit{hangs.run ? `, give or take ${share(hangs.ship.hull_jolt)}` : ""}</dd></div>
      <div><dt>Gusts</dt><dd title={hangs.air.living.length ? `Air warmed by the light its ${hangs.air.living.map((l) => l.name).join(" and ")} takes in, rising` : hangs.air.gust_m_s > 0 ? "Air warmed from inside the world, rising" : ""}>{sayNumber(hangs.air.gust_m_s, 2)} m/s</dd></div>
    </dl>
  {/if}
</div>

<style>
  .held {
    display: grid;
    gap: var(--sse-space-2, 8px);
  }
  .seats {
    display: flex;
    gap: var(--sse-space-2, 8px);
  }
  svg {
    width: 100%;
    max-height: 200px;
    background: var(--sse-ground);
  }
  svg polyline {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
  svg circle,
  svg text {
    fill: var(--sse-ink);
  }
  svg .eye {
    fill: var(--sse-accent);
  }
  svg .deck {
    fill: var(--sse-ink);
    opacity: 0.12;
  }
  .seats button[aria-pressed="true"] {
    font-weight: 600;
    text-decoration: underline;
  }
  dl {
    display: flex;
    flex-wrap: wrap;
    gap: 4px var(--sse-space-3, 12px);
    margin: 0;
  }
  dl div {
    display: flex;
    gap: 6px;
  }
  dt {
    opacity: 0.7;
  }
  dd,
  p {
    margin: 0;
  }
</style>
