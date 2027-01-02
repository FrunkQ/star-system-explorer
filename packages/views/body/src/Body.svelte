<!--
  The World level in the one frame (UF3; Body view V6, handoff 8.2): the selected world's globe fills the picture, drawn
  from the kernel's S1 surface tiles (six level-0 tiles, one per cube face) by a render recipe (R1, packages/renderer):
  on the GPU, a 2D canvas or in words. Drag or use the arrow keys to turn it. What was a scrolling page is the info
  panel over the right of the picture: the world's card, then the globe's own sections (how it was drawn and its recipe,
  Take a photograph, the surface in words, the climate's Why?, the planet map, the time lapse and today's weather, the
  ring, the energy flow). The planet map opens in the picture's place; Mag replaces the globe. The words, the scale bar
  and the HUD's grid are the frame's; the level's time is the campaign's own clock, so the time ruler stays. The
  Cutaway is a way of looking in the level's list. Nothing here invents terrain: no tiles, no globe.
-->
<script module lang="ts">
  import type { ClimateSummary, Landmark, PointOfInterest, ViewPort, ViewStyle, WireLook } from "../../../ui-contract/src/index.ts";
  // The climate comes only when asked for (a quick survey, about half a second); kept per system, body and date.
  const climates = new Map<string, ClimateSummary>();
  const CLIMATES_KEPT = 40;
  // The planet map's places (the survey register's, read with the climate when the map opens); kept per system and body.
  const mapPlaces = new Map<string, { list: Landmark[]; ores: OrePlace[]; made: PointOfInterest[]; measured: boolean }>();
  /** The largest globe the picture draws, CSS pixels: past this a big screen spends its GPU on pixels the eye does not
   * need at world depth (the governor would only take them back). */
  const GLOBE_MAX_PX = 760;
  /** The world's card in the info panel: the card view's own defaults (views/body-card, one column in the panel). */
  const CARD_PARAMS = { columns: 1, prose: true, vocab: "documents/vocab.plain.json", stamps: true };
</script>

