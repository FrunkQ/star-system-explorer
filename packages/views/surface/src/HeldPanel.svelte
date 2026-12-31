<!--
  A craft held over a world on her engines with a line let down into its air (HL1): how she flies, what the line bears
  and what shakes them, every figure the kernel's (`hang_line`), and the three places to watch from.
-->
<script lang="ts">
  import { say, sayNumber, type LineHangs } from "../../../ui-contract/src/index.ts";
  import type { HeldSeat } from "./held-view.ts";

  let { name, hangs, why, seat, sit }: { name: string; hangs: LineHangs | null; why: string | null; seat: HeldSeat; sit: (to: HeldSeat) => void } = $props();
  const length = (m: number) => say(m, "length", { class: "planet", what: "height" }).text;
  const share = (x: number) => `${sayNumber(100 * x, 2)}%`;
  const SEATS: [HeldSeat, string][] = [
    ["beside", "Beside her"],
    ["aboard", "On her hull"],
    ["end", "At the line's end"],
  ];
</script>

<div class="held" data-held>
  <span class="seats" role="group" aria-label="Watch from">
    {#each SEATS as [id, label] (id)}<button type="button" aria-pressed={seat === id} onclick={() => sit(id)} data-held-seat={id}>{label}</button>{/each}
  </span>
  {#if why}
    <p data-held-why>{name} cannot be held there: {why}.</p>
  {:else if !hangs}
    <p>Working out how {name} flies there…</p>
  {:else}
    <dl>
      <div><dt>Flying</dt><dd>{sayNumber(hangs.ship.speed_m_s, 3)} m/s, leaning {sayNumber(hangs.ship.lean_deg, 2)}°</dd></div>
      <div><dt>Over the line's end</dt><dd>{length(hangs.ship.above_end_m)}</dd></div>
      <div><dt>Line's pull</dt><dd title={hangs.run ? `${sayNumber(hangs.run.pull_least_n / 1000, 2)} to ${sayNumber(hangs.run.pull_most_n / 1000, 2)} kN as it is shaken` : ""}>{sayNumber(hangs.line.pull_n / 1000, 2)} kN, {share(hangs.line.share)} of what parts it</dd></div>
      <div><dt>Felt aboard</dt><dd>{sayNumber(hangs.ship.felt_g, 3)} g{hangs.run ? `, jolts up to ${sayNumber(hangs.run.jolt_most_g, 2)} g` : ""}</dd></div>
      <div><dt>Hull</dt><dd>{share(hangs.ship.hull_load)} of its limit{hangs.run ? `, give or take ${share(hangs.ship.hull_jolt)}` : ""}</dd></div>
      <div><dt>Gusts</dt><dd title={hangs.air.living.length ? `Air warmed by the light its ${hangs.air.living.map((l) => l.name).join(" and ")} takes in, rising` : ""}>{sayNumber(hangs.air.gust_m_s, 2)} m/s</dd></div>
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
