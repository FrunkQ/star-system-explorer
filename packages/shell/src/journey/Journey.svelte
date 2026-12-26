<!--
  The journey player (grand zoom GZ3 and GZ8, first part; design/SSE4-grand-zoom-design.md sections 5.3 to 5.7). It
  plays a journey laid out by journey.ts: one picture always aimed at the target, the width shrinking at a steady rate
  in powers of ten, each level drawn by its own view (the same reads its screen makes), and at a change of level the
  two views stacked as two canvases, the outgoing one fading over the incoming one while both keep zooming (fudge
  GZ-F1). The place line across the top is the progress bar; Go on (Space or Enter) leaves a stop, Back up returns to
  the one before, Escape leaves the journey. The journey's time is camera travel, not the campaign's clock: the
  universe does not move while it plays (5.7). If a level below has not finished reading when its seam comes, the
  journey holds just before it with one quiet line, never half-faded (5.4).

  Warming up (visual flourish FL5 with FL7's journey use, SSE4-visual-flourish-design.md sections 6 and 6A): the
  levels read one after another in the order the journey needs them, the one on screen first, and are kept in memory
  for the visit only (each view's own cache; never a file). By default the journey waits at its start, the web turning
  slowly and the place line inking in level by level, and Go says "Getting ready…" with the time left until every level
  is ready. A press before that goes early: a level with a coarse picture that keeps the filled-in rule is travelled on
  and settles at the next rest; a level without one holds before its seam as before. Played for film (`film`, or
  `film=1` in the link) it never shows a coarse picture and holds until each level is proper.

  Levels drawn so far: the cosmic web, the galaxies nearby and our galaxy (carried by its camera port, step E, closing in
  on the star cell the system sits in). Local stars is held (no view yet) and passed over, saying why on the place
  line. Below the galaxy either the journey hands over (`handover`): it fades away onto the chart room behind it, which
  was opened on the destination at the start and has been reading it all along; or, with a `room` (GZ3, a postcard's
  way of arriving), it travels on down through the chart room's own screens: System 3D for the system and the world,
  then the card's own screen for its last level, each carried by its camera port, ending exactly on the card's camera.
  The camera goes straight in or round (`path`, journey.ts), and a circle with the destination's name stays on it until
  it is bigger than the circle (JourneyMark); both are switched on the journey's line (GZM1).
  The galaxy fades over the room at its seam; a change of the room's screen dips through the page's ground (GZ-F1b).
-->
<script lang="ts" module>
  import { pictureFrame, BuildTimes } from "../../../ui-contract/src/index.ts";
  // How long each level's reads took on this device, for this visit only (design 6A: "it knows how long").
  const times = new BuildTimes();
</script>

<script lang="ts">
  import ReportThis from "../report/ReportThis.svelte";
  import { onDestroy, untrack } from "svelte";
  import Nearby from "../../../views/cluster-map/src/Nearby.svelte";
  import JourneyWeb from "./JourneyWeb.svelte";
  import JourneyGalaxy from "./JourneyGalaxy.svelte";
  import JourneyMark from "./JourneyMark.svelte";
  import { Segmented } from "../../../chart-grammar/src/index.ts";
  import { savePref } from "../prefs.ts";
  import { SPACE_CSS } from "../../../renderer/src/index.ts";
  import { REDUCED_FADE_S, ROOM_DIP_S, arrival, roomCam, roomRungsFor, constant, ZOOM_IN_FROM, type JourneyRoom, journeyAt, journeyHold, journeyPlan, journeyStep, journeySteps, nearbyAim, readyHold, stopBefore, widthLine, journeyReadNext, journeyWaitLine, levelShows, startTurn, turnedAboutUp, type LevelAnswer, markOf, markShows, type ApproachPath, RUNG_WORDS, RUNG_INFO, RUNGS, galaxyLabel, widthAt, NEARBY_REACHES, sayNumber, say, webGoalAt, WEB_CUBE_FOV, type Vec3, type Approach, type JourneyCamera, type LadderRung, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    session,
    to = "cluster",
    system = "",
    handover = false,
    approach = ZOOM_IN_FROM,
    film = false,
    room = null,
    end = undefined,
    play = undefined,
    onready = undefined,
    goes = null,
    onclose,
  }: {
    session: ViewSession;
    to?: LadderRung;
    /** The system the journey goes to (its address): the galaxy level closes in on the star cell it sits in. */
    system?: string;
    /** The destination lies below the levels drawn here: at the end, fade onto the chart room behind (which shows it). */
    handover?: boolean;
    approach?: Approach;
    film?: boolean;
    /** The chart room's own screens for the levels below the galaxy (GZ3): the journey travels on down through them. */
    room?: JourneyRoom | null;
    /** Where it ends: the card's camera as a width and a line of sight. */
    end?: { width_m: number; eye_dir?: [number, number, number]; up?: [number, number, number] };
    /** A players' screen (TL5): the GM's Play, by its number. The journey waits at its start until it comes, then goes as Zoom in would. */
    play?: number;
    /** A players' screen (TL5): how ready its levels are, said each time it changes (the GM's Switchboard light). */
    onready?: (state: "getting" | "ready" | "failed") => void;
    /** What it travels to: its name, what it lies in below the galaxy, and how big it is across, m (GZM1). Our galaxy
     * where left out, or where the journey ends there. */
    goes?: { name: string; within?: string; size_m?: number | null } | null;
    /** Leave the journey; `finished` when it closes itself at its end (a card that rides then rides, TL3). */
    onclose: (finished?: boolean) => void;
  } = $props();

  /** The levels this player can draw today (the galaxy only with a system to close in on). */
  const UPPER: readonly LadderRung[] = $derived(system ? ["web", "cluster", "galaxy"] : ["web", "cluster"]);
  const ROOM: readonly LadderRung[] = $derived(room && system ? roomRungsFor(to, room.rungs) : []);
  const DRAWS: readonly LadderRung[] = $derived([...UPPER, ...ROOM]);
  const roomEntry = (i: number) => !!plan && ROOM.includes(plan.path[i]!.rung);
  const lowest = $derived(DRAWS[DRAWS.length - 1]!);
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Handing over below the galaxy, the journey closes in on the system's neighbourhood before it fades: a few
   * kiloparsecs across, about as close as the galaxy's picture still says something (its face is drawn a few hundred
   * parsecs a pixel). Local stars, the level that would carry on from here, has no view yet. */
  const HANDOVER_END_M = 3e3 * constant("pc");
  /** The galaxy level found the system's place in the disc (a star slot): only then does it close in. */
  let closeIn = $state(false);
  // The player starts where the way in says, if it draws that level; else at the web.
  const from = $derived(approach.from && typeof approach.from === "string" && approach.from !== "here" && DRAWS.includes(approach.from) ? approach.from : "web");
  /** The widest picture the room's first screen can show (its port says, once prepared at the start). */
  let roomWidest = $state<number | null>(null);
  /** Until the room's screen says, the widest a System 3D in True at Real scale shows of a planetary system (measured
   * on Sol, 18 Dec 2026: it holds still above about 600 AU across). */
  const ROOM_WIDEST_M = 1e3 * constant("au");
  // What each view can draw truthfully (GZB1): the galaxy no closer than its face says something (a few kiloparsecs
  // round the system's place; the whole galaxy where the system has no place in it), the room's first screen no wider
  // than its camera reaches. The widths between are crossed in one cross-fade, never a picture blown up past itself.
  const down = $derived(ROOM.length && system ? { galaxy: { floor_m: closeIn ? HANDOVER_END_M : RUNG_INFO.galaxy.stop_m / 2 }, [ROOM[0]!]: { widest_m: roomWidest ?? ROOM_WIDEST_M } } : undefined);
  /** The way along the web's strands to the galaxy, once the web is read (it is before the journey can leave its start). */
  let route = $state.raw<Vec3[] | null>(null);
  const planned = $derived(journeyPlan({ to: DRAWS.includes(to) ? to : lowest, approach: { ...approach, from }, drawn: (r) => DRAWS.includes(r), reduced_motion: reduced, ...(route ? { route } : {}), ...(down ? { down } : {}), ...(ROOM.length && end ? { end } : handover && to === "galaxy" && closeIn ? { end: { width_m: HANDOVER_END_M } } : {}) }));
  const plan = $derived(planned.ok ? planned.plan : null);

  let t = $state(0);
  let released = $state(0);
  let playing = $state(true);
  /** Each level's answer: true once its proper picture is in (a coarse one is a `LevelAnswer`; none declares one yet). */
  let ready = $state<(boolean | LevelAnswer)[]>([]);
  let notes = $state<string[]>([]);
  // The levels whose reads have been started, in order, and when each began (for its remembered time).
  let opened = $state<number[]>([]);
  const began: Record<number, number> = {};
  const readyOf = (i: number) => (r: { ok: boolean; note?: string }) => {
    const next = [...ready];
    next[i] = r.ok;
    ready = next;
    const took = performance.now() - (began[i] ?? performance.now());
    // A level answered from memory at once is not a build; only real reads teach the device its times.
    if (r.ok && plan && took > 100) times.record(`journey.${plan.path[i]!.rung}`, took);
    if (r.note) notes = [...notes, r.note];
    if (!r.ok) failed = r.note ?? "a level could not be read";
  };
  // A level's coarse picture is in: every galaxy its proper picture can show, at the same places (the kernel's
  // unlit list holds every galaxy the lit sky does, GZ15b), so it is offered with its own count as the proper's.
  const coarseOf = (i: number) => (n: number) => {
    if (ready[i] === true) return;
    const next = [...ready];
    next[i] = { state: "coarse", things: n, of: n };
    ready = next;
  };
  const proper = (i: number) => ready[i] === true;
  // A chart-room level on a screen the room is not on yet is made ready when the journey reaches it (the dip covers it),
  // so it never holds the start.
  const onArrival = (i: number) => !!room && roomEntry(i) && !opened.includes(i) && roomScreen !== null && room.screenOf(plan!.path[i]!.rung) !== roomScreen;
  const allReady = $derived(!!plan && plan.path.every((_, i) => proper(i) || onArrival(i)));
  // Went early: Go pressed at the start before every level was ready (never for film).
  let early = $state(false);
  const how = $derived({ early: early && !film, film });
  // What each level last showed, so one travelled into on its coarse picture settles only at rest.
  const showed: Record<number, "proper" | "coarse" | null> = {};
  const host = { hot: false, data_saver: typeof navigator !== "undefined" && !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData, memory_over: false, asked: true };
  let failed = $state<string | null>(null);

  // The clock of the journey: the picture time's seconds (CLK4; real seconds unless held and stepped for film), camera
  // travel only (never the campaign's clock).
  let raf = () => {};
  let last = 0;
  let waiting = $state<number | null>(null);
  // The start level's slow turn while the way down gets ready, radians about the page's up (not under reduced motion).
  let turn = $state(0);
  let clock = $state(0);
  function tick(now: number) {
    // The page's time since the last frame: the journey goes on at its real pace on a slow device (`journeyStep`).
    const dt = last ? (now - last) / 1000 : 0;
    // A players' screen (TL5) never leaves its start before the GM's Play, whatever its stops say.
    if (plan && playing && !(onready && play === undefined)) {
      const want = journeyHold(plan, journeyStep(plan, t, dt), released);
      const held = readyHold(plan, want, ready, how);
      waiting = held.waiting;
      t = held.t;
    }
    const resting = t === 0 && !reduced && !film && released === 0;
    if (resting || turn !== 0) turn = startTurn(turn, Math.min(0.1, dt), resting);
    easeSwing(Math.min(0.1, dt));
    if (now - clock > 250) clock = now;
    last = now;
    raf = pictureFrame(tick);
  }
  raf = pictureFrame(tick);
  onDestroy(() => raf());

  // Straight in, or round it (GZM1): as the way in says, changed at any moment on the journey's line. The camera eases
  // from one to the other, but a film's is where it should be from its first frame.
  let path = $state<ApproachPath>(untrack(() => approach.path ?? "straight"));
  let swing = $state(untrack(() => (approach.path === "cinematic" ? 1 : 0)));
  const SWING_EASE_S = 1.2;
  function easeSwing(dt: number) {
    const want = path === "cinematic" ? 1 : 0;
    if (swing === want) return;
    swing = film ? want : want > swing ? Math.min(want, swing + dt / SWING_EASE_S) : Math.max(want, swing - dt / SWING_EASE_S);
  }
  const swingNow = $derived(swing * swing * (3 - 2 * swing));
  // The mark on the destination: the HUD's, switched on the journey's line.
  let marked = $state(untrack(() => markOf(approach)));
  // The viewer's own next Grand Zoom starts as they left this one (a players' screen keeps nothing).
  function setPath(p: ApproachPath) {
    path = p;
    if (!onready) savePref("zoom.path", p);
  }
  function setMarked(on: boolean) {
    marked = on;
    if (!onready) savePref("zoom.mark", on ? "1" : "0");
  }

  const frame = $derived(plan ? journeyAt(plan, t, swingNow) : null);
  // The warm-up: the next level to read, one at a time in the order the journey needs them.
  $effect(() => {
    if (!plan || !frame) return;
    if (opened.some((i) => ready[i] === undefined)) return;
    const next = journeyReadNext(plan, { entry: frame.entry, t }, ready, host);
    if (next === null || opened.includes(next)) return;
    // A room level on a screen other than the one the room is on waits for its seam (the room shows one screen).
    // It opens once the journey waits at its seam.
    if (roomEntry(next) && roomScreen !== null && room!.screenOf(plan.path[next]!.rung) !== roomScreen && waiting !== next) return;
    began[next] = performance.now();
    opened = [...opened, next];
    if (roomEntry(next)) void openRoom(next);
  });

  // The chart room's levels (GZ3). The screen it is on, the dip through the page's ground at a change of screen, and the
  // journey's camera put on it each frame.
  let roomScreen = $state<string | null>(null);
  let dipping = $state(false);
  const roomFirst = $derived(plan ? plan.path.findIndex((_, i) => roomEntry(i)) : -1);
  /** The camera a room level opens at: the journey's own at that level's first moment. */
  const camAt = (i: number): JourneyCamera => {
    const e = plan!.path[i]!;
    const f = journeyAt(plan!, i === 0 ? 0 : e.t_in, swingNow);
    return f.views.find((v) => v.entry === i) ?? { entry: i, rung: e.rung, width_m: e.stop_m, eye_dir: [0.85, 0, 0.52], up: [0, 0, 1], opacity: 1 };
  };
  async function openRoom(i: number) {
    const screen = room!.screenOf(plan!.path[i]!.rung);
    // Same screen as the level before it: nothing to open, ready when that one is.
    const before = plan!.path.findIndex((p, j) => roomEntry(j) && room!.screenOf(p.rung) === screen);
    if (roomScreen === screen && before < i && ready[before] !== undefined) return readyOf(i)({ ok: ready[before] === true });
    const switching = roomScreen !== null && roomScreen !== screen;
    if (switching) {
      dipping = true;
      await new Promise((r) => setTimeout(r, ROOM_DIP_S * 1000));
    }
    roomScreen = screen;
    const r = await room!.prepare(plan!.path[i]!.rung, camAt(i));
    // The first room screen says how wide it can show: the plan takes it before the journey has left its start.
    if (r.ok && i === roomFirst && t === 0) roomWidest = room!.widest?.(plan!.path[i]!.rung) ?? null;
    readyOf(i)({ ok: r.ok, note: r.note ?? (r.ok ? "" : "the place could not be drawn") });
    for (let j = i + 1; j < plan!.path.length; j++) if (roomEntry(j) && room!.screenOf(plan!.path[j]!.rung) === screen && ready[j] === undefined) ((began[j] = performance.now()), (opened = [...opened, j]), readyOf(j)({ ok: r.ok }));
    if (switching) dipping = false;
  }
  // The journey's camera on the room's screen, each frame it changes (not while it dips to another screen).
  const roomShows = $derived(!!frame && frame.views.some((v) => roomEntry(v.entry)));
  $effect(() => {
    if (!room || !frame || dipping || !roomShows) return;
    const c = roomCam(frame, roomEntry);
    if (c && roomScreen === room.screenOf(c.rung)) untrack(() => room!.set(c));
  });
  const mayRead = (i: number) => opened.includes(i);
  const steps = $derived(plan && frame ? journeySteps(plan, frame) : []);
  const camOf = (entry: number): JourneyCamera | null => frame?.views.find((v) => v.entry === entry) ?? null;
  const shown = (entry: number) => !!camOf(entry);
  const layerOrder = (entry: number) => frame?.views.findIndex((v) => v.entry === entry) ?? -1;
  // A view keeps its last camera while hidden, so it is already where the journey will want it.
  const kept: Record<number, JourneyCamera> = {};
  const camFor = (entry: number): JourneyCamera | null => {
    const c = camOf(entry);
    if (c) kept[entry] = c;
    return c ?? kept[entry] ?? null;
  };
  // The web past the galaxies nearby's reach stays behind them (so the level below is as filled in as the one above):
  // from the seam on, the web is drawn at the bottom with full light beyond that reach, and only the light within it
  // fades as the catalogue's galaxies fade in over it. Same cross-fade, the other way up (fudge GZ-F1).
  const NEARBY_MPC = NEARBY_REACHES.find((r) => r.id === "neighbourhood")!.mpc;
  const clusterAt = $derived(plan ? plan.path.findIndex((p) => p.rung === "cluster") : -1);
  const webBehind = $derived(clusterAt > 0 && plan?.path[clusterAt - 1]?.rung === "web" && shown(clusterAt));
  // Our galaxy is drawn as itself from far off, while the galaxies nearby are still all round it: a point of light there,
  // grown by the zoom alone, so the galaxy the journey ends on is seen to be one of the web's. From its own seam on it is
  // whole, and only its neighbours and the web behind them go.
  const galaxyAt = $derived(plan ? plan.path.findIndex((p) => p.rung === "galaxy") : -1);
  const arrives = $derived(clusterAt >= 0 && galaxyAt === clusterAt + 1 && proper(galaxyAt) ? (shown(clusterAt) ? arrival(camOf(clusterAt)!.width_m) : 0) : 0);
  const layerShown = (i: number) => shown(i) || (webBehind && i === clusterAt - 1) || (arrives > 0 && i === galaxyAt);
  // The levels are light on black, so a seam is a sum of light (GZB1): each layer is added to the ones below it
  // (`plus-lighter`), the incoming one weighted by how far the seam has gone and the outgoing one by what is left, so
  // the picture's light never dips or doubles and no layer's black ground hides another. The web behind the galaxies
  // nearby goes when they go (at the galaxy's seam), never left lit after them.
  const own = (i: number) => {
    const c = camOf(i);
    if (!c) return 0;
    const v = frame?.views ?? [];
    return v.length === 2 && v[0]!.entry === i ? 1 - v[1]!.opacity : c.opacity;
  };
  const layerOpacity = (i: number) => {
    if (webBehind && i === clusterAt - 1) return camOf(clusterAt)?.opacity ?? 0;
    if (webBehind && i === clusterAt) return (1 - (camOf(clusterAt - 1)?.opacity ?? 0)) * (camOf(clusterAt)?.opacity ?? 0);
    if (arrives > 0 && i === galaxyAt) return Math.max(own(i), arrives);
    return own(i);
  };
  // A level part gone over the chart room: the room's names wait, or they would lie bunched up over the galaxy.
  const through = $derived(roomShows && !!plan?.path.some((_, i) => !roomEntry(i) && layerShown(i) && layerOpacity(i) > 0));
  // Our galaxy is the galaxy level's to draw as far as that level is on screen (handed over by address).
  const homeHanded = $derived(galaxyAt >= 0 && shown(galaxyAt) ? 1 : arrives);
  const layerZ = (i: number) => (webBehind && i === clusterAt - 1 ? 0 : layerOrder(i) + 1);
  /** The camera our galaxy is seen by: its own level's, or before that the galaxies nearby's, which it is among. */
  const galaxyCam = (i: number): JourneyCamera | null => (camOf(i) ? camFor(i) : arrives > 0 ? { ...camOf(clusterAt)!, entry: i, rung: "galaxy" } : camFor(i));
  const restsNow = $derived(!playing || !!frame?.done || (!!frame?.stop && released <= (plan?.stops.filter((s) => s.hold_s === null).indexOf(frame.stop!) ?? -1)));
  const picture = (i: number): "proper" | "coarse" | "hold" => {
    const p = levelShows(ready[i], how, showed[i] ?? null, restsNow);
    showed[i] = p === "hold" ? (showed[i] ?? null) : p;
    return p;
  };
  /** At the web's stop the picture may be of the matter that shaped it instead of its light (Alex, 26 Dec 2026: "show the
   * other lenses as it says shaped by dark matter"). Travelling on goes by the light. */
  let webLens = $state<"light" | "matter">("light");
  let matterIs = $state<"reading" | "ready" | "none" | null>(null);
  const atStop = $derived(!!frame?.stop && released <= (plan?.stops.filter((s) => s.hold_s === null).indexOf(frame.stop!) ?? -1));
  const done = $derived(!!frame?.done);
  // The hand-over: at the end, the journey fades away onto the chart room behind it (the destination's own screen,
  // read since the start), then closes. Under reduced motion the fade is the plain one used everywhere else.
  const HANDOVER_MS = reduced ? REDUCED_FADE_S * 1000 : 800;
  let leaving = $state(false);
  $effect(() => {
    if ((!handover && !ROOM.length) || !done || leaving) return;
    leaving = true;
    if (ROOM.length) untrack(() => room!.finish());
    setTimeout(() => onclose(true), HANDOVER_MS);
  });
  const width = $derived(frame ? widthLine(frame.width_m) : null);

  let box = $state(0);
  let boxH = $state(0);
  // The room's padding (8 px a side) is inside its client size: the square fits within it, never past the window.
  const side = $derived(Math.max(0, Math.min(box, boxH) - 16));

  // The destination's mark. Our galaxy goes by the name it was given; a picture's own middle is the square's, or the
  // room's screen's as the journey passes onto it.
  let galaxy = $state("Our galaxy");
  let galaxyNames = $state.raw<Record<string, string>>({});
  void untrack(() => session.galaxyNames()).then(async (n) => {
    galaxyNames = n;
    if (!Object.keys(n).length) return;
    const h = await session.homeGalaxy();
    if (h.ok) galaxy = galaxyLabel(h.home.halo, n, h.home.halo);
  });
  /** Our galaxy's stars, across, m: about 30 kpc (its disc's edge at about 15 kpc). */
  const GALAXY_M = 3e4 * constant("pc");
  const toGalaxy = $derived(!goes || (!handover && RUNGS.indexOf(to) <= RUNGS.indexOf("galaxy")));
  const goal = $derived(toGalaxy ? { name: galaxy, within: "", size_m: GALAXY_M } : { name: goes!.name, within: [goes!.within, galaxy].filter(Boolean).join(", "), size_m: goes!.size_m || (handover || !plan ? 0 : widthAt(plan, plan.total_s) / 2) });
  /** What the start's caption says Zoom in will do. */
  const goesWords = $derived.by(() => {
    if (!plan) return "";
    const last = plan.path.at(-1)!.rung;
    const ours = galaxy === "Our galaxy" ? "our galaxy" : galaxy;
    if (plan.travel && last === "galaxy" && !handover) return `fly along the strands to ${ours}`;
    return `${plan.travel ? `fly along the strands to ${ours}, then ` : ""}travel down to ${handover ? "the place" : RUNG_WORDS[last].toLowerCase()}`;
  });
  let roomEl = $state<HTMLDivElement | null>(null);
  let roomBox = $state.raw<ReturnType<NonNullable<JourneyRoom["box"]>>>(null);
  $effect(() => {
    void [roomScreen, box, boxH, clock, ready];
    roomBox = roomShows ? (room?.box?.() ?? null) : null;
  });
  const markAt = $derived.by(() => {
    if (!frame || !marked || dipping) return null;
    // How much of the picture is the room's: all of it below the galaxy, part of it across the seam.
    const v = frame.views;
    const roomy = v.reduce((a, c, k) => a + (roomEntry(c.entry) ? (v.length === 2 && k === 0 ? 1 - v[1]!.opacity : c.opacity) : 0), 0);
    const el = roomEl?.getBoundingClientRect();
    const sq = { x: box / 2, y: boxH / 2, px: side };
    const rm = roomBox && el ? { x: roomBox.at[0] - el.left, y: roomBox.at[1] - el.top, px: roomBox.h } : sq;
    const mix = (a: number, b: number) => a + (b - a) * roomy;
    const px = mix(sq.px, rm.px);
    // On the flight along the strands the galaxy is ahead, not in the middle: where it is, or the edge it lies beyond.
    const go = v.length === 1 ? webGoalAt(turned(v[0]!)!, WEB_CUBE_FOV) : null;
    const at = go?.at ?? frame.at;
    const x = mix(sq.x, rm.x) + at[0] * px;
    return { x, y: mix(sq.y, rm.y) - at[1] * px, within: go && go.to_go_mpc > 1 ? `${say(go.to_go_mpc * 1e6 * constant("pc"), "length", { class: "galaxy" }, { depth: "curious", sig: 2 }).text} to go` : goal.within, shows: markShows(goal.size_m, frame.width_m, px), flip: x > box * 0.62 };
  });

  // A players' screen (TL5): its readiness goes to the GM's light, and the GM's Play starts it (once per Play).
  const readyNow = $derived<"getting" | "ready" | "failed">(failed ? "failed" : allReady ? "ready" : "getting");
  $effect(() => {
    const r = readyNow;
    untrack(() => onready?.(r));
  });
  let played: number | undefined;
  $effect(() => {
    const p = play;
    if (p === undefined || p === played || !plan) return;
    played = p;
    untrack(() => t === 0 && !done && goOn());
  });
  function goOn() {
    if (!plan) return;
    if (done) return void ((t = 0), (released = 0), (playing = true));
    if (atStop && t === 0) early = !allReady;
    if (atStop) released += 1;
    playing = true;
  }
  function backUp() {
    if (!plan) return;
    const b = stopBefore(plan, t);
    t = b.t;
    released = b.released;
  }
  function jumpTo(entry: number) {
    if (!plan) return;
    const e = plan.path[entry]!;
    const stop = plan.stops.find((s) => s.entry === entry);
    t = stop ? stop.t : entry === 0 ? 0 : e.t_in + (e.t_out - e.t_in) / 2;
    released = plan.stops.filter((s) => s.hold_s === null && s.t < t - 1e-6).length;
  }
  /** A switch pressed with the pointer gives the keys back, so Space is still Go on; one pressed by key keeps them. */
  const giveBack = (e: MouseEvent) => e.detail > 0 && (document.activeElement as HTMLElement | null)?.blur();
  function key(e: KeyboardEvent) {
    if (e.key === "Escape") return void (e.preventDefault(), onclose());
    if (e.key === " " || e.key === "Enter") {
      if ((e.target as HTMLElement).closest("button")) return;
      e.preventDefault();
      goOn();
    }
  }
  const readingWords = (entry: number) => `Reading ${RUNG_WORDS[plan!.path[entry]!.rung].toLowerCase()}…`;
  const reading = $derived(opened.find((i) => ready[i] !== true && ready[i] !== false));
  const waitLine = $derived(plan && !allReady ? (void clock, journeyWaitLine(plan, ready, times, reading !== undefined ? performance.now() - (began[reading] ?? performance.now()) : 0)) : null);
  const gettingReady = $derived(!allReady && atStop && t === 0 && !done);
  // The web's camera turned by the start's slow turn.
  const turned = (c: JourneyCamera | null): JourneyCamera | null => (c && turn !== 0 ? { ...c, eye_dir: turnedAboutUp(c.eye_dir, turn), ...(c.slice ? { slice: turnedAboutUp(c.slice, turn) } : {}) } : c);
</script>

<svelte:window onkeydown={key} />

<section class="journey" class:leaving class:roomy={roomShows} class:through={through} style:--handover-ms="{HANDOVER_MS}ms" style:--dip-s="{ROOM_DIP_S}s" data-journey-room={roomScreen ?? undefined} aria-label="Grand Zoom, from the cosmic web down" data-journey-player data-journey-handover={leaving ? "" : undefined} data-journey-t={sayNumber(t, 3, { decimals: 2 })} data-journey-turn={sayNumber(turn, 4, { decimals: 3 })} data-journey-rung={frame?.rung ?? ""} data-journey-waiting={waiting ?? ""} data-journey-opened={opened.join(" ")} data-journey-film={film ? "" : undefined} data-journey-early={how.early ? "" : undefined} data-journey-done={done ? "" : undefined}>
  <nav class="line" aria-label="Where the journey is">
    {#each steps as s (s.rung)}
      <button
        type="button"
        class="step {s.state}"
        class:ready={s.entry !== undefined && proper(s.entry)}
        disabled={s.entry === undefined}
        aria-current={s.state === "current" ? "step" : undefined}
        title={s.why ?? (s.entry !== undefined ? `Go to ${s.words}` : `${s.words}: not on this journey`)}
        onclick={() => s.entry !== undefined && jumpTo(s.entry)}
        data-journey-step={s.rung}
        data-state={s.state}
        data-ready={s.entry !== undefined && proper(s.entry) ? "" : undefined}>{s.words}</button
      >
    {/each}
    <span class="gap"></span>
    {#if !onready}
      <!-- Reduced motion never swings the camera, so it is not offered there. -->
      {#if !reduced}<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions --><span data-journey-path={path} onclick={giveBack}><Segmented label="How the camera gets there" slide options={[{ value: "straight", label: "Straight", hint: "Straight in, the destination in the middle all the way" }, { value: "cinematic", label: "Cinematic", hint: "Round and over it, the destination drifting across the picture" }]} value={path} onchange={setPath} /></span>{/if}
      <button type="button" class="quiet" class:on={marked} aria-pressed={marked} onclick={(e) => (setMarked(!marked), giveBack(e))} title="HUD: a circle and name on the destination until it is bigger than the circle, and the names of the galaxies passed on the way that have been given one" data-journey-mark-toggle>Mark destination</button>
    {/if}
    <button type="button" class="quiet" onclick={backUp} data-journey-back>Back up</button>
    <button type="button" class="go" class:waits={gettingReady} onclick={goOn} data-journey-go title={gettingReady ? (film ? "Filming waits until every level is ready" : "Go now, on plainer pictures where a level has one") : undefined}
      >{onready && play === undefined ? (allReady ? "Waiting for the game master" : "Getting ready…") : done ? "Again" : gettingReady ? "Getting ready…" : atStop ? (t === 0 ? "Zoom in" : "Go on") : playing ? "Zooming…" : "Go on"}</button
    >
    <button type="button" class="quiet" onclick={() => onclose()} aria-label="Leave the journey" data-journey-leave>Leave</button>
  </nav>

  <div class="room" bind:this={roomEl} bind:clientWidth={box} bind:clientHeight={boxH}>
    {#if !planned.ok}
      <p class="say" role="alert">{planned.why}</p>
    {:else if plan}
      <div class="square" style:width="{side}px" style:height="{side}px" style:background={roomShows ? "transparent" : SPACE_CSS}>
        {#each plan.path as e, i (i)}
          {#if !roomEntry(i)}
          {@const pic = layerShown(i) ? picture(i) : null}
          <div class="layer" class:hidden={!layerShown(i)} class:over-room={roomShows} style:--soft={roomShows ? `${Math.round(350 * (1 - layerOpacity(i))) / 10}%` : undefined} style:opacity={layerOpacity(i)} style:z-index={layerZ(i)} data-journey-layer={e.rung} data-ready={proper(i) ? "" : undefined} data-picture={pic ?? undefined}>
            {#if !mayRead(i)}
              <!-- Not read yet: its turn in the warm-up comes after the levels needed before it. -->
            {:else if e.rung === "web"}
              <JourneyWeb {session} cam={turned(webBehind ? (camOf(i + 1) ?? camFor(i)) : camFor(i))} matter={webLens === "matter" && atStop} onmatter={(is) => (matterIs = is)} onready={readyOf(i)} fly={!reduced && i === 0} onway={(r) => t === 0 && (route = r)} inner={webBehind ? { radius_mpc: NEARBY_MPC, alpha: camOf(i)?.opacity ?? 0 } : null} />
            {:else if e.rung === "galaxy"}
              <JourneyGalaxy {session} {system} onplace={(has) => (closeIn = has)} cam={galaxyCam(i) ?? { entry: i, rung: "galaxy", width_m: e.stop_m, eye_dir: [0.85, 0, 0.52], up: [0, 0, 1], opacity: 1 }} onready={readyOf(i)} />
            {:else if e.rung === "cluster"}
              {@const c = camFor(i)}
              <Nearby {session} handed={homeHanded} coarse oncoarse={coarseOf(i)} picture={pic === "coarse" ? "coarse" : "proper"} seen="free" scale="real" hud={false} names={marked} given={galaxyNames} look="true" onchart={() => {}} aim={c ? nearbyAim(c, 560) : nearbyAim({ width_m: e.stop_m, eye_dir: [0.85, 0, 0.52] }, 560)} onread={(ok) => readyOf(i)({ ok, note: ok ? "" : "the galaxies nearby could not be read" })} />
            {/if}
          </div>
          {/if}
        {/each}
        {#if frame?.stop && atStop}
          <div class="caption" data-journey-caption>
            <b>{RUNG_WORDS[frame.rung]}</b>
            <span>{t === 0 ? (gettingReady ? (film ? "Filming starts once every level is ready." : "The way down is getting ready, and the journey goes smoothly once it is. Press Space to go now on whatever is ready.") : `Press Zoom in, or Space, to ${goesWords}.`) : "Press Go on to travel on."}</span>
            {#if frame.rung === "web" && !gettingReady && !route && session.webStrands && matterIs !== "none"}
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions --><span class="lens" data-journey-web-lens={webLens === "matter" ? (matterIs ?? "reading") : "light"} onclick={giveBack}><Segmented label="Lens" slide options={[{ value: "light", label: "Light", hint: "The web by the light of its galaxies" }, { value: "matter", label: "Dark matter", hint: "The dark matter that pulled the web together, in blue, and its gas in red to white by how hot it is" }]} value={webLens} onchange={(v) => (webLens = v as typeof webLens)} /></span>
            {/if}
            {#if waitLine && t === 0}<span class="wait" data-journey-wait>{waitLine}</span>{/if}
          </div>
        {/if}
        {#if waiting !== null && t > 0}<p class="reading" data-journey-reading>{readingWords(waiting)}{waitLine ? ` ${waitLine}` : ""}</p>{/if}
        {#if width && (frame?.width_line || atStop || done)}
          <p class="width" data-journey-width={width.exp}>{width.words} · {width.power}</p>
        {/if}
      </div>
    {/if}
    {#if markAt}<JourneyMark {...markAt} name={goal.name} />{/if}
    {#if failed}<p class="say" role="alert">{failed}<ReportThis error={failed} /></p>{/if}
  </div>
  <!-- GZ-F1b: the dip through the page's ground while the room changes screen. -->
  <div class="dip" class:on={dipping} aria-hidden="true" data-journey-dip={dipping ? "" : undefined}></div>
</section>

<style>
  .journey {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    flex-direction: column;
    background: var(--sse-ground);
    color: var(--sse-ink);
  }
  .journey.roomy {
    background: transparent;
  }
  .journey.roomy .line {
    background: var(--sse-ground);
  }
  .dip {
    position: absolute;
    inset: 0;
    background: var(--sse-ground);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--dip-s) ease-in-out;
    z-index: 5;
  }
  .dip.on {
    opacity: 1;
  }
  .journey.leaving {
    opacity: 0;
    transition: opacity var(--handover-ms) ease-in;
    pointer-events: none;
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 2px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--sse-rule);
  }
  .step {
    font: inherit;
    min-height: 34px;
    padding: 0 10px;
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .step.passed {
    color: var(--sse-ink);
  }
  .step.current {
    color: var(--sse-accent);
    border-bottom-color: var(--sse-accent);
  }
  .step.coming,
  .step.held,
  .step.off {
    color: var(--sse-ink-faint, var(--sse-ink-muted));
  }
  .step.held {
    font-style: italic;
  }
  /* The way down inks in as each level becomes ready (design 6A: the place line is the progress bar). */
  .step.coming.ready {
    color: var(--sse-ink-muted, var(--sse-ink));
  }
  .step:disabled {
    cursor: default;
  }
  .gap {
    flex: 1;
  }
  .go,
  .quiet {
    font: inherit;
    min-height: 34px;
    padding: 0 12px;
    border: 1px solid var(--sse-ink);
    cursor: pointer;
  }
  .go {
    background: var(--sse-accent);
    border-color: var(--sse-accent);
    color: var(--sse-ground);
  }
  .go.waits {
    background: transparent;
    border-color: var(--sse-ink-muted, var(--sse-ink));
    color: var(--sse-ink);
  }
  .wait {
    color: var(--sse-ink-muted, var(--sse-ink));
  }
  .quiet {
    background: transparent;
    color: var(--sse-ink);
  }
  .quiet.on {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .room {
    position: relative;
    flex: 1;
    min-height: 0;
    display: grid;
    place-items: center;
    padding: 8px;
  }
  .square {
    position: relative;
    overflow: hidden;
  }
  .layer {
    position: absolute;
    inset: 0;
    will-change: opacity;
    mix-blend-mode: plus-lighter;
    /* What a view writes in over space: the same light grey as the ring's own label. */
    --sse-on-space: #e8e8e8;
  }
  /* Over the room's wider screen a layer has no frame to end at: its edges soften as it goes, so no square is seen. */
  .layer.over-room {
    mask-image: linear-gradient(to right, transparent, #000 var(--soft), #000 calc(100% - var(--soft)), transparent), linear-gradient(to bottom, transparent, #000 var(--soft), #000 calc(100% - var(--soft)), transparent);
    mask-composite: intersect;
  }
  :global(body:has(.journey.through) [data-body] .name) {
    visibility: hidden;
  }
  .layer.hidden {
    visibility: hidden;
  }
  .lens {
    align-self: flex-start;
    margin-top: 4px;
  }
  .caption {
    position: absolute;
    left: 16px;
    top: 16px;
    max-width: 320px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 12px;
    background: color-mix(in srgb, var(--sse-ground) 88%, transparent);
    border: 1px solid var(--sse-rule);
    z-index: 10;
  }
  .width,
  .reading {
    position: absolute;
    left: 16px;
    bottom: 12px;
    margin: 0;
    font-size: 13px;
    color: #e8e8e8;
    text-shadow: 0 0 3px #000;
    z-index: 10;
  }
  .reading {
    bottom: 36px;
  }
  .say {
    margin: 12px;
  }
  @media (prefers-reduced-motion: reduce) {
    .layer {
      will-change: auto;
    }
  }
</style>
