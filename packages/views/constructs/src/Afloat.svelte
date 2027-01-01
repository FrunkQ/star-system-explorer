<!--
  How deep something floats (BM4; Alex, 26 Dec 2026: "same as orbit in many ways, just deeper", "option for aerostat to
  hold higher in dense atmo"): the level by its pressure, evenly by tenfold steps, and how far from the equator. What the
  air is like there is the kernel's (`base_sums` with `aloft_bar`), said beside it as the handle moves.
-->
<script lang="ts">
  import { say, sayNumber, type AloftAir } from "../../../ui-contract/src/index.ts";

  let { air, bar = $bindable(), lat = $bindable(), docks_t = $bindable(), suits = true }: {
    /** The air at the level asked for; null until the kernel has said. */
    air: AloftAir | null;
    /** The level asked for, bar; 0 asks for the one as warm as its people like it. */
    bar: number;
    lat: number;
    /** What ships docked to it may weigh, t: absent where nothing is to dock. */
    docks_t?: number;
    /** Offer the level that suits people living there. */
    suits?: boolean;
  } = $props();

  const STEPS = 1000;
  const span = $derived(air ? Math.log(air.most_bar / air.least_bar) : 1);
  const at = $derived(air ? Math.round((STEPS * Math.log(air.p_bar / air.least_bar)) / span) : 0);
  // The kernel's words for a level nobody can see to the last digit: two or three figures are plenty.
  const heat = $derived(air ? say(air.t_k, "temperature", { class: "planet" }, { reading: "celsius" }).text : "");
</script>

{#if air}
  <div class="row" data-afloat-level={air.p_bar}>
    <label>Depth
      <input type="range" min="0" max={STEPS} step="1" value={at} aria-valuetext="{sayNumber(air.p_bar, 2)} bar" oninput={(e) => (bar = air!.least_bar * Math.exp((Number(e.currentTarget.value) / STEPS) * span))} data-afloat-depth />
    </label>
    <label>Latitude <input type="number" min="-89" max="89" step="1" bind:value={lat} data-afloat-lat /></label>
    {#if docks_t !== undefined}<label>Holds up docked ships of <input type="number" min="0" step="50" bind:value={docks_t} data-afloat-docks /> t</label>{/if}
    {#if suits && bar > 0}<button type="button" onclick={() => (bar = 0)} title="The level as warm as its people keep it inside" data-afloat-suits>Where it suits its people</button>{/if}
    <span data-afloat-says>{sayNumber(air.p_bar, 2)} bar, {heat}, {say(Math.abs(air.z_m), "length", { class: "planet", what: "height" }).text} {air.z_m < 0 ? "below the 1 bar level" : "up"}</span>
  </div>
{/if}

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  input[type="range"] {
    width: min(240px, 60vw);
    vertical-align: middle;
  }
  input[type="number"] {
    width: 4.5em;
  }
  span {
    color: var(--sse-ink-muted);
  }
  button {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 4px;
    color: var(--sse-ink-muted);
    padding: 3px 9px;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--sse-ink-muted);
  }
</style>
