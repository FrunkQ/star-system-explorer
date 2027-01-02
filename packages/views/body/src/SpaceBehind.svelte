<!--
  Black space with the sky's stars behind a world's globe (Alex, 2 Dec: black space instead of cream paper on the Body
  screen, the side globe and postcards). The stars are the one sky store's, lit as True's are, and turn with the globe
  (renderer space-behind.ts). The sky is read only once the globe has drawn (`ready`), so it never holds up the world's
  own picture; a place already kept shows at once. The band, galaxies and nebulae come in behind the stars when their read
  lands; the world's own axes tilt and turn its sky. Presentation only: nothing here is pressed.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { paintSpaceBehind } from "../../../renderer/src/index.ts";
  import { skyStore, type KeptSky, type SkyLight, type ViewContext } from "../../../ui-contract/src/index.ts";

  let {
    ctx,
    system,
    lon,
    lat,
    size,
    width,
    height,
    ready = true,
    light = "lifted",
    exposure = 1,
    axes = null,
    stars = true,
    behind = null,
    lift = null,
  }: {
    ctx: ViewContext;
    system: string | null;
    lon: number;
    lat: number;
    size: number;
    /** A picture that is not the globe's square (the World level's whole frame, UF3): its CSS pixels, the field still
     * reckoned across the shorter side and centred, so the stars sit as they did behind the globe's square. */
    width?: number;
    height?: number;
    ready?: boolean;
    /** How the sky's light is shown (view-controls.ts `SkyLight`): lifted, or at its real brightness beside the world. */
    light?: SkyLight;
    /** The camera's brightness over the view's own exposure, as the globe in front is drawn. */
    exposure?: number;
    /** The world's longitude 0 and north pole in the system's frame (scene `orbit.axes`): its sky tilts and turns with it. */
    axes?: readonly [readonly [number, number, number], readonly [number, number, number]] | null;
    /** The view's Sky switch (Alex, 4 Dec 2026): off leaves black space, with no stars or galaxy glow. */
    stars?: boolean;
    /** The black a filter prints, as a CSS colour (ui-contract liftCss); null for black as it is. */
    lift?: string | null;
    /** With the Sky off, the plain colour in its place (view-controls.ts `behindColour`); null for black. */
    behind?: string | null;
  } = $props();

  /** The sharpest picture drawn, pixels a side. */
  const SHARP_MAX = 1024;
  /** The picture while the globe turns, pixels a side, and how often it may be drawn. */
  const MOVING_PX = 320;
  const MOVING_MS = 66;
  /** How long the globe must rest before the sharp picture is drawn. */
  const REST_MS = 250;

  let canvas = $state<HTMLCanvasElement | null>(null);
  let sky = $state<KeptSky | null>(null);
  $effect(() => {
    const sys = system;
    const go = ready;
    return untrack(() => {
      const kept = sys ? skyStore.peek(ctx.session, sys) : undefined;
      if (kept?.observer === sys && kept.nebulae) return void (sky = kept);
      if (kept?.observer === sys) sky = kept;
      else sky = null;
      if (!sys || !go) return;
      // Brightest stars first, then the glow, galaxies and nebulae behind them (the same dome as True's).
      return skyStore.read(ctx.session, sys, (k) => void (system === sys && (sky = k)), { dome: true });
    });
  });
  // The picture's pixels: the drawn size times the screen's density, capped so a large globe stays cheap.
  const cssW = $derived(width ?? size);
  const cssH = $derived(height ?? size);
  /** Device pixels per CSS pixel for the sharp picture: the screen's density, capped so its longer side is SHARP_MAX. */
  const density = $derived(Math.min(typeof devicePixelRatio === "number" ? devicePixelRatio : 1, SHARP_MAX / Math.max(1, cssW, cssH)));
  const px = $derived(Math.max(1, Math.round(Math.max(cssW, cssH) * density)));
  // A turn of a fifth of a degree or more asks for a new picture.
  const turn = $derived(`${Math.round(lon * 5)}|${Math.round(lat * 5)}`);

  // Snappy (Alex, 1 Dec): a paint costs about 8 ms at 320 pixels and 30 to 50 at 1000 to 1400 on the main thread, and
  // a spinning or dragged globe turns every frame. So at most one paint a frame; while the globe turns, a small picture
  // (MOVING_PX, stretched by the page) at most every MOVING_MS; once it has rested for REST_MS, one sharp picture.
  let lastTurn = "";
  let turnedAt = -Infinity;
  let paintedAt = -Infinity;
  let frame = 0;
  let later: ReturnType<typeof setTimeout> | undefined;
  function ask() {
    if (frame || typeof requestAnimationFrame !== "function") return;
    frame = requestAnimationFrame(paintNow);
  }
  function paintNow() {
    frame = 0;
    const c = canvas;
    if (!c) return;
    const now = performance.now();
    const moving = now - turnedAt < REST_MS;
    if (moving && now - paintedAt < MOVING_MS) {
      clearTimeout(later);
      later = setTimeout(ask, MOVING_MS - (now - paintedAt));
      return;
    }
    // The longer side is n pixels; a picture that is not square keeps its shape.
    const n = moving ? Math.min(px, MOVING_PX) : px;
    const side = Math.max(cssW, cssH, 1);
    const nw = Math.max(1, Math.round((n * cssW) / side));
    const nh = Math.max(1, Math.round((n * cssH) / side));
    if (c.width !== nw || c.height !== nh) ((c.width = nw), (c.height = nh));
    const g = c.getContext("2d");
    if (!g) return;
    if (!stars && behind) {
      g.fillStyle = behind;
      g.fillRect(0, 0, nw, nh);
    } else {
      const img = g.createImageData(nw, nh);
      paintSpaceBehind(img, stars ? sky : null, lon, lat, { light, exposure, axes });
      g.putImageData(img, 0, 0);
    }
    paintedAt = now;
    // What the last picture cost, for the walk's checks and a reader's eye.
    c.dataset.paintPx = String(n);
    c.dataset.paintMs = String(Math.round(performance.now() - now));
    c.dataset.paints = String(Number(c.dataset.paints ?? 0) + 1);
    // Moving: come back for the sharp picture once the globe rests.
    clearTimeout(later);
    if (moving) later = setTimeout(ask, REST_MS + 10);
  }
  $effect(() => {
    void canvas;
    void sky;
    void px;
    void cssW;
    void cssH;
    void light;
    void exposure;
    void axes;
    void stars;
    void behind;
    const t = turn;
    untrack(() => {
      if (t !== lastTurn) {
        if (lastTurn) turnedAt = performance.now();
        lastTurn = t;
      }
      ask();
    });
  });
  $effect(() => () => {
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(later);
  });
</script>

<canvas class="space" bind:this={canvas} aria-hidden="true" data-space-behind={sky && stars ? "stars" : !stars && behind ? "plain" : "black"} data-space-nebulae={sky?.nebulae && stars ? sky.nebulae.n : undefined} style:width="{cssW}px" style:height="{cssH}px"></canvas>
{#if lift}<div class="space lift" aria-hidden="true" style:background={lift} style:width="{cssW}px" style:height="{cssH}px"></div>{/if}

<style>
  .space {
    position: absolute;
    inset: 0;
    z-index: 0;
    pointer-events: none;
  }
  /* A filter's own black (camera-filters.ts liftCss), laid on the sky as light. */
  .lift {
    mix-blend-mode: screen;
  }
</style>
