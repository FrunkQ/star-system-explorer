<!--
  The system in 3D and True, with everything it is drawn from: the worlds' faces and their finer ground, their air and
  clouds, the star, the sky behind, the small worlds, and the ships at the date shown. Both the game master's chart
  (SystemChart.svelte) and a player's screen (system-3d PlayerSystem3D.svelte) mount this one piece, so what one draws
  the other can. It asks its context's session for what it draws, and the session answers for its own seat.
-->
<script lang="ts" module>
  import { composeFaces, TILE_SAMPLES, type FieldReadJson, type LiveStar } from "../../../renderer/src/index.ts";
  // Every world's True look, read once for the page and shared with the body card's globe (body/src/true-store.ts).
  import { trueSurfaces, trueEruptions, readEruptions, trueSaid, trueAirs, laidTiles, layFiner, readRoughWorld, readTrueWorld, roughAir, trueRough, onStirred, onTrue, noteClockRunning, type TrueAir, faceStale } from "../../body/src/true-store.ts";
  /** read_field's Solar System fixture, read once for the page (Mag, V10e). */
  let solFields: Promise<FieldReadJson[]> | null = null;
</script>

<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { seenSecond, weatherDay, BLACK_HOLE, LIGHT_ASKED, reachStart, pressFrames, sayNumber, primaryOf, viewOptions, lightConditions, wholeBodyLevels, type BodyLightRead, type ViewBand, DEFAULT_VIEW, readShapes, skyStore, SKY_LIFT_SAYS, SKY_FILLS_SAYS, SKY_STEPS, type KeptSky, type SmallShape, type Json, type SceneSubject, type SystemScene, type ViewContext, type ViewPort, isCloudBody } from "../../../ui-contract/src/index.ts";
  import { SYSTEM_CHART_CONTROLS } from "./controls.ts";
  import SkyCard from "./SkyCard.svelte";
  import { CraftModels } from "./crafts-here.ts";
  import { CraftMoods, facesHere, spaceReadings, type MoodReader } from "../../../ui-contract/src/index.ts";
  import { wayPlace, type LevelPicture, type WayPlace } from "../../../renderer/src/index.ts";
  import { poseOf, type FacePose, type PoseData } from "../../../renderer/src/index.ts";
  import { readHullTables, type HullTables, type SpaceModel } from "../../../renderer/src/index.ts";
  import { NO_FORMS, type FormHere } from "../../system-3d/src/forms.ts";
  import { System3D, type FlatPlan, bandsFromScene, fromSmallSample, fromSystemScene, cometsToAsk, readComet, readRings, readSmallSample, type CometKept, type CometReader, type RingReader, type SmallReader, type SmallSample } from "../../system-3d/src/index.ts";
  import { decksAreFor, readCloudDecks, type CloudDecks, type KernelRing, type PairFlowRead, jetLights } from "../../../renderer/src/index.ts";
  import { readShipsFile, exposureScale, type CameraMetered } from "../../../ui-contract/src/index.ts";
  import { seenFromPresent, sincePresent, clockAt, pictureFrame, pictureNow, constant as sheetConstant, groundPlace, mayScout } from "../../../ui-contract/src/index.ts";
  import { loadSystemAurorae, type AuroraPlan, type AuroraSystemReader, readUmbras, type UmbraReader, carriedStar, keepStar, keptStar, readLiveStar, readStarAges, NO_LIGHT, STAR_SETTLE_MS, starGiven, starKey, starsBehind, galaxiesBehind, adaptingWeights, skyDome, starCss, type FaceReader, type EruptionFacts, type StarReader, type TrueTexture, type GroundView } from "../../../renderer/src/index.ts";
  import { nearStack, type StackReport, wantFiner, onFinerDropped, keepSystem, noteInput, setGroundHost, mayReadAhead, readingInView, readLevel, finerNotWanted, WARM_LEVEL } from "../../body/src/finer-tiles.ts";
  import { drawnSize, groundWants } from "../../../renderer/src/ground-wants.ts";
  import { quality as qualityNow } from "../../../renderer/src/device.ts";
  import { thenLook, wantThen } from "../../body/src/true-then.ts";
  import { dropFiner } from "../../body/src/finer-tiles.ts";
  import { warmOrder, worldUses } from "../../body/src/warm-worlds.ts";
  import { campaignAt, seasonal, seasonKey, yearOf } from "../../body/src/ground-season.ts";
  import { CompositeStack } from "../../../chart-grammar/src/index.ts";


  let {
    ctx,
    scene,
    shipsHere = null,
    forms = NO_FORMS,
    pencilled,
    zones = false,
    onport,
    course = null,
    pressFrames: framesOnPress,
    cover = null,
    tracks: tracksOn = false,
    names: namesOn = true,
    orbits: orbitsOn = true,
    cameraTools = true,
    faces = null,
    plan = null,
    marks = $bindable({}),
  }: {
    ctx: ViewContext;
    scene: SystemScene;
    /** The ships at the date shown, or none (another frame is open). */
    shipsHere?: ReturnType<NonNullable<ViewContext["ships"]>>;
    /** MG1: the system's megastructures, as the kernel works them out (the GM's chart). */
    forms?: readonly FormHere[];
    /** Bodies drawn in pencil: what the table does not know (the GM's chart). */
    pencilled?: (id: string) => boolean;
    /** Whether zones and belts are drawn. */
    zones?: boolean;
    onport?: (p: ViewPort | null) => void;
    course?: readonly (readonly [number, number, number])[] | null;
    pressFrames?: boolean;
    /** How far the cards over the picture reach in from its sides. */
    cover?: { left: number; top: number; right: number; bottom: number } | null;
    /** The HUD's ticks: ships' tracks, names, orbit lines. */
    tracks?: boolean;
    names?: boolean;
    orbits?: boolean;
    cameraTools?: boolean;
    /** The worlds whose faces this seat may draw (`openFaces`); null: every world (the game master's). */
    faces?: ReadonlySet<string> | null;
    /** The flat chart this is the turned face of (CF1): its scale, its rings and what else it draws. */
    plan?: FlatPlan | null;
    /** What the picture has read so far, as attributes for its host's box (the page's checks read them). */
    marks?: Record<string, string | number | undefined>;
  } = $props();

  /** Whether this seat reads a world's face; asked of none (null), whether it reads any. */
  const reads = (address: string | null) => faces === null || (address === null ? faces.size > 0 : faces.has(address));
  const star = $derived(primaryOf(scene));
  const label = (s: SceneSubject) => s.label;
  const viewed = $derived(viewOptions(SYSTEM_CHART_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW));
  const shownView = $derived(viewed.shown);
  const dims = $derived(shownView.style === "3d" || shownView.style === "true" || shownView.style === "wireframe" ? "3d" : "2d");
  // True (V10a): each world's surface is read from its level-0 tiles (the Body globe's own, about 3 s a world in the
  // kernel), one at a time, the selected world first, and kept for this page. Only on the GM's seat, which reads tiles.
  const looksTrue = $derived(shownView.style === "true");
  // UR8: the campaign's craft in orbit and what each is built as, for True to draw beside its world.
  const craftModels = new CraftModels();
  // What their hulls are dressed from, read once there is one.
  let hullTables = $state.raw<HullTables | null>(null);
  const anyForms = $derived(forms.length > 0);
  $effect(() => {
    if (anyForms && looksTrue && !untrack(() => hullTables)) void readShipsFile().then((o) => (hullTables = readHullTables(o ?? undefined).tables));
  });
  let craftsBuilt = $state.raw<ReadonlyMap<string, SpaceModel | null>>(new Map());
  // The craft looked at: selected, gone to, or what the camera stands by or is being sent to.
  const askedKey = $derived([...new Set([ctx.workspace.selection, ctx.workspace.frameAsk?.id, ctx.workspace.aim?.about, ctx.workspace.camera?.about].filter((x) => !!x))].join(" "));
  const craftsAsked = $derived(askedKey ? askedKey.split(" ") : []);
  const craftsPlaced = $derived(looksTrue ? CraftModels.placed(shipsHere?.now ?? null, shipsHere?.next ?? null, craftsAsked) : []);
  // How each one that wears a face feels (SF1), from its readings through the flow; asked again only when they have stirred.
  const craftMoods = new CraftMoods();
  let craftFaces = $state.raw<ReadonlyMap<string, FacePose>>(new Map());
  /** An expression's numbers as a pose, the same object each time it is asked for. */
  const posesHeld = new Map<string, FacePose>();
  function facePose(d: unknown): FacePose {
    const key = JSON.stringify(d);
    let p = posesHeld.get(key);
    if (!p) posesHeld.set(key, (p = poseOf(d as PoseData)));
    return p;
  }
  $effect(() => {
    void ctx.workspace.revision;
    const faced = craftsPlaced.filter((c) => craftsBuilt.get(c.id)?.face);
    const faces = faced.length ? facesHere(ctx.session.stack().base) : null;
    if (!faces) return void (untrack(() => craftFaces.size) && (craftFaces = new Map()));
    const ships = new Map((shipsHere?.now.ships ?? []).map((s) => [s.construct, s]));
    const told = new Map(faced.flatMap((c) => {
      const r = spaceReadings(ships.get(c.id)!, bodies3d.find((b) => b.id === c.with)?.radius_m ?? 0);
      return r ? [[c.id, r] as const] : [];
    }));
    let on = true;
    void craftMoods.of(ctx.session as unknown as MoodReader, faces, told, ctx.session.stack().hash).then((all) => {
      const poses = new Map([...all].flatMap(([id, f]) => (f ? [[id, facePose(faces.expressions[f])] as const] : [])));
      if (on && ([...poses].some(([id, p]) => craftFaces.get(id) !== p) || poses.size !== craftFaces.size)) craftFaces = poses;
    });
    return () => (on = false);
  });
  // Their places move with the clock; what they are built as is read again only when others are there, the campaign
  // changes, or one of them has finished changing its state.
  const craftsBeside = $derived(CraftModels.besides(craftsPlaced, craftsAsked).join(" "));
  const craftIds = $derived(craftsPlaced.map((c) => c.id).join(" "));
  const crafts = $derived(craftsPlaced.map((c) => ({ ...c, model: craftsBuilt.get(c.id) ?? null, feels: craftFaces.get(c.id) ?? null })));
  const craftsAt_s = $derived(shipsHere && ctx.workspace.time ? shipsHere.now.at_s - sincePresent(ctx.workspace.time.epoch_s) : undefined);
  let craftsDue_s = $state(Infinity);
  const craftsChanged = $derived((shipsHere?.now.at_s ?? -Infinity) >= craftsDue_s);
  $effect(() => {
    void [ctx.workspace.revision, craftsChanged];
    const ids = craftIds;
    const flown = craftsBeside ? craftsBeside.split(" ") : [];
    const now_s = untrack(() => shipsHere?.now.at_s ?? 0);
    let on = true;
    if (ids) void craftModels.of(ctx.session, scene.system, ids.split(" "), now_s, flown).then((all) => on && ((craftsBuilt = all), (craftsDue_s = craftModels.due_s)));
    return () => (on = false);
  });
  // The camera's meter reading from System 3D (camera.ts), for the camera's brightness and the dials.
  let metered3d = $state<CameraMetered | null>(null);
  $effect(() => () => untrack(() => (ctx.workspace.metered = null)));
  /** A world drawn at least this wide (pixels) has its first face read at once; a smaller one waits for a quiet page. */
  const FIRST_FACE_PX = 6;
  /** How long the first-face reader waits for the first frame to say how large each world is drawn. */
  const FIRST_DRAW_WAIT_MS = 1500;
  // True (VP2, Y5b, Y5c): the sky's stars from this system's place, from the one sky store every view shares, drawn
  // behind everything. The brightest few hundred come at once (a fraction of a second); the naked-eye sky follows once
  // the worlds in view have their faces, since they share the kernel and a world's face matters more than its fainter
  // stars. Worlds off screen or too small to see are read later, when the page is quiet, so the sky does not wait for
  // them (2.5 minutes for all 42 of Sol on Alex's PC, 2 Dec).
  // Each step fades up as an eye adapts; a place already kept shows its whole sky at once.
  let keptSky = $state.raw<KeptSky | null>(null);
  // Beside a craft between the stars the picture is on the star map's axes, as its place and its flight are told, not this system's.
  let betweenStars = $state(false);
  let skyOpened = 0;
  let skyNow = $state(0);
  // The sky waits behind the worlds in view: on the GM's seat nothing is asked of the kernel for it until their faces
  // are read (the speed assessment, 2 Dec: a first visit's sky reads take about 33 s on the one kernel thread), then it
  // fills in brightest first. A place already kept shows at once whatever is reading.
  const skyWaits = $derived.by(() => reads(null) && (!reading || reading.inView));
  $effect(() => {
    const sys = scene.system;
    const waits = skyWaits;
    const out = betweenStars;
    if (!looksTrue || ctx.workspace.held || ctx.workspace.rides) return;
    return untrack(() => {
      if (keptSky?.observer !== sys) ((keptSky = null), (skyOpened = pictureNow()));
      const heard = (s: KeptSky) => void (scene.system === sys && (keptSky = s));
      // Beside a craft between the stars there is nothing else to see, or to see it by: the sky goes before the worlds,
      // its brightest stars and then the rest.
      if (out) {
        const stops = [skyStore.read(ctx.session, sys, heard, { upTo: SKY_STEPS[0], soon: true }), skyStore.read(ctx.session, sys, heard, { dome: true, soon: true })];
        return () => stops.forEach((stop) => stop());
      }
      // A fast rough sky first (Alex, 7 Dec: a black sky for up to a minute read as "no stars"): the brightest step,
      // to SKY_STEPS[0], goes ahead of the worlds' pictures and behind what the page itself waits for. Its eight parts
      // are half a second each in Chromium, but the first time also build the stars around here, about 30 s of kernel in
      // all, so in turn with the page's own reads it held them all up; behind the pictures Earth's came first and the
      // sky was black for 92 s (1 Jan 2027). The fainter steps and the dome still wait.
      if (waits) {
        keptSky = skyStore.peek(ctx.session, sys) ?? keptSky;
        return skyStore.read(ctx.session, sys, heard, { upTo: SKY_STEPS[0], first: true });
      }
      return skyStore.read(ctx.session, sys, heard, { dome: true });
    });
  });
  $effect(() => {
    const s = keptSky;
    if (!s) return;
    // The sky's fade-in runs on the picture time (CLK4), so a stepped film steps it too.
    let cancel = () => {};
    const tick = (t: number) => {
      skyNow = t;
      if (!adaptingWeights(s, t, skyOpened).settled) cancel = pictureFrame(tick);
    };
    cancel = pictureFrame(tick);
    return () => cancel();
  });
  // UR6: in the one picture behind the levels the wheel goes on out to the stars round this system, once it is read where
  // among them it stands. Opened by the wheel, it comes up with its sky behind it.
  const onePicture = $derived((ctx.picture as LevelPicture | undefined) ?? null);
  let place = $state.raw<WayPlace | null>(null);
  $effect(() => {
    const sys = scene.system;
    void ctx.workspace.revision;
    // Nothing is asked for behind the start sheet.
    if (!onePicture || ctx.workspace.held || ctx.session.seat.authority !== "gm" || (shownView.style !== "true" && shownView.style !== "wireframe")) return void (place = null);
    const asked = ctx.session.want(`way:place:${sys}`, 1, () => wayPlace(ctx.session, sys));
    void asked.answer.then((p) => scene.system === sys && (place = p ?? null));
    return asked.drop;
  });
  const SKY_WAIT_MS = 12_000;
  const levels = $derived(onePicture && { picture: onePicture, system: scene.system, place, waits: () => ((!!shownView.sky && !keptSky) || !!ctx.workspace.aim) && performance.now() - opened_ms < SKY_WAIT_MS });
  const opened_ms = performance.now();
  const skyFrame = $derived(betweenStars ? null : (keptSky?.frame ?? null));
  const skyBase = $derived(keptSky ? { key: `${keptSky.key}|${keptSky.points.n}${betweenStars ? "|between" : ""}`, ...starsBehind(keptSky, skyFrame), ...(keptSky.galaxies ? { galaxies: galaxiesBehind(keptSky, skyFrame) } : {}) } : null);
  // Y5e: a star or galaxy pressed in the sky, for its card; let go when the system changes.
  let skyHit = $state<{ kind: "star" | "galaxy"; i: number; x: number; y: number } | null>(null);
  $effect(() => void (scene.system, (skyHit = null)));
  // Y5d: the band and the galaxies behind the stars, baked once per kept sky (sky-dome.ts).
  const skyDomeNow = $derived(keptSky ? skyDome(keptSky, skyFrame) : null);
  const skyBehind = $derived.by(() => {
    if (!skyBase || !keptSky) return null;
    const w = adaptingWeights(keptSky, skyNow, skyOpened);
    const dome = skyDomeNow ? { dome: skyDomeNow, dome_weight: w.dome } : {};
    return w.weight ? { ...skyBase, ...dome, weight: w.weight, version: w.version } : { ...skyBase, ...dome };
  });
  /** The sky behind is all there and has stopped fading up: its stars, then its band, galaxies and glowing regions. It
   * comes in behind the worlds over the first minute or so, so a film that starts before then sees it arrive. */
  const skyWhole = $derived(!!keptSky?.done && !!keptSky.nebulae && !!skyDomeNow && adaptingWeights(keptSky, skyNow, skyOpened).settled);
  let surfaces = $state<Map<string, TrueTexture>>(new Map());
  let airs = $state<Map<string, TrueAir>>(new Map());
  /** First faces: `inView` while a world drawn on screen (or the chosen one) is still to read; `ahead` the worlds left for quiet. */
  let reading = $state<{ done: number; of: number; none: number; why: string; inView: boolean; ahead: number } | null>(null);
  /** The world being looked at: the one chosen, or with none chosen the one the wheel has gone on to (UR6), which opens no card. */
  const chosen = $derived.by(() => ctx.workspace.selection ?? groundView?.body ?? null);
  // At a look ahead's date the chosen world wears that date's face (body/src/true-then.ts), over today's.
  let thenSeen = $state(0);
  $effect(() => {
    const [at, sel] = [scene, chosen];
    if (!looksTrue || !sel || !reads(sel)) return;
    untrack(() => wantThen(ctx, at, sel));
    return onTrue(`${at.system}|${sel}`, () => thenSeen++);
  });
  const chosenThen = $derived((void thenSeen, looksTrue && chosen && reads(chosen) ? thenLook(scene, chosen) : null));
  const surfacesShown = $derived(chosenThen ? new Map(surfaces).set(chosen!, chosenThen.surface) : surfaces);
  const airsShown = $derived(chosenThen?.air ? new Map(airs).set(chosen!, chosenThen.air) : airs);
  // The chosen world's own face has been read (or refused): a postcard of it, and the reference shots, wait for this,
  // not for "some world read" (on 9222b168 Jupiter's postcard was taken grey on its stand-in while Hollow counted).
  const chosenRead = $derived.by(() => {
    void reading;
    void surfaces;
    const sel = ctx.workspace.selection;
    return !sel || !scene.subjects.some((x) => x.address === sel && x.orbit && x.kind !== "star" && x.kind !== "belt") || trueSurfaces.has(`${scene.system}|${sel}`);
  });
  let trueGen = 0;
  // PQ15b: the season (ground-season.ts) each kept face was read for, and the worlds whose ground has something seasonal
  // on it (ice, lying snow or frost). Once the campaign's now has moved into another of a world's seasons, only such a
  // world's face is read again, its old face shown until then; a bare world keeps its face whatever the date. During
  // Play the campaign's date reaches the kernel only when the clock rests, so nothing is rebuilt while it runs.
  const trueSeasons = new Map<string, string>();
  const trueSeasonal = new Set<string>();
  $effect(() => {
    const sys = scene.system;
    const sel = ctx.workspace.selection;
    // The campaign's clock moving tells the kernel, then bumps the revision.
    void ctx.workspace.revision;
    // JB7: a giant's face read again when the clock starts, stops, or runs a couple of days from it.
    void ctx.workspace.clock;
    void giantTick;
    const g = ++trueGen;
    // Held (the start sheet covers the stage, or a door is entering a system): no faces read for a system nobody can
    // see yet, so the door's own kernel calls are not queued behind them (AF3: the Solar System took 13.6 s to open in
    // True on a Radeon 890M, 0.27 s on Chart, while the hidden base system's faces were read).
    if (!looksTrue || !reads(null) || ctx.workspace.held) return void (reading = null);
    const worlds = scene.subjects.filter((s) => s.orbit && s.kind !== "star" && s.kind !== "belt" && reads(s.address));
    // The chosen world first, then the most chosen, then planets nearest the star (views/body warm-worlds.ts): the
    // same order the background pictures use, so worlds off screen come in most used first.
    const ordered = warmOrder(scene.subjects, sys, sel, worldUses());
    const order = [...ordered.filter((s) => worlds.includes(s)), ...worlds.filter((s) => !ordered.includes(s))];
    keepSystem(sys);
    // A world some card has read already (its own, or that of a ship over it) wears that face from the first picture: the
    // reader below asks the kernel the date first, which can be a long queue.
    untrack(() => {
      const kept = worlds.flatMap((w) => {
        const t = trueSurfaces.get(`${sys}|${w.address}`);
        const face = t && typeof t !== "string" ? t : t === undefined ? trueRough.get(`${sys}|${w.address}`) : undefined;
        return face && !surfaces.has(w.address) ? [[w.address, face] as const] : [];
      });
      if (kept.length) surfaces = new Map([...surfaces, ...kept]);
    });
    // The reader runs untracked: worlds already kept are put in `surfaces` without waiting, so a tracked read of
    // `surfaces` here would make the effect depend on what it writes and run again without end (the tab froze on
    // choosing a world once one surface was kept, Alex 23 Nov).
    untrack(() => void (async () => {
      const now = await campaignAt(ctx.session);
      if (g !== trueGen) return;
      const seasonOf = (address: string) => seasonKey(now, yearOf(scene.subjects, address));
      for (const w of worlds) {
        const key = `${sys}|${w.address}`;
        const was = trueSeasons.get(key);
        if (was === undefined || was === seasonOf(w.address)) continue;
        if (!trueSeasonal.has(key)) {
          trueSeasons.set(key, seasonOf(w.address));
          continue;
        }
        trueSurfaces.delete(key), trueAirs.delete(key), trueSaid.delete(key);
        trueSeasons.delete(key), trueSeasonal.delete(key);
        dropFiner(key);
      }
      // JB7: a giant's face is the kernel's stirred picture for one date, rolled by its jets while the clock runs
      // (System3D). It is read again once the clock is a couple of days from it (only the folds while the clock runs),
      // and once the clock stops away from its date or after a quick read (mixed face, folds, then the traced still).
      const c0 = untrack(() => ctx.workspace.clock);
      const tm0 = untrack(() => ctx.workspace.time);
      // The kernel's date now, as the faces carry theirs. A world's clouds go by it too (Y5s): the day's weather, whatever
      // date the world was first read at. The chosen world's follow the clock by themselves (PQ-CL2, below).
      const T0 = c0 && tm0 ? Number(tm0.epoch_s) + clockAt(c0, pictureNow()) : now !== undefined ? Number(now) : undefined;
      if (T0 !== undefined)
        for (const w of worlds) {
          const key = `${sys}|${w.address}`;
          if (!trueSurfaces.has(key) || (w.address === sel && trueAirs.get(key)?.skyAt_s !== undefined) || !faceStale(trueAirs.get(key), T0, !!c0 && c0.rate !== 0)) continue;
          trueSurfaces.delete(key), trueAirs.delete(key), trueSaid.delete(key);
        }
      let none = 0;
      let noneWhy = "";
      let done = 0;
      const left = [...order];
      const began = performance.now();
      const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
      while (left.length) {
        // Stop between worlds as soon as the system, the choice or True has changed (or the stage is held).
        if (g !== trueGen) return;
        // PQ0: the next world read is the largest drawn now (the chosen one first while nothing is drawn yet), so the
        // worlds filling the screen get their faces, and then their finer ground, before the specks do.
        let at = 0;
        for (let i = 1; i < left.length; i++) if (drawnSize(left[i]!.address) > drawnSize(left[at]!.address)) at = i;
        const next = left[at]!;
        const had = trueSurfaces.has(`${sys}|${next.address}`);
        // The world the camera stands over is in view whatever is chosen: from the Moon looking at Earth, Earth is the
        // choice, but the Moon's ground fills the picture. Its size is noted only once it has a face, so it is asked here.
        const inView = next.address === ctx.workspace.selection || next.address === untrack(() => groundView)?.body || drawnSize(next.address) >= FIRST_FACE_PX;
        // The rest (off screen, or a speck a few pixels wide) wait for a quiet page with nothing in view still reading
        // (finer-tiles.ts `mayReadAhead`), or until the camera brings them near. Before the first frame has noted any
        // sizes, a moment's wait for it.
        if (!had && !inView) {
          const drawn = left.some((x) => drawnSize(x.address) > 0) || done > 0;
          if (!drawn && performance.now() - began < FIRST_DRAW_WAIT_MS) {
            await pause(150);
            continue;
          }
          if (!mayReadAhead()) {
            const r = { done, of: order.length, none, why: noneWhy, inView: false, ahead: left.length };
            if (!reading || reading.inView || reading.ahead !== r.ahead || reading.done !== r.done) reading = r;
            await pause(500);
            continue;
          }
        }
        const s = left.splice(at, 1)[0]!;
        const key = `${sys}|${s.address}`;
        if (!trueSurfaces.has(key)) {
          reading = { done, of: order.length, none, why: noneWhy, inView, ahead: left.length };
          const addr = s.address;
          const cr = untrack(() => ctx.workspace.clock);
          const tr = untrack(() => ctx.workspace.time);
          // A world in view gets its quick coarse face first (about a second for Mars against several for the whole
          // ground and its air), so it is never a bare disc while the full face is read (Alex: always a picture).
          // OB1: and nothing off screen is read meanwhile.
          const release = inView ? readingInView() : () => {};
          if (inView && !surfaces.has(addr)) {
            await readRoughWorld(ctx, sys, addr).catch(() => {});
            if (g !== trueGen) return release();
            const rough = trueRough.get(key);
            if (rough && !trueSurfaces.has(key) && !untrack(() => surfaces.has(addr))) surfaces = new Map(untrack(() => surfaces)).set(addr, rough);
          }
          // OB1: its gas goes on with it (the rim and the blue over the ground), until the full look's air takes its place.
          if (inView)
            void roughAir(key).then((air) => {
              if (air && g === trueGen && !trueSurfaces.has(key) && !untrack(() => airs.has(addr))) airs = new Map(untrack(() => airs)).set(addr, air);
            });
          // OB2: then today's clouds over the quick face, before the whole ground, which goes under them when it comes.
          let early: { tex: TrueTexture; air: TrueAir } | null = null;
          await readTrueWorld(ctx, sys, addr, label(s), {
            sky: (tex, air) => {
              const shown = untrack(() => surfaces.get(addr));
              if (g !== trueGen || (shown && shown !== trueRough.get(key))) return;
              early = { tex, air };
              surfaces = new Map(untrack(() => surfaces)).set(addr, tex);
              airs = new Map(untrack(() => airs)).set(addr, air);
            },
            quick: !!cr && cr.rate !== 0,
            // The picture clock's date, a whole hour (JB7): a world read while the clock runs, or after it stops away
            // from the campaign's now, is drawn for the date shown.
            ...(cr && tr ? { at_s: Math.round((Number(tr.epoch_s) + clockAt(cr, pictureNow())) / 3600) * 3600 } : {}),
            tiles: (r) => void (seasonal(r.tiles) && trueSeasonal.add(key)),
            year_s: yearOf(scene.subjects, addr),
            // Its ground the moment it is laid, while its clouds and air are read: the world shows in the main view
            // as soon as in the side globe (Alex, 9 Dec), and the whole face takes its place below.
            ground: (gr) => {
              // It takes the quick coarse face's place too (readRoughWorld), never a face already better.
              const shown = untrack(() => surfaces.get(addr));
              if (g === trueGen && early?.air.clouds && shown === early.tex) {
                airs = new Map(untrack(() => airs)).set(addr, { ...early.air, ground: gr });
                return;
              }
              if (g === trueGen && (!shown || shown === trueRough.get(key))) surfaces = new Map(untrack(() => surfaces)).set(addr, gr);
            },
            stirred: (was, still) => {
              if (untrack(() => surfaces.get(addr)) === was) surfaces = new Map(untrack(() => surfaces)).set(addr, still);
            },
          }).finally(release);
          trueSeasons.set(key, seasonOf(s.address));
        }
        if (g !== trueGen) return;
        const t = trueSurfaces.get(key);
        if (t && typeof t !== "string") surfaces = new Map(surfaces).set(s.address, t);
        else {
          none++;
          noneWhy = String(t);
          // No face after all: the quick one does not stay in its place.
          const rough = trueRough.get(key);
          if (rough && surfaces.get(s.address) === rough) surfaces = new Map([...surfaces].filter(([a]) => a !== s.address));
        }
        const a = trueAirs.get(key);
        if (a && airs.get(s.address) !== a) airs = new Map(airs).set(s.address, a);
        // No air in the full look after all: the quick one does not stay.
        else if (!a && airs.has(s.address)) airs = new Map([...airs].filter(([x]) => x !== s.address));
        done++;
      }
      reading = { done, of: order.length, none, why: noneWhy, inView: false, ahead: 0 };
    })());
  });
  // VE1: each world's volcanoes at the clock's date, once its ground is read, and again when the plumes up have changed.
  let eruptions = $state.raw<Map<string, EruptionFacts>>(new Map());
  $effect(() => {
    const sys = scene.system;
    const c = ctx.workspace.clock;
    const tm = ctx.workspace.time;
    const worn = surfaces;
    if (!looksTrue || ctx.workspace.held) return;
    const look = () => {
      const at = tm ? Number(tm.epoch_s) + (c ? clockAt(c, pictureNow()) : 0) : undefined;
      if (at === undefined || !Number.isFinite(at)) return;
      for (const a of worn.keys()) {
        const key = `${sys}|${a}`;
        // A giant has no ground to erupt through; a world still on its quick first face waits for its own.
        if (!trueSurfaces.has(key) || trueAirs.get(key)?.flow) continue;
        void readEruptions(ctx, sys, a, at).then(() => {
          const f = trueEruptions.get(key);
          if (scene.system === sys && untrack(() => eruptions.get(a)) !== f) eruptions = new Map([...untrack(() => eruptions)].filter(([x]) => x !== a).concat(f ? [[a, f]] : []));
        });
      }
    };
    untrack(look);
    if (!c || c.rate === 0) return;
    const timer = setInterval(look, 1000);
    return () => clearInterval(timer);
  });
  // JB7: while the clock runs, a nudge to the reader once a giant's face is a couple of days of clock old.
  let giantTick = $state(0);
  $effect(() => {
    const c = ctx.workspace.clock;
    const sys = scene.system;
    if (!c || c.rate === 0) return;
    const timer = setInterval(() => {
      const tm = untrack(() => ctx.workspace.time);
      if (!tm) return;
      const T = Number(tm.epoch_s) + clockAt(c, pictureNow());
      for (const [key, a] of trueAirs) if (key.startsWith(`${sys}|`) && faceStale(a, T, true)) return void giantTick++;
    }, 1000);
    return () => clearInterval(timer);
  });
  // Whether the clock runs, for every reader of a giant's face (JB7: only the quick picture while it does).
  $effect(() => noteClockRunning(!!ctx.workspace.clock && ctx.workspace.clock.rate !== 0));
  // A giant's stirred pictures as they come (JB5), whoever read the world: each takes the place of the face shown.
  $effect(() => {
    const sys = scene.system;
    return onStirred((key, _was, still) => {
      if (!key.startsWith(`${sys}|`)) return;
      const addr = key.slice(sys.length + 1);
      const now = untrack(() => surfaces.get(addr));
      if (now && now !== still) surfaces = new Map(untrack(() => surfaces)).set(addr, still);
    });
  });
  // PQ-CL2: the chosen world's clouds follow the clock (Alex, 1 Dec: "cheat using shaders ... just let it roll"). The
  // kernel's decks are read at dates on a lattice (a day apart, or wider at faster rates so a read comes at most about
  // every CLOUD_KEY_WALL_S of real time), one ahead of the clock, and the GPU rolls the last toward the next by each
  // deck's zonal wind (gpu-cloud-decks.ts). Stopped, the decks are the kernel's for the date shown. A few small
  // pictures a world, dropped once the clock has passed them.
  const CLOUD_KEY_WALL_S = 2;
  $effect(() => {
    const sys = scene.system;
    const sel = chosen;
    if (!looksTrue || ctx.workspace.held || !sel || !reads(sel)) return;
    const key = `${sys}|${sel}`;
    const session = untrack(() => ctx.session) as unknown as FaceReader;
    const keys = new Map<number, CloudDecks | null | "reading">();
    let stopped = false;
    let busy = false;
    let lastRead_ms = 0;
    const day = sheetConstant("day");
    const tick = () => {
      if (stopped) return;
      const a = trueAirs.get(key);
      const c = untrack(() => ctx.workspace.clock);
      const time = untrack(() => ctx.workspace.time);
      if (!a?.clouds?.decks || !c || !time) return;
      const T = clockAt(c, pictureNow());
      // Stopped at the date the face was read for, its clouds are the kernel's picture: no second read of the same date
      // (the worker is shared, and an edit made meanwhile should not wait behind a cloud picture). A date typed or
      // stepped to at rest is another day's weather (FE3i).
      if (c.rate === 0 && !keys.size && decksAreFor(a.clouds.decks, Number(time.epoch_s) + T)) return;
      const step = c.rate > 0 ? day * 2 ** Math.max(0, Math.ceil(Math.log2((c.rate * CLOUD_KEY_WALL_S) / day))) : 0;
      const at = step ? Math.floor(T / step) * step : T;
      // Where a read lands: as far ahead as the clock runs while the last read took (a slow device reads further
      // ahead rather than always arriving after the clock has passed its date).
      const lead = step ? Math.max(1, Math.ceil((lastRead_ms / 1000) * c.rate / step)) : 0;
      const want = step ? (lead > 1 ? [at + lead * step] : [at, at + step]) : [at];
      for (const w of want) {
        if (busy || keys.has(w)) continue;
        busy = true;
        keys.set(w, "reading");
        const t0 = performance.now();
        void readCloudDecks(session, sys, sel, Number(time.epoch_s) + w, w).then((d) => {
          lastRead_ms = performance.now() - t0;
          keys.set(w, d);
          busy = false;
          tick();
        });
        break;
      }
      // The latest key at or before the clock, and the first after it.
      let wa = -Infinity;
      let wb = Infinity;
      for (const [w, d] of keys) {
        if (!d || d === "reading") continue;
        if (w <= T && w > wa) wa = w;
        if (w > T && w < wb) wb = w;
      }
      const A = keys.get(wa);
      const B = step ? keys.get(wb) : null;
      if (A && A !== "reading") {
        const n = B && B !== "reading" ? B : null;
        if (a.clouds.decks !== A || (a.cloudsNext ?? null) !== n) {
          const entry: TrueAir = { ...a, clouds: { ...a.clouds, decks: A }, cloudsNext: n };
          trueAirs.set(key, entry);
          airs = new Map(untrack(() => airs)).set(sel, entry);
        }
      }
      // Keys the clock has passed are let go (a few small pictures at most); so are keys left behind by a jump back.
      for (const w of [...keys.keys()]) if (keys.get(w) !== "reading" && (w < wa || (w > wb && !want.includes(w)) || (!step && w !== at))) keys.delete(w);
    };
    const timer = setInterval(tick, 250);
    untrack(tick);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  });
  // PQ0: finer ground for every world drawn large (renderer ground-wants.ts, noted by the drawing), largest first,
  // a few times a second; worlds not on screen are warmed to level 1 when the page is idle (finer-tiles.ts holds
  // back on a hot device, data saver, Light, or a slow measured read). One reader for the page; kept for this system.
  async function laidFiner(sys: string, address: string, fine: Parameters<typeof layFiner>[1]) {
    const laid = await layOn(sys, address, fine);
    return laid ? laidTiles(`${sys}|${address}`) : [];
  }
  async function layOn(sys: string, address: string, fine: Parameters<typeof layFiner>[1]): Promise<boolean> {
    const key = `${sys}|${address}`;
    const { face, air } = await layFiner(key, fine);
    // The view may have gone to another system, or the look moved on, while it was laid.
    if (scene.system !== sys) return false;
    if (face && trueSurfaces.get(key) === face) surfaces = new Map(surfaces).set(address, face);
    if (air && trueAirs.get(key)?.ground === air.ground) airs = new Map(airs).set(address, trueAirs.get(key)!);
    return true;
  }
  /** Worlds whose finer ground is being read now, for the note ("Focussing"). */
  let focussing = $state<string[]>([]);
  $effect(() => {
    const sys = scene.system;
    if (!looksTrue || !reads(null) || ctx.workspace.held) return;
    const addresses = new Set(scene.subjects.filter((s) => s.orbit && s.kind !== "star" && s.kind !== "belt" && reads(s.address)).map((s) => s.address));
    const hasFaces = (address: string) => {
      const t = trueSurfaces.get(`${sys}|${address}`);
      return !!t && typeof t !== "string" && !!(t.faces || trueAirs.get(`${sys}|${address}`)?.ground?.faces);
    };
    const laidLevel = (address: string) => {
      const t = trueSurfaces.get(`${sys}|${address}`);
      const faces = trueAirs.get(`${sys}|${address}`)?.ground?.faces ?? (t && typeof t !== "string" ? t.faces : undefined);
      return faces ? Math.max(0, ...faces.faces.map((f) => f?.level ?? 0)) : -1;
    };
    const tick = () => {
      setGroundHost({ data_saver: !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData }, qualityNow());
      const busy: string[] = [];
      const seen = new Set<string>();
      for (const w of groundWants()) {
        if (!addresses.has(w.id) || !hasFaces(w.id)) continue;
        seen.add(w.id);
        // Read is what has been laid, not what the last frame drew: a world out of sight is not drawn again for it.
        if (readLevel(w.level, w.disc_px) > Math.max(w.have, laidLevel(w.id))) busy.push(w.id);
        wantFiner(ctx.session, sys, w.id, w.level, w.toward, w.disc_px, (fine) => laidFiner(sys, w.id, fine));
      }
      for (const address of addresses) {
        if (seen.has(address)) continue;
        // Drawn, but too small for finer ground: drop any ask made while it was larger; off screen: warmed when idle.
        if (drawnSize(address) > 0) finerNotWanted(sys, address);
        else if (hasFaces(address)) wantFiner(ctx.session, sys, address, WARM_LEVEL, [1, 0, 0], 0, (fine) => laidFiner(sys, address, fine));
      }
      if (busy.join() !== focussing.join()) focussing = busy;
    };
    untrack(tick);
    const timer = setInterval(tick, 300);
    const input = () => noteInput();
    for (const e of ["pointerdown", "keydown", "wheel"]) addEventListener(e, input, { passive: true });
    // A world whose finer ground was given up (the memory budget) goes back to its first face.
    const off = onFinerDropped((key) => {
      if (!key.startsWith(`${sys}|`)) return;
      const t = trueSurfaces.get(key);
      if (t && typeof t !== "string" && t.faces) {
        const base = t.faces.tiles.filter((x) => x.key.level === 0);
        const back = { ...t, faces: composeFaces(base, t.faces.stains) };
        trueSurfaces.set(key, back);
        surfaces = new Map(surfaces).set(key.slice(sys.length + 1), back);
      }
      const a = trueAirs.get(key);
      if (a?.ground?.faces) {
        const next = { ...a, ground: { ...a.ground, faces: composeFaces(a.ground.faces.tiles.filter((x) => x.key.level === 0), a.ground.faces.stains) } };
        trueAirs.set(key, next);
        airs = new Map(airs).set(key.slice(sys.length + 1), next);
      }
    });
    return () => {
      clearInterval(timer);
      for (const e of ["pointerdown", "keydown", "wheel"]) removeEventListener(e, input);
      off();
      focussing = [];
    };
  });
  // Close-up (Alex, 25 Nov): the ground under the 3D camera while it is low over a world in True; the stack of fact
  // levels (DN1) reads it.
  let groundView = $state<GroundView | null>(null);
  // DN1 (way-down design 3.1): the stack of fact levels round the point under the camera, from about one radius up
  // to the kernel's fact floor, read and laid while the camera moves (no settling pause), coarse first. One reader
  // per world under the camera; it looks at the newest view after every request, so a level the eye has left is
  // never finished, and what it read is kept for Land and for coming back.
  /** The live and laid levels, for the page's checks (data-stack-live, data-stack-laid) and the speed tests. */
  let stackLive = $state<string | null>(null);
  let stackLaid = $state<string | null>(null);
  let stackFloor = $state<number | null>(null);
  /** DN2: while moving faster than the kernel can follow, the finest ground drawn, m (the note says so). */
  let stackCapped = $state<number | null>(null);
  let stacker: { body: string; key: string; r: ReturnType<typeof nearStack> } | null = null;
  /** The last point under the eye and when, for its motion (DN2 aims ahead along it). */
  let lastBelow: { toward: readonly number[]; t: number; body: string } | null = null;
  let stillTimer: ReturnType<typeof setTimeout> | null = null;
  /** The world the stack was last laid on. */
  let stackBody = $state<string | null>(null);
  function layStack(sysKey: string, body: string, rep: StackReport) {
    stackBody = body;
    stackCapped = rep.capped_m;
    stackLive = rep.live.join(",");
    stackLaid = rep.laid.join(",");
    stackFloor = rep.floor;
    const t = trueSurfaces.get(sysKey);
    if (t && typeof t !== "string") {
      const next = { ...t, stack: rep.stack };
      trueSurfaces.set(sysKey, next);
      surfaces = new Map(surfaces).set(body, next);
    }
    const a = trueAirs.get(sysKey);
    if (a?.ground) {
      const next = { ...a, ground: { ...a.ground, stack: rep.stack } };
      trueAirs.set(sysKey, next);
      airs = new Map(airs).set(body, next);
    }
  }
  $effect(() => {
    const below = groundView;
    const sys = scene.system;
    // Again when a world's ground arrives: a camera standing still over it (Stand over) sends no new view to wake this.
    void surfaces;
    untrack(() => {
      // The world under the camera, chosen or not (looking at Earth from over the Moon, the Moon's ground is the picture).
      const on = looksTrue && below && reads(below.body);
      if (!on || !below) return stacker?.r.aim(null);
      const radius_m = bodies3d.find((b) => b.id === below.body)?.radius_m;
      // Only a world whose ground True already wears (faces read from its tiles), as for the finer tiles: a world the
      // kernel has no surface for is never asked, so a close fly-in does not queue kernel work in front of the chart's.
      const key = `${sys}|${below.body}`;
      const worn = trueSurfaces.get(key);
      const faces = worn && typeof worn !== "string" ? (worn.faces ?? trueAirs.get(key)?.ground?.faces) : undefined;
      if (!radius_m || !faces) return stacker?.r.aim(null);
      if (stacker?.key !== key) {
        stacker?.r.stop();
        const body = below.body;
        stacker = { body, key, r: nearStack(ctx.session, sys, body, radius_m, faces.tiles[0]?.n ?? TILE_SAMPLES, { stains: faces.stains, got: (rep) => layStack(key, body, rep) }) };
      }
      // The point's motion from the last view (views come at most five times a second); none after a pause.
      const now = performance.now();
      const was = lastBelow && lastBelow.body === below.body && now - lastBelow.t < 1000 ? lastBelow : null;
      const dt = was ? Math.max(0.05, (now - was.t) / 1000) : 0;
      const velocity = was ? below.toward.map((x, i) => (x - was.toward[i]!) / dt) : null;
      const v_m_s = velocity ? Math.hypot(...velocity) * radius_m : 0;
      lastBelow = { toward: below.toward, t: now, body: below.body };
      const ahead = below.ahead ? { ahead: below.ahead } : {};
      stacker.r.aim({ toward: below.toward, m_per_px: below.m_per_px, velocity, v_m_s, ...ahead });
      // Come to rest: the same view, standing still, so the cap lifts and the stack finishes to the floor.
      if (stillTimer) clearTimeout(stillTimer);
      const r = stacker.r;
      stillTimer = setTimeout(() => r.aim({ toward: below.toward, m_per_px: below.m_per_px, ...ahead }), 500);
    });
  });
  $effect(() => () => (stacker?.r.stop(), stillTimer && clearTimeout(stillTimer)));
  // DN5 (Alex, 7 Dec 2026): Zoom in at System True's lowest point goes on down to the world's ground (Land), at the
  // point under the camera, at the same height, looking the same way, through the one way in (`groundPlace`). A scouting
  // tool for the GM ("player view should not allow it by default - they need to land"): who may is `mayScout`. Only a
  // world the stack reads (its ground worn from tiles), so a giant or a world with no surface stops at the floor as before.
  // In Wireframe the globe wears no ground: whether there is any is asked as the camera comes near. So it is in both for a
  // world the stack has no ground of: where the kernel can say what its air is like inside, the wheel goes on into that (UR7c).
  const inWire = $derived(shownView.style === "wireframe");
  let standsOn = $state.raw<{ key: string; is: "ground" | "air" | null } | null>(null);
  $effect(() => {
    const [sys, body] = [scene.system, groundView?.body];
    const key = `${sys}|${body}`;
    if (!(inWire || (looksTrue && stackBody !== body)) || !body || !reads(body) || !mayScout(ctx.session.seat) || untrack(() => standsOn?.key) === key) return;
    const asked = ctx.session.want(`ground:is:${key}`, 1, () => ctx.session.surfaceTiles(sys, body));
    let drop = asked.drop;
    let on = true;
    void asked.answer.then((t) => {
      if (!t || !on) return;
      if (t.ok && t.tiles.length > 0 && t.kind !== "cloud-deck") return void (standsOn = { key, is: "ground" });
      const air = ctx.session.want(`air:in:${key}`, 1, () => ctx.session.weather({ want: "from_here", system: sys, body, day: weatherDay(untrack(() => seenSecond(ctx.workspace))), lat: 5, lon: 0 }));
      drop = air.drop;
      void air.answer.then((a) => a && (standsOn = { key, is: a.ok ? "air" : null }));
    });
    return () => ((on = false), drop());
  });
  const groundDown = $derived((looksTrue || inWire) && mayScout(ctx.session.seat) && !!ctx.goPlace && !!groundView && groundView.body === chosen && ((looksTrue && stackBody === groundView.body) || (standsOn?.key === `${scene.system}|${groundView.body}` && (standsOn.is === "air" || (inWire && standsOn.is === "ground")))));
  function goDown(at: { body: string; lat_deg: number; lon_deg: number; height_m: number; heading_deg: number; pitch_deg: number; hour_deg?: number }) {
    // Wheeling up past the top of the hover in Land comes back here, the camera as it was (a bookmark's way back).
    const camera = ctx.workspace.camera ? (JSON.parse(JSON.stringify(ctx.workspace.camera)) as NonNullable<typeof ctx.workspace.camera>) : undefined;
    const back = { place: { scale: "system" as const, system: scene.system, ...(ctx.workspace.screen ? { screen: ctx.workspace.screen } : {}) }, ...(camera ? { camera } : {}), ...(ctx.workspace.selection ? { chosen: true } : {}) };
    // What is on the screen stays until the ground is drawn: no blank page between the two.
    const go = () => ctx.goPlace?.(groundPlace(scene.system, at.body, at.lat_deg, at.lon_deg, { height_m: at.height_m, heading_deg: at.heading_deg, pitch_deg: at.pitch_deg, ...(at.hour_deg !== undefined ? { hour_deg: at.hour_deg } : {}), back }));
    if (onePicture && ctx.goPlace) onePicture.hold("ground", go);
    else go();
  }
  // The living star (V10c): read once a star from the kernel (its facts and activity), on the GM's seat. In a look
  // ahead it is the star at the date shown (`starGiven`), read again at each age the slider rests on.
  let liveStar = $state.raw<LiveStar | null>(null); // raw: a deep proxy made every read of its prominences cost on each picture
  let liveStarWhy = $state("");
  const mainStarKey = $derived(star ? starKey(scene.system, star.address, starGiven(scene, star.address)) : "");
  $effect(() => {
    const key = mainStarKey;
    void agesRead;
    if (!looksTrue || !key) return;
    const { sys, a, given } = untrack(() => ({ sys: scene.system, a: star!.address, given: starGiven(scene, star!.address) }));
    const kept = keptStar(key);
    const show = (r: LiveStar | string) => ((liveStar = typeof r === "string" ? null : r), (liveStarWhy = typeof r === "string" ? r : ""));
    if (kept !== undefined) return void show(kept);
    // While this star is read, another star must not stand in for it: it is drawn at once in its own size and colour,
    // bare, or in a look ahead wearing the surface of the age beside it (`carriedStar`), until its own activity comes.
    liveStar = carriedStar(untrack(() => liveStar), a, given);
    liveStarWhy = "";
    let live = true;
    const read = () =>
      void readLiveStar(ctx.session as unknown as StarReader, sys, a, given, "system").then((r) => {
        keepStar(key, r);
        if (live) show(r);
      });
    const wait = given.at_age_s === undefined ? void read() : setTimeout(read, STAR_SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  });
  // A look ahead's star is read at every age it can show while the person looks at the first, a few at a time behind
  // everything else, so moving through the ages finds each one's surface ready.
  let agesRead = $state(0);
  $effect(() => {
    const ages = scene.star_ages;
    if (!looksTrue || !ages) return;
    let on = true;
    void readStarAges(ctx.session as unknown as StarReader, untrack(() => scene.system), ages, untrack(() => scene.star_then?.age_myr ?? 0), () => agesRead++, () => !on);
    return () => void (on = false);
  });
  // Mag (V10e): each world's field facts. Until the kernel publishes a field for every world (MF2), read_field's
  // Solar System fixture is the source, matched by name inside the campaign's Solar System, as on the Body screen.
  let fields = $state.raw<Map<string, FieldReadJson>>(new Map());
  $effect(() => {
    const sys = scene.system;
    const subjects = scene.subjects;
    if (dims !== "3d" || !viewed.layers.some((l) => l.band === "mag") || !/\/sys:sol$/.test(sys)) return void (fields = new Map());
    let live = true;
    solFields ??= ctx.session.readField({ fixture: "solar-system" }).then((r) => (r.ok ? (r.bodies as unknown as FieldReadJson[]) : []));
    void solFields.then((read) => {
      if (!live) return;
      const m = new Map<string, FieldReadJson>();
      for (const s of subjects) {
        const b = read.find((x) => x.name === s.label);
        if (b) m.set(s.address, b);
      }
      fields = m;
    });
    return () => {
      live = false;
    };
  });
  const starColour = $derived.by(() => {
    // A black hole gives off no light of its own: its place is dark, never a glowing ball.
    if (scene.star_then?.phase === BLACK_HOLE) return NO_LIGHT;
    const t = Number(star?.facts.find((f) => f.field === "teff_k")?.value);
    return Number.isFinite(t) && t > 0 ? starCss(t, star?.light_left) : "";
  });
  // Reading surfaces is live work, so it is status beside "About this picture" while it runs, not a note (7 Dec 2026).
  const surfaceProgress = $derived(reading && (reading.inView || !chosenRead) ? `Reading surfaces: ${reading.done} of ${reading.of} worlds…` : "");
  const surfaceNote = $derived(
    faces && scene.subjects.some((s) => s.orbit && s.kind !== "star" && s.kind !== "belt" && !faces.has(s.address))
      ? "A world whose surface is not known here is drawn plain."
      : !reading || reading.inView || !chosenRead || reading.done < reading.of
        ? ""
        : reading.none
          ? `${reading.none} of ${reading.of} worlds are drawn plain, with no surface to show (the kernel: ${reading.why}).`
          : "",
  );
  // Auto's lifted sky (Alex, 22 Dec 2026: the starfield always there) says its lift, so the picture never claims to be
  // what an eye sees; at the eye's exposure the faint stars speak for themselves.
  const skyNote = $derived(!shownView.sky && looksTrue ? "Sky off: the background stars and galaxy glow are not drawn." : looksTrue && shownView.sky && !skyWhole ? SKY_FILLS_SAYS : skyBehind && shownView.skyLight === "lifted" ? SKY_LIFT_SAYS : "");
  // What the chosen world's face could not show (a colour the sheet lacks, a giant's dark deep air, its shape's
  // source), said for that world alone: every world's lines at once ran to 8,700 characters over the whole picture on
  // Sol (the PQ0 shoot, 2 Dec).
  const airNote = $derived.by(() => {
    const sel = ctx.workspace.selection;
    const lines = sel && reading ? trueSaid.get(`${scene.system}|${sel}`) : undefined;
    return lines ? [...new Set(lines)].join(" ") : "";
  });
  // PQ0 (Alex, "Focussing"): while a world drawn large is still being read finer, the note says so; the soft globe
  // sharpening is the camera focusing, and it is the coarser ground read so far, never an invented one.
  const focusNote = $derived.by(() => {
    if (!focussing.length) return "";
    const names = focussing.map((a) => scene.subjects.find((s) => s.address === a)).filter((s): s is SceneSubject => !!s).map((s) => label(s));
    if (!names.length) return "";
    return `Focussing on ${names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(" and ")}: the finer ground is being read.`;
  });
  // DN2 (design 3.3): the speed cap said in one line while it holds.
  const stackNote = $derived(stackCapped && looksTrue ? `Ground drawn to ${stackCapped >= 1000 ? `${sayNumber(stackCapped / 1000, 1)} km` : `${sayNumber(stackCapped, 0)} m`} while moving; it sharpens when you slow.` : "");
  const trueNote = $derived([surfaceNote, focusNote, stackNote, airNote, liveStarWhy ? `The star is drawn plain: ${liveStarWhy}` : "", skyNote].filter(Boolean).join(" "));
  // Belt members in True (render audit item 3): a few members of each belt round the star resolved by the kernel
  // (system-3d small-sample.ts), read once per system after the worlds' surfaces (they share the kernel), GM seat only.
  let smalls = $state<{ key: string; list: SmallSample[] } | null>(null);
  const smallsKept = new Map<string, SmallSample[]>();
  /** False once this view has closed: a read still under way then asks for nothing more. */
  let here = true;
  onDestroy(() => (here = false));
  let smallsAsking = "";
  $effect(() => {
    const sys = scene.system;
    if (!looksTrue || ctx.session.seat.authority !== "gm" || smalls?.key === sys || smallsAsking === sys) return;
    if (!reading || reading.inView) return;
    const star = primaryOf(scene)?.address;
    const belts = scene.subjects.filter((s) => s.kind === "belt" && s.shape !== "sphere" && s.band_au && (!s.parent || s.parent === star)).map((s) => ({ address: s.address, name: s.label }));
    smallsAsking = sys;
    untrack(() =>
      void (async () => {
        const kept = smallsKept.get(sys);
        const list = kept ?? (await readSmallSample(ctx.session as unknown as SmallReader, sys, belts, () => here && scene.system === sys && looksTrue));
        smallsAsking = "";
        // Cut short (another system, or True left): nothing kept, it is asked again next time.
        if (!here || scene.system !== sys || !looksTrue) return;
        smallsKept.set(sys, list);
        smalls = { key: sys, list };
      })(),
    );
  });
  // Aurorae in True: each world's plan read once per system and storm (renderer true-aurora.ts: one field read, then the air of
  // each world that has an aurora; a few requests, so not held back for the surfaces), so system True
  // draws the shells the Body globe and Land draw.
  let aurorae = $state.raw<{ key: string; holds: [number, number]; map: Map<string, { plan: AuroraPlan; radius_m: number }> } | null>(null);
  let auroraeAsking = "";
  $effect(() => {
    const sys = scene.system;
    const key = `${sys}|${faces ? [...faces].join(" ") : ""}`;
    // The date in view, days past the present: a storm from the star comes and goes (AU3), and each answer says which days it holds for.
    const day = seenFromPresent(ctx.workspace) / sheetConstant("day");
    if (!looksTrue || !reads(null) || (aurorae?.key === key && day >= aurorae.holds[0] && day < aurorae.holds[1]) || auroraeAsking === key) return;
    const worlds = untrack(() => bodies3d).filter((b) => b.parent !== null && !b.small && reads(b.id)).map((b) => ({ address: b.id, label: b.name, radius_m: b.radius_m ?? 0 }));
    auroraeAsking = key;
    untrack(() =>
      void (async () => {
        const { map, holds } = await loadSystemAurorae(ctx.session as unknown as AuroraSystemReader, sys, worlds, () => here && scene.system === sys && looksTrue, day);
        auroraeAsking = "";
        if (!here || scene.system !== sys || !looksTrue) return;
        aurorae = { key, holds, map };
      })(),
    );
  });
  // RW16a: every scene body below the round size is drawn as its own lump in True, never a sphere: the kernel's
  // `small_shape` from its address, read once per system on every seat. It is a quick sum per body, so it does not
  // wait for the worlds' surfaces (a surface read that stalled left every lump a ball, P10).
  let lumps = $state<{ key: string; map: Map<string, SmallShape> } | null>(null);
  let lumpsAsking = "";
  // A comet that has come near since is a body more to read.
  const lumpKey = $derived([scene.system, ...scene.subjects.map((x) => x.address).filter(isCloudBody)].join("|"));
  $effect(() => {
    const sys = scene.system;
    const key = lumpKey;
    if (!looksTrue || lumps?.key === key || lumpsAsking === key) return;
    lumpsAsking = key;
    const subjects = scene.subjects;
    untrack(() =>
      void (async () => {
        const map = await readShapes(ctx.session, sys, subjects, () => here && scene.system === sys && looksTrue);
        lumpsAsking = "";
        if (!here || lumpKey !== key || !looksTrue) return;
        lumps = { key, map };
      })(),
    );
  });
  // One ring per world (VP-R3): each ringed world's ring asked of the kernel whole, once per system and its rings, in
  // True only (system-3d ring-read.ts). Until it answers, a ring is drawn from its bands as before.
  let kernelRings = $state<{ key: string; list: Map<string, KernelRing> } | null>(null);
  const ringsKept = new Map<string, Map<string, KernelRing>>();
  let ringsAsking = "";
  const ringKey = $derived(`${scene.system}|${JSON.stringify(scene.subjects.filter((s) => s.ring).map((s) => [s.address, s.parent, s.ring]))}`);
  $effect(() => {
    const key = ringKey;
    if (!looksTrue || dims !== "3d" || kernelRings?.key === key || ringsAsking === key) return;
    const plain = untrack(() => fromSystemScene(scene, ctx.mark));
    if (!plain.some((b) => b.rings?.length)) return;
    ringsAsking = key;
    untrack(() =>
      void (async () => {
        const list = ringsKept.get(key) ?? (await readRings(ctx.session as unknown as RingReader, plain, () => here && ringKey === key && looksTrue));
        ringsAsking = "";
        if (!here || ringKey !== key || !looksTrue) return;
        ringsKept.set(key, list);
        kernelRings = { key, list };
      })(),
    );
  });
  // SB5: what each icy body gives off at the time in view (system-3d comet-read.ts), in True: one ask at a time, the
  // ones longest waiting first, and a comet again each time it has moved on a little.
  let comets = $state.raw<{ key: string; map: ReadonlyMap<string, CometKept> } | null>(null);
  let cometAsking = false;
  // The time the kernel last placed the bodies for, so a comet's tail is read where the comet is drawn.
  const placedAt_s = $derived(scene.subjects.find((s) => s.orbit?.at_s !== undefined)?.orbit?.at_s);
  const cometTime = $derived(ctx.workspace.time && placedAt_s !== undefined ? { at: ctx.workspace.time.epoch_s + BigInt(Math.round(placedAt_s)), at_s: placedAt_s } : null);
  $effect(() => {
    const sys = scene.system;
    const time = cometTime;
    if (!looksTrue || dims !== "3d" || scene.fixture || !time || cometAsking) return;
    const have = comets?.key === sys ? comets.map : new Map<string, CometKept>();
    const star = primaryOf(scene)?.address;
    const body = cometsToAsk([...fromSystemScene(scene, ctx.mark), ...(star && smalls?.key === sys ? smalls.list.map((s) => fromSmallSample(s, star)) : [])], have, time.at_s)[0];
    if (!body) return;
    cometAsking = true;
    untrack(() =>
      void readComet(ctx.session as unknown as CometReader, sys, body, time.at, time.at_s)
        .catch((): CometKept => ({ light: null, at_s: time.at_s, good_s: Infinity }))
        .then((k) => {
          cometAsking = false;
          comets = { key: sys, map: new Map(have).set(body, k) };
        }),
    );
  });
  const bodies3d = $derived.by(() => {
    if (dims !== "3d") return [];
    const shaped = looksTrue && lumps?.key.split("|")[0] === scene.system ? lumps.map : null;
    const kr = looksTrue && kernelRings?.key === ringKey ? kernelRings.list : null;
    const out = fromSystemScene(scene, ctx.mark).map((b) => {
      const f = shaped?.get(b.id);
      const r = kr?.get(b.id);
      return f || r ? { ...b, ...(f ? { figure: f } : {}), ...(r ? { ring_kernel: r } : {}) } : b;
    });
    const star = out.find((b) => b.parent === null)?.id;
    const all = looksTrue && star && smalls?.key === scene.system ? [...out, ...smalls.list.map((s) => fromSmallSample(s, star))] : out;
    const lit = looksTrue && comets?.key === scene.system ? comets.map : null;
    return lit
      ? all.map((b) => {
          const comet = lit.get(b.id)?.light;
          return comet?.puffs.length ? { ...b, comet, ...(b.r_m ? {} : { r_m: comet.r_m }) } : b;
        })
      : all;
  });
  // GP5: every other star read the same way as the main one (its activity, spots, flares and halo), its spin held to a
  // close partner's orbit by tides in the kernel. Kept per system and star like the main star's.
  let companionStars = $state.raw<Map<string, LiveStar>>(new Map());
  const companionsAsked = new Set<string>();
  $effect(() => {
    const sys = scene.system;
    if (!looksTrue) return;
    const top = primaryOf(scene);
    const others = scene.subjects.filter((x) => x.kind === "star" && x !== top);
    const have = new Map<string, LiveStar>();
    for (const o of others) {
      const given = starGiven(scene, o.address);
      const key = starKey(sys, o.address, given);
      const kept = keptStar(key);
      if (kept !== undefined) {
        if (typeof kept !== "string") have.set(o.address, kept);
        continue;
      }
      if (companionsAsked.has(key)) continue;
      companionsAsked.add(key);
      void readLiveStar(ctx.session as unknown as StarReader, sys, o.address, given).then((r) => {
        keepStar(key, r);
        companionsAsked.delete(key);
        if (typeof r !== "string" && untrack(() => scene.system) === sys) companionStars = new Map(untrack(() => companionStars)).set(o.address, r);
      });
    }
    untrack(() => {
      const same = have.size === companionStars.size && [...have].every(([k, v]) => companionStars.get(k) === v);
      if (!same) companionStars = have;
    });
  });
  // GP5: the flows between the system's close stars as they are now (kernel `pair_now`), from their facts: any pair, a
  // hand-placed or hand-edited one included. Read again when a star's facts or orbit change.
  let pairFlows = $state.raw<{ key: string; flows: PairFlowRead[] }>({ key: "", flows: [] });
  let pairsAsking = "";
  $effect(() => {
    if (!looksTrue) return;
    const top = primaryOf(scene);
    const v = (s: SceneSubject, k: string) => s.facts.find((x) => x.field === k)?.value;
    const starOf = (s: SceneSubject) => {
      const m = v(s, "mass_sun");
      const r = v(s, "radius_sun");
      const tr = v(s, "transfer_msun_yr");
      const t = v(s, "teff_k");
      return typeof m === "number" && m > 0 ? { address: s.address, mass_msun: m, radius_rsun: typeof r === "number" ? r : 0, phase: String(v(s, "phase") ?? "main sequence"), ...(typeof t === "number" && t > 0 ? { teff_k: t } : {}), ...(typeof tr === "number" && tr > 0 ? { transfer_msun_yr: tr } : {}) } : null;
    };
    const asks: Json[] = [];
    for (const s of scene.subjects) {
      if (s.kind !== "star" || !s.orbit || s === top) continue;
      const host = scene.subjects.find((x) => x.address === (s.parent ?? top?.address));
      if (!host || host.kind !== "star") continue;
      const a = starOf(host);
      const b = starOf(s);
      const e = v(s, "eccentricity");
      if (a && b && s.orbit.a_au > 0) asks.push({ a, b, separation_au: s.orbit.a_au, eccentricity: typeof e === "number" ? e : 0 } as unknown as Json);
    }
    const key = `${scene.system}|${JSON.stringify(asks)}`;
    if (!asks.length) {
      if (pairFlows.key !== "") pairFlows = { key: "", flows: [] };
      return;
    }
    if (pairFlows.key === key || pairsAsking === key) return;
    pairsAsking = key;
    void ctx.session.pairNow(asks).then((r) => {
      if (pairsAsking !== key) return;
      pairsAsking = "";
      pairFlows = { key, flows: r.ok ? (r.flows as unknown as PairFlowRead[]) : [] };
    });
  });
  // Shadows in True (renderer eclipse-read.ts): the light each world's air bends into its shadow on its moons, and each
  // moon's on its world, read once per system and set of orbits (the places move; the distances do not).
  let umbras = $state.raw<Map<string, [number, number, number]>>(new Map());
  let umbrasFor = "";
  $effect(() => {
    if (!looksTrue || !bodies3d.length) return;
    const sys = scene.system;
    // As they are now: the answer may come after this view has closed.
    const bodies = bodies3d;
    const top = bodies.find((b) => b.parent === null);
    const teff = top?.t_k;
    const rs = top?.radius_m;
    if (!top || !teff || !rs) return;
    const pairs = bodies3d.filter((b) => b.parent !== null && b.parent !== top.id && b.a_m).flatMap((b) => [
      { caster: b.parent!, receiver: b.id, distance_m: b.a_m! },
      { caster: b.id, receiver: b.parent!, distance_m: b.a_m! },
    ]);
    const key = `${sys}|${pairs.map((p) => `${p.caster}>${p.receiver}@${p.distance_m}`).join(",")}`;
    if (key === umbrasFor) return;
    umbrasFor = key;
    // From the star: a body's own distance if it circles the star, else its parent's.
    const fromStar = (id: string) => {
      let b = bodies.find((x) => x.id === id);
      while (b && b.parent !== null && b.parent !== top.id) b = bodies.find((x) => x.id === b!.parent);
      return b?.a_m ?? null;
    };
    void readUmbras(ctx.session as unknown as UmbraReader, sys, pairs, { teff_k: teff, radius_m: rs, distance_m: fromStar }).then((m) => {
      if (umbrasFor === key) umbras = m;
    });
  });
  // The whole-body floor (one lens design 3.6, LN2): in a band this view declares "whole-body", each body is one
  // brightness from its own light in that band, as the kernel's light model gives it (read_light, through the light
  // door), read once per system and set of distances. Nothing here works light out.
  let lightReads = $state.raw<{ key: string; reads: BodyLightRead[] } | null>(null);
  let lightAsking = "";
  const wholeBands = $derived(([...new Set([shownView.band, ...viewed.layers.map((l) => l.band)])] as ViewBand[]).filter((b) => SYSTEM_CHART_CONTROLS.steps?.[b] === "whole-body"));
  $effect(() => {
    if (!looksTrue || !wholeBands.length || !bodies3d.length) return;
    const top = bodies3d.find((b) => b.parent === null);
    const fromStar = (id: string) => {
      let b = bodies3d.find((x) => x.id === id);
      while (b && b.parent !== null && b.parent !== top?.id) b = bodies3d.find((x) => x.id === b!.parent);
      return b?.a_m ?? null;
    };
    const conds = lightConditions(bodies3d.filter((b) => !b.small).map((b) => ({ id: b.id, parent: b.parent, radius_m: b.radius_m ?? null, luminosity_w: b.luminosity_w ?? null, t_k: b.t_k ?? null, bond_albedo: b.bond_albedo ?? null, distance_m: b.parent === null ? null : fromStar(b.id) })));
    const key = JSON.stringify(conds);
    if (lightReads?.key === key || lightAsking === key) return;
    lightAsking = key;
    void ctx.session.readLight({ bodies: conds as unknown as Json[] }).then((r) => {
      if (lightAsking !== key) return;
      lightAsking = "";
      void reachStart(ctx.session, ctx.workspace, LIGHT_ASKED);
      lightReads = { key, reads: r.ok ? (r.bodies as unknown as BodyLightRead[]) : [] };
    });
  });
  const wholeGlow = $derived.by(() => {
    const out = new Map<string, Map<string, number>>();
    if (!lightReads) return out;
    const radii = new Map(bodies3d.filter((b) => b.radius_m).map((b) => [b.id, b.radius_m!]));
    // GP6: each pair's jets are one more body on the same scale, their light the kernel's (pair-look.ts jetLights).
    const jets = jetLights(pairFlows.flows);
    for (const [k, r] of jets.radii) radii.set(k, r);
    const reads = [...lightReads.reads, ...(jets.reads as BodyLightRead[])];
    for (const band of wholeBands) out.set(band, wholeBodyLevels(reads, radii, band));
    return out;
  });
  // PC2 through the port (step E): the 3D camera, a pose in metres about the centred world, kept on the workspace for
  // a bookmark or postcard made here with the exposure the view shows; a bookmark's camera (the workspace's `aim`)
  // handed to the port, which brings its world to the centre first, and cleared once taken.
  let port3d = $state.raw<ViewPort | null>(null);
  function onport3d(p: ViewPort | null) {
    port3d = p;
    onport?.(p);
  }
  // Drawn flat, the chart has no camera: its port says so, so the drive door's settled does not wait for one (DR3c).
  $effect(() => {
    if (dims !== "3d") untrack(() => onport3d(null));
  });
  $effect(() => {
    const p = port3d;
    if (!p) return;
    return p.onpose((c) => (ctx.workspace.camera = c ? { ...c, exposure: { mode: untrack(() => shownView.exposure) === "eye" ? "eye" : "long", ev: 0 } } : null));
  });
  $effect(() => {
    const a = ctx.workspace.aim;
    const p = port3d;
    if (!a || !p) return;
    untrack(() => void p.aim(a).then((r) => r.ok && ctx.workspace.aim === a && (ctx.workspace.aim = null)));
  });
  $effect(() => {
    if (dims !== "3d") untrack(() => (ctx.workspace.camera = null));
    return () => untrack(() => (ctx.workspace.camera = null));
  });
  const heldOrbits = $derived(scene.drawn_au ? ([scene.drawn_au[0] * sheetConstant("au"), scene.drawn_au[1] * sheetConstant("au")] as [number, number]) : null);
  const bands3d = $derived(dims === "3d" && zones ? bandsFromScene(scene) : []);
  $effect(() => {
    marks = {
      "data-stack-live": stackLive ?? undefined,
      "data-stack-laid": stackLaid ?? undefined,
      "data-stack-body": stackBody ?? undefined,
      "data-stack-floor": stackFloor ?? undefined,
      "data-stack-capped": stackCapped ?? undefined,
      "data-true-read": reading ? `${reading.done}/${reading.of}` : undefined,
      "data-true-in-view": reading?.inView ? "reading" : undefined,
      "data-true-sky": looksTrue ? (skyWhole ? "whole" : "filling") : undefined,
      "data-true-chosen": reading ? (chosenRead ? "read" : "reading") : undefined,
    };
  });
</script>

{#if skyHit && keptSky && dims === "3d" && looksTrue}
  <SkyCard sky={keptSky} hit={skyHit} session={ctx.session} onclose={() => (skyHit = null)} ongrown={(system, title, note, hash) => (ctx.adopted?.([{ system, title }], note, hash), (skyHit = null), ctx.showSystem?.(system))} />
{/if}
{#if dims === "3d"}
  {#snippet in3d(band: string, base: boolean)}
    <System3D levels={viewed.composite ? null : levels} {forms} {hullTables} onbetween={(is) => (betweenStars = is)} labels={!shownView.hud || namesOn} orbitLines={orbitsOn} wire={shownView.style === "wireframe" ? shownView.wire : null} bodies={bodies3d} bands={bands3d} {plan} heldOrbits={heldOrbits} shed={scene.shed ?? null} selection={ctx.workspace.selection} onselect={(id) => ctx.workspace.select(id)} title={scene.title} seen={shownView.seen} onturned={() => ctx.workspace.turned?.()} heatColours={!viewed.composite} trueLook={looksTrue} surfaces={surfacesShown} airs={airsShown} {umbras} {eruptions} pairs={pairFlows.flows} aurorae={aurorae?.key.startsWith(`${scene.system}|`) ? aurorae.map : undefined} {starColour} {trueNote} progress={surfaceProgress} star={liveStar} starStands={scene.star_then?.stands_s ?? 0} {companionStars} {band} glow={wholeGlow.get(band)} {fields} realScale={shownView.scale === "real"} hud={base && shownView.hud} reframe={shownView.framed} pencil={base ? pencilled : undefined} range={ctx.rangeRings?.() ?? []} sky={shownView.sky ? (skyBehind ?? undefined) : undefined} onsky={(hit) => (skyHit = ctx.session.seat.authority === "gm" ? hit : null)} skyMark={skyHit && keptSky && looksTrue ? skyHit : null} long={shownView.exposure === "long"} eyes={shownView.camera.mode === "eye"} skyLight={shownView.skyLight} behind={shownView.behind} grade={shownView.grade} exposure={looksTrue ? exposureScale(shownView.camera, metered3d?.auto_s, metered3d?.eye_scale) : 1} onmetered={(m) => ((metered3d = m), (ctx.workspace.metered = m))} onground={(g) => (groundView = g)} {groundDown} ondown={goDown} onport={onport3d} busy={() => !!reading?.inView} clock={ctx.workspace.clock ?? null} epoch_s={ctx.workspace.time ? Number(ctx.workspace.time.epoch_s) : undefined} ships={ctx.ships?.() ?? null} tracks={tracksOn} {course} {crafts} {craftsAt_s} onship={(c) => ctx.workspace.select(c)} pressFrames={framesOnPress ?? pressFrames(ctx.workspace.desk)} frameAsk={ctx.workspace.frameAsk ?? null} onframeask={() => (ctx.workspace.frameAsk = null)} zoomAsk={ctx.workspace.zoomAsk ?? null} onzoomask={() => (ctx.workspace.zoomAsk = null)} onzoom={(z) => (ctx.workspace.zoom = z)} onframing={(f) => (ctx.workspace.framing = f)} {cameraTools} covered={cover} />
  {/snippet}
  {#if viewed.composite}
    <!-- Composite (XO17): the system drawn once per band and laid into one picture. -->
    <CompositeStack layers={viewed.layers} dark={looksTrue ? true : undefined}>{#snippet children(band, base)}{@render in3d(band, base)}{/snippet}</CompositeStack>
  {:else}
    {@render in3d(shownView.band, true)}
  {/if}
{/if}
