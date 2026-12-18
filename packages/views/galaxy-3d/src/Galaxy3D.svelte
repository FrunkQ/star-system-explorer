<!--
  A galaxy in 3D (V9t), for the galaxy chart's 3D and True view styles. The disc is the kernel's: its rings' stars
  and gas, its arm crests, its bulge and bar, bent by the warp and ripples its collisions left (galaxy-marks.ts).
  True draws it in light (galaxy-true.ts) in the chosen band against black space, as layers through the disc's
  thickness with the bulge as a glow; 3D draws the same disc as a diagram on the chart's ground: arm crests, the
  rings' edges and the Sun's orbit. HUD on adds the Sun's orbit and the disc's edge over True. Drawn on the one world
  stage; a device without a GPU draws the face-on picture tilted on a canvas.
-->
<script lang="ts">
  import PictureNotes from "../../../chart-grammar/src/PictureNotes.svelte";
  import { untrack } from "svelte";
  import { basis, createStage, galaxyFace, glowPicture, heightAt, orbitCamEye, orbitOfPose, poseOfOrbit, scarsAt, sheetWeights, zoomCam, type GalaxyBand, type GpuGlow, type GpuSheet, type OrbitCam, type Stage, type StageCamera, type StageFrame, type StageScene, type Vec3 } from "../../../renderer/src/index.ts";
  import { constant, SEEN_ELEVATION, type GalaxyChart, type SeenFrom, type ViewPort, type WireLook } from "../../../ui-contract/src/index.ts";

  let {
    chart,
    look = "true",
    band = "visible",
    seen = "tilted",
    hud = true,
    tier = "gpu-basic",
    onturned,
    reframe = 0,
    wire = null,
    onport,
    place = null,
    near_kpc = null,
    journey = false,
  }: {
    chart: GalaxyChart;
    /** "3d": the chart's diagram turned in 3D; "true": the galaxy in light. */
    look?: "3d" | "true";
    band?: string;
    seen?: SeenFrom;
    hud?: boolean;
    tier?: string;
    onturned?: () => void;
    /** Bumped each time a fixed "Seen from" is picked: the camera goes back to that framing. */
    reframe?: number;
    /** Wireframe (WF2): the disc in this look (wire-look.ts), bent by its scars; null draws the 3D diagram. */
    wire?: WireLook | null;
    /** The camera's port (step E): handed up once the stage is made, null when it goes. */
    onport?: (p: ViewPort | null) => void;
    /** A place in the disc a pose may look at (`look: { at: address }`, galactocentric kpc, z the pole): the grand zoom
     * aims at the star cell its system sits in (place_chain's galaxy rung). The camera slides across the disc to it. */
    place?: { address: string; kpc: Vec3 } | null;
    /** How close the camera may come, kpc. Left out: about a tenth of the disc, the chart's own limit. */
    near_kpc?: number | null;
    /** Carried by a journey (the grand zoom): the picture alone, filling its box, with no zoom buttons or notes (the
     * journey's place line and width line say where it is). */
    journey?: boolean;
  } = $props();

  const isTrue = $derived(look === "true");
  // Mag has no galaxy-wide field drawing yet: True draws Visible and says so.
  const shownBand = $derived<GalaxyBand>(band === "infrared" || band === "ultraviolet" || band === "xray" || band === "radio" ? band : "visible");
  const outer = $derived((chart.rings.at(-1)?.outer_kpc ?? 10) * 1.15);
  const scars = $derived(scarsAt(chart.assembly?.marks ?? [], chart.at_gyr, chart.disc_kpc));

  // The picture, made once per chart, time and band (a few hundred ms), never per frame.
  const PICTURE_PX = 384;
  let pictureVersion = 0;
  const picture = $derived.by(() => {
    if (!isTrue) return null;
    const p = galaxyFace(chart, chart.at_gyr, shownBand, PICTURE_PX);
    pictureVersion++;
    return { p, version: pictureVersion, bulge: p.bulge.level > 0 ? glowPicture(64, p.bulge.rgb, p.bulge.level) : null };
  });
  // The disc's bend from the collisions' marks: heights on a grid over the picture, rebuilt with the marks.
  const GRID = 48;
  let heightVersion = 0;
  const heights = $derived.by(() => {
    const z = new Float32Array((GRID + 1) * (GRID + 1));
    for (let j = 0; j <= GRID; j++) {
      const y = outer - (2 * outer * j) / GRID;
      for (let i = 0; i <= GRID; i++) {
        const x = -outer + (2 * outer * i) / GRID;
        z[j * (GRID + 1) + i] = heightAt(scars, Math.hypot(x, y), Math.atan2(y, x));
      }
    }
    heightVersion++;
    return { z, version: heightVersion };
  });
  // Wireframe's disc (WF2): a polar grid over the disc's edge, each point lifted by the scars' bend, in the disc's own
  // frame (kpc from its centre); its lines are every second ring, every third spoke and the arms.
  const DISC_RINGS = 12;
  const DISC_SPOKES = 36;
  let discVersion = 0;
  const disc = $derived.by(() => {
    const R = chart.rings.at(-1)?.outer_kpc ?? outer;
    const at = (r: number, a: number): [number, number, number] => [r * Math.cos(a), r * Math.sin(a), heightAt(scars, r, a)];
    const positions = new Float32Array((1 + DISC_RINGS * DISC_SPOKES) * 3);
    positions.set(at(0, 0), 0);
    for (let i = 1; i <= DISC_RINGS; i++) for (let k = 0; k < DISC_SPOKES; k++) positions.set(at((i / DISC_RINGS) * R, (k / DISC_SPOKES) * 2 * Math.PI), (1 + (i - 1) * DISC_SPOKES + k) * 3);
    const idx: number[] = [];
    const v = (i: number, k: number) => (i === 0 ? 0 : 1 + (i - 1) * DISC_SPOKES + (k % DISC_SPOKES));
    for (let i = 0; i < DISC_RINGS; i++) for (let k = 0; k < DISC_SPOKES; k++) i === 0 ? idx.push(0, v(1, k), v(1, k + 1)) : idx.push(v(i, k), v(i + 1, k), v(i + 1, k + 1), v(i, k), v(i + 1, k + 1), v(i, k + 1));
    const lines: [number, number, number][][] = [];
    for (let i = 2; i <= DISC_RINGS; i += 2) lines.push(Array.from({ length: 97 }, (_, j) => at((i / DISC_RINGS) * R, (j / 96) * 2 * Math.PI)));
    for (let k = 0; k < DISC_SPOKES; k += 3) lines.push(Array.from({ length: DISC_RINGS + 1 }, (_, i) => at((i / DISC_RINGS) * R, (k / DISC_SPOKES) * 2 * Math.PI)));
    for (const arm of chart.arms) lines.push(arm.map(([r, phi]) => at(r, phi)));
    discVersion++;
    return { positions, index: new Uint32Array(idx), lines, version: discVersion };
  });
  const warped = $derived(scars.warp.rise > 0.005 || scars.ripples.length > 0 || scars.tilt_deg > 0.5);
  const LAYERS = sheetWeights(7);

  // Camera orbiting the galaxy's centre, distances in kpc.
  let yaw = $state(-0.5);
  let pitch = $state(0.55);
  let dist = $state(0);
  // Where the camera's centre has slid across the disc (kpc): only a pose looking at `place` slides it.
  let pan = $state<[number, number]>([0, 0]);
  $effect(() => {
    if (dist === 0) dist = outer * 2;
  });
  // Picking a fixed "Seen from" frames it afresh (height, turn and zoom), even the one already shown.
  $effect(() => {
    const s = seen;
    void reframe;
    if (s !== "free") ((pitch = SEEN_ELEVATION[s]), (yaw = -0.5), (dist = outer * 2), (pan = [0, 0]));
  });
  const MIN = $derived(near_kpc ?? outer * 0.12);
  // A journey carries the camera from the galaxies nearby, where our galaxy is a few hundred kiloparsecs across the
  // picture: the port must honour that width, or the galaxy arrives several times too big and then seems to shrink
  // (GZB1). Hand zooming keeps its own limit.
  const MAX = $derived(outer * (journey ? 200 : 8));
  const zoomBy = (f: number) => (dist = zoomCam({ yaw, pitch, dist, pan }, f, { near: MIN, far: MAX }).dist);
  const eye = $derived<Vec3>(orbitCamEye({ yaw, pitch, dist, pan }));
  const FOV = (45 * Math.PI) / 180;
  const rel = (p: readonly [number, number, number]): Vec3 => [Math.fround(p[0] - eye[0]), Math.fround(p[1] - eye[1]), Math.fround(p[2] - eye[2])];

  let host: HTMLDivElement | undefined = $state();
  let w = $state(0);
  let h = $state(0);
  const token = (name: string, fallback?: string) => {
    if (!host) return "";
    const cs = getComputedStyle(host);
    return cs.getPropertyValue(name).trim() || (fallback ? cs.getPropertyValue(fallback).trim() : "") || cs.color;
  };

  let canvas: HTMLCanvasElement | undefined = $state();
  let canvas2d: HTMLCanvasElement | undefined = $state();
  let stage = $state.raw<Stage | null>(null);
  let using = $state<"gpu" | "canvas" | "">("");
  let reason = $state("");
  // The one world stage (renderer stage/stage.ts): its GPU or, with none (or the canvas tier chosen), the face-on
  // picture tilted on the 2D canvas below.
  $effect(() => {
    const el = canvas?.parentElement;
    if (!canvas || !canvas2d || !el || !host) return;
    const st = createStage({
      host: el,
      canvas,
      canvas2d,
      size: () => ({ width: w, height: h }),
      pixelRatio: () => 1,
      backend: untrack(() => tier) === "canvas" ? "canvas2d" : "auto",
      rest: 0,
      frame,
      paint2d,
      // The one camera controller (renderer stage/control.ts) on the focusable box: drag turns (with a mouse the choice
      // becomes Free), wheel and arrows; and the port, the camera as a pose in metres about the galaxy.
      camera: {
        target: host,
        get: cam,
        set: setCam,
        limits: () => limits,
        fovY: () => FOV,
        touchTurns: () => seen === "free",
        onturned: () => seen !== "free" && onturned?.(),
        ignore: "button, [data-picture-notes]",
        scrolls: "[data-picture-notes]",
        toPose: (c) => poseOfOrbit(c, camFrame()),
        fromPose: (p, now) => {
          const c = orbitOfPose(p, camFrame(), limits, { placeOf: (a) => (place && a === place.address ? place.kpc : null), slide: true });
          // A pose looking at the centre is an orbit about it: the slide goes back to the centre.
          return typeof c === "string" ? c : { ...now, ...c, pan: c.pan ?? [0, 0] };
        },
      },
      onstatus: (s) => {
        using = s.backend === "webgpu" || s.backend === "webgl2" ? "gpu" : s.backend === "canvas2d" ? "canvas" : "";
        reason = s.reason;
      },
    });
    stage = st;
    untrack(() => onport)?.(st.port);
    return () => {
      untrack(() => onport)?.(null);
      st.dispose();
      stage = null;
    };
  });

  /** A circle on the disc, following its bend. */
  function circle(r: number, lift = 0, seg = 128): Vec3[] {
    const out: Vec3[] = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * 2 * Math.PI;
      out.push(rel([r * Math.cos(a), r * Math.sin(a), heightAt(scars, r, a) + lift]));
    }
    return out;
  }
  const armLines = () => chart.arms.map((arm) => arm.map(([r, phi]) => rel([r * Math.cos(phi), r * Math.sin(phi), heightAt(scars, r, phi)])));

  // Anything the picture is built from changed: the stage draws again. The camera moved (a framing, the zoom
  // buttons, the hand, the port): it draws and tells the port's listeners.
  $effect(() => {
    void [stage, w, h, isTrue, picture, heights, hud, chart, shownBand, wire];
    untrack(() => stage?.invalidate());
  });
  $effect(() => {
    void [stage, eye];
    untrack(() => stage?.moved());
  });

  /** The scene for one frame: True's layers of light and bulge glow against black space, or the chart's diagram. */
  function frame(): { scene: StageScene; camera: StageCamera } | null {
    if (w === 0 || h === 0) return null;
    const ink = token("--sse-ink");
    const faint = token("--sse-ink-faint", "--sse-ink-muted");
    const accent = token("--sse-accent");
    const ground = token("--sse-ground", "--sse-ground-raised");
    const { f, u } = basis(eye, [pan[0], pan[1], 0]);
    const camera: StageCamera = { forward: f, up: u, fovY: FOV };
    const sun = chart.sun_radius_kpc > 0 ? [{ points: circle(chart.sun_radius_kpc), colour: accent }] : [];
    if (isTrue && picture) {
      const pic = picture;
      const sheets: GpuSheet[] = LAYERS.map((l, i) => ({
        key: `galaxy:${shownBand}`,
        version: pic.version,
        texture: { width: pic.p.width, data: pic.p.data },
        rel: rel([0, 0, l.z_kpc]),
        half: outer,
        // The layers' light adds up to the face-on picture's.
        weight: Math.min(1, l.weight * 1.2),
        heights: { n: GRID, z: heights.z, version: heights.version * 16 + i },
      }));
      const glows: GpuGlow[] = pic.bulge ? [{ key: `bulge:${shownBand}`, version: pic.version, texture: { width: 64, data: pic.bulge }, rel: rel([0, 0, 0]), radius: 4 * pic.p.bulge.scale_kpc }] : [];
      return { scene: { look: "true", items: [], rings: hud ? [...sun, { points: circle(chart.rings.at(-1)?.outer_kpc ?? outer), colour: faint }] : [], sheets, glows, space: true, ground }, camera };
    }
    if (wire) {
      // Wireframe: the disc as one bent shape (faces for Flat and Flat lit), its rings, spokes and arms as its lines.
      const d = disc;
      return { scene: { look: "lines", items: [], rings: hud ? [...sun] : [], wire: { look: wire, line: ink, shapes: [{ key: "galaxy-disc", version: `${heights.version}|${d.version}`, at: rel([0, 0, 0]), positions: d.positions, index: d.index, lines: d.lines, colour: ink }] }, ground }, camera };
    }
    // 3D: the chart's diagram turned, on the theme's ground.
    const edges = chart.rings.filter((_, i) => i % 4 === 3).map((g) => ({ points: circle(g.outer_kpc), colour: faint }));
    return { scene: { look: "shaded", items: [], rings: [...armLines().map((points) => ({ points, colour: ink })), ...(hud ? [...edges, ...sun] : [])], ground }, camera };
  }

  /** No GPU: the face-on picture (or the arm crests) tilted on a canvas; the warp is not drawn. */
  function paint2d(g: CanvasRenderingContext2D, _f: StageFrame, scene: StageScene) {
    const c = g.canvas;
    const ink = token("--sse-ink");
    const accent = token("--sse-accent");
    const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = scene.ground;
    g.fillRect(0, 0, w, h);
    const k = (Math.min(w, h) / 2 / Math.tan(FOV / 2)) / dist;
    g.translate(w / 2, h / 2);
    g.scale(1, Math.max(0.02, Math.sin(pitch)));
    g.rotate(-yaw - Math.PI / 2);
    if (isTrue && picture) {
      const off = document.createElement("canvas");
      off.width = off.height = picture.p.width;
      off.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(picture.p.data), picture.p.width, picture.p.width), 0, 0);
      g.globalCompositeOperation = "lighter";
      g.drawImage(off, -outer * k, -outer * k, 2 * outer * k, 2 * outer * k);
    } else {
      g.strokeStyle = ink;
      g.lineWidth = 1;
      for (const arm of chart.arms) {
        g.beginPath();
        arm.forEach(([r, phi], i) => (i ? g.lineTo(r * k * Math.cos(phi), -r * k * Math.sin(phi)) : g.moveTo(r * k * Math.cos(phi), -r * k * Math.sin(phi))));
        g.stroke();
      }
    }
    if (hud && chart.sun_radius_kpc > 0) {
      g.strokeStyle = accent;
      g.beginPath();
      g.arc(0, 0, chart.sun_radius_kpc * k, 0, 2 * Math.PI);
      g.stroke();
    }
  }

  // The camera as the one controller and the port see it (renderer stage/control.ts, stage/port.ts).
  const limits = $derived({ pitch: 1.5, near: MIN, far: MAX });
  const cam = (): OrbitCam => ({ yaw, pitch, dist, pan: [pan[0], pan[1]] });
  const setCam = (o: OrbitCam) => ((yaw = o.yaw), (pitch = o.pitch), (dist = o.dist), (pan = [o.pan[0], o.pan[1]]));
  /** A kiloparsec in metres (IAU 2015 B2: the parsec from the astronomical unit). */
  const KPC_M = 1e3 * constant("pc");
  const camFrame = () => ({ about: chart.halo, m_per_unit: KPC_M, fovY: FOV, frame: "still" as const });

  const bandWords = $derived(
    !isTrue
      ? ""
      : band === "mag"
        ? "The galaxy's magnetic field is not drawn yet: this is Visible light."
        : (picture?.p.words ?? ""),
  );
  const marksWords = $derived(warped ? "The disc is bent by the marks its collisions left (warp, ripples and tilt), drawn to the kernel's record." : "");