<script lang="ts">
  import { exposureScale, liftCss, heldDaySays, hudOn, meteredAt, SKY_LIFT_SAYS, constant, seenFromPresent, weatherDay } from "../../../ui-contract/src/index.ts";
  import { groundThen, starFluxAt, luxOfStar } from "../../../renderer/src/index.ts";
  import { addCard, isStamp, fixDate, globeOfPose, statePort, keepStamp, poseOfGlobe, readShape, R_EARTH_M, R_SUN_M, STAMP_SIDE, stampOf } from "../../../ui-contract/src/index.ts";
  import { globeStats, regimeWords, tableLandmarks, viewOptions, DEFAULT_VIEW, type Globe, type ShownWeather, type Json, type SystemScene, type ViewContext, onMade, readMade, writeMade } from "../../../ui-contract/src/index.ts";
  import { PEN_WORDS, penOf, type Pen } from "../../../chart-grammar/src/pencil.ts";
  import { BODY_CONTROLS, bodyControlsFor, GLOBE_LAT, starLightOf } from "./controls.ts";
  import { untrack } from "svelte";
  import { loadAurora, type AuroraPlan, applyEdits, editableSettings, facingStorm, keepPhoto, listPhotos, LIBRARY, mountGlobe, photograph, readPlaceAndStar, stillSide, TRUE_RELIEF, readFrames, removePhoto, smallBodyShape, type GlobeRun, type RawFrames, type WeatherSystem, type MediaItem, type RecipeDoc, type RecipeEdit, type GlobeRunOptions, type GlobeStatus } from "../../../renderer/src/index.ts";
  import { airOver, dayWeather, wearing, type DayWeather } from "./day-weather.ts";
  import { SHIPPED_RECIPES } from "../../../renderer/src/recipes.ts";
  import BodyCard from "../../body-card/src/BodyCard.svelte";
  import { InfoPanel, onPhone, WeatherCard } from "../../../chart-grammar/src/index.ts";
  import ListenPanel from "../../../sound/src/ListenPanel.svelte";
  import { groundUnder, latLonOf, latLonWords, pickChart, placeOnGlobe, stormAt, stormCard, viewToWorld, type PlaceWeather, type StormMark } from "../../../ui-contract/src/index.ts";
  import StarDisc from "./StarDisc.svelte";
  import SpaceBehind from "./SpaceBehind.svelte";
  import ClimateWhy from "./ClimateWhy.svelte";
  import PlanetMap from "./PlanetMap.svelte";
  import { faceUnder, landmarkOfCave, placesThen, poisFromRecord, type MapOverlay, type OrePlace } from "../../../ui-contract/src/index.ts";
  import BodyTimeline from "./BodyTimeline.svelte";
  import BodyMag from "./BodyMag.svelte";
  import BodyHeat from "./BodyHeat.svelte";
  import BodyRing from "./BodyRing.svelte";
  import { airRead, followDecks, isDecks, loadGround, loadSurface, surfaceKept, type Decks, type Surface } from "./surface.ts";
  import { seasonal, yearOf } from "./ground-season.ts";
  import { onTrue, trueAirs, trueSurfaces } from "./true-store.ts";
  import { eruptionsWorn, wantEruptions } from "./eruptions-worn.ts";
  import { thenLook, wantThen } from "./true-then.ts";
  import { fromSystemScene } from "../../system-3d/src/bodies.ts";

  let { ctx, scene, params, onport }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json>; onport?: (p: ViewPort | null) => void } = $props();

  const ws = $derived(ctx.workspace);
  const subject = $derived(scene.subjects.find((s) => s.address === ws.selection));
  // The picture (UF3): the globe fills the frame's picture, beside the card when the card is open on a wide screen. Until
  // the picture is measured (and in words), the view's own size setting.
  let picW = $state(0);
  let picH = $state(0);
  let cardOpen = $state(!onPhone());
  /** The card's room on the right when it is open beside the picture (InfoPanel is at most 360 px, 12 px in). */
  const cardRoom = $derived(cardOpen && picW >= 900 ? 384 : 0);
  const size = $derived(picW > 0 && picH > 0 ? Math.round(Math.min(GLOBE_MAX_PX, Math.max(160, Math.min(picW - cardRoom - (onPhone() ? 24 : 96), picH - 48)))) : Math.round(Math.min(640, Math.max(160, Number(params.size_px ?? 320)))));

  // Pencil and ink (SV3): on the GM's Edit and Play desks a world the table does not know is drawn in pencil, its globe
  // inside a dotted ring (heard of: a thin solid one), as on the charts. Players never see pencil.
  let pen = $state<Pen>("ink");
  $effect(() => {
    const a = subject?.address;
    void ws.revision;
    const gmDesk = ctx.session.seat.authority === "gm" && (ws.desk === "build" || ws.desk === "run");
    pen = "ink";
    if (!a || !gmDesk) return;
    void tableLandmarks(ctx.session, [a]).then((m) => {
      if (subject?.address === a) pen = penOf(m.get(a));
    });
  });

  // Raw, not a deep proxy: a deep $state wrapped every tile afresh each time `got` was set (its air landing), so the
  // same tiles reached the globe as new objects and the runtime prepared the whole world again, and every sample the
  // facts count read went through a proxy (BodyPicture.svelte keeps its surface raw too).
  let got = $state.raw<Surface | null>(null);
  let loading = $state(false);
  let failed = $state<string | null>(null);
  let gen = 0;
  // Which world `got` is (so a new season of the same world keeps the old picture until the new one is built), and the
  // surface it was last given: `got` is only set again when the picture really changed, so asking again on a revision
  // (a moved clock, a "Go there") never rebuilds the globe or loses its camera.
  let gotFor = "";
  let shown: Surface | null = null;
  const show = (v: Surface | null) => {
    if (v === shown) return;
    shown = v;
    got = v;
  };
  $effect(() => {
    const sub = subject;
    const sys = scene.system;
    // The campaign's clock moving tells the kernel, then bumps the revision: the ground is asked again, and is read
    // again only if the season it draws has changed (PQ15b, ground-season.ts).
    void ws.revision;
    const g = ++gen;
    failed = null;
    const at = sub ? `${sys}|${sub.address}` : "";
    if (at !== gotFor) show(null);
    gotFor = at;
    if (!sub || sub.kind === "star") return;
    const hit = surfaceKept(ctx, sys, sub.address);
    if (hit) show(hit);
    // A world whose air is read and whose ground has nothing seasonal on it is final; any other is asked again.
    if (hit && airRead(ctx, sys, sub.address) && !seasonal(hit.tiles)) return;
    const year = yearOf(untrack(() => scene.subjects), sub.address);
    // The globe draws from the world's own ground as soon as it is read; its air is laid on after (surface.ts).
    loading = !shown;
    if (!hit)
      void loadGround(ctx, sys, sub.address, year).then((v) => {
        if (g !== gen || typeof v === "string" || got) return;
        loading = false;
        show(v);
      });
    void loadSurface(ctx, sys, sub.address, year).then((v) => {
      if (g !== gen) return;
      loading = false;
      if (typeof v === "string") failed = v;
      else show(v);
    });
  });

  // Aurorae (VP-AU5): where they glow from the kernel's field read (read_field's aurora), what colours and how high
  // from the air. The Solar System's own worlds read the measured fixture by name; any other adopted system is read
  // world by world from its facts. Asked once per world, only when True is shown.
  const auroraCache = new Map<string, { plan: AuroraPlan; radius_m: number; holds: [number, number] } | null>();
  let aurora = $state.raw<{ plan: AuroraPlan; radius_m: number; holds: [number, number] } | null>(null);
  // The date in view, days past the present: a storm from the star comes and goes (AU3), so the world is asked about
  // again when the date leaves the days its answer holds for.
  const auroraDay = (): number => seenFromPresent(ws) / constant("day");
  let askAurora: (() => Promise<void>) | null = null;
  $effect(() => {
    const day = auroraDay();
    const h = aurora?.holds;
    if (h && (day < h[0] || day >= h[1])) untrack(() => void askAurora?.());
  });
  $effect(() => {
    const sub = subject;
    const sys = scene.system;
    const air = got?.air;
    const isTrue = shownView.style === "true";
    aurora = null;
    if (!sub || sub.kind === "star" || !got || !isTrue) return;
    let live = true;
    let asking = false;
    askAurora = async () => {
      if (asking) return;
      asking = true;
      try {
        // KR2c: kept by the kernel's key of what the world is drawn from (its air and field are in it).
        const key = `${sys}|${sub.address}|${(await ctx.session.pictureKey?.(sys, sub.address)) ?? ""}`;
        if (!live) return;
        const day = auroraDay();
        const had = auroraCache.get(key);
        if (had === null || (had && day >= had.holds[0] && day < had.holds[1])) return void (aurora = had);
        const v = await loadAurora(ctx.session, sys, sub, { radius_m: air?.radius_m ?? 0, scale_height_m: air?.optics?.scale_height_m, composition: air?.composition }, day);
        if (!live) return;
        auroraCache.set(key, v);
        aurora = v;
      } finally {
        asking = false;
      }
    };
    untrack(() => void askAurora!());
    return () => {
      live = false;
    };
  });

  // "Why?" for the climate (W7a): asked for, never fetched on a click of the world alone.
  let climate = $state<ClimateSummary | null>(null);
  let climateOpen = $state(false);
  let climateBusy = $state(false);
  let climateFailed = $state<string | null>(null);
  let climateBtn = $state<HTMLElement | undefined>();
  // The date a look ahead shows this world at (TP11, world-then.ts), null for today: its climate, ground and look are that date's.
  const fate = $derived(subject ? scene.worlds_then?.[subject.address] : undefined);
  const then = $derived(faceUnder(fate));
  const thenKey = $derived(then?.key ?? "");
  // The world alone, as words: another date brings another scene, which must not shut what is open on this one.
  const worldKey = $derived(`${scene.system}|${subject?.address}`);
  // What the world is read on (ED17): the campaign as last edited, or the open what-if with its changes so far. What was
  // read of the world before an edit, or on the other line, is not shown for this one.
  const lineKey = $derived(ws.branch ? `${ws.branch.id}|${ws.branch.edits.length}` : `${ws.undo.length}|${ws.redo.length}`);
  $effect(() => {
    const key = worldKey;
    untrack(() => {
      climate = climates.get(`${key}|${lineKey}|${thenKey}`) ?? null;
      climateOpen = false;
      climateBusy = false;
      climateFailed = null;
      places = mapPlaces.get(`${key}|${lineKey}`) ?? null;
      mapBusy = false;
      mapFailed = null;
      spot = null;
      storms = null;
    });
  });

  // The standard view controls (rule 12): the style picks the recipe, "seen from" the latitude looked down from.
  const viewed = $derived(viewOptions(bodyControlsFor(subject?.kind), ws.view ?? DEFAULT_VIEW));
  const shownView = $derived(viewed.shown);
  // Composite (XO17): the globe draws Visible only, so a mix of Visible and Mag shows the globe with the field's cut
  // beside it; Mag alone replaces the globe as before.
  const magOn = $derived(viewed.layers.some((l) => l.band === "mag"));
  const globeOn = $derived(viewed.layers.some((l) => l.band !== "mag"));
  // The weather at a pressed place (WX0): any spot on the globe or the planet map, in every style, as one section of
  // the card. It follows the campaign's clock; pressing another place, or off the world, moves or closes it.
  type Spot = { lat: number; lon: number; label?: string; storm?: string };
  let spot = $state.raw<Spot | null>(null);
  let spotRead = $state.raw<{ of: Spot; weather: PlaceWeather } | null>(null);
  let spotFailed = $state<string | null>(null);
  let spotBusy = $state(false);
  let spotGen = 0;
  /** The world's storms on the campaign's day: the marks on the planet map, and what a pressed mark tells. */
  let storms = $state.raw<{ day: number; list: StormMark[] } | null>(null);
  const giant = $derived(!!got && isDecks(got));
  async function campaignDay(): Promise<number> {
    const now = await ctx.session.campaignNow();
    return now.ok ? weatherDay(now.at_s) : 0;
  }
  $effect(() => {
    const sub = subject;
    const sys = scene.system;
    void [ws.revision, ws.time?.now_s];
    if (!overlaid || !sub) return;
    let live = true;
    void (async () => {
      const day = await campaignDay();
      const r = await ctx.session.weather({ want: "systems", system: sys, body: sub.address, day });
      if (live && r.ok) storms = { day, list: r.data as unknown as StormMark[] };
    })();
    return () => {
      live = false;
    };
  });
  // A pressed storm is followed: its place on the new date is where the weather is read.
  $effect(() => {
    const s = storms;
    const of = untrack(() => spot);
    const mark = of?.storm ? s?.list.find((x) => x.id === of.storm) : undefined;
    if (!s || !of || !mark) return;
    const at = stormAt(mark, s.day, untrack(() => giant));
    if (at.lat !== of.lat || at.lon !== of.lon) spot = { ...of, ...at };
  });
  $effect(() => {
    const of = spot;
    const sub = subject;
    const sys = scene.system;
    const ground = of && !giant ? groundUnder(globe, of.lat, of.lon) : null;
    void [ws.revision, ws.time?.now_s];
    const g = ++spotGen;
    spotFailed = null;
    if (!of || !sub) return void ((spotRead = null), (spotBusy = false));
    spotBusy = true;
    void (async () => {
      const r = await readPlaceAndStar(ctx.session, { system: sys, body: sub.address, lat: of.lat, lon: of.lon, day: await campaignDay(), ground });
      if (g !== spotGen) return;
      spotBusy = false;
      if (r.ok) spotRead = { of, weather: r.weather };
      else ((spotRead = null), (spotFailed = r.message));
    })();
  });
  /** What was read for this place, never the last place's figures under the new one's name. A followed storm keeps its last. */
  const spotWeather = $derived(spotRead && spot && (spotRead.of === spot || (spot.storm !== undefined && spotRead.of.storm === spot.storm)) ? spotRead.weather : null);
  function pressPlace(at: Spot | null) {
    spot = at;
    if (at) cardOpen = true;
  }
  const spotStorm = $derived.by(() => {
    const m = spot?.storm ? storms?.list.find((x) => x.id === spot!.storm) : undefined;
    return m && storms ? stormCard(m, storms.day, giant, spotWeather?.solar_day_days) : null;
  });

  // The planet map: one flat map with overlays switched on together (points of interest, climate zones, ocean
  // currents). Opening it reads the climate and the register's places in one quick survey (kept by the kernel).
  let places = $state.raw<{ list: Landmark[]; ores: OrePlace[]; made: PointOfInterest[]; measured: boolean } | null>(null);
  // The map is the World's Chart 2D and the globe its Chart 3D (Alex, 1 Jan 2027), both with these overlays.
  const mapOpen = $derived(!!subject && subject.kind !== "star" && viewed.chartFace === "flat" && globeOn);
  const marked = $derived(!!subject && subject.kind !== "star" && viewed.chartFace === "turned" && globeOn && !magOn);
  const overlaid = $derived(mapOpen || marked);
  let mapBusy = $state(false);
  let mapFailed = $state<string | null>(null);
  let mapOn = $state<MapOverlay[]>(["places", "zones", "currents", "storms"]);
  /** The style the card's "Show the map" was pressed from. */
  let mapFrom: ViewStyle | null = null;
  /** Lay the world flat, or turn it again: the Chart button's own two faces, pressed from the card. */
  function openMap(overlays?: MapOverlay[]) {
    if (overlays) mapOn = overlays;
    if (mapOpen && overlays) return;
    const v = ws.view ?? DEFAULT_VIEW;
    // Back from the map is back to the style it was opened from (True, say), or the turned chart.
    const from = mapOpen ? null : shownView.style;
    ws.pickView?.(mapOpen && mapFrom ? { ...v, style: mapFrom } : pickChart(v, bodyControlsFor(subject?.kind)));
    mapFrom = from;
  }
  // Left any other way, the map forgets where it was opened from.
  $effect(() => {
    if (!mapOpen) mapFrom = null;
  });
  $effect(() => {
    void worldKey;
    if (overlaid && has) untrack(() => void readMap());
  });
  async function readMap() {
    if ((climate && places) || !subject || mapBusy) return;
    mapBusy = true;
    mapFailed = null;
    const failed = await readClimate(true, true);
    if (failed === GONE) return;
    mapBusy = false;
    mapFailed = failed;
  }
  /** The answer to a read whose world is no longer the chosen one. */
  const GONE = "gone";
  /**
   * The chosen world's climate at the date shown (today's, or a look ahead's: TP11), with the map's places when asked;
   * why it could not be read, else null. A date that moved on while it was read is read next, the last one asked for.
   * `pressed`: a person pressed for it, so it goes ahead of the page's own reads. The answer takes milliseconds, but in
   * its turn it waited behind the sky's, the weather's and the picture's (2 s on one core in Chromium, 29 Dec 2026).
   */
  async function readClimate(withPlaces: boolean, pressed = false, afresh = false): Promise<string | null> {
    if (pressed && ctx.session.urgently) return ctx.session.urgently((s) => climateFrom(s, withPlaces));
    return climateFrom(ctx.session, withPlaces, afresh);
  }
  async function climateFrom(session: typeof ctx.session, withPlaces: boolean, afresh = false): Promise<string | null> {
    const sub = subject;
    if (!sub) return GONE;
    const system = scene.system;
    for (;;) {
      const [at, on, under] = [thenKey, lineKey, then?.under];
      const key = `${system}|${sub.address}|${on}|${at}`;
      const needPlaces = withPlaces && (!places || (afresh && !mapPlaces.has(`${system}|${sub.address}|${on}`)));
      const had = climates.get(key);
      if (had && !needPlaces) {
        climate = had;
        return null;
      }
      const r = await session.surveyClimate(system, sub.address, { ...(needPlaces ? { places: 60 } : {}), ...(under ? { under } : {}) });
      // The world's record: hand-made places (NAV5), and whether its ground is measured (L7: no made-up names then).
      const rs = r.ok && needPlaces ? await session.resolvedSystem(system) : null;
      if (ws.selection !== sub.address || scene.system !== system) return GONE;
      if (!r.ok) return r.message;
      climates.set(key, r.climate);
      for (const old of [...climates.keys()].slice(0, Math.max(0, climates.size - CLIMATES_KEPT))) climates.delete(old);
      // An older line's or date's answer never takes the place of the one in front.
      if ((at === thenKey && on === lineKey) || !climates.has(`${system}|${sub.address}|${lineKey}|${thenKey}`)) climate = r.climate;
      if (needPlaces) {
        const facts = (rs?.ok ? rs.result.facts : {}) as Record<string, Record<string, Json>>;
        const f = facts[sub.address] ?? {};
        places = { list: r.places ?? [], ores: r.ores ?? [], made: poisFromRecord(facts, sub.address), measured: f["surface.heights"] !== undefined && f["surface.heights"] !== null };
        const [mapKey, first] = [`${system}|${sub.address}|${on}`, places];
        mapPlaces.set(mapKey, first);
        // The caves it is known for come after: the whole world is searched for them, behind everything else.
        void session.recordCaves({ system, body: sub.address }).then((c) => {
          if (!c.ok || !c.caves.length || mapPlaces.get(mapKey) !== first) return;
          const more = { ...first, list: [...first.list, ...c.caves.map(landmarkOfCave)] };
          mapPlaces.set(mapKey, more);
          if (places === first) places = more;
        });
      }
      if (at === thenKey && on === lineKey) return null;
    }
  }
  // The date moved: whatever shows the climate reads that date's, the last one staying up until it is in.
  let following = false;
  let readOn = untrack(() => lineKey);
  $effect(() => {
    void thenKey;
    const on = lineKey;
    untrack(() => {
      const moved = on !== readOn;
      readOn = on;
      if (!subject || !climate) return;
      // The map's places keep their marks until this line's are in.
      const mine = mapPlaces.get(`${scene.system}|${subject.address}|${on}`);
      if (moved && (mine || !overlaid)) places = mine ?? null;
      if (!(climateOpen || overlaid)) return void (climate = climates.get(`${scene.system}|${subject.address}|${on}|${thenKey}`) ?? null);
      // With its "Why?" open someone is reading the figures: they come first and alone. With the globe's marks they waited for
      // all its places, behind the page's own reads: a what-if just kept showed the climate from before it for over 3 s.
      if (climateOpen) void readClimate(false, true);
      if (following || !overlaid) return;
      following = true;
      void readClimate(true, false, moved && !mine).finally(() => (following = false));
    });
  });
  const globeZones = $derived(marked && !ws.weatherOn && mapOn.includes("zones") ? (climate?.zones ?? null) : null);
  $effect(() => {
    const z = globeZones;
    untrack(() => run)?.setZones(z);
  });
  async function toggleClimate() {
    if (climateOpen) return void (climateOpen = false);
    climateOpen = true;
    if (climate || !subject) return;
    climateBusy = true;
    climateFailed = null;
    const failed = await readClimate(false, true);
    if (failed === GONE) return;
    climateBusy = false;
    climateFailed = failed;
  }

  // The same six tiles keep the same globe: the world's air arriving after its ground (surface.ts, `{ ...ground, air }`)
  // shares the ground's tiles, and a new globe there made the runtime prepare the whole surface again and the facts
  // count it again, a few seconds of a phone's main thread spent drawing what was already drawn (the render check's
  // badge press on the throttled phone waited past 30 s, 3 Dec 2026).
  let lastGlobe: Globe = [];
  // At a look ahead's date the sea stands lower in the same basins, or has left them bare (TP11).
  const sea_left = $derived(then?.under.sea_left ?? 1);
  const t_then_k = $derived(sea_left < 1 ? fate?.t_surface_k && Math.round(fate.t_surface_k) : undefined);
  const ground = $derived(got && (sea_left < 1 && !isDecks(got) ? groundThen(got.tiles, sea_left, t_then_k) : got.tiles));
  const globe = $derived.by<Globe>(() => {
    const next: Globe = ground ? [0, 1, 2, 3, 4, 5].map((f) => ground!.find((t) => t.key.face === f && t.key.level === 0)) : [];
    if (next.length === lastGlobe.length && next.every((t, i) => t === lastGlobe[i])) return lastGlobe;
    return (lastGlobe = next);
  });
  const has = $derived(globe.some((t) => t));
  const stats = $derived(has ? globeStats(globe) : null);
  const epoch = $derived(globe.find((t) => t)?.epoch_myr);
  const pending = $derived([...new Set(globe.flatMap((t) => t?.pending ?? []))]);

  let lon = $state(0);
  /** Turns this view has sent the globe runtime and not yet seen come back, oldest first (not reactive). */
  let sentLons: number[] = [];
  let lat = $state(20);
  const styleRecipe = $derived(shownView.style === "true" ? "true-colour" : String(params.recipe ?? "survey-relief"));
  // Picking a fixed "Seen from" frames the globe afresh, even the one already shown.
  $effect(() => {
    const s = shownView.seen;
    void shownView.framed;
    if (s !== "free") ((lat = GLOBE_LAT[s]), (lon = 0));
  });
  // A world with a storm opens facing its largest one, asked for the same moment as its face (the campaign's now, as
  // true-air.ts `readTrueFace` asks), so a giant's great spot is in view rather than on the far side (coordinator, 3 Dec). Presentation
  // only: once per world, never over a turn or a bookmark's camera.
  let faced = "";
  /** While the storm to face is being read (`data-facing`), so a test turns the globe only once it has settled. */
  let facing = $state(false);
  $effect(() => {
    const sub = subject;
    const sys = scene.system;
    if (!sub) return;
    const key = `${sys}|${sub.address}`;
    untrack(() => {
      if (faced === key) return;
      faced = key;
      if (ws.aim) return;
      const was = [lon, lat];
      facing = true;
      void ctx.session
        .campaignNow()
        .then((now) => {
          const at_s = now.ok ? Number(now.at_s) : undefined;
          return ctx.session.weather({ want: "systems", system: sys, body: sub.address, ...(at_s !== undefined ? { at_s, day: weatherDay(at_s) } : { day: 0 }) });
        })
        .then((r) => {
          if (!r.ok || `${scene.system}|${subject?.address}` !== key || lon !== was[0] || lat !== was[1]) return;
          const f = facingStorm(r.data as unknown as WeatherSystem[]);
          if (!f) return;
          // Its longitude in front; a free view looks straight at it, "tilted" leans toward its hemisphere, and
          // "edge" and "above" keep their own latitude.
          const seen = shownView.seen;
          lon = ((f.lon_deg % 360) + 360) % 360;
          if (seen === "free") lat = Math.max(-90, Math.min(90, f.lat_deg));
          else if (seen === "tilted" && f.lat_deg < 0) lat = -GLOBE_LAT.tilted;
        })
        .catch(() => {})
        .finally(() => (facing = false));
    });
  });
  // PC1: the globe's camera, kept current for a bookmark or postcard made here; a bookmark's camera taken once.
  const radiusM = $derived.by(() => {
    if (got?.air?.radius_m) return got.air.radius_m;
    const f = (k: string) => subject?.facts.find((x) => x.field === k)?.value;
    const re = f("radius_earth");
    const rs = f("radius_sun");
    return typeof re === "number" && re > 0 ? re * R_EARTH_M : typeof rs === "number" && rs > 0 ? rs * R_SUN_M : null;
  });
  // The globe's port (step E): the camera as a pose about the world (turning with it), a pose taken as a turn. The
  // globe keeps its own turn and drag (a turning world, not an orbit camera), so the port is the view's own state.
  const port = statePort({
    pose: () => {
      const addr = subject?.address;
      const r = radiusM;
      return addr && r ? poseOfGlobe(addr, lon, lat, r) : null;
    },
    take: (p) => {
      const addr = subject?.address;
      if (!addr) return "this globe shows no world yet";
      if (p.about !== addr) return `this globe is ${addr}, not ${p.about}`;
      const g = globeOfPose(p);
      lon = ((g.lon % 360) + 360) % 360;
      lat = g.lat;
      return null;
    },
    settled: (level) => {
      const st = gs;
      const rough = !!st && st.frames > 0;
      if (level === "rough" || !rough) return rough;
      const proper = has && !facing;
      if (level === "proper" || !proper) return proper;
      return st!.rest === "sharp" || (st!.backend === "canvas2d" && st!.rest !== "moving");
    },
  });
  $effect(() => {
    const cb = onport;
    untrack(() => cb?.(port));
    return () => untrack(() => cb?.(null));
  });
  // A bookmark's camera (the workspace's `aim`) through the port, cleared once taken; the camera kept current for a
  // bookmark or postcard made here.
  $effect(() => {
    const a = ws.aim;
    const addr = subject?.address;
    if (!a || !addr || a.about !== addr) return;
    untrack(() => void port.aim(a).then((r) => r.ok && ws.aim === a && (ws.aim = null)));
  });
  $effect(() => {
    void [subject?.address, lon, lat, radiusM];
    untrack(() => {
      port.changed();
      ws.camera = port.pose();
    });
    return () => untrack(() => (ws.camera = null));
  });
  // The globe read or a storm faced: a wait on "proper" may be over (changed() checks the waits too).
  $effect(() => {
    void [has, facing];
    untrack(() => port.changed());
  });
  let host = $state<HTMLElement | undefined>();
  let run: GlobeRun | null = null;
  let gs = $state<GlobeStatus | null>(null);
  let badgeOpen = $state(false);
  // The user's own choices on this device, over the view's settings (the probe can be overridden: rendering report 6.2).
  let ovRecipe = $state<string | null>(null);
  let ovTier = $state<string | null>(null);
  let ovSpin = $state<boolean | null>(null);
  // R4: recipes the user edited. A look, never in the kernel; kept on this device and with the campaign (made.ts).
  const loadMine = (): RecipeDoc[] => readMade("recipes") as unknown as RecipeDoc[];
  let mine = $state<RecipeDoc[]>(loadMine());
  $effect(() => onMade((k) => k === "recipes" && (mine = loadMine())));
  let editing = $state(false);
  let edits = $state<RecipeEdit[]>([]);
  let editName = $state("");
  const registry = $derived<RecipeDoc[]>([...SHIPPED_RECIPES, ...mine]);
  const baseRecipe = $derived(registry.find((r) => r.id === (ovRecipe ?? styleRecipe)) ?? SHIPPED_RECIPES[0]!);
  const draft = $derived(editing && edits.length ? applyEdits(baseRecipe, editName.trim() && editName.trim() !== baseRecipe.name ? [...edits, { op: "name", name: editName.trim() }] : edits, { library: LIBRARY, pixels: size * size, budget_ms: Number(params.budget_ms ?? 33.3), id: baseRecipe.derived_from ? baseRecipe.id : `${baseRecipe.id}-mine-${mine.length + 1}` }) : null);
  function setEdit(use: string, param: string, value: number | string) {
    edits = [...edits.filter((e) => !(e.op === "set" && e.use === use && e.param === param)), { op: "set", use, param, value }];
  }
  function keepDraft() {
    const d = draft;
    if (!d?.ok) return;
    mine = [...mine.filter((r) => r.id !== d.doc.id), d.doc];
    writeMade("recipes", $state.snapshot(mine)); // when storage refuses, kept for this page only
    ovRecipe = d.doc.id;
    editing = false;
    edits = [];
  }
  function forget(id: string) {
    mine = mine.filter((r) => r.id !== id);
    writeMade("recipes", $state.snapshot(mine));
    if (ovRecipe === id) ovRecipe = null;
  }

  // RW16a: a body below the round size is drawn as its own lump on the globe, the same lump system True draws
  // (kernel `small_shape` from its address); a round body stays a sphere. Every tier draws it, the canvas one too.
  let lumpOf = $state<{ address: string; shape: ReturnType<typeof smallBodyShape> | null } | null>(null);
  $effect(() => {
    const sub = subject;
    const sys = scene.system;
    if (!sub || lumpOf?.address === sub.address) return;
    untrack(() =>
      void readShape(ctx.session, sys, sub).then((f) => {
        if (subject?.address !== sub.address) return;
        lumpOf = { address: sub.address, shape: f ? smallBodyShape(f, sub.address) : null };
      }),
    );
  });
  const lump = $derived(lumpOf && lumpOf.address === subject?.address ? lumpOf.shape : null);
  // The camera (camera.ts): an incident meter's reading, a grey card face-on in the star's light at this world, sets
  // auto's shutter time; compensation and Manual scale the globe's exposure from it. Read once per world.
  let starLux = $state<{ address: string; on: string; lux: number } | null>(null);
  $effect(() => {
    const sub = subject;
    const sys = scene.system;
    const on = lineKey;
    if (!sub || (starLux?.address === sub.address && starLux.on === on)) return;
    untrack(() =>
      void ctx.session.resolvedSystem(sys).then((rs) => {
        if (subject?.address !== sub.address || on !== lineKey) return;
        const star = rs.ok ? starFluxAt((rs as { result: { facts: Record<string, Record<string, unknown>> } }).result.facts, sub.address) : null;
        starLux = { address: sub.address, on, lux: star ? luxOfStar(star) : 0 };
      }),
    );
  });
  // The camera's meter: an incident reading in the star's light at the world (auto's shutter and the eye's picture).
  const metered = $derived(starLux && starLux.address === subject?.address && starLux.lux > 0 ? meteredAt((0.18 * starLux.lux) / Math.PI) : null);
  const exposureNow = $derived(shownView.style === "true" ? exposureScale(shownView.camera, metered?.auto_s, metered?.eye_scale) : 1);
  $effect(() => {
    const m = shownView.style === "true" ? metered : null;
    untrack(() => (ctx.workspace.metered = m));
    return () => untrack(() => (ctx.workspace.metered = null));
  });
  const runOpts = $derived({
    registry: draft?.ok ? [...registry.filter((r) => r.id !== draft.doc.id), draft.doc] : registry,
    library: LIBRARY,
    recipe: draft?.ok ? draft.doc.id : (ovRecipe ?? styleRecipe),
    tier: (ovTier ?? String(params.tier ?? "auto")) as GlobeRunOptions["tier"],
    // One relief rule (WP4): True draws true slopes unless the person turns relief up; the survey styles keep their raised default.
    knobs: { relief: Number(params.relief ?? ((ovRecipe ?? styleRecipe) === "true-colour" ? TRUE_RELIEF : 0.5)), detail: Number(params.detail ?? 0.5) },
    budget_ms: Number(params.budget_ms ?? 33.3),
    governor: params.governor !== false,
    spin: ovSpin ?? params.spin === true,
    size_px: size,
    label: subject?.label ?? "",
    air: got?.air ?? null,
    aurora: aurora ? { ...aurora, exposure: shownView.exposure === "long" ? "long" : shownView.camera.mode === "eye" ? "eye" : "camera" } as const : null,
    exposure_scale: exposureNow,
    grade: shownView.grade,
    shape: lump,
    wire: wireOf(shownView.style === "wireframe" ? shownView.wire : null, host),
    // The HUD's Grid and scale rings (design 19.3, World): the graticule over every style by the one tick.
    grid: subject?.kind !== "star" && hudOn(BODY_CONTROLS, ws.view ?? DEFAULT_VIEW, shownView.hud, "scale"),
  });
  /** Wireframe (WF2): the look and the chart's inks for the globe drawn as lines (globe-scene.ts, globe-wire.ts). */
  function wireOf(look: WireLook | null, el: HTMLElement | undefined): GlobeRunOptions["wire"] {
    if (!look || !el) return null;
    const cs = getComputedStyle(el);
    const t = (n: string, f: string) => cs.getPropertyValue(n).trim() || cs.getPropertyValue(f).trim() || cs.color;
    return { look, line: t("--sse-ink", "--sse-ink"), ground: t("--sse-ground", "--sse-ground-raised"), coast: t("--sse-accent", "--sse-ink"), faint: t("--sse-ink-faint", "--sse-ink-muted") };
  }
  // Time lapse (R6): the kernel's surface_frames for this world, played on the same globe. `lapse` is the API the
  // chart room's timeline (BodyTimeline) drives; it is reactive, so a scrubber follows changes made anywhere.
  type Lapse = {
    loaded: boolean;
    loading: boolean;
    error: string | null;
    layer: string;
    t_myr: number;
    layers: ReturnType<GlobeRun["layers"]>;
    frames: ReturnType<GlobeRun["frames"]>;
    load(): Promise<void>;
    close(): void;
    setLayer(id: string): void;
    setTime(t_myr: number): void;
    pick(lon_deg: number, lat_deg: number): ReturnType<GlobeRun["pick"]>;
    /** Turn the globe to face a point (a clicked event mark brings its place into view). */
    view(lon_deg: number, lat_deg: number): void;
  };
  let lapseData: RawFrames | null = null;
  let lapseKey = "";
  const lapse: Lapse = $state({
    loaded: false,
    loading: false,
    error: null,
    layer: "land",
    t_myr: 0,
    layers: [],
    frames: { times: [], events: [], iceAges: null },
    async load() {
      const sub = subject;
      if (!sub || lapse.loading) return;
      const key = `${worldKey}|${lineKey}`;
      lapse.loading = true;
      lapse.error = null;
      const r = await ctx.session.surfaceFrames({ system: scene.system, body: sub.address, detail: "orbit" });
      lapse.loading = false;
      if (key !== `${worldKey}|${lineKey}`) return;
      if (!r.ok) return void (lapse.error = r.message);
      lapseData = r.frames as unknown as RawFrames;
      lapseKey = key;
      attachLapse();
    },
    close() {
      lapseData = null;
      lapseKey = "";
      lapse.loaded = false;
      run?.setTimeLapse(null);
    },
    setLayer(id: string) {
      lapse.layer = id;
      run?.setLayer(id);
    },
    setTime(t: number) {
      lapse.t_myr = t;
      run?.setTime(t);
    },
    pick: (lo: number, la: number) => run?.pick(lo, la) ?? null,
    view(lo: number, la: number) {
      lon = ((lo % 360) + 360) % 360;
      lat = Math.max(-90, Math.min(90, la));
    },
  });
  /** Hand the loaded frames to the current globe runtime (again after the globe remounts). */
  function attachLapse() {
    const r = run;
    if (!r || !lapseData) return;
    r.setTimeLapse(readFrames(lapseData));
    lapse.layers = r.layers();
    lapse.frames = r.frames();
    const times = lapse.frames.times;
    if (!lapse.loaded) lapse.t_myr = times[times.length - 1] ?? 0;
    r.setLayer(lapse.layer);
    r.setTime(lapse.t_myr);
    lapse.loaded = true;
  }
  // A different world, or an edit to what it is read on, closes the time lapse.
  $effect(() => {
    const key = `${worldKey}|${lineKey}`;
    if (untrack(() => lapseKey) && key !== untrack(() => lapseKey)) untrack(() => lapse.close());
  });

  // Weather (R2b): today's clouds and haze from the kernel's weather op, on the campaign's day. `weather` is reactive,
  // like `lapse`, so the chart room's controls can drive it; a time lapse shows its own past instead.
  type Weather = { on: boolean; loading: boolean; error: string | null; day: number | null; show(): Promise<void>; hide(): void };
  let wxKey = "";
  let wxData: DayWeather | null = null;
  const weather: Weather = $state({
    on: false,
    loading: false,
    error: null,
    day: null,
    async show() {
      const sub = subject;
      if (!sub || weather.loading) return;
      const key = `${scene.system}|${sub.address}`;
      weather.loading = true;
      weather.error = null;
      const now = await ctx.session.campaignNow();
      const at_s = now.ok ? Number(now.at_s) : undefined;
      const day = at_s !== undefined ? weatherDay(at_s) : 0;
      const at = { day, ...(at_s !== undefined ? { at_s } : {}) };
      const got = await dayWeather(ctx.session, scene.system, sub.address, at);
      weather.loading = false;
      if (key !== `${scene.system}|${subject?.address}`) return;
      if (typeof got === "string") return void (weather.error = got);
      wxData = got;
      // The date it was read for: what a postcard keeps, to draw the same weather again.
      ws.weatherOn = at;
      wxKey = key;
      weather.day = day;
      weather.on = true;
      run?.setWeather(wxData);
    },
    hide() {
      wxData = null;
      ws.weatherOn = null;
      wxKey = "";
      weather.on = false;
      weather.day = null;
      run?.setWeather(null);
    },
  });
  // Nothing draws it once this view has gone.
  $effect(() => () => void (ws.weatherOn = null));
  $effect(() => {
    const key = `${scene.system}|${subject?.address}`;
    if (untrack(() => wxKey) && key !== untrack(() => wxKey)) untrack(() => weather.hide());
  });

  // A giant wears its cloud decks, the same True face as the system chart (VP3 part 3), not its tiles' grey.
  let decks = $state<Decks | null>(null);
  const faceOf = (d: Decks | null) => (d ? { tex: d.tex, ...(d.flow ? { flow: d.flow } : {}) } : null);
  $effect(() => {
    const sub = subject;
    const sys = scene.system;
    const s = got;
    decks = null;
    if (!sub || !s || !isDecks(s)) return;
    return followDecks(untrack(() => ctx), sys, sub.address, untrack(() => sub.label ?? sub.address), (v) => {
      if (subject?.address === sub.address && scene.system === sys) decks = v;
    });
  });
  $effect(() => {
    const d = decks;
    untrack(() => run)?.setFace(faceOf(d));
  });

  // True wears the shared store's look when the store has this world (the system view and the card's globe fill it):
  // its stained and finer ground, clouds, air and rings, so the main globe and the card's are one picture (world stage
  // step C; Alex 2 Dec, "should be identical"). Until then True is worn from this view's own tiles.
  const trueKey = $derived(subject ? `${scene.system}|${subject.address}` : "");
  let trueVersion = $state(0);
  let globeRun = $state.raw<GlobeRun | null>(null);
  $effect(() => {
    const k = trueKey;
    if (!k) return;
    return onTrue(k, () => trueVersion++);
  });
  // This world as the system view and the card's globe read it from the scene: its rings and its radius, which the
  // rings are drawn in units of (the card's globe takes the same, so the two are one picture).
  const seenBody = $derived(subject ? fromSystemScene(scene, () => null as never).find((b) => b.id === subject!.address) : undefined);
  $effect(() => {
    const [at, a] = [scene, subject?.address];
    void thenKey;
    if (a) untrack(() => wantThen(ctx, at, a));
  });
  // VE2: its volcanoes at the date in view, once its ground is here.
  $effect(() => {
    void trueVersion;
    const [sys, a, tm] = [scene.system, subject?.address, ws.time?.view_s];
    void tm;
    const grounded = !!got && !giant;
    if (a) untrack(() => wantEruptions(ctx, sys, a, grounded));
  });
  $effect(() => {
    void trueVersion;
    const dated = subject ? thenLook(scene, subject.address) : null;
    const r = globeRun;
    const k = trueKey;
    const ringed = seenBody;
    const radius_m = ringed?.radius_m ?? radiusM ?? undefined;
    if (!r) return;
    untrack(() => {
      const t = dated ? dated.surface : trueSurfaces.get(k);
      const a = dated ? dated.air : trueAirs.get(k);
      const stored = t && typeof t !== "string" ? t : null;
      const erupts = !dated && subject ? eruptionsWorn(scene, subject.address) : null;
      r.setTrueLook(
        stored || ringed?.rings || erupts
          ? {
              key: k,
              star: false,
              // Seen only where no face covers it: the theme's faint ink, as the main view's.
              colour: (host && (getComputedStyle(host).getPropertyValue("--sse-ink-faint").trim() || getComputedStyle(host).getPropertyValue("--sse-ink-muted").trim())) || "grey",
              ...(radius_m ? { radius_m } : {}),
              ...(a?.ground && a.clouds ? { surface: a.ground, clouds: a.clouds, cloudsNext: a.cloudsNext ?? null, cloudsAt_s: 0 } : stored ? { surface: stored } : {}),
              ...(a?.air ? { air: a.air } : {}),
              ...(a?.flatten ? { flatten: a.flatten } : {}),
              ...(ringed?.rings ? { rings: ringed.rings, ...(ringed.ring_kernel ? { ring_kernel: ringed.ring_kernel } : {}) } : {}),
              ...(erupts ? { eruptions: erupts } : {}),
            }
          : null,
      );
    });
  });
  // One runtime per globe element; settings and turns are passed to it.
  $effect(() => {
    const h = host;
    if (!h) return;
    const r = mountGlobe(h, untrack(() => runOpts), (st) => {
      gs = st;
      port.drew();
      // Only a turn the runtime made itself (its spin) comes back: a late echo of any turn this view sent must not undo
      // a newer one (two quick key presses lost the second). The runtime can repeat its last status after a newer turn
      // is sent but before it is drawn, so every sent turn not yet seen back is remembered, not only the last.
      // The newest echo seen is kept too: the runtime can repeat it while a newer turn is still on its way, and that
      // repeat must not undo the newer turn either (seen on CI: two Shift+ArrowRight presses read 45, not 90).
      const echo = sentLons.indexOf(st.lon);
      if (echo >= 0) sentLons = sentLons.slice(echo);
      else if (st.lon !== lon) lon = st.lon;
    });
    run = r;
    globeRun = r;
    // What this view already holds goes to the new runtime now. The setGlobe and setView effects below read `run`
    // untracked, so when the globe was read (or the camera aimed, "Go there") before this element mounted, they ran once
    // with no runtime and never again: the globe never drew (PR 927 on CI: hidden globe, no tier, every run), or its
    // first frame echoed the runtime's own start camera back over the aimed one. The view goes first, then the globe.
    // The globe handover also runs only when the picture changes (PQ15b), so it may never run again for this runtime.
    untrack(() => {
      sentLons = [...sentLons.slice(-15), lon];
      r.setView(lon, lat);
      if (has) r.setGlobe(globe);
    });
    untrack(() => attachLapse());
    if (wxData) r.setWeather(wxData);
    const z0 = untrack(() => globeZones);
    if (z0) r.setZones(z0);
    // Read untracked: a giant's better face (its coloured decks first, then its storms and stirring) goes to this
    // runtime by the decks effect above; read here tracked, each one tore the globe down and built it again, a blank
    // frame each time (9 Dec 2026).
    const d0 = untrack(() => decks);
    if (d0) r.setFace(faceOf(d0));
    return () => {
      r.dispose();
      run = null;
      globeRun = null;
      gs = null;
    };
  });
  $effect(() => {
    const o = runOpts;
    untrack(() => run)?.update(o);
  });
  $effect(() => {
    const g = globe;
    if (has) untrack(() => run)?.setGlobe(g);
  });
  $effect(() => {
    const lo = lon;
    const la = lat;
    const st = untrack(() => gs);
    if (st && st.lon === lo && st.lat === la) return;
    sentLons = [...sentLons.slice(-15), lo];
    untrack(() => run)?.setView(lo, la);
  });
  // R3: take a photograph (the still tier, off screen), keep it on this device, save it as a PNG.
  let shooting = $state<string | null>(null);
  let shotNote = $state<string | null>(null);
  // PC3, and since 30 Nov part of Take a postcard: a bookmark here with its camera and the date fixed, kept
  // with the campaign's bookmarks (one store); its stamp is kept on this device.
  let lastShot = $state<{ canvas: HTMLCanvasElement; address: string } | null>(null);
  let keptAsPostcard = $state<string | null>(null);
  function keepAsPostcard() {
    const shot = lastShot;
    if (!shot || !ws.postcardHere || !ws.camera) return;
    const s = stampOf(shot.canvas, STAMP_SIDE);
    // The stamp rides on the card, so it is saved with the campaign (FC1b); the device copy is a quick cache.
    // The weather on the globe goes with the card by its date (`weatherOn`), so the front is drawn with it again.
    const b = { ...ws.postcardHere(), ...(s && isStamp(s) ? { stamp: s } : {}) };
    ws.bookmarks = addCard(ws.bookmarks ?? [], b);
    if (s) keepStamp(b.scope, b.id, s);
    keptAsPostcard = `Kept as the postcard "${b.name}". Postcards are on the rail under Look.`;
  }
  let photos = $state<{ item: MediaItem; url: string }[]>([]);
  $effect(() => {
    const a = subject?.address;
    if (!a) return;
    let live = true;
    void listPhotos(a).then((l) => {
      if (!live) return;
      for (const p of untrack(() => photos)) URL.revokeObjectURL(p.url);
      photos = l.map((item) => ({ item, url: URL.createObjectURL(item.png) }));
    });
    return () => {
      live = false;
    };
  });
  const stamp = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");
  async function takePhoto() {
    const s = subject;
    if (!s || shooting) return;
    shotNote = null;
    // Pressed before the world's ground has arrived (a first visit on a slow device): wait for it rather than drop
    // the press, which left the button looking ready and nothing happening.
    if (!has) {
      shooting = "Waiting for the ground…";
      const until = performance.now() + 60_000;
      while (!has && subject === s && performance.now() < until) await new Promise((r) => setTimeout(r, 100));
      if (!has || subject !== s) {
        shooting = null;
        shotNote = subject === s ? "No postcard: the world's ground did not arrive in a minute. Try again in a moment." : null;
        return;
      }
    }
    shooting = "Starting…";
    // The live globe holds still while the photograph is drawn off screen, so the two do not share a slow device's time.
    const live = run;
    live?.hold(true);
    try {
      const o = runOpts;
      const worn = weather.on ? wxData : null;
      const ready = (g: Globe, c: string, x: number) => run?.preparedFor(g, c, x) ?? null;
      const shot = await photograph({ registry: o.registry, library: o.library, recipe: o.recipe, knobs: o.knobs, globe, air: worn ? airOver(worn, o.air ?? null) : o.air, aurora: o.aurora, exposure_scale: o.exposure_scale, grade: o.grade, label: s.label, lon, lat, size: stillSide(), frames: 16, prepared: worn ? wearing(worn, ready) : ready, onProgress: (d, n) => (shooting = `Refining ${d} of ${n}…`) });
      const png = await new Promise<Blob>((res, rej) => shot.canvas.toBlob((b) => (b ? res(b) : rej(new Error("the browser would not encode the picture"))), "image/png"));
      const now = new Date();
      const caption = `${s.label}, centred on ${lat.toFixed(0)}° ${lon.toFixed(0)}°. ${shot.note} Made in ${(shot.ms / 1000).toFixed(1)} s.`;
      const item: MediaItem = { id: `${s.address}@${now.getTime()}`, title: `${s.label} ${stamp(now)}`, subject: s.address, caption, created: now.toISOString(), png, width: shot.canvas.width, height: shot.canvas.height };
      const where = await keepPhoto(item);
      photos = [{ item, url: URL.createObjectURL(png) }, ...photos];
      lastShot = { canvas: shot.canvas, address: s.address };
      keptAsPostcard = null;
      shotNote = `${caption} ${where === "device" ? "Kept on this device." : "This browser will not keep it after the page closes: save it."}`;
      // A postcard is the one carrier of a picture and where, when and how it was taken (Alex, 30 Nov 2026: "A
      // postcard is just a sent photo"): one press takes it and keeps it as a postcard.
      keepAsPostcard();
      if (!keptAsPostcard) shotNote += " It could not be made a postcard here: no place and camera to fix it to.";
    } catch (e) {
      shotNote = `No postcard: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      live?.hold(false);
      shooting = null;
    }
  }
  async function dropPhoto(id: string) {
    await removePhoto(id);
    const gone = photos.find((p) => p.item.id === id);
    if (gone) URL.revokeObjectURL(gone.url);
    photos = photos.filter((p) => p.item.id !== id);
  }
  const fileName = (m: MediaItem) => `${m.title.replace(/[^A-Za-z0-9 _-]+/g, "").replace(/ +/g, "-")}.png`;
  const tierChoices: [string, string][] = [["auto", "This device's choice"], ["gpu-high", "GPU, high"], ["gpu-basic", "GPU"], ["canvas", "2D canvas"], ["text", "Words only"]];
  const tierWords: Record<string, string> = { still: "Photograph", "gpu-high": "GPU high", "gpu-basic": "GPU", canvas: "Canvas", text: "Text" };

  let drag: { x: number; y: number; lon: number; lat: number } | null = null;
  function down(e: PointerEvent) {
    drag = { x: e.clientX, y: e.clientY, lon, lat };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events have no live pointer; dragging still works without capture.
    }
  }
  /** A press that did not turn the globe asks for the weather where it landed. */
  function up(e: PointerEvent) {
    const d = drag;
    drag = null;
    if (!d || Math.abs(e.clientY - d.y) + Math.abs(e.clientX - d.x) > 3) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const half = (r.width / 2) * (gs?.radius_share || 1);
    const dir = half > 0 ? viewToWorld((e.clientX - r.left - r.width / 2) / half, (r.top + r.height / 2 - e.clientY) / half, lon, lat) : null;
    pressPlace(dir ? latLonOf(dir) : null);
  }
  /** Where the pressed place shows on the globe's picture, CSS pixels from its middle; null on the far side. */
  const spotAt = $derived.by(() => {
    const at = spot ? placeOnGlobe(spot.lat, spot.lon, gs?.lon ?? lon, gs?.lat ?? lat) : null;
    const half = (size / 2) * (gs?.radius_share || 1);
    return at ? { x: at.x * half, y: -at.y * half } : null;
  });
  function move(e: PointerEvent) {
    if (!drag) return;
    if (Math.abs(e.clientY - drag.y) + Math.abs(e.clientX - drag.x) > 3 && shownView.seen !== "free") ws.turned?.();
    const k = 180 / size;
    lon = (((drag.lon - (e.clientX - drag.x) * k) % 360) + 360) % 360;
    lat = Math.max(-90, Math.min(90, drag.lat + (e.clientY - drag.y) * k));
  }
  function key(e: KeyboardEvent) {
    const step = e.shiftKey ? 45 : 15;
    if (e.key === "ArrowLeft") lon = (lon + 360 - step) % 360;
    else if (e.key === "ArrowRight") lon = (lon + step) % 360;
    else if (e.key === "ArrowUp") (ws.turned?.(), (lat = Math.min(90, lat + step)));
    else if (e.key === "ArrowDown") (ws.turned?.(), (lat = Math.max(-90, lat - step)));
    else if (e.key === "Enter" || e.key === " ") pressPlace({ lat, lon });
    else return;
    e.preventDefault();
  }

  const pct = (x: number) => (x >= 0.995 ? "all" : x < 0.005 ? "none" : `${Math.round(x * 100)}%`);
  const km = (m: number) => (m < 0 ? "−" : "") + (Math.abs(m) >= 1000 ? `${(Math.abs(m) / 1000).toFixed(1)} km` : `${Math.round(Math.abs(m))} m`);
  const coverWords: Record<string, string> = { water: "under water", magma: "under magma", hydrocarbon: "under hydrocarbon seas", ice: "under ice" };
  const covers = $derived(stats ? Object.entries(stats.covered).filter(([k, v]) => k !== "none" && v > 0).sort((a, b) => b[1] - a[1]) : []);
  const summary = $derived.by(() => {
    if (!stats || !subject) return "";
    const parts = covers.length ? covers.map(([k, v]) => `${pct(v)} ${coverWords[k] ?? k}`) : ["no surface liquid"];
    const mats = stats.materials.slice(0, 3).map(([m, v]) => `${m} ${pct(v)}`);
    return `${subject.label}: ${parts.join(", ")}. Ground from ${km(stats.lowest_m)} to ${km(stats.highest_m)}.${mats.length ? ` Bare ground: ${mats.join(", ")}.` : ""}`;
  });
  const status = $derived(!subject ? "none" : subject.kind === "star" ? "star" : loading ? "loading" : has ? subject.address : "no-surface");

  // The frame (UF3): the words line, the scale bar (the globe is seen straight on, so one scale holds across it; none
  // over the planet map or the field's cut alone), Home, and the campaign's own clock in the time bar's place.
  const globeShown = $derived(has && globeOn && !mapOpen && subject?.kind !== "star");
  const mPerPx = $derived(globeShown && radiusM && gs && gs.radius_share > 0 ? radiusM / ((size / 2) * gs.radius_share) : null);
  const frameWords = $derived.by(() => {
    if (!subject) return "Pick a world to see its globe: the World cell opens the system's list.";
    if (subject.kind === "star") return `${subject.label}: its disc in ${starLightOf(shownView.band) === "xray" ? "X-rays" : "visible light"}, from the kernel's reading of its activity.`;
    if (loading) return `Building the surface of ${subject.label}…`;
    if (!has) return `No surface for ${subject.label} yet. ${failed ?? "The kernel builds surfaces for systems in the campaign."}`;
    if (mapOpen) return `Map of ${subject.label}: its whole surface laid flat, with the overlays chosen on the map.`;
    const drawn = gs ? ` Drawn on ${tierWords[gs.tier] ?? gs.tier}${gs.badge.reduced ? `, ${gs.badge.short}` : ""}.` : "";
    const lift = shownView.style === "true" && shownView.sky && shownView.skyLight === "lifted" ? ` ${SKY_LIFT_SAYS}` : "";
    return `${summary}${drawn}${lift}`;
  });
  const goHome = () => {
    const s = shownView.seen;
    lon = 0;
    lat = s === "free" ? 20 : GLOBE_LAT[s];
  };
  $effect(() => {
    ctx.workspace.frame = { words: frameWords, refining: loading || facing, m_per_px: mPerPx, time: null, campaignClock: true, home: goHome };
  });
  $effect(() => () => {
    ctx.workspace.frame = null;
  });
  // A day set by hand is kept, and the tides' own time said beside it.
  const heldDay = $derived(heldDaySays(got?.held_from_lock_s, subject?.kind === "moon" ? "moon" : "rock"));
  const kindWord = $derived(!subject ? "World" : subject.kind === "star" ? "Star" : subject.kind === "moon" ? "Moon" : "World");
