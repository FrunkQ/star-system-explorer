<!--
  Galaxies nearby in 3D (grand zoom GZ5 part 1, design section 7.2 and 7.3): a sphere of space centred on our own
  galaxy, every galaxy the kernel's sky knows within the reach at its real place (its direction from home times its
  distance), with stalks to our disc's plane. Two reaches: the group (1.5 Mpc) and the neighbourhood (12 Mpc). Seen
  from above, tilted or edge-on; Real draws true sizes (most are points of light), Readable one stated factor larger.
  Each galaxy is drawn by the kernel's own facts: its type, half-light size, axis ratio, tilt on the sky and colour.
  HUD: names, dark-halo rings, bound pairs (from halo_cell), the group's edge and the scale bar. Pressing one opens its card.
  GZ6: a third reach, our own satellites, each on the orbit the kernel followed it along since it fell in; Play runs
  them from the first infall to the campaign's date (dwarfs falling in, stripped, torn into streams, or reaching our
  centre); torn-apart satellites are drawn as faint streams along their own paths under HUD. Read only, GM only.
  True (UR4b): the galaxies in 3D in their own light, by quick type (NearbyGalaxies, as the Grand Zoom draws them), in
  the one picture behind the levels: a hand turns and zooms it, the wheel goes on out to the web and in to our galaxy,
  and the marks here are laid over it through the same camera. Chart and Wireframe turn by dragging when Free. Under
  HUD in those two, the web's threads through the neighbourhood lie on our disc's plane, from the kernel's web slice.