</script>

<!-- The canvas takes drag, wheel and arrow keys to turn the galaxy; the zoom buttons are the controls. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="g3d"
  class:true-look={isTrue}
  bind:this={host}
  role="application"
  aria-roledescription="3D galaxy"
  aria-label={`The galaxy in ${isTrue ? "True" : wire ? "Wireframe" : "3D"}, ${shownBand === "visible" ? "visible light" : shownBand}`}
  tabindex="0"
  style:touch-action={seen === "free" ? "none" : "pan-y"}
  data-galaxy-3d
  data-tier={using}
  data-look={isTrue ? "true" : wire ? "wireframe" : "3d"}
  data-wire={wire ?? undefined}
  data-band={isTrue ? shownBand : "chart"}
  data-seen={seen}
  data-hud={hud ? "on" : "off"}
  data-warped={warped ? "yes" : "no"}
  data-journey={journey ? "" : undefined}
>
  <div class="stage" bind:clientWidth={w} bind:clientHeight={h}>
    <canvas bind:this={canvas} class="gpu" class:off={using !== "gpu"} aria-hidden="true"></canvas>
    <canvas bind:this={canvas2d} class="c2d" class:off={using !== "canvas"} aria-hidden="true"></canvas>
    {#if !journey}
      <div class="zoom" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom in" onclick={() => zoomBy(1 / 1.25)}>+</button>
        <button type="button" aria-label="Zoom out" onclick={() => zoomBy(1.25)}>−</button>
      </div>
      <PictureNotes id="g3d-notes">
        <span>Drawn with {using === "gpu" ? reason : using === "canvas" ? `Canvas 2D (${reason}); the disc is drawn flat, without its bend` : "…"}.</span>
        {#if bandWords}<span data-galaxy-band={shownBand}>{bandWords}</span>{/if}
        {#if isTrue}<span>Its stars and gas ring by ring, arms, bulge and bar from the kernel at {chart.at_gyr.toFixed(1)} Gyr; arm widths, clouds, the bar's shape and the bulge's size are stand-ins (fudge register).</span>{/if}
        {#if marksWords}<span data-galaxy-warp>{marksWords}</span>{/if}
        {#if hud && chart.sun_radius_kpc > 0}<span>The coloured circle is the Sun's distance from the centre, {chart.sun_radius_kpc.toFixed(1)} kpc.</span>{/if}
      </PictureNotes>
    {/if}
  </div>
</div>

<style>
  .g3d {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--sse-ground);
    outline: none;
  }
  .stage {
    position: relative;
    flex: 1;
    min-height: 280px;
    overflow: hidden;
    cursor: grab;
  }
  .g3d[data-journey] .stage {
    min-height: 0;
    cursor: default;
  }
  .g3d:focus-visible {
    box-shadow: inset 0 0 0 2px var(--sse-accent);
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  canvas.off {
    display: none;
  }
  .zoom {
    position: absolute;
    right: 8px;
    top: 8px;
    display: flex;
    gap: 0;
  }
  .zoom button {
    font: inherit;
    width: 32px;
    height: 32px;
    border: 1px solid var(--sse-rule);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    cursor: pointer;
  }
</style>
