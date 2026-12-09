<script lang="ts">
  import { untrack } from "svelte";
  // A ship designed from its parts: side and top views with call-outs, a style switch and a remix button. Sizes come
  // from the kernel's `ship_sums` of the ship record (SS1, the ship blocks and the base-ships rules); the style only arranges. The design is kept as a recipe
  // ({ style, seed, overrides }), reported through `onchange` so the owner can save it with the ship.
  import { createStage, modelOfPose, poseOfModel, type OrbitCam, designShip, fittedChecks, narrateDesign, shipLayer, shipViews, SHIP_DEVICE, type FitResult, type DesignOverrides, type DesignRecipe, type DesignRules, type DesignShip, type ShipStyle, type ShipView, type ShipView3D, type Stage, type Looks, needsFrom } from "../../../renderer/src/index.ts";
  import { DEFAULT_VIEW, SEEN_ELEVATION, viewOptions, WHY_TRUE_HELD, deviceWireLook, keepWireLook, verdictWords, type ViewChoice, type ViewControlsSpec, type ShipNeeds, type ViewPort } from "../../../ui-contract/src/index.ts";
  import { ViewControls } from "../../../chart-grammar/src/index.ts";

  // Chart is the plans (flat: side and top); any other "Seen from" turns it into the 3D model.
  const CONTROLS: ViewControlsSpec = { styles: { chart: true, "3d": true, true: WHY_TRUE_HELD, wireframe: true }, flat: true };

  let {
    ship,
    needs,
    styles,
    looks,
    recipe = { style: Object.keys(styles)[0] ?? "spine", seed: 1 },
    fit = "all",
    segments = 32,
    abilities,
    pass,
    locked = false,
    start,
    onview,
    onchange,
    onport,
  }: {
    ship: DesignShip;
    /** The kernel's `ship_sums` needs for the ship (session.shipSums). */
    needs: ShipNeeds;
    styles: Record<string, ShipStyle>;
    /** The material library's records (YD9: base-ships `built_materials`, `built_textures`, renderer readLooks); left out, plain paint. */
    looks?: Looks;
    recipe?: DesignRecipe;
    fit?: "all" | "hull";
    /** Sides round each body in 3D: the device tier sets it. */
    segments?: number;
    /** What its abilities fitted (renderer fitAbilities, run by the owner against the kernel) and the kernel's verdicts. */
    abilities?: FitResult;
    /** An aerobraking pass at its hottest (renderer passGlow): opens on the 3D model, radiators folded, the shield glowing. */
    pass?: { shield_k: number; standoff_rn: number; shock_curve_rn: number; glow: number };
    /** The design is fixed here (a card outside its edit desk): no style switch or remix; turning and framing stay. */
    locked?: boolean;
    /** Open on the plans or the 3D model rather than the default; a pass opens on the model regardless. */
    start?: "plans" | "model";
    /** Told when the reader switches between the plans and the model, so an owner can remember the choice. */
    onview?: (shown: "plans" | "model") => void;
    onchange?: (r: DesignRecipe) => void;
    /** The model camera's port (step E2): handed up once the stage is made, null when it goes. */
    onport?: (p: ViewPort | null) => void;
  } = $props();

  // The recipe and framing passed in are where the plans start; after that the reader's choices hold.
  let styleId = $state(untrack(() => recipe.style));
  let seed = $state(untrack(() => recipe.seed));
  let overrides = $state<DesignOverrides>(untrack(() => recipe.overrides ?? {}));
  let framing = $state<"all" | "hull">(untrack(() => (pass ? "hull" : fit)));
  let view = $state<ViewChoice>(untrack(() => ({ ...(pass || start === "model" ? { ...DEFAULT_VIEW, style: "3d" as const, seen: "free" as const } : { ...DEFAULT_VIEW }), wire: deviceWireLook() })));
  // The model is drawn in 3D and in Wireframe (WF1: the same model through the shared Wireframe looks).
  const modelShown = $derived(view.style === "3d" || view.style === "wireframe");
  const wireNow = $derived(view.style === "wireframe" ? viewOptions(CONTROLS, view).shown.wire : null);
  const W = 560;
  const H = 220;
  const style = $derived(styles[styleId] ?? Object.values(styles)[0]!);
  const layout = $derived(designShip(ship, needsFrom(needs, overrides), styleId, style, seed, abilities?.fit));
  // One line per world and act the ship was fitted for: the kernel's verdict in words.
  const verdicts = $derived(abilities ? fittedChecks(abilities).map(({ world, check: c }) => ({ key: `${world}:${c.id}`, text: `${world}, ${c.words.toLowerCase()}: ${verdictWords(c.verdict)}`, verdict: c.verdict })) : []);
  const views = $derived(shipViews(layout, [W, H], framing));
  const words = $derived(narrateDesign(layout, style));
  // Worth closing in when radiators or a long spine dwarf the modules.
  const canClose = $derived(shipViews(layout, [W, H], "hull").clipped);

  // The 3D model: a layer on the world stage (step D), built once per design and redrawn as the camera turns. Free:
  // drag to turn, wheel to zoom.
  let host = $state<HTMLDivElement | null>(null);
  let canvas = $state<HTMLCanvasElement | null>(null);
  let stage = $state.raw<Stage | null>(null);
  let model: ShipView3D | null = null;
  let yaw = $state(35);
  let freePitch = $state(30);
  let zoom = $state(1);
  let pan = $state<[number, number]>([0, 0]);
  let failed = $state(false);
  const pitch = $derived(view.seen === "free" ? freePitch : (SEEN_ELEVATION[view.seen] * 180) / Math.PI);
  // Picking a fixed "Seen from" frames the model afresh (turn, zoom and slide), even the one already shown.
  $effect(() => {
    void view.framed;
    if (untrack(() => view.seen) !== "free") ((yaw = 35), (zoom = 1), (pan = [0, 0]));
  });
  $effect(() => {
    if (!modelShown || !host || !canvas) return;
    const c = canvas;
    const s = createStage({
      host,
      canvas: c,
      layer: SHIP_DEVICE,
      fallback: "none",
      onnogpu: () => (failed = true),
      // The one camera controller on the canvas (drag turns, Shift or two fingers slide across the picture, two fingers
      // apart or together and the wheel zoom; only while "Seen from" is Free) and the model camera's port.
      camera: {
        target: c,
        get: camNow,
        set: camTake,
        limits: () => CAM_LIMITS,
        fovY: () => MODEL_FOV,
        slide: "screen",
        enabled: () => view.seen === "free",
        toPose: (o) => {
          const f = modelFrame();
          return f ? poseOfModel(o, f) : null;
        },
        fromPose: (p) => {
          const f = modelFrame();
          return f ? modelOfPose(p, f, CAM_LIMITS) : "this view has no model yet";
        },
      },
      drawLayer: (f) => {
        if (!model) return false;
        const cs = getComputedStyle(c);
        model.draw({ yaw_deg: yaw, pitch_deg: pitch, zoom, pan, frame: pass && framing === "hull" ? "front" : framing, width: f.width, height: f.height, ground: cs.getPropertyValue("--sse-chart-ground").trim() || "black", wire: wireNow ? { look: wireNow, line: cs.getPropertyValue("--sse-ink").trim() || cs.color } : null });
        return true;
      },
    });
    stage = s;
    untrack(() => onport)?.(s.port);
    return () => {
      untrack(() => onport)?.(null);
      s.dispose();
      stage = null;
      model = null;
    };
  });
  $effect(() => {
    const s = stage;
    if (!s || !style.skin ) return;
    const p = pass;
    void s.setLayer(shipLayer(layout, style.skin, { segments, seed, ...(looks ? { looks: [looks] } : {}), ...(p ? { pass: p } : {}) })).then((m) => {
      if (stage === s) model = m;
    });
  });
  $effect(() => {
    void [yaw, pitch, zoom, pan, framing, wireNow];
    untrack(() => stage?.moved());
  });
  // The camera as the one controller and the port see it (renderer stage/control.ts, stage/port.ts): turn and tilt in
  // radians, `dist` the inverse of the zoom, the slide across the picture in framed radii.
  const RAD = Math.PI / 180;
  /** The model camera's field (gpu-ship.ts, gpu-station.ts: 35 degrees). */
  const MODEL_FOV = 35 * RAD;
  const CAM_LIMITS = { pitch: 85 * RAD, near: 1 / 40, far: 1 / 0.3 };
  const camNow = (): OrbitCam => ({ yaw: yaw * RAD, pitch: pitch * RAD, dist: 1 / zoom, pan: [pan[0], pan[1]] });
  function camTake(o: OrbitCam) {
    yaw = o.yaw / RAD;
    if (view.seen === "free") freePitch = o.pitch / RAD;
    zoom = 1 / o.dist;
    pan = [o.pan[0], o.pan[1]];
  }
  /** The framed sphere the model draws round (as its draw does), in metres. */
  function modelFrame() {
    const m = model?.mesh;
    if (!m) return null;
    const which = pass && framing === "hull" ? "front" : framing;
    const b = which === "hull" ? m.hull_bounds : which === "front" ? (Number.isFinite(m.front_bounds[0][0]) ? m.front_bounds : m.hull_bounds) : m.bounds;
    const radius_m = 0.5 * Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]);
    return Number.isFinite(radius_m) && radius_m > 0 ? { about: `design:${ship.name}`, radius_m, fovY: MODEL_FOV } : null;
  }


  function change(next: Partial<DesignRecipe>) {
    if (next.style !== undefined) styleId = next.style;
    if (next.seed !== undefined) seed = next.seed;
    onchange?.({ style: styleId, seed, ...(Object.keys(overrides).length ? { overrides } : {}) });
  }
