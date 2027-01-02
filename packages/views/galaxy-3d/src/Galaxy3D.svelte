<!--
  A galaxy in 3D (V9t), for the galaxy chart's 3D and True view styles. The disc is the kernel's: its rings' stars
  and gas, its arm crests, its bulge and bar, bent by the warp and ripples its collisions left (galaxy-marks.ts).
  True draws it on the one Light mechanism (UR2, galaxy-light.ts): the kernel's own light for each ring, the bulge and
  the streams and shells of what it tore apart, as soft emitters in physical units through the camera's meter and
  exposure, in the chosen band against black space; 3D draws the same disc as a diagram on the chart's ground: arm
  crests, the rings' edges and the Sun's orbit. HUD on adds the Sun's orbit and the disc's edge over True. Drawn on
  the one world stage; a device without a GPU draws the same emitters face on, tilted on a canvas.
-->
<script lang="ts">
  import PictureNotes from "../../../chart-grammar/src/PictureNotes.svelte";
  import { untrack } from "svelte";
  import { ABOVE, type GpuWash, paintWashes, AUTO_DIM_FLOOR, TELESCOPE, besideHeavy, camAxes, closingIn, cloudMeter, columnLight, createStage, dustOrder, faintLight, galaxyLightCloud, galaxyLightCloudOff, LONG_CLIP, GALAXY_CLOUDS, galaxyLightWords, heightAt, holdCam, LEVEL_WIDTHS, makeDissolve, nearVolumes, lightFacePicture, longerFor, longTimeWords, orbitCamEye, orbitIn, orbitOfPose, poseOfOrbit, projectPoint, scarsAt, zoomCam, movingGalaxy, takenFrom, turnedAt, turnedBy, wayClouds, wayExposure, wayGasScale, wayLeast, wayMeter, wayPointers, targetLight, type WayFrame, type WayNamed, wholeDwarfs, type EyeAt, type GalaxyBand, type LevelPicture, type LightCloud, type OrbitCam, type SharedSeat, type Stage, type StageCamera, type StageFrame, type StageScene, type Vec3, type WayStars } from "../../../renderer/src/index.ts";
  import { GALAXY_TRUE } from "../../../renderer/src/recipes.ts";
  import { adaptedKey, constant, discEdge, discNames, HUMAN_EYE, SUBJECT, longerWords, meteredAt, pictureFrame, pictureNow, pictureTime, sayNumber, SEEN_ELEVATION, type CameraMetered, type FaintExposure, type GalaxyChart, type GalaxyMotion, type GalaxyTails, type Grade, type SeenFrom, type ViewPort, type WireLook } from "../../../ui-contract/src/index.ts";

  let {
    chart,
    look = "true",
    band = "visible",
    seen = "tilted",
    hud = true,
    names = false,
    sunPath,
    edges,
    tier = "gpu-basic",
    onturned,
    reframe = 0,
    wire = null,
    onport,
    place = null,
    near_kpc = null,
    journey = false,
    stars = null,
    fov_deg = 45,
    centre = undefined,
    exposure = 1,
    grade = null,
    telescope = true,
    multi = false,
    motion = null,
    tails = null,
    moment: given = null,
    running = false,
    hidden = [],
    onmetered,
    onway,
    onnear,
    named = [],
    shared = null,
    picture = null,
    shades = null,
    green = null,
  }: {
    chart: GalaxyChart;
    /** The chart, turned: how dark each of its rings is, 0 to 1, as the face-on chart shades them (CF1), and where its green
     * band is, kpc. */
    shades?: readonly number[] | null;
    green?: readonly [number, number] | null;
    /** "3d": the chart's diagram turned in 3D; "true": the galaxy in light. */
    look?: "3d" | "true";
    band?: string;
    seen?: SeenFrom;
    hud?: boolean;
    /** The names over the picture (the HUD's Names): its centre and the Sun's distance out. */
    names?: boolean;
    /** The one HUD's ticks (design 19): the Sun's orbit (Paths of motion) and the disc's edge rings (Grid and scale
     * rings). Left out: both follow `hud`. */
    sunPath?: boolean;
    edges?: boolean;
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
    /** GZ7: the real stars about `place`, each at its own place in 3D (way-stars.ts), under the galaxy's own meter. As the
     * camera comes in among them the exposure goes over to theirs, and the galaxy's glow sinks to the dark sky it is. */
    stars?: WayStars | null;
    /** The field of view across the height, degrees. */
    fov_deg?: number;
    /** Where the line of sight meets the picture, shares of its width and height from the top left; left out, the middle. */
    centre?: readonly [number, number] | undefined;
    /** True: the camera's brightness over auto's own (ui-contract camera.ts `exposureScale`), in the shared finish. */
    exposure?: number;
    /** True: the camera's contrast and filter (renderer grade.ts). */
    grade?: Grade | null;
    /** True: a space telescope's filters in place of the eye's (galaxy-light.ts TELESCOPE): the hydrogen line brought up
     * and the colours spread wider. */
    telescope?: boolean;
    /** True, visible light: three exposures in one picture (multi-exposure.ts): the galaxy at the ordinary one, its
     * companions and its streams each at a longer one. Turned on close in, the camera draws back to show them. */
    multi?: boolean;
    /** With `multi`: the exposures left out of the picture (ui-contract camera-bar.ts ExposureRow ids). */
    hidden?: readonly string[];
    /** True: how its dwarfs and torn stars move, and the moment to show them at (whole seconds from the origin); null, and
     * they are where the chart's own light has them. */
    motion?: GalaxyMotion | null;
    /** GH6: the tails and bridges its heavy companions pulled out, drawn with them. */
    tails?: GalaxyTails | null;
    moment?: number | null;
    /** Whether time plays, or is wound: `moment` is then on its way, and not a date picked at rest. */
    running?: boolean;
    /** True: what the camera's meter reads of the galaxy's light, as the view turns; null off True. */
    onmetered?: (read: CameraMetered | null) => void;
    /** Told, each picture of a journey in among the stars, what sets its exposure and where the named stars are. */
    onway?: (f: WayFrame) => void;
    /** The wheel is coming in to `place`: its stars will be wanted. */
    onnear?: () => void;
    /** The stars it may point at, by name. */
    named?: readonly WayNamed[];
    /** Its place in a picture shared with other levels (renderer stage/shared.ts), in place of a canvas of its own. */
    shared?: SharedSeat | null;
    /** The one picture behind the levels (renderer stage/level-picture.ts), in place of a canvas of its own: the wheel then
     * goes on out of the galaxy, where it is ours. */
    picture?: LevelPicture | null;
  } = $props();
  const sunOn = $derived(sunPath ?? hud);
  const edgeOn = $derived(edges ?? hud);

  const isTrue = $derived(look === "true");
  // Mag has no galaxy-wide field drawing yet: True draws Visible and says so.
  const shownBand = $derived<GalaxyBand>(band === "infrared" || band === "ultraviolet" || band === "xray" || band === "radio" ? band : "visible");
  const outer = $derived((discEdge(chart.rings) ?? 10) * 1.15);
  const scars = $derived(scarsAt(chart.assembly?.marks ?? [], chart.at_gyr, chart.disc_kpc));

  // The galaxy's light as emitters, made once per chart, time and band, never per frame (galaxy-light.ts).
  let cloudVersion = 0;
  // How far the disc has turned at the chart's date from where it is today: nothing today, so today's picture is not laid again.
  const turnedThen = $derived(motion && chart.light ? turnedAt(motion, chart.light.at_s) : 0);
  type Laid = { c: ReturnType<typeof galaxyLightCloud>; of: GalaxyChart; seen_as: string; turned: number; key: string; near: ReturnType<typeof nearVolumes> | null; gives: ReturnType<typeof nearVolumes>["gives"]["glow"]; dust: LightCloud["dust"]; at_s: number };
  const seenAs = $derived(`${chart.halo}|${shownBand}|${telescope}`);
  /** A disc as laid, with the gas and dust clouds near the camera, split finer as it nears them (near-volumes.ts). */
  function laidOut(c: Laid["c"], of: GalaxyChart, seen_as: string, turned: number): Laid {
    cloudVersion++;
    const key = `galaxy:${of.halo}:${of.at_gyr}:${c.band}:${cloudVersion}`;
    const near = c.soft ? nearVolumes(`${key}:near`, c.soft, GALAXY_CLOUDS.most) : null;
    return { c, of, seen_as, turned, key, near, gives: near?.gives.glow ?? null, dust: c.dust && near ? { ...c.dust, gives: near.gives.dark } : c.dust, at_s: of.light!.at_s };
  }
  // While time plays the disc of the next date is laid in a worker (galaxy-light-runner.ts), and the one before stays up
  // until it is ready: laid here, each stopped the picture for 0.3 to 0.5 s. Any other picture (the first, another galaxy
  // or band, a date picked at rest, a film, which waits for each) is laid at once, so it is never a stale one.
  let up: Laid | null = null;
  let played = false;
  let laying = false;
  let arrived = $state(0);
  const cloud = $derived.by(() => {
    void arrived;
    if (!isTrue || !chart.light) return (up = null);
    if (up?.of === chart && up.seen_as === seenAs && up.turned === turnedThen) return up;
    if (up?.seen_as === seenAs && played && !pictureTime.held()) return up;
    return (up = laidOut(galaxyLightCloud(chart, chart.light, shownBand, { telescope, turned: turnedThen }), chart, seenAs, turnedThen));
  });
  /** The next disc is being laid: the one drawn is of a date before. */
  const behind = $derived(!!cloud && (cloud.of !== chart || cloud.turned !== turnedThen));
  let last: number | null = null;
  // Played out, the moment it stopped at is held until the disc of that date is up.
  const moment = $derived(given ?? (behind ? last : null));
  $effect(() => {
    if (running && last !== null && given !== last) played = true;
    if (given !== null) last = given;
    if (!running && !behind) (last = given), (played = false);
  });
  $effect(() => {
    void arrived;
    if (!behind || laying || !chart.light) return;
    const [of, as, turned] = [chart, seenAs, turnedThen];
    laying = true;
    void galaxyLightCloudOff(of, chart.light, shownBand, { telescope, turned }).then((c) => {
      laying = false;
      // One at a time, and each is shown as it comes, however far time has run on since: the next is then asked.
      if (up && (up.of !== chart || up.turned !== turnedThen) && up.seen_as === as && seenAs === as) up = laidOut(c, of, as, turned);
      arrived++;
    });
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
    const R = discEdge(chart.rings) ?? outer;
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

  // Camera orbiting the galaxy's centre, distances in kpc.
  let yaw = $state(-0.5);
  let pitch = $state(0.55);
  let dist = $state(0);
  // Where the camera's centre has slid across the disc (kpc): only a pose looking at `place` slides it.
  let pan = $state<[number, number]>([0, 0]);
  // A journey to a place off the disc's plane stands where its pose says, its head turned to the place (`held`), and may
  // come in at a slant (`roll`).
  let held = $state.raw<OrbitCam["held"]>(null);
  let roll = $state(0);
  $effect(() => {
    if (dist === 0) dist = outer * 2;
  });
  // Picking a fixed "Seen from" frames it afresh (height, turn and zoom), even the one already shown.
  // As one value: any other change of the view (an exposure switched off, the HUD) must leave the camera where it is.
  const framing = $derived(`${reframe}:${seen}`);
  $effect(() => {
    void framing;
    const s = untrack(() => seen);
    if (s !== "free") ((pitch = SEEN_ELEVATION[s]), (yaw = -0.5), (dist = outer * 2), (pan = [0, 0]), (lift = 0), (held = null), (roll = 0));
  });
  /** It is our galaxy as it is now, in the picture behind the levels: the wheel goes on past its ends. */
  const goesOn = $derived(!!picture && !!chart.home && chart.at_gyr >= chart.now_gyr - 1e-6);
  // Ours has a way on in, to the stars about `place` (UR5b): the wheel then closes on it as far as the Local stars level.
  const goesIn = $derived(goesOn && !multi && (!isTrue || shownBand === "visible") && !!place);
  const END = LEVEL_WIDTHS.find((l) => l.level === "galaxy")!.down! * 1e3;
  const offFor = (width_kpc: number) => width_kpc / 2 / Math.tan(FOV / 2);
  const MIN = $derived(near_kpc ?? (goesIn ? offFor(END * 0.9) : outer * 0.12));
  // A journey carries the camera from the galaxies nearby, where our galaxy is a few hundred kiloparsecs across the
  // picture: the port must honour that width, or the galaxy arrives several times too big and then seems to shrink
  // (GZB1). Hand zooming keeps its own limit.
  const MAX = $derived(outer * (journey ? 2000 : multi || goesOn ? 24 : 8));
  const nearing = $derived(goesIn && dist > 0 && dist < offFor(6));
  $effect(() => {
    if (nearing) untrack(() => onnear)?.();
  });
  const zoomBy = (f: number) => (setCam(zoomed(cam(), f)), picture?.zoomed());
  /** What it looks at stands this far off the disc's middle plane, kpc: the place closed in on does. */
  let lift = $state(0);
  function zoomed(o: OrbitCam, f: number): OrbitCam {
    const to = zoomCam(o, f, { near: MIN, far: MAX });
    if (!goesIn || !place || to.dist >= o.dist) return to;
    const at = place.kpc;
    const off = closingIn([o.pan[0] - at[0], o.pan[1] - at[1], lift - at[2]], o.dist, to.dist, offFor(END));
    lift = at[2] + off[2];
    return { ...to, pan: [at[0] + off[0], at[1] + off[1]] };
  }
  const eye = $derived.by<Vec3>(() => {
    const e = orbitCamEye({ yaw, pitch, dist, pan, held });
    return held || !lift ? e : [e[0], e[1], e[2] + lift];
  });
  const FOV = $derived((fov_deg * Math.PI) / 180);
  const rel = (p: readonly [number, number, number]): Vec3 => [Math.fround(p[0] - eye[0]), Math.fround(p[1] - eye[1]), Math.fround(p[2] - eye[2])];

  /** The names where they fall in the picture, following the disc's bend; one behind the camera or off the box is left out. */
  const labels = $derived.by(() => {
    if (!names || w === 0 || h === 0) return [];
    const { f, u } = camAxes(cam());
    return discNames(chart.sun_radius_kpc).flatMap((n) => {
      const p = projectPoint({ forward: f, up: u, fovY: FOV }, w, h, rel([n.kpc, 0, heightAt(scars, n.kpc, 0)]));
      return p && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h ? [{ ...n, x: p.x, y: p.y }] : [];
    });
  });

  /** Where the wheel goes in to, marked on a drawing: True has the stars themselves. */
  const placeMark = $derived.by(() => {
    if (!goesIn || isTrue || !place || !w || !h) return null;
    const { f, u } = camAxes(cam());
    return projectPoint({ forward: f, up: u, fovY: FOV, ...(centre ? { centre } : {}) }, w, h, rel(place.kpc));
  });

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
  let using = $state<"gpu" | "canvas" | "">("");
  // The same emitters face on, for a device with no GPU.
  const face = $derived(isTrue && cloud && using === "canvas" ? lightFacePicture(cloud.c, 256, outer) : null);
  let reason = $state("");
  // The one world stage (renderer stage/stage.ts): its GPU or, with none (or the canvas tier chosen), the face-on
  // picture tilted on the 2D canvas below.
  $effect(() => {
    const front = untrack(() => picture);
    const seat = untrack(() => (front && box ? front.sit(box, { level: "galaxy", frame: () => (goesOn ? { home: [0, 0, 0], m_per_unit: KPC_M } : null), look: () => [pan[0], pan[1], lift], tips: () => !isTrue && !wire, goal: () => (goesIn ? place!.kpc : null), arrive }) : shared));
    const el = seat ? host : canvas?.parentElement;
    if (!el || !host || (!seat && (!canvas || !canvas2d))) return;
    const st = createStage({
      host: el,
      ...(seat ? { shared: seat } : { canvas: canvas!, canvas2d: canvas2d! }),
      size: () => ({ width: w, height: h }),
      pixelRatio: "rest",
      backend: untrack(() => tier) === "canvas" ? "canvas2d" : "auto",
      rest: 0,
      busy: () => isTrue && !cloud,
      // Its cost is the card's, which the work handed to it does not show: the governor learns the card's own time.
      timing: true,
      frame,
      paint2d,
      // The one camera controller (renderer stage/control.ts) on the focusable box: drag turns (with a mouse the choice
      // becomes Free), wheel and arrows; and the port, the camera as a pose in metres about the galaxy.
      camera: {
        target: host,
        get: cam,
        set: setCam,
        zoom: zoomed,
        limits: () => limits,
        fovY: () => FOV,
        touchTurns: () => seen === "free",
        onturned: () => seen !== "free" && onturned?.(),
        ignore: "button, [data-picture-notes]",
        scrolls: "[data-picture-notes]",
        toPose: (c) => {
          if (!lift || c.held) return poseOfOrbit(c, camFrame());
          const h = holdCam(c).held!;
          return poseOfOrbit({ ...c, held: { ...h, eye: [h.eye[0], h.eye[1], h.eye[2] + lift] } }, camFrame());
        },
        fromPose: (p, now) => {
          const c = orbitOfPose(p, camFrame(), limits, { placeOf: (a) => (place && a === place.address ? place.kpc : null), slide: true, hold: journey });
          if (typeof c !== "string") lift = 0;
          // A pose looking at the centre is an orbit about it: the slide goes back to the centre.
          return typeof c === "string" ? c : { ...now, ...c, pan: c.pan ?? [0, 0], held: c.held ?? null, roll: c.roll ?? 0 };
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
  /** The face-on chart's shaded rings and green band, on the bent disc. */
  const washes = $derived.by((): GpuWash[] => {
    if (isTrue || wire || !shades) return [];
    const ink = token("--sse-ink");
    const accent = token("--sse-accent");
    const loops = new Map<number, Vec3[]>();
    const loop = (r: number) => loops.get(r) ?? (loops.set(r, circle(r, 0, 96)), loops.get(r)!);
    return chart.rings.flatMap((g, i) => {
      // A ring the band's edge runs through is two strips.
      const cuts = [g.inner_kpc, ...(green ?? []).filter((r) => r > g.inner_kpc && r < g.outer_kpc), g.outer_kpc];
      return cuts.slice(1).map((r1, j): GpuWash => {
        const r0 = cuts[j]!;
        const inGreen = green && r0 >= green[0] - 1e-9 && r1 <= green[1] + 1e-9;
        return { inner: loop(r0), outer: loop(r1), tints: [[ink, 0.06 + (shades[i] ?? 0) * 0.6], ...(inGreen ? [[accent, 0.1] as const] : [])] };
      });
    });
  });
  const armLines = () => chart.arms.map((arm) => arm.map(([r, phi]) => rel([r * Math.cos(phi), r * Math.sin(phi), heightAt(scars, r, phi)])));

  // Anything the picture is built from changed: the stage draws again. The camera moved (a framing, the zoom
  // buttons, the hand, the port): it draws and tells the port's listeners.
  $effect(() => {
    void [stage, moving, moment, w, h, isTrue, cloud, stars, FOV, centre, sunOn, edgeOn, chart, shownBand, wire, exposure, grade, hidden];
    untrack(() => stage?.invalidate());
  });
  $effect(() => {
    void [stage, eye, roll, held];
    untrack(() => stage?.moved());
  });

  /** The scene for one frame: True's layers of light and bulge glow against black space, or the chart's diagram. */
  function frame(fr: StageFrame): { scene: StageScene; camera: StageCamera } | null {
    if (w === 0 || h === 0) return null;
    const ink = token("--sse-ink");
    const faint = token("--sse-ink-faint", "--sse-ink-muted");
    const accent = token("--sse-accent");
    const ground = token("--sse-ground", "--sse-ground-raised");
    const { f, u } = camAxes(cam());
    const camera: StageCamera = { forward: f, up: u, fovY: FOV, ...(place && (journey || goesIn) ? { near: Math.min(1e-3, toPlace() / 100) } : {}), ...(centre ? { centre } : {}) };
    const sun = sunOn && chart.sun_radius_kpc > 0 ? [{ points: circle(chart.sun_radius_kpc), colour: accent }] : [];
    if (isTrue && cloud) {
      const rings = [...sun, ...(edgeOn ? [{ points: circle(discEdge(chart.rings) ?? outer), colour: faint }] : [])];
      return { scene: { look: "true", items: [], rings, lightClouds: lights(f, u, fr), finish: finishOf(fr), space: true, ground }, camera };
    }
    if (wire) {
      // Wireframe: the disc as one bent shape (faces for Flat and Flat lit), its rings, spokes and arms as its lines.
      const d = disc;
      return { scene: { look: "lines", items: [], rings: [...sun], wire: { look: wire, line: ink, shapes: [{ key: "galaxy-disc", version: `${heights.version}|${d.version}`, at: rel([0, 0, 0]), positions: d.positions, index: d.index, lines: d.lines, colour: ink }] }, ground }, camera };
    }
    // 3D: the chart's diagram turned, on the theme's ground.
    const edges = chart.rings.filter((g, i) => i % 4 === 3 && g.outer_kpc < outer).map((g) => ({ points: circle(g.outer_kpc), colour: faint }));
    return { scene: { look: "shaded", items: [], rings: [...armLines().map((points) => ({ points, colour: ink })), ...(edgeOn ? edges : []), ...(green && shades ? green.map((r) => ({ points: circle(r), colour: accent })) : []), ...scars.rings.filter((g) => g.r_kpc < outer).map((g) => ({ points: circle(g.r_kpc), colour: accent })), ...sun], washes, ground }, camera };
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
    paintWashes(g, scene.washes, (q) => projectPoint({ forward: camAxes(cam()).f, up: camAxes(cam()).u, fovY: FOV }, w, h, q));
    g.translate(w / 2, h / 2);
    g.scale(1, Math.max(0.02, Math.sin(pitch)));
    g.rotate(-yaw - Math.PI / 2);
    if (isTrue && face) {
      const off = document.createElement("canvas");
      off.width = off.height = 256;
      off.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(face), 256, 256), 0, 0);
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
    if (sunOn && chart.sun_radius_kpc > 0) {
      g.strokeStyle = accent;
      g.beginPath();
      g.arc(0, 0, chart.sun_radius_kpc * k, 0, 2 * Math.PI);
      g.stroke();
    }
  }

  // The camera as the one controller and the port see it (renderer stage/control.ts, stage/port.ts).
  const limits = $derived({ pitch: 1.5, near: MIN, far: MAX });
  const cam = (): OrbitCam => ({ yaw, pitch, dist, pan: [pan[0], pan[1]], held, roll: roll + leanAt(dist) });
  const setCam = (o: OrbitCam) => ((yaw = o.yaw), (pitch = o.pitch), (dist = o.dist), (pan = [o.pan[0], o.pan[1]]), (held = o.held ?? null), (roll = o.held || !o.roll ? (o.roll ?? 0) : goesIn ? 0 : o.roll));
  /** North on the sky, which is up among the stars, is this frame's own -z (ui-contract sky-axes.ts): on the way in the picture
   * leans over to it, where the disc fills it and before any star stands out (fudge UR5b-lean). */
  const LEAN_KPC = [12, 0.6] as const;
  const leanAt = (d: number) => {
    // A chart's pages turn from one to the next, so a turned chart keeps its flat page's north.
    if (!goesIn || held || (!isTrue && !wire)) return 0;
    const u = Math.max(0, Math.min(1, Math.log(LEAN_KPC[0] / (2 * d * Math.tan(FOV / 2))) / Math.log(LEAN_KPC[0] / LEAN_KPC[1])));
    return Math.PI * u * u * (3 - 2 * u);
  };
  /** How far the eye is from the place a journey comes in to, kpc. */
  const toPlace = () => (place ? Math.hypot(eye[0] - place.kpc[0], eye[1] - place.kpc[1], eye[2] - place.kpc[2]) : Infinity);
  /** The wheel brought the camera here from the galaxies nearby: this one looks from the same place. */
  function arrive(at: EyeAt) {
    const o = orbitIn({ home: [0, 0, 0], m_per_unit: KPC_M }, at);
    setCam({ ...o.cam, pitch: Math.max(-ABOVE, Math.min(ABOVE, o.cam.pitch)), dist: Math.max(MIN, Math.min(MAX, o.cam.dist)) });
    lift = o.lift;
  }
  /** A kiloparsec in metres (IAU 2015 B2: the parsec from the astronomical unit). */
  const KPC_M = 1e3 * constant("pc");
  const camFrame = () => ({ about: chart.halo, m_per_unit: KPC_M, fovY: FOV, frame: "still" as const });

  const bandWords = $derived(
    !isTrue
      ? ""
      : band === "mag"
        ? "The galaxy's magnetic field is not drawn yet: this is Visible light."
        : cloud
          ? galaxyLightWords(cloud.c)
          : "Reading the galaxy's light…",
  );

  /**
   * The finish for this frame: the camera's exposure, and the quality controller's glare and drawing size (the
   * galaxy-true recipe).
   */
  function finishOf(f: StageFrame): NonNullable<StageScene["finish"]> {
    const q = f.quality;
    const fin = q?.params["finish"] ?? {};
    return {
      exposure,
      ...(grade ? { grade } : {}),
      // A telescope's picture is printed with its bright core held back, so the disc and the middle both show.
      ...(telescope && shownBand === "visible" ? { stretch: TELESCOPE.stretch } : {}),
      ...(typeof fin["glare_rungs"] === "number" ? { rungs: fin["glare_rungs"] } : {}),
      ...(typeof fin["glare_scale"] === "number" ? { glare_scale: fin["glare_scale"] } : {}),
      ...(q ? { render_scale: q.render_scale } : {}),
    };
  }
  // Several exposures (multi-exposure.ts): the galaxy's companions, and its streams, each a light cloud of its own.
  const composed = $derived(multi && isTrue && !wire && shownBand === "visible" && !!cloud);
  /** How far back the camera draws to show them, in the disc's scale lengths, when the mode is turned on. */
  const BACK_RD = 40;
  /** From this far off, in its scale lengths, the galaxy's exposure gives way to a companion as heavy (besideHeavy). */
  const HEAVY_RD = 6;
  /** A companion's light and dust are put in order over this much of the way to it, kpc. */
  const HALF_KPC = 4;
  const heavyRest = $derived(isTrue && !wire ? (cloud?.c.heavy_cd ?? 0) : 0);
  const APART = { dwarfs: "dwarf galaxies", streams: "streams" } as const;
  const apart = $derived.by(() => {
    if (!composed || !cloud) return [];
    const { at, sigma, rgb, shape, lum } = cloud.c;
    return cloud.c.apart.flatMap(({ kind, from, to }) => {
      if (kind === "companions") return [];
      const its = { at: at.subarray(3 * from, 3 * to), sigma: sigma.subarray(from, to), rgb: rgb.subarray(3 * from, 3 * to), shape: shape.subarray(6 * from, 6 * to) };
      return [{ ...its, kind, what: APART[kind], key: `${cloud.key}:${kind}`, cd: kind === "streams" ? columnLight({ at: its.at, lum: lum.subarray(from, to) }, KPC_M) : faintLight(wholeDwarfs(its.sigma, lum.subarray(from, to)), KPC_M) }];
    });
  });
  /** The host at a date, from its history as charted. */
  const then = (c: GalaxyChart, gyr: number) => (gyr >= c.now_gyr ? c.now : (c.history.filter((h) => h.t_gyr <= gyr).at(-1) ?? c.now));
  /** The light a chart was read with, and when (on the one time axis, as `moment` is). */
  const litAt = (c: GalaxyChart) => ({ at_s: c.light?.at_s ?? 0, parts: c.light?.children ?? [], lit_msun: then(c, c.at_gyr).stars, lit_sfr: then(c, c.at_gyr).sfr, lit_gas_msun: then(c, c.at_gyr).gas, dust: c.light?.dust });
  // Time playing (galaxy-motion.ts): the dwarfs and the torn stars, placed anew for each moment shown.
  let movingVersion = 0;
  const moving = $derived.by(() => {
    if (!motion || !isTrue || wire) return null;
    const m = motion;
    const band = shownBand;
    const read = tails;
    const pulled = read?.meetings.length ? untrack(() => ({ read, host_msun: ((c) => (t: number) => then(c, t / (1e9 * constant("yr_julian"))).stars)(chart) })) : null;
    return untrack(() => ({ of: movingGalaxy(m, { ...litAt(cloud?.of ?? chart), ...(cloud ? { disc: cloud.c } : {}) }, band, telescope, undefined, pulled), key: `moving:${chart.halo}:${band}:${++movingVersion}`, cds: new Map<number, { dwarfs: number; streams: number }>() }));
  });
  // The disc grown anew as time plays brings the light of its date: their colours follow it, and no star is dealt again.
  $effect(() => {
    const x = cloud;
    const m = moving;
    if (!m || !x) return;
    m.of.relight({ ...litAt(x.of), disc: x.c });
    // Brightnesses measured near that date are measured again.
    for (const k of m.cds.keys()) if (Math.abs(k * MEASURED - x.at_s) < 5 * MEASURED) m.cds.delete(k);
    untrack(() => stage?.invalidate());
  });
  /** How often, in seconds of the galaxy's time, their brightness is measured for their exposures: between two, in stops. */
  const MEASURED = 1e8 * constant("yr_julian");
  /** The moving clouds at `t`, each with its brightness (cd/m²), once the picture shows them. */
  function movedTo(t: number) {
    const { of, key, cds } = moving!;
    of.apart = composed;
    const at = (k: number) => {
      let c = cds.get(k);
      if (!c) {
        of.to(k * MEASURED);
        const { dwarfs: d, streams: s } = of;
        cds.set(k, (c = { dwarfs: faintLight(wholeDwarfs(d.sigma.subarray(0, d.count), d.lum.subarray(0, d.count)), KPC_M), streams: columnLight({ at: s.at, lum: s.lum.subarray(0, s.count) }, KPC_M) }));
      }
      return c;
    };
    const k = Math.floor(t / MEASURED);
    const [a, b] = composed ? [at(k), at(k + 1)] : [null, null];
    of.to(t);
    const mix = (x: number, y: number) => (x > 0 && y > 0 ? x * (y / x) ** (t / MEASURED - k) : Math.max(x, y));
    return (["dwarfs", "streams"] as const).map((kind) => {
      const c = of[kind];
      return { kind, what: APART[kind], key: `${key}:${kind}`, at: c.at, sigma: c.sigma, rgb: c.rgb, shape: c.shape, live: { stamp: c.stamp, count: c.count, dark: 0 }, cd: a && b ? mix(a[kind], b[kind]) : 0 };
    });
  }
  /** How many times longer each is exposed, for the words (told when one moves a tenth of a stop). */
  let longer = $state.raw<FaintExposure[]>([]);
  let wasMulti: boolean | null = null;
  $effect(() => {
    const on = multi;
    untrack(() => {
      // Only when it is turned on here: a postcard or a kept view that opens with it keeps its own framing.
      if (on && wasMulti === false) dist = Math.max(dist, BACK_RD * chart.disc_kpc);
      wasMulti = on;
    });
  });
  // True's light runs under the quality controller (VP4): on a slow device it draws smaller and enlarges.
  $effect(() => {
    const on = isTrue && !wire;
    untrack(() => stage?.setQuality(on ? { recipe: GALAXY_TRUE, source: "render.galaxy" } : null));
  });

  // What the meter last read (cd/m², or the band's power per steradian): told upward when it moves a tenth of a stop.
  let La = $state(0);
  let toldLa = 0;
  /** Where a composite meters the galaxy from: this way of looking, but no further off than fills the picture with it.
   * From far out the meter would read mostly black sky and burn the galaxy white. */
  const framed = (fw: Vec3): Vec3 => {
    const d = Math.min(Math.hypot(...eye), outer * 2);
    return [-fw[0] * d, -fw[1] * d, -fw[2] * d];
  };
  /** The same for any picture taken from further off (the Grand Zoom, where it is first a point among its neighbours):
   * the eye brought in along its own line to where the galaxy fills the picture. */
  const broughtIn = (e: Vec3): Vec3 => {
    const k = Math.min(1, (outer * 2) / Math.max(Math.hypot(...e), 1e-9));
    return [e[0] * k, e[1] * k, e[2] * k];
  };
  /** How long one disc takes to go over into the next as time plays, and how long after the last moment it is at rest, ms. */
  const dissolve = makeDissolve<NonNullable<typeof cloud>>(600);
  const STILL_MS = 1500;
  let wasKind = "";
  let againOff: (() => void) | null = null;
  $effect(() => () => againOff?.());
  // While time plays the disc is grown anew in steps, a passing companion a step further on in each, and its light over the
  // meter made the exposure jump with them (by a third at worst, filming the h2 collision). So it is eased, as a camera's is.
  const EASE_MS = 1000;
  // When the moment shown last moved: at rest (a day a tail still shows has a moment too) the meter is taken as read.
  let movedAt = -Infinity;
  let lastMoment: number | null = null;
  const easing = () => {
    let last = 0;
    let at = 0;
    return (read: number): number => {
      const now = pictureNow();
      if (moment !== lastMoment) (movedAt = lastMoment === null || !running ? -Infinity : now), (lastMoment = moment);
      const on = moment !== null && now - movedAt < EASE_MS / 2 && read > 0 && last > 0;
      last = on ? last * (read / last) ** (1 - Math.exp(-Math.max(0, now - at) / EASE_MS)) : read;
      at = now;
      return last;
    };
  };
  const eased = easing();
  // And what a heavy companion takes off the exposure, which ends in one frame when it merges.
  const besideEased = easing();
  /** What the galaxy's own tails take off a disc drawn (gpu-light-cloud.ts `goes`): off the light and the dust that were
   * where the tails came from. A disc is drawn for a while about its date, so the sheets of then are all it needs. */
  const NEAR_S = 3e8 * constant("yr_julian");
  const kept = new WeakMap<object, { of: object; on: (typeof moving & object)["of"]["takes"]; light: Float32Array; dark: Float32Array | null }>();
  function goesOf(x: NonNullable<typeof cloud>, own: number) {
    let g = kept.get(x);
    if (g?.of !== moving!.of) {
      const on = moving!.of.takes.filter((s) => s.from_s < x.at_s + NEAR_S && s.to_s > x.at_s - NEAR_S).slice(0, 2);
      const share = (at: Float32Array, n: number, old: Uint8Array | null) => {
        const out = new Float32Array(3 * n);
        for (let i = 0; i < n; i++) {
          // The old stars and the young go; the gas that was lit shines where new stars light it.
          const young = !!old && !old[i];
          if (young && x.c.kind[i] !== 1) continue;
          for (const [k, s] of on.entries()) out[3 * i + k] = (young ? -1 : 1) * takenFrom(s, at[3 * i]!, at[3 * i + 1]!);
          // Gas closes up behind what left it.
          out[3 * i + 2] = old && !young ? 1 : 0;
        }
        return out;
      };
      g = { of: moving!.of, on, light: share(x.c.at, own, x.c.old), dark: x.dust ? share(x.dust.at, x.dust.sigma.length, null) : null };
      kept.set(x, g);
    }
    return g.on.length ? { light: g.light, dark: g.dark, now: [g.on[0]!.now, g.on[1]?.now ?? 0, moving!.of.thinned] as [number, number, number], young: [0, 1, 2].map((k) => (g.on[k]?.now ?? 0) * (g.on[k]?.young ?? 0)) as [number, number, number] } : null;
  }
  /** The galaxy's light for this frame, metered from here: the meter's reading put at middle grey. */
  function lights(fw: Vec3, u: Vec3, fr: StageFrame): LightCloud[] {
    const c = cloud!;
    // While time plays the old disc goes over as the new one comes up (dissolve.ts); at rest, or for another galaxy or
    // another way of seeing it, the new one is all there is.
    const drawn = dissolve.at(c, pictureNow(), moment === null || pictureNow() - movedAt > STILL_MS || c.seen_as !== wasKind);
    wasKind = c.seen_as;
    if (dissolve.busy()) (againOff?.(), (againOff = pictureFrame(() => stage?.invalidate())));
    // The disc has gone round since today by this much: it is drawn turned, and all that is read of it from the eye is read
    // in its own axes.
    const turn = motion ? turnedAt(motion, moment ?? c.at_s) : 0;
    const its = { eye: turnedBy([eye[0], eye[1], eye[2]], -turn), fw: turnedBy(fw, -turn), u: turnedBy(u, -turn) };
    // The near clouds first: the meter reads them as they are drawn.
    const nearOf = (x: typeof c) => x.near?.cloud(its.eye, { forward: its.fw, half: Math.atan(Math.tan(FOV / 2) * Math.hypot(1, w / Math.max(1, h))) }) ?? null;
    const near = nearOf(c);
    const metered = cloudMeter({ ...c.c, lum: c.c.taken, gives: c.gives, dust: c.dust }, KPC_M, { eye: composed ? framed(its.fw) : broughtIn(its.eye), forward: its.fw, up: its.u, fovY: FOV, aspect: w / Math.max(1, h) }, composed ? null : near);
    // On a journey in among its stars, theirs too: the last of the way in it is the star flown to that shortens the exposure.
    const among: Vec3 | null = stars && place ? [eye[0] - place.kpc[0], eye[1] - place.kpc[1], eye[2] - place.kpc[2]] : null;
    const among_pc: Vec3 | null = among && [among[0] * 1e3, among[1] * 1e3, among[2] * 1e3];
    const wayView = { forward: fw, up: u, fovY: FOV, aspect: w / Math.max(1, h) };
    const starlight = among_pc ? wayMeter(stars!, among_pc, wayView, metered) : { stars: 0, target: 0 };
    const read = eased(metered + starlight.stars + starlight.target);
    if (read > 0 && (!(toldLa > 0) || Math.abs(Math.log2(read / toldLa)) > 0.1)) {
      toldLa = read;
      La = read;
      if (shownBand === "visible") untrack(() => onmetered?.({ ...meteredAt(read, (FOV * 180) / Math.PI), ...(composed ? { subject: "host galaxy", longer } : {}) }));
    }
    // Auto's grey for a dim scene (as the web and the ground do): the adapted key lowers it so dark reads dark. A band
    // the eye does not see has no adapted key of its own, so it takes auto's dimmest grey: a galaxy's light is always far
    // under daylight, and a band metered at full grey blew the bulge and inner disc to white (UR2, infrared on the PC).
    const key = read > 0 ? (shownBand === "visible" ? Math.max(AUTO_DIM_FLOOR, adaptedKey(read) / adaptedKey(HUMAN_EYE.day_cd)) : AUTO_DIM_FLOOR) : 1;
    // A telescope's exposure is as long as its picture needs, not what a dark-adapted eye makes of it: as the disc comes
    // to fill the frame (no black sky left to keep black) its grey goes back to middle grey.
    const across = (place && journey ? toPlace() : Math.hypot(eye[0] - pan[0], eye[1] - pan[1], eye[2] - lift)) * Math.tan(FOV / 2);
    const fills = telescope && shownBand === "visible" ? Math.min(1, ((2.5 * chart.disc_kpc) / Math.max(across, 1e-6)) ** 2) : 0;
    const hosts = read > 0 ? (0.18 * (1 + 0.4 * fills) * key ** (1 - fills)) / read : 1;
    // Each faint kind at its own, longer exposure, and the galaxy's emitters without them.
    const played = moving && moment !== null ? movedTo(moment) : null;
    // The meter reads the galaxy, not one as heavy beside it, which is shown at the same exposure and must not burn out.
    const metered_scale = hosts * besideEased(besideHeavy(played ? moving!.of.heavy_cd : heavyRest, hosts, across / (HEAVY_RD * chart.disc_kpc)));
    const pixel_sr = (FOV / Math.max(1, fr.css_h)) ** 2;
    // Once the star flown to sets it, no shorter than the stars behind it are given on the system's own screen, which the
    // journey hands over to (`wayExposure`).
    const scale = Math.max(metered_scale, among_pc ? wayExposure(stars!, among_pc, pixel_sr) * Math.min(1, starlight.target / Math.max(1e-30, metered)) ** 2 : 0);
    // The gas and the smooth starlight fade as the star flown to shortens the exposure, but not to nothing: the system's own
    // screen gives the galaxy's band an exposure of its own, and black between the two read as the sky switched off.
    const smooth = among_pc ? Math.max(scale, wayGasScale(metered)) : scale;
    // Among the stars a cluster is stars too, and no brighter on the picture than any other star may be: past that it is only
    // glare, and stood as a ball.
    const most = among_pc ? LONG_CLIP : undefined;
    if (among_pc && onway) {
      const pointers = named.length ? wayPointers(stars!, named, among_pc, wayView, Math.max(pixel_sr / scale, wayLeast(toPlace() * 1e3)), centre) : [];
      untrack(() => onway({ starlight: starlight.target / Math.max(1e-30, metered + starlight.stars + starlight.target), target: targetLight(stars!, among_pc, scale, pixel_sr), pointers }));
    }
    const lifted: (((typeof apart)[number] | NonNullable<typeof played>[number]) & { times: number })[] = (composed ? (played ?? apart) : []).map((g) => ({ ...g, times: longerFor(g.kind, g.cd, scale) })).filter((g) => g.times > 0);
    const more = lifted.map((g) => ({ id: g.kind, what: g.what, times: g.times, cd: g.cd }));
    untrack(() => {
      if (more.length === longer.length && more.every((m, i) => m.what === longer[i]!.what && Math.abs(Math.log2(m.times / longer[i]!.times)) <= 0.1)) return;
      longer = more;
      if (read > 0) onmetered?.({ ...meteredAt(read, (FOV * 180) / Math.PI), subject: "host galaxy", longer });
    });
    const itsOf = (x: typeof c) => {
      const { at, sigma, rgb, shape } = x.c;
      // At rest a companion as heavy as a galaxy is in the galaxy's own cloud; played, it is among the moving ones.
      const own = played ? x.c.own : (x.c.apart.find((g) => g.kind !== "companions")?.from ?? sigma.length);
      const goes = played ? goesOf(x, own) : null;
      return apart.length || played ? { key: `${x.key}:own${goes ? `:goes:${moving!.key}` : ""}`, goes, at: at.subarray(0, 3 * own), sigma: sigma.subarray(0, own), rgb: rgb.subarray(0, 3 * own), shape: shape.subarray(0, 6 * own) } : { key: x.key, at, sigma, rgb, shape };
    };
    const s = c.near?.stats();
    if (host && s) host.dataset["nearClouds"] = `${s.glow + s.dark} drawn, ${s.held} held, ${Math.round(s.bytes / 1024)} KiB`;
    // A galaxy the host is pulling apart is as bright as the host, so it is shown with it.
    const p = played ? moving!.of.pulled : null;
    const middle = p?.centre ?? [0, 0, 0];
    const from: Vec3 = [eye[0] - middle[0], eye[1] - middle[1], eye[2] - middle[2]];
    const pulled = p?.count ? [{ key: `${moving!.key}:pulled`, at: p.at, sigma: p.sigma, rgb: p.rgb, shape: p.shape, dust: p.dust, order: { toward: [-fw[0], -fw[1], -fw[2]] as Vec3, half: HALF_KPC }, live: { stamp: p.stamp, count: p.count, dark: p.dark }, origin: from, scale: smooth, pixel_sr }] : [];
    // The further of the two first, so the dust of the nearer one darkens it and not the other way about.
    const beyond = Math.hypot(...from) > Math.hypot(...eye);
    return [...(composed && hidden.includes(SUBJECT) ? [] : [...(beyond ? pulled : []), ...drawn.flatMap(({ of: x, share }) => {
      const close = x === c ? near : nearOf(x);
      return [{ ...itsOf(x), disc: chart.disc_kpc, gives: x.gives, dust: x.dust, order: dustOrder(its.eye, its.fw, chart.disc_kpc), origin: its.eye, turn, scale: smooth * (played ? moving!.of.host : 1), pixel_sr, alpha: share, most } as LightCloud, ...(close ? [{ ...close, turn, scale: smooth, pixel_sr, alpha: share, most }] : [])];
    }), ...(beyond ? [] : pulled)]), ...(played && !composed ? played.map((g) => ({ ...g, times: 1 })) : lifted.filter((g) => !hidden.includes(g.kind))).map((g) => ({
      key: g.key, at: g.at, sigma: g.sigma, rgb: g.rgb, origin: [eye[0], eye[1], eye[2]] as Vec3, scale: scale * g.times, pixel_sr,
      shape: g.shape, ...("live" in g ? { live: g.live } : {}),
    })), ...(among ? wayClouds(stars!, among, scale, pixel_sr) : [])];
  }
  // Off True (or in a band the camera does not see) the meter has nothing to read.
  $effect(() => {
    if (!cloud || shownBand !== "visible") untrack(() => ((toldLa = 0), (La = 0), onmetered?.(null)));
  });
  $effect(() => () => untrack(() => onmetered?.(null)));
  const autoShutter = $derived(La > 0 ? meteredAt(La).auto_s : 0);
  const marksWords = $derived(warped ? "The disc is bent by the marks its collisions left (warp, ripples and tilt), drawn to the kernel's record." : "");
</script>

<!-- The canvas takes drag, wheel and arrow keys to turn the galaxy; the zoom buttons are the controls. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="g3d"
  class:true-look={isTrue}
  class:shared={!!shared}
  bind:this={host}
  role="application"
  aria-roledescription="3D galaxy"
  aria-label={`The galaxy in ${isTrue ? "True" : wire ? "Wireframe" : "3D"}, ${shownBand === "visible" ? "visible light" : shownBand}`}
  tabindex="0"
  style:touch-action={seen === "free" ? "none" : "pan-y"}
  data-galaxy-3d data-moment={moving && moment !== null ? moment : undefined}
  data-disc={behind ? "behind" : cloud ? "up" : undefined}
  data-tier={using}
  data-look={isTrue ? "true" : wire ? "wireframe" : "3d"}
  data-wire={wire ?? undefined}
  data-band={isTrue ? shownBand : "chart"}
  data-seen={seen}
  data-hud={hud ? "on" : "off"}
  data-galaxy-dist={Math.round(dist * 10) / 10}
  data-warped={warped ? "yes" : "no"}
  data-journey={journey ? "" : undefined}
>
  <div class="stage" bind:this={box} bind:clientWidth={w} bind:clientHeight={h}>
    {#if !shared && !picture}
      <canvas bind:this={canvas} class="gpu" class:off={using !== "gpu"} aria-hidden="true"></canvas>
      <canvas bind:this={canvas2d} class="c2d" class:off={using !== "canvas"} aria-hidden="true"></canvas>
    {/if}
    {#if placeMark}<span class="place" data-place-mark style:left="{placeMark.x}px" style:top="{placeMark.y}px">{dist < offFor(12) ? "Your systems" : ""}</span>{/if}
    {#each labels as n (n.id)}<span class="name" data-galaxy-name={n.id} style:left="{n.x}px" style:top="{n.y}px">{n.name}</span>{/each}
    {#if !journey}
      <div class="zoom" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom in" onclick={() => zoomBy(1 / 1.25)}>+</button>
        <button type="button" aria-label="Zoom out" onclick={() => zoomBy(1.25)}>−</button>
      </div>
      <PictureNotes id="g3d-notes">
        <span>Drawn with {using === "gpu" ? reason : using === "canvas" ? `Canvas 2D (${reason}); the disc is drawn flat, without its bend` : "…"}.</span>
        {#if bandWords}<span data-galaxy-band={shownBand}>{bandWords}</span>{/if}
        {#if isTrue && cloud && shownBand === "visible"}<span data-galaxy-colours={telescope ? "telescope" : "eye"}>{telescope ? `Telescope colours: hydrogen's red glow has its own filter, so it stands ${TELESCOPE.line} times stronger against the stars than to an eye, and the wider blue to infrared filters spread the stars' colours. The camera's meter reads the light through the same filters.` : "As an eye would see it, only brighter: the stars' colours are pale and the hydrogen's pink is almost lost."}</span>{/if}
        {#if isTrue && cloud}<span>Its light ring by ring, the bulge and what it tore apart from the kernel at {chart.at_gyr.toFixed(1)} Gyr; where in each ring the light sits (arm widths, clouds, the bar's shape, the ragged edge) is a stand-in that moves light and never makes it (fudge register).{shownBand === "visible" && La > 0 ? ` The meter reads about ${sayNumber(La, 2)} cd/m²: a camera at f/8 and ISO 100 would need ${longTimeWords(autoShutter)}.` : ""}</span>{/if}
        {#if composed}<span data-galaxy-multi={longer.map((l) => `${l.id}:${Math.round(l.times)}`).join(" ")}>A composite of several exposures: the galaxy at the camera's ordinary one{longer.length ? `, ${longer.map((l) => `its ${l.what} ${longerWords(l.times)}`).join(", ")}, drawn over it, which no one photograph could do` : "; it has no companions or streams to bring out"}.</span>{/if}
        {#if marksWords}<span data-galaxy-warp>{marksWords}</span>{/if}
        {#if sunOn && chart.sun_radius_kpc > 0}<span>The coloured circle is the Sun's distance from the centre, {chart.sun_radius_kpc.toFixed(1)} kpc.</span>{/if}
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
  /* Its light is in the shared picture behind it. */
  .g3d.shared {
    background: none;
    pointer-events: none;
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
  /* A small tick at the place itself, its name beside it. */
  .place {
    position: absolute;
    translate: -8px -50%;
    white-space: nowrap;
    pointer-events: none;
    font: italic 14px var(--sse-font-display);
    color: var(--sse-ink);
    text-shadow: 0 0 3px var(--sse-ground), 0 0 3px var(--sse-ground);
  }
  .place::before {
    content: "";
    display: inline-block;
    box-sizing: border-box;
    width: 16px;
    height: 16px;
    margin-right: 6px;
    border: 1.5px solid var(--sse-accent);
    border-radius: 50%;
    vertical-align: middle;
  }
  .name {
    position: absolute;
    transform: translate(-2px, -50%);
    padding-left: 10px;
    white-space: nowrap;
    pointer-events: none;
    font-size: 12px;
    color: var(--sse-ink);
    text-shadow: 0 0 3px var(--sse-ground), 0 0 3px var(--sse-ground);
  }
  .name::before {
    content: "";
    position: absolute;
    left: 0;
    top: 50%;
    width: 4px;
    height: 4px;
    margin-top: -2px;
    border-radius: 50%;
    background: currentColor;
  }
  /* True: the name sits on a chip over black space, as in the system view. */
  .g3d.true-look .name {
    transform: translate(8px, -50%);
    padding: 0 4px;
    background: var(--sse-ground);
    text-shadow: none;
  }
  .g3d.true-look .name::before {
    left: -10px;
    background: var(--sse-ground);
  }
  .zoom {
    position: absolute;
    right: 8px;
    top: 8px;
    display: flex;
    gap: 0;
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
</style>
