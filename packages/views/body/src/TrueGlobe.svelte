<!--
  A world's globe drawn as the system chart's True draws it (world pictures, "one picture, drawn once"; Alex, 2 Dec:
  Callisto's card globe "should be identical" to the main view). The look is the shared store's (true-store.ts), the
  same faces, finer ground, clouds, air and shape the main view wears, through the same door (renderer true-body.ts
  `trueLook`) on the one world stage (renderer stage/stage.ts), in the system's own frame: lit from where its star
  really is, its sky's stars behind it as True has them. The card turns it (lon, lat about its own axes); the stage
  sharpens it at rest. Presentation only: it reads nothing from the kernel itself.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { trueRoughAirs } from "./true-store.ts";
  import { trueLook, starsBehind, skyDome, domeFor, longGain, createStage, type Stage, type StageCamera, type StageScene, type SmallFigure, type Vec3 } from "../../../renderer/src/index.ts";
  import { faceUnder, skyStore, type KeptSky, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { fromSystemScene, placedBodies } from "../../system-3d/src/bodies.ts";
  import { onTrue, trueAirs, trueRough, trueSurfaces } from "./true-store.ts";
  import { thenLook, wantThen } from "./true-then.ts";
  import { eruptionsWorn, wantEruptions } from "./eruptions-worn.ts";
  import { cameraFrom, globeAxes } from "./true-globe-camera.ts";

  let {
    ctx,
    scene,
    address,
    size,
    lon,
    lat,
    figure = null,
    onnogpu,
  }: {
    ctx: ViewContext;
    scene: SystemScene;
    address: string;
    size: number;
    lon: number;
    lat: number;
    figure?: SmallFigure | null;
    /** This device has no GPU for True: the card falls back to its own globe. */
    onnogpu?: () => void;
  } = $props();

  /** Jittered frames the stage averages at rest to sharpen the edges (the finish's running mean). */
  const REST_FRAMES = 8;
  /** The camera's field, radians, and how much of it the globe spans. */
  const FOV = 0.5;
  // Past the sky's stars and dome (gpu.ts lays them 8,000 to 9,000 units out): a nearer far plane cut them all away.
  const SKY_FAR = 1e4;
  const FILL = 0.9;

  const key = $derived(`${scene.system}|${address}`);
  // The store's entry, followed: a finer ground laid on in the main view shows here too.
  let version = $state(0);
  $effect(() => {
    const k = key;
    return onTrue(k, () => version++);
  });
  // At a look ahead's date it wears that date's face (true-then.ts), read as the slider comes to rest.
  $effect(() => {
    const [at, a] = [scene, address];
    untrack(() => wantThen(ctx, at, a));
  });
  const look = $derived.by(() => {
    void version;
    const then = thenLook(scene, address);
    if (then) return { surface: then.surface, air: then.air, date: then.date };
    const t = trueSurfaces.get(key);
    // The full face once it has come; until then the quick coarse one (readRoughWorld), bare of air.
    if (t && typeof t !== "string") return { surface: t, air: trueAirs.get(key) ?? null, date: undefined };
    return { surface: trueRough.get(key) ?? null, air: null, date: undefined };
  });

  // VE2: its volcanoes at the date in view, once its ground is here. A look ahead's world shows none: they are another date's.
  $effect(() => {
    void version;
    const [sys, a, tm] = [scene.system, address, ctx.workspace.time?.view_s];
    void tm;
    untrack(() => wantEruptions(ctx, sys, a));
  });
  const erupts = $derived((void version, look.date === undefined && look.surface ? eruptionsWorn(scene, address) : null));

  // The world's axes and where its star is, in the system's frame (the scene's `orbit.axes`, else its tilt as the main
  // view leans it: true-globe-camera.ts `globeAxes`; the star at the origin).
  const sub = $derived(scene.subjects.find((s) => s.address === address));
  const axes = $derived(globeAxes(sub?.orbit?.axes ?? null, sub?.tilt_rad));
  // Where it and its star (and a locked moon's host) are, from the scene's own placing (the star at the origin).
  const placed = $derived(placedBodies(untrack(() => fromSystemScene(scene, () => null as never))));
  const body = $derived(untrack(() => fromSystemScene(scene, () => null as never)).find((b) => b.id === address));
  const sunFrom = $derived.by((): Vec3 => {
    const p = placed.get(address)?.at_m;
    const l = p ? Math.hypot(p[0], p[1], p[2]) : 0;
    return p && l > 0 ? [-p[0] / l, -p[1] / l, -p[2] / l] : [-0.75, 0.45, 0.6];
  });
  const radius_m = $derived(placed.get(address)?.radius_m);
  const toward = $derived.by((): Vec3 | null => {
    const host = sub?.parent;
    const m = placed.get(address)?.at_m;
    const h = host ? placed.get(host)?.at_m : undefined;
    return m && h ? [h[0] - m[0], h[1] - m[1], h[2] - m[2]] : null;
  });
  // How far out it reaches, in its radii: a ringed world is framed whole, rings and all, and a
  // volcano's plume to its top.
  const reach = $derived(Math.max(1, ...(body?.rings ?? []).map((r) => (radius_m ? r.outer_m / radius_m : 1)), ...(erupts?.draw.plumes ?? []).map((p) => 1 + p.height)));

  // The sky's stars from this system, as True has them (the one sky store), read once the globe has drawn.
  let sky = $state<KeptSky | null>(null);
  let drawnOnce = $state(false);
  $effect(() => {
    const sys = scene.system;
    const go = drawnOnce;
    return untrack(() => {
      const kept = skyStore.peek(ctx.session, sys);
      if (kept?.observer === sys) sky = kept;
      if (!go || (kept?.observer === sys && kept.nebulae)) return;
      return skyStore.read(ctx.session, sys, (k) => void (scene.system === sys && (sky = k)), { dome: true });
    });
  });
  const stars = $derived.by(() => {
    if (!sky || sky.points.n === 0) return null;
    const base = { key: `${sky.key}|${sky.points.n}`, ...starsBehind(sky) };
    const gain = longGain(base.share, FOV / size);
    const dome = sky.glow ? skyDome(sky) : null;
    return { ...base, gain, ...(dome ? domeFor(dome, "lifted", gain) : {}) };
  });

  // Drawn only once it is on the screen or about to be. A phone's card is one long scroll, and this globe's first frame
  // builds its cloud and air shaders: scrolled out of sight above the main globe it held the page for 11 s on a slow
  // phone, and that globe stood still meanwhile (26 Dec 2026).
  const NEAR_PX = 100;

  let canvas = $state<HTMLCanvasElement | undefined>();
  let stage = $state.raw<Stage | null>(null);
  $effect(() => {
    const c = canvas;
    if (!c?.parentElement) return;
    const st = createStage({
      host: c.parentElement,
      canvas: c,
      size: () => ({ width: size, height: size }),
      rest: REST_FRAMES,
      fallback: "none",
      onnogpu: () => onnogpu?.(),
      frame,
      ondrawn: () => (drawnOnce = true),
    });
    stage = st;
    let near: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === "function") {
      st.hold(true);
      near = new IntersectionObserver((seen) => st.hold(!seen.at(-1)!.isIntersecting), { rootMargin: `${NEAR_PX}px` });
      near.observe(c);
    }
    return () => {
      near?.disconnect();
      st.dispose();
      stage = null;
    };
  });

  /** The scene and camera for one frame (the stage asks; nothing is drawn until the look has a surface). */
  function frame(): { scene: StageScene; camera: StageCamera } | null {
    const c = canvas;
    const s = look.surface;
    if (!c || !s) return null;
    const [e0, e1, z] = axes;
    // OB1: the quick first face wears its gas (readRoughWorld) until the full look's air takes its place.
    const a = look.air ?? (look.surface && look.surface === trueRough.get(key) ? (trueRoughAirs.get(key) ?? null) : null);
    // The camera about the world's own axes, its turn counted from the star's side (true-globe-camera.ts); north up.
    const cam = cameraFrom(sunFrom, axes, lon, lat);
    const dist = reach / (Math.tan(FOV / 2) * FILL);
    const dz = z[0] * cam[0] + z[1] * cam[1] + z[2] * cam[2];
    const upRaw: Vec3 = Math.abs(dz) > 0.999 ? e0 : [z[0] - dz * cam[0], z[1] - dz * cam[1], z[2] - dz * cam[2]];
    const ul = Math.hypot(...upRaw) || 1;
    const item = {
      id: key,
      rel: [-cam[0] * dist, -cam[1] * dist, -cam[2] * dist] as Vec3,
      radius: 1,
      frame: [e0, e1, z] as [Vec3, Vec3, Vec3],
      ...trueLook({
        key,
        star: false,
        // Seen only where no face covers it: the theme's faint ink, as the main view's.
        colour: getComputedStyle(c).getPropertyValue("--sse-ink-faint").trim() || getComputedStyle(c).getPropertyValue("--sse-ink-muted").trim(),
        ...(radius_m ? { radius_m } : {}),
        ...(a?.ground && a.clouds ? { surface: a.ground, clouds: a.clouds, cloudsNext: a.cloudsNext ?? null, cloudsAt_s: 0 } : { surface: s }),
        ...(a?.air ? { air: a.air } : {}),
        ...(a?.flatten ? { flatten: a.flatten } : {}),
        ...(a?.stretch && toward ? { stretch: a.stretch, toward } : {}),
        ...(body?.rings ? { rings: body.rings, ...(body.ring_kernel ? { ring_kernel: body.ring_kernel } : {}) } : {}),
        ...(figure ? { figure } : {}),
        ...(erupts ? { eruptions: erupts } : {}),
        pole: z,
      }),
    };
    return {
      scene: { look: "true", items: [item], rings: [], ground: "black", light: { from: sunFrom }, finish: { glare: false }, ...(stars ? { stars } : {}) },
      camera: { forward: [-cam[0], -cam[1], -cam[2]], up: [upRaw[0] / ul, upRaw[1] / ul, upRaw[2] / ul], fovY: FOV, near: dist / 2, far: SKY_FAR },
    };
  }
  // A new turn, look, sky or light draws again, then sharpens at rest.
  $effect(() => {
    void [stage, look, erupts, lon, lat, stars, sunFrom, axes, size, figure, reach, toward, body];
    untrack(() => stage?.invalidate());
  });
</script>

<canvas class="true-globe" bind:this={canvas} data-true-globe={look.surface ? "drawn" : "waiting"} data-true-date={look.date ?? "now"} data-plumes={erupts?.draw.plumes.length ?? 0} data-true-wanted={faceUnder(scene.worlds_then?.[address])?.key ?? "now"} style:width="{size}px" style:height="{size}px"></canvas>

<style>
  /* A square of black space with its sky's stars, as the Body screen draws it (Alex, 2 Dec): cut round, the space a
     little wider than the globe read as a black ring round it, and a ringed world as a small planet in a black disc. */
  .true-globe {
    display: block;
  }
</style>