</script>

{#snippet plan(v: ShipView, title: string)}
  <figure>
    <figcaption>{title}</figcaption>
    <svg viewBox="0 0 {W} {H}" width="100%" role="img" aria-label="{title}: {words}">
      {#each v.paths as p, i (i)}<path class={p.system} d={p.d} />{/each}
      {#each v.callouts as c, i (i)}
        <path class="leader" d="M{c.anchor[0]} {c.anchor[1]} L{c.label[0]} {c.label[1] + (c.above ? 4 : -12)}" />
        <circle class="dot" cx={c.anchor[0]} cy={c.anchor[1]} r="2" />
        <text x={c.label[0]} y={c.label[1]} text-anchor="middle">{c.text}</text>
      {/each}
    </svg>
  </figure>
{/snippet}

<section class="plans" data-ship-plans>
  <ViewControls spec={CONTROLS} choice={view} onchange={(c) => {
    const was = view.style === "wireframe" ? "3d" : view.style;
    if (c.wire && c.wire !== view.wire) keepWireLook(c.wire);
    view = c;
    const now = c.style === "wireframe" ? "3d" : c.style;
    if (onview && now !== was) onview(now === "3d" ? "model" : "plans");
  }} compact />
  <div class="bar">
    <!-- The style switch and Remix are gone (Alex, 28 Nov): ships are built from parts in the ship builder. -->
    {#if canClose || framing === "hull"}
      <button type="button" aria-pressed={framing === "hull"} onclick={() => (framing = framing === "hull" ? "all" : "hull")}>Close in on the hull</button>
    {/if}
  </div>
  {#if modelShown}
    <figure>
      <figcaption>{failed ? "This device cannot draw 3D; the plans are below." : "Model"}</figcaption>
      <div class="model" bind:this={host}><canvas bind:this={canvas} data-ship-model></canvas></div>
    </figure>
  {/if}
  {#if !modelShown || failed}
    {@render plan(views.side, "Side")}
    {@render plan(views.top, "From above")}
  {/if}
  <p class="words">{words}</p>
  {#if verdicts.length}
    <ul class="verdicts">
      {#each verdicts as v (v.key)}<li class={v.verdict}>{v.text}</li>{/each}
    </ul>
  {/if}
</section>

<style>
  .plans { display: grid; gap: 0.5em; }
  .bar { display: flex; gap: 0.75em; align-items: center; flex-wrap: wrap; }
  figure { margin: 0; }
  figcaption { color: var(--sse-ink-muted); font-size: 0.8em; }
  svg { display: block; height: auto; background: var(--sse-chart-ground); }
  .model { width: 100%; aspect-ratio: 560 / 220; }
  canvas { display: block; background: var(--sse-chart-ground); touch-action: none; }
  path { stroke: var(--sse-ink); stroke-width: 1; fill: var(--sse-ground-raised); stroke-linejoin: round; }
  .plume { fill: var(--sse-accent); fill-opacity: 0.2; stroke: var(--sse-accent); }
  .spine { fill: var(--sse-ink-faint); }
  .radiators { fill: var(--sse-zone); fill-opacity: 0.35; stroke: var(--sse-zone-ink); }
  .leader { fill: none; stroke: var(--sse-ink-muted); stroke-width: 0.6; }
  .dot { fill: var(--sse-ink); }
  text { fill: var(--sse-ink); font-size: 10px; }
  .shield { fill: var(--sse-ink-muted); }
  .wings { fill-opacity: 0.6; }
  .legs { fill: var(--sse-ink-faint); }
  .verdicts { margin: 0; padding-left: 1.2em; font-size: 0.85em; color: var(--sse-ink-muted); }
  .verdicts .dangerous { color: var(--sse-alert); }
  .words { color: var(--sse-ink-muted); font-size: 0.85em; line-height: 1.4; margin: 0; }
</style>
