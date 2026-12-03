<!--
  A world's globe drawn as the system chart's True draws it (world pictures, "one picture, drawn once"; Alex, 2 Dec:
  Callisto's card globe "should be identical" to the main view). The look is the shared store's (true-store.ts), the
  same faces, finer ground, clouds, air and shape the main view wears, through the same door (renderer true-body.ts
  `trueLook`) and the same GPU drawing and finish (gpu.ts), in the system's own frame: lit from where its star really
  is, its sky's stars behind it as True has them. The card turns it (lon, lat about its own axes); at rest a few
  jittered frames sharpen its edges. Presentation only: it reads nothing from the kernel itself.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { trueLook, starsBehind, skyDome, longDome, domeGain, longGain, startGpu, type Gpu, type SmallFigure, type Vec3 } from "../../../renderer/src/index.ts";
  import { halton } from "../../../renderer/src/photograph.ts";
  import { skyStore, type KeptSky, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { fromSystemScene, placedBodies } from "../../system-3d/src/bodies.ts";
  import { onTrue, trueAirs, trueSurfaces } from "./true-store.ts";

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

  /** Jittered frames drawn at rest to sharpen the edges (the finish's running mean). */
  const REST_FRAMES = 8;
  /** The camera's field, radians, and how much of it the globe spans. */
  const FOV = 0.5;
  const FILL = 0.9;

  const key = $derived(`${scene.system}|${address}`);
  // The store's entry, followed: a finer ground laid on in the main view shows here too.
  let version = $state(0);
  $effect(() => {
    const k = key;
    return onTrue(k, () => version++);
  });
  const look = $derived.by(() => {
    void version;
    const t = trueSurfaces.get(key);
    return { surface: t && typeof t !== "string" ? t : null, air: trueAirs.get(key) ?? null };
  });

  // The world's axes and where its star is, in the system's frame (the scene's `orbit.axes`; the star at the origin).
  const sub = $derived(scene.subjects.find((s) => s.address === address));
  const axes = $derived.by((): [Vec3, Vec3, Vec3] => {
    const a = sub?.orbit?.axes;
    const e0: Vec3 = a ? [a[0][0], a[0][1], a[0][2]] : [1, 0, 0];
    const z: Vec3 = a ? [a[1][0], a[1][1], a[1][2]] : [0, 0, 1];
    const e1: Vec3 = [z[1] * e0[2] - z[2] * e0[1], z[2] * e0[0] - z[0] * e0[2], z[0] * e0[1] - z[1] * e0[0]];
    return [e0, e1, z];
  });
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
  // How far out it reaches, in its radii: a ringed world is framed whole, rings and all.
  const reach = $derived(Math.max(1, ...(body?.rings ?? []).map((r) => (radius_m ? r.outer_m / radius_m : 1))));

  // The sky's stars from this system, as True has them (the one sky store), read once the globe has drawn.
  let sky = $state<KeptSky | null>(null);
  let drawnOnce = $state(false);
  $effect(() => {
    const sys = scene.system;
    const go = drawnOnce;
    return untrack(() => {
      const kept = skyStore.peek(ctx.session, sys);
      if (kept?.observer === sys) sky = kept;
      if (!go || (kept?.observer === sys && kept.galaxies)) return;
      return skyStore.read(ctx.session, sys, (k) => void (scene.system === sys && (sky = k)), { dome: true });
    });
  });
  const stars = $derived.by(() => {
    if (!sky || sky.points.n === 0) return null;
    const base = { key: `${sky.key}|${sky.points.n}`, ...starsBehind(sky) };
    const gain = longGain(base.share, FOV / size);
    const dome = sky.glow ? skyDome(sky) : null;
    const d = dome ? longDome(dome) : null;
    return { ...base, gain, ...(d ? { dome: d, dome_gain: domeGain(d, gain) } : {}) };
  });

  let canvas = $state<HTMLCanvasElement | undefined>();
  let gpu = $state.raw<Gpu | null>(null);
  $effect(() => {
    const c = canvas;
    if (!c) return;
    let live = true;
    let made: Gpu | null = null;
    void startGpu(c).then((g) => {
      if (!live) return void g?.dispose();
      if (!g) return void onnogpu?.();
      made = g;
      gpu = g;
    });
    return () => {
      live = false;
      made?.dispose();
      gpu = null;
    };
  });

  const px = $derived(Math.max(1, Math.round(size * (typeof devicePixelRatio === "number" ? Math.min(2, devicePixelRatio) : 1))));
  let frame = 0;
  let k = 0;
  function draw() {
    frame = 0;
    const g = gpu;
    const c = canvas;
    const s = look.surface;
    if (!g || !c || !s) return;
    if (c.width !== px) c.width = c.height = px;
    const [e0, e1, z] = axes;
    const a = look.air;
    const lo = (lon * Math.PI) / 180;
    const la = (lat * Math.PI) / 180;
    // The camera about the world's own axes; looking at it, its north up.
    const cam: Vec3 = [0, 1, 2].map((i) => Math.cos(la) * Math.cos(lo) * e0[i]! + Math.cos(la) * Math.sin(lo) * e1[i]! + Math.sin(la) * z[i]!) as Vec3;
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
        pole: z,
      }),
    };
    g.draw({
      items: [item],
      rings: [],
      forward: [-cam[0], -cam[1], -cam[2]],
      up: [upRaw[0] / ul, upRaw[1] / ul, upRaw[2] / ul],
      fovY: FOV,
      width: px,
      height: px,
      ground: "black",
      light: { from: sunFrom },
      near: 0.05,
      far: 100 * reach,
      finish: { glare: false, accumulate: k },
      ...(k > 0 ? { jitter: [halton(k, 2) - 0.5, halton(k, 3) - 0.5] as [number, number] } : {}),
      ...(stars ? { stars } : {}),
    });
    drawnOnce = true;
    if (++k < REST_FRAMES) frame = requestAnimationFrame(draw);
  }
  // A new turn, look, sky or light draws again from the first frame, then sharpens at rest.
  $effect(() => {
    void [gpu, look, lon, lat, stars, sunFrom, axes, px, figure, reach, toward, body];
    untrack(() => {
      k = 0;
      if (!frame) frame = requestAnimationFrame(draw);
    });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
  });
</script>

<canvas class="true-globe" bind:this={canvas} data-true-globe={look.surface ? "drawn" : "waiting"} style:width="{size}px" style:height="{size}px"></canvas>

<style>
  .true-globe {
    display: block;
    border-radius: 50%;
  }
</style>