-->
<script lang="ts">
  import { onDestroy, tick, untrack } from "svelte";
  import { InfoPanel, onPhone } from "../../../chart-grammar/src/index.ts";
  import { camAxes, closingIn, overTip, farLonger, LEVEL_WIDTHS, orbitCamEye, orbitOfPose, poseOfOrbit, projectPoint, SPACE_CSS, SPACE_MARK_CSS, zoomCam, type EyeAt, type LevelPicture, type OrbitCam, type StageCamera, type StageCameraSpec, type Vec3 } from "../../../renderer/src/index.ts";
  import NearbyGalaxies from "./NearbyGalaxies.svelte";
  import GalaxyName from "../../galaxy-chart/src/GalaxyName.svelte";
  import { wireInk, wireSvg, type WireLook } from "../../galaxy-chart/src/wire.ts";
  import { arrowHead, constant, driftEnd, DRIFT_SPANS_GYR, DRIFT_SPAN_WORDS, pictureFrame, pictureNow, FREE_START, NEARBY_REACHES, foamCells, turnOf, firstInfall, pathAt, satelliteStateWords, streamArc, boundPairs, meetWords, cellHalo, galaxyLabel, type GalaxyNames, type Grade, galaxyDistanceWords, colourOutside, galaxyColour, galaxyTypeWords, haloR200, lightTravelWords, nearbyAt, nearbyRadius, projectNearby, readableFactor, readableAt, sci, withinReach, type HaloCell, type NearGalaxy, type NearbyRead, type NearbyReach, type NearbySeen, type NearbyTurn, type SatellitePath, type FrameMark, type FrameTime, type HomeGalaxy, type ViewPort, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    session,
    seen,
    scale,
    hud,
    look = "3d",
    wire = "lines",
    onchart,
    names,
    lines,
    paths,
    onframe,
    readOnly = false,
    homeAt = 0,
    first = null,
    given = {},
    home: ourGalaxy = null,
    onname,
    picture = null,
    exposure = 1,
    grade = null,
    reframe = 0,
    onturned,
    onport,
  }: {
    session: ViewSession;
    seen: NearbySeen;
    scale: "real" | "readable";
    hud: boolean;
    look?: "3d" | "true" | "wireframe";
    /** Wireframe's look (the shared Wireframe looks), when look is "wireframe". */
    wire?: WireLook;
    onchart: (address: string) => void;
    /** The HUD's elements one by one (hud.ts): Names; Grid and scale rings (the disc's plane and stalks, the dark haloes,
     * the group's edge, the web's threads, the scale bar); Paths of motion (our satellites' orbits and streams, the bound
     * pairs). Each left out: with `hud`. */
    names?: boolean;
    lines?: boolean;
    paths?: boolean;
    /**
     * In the one frame (UF2): the picture fills the frame; the reach, the chips and the galaxy's card are in the info
     * panel; the words, the scale and the satellites' time go to the frame through `onframe`, whose time bar plays them.
     */
    onframe?: (f: { words: string; m_per_px: number | null; time: FrameTime | null; refining: boolean; dark: boolean }) => void;
    /** The frame's time bar only shows where now sits (Play, 17.5). */
    readOnly?: boolean;
    /** Bumped by the frame's Home: back to the group, nothing picked, the campaign's date. */
    homeAt?: number;
    /** A galaxy to open with picked (its address), from a link. */
    first?: string | null;
    /** The galaxies' given names, our own galaxy, and how to name one (absent where they cannot be named). */
    given?: GalaxyNames;
    home?: HomeGalaxy | null;
    onname?: (address: string, text: string) => Promise<string | null>;
    /** True: the one picture behind the levels (renderer stage/level-picture.ts); left out, a canvas of its own. */
    picture?: LevelPicture | null;
    /** The camera's own brightness over auto's. */
    exposure?: number;
    /** True: the camera's contrast and filter (renderer grade.ts). */
    grade?: Grade | null;
    /** Bumped when a way of seeing it is asked for again: framed anew. */
    reframe?: number;
    /** A hand turned True: the way of seeing it is Free. */
    onturned?: () => void;
    onport?: (p: ViewPort | null) => void;
  } = $props();
  const ours = $derived(ourGalaxy?.halo ?? null);
  const isTrue = $derived(look === "true");
  const N = $derived(names ?? hud);
  const L = $derived(lines ?? hud);
  const P = $derived(paths ?? hud);

  // One camera about home for every style: a chart takes its turn from it, True the whole of it. Distances in Mpc.
  const FOV = (45 * Math.PI) / 180;
  const offFor = (width_mpc: number) => width_mpc / 2 / Math.tan(FOV / 2);
  const RAD = Math.PI / 180;
  const ofTurn = (t: NearbyTurn) => ({ yaw: -Math.PI / 2 - t.yaw_deg * RAD, pitch: Math.min(1.5, (90 - t.tilt_deg) * RAD) });
  const began = untrack(() => ofTurn(turnOf(seen)));
  let yaw = $state(began.yaw);
  let pitch = $state(began.pitch);
  let pan = $state.raw<[number, number]>([0, 0]);
  let byHand = false;
  const free = $derived<NearbyTurn>({ yaw_deg: (-Math.PI / 2 - yaw) / RAD, tilt_deg: Math.max(0, Math.min(90, 90 - pitch / RAD)) });
  // The wheel brought the camera here from a picture that was turned: it stays turned so until a framing is asked for.
  let carried = $state(false);
  // Chart's two faces are one camera (CF1): from one fixed turn to another it tips over, with no jump.
  let tip = $state.raw<NearbyTurn | null>(null);
  let stopTip = () => {};
  const unTip = () => (stopTip(), (tip = null));
  $effect(() => () => stopTip());
  const way = $derived<NearbySeen>(isTrue || carried || tip ? "free" : seen);
  const turn = $derived(turnOf(way, tip ?? free));
  const shownTurn = (): NearbyTurn => ({ ...turn });
  let stood = untrack(shownTurn);
  let wasTrue = untrack(() => isTrue);
  const cosTilt = $derived(Math.cos((turn.tilt_deg * Math.PI) / 180));
  let saw = untrack(() => `${seen} ${reframe}`);
  $effect(() => {
    const now = `${seen} ${reframe}`;
    if (now === saw) return;
    saw = now;
    untrack(() => {
      unTip();
      carried = false;
      if (seen === "free") return;
      const [from, to] = [stood, turnOf(seen)];
      // Turned or laid flat it keeps its place; the same framing asked for again comes back to home in the middle.
      const turns = !isTrue && !wasTrue && Math.abs(from.tilt_deg - to.tilt_deg) + Math.abs(from.yaw_deg - to.yaw_deg) > 0.5;
      if (!turns) ((pan = [0, 0]), (byHand = false));
      ({ yaw, pitch } = ofTurn(to));
      if (!turns || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const by = ((to.yaw_deg - from.yaw_deg + 540) % 360) - 180;
      const at = (u: number): NearbyTurn => ({ yaw_deg: from.yaw_deg + by * u, tilt_deg: from.tilt_deg + (to.tilt_deg - from.tilt_deg) * u });
      tip = at(0);
      stopTip = overTip((u) => (tip = at(u * u * (3 - 2 * u))), () => (tip = null));
    });
  });
  // How it stood before the next framing: read after that one is settled.
  $effect(() => {
    stood = shownTurn();
    wasTrue = isTrue;
  });

  let read = $state.raw<NearbyRead | null>(null);
  let failed = $state<string | null>(null);
  let reach = $state<NearbyReach>("group");
  let picked = $state<string | null>(untrack(() => first));
  let hover = $state<string | null>(null);
  // One read of the kernel's sky for galaxies only (no stars): a few seconds, then everything here is drawing.
  $effect(() => {
    const s = session;
    untrack(() => {
      read = null;
      failed = null;
    });
    let on = true;
    // Kept by the session's node store: coming back, or turning to True, does not read the sky again.
    void s.nearby().then((r) => {
      if (!on) return;
      if (r.ok) read = r.nearby;
      else failed = r.message;
    });
    return () => void (on = false);
  });

  const S = 560;
  const R = $derived(NEARBY_REACHES.find((x) => x.id === reach)!.mpc);
  /** A picture that shows this reach edge to edge is this wide, Mpc: what the drawing's own margin makes it. */
  const widthOf = (reach_mpc: number) => (reach_mpc * S) / (S / 2 - 24);
  let dist = $state(untrack(() => offFor(widthOf(1.5))));
  const width = $derived(2 * dist * Math.tan(FOV / 2));
  /** How far out the page is drawn to, middle to edge: a chart by its width, whatever the wheel has made it. */
  const D = $derived(isTrue ? R : (width * (S / 2 - 24)) / S);
  function goReach(id: NearbyReach) {
    reach = id;
    dist = offFor(widthOf(R));
  }
  const cam = (): OrbitCam => ({ yaw, pitch, dist, pan: [pan[0], pan[1]] });
  function put(o: OrbitCam) {
    unTip();
    ({ yaw, pitch, dist } = o);
    pan = [o.pan[0], o.pan[1]];
    // How far out the page is about follows the hand: the reach nearest what the picture shows; on a chart the least that
    // holds all of it, so its corners are not empty.
    if (!isTrue) return void (reach = (NEARBY_REACHES.find((x) => x.mpc >= 0.98 * D) ?? NEARBY_REACHES.at(-1)!).id);
    const off = (x: { mpc: number }) => Math.abs(Math.log((2 * dist * Math.tan(FOV / 2)) / widthOf(x.mpc)));
    reach = NEARBY_REACHES.reduce((a, b) => (off(b) < off(a) ? b : a)).id;
  }
  const at3 = $derived.by((): { eye: Vec3; cam: StageCamera; pixel_mpc: number } | null => {
    if (!isTrue) return null;
    const c = { yaw, pitch, dist, pan };
    const { f, u } = camAxes(c);
    const e = orbitCamEye(c);
    const m: Vec3 = read?.centre_mpc ?? [0, 0, 0];
    return { eye: [e[0] + m[0], e[1] + m[1], e[2] + m[2]], cam: { forward: f, up: u, fovY: FOV }, pixel_mpc: width / Math.max(1, mapH) };
  });
  /** A place on the drawing, the foot of its stalk, its order (nearest last) and how many page units a megaparsec is there;
   * null where True's camera has it behind. */
  type On = { x: number; y: number; fx: number; fy: number; depth: number; k: number };
  function proj(p: readonly [number, number, number]): On | null {
    if (!at3) return { ...projectNearby([p[0] - pan[0], p[1] - pan[1], p[2]], way, S, D, 24, tip ?? free), k: (S / 2 - 24) / D };
    const a = on3(p);
    if (!a) return null;
    const foot = on3([p[0], p[1], 0]) ?? a;
    return { x: a.x, y: a.y, fx: foot.x, fy: foot.y, depth: -a.depth, k: a.k };
  }
  /** Through True's camera, in the drawing's own units (it is square, in the middle of the picture). */
  function on3(p: readonly [number, number, number]): { x: number; y: number; depth: number; k: number } | null {
    const { eye, cam } = at3!;
    const m = Math.min(mapW, mapH) / S || 1;
    const q = projectPoint(cam, mapW, mapH, [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]]);
    if (!q || q.depth < 1e-3 * dist) return null;
    return { x: (q.x - mapW / 2) / m + S / 2, y: (q.y - mapH / 2) / m + S / 2, depth: q.depth, k: mapH / 2 / Math.tan(FOV / 2) / q.depth / m };
  }
  const lineOf = (ps: readonly (readonly [number, number, number])[]) => {
    let pen = false;
    return ps.map((q) => { const m = proj(q); const d = m ? `${pen ? "L" : "M"}${px(m.x)} ${px(m.y)}` : ""; pen = !!m; return d; }).join(" ");
  };
  // A chart draws its galaxies by its reach's one factor; True by the picture's width, so nothing jumps as the wheel turns.
  const factor = $derived(isTrue ? readableAt(width) : readableFactor(D));
  const inReach = $derived(read ? withinReach(read.galaxies, R) : []);
  const home = $derived(read && read.home_r200_mpc && read.home_halo_msun ? { r200_mpc: read.home_r200_mpc, mass_msun: read.home_halo_msun } : null);
  // Drawn far side first, so nearer galaxies sit over farther ones.
  // Over True only the biggest are marked: the rest are in the picture, and a press finds them there.
  const MARKED = 40;
  const placedAt = (g: NearGalaxy) => {
    const m = proj(nearbyAt(g));
    return m && { g, ...m, r: at3 ? (g.half_light_kpc / 1e3) * m.k * (scale === "readable" ? factor : 1) : nearbyRadius(g, S, D, scale, factor), colour: galaxyColour(colourOutside(g)) };
  };
  const marks = $derived(
    (isTrue ? inReach.filter((g, i) => i < MARKED || g.address === picked) : inReach)
      .filter((g) => playT === null || !g.satellite)
      .map(placedAt)
      .filter((m) => m !== null)
      .sort((a, b) => a.depth - b.depth || (a.g.address < b.g.address ? -1 : 1)),
  );
  // LG2: each galaxy's drift arrow, where its peculiar velocity against ours carries it in the chosen span. Only at
  // the campaign's date (while our satellites play, their paths are their motion) and under the HUD's Paths of motion, so True opens without them.
  let driftSpan = $state<number>(5);
  const driftArrows = $derived.by(() => {
    if (!P || playT !== null || !(driftSpan > 0)) return [];
    const out: { id: string; p: { x: number; y: number }; q: { x: number; y: number }; head: string }[] = [];
    for (const m of marks) {
      const end = driftEnd(m.g, driftSpan);
      if (!end) continue;
      const q = proj(end);
      if (!q) continue;
      const len = Math.hypot(q.x - m.x, q.y - m.y);
      if (len < 2) continue;
      out.push({ id: m.g.address, p: { x: m.x, y: m.y }, q, head: arrowHead(m, q, Math.min(6, len * 0.35)) });
    }
    return out;
  });
  // Names under HUD: the biggest first, skipping any that would sit on a name already placed.
  const labels = $derived.by(() => {
    const at = new Map(marks.map((m) => [m.g.address, m]));
    const kept: { address: string; x: number; y: number }[] = [];
    for (const g of [...inReach.filter((g) => g.address === picked), ...inReach]) {
      const m = at.get(g.address);
      if (!m || kept.some((k) => k.address === g.address)) continue;
      const x = m.x + m.r + 4;
      const y = m.y + 3;
      // Our galaxy's own name keeps its place among its satellites'.
      if (g.address !== picked && Math.abs(y - (centre.y - 6)) < 12 && Math.abs(x - (centre.x + 6)) < 90) continue;
      if (g.address !== picked && kept.some((k) => Math.abs(k.y - y) < 12 && Math.abs(k.x - x) < 90)) continue;
      kept.push({ address: g.address, x, y });
      if (kept.length >= 12) break;
    }
    return kept;
  });
  // Stalks for the galaxies that matter at this reach: every one in the group; in the neighbourhood the big ones,
  // so a thousand stalks do not hide the galaxies.
  const stalked = (g: NearGalaxy) => R <= 2 || g.stellar_mass_msun >= 1e10 || g.address === picked;
  // Our galaxy's centre (the observer sits about 8 kpc out in its disc; that shows only at the satellites' reach).
  const centre = $derived(proj(read?.centre_mpc ?? [0, 0, 0]) ?? { x: -9e3, y: -9e3, fx: -9e3, fy: -9e3, depth: 0, k: 0 });
  const pxPerMpc = $derived(centre.k);
  // Bound pairs (HUD): the cells holding the galaxies on view, read once each from the kernel's halo_cell, whose
  // haloes carry their nearest big neighbour and whether the two are bound.
  let cells = $state<Record<string, HaloCell>>({});
  let cgen = 0;
  $effect(() => {
    const want = [...new Set(inReach.map((g) => cellHalo(g.address)?.cell.join(".")).filter((k): k is string => !!k))];
    const have = untrack(() => cells);
    const todo = want.filter((k) => !have[k]);
    if (!todo.length) return;
    const g = ++cgen;
    void (async () => {
      for (const k of todo) {
        const r = await session.haloCell({ cell: k.split(".").map(Number) as [number, number, number], min_mass_msun: 1e10 });
        if (g !== cgen) return;
        if (r.ok) cells = { ...cells, [k]: r.cell };
      }
    })();
  });
  const pairs = $derived(boundPairs(Object.values(cells), new Set(inReach.map((g) => g.address))));
  const pairOf = (a: string) => pairs.find((p) => p.a === a || p.b === a) ?? null;

  // GZ6, Play: the satellites from the first infall to the campaign's date, every place read along the kernel's own
  // path. `playT` is the time shown (Gyr after the Big Bang); null is the date the sky was read at.
  const PLAY_S = 24;
  let playT = $state<number | null>(null);
  let playing = $state(false);
  // Played on the picture time (CLK4): a held picture plays a step per step.
  let raf = () => {};
  const t0 = $derived(read ? firstInfall(read.paths) : null);
  const tShown = $derived(playT ?? read?.t_gyr ?? 0);
  function step(prev: number) {
    raf = pictureFrame((now) => {
      if (!playing || !read || t0 === null) return;
      const next = (playT ?? t0) + (((now - prev) / 1000) * (read.t_gyr - t0)) / PLAY_S;
      if (next >= read.t_gyr) {
        playT = null;
        playing = false;
        return;
      }
      playT = next;
      step(now);
    });
  }
  function play() {
    if (playing) return void ((playing = false), raf());
    if (t0 === null) return;
    if (playT === null) playT = t0;
    playing = true;
    step(pictureNow());
  }
  const scrub = (v: number) => {
    playing = false;
    raf();
    // The slider snaps to 0.01 Gyr steps from the first infall, so its last step may fall just short of the date.
    playT = read && v > read.t_gyr - 0.0101 ? null : v;
  };
  onDestroy(() => raf());
  const shownPaths = $derived(read && R <= 2 ? read.paths : []);
  // While playing (or held at a past time) the satellites are drawn from their paths; at the sky's date they are the
  // sky's own galaxies, and the paths give only streams and the picked one's orbit.
  const ghosts = $derived(
    playT === null
      ? []
      : shownPaths
          .map((p) => {
            const at = pathAt(p, playT!);
            const torn = p.disrupted_gyr !== null && playT! >= p.disrupted_gyr;
            const m = at && !torn ? proj(at) : null;
            return m && { p, ...m, r: Math.max(1.4, Math.min(5, 0.9 * Math.log10(Math.max(1, p.infall_stars_msun)) - 4.6)) };
          })
          .filter((x): x is NonNullable<typeof x> => !!x),
  );
  const streams = $derived(
    P || playT !== null
      ? shownPaths
          .map((p) => ({ p, arc: streamArc(p, tShown) }))
          .filter((x): x is { p: SatellitePath; arc: [number, number, number][] } => !!x.arc)
          .map(({ p, arc }) => ({ p, d: lineOf(arc) }))
      : [],
  );
  const pathOf = (a: string | null) => (a && read ? (read.paths.find((p) => p.address === a) ?? null) : null);
  const orbit = $derived.by(() => {
    const p = pathOf(picked);
    if (!p || R > 2) return null;
    const pts = p.t.map((t, i) => [t, p.at[i]!] as const).filter(([t]) => t <= tShown);
    return pts.length >= 2 ? lineOf(pts.map(([, q]) => q)) : null;
  });
  const playCounts = $derived.by(() => {
    let inn = 0;
    let torn = 0;
    let merged = 0;
    for (const p of read?.paths ?? []) {
      if (tShown < p.infall_gyr) continue;
      if (p.merged_gyr !== null && tShown >= p.merged_gyr) merged++;
      else if (p.disrupted_gyr !== null && tShown >= p.disrupted_gyr) torn++;
      else inn++;
    }
    return { inn, torn, merged };
  });
  // The group's edge (HUD): the zero-velocity sphere of the mass inside it, around home, worked out by the kernel.
  const edge = $derived(read?.group_edge ?? null);
  // Drawing coordinates to a tenth of a page unit (an SVG path, not a figure shown).
  const px = (v: number) => Math.round(v * 10) / 10;
  const gyrWords = (t: number) => `${Math.round(t * 10) / 10} Gyr after the Big Bang`;

  const one = $derived(read?.galaxies.find((g) => g.address === picked) ?? null);
  const at = $derived(new Map(marks.map((m) => [m.g.address, m])));
  const said = $derived(read?.galaxies.find((g) => g.address === hover) ?? null);
  const nameOf = (a: string) => galaxyLabel(a, given, ours);
  // Wireframe (LG1): the same space as lines only, in the shared Wireframe looks.
  const isWire = $derived(look === "wireframe");
  let wireEl = $state<SVGSVGElement | null>(null);
  const ink = $derived(wireSvg(wire, (void look, wireInk(wireEl))));
  function toUrl(rgba: Uint8ClampedArray, w: number): string {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = w;
    const c = cv.getContext("2d");
    if (!c) return "";
    const img = c.createImageData(w, w);
    img.data.set(rgba);
    c.putImageData(img, 0, 0);
    return cv.toDataURL();
  }
  /** The rim of our disc's plane out to the reach, in True. */
  const rim = $derived(at3 ? lineOf(Array.from({ length: 97 }, (_, i) => [R * Math.cos((i * Math.PI) / 48), R * Math.sin((i * Math.PI) / 48), 0] as const)) : "");

  // True's camera: the shared hand, and the port in metres about home.
  let mapEl = $state<HTMLElement | undefined>();
  const MPC_M = constant("pc") * 1e6;
  const JOIN = LEVEL_WIDTHS.find((l) => l.level === "nearby")!;
  const limits = { pitch: 1.5, near: offFor(JOIN.down! * 0.9), far: offFor(JOIN.up! * 1.1) };
  const camFrame = () => ({ about: ours ?? "home", m_per_unit: MPC_M, fovY: FOV, frame: "still" as const });
  /** Zooming in closes on home, unless a hand has slid it elsewhere. */
  function zoomed(o: OrbitCam, by: number): OrbitCam {
    const to = zoomCam(o, by, limits);
    if (byHand) return to;
    const off = closingIn([o.pan[0], o.pan[1], 0], o.dist, to.dist, offFor(JOIN.down!));
    return { ...to, pan: [off[0], off[1]] };
  }
  /** The galaxy under a press, the nearest within reach of a finger. */
  function pressed(e: { clientX: number; clientY: number }) {
    if (!read || !mapEl) return;
    const box = mapEl.getBoundingClientRect();
    const m = Math.min(mapW, mapH) / S || 1;
    const [x, y] = [(e.clientX - box.left - mapW / 2) / m + S / 2, (e.clientY - box.top - mapH / 2) / m + S / 2];
    let best: { g: NearGalaxy; d: number } | null = null;
    for (const g of read.galaxies) {
      const a = playT !== null && g.satellite ? null : placedAt(g);
      const d = a ? Math.hypot(a.x - x, a.y - y) - Math.min(a.r, 40) : Infinity;
      if (d < 9 / m && d < (best?.d ?? Infinity)) best = { g, d };
    }
    if (best) choose(best.g);
  }
  const spec = $derived<StageCameraSpec | null>(
    mapEl
      ? {
          target: mapEl,
          get: cam,
          set: (o) => {
            if (o.dist === dist && Math.hypot(o.pan[0] - pan[0], o.pan[1] - pan[1]) > 1e-9) byHand = true;
            put(o);
          },
          limits: () => limits,
          fovY: () => FOV,
          touchTurns: () => way === "free" || way === "above",
          onturned: () => way !== "free" && way !== "above" && onturned?.(),
          flat: () => way === "above",
          onpress: pressed,
          zoom: zoomed,
          toPose: (c) => poseOfOrbit(c, camFrame()),
          fromPose: (p, now) => {
            const c = orbitOfPose(p, camFrame(), limits, { slide: true });
            return typeof c === "string" ? c : { ...now, ...c, pan: c.pan ?? [0, 0] };
          },
        }
      : null,
  );
  /** The wheel brought the camera here from the web or from our galaxy: this level looks from the same place. */
  function arrive({ eye, look }: EyeAt) {
    const d = [eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]] as const;
    const r = Math.hypot(...d) || 1;
    const high = Math.asin(Math.max(-1, Math.min(1, d[2] / r)));
    // From above on both sides, the page keeps north up; else it is seen from where the last level was.
    carried = !isTrue && !(seen === "above" && high > 1.45);
    put({ ...(isTrue || carried ? { yaw: Math.atan2(d[1], d[0]), pitch: high } : { yaw, pitch }), dist: Math.max(limits.near, Math.min(limits.far, r)), pan: [look[0], look[1]] });
  }
  // Drawn on the page, its hand is the same and the wheel goes on from it the same.
  $effect(() => {
    const [el, front, hand] = [mapEl, picture, spec];
    if (isTrue || !el || !front || !hand || !read) return;
    return untrack(() => {
      const p = front.page(el, { level: "nearby", frame: () => ({ home: [0, 0, 0], m_per_unit: MPC_M }), arrive, hand, drawn: () => tick() });
      return () => p.dispose();
    });
  });
  const seat = $derived(picture ? (el: HTMLElement) => picture!.sit(el, { level: "nearby", frame: () => ({ home: [0, 0, 0], m_per_unit: MPC_M }), arrive }) : null);

  // Under HUD: the web's threads on our disc's plane, from a web slice through home (the web's axes are the
  // galactic frame's, F37), one read per reach.
  let threads = $state<Record<string, string>>({});
  $effect(() => {
    const at = read?.home_mpc;
    const key = String(R);
    if (!L || isTrue || R < 1 || !at || untrack(() => threads)[key]) return;
    void session.webSlice({ centre: at, extent_mpc: 2 * R, n: 64 }).then((r) => {
      if (!r.ok) return;
      const sl = r.web.slice;
      const img = new Uint8ClampedArray(sl.n * sl.n * 4);
      for (const c of foamCells(sl)) {
        const p = ((sl.n - 1 - c.j) * sl.n + c.i) * 4;
        // Only the threads and knots (over the mean density), and only inside the reach's circle on the plane.
        const inside = Math.hypot(c.i + 0.5 - sl.n / 2, c.j + 0.5 - sl.n / 2) <= sl.n / 2;
        const a = inside ? Math.round(255 * 0.8 * Math.pow(Math.max(0, (c.shade - 0.4) / 0.6), 1.3)) : 0;
        img[p] = img[p + 1] = img[p + 2] = 255;
        img[p + 3] = a;
      }
      threads = { ...threads, [key]: toUrl(img, sl.n) };
    });
  });
  const planeT = $derived(`translate(${px(centre.x)} ${px(centre.fy)}) scale(1 ${Math.max(0.001, cosTilt)}) rotate(${px(-turn.yaw_deg)})`);
  const choose = (g: NearGalaxy) => {
    picked = picked === g.address ? null : g.address;
    if (picked) cardOpen = true;
  };

  // The one frame (UF2): the card opens on a pick and closes to a tab; the words, the scale and the satellites' time go
  // to the frame. The scale is the page's only where it is seen from straight above (a tilted page has no one scale).
  let cardOpen = $state(!onPhone());
  // The card opens on a pick. On a phone it is a sheet over the picture, so only a press opens it, never the level's own
  // first pick.
  $effect(() => {
    void picked;
    if (!onPhone()) cardOpen = true;
  });
  let mapW = $state(0);
  let mapH = $state(0);
  const mPerPx = $derived(!isTrue && turn.tilt_deg < 0.5 && mapW > 0 && mapH > 0 ? MPC_M / pxPerMpc / (Math.min(mapW, mapH) / S) : null);
  // Home (the frame's tool): back to the group, nothing picked, the campaign's date.
  let homed = untrack(() => homeAt);
  $effect(() => {
    if (homeAt === homed) return;
    homed = homeAt;
    untrack(() => {
      goReach("group");
      (pan = [0, 0]), (byHand = false);
      picked = null;
      scrub(read?.t_gyr ?? 0);
      if (seen === "free") ({ yaw, pitch } = ofTurn(FREE_START));
    });
  });
  const frameWords = $derived.by(() => {
    if (failed) return `The galaxies around home could not be read: ${failed}`;
    if (!read) return "Reading the galaxies around home from the kernel's sky.";
    if (playT !== null) return `${gyrWords(playT)}: ${playCounts.inn} satellites on their orbits, ${playCounts.torn} torn into streams, ${playCounts.merged} merged into ours. Every place is the kernel's own orbit.`;
    const lost = read.remains ? ` ${read.remains} satellite${read.remains === 1 ? "" : "s"} torn into streams and ${read.merged} merged into ours are counted, not drawn.` : "";
    const edgeWords = L && edge && R > 0.5 ? ` The dashed sphere is the edge of our group, ${Math.round(edge.radius_mpc * 100) / 100} Mpc out, holding ${edge.members} galaxies besides ours: inside it gravity has stopped the expansion.` : "";
    return `${inReach.length} galaxies within ${R} Mpc of ours, each where the sky sees it, as it is at the campaign's date, shapes as seen from home.${lost}${edgeWords}`;
  });
  const frameMarks = $derived.by((): FrameMark[] => {
    if (!read || t0 === null) return [];
    const ms: FrameMark[] = [{ t: t0, label: "First infall", kind: "era" }];
    for (const p of read.paths) if (p.infall_gyr > t0 + 1e-6) ms.push({ t: p.infall_gyr, label: `${nameOf(p.address)} falls in`, kind: "event" });
    ms.push({ t: read.t_gyr, label: "Now", kind: "now" });
    return ms;
  });
  const frameTime = $derived.by((): FrameTime | null => {
    // Our satellites' time: from the first infall to the campaign's date, at the reaches that draw them.
    if (!read || t0 === null || R > 2) return null;
    const r = read;
    const span = r.t_gyr - t0;
    return {
      at: tShown,
      min: t0,
      max: r.t_gyr,
      unit: "gyr",
      marks: frameMarks,
      rates: [span / 120, span / 40, span / 10],
      run: span / PLAY_S,
      readOnly,
      go: (t: number) => scrub(Math.max(t0, Math.min(r.t_gyr, t))),
    };
  });
  $effect(() => {
    onframe?.({ words: frameWords, m_per_px: mPerPx, time: frameTime, refining: !read && !failed, dark: !!read });
  });
