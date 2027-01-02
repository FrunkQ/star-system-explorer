<!--
  The Local stars level in True (GZ18): the neighbourhood as light on the one world stage, under LocalMap's own drawing
  (its grid, names, routes and hands), which places its marks by the same camera. The stars are the kernel's, drawn as
  the Grand Zoom draws them on its way through (renderer local-stars.ts, way-stars.ts): the ones round the centre each at
  its own place, the bright ones beyond at theirs, and behind them all the galaxy's own glow and nebulae, from the one sky
  store every True view shares. Parsecs about the centre, along the map's axes. Presentation only.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import type { EyeAt, LevelPicture, WayPlace } from "../../../renderer/src/index.ts";
  import { camAxes, createStage, holdCam, NO_LIGHT, domeFor, starMapFrame, localField, localLight, orbitCamEye, orbitIn, orbitOfPose, poseOfOrbit, skyDome, skyGainOf, wayMeter, type NearStar, type OrbitCam, type Stage, type StageCamera, type StageFrame, type StageScene, type Vec3 } from "../../../renderer/src/index.ts";
  import { GALAXY_TRUE } from "../../../renderer/src/recipes.ts";
  import { constant, exposureScale, eyeAdapts, meteredAt, pictureFrame, pictureNow, SKY_STEPS, skyStore, type CameraMetered, type CameraSetting, type Grade, type KeptSky, type SkyLight, type ViewPort, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    session,
    centre,
    near,
    known,
    cam,
    from = [0, 0, 0],
    limits,
    fov,
    width,
    height,
    middle,
    target,
    camera,
    skyLight,
    grade = null,
    sky: skyOn = true,
    free = false,
    oncam,
    onzoom,
    onpress,
    onturned,
    ongpu,
    onmetered,
    ontimes,
    onshown,
    onport,
    picture = null,
    place = null,
    onarrive,
    onmet,
    closing = null,
  }: {
    session: ViewSession;
    /** The system the map is centred on: whose sky it is, and what the camera's pose is about. */
    centre: string;
    near: readonly NearStar[];
    /** Every star already on the map by its address, however it is drawn there. */
    known: ReadonlySet<string>;
    cam: OrbitCam;
    /** Where a flight has carried the point it goes round, pc. */
    from?: Vec3;
    limits: { pitch: number; near: number; far: number };
    fov: number;
    width: number;
    height: number;
    /** Where the line of sight meets the picture, as shares of it: the middle of what the card leaves clear. */
    middle: readonly [number, number];
    /** The focusable box the hand works the camera on: the map over the picture. */
    target: HTMLElement;
    camera: CameraSetting;
    skyLight: SkyLight;
    /** True: the camera's contrast and filter (renderer grade.ts). */
    grade?: Grade | null;
    sky?: boolean;
    /** Seen from is Free: one finger turns the picture. */
    free?: boolean;
    /** The camera the hand made; `at` where it is set outright (a pose), and any flight is over. */
    oncam: (c: OrbitCam, at?: Vec3) => void;
    /** A notch or a pinch: the map flies there itself. */
    onzoom: (c: OrbitCam, factor: number) => OrbitCam | undefined;
    onpress: (e: PointerEvent) => void;
    onturned: () => void;
    /** Told whether this device draws it: false, and the map draws its own dots. */
    ongpu: (on: boolean) => void;
    onmetered?: (m: CameraMetered | null) => void;
    /** Told how many times longer the neighbourhood's own exposure is than the sky's behind it. */
    ontimes?: (times: number) => void;
    /** Told how clearly each near star shows, 0 (not at all) to 1, in tenths, when any of them changes. */
    onshown?: (shown: ReadonlyMap<string, number>) => void;
    onport?: (p: ViewPort | null) => void;
    /** The one picture behind the levels (renderer stage/level-picture.ts), in place of a canvas of its own: the wheel then
     * goes on out to our galaxy, where it is known where in it this is (`place`). */
    picture?: LevelPicture | null;
    place?: Pick<WayPlace, "pc"> | null;
    /** The wheel brought the camera here from our galaxy. */
    onarrive?: (c: OrbitCam, at: Vec3, system?: string) => void;
    /** It is coming here from another level, as the picture tells it. */
    onmet?: (at: EyeAt) => void;
    /** The campaign system the wheel is going in to, and where it is, pc about the centre. */
    closing?: { system: string; to: Vec3 } | null;
  } = $props();

  let kept = $state.raw<KeptSky | null>(null);
  const opened = pictureNow();
  // Its brightest stars at once, the fainter ones and the glow behind them in the background, as System True asks.
  $effect(() => {
    const sys = centre;
    return untrack(() => {
      kept = skyStore.peek(session, sys) ?? null;
      const heard = (k: KeptSky) => void (sys === centre && (kept = k));
      const stops = [skyStore.read(session, sys, heard, { upTo: SKY_STEPS[0], soon: true }), skyStore.read(session, sys, heard, { dome: true })];
      return () => stops.forEach((stop) => stop());
    });
  });
  const field = $derived(localField(`local:${session.universe.id}:${centre}:${++fields}`, near, skyOn ? kept : null, known));
  const dome = $derived(skyOn && kept ? skyDome(kept, null) : null);

  let canvas: HTMLCanvasElement | undefined = $state();
  let stage = $state.raw<Stage | null>(null);
  let metered = $state.raw<CameraMetered | null>(null);
  let told = 0;
  let saidTimes = 0;
  let saidShown: number[] = [];
  const PC_M = constant("pc");
  /** The camera as it stands in the map's own frame: a flown one is an eye and a line of sight. */
  const whole = (c: OrbitCam): OrbitCam => {
    if (!from.some((x) => x !== 0)) return c;
    const h = holdCam(c).held!;
    return { ...c, held: { ...h, eye: [h.eye[0] + from[0], h.eye[1] + from[1], h.eye[2] + from[2]] } };
  };
  // This frame in our galaxy's: the sky's axes at the place (ui-contract sky-axes.ts), parsecs about it.
  const inGalaxy = $derived(place ? starMapFrame(place.pc) : null);
  let coming = $state.raw<EyeAt | null>(null);
  $effect(() => {
    const [c, f] = [coming, inGalaxy];
    if (!c || !f) return;
    const { cam, lift } = orbitIn(f, c);
    untrack(() => onarrive?.(cam, [0, 0, lift], c.system));
    coming = null;
  });
  const poseFrame = () => ({ about: centre, m_per_unit: PC_M, fovY: fov, frame: "still" as const });

  $effect(() => {
    const el = canvas?.parentElement;
    if (!canvas || !el) return;
    const seat = untrack(() => picture)?.sit(el, {
      level: "local",
      frame: () => inGalaxy,
      look: () => [cam.pan[0] + from[0], cam.pan[1] + from[1], from[2]],
      goal: () => closing?.to ?? null,
      system: () => closing?.system ?? null,
      centre: () => middle,
      arrive: (at) => ((coming = at), onmet?.(at)),
    });
    const st = createStage({
      host: el,
      ...(seat ? { shared: seat } : { canvas }),
      // Over from our galaxy once it stands where that one did, with its stars.
      busy: () => !!coming || !kept,
      size: () => ({ width, height }),
      pixelRatio: "rest",
      fallback: "none",
      onnogpu: () => ongpu(false),
      rest: 0,
      timing: true,
      frame,
      camera: {
        target,
        get: () => cam,
        set: (c) => oncam(c),
        zoom: (c, factor) => onzoom(c, factor),
        limits: () => limits,
        fovY: () => fov,
        touchTurns: () => true,
        // A campaign system is a link of its own: a press on it opens it.
        ignore: "a, button",
        onturned: () => !free && onturned(),
        onpress: (e) => onpress(e),
        toPose: (c) => poseOfOrbit(whole(c), poseFrame()),
        fromPose: (p) => {
          const c = orbitOfPose(p, poseFrame(), limits, { slide: true, hold: true });
          if (typeof c !== "string") untrack(() => oncam(c, [0, 0, 0]));
          return c;
        },
      },
      onstatus: (s) => (s.backend === "webgpu" || s.backend === "webgl2" ? ongpu(true) : seat && s.backend === "canvas2d" && ongpu(false)),
    });
    stage = st;
    st.setQuality({ recipe: GALAXY_TRUE, source: "render.galaxy" });
    untrack(() => onport)?.(st.port);
    return () => {
      untrack(() => onport)?.(null);
      untrack(() => onmetered)?.(null);
      st.dispose();
      stage = null;
    };
  });
  $effect(() => {
    void [stage, field, dome, width, height, middle, fov, camera, skyLight, grade, metered];
    untrack(() => stage?.invalidate());
  });
  $effect(() => {
    void [stage, cam, from];
    untrack(() => stage?.moved());
  });
  // The sky comes up as an eye adapts to it, on the picture's time.
  $effect(() => {
    const k = kept;
    if (!k || !stage) return;
    let cancel = () => {};
    const tick = (t: number) => {
      stage?.invalidate();
      const last = Math.max(0, ...k.steps.map((s) => s.at_ms), k.glow?.at_ms ?? 0);
      if (eyeAdapts(t - last) < 1) cancel = pictureFrame(tick);
    };
    cancel = pictureFrame(tick);
    return () => cancel();
  });

  function frame(fr: StageFrame): { scene: StageScene; camera: StageCamera } | null {
    if (!(width > 0) || !(height > 0)) return null;
    const { f, u } = camAxes(cam);
    const o = orbitCamEye(cam);
    const eye: Vec3 = [o[0] + from[0], o[1] + from[1], o[2] + from[2]];
    const pixel_sr = (fov / Math.max(1, fr.css_h)) ** 2;
    const now = pictureNow();
    const lifted = skyLight === "lifted";
    const light = localLight(field, eye, pixel_sr, lifted ? "lifted" : skyLight === "eye" ? "eye" : "one", now, opened);
    const read = wayMeter(field.all, eye, { forward: f, up: u, fovY: fov, aspect: width / Math.max(1, height) });
    if (read.stars > 0 && (!(told > 0) || Math.abs(Math.log2(read.stars / told)) > 0.1)) {
      told = read.stars;
      const m = meteredAt(told, (fov * 180) / Math.PI);
      untrack(() => ((metered = m), onmetered?.(m)));
    }
    if (Math.abs(Math.log2(Math.max(1e-9, light.times) / Math.max(1e-9, saidTimes))) > 0.2) {
      saidTimes = light.times;
      untrack(() => ontimes?.(light.times));
    }
    const fin = fr.quality?.params["finish"] ?? {};
    // The eye's stars are already at the scale the eye sees points by.
    const exposure = skyLight === "eye" ? 1 : exposureScale(camera, metered?.auto_s, metered?.eye_scale);
    if (onshown) {
      const tenths = Array.from(light.shown, (x) => Math.round(10 * Math.min(1, x * exposure)));
      if (tenths.length !== saidShown.length || tenths.some((x, i) => x !== saidShown[i])) {
        saidShown = tenths;
        untrack(() => onshown(new Map(tenths.map((x, i) => [field.near.address[i]!, x / 10]))));
      }
    }
    return {
      scene: {
        look: "true",
        items: [],
        rings: [],
        lightClouds: light.clouds,
        // The galaxy's glow and nebulae, as far off as any turn of this view can tell.
        ...(dome && kept ? { stars: { key: `local-dome:${dome.key}`, dirs: UP, share: DARK, gain: 1, ...domeFor(dome, skyLight, lifted ? 0 : skyGainOf(light.scale)), dome_weight: kept.glow && kept.glow.at_ms > opened ? eyeAdapts(now - kept.glow.at_ms) : 1 } } : {}),
        space: true,
        ground: NO_LIGHT,
        finish: {
          exposure,
          ...(grade ? { grade } : {}),
          ...(typeof fin["glare_rungs"] === "number" ? { rungs: fin["glare_rungs"] } : {}),
          ...(typeof fin["glare_scale"] === "number" ? { glare_scale: fin["glare_scale"] } : {}),
          ...(fr.quality ? { render_scale: fr.quality.render_scale } : {}),
        },
      },
      camera: { forward: f, up: u, fovY: fov, centre: middle, near: Math.min(1e-2, cam.dist / 100) },
    };
  }
</script>

<script lang="ts" module>
  /** Each field laid is a new one to the picture's buffers. */
  let fields = 0;
  /** The sky's own stars are drawn at their places, so the dome's list of them has one, with no light. */
  const UP = Float32Array.of(0, 0, 1);
  const DARK = new Float32Array(3);
</script>

<canvas bind:this={canvas} hidden={!!picture} style:background={NO_LIGHT} aria-hidden="true" data-local-sky={kept?.done ? (dome ? "whole" : "stars") : kept ? "coming" : "none"} data-local-stars={field.near.n} data-local-beyond={field.all.n - field.near.n}></canvas>

<style>
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
</style>
