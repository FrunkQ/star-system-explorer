<!--
  The journey player (grand zoom GZ3 and GZ8, first part; design/SSE4-grand-zoom-design.md sections 5.3 to 5.7). It
  plays a journey laid out by journey.ts: one picture always aimed at the target, the width shrinking at a steady rate
  in powers of ten, each level drawn by its own view (the same reads its screen makes), and at a change of level the
  two views' light added in one picture (UR4: one renderer draws every level above the chart room's own screens), the
  outgoing one going as the incoming one comes while both keep zooming (fudge GZ-F1). The place line across the top is the progress bar; Go on (Space or Enter) leaves a stop, Back up returns to
  the one before, Escape leaves the journey. The journey's time is camera travel, not the campaign's clock: the
  universe does not move while it plays (5.7). If a level below has not finished reading when its seam comes, the
  journey goes on with the level above in the picture and one quiet line saying what is still being read, and the
  level comes up once it is in (UR4a: no picture waits for the kernel). It holds only before the chart room's own
  screens, and where there is nowhere yet to go (`goesThrough`).

  Warming up (visual flourish FL5 with FL7's journey use, SSE4-visual-flourish-design.md sections 6 and 6A): the
  levels read one after another in the order the journey needs them, the one on screen first, and are kept in memory
  for the visit only (each view's own cache; never a file). By default the journey waits at its start, the web turning
  slowly and the place line inking in level by level, and Go says "Getting ready…" with the time left until every level
  is ready. A press before that goes early: a level with a coarse picture that keeps the filled-in rule is travelled on
  and settles at the next rest. Played for film (`film`, or
  `film=1` in the link) it never shows a coarse picture and holds until each level is proper.

  Levels drawn: the cosmic web, the galaxies nearby, our galaxy (carried by its camera port, step E, closing in on the
  system's own place) and Local stars (GZ7), which is the same picture going on: the galaxy thins out as its real stars come
  up in 3D and stream by, until one of them is the system's. Below them either the journey hands over (`handover`): it fades away onto the chart room behind it, which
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
  import JourneyNearby from "./JourneyNearby.svelte";
  import JourneyWeb from "./JourneyWeb.svelte";
  import JourneyGalaxy, { FOV_DEG } from "./JourneyGalaxy.svelte";
  import JourneyMark from "./JourneyMark.svelte";
  import { Segmented } from "../../../chart-grammar/src/index.ts";
  import { savePref } from "../prefs.ts";
  import { createSharedPicture, farLonger, SPACE_CSS, type SharedPicture, type SharedSeat, type WayFrame, type WayPlace } from "../../../renderer/src/index.ts";
  import { GALAXY_TRUE } from "../../../renderer/src/recipes.ts";
  import { REDUCED_FADE_S, ROOM_DIP_S, aloneFrom, OVER_TO_WORLD, overToWorld, starAside, starSlides, worldAside, turnsAt, arrival, roomCam, holdBackground, roomRungsFor, constant, ZOOM_IN_FROM, DEFAULT_GOOD, type RungAim, type JourneyRoom, journeyAt, journeyHold, lateLight, webSinks, journeyPlan, journeyStep, journeySteps, readyHold, stopBefore, widthLine, journeyReadNext, journeyWaitLine, levelShows, startTurn, turnedAboutUp, type LevelAnswer, type MarkGoal, markGoalAt, markOf, towardAt, type Turn3, type ApproachPath, RUNG_WORDS, RUNG_INFO, RUNGS, rungRank, galaxyLabel, widthAt, NEARBY_REACHES, sayNumber, say, webGoalAt, type Vec3, type Approach, type JourneyCamera, type LadderRung, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    session,
    to = "cluster",
    system = "",
    handover = false,
    approach = ZOOM_IN_FROM,
    film = false,
    room = null,
    end: ends = undefined,
    named = null,
    changes = 0,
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
    /** The systems it may point at by name as it passes them (the GM's side says which; a players' screen is given none). */
    named?: (() => Promise<{ system: string; name: string }[]>) | null;
    /** The campaign's count of changes, at each of which `named` is asked again. */
    changes?: number;
    end?: { /** Left out: the level's own. */ width_m?: number; eye_dir?: [number, number, number]; up?: [number, number, number]; /** Its directions are along the system's own axes (a card of System 3D). */ in_system?: boolean };
    /** A players' screen (TL5): the GM's Play, by its number. The journey waits at its start until it comes, then goes as Zoom in would. */
    play?: number;
    /** A players' screen (TL5): how ready its levels are, said each time it changes (the GM's Switchboard light). */
    onready?: (state: "getting" | "ready" | "failed") => void;
    /** What it travels to: its name, what it lies in below the galaxy, and how big it is across, m (GZM1). Our galaxy
     * where left out, or where the journey ends there. */
    goes?: { name: string; within?: string; /** The star it goes to first, where the destination is a world. */ star?: string; size_m?: number | null } | null;
    /** Leave the journey; `finished` when it closes itself at its end (a card that rides then rides, TL3). */
    onclose: (finished?: boolean) => void;
  } = $props();

  /** The system's place in the galaxy, once the galaxy level has read it; null where it has none, and the zoom then stops
   * at the whole galaxy. */
  let place = $state.raw<WayPlace | null | undefined>(undefined);
  const closeIn = $derived(!!place);
  /** The levels this player can draw today (the galaxy and its stars only with a system to close in on). */
  const UPPER: readonly LadderRung[] = $derived(!system ? ["web", "cluster"] : place === null ? ["web", "cluster", "galaxy"] : ["web", "cluster", "galaxy", "stars"]);
  const ROOM: readonly LadderRung[] = $derived(room && system ? roomRungsFor(to, room.rungs) : []);
  const DRAWS: readonly LadderRung[] = $derived([...UPPER, ...ROOM]);
  const roomEntry = (i: number) => !!plan && ROOM.includes(plan.path[i]!.rung);
  const lowest = $derived(DRAWS[DRAWS.length - 1]!);
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  // The player starts where the way in says, if it draws that level; else at the web.
  const from = $derived(approach.from && typeof approach.from === "string" && approach.from !== "here" && DRAWS.includes(approach.from) ? approach.from : "web");
  /** The widest picture the room's first screen can show (its port says, once prepared at the start). */
  let roomWidest = $state<number | null>(null);
  /** Until the room's screen says, the widest a System 3D in True at Real scale shows of a planetary system (measured
   * on Sol, 18 Dec 2026: it holds still above about 600 AU across). */
  const ROOM_WIDEST_M = 1e3 * constant("au");
  /** Where the stars hand over to the system's own screen: as wide as that can show, and wide enough to zoom on from there
   * to where the journey ends. */
  const edge_m = $derived(Math.max(roomWidest ?? ROOM_WIDEST_M, ROOM.length === 1 && ends?.width_m ? 2 * ends.width_m : 0));
  /** How close the stars are flown to first. A system drawn at a readable scale shows all of itself at a width far under its
   * real one: the real widths between are crossed in the one fade (GZB1), not zoomed through with the system standing still. */
  const starsEnd_m = $derived(Math.max(edge_m, 2 * RUNG_INFO.system.stop_m));
  const systemStop_m = $derived(Math.min(RUNG_INFO.system.stop_m, edge_m / 2));
  const end = $derived(ends && { ...ends, width_m: ends.width_m ?? systemStop_m });
  /** The last view's side, where it is drawn in the system's own axes: the turn to it is then spread over the whole way down
   * from the stars, and not swung through at the last moment (27 Dec 2026). */
  const ending = $derived(ends?.in_system && ends.eye_dir ? { good: ends.eye_dir, ...(ends.up ? { up: ends.up } : {}) } : null);
  // What each view can draw truthfully (GZB1): the galaxy no closer than half its stop where the system has no place in it,
  // the room's first screen no wider than its camera reaches. Among the stars there is no gap: they are drawn from the whole
  // galaxy down to the room's widest, and the turn from the galaxy's axes to the system's own is spread over the way.
  const down = $derived.by((): Partial<Record<LadderRung, RungAim>> | undefined => {
    if (!ROOM.length || !system) return undefined;
    const world = ending && ROOM[1] === "world" ? { world: ending } : {};
    // No place among the stars: it fades in from the galaxy, seen from the same side, and turns below.
    if (place === null) return { galaxy: { floor_m: RUNG_INFO.galaxy.stop_m / 2 }, [ROOM[0]!]: { widest_m: edge_m, ...(ending ? { arrive: DEFAULT_GOOD, ...ending } : {}) }, ...world };
    const own = ROOM[0] === "system" ? { width_m: systemStop_m, ...(place ? { slant: place.to_galaxy as Turn3 } : {}) } : {};
    return { stars: { floor_m: starsEnd_m }, [ROOM[0]!]: { widest_m: edge_m, ...own, ...ending }, ...world };
  });
  /** The way along the web's strands to the galaxy, once the web is read (it is before the journey can leave its start). */
  let route = $state.raw<Vec3[] | null>(null);
  const planned = $derived(journeyPlan({ to: handover && to === "galaxy" ? lowest : DRAWS.includes(to) ? to : lowest, approach: { ...approach, from }, drawn: (r) => DRAWS.includes(r), reduced_motion: reduced, ...(route ? { route } : {}), ...(down ? { down } : {}), ...(ROOM.length && end ? { end } : handover && closeIn ? { end: { width_m: ROOM_WIDEST_M } } : {}) }));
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
  /** The camera goes on into a level that is not read yet: the one above is drawn there until it is (Alex, 31 Dec 2026: no
   * picture waits for the kernel). It holds only where there is nothing to draw or nowhere yet to go: before the web's first
   * strands, before the system's place among the stars is known, and before the chart room's own screens. */
  const goesThrough = $derived(plan?.path.map((e, i) => (i === 0 ? e.rung === "web" && webDrawn : e.rung === "stars" ? place !== undefined : !roomEntry(i))) ?? []);
  const how = $derived({ early: early && !film, film, through: goesThrough });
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
    comeUp(Math.min(0.1, dt));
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
    // A hair in: at the very start of its fade only the level above is drawn.
    const f = journeyAt(plan!, i === 0 ? 0 : e.t_in + 1e-6, swingNow);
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
    if (!room || !frame || !plan || dipping) return;
    // It stands where it will first be seen from a while before it is: a screen shown on its last camera jumps.
    const c = roomShows ? roomCam(frame, roomEntry) : roomFirst > 0 && proper(roomFirst) && frame.entry === roomFirst - 1 && frame.width_m < 10 * starsEnd_m ? camAt(roomFirst) : null;
    if (c && roomScreen === room.screenOf(c.rung)) untrack(() => room!.set(c, aloneFrom(plan!, c.entry)));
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
  /** How far each level has come up since it was read, 0 to 1: at once where it was not in the picture, else over a moment. */
  let risen = $state.raw<number[]>([]);
  const COMES_UP_S = 0.6;
  const upOf = (i: number) => risen[i] ?? 0;
  function comeUp(dt: number) {
    if (!plan) return;
    const next = plan.path.map((_, i) => (levelShows(ready[i], how, null, false) === "hold" ? 0 : shown(i) || (i === discAt && shown(starsAt)) ? Math.min(1, upOf(i) + dt / COMES_UP_S) : 1));
    if (next.some((x, i) => x !== risen[i])) risen = next;
  }
  // The web past the galaxies nearby's reach stays behind them (so the level below is as filled in as the one above):
  // from the seam on, the web is drawn at the bottom with full light beyond that reach, and only the light within it
  // fades as the catalogue's galaxies fade in over it. Same cross-fade, the other way up (fudge GZ-F1).
  const NEARBY_MPC = NEARBY_REACHES.find((r) => r.id === "neighbourhood")!.mpc;
  const clusterAt = $derived(plan ? plan.path.findIndex((p) => p.rung === "cluster") : -1);
  // Our galaxy is drawn as itself from far off, while the galaxies nearby are still all round it: a point of light there,
  // grown by the zoom alone, so the galaxy the journey ends on is seen to be one of the web's. From its own seam on it is
  // whole, and only its neighbours go.
  const galaxyAt = $derived(plan ? plan.path.findIndex((p) => p.rung === "galaxy") : -1);
  const arrives = $derived(clusterAt >= 0 && galaxyAt === clusterAt + 1 && shown(clusterAt) ? arrival(camOf(clusterAt)!.width_m) * upOf(galaxyAt) : 0);
  // The galaxy and its stars are one picture, on the first of the two levels passed: whichever is in front carries it.
  const starsAt = $derived(plan ? plan.path.findIndex((p) => p.rung === "stars") : -1);
  const discAt = $derived(galaxyAt >= 0 ? galaxyAt : starsAt);
  /** It goes on behind our galaxy too, until the picture is in among its stars. */
  const webBehind = $derived(clusterAt > 0 && plan?.path[clusterAt - 1]?.rung === "web" && !!frame && !roomShows && (shown(clusterAt) || (shown(discAt) || shown(starsAt)) && webSinks(frame.width_m) > 0));
  const isDisc = (i: number) => i >= 0 && (i === galaxyAt || i === starsAt);
  /** The disc's answers: each level its own, or both together where the journey starts among the stars. */
  const discSaid: { picture?: { ok: boolean; note: string }; stars?: { ok: boolean; note: string } } = {};
  function discReady(which: "picture" | "stars", r: { ok: boolean; note: string }) {
    discSaid[which] = r;
    if (galaxyAt >= 0) return readyOf(which === "picture" ? galaxyAt : starsAt)(r);
    const [a, b] = [discSaid.picture, discSaid.stars];
    if (a && b) readyOf(starsAt)({ ok: a.ok && b.ok, note: [a.note, b.note].filter(Boolean).join("; ") });
  }
  const inTurn = (i: number) => shown(i) || (i === discAt && shown(starsAt)) || (webBehind && i === clusterAt - 1) || (arrives > 0 && i === galaxyAt);
  // The levels are light on black, so a seam is a sum of light (GZB1): each layer is added to the ones below it
  // (`plus-lighter`), the incoming one weighted by how far the seam has gone and the outgoing one by what is left, so
  // the picture's light never dips or doubles and no layer's black ground hides another. The web behind the galaxies
  // nearby stays when they go, behind our galaxy, and goes as the picture closes in among the stars (`webSinks`).
  const one = (i: number) => {
    const c = camOf(i);
    if (!c) return 0;
    const v = frame?.views ?? [];
    return v.length === 2 && v[0]!.entry === i ? 1 - v[1]!.opacity : c.opacity;
  };
  const own = (i: number) => (i === discAt && starsAt !== galaxyAt && starsAt > 0 && galaxyAt >= 0 ? Math.min(1, one(galaxyAt) + one(starsAt)) : one(i));
  /** The star and its world taking turns over the last fade, where the room can only show the world up close. */
  const turns = $derived.by(() => {
    const seam = roomShows && frame ? plan?.seams.find((x) => x.to_entry === roomFirst) : undefined;
    return seam ? turnsAt((frame!.t - seam.fade[0]) / (seam.fade[1] - seam.fade[0]), far_m, aloneFrom(plan!, roomFirst)) : null;
  });
  const turnLight = (i: number) => {
    if (webBehind && i === clusterAt - 1) return Math.min(1, (camOf(clusterAt)?.opacity ?? 0) + (discAt >= 0 ? own(discAt) : 0)) * webSinks(frame!.width_m);
    if (webBehind && i === clusterAt) return (1 - (camOf(clusterAt - 1)?.opacity ?? 0)) * (camOf(clusterAt)?.opacity ?? 0);
    if (i === discAt && turns) return 1 - turns.world;
    return own(i);
  };
  /** Local stars has no layer of its own beside the galaxy's. */
  const hosted = (i: number) => i === starsAt && i !== discAt;
  /** Each level's light in the picture: its turn on the way, with what a level not read yet is short of left to the one above. */
  const lights = $derived.by(() => {
    const mine = plan?.path.map((_, i) => i).filter((i) => !roomEntry(i) && !hosted(i)) ?? [];
    const got = lateLight(mine.map((i) => (inTurn(i) ? turnLight(i) : 0)), mine.map(upOf));
    const out: number[] = [];
    for (const [k, i] of mine.entries()) out[i] = Math.min(1, i === galaxyAt ? Math.max(got[k]!, arrives) : got[k]!);
    return out;
  });
  const layerOpacity = (i: number) => lights[i] ?? 0;
  const layerShown = (i: number) => layerOpacity(i) > 0 || (inTurn(i) && upOf(i) > 0);
  // A level part gone over the chart room: the room's names wait, or they would lie bunched up over the galaxy.
  const through = $derived(roomShows && !!plan?.path.some((_, i) => !roomEntry(i) && !hosted(i) && layerShown(i) && layerOpacity(i) > 0));
  // Our galaxy is the galaxy level's to draw as far as that level is on screen (handed over by address).
  const homeHanded = $derived(galaxyAt >= 0 && (shown(galaxyAt) || shown(starsAt)) ? upOf(galaxyAt) : arrives);
  /** The camera of a level drawn past its own turn: the one in front's. */
  const past = (i: number): JourneyCamera | null => {
    const front = frame?.views.filter((v) => !roomEntry(v.entry)).at(-1);
    return !camOf(i) && front && layerOpacity(i) > 0 ? { ...front, entry: i, rung: plan!.path[i]!.rung } : null;
  };
  const layerZ = (i: number) => (webBehind && i === clusterAt - 1 ? 0 : Math.max(layerOrder(i), i === discAt ? layerOrder(starsAt) : -1) + 1);
  /** The camera our galaxy is seen by: its own level's, or before that the galaxies nearby's, which it is among. */
  /** The star slides off to its own side as the camera goes over to its world, while its picture still shows. */
  const aside = (c: JourneyCamera): JourneyCamera => {
    const at = roomShows && apart ? roomCam(frame!, roomEntry) : null;
    const [x, y] = at ? turns ? starSlides(at, [...apart!], aloneFrom(plan!, roomFirst), turns.slide) : starAside(at, [...apart!], frame!.width_m) : [0, 0];
    return x || y ? { ...c, pan: [(c.pan?.[0] ?? 0) + x, (c.pan?.[1] ?? 0) + y] } : c;
  };
  const galaxyCam = (i: number): JourneyCamera | null => (camOf(i) ? (i === starsAt ? aside(camFor(i)!) : camFor(i)) : camOf(starsAt) ? aside(camFor(starsAt)!) : arrives > 0 ? { ...camOf(clusterAt)!, entry: i, rung: "galaxy" } : camFor(i));
  const restsNow = $derived(!playing || !!frame?.done || (!!frame?.stop && released <= (plan?.stops.filter((s) => s.hold_s === null).indexOf(frame.stop!) ?? -1)));
  const picture = (i: number): "proper" | "coarse" | "hold" => {
    const p = levelShows(ready[i], how, showed[i] ?? null, restsNow);
    showed[i] = p === "hold" ? (showed[i] ?? null) : p;
    return p;
  };
  /** The web is seen by the matter that shaped it, its strands, as its own screen opens (Alex, 30 Dec 2026: "I never see the
   * galactic filaments"), or by its light, chosen at its stop. The journey travels on by whichever is shown. */
  let webLens = $state<"light" | "matter">("matter");
  let matterIs = $state<"reading" | "ready" | "none">("reading");
  /** The web's first picture is on the screen. Until it is, nothing points at the empty space, and words say what is coming. */
  let webDrawn = $state(false);
  const drawingWeb = $derived(frame?.rung === "web" && !webDrawn && !failed);
  const atStop = $derived(!!frame?.stop && released <= (plan?.stops.filter((s) => s.hold_s === null).indexOf(frame.stop!) ?? -1));
  const done = $derived(!!frame?.done);
  // Pictures made ahead for other screens wait while it rides, its stops too: the system behind stirs its giants' faces, long
  // pieces of the graphics card's time. Let go where a level is still to come, which may need them.
  const riding = $derived(t > 0 && !done && waiting === null && !dipping);
  $effect(() => (riding ? holdBackground() : undefined));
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
  /** What the mark names on the way in, the widest first: our galaxy, then the system's star, then the world. */
  const goals = $derived.by((): MarkGoal[] => {
    if (toGalaxy || !plan) return [{ name: galaxy, within: "", size_m: GALAXY_M, until_m: 0 }];
    const last = { name: goes!.name, within: [goes!.within, galaxy].filter(Boolean).join(", "), size_m: goes!.size_m || (handover ? 0 : widthAt(plan, plan.total_s) / 2), until_m: 0 };
    const leaves = plan.seams.find((x) => x.from_entry === galaxyAt)?.width_m;
    const worldly = !handover && plan.path.some((e) => rungRank(e.rung) > rungRank("system"));
    return [
      ...(galaxyAt >= 0 && leaves ? [{ name: galaxy, within: "", size_m: GALAXY_M, until_m: leaves }] : []),
      // (One that starts inside the system names only where it is going.)
      ...(goes!.star && worldly && discAt >= 0 ? [{ name: goes!.star, within: galaxy, size_m: 0, until_m: far_m > 0 ? far_m * Math.sqrt(OVER_TO_WORLD[0] * OVER_TO_WORLD[1]) : Math.max(systemStop_m, RUNG_INFO.system.stop_m) }] : []),
      last,
    ];
  });
  /** What the start's caption says Zoom in will do. */
  const goesWords = $derived.by(() => {
    if (!plan) return "";
    const last = plan.path.at(-1)!.rung;
    const ours = galaxy === "Our galaxy" ? "our galaxy" : galaxy;
    if (plan.travel && last === "galaxy" && !handover) return `fly along the strands to ${ours}`;
    return `${plan.travel ? `fly along the strands to ${ours}, then ` : ""}travel down to ${handover ? "the place" : RUNG_WORDS[last].toLowerCase()}`;
  });
  /** Where the world gone to lies from its star, m (the room says, once drawn): the camera goes over from the one to the
   * other on the way down, and the name with it. */
  let apart = $state.raw<readonly [number, number, number] | null>(null);
  const far_m = $derived(apart ? Math.hypot(...apart) : 0);
  let roomEl = $state<HTMLDivElement | null>(null);
  let roomBox = $state.raw<ReturnType<NonNullable<JourneyRoom["box"]>>>(null);
  $effect(() => {
    void [roomScreen, box, boxH, clock, ready];
    roomBox = roomFirst >= 0 && proper(roomFirst) ? (room?.box?.() ?? null) : null;
    apart = (roomFirst >= 0 && proper(roomFirst) ? room?.apart?.() : null) ?? untrack(() => apart);
  });
  /**
   * Where the picture is on the page: its middle, and how many pixels the journey's width covers. The square for the levels
   * above; the room's own screen for the ones below; and among the stars it goes over from the one to the other, so the
   * stars there and the same ones behind the system lie on the very same pixels where the two meet.
   */
  const laid = $derived.by(() => {
    const el = roomEl?.getBoundingClientRect();
    const sq = { x: box / 2, y: boxH / 2, px: side };
    if (!frame || !roomBox || !el) return sq;
    const u = closeIn && starsAt >= 0 ? eased(Math.log10(RUNG_INFO.stars.stop_m / frame.width_m) / Math.log10(RUNG_INFO.stars.stop_m / (starsEnd_m * 3))) : frame.views.reduce((a, c, k, v) => a + (roomEntry(c.entry) ? (v.length === 2 && k === 0 ? 1 - v[1]!.opacity : c.opacity) : 0), 0);
    const mix = (a: number, b: number) => a + (b - a) * u;
    return { x: mix(sq.x, roomBox.at[0] - el.left), y: mix(sq.y, roomBox.at[1] - el.top), px: mix(sq.px, roomBox.h) };
  });
  const eased = (x: number) => {
    const c = Math.max(0, Math.min(1, x));
    return c * c * (3 - 2 * c);
  };
  /** The galaxy's picture fills the page's whole room, seen through the square until the camera is in among its stars. */
  const WIDENS_M = [15e3 * constant("pc"), 1e3 * constant("pc")] as const;
  /** With no stars to fly on among, by the galaxy's own floor: it never fades over the room as a hard square. */
  const WIDENS_WHOLE_M = [RUNG_INFO.galaxy.stop_m, RUNG_INFO.galaxy.stop_m / 2] as const;
  const open = $derived.by(() => {
    if (!frame) return 0;
    const [from, to] = starsAt < 0 ? WIDENS_WHOLE_M : WIDENS_M;
    return eased(Math.log10(from / frame.width_m) / Math.log10(from / to));
  });
  const shutter = $derived(`inset(${((boxH - side) / 2) * (1 - open)}px ${((box - side) / 2) * (1 - open)}px)`);
  /** The field of view that lays the journey's width over `laid.px` of the room's height. */
  const discFov = $derived(((2 * Math.atan((Math.tan((FOV_DEG * Math.PI) / 360) * Math.max(1, boxH)) / Math.max(1, laid.px))) * 180) / Math.PI);
  const RAD = Math.PI / 180;
  /** The field of view every level's eye stands off by: the journey's width fills this. */
  const EYE_FOV = FOV_DEG * RAD;
  /** Where the line of sight meets the room, shares of its width and height. */
  const middleX = $derived(laid.x / Math.max(1, box));
  const middleY = $derived(laid.y / Math.max(1, boxH));
  const middle = $derived<[number, number]>([middleX, middleY]);

  // The one picture (UR4; design section 0: "One time axis. One space axis. All driving one render engine"): every level
  // above the chart room's own screens hands its light to it, so one renderer, one governor and one finish draw them all.
  let pictureEl = $state<HTMLDivElement | null>(null);
  let whole = $state.raw<SharedPicture | null>(null);
  $effect(() => {
    if (!pictureEl) return;
    const p = createSharedPicture({ host: pictureEl, quality: { recipe: GALAXY_TRUE, source: "render.journey" }, centre: () => middle });
    whole = p;
    return () => ((whole = null), p.dispose());
  });
  /** A level's place in it: its share of the light, and which lies over which. Over the chart room the whole picture fades. */
  const seat = (i: number): SharedSeat => ({ picture: whole!, share: () => ({ light: !layerShown(i) ? 0 : i === discAt && roomShows ? 1 : layerOpacity(i), order: layerZ(i) }) });
  $effect(() => {
    void [frame, middle, plan?.path.map((_, i) => layerShown(i) && layerOpacity(i))];
    whole?.invalidate();
  });
  /** How many times longer the galaxies are exposed while they are points of light: one exposure for ours and the rest. */
  const longer = $derived(frame ? farLonger(frame.width_m / (1e6 * constant("pc")) / Math.max(1, laid.px)) : 1);
  /** Where the web has the galaxies round home, by address. Each is still there while the two levels cross, and has come to
   * its place in the sky's catalogue by a third of that width. */
  let webPlaces = $state.raw<ReadonlyMap<string, Vec3> | null>(null);
  const fromWeb = $derived.by(() => {
    const seam = plan?.seams.find((x) => x.to_entry === clusterAt);
    if (!plan || !frame || !seam || plan.path[clusterAt - 1]?.rung !== "web") return 0;
    const from = widthAt(plan, seam.fade[1]);
    return 1 - eased(Math.log(from / frame.width_m) / Math.log(3));
  });
  /** What the last picture among the stars said of its light. */
  let way = $state.raw<WayFrame | null>(null);
  /** The star flown to fills its circle by its glare long before by its size: from so many pixels of light, and to. */
  const GLARE = [150, 600] as const;
  const glare = $derived(way && layerShown(discAt) ? 1 - eased(Math.log(way.target / GLARE[0]) / Math.log(GLARE[1] / GLARE[0])) : 1);
  /** Why the picture's exposure is what it is, among the gas and the stars: the camera's own meter says which (GZ7). */
  const lightLine = $derived.by(() => {
    if (!way || !frame || !layerShown(discAt) || (galaxyAt > 0 && layerShown(galaxyAt - 1)) || roomShows) return null;
    if (way.starlight <= 0.5) return "Telescope view: a long exposure, to show the faint gas and dust";
    return `${goes?.star === "Sun" ? "The Sun" : goes?.star || "The star"} is bright now: a shorter exposure, so the gas and dust fade`;
  });
  const markAt = $derived.by(() => {
    // On the system's own screen its names take over: the sun's is one of them, and the mark's words would lie on a planet's.
    if (!frame || !marked || dipping || drawingWeb || (roomShows && !through && !!goes && goes.within === undefined)) return null;
    const { x: midX, y: midY, px } = laid;
    const v = frame.views;
    // On the flight along the strands the galaxy is ahead, not in the middle: where it is, or the edge it lies beyond.
    const go = v.length === 1 ? webGoalAt(turned(v[0]!)!, EYE_FOV) : null;
    const on = markGoalAt(goals, frame.width_m, px);
    if (!on) return null;
    // A world gone to is marked where it is, beside its star until the camera has gone over.
    const worldly = goes?.within !== undefined && on.goal === goals.at(-1);
    const seen = worldly && apart && !turns ? roomCam(frame, roomEntry) : null;
    const [wx, wy] = seen ? worldAside(seen, [...apart!], frame.width_m) : [0, 0];
    const at = go?.at ?? [frame.at[0] + wx, frame.at[1] + wy];
    const x = midX + at[0] * px;
    // The star's name goes as the camera leaves it.
    const over = far_m > 0 && roomShows ? (turns?.slide ?? overToWorld(frame.width_m, far_m)) : 0;
    const there = worldly ? (turns?.world ?? 1) : 1 - Math.min(1, 8 * over);
    // The circle has gone once the star's glare filled it, and does not come back on the system's own screen.
    const filled = way && roomShows && !worldly ? 0 : glare;
    return { x, y: midY - at[1] * px, name: on.goal.name, within: go && go.to_go_mpc > 1 ? `${say(go.to_go_mpc * 1e6 * constant("pc"), "length", { class: "galaxy" }, { depth: "curious", sig: 2 }).text} to go` : on.goal.within, ring: on.ring * filled * there, label: on.label * there, flip: x > box * 0.62 };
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
  /** The level in the picture that is still being read: said in words, so what is missing never looks like empty space. */
  const late = $derived(plan && t > 0 ? (waiting ?? plan.path.findIndex((_, i) => shown(i) && ready[i] !== true && ready[i] !== false && !onArrival(i))) : -1);
  const reading = $derived(opened.find((i) => ready[i] !== true && ready[i] !== false));
  const waitLine = $derived(plan && !allReady ? (void clock, journeyWaitLine(plan, ready, times, reading !== undefined ? performance.now() - (began[reading] ?? performance.now()) : 0)) : null);
  const gettingReady = $derived(!allReady && atStop && t === 0 && !done);
  // The web's camera turned by the start's slow turn.
  const turned = (c: JourneyCamera | null): JourneyCamera | null => (c && turn !== 0 ? { ...c, eye_dir: turnedAboutUp(c.eye_dir, turn), ...(c.slice ? { slice: turnedAboutUp(c.slice, turn) } : {}) } : c);
</script>

<svelte:window onkeydown={key} />

<section class="journey" class:leaving class:roomy={roomShows} class:through={through} class:marks={marked} style:--handover-ms="{HANDOVER_MS}ms" style:--dip-s="{ROOM_DIP_S}s" data-journey-room={roomScreen ?? undefined} aria-label="Grand Zoom, from the cosmic web down" data-journey-player data-journey-handover={leaving ? "" : undefined} data-journey-t={sayNumber(t, 3, { decimals: 2 })} data-journey-turn={sayNumber(turn, 4, { decimals: 3 })} data-journey-rung={frame?.rung ?? ""} data-journey-waiting={waiting ?? ""} data-journey-opened={opened.join(" ")} data-journey-film={film ? "" : undefined} data-journey-early={how.early ? "" : undefined} data-journey-done={done ? "" : undefined}>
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
      <button type="button" class="quiet" class:on={marked} aria-pressed={marked} onclick={(e) => (setMarked(!marked), giveBack(e))} title="HUD: a circle on the destination until it starts to fill it, then a pointer, with its name, and pointers to other things passed, and the names of the galaxies passed on the way that have been given one" data-journey-mark-toggle>Mark destination</button>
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
      <!-- The one picture every level here draws into: the whole room's, seen through the square until the camera is in among
           the stars. Over the chart room's own screen it is added to it as light (GZ-F1b). -->
      <div class="picture" class:over={roomShows} bind:this={pictureEl} style:background={roomShows ? "none" : SPACE_CSS} style:opacity={roomShows ? layerOpacity(discAt) : 1} style:clip-path={shutter} data-journey-picture></div>
      {#if whole}
        {#each plan.path as e, i (i)}
          {#if !roomEntry(i) && !isDisc(i)}
          {@const pic = layerShown(i) ? picture(i) : null}
          <!-- What a level writes over the picture; its light is in it. -->
          <div class="layer" class:hidden={!layerShown(i)} style:opacity={layerOpacity(i)} style:z-index={layerZ(i)} style:clip-path={shutter} data-journey-layer={e.rung} data-ready={proper(i) ? "" : undefined} data-picture={pic ?? undefined}>
            {#if !mayRead(i)}
              <!-- Not read yet: its turn in the warm-up comes after the levels needed before it. -->
            {:else if e.rung === "web"}
              <JourneyWeb {session} shared={seat(i)} eye_fov={EYE_FOV} fov={discFov * RAD} cam={turned(webBehind ? (camOf(i + 1) ?? past(i) ?? camFor(i)) : (past(i) ?? camFor(i)))} matter={webLens === "matter"} onmatter={(is) => (matterIs = is)} ondrawn={() => (webDrawn = true)} onready={readyOf(i)} onplaces={(at) => (webPlaces = at)} fly={!reduced && i === 0} onway={(r) => t === 0 && (route = r)} inner={webBehind ? { radius_mpc: NEARBY_MPC, alpha: Math.max(camOf(i)?.opacity ?? 0, 1 - upOf(clusterAt)) } : null} />
            {:else if e.rung === "cluster"}
              <JourneyNearby {session} exposure={longer} shared={seat(i)} eye_fov={EYE_FOV} fov={discFov * RAD} centre={middle} cam={past(i) ?? camFor(i) ?? { entry: i, rung: e.rung, width_m: e.stop_m, eye_dir: [0.85, 0, 0.52], up: [0, 0, 1], opacity: 1 }} handed={homeHanded} {webPlaces} {fromWeb} picture={pic === "coarse" ? "coarse" : "proper"} names={marked} given={galaxyNames} oncoarse={coarseOf(i)} onread={(ok) => readyOf(i)({ ok, note: ok ? "" : "the galaxies nearby could not be read" })} />
            {/if}
          </div>
          {/if}
        {/each}
      {/if}
      <div class="square" style:width="{side}px" style:height="{side}px">
        {#if drawingWeb}<p class="drawing" role="status" data-journey-drawing>Drawing the strands of the cosmic web here…</p>{/if}
        {#if frame?.stop && atStop}
          <div class="caption" data-journey-caption>
            <b>{RUNG_WORDS[frame.rung]}</b>
            <span>{t === 0 ? (gettingReady ? (film ? "Filming starts once every level is ready." : "The way down is getting ready, and the journey goes smoothly once it is. Press Space to go now on whatever is ready.") : `Press Zoom in, or Space, to ${goesWords}.`) : "Press Go on to travel on."}</span>
            {#if frame.rung === "web" && webDrawn && (route || (webLens === "matter" && matterIs !== "none"))}<span data-journey-strands>The strands are dark matter, in blue, and its gas, in red. Galaxies form along them.</span>{/if}
            {#if frame.rung === "web" && !gettingReady && !route && session.webStrands && matterIs !== "none"}
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions --><span class="lens" data-journey-web-lens={webLens === "matter" ? matterIs : "light"} onclick={giveBack}><Segmented label="Lens" slide options={[{ value: "light", label: "Light", hint: "The web by the light of its galaxies" }, { value: "matter", label: "Dark matter", hint: "The dark matter that pulled the web together, in blue, and its gas in red to white by how hot it is" }]} value={webLens} onchange={(v) => (webLens = v as typeof webLens)} /></span>
            {/if}
            {#if waitLine && t === 0}<span class="wait" data-journey-wait>{waitLine}</span>{/if}
          </div>
        {/if}
        {#if late >= 0}<p class="reading" role="status" data-journey-reading>{readingWords(late)}{waitLine ? ` ${waitLine}` : ""}</p>{/if}
        {#if width && (frame?.width_line || atStop || done)}
          <p class="width" data-journey-width={width.exp}>{#if lightLine}<span data-journey-light={way!.starlight > 0.5 ? "stars" : "gas"}>{lightLine}</span>{/if}{width.words} · {width.power}</p>
        {/if}
      </div>
    {/if}
    {#if plan && whole && discAt >= 0}
      <!-- The galaxy and its stars. -->
      {@const e = plan.path[discAt]!}
      {@const pic = layerShown(discAt) ? picture(discAt) : null}
      <div class="layer" class:hidden={!layerShown(discAt)} style:opacity={layerOpacity(discAt)} style:z-index={layerZ(discAt)} style:clip-path={shutter} data-journey-layer={shown(starsAt) && !shown(galaxyAt) ? "stars" : e.rung} data-ready={proper(discAt) ? "" : undefined} data-picture={pic ?? undefined}>
        {#if mayRead(discAt)}
          <JourneyGalaxy {session} {system} shared={seat(discAt)} exposure={longer} fov_deg={discFov} centre={middle} toward={mayRead(starsAt) ? (w) => towardAt(plan, w, swingNow) : null} onplace={(at) => (place = at)} onstars={(r) => discReady("stars", r)} onway={(f) => (way = f)} {named} {changes} names={marked && shown(starsAt) && !roomShows} cam={galaxyCam(discAt) ?? { entry: discAt, rung: e.rung, width_m: e.stop_m, eye_dir: [0.85, 0, 0.52], up: [0, 0, 1], opacity: 1 }} onready={(r) => discReady("picture", r)} />
        {/if}
      </div>
    {/if}
    {#if markAt}<JourneyMark {...markAt} />{/if}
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
    z-index: 9;
    overflow: hidden;
  }
  .picture {
    position: absolute;
    inset: 0;
  }
  .picture.over {
    mix-blend-mode: plus-lighter;
  }
  .layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    /* What a view writes in over space: the same light grey as the ring's own label. */
    --sse-on-space: #e8e8e8;
  }
  /* The marks on: the other worlds in the picture keep their names too (Alex, 26 Dec 2026), as a view's HUD shows them. */
  :global(body:has(.journey.roomy.marks:not(.through)) [data-body] .name.hover:not(.crowded)) {
    visibility: visible;
  }
  :global(body:has(.journey.through) [data-body] .name) {
    visibility: hidden;
  }
  .layer.hidden {
    visibility: hidden;
  }
  .drawing {
    position: absolute;
    inset: 0;
    margin: 0;
    display: grid;
    place-items: center;
    color: #e8e8e8;
    font-size: 15px;
    z-index: 9;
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
  .width span {
    display: block;
    width: fit-content;
    margin: 0 0 4px -8px;
    padding: 3px 8px;
    border-radius: 3px;
    background: rgb(0 0 0 / 0.55);
    font-size: 15px;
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
</style>