</script>

<!-- The world's overlays, on the flat map or over the turned globe: one drawing. -->
{#snippet marks(round: { lon: number; lat: number; size: number; radius: number } | null)}
  {#if subject}<PlanetMap globe={globe} {climate} places={places ? (then ? placesThen(places.list, climate?.zones) : places.list) : null} ores={places?.ores ?? []} made={places?.made ?? []} measured={places?.measured ?? false} bind:on={mapOn} label={subject.label} storms={then ? [] : (storms?.list ?? [])} day={storms?.day ?? 0} {giant} mark={spot} onpress={pressPlace} {round} />{/if}
{/snippet}

<div class="body" data-body={status}>
  <div class="picture" bind:clientWidth={picW} bind:clientHeight={picH}>
    {#if subject && subject.kind !== "star" && has && globeOn && shownView.style === "true" && picW > 0}
      <!-- True: black space with the sky's stars behind the world, turning with it (Alex, 2 Dec), across the whole
           picture (UF3), centred on the globe: it runs on under the card, whose room is to the right. -->
      <div class="space-at" style:left="-{cardRoom}px" style:width="{picW + cardRoom}px">
        <SpaceBehind {ctx} system={scene.system} lon={gs?.lon ?? lon} lat={gs?.lat ?? lat} {size} width={picW + cardRoom} height={picH} ready={(gs?.frames ?? 0) > 0} light={shownView.skyLight} exposure={exposureNow} stars={shownView.sky} behind={shownView.behind} lift={liftCss(shownView.grade)} axes={subject.orbit?.axes ?? null} />
      </div>
    {/if}
    <div class="centre" class:one={!magOn} style:right="{cardRoom}px">
      {#if !subject}
        <p class="note">Pick a world on the chart to see its globe.</p>
      {:else if subject.kind === "star"}
        <StarDisc {ctx} {scene} address={subject.address} label={subject.label} {size} light={starLightOf(shownView.band)} />
      {:else}
        <div class="globe" class:hidden={!globeOn} class:pencil={pen === "pencil"} class:heard={pen === "heard"} class:in-space={has && shownView.style === "true"} style:width="{size}px" style:height="{size}px" data-pen={pen} data-wire={shownView.style === "wireframe" ? shownView.wire : undefined}>
          {#if loading}
            <p class="note">Building the surface of {subject.label}… (about a second)</p>
          {:else if has}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a turnable globe: keys and drag, named by its label) -->
            <div
              class="surface"
              bind:this={host}
              role="application"
              aria-roledescription="globe"
              tabindex="0"
              aria-label={`Globe of ${subject.label}. ${summary} ${gs?.narration ?? ""} Drag or use the arrow keys to turn it; press a place, or Enter for the middle, for its weather.`}
              data-lon={Math.round(lon)}
              data-facing={facing ? "" : undefined}
              data-lat={Math.round(lat)}
              data-tier={gs?.tier ?? ""}
              data-backend={gs?.backend ?? ""}
              data-level={gs?.level ?? 0}
              data-max={gs?.max ?? 0}
              data-recipe={gs?.recipe ?? ""}
              data-frame-ms={gs && Number.isFinite(gs.ewma_ms) ? gs.ewma_ms.toFixed(1) : ""}
              data-budget-ms={gs?.budget_ms ?? ""}
              data-frames={gs?.frames ?? 0}
              data-work-ms={gs ? gs.work_ms.toFixed(1) : ""}
              onpointerdown={down}
              onpointermove={move}
              onpointerup={up}
              onpointercancel={() => (drag = null)}
              onkeydown={key}
            >
              {#if gs?.tier === "text"}
                <p class="words" data-narration>{gs.narration}</p>
              {/if}
            </div>
            {#if spotAt}<span class="spot" data-weather-mark style:left="calc(50% + {spotAt.x}px)" style:top="calc(50% + {spotAt.y}px)"></span>{/if}
          {:else}
            <p class="note" data-why>
              No surface for {subject.label} yet.
              {failed ? failed : "The kernel builds surfaces for systems in the campaign: grow or import one with Make, then open it here."}
            </p>
          {/if}
        </div>
        <!-- The Mag layer (MF14b): the field's Chart cut, its words and a why for every part, when Band is Mag. -->
        <BodyMag session={ctx.session} system={scene.system} name={subject.label} tier={gs?.tier ?? "gpu-basic"} depth={ws.depth ?? "science"} size={size} on={magOn} />
      {/if}
    </div>
    {#if marked && has && gs && gs.tier !== "text"}
      <div class="marks-at" style:right="{cardRoom}px">{@render marks({ lon: gs.lon ?? lon, lat: gs.lat ?? lat, size, radius: (size / 2) * (gs.radius_share || 1) })}</div>
    {/if}
    {#if subject && subject.kind !== "star" && mapOpen && stats}
      <!-- The planet map in the picture's place (Alex 15 Dec: "The whole map being bigger would be nice"); the globe stays built under it. -->
      <div class="planet-map" style:right="{cardRoom + 12}px" data-map-picture>
        <button type="button" class="link back" data-map-close onclick={() => openMap()}>Back to the globe</button>
        {@render marks(null)}
      </div>
    {/if}
  </div>
  <div class="card-at">
    <InfoPanel kind={kindWord} name={subject?.label ?? "No world chosen"} open={cardOpen} onopen={(o) => (cardOpen = o)}>
      {#if spot}
        <WeatherCard follow where={spot.label ?? latLonWords(spot.lat, spot.lon)} weather={spotWeather} busy={spotBusy} failed={spotFailed} storm={spotStorm} onclose={() => pressPlace(null)} />
        {#if subject}<ListenPanel reads={ctx.session} system={scene.system} body={subject.address} lat={spot.lat} lon={spot.lon} day={campaignDay} when={[ws.revision, ws.time?.now_s]} />{/if}
      {/if}
      {#if subject}
        <!-- The world's card (what was the screen's card beside the page): its facts, names and pictures, typed in place. -->
        <div class="card" data-world-card><BodyCard {ctx} {scene} params={CARD_PARAMS} /></div>
      {/if}
      {#if subject && subject.kind !== "star"}
        <section class="globe-card" data-globe-card>
          <h3>The globe</h3>
          {#if has && shownView.band !== "mag" && aurora?.plan.stand_in && gs?.plan.passes.some((x) => x.pass === "aurora")}
            <p class="note" data-aurora-stand-in>Aurora colours are a stand-in: oxygen's green and red lines at heights scaled from Earth's, until the kernel gives this air's own lines.</p>
          {/if}
          {#if pen !== "ink"}<p class="pennote" data-pen-note>In pencil: {PEN_WORDS[pen]}. The players' screens {pen === "pencil" ? "do not show" : "show only the name and place of"} {subject.label}.</p>{/if}
          {#if stats}
            <dl class="facts" data-globe-stats>
              <dt>Drawn</dt>
              <dd>
                <button class="badge" class:reduced={gs?.badge.reduced} data-badge={gs?.badge.reduced ? "reduced" : "full"} aria-expanded={badgeOpen} onclick={() => (badgeOpen = !badgeOpen)}>
                  {gs ? `${tierWords[gs.tier] ?? gs.tier}${gs.backend === "webgpu" ? " (WebGPU)" : gs.backend === "webgl2" ? " (WebGL2)" : ""} · ${gs.badge.short}` : "Starting…"}
                </button>
                {#if badgeOpen && gs}
                  <div class="badge-detail" data-badge-detail>
                    <p>{gs.tier_note}</p>
                    {#if gs.plan.passes.some((x) => x.pass === "atmosphere")}<p data-air-note>{gs.air_note}</p>{/if}
                    {#if gs.plan.passes.some((x) => x.pass === "aurora")}<p data-aurora-note>{gs.aurora_note}</p>{/if}
                    {#each gs.badge.detail as line}<p>{line}</p>{/each}
                    {#if gs.badge.reduced}<p>{gs.badge.lift}</p>{/if}
                    <p>Recipe {gs.recipe}, level {gs.level} of {gs.max}. {Number.isFinite(gs.ewma_ms) ? `Frames about ${Math.round(gs.ewma_ms)} ms; budget ${Math.round(gs.budget_ms)} ms.` : ""}</p>
                    <div class="drawing">
                      <label>Recipe <select value={runOpts.recipe} onchange={(e) => (ovRecipe = e.currentTarget.value)}>{#each registry as r (r.id)}<option value={r.id}>{r.name}</option>{/each}</select></label>
                      <label>Draw on <select value={runOpts.tier} onchange={(e) => (ovTier = e.currentTarget.value)}>{#each tierChoices as [v, w] (v)}<option value={v}>{w}</option>{/each}</select></label>
                      <label><input type="checkbox" checked={runOpts.spin} onchange={(e) => (ovSpin = e.currentTarget.checked)} /> Spin</label>
                    </div>
                    <div class="drawing">
                      <button class="link" data-edit-recipe aria-expanded={editing} onclick={() => ((editing = !editing), (edits = []), (editName = baseRecipe.derived_from ? baseRecipe.name : `My ${baseRecipe.name.toLowerCase()}`))}>{editing ? "Stop editing" : "Edit this recipe"}</button>
                      {#if baseRecipe.derived_from}<button class="link" onclick={() => forget(baseRecipe.id)}>Forget {baseRecipe.name}</button>{/if}
                    </div>
                    {#if editing}
                      <div class="editor" data-recipe-editor>
                        <label>Name <input value={editName} oninput={(e) => (editName = e.currentTarget.value)} /></label>
                        {#each editableSettings(baseRecipe, LIBRARY).filter((u) => u.tiers.includes(gs?.tier ?? "canvas")) as u (u.use)}
                          <fieldset>
                            <legend>{u.name}</legend>
                            {#each u.settings.filter((x) => x.type === "number" || x.type === "integer" || x.type === "enum") as st (st.name)}
                              {@const now = (edits.find((e) => e.op === "set" && e.use === u.use && e.param === st.name) as { value?: unknown } | undefined)?.value ?? st.value}
                              <label title={st.meaning}>
                                {st.name.replace(/_/g, " ")}{st.unit ? ` (${st.unit})` : ""}
                                {#if st.type === "enum"}
                                  <select value={String(now)} onchange={(e) => setEdit(u.use, st.name, e.currentTarget.value)}>{#each st.options ?? [] as o (o)}<option value={o}>{o}</option>{/each}</select>
                                {:else}
                                  <input type="number" value={Number(now)} min={st.range?.[0]} max={st.range?.[1]} step={st.type === "integer" ? 1 : "any"} disabled={!!st.knob} data-setting={`${u.use}.${st.name}`} onchange={(e) => setEdit(u.use, st.name, st.type === "integer" ? Math.round(Number(e.currentTarget.value)) : Number(e.currentTarget.value))} />
                                {/if}
                                {#if st.knob}<small>(the {st.knob} knob sets this)</small>{/if}
                              </label>
                            {/each}
                          </fieldset>
                        {/each}
                        {#if draft}
                          {#if draft.ok}
                            <ul data-edit-changes>{#each draft.changes as c}<li>{c}</li>{/each}</ul>
                            <ul data-edit-cost>
                              {#each draft.cost.filter((c) => c.tier !== "text") as c (c.tier)}
                                <li class:over={!c.fits}>{tierWords[c.tier] ?? c.tier}: about {c.before_ms?.toFixed(1)} ms, now {c.after_ms?.toFixed(1)} ms a frame of {Math.round(c.budget_ms)} ms{c.fits ? "" : " (over: the governor will reduce it here)"}</li>
                              {/each}
                            </ul>
                            <p>The globe above is drawing the edited recipe now.</p>
                            <button class="badge" data-keep-recipe onclick={keepDraft}>Keep as my recipe</button>
                          {:else}
                            <p class="over" data-edit-errors>{draft.errors.join(" ")}</p>
                          {/if}
                        {/if}
                      </div>
                    {/if}
                  </div>
                {/if}
              </dd>
              <dt>Postcard</dt>
              <dd data-photo>
                <button class="badge" data-take-photo disabled={!!shooting} onclick={takePhoto}>{shooting ?? "Take a postcard"}</button>
                {#if shotNote}<p class="shot-note" data-photo-note>{shotNote}</p>{/if}
                {#if keptAsPostcard && lastShot?.address === subject?.address}<p class="shot-note" data-kept-postcard>{keptAsPostcard}</p>{/if}
                {#if photos.length}
                  <ul class="photos" data-photos>
                    {#each photos.slice(0, 6) as p (p.item.id)}
                      <li>
                        <img src={p.url} alt={p.item.caption} width="48" height="48" />
                        <a href={p.url} download={fileName(p.item)}>Save</a>
                        <button class="link" onclick={() => dropPhoto(p.item.id)} aria-label={`Remove ${p.item.title}`}>Remove</button>
                      </li>
                    {/each}
                  </ul>
                {/if}
              </dd>
              <dt>Surface</dt>
              <dd data-covers>{covers.length ? covers.map(([k, v]) => `${pct(v)} ${coverWords[k] ?? k}`).join(", ") : "No surface liquid"}</dd>
              <dt>Highest</dt>
              <dd>{km(stats.highest_m)}</dd>
              <dt>Lowest</dt>
              <dd>{km(stats.lowest_m)}</dd>
              {#if stats.materials.length}
                <dt>Bare ground</dt>
                <dd>{stats.materials.slice(0, 4).map(([m, v]) => `${m} ${pct(v)}`).join(", ")}</dd>
              {/if}
              {#if got?.regime}
                <dt>Regime</dt>
                <dd data-regime>{got.regime}</dd>
              {/if}
              {#if heldDay && !then}
                <dt>Day</dt>
                <dd data-day-held>{heldDay}</dd>
              {/if}
              {#if got?.sea_gone && !then}
                <dt>Sea</dt>
                <dd data-sea-gone>{got.sea_gone}</dd>
              {/if}
              <dt>Climate</dt>
              <dd data-climate>
                {#if climate}<span data-climate-label>{regimeWords(climate.regime)}</span>{/if}
                <button class="link" bind:this={climateBtn} aria-expanded={climateOpen} data-climate-toggle onclick={toggleClimate}>{climateBusy ? "Reading the climate…" : "Why?"}</button>
              </dd>
              {#if climateOpen && climate}
                <div class="span">
                  <ClimateWhy {climate} label={subject.label} depth={ws.depth ?? "science"} from={() => climateBtn} onclose={() => (climateOpen = false)} onmap={() => openMap(["zones", "currents"])} />
                </div>
              {:else if climateOpen && climateFailed}
                <p class="note span" data-climate-failed>No climate: {climateFailed}</p>
              {/if}
              <dt>Map</dt>
              <dd data-map>
                <button class="link" aria-expanded={mapOpen} data-map-toggle onclick={() => openMap()}>{mapBusy ? "Reading the map…" : mapOpen ? "Hide the map" : "Show the map"}</button>
              </dd>
              {#if mapOpen && mapFailed && !climate}
                <p class="note span" data-map-failed>No map: {mapFailed}</p>
              {/if}
              {#if epoch !== undefined}
                <dt>As of</dt>
                <dd>{epoch.toLocaleString("en-GB", { maximumFractionDigits: 1 })} Myr</dd>
              {/if}
              {#if pending.length}
                <dt>Not yet modelled</dt>
                <dd data-pending>{pending.join(", ")}</dd>
              {/if}
              <dt>Detail</dt>
              <dd>{stats.samples.toLocaleString("en-GB")} samples, level 0 (coarse). Turn with drag or arrow keys.</dd>
            </dl>
          {/if}
          {#if has && globeOn}
            <!-- The time lapse's controls (U22): layer toggles, scrubber with event marks, Play, and the why card. -->
            <BodyTimeline {lapse} depth={ws.depth ?? "science"} label={subject.label} />
            <!-- Interim weather control; the chart room's controls replace it. A time lapse shows its own past, so this hides then. -->
            {#if !lapse.loaded}<div class="weather" data-weather-controls data-weather={weather.on ? "on" : weather.loading ? "loading" : "off"}>
              {#if weather.on}<button type="button" class="link" onclick={() => weather.hide()}>Clear the weather</button>{:else}<button type="button" class="link" disabled={weather.loading} onclick={() => weather.show()}>{weather.loading ? "Reading the weather…" : "Today's weather"}</button>{/if}
              {#if weather.error}<small data-weather-error>{weather.error}</small>{/if}
            </div>{/if}
          {/if}
        </section>
      {/if}
      {#if subject && subject.kind !== "star"}
        <!-- A ringed world's ring, edge to edge (RB3b): the editing grammar's Profile part, read-only until RB1. -->
        <BodyRing session={ctx.session} {scene} address={subject.address} label={subject.label} depth={ws.depth ?? "science"} />
      {/if}
      {#if params.heat !== false && subject && subject.kind !== "star"}
        <!-- Energy flow (track HF's screen): the world's heat books over its life, from its core history, in the Power card's grammar. -->
        <BodyHeat session={ctx.session} system={scene.system} address={subject.address} label={subject.label} on={lineKey} depth={ws.depth ?? "science"} />
      {/if}
    </InfoPanel>
  </div>
</div>

<style>
  /* Mag replaces the picture (the globe stays built underneath, so Visible comes straight back). */
  .globe.hidden {
    display: none;
  }
  /* The one frame (UF3): the picture fills the frame, the card overlays its right edge. */
  .body {
    position: absolute;
    inset: 0;
    color: var(--sse-ink);
  }
  .picture {
    position: absolute;
    inset: 0;
  }
  /* The pressed place on the globe: a small ring, seen over any style. */
  .spot {
    position: absolute;
    z-index: 2;
    width: 12px;
    height: 12px;
    margin: -6px 0 0 -6px;
    box-sizing: border-box;
    border: 2px solid var(--sse-accent);
    border-radius: 50%;
    box-shadow: 0 0 0 1.5px var(--sse-ground);
    pointer-events: none;
  }
  .space-at {
    position: absolute;
    top: 0;
    bottom: 0;
    pointer-events: none;
  }
  .centre {
    position: absolute;
    inset: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: center;
    justify-content: center;
    padding: 24px 24px 24px 72px;
    box-sizing: border-box;
    overflow: hidden;
  }
  .card-at section,
  .card-at :global(section) {
    margin-top: 12px;
  }
  .card-at h3 {
    margin: 0 0 6px;
    font-size: 13px;
    font-weight: 600;
  }
  .planet-map {
    position: absolute;
    top: 12px;
    bottom: 40px;
    left: 72px;
    overflow: auto;
    background: var(--sse-ground);
    z-index: 2;
  }
  /* One thing in the middle: no gap beside it for the field's cut, which would push the globe off centre. */
  .centre.one {
    gap: 0;
  }
  /* The box the globe is centred in, so the marks lie on it. */
  .marks-at {
    position: absolute;
    inset: 0;
    z-index: 2;
    pointer-events: none;
  }
  .planet-map .back {
    margin: 0 0 6px;
  }
  @media (max-width: 760px) {
    .centre {
      padding: 12px;
    }
    .planet-map {
      left: 12px;
    }
  }
  .globe {
    position: relative;
    max-width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
  }
  /* In True the globe sits in a square of black space (SpaceBehind), drawn above it. */
  .globe.in-space {
    position: relative;
    border-radius: 0;
  }
  .globe.in-space .surface {
    position: relative;
    z-index: 1;
  }
  /* Pencil (SV3): the shared look, a dotted ring for not known, a thin solid one for heard of. */
  .globe.pencil {
    outline: 1px dotted var(--sse-ink-muted);
    outline-offset: 4px;
  }
  .globe.heard {
    outline: 1px solid var(--sse-ink-muted);
    outline-offset: 4px;
  }
  .pennote {
    margin: 4px 0 0;
    font-size: 12.5px;
    font-style: italic;
    color: var(--sse-ink-muted);
  }
  .surface {
    max-width: 100%;
    cursor: grab;
    touch-action: none;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .surface :global(canvas) {
    max-width: 100%;
    border-radius: 50%;
    display: block;
  }
  .words {
    font-size: 13px;
    max-width: 30em;
    margin: 0;
  }
  .badge {
    font: inherit;
    font-size: 12px;
    color: var(--sse-ink);
    background: none;
    border: 1px solid var(--sse-line);
    border-radius: 3px;
    padding: 1px 6px;
    cursor: pointer;
    text-align: left;
  }
  .badge.reduced {
    border-color: var(--sse-accent);
  }
  .badge-detail {
    font-size: 12px;
    color: var(--sse-ink-muted);
    margin-top: 4px;
  }
  .weather {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;
    font-size: 13px;
    margin: 8px 0;
  }
  .weather small {
    flex-basis: 100%;
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .drawing {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin-top: 4px;
    color: var(--sse-ink);
  }
  .drawing select {
    font: inherit;
  }
  .badge-detail p {
    margin: 2px 0;
  }
  .surface:focus-visible {
    outline: 2px solid var(--sse-accent);
    outline-offset: 4px;
  }
  .note {
    font-size: 13px;
    color: var(--sse-ink-muted);
    max-width: 36em;
  }
  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 12px;
    font-size: 13px;
    margin: 0;
    min-width: 0;
  }
  .facts .span {
    grid-column: 1 / -1;
  }
  dt {
    color: var(--sse-ink-muted);
  }
  dd {
    margin: 0;
  }
  .editor {
    margin-top: 6px;
    color: var(--sse-ink);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .editor fieldset {
    border: 1px solid var(--sse-line);
    border-radius: 3px;
    padding: 2px 6px 4px;
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
  }
  .editor input,
  .editor select {
    font: inherit;
    width: 6em;
  }
  .editor ul {
    margin: 2px 0;
    padding-left: 16px;
  }
  .over {
    color: var(--sse-accent);
  }
  .shot-note {
    font-size: 12px;
    color: var(--sse-ink-muted);
    margin: 4px 0 0;
  }
  .photos {
    list-style: none;
    padding: 0;
    margin: 6px 0 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .photos li {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    font-size: 11px;
  }
  .photos img {
    border-radius: 50%;
    background: var(--sse-line);
  }
  .photos a,
  .link {
    font: inherit;
    color: var(--sse-accent);
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
  }
</style>
