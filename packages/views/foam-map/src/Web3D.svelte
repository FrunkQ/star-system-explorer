<!--
  The cosmic web in 3D (V9w), for the foam map's 3D and True view styles. A cube of the kernel's web: every parcel
  of matter where the truncated Zel'dovich step has moved it. 3D draws the parcels as dots on the chart's ground,
  coloured by the place they started in (voids faint, sheets, filaments, knots in the accent). True shows what
  shines: the galaxies in the cube (the kernel's haloes moved by the same step, each lit by its own stars and star
  formation), so the web is traced by its galaxies as a survey sees it; until they arrive, the parcels glow as
  stand-in light. HUD on in True adds the dark matter as a faint guide. It turns slowly on its own (the depth
  reads from the motion) until it is dragged. HUD on adds the cube's edges. Drawn on the one world stage; a device
  without a GPU draws the dots turned on a canvas.
-->
<script lang="ts">
  import { SYSTEM_TRUE } from "../../../renderer/src/recipes.ts";
  import PictureNotes from "../../../chart-grammar/src/PictureNotes.svelte";
  import { untrack } from "svelte";
  import { AUTO_DIM_FLOOR, basis, createStage, cubeEdges, mixCss, orbitOfPose, poseOfOrbit, SPACE_CSS, SPACE_MARK_CSS, starCss, webThreads, webGlow, webLights, webMarks, webParcelLevels, webLightCloud, webGlowMeter, WEB_GLOW, webLensLight, sliceDepth, lifeLayer, strandCloud, strandMeter, closingIn, holdCam, LEVEL_WIDTHS, WEB_LIFE, WEB_STRANDS, longTimeWords, WEB_DARK_GLOW, WEB_LEVEL_INK, WEB_LIGHT_K, zoomCam, type GpuDots, type LevelPicture, type LightCloud, type OrbitCam, type SharedSeat, type Stage, type StageCamera, type StageFrame, type StageScene, type Vec3, type WebKind, type WebLens } from "../../../renderer/src/index.ts";
  import { adaptedKey, constant, HUMAN_EYE, meteredAt, SEEN_ELEVATION, WEB_CUBE_FOV, sayNumber, webId, type SeenFrom, type CameraMetered, type ViewPort, type WireLook, type WebCube, type WebGalaxies, type WebStrands } from "../../../ui-contract/src/index.ts";

  let {
    cube,
    galaxies = null,
    look = "3d",
    seen = "tilted",
    hud = true,
    edges,
    shrink = 1,
    tier = "gpu-basic",
    onturned,
    reframe = 0,
    aim = null,
    inner = null,
    wire = null,
    onport,
    exposure = 1,
    onmetered,
    lens = null,
    marks: markLens = false,
    strands = null,
    strandHaloes = null,
    onplace,
    chosen = null,
    home = null,
    route = null,
    onpick,
    ondrawn,
    shared = null,
    picture = null,
    level = "web",
    homeAt = null,
    through = false,
    reading = false,
    fov = picture ? (45 * Math.PI) / 180 : WEB_CUBE_FOV,
  }: {
    cube: WebCube;
    /** The cube's galaxies (True's light), once they are read. */
    galaxies?: WebGalaxies | null;
    look?: "3d" | "true";
    seen?: SeenFrom;
    hud?: boolean;
    /** The cube's edges (the HUD's Grid and scale rings). Left out: with the HUD. True's faint dark matter stays with `hud`. */
    edges?: boolean;
    /** Real: the cube at its size then (the scale factor); Readable: comoving, 1. */
    shrink?: number;
    tier?: string;
    onturned?: () => void;
    /** Bumped each time a fixed "Seen from" is picked: the camera goes back to that framing. */
    reframe?: number;
    /**
     * The journey port (grand zoom GZ8): while a journey travels through the web, the camera it puts here, in the
     * cube's own units (comoving Mpc, absolute like the cube's centre). Set: the cube does not turn by itself, takes no
     * drag, and draws only the picture (no buttons, no note), so it can be cross-faded with the level below.
     * `about`: the place it travels to, where the camera looks beside it (a cinematic path); left out, the target.
     * `slice`: the side the strands' soft slice faces (a unit direction); left out, the eye.
     */
    aim?: { eye: Vec3; target: Vec3; about?: Vec3; slice?: Vec3 } | null;
    /**
     * On a journey, at the seam to the galaxies nearby: the galaxies within `radius_mpc` of the journey's target are
     * drawn at `alpha` of their light (the level below draws those, from its catalogue), the rest at full light, so
     * the web past the level below stays behind it as a backdrop. Absent: every galaxy at full light.
     */
    inner?: { radius_mpc: number; alpha: number } | null;
    /** Wireframe (WF2): the web in this look (wire-look.ts), its threads drawn as the bent grid; null draws 3D. */
    wire?: WireLook | null;
    /** The camera's port (step E): handed up once the stage is made, null when it goes. */
    onport?: (p: ViewPort | null) => void;
    /** True: the camera's brightness over auto's own (ui-contract camera.ts `exposureScale`), in the shared finish. */
    exposure?: number;
    /** True: what the camera's meter reads of the web's light (its auto shutter), as the view turns; null off True. */
    onmetered?: (read: CameraMetered | null) => void;
    /** True's lens (renderer web-lenses.ts, HUD elements Structures and Life): the light recoloured by where its matter
     * is, or brightened by where life is likelier; null: the light as it is. */
    lens?: WebLens | null;
    /** With the structure lens: groups and clusters marked by a haze their own size (the life lens leaves them unmarked). */
    marks?: boolean;
    /** True through the Dark matter and gas lens (renderer web-strands.ts): the cube with its fine strands, and the haloes
     * on them once they are read. Null: the web's own light. */
    strands?: WebStrands | null;
    strandHaloes?: WebGalaxies | null;
    /** The camera has slid and come to rest over this place (comoving Mpc, absolute): the strands round it are wanted. */
    onplace?: (at: [number, number, number]) => void;
    /** Galaxies marked on the picture, by address: the one picked, and home. */
    chosen?: string | null;
    home?: string | null;
    /** The Grand Zoom's way to home along the strands (comoving Mpc), drawn as a dashed line. */
    route?: readonly (readonly [number, number, number])[] | null;
    /** A press on the picture picked this galaxy (its address), or none. Absent: a press picks nothing. */
    onpick?: (address: string | null) => void;
    /** The first picture is on the screen (its shaders built, or drawn on the canvas). */
    ondrawn?: () => void;
    /** Its place in a picture shared with other levels (renderer stage/shared.ts), in place of a canvas of its own. */
    shared?: SharedSeat | null;
    /** The one picture behind the levels (renderer stage/level-picture.ts), in place of a canvas of its own: the wheel then
     * goes on past this level's ends, and zooming in closes on home. */
    picture?: LevelPicture | null;
    level?: "web" | "filament";
    /** Where home is drawn in the cube (comoving Mpc, absolute), where the wheel may leave for it: at today, once read. */
    homeAt?: Vec3 | null;
    /** The matter lens is what this opens on, whether or not its strands are read yet: it is framed for them. */
    through?: boolean;
    /** What it is to show is still being read. */
    reading?: boolean;
    /** The field of view across the height, radians. */
    fov?: number;
  } = $props();

  const isTrue = $derived(look === "true");
  /** What the stage draws with, once it is up. */
  let using = $state<"gpu" | "canvas" | "">("");
  const levels = $derived(webParcelLevels(cube.volume, shrink));
  // Wireframe's threads: built once per cube and scale, only while Wireframe is shown.
  const threads = $derived(wire ? webThreads(cube.volume, shrink) : null);
  const marks = $derived(!isTrue && galaxies ? webMarks(galaxies.galaxies, cube.volume, shrink) : []);
  const marked = $derived(marks.reduce((a, m) => a + m.points.length, 0));
  const half = $derived(cube.volume.extent / 2);
  const lights = $derived(isTrue && galaxies ? webLights(galaxies.galaxies, cube.volume, shrink) : null);
  // On a journey's seam to the galaxies nearby: how many of the cube's lit galaxies lie within their reach.
  const innerCount = $derived.by(() => {
    if (!inner || !aim || !lights) return undefined;
    const r2 = inner.radius_mpc ** 2;
    let k = 0;
    for (const g of lights) for (const p of g.points) if ((p[0] - innerAt[0]) ** 2 + (p[1] - innerAt[1]) ** 2 + (p[2] - innerAt[2]) ** 2 <= r2) k++;
    return k;
  });
  const lit = $derived(lights ? lights.reduce((a, g) => a + g.points.length, 0) : 0);
  // True on the GPU: the web's own light (renderer web-light.ts) in real units, the galaxies as points and the light
  // below them as glow along the matter, metered by the camera. Built once per cube, galaxies and scale.
  const cloud = $derived(isTrue && !wire ? webLightCloud(cube.volume, galaxies?.galaxies ?? null, shrink) : null);
  let cloudGen = 0;
  const cloudKey = $derived(cloud ? `web-light:${++cloudGen}` : "");
  // Through a lens: the same emitters recoloured (and with Structures, the groups and clusters marked), built once per
  // light and lens.
  const lensed = $derived(cloud && lens ? webLensLight(cloud, cube.volume, galaxies?.galaxies ?? null, lens, shrink, markLens) : null);
  // The Dark matter and gas lens: two layers of the same cube, in place of the light. A device with no GPU keeps the light.
  const matter = $derived(isTrue && !wire && strands && using === "gpu" ? strandCloud(strands, strandHaloes?.galaxies ?? [], shrink) : null);
  const life = $derived(matter && strands && strandHaloes && lens === "life" ? lifeLayer(strands.centre, strands.extent, strandHaloes.galaxies, shrink) : null);
  let matterGen = 0;
  const matterKey = $derived(matter ? `web-matter:${++matterGen}` : "");
  let lensGen = 0;
  const lensKey = $derived(lensed ? `web-lens:${lens}:${++lensGen}` : "");
  // What the meter last read (cd/m²): the frame's scale puts it at middle grey; told upward when it moves a tenth of a stop.
  let La = $state(0);
  let toldLa = 0;

  // Camera orbiting the cube's centre, distances in Mpc (comoving, so the camera stays put as Real shrinks it).
  let yaw = $state(-0.6);
  let pitch = $state(0.45);
  let dist = $state(0);
  // Where the camera's middle has slid to across the cube's plane, Mpc comoving from the cube's centre (Alex, 23 Dec 2026:
  // "can you pan and tilt it and look around?"). Through the matter lens it goes anywhere, for strands are read round it;
  // any other picture has only the cube, so it stays over that.
  let pan = $state<[number, number]>([0, 0]);
  const reach = $derived(strands && matter ? Infinity : half / shrink);
  const slid = $derived<[number, number]>([Math.max(-reach, Math.min(reach, pan[0])), Math.max(-reach, Math.min(reach, pan[1]))]);
  $effect(() => {
    const to: [number, number, number] = [centre[0] + slid[0], centre[1] + slid[1], centre[2] + lift];
    if (!matter || aim) return;
    const t = setTimeout(() => untrack(() => onplace)?.(to), 250);
    return () => clearTimeout(t);
  });
  // How far off the cube's middle plane it looks: home is off it, and zooming in closes on home.
  let lift = $state(0);
  // Slid along by hand, it stays over what it was slid to.
  let byHand = $state(false);
  const slidMpc = $derived(Math.hypot(slid[0], slid[1]));
  // How far off each picture is framed: the whole cube, or through the matter lens its soft middle slice, filling the view.
  const framing = $derived(half * (matter || through ? 2.4 : 4.2));
  // A new cube size, or the lens going on or off, keeps the same view of it.
  let framed = 0;
  $effect(() => {
    const to = framing;
    if (framed !== to) ((dist = framed > 0 ? untrack(() => dist) * (to / framed) : to), (framed = to));
  });
  // Picking a fixed "Seen from" frames it afresh (height, turn and zoom), even the one already shown.
  $effect(() => {
    const s = seen;
    void reframe;
    if (s !== "free") ((pitch = SEEN_ELEVATION[s]), (yaw = -0.6), (pan = [0, 0]), (lift = 0), (byHand = false), (dist = untrack(() => framing)));
  });
  /** The distance off that shows this width, Mpc. */
  const offFor = (width: number) => width / 2 / Math.tan(FOV / 2);
  const end = $derived(LEVEL_WIDTHS.find((l) => l.level === level)!);
  // Where the wheel goes on to another level, this one reaches a little past where it gives way.
  const goesOn = $derived(!!picture && !!homeAt && shrink === 1);
  const MIN = $derived(goesOn ? Math.min(half * 0.3, offFor(end.down! * 0.9)) : half * 0.3);
  const MAX = $derived(goesOn && end.up ? Math.max(half * 10, offFor(end.up * 1.1)) : half * 10);
  /** The wheel's and the buttons' zoom: closing on home as it comes in, unless the hand has slid it elsewhere. */
  function zoomed(o: OrbitCam, factor: number): OrbitCam {
    const to = zoomCam(o, factor, { near: MIN, far: MAX });
    if (!goesOn || byHand || !homeAt) return to;
    const h: Vec3 = [homeAt[0] - centre[0], homeAt[1] - centre[1], homeAt[2] - centre[2]];
    const off = closingIn([o.pan[0] - h[0], o.pan[1] - h[1], lift - h[2]], o.dist, to.dist, offFor(end.down!));
    lift = h[2] + off[2];
    return { ...to, pan: [h[0] + off[0], h[1] + off[1]] };
  }
  const zoomBy = (f: number) => (put(zoomed(cam(), f)), picture?.zoomed());
  // Without a journey the camera orbits the cube's middle; on one it is wherever the journey puts it, about home.
  const centre = $derived<Vec3>([cube.volume.centre[0], cube.volume.centre[1], cube.volume.centre[2]]);
  const lookAt = $derived<Vec3>(aim ? [aim.target[0] - centre[0], aim.target[1] - centre[1], aim.target[2] - centre[2]] : [slid[0] * shrink, slid[1] * shrink, lift]);
  // What the journey travels to: the light round it is the level below's to take over (`inner`).
  const innerAt = $derived<Vec3>(aim?.about ? [aim.about[0] - centre[0], aim.about[1] - centre[1], aim.about[2] - centre[2]] : lookAt);
  const eye = $derived<Vec3>(aim ? [aim.eye[0] - centre[0], aim.eye[1] - centre[1], aim.eye[2] - centre[2]] : [lookAt[0] + dist * Math.cos(pitch) * Math.cos(yaw), lookAt[1] + dist * Math.cos(pitch) * Math.sin(yaw), lookAt[2] + dist * Math.sin(pitch)]);
  const FOV = $derived(fov);
  const rel = (p: readonly [number, number, number]): Vec3 => [Math.fround(p[0] - eye[0]), Math.fround(p[1] - eye[1]), Math.fround(p[2] - eye[2])];

  // A slow turn so the depth reads, until the viewer takes hold (or asks for less motion): the stage runs on while it
  // turns, and each frame moves the turn on by the time since the last.
  let spinning = $state(true);
  const stillMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const turning = () => spinning && !stillMotion && !aim;
  let lastTurn = 0;

  let host: HTMLDivElement | undefined = $state();
  let box: HTMLDivElement | undefined = $state();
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
  let reason = $state("");
  // The one world stage (renderer stage/stage.ts): its GPU, or the same layers projected by hand on the 2D canvas.
  $effect(() => {
    const front = untrack(() => picture);
    const seat = untrack(() => (front && box ? front.sit(box, { level, frame: () => (goesOn && homeAt ? { home: [homeAt[0] - centre[0], homeAt[1] - centre[1], homeAt[2] - centre[2]], m_per_unit: MPC_M } : null), look: () => lookAt, tips: () => !isTrue && !wire, arrive }) : shared));
    const el = seat ? host : canvas?.parentElement;
    if (!el || !host || (!seat && (!canvas || !canvas2d))) return;
    const st = createStage({
      host: el,
      ...(seat ? { shared: seat } : { canvas: canvas!, canvas2d: canvas2d! }),
      size: () => ({ width: w, height: h }),
      pixelRatio: "rest",
      backend: untrack(() => tier) === "canvas" ? "canvas2d" : "auto",
      animate: turning,
      rest: 0,
      busy: () => reading,
      frame,
      paint2d,
      // The one camera controller (renderer stage/control.ts) on the focusable box: drag turns (with a mouse the choice
      // becomes Free), wheel and arrows, none while a journey carries the camera; and the port, the camera as a pose in
      // metres about the cube's centre (comoving).
      camera: {
        target: host,
        get: cam,
        set: setCam,
        limits: () => limits,
        fovY: () => FOV,
        enabled: () => !aim,
        touchTurns: () => seen === "free",
        onturned: () => seen !== "free" && onturned?.(),
        onpress: (e) => untrack(() => onpick)?.(galaxyAt(e.clientX, e.clientY)),
        ignore: "button, [data-picture-notes]",
        scrolls: "[data-picture-notes]",
        zoom: zoomed,
        toPose: (c) => (aim ? null : poseOfOrbit(lift ? lifted(c) : c, camFrame())),
        fromPose: (p, now) => {
          if (aim) return "a journey is carrying this view's camera";
          const c = orbitOfPose(p, camFrame(), limits, { slide: true });
          if (typeof c === "string") return c;
          (lift = 0), (byHand = Math.hypot(...(c.pan ?? [0, 0]).map((x) => x ?? 0)) > 0);
          return { ...now, ...c, pan: c.pan ?? [0, 0] };
        },
      },
      onstatus: (s) => {
        using = s.backend === "webgpu" || s.backend === "webgl2" ? "gpu" : s.backend === "canvas2d" ? "canvas" : "";
        reason = s.reason;
      },
    });
    stage = st;
    untrack(() => onport)?.(st.port);
    void st.port.settled("rough").then(() => stage === st && untrack(() => ondrawn)?.());
    return () => {
      untrack(() => onport)?.(null);
      st.dispose();
      stage = null;
    };
  });
  // Anything the picture is built from changed (the turn starting again among it): the stage draws again.
  $effect(() => {
    void [stage, w, h, lookAt, isTrue, levels, lights, marks, hud, edges, shrink, inner, spinning, wire, threads, cloud, exposure, lensed, matter, life];
    untrack(() => stage?.invalidate());
  });
  // The camera moved (the slow turn, a framing, the zoom buttons, the hand, the port): it draws and tells the port.
  $effect(() => {
    void [stage, eye];
    untrack(() => stage?.moved());
  });

  const LIGHT = starCss(WEB_LIGHT_K);
  const sciMass = (m: number) => sayNumber(m, 2);
  const total = $derived(levels.reduce((a, g) => a + g.points.length, 0));

  // What is drawn, as layers of alike dots in display units: the GPU and the canvas draw the same list.
  type Layer = { points: Vec3[]; colour: string; glow?: number; size: number };
  function layersNow(): { layers: Layer[]; ground: string; edgeColour: string; hs: number } {
    const colours: Record<WebKind, string> = {
      void: token("--sse-ink-faint", "--sse-ink-muted"),
      sheet: token("--sse-ink-muted"),
      filament: token("--sse-ink"),
      knot: token("--sse-accent"),
    };
    const ground = token("--sse-ground", "--sse-ground-raised");
    const edgeColour = isTrue ? token("--sse-ink-faint", "--sse-ink-muted") : token("--sse-rule", "--sse-ink-faint");
    const hs = half * shrink;
    const layers: Layer[] = [];
    if (isTrue) {
      if (matter) {
        // Its own two layers are the picture.
      } else if (cloud && using === "gpu") {
        if (hud) for (const g of levels) layers.push({ points: g.points, colour: colours.sheet, glow: WEB_DARK_GLOW * WEB_LEVEL_INK[g.level]!, size: 1 });
      } else if (lights) {
        if (hud) for (const g of levels) layers.push({ points: g.points, colour: colours.sheet, glow: WEB_DARK_GLOW * WEB_LEVEL_INK[g.level]!, size: 1 });
        for (const g of lights) {
          if (!inner || !aim) {
            layers.push({ points: g.points, colour: starCss(g.colour_k), glow: g.glow, size: g.size });
            continue;
          }
          // Split by distance from the journey's target: the near ones fade as the level below takes them over.
          const r2 = inner.radius_mpc * inner.radius_mpc;
          const near: Vec3[] = [];
          const far: Vec3[] = [];
          for (const p of g.points) ((p[0] - innerAt[0]) ** 2 + (p[1] - innerAt[1]) ** 2 + (p[2] - innerAt[2]) ** 2 <= r2 ? near : far).push(p);
          if (far.length) layers.push({ points: far, colour: starCss(g.colour_k), glow: g.glow, size: g.size });
          if (near.length && inner.alpha > 0.002) layers.push({ points: near, colour: starCss(g.colour_k), glow: g.glow * inner.alpha, size: g.size });
        }
      } else for (const g of levels) layers.push({ points: g.points, colour: LIGHT, glow: webGlow(total) * (0.4 + 0.6 * WEB_LEVEL_INK[g.level]!), size: 1.5 });
    } else {
      // Fainter to stronger, so the dense are drawn over the sparse.
      for (const g of [...levels].sort((x, y) => x.level - y.level))
        layers.push({ points: g.points, colour: mixCss(ground, colours[g.kind], WEB_LEVEL_INK[g.level]!), size: (g.level >= 2 ? 1.5 : 1) + (g.kind === "knot" ? 1 : 0) });
      for (const m of marks) layers.push({ points: m.points, colour: m.name === "galaxy" ? colours.filament : colours.knot, size: m.size });
    }
    return { layers, ground, edgeColour, hs };
  }

  /** The scene for one frame: the layers as dots, the cube's edges with HUD on. */
  function frame(f: StageFrame): { scene: StageScene; camera: StageCamera } | null {
    if (w === 0 || h === 0) return null;
    if (turning()) {
      if (lastTurn) yaw += ((f.now - lastTurn) / 1000) * 0.12;
      lastTurn = f.now;
    } else lastTurn = 0;
    const { layers, ground, edgeColour, hs } = layersNow();
    const { f: fw, u } = basis(eye, lookAt);
    const rings = (edges ?? hud) ? cubeEdges(hs).map((e) => ({ points: e.map(rel), colour: edgeColour })) : [];
    if (wire && threads) {
      // Wireframe: the threads matter has fallen into (the bent grid between filament and knot parcels), the knots'
      // own joins in the knot ink, the galaxies marked where they are read; the cube's edges with the HUD.
      const ink = token("--sse-ink");
      const knot = token("--sse-accent");
      return {
        scene: {
          look: "lines",
          items: [],
          rings,
          dots: marks.map((m) => ({ points: m.points.map(rel), colour: m.name === "galaxy" ? ink : knot, size: m.size })),
          wire: { look: wire, line: ink, lines: [{ lines: threads.threads.map((l) => l.map(rel)), colour: ink, spots: "none" }, { lines: threads.knots.map((l) => l.map(rel)), colour: knot, spots: "none" }] },
          ground,
        },
        camera: { forward: fw, up: u, fovY: FOV },
      };
    }
    const dots: GpuDots[] = layers.map((l) => ({ points: l.points.map(rel), colour: l.colour, size: l.size, ...(l.glow !== undefined ? { glow: l.glow } : {}) }));
    const clouds = matter ? matterClouds(fw, u, f) : cloud ? lightClouds(fw, u, f) : [];
    return {
      scene: { look: isTrue ? "true" : "shaded", items: [], rings, dots, space: isTrue, ground, ...(cloud ? { lightClouds: clouds, finish: finishOf(f) } : {}) },
      camera: { forward: fw, up: u, fovY: FOV },
    };
  }

  /**
   * The finish for this frame: the camera's exposure, and the quality controller's glare and drawing size (the
   * system-true recipe, placed by the device's speed and stepped down on slow frames, as System True is).
   */
  function finishOf(f: StageFrame): NonNullable<StageScene["finish"]> {
    const q = f.quality;
    const fin = q?.params["finish"] ?? {};
    return {
      exposure,
      ...(matter ? { stretch: WEB_STRANDS.stretch } : {}),
      ...(typeof fin["glare_rungs"] === "number" ? { rungs: fin["glare_rungs"] } : {}),
      ...(typeof fin["glare_scale"] === "number" ? { glare_scale: fin["glare_scale"] } : {}),
      ...(q ? { render_scale: q.render_scale } : {}),
    };
  }
  // True's light runs under the quality controller (VP4): on a slow device it draws smaller and enlarges.
  $effect(() => {
    const on = isTrue && !wire;
    untrack(() => stage?.setQuality(on ? { recipe: SYSTEM_TRUE, source: "render.web" } : null));
  });

  /**
   * The web's light for this frame: the meter read from here (a camera's linear mean over the frame), the light put at
   * middle grey by it, and on a journey's seam the light near its target split off and faded as the level below takes it.
   */
  function lightClouds(fw: Vec3, u: Vec3, f: StageFrame): LightCloud[] {
    const c = cloud!;
    const fade = inner && aim ? { centre: [innerAt[0], innerAt[1], innerAt[2]] as Vec3, radius: inner.radius_mpc, inside: inner.alpha } : null;
    const read = webGlowMeter(c, { eye, forward: fw, up: u, fovY: FOV, aspect: w / Math.max(1, h) }, fade);
    if (read > 0 && (!(toldLa > 0) || Math.abs(Math.log2(read / toldLa)) > 0.1)) {
      toldLa = read;
      La = read;
      untrack(() => onmetered?.(meteredAt(read, (FOV * 180) / Math.PI)));
    }
    // Auto's grey for a dim scene (as the ground's meter does, ground-air.ts): the adapted key lowers it so dark reads
    // dark, held at AUTO_DIM_FLOOR (two stops under); the web is far below the eye's limit, so it sits at the floor.
    const key = read > 0 ? Math.max(AUTO_DIM_FLOOR, adaptedKey(read) / adaptedKey(HUMAN_EYE.day_cd)) : 1;
    const scale = read > 0 ? (0.18 * key) / read : 1;
    const pixel_sr = (FOV / Math.max(1, f.css_h)) ** 2;
    const origin: Vec3 = [eye[0], eye[1], eye[2]];
    const l = lensed ?? c;
    return [{ key: lensed ? lensKey : cloudKey, at: l.at, sigma: l.sigma, rgb: l.rgb, shape: l.shape, points: l.points, points_rgb: l.points_rgb, points_near: WEB_GLOW.near_mpc, origin, scale, pixel_sr, fade }];
  }
  /** Dark matter and gas for this frame: each metered over the frame and put at its own grey, in a soft slice facing the eye. */
  function matterClouds(fw: Vec3, u: Vec3, f: StageFrame): LightCloud[] {
    const m = matter!;
    // The strands lie about their own centre, which follows the camera; everything here is told from there.
    const off = strands!.centre.map((c, i) => (c - centre[i]!) * shrink);
    const from = (p: Vec3): Vec3 => [p[0] - off[0]!, p[1] - off[1]!, p[2] - off[2]!];
    const origin = from(eye);
    const pixel_sr = (FOV / Math.max(1, f.css_h)) ** 2;
    const slab = { at: from(lookAt), toward: aim?.slice ?? fw, sigma: sliceDepth(strands!.extent) * shrink };
    const view = { eye: origin, forward: fw, up: u, fovY: FOV, aspect: w / Math.max(1, h) };
    const fade = inner && aim ? { centre: from(innerAt), radius: inner.radius_mpc, inside: inner.alpha } : null;
    const layer = (l: typeof m.dark, name: "dark" | "gas" | "life"): LightCloud => {
      const read = strandMeter(l, view, slab, Math.max(1, Math.floor(l.sigma.length / 40000)), fade);
      columns[name] = read * 4 * Math.PI;
      return { key: `${matterKey}:${name}`, at: l.at, sigma: l.sigma, rgb: l.rgb, origin, scale: read > 0 ? (name === "life" ? WEB_LIFE.grey : WEB_STRANDS.grey[name]) / read : 0, pixel_sr, slab, fade };
    };
    return [layer(m.dark, "dark"), layer(m.gas, "gas"), ...(life ? [layer(life, "life")] : [])];
  }
  const columns = { dark: 0, gas: 0, life: 0 };
  // Off True, or through the matter lens (no light, so no shutter), the meter has nothing to read.
  $effect(() => {
    if (!cloud || matter) untrack(() => ((toldLa = 0), (La = 0), onmetered?.(null)));
  });
  $effect(() => () => untrack(() => onmetered?.(null)));
  const autoShutter = $derived(La > 0 ? meteredAt(La).auto_s : 0);

  /** No GPU: the same layers projected by hand, added as light where they glow. */
  function paint2d(g: CanvasRenderingContext2D) {
    const c = g.canvas;
    const { layers, ground, edgeColour, hs } = layersNow();
    const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = isTrue ? SPACE_CSS : ground;
    g.fillRect(0, 0, w, h);
    const { f, u } = basis(eye, lookAt);
    const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
    const k = Math.min(w, h) / 2 / Math.tan(FOV / 2);
    const put = (p: Vec3) => {
      const q = rel(p);
      const d = q[0] * f[0] + q[1] * f[1] + q[2] * f[2];
      if (d <= 0) return null;
      return [w / 2 + (k * (q[0] * r[0] + q[1] * r[1] + q[2] * r[2])) / d, h / 2 - (k * (q[0] * u[0] + q[1] * u[1] + q[2] * u[2])) / d] as const;
    };
    for (const l of layers) {
      g.globalCompositeOperation = l.glow !== undefined ? "lighter" : "source-over";
      g.globalAlpha = l.glow ?? 1;
      g.fillStyle = l.colour;
      for (const p of l.points) {
        const xy = put(p);
        if (xy) g.fillRect(xy[0] - l.size / 2, xy[1] - l.size / 2, l.size, l.size);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    if (edges ?? hud) {
      g.strokeStyle = edgeColour;
      for (const e of cubeEdges(hs)) {
        g.beginPath();
        e.forEach((p, i) => {
          const xy = put(p);
          if (xy) (i ? g.lineTo(xy[0], xy[1]) : g.moveTo(xy[0], xy[1]));
        });
        g.stroke();
      }
    }
  }

  // Where a galaxy falls on the picture, CSS pixels, and how far it lies off the soft slice, in the slice's own depths.
  const listed = $derived((matter ? strandHaloes : galaxies)?.galaxies ?? []);
  const sight = $derived.by(() => {
    const { f, u } = basis(eye, lookAt);
    const r: Vec3 = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
    const k = h / 2 / Math.tan(FOV / 2);
    const deep = matter && strands ? sliceDepth(strands.extent) * shrink : Infinity;
    const [ex, ey, ez] = eye;
    const [lx, ly, lz] = lookAt;
    return (p: readonly number[]) => {
      const [x, y, z] = [(p[0]! - centre[0]) * shrink, (p[1]! - centre[1]) * shrink, (p[2]! - centre[2]) * shrink];
      const [a, b, c] = [x - ex, y - ey, z - ez];
      const d = a * f[0] + b * f[1] + c * f[2];
      if (d <= 0) return null;
      return { x: w / 2 + (k * (a * r[0] + b * r[1] + c * r[2])) / d, y: h / 2 - (k * (a * u[0] + b * u[1] + c * u[2])) / d, off: Math.abs((x - lx) * f[0] + (y - ly) * f[1] + (z - lz) * f[2]) / deep };
    };
  });
  /** The galaxy a press falls on: near it on the picture, the heavier first, none the slice hides. */
  function galaxyAt(cx: number, cy: number): string | null {
    const box = (canvas?.parentElement ?? host)!.getBoundingClientRect();
    let best: { address: string; score: number } | null = null;
    for (const g of listed) {
      const q = sight(g.position);
      if (!q || q.off > 2) continue;
      const px = Math.hypot(q.x - (cx - box.left), q.y - (cy - box.top));
      if (px > 22) continue;
      const score = px + 4 * q.off - 6 * Math.log10(g.halo_msun);
      if (!best || score < best.score) best = { address: g.address, score };
    }
    return best?.address ?? null;
  }
  const rings = $derived.by(() => {
    if (aim) return [];
    const out: { id: "home" | "chosen"; x: number; y: number }[] = [];
    for (const [id, address] of [["home", home], ["chosen", chosen]] as const) {
      const g = address ? listed.find((x) => x.address === address) : undefined;
      const q = g ? sight(g.position) : null;
      if (q && q.x > 0 && q.x < w && q.y > 0 && q.y < h) out.push({ id, x: q.x, y: q.y });
    }
    return out;
  });
  const way = $derived.by(() => {
    if (aim || !route) return "";
    let line = "";
    let on = false;
    for (const p of route) {
      const q = sight(p);
      if (q) line += `${on ? "L" : "M"}${Math.round(q.x)} ${Math.round(q.y)}`;
      on = !!q;
    }
    return line;
  });
  const lifeShown = $derived(!!life);

  // The camera as the one controller and the port see it (renderer stage/control.ts, stage/port.ts). The hand or the
  // port taking it stops the slow turn.
  const limits = $derived({ pitch: 1.5, near: MIN, far: MAX });
  const cam = (): OrbitCam => ({ yaw, pitch, dist, pan: [slid[0] * shrink, slid[1] * shrink] });
  const setCam = (o: OrbitCam) => {
    // A drag that slides it (the wheel's own closing in comes through `zoomed`, with the distance changed).
    if (o.dist === dist && Math.hypot(o.pan[0] / shrink - slid[0], o.pan[1] / shrink - slid[1]) > 1e-9) byHand = true;
    put(o);
  };
  const put = (o: OrbitCam) => ((yaw = o.yaw), (pitch = o.pitch), (dist = o.dist), (pan = [o.pan[0] / shrink, o.pan[1] / shrink]), (spinning = false));
  /** The same camera told as an eye and where it looks, which a pose can say wherever that is. */
  const lifted = (c: OrbitCam): OrbitCam => {
    const at = holdCam(c);
    return { ...at, held: { ...at.held!, eye: [at.held!.eye[0], at.held!.eye[1], at.held!.eye[2] + lift] } };
  };
  /** The wheel brought the camera here from another level: this one looks from the same place at the same thing. */
  function arrive(at: { eye: Vec3; look: Vec3 }) {
    const h = homeAt ?? centre;
    const d: Vec3 = [at.eye[0] - at.look[0], at.eye[1] - at.look[1], at.eye[2] - at.look[2]];
    const r = Math.hypot(...d) || 1;
    lift = h[2] - centre[2] + at.look[2];
    put({ yaw: Math.atan2(d[1], d[0]), pitch: Math.asin(Math.max(-1, Math.min(1, d[2] / r))), dist: Math.max(MIN, Math.min(MAX, r)), pan: [h[0] - centre[0] + at.look[0], h[1] - centre[1] + at.look[1]] });
    byHand = false;
  }
  /** A megaparsec in metres (IAU 2015 B2). */
  const MPC_M = 1e6 * constant("pc");
  const camFrame = () => ({ about: webId(cube.volume.extent), m_per_unit: MPC_M, fovY: FOV, frame: "still" as const });
</script>

<!-- The canvas takes drag, wheel and arrow keys to turn the cube; the zoom and turn buttons are the controls. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="w3d"
  class:true-look={isTrue}
  class:shared={!!shared} class:front={!!picture}
  bind:this={host}
  role="application"
  aria-roledescription="3D cosmic web"
  aria-label={`The cosmic web in ${isTrue ? "True" : wire ? "Wireframe" : "3D"}, a cube ${cube.volume.extent} megaparsecs across`}
  tabindex="0"
  style:touch-action={seen === "free" ? "none" : "pan-y"}
  data-web-3d
  data-tier={using}
  data-look={isTrue ? "true" : wire ? "wireframe" : "3d"}
  data-wire={wire ?? undefined}
  data-parcels={total}
  data-galaxies={lit}
  data-meter-cd={La > 0 ? La.toExponential(2) : undefined}
  data-lens={matter ? "dark-matter" : lensed ? lens : undefined}
  data-strands={matter ? matter.parcels : undefined}
  data-strand-haloes={matter ? matter.haloes : undefined}
  data-web-life={lifeShown ? "yes" : undefined}
  style:--space={SPACE_CSS}
  style:--space-mark={SPACE_MARK_CSS}
  data-strand-centre={matter && strands ? strands.centre.map((c) => Math.round(c)).join(",") : undefined}
  data-lens-marks={lensed ? lensed.groups + lensed.clusters : undefined}
  data-marks={marked}
  data-web-dist={Math.round(dist * 10) / 10}
  data-spinning={spinning && !aim ? "yes" : "no"}
  data-journey={aim ? "" : undefined}
  data-journey-inner={innerCount}
>
  <div class="stage" bind:this={box} bind:clientWidth={w} bind:clientHeight={h}>
    {#if !shared && !picture}
      <canvas bind:this={canvas} class="gpu" class:off={using !== "gpu"} aria-hidden="true"></canvas>
      <canvas bind:this={canvas2d} class="c2d" class:off={using !== "canvas"} aria-hidden="true"></canvas>
    {/if}
    {#if way}<svg class="way" aria-hidden="true" data-web-route={route?.length}><path d={way} /></svg>{/if}
    {#each rings as r (r.id)}<span class="ring" class:home={r.id === "home"} data-web-ring={r.id} style:left="{r.x}px" style:top="{r.y}px">{#if r.id === "home"}<em>Home</em>{/if}</span>{/each}
    {#if !aim}<div class="zoom" role="group" aria-label="Zoom and turn">
      <button type="button" aria-label={spinning ? "Stop turning" : "Turn slowly"} data-spin onclick={() => (spinning = !spinning)}>{spinning ? "❚❚" : "↻"}</button>
      <button type="button" aria-label="Zoom in" onclick={() => zoomBy(1 / 1.25)}>+</button>
      <button type="button" aria-label="Zoom out" onclick={() => zoomBy(1.25)}>−</button>
      {#if byHand && slidMpc > cube.volume.extent * 0.02}<button type="button" data-web-home title="Back to the middle" onclick={() => ((pan = [0, 0]), (lift = 0), (byHand = false))}>{sayNumber(slidMpc * 3.2616, 2)} million light years out · Go back</button>{/if}
    </div>{/if}
    {#if !aim}<PictureNotes id="w3d-notes">
      <span>Drawn with {using === "gpu" ? reason : using === "canvas" ? `Canvas 2D (${reason})` : "…"}: {sayNumber(total, 6)} parcels of matter, each the same mass, moved from a grid {cube.volume.n} a side by the field smoothed over {sayNumber(cube.volume.smoothing_mpc, 2)} Mpc.</span>
      {#if matter && strands}<span data-matter-note>Dark matter and gas (mapped colours: neither gives light a camera could take). Blue is dark matter, as bright as its mass along the line of sight and paler where it is crowded; astronomers map it by how it bends the light behind it. Red, orange and white are gas, by its temperature from 100,000 K to over 100 million K, as bright as the mark it leaves on the oldest light (the Sunyaev-Zel'dovich effect). Each has an exposure of its own. {#if lifeShown}Green marks where life is likelier: many stars, and few supernovae for each of them. It never says that life is there. {/if}Drag to turn and tilt; press a galaxy to pick it; hold Shift, or use two fingers, to slide along the web, and the strands there are read as you arrive.{#if byHand && slidMpc > cube.volume.extent * 0.02} The figures in the card are for the cube round home, not for here.{/if}</span><span>{sayNumber(matter.parcels, 6)} parcels moved by every size of structure down to {sayNumber(strands.finest_mpc, 2)} Mpc, each held once it had collapsed, and {sayNumber(matter.haloes, 6)} haloes{strandHaloes ? ` above ${sciMass(strandHaloes.galaxy_floor_msun)} solar masses` : " (still being read)"}. You see a soft slice about {sayNumber(2.5 * sliceDepth(strands.extent), 2)} Mpc deep. It is a sketch from the seed, not a simulation of gas: real gas clouds are blown wider by black holes.</span>{:else if isTrue && cloud && using === "gpu"}<span>Light: {sayNumber(lit, 6)} galaxies, the haloes above {sciMass(galaxies?.galaxy_floor_msun ?? 0)} solar masses, as points, each shining by its own stars; and the light of everything fainter, {Math.round((100 * cloud.glow_lsun) / Math.max(1, cloud.glow_lsun + cloud.listed_lsun))}% of the cube's (the universe's mean visible light per volume, Blanton et al. 2003, less the points'), as a glow shaped as its matter is (each parcel's starting cell as gravity has squeezed and stretched it: needles in filaments, discs in sheets), so a filament shines by its own column of stars.{La > 0 ? ` The meter reads about ${sayNumber(La, 2)} cd/m², a ${sayNumber(1.7e-4 / La, 2)}th of the darkest night sky on Earth: a camera at f/8 and ISO 100 would need a shutter of ${longTimeWords(autoShutter)}.` : ""}</span>{#if lensed && lens === "structure"}<span>Structures lens (mapped colours, the brightness kept): violet voids, teal sheets, amber filaments, red knots, each galaxy in the colour of the matter nearest it.{lensed.groups + lensed.clusters ? ` Pink hazes, each as wide as the halo inside which it is 200 times the critical density: ${sayNumber(lensed.clusters, 6)} clusters (haloes over 10¹⁴ solar masses) and ${sayNumber(lensed.groups, 6)} groups (over 10¹³).` : ""}</span>{:else if lensed && lens === "life"}<span>Life lens (mapped): brightness by the planets that could host life, not by light, and colour by how safe they are, green where supernovae leave nearly all, orange where they leave few. Each galaxy counts its stars, the share supernovae leave safe falling as it forms stars faster for its size (one half at the Milky Way's rate; Dayal et al. 2015), so quiet giant galaxies shine and busy small ones fade; the fainter galaxies round them share their neighbours' safety (galactic conformity, within 4 Mpc); {Math.round(100 * (lensed.faint_share ?? 0))}% lies in the galaxies too faint to list.</span>{/if}{:else if isTrue && lights}<span>Light: {sayNumber(lit, 6)} galaxies, the haloes above {sciMass(galaxies?.galaxy_floor_msun ?? 0)} solar masses, each where its matter has been carried and shining by its own stars: old stars warm, young ones blue. The gas and dark matter between them are dark{hud ? " (HUD shows the dark matter faintly)" : ""}.</span>{:else if isTrue}<span>Lighting the galaxies… for now every parcel shines alike, one colour, old starlight at about {sayNumber(WEB_LIGHT_K, 2)} K.</span>{:else}<span>Faint: voids. Grey: sheets. Ink: filaments. Accent: knots, where clusters grow. Each dot is inked by how crowded its matter is today, so the dense web stands out of the thin voids.{marked ? ` Bigger dots: ${sayNumber(marked, 6)} big galaxies, groups and clusters (haloes over 10¹² solar masses).` : ""}</span>{/if}
    </PictureNotes>{/if}
  </div>
</div>

<style>
  .w3d {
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
    min-height: 320px;
    aspect-ratio: 1;
    overflow: hidden;
    cursor: grab;
    border: 1px solid var(--sse-rule);
  }
  .w3d[data-journey] .stage {
    min-height: 0;
    border: 0;
    cursor: default;
  }
  /* Its light is in the shared picture behind it. */
  .w3d.shared {
    background: none;
    pointer-events: none;
  }
  .w3d.shared .stage {
    aspect-ratio: auto;
  }
  .w3d:focus-visible {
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
  }
  /* On a phone the card's tab has the corner. */
  @media (max-width: 760px) {
    .zoom {
      top: 64px;
    }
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
  .way {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .way path {
    fill: none;
    stroke: var(--space-mark);
    stroke-width: 1.5px;
    stroke-dasharray: 2 6;
    stroke-linecap: round;
    stroke-opacity: 0.8;
  }
  .ring {
    position: absolute;
    width: 26px;
    height: 26px;
    margin: -13px 0 0 -13px;
    border: 2px solid var(--space-mark);
    border-radius: 50%;
    pointer-events: none;
  }
  .ring.home {
    width: 34px;
    height: 34px;
    margin: -17px 0 0 -17px;
    border: 1px dashed var(--space-mark);
  }
  .ring em {
    position: absolute;
    left: 38px;
    top: 7px;
    color: var(--space-mark);
    font-style: normal;
    font-size: 12px;
    text-shadow: 0 0 4px var(--space);
  }
  .zoom button[data-web-home] {
    width: auto;
    padding: 0 10px;
    white-space: nowrap;
  }
</style>