</script>

<div class="near" data-nearby={read ? inReach.length : ""} data-nearby-reach={reach}>
  {#if failed}
    <p class="note" role="alert">The galaxies around home could not be read: {failed}</p>
  {:else if !read}
    <p class="hint" class:over={isTrue} style:color={isTrue ? SPACE_MARK_CSS : undefined} data-nearby-reading>Reading the galaxies around home from the kernel's sky…</p>
  {/if}
  {#if !failed && (read || isTrue)}
    <div class="split">
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (the camera takes the arrows and + and − here) -->
      <figure class="map" data-tipping={tip ? "" : undefined} class:hand={isTrue || !!picture} style:background={isTrue ? SPACE_CSS : undefined} tabindex={isTrue || picture ? 0 : undefined} bind:this={mapEl} bind:clientWidth={mapW} bind:clientHeight={mapH}>
        {#if isTrue && spec}
          <NearbyGalaxies {read} home={ourGalaxy} at={at3} {seat} camera={spec} exposure={farLonger((width / Math.max(1, mapH)) / (scale === "readable" ? factor : 1))} ev={exposure} {grade} size={scale === "readable" ? factor : 1} satellites={playT === null} onstage={(s) => onport?.(s?.port ?? null)} />
        {/if}
        {#if read}
        <svg bind:this={wireEl} class:wire={isWire} style={isWire ? `--wire-line: ${ink.line.stroke}; --wire-op: ${ink.line.strokeOpacity}` : undefined} class:over={isTrue} data-nearby-look={look} viewBox="0 0 {S} {S}" role="img" aria-label="Galaxies within {R} megaparsecs of home, {seen === 'above' ? 'seen from above our disc' : seen === 'edge' ? 'seen edge-on along our disc' : seen === 'free' ? 'turned freely: drag to turn' : 'seen tilted'}{isTrue ? ', each in its own light' : ''}" onpointerleave={() => (hover = null)} class:turning={way === "free" && !isTrue} data-nearby-turn={seen === "free" ? `${Math.round(turn.yaw_deg)} ${Math.round(turn.tilt_deg)}` : ""}>
          {#if !isTrue}<rect class="ground" x={-4 * S} y={-4 * S} width={9 * S} height={9 * S} />{/if}
          {#if !isTrue || L}
            {#if isTrue}
              <path class="plane" d={rim} />
            {:else if turn.tilt_deg >= 89.5}
              <line class="plane" x1="24" y1={S / 2} x2={S - 24} y2={S / 2} />
            {:else}
              <ellipse class="plane" cx={S / 2} cy={centre.fy} rx={S / 2 - 24} ry={(S / 2 - 24) * cosTilt} />
            {/if}
          {/if}
          {#if L && home}
            {#each marks as m (m.g.address)}
              {@const rr = haloR200(m.g.halo_mass_msun, home) * m.k}
              {#if m.g.halo_mass_msun >= 1e11 && !m.g.satellite && rr > 3}<circle class="halo" cx={m.x} cy={m.y} r={rr} />{/if}
            {/each}
            <circle class="halo home" cx={centre.x} cy={centre.y} r={home.r200_mpc * pxPerMpc} data-home-halo />
          {/if}
          {#if P}
            {#each pairs as p (p.a + p.b)}
              {@const a = at.get(p.a)}
              {@const b = at.get(p.b)}
              {#if a && b}<line class="pair" x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-bound-pair={p.a + " " + p.b}><title>{nameOf(p.a)} and {nameOf(p.b)}: {meetWords(p.approach_gyr)}</title></line>{/if}
            {/each}
          {/if}
          {#if L && !isTrue && threads[String(R)]}
            {@const w = 2 * R * pxPerMpc}
            <mask id="nearby-threads" maskUnits="userSpaceOnUse" x={-w / 2} y={-w / 2} width={w} height={w} style="mask-type: alpha"><image href={threads[String(R)]} x={-w / 2} y={-w / 2} width={w} height={w} preserveAspectRatio="none" /></mask>
            <rect class="threads" x={-w / 2} y={-w / 2} width={w} height={w} transform={planeT} mask="url(#nearby-threads)" data-web-threads />
          {/if}
          {#if L && edge && R > 0.5}
            <circle class="edge" cx={centre.x} cy={centre.y} r={edge.radius_mpc * pxPerMpc} data-group-edge={Math.round(edge.radius_mpc * 1000) / 1000}><title>The edge of our group: inside, gravity has stopped the expansion ({sci(edge.mass_msun)} suns within {Math.round(edge.radius_mpc * 100) / 100} Mpc)</title></circle>
          {/if}
          {#each streams as s (s.p.address)}
            <path class="stream" d={s.d} data-stream={s.p.address}><title>{nameOf(s.p.address)}: {satelliteStateWords(s.p, tShown)}</title></path>
          {/each}
          {#if orbit}<path class="orbit" d={orbit} data-orbit />{/if}
          {#each ghosts as gh (gh.p.address)}
            <circle class="ghost" class:falling={gh.p.fate === "merged"} cx={gh.x} cy={gh.y} r={gh.r} data-ghost={gh.p.address}><title>{nameOf(gh.p.address)}: {satelliteStateWords(gh.p, tShown)}</title></circle>
          {/each}
          {#each marks as m (m.g.address)}
            {#if (!isTrue || L) && turn.tilt_deg > 0.5 && stalked(m.g) && Math.abs(m.y - m.fy) > 1}<line class="stalk" x1={m.fx} y1={m.fy} x2={m.x} y2={m.y} />{/if}
          {/each}
          <!-- Our own galaxy at the middle: a disc in our own plane. -->
          {#if isTrue}
            <circle class="there" cx={centre.x} cy={centre.y} r="8" data-home-galaxy />
          {:else}
            <ellipse class="us" cx={centre.x} cy={centre.y} rx={Math.max(2.5, 0.015 * pxPerMpc * (scale === "readable" ? factor : 1))} ry={Math.max(1.2, 0.015 * pxPerMpc * (scale === "readable" ? factor : 1) * Math.max(0.12, cosTilt))} data-home-galaxy />
          {/if}
          {#if driftArrows.length}
            <!-- Each galaxy's drift against ours, a straight heading; the expansion is taken out, as the map's positions are. -->
            <g class="drift" data-drift-arrows={driftArrows.length} style={isWire ? `stroke: ${ink.line.stroke}` : undefined}>
              {#each driftArrows as a (a.id)}<path d="M{a.p.x} {a.p.y} L{a.q.x} {a.q.y} {a.head}" data-drift={a.id} />{/each}
            </g>
          {/if}
          {#each marks as m (m.g.address)}
            <g
              class="gal"
              class:on={m.g.address === picked}
              role="button"
              tabindex="0"
              aria-label="{nameOf(m.g.address)}: {galaxyTypeWords(m.g.morphology)}, {galaxyDistanceWords(m.g.distance_mpc)} away"
              onkeydown={(e) => (e.key === "Enter" || e.key === " ") && choose(m.g)}
              onpointerenter={() => (hover = m.g.address)}
              data-galaxy={m.g.address}
              data-morphology={m.g.morphology}
            >
              {#if isTrue}
                <circle class="there" cx={m.x} cy={m.y} r={Math.max(6, m.r)} />
              {:else if isWire && m.r > 2.5}
                <ellipse cx={m.x} cy={m.y} rx={m.r} ry={Math.max(1, m.r * m.g.axis_ratio)} transform="rotate({-m.g.position_angle_deg} {m.x} {m.y})" style="fill: {ink.face(0.8).fill}; fill-opacity: {ink.face(0.8).fillOpacity}; stroke: {ink.line.stroke}; stroke-width: {ink.line.strokeWidth}" data-wire-galaxy />
              {:else if isWire}
                <circle cx={m.x} cy={m.y} r={ink.dot.r + 0.4 * m.r} fill={ink.dot.fill} style:filter={ink.dot.filter} data-wire-galaxy />
              {:else if m.r > 2.5}
                <ellipse cx={m.x} cy={m.y} rx={m.r} ry={Math.max(1, m.r * m.g.axis_ratio)} transform="rotate({-m.g.position_angle_deg} {m.x} {m.y})" class="inked" fill={m.colour} />
              {:else}
                <circle class="inked" cx={m.x} cy={m.y} r={m.r + 0.6} fill={m.colour} />
              {/if}
              {#if m.g.address === picked}<circle class="ring" cx={m.x} cy={m.y} r={m.r + 5} />{/if}
            </g>
          {/each}
          {#if N}
            {#each labels as l (l.address)}<text class="lbl" x={l.x} y={l.y} data-nearby-name>{nameOf(l.address)}</text>{/each}
            <text class="lbl us-lbl" x={centre.x + 6} y={centre.y - 6} data-home-name>{ours ? nameOf(ours) : "Our galaxy"}</text>
          {/if}
          {#if L}
            {#if N && edge && R > 0.5 && edge.radius_mpc * pxPerMpc < S / 2}<text class="lbl edge-lbl" x={centre.x} y={centre.y - edge.radius_mpc * pxPerMpc - 4} text-anchor="middle">edge of our group</text>{/if}
          {/if}
        </svg>
        {/if}
      </figure>
    </div>
  {/if}

  {#snippet galaxyCard()}
        {#if one}
          <h3>{nameOf(one.address)}</h3>
          <GalaxyName name={nameOf(one.address)} given={!!given[one.address]} onname={onname ? (t) => onname(one!.address, t) : undefined} />
          <p class="type">{galaxyTypeWords(one.morphology)[0]!.toUpperCase() + galaxyTypeWords(one.morphology).slice(1)}{one.satellite ? ", one of our own satellites" : ""}</p>
          <dl>
            <dt>Stars</dt><dd>{sci(one.stellar_mass_msun)} suns, forming {sci(one.sfr_msun_yr)} a year</dd>
            <dt>Dark halo</dt><dd>{sci(one.halo_mass_msun)} suns</dd>
            <dt>Distance</dt><dd>{galaxyDistanceWords(one.distance_mpc)}; its light takes {lightTravelWords(one.distance_mpc)} to reach us</dd>
            <dt>Half its light within</dt><dd>{Math.round(one.half_light_kpc * 10) / 10} kpc</dd>
            {#if pairOf(one.address)}
              {@const p = pairOf(one.address)!}
              <dt>Bound to</dt><dd data-card-bound>{nameOf(p.a === one.address ? p.b : p.a)}, {Math.round(p.distance_mpc * 100) / 100} Mpc away: they {meetWords(p.approach_gyr)}</dd>
            {/if}
            {#if one.drift_kms}
              {@const v = one.drift_kms}
              {@const along = v[0] * one.dir[0] + v[1] * one.dir[1] + v[2] * one.dir[2]}
              <dt>Drift</dt><dd data-card-drift>{Math.round(Math.hypot(v[0], v[1], v[2]))} km/s against ours, {Math.abs(along) < 1 ? "neither nearing nor leaving" : along < 0 ? `nearing us at ${Math.round(-along)} km/s` : `leaving us at ${Math.round(along)} km/s`} besides the expansion</dd>
            {/if}
            {#if one.orbit_words.length}<dt>Its orbit</dt><dd>{one.orbit_words.join(", ")}</dd>{/if}
            {#if pathOf(one.address)}<dt>Fell in</dt><dd data-card-infall>{gyrWords(pathOf(one.address)!.infall_gyr)}</dd>{/if}
          </dl>
          {#if cellHalo(one.address)}
            <button type="button" class="go" onclick={() => onchart(one!.address)} data-chart-nearby>Chart this galaxy</button>
          {/if}
        {:else}
          <p class="hint">Press a galaxy for its card.</p>
        {/if}
  {/snippet}

    <!-- The one frame (UF2): the reach and the galaxy's card in the info panel over the right of the picture. -->
    <div class="card-at">
      <InfoPanel kind={one ? "Galaxy" : "Galaxies nearby"} name={one ? nameOf(one.address) : (NEARBY_REACHES.find((x) => x.id === reach)?.label ?? "Round home")} open={cardOpen} onopen={(o) => (cardOpen = o)}>
        <div class="seg" role="group" aria-label="How far out">
          {#each NEARBY_REACHES as x (x.id)}
            <button type="button" class:on={reach === x.id} aria-pressed={reach === x.id} onclick={() => goReach(x.id)} data-reach={x.id}>{x.label} · {x.mpc} Mpc</button>
          {/each}
        </div>
        {#if P && read?.galaxies.some((g) => g.drift_kms)}
          <p class="chips">
            <label class="chip">Arrows <select bind:value={driftSpan} data-drift-span>{#each DRIFT_SPANS_GYR as x (x)}<option value={x}>{x ? `where they drift in ${DRIFT_SPAN_WORDS[x]}` : DRIFT_SPAN_WORDS[x]}</option>{/each}</select></label>
            {#if driftSpan && playT === null}<span class="chip">{driftArrows.length ? "each galaxy's drift against ours, the expansion taken out; our satellites have none, their orbits are their motion" : "none drifts far enough in that time to draw at this width"}</span>{/if}
          </p>
        {/if}
        <p class="chips">
          <span class="chip" data-nearby-scale={scale}>{scale === "readable" ? `galaxies drawn ${Math.round(factor)} times size` : "true sizes: most are points of light"}</span>
          {#if isTrue}<span class="chip" data-true-chip>True: each galaxy in 3D in its own light, made by rule from its type, size, tilt, colour and star formation; visible light only</span>{/if}
          {#if isTrue}<span class="chip">drag to turn it; the wheel goes on out to the web and in to our galaxy</span>{:else if seen === "free"}<span class="chip">drag the map to turn it; the wheel goes on out to the web and in to our galaxy</span>{:else}<span class="chip">the wheel goes on out to the web and in to our galaxy</span>{/if}
        </p>
        <div class="card" data-galaxy-card={one?.address ?? ""}>{@render galaxyCard()}</div>
      </InfoPanel>
    </div>
</div>

<style>
  svg.wire :global(.plane),
  svg.wire :global(.stalk),
  svg.wire :global(.halo),
  svg.wire :global(.edge),
  svg.wire :global(.pair),
  svg.wire :global(.drift path),
  svg.wire :global(.orbit),
  svg.wire :global(.stream) {
    stroke: var(--wire-line);
    stroke-opacity: var(--wire-op);
    fill: none;
  }
  .seg {
    display: inline-flex;
    flex-wrap: wrap;
  }
  .seg button,
  .go {
    font: inherit;
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    margin-right: -1px;
    cursor: pointer;
  }
  .seg button.on,
  .go {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .go {
    margin-top: 10px;
  }
  .chip {
    font-size: 12px;
    color: var(--sse-ink-muted);
    border: 1px solid var(--sse-rule);
    padding: 2px 8px;
    border-radius: 999px;
  }
  /* In the one frame (UF2): the picture fills the frame, the card lies over its right edge. */
  .near {
    position: absolute;
    inset: 0;
    display: block;
  }
  .split,
  .map {
    position: absolute;
    inset: 0;
    display: block;
    margin: 0;
  }
  .near > .hint,
  .near > .note {
    padding: 24px 24px 24px 80px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 8px 0;
  }
  svg {
    width: 100%;
    height: 100%;
    display: block;
    overflow: visible;
  }
  .map {
    overflow: hidden;
  }
  /* On paper, like every other chart (Alex agreed it, 1 Jan 2027). */
  .ground {
    fill: var(--sse-chart-ground, var(--sse-ground));
  }
  .threads {
    fill: var(--sse-ink);
    opacity: 0.35;
  }
  /* A galaxy's own light is pale: on paper a fine line shows where it ends. */
  .inked {
    stroke: var(--sse-ink);
    stroke-width: 0.5;
  }
  .plane {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-ink) 25%, transparent);
    stroke-dasharray: 3 5;
  }
  .stalk {
    stroke: color-mix(in srgb, var(--sse-ink) 30%, transparent);
  }
  .halo {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-ink) 22%, transparent);
    stroke-dasharray: 2 4;
  }
  .pair {
    stroke: color-mix(in srgb, var(--sse-ink) 55%, transparent);
    stroke-dasharray: 5 4;
  }
  .edge {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-accent) 45%, transparent);
    stroke-dasharray: 8 6;
  }
  .edge-lbl {
    fill: color-mix(in srgb, var(--sse-accent) 80%, transparent);
  }
  .stream {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-ink) 55%, transparent);
    stroke-width: 3;
    stroke-linecap: round;
  }
  .drift path {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-ground) 60%, transparent);
    stroke-width: 1;
  }
  .orbit {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-ink) 50%, transparent);
    stroke-dasharray: 1 3;
  }
  .ghost {
    fill: color-mix(in srgb, var(--sse-ink) 80%, transparent);
  }
  .ghost.falling {
    fill: color-mix(in srgb, var(--sse-accent) 70%, transparent);
  }
  .halo.home {
    stroke: color-mix(in srgb, var(--sse-accent) 60%, transparent);
  }
  .us {
    fill: var(--sse-accent);
  }
  /* Over True: the galaxy itself is in the picture; this is where it is pressed, and what a pointer lights. */
  .there {
    fill: transparent;
  }
  .hint.over,
  svg.over {
    position: absolute;
    inset: 0;
    overflow: visible;
  }
  .hint.over {
    z-index: 1;
    pointer-events: none;
  }
  .map.hand {
    overflow: hidden;
    cursor: grab;
    touch-action: none;
    outline-offset: -2px;
  }
  svg.turning {
    cursor: grab;
    touch-action: none;
  }
  .gal {
    cursor: pointer;
  }
  .gal:hover ellipse,
  .gal:hover circle:not(.ring) {
    stroke: var(--sse-ink);
    stroke-width: 0.8;
  }
  .ring {
    fill: none;
    stroke: var(--sse-ink);
  }
  .lbl {
    fill: color-mix(in srgb, var(--sse-ink) 85%, transparent);
    font-size: 10px;
    pointer-events: none;
  }
  .us-lbl {
    fill: var(--sse-accent);
  }
  .hint,
  .type {
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .note {
    color: var(--sse-accent);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 10px;
    margin: 8px 0;
  }
  dt {
    color: var(--sse-ink-muted);
  }
  dd {
    margin: 0;
  }
</style>
