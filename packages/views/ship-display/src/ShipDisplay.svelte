<!--
  The ship's display on a screen of its own (RG2), left on for a whole voyage: between worlds, round one, or between the
  stars, whichever the party's ship is doing at the campaign's date. A landing or a takeoff is the Landing screen's, which
  shows it as the ship's own screen.
-->
<script lang="ts">
  import { crtGlass, FilterChain, oldScreens, reducedMotion } from "../../../chart-grammar/src/index.ts";
  import { filterLayers } from "../../../skins/player/src/filters.ts";
  import { pictureNow, type PlayerContext } from "../../../ui-contract/src/index.ts";
  import CruiseDisplay from "./CruiseDisplay.svelte";
  import DeepDisplay from "./DeepDisplay.svelte";
  import ShipFrame from "./ShipFrame.svelte";
  import type { DisplayFrame } from "./frame.ts";

  let { ctx }: { ctx: PlayerContext } = $props();
  let [w, h] = $state([0, 0]);
  const still = reducedMotion();
  let seconds = $state(0);
  // The flash only: twice a second is enough, and a screen left on all evening costs next to nothing.
  $effect(() => {
    if (still) return;
    const id = setInterval(() => (seconds = pictureNow() / 1000), 400);
    return () => clearInterval(id);
  });
  const on = $derived(ctx.flight?.() ?? null);
  const glass = $derived(crtGlass.strength);
  // Its faults by the campaign's CRT level, the usual ones at the middle; a vector screen has no raster.
  const feed = $derived.by(() => {
    const s = (usual: number) => Math.min(1, usual * 2 * oldScreens.now.level);
    const raster = oldScreens.vector ? [] : ([{ kind: "scanlines", strength: s(0.6), spacing: Math.max(3, Math.round(h / 360)) }] as const);
    return filterLayers([...raster, { kind: "vignette", strength: s(oldScreens.vector ? 0.35 : 0.7) }], { reducedMotion: still });
  });
  const waiting: DisplayFrame = $derived({ phase: "drift", craft: on?.craft ?? "Ship's display", doing: on ? on.read.words || "Standing by" : "Waiting for the party's ship", clock: "", about: "", left: null, right: null, bars: [], next: null, alarms: [], notes: [] });
  $effect(() => ctx.frame?.({ words: on ? on.craft : "Ship's display" }));
</script>

<div class="tube" bind:clientWidth={w} bind:clientHeight={h} style:background={oldScreens.inks.ground} data-ship-screen={on ? (on.read.star ? "stars" : on.read.voyage ? "cruise" : on.read.round ? "orbit" : "still") : "waiting"} data-bound={on?.read.target?.name}>
  {#if w > 0 && h > 0}
    {#if on?.read.star}
      <DeepDisplay read={on.read} craft={on.craft} {w} {h} {glass} {seconds} {still} />
    {:else if on && (on.read.figures.length || on.read.round)}
      <CruiseDisplay read={on.read} track={on.track} craft={on.craft} worlds={on.worlds} star={on.star} {w} {h} {glass} {seconds} {still} />
    {:else}
      <ShipFrame frame={waiting} {w} {h} {glass} {seconds} {still} />
    {/if}
    <div class="feed"><FilterChain layers={feed} within /></div>
  {/if}
</div>

<style>
  .tube {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  .feed {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
</style>
