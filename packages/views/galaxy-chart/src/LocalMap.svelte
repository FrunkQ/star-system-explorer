<!--
  The Local galaxy map's drawing (LG1, parity F1 and F2): the campaign's systems and the galaxy's own stars round them
  in one space, in every view style. Chart is the map seen from above with each system lifted on its stalk (SSE3's
  2D map); 3D turns it (above, tilted, edge-on, or Free by dragging) with a depth stretch and drop lines to the plane
  (SSE3's 3D map); True shows every star in its own colour and light against black; Wireframe is the same space as
  lines only (the shared Wireframe looks). In True with a graphics card the stars themselves are the renderer's
  (LocalSky, GZ18) and this drawing lies over them, seen by the same camera: its grid, names, routes and hands. Grids lie on the map's plane in every style: square, hex, or Traveller's
  parsec hexes with their subsector lines. Presentation only: every place is the campaign's or the kernel's.
-->
<script lang="ts" module>
  /** Each map on the page its own mask ids. */
  let maps = 0;
  import type { Pen as PenT } from "../../../chart-grammar/src/index.ts";
  import type { CameraMetered, CameraSetting, Grade, LocalStar as LocalStarT, MapPoint as MapPointT, SkyLight, ViewPort, ViewSession } from "../../../ui-contract/src/index.ts";
  import type { NearStar } from "../../../renderer/src/index.ts";
  export interface MapSystem {
    system: string;
    title: string;
    position: MapPointT;
    pen: PenT;
    life: boolean;
    stars: number;
    href: string;
    /** True writes no name on it (the table does not know it): resting on it still says it. */
    unnamed?: boolean;
    /** Where it goes in the map's chosen span (its arrow), in map units; none for no arrow. */
    motion?: MapPointT | null;
  }
  /** What True needs to draw the neighbourhood as light under the map (LocalSky). */
  export interface MapSky {
    session: ViewSession;
    /** The centre system, and where it is on the map. */
    centre: string;
    at: MapPointT;
    near: readonly NearStar[];
    known: ReadonlySet<string>;
    camera: CameraSetting;
    skyLight: SkyLight;
    grade?: Grade | null;
    /** The sky behind them. */
    on: boolean;
    onmetered?: (m: CameraMetered | null) => void;
    ontimes?: (times: number) => void;
    onport?: (p: ViewPort | null) => void;
    /** The one picture behind the levels, and where in our galaxy the centre is: with both, the wheel goes on out to it. */
    picture?: LevelPicture | null;
    place?: WayPlace | null;
  }
  export interface MapStar {
    at: MapPointT;
    star: LocalStarT;
    motion?: MapPointT | null;
  }

</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import { Pencilled, penStyle, type Pen } from "../../../chart-grammar/src/index.ts";
  import { arrowHead, pictureFrame, pictureNow, compassGrid, fitProjected, hexAt, hexCentres, hexGrid, projectPoint, squareGrid, starDot, subsectorLines, travellerHex, mapScaleBar, starColour, sayNumber, type LocalStar, type MapGrid, type MapPoint, type MapSegment, type MapFade, type MapTurn, type ViewStyle, type SystemRoute } from "../../../ui-contract/src/index.ts";
  import { bindCam, overTip, type EyeAt, starMapFrame, LEVEL_WIDTHS, type LevelPicture, orbitIn, type PageAt, zoomCam, type WayPlace, cameraAxes, orbitCamEye, camAxes, clearCentre, pixelScale, projectPoint as project, type OrbitCam, type StageCamera } from "../../../renderer/src/index.ts";
  import LocalSky from "./LocalSky.svelte";
  import { wireInk, wireSvg, type WireLook } from "./wire.ts";

  let {
    systems,
    routes,
    stars = [],
    style,
    turn,
    stretch = 1,
    grid = "squares",
    hexSize = null,
    names = true,
    showGrid = true,
    wire = "lines",
    unitWords,
    armed = null,
    flatDistances = false,
    chosen = null,
    onpoint,
    onsystem,
    onstar,
    onrest,
    onleave,
    under,
    paths = null,
    wholePaths = false,
    picture = null,
    compassCentre = null,
    fade = "view",
    sky = null,
    free = false,
    reframe = 0,
    covered = 0,
    onturned,
    oncross,
    onscale,
    onlight,
  }: {
    systems: readonly MapSystem[];
    routes: readonly SystemRoute[];
    stars?: readonly MapStar[];
    style: ViewStyle;
    /** The neighbourhood as light, for True. Left out, or with no graphics card, True is this drawing's own dots. */
    sky?: MapSky | null;
    /** Seen from is Free: the turn is the hand's. */
    free?: boolean;
    /** Bumped each time a way of seeing it, or Home, is picked: back to that framing. */
    reframe?: number;
    /** How much of the map's right side is under the card, CSS pixels: the map's middle keeps to what is left. */
    covered?: number;
    /** A drag turned True's camera: the choice becomes Free. */
    onturned?: () => void;
    /** True's camera was pushed on past the nearest it comes to a campaign system, or past the farthest out. */
    oncross?: (way: "in" | "out", system: string | null) => void;
    /** Map units one CSS pixel spans at the middle of the map. */
    onscale?: (units_per_px: number) => void;
    /** Whether the stars shown are the renderer's light (true) or this drawing's dots. */
    onlight?: (on: boolean) => void;
    /** The turn of the 3D styles as the Seen from choice gives it; a drag turns from here. */
    turn: MapTurn;
    stretch?: number;
    grid?: MapGrid;
    /** One hex across in map units (Traveller: a parsec), or null when the map's unit is not a length. */
    hexSize?: number | null;
    names?: boolean;
    showGrid?: boolean;
    wire?: WireLook;
    unitWords: string;
    /** A press on the map does something other than open: place a system, or pick the other end of a link. */
    armed?: { what: "place" | "link"; from?: MapPoint; say: (p: MapPoint) => string } | null;
    flatDistances?: boolean;
    chosen?: string | null;
    onpoint?: (p: MapPoint) => void;
    onsystem?: (system: string) => void;
    onstar?: (s: LocalStar) => void;
    onrest?: (e: PointerEvent, system: string) => void;
    onleave?: (system: string) => void;
    /** Drawn on the map's plane under everything else (a pack's area layer): a plane point to the drawing, and drawing units per map unit. */
    /** The GM's own picture behind the stars (SSE3's map background): pinned on the plane, `width` map units across, centred at cx, cy, turned `rot_deg` clockwise. */
    picture?: { url: string; width: number; aspect: number; cx: number; cy: number; rot_deg: number; opacity: number } | null;
    /** Where the compass overlay's rings are centred (the map's centre system); left out, the middle of the map. */
    compassCentre?: MapPoint | null;
    /** How the overlay fades away from the middle: by view (True and Vector fade, as a HUD; the others even), even, softly or fast. */
    fade?: MapFade;
    /** Where an engine takes the centre system's star, and where it would have gone. The map keeps its own frame unless `wholePaths` asks for all of both. */
    paths?: { free: readonly MapPoint[]; pushed: readonly MapPoint[] } | null;
    wholePaths?: boolean;
    under?: import("svelte").Snippet<[(p: readonly number[]) => { x: number; y: number }, number]>;
  } = $props();

  const S = 560;
  /** The most hex edges drawn: enough to fill a wide screen. */
  const HEX_LINES = 9000;
  /** The Chart's numbers down the left stand clear of the tool rail. */
  const EDGE_PX = 84;
  const MARGIN = 56;
  const MIN_SPAN = 10;
  /** How many times larger a mark grows as the map is zoomed into, at most. */
  const LARGER = 2.5;
  // The page's hand (rule 11), the one every level has: a camera straight over its middle, or turned about it, `dist` map
  // units of the map across its shorter side. Null: as framed.
  let page = $state.raw<OrbitCam | null>(null);
  let lastTurn: MapTurn | null = null;
  const flat = $derived(style !== "3d" && style !== "true" && style !== "wireframe");
  // One frame for every turn: the points' bounding ball, so the picture does not jump as it turns.
  const everything = $derived<MapPoint[]>([...systems.map((s) => s.position), ...stars.map((s) => s.at), ...(paths && wholePaths ? [...paths.free, ...paths.pushed] : [])]);
  const middle = $derived.by<MapPoint>(() => {
    if (!everything.length) return { x: 0, y: 0, z: 0 };
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of everything) [p.x, p.y, p.z].forEach((v, i) => ((lo[i] = Math.min(lo[i]!, v)), (hi[i] = Math.max(hi[i]!, v))));
    return { x: (lo[0]! + hi[0]!) / 2, y: (lo[1]! + hi[1]!) / 2, z: flat ? 0 : (lo[2]! + hi[2]!) / 2 };
  });

  // The picture's size in CSS pixels, and the drawing's: the map's square fills the shorter side of what the card leaves
  // clear, and its grid goes on to the edges.
  let w = $state(0);
  let h = $state(0);
  /** How far its middle has gone over from the last level's to its own, when the wheel brought it here. */
  let moved = $state(1);
  const clear = $derived(clearCentre(w, h, { right: w > 700 ? covered : 0 }));
  const centreAt = $derived<readonly [number, number]>([0.5 + (clear[0] - 0.5) * moved, 0.5 + (clear[1] - 0.5) * moved]);
  const short = $derived(Math.max(1, Math.min(2 * w * Math.min(centreAt[0], 1 - centreAt[0]) || 1, h || 1)));
  /** Drawing units in one CSS pixel. */
  const ups = $derived(w > 0 ? S / short : 1);
  const [W, H] = $derived([w > 0 ? w * ups : S, h > 0 ? h * ups : S]);

  // True with a graphics card (GZ18): the renderer's own camera, in parsecs about the centre system, with this drawing
  // laid over its picture in CSS pixels.
  let gpu = $state<boolean | null>(null);
  const lit = $derived(style === "true" && !!sky && gpu !== false && w > 0 && h > 0);
  $effect(() => {
    const on = lit && gpu === true;
    untrack(() => onlight)?.(on);
  });
  /** How far out into the neighbourhood the picture's shorter side reaches, as a share of it. */
  const FILL = 0.75;
  /** As near as the camera comes to a star, pc: about ten thousand astronomical units, well past the edge of its worlds. */
  const NEAR_PC = 0.05;
  const FOV = (45 * Math.PI) / 180;
  /** Map units in a parsec: where the map's unit is no length, one unit is drawn as a parsec. */
  const perPc = $derived(hexSize ?? 1);
  const inPc = (p: MapPoint): [number, number, number] => [(p.x - (sky?.at.x ?? 0)) / perPc, (p.y - (sky?.at.y ?? 0)) / perPc, (p.z - (sky?.at.z ?? 0)) / perPc];
  /** What the camera stands off to see: the point it goes round, and how far everything is from it, pc. */
  const round = $derived.by(() => {
    const ps = everything.map(inPc);
    const m = inPc(middle);
    const reach = (x: number, y: number) => Math.max(MIN_SPAN / 2 / perPc, ...ps.map((q) => Math.hypot(q[0] - x, q[1] - y, q[2])));
    const r0 = reach(0, 0);
    // Round the centre system itself, unless it stands well to one side of the rest.
    const [x, y] = Math.hypot(m[0], m[1]) > 0.3 * r0 ? [m[0], m[1]] : [0, 0];
    const own = systems.map((s) => inPc(s.position)).map((q) => Math.hypot(q[0] - x, q[1] - y, q[2]));
    const r = reach(x, y);
    // Every system of the campaign's is in the picture; the galaxy's stars run on past its edges.
    return { x, y, r, fit: Math.max(FILL * r, 1.2 * Math.max(0, ...own)) };
  });
  const reach = $derived(round.r);
  const isTrue = $derived(style === "true");
  const isWire = $derived(style === "wireframe");
  // Where the hand has put it, until another way of seeing it is picked or the map holds more or less.
  let own = $state<OrbitCam | null>(null);
  /** A campaign system the camera is closing on: the wheel goes on into it (UR6). */
  const INTO_PC = (1e6 * LEVEL_WIDTHS.find((l) => l.level === "local")!.down!) / 2 / Math.tan(FOV / 2);
  const closing = $derived.by(() => {
    if (!sky?.picture || !place || (!isTrue && !isWire)) return null;
    const a = camAxes(paged ? pageCam : cam).f;
    const at = paged ? inPc({ x: pageCam.pan[0], y: pageCam.pan[1], z: middle.z }) : ([cam.pan[0] + flown[0], cam.pan[1] + flown[1], flown[2]] as [number, number, number]);
    const width = paged ? pageCam.dist / perPc : 2 * cam.dist * Math.tan(FOV / 2);
    let best: { system: string; to: [number, number, number]; look: [number, number, number]; d: number } | null = null;
    for (const s of systems) {
      const q = inPc(s.position);
      // A page's own heights are drawn stretched, or up it on the flat one, and how deep in it a thing is does not show.
      const to: [number, number, number] = !paged ? q : flat ? [q[0], q[1] + q[2] * stretch, at[2]] : [q[0], q[1], at[2] + (q[2] - at[2]) * stretch];
      const v = [to[0] - at[0], to[1] - at[1], to[2] - at[2]] as const;
      const deep = paged ? v[0] * a[0] + v[1] * a[1] + v[2] * a[2] : 0;
      const d = Math.hypot(v[0] - a[0] * deep, v[1] - a[1] * deep, v[2] - a[2] * deep);
      if (d < 0.1 * width && (!best || d < best.d)) best = { system: s.system, to, look: [at[0] + a[0] * deep, at[1] + a[1] * deep, at[2] + a[2] * deep], d };
    }
    return best;
  });
  /** Out to where our galaxy's level takes over, and a little past it. */
  const OUT_PC = (1.1e6 * LEVEL_WIDTHS.find((l) => l.level === "local")!.up!) / 2 / Math.tan(FOV / 2);
  /** Where the centre stands in our galaxy; until it is read, where the wheel that came in was closing on. */
  let met = $state.raw<readonly [number, number, number] | null>(null);
  const onmet = (at: EyeAt) => void (at.goal && (!at.system || at.system === sky?.centre) && (met = [at.goal[0] * 1e6, at.goal[1] * 1e6, at.goal[2] * 1e6]));
  const place = $derived<Pick<WayPlace, "pc"> | null>(sky?.place ?? (met && { pc: [...met] }));
  const goesOut = $derived(!!sky?.picture && !!place);
  /** Drawn on the page, with no camera of light: the hand is the page's (UR5b). */
  const paged = $derived(style !== "true" || !sky || gpu === false);
  const PITCH = 1.55;
  const limits = $derived({ pitch: PITCH, near: closing ? 0.6 * INTO_PC : Math.min(NEAR_PC, reach / 20, own?.dist ?? Infinity), far: goesOut ? OUT_PC : reach * 12 });
  const fitted = $derived<OrbitCam>({ yaw: -Math.PI / 2 - (turn.yaw_deg * Math.PI) / 180, pitch: Math.min(PITCH, (turn.tilt_deg * Math.PI) / 180), dist: (round.fit * h) / Math.tan(FOV / 2) / short, pan: [round.x, round.y] });
  // Where the point the camera goes round has been carried to by flying, pc from where it was framed: the shared
  // orbit goes round a point on the map's plane, and most stars are above or below it.
  let flown = $state<[number, number, number]>([0, 0, 0]);
  let wheelAt: { clientX: number; clientY: number; timeStamp: number } | null = null;
  let glide: { left: number; to: [number, number, number] | null; system: string | null; at: number } | null = null;
  let gliding: (() => void) | null = null;
  let stoodSince = 0;
  let lastReach = 0;
  // The wheel brought the camera here from our galaxy: it stays so until a framing is asked for, and the picture's middle
  // goes over from that level's to what the card leaves clear.
  let carried = false;
  const ARRIVE_MS = 900;
  /** Out of one of these systems it comes out at that one, where it stands here. */
  const cameFrom = (id: string | undefined) => (id ? systems.find((s) => s.system === id)?.position : undefined) ?? null;
  let homing: { to: [number, number, number]; system: string | null } | null = null;
  function arrive(c: OrbitCam, at: [number, number, number], system?: string) {
    const s = cameFrom(system);
    const p = s && inPc(s);
    homing = p ? { to: p, system: system! } : null;
    carried = true;
    own = p ? { ...c, pan: [p[0], p[1]] } : c;
    flown = p ? [0, 0, p[2]] : at;
    comeOver();
  }
  // The same turn of the wheel that came in from our galaxy goes on to the centre system, wherever the hand is; after a
  // pause it goes to what is under the hand.
  const PAUSE_MS = 600;
  let turning: number | null = null;
  function onwheelfirst(e: WheelEvent) {
    wheelAt = e;
    if (turning !== null) turning = e.timeStamp - turning > PAUSE_MS ? null : e.timeStamp;
  }
  function comeOver() {
    turning = performance.now();
    moved = 0;
    const began = pictureNow();
    const step = (ms: number) => {
      const u = Math.min(1, Math.max(0, (ms - began) / ARRIVE_MS));
      moved = u * u * (3 - 2 * u);
      if (u < 1) arriving = pictureFrame(step);
    };
    arriving = pictureFrame(step);
  }
  let arriving: (() => void) | null = null;
  $effect(() => () => arriving?.());
  function backToFrame() {
    carried = false;
    own = null;
    flown = [0, 0, 0];
    glide = null;
    stoodSince = 0;
  }
  $effect.pre(() => {
    const r = reach;
    if (Math.abs(r - lastReach) > 1e-6 * r) ((lastReach = r), !carried && backToFrame());
  });
  const cam = $derived(own ?? fitted);
  const lens = $derived.by<StageCamera>(() => {
    const a = camAxes(cam);
    return { forward: a.f, up: a.u, fovY: FOV, centre: centreAt };
  });
  const eye = $derived.by<[number, number, number]>(() => {
    const e = orbitCamEye(cam);
    return [e[0] + flown[0], e[1] + flown[1], e[2] + flown[2]];
  });
  const EPS = $derived(cam.dist / 200);

  // Coming closer is a flight, as the Grand Zoom's: the wheel carries the eye toward the star under the hand, so the
  // rest go by at their own distances, and going back leads home to the whole neighbourhood. One notch is eased over a
  // moment. Pushed on at the end of either way it goes on to the next level: into a campaign system, or out to the galaxy.
  const GLIDE_MS = 110;
  const PUSH_MS = 350;
  const AIM_PX = 40;
  /** From about here in, parsecs across, no other system shows for miles: the wheel goes to the one in the picture wherever the hand is. */
  const ALONE_PC = 3;
  function inPicture(see: (q: [number, number, number]) => { x: number; y: number } | null): MapSystem | null {
    const [x0, y0, bw, bh] = box4;
    let best: MapSystem | null = null;
    let near = Infinity;
    for (const s of systems) {
      const p = see(inPc(s.position));
      if (!p || p.x < x0 || p.y < y0 || p.x > x0 + bw || p.y > y0 + bh) continue;
      const d = Math.hypot(p.x - x0 - bw * centreAt[0], p.y - y0 - bh * centreAt[1]);
      if (d < near) ((near = d), (best = s));
    }
    return best;
  }
  /** What a flight goes toward: the nearest star to the hand, or what lies under it as far off as the camera looks. */
  function aim(e: { clientX: number; clientY: number }): { to: [number, number, number]; system: string | null } {
    const [x, y] = toDrawing(e);
    let best: { to: [number, number, number]; system: string | null } | null = null;
    let near = AIM_PX;
    const see = (at: MapPoint, system: string | null) => {
      const p = onSky(inPc(at));
      const d = p ? Math.hypot(p.x - x, p.y - y) : Infinity;
      if (d < near) ((near = d), (best = { to: inPc(at), system }));
    };
    for (const s of systems) see(s.position, s.system);
    const alone = goesOut && cam.dist < ALONE_PC ? inPicture(onSky) : null;
    // Right by a system, the stars behind it are no nearer for a whole turn of the wheel: one under the hand is not meant.
    for (const m of stars) if (!alone || (onSky(inPc(m.at))?.d ?? Infinity) < 10 * cam.dist) see(m.at, null);
    if (best) return best;
    if (alone) return { to: inPc(alone.position), system: alone.system };
    const { f, r, u } = cameraAxes(lens);
    const k = pixelScale(lens, w, h);
    const [a, b] = [(x - w * centreAt[0]) / k, -(y - h * centreAt[1]) / k];
    return { to: [0, 1, 2].map((i) => eye[i]! + (f[i]! + r[i]! * a + u[i]! * b) * cam.dist) as [number, number, number], system: null };
  }
  /** Going back from `from` off to `to`: how much is left of how far to one side of the whole map it looks. None once that is in view. */
  const goingBack = (from: number, to: number, whole: number) => (from < whole ? Math.max(0, (whole - to) / (whole - from)) : 0);
  /** Take `share` of the flight that is left. Everything draws in on the point it goes to, which keeps its place on the
   * picture; going back, the point the camera goes round returns to the middle. */
  function fly(share: number) {
    const g = glide;
    if (!g) return;
    const o = cam;
    const want = o.dist * Math.exp(g.left * share);
    const dist = Math.min(limits.far, Math.max(limits.near, want));
    const q = dist / o.dist;
    const at = [o.pan[0] + flown[0], o.pan[1] + flown[1], flown[2]];
    const home = [round.x, round.y, 0];
    const to = q < 1 ? (g.to ?? at) : home;
    // A system flown to comes to the middle on the way, for the wheel to go on into it.
    const k = q < 1 ? (g.system && goesOut ? q * q : q) : goingBack(o.dist, dist, fitted.dist);
    flown = [0, 1, 2].map((i) => to[i]! + (at[i]! - to[i]!) * k - (i < 2 ? o.pan[i]! : 0)) as [number, number, number];
    own = { ...o, dist };
    if (goesOut) queueMicrotask(() => sky?.picture?.zoomed());
    g.left *= 1 - share;
    if (dist !== want) ((glide = null), (stoodSince = stoodSince || pictureNow()));
    else stoodSince = 0;
  }
  function flying(o: OrbitCam, factor: number): OrbitCam | undefined {
    const now = pictureNow();
    const e = wheelAt;
    wheelAt = null;
    const inward = factor < 1;
    const stop = inward ? limits.near : limits.far;
    if (Math.abs(o.dist / stop - 1) < 1e-6 && stoodSince) {
      // By the hand's own clock: a slow picture is not a pause.
      const hand = e?.timeStamp ?? now;
      const waited = hand - stoodSince > PUSH_MS;
      const t = e && inward ? aim(e) : null;
      // At its end: a push made after a pause goes on; what is left of the last one does not.
      if (waited && (inward ? t?.system : !goesOut)) ((stoodSince = 0), oncross?.(inward ? "in" : "out", t?.system ?? null));
      else if (!waited) stoodSince = Math.max(stoodSince, hand);
      return undefined;
    }
    // The same flight goes on toward what it set out for while the notches keep coming.
    const same = glide && now - glide.at < 400 && glide.to && inward;
    const t = same ? glide! : inward && turning !== null ? (homing ?? { to: [0, 0, 0] as [number, number, number], system: sky?.centre ?? null }) : inward && e ? aim(e) : { to: null, system: null };
    glide = { left: Math.log(factor) + (glide && Math.sign(glide.left) === Math.sign(Math.log(factor)) ? glide.left : 0), to: t.to, system: t.system, at: now };
    if (!gliding) {
      let was = now;
      const step = (ms: number) => {
        gliding = null;
        if (!glide) return;
        const dt = Math.max(1, ms - was);
        was = ms;
        fly(Math.abs(glide.left) < 1e-3 ? 1 : 1 - Math.exp(-dt / GLIDE_MS));
        if (glide && Math.abs(glide.left) < 1e-6) glide = null;
        if (glide) gliding = pictureFrame(step);
      };
      gliding = pictureFrame(step);
    }
    return undefined;
  }
  $effect(() => () => gliding?.());

  /** A place, pc about the centre, on the picture; null behind the eye. */
  function onSky(p: readonly [number, number, number]): { x: number; y: number; d: number } | null {
    const q = project(lens, w, h, [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]]);
    return q && q.depth > EPS ? { x: q.x, y: q.y, d: q.depth } : null;
  }

  const turnOf = (c: OrbitCam): MapTurn => ({ yaw_deg: (((-90 - (c.yaw * 180) / Math.PI) % 360) + 540) % 360 - 180, tilt_deg: (c.pitch * 180) / Math.PI });
  const shownTurn = $derived<MapTurn>(flat ? { yaw_deg: 0, tilt_deg: 90 } : lit ? turnOf(cam) : page ? turnOf(page) : turn);
  let lastFrame = untrack(() => reframe);
  $effect.pre(() => {
    if (reframe !== lastFrame) {
      lastFrame = reframe;
      backToFrame();
      // Chart's two faces are one camera (CF1): the other one opens where this one was.
      page = page && tips() ? { ...page, yaw: wholePage.yaw, pitch: wholePage.pitch } : null;
    }
    if (lastTurn && !free && (lastTurn.yaw_deg !== turn.yaw_deg || lastTurn.tilt_deg !== turn.tilt_deg)) backToFrame();
    if (lastTurn && (lastTurn.yaw_deg !== turn.yaw_deg || lastTurn.tilt_deg !== turn.tilt_deg) && page && !free) page = { ...page, yaw: wholePage.yaw, pitch: wholePage.pitch };
    lastTurn = turn;
  });
  const rel = (p: MapPoint): MapPoint => ({ x: p.x - middle.x, y: p.y - middle.y, z: p.z - middle.z });
  const frame = $derived.by(() => {
    const r = Math.max(MIN_SPAN / 2, ...everything.map((p) => Math.hypot(p.x - middle.x, p.y - middle.y, (flat ? p.z : p.z - middle.z) * (flat ? 1 : stretch))));
    return fitProjected([{ x: -r, y: -r, depth: 0 }, { x: r, y: r, depth: 0 }], S, MARGIN, MIN_SPAN);
  });
  const upp = $derived(frame.unitsPerPx);
  /** The chart's two faces. Each puts the map on the page by straight lines alone, so one goes over to the other by what lies
   * between the two places each point has: a tip from above, with no jump (CF1). */
  const face = $derived<"flat" | "turned" | null>(lit || isTrue || isWire ? null : flat ? "flat" : "turned");
  type Lie = { face: "flat" | "turned"; o: number[]; x: number[]; y: number[]; z: number[] };
  /** Where the face shown puts the map's corner and its three ways, as shares of the picture. */
  function lieNow(): Lie | null {
    if (!face || !w || !h) return null;
    const on = (p: MapPoint) => {
      const q = atNow(p);
      return [(q.x - box4[0]) / box4[2], (q.y - box4[1]) / box4[3]];
    };
    const o = on({ x: 0, y: 0, z: 0 });
    const way = (p: MapPoint) => on(p).map((v, i) => v - o[i]!);
    return { face, o, x: way({ x: 1, y: 0, z: 0 }), y: way({ x: 0, y: 1, z: 0 }), z: way({ x: 0, y: 0, z: 1 }) };
  }
  let lay: Lie | null = null;
  let tip = $state.raw<{ from: Lie; u: number } | null>(null);
  /** Whether the map is going from one face of the chart to the other. */
  const tips = () => !!lay && !!face && lay.face !== face;
  let stopTip = () => {};
  $effect.pre(() => {
    void face;
    untrack(() => {
      stopTip();
      tip = null;
      if (!tips() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const from = lay!;
      tip = { from, u: 0 };
      stopTip = overTip((u) => (tip = { from, u: u * u * (3 - 2 * u) }), () => (tip = null));
    });
  });
  $effect(() => {
    lay = lieNow();
  });
  $effect(() => () => stopTip());
  function at(p: MapPoint): { x: number; y: number; d: number } {
    const q = atNow(p);
    if (!tip) return q;
    const { from: a, u } = tip;
    const was = (i: number) => box4[i]! + box4[i + 2]! * (a.o[i]! + a.x[i]! * p.x + a.y[i]! * p.y + a.z[i]! * p.z);
    return { x: was(0) * (1 - u) + q.x * u, y: was(1) * (1 - u) + q.y * u, d: q.d };
  }
  /** A map point on the drawing: x, y in drawing units, and its depth (farther is bigger). */
  function atNow(p: MapPoint): { x: number; y: number; d: number } {
    if (lit) return onSky(inPc(p)) ?? { x: -1e4, y: -1e4, d: -1 };
    if (flat) {
      // The chart: seen from above, a system lifted up the page by its height, on its stalk.
      const q = rel(p);
      return { x: S / 2 + q.x / upp, y: S / 2 - (q.y + q.z * stretch) / upp, d: 0 };
    }
    const q = projectPoint(rel(p), shownTurn, stretch);
    return { x: S / 2 + q.x / upp, y: S / 2 - q.y / upp, d: q.depth };
  }
  /** A straight line on the map as it is drawn, cut where it goes behind the eye; null when all of it does. */
  function seg(a: MapPoint, b: MapPoint): { p: { x: number; y: number }; q: { x: number; y: number } } | null {
    if (!lit) return { p: at(a), q: at(b) };
    let [m, n] = [inPc(a), inPc(b)];
    const depth = (v: readonly number[]) => (v[0]! - eye[0]) * lens.forward[0] + (v[1]! - eye[1]) * lens.forward[1] + (v[2]! - eye[2]) * lens.forward[2];
    const [dm, dn] = [depth(m), depth(n)];
    const edge = EPS * 2;
    if (dm < edge && dn < edge) return null;
    if (dm < edge || dn < edge) {
      const t = (edge - dm) / (dn - dm);
      const c: [number, number, number] = [m[0] + (n[0] - m[0]) * t, m[1] + (n[1] - m[1]) * t, m[2] + (n[2] - m[2]) * t];
      if (dm < edge) m = c;
      else n = c;
    }
    const [p, q] = [onSky(m), onSky(n)];
    return p && q ? { p, q } : null;
  }
  /** Many lines as one path: a grid of thousands follows the camera as one mark. */
  /** To a tenth of a pixel: a grid is thousands of lines. */
  const tenth = (v: number) => Math.round(v * 10) / 10;
  const asPath = (ls: readonly MapSegment[]) => ls.map(([a, b]) => seg(a, b)).map((s) => (s ? `M${tenth(s.p.x)} ${tenth(s.p.y)}L${tenth(s.q.x)} ${tenth(s.q.y)}` : "")).join("");
  const ground = (p: MapPoint): MapPoint => ({ x: p.x, y: p.y, z: 0 });
  /** The map point on the plane under a drawing point (when the plane is not seen edge-on). */
  function planeAt(px: number, py: number, z = 0): MapPoint | null {
    if (lit) {
      const { f, r, u } = cameraAxes(lens);
      const k = pixelScale(lens, w, h);
      const [a, b] = [(px - w * centreAt[0]) / k, -(py - h * centreAt[1]) / k];
      const dir = [0, 1, 2].map((i) => f[i]! + r[i]! * a + u[i]! * b);
      const t = (-(sky?.at.z ?? 0) / perPc - eye[2]) / dir[2]!;
      if (!(t > 0) || t > reach * 20) return null;
      return { x: (eye[0] + dir[0]! * t) * perPc + (sky?.at.x ?? 0), y: (eye[1] + dir[1]! * t) * perPc + (sky?.at.y ?? 0), z: 0 };
    }
    const sx = (px - S / 2) * upp;
    const sy = -(py - S / 2) * upp;
    if (flat) return { x: sx + middle.x, y: sy + middle.y, z: 0 };
    const tilt = (shownTurn.tilt_deg * Math.PI) / 180;
    if (Math.abs(Math.sin(tilt)) < 0.2) return null;
    // On the plane: screen y = y' sin(tilt) + (z - middle.z) stretch cos(tilt).
    const y1 = (sy + (middle.z - z) * stretch * Math.cos(tilt)) / Math.sin(tilt);
    const yaw = (shownTurn.yaw_deg * Math.PI) / 180;
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    return { x: sx * c + y1 * s + middle.x, y: -sx * s + y1 * c + middle.y, z: 0 };
  }

  const wholePage = $derived<OrbitCam>({ yaw: -Math.PI / 2 - (turn.yaw_deg * Math.PI) / 180, pitch: (turn.tilt_deg * Math.PI) / 180, dist: S * upp, pan: [middle.x, middle.y] });
  // The page looks at its own middle plane, which moves as more stars are read: what the hand has in view stays where it is.
  let planeZ = untrack(() => middle.z);
  $effect.pre(() => {
    const dz = (middle.z - planeZ) * stretch;
    planeZ = middle.z;
    untrack(() => {
      if (!page || flat || !dz || Math.abs(Math.sin(page.pitch)) < 0.05) return;
      const t = dz / Math.tan(page.pitch);
      page = { ...page, pan: [page.pan[0] + Math.cos(page.yaw) * t, page.pan[1] + Math.sin(page.yaw) * t] };
    });
  });
  const pageCam = $derived(page ?? wholePage);
  const zoom = $derived(wholePage.dist / pageCam.dist);
  const pan = $derived.by<[number, number]>(() => {
    const q = atNow({ x: pageCam.pan[0], y: pageCam.pan[1], z: middle.z });
    return [S / 2 - q.x, S / 2 - q.y];
  });
  /** The map's own frame in space: where the centre system stands in our galaxy, in map units. */
  const inGalaxy = $derived(sky && place ? starMapFrame(place.pc, perPc, [sky.at.x, sky.at.y, sky.at.z]) : null);
  /** The widest the page goes: as framed, or out to where our galaxy's level takes over and a little past it. */
  const widest = $derived(goesOut ? Math.max(wholePage.dist, 1.1e6 * LEVEL_WIDTHS.find((l) => l.level === "local")!.up! * perPc) : wholePage.dist);
  const pageHolds = $derived({ pitch: 1.55, near: closing ? 0.6e6 * LEVEL_WIDTHS.find((l) => l.level === "local")!.down! * perPc : Math.min(wholePage.dist / 40, pageCam.dist), far: widest });
  /** The campaign system nearest the hand on the page, within its reach. */
  function systemAt(e: { clientX: number; clientY: number }): MapPoint | null {
    const [x, y] = toDrawing(e);
    let near = AIM_PX / zoom;
    let best: MapPoint | null = null;
    for (const s of systems) {
      const p = at(s.position);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < near) ((near = d), (best = s.position));
    }
    return best;
  }
  const hand: PageAt["hand"] = {
    get: () => pageCam,
    set: (c) => (page = c),
    limits: () => pageHolds,
    fovY: () => 2 * Math.atan(0.5),
    flat: () => flat,
    ignore: "a, button",
    onturned: () => !flat && !free && onturned?.(),
    onpress: (e) => onlit(e),
    /** Coming closer, what is under the hand keeps its place; going back leads to the whole map. */
    zoom(c, by) {
      const to = zoomCam(c, by, pageHolds);
      const e = wheelAt;
      wheelAt = null;
      const q = to.dist / c.dist;
      const into = q < 1 && goesOut && (isTrue || isWire) ? (turning !== null ? (cameFrom(homing?.system ?? undefined) ?? sky!.at) : ((e && systemAt(e)) || (c.dist / perPc < ALONE_PC ? (inPicture((q) => at({ x: onMap(q)[0], y: onMap(q)[1], z: onMap(q)[2] }))?.position ?? null) : null))) : null;
      const drawn = into && at({ x: into.x, y: into.y, z: into.z });
      const t = q < 1 ? (drawn ? planeAt(drawn.x, drawn.y, middle.z) : turning !== null && sky ? sky.at : e && planeAt(...toDrawing(e), middle.z)) : middle;
      if (!t) return to;
      // One of the systems comes to the middle on the way, for the wheel to go on into it.
      const k = q < 1 ? (drawn ? q * q : q) : goingBack(c.dist, to.dist, wholePage.dist);
      return { ...to, pan: [t.x + (c.pan[0] - t.x) * k, t.y + (c.pan[1] - t.y) * k] };
    },
  };
  const onMap = (p: readonly [number, number, number]): [number, number, number] => [p[0] * perPc + (sky?.at.x ?? 0), p[1] * perPc + (sky?.at.y ?? 0), p[2] * perPc + (sky?.at.z ?? 0)];
  let coming = $state.raw<EyeAt | null>(null);
  let onplaced: (() => void) | null = null;
  const front = $derived(sky?.picture ?? null);
  $effect(() => {
    const [el, pic] = [host, front];
    if (!el || !paged) return;
    return untrack(() => {
      if (!pic) {
        const c = bindCam(el, { ...hand, height: () => Math.min(w, h) });
        return () => c.detach();
      }
      const p = pic.page(el, {
        level: "local",
        frame: () => inGalaxy,
        look: () => (closing ? onMap(closing.look) : [pageCam.pan[0], pageCam.pan[1], middle.z]),
        goal: () => closing && onMap(closing.to),
        system: () => closing?.system ?? null,
        arrive: (at) => ((coming = at), onmet(at)),
        hand,
        // Its place among the stars is read: what else there is fills in.
        drawn: () => (coming ? new Promise<void>((done) => (onplaced = done)) : Promise.resolve()).then(tick),
      });
      return () => p.dispose();
    });
  });
  $effect(() => {
    const [c, f] = [coming, inGalaxy];
    if (!c || !f) return;
    untrack(() => {
      const o = orbitIn(f, c).cam;
      const s = cameFrom(c.system);
      homing = s ? { to: inPc(s), system: c.system! } : null;
      // On the page's own middle plane, where the system is drawn.
      const q = s && at(s);
      const on = q && planeAt(q.x, q.y, middle.z);
      if (on) o.pan = [on.x, on.y];
      page = flat ? { ...wholePage, dist: o.dist, pan: o.pan } : { ...o, pitch: Math.max(-pageHolds.pitch, Math.min(pageHolds.pitch, o.pitch)) };
      coming = null;
      comeOver();
      onplaced?.();
      onplaced = null;
    });
  });
  const box4 = $derived<readonly [number, number, number, number]>(lit ? [0, 0, w, h] : [S / 2 - (W * centreAt[0]) / zoom - pan[0], S / 2 - (H * centreAt[1]) / zoom - pan[1], W / zoom, H / zoom]);
  const view = $derived(box4.join(" "));
  let svg = $state<SVGSVGElement | null>(null);
  let host = $state<HTMLElement | null>(null);
  function toDrawing(e: { clientX: number; clientY: number }): [number, number] {
    const r = svg?.getBoundingClientRect();
    if (!r || !r.width) return [S / 2, S / 2];
    const [vx, vy, vw, vh] = box4;
    return [vx + ((e.clientX - r.left) / r.width) * vw, vy + ((e.clientY - r.top) / r.height) * vh];
  }
  let ghost = $state<[number, number] | null>(null);
  function ondown(e: PointerEvent) {
    if (e.button !== 0) return;
    if (armed?.what === "place") {
      const [mx, my] = toDrawing(e);
      const p = planeAt(mx, my);
      if (p) {
        e.preventDefault();
        e.stopPropagation();
        onpoint?.(p);
      }
      return;
    }
    glide = null;
  }
  function onmove(e: PointerEvent) {
    if (armed) ghost = toDrawing(e);
    over = !lit || armed || e.buttons ? null : (starAt(e)?.star.address ?? null);
  }
  // In True the stars are light, not marks: a press or a rest finds the nearest one drawn, within a finger's width.
  const REACH_PX = 14;
  let over = $state<string | null>(null);
  function starAt(e: { clientX: number; clientY: number }): MapStar | null {
    const [x, y] = toDrawing(e);
    let best: MapStar | null = null;
    let near = REACH_PX;
    for (const m of stars) {
      const p = at(m.at);
      const d = before(p.d) ? Math.hypot(p.x - x, p.y - y) : Infinity;
      if (d < near) ((near = d), (best = m));
    }
    return best;
  }
  function onlit(e: PointerEvent) {
    if (armed) return;
    const m = starAt(e);
    if (m) onstar?.(m.star);
  }
  const marked = $derived(lit ? stars.filter((m) => m.star.address === over || m.star.address === chosen) : []);
  const starWords = (s: LocalStar) => `${sayNumber(s.distance_pc, 3)} pc · ${s.phase || "star"}${s.companions ? ` with ${s.companions} companion${s.companions > 1 ? "s" : ""}` : ""}`;

  function press(e: MouseEvent, system: string) {
    if (armed?.what === "link") {
      e.preventDefault();
      onsystem?.(system);
    }
  }

  /** How many times over the whole map the page shows, going out from it, by twos: the grid is ruled wider for each. */
  const out = $derived(lit ? 1 : 2 ** Math.ceil(Math.log2(Math.max(1, 1 / zoom)) - 1e-9));
  // The grid on the map's plane, round everything drawn.
  const box = $derived.by<[number, number, number, number]>(() => {
    // The Chart's goes on to the picture's edges; a turned map is a board round what is on it.
    const r = lit ? reach * perPc * 1.5 : (S / 2) * upp * 1.1 * out;
    const [rx, ry] = flat ? [W * Math.max(centreAt[0], 1 - centreAt[0]) * upp * 1.1 * out, H * Math.max(centreAt[1], 1 - centreAt[1]) * upp * 1.1 * out] : [r, r];
    const c = lit ? { x: (sky?.at.x ?? 0) + round.x * perPc, y: (sky?.at.y ?? 0) + round.y * perPc } : middle;
    return [c.x - rx, c.y - ry, c.x + rx, c.y + ry];
  });
  /** Map units one CSS pixel spans in the middle: as shown now, and as first framed (which the grid is ruled for, so it
   * stays put as the camera moves). */
  const pxNow = $derived(lit ? (cam.dist * perPc) / pixelScale(lens, w, h) : (upp * ups) / zoom);
  const upg = $derived(lit ? (fitted.dist * perPc) / pixelScale(lens, w, h) : upp * out);
  $effect(() => {
    const u = pxNow;
    untrack(() => onscale)?.(u);
  });
  // The overlay's fade (SSE3's falloff): a mask bright in the middle, gone toward the edge.
  const fadeIs = $derived(fade === "view" ? (style === "true" || (style === "wireframe" && wire === "vector") ? "soft" : "even") : fade);
  const fadeId = `lm-fade-${++maps}`;
  const fadeAt = $derived(at({ ...(compassCentre && (grid === "compass" || grid === "compass-scaled") ? compassCentre : middle), z: 0 }));
  // Ring distances in the short form ("5 pc"), so neighbouring rings' labels do not run into each other.
  const ringUnit = $derived(unitWords === "parsecs" ? "pc" : unitWords === "light years" ? "ly" : unitWords);
  // A hex's number grows with the hex, a fifth of its width, so it always sits inside it.
  const hexFont = $derived(lit ? Math.min(18, (hexSize ?? 1) / pxNow / 5) : Math.min((18 * Math.min(Math.sqrt(zoom), LARGER)) / zoom, (hexSize ?? 1) / upp / 5));
  /** How clearly the picture shows each star, 0 to 1 (True, drawn as light). */
  let shown = $state.raw<ReadonlyMap<string, number> | null>(null);
  // Arrows in the drawing's own space, with a head: two short strokes back from the tip. Too short to see: left out.
  const arrows = $derived.by(() => {
    const out: { id: string; p: { x: number; y: number }; q: { x: number; y: number }; head: string; ours: boolean; seen: number }[] = [];
    const add = (id: string, from: MapPoint, d: MapPoint | null | undefined, ours: boolean) => {
      // An arrow is as clear as its star: from one too faint to see it hung in empty space. The chosen star's always shows.
      const seen = !lit || ours || chosen === id ? 1 : (shown?.get(id) ?? 1);
      if (!d || seen <= 0 || (lit && at(from).d < 0)) return;
      const s = seg(from, { x: from.x + d.x, y: from.y + d.y, z: from.z + d.z });
      if (!s) return;
      const len = Math.hypot(s.q.x - s.p.x, s.q.y - s.p.y);
      if (len < 2 * k) return;
      out.push({ id, ...s, head: arrowHead(s.p, s.q, Math.min(7 * k, len * 0.35)), ours, seen });
    };
    for (const m of stars) add(m.star.address, m.at, m.motion, false);
    for (const s of systems) add(s.system, s.position, s.motion, true);
    return out;
  });
  type Words = { at: MapPoint; text: string; kind: "hex" | "ring" | "bearing" | "edge"; /** A number that stays by the page's own edge as it slides under it. */ along?: "top" | "left" };
  const gridLines = $derived.by<{ thin: MapSegment[]; thick: MapSegment[]; words: Words[] }>(() => {
    const none = { thin: [], thick: [], words: [] };
    if (!showGrid || grid === "none") return none;
    if (grid === "squares") {
      // Ruled like a chart: every fifth line heavier; on the Chart the lines are numbered along the top and left.
      const step = mapScaleBar(upg, 110).units;
      const major = (v: number) => Math.abs(v / (5 * step) - Math.round(v / (5 * step))) < 1e-6;
      const all = squareGrid(box, step);
      const words: Words[] = [];
      if (flat) {
        for (const [a, b] of all) {
          if (a.x === b.x) words.push({ at: { x: a.x, y: 0, z: 0 }, text: sayNumber(a.x, 3), kind: "edge", along: "top" });
          else words.push({ at: { x: 0, y: a.y, z: 0 }, text: sayNumber(a.y, 3), kind: "edge", along: "left" });
        }
      }
      return { thin: all.filter(([a, b]) => !major(a.x === b.x ? a.x : a.y)), thick: all.filter(([a, b]) => major(a.x === b.x ? a.x : a.y)), words };
    }
    if (grid === "compass" || grid === "compass-scaled") {
      // SSE3's compass: rings and bearings round the map's centre system, out past everything drawn.
      const c = compassCentre ?? middle;
      const reach = Math.max(MIN_SPAN / 2, ...everything.map((p) => Math.hypot(p.x - c.x, p.y - c.y)));
      const g = compassGrid({ x: c.x, y: c.y, z: 0 }, reach, grid === "compass-scaled");
      return {
        thin: g.spokes,
        thick: g.rings,
        words: [
          ...g.ringLabels.map((l) => ({ at: l.at, text: `${sayNumber(l.value, 3)} ${ringUnit}`, kind: "ring" as const })),
          ...g.bearings.map((b) => ({ at: b.at, text: `${b.deg}°`, kind: "bearing" as const })),
        ],
      };
    }
    const size = grid === "traveller" || grid === "subsector" ? hexSize : mapScaleBar(upg, 60).units;
    if (!size) return none;
    // Hexes too small to see are left out; the subsector borders stay. Traveller numbers each hex once it is big
    // enough to read (CCRR, counted from the map's own hex 0101).
    const px = size / upg;
    const thin = px >= 5 ? hexGrid(box, size, HEX_LINES) : [];
    const thick = grid === "traveller" || grid === "subsector" ? subsectorLines(box, size) : [];
    const words: Words[] =
      grid === "traveller" && (lit ? size / pxNow : (px * out) * zoom) >= 30
        ? hexCentres(box, size, 600).map((h) => ({ at: { x: h.x, y: h.y + size * 0.3, z: 0 }, text: travellerHex(h.col, h.row).hex, kind: "hex" as const }))
        : [];
    return { thin, thick, words };
  });

  // Draw far things first.
  const systemsDrawn = $derived(systems.map((s) => ({ s, p: at(s.position), g: at(ground(s.position)) })).sort((a, b) => b.p.d - a.p.d));
  const starsDrawn = $derived(stars.map((m) => ({ m, p: at(m.at), g: at(ground(m.at)) })).sort((a, b) => b.p.d - a.p.d));
  const placeOf = $derived(new Map(systems.map((s) => [s.system, s.position])));
  const size = (s: MapSystem) => 5 + Math.min(4, s.stars) * 1.5;
  // Marks and names keep their size on the screen however large the map is, a little larger as it is first zoomed into.
  const k = $derived(lit ? 0.85 : (Math.min(1, 1.1 * ups) * Math.min(Math.sqrt(zoom), LARGER)) / zoom);
  /** In front of the eye. A page has no eye in it: all of it is. */
  const before = (d: number) => !lit || d >= 0;
  /** Each name's baseline: names that would sit on one another step down a line, top of the page first. */
  const nameY = $derived.by(() => {
    const out = new Map<string, number>();
    const line = 20 * k;
    const placed: { x0: number; x1: number; y: number }[] = [];
    for (const { s, p } of [...systemsDrawn].sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x)) {
      const x0 = p.x + (size(s) + 6) * k;
      const x1 = x0 + s.title.length * 10 * k;
      let y = p.y + 4 * k;
      for (let guard = 0; guard < 12 && placed.some((o) => o.x0 < x1 && x0 < o.x1 && Math.abs(o.y - y) < line); guard++) y += line;
      placed.push({ x0, x1, y });
      out.set(s.system, y);
    }
    return out;
  });
  const ink = $derived(wireSvg(wire, (void style, wireInk(svg))));
  /** Names True leaves unwritten until they are rested on. */
  let rested = $state<string | null>(null);
  const named = (s: MapSystem) => names && (!isTrue || !s.unnamed || rested === s.system);
  /** The GM's picture on the plane under a perspective: the plane's own projection as a CSS matrix. */
  const laidPicture = $derived.by(() => {
    if (!lit || !picture) return null;
    const { f, r, u } = cameraAxes(lens);
    const kp = pixelScale(lens, w, h);
    const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    const row = (v: readonly number[]) => [w * centreAt[0] * dot(v, f) + kp * dot(v, r), h * centreAt[1] * dot(v, f) - kp * dot(v, u), dot(v, f)];
    const a = (picture.rot_deg * Math.PI) / 180;
    // Down the page is the map's -y; the picture's corner is half its size from its middle.
    const [ex, ey] = [[Math.cos(a) / perPc, -Math.sin(a) / perPc, 0], [-Math.sin(a) / perPc, -Math.cos(a) / perPc, 0]];
    const scale = picture.width / PICTURE_PX;
    const o = inPc({ x: picture.cx, y: picture.cy, z: 0 });
    const half = [picture.width / 2, (picture.width * picture.aspect) / 2];
    const corner = [0, 1, 2].map((i) => o[i]! - eye[i]! - ex![i]! * half[0]! - ey![i]! * half[1]!);
    const [ca, cb, co] = [row(ex!.map((v) => v * scale)), row(ey!.map((v) => v * scale)), row(corner)];
    return `matrix3d(${ca[0]},${ca[1]},0,${ca[2]},${cb[0]},${cb[1]},0,${cb[2]},0,0,1,0,${co[0]},${co[1]},0,${co[2]})`;
  });
  const PICTURE_PX = 1000;
  const ghostPoint = $derived(ghost && armed?.what === "place" ? planeAt(ghost[0], ghost[1]) : null);
  const hexWords = (p: MapPoint) => {
    if ((grid !== "traveller" && grid !== "subsector") || !hexSize) return "";
    const [c, r] = hexAt(p.x, p.y, hexSize);
    const h = travellerHex(c, r);
    return `hex ${h.hex}, subsector ${h.subsector}`;
  };
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<figure class="map" class:true-look={isTrue} class:wire-look={isWire} class:armed={!!armed} bind:this={host} bind:clientWidth={w} bind:clientHeight={h} tabindex="0" onwheelcapture={onwheelfirst} data-map-light={style === "true" ? (gpu === true && lit ? "gpu" : gpu === false || !sky ? "dots" : "starting") : undefined}>
  {#if style === "true" && sky && gpu !== false && host}
    <LocalSky session={sky.session} centre={sky.centre} near={sky.near} known={sky.known} {cam} from={flown} {limits} onzoom={flying} fov={FOV} width={w} height={h} middle={centreAt} target={host} camera={sky.camera} skyLight={sky.skyLight} grade={sky.grade} sky={sky.on} {free} oncam={(c, at) => ((own = c), at && (flown = at))} onpress={onlit} onturned={() => onturned?.()} ongpu={(on) => (gpu = on)} onmetered={sky.onmetered} ontimes={sky.ontimes} onshown={(s) => (shown = s)} onport={sky.onport} picture={sky.picture} place={place} {closing} onarrive={arrive} {onmet} />
    {#if picture && laidPicture}<img class="laid" src={picture.url} alt="" style="width: {PICTURE_PX}px; height: {PICTURE_PX * picture.aspect}px; opacity: {picture.opacity}; transform: {laidPicture}" data-map-picture />{/if}
  {/if}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <svg
    bind:this={svg}
    style:--k={k}
    viewBox={view}
    role="img"
    aria-label="The campaign's systems{stars.length ? ' and the galaxy\'s stars round them' : ''}, {flat ? 'seen from above' : 'turned in 3D'}"
    onpointerdown={ondown}
    onpointermove={onmove}
    onpointerleave={() => ((ghost = null), (over = null))}
    ondblclick={() => ((page = null), backToFrame())}
    data-zoom={lit ? fitted.dist / cam.dist : zoom}
    data-map-style={style}
    data-tipping={tip ? "" : undefined}
    data-map-turn="{Math.round(shownTurn.yaw_deg)},{Math.round(shownTurn.tilt_deg)}"
    data-map-grid={showGrid ? grid : "none"}
    data-placing={armed?.what === "place" ? "new" : undefined}
  >
    {#if isTrue && !lit}<rect class="space" x={box4[0]} y={box4[1]} width={box4[2]} height={box4[3]} />{:else if isWire && wire === "vector"}<rect x={box4[0]} y={box4[1]} width={box4[2]} height={box4[3]} fill={ink.ground} data-wire-ground />{/if}
    {#if picture && !isWire && !lit}
      {@const o = at({ x: picture.cx, y: picture.cy, z: 0 })}
      {@const ex = at({ x: picture.cx + 1, y: picture.cy, z: 0 })}
      {@const ey = at({ x: picture.cx, y: picture.cy - 1, z: 0 })}
      <!-- The plane's own transform: the picture lies on the map and turns with it in 3D. -->
      <g transform="matrix({ex.x - o.x} {ex.y - o.y} {ey.x - o.x} {ey.y - o.y} {o.x} {o.y})" data-map-picture>
        <image href={picture.url} x={-picture.width / 2} y={-(picture.width * picture.aspect) / 2} width={picture.width} height={picture.width * picture.aspect} transform="rotate({picture.rot_deg})" opacity={picture.opacity} preserveAspectRatio="none" />
      </g>
    {/if}
    {#if gridLines.thin.length || gridLines.thick.length}
      {#if fadeIs !== "even"}
        <defs>
          <radialGradient id="{fadeId}-g" gradientUnits="userSpaceOnUse" cx={fadeAt.x} cy={fadeAt.y} r={(lit ? 1.35 * short : S * out) * (fadeIs === "fast" ? 0.38 : 0.62)}>
            <stop offset={fadeIs === "fast" ? 0.15 : 0.35} stop-color="white" />
            <stop offset="1" stop-color="black" />
          </radialGradient>
          <mask id={fadeId} maskUnits="userSpaceOnUse" x={box4[0]} y={box4[1]} width={box4[2]} height={box4[3]}><rect x={box4[0]} y={box4[1]} width={box4[2]} height={box4[3]} fill="url(#{fadeId}-g)" /></mask>
        </defs>
      {/if}
      <g class="grid" class:vector-glow={isWire && wire === "vector"} data-grid={grid} data-grid-lines={gridLines.thin.length} data-grid-thick={gridLines.thick.length} data-grid-fade={fadeIs} mask={fadeIs !== "even" ? `url(#${fadeId})` : undefined} style={isWire ? `stroke: ${ink.line.stroke}; color: ${ink.line.stroke}; stroke-opacity: ${ink.line.strokeOpacity * 0.5}` : undefined}>
        {#if isWire && wire === "vector"}<path class="lines glow" d={asPath(gridLines.thin) + asPath(gridLines.thick)} />{/if}
        <path class="lines" d={asPath(gridLines.thin)} />
        <path class="lines thick" d={asPath(gridLines.thick)} />
        {#each gridLines.words as w, i ("w" + i)}{@const p = at(w.at)}{#if before(p.d)}<text class="grid-word gw-{w.kind}" x={w.along === "left" ? box4[0] + (EDGE_PX * ups) / zoom : p.x} y={w.along === "top" ? box4[1] + (16 * ups) / zoom : p.y} text-anchor="middle" style="font-size: {w.kind === 'hex' ? hexFont : w.kind === 'edge' ? 10 * k * Math.sqrt(1 / zoom) : 12 * k}px" data-grid-word={w.kind}>{w.text}</text>{/if}{/each}
      </g>
    {/if}
    {#if under}{@render under((q) => at({ x: q[0] ?? 0, y: q[1] ?? 0, z: 0 }), 1 / upg)}{/if}
    {#if paths}
      {@const line = (ps: readonly MapPoint[]) => ps.map((q) => at(q)).map((q) => `${q.x},${q.y}`).join(" ")}
      <g class="paths" data-star-paths style={isWire ? `stroke: ${ink.line.stroke}` : undefined}>
        <polyline class="was" points={line(paths.free)} data-star-path="old"><title>Where the star would go left alone</title></polyline>
        <polyline class="now" points={line(paths.pushed)} data-star-path="new"><title>Where its engine takes it</title></polyline>
        {#if paths.free.length}
          {@const a = at(paths.free.at(-1)!)}
          {@const b = at(paths.pushed.at(-1)!)}
          <circle class="was" cx={a.x} cy={a.y} r={5 * k} /><circle class="end" cx={b.x} cy={b.y} r={4 * k} />
        {/if}
      </g>
    {/if}
    {#each routes as r (r.a + "|" + r.b)}
      {@const ends = [placeOf.get(r.a), placeOf.get(r.b)]}
      {@const s = ends[0] && ends[1] ? seg(ends[0], ends[1]) : null}
      {#if s}
        {@const { p, q } = s}
        <line class="route" class:one-way={r.one_way} x1={p.x} y1={p.y} x2={q.x} y2={q.y} marker-end={r.one_way ? "url(#lm-arrow)" : undefined} data-route={r.links.join(" ")} style={isWire ? `stroke: ${ink.line.stroke}` : undefined}><title>{r.words.length ? r.words.join(", ") : "A route the record holds"}</title></line>
      {/if}
    {/each}
    <defs>
      <marker id="lm-arrow" viewBox="0 0 8 8" refX="14" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="arrow" /></marker>
      <radialGradient id="lm-glow"><stop offset="0" stop-color="white" stop-opacity="1" /><stop offset="0.25" stop-color="white" stop-opacity="0.6" /><stop offset="1" stop-color="white" stop-opacity="0" /></radialGradient>
    </defs>
    <!-- Each star's arrow: where its present velocity takes it in the chosen span (a straight heading). -->
    {#if arrows.length}
      <g class="arrows" data-motion-arrows={arrows.length} style={isWire ? `stroke: ${ink.line.stroke}` : undefined}>
        {#each arrows as a (a.id)}
          <path d="M{a.p.x} {a.p.y} L{a.q.x} {a.q.y} {a.head}" class:ours={a.ours} style:stroke-opacity={a.seen < 1 ? a.seen : undefined} data-arrow={a.id} />
        {/each}
      </g>
    {/if}
    <!-- The galaxy's own stars round the map: dim dots in the diagrams, their own light in True. -->
    {#each marked as m (m.star.address)}
      {@const p = at(m.at)}
      {#if before(p.d)}
        <g class="near" class:picked={chosen === m.star.address} data-near-star={m.star.address}>
          <circle cx={p.x} cy={p.y} r="9" />
          {#if over === m.star.address}<text x={p.x + 14} y={p.y - 10}>{starWords(m.star)}</text>{/if}
        </g>
      {/if}
    {/each}
    {#each lit ? [] : starsDrawn as { m, p, g } (m.star.address)}
      {@const r = starDot(m.star.luminosity_lsun, isTrue ? 1 : 0.9) * k}
      <g class="field" class:picked={chosen === m.star.address} data-field-star={m.star.address}>
        {#if !flat && !isTrue && Math.abs(p.y - g.y) > 1}<line class="drop" x1={p.x} y1={p.y} x2={g.x} y2={g.y} style={isWire ? `stroke: ${ink.line.stroke}; stroke-opacity: 0.35` : undefined} />{/if}
        {#if isTrue}
          <circle cx={p.x} cy={p.y} r={r * 3} fill="url(#lm-glow)" style="mix-blend-mode: screen; opacity: 0.9" />
          <circle cx={p.x} cy={p.y} r={r * 0.6} fill={starColour(m.star.teff_k || undefined)} style="mix-blend-mode: screen" />
          <circle cx={p.x} cy={p.y} r={r * 2.2} fill={starColour(m.star.teff_k || undefined)} opacity="0.35" style="mix-blend-mode: screen" />
        {:else if isWire}
          <circle cx={p.x} cy={p.y} r={ink.dot.r * k} fill={ink.dot.fill} style:filter={ink.dot.filter} />
        {:else}
          <circle class="fstar" cx={p.x} cy={p.y} r={r} />
        {/if}
        <title>{starWords(m.star)}</title>
      </g>
    {/each}
    {#each systemsDrawn.filter((x) => before(x.p.d)) as { s, p, g } (s.system)}
      <a href={s.href} class="sys" data-system={s.system} aria-label="{s.title}" onpointerenter={(e) => ((rested = s.system), onrest?.(e, s.system))} onpointerleave={() => ((rested = null), onleave?.(s.system))} onfocus={() => (rested = s.system)} onblur={() => (rested = null)} onclick={(e) => press(e, s.system)}>
        {#if Math.abs(p.y - g.y) > 1 && before(g.d) && (!isTrue || (lit && showGrid && grid !== "none"))}<line class="stalk" x1={g.x} y1={g.y} x2={p.x} y2={p.y} style={isWire ? `stroke: ${ink.line.stroke}` : undefined} />{/if}
        {#if lit}
          <circle class="ours" cx={p.x} cy={p.y} r={(size(s) + 5) * k} />
          <circle class="press" cx={p.x} cy={p.y} r="14" />
        {:else if isTrue}
          <circle cx={p.x} cy={p.y} r={size(s) * 1.8 * k} fill="url(#lm-glow)" style="mix-blend-mode: screen" />
          <circle class="ours" cx={p.x} cy={p.y} r={(size(s) + 4) * k} />
        {:else if isWire}
          <circle cx={p.x} cy={p.y} r={size(s) * k} style="fill: {ink.face(0.8).fill}; fill-opacity: {ink.face(0.8).fillOpacity}; stroke: {ink.line.stroke}; stroke-width: {ink.line.strokeWidth}; vector-effect: non-scaling-stroke" />
          {#if s.stars > 1}<circle cx={p.x} cy={p.y} r={(size(s) + 4) * k} fill="none" style="stroke: {ink.line.stroke}" />{/if}
        {:else}
          <Pencilled pen={s.pen} cx={p.x} cy={p.y} r={(size(s) + (s.stars > 1 ? 4 : 0)) * k}>
            <circle class="star" class:life={s.life} class:chosen={chosen === s.system} cx={p.x} cy={p.y} r={size(s) * k} />
            {#if s.stars > 1}<circle class="ring" cx={p.x} cy={p.y} r={(size(s) + 4) * k} />{/if}
          </Pencilled>
        {/if}
        {#if named(s)}<text class="name" class:on-black={isTrue} x={p.x + (size(s) + 6) * k} y={nameY.get(s.system) ?? p.y + 4 * k} style="font-size: {18 * k}px; {isTrue ? (s.pen === 'ink' ? '' : 'opacity: 0.8') : penStyle(s.pen, 'name')}">{s.title}</text>{/if}
      </a>
    {/each}
    {#if armed && ghost}
      <g class="ghost" data-place-ghost aria-hidden="true">
        {#if armed.from}{@const f = at(armed.from)}{#if before(f.d)}<line class="reach" x1={f.x} y1={f.y} x2={ghost[0]} y2={ghost[1]} />{/if}{/if}
        <circle cx={ghost[0]} cy={ghost[1]} r={7 * k} />
        {#if ghostPoint}<text x={ghost[0] + 12 * k} y={ghost[1] - 8 * k} style="font-size: {14 * k}px" data-place-readout>{armed.say(ghostPoint)}{hexWords(ghostPoint) ? ` · ${hexWords(ghostPoint)}` : ""}</text>{/if}
      </g>
    {/if}
    {#if !systems.length && !stars.length && !armed && !sky}<text class="empty" x={lit ? w * centreAt[0] : S / 2} y={lit ? h / 2 : S / 2} text-anchor="middle">No system has a place yet. Place a system, or place one from the list.</text>{/if}
  </svg>
</figure>

<style>
  .paths {
    fill: none;
    stroke: var(--sse-accent);
    pointer-events: none;
  }
  .paths * {
    vector-effect: non-scaling-stroke;
  }
  .paths .now {
    stroke-width: 2px;
  }
  .paths .was {
    stroke-width: 1.4px;
    stroke-dasharray: 5 4;
    opacity: 0.8;
  }
  .paths .end {
    fill: var(--sse-accent);
  }
  .map {
    position: absolute;
    inset: 0;
    margin: 0;
    overflow: hidden;
    touch-action: none;
    outline: none;
  }
  .map:focus-visible {
    box-shadow: inset 0 0 0 2px var(--sse-accent);
  }
  .laid {
    position: absolute;
    left: 0;
    top: 0;
    max-width: none;
    transform-origin: 0 0;
    mix-blend-mode: screen;
    pointer-events: none;
  }
  .near circle {
    fill: none;
    stroke: var(--sse-ground);
    stroke-opacity: 0.7;
  }
  .near.picked circle {
    stroke: var(--sse-accent);
    stroke-opacity: 1;
  }
  .near text {
    fill: var(--sse-ground);
    stroke: var(--sse-ink);
    stroke-width: calc(3px * var(--k));
    paint-order: stroke;
    font-size: 12px;
  }
  .near {
    pointer-events: none;
  }
  .press {
    fill: transparent;
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    cursor: grab;
  }
  .armed svg {
    cursor: crosshair;
  }
  .space {
    fill: var(--sse-ink);
  }
  .grid-word.gw-edge {
    font-family: var(--sse-font-mono);
  }
  /* True draws the overlay as a HUD over the sky: thin, light and lifted, numbers in the instrument face. */
  .true-look .grid {
    mix-blend-mode: screen;
  }
  .true-look .grid-word {
    font-family: var(--sse-font-mono);
    letter-spacing: 0.04em;
  }
  /* Vector's lines glow like a beam on a screen. */
  /* Vector's lit lines: a wide faint stroke under each. A blur of a grid zoomed far into costs seconds a frame. */
  .grid .lines.glow {
    stroke-width: 4px;
    opacity: 0.35;
  }
  .grid-word {
    fill: var(--sse-ink-muted);
    stroke: none;
    font-family: var(--sse-font-body);
  }
  .grid-word.gw-hex {
    opacity: 0.75;
  }
  .true-look .grid-word {
    fill: color-mix(in srgb, var(--sse-ground) 55%, var(--sse-ink));
  }
  .wire-look .grid-word {
    fill: currentColor;
  }
  .grid .lines {
    fill: none;
    stroke: var(--sse-rule);
    stroke-width: 0.5;
    vector-effect: non-scaling-stroke;
  }
  .grid .lines.thick {
    stroke-width: 1.4;
  }
  .wire-look .grid .lines {
    stroke: inherit;
  }
  .true-look .grid .lines {
    stroke: var(--sse-ground);
    stroke-width: 0.5;
    stroke-opacity: 0.28;
  }
  .true-look .grid .lines.thick {
    stroke-width: 1.2;
    stroke-opacity: 0.55;
  }
  .true-look .name {
    stroke-width: calc(3px * var(--k));
  }
  .true-look .stalk {
    stroke: var(--sse-ground);
    stroke-opacity: 0.55;
  }
  .route {
    stroke: var(--sse-accent);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
  .route.one-way {
    stroke-dasharray: 6 4;
  }
  .arrow {
    fill: var(--sse-accent);
  }
  .fstar {
    fill: var(--sse-ink-muted);
    opacity: 0.75;
  }
  .field {
    cursor: pointer;
  }
  .field.picked .fstar {
    fill: var(--sse-accent);
    opacity: 1;
  }
  .arrows path {
    fill: none;
    stroke: var(--sse-ink-muted);
    stroke-width: 1;
    opacity: 0.7;
    vector-effect: non-scaling-stroke;
  }
  .arrows path.ours {
    stroke: var(--sse-accent);
    opacity: 1;
  }
  .wire-look .arrows path {
    stroke: inherit;
  }
  .true-look .arrows path {
    stroke: var(--sse-ground);
    opacity: 0.45;
  }
  .drop {
    stroke: var(--sse-ink-muted);
    stroke-width: 0.5;
    opacity: 0.45;
    vector-effect: non-scaling-stroke;
  }
  .star {
    fill: var(--sse-ink);
    stroke: var(--sse-ground);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
  .star.life {
    fill: var(--sse-accent);
  }
  .star.chosen {
    stroke: var(--sse-accent);
    stroke-width: 3;
  }
  .ring {
    fill: none;
    stroke: var(--sse-ink);
    vector-effect: non-scaling-stroke;
  }
  .ours {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-accent) 50%, var(--sse-ground));
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  .stalk {
    stroke: var(--sse-ink-muted);
    stroke-dasharray: 2 3;
    vector-effect: non-scaling-stroke;
  }
  .sys:hover .star,
  .sys:focus-visible .star {
    stroke: var(--sse-accent);
    stroke-width: 3;
  }
  .name {
    fill: var(--sse-ink);
    font-family: var(--sse-font-display);
    font-style: italic;
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: calc(4px * var(--k));
  }
  .name.on-black {
    fill: var(--sse-ground);
    stroke: var(--sse-ink);
  }
  .ghost circle {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.5;
    stroke-dasharray: 3 2;
  }
  .ghost .reach {
    stroke: var(--sse-accent);
    stroke-width: 0.8;
    stroke-dasharray: 4 4;
    opacity: 0.7;
  }
  .ghost text {
    fill: var(--sse-accent);
  }
  .empty {
    fill: var(--sse-ink-muted);
    font-size: 14px;
  }
</style>
