<!--
  Black space with the sky's stars behind a world's globe (Alex, 2 Dec: black space instead of cream paper on the Body
  screen, the side globe and postcards). The stars are the one sky store's, lit as True's are, and turn with the globe
  (renderer space-behind.ts). The sky is read only once the globe has drawn (`ready`), so it never holds up the world's
  own picture; a place already kept shows at once. Presentation only: nothing here is pressed.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { paintSpaceBehind } from "../../../renderer/src/index.ts";
  import { skyStore, type KeptSky, type ViewContext } from "../../../ui-contract/src/index.ts";

  let { ctx, system, lon, lat, size, ready = true, long = true }: { ctx: ViewContext; system: string | null; lon: number; lat: number; size: number; ready?: boolean; /** False: as the eye sees beside a sunlit world, the stars fade as they really do. */ long?: boolean } = $props();

  let canvas = $state<HTMLCanvasElement | null>(null);
  let sky = $state<KeptSky | null>(null);
  $effect(() => {
    const sys = system;
    const go = ready;
    untrack(() => {
      const kept = sys ? skyStore.peek(ctx.session, sys) : undefined;
      if (kept?.observer === sys) return void (sky = kept);
      sky = null;
      if (!sys || !go) return;
      void skyStore.until(ctx.session, sys).then(
        (s) => void (system === sys && (sky = s)),
        () => undefined,
      );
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
    if (!c) return;
    untrack(() => {
      if (c.width !== n) c.width = c.height = n;
      const g = c.getContext("2d");
      if (!g) return;
      const img = g.createImageData(n, n);
      paintSpaceBehind(img, s, lon, lat, { long: lg });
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
