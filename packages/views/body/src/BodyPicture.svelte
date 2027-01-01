<!--
  A world's drawn pictures for the body card (Alex, 24 Nov: "same as a ship"): its surface as a flat map (2D) or a
  turnable globe (3D), both from the same level-0 tiles the Body view draws (surface.ts), in true colour. Worlds'
  pictures are built in the background, most used first (warm-worlds.ts), so a chosen world usually shows at once.
  One not drawn yet is drawn straight away with no press (Alex, 2 Dec: "We dont want the click to make image - it
  should be there... automagically"): its space shows a grey disc and how far the drawing has got until the globe
  swaps in. The globe wears the world's aurora as the Body screen's does (aurora.ts `loadAurora`). A star shows its
  disc (StarDisc).
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { constant, readShape, seenFromPresent, type Globe, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { facesEquirect, LIBRARY, loadAurora, mountGlobe, smallBodyShape, TRUE_RELIEF, trueSurface, type AuroraPlan, type GlobeRun } from "../../../renderer/src/index.ts";
  import { SHIPPED_RECIPES } from "../../../renderer/src/recipes.ts";
  import { airRead, followDecks, isDecks, loadGround, loadSurface, surfaceKept, type Decks, type Surface } from "./surface.ts";
  import { yearOf } from "./ground-season.ts";
  import StarDisc from "./StarDisc.svelte";
  import SpaceBehind from "./SpaceBehind.svelte";
  import TrueGlobe from "./TrueGlobe.svelte";
  import { onTrue, readRoughWorld, readTrueWorld, trueAirs, trueRough, trueSurfaces } from "./true-store.ts";
  import type { SmallFigure } from "../../../renderer/src/index.ts";

  let { ctx, scene, address, label, kind, show, size = 220 }: { ctx: ViewContext; scene: SystemScene; address: string; label: string; kind: string; show: "map" | "globe" | "disc" | "x-ray"; size?: number } = $props();

  // Raw, not a deep proxy: the tiles are read sample by sample when the globe is prepared, and through a proxy every
  // read cost a reactive lookup; assigning the same surface again must also be no change at all (below).
  let got = $state.raw<Surface | null>(null);
  let busy = $state(false);
  let failed = $state<string | null>(null);
  let gen = 0;
  /**
   * How long a world stays chosen before its picture is drawn, ms: just long enough that stepping through worlds with
   * the keys does not queue a drawing for each one passed (a drawing once queued finishes and is kept).
   */
  const SETTLE_MS = 250;
  /** How far the drawing has got, for the grey disc's bar: the session's own stage of the ground read. */
  let stage = $state<"waiting" | "half" | "colour" | null>(null);
  $effect(() => {
    if (!busy || got) return void (stage = null);
    const a = address;
    const sys = scene.system;
    const look = () => {
      const s = ctx.session.groundStage?.(sys, a);
      stage = s ?? (stage ? "colour" : null);
    };
    untrack(look);
    const t = setInterval(look, 150);
    return () => clearInterval(t);
  });
  const STAGE_WORDS = { waiting: "Waiting its turn", half: "Ground half built", colour: "Colouring the ground" } as const;
  const STAGE_SHARE = { waiting: 0.12, half: 0.55, colour: 0.9 } as const;
  // The world shown (system and address): only a new one starts again. The scene is handed in afresh as the campaign's
  // clock runs, and starting again on each tore the globe down and rebuilt it, prepared and re-sharpened, while Play ran
  // (about a second a frame in True with Earth chosen, 1 Dec).
  // Also what a read still out checks on landing (never the props, whose getters throw once the card's subject is gone).
  let shownFor = "";
  let dwell: ReturnType<typeof setTimeout> | undefined;
  // The wait is cleared on a new world or when the card goes, never by the effect running again for the same world.
  $effect(() => () => clearTimeout(dwell));
  $effect(() => {
    const at = `${scene.system}|${address}`;
    if (at === shownFor) return;
    shownFor = at;
    clearTimeout(dwell);
    const kept = surfaceKept(ctx, scene.system, address) ?? null;
    got = kept;
    failed = null;
    busy = false;
    const g = ++gen;
    // Only a new world restarts the wait: the card's kind and tab are read, not followed.
    // Ground in hand but no air yet: lay the air on. Untracked, or this effect would follow the `got` build() sets.
    if (kept && !airRead(ctx, scene.system, address)) untrack(() => void build());
    if (kept || untrack(() => kind === "star" || show === "disc" || show === "x-ray")) return;
    dwell = setTimeout(() => {
      if (g === gen && !got && !busy) void build();
    }, SETTLE_MS);
  });
  async function build() {
    const g = gen;
    busy = true;
    // Ground first, so the globe draws at once; the air is laid on when it is read.
    const year = yearOf(scene.subjects, address);
    if (!got)
      void loadGround(ctx, scene.system, address, year).then((v) => {
        if (g === gen && !got && typeof v !== "string") got = v;
      });
    const v = await loadSurface(ctx, scene.system, address, year);
    if (g !== gen) return;
    busy = false;
    if (typeof v === "string") failed = v;
    else got = v;
  }

  // The globe is the main view's own True picture (world pictures WP4; Alex, 2 Dec: Callisto's card globe "should be
  // identical" to the main view): the one store's face, drawn by the same renderer (TrueGlobe). A world the main view
  // has already read shows at once; otherwise its look is read into the store once its ground is in hand, and the
  // ground-only globe stands in meanwhile. A device with no GPU for True keeps that globe.
  const trueKey = $derived(`${scene.system}|${address}`);
  let trueSeen = $state(0);
  $effect(() => onTrue(trueKey, () => trueSeen++));
  const trueReady = $derived.by(() => {
    void trueSeen;
    const t = trueSurfaces.get(trueKey);
    return !!t && typeof t !== "string";
  });
  // The quick coarse face (readRoughWorld) stands in on the globe until the full one comes: the "Drawing" disc goes in
  // about a second rather than waiting on the whole ground and its air (Alex: always a picture, a fast rough one first).
  const roughReady = $derived.by(() => {
    void trueSeen;
    return trueRough.has(trueKey);
  });
  $effect(() => {
    if (show !== "globe" || untrack(() => kind === "star")) return;
    void readRoughWorld(untrack(() => ctx), untrack(() => scene.system), address);
  });
  let noGpu = $state(false);
  $effect(() => {
    if (!got || (show !== "globe" && show !== "map") || untrack(() => kind === "star")) return;
    const sys = untrack(() => scene.system);
    void readTrueWorld(untrack(() => ctx), sys, address, untrack(() => label), { year_s: untrack(() => yearOf(scene.subjects, address)) });
  });
  const trueGlobe = $derived(show === "globe" && kind !== "star" && (trueReady || (roughReady && !got)) && !noGpu);
  const trueMap = $derived(show === "map" && kind !== "star" && trueReady);
  // The flat map from the store: its ground (under any clouds) laid flat from the very faces True wears, finer tiles
  // and all; a giant's cloud decks as they are. Laid once a picture, 512 across (sharp at the card's size on a dense screen).
  const MAP_W = 512;
  const laid = new WeakMap<object, { width: number; height: number; data: Uint8Array }>();
  const storeMap = $derived.by(() => {
    void trueSeen;
    const face = trueSurfaces.get(trueKey);
    if (!face || typeof face === "string") return null;
    const ground = trueAirs.get(trueKey)?.ground ?? face;
    const c = ground.faces;
    if (!c) return face;
    let m = laid.get(c);
    if (!m) laid.set(c, (m = facesEquirect(c, MAP_W, MAP_W / 2)));
    return m;
  });

  // The world's aurora, read once a world (as the Body screen reads it), worn by the globe in True.
  let aurora = $state.raw<{ plan: AuroraPlan; radius_m: number } | null>(null);
  // Its system read once a world (untracked): the scene handed in afresh as the clock runs is not a new world.
  $effect(() => {
    const s = got;
    const sys = untrack(() => scene.system);
    const a = address;
    aurora = null;
    if (!s || show !== "globe") return;
    const air = s.air as { radius_m?: number; optics?: { scale_height_m?: number }; composition?: Record<string, number> } | null | undefined;
    const session = untrack(() => ctx.session);
    const name = untrack(() => label);
    // A read still out when the world changes or the card goes is dropped by the effect's own flag: reading the props
    // once the card's subject has gone threw (the getter of a world no longer there).
    let live = true;
    void loadAurora(session, sys, { address: a, label: name }, { radius_m: air?.radius_m ?? 0, scale_height_m: air?.optics?.scale_height_m, composition: air?.composition }, untrack(() => seenFromPresent(ctx.workspace) / constant("day"))).then((v) => {
      if (live) aurora = v;
    });
    return () => (live = false);
  });
  $effect(() => {
    const au = aurora;
    untrack(() => run)?.update({ aurora: au });
  });

  const globe = $derived<Globe>(got ? [0, 1, 2, 3, 4, 5].map((f) => got!.tiles.find((t) => t.key.face === f && t.key.level === 0)) : []);
  const has = $derived(globe.some((t) => t));
  // The space a picture takes, the same whatever fills it (the disc while it draws, the picture, or a line saying there
  // is none), so the card's fields never move under a press as a read lands. The sample system's worlds have no surface
  // to read, which is known from the start: their line stands from the first, and takes a line's room.
  const none = $derived(scene.fixture && kind !== "star" && !has);
  const boxW = $derived(show === "map" ? size * 1.5 : size);
  const boxH = $derived(show === "map" ? size * 0.75 : size);

  // A giant shows its cloud decks, the same True face as the system chart (VP3 part 3), not its tiles' grey.
  let decks = $state.raw<Decks | null>(null);
  $effect(() => {
    const s = got;
    const sys = untrack(() => scene.system);
    const a = address;
    decks = null;
    if (!s || !isDecks(s)) return;
    return followDecks(untrack(() => ctx), sys, a, untrack(() => label), (v) => {
      if (shownFor === `${sys}|${a}`) decks = v;
    });
  });

  // The flat map: the true-colour ground, equirectangular, north up (the texture's row 0 is the south pole).
  let mapCanvas = $state<HTMLCanvasElement | undefined>();
  $effect(() => {
    const c = mapCanvas;
    const tex = show !== "map" ? null : (storeMap ?? (got ? (decks?.tex ?? trueSurface(got.tiles, 256, 128)) : null));
    if (!c || !tex) return;
    c.width = tex.width;
    c.height = tex.height;
    const img = new ImageData(tex.width, tex.height);
    for (let j = 0; j < tex.height; j++) img.data.set(tex.data.subarray((tex.height - 1 - j) * tex.width * 4, (tex.height - j) * tex.width * 4), j * tex.width * 4);
    c.getContext("2d")?.putImageData(img, 0, 0);
  });

  // A body below the round size wears its own lump, as the Body screen's globe and the Sizes view draw it (RW16a,
  // kernel figure from its address); a round body stays a sphere. Before this the card drew every body round.
  let lumpOf = $state<{ address: string; shape: ReturnType<typeof smallBodyShape> | null; figure: SmallFigure | null } | null>(null);
  $effect(() => {
    const a = address;
    const sys = scene.system;
    const sub = untrack(() => scene.subjects.find((x) => x.address === a));
    if (!sub || untrack(() => lumpOf?.address === a)) return;
    void readShape(ctx.session, sys, sub).then((f) => {
      if (shownFor === `${sys}|${a}`) lumpOf = { address: a, shape: f ? smallBodyShape(f, a) : null, figure: f ?? null };
    });
  });
  const lump = $derived(lumpOf && lumpOf.address === address ? lumpOf.shape : null);
  const lumpFigure = $derived(lumpOf && lumpOf.address === address ? lumpOf.figure : null);
  $effect(() => {
    const shape = lump;
    untrack(() => run)?.update({ shape });
  });

  // The globe: one runtime per element, turned by drag or the arrow keys.
  let host = $state<HTMLElement | undefined>();
  let run: GlobeRun | null = null;
  let lon = $state(0);
  let lat = $state(20);
  $effect(() => {
    const h = host;
    if (!h || !has) return;
    const r = mountGlobe(h, { registry: SHIPPED_RECIPES, library: LIBRARY, recipe: "true-colour", tier: "auto", knobs: { relief: TRUE_RELIEF, detail: 0.5 }, budget_ms: 33.3, governor: true, spin: false, size_px: size, label, air: untrack(() => got?.air ?? null), aurora: untrack(() => aurora), shape: untrack(() => lump) }, () => {});
    r.setGlobe(untrack(() => globe));
    const d0 = untrack(() => decks);
    if (d0) r.setFace({ tex: d0.tex, ...(d0.flow ? { flow: d0.flow } : {}) });
    run = r;
    return () => {
      r.dispose();
      run = null;
    };
  });
  // The globe mounts on the ground alone (surface.ts loadGround); the air is laid on once it is read.
  $effect(() => {
    const air = got?.air ?? null;
    untrack(() => run)?.update({ air });
  });
  $effect(() => {
    const d = decks;
    untrack(() => run)?.setFace(d ? { tex: d.tex, ...(d.flow ? { flow: d.flow } : {}) } : null);
  });
  $effect(() => {
    const lo = lon;
    const la = lat;
    run?.setView(lo, la);
  });
  let drag: { x: number; y: number; lon: number; lat: number } | null = null;
  function down(e: PointerEvent) {
    drag = { x: e.clientX, y: e.clientY, lon, lat };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events have no live pointer; dragging still works without capture.
    }
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const k = 180 / size;
    lon = (((drag.lon - (e.clientX - drag.x) * k) % 360) + 360) % 360;
    lat = Math.max(-90, Math.min(90, drag.lat + (e.clientY - drag.y) * k));
  }
  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 45 : 15;
    if (e.key === "ArrowLeft") lon = (lon + 360 - step) % 360;
    else if (e.key === "ArrowRight") lon = (lon + step) % 360;
    else if (e.key === "ArrowUp") lat = Math.min(90, lat + step);
    else if (e.key === "ArrowDown") lat = Math.max(-90, lat - step);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<div class="drawn" data-body-picture={show} data-built={has || trueGlobe || trueMap ? "yes" : "no"}>
  {#if kind === "star"}
    <StarDisc {ctx} {scene} {address} {label} {size} bare light={show === "x-ray" ? "xray" : "visible"} />
  {:else if trueGlobe}
    <!-- The main view's own True picture of it, in its real light and sky (TrueGlobe). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a turnable globe: keys and drag, named by its label) -->
    <div
      class="globe"
      role="application"
      aria-roledescription="globe"
      tabindex="0"
      aria-label={`Globe of ${label}. Drag or use the arrow keys to turn it.`}
      style:width="{size}px"
      style:height="{size}px"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={() => (drag = null)}
      onpointercancel={() => (drag = null)}
      onkeydown={key}
    >
      <TrueGlobe {ctx} {scene} {address} {size} {lon} {lat} figure={lumpFigure} onnogpu={() => (noGpu = true)} />
    </div>
  {:else if none}
    <p class="note" data-no-surface>No surface for {label} yet: only the GM's own pictures.</p>
  {:else if failed}
    <p class="note stands" style:width="{boxW}px" style:height="{boxH}px">No surface to draw: {failed}</p>
  {:else if !got && !trueMap}
    <!-- Not drawn yet: the grey disc stands in its place while the drawing runs, with how far it has got. -->
    <div class="drawing" class:round={show !== "map"} style:width="{boxW}px" style:height="{boxH}px" role="status" aria-live="polite" data-drawing={stage ?? "starting"}>
      <span>Drawing {label}</span>
      <span class="muted">{stage ? STAGE_WORDS[stage] : "Starting"}</span>
      <span class="bar" aria-hidden="true"><span style:width="{Math.round((stage ? STAGE_SHARE[stage] : 0.04) * 100)}%"></span></span>
    </div>
  {:else if !has && !trueMap}
    <p class="note stands" style:width="{boxW}px" style:height="{boxH}px" data-no-surface>No surface for {label} yet: only the GM's own pictures.</p>
  {:else if show === "map"}
    <div role="img" aria-label={`Map of ${label}, its whole surface laid flat, north up`}><canvas class="map" bind:this={mapCanvas} style:width="{size * 1.5}px" style:height="{size * 0.75}px"></canvas></div>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a turnable globe: keys and drag, named by its label) -->
    <div class="space-box" style:width="{size}px" style:height="{size}px">
    <!-- The true-colour globe in black space with the sky's stars, turning with it (Alex, 2 Dec). -->
    <SpaceBehind {ctx} system={scene.system} {lon} {lat} {size} axes={scene.subjects.find((b) => b.address === address)?.orbit?.axes ?? null} />
    <div
      class="globe"
      bind:this={host}
      role="application"
      aria-roledescription="globe"
      tabindex="0"
      aria-label={`Globe of ${label}. Drag or use the arrow keys to turn it.`}
      style:width="{size}px"
      style:height="{size}px"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={() => (drag = null)}
      onpointercancel={() => (drag = null)}
      onkeydown={key}
    ></div>
    </div>
  {/if}
</div>

<style>
  .drawn { display: flex; justify-content: center; max-width: 100%; }
  .map { max-width: 100%; height: auto !important; aspect-ratio: 2 / 1; image-rendering: auto; border: 1px solid var(--sse-rule); }
  .space-box { position: relative; max-width: 100%; }
  .globe { position: relative; z-index: 1; max-width: 100%; touch-action: none; cursor: grab; }
  .globe :global(canvas) { display: block; max-width: 100%; }
  .drawing { font-size: 13px; max-width: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; background: radial-gradient(circle at 35% 35%, color-mix(in srgb, var(--sse-ink-muted) 38%, transparent), color-mix(in srgb, var(--sse-ink-muted) 14%, transparent) 70%); color: var(--sse-ink); cursor: progress; }
  .drawing.round { border-radius: 50%; }
  .bar { display: block; width: 50%; height: 3px; border-radius: 2px; background: color-mix(in srgb, var(--sse-ink-muted) 30%, transparent); overflow: hidden; }
  .bar > span { display: block; height: 100%; background: var(--sse-ink); transition: width 0.4s ease-out; }
  @media (prefers-reduced-motion: reduce) { .bar > span { transition: none; } }
  .muted, .note { color: var(--sse-ink-muted); font-size: 12px; }
  .note { margin: 0; }
  .note.stands { display: flex; align-items: center; justify-content: center; max-width: 100%; text-align: center; }
</style>
