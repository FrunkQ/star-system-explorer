<!--
  Black space with the sky's stars behind a world's globe (Alex, 2 Dec: black space instead of cream paper on the Body
  screen, the side globe and postcards). The stars are the one sky store's, lit as True's are, and turn with the globe
  (renderer space-behind.ts). The sky is read only once the globe has drawn (`ready`), so it never holds up the world's
  own picture; a place already kept shows at once. The band and galaxies come in behind the stars when their read
  lands; the world's own axes tilt and turn its sky. Presentation only: nothing here is pressed.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { paintSpaceBehind } from "../../../renderer/src/index.ts";
  import { skyStore, type KeptSky, type ViewContext } from "../../../ui-contract/src/index.ts";

  let {
    ctx,
    system,
    lon,
    lat,
    size,
    ready = true,
    long = true,
    axes = null,
  }: {
    ctx: ViewContext;
    system: string | null;
    lon: number;
    lat: number;
    size: number;
    ready?: boolean;
    /** False: as the eye sees beside a sunlit world, the stars fade as they really do. */
    long?: boolean;
    /** The world's longitude 0 and north pole in the system's frame (scene `orbit.axes`): its sky tilts and turns with it. */
    axes?: readonly [readonly [number, number, number], readonly [number, number, number]] | null;
  } = $props();

  let canvas = $state<HTMLCanvasElement | null>(null);
  let sky = $state<KeptSky | null>(null);
  $effect(() => {
    const sys = system;
    const go = ready;
    return untrack(() => {
      const kept = sys ? skyStore.peek(ctx.session, sys) : undefined;
      if (kept?.observer === sys && kept.galaxies) return void (sky = kept);
      if (kept?.observer === sys) sky = kept;
      else sky = null;
      if (!sys || !go) return;
      // Brightest stars first, then the glow and galaxies for the band behind them (the same dome as True's).
      return skyStore.read(ctx.session, sys, (k) => void (system === sys && (sky = k)), { dome: true });
    });
  });
  // The picture's pixels: the drawn size times the screen's density, capped so a large globe stays cheap.
  const px = $derived(Math.max(1, Math.min(1400, Math.round(size * (typeof devicePixelRatio === "number" ? devicePixelRatio : 1)))));
  // Redraw on a turn of a fifth of a degree or more, a new sky or a new size.
  const turn = $derived(`${Math.round(lon * 5)}|${Math.round(lat * 5)}`);
  $effect(() => {
    const c = canvas;
    const s = sky;
    void turn;
    const n = px;
    const lg = long;
    const ax = axes;
    if (!c) return;
    untrack(() => {
      if (c.width !== n) c.width = c.height = n;
      const g = c.getContext("2d");
      if (!g) return;
      const img = g.createImageData(n, n);
      paintSpaceBehind(img, s, lon, lat, { long: lg, axes: ax });
      g.putImageData(img, 0, 0);
    });
  });
</script>

<canvas class="space" bind:this={canvas} aria-hidden="true" data-space-behind={sky ? "stars" : "black"} style:width="{size}px" style:height="{size}px"></canvas>

<style>
  .space {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
  }
</style>
