<!--
  Surface view (SL1; surfaces design 4.1). Three moments, one view:
  - Choose: the world's map (from its six level-0 tiles) with its landmarks. Press a landmark, or anywhere; the
    kernel judges the site and flies the chosen lander down to it (plan_descent), and the card shows the verdict,
    every danger and why. Nothing is refused: a wet or rough site is offered with its dangers (danger is drama).
  - Flying: Land plays the kernel's descent as a flown camera over the ground it lands on, with the kernel's own
    clock, height, speed and events beside it. It can be skipped.
  - Down: the ground at eye height over the few kilometres the kernel knows to its fact floor, under the world's
    own sky. Walk, or fly a low drone; going further means taking off and choosing again.
  The ground is the kernel's tiles; finer than the fact floor it is decoration, and the view says so.
  On a player's screen (`follow`) the same view follows the landing the GM sent the table (landing.ts LandingShow):
  the same site and lander, the descent planned on the seat's own kernel, the GM's pose on the ground. Players watch;
  they never pick the site or steer (seats rule).
-->
<script module lang="ts">
  import type { InTheAir } from "./held-read.ts";
  import type { Arrive, Landmark, LivingLook, NavShip, Part, PartsPalette, PlacedLight, ShipNeeds, ShipState, SurfaceTile, ViewPort } from "../../../ui-contract/src/index.ts";
  import { SURFACE_MATERIALS, exposureScale, meteredAt, nextLightId, onGround } from "../../../ui-contract/src/index.ts";
  import { keepNear, nearFloor, nearTiles } from "../../body/src/finer-tiles.ts";
  import { readEruptions, trueEruptions } from "../../body/src/true-store.ts";
  import { eruptionDraw, plumesSeen, plumesSeenNote, type EruptionFacts } from "../../../renderer/src/index.ts";
  import type { GroundOptics, LevelPicture, StainHue } from "../../../renderer/src/index.ts";
  // The world's map tiles (a second or so) and its landmarks, kept per world for the page's life.
  const globes = new Map<string, SurfaceTile[]>();
  /** What stains each world's ground (TRUE4), coloured from the sheet, kept with its globe for the finer patches. */
  const stainsOf = new Map<string, StainHue[]>();
  /** Each world's measured ground rows from the sheet, kept beside them: its finer patches wear the globe's own colours. */
  const opticsOf = new Map<string, GroundOptics>();
  const marks = new Map<string, Landmark[]>();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { designRefOf, facesHere, landingReadings, landingSpells, spellOn, whyFace, type FaceSpell, type LandingFace, type MoodReader } from "../../../ui-contract/src/index.ts";
  import { CALM, facePlaces, FacePlay, faceWorn, poseOf, type FaceWear, type LanderFace, type PoseData } from "../../../renderer/src/index.ts";
  import { pickChart } from "../../../ui-contract/src/index.ts";
  import { holdBackground, say, sayNumber, clockAt, constant, DEFAULT_VIEW, LAMP_DISC, LAMP_SPILL, LANDER_HULL_ALBEDO, landerHeightOf, lampRadiance, TOUCHDOWN, DESCENT_VERDICT_WORDS, landingSeaOf, landmarkOrder, partyLander, roundPose, shipRecordOf, designOf, buildOf, factOf, DESIGN_FIELD, softenGround, landerOverhead, suggestLander, thermalColour, viewOptions, readShape, skyStore, type KeptSky, type DescentPlan, type Json, type LandingGround, type LandingSea, type LandingShow, type LandingWorld, type PlayerContext, type SystemScene, type ViewContext, KEEP_ALL, pictureFrame, pictureNow, DEFAULT_LANDERS } from "../../../ui-contract/src/index.ts";
  import { bodyWidth, onlyPart, wayDown, wayDownAt, rollGear, wheelsOut, RUNWAY_FILM, gliderNose, liquidDensity, liquidOfPatch, liquidOfRivers, type LiquidAt, type AfloatOver, columnsHit, columnsOf, farthestFrom, madeRound, mustSlow, airDensity, nextMiddle, stainTilesSteps, withGroundSteps, onPatch, together, lightsSetting, litRooms, ROOM_NITS, padCleared, partLamps, placeBuild, runningLights, airFactsOf, airFromOptics, CHANNEL_K, deckExposure, deckMeter, groundWeather, hullSeen, readCloudDecks, readCloudPatch, type CloudPatch, lightningAsk, topOverClear, caveCut, caveOpenings, caveSolids, groundMaterialMesh, standAt, blockedAt, landformSolids, standsAsRock, type GroundSolid, groundColours, nearestOpening, openingLine, type CaveOpening, readSeaOptics, seaWords, surfacePressureOf, airRequest, descentTrack, GroundClipmap, looseReposeTan, MATERIAL_SHAPE, clipmapTier, CLIPMAP_TIERS, groundMarch, isPhone, levelCount, seedOf, siteFrame, localToDir, nearSea, swellSea, type ClipmapTier, floorFromRefusal, groundHeightAt, groundMesh, horizonDistance, curveDrop, eyeLevel, FILM_CAMERAS, FILM_CAMERA_WORDS, LANDING_FILM, SHIP_SCREEN, chuteRadius, craftLight, craftUp, cutAt, shotShare, cutFilm, FILM_S, FORWARD_PAST, filmClock, filmShake, filmStart, filmTime, filmView, handAt, RESTS_S, windsDown, WINDS_DOWN_S, bellNow, heatSeen, blastKick, flownAt, gatesAhead, playOn, playRate, legOf, telemetryAt, toTouchdown, upAt, type FilmCamera, wetness, sunAt, sunFromAxes, adaptedExposure, starsOverSite, siteSkyTurn, homeShare, skyDome, domeFor, seenLights, adaptingWeights, auroraSky, loadAurora, type AuroraPlan, type SiteSkyFrame, type SiteSkyStar, levelFor, patchKeys, unpackGroundTiles, type GroundCharacterTile, type Landform, riverMesh, riverWaterAt, type River, patchPoint, seenAt, wetCover, readPatch, patchHasSea, createStage, SURFACE_DEVICE, surfaceLayer, sunDirection, type Air, type Patch, type RestStep, type Stage, type StageFrame, type SurfaceGpu, designShip, shipMesh, fromLayout, type BuildRecipe, groundRowsOf, grown, grownNear, readGroundOptics, readStains, stainTiles, withGround, type MatterReader, type DesignRules, type DesignOverrides, type DesignShip, type LanderShip, type ShipStyle, smallBodyShape, adaptedExposureIn, adaptedExposureView, sunLux, viewLooks, airShapeOf, groundAir, hazeAt, readAirTiles, type GroundAir, LIBRARY, TrueRun, buildShape, needsFrom, CLOSE_FLOOR_M, CLOSE_FLOOR_SHARE, withGasAbsorb, type OrbitCam, type StageCameraSpec, aimOf, airHere, carriedLamp, daylightFlux, lampOf, lampSceneLight, lampsToDraw, starLuxAtTop, type LampLight, type LightNumbers, STRUCTURES, lampLux, lampPoolLooks, lampGlow, nightSkyOnGround, nightSkyAlong, starsOnGround, type ViewSample, liquidOf, liquidSeaOptics, withLiquid, sunSeenFrom, flownEyeZ, settle, touchdown, restedAt, touchdownWords, shipFooting, STOCK_FOOTING, type Touchdown, recipeOf, farLandTable, rideAt, rockNow, rocked, loadNow, blastOf, dustNow, stoneRoom, feetAt, nozzlesAft, scarShapes, flipUp, flipTurn, tailFeet, tailSole, caveLooks, siteCloud, COVER_ICE, inTheWay, vehicleEdge, cellsHit, groundBack, CAUGHT_FILM, rockColour, airlessCaveExposure, cabinNits, dealCuts, FILM_KINDS, FILM_KIND_WORDS, type FilmKind, filmPlace, glowOnWay, recordHollows, dripsMesh, fallsMesh, caveRiver, caveLamps, caveClear, caveSealed } from "../../../renderer/src/index.ts";
  // What floats (FL4, FL5).
  import { draughtOf, eased, isSea, kernelHullOf, lies as liesAfloat, ridden, trainsOf, type Ridden, wavesFor } from "../../../renderer/src/index.ts";
  import { siteLaunchOf, type SiteLaunch } from "../../../ui-contract/src/index.ts";
  import { auroraAlong, auroraOnGround, nightAir, nightGlowAt, type NightAir, ovalsOf, readSeaGlint, type AuroraSky, type GlintReader } from "../../../renderer/src/index.ts";
  import { carriedStar, discRadiance, holdDisc, sunThrough, findShore, hotGlow, keepStar, keptStar, liveFace, readLiveStar, readPlaceAndStar, STAR_SETTLE_MS, starGiven, starKey, type LiveStar, type StarReader } from "../../../renderer/src/index.ts";
  import { cavesWithin, closeLevels, spotClear } from "../../../renderer/src/index.ts";
  // This world at another date of its star's life (GD2).
  import { drain, inSlices, spanWords } from "../../../ui-contract/src/index.ts";
  import { glowOver, granulesShow, slingRoom, shellOver, FIRE_SMOKE, hazeUnder, PLANT_FIRE_K, flamesOver, readAirThen, seaStandsAt, steamSky, withSeaAt, type AirFacts, type Flame, type ThenAir, lookOf } from "../../../renderer/src/index.ts";
  import { dateWords, growsKey, growsUnder, worldAtDate, type SceneSubject, type WorldAtDate } from "../../../ui-contract/src/index.ts";
  import { LAND_TRUE } from "../../../renderer/src/recipes.ts";
  import { cloudOverhead } from "../../../renderer/src/index.ts";
  import { SURFACE_CONTROLS } from "./controls.ts";
  import { BUILT_MOST, BUILT_REACH_M, builtFrom, builtRound, craftOverhead, type Overhead, whoLanded } from "./built-here.ts";
  import { BESIDE_M, besideSpot, stepNearer, putAhead, heldList, heldPins, heldPlaces, heldRound, packParts, type HeldPlace, heldAcross } from "./held-here.ts";
  import { PAD_LOOKS, dirtOf, onTheGround, standToWatch, bellyMean, Library, readLooks, SHEATH_SEEN, standardLivery, type PaintedPlate, bellyShip, onCraft, FLAMES, FLAME_SIZE, type Exhaust, type Livery, flameLumens, findSetting, settleSet, type LivingReader, builtModel, formedParts, lampPoint, builtWay, clearedTo, clearing, covers, flashAt, standThings, standOnTrack, wornGround, type BuiltModel, type BuiltStand, type BuiltThing, standOnDeck } from "../../../renderer/src/index.ts";
  import { between, driveEye, Flight, takeControls, type Ride, drovePiece, standOf, toldDrive, tracksFor, type DrivePose } from "./driving.ts";
  import { stackPalette, epochSecond, lookAtSecond, packDesigns, packGroups, seenFromPresent, seenSecond, weatherDay, PRESENT_S, readPartsFile, shipChoices, sincePresent, type DesignGroup, type LandingBuilt, type LandingDeck, type PartsFile, type ShipDesign, roughAir, type RoughAir, type RideSample } from "../../../ui-contract/src/index.ts";
  import GoDown from "./GoDown.svelte";
  import { NO_SPEED, speedShown } from "../../../ui-contract/src/index.ts";
  import SurfaceMap, { paintWorld } from "./SurfaceMap.svelte";
  import FilmHud from "./FilmHud.svelte";
  import { displayView, landingAlarms, landingCraft, landingFigures, pathLeft, redAlert, RELIEF_WITHIN_M, reliefRange } from "../../../renderer/src/index.ts";
  import LandingDisplay from "./LandingDisplay.svelte";
  import { ClimbDisplay, groundFrame, ShipFrame } from "../../ship-display/src/index.ts";
  import BuiltNames from "./BuiltNames.svelte";
  import { filterLayers } from "../../../skins/player/src/filters.ts";
  import { crtGlass, curvedGlass, DAY_S, FilterChain, GlassSlider, FuelLoads, InfoPanel, oldScreens, SpeedMark, onPhone, opensFrom, reducedMotion, WeatherCard } from "../../../chart-grammar/src/index.ts";
  import { hearHere, NO_AIR, type HeardNow } from "../../../sound/src/here.ts";
  import { cutsSent, homePose, rocketAt, sentCuts } from "../../../renderer/src/index.ts";
  import { climbKnocks, landerSound, rocketSound, stageBurns } from "../../../sound/src/craft-sound.ts";
  import ListenPanel from "../../../sound/src/ListenPanel.svelte";
  import { fallingName, groundUnder, latLonWords, outsideFigures, placeWeatherForPlayers, placeWeatherOf, readPlaceWeather, weatherWords, type PlaceWeather, type SoundAir } from "../../../ui-contract/src/index.ts";
  import { hudOn, lightLeftOf, type LightLeft } from "../../../ui-contract/src/index.ts";
  import { findLand, LAND_GROUPS, readLand, landShare, type Land, type LandKind } from "../../../ui-contract/src/index.ts";
  import { commitEdit, deskTries, PLANT_FACTS, PLANT_GROWTHS, PLANT_SHAPES, plantShapesOf } from "../../../ui-contract/src/index.ts";
  import { caveNear as caveAt, HOLLOW_START, HOLLOW_TOOLS, hollowMade, hollowSays, hollowShape, isHollowTool, type CaveLine, type HollowTool } from "../../../ui-contract/src/index.ts";
  import HollowLines from "./HollowLines.svelte";
  import { LANDING_MARK, WHEEL_TRACKS, roundTo, skyLightOf, scarSays, type GroundShape, type LandingScar, bowed, dugFor, floodPlaces, toldDams, madeGround, oneWork, spotBeside, commitGroundwork, commitGroundworks, damSays, damShape, damThrough, lakeSide, type Dam, type DamWater, GROUND_TOOLS, nextGroundworkId, rockSays, secondsNotAfter, KeptRead, newestOnly, spotSays, toolShape, type GroundTool, type Groundwork, type GroundworkDraft } from "../../../ui-contract/src/index.ts";
  import GroundSpot from "./GroundSpot.svelte";
  import GroundTools from "./GroundTools.svelte";
  import { SkyWorlds } from "./sky-worlds.svelte.ts";
  import SkyCard from "../../system-chart/src/SkyCard.svelte";
  import { CORONA_WHITE_AT, coronaAt, cycleActivity, holdCorona, holdWorld, trueDisc, lookProjection, pressSky, SKY_PRESS_REACH_PX, siteTurnFromAxes, type SiteTurn } from "../../../renderer/src/index.ts";
  import { Catching } from "./catching.svelte.ts";
  import { Riding } from "./riding.ts";
  import { padOf, rocketsIn, runOn, Takeoff, type TakeoffGround } from "./takeoff.svelte.ts";
  import { Directing, filmedHere, rulesIn } from "./directing.svelte.ts";
  import { ABOARD, DropCargo } from "./drop-cargo.svelte.ts";
  import { easeInOut } from "../../../renderer/src/index.ts";
  import { NextThing } from "./next-thing.svelte.ts";
  import TakeoffPanel from "./TakeoffPanel.svelte";
  import { topsOf, type NamedTop, damModel, damStand, tilesNear, GroundWorks, lakeAt, lakeMesh, floodMesh, hollowsAmong, hollowVolume, withHollows, type CaveGround, type FloodHere, type LakeHere, rockMoved, workedCells, workedMesh, type DrawnWork } from "../../../renderer/src/index.ts";
  import { access, caveStops, landmarkOfCave, type RecordCave, groundPlace, mayScout, placeKey, poisFromCaves, poisFromLandmarks, poisFromRecord, poiWords, PLACED_IS_KNOWN, type PointOfInterest } from "../../../ui-contract/src/index.ts";

  let { ctx, scene, params, follow, onport }: { ctx?: ViewContext; scene?: SystemScene; params: Record<string, Json>; follow?: PlayerContext; onport?: (p: ViewPort | null) => void } = $props();

  // A player's screen follows the landing the table watches; the GM's reads its own selection.
  // Fixed for the view's life: a screen is the GM's or a seat's from mounting.
  const watching = untrack(() => follow !== undefined);
  const show = $derived<LandingShow | null>(follow?.landing?.() ?? null);
  // Keyed by plain strings, so a new pose (a new show object) never reads as a new world.
  const followKey = $derived(show ? `${show.system}\n${show.body}\n${show.label}` : "");
  const followWorld = $derived(show ? JSON.stringify(show.world) : "");
  const system = $derived(watching ? followKey.split("\n")[0] ?? "" : scene!.system);
  // GD1: a look ahead can take the ground from under whoever stands on it. The world it was is kept, so the picture says
  // what became of it, and going back to a date it still stood at puts them where they were.
  let stoodOn: SceneSubject | undefined;
  const picked = $derived.by(() => {
    if (watching) return undefined;
    const a = ctx!.workspace.selection;
    const s = scene!.subjects.find((x) => x.address === a);
    if (s) return (stoodOn = s);
    return a && stoodOn?.address === a && scene!.worlds_then?.[a]?.gone ? stoodOn : undefined;
  });
  const subject = $derived(watching ? (followKey ? { address: followKey.split("\n")[1]!, label: followKey.split("\n")[2]!, kind: "planet" } : undefined) : picked);
  const reads: LandingGround | undefined = untrack(() => (watching ? follow!.ground : ctx!.session));
  const viewed = $derived(viewOptions(SURFACE_CONTROLS, (watching ? null : ctx!.workspace.view) ?? DEFAULT_VIEW));
  const shown = $derived(viewed.shown);
  // Laid flat the ground's Chart is the map over the picture (`mapPage`), turned it draws as 3D. A seat draws as the GM's screen does.
  const look = $derived<"true" | "3d" | "wireframe">(watching ? (show?.look ?? "true") : shown.style === "true" ? "true" : shown.style === "wireframe" ? "wireframe" : "3d");
  const hud = $derived(watching ? true : shown.hud);
  /**
   * One element of the one HUD list (design 19.3, UF4), ticked one by one over every style. A seat draws everything the
   * GM's screen would: it follows the landing and has no chips of its own here.
   */
  const el = (id: string): boolean => watching || hudOn(SURFACE_CONTROLS, ctx!.workspace.view ?? DEFAULT_VIEW, shown.hud, id);
  // The one frame (UF4): the Ground level fills the frame's picture, its site card is the info panel and its words and
  // scale are the frame's. A seat's screen is in it too (UF5) wherever its host hands the part a frame.
  const framed = untrack(() => !watching || !!follow?.frame);
  let picW = $state(0);
  let picH = $state(0);
  let cardOpen = $state(!onPhone());
  /** The card's room on the right when it is open beside the picture (InfoPanel is at most 360 px, 12 px in). */
  const cardRoom = $derived(framed && (!watching || follow?.own_card) && cardOpen && picW >= 900 ? 384 : 0);
  // The party's ship (party.ts) is offered first as the lander when it is at this world.
  const party = $derived(watching ? null : (ctx!.workspace.party ?? null));
  const partyHere = $derived(party && subject && party.at === subject.address ? party : null);
  /** About how long the cinematic cut of a landing is wanted, its legs running at round speeds. */
  const wantS = $derived(Math.min(240, Math.max(6, Number((watching ? show?.flight_s : undefined) ?? params.flight_s ?? FILM_S))));
  const eyeM = $derived(Math.min(3, Math.max(0.3, Number(params.eye_m ?? 1.7))));

  // ── The world: map tiles, landmarks, air, star ─────────────────────────────────────────────
  /** The world as drawn, with (on the GM's screen) what its clock needs: its spin, its year and what goes round the star. */
  type World = LandingWorld & { air: Air | null; spin_s?: number; orbit_s?: number; orbiter?: string; star?: string; host_lsun?: number; orbit_m?: number };
  let tiles = $state<SurfaceTile[] | null>(null);
  let landmarks = $state<Landmark[]>([]);
  /** The ground's air at the date shown: its warmth, weight and optics as the kernel has them, and whether what the heat killed burns. */
  let thenRead = $state.raw<ThenAir | null>(null);
  const thenAir = $derived<ThenAir | null>(watching ? ((show?.then_air as ThenAir | null | undefined) ?? null) : thenRead);
  /** Today's air as facts, which a date's air is worked out from. */
  let airToday: AirFacts | null = null;
  /** The date `thenRead` was read for (`dateKey`). */
  let kFor = $state("");
  /** The world as it is now, as the kernel has it. */
  let worldNow = $state<World | null>(null);
  /** GD1: the date a look ahead shows, as this world has it: its star, how far off, its sea and air left. Null: today. */
  const then = $derived<WorldAtDate | null>(watching ? (show?.then ?? null) : worldNow && scene && subject ? worldAtDate(scene, subject.address, worldNow.orbiter ?? subject.address, worldNow.star, worldNow) : null);
  const then_k = $derived(then?.t_surface_k || (thenAir?.t_k ?? null));
  /** The world as it is drawn: under its star and in the air of the date shown. Its ground and day are today's. */
  const world = $derived<World | null>(worldNow && then ? { ...worldNow, star_k: then.star_k, star_left: then.star_left, sun_radius: then.sun_radius, host_lsun: then.host_lsun, orbit_m: then.orbit_m, ...(thenAir ? { t_k: thenAir.t_k, pressure_bar: thenAir.pressure_bar, air: thenAir.air } : {}) } : worldNow);
  /** No sea is left by the date shown: no water anywhere, no rain, nothing growing. */
  const dry = $derived(!!then && then.sea_left <= 0);
  /** What grows by the date shown is asked by this ("" today). */
  const grows = $derived(growsKey(then));
  let failed = $state<string | null>(null);
  /** The world's ground is measured (L7 `surface.heights`): the map names no feature the kernel made up below the data. */
  let measured = $state(false);
  /** The world's hand-made places (NAV5), from its system read. */
  let places = $state<PointOfInterest[]>([]);
  /** Those of them where all that stands is kept from the table: open squares on the landing map. */
  let secretPlaces = $state<ReadonlySet<string>>(new Set());
  $effect(() => {
    void ctx?.workspace.revision;
    const s = ctx?.session;
    if (!choosing || watching || !s?.shipsAt || !places.length) return;
    const ask = { at_s: sincePresent(ctx!.workspace.time?.view_s ?? PRESENT_S), system };
    void Promise.all([s.shipsAt(ask), s.shipsAt({ ...ask, audience: "everyone" })]).then(([all, told]) => {
      if (!all.ok || !told.ok) return;
      const heard = new Set(told.ships.ships.map((x) => x.construct));
      const at = all.ships.ships.flatMap((x) => (x.ground?.place ? [{ place: x.ground.place, heard: heard.has(x.construct) }] : []));
      const open = new Set(at.filter((x) => x.heard).map((x) => x.place));
      secretPlaces = new Set(at.filter((x) => !open.has(x.place)).map((x) => x.place));
    });
  });
  /** The day in view, as the weather counts days: the same day the world was drawn for from orbit (FE3). */
  const campaignDay = (): number => (ctx ? weatherDay(seenSecond(ctx.workspace)) : 0);
  /** A world with no ground: the view goes down into its air instead of landing. */
  let inside = $state<{ system: string; body: string; label: string; day: number; first: Json; at?: string; from?: InTheAir } | null>(null);
  let gen = 0;
  /** The key this world's colours are kept under (`stainsOf`, `opticsOf`, `globes`): its picture key with it, so the finer ground must ask by the same one. */
  let coloursKey = "";
  /** The world's map as it is today: what a date's map is laid from. */
  let tilesNow: SurfaceTile[] | null = null;
  /**
   * Which world is chosen, as text: the ground is read again only when this changes. The scene is built afresh after
   * every write (a place marked, a name typed, a flight logged), so keying on the subject object itself threw the GM
   * off the ground at each one.
   */
  // Gone from this view, the next visit starts on the ground again.
  $effect(() => () => untrack(() => ctx && (ctx.workspace.airAsk = null)));
  const subjectKey = $derived(subject ? `${subject.address}\n${subject.kind}` : "");
  $effect(() => {
    void subjectKey;
    const sub = untrack(() => subject);
    const asked = watching ? null : (ctx?.workspace.airAsk?.body === sub?.address ? (ctx?.workspace.airAsk?.id ?? null) : null);
    const sys = system;
    const fw = followWorld;
    const g = ++gen;
    untrack(() => reset());
    tiles = null;
    landmarks = [];
    worldNow = null;
    thenRead = null;
    tilesNow = null;
    measured = false;
    places = [];
    failed = null;
    inside = null;
    if (!sub || sub.kind === "star") return;
    if (!reads) return void (failed = "This screen cannot read the ground (it runs no kernel of its own).");
    (async () => {
      // KR2c: kept by the kernel's key of what the world is drawn from, so an edit to it draws it again.
      const key = `${sys}|${sub.address}|${(watching ? undefined : await ctx?.session.pictureKey?.(sys, sub.address)) ?? ""}`;
      if (g !== gen) return;
      const hit = globes.get(key);
      // Something afloat asked for (UR8): into the air to it, whatever is under that air.
      if (asked) {
        const day = campaignDay();
        const air = await ctx!.session.weather({ want: "from_here", system: sys, body: sub.address, day, lat: 5, lon: 0 });
        if (g !== gen) return;
        if (air.ok) return void (inside = { system: sys, body: sub.address, label: sub.label, day, first: air.data, at: asked });
      }
      const t = hit ? { ok: true as const, tiles: hit } : await reads.surfaceTiles(sys, sub.address);
      if (g !== gen) return;
      // No ground under the air (a giant's outermost layer is its cloud deck): go down into it instead ("From here").
      if (!watching && (!t.ok || !t.tiles.length || ("kind" in t && t.kind === "cloud-deck"))) {
        const day = campaignDay();
        const probe = await ctx!.session.weather({ want: "from_here", system: sys, body: sub.address, day, lat: 5, lon: 0 });
        if (g !== gen) return;
        // The wheel came down to it from above (UR7c): it goes on from there, and back up to there.
        const site = untrack(() => ctx!.workspace.landing_site);
        const from = site?.arrive && site.body === sub.address ? { lat_deg: site.lat_deg, lon_deg: site.lon_deg, ...site.arrive } : undefined;
        if (from) ctx!.workspace.landing_site = null;
        if (probe.ok) return void (inside = { system: sys, body: sub.address, label: sub.label, day, first: probe.data, ...(from ? { from } : {}) });
      }
      if (!t.ok) return void (failed = t.message);
      if (!t.tiles.length) return void (failed = `${sub.label} has no surface the kernel has built`);
      // Bare ground in its measured colour from the data sheet, softened (natural outlines), then stained by what the
      // kernel says coats it (TRUE4: Io's sulphur from its measured reflectance), as True and the Body globe draw it.
      const r = reads as Partial<MatterReader>;
      const record = (t as { record?: unknown }).record;
      if (r.readMatter && record !== undefined) stainsOf.set(key, await readStains(r as MatterReader, record));
      // A sea coloured by its own liquid's optics from the kernel (liquid-optics.ts); clear where the sheet has none.
      const wet = liquidOf(record, sub.address);
      if (r.readMatter) opticsOf.set(key, await readGroundOptics(r as MatterReader, groundRowsOf(record, sub.address)));
      const laid = await grown(reads, sys, sub.address, withLiquid(r.readMatter ? stainTiles(withGround(t.tiles, opticsOf.get(key)!), stainsOf.get(key) ?? []) : t.tiles.map((x) => softenGround(x)), wet));
      if (g !== gen) return;
      coloursKey = key;
      globes.set(key, laid);
      tilesNow = laid;
      tiles = laid;
      // A seat takes the world as the GM's reads found it; it never reads the world's record (nor its landmarks).
      if (watching) return void (worldNow = fw ? (JSON.parse(fw) as World) : null);
      const rs = await ctx!.session.resolvedSystem(sys);
      if (g !== gen || !rs.ok) return;
      const facts = rs.result.facts as Record<string, Record<string, Json>>;
      const f = facts[sub.address] ?? {};
      // L7: a world whose ground is measured (real heights from its pack); its made-up features are never named on the map.
      measured = f["surface.heights"] !== undefined && f["surface.heights"] !== null;
      places = poisFromRecord(facts, sub.address);
      const surf = rs.result.surfaces.find((x) => x.address === sub.address) as { gravity_m_s2?: number; t_surface_now_k?: number; reference_radius_m?: number } | undefined;
      const radius = Number(f["body.radius"] ?? surf?.reference_radius_m ?? 0) || (t.tiles[0]!.spacing_m * t.tiles[0]!.samples * 2) / Math.PI;
      // The star: up the chain of hosts to the one with a temperature; its disc's size from its radius and distance.
      const hostOf = (x: Record<string, Json>) => (x["parent"] ?? x["orbit.host"]) as string | undefined;
      let host = hostOf(f);
      let dist = Number(f["orbit.semi_major_axis"] ?? 0);
      let star = "";
      let star_k = 0;
      let star_left: LightLeft | undefined;
      let star_r = 0;
      let star_m = 0;
      let star_l = 0;
      // The body going round the star: the world itself, or the planet a moon circles (its year sets the seasons).
      let orbiter = sub.address;
      for (let i = 0; host && i < 6; i++) {
        const h = facts[host] ?? {};
        if (typeof h["star.effective_temperature"] === "number") {
          star = host;
          star_k = h["star.effective_temperature"] as number;
          star_left = lightLeftOf(h);
          star_r = Number(h["body.radius"] ?? 0);
          star_m = Number(h["body.mass"] ?? 0);
          // Its light: the kernel's luminosity, else Stefan and Boltzmann's from its size and temperature.
          star_l = typeof h["star.luminosity"] === "number" ? (h["star.luminosity"] as number) : 4 * Math.PI * star_r * star_r * constant("sigma_SB") * star_k ** 4;
          break;
        }
        dist = Number(h["orbit.semi_major_axis"] ?? dist);
        orbiter = host;
        host = hostOf(h);
      }
      const spin = Number(f["body.rotation_period"] ?? 0);
      // The tilt: the kernel's and V3's axial tilt, else the catalogue's obliquity (both radians, the catalogue's
      // degrees turned to SI at the door; above 90 degrees the spin runs backwards, as Venus's does).
      const tiltRad = typeof f["body.obliquity"] === "number" ? (f["body.obliquity"] as number) : Number(f["body.obliquity"] ?? 0);
      const tiltDeg = (tiltRad * 180) / Math.PI;
      const orbitA = Number((facts[orbiter] ?? {})["orbit.semi_major_axis"] ?? 0);
      const gm = star_m > 0 ? (constant("GM_sun") * star_m) / constant("M_sun") : 0;
      const af = airFactsOf(f, surf);
      airToday = af;
      let air: Air | null = null;
      const req = af ? airRequest(sub.address, af) : null;
      if (af && req) {
        const ao = await ctx!.session.readAirOptics([req.air]);
        if (g !== gen) return;
        air = ao.ok && ao.airs[0] ? await withGasAbsorb(ctx!.session, sub.address, af, airFromOptics(ao.airs[0] as Parameters<typeof airFromOptics>[0], req)) : null;
        if (g !== gen) return;
      }
      // A body below the round size stands on its lump, the one the chart and the Body globe draw (RW16a).
      const figure = await readShape(ctx!.session, sys, sub as SystemScene["subjects"][number]);
      if (g !== gen) return;
      worldNow = {
        ...(figure ? { figure } : {}),
        radius_m: radius,
        pressure_bar: surfacePressureOf(f) / 1e5,
        t_k: surf?.t_surface_now_k ?? 0,
        ...(surf?.gravity_m_s2 ? { gravity_m_s2: surf.gravity_m_s2 } : {}),
        air,
        star_k: star_k || constant("T_sun"),
        ...(star_left ? { star_left } : {}),
        sun_radius: star_r > 0 && dist > 0 ? star_r / dist : 0.0047,
        tilt_deg: tiltDeg,
        ...(spin ? { spin_s: tiltDeg > 90 ? -Math.abs(spin) : spin } : {}),
        ...(gm > 0 && orbitA > 0 ? { orbit_s: 2 * Math.PI * Math.sqrt((orbitA * orbitA * orbitA) / gm) } : {}),
        orbiter,
        ...(star ? { star } : {}),
        ...(star_l > 0 ? { host_lsun: star_l / constant("L_sun") } : {}),
        ...(orbitA > 0 ? { orbit_m: orbitA } : {}),
      };
      landerPick = untrack(() => partyHere) ? "party" : `design:${suggestLander(worldNow.pressure_bar)}`;
      landerChosen = false;
      setFound = [];
      // The aurora over the site (VP-AU7): the same plan as the Body globe's, from read_field and this air.
      auroraPlan = null;
      let asking = false;
      auroraAsked = () => {
        if (asking) return;
        asking = true;
        void loadAurora(ctx!.session, sys, sub, { radius_m: radius, scale_height_m: air?.scale_height_m, composition: af?.composition }, auroraDay()).then((v) => {
          asking = false;
          if (g !== gen) return;
          auroraPlan = v?.plan ?? null;
          if (v) auroraHolds = v.holds;
        });
      };
      auroraAsked();
      const lm: Landmark[] = marks.get(key) ?? (await ctx!.session.surfaceLandmarks(sys, sub.address).then((r) => (r.ok ? r.landmarks : [])));
      if (g !== gen) return;
      marks.set(key, lm);
      landmarks = landmarkOrder(lm);
      // Its record caves come after: the whole world is searched for them, behind everything else.
      const caves = lm.some((l) => l.kind === "deepest-cave") ? null : await ctx!.session.recordCaves({ system: sys, body: sub.address });
      if (!caves?.ok || !caves.caves.length) return;
      const all = [...lm, ...caves.caves.map(landmarkOfCave)];
      marks.set(key, all);
      if (g === gen) landmarks = landmarkOrder(all);
    })();
  });

  // A site a link asked for (Voyages' "Land here"): chosen as if pressed on the map once the world is read, whether
  // the screen was open already or not, then the ask is spent.
  $effect(() => {
    const asked = watching ? null : ctx!.workspace.landing_site;
    const sub = subject;
    if (!asked || !sub || !world || asked.body !== sub.address || ((asked.arrive || asked.fly === "launch") && !tiles)) return;
    // Watching a rocket leave (LP6) starts on foot beside its pad.
    const over = asked.arrive ?? (asked.fly === "launch" ? { height_m: 0 } : undefined);
    untrack(() => {
      if (asked.next && phase !== "choose") return void (ctx!.workspace.landing_site = null);
      if (phase !== "choose") takeOff();
      // DN5: arriving over the site (the zoom down from System True, a press on a map) has no descent.
      scout = !!over;
      if (over) hover = hoverAt(over.height_m);
      backUp = asked.arrive?.back ?? null;
      cameDown = { heading_deg: asked.arrive?.heading_deg ?? 0, pitch_deg: asked.arrive?.pitch_deg ?? -5 };
      const near = landmarks.find((l) => Math.abs(l.lat_deg - asked.lat_deg) < 0.05 && Math.abs(l.lon_deg - asked.lon_deg) < 0.05);
      site = { lat: asked.lat_deg, lon: asked.lon_deg, label: asked.next ?? (near ? (near.name ?? near.original_name) : "") };
      // The link's hour and lander, when it carries them (a bookmark or a Playbook preset of a whole landing, LR5).
      // A craft this campaign does not have gives way to the suggestion once the designs are read.
      if (asked.lander === "party" ? partyHere : asked.lander) (landerPick = asked.lander === "party" ? "party" : `design:${asked.lander}`), (landerChosen = true);
      askedTime = asked.time ?? null;
      launchTo = asked.fly === "launch" ? siteLaunchOf(asked.launch) : null;
      flyTo = asked.fly === "landing" ? { lat: asked.lat_deg, lon: asked.lon_deg } : null;
      ctx!.workspace.landing_site = null;
      if (over) void land(over);
    });
  });
  /** The rocket a postcard stands at its site and watches leave (LP6), then whether it is waited on to be let go. */
  let launchTo = $state.raw<SiteLaunch | null>(null);
  let launchDue = $state(false);
  $effect(() => {
    const to = launchTo;
    if (!to || watching || phase !== "down" || askedTime) return;
    const palette = shipsPack?.palette;
    untrack(() => {
      rocketsOut = true;
      if (!palette) return;
      launchTo = null;
      const packs = ctx!.session.stack().base;
      const c = rocketsIn(packs, palette).rockets.find((r) => r.id === to.rocket) ?? null;
      const pad = PAD_LOOKS.find((l) => l === to.pad) ?? padOf(c);
      if (!c) return void (takeoff.failed = "The rocket this postcard launches is in none of this campaign's packs.");
      void takeoff.stand(c, pad, packs, to.heading_deg).then((stood) => {
        if (!stood) return void (takeoff.failed = "The rocket this postcard launches has no build to stand here.");
        launchDue = true;
        viewPad();
      });
    });
  });
  $effect(() => {
    if (!launchDue) return;
    if (phase !== "down" || !takeoff.standing || takeoff.flying) return void (launchDue = false);
    if (!takeoff.settled || !takeoff.drawn) return;
    untrack(() => ((launchDue = false), takeoff.launch(), groundStage?.invalidate()));
  });
  // The hour a link asked for is set once the world's clock at the site is known.
  let askedTime = $state<string | null>(null);
  /** The site a postcard flies its landing to (TL8): it starts by itself when the way down is planned. */
  let flyTo = $state.raw<{ lat: number; lon: number } | null>(null);
  $effect(() => {
    const t = TIMES.find((x) => x.id === askedTime);
    if (!t || !clock) return;
    untrack(() => ((askedTime = null), setLocal(t.local)));
  });

  // ── The map (Chart) ───────────────────────────────────────────────────────────────────────
  const MAP_W = 720;
  const MAP_H = 360;
  let mapCanvas = $state<HTMLCanvasElement | undefined>();
  $effect(() => {
    const t = tiles;
    const c = mapCanvas;
    if (!t || !c) return;
    // Natural outlines: ground colour already softened where the tiles were read (the map on the ground paints the same).
    paintWorld(c, t, MAP_W, MAP_H);
  });
  const toMap = (lat: number, lon: number) => ({ x: (((((lon + 180) % 360) + 360) % 360) / 360) * 100, y: ((90 - lat) / 180) * 100 });
  const pins = $derived(landmarks.slice(0, 24));

  // ── The site and its descent ──────────────────────────────────────────────────────────────
  let site = $state<{ lat: number; lon: number; label: string; /** What was come here to see: looked at once down. */ see?: { lat: number; lon: number } } | null>(null);
  /**
   * DN5: on the ground without landing (the GM scouting: the zoom down from System True or a press on a map, `Arrive`):
   * no descent and no lander, and the eye hovers `hover` metres over the ground (null: standing at eye height). The
   * wheel moves it, from eye height up to System True's lowest point.
   */
  let scout = $state(false);
  let hover = $state<number | null>(null);
  /** Where the zoom came down from: wheeling up past the top of the hover goes back there. */
  let backUp = $state.raw<NonNullable<Arrive["back"]> | null>(null);
  /** The way the camera above looked as it came down. */
  let cameDown = { heading_deg: 0, pitch_deg: -5 };
  /** The one picture every level is drawn in (UR7): the GM's; a players' screen has none, and keeps a canvas of its own. */
  const onePicture = untrack(() => (watching ? undefined : (ctx?.picture as LevelPicture | undefined)));
  /**
   * DN5: an arrival over a site in hand (asked for, or its ground being read): the page says where it is coming down
   * instead of the choosing map, which flashed up for a moment between the zoom and the ground (grand zoom timing, 7 Dec).
   */
  const arriving = $derived.by<{ lat: number; lon: number; height_m: number } | null>(() => {
    const asked = watching ? null : ctx?.workspace.landing_site;
    if (asked?.arrive && (!subject || asked.body === subject.address)) return { lat: asked.lat_deg, lon: asked.lon_deg, height_m: asked.arrive.height_m };
    if (scout && phase !== "down" && site) return { lat: site.lat, lon: site.lon, height_m: hover ?? eyeM };
    return null;
  });
  // The picture the wheel came down from stands over this page until the ground is drawn, rough at first (UR7).
  $effect(() => {
    if (phase !== "down" || (look === "true" && groundLevels === 0)) return;
    const from = onePicture;
    if (from?.held !== "ground") return;
    from.reached();
    groundStage?.invalidate();
  });
  /**
   * From orbit every world is drawn at one exposure, its sunlight `ORBIT_LIGHT` whatever it truly is (system-3d); the camera
   * here opens to what it sees. Where the wheel came down from there, it is at orbit's at the top of the hover and opens on
   * the way down, and closes again on the way up, so the picture is as bright on both sides of the join (fudge UR7-opening).
   */
  const ORBIT_LIGHT = 3;
  /** The hover's top, down to this share of it, is where the camera here and the one above are brought together. */
  const MEETS_FROM = 1 / 8;
  /** How near the eye is to the join, 0 to 1. */
  function nearJoin(h: number): number {
    const u = backUp ? Math.max(0, Math.min(1, 1 - Math.log(h / hoverTop) / Math.log(MEETS_FROM))) : 0;
    return u * u * (3 - 2 * u);
  }
  const openedUp = (own: number) => (own > 0 ? ORBIT_LIGHT * (own / ORBIT_LIGHT) ** (1 - nearJoin(hover ?? eyeM)) : own);
  // The lander picked on the card: a design ("design:" and its id), or "party" for the party's ship. A seat flies the GM's.
  let landerPick = $state<string>(`design:${DEFAULT_LANDERS.air}`);
  // Designs that can be flown down (a design with `lander` figures): the campaign's packs' first, then the app's own.
  let flown = $state.raw<ShipDesign[]>([]);
  // Every other design with parts: the kernel works out from them whether it can land (LA1).
  let otherCraft = $state.raw<ShipDesign[]>([]);
  /** The designs have been asked for and answered, with some or with none. */
  let flownRead = $state(false);
  $effect(() => {
    if (watching || !ctx) return;
    const base = ctx.session.stack().base;
    void readPartsFile().then((f) => {
      const all = [...packDesigns(base).map((x) => x.design), ...(f?.designs ?? [])].filter((d) => "build" in d.made);
      const once = [...new Map([...all].reverse().map((d) => [d.id, d] as const)).values()].reverse();
      flown = once.filter((d) => d.lander);
      otherCraft = once.filter((d) => !d.lander).sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id));
      flownRead = true;
    });
  });
  // A drop ship waiting in orbit flies the drop, or the one in the set the place was found for, until the GM picks a
  // lander by hand; the party's own ship comes before either.
  let landerChosen = $state(false);
  let setFound = $state.raw<DesignGroup["things"]>([]);
  let overhead = $state.raw<Overhead[]>([]);
  let ogen = 0;
  const readOverhead = newestOnly();
  $effect(() => {
    void subjectKey;
    if (watching || !ctx) return;
    void ctx.workspace.revision;
    const g = ++ogen;
    const b = untrack(() => subject);
    overhead = [];
    if (!b) return;
    const since_present_s = sincePresent(untrack(() => ctx!.workspace.time?.view_s) ?? PRESENT_S);
    const session = ctx.session;
    const a = { system: untrack(() => system), body: b.address, since_present_s, ...(partyHere ? { skip: partyHere.ship } : {}) };
    readOverhead(() => craftOverhead(session, a).then((r) => void (g === ogen && (overhead = r))));
  });
  $effect(() => {
    if (watching || !world || partyHere || landerChosen) return;
    const d = landerOverhead(flown, overhead, setFound);
    if (d) landerPick = `design:${d.id}`;
  });
  const flownPick = $derived([...flown, ...otherCraft].find((d) => `design:${d.id}` === landerPick) ?? null);
  // A link's craft that is not among the designs (one of a pack not loaded, or a craft no longer offered).
  $effect(() => {
    if (!flownRead || !world || flownPick || !landerPick.startsWith("design:")) return;
    landerChosen = false;
    landerPick = `design:${suggestLander(world.pressure_bar)}`;
  });
  /** A design is picked and its figures are still on their way: nothing is planned or drawn as another craft meanwhile. */
  const landerDue = $derived(!watching && landerPick.startsWith("design:") && !flownRead);
  /** Whether it ends in one late, hard burn (LA8), as ticked here. Null: as its maker has it. */
  let lastBlast = $state<boolean | null>(null);
  const blastAsked = $derived(lastBlast === null ? {} : { last_blast: lastBlast });
  const landerKey = $derived(watching ? JSON.stringify(show?.lander ?? "capsule") : landerPick === "party" && partyHere ? JSON.stringify(partyLander(partyHere)) : flownPick ? JSON.stringify({ design: flownPick.id, ...(flownPick.lander?.carries_kg ? { carries_kg: flownPick.lander.carries_kg } : {}), ...blastAsked }) : JSON.stringify("capsule"));
  let plan = $state<DescentPlan | null>(null);
  /** A choice for any craft that sets itself down on rockets. It stays up while the way down is planned again. */
  let blastOffered = $state(false);
  $effect(() => {
    if (!plan) return;
    const e = plan.lander["engine"] as { on_air?: boolean } | null | undefined;
    blastOffered = !!e && !e.on_air && !plan.lander["let_go_m"];
  });
  /** Why it slows evenly though it was asked not to. */
  const noBlast = $derived(plan?.descent.outcome.why.find((w) => w.startsWith("no hoverslam")) ?? null);
  /** What is flown down, as every later ask and the players' screens give it: the design's own landing figures, or those its parts came to. */
  const flies = (): string | Record<string, unknown> => (flownPick?.lander ? { ...flownPick.lander, ...blastAsked } : null) ?? (flownPick && plan ? plan.lander : (JSON.parse(landerKey) as string | Record<string, unknown>));
  let planning = $state(false);
  let weighing = $state(false);
  let planFailed = $state<string | null>(null);
  let pgen = 0;
  $effect(() => {
    const s = site;
    const l = JSON.parse(landerKey) as string | Record<string, unknown>;
    const deck = JSON.parse(deckText) as LandingDeck | null;
    const due = landerDue;
    void subjectKey;
    const sub = untrack(() => subject);
    const sys = system;
    const g = ++pgen;
    plan = null;
    planFailed = null;
    if (!s || !sub || !reads || scout) return;
    planning = true;
    if (due) return;
    void reads.planDescent({ system: sys, body: sub.address, lat_deg: s.lat, lon_deg: s.lon, lander: l, ...(deck ? { deck } : {}) }).then((r) => {
      if (g !== pgen) return;
      planning = false;
      if (r.ok) plan = r.plan;
      else planFailed = r.message;
    });
  });
  // A postcard that flies its landing (TL8) goes down by itself, once its hour is set, what stands there is read (its pad
  // with it) and the way down is planned for its craft. One with no way down stays on this page, which says why. Another
  // site picked meanwhile takes over.
  $effect(() => {
    const to = flyTo;
    if (!to || watching || phase !== "choose" || !site || !world || !tiles) return;
    if (site.lat !== to.lat || site.lon !== to.lon) return void (flyTo = null);
    if (askedTime || !flownRead || foundFor !== site || (foundHere.length && !shipsPack && !shipsPackLost) || planning || (!plan && !planFailed)) return;
    untrack(() => {
      flyTo = null;
      if (plan) void land();
    });
  });
  /**
   * Whether it can fly back to orbit from here on what the landing leaves in its tanks: the kernel's own take-off check
   * (`ship_at_world`) on a ship of the lander's figures. Only an engine that says what it does in vacuum is asked.
   */
  let leaves = $state<{ can: boolean; words: string } | null>(null);
  let lgen = 0;
  $effect(() => {
    const p = plan;
    const sub = untrack(() => subject);
    const g = ++lgen;
    leaves = null;
    const e = p?.lander["engine"] as { propellant_kg: number; vacuum_thrust_n?: number; vacuum_isp_s?: number } | undefined;
    if (watching || !ctx || !p || !sub || !e?.vacuum_thrust_n || !e.vacuum_isp_s) return;
    const used = p.descent.outcome.propellant_used_kg ?? 0;
    // A lifter leaves what she brought (GV6).
    const left_kg = Number((untrack(() => JSON.parse(landerKey)) as { carries_kg?: number }).carries_kg ?? 0);
    const wet = p.lander.mass_kg - used - left_kg;
    const g0 = constant("g0");
    const ship = { name: String(p.lander["name"] ?? "lander"), wet_t: wet / 1000, dry_t: (p.lander.mass_kg - e.propellant_kg - left_kg) / 1000, crew: 0, reserve: 0, accel_g: e.vacuum_thrust_n / wet / g0, exhaust_km_s: (e.vacuum_isp_s * g0) / 1000 };
    void ctx.session.shipAtWorld({ system, ship: ship as unknown as NavShip, worlds: [sub.address], v_inf_m_s: 0 }).then((r) => {
      if (g !== lgen || !r.ok) return;
      const f = r.report.worlds[0]?.checks.find((c) => c.id === "take-off")?.figures;
      const [need, has] = [f?.["delta_v_m_s"], f?.["usable_delta_v_m_s"]];
      if (need === undefined || has === undefined) return;
      const km = (v: number) => say(v, "speed").text;
      leaves = has >= need ? { can: true, words: `It can leave again: orbit takes ${km(need)}, and it lands with ${km(has)} left.` } : { can: false, words: `It cannot reach orbit again without more propellant: orbit takes ${km(need)}, and it lands with ${km(has)} left.` };
    });
  });
  function pickMap(e: MouseEvent) {
    if (watching) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const lon = -180 + (360 * (e.clientX - r.left)) / r.width;
    const lat = 90 - (180 * (e.clientY - r.top)) / r.height;
    site = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, label: "" };
    cardOpen = true;
  }
  /** A place on the world's record (a wreck, a base, one marked by hand), picked on the landing map. */
  const pickPlace = (l: PointOfInterest) => {
    if (watching) return;
    site = { lat: l.lat_deg, lon: l.lon_deg, label: l.name ?? "" };
    cardOpen = true;
  };
  const pickLandmark = (l: Landmark) => {
    if (watching) return;
    site = { lat: l.lat_deg, lon: l.lon_deg, label: l.name ?? l.original_name };
    cardOpen = true;
  };
  /** Beside something that stands here (held-here.ts `besideSpot`), looking at it. */
  const pickHeld = (p: PointOfInterest & Pick<HeldPlace, "beside_deg">, off_m = BESIDE_M) => {
    if (watching || !world) return;
    site = { ...besideSpot(p, world.radius_m, off_m), label: `Beside ${p.name}`, see: { lat: p.lat_deg, lon: p.lon_deg } };
    cardOpen = true;
  };
  /** The same for something from a pack's logs, by its own size: a moon lander is a speck from where a base looks well. */
  const visitHeld = async (p: HeldPlace) => {
    if (p.beside_m) return pickHeld(p, p.beside_m);
    const was = site;
    const palette = (await readPartsFile())?.palette;
    const across = heldAcross(ctx?.session.stack().base ?? [], p.id, (shownDay + 0.5) * DAY_S, palette);
    if (site === was) pickHeld(p, across === null ? BESIDE_M : Math.min(BESIDE_M, 20 + 2 * across));
  };
  // ── Somewhere to go: "Find a place" lists the kinds of land this world has and goes to a good one (land-kinds.ts) ──
  let looking = $state(false);
  let foundSays = $state<string | null>(null);
  /** Stand on a shore (GD1): land with something growing on it beside a sea, looking out over the water the way its star rises or sets. */
  async function goToShore() {
    const sub = subject;
    const sys = system;
    const w = worldNow;
    if (watching || !ctx || !sub || !w || !tilesNow || looking) return;
    looking = true;
    foundSays = null;
    const day = campaignDay();
    const faces = [0, 1, 2, 3, 4, 5].map((f) => tilesNow!.find((x) => x.key.face === f && x.key.level === 0));
    const r = await findShore(ctx.session, { system: sys, body: sub.address, radius_m: w.radius_m }, tilesNow, (t) => grown(ctx!.session, sys, sub.address, t), async (lat, lon) => {
      const s = await readPlaceWeather(ctx!.session, { system: sys, body: sub.address, lat, lon, day, ground: groundUnder(faces, lat, lon) });
      return s.ok ? s.weather.now.cloud_cover : 0;
    });
    looking = false;
    if (subject?.address !== sub.address) return;
    if (!r.ok) return void (foundSays = r.why);
    const { lat_deg, lon_deg, heading_deg, basin_m } = r.at;
    // A world that spins backwards has its star rise in the west.
    const time = (r.at.time === "dawn") === ((w.spin_s ?? 1) >= 0) ? "dawn" : "dusk";
    foundSays = `A shore whose sea floor goes down ${fmtM(basin_m)} within a few kilometres, with ${Math.round(r.at.cloud * 100)}% of its sky clouded.`;
    const fine = (v: number) => Math.round(v * 1e5) / 1e5;
    ctx.workspace.landing_site = { body: sub.address, lat_deg: fine(lat_deg), lon_deg: fine(lon_deg), time, arrive: { height_m: eyeM, heading_deg: Math.round(heading_deg), pitch_deg: 0 } };
  }
  let kindsOpen = $state(false);
  let kinds = $state.raw<Land | null>(null);
  /** The kind last gone to and how many times running, so pressing it again goes to the next place like it. */
  let lookedFor = $state.raw<{ id: string; turn: number } | null>(null);
  $effect(() => {
    void tiles;
    kindsOpen = false;
    kinds = null;
    lookedFor = null;
    foundSays = null;
  });
  async function openKinds() {
    kindsOpen = !kindsOpen;
    const sub = subject;
    const t = tiles;
    if (!kindsOpen || watching || !ctx || !sub || !t || looking) return;
    looking = true;
    foundSays = null;
    // Read at each opening: plants set by hand change what grows, and the kernel keeps its own reads.
    const r = await readLand(ctx.session, { system, body: sub.address, measured }, t);
    looking = false;
    if (tiles !== t) return;
    if (!r.ok) return void ((foundSays = r.why), (kindsOpen = false));
    kinds = r.land;
  }
  async function goToKind(kind: LandKind) {
    const sub = subject;
    const t = tiles;
    if (watching || !ctx || !sub || !kinds || looking) return;
    looking = true;
    foundSays = null;
    stormIn = null;
    const turn = lookedFor?.id === kind.id ? lookedFor.turn + 1 : 0;
    lookedFor = { id: kind.id, turn };
    const r = await findLand(ctx.session, { system, body: sub.address, day: campaignDay() }, kinds, kind.id, { turn });
    looking = false;
    if (tiles !== t) return;
    if (!r.ok) return void (foundSays = r.why);
    foundSays = r.at.says;
    site = { lat: Math.round(r.at.lat_deg * 100) / 100, lon: Math.round(r.at.lon_deg * 100) / 100, label: r.at.label };
    cardOpen = true;
  }
  /** The world has a sea somewhere, today. */
  const seaOnMap = $derived(!!tiles?.some((t) => Array.prototype.some.call(t.cover, (c: number) => c === 1 || c === 3)));
  // A place with what a pack's set of sites wants round it (find-ground.ts findSetting): one button for each such set.
  const wanting = $derived(ctx && !watching ? packGroups(ctx.session.stack().base).filter(({ group }) => group.setting?.length) : []);
  /** The storm found on its way there: how far off it is, days from the date it was looked for on. */
  let stormIn = $state<{ day: number; in_days: number } | null>(null);
  /** The clock is moved to this long before it arrives, days. */
  const BEFORE_STORM = 0.25;
  function goBeforeStorm() {
    const s = stormIn;
    const ws = ctx?.workspace;
    if (!s || !ws) return;
    lookAtSecond(ws, seenSecond(ws) + BigInt(Math.round((s.day + s.in_days - BEFORE_STORM - campaignDay()) * DAY_S)));
    stormIn = null;
  }
  async function goToSetting(group: DesignGroup) {
    const sub = subject;
    const sys = system;
    if (watching || !ctx || !sub || !world || looking) return;
    looking = true;
    foundSays = null;
    stormIn = null;
    const day = campaignDay();
    const R = world.radius_m;
    const r = await findSetting(ctx.session, { system: sys, body: sub.address, day, radius_m: R, dam: group.dam }, group.setting!);
    // Where the set's first thing (its pad) stands, so that the one by the river stands on its bank.
    // Where a dam was found, the thing at its end is what stands there, not the pad.
    const byDam = r.ok && r.at.dam ? group.things.find((t) => t.near === "dam") : undefined;
    const from = r.ok ? spotBeside({ lat_deg: r.at.lat_deg, lon_deg: r.at.lon_deg }, R, -(byDam?.east_m ?? 0), -(byDam?.north_m ?? 0)) : null;
    const set = from ? await settleSet(ctx.session, sys, sub.address, R, from, group) : null;
    looking = false;
    if (subject?.address !== sub.address) return;
    if (!r.ok) return void (foundSays = r.why);
    const a = { ...r.at, ...(set?.spots[0] ?? {}) };
    const lacks = group.setting!.filter((w) => (w === "river" ? a.river_m === undefined : w === "hills" ? a.relief_m === undefined : w === "dam" ? !a.dam : !a.storm));
    const off = a.storm?.in_days ?? 0;
    if (a.storm && off > BEFORE_STORM) stormIn = { day, in_days: off };
    foundSays = [
      `Trees up to ${Math.round(a.canopy_m)} m close ${Math.round(a.closure * 100)}% of the sky`,
      ...(a.river_m !== undefined ? [a.dam ? `its river's valley holds a dam ${sayNumber(a.dam.crest_m - a.dam.foot_m, 2)} m high with a lake ${sayNumber((a.dam.lake?.reaches_m ?? 0) / 1000, 2)} km long` : "a river runs through"] : []),
      ...(a.relief_m !== undefined ? [`the hills near it rise ${sayNumber(a.relief_m, 2)} m in a kilometre`] : []),
      ...(a.storm ? [`a ${a.storm.kind === "tropical-cyclone" ? "tropical cyclone" : "storm"} gets there in about ${off < 3 ? `${Math.round(off * 24)} hours` : `${Math.round(off)} days`}, with ${sayNumber(a.storm.rain_mm_day, 2)} mm of rain a day at its worst`] : []),
      ...(lacks.length ? [`nowhere looked at has all it wants on this date (no ${lacks.join(", no ")} here)`] : []),
    ].join("; ") + ".";
    site = { lat: Math.round(a.lat_deg * 1e5) / 1e5, lon: Math.round(a.lon_deg * 1e5) / 1e5, label: group.name };
    setFound = group.things;
    cardOpen = true;
  }
  const worst = $derived(plan ? (plan.hazards.some((h) => h.level === "danger") ? "danger" : plan.hazards.some((h) => h.level === "caution") ? "caution" : "ok") : "");
  const fmtLat = (v: number) => `${Math.abs(v).toFixed(2)}° ${v >= 0 ? "N" : "S"}`;
  const fmtLon = (v: number) => `${Math.abs(v).toFixed(2)}° ${v >= 0 ? "E" : "W"}`;
  const fmtT = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 90 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);
  /** A length that may be under a metre. */
  const fmtFine = (m: number) => (m >= 1 ? fmtM(m) : m >= 0.01 ? `${sayNumber(m * 100, 2)} cm` : `${sayNumber(m * 1000, 2)} mm`);
  const fmtM = (m: number) => (Math.abs(m) >= 10000 ? `${(m / 1000).toFixed(0)} km` : Math.abs(m) >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

  // ── The sea at the site (V10k): the kernel's weather report for the wind and waves there, and the tide now ──────
  // All the sky and sea here is read by one rule (FE3j): again when the place changes or SKY_STEP_DAY of the world's time
  // has gone by, and what was read last stays until the new answer is in. Each was blanked at every tick of a running
  // clock: for the 8 s the clouds took to read, the area's mean sky stood over a clear pad, its drizzle with it, every 30 s.
  const SKY_STEP_DAY = 1 / 96;
  /** The address alone: the page refreshes its copy of the system now and then, and the same world comes as a new object. */
  const skyBody = $derived(subject?.address ?? "");
  let skyDay = NaN;
  /** The day the sky was last asked for: counted from there, not from round quarters, which a date's own rounding can cross back over. */
  const skyAt = $derived.by(() => {
    const day = campaignDay();
    if (!(Math.abs(day - skyDay) < SKY_STEP_DAY)) skyDay = day;
    return skyDay;
  });
  /** When the sky is to be asked for: that day, and the campaign as it stands (an edit may change the air). */
  const skyStep = $derived(`${skyAt}|${ctx?.workspace.revision ?? 0}`);
  const skyPlace = $derived(site && skyBody ? `${system}|${skyBody}|${site.lat}|${site.lon}` : null);
  let seaRead = $state<LandingSea | null>(null);
  const seaKeeps = new KeptRead();
  $effect(() => {
    const [s, sub, sys] = [site!, skyBody, system];
    void skyStep;
    const [t_s, day] = untrack(() => [ctx ? ctx.workspace.now_yr * constant("yr_julian") : 0, campaignDay()]);
    seaKeeps.read(watching ? null : skyPlace, async () => {
      const r = await ctx!.session.weather({ want: "report", system: sys, body: sub, lat: s.lat, lon: s.lon, day });
      return r.ok ? landingSeaOf(r.data, t_s) : null;
    }, (a) => (seaRead = a));
  });

  // ── The weather at the site (WX0): the card's Weather section, the same read as the World level's press. The party is
  // there, so a seat gets what it is like and whether it is safe outside; the rest when the game master shows it. ─────
  let siteWeather = $state.raw<PlaceWeather | null>(null);
  let weatherBusy = $state(false);
  let weatherFailed = $state<string | null>(null);
  let weatherAll = $state(false);
  const weatherKeeps = new KeptRead();
  $effect(() => {
    const [s, sub, sys, t] = [site!, skyBody, system, tiles];
    void skyStep;
    weatherFailed = null;
    const day = untrack(campaignDay);
    weatherKeeps.read(watching || !t ? null : skyPlace, async () => {
      const ground = groundUnder([0, 1, 2, 3, 4, 5].map((f) => t!.find((x) => x.key.face === f && x.key.level === 0)), s.lat, s.lon);
      return readPlaceAndStar(ctx!.session, { system: sys, body: sub, lat: s.lat, lon: s.lon, day, ground });
    }, (r) => {
      siteWeather = r?.ok ? r.weather : null;
      weatherFailed = !r || r.ok ? null : r.message;
    }, (b) => (weatherBusy = b));
  });
  /** GD2: the sky under the steam of a sea that boils (ground-then.ts), over today's weather. */
  const steamOver = (site_z: number) => (then && then.steam_pa > 0 ? steamSky(then.steam_pa, then.sea_left, world?.pressure_bar ?? 0, world?.gravity_m_s2 ?? 9.8, site_z) : null);
  const steamCover = $derived(steamOver(0)?.deck?.cover ?? 0);
  const steamHere = $derived(steamCover > 0.5);
  // ── The cloud the world was drawn with from orbit, laid out round the site (FE3, ground-cloud-patch.ts) ─────────
  let cloudPatch = $state.raw<CloudPatch | null>(null);
  /** Its picture is being read and laid: the sky drawn meanwhile is the site's own, and may change when it comes. */
  let patchLaying = $state(false);
  const patchKeeps = new KeptRead();
  const radiusHere = $derived(world?.radius_m);
  $effect(() => {
    const [s, sub, sys, R] = [site!, skyBody, system, radiusHere];
    // After the card's weather, which says what cloud it rains from here.
    const w = siteWeather;
    const drawn = !watching && !siteSkyFilmed && !!R && !!w && !dry && !steamHere && look === "true";
    const [at_s, epoch_s] = untrack(() => (ctx ? [seenSecond(ctx.workspace), epochSecond(ctx.workspace)] : [0n, 0n]));
    patchKeeps.read(drawn ? skyPlace : null, async (wanted) => {
      const decks = await readCloudDecks(ctx!.session as unknown as Parameters<typeof readCloudDecks>[0], sys, sub, Number(at_s), Number(at_s - epoch_s));
      return decks && wanted() ? readCloudPatch(decks, s, R!, siteCloud(w!, decks)) : null;
    }, (p) => (cloudPatch = p), (b) => (patchLaying = b));
  });
  // With the sea gone nothing falls and no cloud forms; under steam the sky is the steam's.
  const weatherHere = $derived(dry || steamOver(0) ? null : watching ? placeWeatherOf(show?.weather) : siteWeather);
  // ── How it rides on the way down: the weather's rough air over the site, asked of the kernel's descent once flying ──
  let roughHere = $state.raw<RoughAir[] | null>(null);
  let ride = $state.raw<RideSample[] | undefined>(undefined);
  let rideGen = 0;
  /** What its engines do to the ground it comes down on (LB1): the dust it raises on the way. */
  let raises = $state.raw<LandingScar | null>(null);
  /** It came down in the picture just now, not skipped to the ground: its dust still hangs. */
  let flewDown = false;
  $effect(() => {
    const [s, sub, sys, p, flying, told] = [site, subject, system, plan, phase === "flying", show?.rough];
    const g = ++rideGen;
    ride = undefined;
    // What it raised stays known while its dust settles.
    if (phase !== "down") raises = null;
    if (!flying || !s || !sub || !p || !reads) return;
    const [lander, deck] = untrack(() => [flies(), JSON.parse(deckText) as LandingDeck | null]);
    void (async () => {
      let rough = told ?? [];
      if (!watching && !dry) {
        const r = await ctx!.session.weather({ want: "column", system: sys, body: sub.address, lat: s.lat, lon: s.lon, day: campaignDay() });
        const levels = r.ok ? (r.data as { levels?: Parameters<typeof roughAir>[0] }).levels : undefined;
        rough = levels ? roughAir(levels) : [];
      }
      if (g !== rideGen) return;
      roughHere = rough;
      const blast = deck ? null : untrack(() => blastOf(landerShip, footing, landerH));
      const r = await reads.planDescent({ system: sys, body: sub.address, lat_deg: s.lat, lon_deg: s.lon, lander, ...(deck ? { deck } : {}), rough, ...(blast ? { blast } : {}) });
      if (g === rideGen && r.ok) ((ride = r.plan.ride), (raises = r.plan.blast ?? null));
    })();
  });
  // ── What it sounds like there (AS3, AS4): the kernel's air at the site carries it; the sound control plays it if on. ──
  let soundAir = $state.raw<{ air: SoundAir; key: string } | null>(null);
  const soundKeeps = new KeptRead();
  $effect(() => {
    const [s, sub, sys] = [site!, skyBody, system];
    void skyStep;
    const day = untrack(campaignDay);
    soundKeeps.read(!watching && (phase === "flying" || phase === "down") ? skyPlace : null, async () => {
      const r = await ctx!.session.weather({ want: "sound", system: sys, body: sub, lat: s.lat, lon: s.lon, day });
      const air = r.ok ? (r.data as { air?: SoundAir }).air : undefined;
      // No answer this time: the air already known here stands.
      return r.ok || !soundAir ? { air: air ?? NO_AIR, key: `${sub}/${s.lat}/${s.lon}` } : soundAir;
    }, (a) => (soundAir = a));
  });
  /** The game master's screen reads the air; a player's is told it with the rest of the landing. */
  const airHeard = $derived(watching ? (show?.sound_air ? { air: show.sound_air, key: `${followKey}/${show.site.lat_deg}/${show.site.lon_deg}` } : null) : soundAir);
  let plantsHeard = $state.raw<LivingLook["kinds"] | null>(null);
  $effect(() => {
    const [a, lightning, falls, p, climb] = [airHeard, lightningHere, skyHere?.falls ?? null, plan, takeoff.standing ? takeoff.plan : null];
    if (!a || (phase !== "flying" && phase !== "down")) return void hearHere(null);
    const craft = climb ? rocketSound(climb) : p ? landerSound(p.lander, landerSize || landerH, blastOf(landerShip, footing, landerH)) : null;
    hearHere({
      key: `${a.key}/${falls ? `${falls.of}${falls.kind}${falls.width_m}` : "dry"}/${craft?.key ?? "nobody"}`,
      air: a.air,
      falls,
      lightning,
      craft,
      plants: plantsHeard,
      now: soundNow,
    });
  });
  /** What is heard this moment, read from the picture's own figures. The one place this view says where the ear and the craft are. */
  function soundNow(): HeardNow {
    const page = pictureNow();
    const thick = world?.air?.scale_height_m ?? 8000;
    const thins = (up_m: number) => (world?.air ? Math.exp(-Math.max(0, up_m) / thick) : 0);
    const up_m = Math.max(0, heightHere);
    const woods = clip?.woodsRound(eyeNow[0], eyeNow[1]) ?? null;
    const here = { time_s: timesAt(page)[1], wind_m_s: weatherHere?.now.wind_m_s ?? 0, under_cloud: up_m < (skyHere?.deck?.lift_m ?? Infinity), up_m, woods };
    const climb = takeoff.standing ? takeoff.plan : null;
    if (climb) {
      const [s, scene] = [takeoff.now, takeoff.scene];
      if (!takeoff.flying || !s || !scene) return { ...here, rate: clockHeard(), flight: null };
      const camera: string = takeoff.shot.camera;
      // Bolted to her: on her side, or looking back from the stage above as one parts.
      const aboard = camera === "aboard" || camera === "parting" || takeoff.onScreen;
      // What the shot watches is what is heard: the rocket, or its stage on the way home.
      const home = takeoff.shot.home ? takeoff.home : null;
      const at = home ? homePose(climb, scene.rocket, home, scene.foot_z, scene.end_z, takeoff.t_s).at : rocketAt(climb, scene.foot_z, takeoff.t_s).at;
      const thinner = climb.air_at_pad.pressure_pa > 0 ? s.air_pa / climb.air_at_pad.pressure_pa : 0;
      const { max_q_pa, peak_g } = climb.ascent.outcome;
      return {
        ...here,
        rate: takeoff.rate,
        flight: {
          ...(home ? { who: `stage-${home.stage}` } : {}), t_s: takeoff.t_s, at, ear: aboard ? at : eyeNow, heard: aboard ? "aboard" : camera === "beside" || camera === "behind" || camera === "home" ? "alongside" : "ground",
          burn: stageBurns(climb, s), mass_kg: s.mass_kg, speed_m_s: s.speed_m_s, thinner, ear_thinner: aboard ? thinner : thins(up_m), g: s.accel_g,
          // Built to bear the worst of its own climb, and that near its limit (fudge register, FS2-load).
          load: 0.9 * Math.max(max_q_pa > 0 ? s.q_pa / max_q_pa : 0, peak_g > 0 ? s.accel_g / peak_g : 0), knocks: climbKnocks(climb, takeoff.t_s),
        },
      };
    }
    if (!plan || !craft || (phase === "down" && !flewDown && !rising)) return { ...here, rate: clockHeard(), flight: null };
    const flown = !!tel;
    const camera = phase === "flying" ? shotOn.camera : "ground";
    const aboard = camera === "window";
    const down_s = phase === "down" && !rising ? Math.max(0, (page - downAt) / 1000) : rested_s;
    const felt = flown ? rideAt(ride, plan.descent.telemetry, flyT) : null;
    const stands_g = plan.gravity_m_s2 / constant("g0");
    const high = tel?.altitude_m ?? 0;
    return {
      ...here,
      // A leg of the film a few times faster than life is still heard; its fast forward is silent.
      ...(phase === "flying" ? { rate: playRateNow, eases: playRateNow <= FORWARD_PAST ? Math.max(1, playRateNow) : 1 } : { rate: rising ? 1 : clockHeard() }),
      ...(aboard ? { under_cloud: high < (skyHere?.deck?.lift_m ?? Infinity), up_m: high } : {}),
      flight: {
        t_s: flyT + down_s, at: craft.at, ear: aboard ? craft.at : eyeNow, heard: aboard ? "aboard" : camera === "ground" ? "ground" : "alongside",
        burn: [flown ? tel!.thrust * burnNow() : 0], mass_kg: plan.lander.mass_kg, speed_m_s: flown && !(rested_s > 0) ? tel!.speed_m_s : 0,
        thinner: thins(high), ear_thinner: aboard ? thins(high) : thins(up_m), g: flown && !(rested_s > 0) ? tel!.decel_g : stands_g,
        load: felt ? loadNow(felt, shaken_s) : 0, jolt_g: felt?.jolt_g ?? 0, rock_deg: felt?.rock_deg ?? 0, swing_s: felt?.swing_s ?? 0,
        knocks: down_s > 0 && !rising ? 1 : 0,
      },
    };
  }
  /** On the ground the campaign's clock is what runs fast; stopped, the weather keeps to the page's time and is heard. */
  function clockHeard(): number {
    const rate = watching ? 1 : (ctx?.workspace.clock?.rate ?? 1);
    return rate === 0 ? 1 : rate;
  }
  $effect(() => () => hearHere(null));

  // ── The dust and haze in the air over the site (GU1): the weather op's cell nearest the site today ──────────────
  type Haze = NonNullable<LandingShow["haze"]>;
  let hazeRead = $state<Haze | null>(null);
  const hazeKeeps = new KeptRead();
  /** Its read is on its way: the sky is about to change. */
  let hazeBusy = $state(false);
  /** Its haze, its weather or its cloud's own layout is still being read: the sky drawn now is not the one to come. */
  const skyComing = $derived(hazeBusy || weatherBusy || patchLaying);
  $effect(() => {
    const [s, sub, sys] = [site!, skyBody, system];
    void skyStep;
    const day = untrack(campaignDay);
    hazeKeeps.read(watching || !worldNow?.air ? null : skyPlace, async () => {
      const r = await readAirTiles(ctx!.session as unknown as Parameters<typeof readAirTiles>[0], sys, sub, { day, n: 16 });
      return r.ok ? ((hazeAt(r.tiles, s.lat, s.lon) as Haze | undefined) ?? null) : null;
    }, (h) => (hazeRead = h), (b) => (hazeBusy = b));
  });

  const hazeNow = $derived<Haze | null>(watching ? (show?.haze ?? null) : hazeRead);
  // The shared sky tables for this world's air and today's dust (ground-air.ts): a few hundred milliseconds, so worked
  // out once per change of the numbers, never per frame, and not again when the same numbers arrive as a new object (a
  // player's seat gets the haze afresh with every landing message).
  /** What the ground round here sends back up into the air: the widest patch the air over the site is lit from. */
  const groundLit = $derived.by(() => {
    const p = mid ?? near;
    return p ? groundBack(p) : null;
  });
  let airKept: { key: string; air: GroundAir } | null = null;
  const airNow = $derived.by<GroundAir | null>(() => {
    if (!world) return null;
    const a = world.air;
    const haze = thenAir?.burning ? FIRE_SMOKE : dry ? null : hazeUnder(hazeNow, steamCover);
    const shape = a ? { ...airShapeOf(a, world.radius_m), ...(haze ? { haze } : {}), ...(groundLit ? { ground: groundLit } : {}) } : null;
    const key = JSON.stringify([world.radius_m, shape]);
    if (airKept?.key !== key) airKept = { key, air: groundAir(shape, world.radius_m) };
    return airKept.air;
  });
  // The liquid's own numbers (W-sea2 to W-sea4), read once per sea; the words say what the kernel has not sent yet.

  // ── The ground round the site ─────────────────────────────────────────────────────────────
  let phase = $state<"choose" | "loading" | "flying" | "down">("choose");
  /** Seconds of the flight down, as shown now. */
  let flyT = $state(0);
  // Raw: a patch is replaced whole, never edited, and the cave walls and standing rock read it a million times a build.
  // Through a deep `$state` those reads froze the page 13.5 s when a site's landforms arrived, against 7.5 s raw.
  let near = $state.raw<Patch | null>(null);
  let far = $state.raw<Patch | null>(null);
  // Between them, the middle ground two levels finer than the far (Everest's ridges 8 to 30 km off drawn from the
  // kernel's 300 m samples, not the far ground's 1.5 km ones, which drew them as a flat angular outline).
  let mid = $state.raw<Patch | null>(null);
  // The report speaks for the whole band of latitude: only a patch with a sea in it hears of waves and tide.
  const seaHere = $derived(patchHasSea(near) || patchHasSea(far));
  const seaNow = $derived<LandingSea | null>(watching ? (show?.sea ?? null) : seaHere ? seaRead : null);
  const seaOptics = $derived(seaNow?.optics ? readSeaOptics(seaNow.optics) : null);
  // How steep its seas' waves are as a whole (the kernel's `sse.light.sea_glint`), which spreads all they mirror: the year's mean, once a world.
  let waveSlopes = $state<number | null>(null);
  const wavesOf = $derived(look === "true" && !watching && scene && subject ? `${scene.system}|${subject.address}` : "");
  $effect(() => {
    const [sys, body] = wavesOf.split("|");
    if (!sys || !body || !ctx) return void (waveSlopes = null);
    let gone = false;
    void readSeaGlint(ctx.session as unknown as GlintReader, sys, body).then((g) => gone || (waveSlopes = g?.slope_variance ?? null), () => {});
    return () => void (gone = true);
  });
  /** The sea as the picture draws it, but for its clock. */
  const seaDrawn = $derived(seaNow && { wave_m: seaNow.wave_m, period_s: seaNow.period_s, dir_rad: seaNow.wind_m_s < 0 ? Math.PI : 0, gravity_m_s2: world?.gravity_m_s2 ?? plan?.gravity_m_s2 ?? 9.8, tide_m: seaNow.tide_m, ...(seaOptics ? { optics: seaOptics.optics } : {}) });
  const seaTrains = $derived(seaDrawn ? trainsOf(seaDrawn) : []);
  /** The place is open liquid: what floats can stand here. */
  const afloatHere = $derived(!!near && isSea(patchPoint(near, 0, 0).cover));
  let groundFailed = $state<string | null>(null);
  // Lava tube openings near the site (TRUE6): the kernel's cave survey, its fallen roofs cut into the walk patch.
  let openings = $state<CaveOpening[]>([]);
  // The same survey's passages as true 3D pieces (GU10, ground-solids.ts): holes in the drawn ground, their own walls,
  // and floors the walk can stand on inside.
  let caveSurvey: unknown = null;
  /** The caves this world is known for that come this way (GU10d), as the kernel found them; read behind the picture. */
  let recordsHere = $state.raw<RecordCave[]>([]);
  /** Their rock, shaped once for the ground it opens in. */
  let recordsMade: { from: unknown[]; solids: GroundSolid[]; extra: NonNullable<ReturnType<typeof dripsMesh>>[] } | null = null;
  let solids = $state.raw<GroundSolid[]>([]);
  // Where the holes the solids make in the drawn ground are kept (filled once the solids are built).
  const holeList: import("../../../renderer/src/index.ts").GroundHole[] = [];
  /** The walker's feet, m: inside a cave they stand on its floor, not on the ground over it. */
  let feet = Number.NaN;
  /** How far the walker's feet are below the ground over them, m (0 on the ground; inside a cave, its depth). */
  let below = $state(0);
  const NEAR_HALF = 6000;
  // The sea's clock wraps once a day of clock time (CLK1; see the sea in `frame`).
  const SEA_WRAP_S = constant("day");
  const FAR_HALF = 120000;
  const MID_HALF = 30000;
  /** How far from the landing the walk and the drone may go (the baked ground follows the eye wherever it is). */
  const WALK_HALF = 1900;
  /** The middle of the ground drawn finely, m east and north of the site: it goes with whoever moves away (GV8, ground-ahead.ts). */
  let middle: [number, number] = [0, 0];
  /** The same for a test to read, once it has moved. */
  let movedOn = $state("");
  /** The near ground round that middle, once it lies beyond the site's own. */
  let ahead: Patch | null = null;
  /** The next middle, while its ground is read; and one whose ground could not be had. */
  let asking: string | null = null;
  let noMore: string | null = null;
  /** The finest patch that holds a point, for whatever is read off the kernel's ground there. */
  const patchAt = (x: number, y: number): Patch => {
    if (onPatch(near!, x, y)) return near!;
    if (ahead && onPatch(ahead, x, y)) return ahead;
    if (mid && onPatch(mid, x, y)) return mid;
    return far && onPatch(far, x, y) ? far : near!;
  };
  const clampWalk = (x: number, y: number): [number, number] => [Math.max(middle[0] - WALK_HALF, Math.min(middle[0] + WALK_HALF, x)), Math.max(middle[1] - WALK_HALF, Math.min(middle[1] + WALK_HALF, y))];
  /** The most the walk climbs in one go, m: out of a cave only where the ground is that close (a mouth, a ramp). */
  const CLIMB_M = 1.5;
  // The baked ground below the fact floor (GU2): the kernel's tiles round the site at the near level, and the clipmap
  // made from them once the drawing tier is known (its size is the tier's).
  let clipTiles: SurfaceTile[] = [];
  /** What this world's plants look like (VG4), where anything lives on its land. */
  let clipLiving: LivingLook | null = null;
  /** How thick the kernel says they are set to grow, as this screen last read it ("" as grown). */
  let growthRead = $state("");
  let clip: GroundClipmap | null = null;
  let clipTier: ClipmapTier | null = null;
  let groundSays = $state("");
  // The kernel's ground character on the clip tiles and the landforms round the site (GU3's read), once read: the
  // baked ground is made again from them (until then it draws from the site's roughness alone).
  type GroundChar = { seed: number; tiles: GroundCharacterTile[]; landforms: Landform[]; stamped: Landform[]; rivers: River[]; /** What runs and lies there, in the kernel's word. */ liquid?: string };
  let groundChar: GroundChar | null = null;
  let builtChar: GroundChar | null = null;
  let groundCharAsk = 0;
  // Counts the landings begun, so the baked ground's late tiles are taken only by the landing that asked for them.
  let landRun = 0;
  /**
   * A ground character read is on its way. Until it comes the baked ground draws no fine bumps: the landing check's
   * `roughness_m` measures the whole site's unevenness (31 m in Utah's canyons), and drawn as the first bump at the
   * clipmap's spacing it made 19 m spikes for the few seconds before the read arrived, then snapped smooth (Alex on
   * the RTX 4070, 11 Dec 2026). A world with no ground character still falls back to the site's roughness.
   */
  let charPending = false;
  let builtPending = false;
  /** The landforms asked for round the site: out past the walk, and none smaller than this (the kernel's cell budget). */
  const LANDFORM_RADIUS = 2500;
  const LANDFORM_MIN = 5;
  /** Levels of baked ground drawn last frame (0 in the 3D diagram or before any is baked). */
  let groundLevels = $state(0);
  /** Landforms stamped on the baked ground (null until the ground character is read). */
  let groundLandforms = $state<number | null>(null);
  /** Rivers carved into the baked ground. */
  let groundRivers = $state(0);
  /** Rocks drawn as shapes near the eye (GU5; the rest are bumps in the ground). */
  let groundRocks = $state(0);
  /** Plants stand on the ground drawn (True): "early" when that is before the kernel's read of where they grow, for tests. */
  let groundPlants = $state<"" | "yes" | "early">("");
  /** One sentence for the ground note: how far below the fact floor is drawn, and from what. */
  function groundLine(gs: { levels: number; finest_m: number; triangles: number } | null, rough: number, landforms: number | null, rivers: readonly River[] = []): string {
    if (look === "3d") return "The Chart's diagram shows the kernel's ground alone.";
    if (!gs) return clip ? "Finer ground is still being made." : "";
    if (landforms === null && !(rough > 0)) return "No roughness is worked out for this ground, so nothing finer is drawn; the ground between the kernel's samples is smoothed.";
    const finest = fmtFine(gs.finest_m);
    const tail = `the same in the same place on every screen (${gs.levels} levels, ${sayNumber(gs.triangles / 1e6, 2)} million triangles).`;
    if (landforms === null) return `Finer, down to ${finest} round the eye, is drawn from the site's roughness and its rock, ${tail}`;
    const lf = landforms === 0 ? "no landforms too small for the kernel's heights lie near" : `${sayNumber(landforms, 0)} landform${landforms === 1 ? "" : "s"} too small for the kernel's heights ${landforms === 1 ? "is" : "are"} stamped on it`;
    const flowing = rivers.filter((r) => r.state === "flowing").length;
    const still = rivers.length - flowing;
    const rv = !rivers.length ? "" : ` ${rivers.length === 1 ? "One river channel is" : `${sayNumber(rivers.length, 0)} river channels are`} carved where the kernel routes the water; ${flowing === 0 ? "none runs now (frozen or dry)" : flowing === rivers.length ? "the water runs at the kernel's speed" : `${sayNumber(flowing, 0)} run${flowing === 1 ? "s" : ""} at the kernel's speed, ${sayNumber(still, 0)} frozen or dry`}.`;
    return `Finer, down to ${finest} round the eye, is drawn from the kernel's ground character sample by sample (how rough at the floor, how fast bumps shrink), and ${lf}; ${tail}${rv}${groundMaterialLine(gs)}`;
  }
  /** GU4 and GU5: what the ground is made of and what stands on it, from the same read. */
  function groundMaterialLine(gs: { rocks?: number; levels: number } | null): string {
    if (!clip?.structuresUsed.size) return "";
    const names = [...clip.structuresUsed].map((k) => STRUCTURES[k]!.name);
    const made = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    const rocks = !clip.rockClasses.length ? " No rocks are worked out here." : ` Rocks follow the kernel's share and largest block${gs?.rocks ? `, ${sayNumber(gs.rocks, 0)} of them near you drawn as shapes` : ""}.`;
    return ` Its grain is ${made}, coloured by the kernel's own reflectance.${rocks}`;
  }
  /** Read the ground character on the clip tiles and the landforms round the site (in the background), then make the baked ground again from them. */
  async function readCharacter() {
    const ask = ++groundCharAsk;
    const sub = subject;
    const at = site;
    const keys = clipTiles.map((t) => t.key);
    if (!reads?.groundCharacter || !sub || !at || !keys.length || !world) return;
    charPending = true;
    try {
      // The landforms round the site, and round the ground's middle where that has gone further on.
      const got = await characterOf(sub, latLonAt(0, 0), keys, () => ask === groundCharAsk);
      const more = got && site && world && (middle[0] || middle[1]) ? await characterOf(sub, latLonAt(...middle), [], () => ask === groundCharAsk) : null;
      if (!got || ask !== groundCharAsk) return;
      groundChar = more ? { ...got, landforms: together(got.landforms, more.landforms), stamped: together(got.stamped, more.stamped), rivers: together(got.rivers, more.rivers) } : got;
      // The baked ground is made again from it on the next frame.
      groundStage?.invalidate();
    } finally {
      if (ask === groundCharAsk) {
        charPending = false;
        groundStage?.invalidate();
      }
    }
  }
  /** A place on the ground, m east and north of the site, by its latitude and longitude. */
  function latLonAt(x: number, y: number): { lat: number; lon: number } {
    if (!x && !y) return { lat: site!.lat, lon: site!.lon };
    const v = localToDir(siteFrame(site!.lat, site!.lon), x, y, world!.radius_m);
    return { lat: (Math.asin(v[2]) * 180) / Math.PI, lon: (Math.atan2(v[1], v[0]) * 180) / Math.PI };
  }
  /** The kernel's character of some tiles, with the landforms and rivers round a place; null where the world has none, or it is no longer wanted. */
  async function characterOf(sub: NonNullable<typeof subject>, at: { lat: number; lon: number }, keys: SurfaceTile["key"][], wanted: () => boolean): Promise<GroundChar | null> {
    let got: GroundChar | null = null;
    for (let i = 0; i === 0 || i < keys.length; i += 16) {
      const r = await reads!.groundCharacter!({ system, body: sub.address, tiles: keys.slice(i, i + 16), ...(i === 0 ? { site: { lat_deg: at.lat, lon_deg: at.lon, radius_m: LANDFORM_RADIUS, min_size_m: LANDFORM_MIN } } : {}) });
      // A world with no ground character keeps the site's roughness: nothing else changes.
      if (!wanted() || !r.ok) return null;
      const tiles = unpackGroundTiles(r.ground.tiles);
      const had = got as GroundChar | null;
      const liquid = (r.ground as { liquid?: string }).liquid;
      got = had ? { ...had, tiles: [...had.tiles, ...tiles] } : { seed: r.ground.place_seed, tiles, landforms: r.ground.landforms?.landforms ?? [], stamped: r.ground.landforms?.stamped ?? [], rivers: (r.ground.rivers ?? []) as River[], ...(liquid ? { liquid } : {}) };
    }
    return got;
  }
  /** One going `way` (m/s east and north) is at a spot: ask for the ground further on when it is needed, and lay it when it is all there. */
  function lookAhead(x: number, y: number, way: readonly [number, number]) {
    if (asking || !clip || !built || charPending || !near || !world || plantsBusy) return;
    const to = nextMiddle(middle, [x, y], way, world.radius_m);
    if (!to || to.join() === noMore) return;
    asking = to.join();
    void goOn(to).then((went) => {
      if (!went) noMore = to.join();
    }).finally(() => (asking = null));
  }
  async function goOn(to: [number, number]): Promise<boolean> {
    const [sub, at, ask, laying, from] = [subject!, site!, groundCharAsk, near!, grows];
    const still = () => site === at && subject === sub && near === laying && groundCharAsk === ask && grows === from;
    let got = { tiles: [] as SurfaceTile[], look: null as LivingLook | null };
    const n = await readGround(laying.level, clipReach(laying), () => 3, (tiles, look) => (got = { tiles, look }), to);
    // Ground the kernel knows less well than the site's is another grid: it ends there.
    if (!still()) return true;
    if (typeof n === "string" || n.level !== laying.level || n.missing) return false;
    const beyond = Math.max(Math.abs(to[0]), Math.abs(to[1])) + WALK_HALF + 600 > laying.half_m ? await readGround(laying.level, NEAR_HALF, () => laying.n, undefined, to) : null;
    if (!still()) return true;
    if (typeof beyond === "string") return false;
    let char = groundChar;
    if (char && reads?.groundCharacter) {
      const name = (k: SurfaceTile["key"]) => `${k.face}/${k.level}/${k.x}/${k.y}`;
      const have = new Map(char.tiles.map((t) => [name(t.key as SurfaceTile["key"]), t]));
      const more = await characterOf(sub, latLonAt(...to), got.tiles.map((t) => t.key).filter((k) => !have.has(name(k))), still);
      if (!still()) return true;
      if (!more) return false;
      // What lies round the site stays known; what was passed on the way is asked for again when one comes back.
      siteChar ??= char;
      const want = new Set(got.tiles.map((t) => name(t.key)));
      char = { ...char, tiles: [...char.tiles.filter((t) => want.has(name(t.key as SurfaceTile["key"]))), ...more.tiles], landforms: together(siteChar.landforms, more.landforms), stamped: together(siteChar.stamped, more.stamped), rivers: together(siteChar.rivers, more.rivers) };
    }
    if (!still() || !layAhead) return true;
    middle = to;
    movedOn = to.map(Math.round).join();
    ahead = beyond;
    clipTiles = got.tiles;
    if (got.look) clipLiving = got.look;
    groundChar = builtChar = char;
    await layAhead();
    noMore = null;
    groundStage?.invalidate();
    return true;
  }
  /** The site's own landforms and rivers, once the ground has gone further on. */
  let siteChar: GroundChar | null = null;
  /** Lays what was read further on under the ground that is drawn (`buildMeshes`). */
  let layAhead: (() => Promise<void>) | null = null;
  /** The ground over ±half about the site at a level (or the kernel's floor, when it names a coarser one), on a grid of `nFor(spacing)` points a side. */
  /** Where the sea stands at the date shown, m from today's level (ground-then.ts): minus infinity once it is gone. */
  let seaKept: { of: SurfaceTile[]; key: string; m: number } | null = null;
  function seaLevel(): number {
    if (!tilesNow) return 0;
    if (seaKept?.of !== tilesNow || seaKept.key !== grows) seaKept = { of: tilesNow, key: grows, m: seaStandsAt(tilesNow, growsUnder(grows)?.sea_left ?? 1) };
    return seaKept.m;
  }
  const seaZ = () => Math.max(-1e5, seaLevel());
  async function readGround(level: number, half: number, nFor: (spacing_m: number) => number, keep?: (laid: SurfaceTile[], look: LivingLook | null) => void, about: [number, number] = [0, 0]): Promise<Patch | string> {
    const sub = subject!;
    const w = world!;
    // One may leave the ground while it is read.
    const at = site!;
    // DN1: tiles the way down already read (the near rung) are not read again, nor the floor found again.
    const nearKey = `${system}|${sub.address}`;
    let L = Math.min(level, nearFloor(nearKey) ?? level);
    const c = latLonAt(...about);
    for (let tries = 0; tries < 3; tries++) {
      const keys = patchKeys(c.lat, c.lon, half, L, w.radius_m, tiles![0]!.samples).slice(0, 24);
      const held = nearTiles(nearKey);
      const have = keys.map((k) => held.get(`${k.face}/${k.level}/${k.x}/${k.y}`)).filter((t): t is SurfaceTile => !!t);
      const ask = keys.filter((k) => !held.has(`${k.face}/${k.level}/${k.x}/${k.y}`));
      const asked = ask.length ? await reads!.surfaceTilesAt(system, sub.address, ask) : ({ ok: true, tiles: [], refused: [] } as const);
      if (!asked.ok) return asked.message;
      keepNear(nearKey, asked.tiles);
      const r = { ...asked, tiles: withSeaAt([...have, ...asked.tiles], seaLevel()) };
      const floor = r.refused.map((x) => floorFromRefusal(x.why)).find((x) => x !== null);
      if (floor !== undefined && floor !== null && floor < L) {
        L = floor;
        continue;
      }
      if (!r.tiles.length) return r.refused[0]?.why ?? "no tiles";
      // The finer ground in the globe's own colours (the sheet's measured rows, then what stains it, TRUE4), and stood on
      // the lump (RW16a).
      const optics = opticsOf.get(coloursKey);
      const near = await grownNear(reads!, system, sub.address, withLiquid(optics ? await inSlices(stainTilesSteps(await inSlices(withGroundSteps(r.tiles, optics)), stainsOf.get(coloursKey) ?? [])) : r.tiles, liquidOf(undefined, sub.address)), growsUnder(grows));
      const laid = near.tiles;
      keep?.(laid, near.look);
      return readPatch(laid, at.lat, at.lon, w.radius_m, half, nFor(laid[0]!.spacing_m), seaZ(), w.figure ? smallBodyShape(w.figure, sub.address).mean : undefined, about);
    }
    return "the kernel would not give tiles at any level asked";
  }
  /** The kernel's ground round the site, near, middle and far, or why it could not be read. */
  async function readAround(): Promise<{ n2: Patch; mid: Patch | null; b: Patch } | string> {
    if (!site || !world || !tiles) return "no site";
    const spacing0 = tiles[0]!.spacing_m;
    const fine = levelFor(spacing0, 100);
    // The near ground on a grid at the kernel's own spacing; the middle ground two levels coarser and the far ground
    // four.
    const n2 = await readGround(fine, NEAR_HALF, (sp) => Math.min(321, Math.round((2 * NEAR_HALF) / sp) + 1));
    if (typeof n2 === "string") return n2;
    const [m2, b] = await Promise.all([readGround(Math.max(0, n2.level - 2), MID_HALF, (sp) => Math.min(257, Math.round((2 * MID_HALF) / sp) + 1)), readGround(Math.max(0, n2.level - 4), FAR_HALF, () => 161)]);
    if (typeof b === "string") return b;
    // The middle ground only where it is finer than the far (a world whose floor stops it reads the far's level).
    return { n2, b, mid: typeof m2 !== "string" && m2.step_m < b.step_m / 2 ? m2 : null };
  }
  /** How far from the site a baked ground of `n` points a side reaches (the largest tier's, if not given): its level 0, the walk beyond it, and a cell. */
  const clipReach = (p: Patch, n: number = CLIPMAP_TIERS.ultra.n) => ((n - 1) / 2) * p.spacing_m + WALK_HALF + 2 * p.spacing_m;
  /** The baked ground's own tiles: the near level over the largest tier's level 0 and the walk beyond it. */
  async function readClip(n2: Patch): Promise<{ tiles: SurfaceTile[]; look: LivingLook | null }> {
    const clipHalf = clipReach(n2);
    let got = { tiles: [] as SurfaceTile[], look: null as LivingLook | null };
    await readGround(n2.level, clipHalf, () => 3, (tiles, look) => (got = { tiles, look }), middle);
    return got;
  }
  async function land(arrive?: Arrive) {
    if (!site || !world || !tiles) return;
    phase = "loading";
    groundFailed = null;
    groundLaid = 0;
    forgetScar();
    // The date may move on while the ground is read (GD2): then it is laid again, or a sea long boiled away stays lying.
    const landedFor = grows;
    laidFor = null;
    const got = await readAround();
    if (typeof got === "string") return void ((groundFailed = got), (phase = "choose"));
    const { n2, b } = got;
    clipTiles = [];
    middle = [0, 0];
    movedOn = "";
    // The place as it is now: she may have gone elsewhere by the time the ground is read.
    const spot = { body: subject!.address, lat_deg: site!.lat, lon_deg: site!.lon };
    const finish = async () => {
      const asked = groundCharAsk;
      const ground = await readClip(n2);
      clipTiles = ground.tiles;
      // Its character is read right after the caves. Said now, or the ground was laid once more in between, rough as the
      // site and with the stand-in seed's own wood on it.
      if (reads?.groundCharacter && clipTiles.length && asked === groundCharAsk) charPending = true;
      clipLiving = ground.look;
      plantsHeard = ground.look?.kinds ?? null;
      growthRead = ground.look?.growth?.id ?? "";
      const cv = reads?.surveyCaves ? await reads.surveyCaves({ system, ...spot, radius_km: 25 }) : null;
      return { openings: cv && cv.ok ? caveOpenings(cv.caves) : [], survey: cv && cv.ok ? (cv.caves as unknown) : null };
    };
    feet = Number.NaN;
    // DN5: the eye stands on the near and far ground at once, arriving over the site or flying down to it; the baked
    // ground's tiles and the cave survey follow, and the meshes are built again when they come (no blank page while
    // they are read). The flight down no longer waits for them either: they took about 5 s of the 12 s between Land and
    // the lander in the air, and the flight itself lasts 24 s (run-through red on main from 16 Dec 2026).
    {
      // Still this landing: no later landing began and the ground was not dropped. (Not `near !== n2`: `near` is
      // state, so it holds a proxy of n2, never n2 itself, and the late tiles were never taken.)
      const ask = groundCharAsk;
      const run = ++landRun;
      void finish().then((o) => {
        if (run !== landRun || ask !== groundCharAsk) return;
        openings = o.openings;
        caveSurvey = o.survey;
        built = false;
        void readCharacter();
        void reads?.recordCaves?.({ system, body: subject!.address, lat_deg: site!.lat, lon_deg: site!.lon }).then((r) => {
          if (run !== landRun || !near || !r.ok) return;
          const here = r.caves.filter((c) => c.parts.some((p) => p.points.some((q) => Math.hypot(q.x_m, q.y_m) < 2 * WALK_HALF)));
          if (!here.length) return;
          recordsHere = here;
          built = false;
          groundStage?.invalidate();
        });
        if (landedFor === grows) laidFor = landedFor;
        else void replant();
      }, (e: unknown) => {
        if (run === landRun && ask === groundCharAsk) charPending = false;
        throw e;
      });
    }
    near = n2;
    far = b;
    mid = got.mid;
    middle = [0, 0];
    movedOn = "";
    ahead = siteChar = null;
    noMore = null;
    built = false;
    groundChar = null;
    walk = { x: 0, y: 0, yaw: Math.PI / 2, pitch: -0.05 };
    playedAt = 0;
    rested_s = 0;
    flyU = 0;
    if (arrive) {
      // Over the site at once, looking the way the camera above looked (heading clockwise from north; walk.yaw is
      // counted from east, anticlockwise).
      const deg = Math.PI / 180;
      walk = { x: 0, y: 0, yaw: (90 - (arrive.heading_deg ?? 0)) * deg, pitch: Math.max(-1.5, Math.min(1.5, (arrive.pitch_deg ?? -5) * deg)) };
      hover = hoverAt(arrive.height_m);
      phase = "down";
      return;
    }
    if (!watching) cargo.load();
    phase = plan && track.length ? "flying" : "down";
  }
  // ── The world's plants, set by hand (VG7) ──────────────────────────────────────────────────
  /** What the world's record sets its plants to; the kernel draws them so for every screen and from every height. */
  let plantsSet = $state({ growth: "", shapes: "" });
  /** Something grows on this world's land, so there is something to set. */
  const planted = $derived(!!tiles?.some((t) => t.plants_rgba));
  let plantsBusy = $state(false);
  /** A press shows at once, while the kernel writes it down and reads the ground again. */
  let plantsAsked = $state<{ growth: string; shapes: string } | null>(null);
  const plantsShown = $derived(plantsAsked ?? plantsSet);
  let plantsFailed = $state<string | null>(null);
  /** The world and the setting its ground was last read with. */
  let plantsRead = "";
  const plantsKey = $derived(watching ? (show?.plants ?? "|") : `${plantsSet.growth}|${plantsSet.shapes}`);
  const readPlants = newestOnly();
  // The record is what counts, so an Undo, or a change made on another screen, shows here as a press does.
  $effect(() => {
    if (watching || !ctx) return;
    void ctx.workspace.revision;
    const sub = subject;
    const sys = system;
    if (!tiles || !sub) return;
    const session = ctx.session;
    readPlants(() => session.resolvedSystem(sys).then((rs) => {
      if (!rs.ok || subject?.address !== sub.address) return;
      const f = (rs.result.facts as Record<string, Record<string, Json>>)[sub.address] ?? {};
      const said = (k: string) => (typeof f[k] === "string" ? (f[k] as string) : "");
      const next = { growth: said(PLANT_FACTS.growth), shapes: said(PLANT_FACTS.shapes) };
      if (next.growth !== plantsSet.growth || next.shapes !== plantsSet.shapes) plantsSet = next;
    }));
  });
  // The ground is laid again with what grows on it now: the globe's tiles, and round the site where anybody stands.
  $effect(() => {
    const key = `${subjectKey}\n${plantsKey}\n${grows}`;
    if (!tiles || !worldNow) return;
    untrack(() => {
      const [had, now] = [plantsRead, key];
      if (had === now) return;
      plantsRead = now;
      // A world just opened was read as its record has it, today.
      if (had.startsWith(`${subjectKey}\n`) || grows) void replant();
    });
  });
  // For the page: the finer ground has all come and nothing more is being drawn for it.
  let groundStill = $state(false);
  let plantRun = 0;
  /** The date's growth the ground here is laid with (`grows`), and the date the last whole picture was drawn at. */
  let laidFor = $state<string | null>("");
  let wholeAt = $state("");
  const dateKey = $derived(then ? String(then.age_myr) : "now");
  // The star as it lives (its cells, spots and limb), read once its disc is wide enough to show them.
  const STAR_FACE_FROM = (1.5 * Math.PI) / 180;
  let starLive = $state.raw<LiveStar | null>(null);
  /** The star whose face has been answered for ("" when its disc is too small to show one). */
  let starFor = $state("");
  /** For a film (scripts/trailer/ground-ages.mjs, the event `sse-film-star`): how many of its cells' lives the star's surface has run, in place of its own clock. */
  let starFilmed = $state<number | null>(null);
  /** And the event `sse-film-clock`: the second the waves, the cloud, the rain and the flames stand at, in place of the running clock. */
  let clockFilmed = $state<number | null>(null);
  /** And `sse-film-sky` ("site"): the sky from the site's own weather alone, without the orbit view's picture, whose banks lie over the same places every day. */
  let siteSkyFilmed = $state(false);
  $effect(() => {
    const star = (e: Event) => (starFilmed = Number((e as CustomEvent<number>).detail));
    const clock = (e: Event) => (clockFilmed = Number((e as CustomEvent<number>).detail));
    const sky = (e: Event) => (siteSkyFilmed = (e as CustomEvent<string>).detail === "site");
    host?.addEventListener("sse-film-sky", sky);
    host?.addEventListener("sse-film-star", star);
    host?.addEventListener("sse-film-clock", clock);
    return () => {
      host?.removeEventListener("sse-film-sky", sky);
      host?.removeEventListener("sse-film-star", star);
      host?.removeEventListener("sse-film-clock", clock);
    };
  });
  const starLiveKey = $derived(!watching && scene && worldNow?.star && world && Math.asin(world.sun_radius) >= STAR_FACE_FROM / 2 ? starKey(system, worldNow.star, starGiven(scene, worldNow.star)) : "");
  /** GD1, for a film: the ground is laid for the date shown, baked, its star's own face read, and drawn since. */
  const readyFor = $derived(laidFor === grows && !plantsBusy && !hazeBusy && (!then || kFor === dateKey) && starFor === starLiveKey ? [dateKey, starFilmed, clockFilmed].filter((x) => x !== null).join("|") : null);
  const pictureWhole = $derived(phase === "down" && groundStill && readyFor !== null && wholeAt === readyFor);
  const starName = $derived(scene?.subjects.find((x) => x.address === worldNow?.star)?.label ?? "Its star");
  const thenSays = $derived(then && subject ? dateWords(then, { world: subject.label, star: starName }, then_k, thenAir?.burning) : []);
  // How warm the ground is at the date shown and what air lies on it: the kernel's, asked once the date stands still a
  // moment. A seat is sent what the game master's screen read.
  $effect(() => {
    const [t, sub, key] = [then, subject, dateKey];
    const sys = system;
    if (watching) return void (kFor = key);
    if (!t || !sub || !reads?.livingCover) return void (thenRead = null);
    let off = false;
    const wait = setTimeout(() => {
      const under = { starlight: t.starlight, sea_left: t.sea_left, air_left: t.air_left, steam_pa: t.steam_pa };
      void (async () => {
        const r = await reads!.livingCover!({ system: sys, body: sub.address, tiles: [], under });
        const said = r.ok ? r.living.then : undefined;
        const air = said && airToday ? await readAirThen(ctx!.session, sub.address, airToday, said) : null;
        if (!off) ((thenRead = said ? { t_k: said.t_surface_k, pressure_bar: said.pressure_bar, air, burning: !!said.burning } : null), (kFor = key));
      })();
    }, 120);
    return () => ((off = true), clearTimeout(wait));
  });
  async function replant() {
    const sub = subject;
    if (!sub || !tiles || !tilesNow || !reads) return;
    const run = ++plantRun;
    const g = gen;
    const laying = grows;
    plantsBusy = true;
    // Laid from the map as it is today, bare: what stood there is laid again, or not.
    const bare = tilesNow.map(({ plants_rgba: _p, living: _l, ...t }) => t as SurfaceTile);
    const laid = await grown(reads, system, sub.address, withSeaAt(bare, seaLevel()), growsUnder(grows));
    if (g !== gen) return void (plantsBusy = false);
    if (run !== plantRun) return;
    tiles = laid;
    const at = site;
    let done = !at;
    if (near && at) {
      const got = await readAround();
      const ground = typeof got === "string" ? null : await readClip(got.n2);
      if (run === plantRun && g === gen && at === site && near && typeof got !== "string" && ground) {
        near = got.n2;
        if (ahead) {
          const on = await readGround(got.n2.level, NEAR_HALF, () => got.n2.n, undefined, middle);
          ahead = typeof on === "string" ? null : on;
        }
        mid = got.mid;
        far = got.b;
        clipTiles = ground.tiles;
        clipLiving = ground.look;
        plantsHeard = ground.look?.kinds ?? null;
        growthRead = ground.look?.growth?.id ?? "";
        built = false;
        done = true;
        groundStage?.invalidate();
      }
    }
    if (run !== plantRun) return;
    plantsBusy = false;
    // Ground still being read lays itself when it comes (`land`).
    if (done) laidFor = laying;
  }
  /** Why the plants cannot be set just now: a change here goes into the campaign, and the ground is drawn from it alone, never from a what-if. */
  const plantsHeld = $derived(watching ? null : ctx!.workspace.branch ? "Keep or throw away the what-if to change these." : deskTries(ctx!.workspace.desk) ? "Change these on Edit or Play." : null);
  async function setPlants(field: keyof typeof PLANT_FACTS, value: string) {
    if (!ctx || !subject || !mayMark || plantsHeld || plantsShown[field] === value) return;
    plantsAsked = { ...plantsShown, [field]: value };
    const asked = plantsAsked;
    // The one way a view changes something, so the Undo button takes it back.
    const says = (v: string) => (field === "growth" ? (PLANT_GROWTHS.find((g) => g.id === v)?.label ?? "As grown") : plantShapesOf(v).map((s) => PLANT_SHAPES.find((x) => x.id === s)!.label).join(", ") || "This world's own");
    const was = plantsSet[field];
    const r = await commitEdit(ctx.session, ctx.workspace, { address: subject.address, field: PLANT_FACTS[field], value, display: says(value), before: { value: was || null, display: says(was) } });
    plantsFailed = r.status === "applied" ? null : r.status === "refused" ? r.reason : r.status === "error" ? r.message : "The change waits for the game master's screen.";
    if (r.status === "applied") plantsSet = { ...plantsSet, [field]: value };
    // The last press answered: the record speaks again.
    if (plantsAsked === asked) plantsAsked = null;
  }
  function flipShape(id: string) {
    const on = plantShapesOf(plantsShown.shapes);
    void setPlants("shapes", PLANT_SHAPES.map((s) => s.id).filter((s) => (s === id ? !on.includes(id) : on.includes(s))).join(","));
  }
  function skip() {
    toGround();
  }
  /** The highest the eye hovers while scouting: System True's lowest point over this world, where the zoom came down. */
  const hoverTop = $derived(world ? Math.max(CLOSE_FLOOR_M, CLOSE_FLOOR_SHARE * world.radius_m) : CLOSE_FLOOR_M);
  /** Back to where the zoom came down from: what is on the screen stays until the world from above is drawn. */
  function backAbove(b: NonNullable<Arrive["back"]>) {
    if (!ctx?.goPlace) return;
    const c = ctx;
    const go = () => {
      c.goPlace!(b.place);
      if (!b.chosen) c.workspace.select(null);
      if (b.camera) c.workspace.aim = b.camera;
    };
    if (onePicture) onePicture.hold("system", go);
    else go();
  }
  /** The lowest the wheel brings the eye, m: a picture about 5 mm across, the near end of the one space axis. */
  const STOOP_M = 0.004;
  /** The eye's height over the ground kept from a place or a pose: null for a person standing (and for none given). */
  const hoverAt = (m: number): number | null => (!(m > 0) || Math.abs(Math.log(m / eyeM)) < 0.05 ? null : Math.max(STOOP_M, Math.min(hoverTop, m)));
  /** A turn of the wheel stops a moment at a standing person's eyes, ms, so that coming down ends on foot and not with the nose in the dust. */
  const STAND_MS = 400;
  let stoodAt = -Infinity;
  /** Under a standing person's eyes the wheel closes on the ground under the pointer, no faster than this many heights a step. */
  const CLOSE_IN = 12;
  /** DN5: while scouting, the wheel moves the eye up and down over the ground, a step a fixed share of its height. */
  function hoverWheel(e: WheelEvent) {
    if (!scout || phase !== "down" || watching) return;
    e.preventDefault();
    const h0 = hover ?? eyeM;
    // At the top already and going up: back to where the zoom came down from, the camera as it was (DN5).
    if (e.deltaY > 0 && h0 >= hoverTop * 0.999 && backUp && ctx?.goPlace) {
      const b = backUp;
      // Over the place the eye has come to.
      const over = groundStage?.port.pose();
      return backAbove(b.camera && over && over.about === b.camera.about && !b.camera.look ? { ...b, camera: { ...b.camera, eye_dir: over.eye_dir, frame: "turning" } } : b);
    }
    const next = h0 * Math.exp(Math.max(-1, Math.min(1, e.deltaY / 400)));
    if (h0 !== eyeM && (next - eyeM) * (h0 - eyeM) <= 0) {
      hover = null;
      stoodAt = performance.now();
      return;
    }
    if (next < eyeM && h0 <= eyeM) {
      if (performance.now() - stoodAt < STAND_MS) return;
      const to = Math.max(STOOP_M, next);
      const box = groundEl?.getBoundingClientRect();
      const g = e.deltaY < 0 && box ? groundUnderPress(e.clientX - box.left, e.clientY - box.top) : null;
      if (g) {
        const [dx, dy] = [(g[0] - walk.x) * (1 - to / h0), (g[1] - walk.y) * (1 - to / h0)];
        const few = Math.min(1, (CLOSE_IN * h0) / Math.max(1e-9, Math.hypot(dx, dy)));
        const at = [walk.x + dx * few, walk.y + dy * few] as const;
        // Never through a wall or off a ledge on the way.
        if (!solids.length || (!blockedAt(solids, at[0], at[1], feet) && Math.abs(standAt(solids, at[0], at[1], feet, groundAt(at[0], at[1]).z) - feet) <= CLIMB_M)) [walk.x, walk.y] = at;
      }
      hover = to;
      return;
    }
    hover = next === eyeM ? null : Math.min(hoverTop, next);
    // Near the top the head turns to how the world is seen from above, so that the picture goes on from there.
    if (e.deltaY > 0 && backUp && next > hoverTop * MEETS_FROM) {
      const u = Math.min(1, Math.log(next / h0) / Math.max(1e-6, Math.log(hoverTop / h0)));
      const to = { yaw: ((90 - cameDown.heading_deg) * Math.PI) / 180, pitch: Math.max(-1.4, (cameDown.pitch_deg * Math.PI) / 180) };
      walk.yaw += Math.atan2(Math.sin(to.yaw - walk.yaw), Math.cos(to.yaw - walk.yaw)) * u;
      walk.pitch += (to.pitch - walk.pitch) * u;
    }
  }
  // The party's ship's own model on the ground (LR6b): the GM reads its numbers (the kernel's ship record, as Ships
  // and stations does), the kernel's ship_sums needs of it (SS1) and the build kept with the construct (CM14b: a ship is its parts),
  // and sends them with the landing; every screen builds it from the parts pack (a ship with no kept build opens as
  // parts, as the ship builder opens it) and stands it on its tail where it came down. A design is built the same way.
  let ownModel = $state<{ ship: Json; needs: Json; style: string; seed?: number; overrides?: Json; build?: Json; states?: Json; look?: Json; parts?: Json } | null>(null);
  /** The party's ship's own model is still being read. */
  let modelDue = $state(false);
  let mgen = 0;
  $effect(() => {
    const ph = landerPick === "party" ? partyHere : null;
    const design = flownPick;
    if (watching) return;
    const g = ++mgen;
    ownModel = null;
    partyDesign = null;
    modelDue = !!ph && !!ctx && !design;
    // A pack's own parts go with the ship, as with what is built on the ground: a seat has only the app's parts pack.
    const own = async (m: typeof ownModel, packs: readonly unknown[]) => {
      const parts = m?.build ? ((await packParts(packs))?.(m.build as unknown as BuildRecipe) ?? []) : [];
      if (g === mgen) ownModel = m && parts.length ? { ...m, parts: parts as unknown as Json } : m;
    };
    if (design && "build" in design.made) return void own({ ship: {}, needs: null, style: "", build: design.made.build as Json, ...(design.states ? { states: design.states as unknown as Json } : {}), ...(lookOf(design) ? { look: lookOf(design) as Json } : {}) }, ctx?.session.stack().base ?? []);
    if (!ph || !ctx) return;
    const session = ctx.session;
    // The design kept with the construct, from the GM's own scene (where its facts are).
    void session
      .scene(untrack(() => system))
      .catch(() => null)
      .then((sc) => {
        const s = sc?.ok ? sc.scene.subjects.find((x) => x.address === ph.ship) : undefined;
        if (g === mgen) partyDesign = s ? designRefOf(factOf(s, DESIGN_FIELD)) : null;
        return builtFrom(session, s, ph.nav);
      })
      .then((m) => (g === mgen && m?.ship ? own(m as typeof ownModel, session.stack().base) : undefined))
      .finally(() => g === mgen && (modelDue = false));
  });
  // What else stands on the ground round the site (GC1): the campaign's landed constructs, read again when the campaign
  // changes; a seat draws the ones the GM's screen sent.
  let foundHere = $state.raw<LandingBuilt[]>([]);
  let bgen = 0;
  /** The site what stands there was last read for. */
  let foundFor = $state.raw<unknown>(null);
  const readRound = newestOnly();
  $effect(() => {
    const s = site;
    const sub = subjectKey;
    if (watching || !ctx) return;
    void ctx.workspace.revision;
    const g = ++bgen;
    const w = untrack(() => world);
    const b = untrack(() => subject);
    if (!s || !sub || !b || !w) return void (foundHere = []);
    const session = ctx.session;
    const st = session.stack();
    const since_present_s = sincePresent(untrack(() => ctx!.workspace.time?.view_s) ?? PRESENT_S);
    const choices = shipChoices([], [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown as Parameters<typeof shipChoices>[1]);
    const a = { system: untrack(() => system), body: b.address, radius_m: w.radius_m, site: s, since_present_s, choices, ...(partyHere ? { skip: partyHere.ship } : {}) };
    readRound(async () => {
      // A place made with one of them is on the map at once.
      const placed = session.resolvedSystem(a.system).then((r) => g === bgen && r.ok && (places = poisFromRecord(r.result.facts as Record<string, Record<string, Json>>, b.address)));
      const found = await builtRound(session, a);
      if (g === bgen) ((foundHere = found), (foundFor = s));
      await placed;
    });
  });
  /** The date shown, on the flight logs' axis, read again after every write: what floats in a giant's air by then. */
  const goneDownAt = $derived.by(() => {
    void ctx?.workspace.revision;
    return sincePresent(ctx?.workspace.time?.view_s ?? PRESENT_S);
  });
  /** The day in view, from the present: what a pack's logs have standing here is read again when it turns. */
  const shownDay = $derived(Math.floor(sincePresent(ctx?.workspace.time?.view_s ?? PRESENT_S) / DAY_S));
  // What the packs' flight logs have standing round the site that day (held-here.ts): a base as it was then.
  let heldHere = $state.raw<LandingBuilt[]>([]);
  let hgen = 0;
  $effect(() => {
    const s = site;
    void shownDay;
    const w = world;
    if (watching || !ctx || !subjectKey) return;
    void ctx.workspace.revision;
    const b = untrack(() => subject);
    const g = ++hgen;
    if (!s || !b || !w) return void (heldHere = []);
    const t_s = sincePresent(untrack(() => ctx!.workspace.time?.view_s) ?? PRESENT_S);
    void heldRound(ctx.session.stack().base, { body: b.address, radius_m: w.radius_m, site: s, t_s, reach_m: BUILT_REACH_M, most: BUILT_MOST }).then((r) => {
      if (g === hgen && JSON.stringify(r) !== JSON.stringify(heldHere)) heldHere = r;
    });
  });
  /** The same, all over this world, for its map. None until the world is read: a pick needs its size, and one made sooner did nothing. */
  const heldPlacesHere = $derived.by<HeldPlace[]>(() => {
    if (watching || !ctx || !subject || !world) return [];
    void ctx.workspace.revision;
    return heldPlaces(ctx.session.stack().base, subject.address, (shownDay + 0.5) * DAY_S);
  });
  /** What a lifter is still letting down is hers to draw until it is on the ground (GV6). */
  const standHere = $derived.by(() => [...foundHere, ...heldHere].filter((b) => !cargo.has || b.id !== cargo.placed));
  const builtForPlayers = $derived(standHere.filter((b) => !b.gm_only));
  const builtText = $derived(JSON.stringify((watching ? show?.built : standHere) ?? []));
  const modelText = $derived(JSON.stringify((watching ? show?.ship_model : ownModel) ?? null));
  /** It came down through air that heated it: it wears the livery of every craft that does (renderer livery.ts), and its soot. */
  const throughAir = $derived((plan?.descent?.outcome.peak_heat_w_cm2 ?? 0) >= 0.5);
  const craftName = $derived(`${plan?.lander.name ?? ""}`);
  // A rocket stood on a pad here, and its climb (takeoff.svelte.ts). A seat's is the game master's.
  const takeoff = new Takeoff();
  // The arms a craft with nothing to stand on comes down to (catching.svelte.ts).
  const catching = new Catching();
  $effect(() => {
    if (watching) return void (catching.sent = show?.arms ?? null);
    void catching.find(flownPick, ctx?.session.stack().base ?? []);
  });
  let rocketsOut = $state(false);
  $effect(() => {
    if (!watching) return;
    const l = show?.launch ?? null;
    untrack(() => takeoff.follow(l));
  });
  // The ship's own screen on the way up (RG2): over the picture while it flies, and on by itself to orbit once the film is done.
  $effect(() => void (takeoff.own = seatView));
  const climbOn = $derived(phase === "down" && takeoff.onScreen);
  let ranOn_s = $state(0);
  $effect(() => {
    if (!climbOn || !takeoff.gone || !takeoff.climb_of) return void (ranOn_s = 0);
    const left = (takeoff.climb_of.orbit_s ?? takeoff.t_s) + 6 - untrack(() => takeoff.t_s);
    return runOn(left, (s) => (ranOn_s = s));
  });
  let screenAt = $state(0);
  $effect(() => {
    if (!(climbOn || seatView === "screen") || calm) return;
    const id = setInterval(() => (screenAt = pictureNow() / 1000), 400);
    return () => clearInterval(id);
  });
  // Flown on paper as soon as it stands, so the launch starts at the press.
  $effect(() => {
    const [st, pk, at, sub] = [takeoff.standing, shipsPack, site, subject];
    if (!st || !pk || !at || !sub || !reads) return;
    untrack(() => void takeoff.fly(reads, pk.palette, { system, body: sub.address, lat_deg: at.lat, lon_deg: at.lon }));
  });
  // It goes with the ground it stood on.
  $effect(() => {
    if (phase !== "down" && !watching) untrack(() => (takeoff.leave(), (rocketsOut = false)));
  });
  type ShipsPack = { rules: DesignRules; styles: Record<string, ShipStyle>; palette: PartsPalette; library: Library };
  const SHIPS_PACK = "packs/base-ships.json";
  let shipsPack = $state.raw<ShipsPack | null>(null);
  let shipsPackLost = $state(false);
  const armsHeld = $derived(catching.held(shipsPack?.palette));
  /** The palette with the parts a build brought from the campaign's packs laid over it. */
  const withParts = (pk: ShipsPack | null, parts: unknown): ShipsPack | null => (pk && parts ? { ...pk, palette: stackPalette(pk.palette, [{ provides: { other: { palette: { parts } } } }]) } : pk);
  $effect(() => {
    if ((modelText === "null" && builtText === "[]" && !throughAir && !takeoff.standing && !catching.show && !rocketsOut) || shipsPack) return;
    // The shell serves the pack beside the page (scripts/build-shell.sh), as the ship views read it.
    const read = (path: string) => fetch(new URL(path, document.baseURI)).then((r) => r.json());
    void Promise.all([read(SHIPS_PACK), readPartsFile()])
      .then(([p, q]: [{ provides: { other: { ship_design: DesignRules; ship_styles: Record<string, ShipStyle> } } }, PartsFile | null]) => q && (shipsPack = { rules: p.provides.other.ship_design, styles: p.provides.other.ship_styles, palette: q.palette, library: new Library(readLooks(p.provides.other as Record<string, unknown>)) }))
      .catch(() => (shipsPackLost = true));
  });
  /** The picked design's own shape is still being read: nothing stands in for it meanwhile, unless its materials cannot be had. */
  const shapeDue = $derived(!!flownPick && !shipsPackLost && (!ownModel || !shipsPack));
  /** What comes down here has a shape of its own that is not here yet. */
  const craftDue = $derived(shapeDue || modelDue || (modelText !== "null" && !shipsPack && !shipsPackLost));
  /** It comes down belly first and stands on its feet (the lander's own word for it). */
  const bellyDown = $derived(plan?.lander["belly_down"] === true);
  /** It falls belly first and turns onto its tail as its engines light (the lander's `flip`). */
  const flip = $derived((plan?.lander["flip"] as { s: number } | undefined) ?? null);
  /** It glides in on wings and rolls out (LA3), and is drawn from its tail up: laid along its way, belly down. */
  const lies = $derived.by<boolean>(() => !!plan?.descent.outcome.roll && !landerShip?.belly);
  /** Engines high up its sides that set it down (the lander's `sets_down_on`), and the height it changes over to them at. */
  const highEngines = $derived((plan?.lander["sets_down_on"] as { from_m: number; n: number; up_m: number; out_m: number; mouth_m: number } | undefined) ?? null);
  /** Held in a tower's arms it has turned its fittings to them, its back to the tower as it stood on its rocket. */
  const ARMS_TURN = 360;
  /** Which way it is turned about its own height: a craft that falls on its belly keeps that side to the wind. */
  const landerTurn = $derived(armsHeld ? ARMS_TURN : flip || lies ? 270 : 0);
  /** How it is turned on its way down: about its own length to the arms, as it burns. */
  function turnNow(): number {
    if (!armsHeld || !flip) return landerTurn;
    const end = flightTel.at(-1)?.t_s ?? 0;
    const [from, to] = [litAt === null ? end - 6 : litAt + flip.s / 2, end - 1];
    const k = Math.min(1, Math.max(0, (flyT - from) / Math.max(0.1, to - from)));
    return 270 + (ARMS_TURN - 270) * k * k * (3 - 2 * k);
  }
  /** What its engines throw out: hydrogen, alone or burnt with oxygen, leaves no soot to glow. */
  const exhaust = $derived.by<Exhaust>(() => {
    const fuels = (JSON.parse(modelText) as { build?: { fuels?: string[] } } | null)?.build?.fuels ?? [];
    return fuels.includes("hydrogen") && fuels.every((x) => x === "hydrogen" || x === "oxygen") ? "hydrogen" : "sooty";
  });
  /** Several surfaces' triangles as one list. */
  function joined(list: ({ positions: Float32Array; normals: Float32Array; indices: Uint32Array } | undefined)[]): PaintedPlate {
    const out = { positions: [] as number[], normals: [] as number[], indices: [] as number[] };
    for (const b of list) {
      if (!b) continue;
      const first = out.positions.length / 3;
      for (const x of b.positions) out.positions.push(x);
      for (const x of b.normals) out.normals.push(x);
      for (const i of b.indices) out.indices.push(first + i);
    }
    return out;
  }
  /** The stock craft's paint after the same way down, named by where it stands so it keeps its number. */
  const stockDress = $derived(throughAir && shipsPack ? { library: shipsPack.library, name: craftName } : null);
  // --- its face (SF1): what a pack or the build says it wears, and the flow run once over the way down for what it feels ---
  const facePack = $derived.by(() => (void ctx?.workspace.revision, watching || !ctx ? null : facesHere(ctx.session.stack().base)));
  /** The design the party's ship names, for what a pack gives that design. */
  let partyDesign = $state<string | null>(null);
  const faceWear = $derived.by<FaceWear | null>(() => {
    if (watching) return null;
    const own = (JSON.parse(modelText) as { build?: BuildRecipe } | null)?.build?.looks?.face;
    const wears = facePack?.wears as Record<string, FaceWear> | undefined;
    return faceWorn(own, wears, flownPick ? flownPick.id : landerPick === "party" && partyHere ? partyDesign : "stock-lander");
  });
  let ownFace = $state.raw<LandingFace | null>(null);
  $effect(() => {
    const [p, wear, pack, session] = [plan, faceWear, facePack, ctx?.session];
    if (watching) return;
    ownFace = null;
    if (!p || !wear || !session) return;
    const base = { wear: wear as unknown as Record<string, Json>, poses: {}, spells: [] };
    if (!pack) return void (ownFace = base);
    let off = false;
    const ends = untrack(() => flightTel);
    void landingSpells(session as unknown as MoodReader, pack, landingReadings(p, ends)).then((spells) => {
      if (off) return;
      const used = new Set(spells.flatMap((s) => (s.face ? [s.face] : [])));
      ownFace = { ...base, poses: Object.fromEntries([...used].map((f) => [f, pack.expressions[f]!])), spells };
    });
    return () => (off = true);
  });
  const faceText = $derived(JSON.stringify((watching ? show?.face : ownFace) ?? null));
  const landerFace = $derived(JSON.parse(faceText) as LandingFace | null);
  const facePoses = $derived(new Map(Object.entries(landerFace?.poses ?? {}).map(([k, v]) => [k, poseOf(v as PoseData)])));
  /** How it is worn, one object while it is the same face. */
  const wearText = $derived(JSON.stringify(landerFace?.wear ?? null));
  const faceOn = $derived.by<LanderFace | null>(() => {
    const wear = JSON.parse(wearText) as FaceWear | null;
    const m = JSON.parse(modelText) as { build?: BuildRecipe } | null;
    if (!wear) return null;
    if (!m) return { wear };
    if (!shipsPack || !m.build) return null;
    const places = facePlaces(placeBuild(m.build, shipsPack.palette).placed, wear);
    return places ? { wear, places } : null;
  });
  let facePlay = new FacePlay("lander");
  let faceShown = $state("");
  /** The stretch of the way down the face now worn belongs to. */
  let faceSpell: FaceSpell | null = null;
  /** The expression it wears now, on its hull; the last of the flight once it is down. */
  function feelNow(now: number) {
    if (!faceOn || !gpu) return void (faceShown && (faceShown = ""));
    const on = (faceSpell = spellOn(landerFace!.spells, phase === "down" ? Infinity : flyT))?.face ?? null;
    if ((on ?? "calm") !== faceShown) faceShown = on ?? "calm";
    gpu.feelLander(facePlay.at((on ? facePoses.get(on) : undefined) ?? CALM, now / 1000, reducedMotion()));
  }
  /** From the face to the flow behind it, with the readings that gave it. */
  function openFace() {
    const ask = plan && ctx && facePack;
    if (!ask) return;
    const from_s = faceSpell?.from_s ?? 0;
    const at = landingReadings(plan!, flightTel).reduce((a, b) => (Math.abs(b.t_s - from_s) < Math.abs(a.t_s - from_s) ? b : a));
    const why = whyFace(ctx!.session, facePack!, faceSpell?.face ?? null, at.r);
    if (why) ctx!.workspace.openFlow(why.flow, { node: why.node, ref: why.ref, label: `your ship, ${fmtT(at.t_s)} into its landing` });
  }
  /** When a craft that lands on wheels touches, and how high its nose is then. */
  const touching = $derived(plan?.descent.outcome.roll ? plan.descent.telemetry.find((s) => s.phase === "roll") : undefined);
  const touchedAt = $derived(touching?.t_s ?? null);
  const noseAtTouch = $derived(touching?.nose_up_deg ?? 0);
  /** What of it is left by now: what it came in on falls away as it brakes (LA6). */
  const leftNow = $derived(plan ? wayDownAt(plan.descent.events, flyT, phase === "down") : "whole");
  /** Its blades have taken its weight (LA7). */
  const turning = $derived(phase !== "down" && !!plan?.descent.events.some((e) => e.kind === "blades" && e.t_s <= flyT));
  const landerShip = $derived.by<LanderShip | null>(() => {
    const m = JSON.parse(modelText) as { ship: DesignShip; needs: ShipNeeds | null; style: string; seed?: number; overrides?: DesignOverrides; build?: BuildRecipe; states?: ShipState[]; look?: Livery; parts?: PartsPalette["parts"] } | null;
    const pk = withParts(shipsPack, m?.parts);
    if (!m || !pk) return null;
    const whole = pk.palette;
    const id = m.style && pk.styles[m.style] ? m.style : Object.keys(pk.styles)[0];
    const style = id ? pk.styles[id] : undefined;
    if (!id || !style) return null;
    try {
      if (!m.build && !m.needs) return null;
      const all = onlyPart(m.build, plan?.can_land?.only) ?? fromLayout(designShip(m.ship, needsFrom(m.needs!, m.overrides ?? {}), id, style, m.seed ?? 1), m.ship, whole).recipe;
      const { build, palette } = wayDown(all, whole, leftNow);
      const shape = buildShape(build, palette);
      const mesh = shipMesh(shape, { segments: 16, panel_m: 1 });
      // On the ground the drive is off and its radiators are stowed (fudge register, "The lander on the ground").
      const { radiators: _stowed, ...surfaces } = mesh.surfaces;
      void _stowed;
      const albedo: LanderShip["albedo"] = {};
      for (const [k, v] of Object.entries(style.skin?.surfaces ?? {})) albedo[k as keyof LanderShip["albedo"]] = v.albedo as [number, number, number];
      const belly = bellyDown ? bellyShip(build, m.states ?? [], palette) : null;
      const plate = belly
        ? { positions: belly.landed.places, normals: belly.landed.normals, indices: belly.landed.faces.plate }
        : { ...joined([surfaces.hull, surfaces.tanks]), albedo: albedo.hull?.[1] ?? LANDER_HULL_ALBEDO };
      const look = build.looks?.livery ?? m.look;
      const livery = throughAir ? standardLivery(craftName, plate, belly ? "belly" : "tail", look) : look;
      const recipe = build as unknown as BuildRecipe;
      const { placed: laid } = placeBuild(recipe, palette);
      const feet = belly ? null : tailFeet(laid, mesh.bounds[0][0]);
      const own = belly ? [] : [...partLamps(laid), ...runningLights(laid, lightsSetting(recipe, laid))];
      const rooms = belly ? null : litRooms(recipe, laid);
      // What has a form of its own is drawn to it, as the same craft is where it stands parked.
      const { formed, keys } = belly ? { formed: [], keys: new Set<string>() } : formedParts(shape.placed, pk.library);
      const plain = keys.size ? shape.pieces.filter((p) => !p.part || !keys.has(p.part)) : [];
      const { radiators: _away, ...rest } = plain.length ? shipMesh({ pieces: plain }, { segments: 16, panel_m: 1 }).surfaces : {};
      void _away;
      return { ...(rooms ? { rooms } : {}), ...(own.length ? { lamps: own } : {}), ...(formed?.length ? { formed } : {}), ...(feet ? { feet, sole_m: tailSole(laid) } : {}), ...(belly ? {} : { nozzles: nozzlesAft(laid) }), mesh: { ...mesh, surfaces: keys.size ? rest : surfaces }, albedo, library: pk.library, ...(belly ? { belly } : {}), ...(livery ? { livery } : {}), ...(flip || plan?.descent.outcome.roll ? { falls_on_belly: true } : {}), ...(plan?.descent.outcome.roll && !belly ? { wheels: rollGear(mesh.bounds, bodyWidth(laid), noseAtTouch) } : {}), ...(highEngines ? { high_engines: highEngines } : {}), name: build.name };
    } catch {
      return null;
    }
  });
  /** The hull's own paint where a design names none. */
  const hullAlbedo = $derived(Object.fromEntries(Object.entries(Object.values(shipsPack?.styles ?? {})[0]?.skin?.surfaces ?? {}).map(([k, v]) => [k, v.albedo as readonly number[]])));
  // ── What a lifter carries under her deck, lets go and leaves (GV6, drop-cargo.svelte.ts) ──
  const cargo = new DropCargo();
  const sling = $derived(slingRoom(landerShip?.belly, (JSON.parse(landerKey) as { carries_kg?: number }).carries_kg));
  $effect(() => {
    const [room, session] = [sling, ctx?.session];
    void ctx?.workspace.revision;
    if (watching || !session) return;
    if (room) untrack(() => void cargo.read(session, room, hullAlbedo));
    else untrack(() => ((cargo.offered = []), (cargo.pick = "")));
  });
  $effect(() => {
    if (!watching) return;
    const s = show ?? null;
    untrack(() => cargo.follow(s));
  });
  // What she does once she stands: her ramp let down, or her knees bent (next-thing.svelte.ts).
  const nextThing = new NextThing();
  let nextShown = $state<"" | "going" | "done">("");
  $effect(() => {
    void modelText;
    if (phase !== "down") untrack(() => nextThing.clear());
  });
  $effect(() => {
    if (!watching) return;
    const [on, s] = [phase === "down" && !!show?.next, landerShip?.belly?.next?.s ?? 0];
    untrack(() => nextThing.ask(on, pictureNow(), calm ? 0 : s));
    groundStage?.invalidate();
  });
  function askNext() {
    nextThing.ask(!nextThing.on, pictureNow(), calm ? 0 : (landerShip?.belly?.next?.s ?? 0));
    groundStage?.invalidate();
  }
  const hung = $derived(sling && cargo.has && shipsPack ? cargo.thing(shipsPack.palette, shipsPack.library, hullAlbedo) : null);
  /** She is on her way up from where she stood, or has gone. */
  const rising = $derived(phase === "down" && cargo.leaving);
  function letItGo() {
    // Where its own middle stands, not hers: a design's is seldom halfway along it.
    const at = hungStand(pictureNow())?.origin;
    if (!at || !ctx || !subject || !world) return;
    const [lat_deg, lon_deg] = spotOn(at[0], at[1]);
    // She comes down heading east, and it hangs as she heads.
    void cargo.release(ctx.session, ctx.workspace, { world: subject.address, radius_m: world.radius_m, lat_deg, lon_deg, faces_deg: 90, since_present_s: sincePresent(ctx.workspace.time?.view_s ?? PRESENT_S) });
    groundStage?.invalidate();
  }
  let watchesUp: { yaw: number; pitch: number } | null = null;
  function sendUp() {
    if (wheel) void climbOut(true);
    cargo.leave();
    // The game master watches her go, until they look elsewhere.
    watchesUp = { yaw: walk.yaw, pitch: walk.pitch };
    groundStage?.invalidate();
  }
  $effect(() => {
    if (cargo.placed && cargo.has) {
      const there = foundHere;
      const id = setInterval(() => cargo.settled(there, pictureNow()), 200);
      return () => clearInterval(id);
    }
  });
  /** Where a vehicle was left by the drive just done, until the record it is written in is read again (a pack's own keeps it while this site is up). */
  let leftAt = $state.raw<Record<string, { at_m: [number, number]; faces_deg: number; driven_m: number }> | null>(null);
  $effect(() => {
    void site;
    leftAt = null;
    leftRuts = [];
    liveRuts = [];
  });
  /** The things built here, each a model at its spot in the site's frame. Copies of one design share their model. */
  const things = $derived.by<(BuiltThing & { driven_m: number })[]>(() => {
    const list = JSON.parse(builtText) as LandingBuilt[];
    const pk = shipsPack;
    if (!pk || !site || !world) return [];
    const models = new Map<string, BuiltModel | null>();
    const modelOf = (m: LandingBuilt["model"]): BuiltModel | null => {
      const key = JSON.stringify(m.build ?? m);
      const had = models.get(key);
      if (had !== undefined) return had;
      let made: BuiltModel | null = null;
      const palette = withParts(pk, m.parts)!.palette;
      try {
        const id = m.style && pk.styles[m.style] ? m.style : Object.keys(pk.styles)[0]!;
        const style = pk.styles[id]!;
        const recipe = (m.build as unknown as BuildRecipe | undefined) ?? (m.ship && m.needs ? fromLayout(designShip(m.ship as unknown as DesignShip, needsFrom(m.needs as unknown as ShipNeeds, (m.overrides ?? {}) as DesignOverrides), id, style, m.seed ?? 1), m.ship as unknown as DesignShip, palette).recipe : null);
        const albedo = Object.fromEntries(Object.entries(style.skin?.surfaces ?? {}).map(([k, v]) => [k, v.albedo]));
        if (recipe) made = builtModel(recipe, palette, albedo, 28, { ...(pk.library ? { forms: pk.library } : {}) });
      } catch {
        made = null;
      }
      models.set(key, made);
      return made;
    };
    return list.flatMap((b) => {
      const model = modelOf(b.model);
      const [la, lo] = [(b.lat_deg * Math.PI) / 180, (b.lon_deg * Math.PI) / 180];
      // One driven since it was read stands where it was left.
      const left = leftAt?.[b.id];
      if (model && left) return [{ id: b.id, name: b.name, at_m: left.at_m, model, wrecked: false, faces_deg: left.faces_deg, driven_m: left.driven_m }];
      return model ? [{ id: b.id, name: b.name, at_m: siteLocal([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]), model, wrecked: b.wrecked !== undefined, ...(b.faces_deg !== undefined ? { faces_deg: b.faces_deg } : {}), ...(b.buried !== undefined ? { buried: b.buried } : {}), driven_m: b.driven_m ?? 0 }] : [];
    });
  });
  /** The deck to come down on (GC2): a pad whose tile holds the site, or whose edge is within a craft's own reach of it. */
  const deckHere = $derived.by<{ at_m: [number, number]; deck: LandingDeck; floats?: string } | null>(() => {
    if (armsHeld) return { at_m: [0, 0], deck: armsHeld.deck };
    const near = things.filter((t) => t.model.deck && !t.wrecked).map((t) => ({ t, d: Math.hypot(...t.at_m) - t.model.deck!.radius_m })).filter((x) => x.d <= 30).sort((a, b) => a.d - b.d)[0]?.t;
    if (!near) return null;
    const { deck, floats, bounds } = near.model;
    // One that floats is as high as the liquid holds it, which is the kernel's to say, with the waves as they are now.
    if (floats) return { at_m: near.at_m, floats: near.id, deck: { ...deck!, name: near.name, afloat: { hull: kernelHullOf(near.name, floats, bounds), waves: deckWaves } } };
    return { at_m: near.at_m, deck: { ...deck!, name: near.name, height_m: deck!.height_m - bounds[0][0] } };
  });
  /** The waves by a floating deck, held once she has set out: the plan she flies was made for them. */
  let deckWaves = $state.raw<NonNullable<NonNullable<LandingDeck["afloat"]>["waves"]>>([]);
  $effect(() => {
    if (phase !== "choose") return;
    const t = things.find((x) => x.model.deck && x.model.floats && !x.wrecked);
    const two = (v: number) => roundTo(v, 2);
    const w = t ? wavesFor(seaTrains, ((90 - (t.faces_deg ?? 0)) * Math.PI) / 180).map((q) => ({ wavelength_m: two(q.wavelength_m), amplitude_m: two(q.amplitude_m), period_s: two(q.period_s), along_deg: Math.round(q.along_deg ?? 0) })) : [];
    if (JSON.stringify(w) !== untrack(() => JSON.stringify(deckWaves))) deckWaves = w;
  });
  /** The ground each thing here stands on, for a craft coming down to keep off: a circle round it. What she set down herself is not in her way. */
  const keepsOff = $derived(things.filter((t) => t.id !== cargo.placed).map((t) => ({ x: t.at_m[0], y: t.at_m[1], r: Math.max(...[0, 1].flatMap((k) => [-t.model.bounds[0][k]!, t.model.bounds[1][k]!])) })));
  const deckText = $derived(JSON.stringify(deckHere?.deck ?? null));
  /** Where each stands on the drawn ground, and what the walk and the lander stand on over a slab. */
  let stands: { thing: BuiltThing; stand: BuiltStand }[] = [];
  /** Where each one's name goes, for the Chart. */
  let builtTops = $state.raw<NamedTop[]>([]);
  let standsKey = "";
  /** How many stand in the picture, and how many of their lamps are lit. */
  let builtShown = $state(0);
  let builtLitShown = $state(0);
  /** How dirty the dirtiest vehicle here is, hundredths. */
  let dirtShown = $state(0);
  /** Where the first of them stands, metres east and north of the site. */
  let builtAt = $state("");
  const clearList: { x: number; y: number; r: number }[] = [];
  /** Where no trees stand: round all of that, and round the craft that comes down here. */
  const woodsList: { x: number; y: number; r: number; low?: number; kept?: boolean }[] = [];
  /** The yards and tracks worn round what stands here (ground-tracks.ts). */
  const wornHere = $derived(wornGround(things.filter((t) => (t.model.slab || t.model.legs) && !t.model.field && !t.wrecked).map((t) => ({ at_m: t.at_m, radius_m: t.model.slab?.radius_m ?? t.model.legs!.radius_m, ...(t.model.ground && !t.model.slab ? { ground: t.model.ground.map((g) => { const [x, y] = onTheGround(t, g.at); return { x, y, r: g.r }; }) } : {}), doors: t.model.doors.map((d) => onTheGround(t, d)), ways: t.model.ways }))));
  /** The top of a slab under a point, metres; NaN off every slab. */
  function slabTop(x: number, y: number): number {
    for (const { thing: t, stand } of stands) {
      const s = t.model.slab ?? (t.model.floats && t.model.deck ? { radius_m: t.model.deck.radius_m, top_m: t.model.deck.height_m } : null);
      if (s && !t.wrecked && Math.hypot(x - t.at_m[0], y - t.at_m[1]) < s.radius_m) return stand.origin[2] + s.top_m;
    }
    return Number.NaN;
  }
  /** The bare ground's own colour at a point; null on water. */
  function groundSoil(x = 0, y = 0): [number, number, number] | null {
    const under = near ? patchPoint(patchAt(x, y), x, y) : null;
    return under && !wetCover(under.cover, under.depth) ? (groundColours({ ...under, plants: undefined }).albedo as [number, number, number]) : null;
  }
  const raining = $derived((weatherHere?.now.falling_mm_day ?? 0) > 1);
  /** A vehicle with what the ground has left on it: mud where it rains, damp soil where things grow, else dust. */
  function withDirt(t: (typeof things)[number]): BuiltThing {
    const soil = t.model.wheels && !t.wrecked ? groundSoil(...t.at_m) : null;
    if (!soil) return t;
    const grows = !!near && !!patchPoint(near, ...t.at_m).plants;
    return { ...t, dirt: dirtOf({ id: t.id, driven_m: t.driven_m, soil, wet: raining ? 1 : grows ? 0.5 : 0 }) };
  }
  /** Where what she carries hangs now: under her in the air, and where she rests. */
  function hungStand(now: number): BuiltStand | null {
    if (!hung || !sling) return null;
    if (phase === "flying" && craft) return cargo.stand(craft, sling, hung, now);
    const td = touchdownNow();
    const r = td && settle(footing, landerH, landerTurn, td.rest.at_m, groundZ);
    return r ? cargo.stand({ at: [...r.at_m, r.base_m], heading: [1, 0, 0], up: [-r.slope[0], -r.slope[1], 1] }, sling, hung, now) : null;
  }
  /** How the lamps on built things look themselves. */
  function lampFaces(lit: boolean): Parameters<SurfaceGpu["setBuilt"]>[1] {
    // Every lamp's face is as bright as a floodlight's is over its glass (0.25 m), and as wide as its lumens then make it.
    const fl = lightParts["floodlight"]?.flux_lm ?? 0;
    const unit = luxPerUnit();
    const glass = 0.25;
    const L = lit && fl && unit > 0 ? fl / (Math.PI * Math.PI * glass * glass) / unit : 0;
    const c = linear(thermalColour(LAMP_K));
    return { lit: L > 0, rgb: [c[0] * L, c[1] * L, c[2] * L], r_m: (lm) => glass * Math.sqrt(lm / Math.max(1, fl)), room: roomLight() };
  }
  /** The light of a lit room's brightest wall, in the drawing's units: as bright by day, when the sky outshines it. */
  function roomLight(nits = ROOM_NITS): readonly number[] {
    const unit = luxPerUnit();
    return unit > 0 ? linear(thermalColour(LAMP_K)).map((c) => (c * nits) / unit) : [0, 0, 0];
  }
  // What floats (WC1): the sea, the lake or the river over a point as it is drawn, and what that liquid weighs, read once.
  let weighs = $state.raw<{ name: string; kg_m3: number | null } | null>(null);
  let runs: { of: GroundChar; dry: boolean; at: LiquidAt } | null = null;
  function afloatAt(x: number, y: number): ReturnType<AfloatOver> {
    if (!near || !subject || !site || !world) return null;
    const name = liquidOf(undefined, subject.address)?.liquid ?? groundChar?.liquid;
    if (name && weighs?.name !== name) {
      weighs = { name, kg_m3: null };
      // A still picture is not drawn again by itself: what floats goes to its own depth as soon as that is known.
      if ((reads as Partial<MatterReader> | undefined)?.readMatter) void liquidDensity(reads as unknown as Parameters<typeof liquidDensity>[0], name).then((kg_m3) => ((weighs = { name, kg_m3 }), groundStage?.invalidate()), () => {});
    }
    if (groundChar && (runs?.of !== groundChar || runs.dry !== !!dry)) runs = { of: groundChar, dry: !!dry, at: liquidOfRivers(riversHere(), { lat_deg: site.lat, lon_deg: site.lon }, world.radius_m, true) };
    const l = liquidOfPatch(near, x, y) ?? (groundChar ? runs!.at(x, y) : null);
    // A player's screen that cannot read the sheet has a hull at the line it is drawn to; so has any before the liquid's name is known.
    return l && { ...l, ...(name && weighs?.kg_m3 ? { density: weighs.kg_m3 } : {}) };
  }
  /** Set them on the ground as drawn now, again whenever it sharpens under one of them, and light their lamps at dusk. */
  function placeThings(lit: boolean) {
    if (!gpu || !near) return;
    // What is heaped over their rooms was dug there: the bare ground's own colour, whatever grows or lies on it.
    const soil = things[0] ? groundSoil(...things[0].at_m) : null;
    // By the heights under each one, and not only by how fine the ground is at its middle: finer ground can reach a pad's rim
    // later, and a pad left on the coarser one stood two metres over the craft that landed on it (30 Dec 2026).
    const under = (t: BuiltThing) => {
      const r = t.model.slab?.radius_m ?? t.model.legs?.radius_m ?? 0;
      return (r ? [[0, 0], [r, 0], [0, r], [-r, 0], [0, -r]] : [[0, 0]]).map(([dx, dy]) => Math.round(20 * bareGroundAt(t.at_m[0] + dx!, t.at_m[1] + dy!).z)).join("/");
    };
    const key = `${hung ? "aboard|" : ""}${damsHere.map((d) => `${d.id}:${d.dam.crest_m}:${d.dam.water === "break"}:${clip ? clip.levelAt(...d.line[d.line.length >> 1]!) : -1}`)}|${builtText.length}|${things.length}|${lit}|${things.map((t) => `${t.id}:${clip ? clip.levelAt(...t.at_m) : -1}:${under(t)}`)}|${lightParts["floodlight"] ? 1 : 0}|${soil?.map((v) => Math.round(1e3 * v)) ?? ""}|${things.map((t) => (t.model.wheels ? Math.round(t.driven_m / 100) : ""))}|${raining && things.some((t) => t.model.wheels) ? 1 : 0}|${things.map((t) => (t.model.floats ? Object.values(afloatAt(...t.at_m) ?? {}).map((v) => Math.round(20 * v)).join("/") : ""))}`;
    if (key === standsKey) return;
    standsKey = key;
    const half = near.half_m * 0.98;
    stands = standThings(things.map(withDirt).filter((t) => Math.abs(t.at_m[0]) < half && Math.abs(t.at_m[1]) < half), (x, y) => bareGroundAt(x, y).z, afloatAt).map((s) => (driven?.id === s.thing.id && s.thing.model.wheels ? { ...s, stand: standOf(s.thing, driven) } : s));
    const walls = damsHere.map((d): (typeof stands)[number] => ({
      thing: { id: d.id, name: "dam", at_m: d.line[0]!, model: damModel(d.id, d.line, d.dam.crest_m, d.half_m, d.side, (x, y) => bareGroundAt(x, y).z, wallGone(d)), wrecked: false },
      stand: damStand(d.line, d.dam.crest_m, world!.radius_m),
    }));
    const face = lampFaces(lit);
    if (hung) stands.push({ thing: hung, stand: hungStand(pictureNow()) ?? { origin: [0, 0, -1e4], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], foundation_m: 0 } });
    gpu.setBuilt([...stands, ...walls], face, soil, shipsPack?.library);
    standsDrawn++;
    builtShown = stands.length;
    dirtShown = Math.round(100 * Math.max(0, ...stands.map((s) => s.thing.dirt?.share ?? 0)));
    builtTops = topsOf(stands);
    builtAt = stands[0]?.thing.at_m.map((v) => Math.round(v)).join() ?? "";
    builtLitShown = face.lit ? stands.reduce((n, x) => n + (x.thing.wrecked ? 0 : x.thing.model.lamps.length), 0) : 0;
  }
  // ── Driving (GV2) ──
  /** The vehicle this screen is driving. */
  let wheel = $state.raw<Ride | null>(null);
  /** The controls in hand are of something that flies. */
  const flying = $derived(wheel instanceof Flight);
  /** Up and down, as the buttons on the screen are held. */
  let lifting = 0;
  const lift = (to: number) => {
    lifting = to;
    groundStage?.invalidate();
  };
  /** One who asked to get out in the air gets out once it is down. */
  let outWhenDown = $state(false);
  /** Where the driven vehicle is this frame: this screen's own, or the game master's as it comes in. */
  let driven: DrivePose | null = null;
  /** How far it is from where it set out, m. */
  let drivenFar = $state(0);
  let seat = $state(false);
  let driveSays = $state("");
  let driveBusy = $state(false);
  let braking = false;
  /** Seconds its blades have turned. */
  let bladesAt = 0;
  /** How near one must stand to a vehicle to climb aboard, m, from its middle: as near as one that was just put down (PUT_AHEAD_M). */
  const ABOARD_M = 80;
  /** The vehicle to climb aboard: the nearest that stands on its wheels. */
  const aboard = $derived.by(() => {
    if (watching || wheel || phase !== "down") return null;
    const near_ = things.filter((t) => t.model.wheels && !t.wrecked).map((t) => ({ t, d: Math.hypot(t.at_m[0] - walk.x, t.at_m[1] - walk.y) })).filter((x) => x.d <= ABOARD_M);
    return near_.sort((a, b) => a.d - b.d)[0]?.t ?? null;
  });
  /** Whether it flies: something of it turns or beats, or its design says so. */
  const flier = (t: BuiltThing) => !!t.model.flies;
  const underDrive = (x: number, y: number) => standAt(solids, x, y, Number.isFinite(feet) ? feet : Infinity, groundAt(x, y).z);
  /** The squares each thing here stands in a vehicle's way over, read the first time one comes near it. */
  let inWay = new Map<string, Set<string>>();
  let inWayOf: unknown = null;
  function wayBlocked(t: BuiltThing, x: number, y: number, z: number, heading: number): boolean {
    if (!near || !madeAt(x, y)) return true;
    const [lo, hi] = t.model.bounds;
    const climbs = 0.6 * t.model.wheels![0]!.r_m;
    const tall = hi[2] - lo[2];
    const edge = vehicleEdge({ along: (hi[0] - lo[0]) / 2, across: Math.max(-lo[1], hi[1]) }, x, y, heading);
    const reach = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]);
    if (inWayOf !== things) (inWay = new Map()), (inWayOf = things);
    for (const s of stands) {
      if (s.thing.id === t.id || Math.hypot(s.thing.at_m[0] - x, s.thing.at_m[1] - y) > reach + Math.hypot(...s.thing.model.bounds[1].map((v, k) => Math.max(v, -s.thing.model.bounds[0][k]!)))) continue;
      let cells = inWay.get(s.thing.id);
      if (!cells) inWay.set(s.thing.id, (cells = inTheWay(s.thing.model, s.stand, (a, b) => bareGroundAt(a, b).z, climbs, tall)));
      if (cellsHit(cells, edge)) return true;
    }
    // The craft that brought one here, as wide as it stands.
    const rest = touched?.rest.at_m;
    // Under a lifter's deck only her feet are in the way, and once she has gone nothing is.
    if (rest && sling) {
      if (!cargo.away && !!landerShip?.belly && feetAt(footing, landerH, landerTurn, [rest[0], rest[1]], [0, 0]).some((f) => edge.some(([a, b]) => Math.hypot(a - f[0], b - f[1]) < landerShip.belly!.sole_m.width / 2))) return true;
    } else if (rest && Math.hypot(rest[0] - x, rest[1] - y) < landerReach + reach / 2 && edge.some(([a, b]) => Math.hypot(a - rest[0], b - rest[1]) < landerReach)) return true;
    // Standing rock, and water deeper than its axles.
    return edge.some(([a, b]) => blockedAt(solids, a, b, z, climbs, tall, 0) || tooDeep(t, a, b));
  }
  /** How high what stands here is, over each square of the ground, for whatever flies among it. */
  let columns = new Map<string, Map<string, number>>();
  let columnsFor: unknown = null;
  function airBlocked(t: BuiltThing, x: number, y: number, z: number, heading: number): boolean {
    if (!near || !madeAt(x, y)) return true;
    const [lo, hi] = t.model.bounds;
    const edge = vehicleEdge({ along: (hi[0] - lo[0]) / 2, across: Math.max(-lo[1], hi[1]) }, x, y, heading);
    const reach = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]);
    if (columnsFor !== things) (columns = new Map()), (columnsFor = things);
    for (const s of stands) {
      if (s.thing.id === t.id || Math.hypot(s.thing.at_m[0] - x, s.thing.at_m[1] - y) > reach + Math.hypot(...s.thing.model.bounds[1].map((v, k) => Math.max(v, -s.thing.model.bounds[0][k]!)))) continue;
      let c = columns.get(s.thing.id);
      if (!c) columns.set(s.thing.id, (c = columnsOf(s.thing.model, s.stand)));
      if (columnsHit(c, edge, z + 0.3)) return true;
    }
    // The craft that brought one here, as wide and as high as it stands.
    const rest = touched?.rest.at_m;
    if (rest && !cargo.away && z < groundAt(rest[0], rest[1]).z + landerH + 1 && Math.hypot(rest[0] - x, rest[1] - y) < landerReach + reach / 2 && edge.some(([a, b]) => Math.hypot(a - rest[0], b - rest[1]) < landerReach)) return true;
    return edge.some(([a, b]) => blockedAt(solids, a, b, z, 0.5, hi[2] - lo[2], 0));
  }
  /** Could a small craft be set down there: out of the water, and on no steeper a slope than its feet hold. */
  function landsAt(t: BuiltThing, x: number, y: number): boolean {
    if (tooDeep(t, x, y)) return false;
    const g = (a: number, b: number) => underDrive(x + a, y + b);
    return Math.hypot(g(1.5, 0) - g(-1.5, 0), g(0, 1.5) - g(0, -1.5)) / 3 < 0.36;
  }
  /** Is ground made there, to drive on or fly over? */
  const madeAt = (x: number, y: number) => madeRound(middle, WALK_HALF, x, y);
  /** Is the water here deeper than its axles? */
  function tooDeep(t: BuiltThing, x: number, y: number): boolean {
    const g = patchPoint(patchAt(x, y), x, y);
    return wetCover(g.cover, g.depth) && g.depth > t.model.wheels![0]!.r_m;
  }
  /** A place on the drawn ground, as the record names places. */
  const spotOn = (x: number, y: number): [number, number] => ((p) => [p.lat, p.lon] as [number, number])(latLonOf(localToDir(siteFrame(site!.lat, site!.lon), x, y, world!.radius_m)));
  /** The ruts of the drive in hand, as it goes. */
  let liveRuts = $state.raw<readonly GroundShape[]>([]);
  /** Ruts of drives done here, drawn from here until the record has each (by the address it will have) or for as long as this site is up. */
  let leftRuts = $state.raw<readonly { shape: GroundShape; as?: string }[]>([]);
  async function climbAboard() {
    const t = aboard;
    const b = t && standHere.find((x) => x.id === t.id);
    const pk = shipsPack;
    if (!t || !b || !pk || !world || !ctx || driveBusy) return;
    if (!flier(t) && tooDeep(t, t.at_m[0], t.at_m[1])) return void (driveSays = `${t.name} stands in water deeper than its axles: it cannot drive here.`);
    driveBusy = true;
    driveSays = "";
    try {
      const recipe = b.model.build as unknown as BuildRecipe | undefined;
      if (!recipe) return void (driveSays = "It has no parts to say how it drives.");
      const placedParts = placeBuild(recipe, withParts(pk, b.model.parts)!.palette).placed;
      // Its mass from the kernel's own sums of its parts, as the Shipyard shows it.
      const sums = await ctx.session.shipSums({ build: recipe });
      const own = placedParts.reduce((a, q) => a + (q.part.figures?.["mass_t"]?.v ?? 0), 0);
      const mass_kg = 1000 * ((sums.ok ? (sums.sums.totals?.dry_t ?? 0) : 0) || own);
      if (!(mass_kg > 0)) return void (driveSays = "Its parts do not say what it weighs.");
      const p_pa = (worldNow!.pressure_bar ?? 0) * 1e5;
      const drive = await takeControls(ctx.session, {
        thing: t,
        placed: placedParts,
        mass_kg,
        faces_deg: ((Math.atan2(stands.find((s) => s.thing.id === t.id)?.stand.axes[0][0] ?? 0, stands.find((s) => s.thing.id === t.id)?.stand.axes[0][1] ?? 1) * 180) / Math.PI + 360) % 360,
        site: {
          gravity: world.gravity_m_s2 ?? plan?.gravity_m_s2 ?? 0,
          air_density: airDensity(p_pa, worldNow!.air?.mean_molar_mass ?? 0, worldNow!.t_k),
          air_pressure: p_pa,
          heightAt: underDrive,
          blocked: (x, y, z, h) => wayBlocked(t, x, y, z, h),
          inAir: (x, y, z, h) => airBlocked(t, x, y, z, h),
          lands: (x, y) => landsAt(t, x, y),
          edgeAt: (x, y) => !madeAt(x + 10, y) || !madeAt(x - 10, y) || !madeAt(x, y + 10) || !madeAt(x, y - 10),
          looseAt: (x, y) => clip?.looseAt(x, y) ?? 0,
          spotAt: (x, y) => spotOn(x, y),
          iceAt: (x, y) => ((g) => SURFACE_MATERIALS[g.material] === "ice" || g.cover === COVER_ICE)(patchPoint(patchAt(x, y), x, y)),
        },
      });
      if (typeof drive === "string") return void (driveSays = drive);
      drone = false;
      hover = null;
      wheel = drive;
      driven = drive.pose;
      driveSays = drive.words();
      walk.yaw = Math.PI / 2 - drive.state.heading;
      walk.pitch = -0.2;
      groundEl?.focus();
      groundStage?.invalidate();
    } finally {
      driveBusy = false;
    }
  }
  /** Get out: it stays where it stands, and the way it went is kept in its flight log. A pack's own craft is not ours to write about: it stays there while this site is up. */
  async function climbOut(now = false) {
    const d = wheel;
    if (!d || !world || !site) return;
    // Nobody steps out of the air: it comes down first, unless the ground itself is being left.
    if (d instanceof Flight && d.state.aloft && !now) {
      d.settling = outWhenDown = true;
      return;
    }
    outWhenDown = false;
    lifting = 0;
    const way = d.end();
    const { x, y, heading } = d.state;
    const faces_deg = (heading * 180) / Math.PI;
    const ruts = d.leaves();
    const made_for = ruts.length ? tracksFor(d.id, d.track, things.map((t) => ({ id: t.id, at_m: t.at_m, hidden: !!standHere.find((b) => b.id === t.id)?.gm_only }))) : "";
    leftRuts = [...leftRuts, ...ruts.map((shape) => ({ shape }))];
    liveRuts = [];
    const went = way.reduce((m, p, i) => (i ? m + Math.hypot(p[1] - way[i - 1]![1], p[2] - way[i - 1]![2]) : 0), 0);
    leftAt = { ...leftAt, [d.id]: { at_m: [x, y], faces_deg, driven_m: (leftAt?.[d.id]?.driven_m ?? standHere.find((b) => b.id === d.id)?.driven_m ?? 0) + went } };
    wheel = null;
    driven = null;
    braking = false;
    // Out on its left and walked back far enough to see it.
    const [lo, hi] = d.thing.model.bounds;
    const back = 0.8 * (hi[0] - lo[0]) + 2;
    const [ax, ay] = [Math.sin(heading) + Math.cos(heading), Math.cos(heading) - Math.sin(heading)].map((v) => v * back * Math.SQRT1_2) as [number, number];
    walk = { x: x - ax, y: y - ay, yaw: Math.atan2(ay, ax), pitch: -0.1 };
    feet = Number.NaN;
    driveSays = "";
    if (d.state.gone_m < 1 || !subject || !ctx) return;
    if (!foundHere.some((b) => b.id === d.id)) return void (driveSays = `${d.thing.name} comes from a pack's history, so this ${d instanceof Flight ? "flight" : "drive"} is not kept: it goes back to its place when you leave.`);
    const from_s = sincePresent(ctx.workspace.time?.view_s ?? PRESENT_S);
    const [f, R] = [siteFrame(site.lat, site.lon), world.radius_m];
    const latLon = (a: number, b: number): [number, number] => {
      const v = localToDir(f, a, b, R);
      return [(Math.asin(v[2]) * 180) / Math.PI, (Math.atan2(v[1], v[0]) * 180) / Math.PI];
    };
    const said = await ctx.session.logFlight({ construct: d.id, at_s: from_s, piece: drovePiece({ from_s: Math.round(from_s), body: subject.address, way, ...(d instanceof Flight ? { up_m: d.ups } : {}), faces_deg, used_j: d.state.used_j, latLon }) });
    if (!said.ok) return void (driveSays = `${d instanceof Flight ? "The flight" : "The drive"} was not kept: ${said.message}`);
    // The drive took its time: the date in view goes on by as much, to when it stopped.
    lookAtSecond(ctx.workspace, (ctx.workspace.time?.view_s ?? PRESENT_S) + BigInt(Math.ceil(way.at(-1)![0])));
    // Its tracks are kept where a change to the ground is, made when it stopped.
    if (!ruts.length || !marksKept) return;
    const body = subject.address;
    const standing: { id: string }[] = [...works];
    const drafts = ruts.map((shape) => {
      const id = nextGroundworkId(standing);
      standing.push({ id });
      return { world: body, id, shape, kind: WHEEL_TRACKS, made_for, reason: `${d.thing.name} drove here` };
    });
    leftRuts = leftRuts.map((r) => ((i) => (i < 0 ? r : { ...r, as: `${body}/groundwork:${drafts[i]!.id}` }))(ruts.indexOf(r.shape)));
    const made = await commitGroundworks(ctx.session, ctx.workspace, drafts, worksAt());
    if (subject?.address === body) {
      // From here on they are the record's to show, and an Undo's to take away.
      worksGen++;
      ownWorks = [...ownWorks, ...made.map((m) => ({ ...m, shape: m.shape!, groundwork: `${m.world}/groundwork:${m.id}`, artificial: true }) as Groundwork)];
      leftRuts = leftRuts.filter((r) => !made.some((m) => r.as === `${m.world}/groundwork:${m.id}`));
    }
    void readWorks();
  }
  /** A step of the drive, and where the camera goes with it. */
  function driveStep(dt: number): { eye: [number, number, number]; fwd: [number, number, number] } | null {
    const t = wheel ? wheel.thing : driven && things.find((x) => x.id === driven!.id);
    if (!t?.model.wheels) return null;
    if (wheel) {
      const on = (...k: string[]) => k.some((x) => held.has(x));
      const { heading: before, speed, x, y } = wheel.state;
      // It slows for ground that is not made yet, and goes on when it is.
      const waits = mustSlow(middle, WALK_HALF, [x, y], [speed * Math.sin(before), speed * Math.cos(before)], flying ? 0.35 * (plan?.gravity_m_s2 ?? 9.8) : 1.5);
      wheel.step({ go: waits ? 0 : (on("ArrowUp", "w") ? 1 : 0) - (on("ArrowDown", "s") ? 1 : 0), turn: (on("ArrowRight", "d") ? 1 : 0) - (on("ArrowLeft", "a") ? 1 : 0), brake: braking || waits, rise: lifting }, dt);
      walk.yaw -= wheel.state.heading - before;
      driven = { ...wheel.pose, ...(seat ? { seat: true } : {}) };
      const from = wheel.path[0];
      if (from) drivenFar = Math.round(10 * Math.hypot(wheel.state.x - from[1], wheel.state.y - from[2])) / 10;
      const words = wheel.words();
      if (words !== driveSays) driveSays = words;
      if (wheel.ruts !== liveRuts) liveRuts = wheel.ruts;
      if (outWhenDown && wheel instanceof Flight && !wheel.state.aloft) queueMicrotask(() => void climbOut());
    } else if (show?.pose?.drive && show.pose.drive.id === driven!.id) driven = between(driven!, show.pose.drive, Math.min(1, dt / 0.25));
    feet = driven!.at[2];
    const s = stands.find((x) => x.thing.id === t.id);
    if (s) {
      s.stand = standOf(t, driven!);
      gpu?.moveBuilt(t.id, s.stand);
      if (driven!.aloft) gpu?.flyBuilt(t.id, (bladesAt += dt));
    }
    const went: [number, number] = [(driven!.at[0] - walk.x) / Math.max(dt, 1e-3), (driven!.at[1] - walk.y) / Math.max(dt, 1e-3)];
    [walk.x, walk.y] = [driven!.at[0], driven!.at[1]];
    lookAhead(walk.x, walk.y, went);
    const eye = driveEye(t, driven!, walk.yaw, walk.pitch, wheel ? seat : !!driven!.seat, (x, y) => groundAt(x, y).z);
    return { eye, fwd: [Math.cos(walk.pitch) * Math.cos(walk.yaw), Math.cos(walk.pitch) * Math.sin(walk.yaw), Math.sin(walk.pitch)] };
  }
  /** The ship's own length, stern to bow, when it is drawn; else the stock shape's height from the lander's mass. */
  const shipLength = $derived(landerShip?.belly ? landerShip.belly.landed.bounds[1][2] - landerShip.belly.landed.bounds[0][2] : landerShip ? landerShip.mesh.bounds[1][0] - landerShip.mesh.bounds[0][0] : 0);
  /**
   * Down: a few of its own heights west of the lander, or off its bow when it lies along the ground, facing it, so the ship that came down is in frame (LR6); or
   * where the GM is standing.
   */
  const landerH = $derived(plan && !shapeDue ? (shipLength > 0 ? shipLength : landerHeightOf(plan.lander.mass_kg)) : 0);
  /** How large it is to a camera: its height, or most of its length where it lies along the ground. */
  const landerSize = $derived(landerShip?.belly ? Math.max(landerH, 0.6 * (landerShip.belly.landed.bounds[1][0] - landerShip.belly.landed.bounds[0][0])) : landerH);
  /** How far out the lander stands, m: its feet, or its hull lying down. */
  const landerReach = $derived(plan ? Math.max(1, landerShip?.belly ? landerSize / 2 : 0.45 * landerH) : 0);
  /** Where to stand, this far from the lander, to look at what was come here to see, up or down the slope it is on; null if nothing was. */
  function lookAtSeen(at: readonly number[], back: number): { x: number; y: number; yaw: number; pitch: number } | null {
    if (!site?.see || !world) return null;
    const m = (world.radius_m * Math.PI) / 180;
    const east = (((site.see.lon - site.lon + 540) % 360) - 180) * m * Math.cos((site.lat * Math.PI) / 180);
    const north = (site.see.lat - site.lat) * m;
    const yaw = Math.atan2(north - at[1]!, east - at[0]!);
    const step = stepNearer(back, Math.hypot(east - at[0]!, north - at[1]!));
    const [x, y] = [at[0]! + step * Math.cos(yaw), at[1]! + step * Math.sin(yaw)];
    const rise = groundAt(east, north).z - groundAt(x, y).z - eyeM;
    const pitch = Number.isFinite(rise) ? Math.atan2(rise, Math.max(1, Math.hypot(east - x, north - y))) : 0;
    return { x, y, yaw, pitch: Math.max(-0.6, Math.min(0.6, pitch + 0.02)) };
  }
  /** How far round from its nose one stands to see a craft that lies along the ground. */
  const OFF_BOW = (40 * Math.PI) / 180;
  /** Where to stand to see the lander: this far back, on the track that leaves its pad where one does (the one open line to it where a wood grows close), or once it is down on the pad beside it, where there is room. */
  function standBack(back: number, down = false): [x: number, y: number, ahead: number] {
    const at = touchdownNow()?.rest.at_m ?? [0, 0];
    const belly = down ? landerShip?.belly?.landed.bounds : undefined;
    // A craft that lies along the ground, nose east, is seen from off its bow; end on it hides its own length.
    const open: [number, number] = belly ? [at[0] + back * Math.cos(OFF_BOW), at[1] - back * Math.sin(OFF_BOW)] : [at[0] - back, at[1]];
    const far = standOnTrack(wornHere, [at[0], at[1]], back) ?? open;
    if (!belly || !deckHere || Math.hypot(deckHere.at_m[0] - at[0], deckHere.at_m[1] - at[1]) > 1) return [far[0], far[1], 0];
    const by = standOnDeck(deckHere.deck.radius_m, Math.max(-belly[0][1], belly[1][1]), far[1] - at[1]);
    // So close to it, one looks between its middle and its nose to have both ends in view.
    return by ? [at[0] + by[0], at[1] + by[1], by[0] / 2] : [far[0], far[1], 0];
  }
  function toGround(pose?: LandingShow["pose"]) {
    flewDown = false;
    const back = Math.max(12, 3 * landerSize);
    // Where the lander set down (LR7): the aim, or the nearest fit ground when the aimed spot was too steep for it.
    // By the picture's time, as the frames that count from it go (a film holds it, or starts it hours on).
    downAt = pictureNow() - rested_s * 1000;
    downPage = performance.now() - rested_s * 1000;
    rested_s = 0;
    const at = touchdownNow()?.rest.at_m ?? [0, 0];
    const [x, y, ahead] = standBack(back, true);
    const see = pose ? null : lookAtSeen(at, back);
    walk = pose ? { x: pose.x_m, y: pose.y_m, yaw: pose.yaw, pitch: pose.pitch } : see ?? { x, y, yaw: Math.atan2(at[1] - y, at[0] + ahead - x), pitch: Math.atan2(landerH * 0.4 + (armsHeld?.hang_m ?? 0) - eyeM, back) };
    walkFrom = pose ? null : [walk.x, walk.y];
    phase = "down";
  }
  function dropGround() {
    if (!watching) cargo.clear();
    groundCharAsk++;
    charPending = false;
    groundChar = null;
    clip = null;
    clipTier = null;
    clipTiles = [];
    gpu?.setGround(null);
  }
  function takeOff() {
    if (wheel) void climbOut(true);
    driven = null;
    phase = "choose";
    forgetScar();
    touched = null;
    restNow = null;
    touchedKey = "";
    scout = false;
    hover = null;
    backUp = null;
    openings = [];
    caveSurvey = null;
    ((recordsHere = []), (recordsMade = null));
    near = null;
    far = null;
    mid = null;
    built = false;
    dropGround();
  }
  function reset() {
    phase = "choose";
    forgetScar();
    scout = false;
    hover = null;
    openings = [];
    caveSurvey = null;
    ((recordsHere = []), (recordsMade = null));
    site = null;
    plan = null;
    near = null;
    far = null;
    mid = null;
    built = false;
    dropGround();
  }
  const siteZ = $derived(near ? groundHeightAt(near, 0, 0) : 0);
  /** The cloud and the falling drops as the picture draws them (WX1). */
  const skyHere = $derived.by(() => {
    const steam = steamOver(siteZ);
    const sky = steam ?? groundWeather(weatherHere, siteZ, cloudPatch);
    // Whether the rain falls on this place waits for the clouds (`groundWeather`): none is drawn until they are known.
    return !steam && sky?.falls && patchLaying && !cloudPatch ? { ...sky, falls: null } : sky;
  });
  /** What is falling here, for the looks that say it instead of drawing it (Alex, 27 Dec 2026: "crt or diagram view would not
   * show rain - rather an [TEXT] or icon respectively"); null above the cloud it falls from. */
  const fallingHere = $derived.by(() => {
    const now = weatherHere?.now;
    if (!skyHere?.falls || !now || (tel && skyHere.deck && tel.altitude_m > skyHere.deck.lift_m)) return null;
    return { name: fallingName(now.falling, now.falling_of), flakes: skyHere.falls.kind === "snow" };
  });
  const lightningHere = $derived(lightningAsk(weatherHere, skyHere, siteZ, subject?.address ?? ""));
  const calm = reducedMotion();
  const roughness = $derived(plan?.site.roughness_m ?? 1);
  /**
   * The ground at a point: the kernel's (the near grid), and on dry ground the baked ground below the fact floor
   * where it is baked (the walk stands on what is drawn); else the kernel's with the lava tube openings cut in.
   */
  const groundAt = (x: number, y: number) => {
    const g = bareGroundAt(x, y);
    const top = Math.max(slabTop(x, y) || -Infinity, damTop(x, y, g.z));
    if (top > g.z) g.z = top;
    return g;
  };
  let waterOf: { rivers: unknown; lat: number; lon: number; at: (x: number, y: number) => number } = { rivers: null, lat: NaN, lon: NaN, at: () => NaN };
  const bareGroundAt = (x: number, y: number) => {
    const g = patchPoint(patchAt(x, y), x, y);
    g.kernel_z = g.z;
    if (wetCover(g.cover, g.depth)) return g;
    const baked = clip ? clip.heightAt(x, y) : Number.NaN;
    // Where caves are true 3D pieces the ground stays whole under the walk (their openings are holes it can fall
    // through, found by standAt); the old cut into the height stands only where they are not drawn. A level not yet
    // baked round a fast eye reads the kernel's ground, never the cave floor.
    g.z = Number.isFinite(baked) ? baked : solids.length ? worked(x, y, g.z) : worked(x, y, g.z) - caveCut(openings, x, y);
    // On a river's water (or its ice) the walk stands on the surface, not the carved bed.
    const rv = clip?.s.rivers;
    if (rv?.length) {
      // Laid once for these rivers and this site.
      if (rv !== waterOf.rivers || site!.lat !== waterOf.lat || site!.lon !== waterOf.lon) waterOf = { rivers: rv, lat: site!.lat, lon: site!.lon, at: riverWaterAt(rv, siteLocal) };
      const w = waterOf.at(x, y);
      if (w > g.z) g.z = w;
    }
    return g;
  };

  /** The kernel's ground at a point with the works laid over it (the baked ground lays its own). */
  const worked = (x: number, y: number, z: number) => (drawnLaid && site && world ? drawnLaid.over(localToDir(siteFrame(site.lat, site.lon), x, y, world.radius_m), z) : z);

  /** A direction in the site's local frame, m east and north (the tangent plane's projection). */
  function siteLocal(d: [number, number, number]): [number, number] {
    const f = siteFrame(site!.lat, site!.lon);
    const R = world!.radius_m;
    const up = d[0] * f.up[0] + d[1] * f.up[1] + d[2] * f.up[2];
    return [(R * (d[0] * f.east[0] + d[1] * f.east[1] + d[2] * f.east[2])) / up, (R * (d[0] * f.north[0] + d[1] * f.north[1] + d[2] * f.north[2])) / up];
  }

  // ── Drawing ──────────────────────────────────────────────────────────────────────────────
  let canvas = $state<HTMLCanvasElement | undefined>();
  let line = $state<HTMLCanvasElement | undefined>();
  let host = $state<HTMLElement | undefined>();
  let w = $state(0);
  let h = $state(0);
  let gpu = $state<SurfaceGpu | null>(null);
  let using = $state<"" | "gpu" | "canvas">("");
  let reason = $state("");
  let built = false;
  // The lander drawn on the ground (LR6): what was last set, and for the page's marks whether its lamps are lit.
  let landerSet = "";
  let landerShown = $state<"" | "lit" | "dark">("");
  // How it rests (LR7, renderer lander-rest.ts): where the automatic touchdown set it down (chosen once a landing, on
  // the drawn ground), and its settle there, done again whenever the drawn ground under its feet changes (a finer
  // level baked, or a coarser one as the eye walks off), so its feet stay on what is drawn.
  let touched = $state<Touchdown | null>(null);
  let touchedKey = "";
  /** How often the things standing here have been set on the ground, and how many there were when the spot was chosen. */
  let standsDrawn = 0;
  let touchedThings = 0;
  /** When it came down (the page's clock), and how long its spot may still be chosen again on finer ground. */
  let downAt = 0;
  /** The same on the page's own clock: the ground sharpens however the picture's time goes. */
  let downPage = 0;
  /** Where the walk started on coming down (null: at the GM's pose), to follow the spot while it is still being chosen. */
  let walkFrom: [number, number] | null = null;
  const TOUCHDOWN_SETTLE_MS = 10000;
  let restSet = "";
  let landerLamp: [number, number, number] = [0, 0, 0];
  let landerLit = false;
  /** Where the lander stands, m east and north of the site (its lamps look out from it). */
  let landerAt: [number, number] = [0, 0];
  /** Its tilt, how far it moved off the aim and the hazard level, for tests and the page's marks. */
  let restMark = $state("");
  const footing = $derived(landerShip ? shipFooting(landerShip.mesh, landerShip.belly, landerShip.feet) : STOCK_FOOTING);
  /** The touchdown judged on how it rests now (the same spot; the drawn ground under it may have sharpened since). */
  let restNow = $state<Touchdown | null>(null);
  const restWords = $derived(restNow && !watching ? touchdownWords(restNow) : "");
  const groundZ = (x: number, y: number) => groundAt(x, y).z;
  /** How much larger than its worked size a stone is taken, so that an eye close over it is never inside its drawn shape. */
  const STONE_OVER = 1.25;
  /** What an eye close to the ground is measured from: the feet, or the top of the stone there where the ground is open. */
  const overStones = (x: number, y: number, at: number, gz: number): number => (at < gz - 0.5 ? at : Math.max(at, clip?.rockTop(x, y, STONE_OVER) || -Infinity));
  /** Where a craft held in the arms hangs, site frame; null where none hold it. */
  const armsZ = (): number | null => (armsHeld ? (catching.base_z ?? groundZ(0, 0) + armsHeld.hang_m) : null);
  /** What it comes to rest on: the ground, or the height the arms hold it at. */
  function restsOn(): (x: number, y: number) => number {
    const z = armsZ();
    return z === null ? groundZ : () => z;
  }
  /** How far its feet stand out, and the highest stone it can stand over (LB1). */
  const underIt = $derived({ out_m: Math.max(...footing.feet.map(([x, y]) => Math.hypot(x, y))) * landerH, stone_m: stoneRoom(blastOf(landerShip, footing, landerH)?.nozzle_height_m ?? 0) });
  const boulders = ([x, y]: readonly [number, number]) => clip?.boulderAt(x, y, underIt.out_m, underIt.stone_m) ?? 0;
  /**
   * The automatic touchdown (LR7): on the aim if the drawn ground there is fit for this lander, else the nearest fit
   * spot within its divert reach. Chosen once the finest ground round the aim is baked, then kept for the landing. A
   * seat stands it where the GM's set down.
   */
  function touchdownNow(): Touchdown | null {
    if (!plan || !near || !site || landerH <= 0) return null;
    const given = watching ? show?.rest : undefined;
    const aim: [number, number] = given ?? deckHere?.at_m ?? [0, 0];
    const key = `${site.lat},${site.lon}|${landerKey}|${landerH}|${aim}|${Math.round(10 * (armsZ() ?? 0))}`;
    // Chosen again as finer ground is baked round the aim (a skipped descent lands on coarse ground first), until the
    // walk leaves where it started or it has stood a few seconds; then kept, so it never wanders once walked to.
    const lod = `${clip ? clip.levelAt(aim[0], aim[1]) : -1}|${keepsOff.length}|${standsDrawn}`;
    const moved = !walkFrom || walk.x !== walkFrom[0] || walk.y !== walkFrom[1];
    const settled = performance.now() - downPage > (moved ? 0 : TOUCHDOWN_SETTLE_MS);
    // A building set again on sharper ground is no reason to choose again once kept (its choice moves the eye, which
    // changes the ground, which sets the building again: the craft hopped for ever, 30 Dec 2026); one that came late
    // and stands on the spot is.
    const clear = !!given || !!deckHere || spotClear(touched?.rest.at_m, landerReach, keepsOff, touchedThings);
    if (touched && touchedKey.startsWith(key) && ((clear && (marked || settled)) || touchedKey === `${key}|${lod}`)) return touched;
    const t = touchdown(footing, landerH, landerTurn, aim, restsOn(), given ? { ...TOUCHDOWN, reach_heights: 0 } : TOUCHDOWN, given || deckHere || !clip ? undefined : boulders, given || deckHere ? undefined : (x, y) => keepsOff.every((o) => Math.hypot(o.x - x, o.y - y) > o.r + landerReach));
    // A walk still where it started keeps the lander in frame when the spot is chosen again.
    if (walkFrom && touched && walk.x === walkFrom[0] && walk.y === walkFrom[1]) {
      const [dx, dy] = [walk.x - touched.rest.at_m[0], walk.y - touched.rest.at_m[1]];
      walk = lookAtSeen(t.rest.at_m, Math.hypot(dx, dy)) ?? { ...walk, x: t.rest.at_m[0] + dx, y: t.rest.at_m[1] + dy };
      walkFrom = [walk.x, walk.y];
    }
    touched = t;
    // Kept by the level holding the aim (-1 while none does), so it is worked out again only when finer ground arrives:
    // a craft whose aim is unfit searches its whole reach, too much to do every frame.
    touchedKey = `${key}|${lod}`;
    touchedThings = keepsOff.length;
    return t;
  }
  /** A floodlamp's colour temperature (a warm white LED): a picture choice, fudge register "The lander on the ground". */
  const LAMP_K = 4000;
  // The lander's lamps (LR6): the GM's switch on the walk pad; lit only once the sun is near the horizon.
  let lamps = $state(false);
  let hullLight = 0;
  /** The lit hull's brightness after the eye adapts to it: a mid grey (fudge register, "The lander on the ground"). */
  const HULL_GREY = 0.35;
  // The ground is a layer on the world stage (step D): the stage owns the canvas, the renderer, the frames (drawn on a
  // change, and run on while anything moves: the descent, a walk, the sea, rivers, ground still baking), the quality
  // controller on the land-true recipe and sharpening at rest; this view hands it the pose and the frame.
  let groundEl = $state<HTMLDivElement | undefined>();
  let tubeEl = $state<HTMLDivElement | undefined>();
  /** Drawn in the one picture, not on canvases of its own. */
  const shares = untrack(() => !!onePicture && String(params.tier ?? "auto") !== "canvas");
  // What a drag on the ground never starts on: the pad, the chips, the map over the ground.
  const GROUND_IGNORE = "button, input, label, select, details, [data-surface-map], [data-ground-spot], [data-ground-tools], [data-sky-card]";
  const LAND_FOV = (60 * Math.PI) / 180;
  const dot3 = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  /**
   * Land's camera on the one controller (STG5b): a walker, so the camera is always held at the eye and only the head
   * turns by hand; the walk keys are held by the controller and stepped over the ground here each frame (`poseAt`).
   * The wheel stays Land's own (`hoverWheel`, the scout's height and the way back up), so the controller takes none.
   * The port reports the eye in the world's frame (at the scout's height while scouting) and takes a pose while down.
   */
  function landCamera(): StageCameraSpec {
    return {
      target: groundEl!,
      get: (): OrbitCam => ({ yaw: 0, pitch: 0, dist: 1, pan: [0, 0], held: { eye: [...eyeNow], head: { yaw: walk.yaw, pitch: walk.pitch } } }),
      set: (o) => {
        if (!o.held) return;
        // A pose (or its travel) moves the walker too; a drag carries the eye unchanged.
        const [x, y] = o.held.eye;
        if (x !== walk.x || y !== walk.y) ([walk.x, walk.y] = clampWalk(x, y));
        walk.yaw = o.held.head.yaw;
        walk.pitch = Math.max(-1.4, Math.min(1.4, o.held.head.pitch));
      },
      limits: () => ({ pitch: 1.4, near: 1, far: 1 }),
      fovY: () => LAND_FOV,
      wheel: false,
      ignore: GROUND_IGNORE,
      // Not while the map is open over the ground (it takes the keys and presses itself).
      enabled: () => phase === "down" && !watching && !mapOpen,
      walk: { on: () => phase === "down" && !watching && !mapOpen, onkeys: () => groundStage?.invalidate() },
      toPose: () => {
        if (!subject || !site || !world || (phase !== "down" && phase !== "flying")) return null;
        const f = siteFrame(site.lat, site.lon);
        const R = world.radius_m;
        const e = eyeNow;
        const fwd = [Math.cos(walk.pitch) * Math.cos(walk.yaw), Math.cos(walk.pitch) * Math.sin(walk.yaw), Math.sin(walk.pitch)];
        const toWorld = (v: readonly number[]): [number, number, number] => [0, 1, 2].map((i) => v[0]! * f.east[i]! + v[1]! * f.north[i]! + v[2]! * f.up[i]!) as [number, number, number];
        // The site frame's z is height over the world's radius (the ground's own heights), so the eye stands at R + z.
        return { about: subject.address, eye_dir: localToDir(f, e[0], e[1], R), eye_m: R + e[2], up: f.up, fov_deg: 60, exposure: { mode: "eye", ev: 0 }, keep: KEEP_ALL, look: { dir: toWorld(fwd) }, frame: "turning" };
      },
      fromPose: (p, now) => {
        if (phase === "flying") return "the lander is still coming down; a pose is taken once it is on the ground";
        if (phase !== "down" || !site || !world || !subject) return "nobody is on the ground here yet";
        if (p.about !== subject.address) return `this is the ground of ${subject.label}, not of the world the pose is about`;
        const f = siteFrame(site.lat, site.lon);
        const R = world.radius_m;
        const d = p.eye_dir;
        const u = dot3(d, f.up);
        if (!(u > 0.999)) return "the pose stands too far from this landing site to walk to";
        const x = (R * dot3(d, f.east)) / u;
        const y = (R * dot3(d, f.north)) / u;
        if (!madeAt(x, y)) return "the pose stands outside the ground that can be walked here";
        let head = { yaw: walk.yaw, pitch: walk.pitch };
        if (p.look && "dir" in p.look) {
          const l = p.look.dir;
          const le = dot3(l, f.east);
          const ln = dot3(l, f.north);
          const lu = dot3(l, f.up);
          head = { yaw: Math.atan2(ln, le), pitch: Math.max(-1.4, Math.min(1.4, Math.atan2(lu, Math.hypot(le, ln)))) };
        }
        // Higher than standing: the scout's height where scouting may (Land's own height, not the camera's), else
        // standing.
        const gz = groundAt(x, y).z;
        const above = p.eye_m - R - gz;
        if (scout) hover = hoverAt(above);
        return { ...now, held: { eye: [x, y, gz + (hover ?? (drone ? 40 : eyeM))], head } };
      },
    };
  }
  let groundStage = $state.raw<Stage | null>(null);
  /** The baked ground baked something last frame: frames run on until it is done. */
  let bakingNow = false;
  /** The quality controller's tier last frame: the baked ground's size follows it. */
  let tierNow: ClipmapTier | null = null;
  /** The tier the quality controller draws the moving picture at (its status), never "still". */
  let movingTier: string | null = null;
  // One light system (track LT, renderer lights.ts): the walker's own lamp (base-parts `hand-lamp`), the lander's
  // floodlights (base-parts `floodlight` and `beacon`) and the lights the GM has set down here (the record's
  // `lights_in`), drawn by one path on the ground, the hull and in the air.
  let carry = $state(false);
  /** It came on by itself on the way into a cave. */
  let lampForCave = false;
  /** The eye is under a cave's roof, as last drawn. */
  let roofed = false;
  /** The eye is under the ground in a cave, whether or not it sees the sky up a shaft. */
  let inHollow = false;
  /** The same sky with nothing falling from it: what falls is not drawn in a cave, whose long exposure would make it white ropes. */
  const skyOverCave = $derived(skyHere && { ...skyHere, falls: null, air: undefined });
  let lightParts = $state.raw<Record<string, LightNumbers>>({});
  let placed = $state.raw<PlacedLight[]>([]);
  /** How many lamps the last frame drew (for the page's marks and the tests). */
  let lampsDrawn = $state(0);
  $effect(() => {
    void readPartsFile().then((q) => {
      if (!q) return;
      const out: Record<string, LightNumbers> = {};
      for (const p of q.palette.parts) if (p.kind === "light" && p.light) out[p.id] = { flux_lm: p.light.flux_lm, beam_deg: p.light.beam_deg, ...(p.light.colour_k !== undefined ? { colour_k: p.light.colour_k } : {}) };
      lightParts = out;
    });
  });
  /** Read the lights placed on this world again (after one is set down or switched). */
  function readPlaced() {
    const b = subject?.address;
    const s = reads as unknown as { lightsIn?: (a: { bounds: string }) => Promise<{ ok: true; lights: PlacedLight[] } | { ok: false }> };
    if (!b || !s.lightsIn) return void (placed = []);
    void s.lightsIn({ bounds: b }).then((r) => (placed = r.ok ? r.lights : []));
  }
  $effect(() => {
    void [subject?.address];
    untrack(readPlaced);
  });

  // ── Ground dug out or filled in ─────────────────────────────────────────────────────────────────────
  // The record's works (kernel `groundworks_on`), laid over the baked ground in the order made; players are sent the
  // game master's list as they may be told of it (landing.ts `works`). A tool's change is drawn as it is shaped and
  // written only when it is kept: one deed, one Undo.
  let ownWorks = $state.raw<Groundwork[]>([]);
  let worksForPlayers = $state.raw<Groundwork[]>([]);
  let worksReadAt = 0;
  const worksText = $derived(watching ? JSON.stringify(show?.works ?? []) : "");
  const works = $derived<Groundwork[]>(watching ? (JSON.parse(worksText) as Groundwork[]) : ownWorks);
  const worksAt = () => secondsNotAfter(ctx?.workspace.time?.view_s ?? 0n);
  let worksGen = 0;
  async function readWorks() {
    const s = ctx?.session;
    const world_ = subject?.address;
    const g = ++worksGen;
    if (watching || !s?.groundworksOn || !world_) return void ((ownWorks = []), (worksForPlayers = []));
    const at_s = worksAt();
    const [mine, told] = await Promise.all([s.groundworksOn({ world: world_, at_s }), s.groundworksOn({ world: world_, at_s, audience: "everyone" })]);
    if (g !== worksGen) return;
    ownWorks = mine.ok ? mine.works : [];
    worksForPlayers = told.ok ? told.works : [];
    worksReadAt = at_s;
  }
  /** The hour in view: works are dated, so a look at another time shows the ground of that time. */
  const worksHour = $derived(watching ? 0 : Math.floor(worksAt() / 3600));
  $effect(() => {
    void [subject?.address, ctx?.workspace.revision, worksHour];
    void untrack(readWorks);
  });
  /** What people have made of this world's ground, for its maps. */
  const madeHere = $derived(madeGround(works));
  // ── The mark a landing leaves (LB1) ─────────────────────────────────────────────────────────────────
  // The kernel works out what the lander's jet and feet do to the ground where it came to rest (`plan_descent`'s
  // `blast`); where changes are kept (Edit or Play, outside a what-if) it goes into the record as works, one Undo for
  // the landing. Elsewhere it is only drawn, and says so.
  let scarDrawn = $state.raw<GroundShape[]>([]);
  /** What the record will call each of them once it is kept: from then on it is drawn from the record. */
  let scarAs = $state.raw<string[]>([]);
  let scarWords = $state("");
  /** The first of the works a kept mark was written as: an Undo takes it away, and the words with it. */
  let scarKept = $state("");
  /** This landing's mark has been asked for: the lander stays where it is. */
  let marked = false;
  let scarGen = 0;
  const marksKept = $derived.by(() => mayMark && !ctx!.workspace.branch && !deskTries(ctx!.workspace.desk));
  function forgetScar() {
    scarGen++;
    marked = false;
    scarDrawn = [];
    scarWords = "";
    scarKept = "";
    scarAs = [];
  }
  /** How often the lander's place is looked at, and how long it must have held, before the mark is made there, ms. */
  const REST_LOOK_MS = 400;
  $effect(() => {
    if (phase !== "down" || watching || scout) return;
    let was = "";
    const look_ = setInterval(() => {
      if (marked) return clearInterval(look_);
      if (touched && touchedKey === was) void markGround(touched);
      was = touched ? touchedKey : "";
    }, REST_LOOK_MS);
    return () => clearInterval(look_);
  });
  async function markGround(t: Touchdown) {
    marked = true;
    const g = ++scarGen;
    const blast = deckHere ? null : blastOf(landerShip, footing, landerH);
    if (!blast || !reads || !subject || !world || !site || !plan) return;
    const f = siteFrame(site.lat, site.lon);
    const R = world.radius_m;
    const spotOf = ([x, y]: readonly [number, number]): [number, number] => ((p) => [p.lat, p.lon] as [number, number])(latLonOf(localToDir(f, x, y, R)));
    const middle = spotOf(t.rest.at_m);
    const body = subject.address;
    const name = plan.lander.name;
    const r = await reads.planDescent({ system, body, lat_deg: middle[0], lon_deg: middle[1], lander: flies(), blast });
    if (g !== scarGen || !r.ok || !r.plan.blast) return;
    const shapes = scarShapes(r.plan.blast, middle, feetAt(footing, landerH, landerTurn, t.rest.at_m, t.rest.slope).map(spotOf), blast.feet?.width_m ?? 0);
    if (!shapes.length) return;
    const says = scarSays(r.plan.blast);
    // On screen at once; where it is kept, the record's own list takes over as soon as it has it.
    scarDrawn = shapes;
    if (!marksKept) {
      scarWords = says && `${says} This is only shown: a landing on Edit or Play changes the ground for good.`;
      return;
    }
    // The mark goes with the ship: players have it once they know of her. It says a landing made it, and only the game
    // master's own note says whose.
    const made_for = await whoLanded(ctx!.session, landerPick === "party" ? partyHere?.ship : undefined, flownPick, overhead);
    if (g !== scarGen) return;
    const standing: { id: string }[] = [...works];
    const drafts = shapes.map((shape) => {
      const id = nextGroundworkId(standing);
      standing.push({ id });
      return { world: body, id, shape, kind: LANDING_MARK, ...(made_for ? { made_for } : {}), reason: `${name} landed here` };
    });
    scarAs = drafts.map((d) => `${body}/groundwork:${d.id}`);
    const made = await commitGroundworks(ctx!.session, ctx!.workspace, drafts, worksAt());
    if (g !== scarGen || subject?.address !== body) return;
    if (made.length) {
      worksGen++;
      ownWorks = [...ownWorks, ...made.map((d) => ({ ...d, shape: d.shape!, groundwork: `${d.world}/groundwork:${d.id}`, artificial: true }) as Groundwork)];
      scarKept = `${body}/groundwork:${made[0]!.id}`;
      scarWords = says;
    }
    scarDrawn = [];
    void readWorks();
  }
  let toolsOut = $state(false);
  let tool = $state<GroundTool | HollowTool>("dig");
  let toolWide = $state(40);
  let toolHigh = $state(5);
  /** A dam's own height, so picking the tool offers one worth building. */
  let damHigh = $state(60);
  let toolName = $state("");
  /** What the work in hand is for, once the game master has said; until then, what it is taken to be for. */
  let toolFor = $state<string | null>(null);
  /** The points pressed for the tool in hand, in the site's frame, at the height of the ground before this change. */
  let toolPoints = $state.raw<{ x: number; y: number; lat: number; lon: number; z: number }[]>([]);
  /** The dam in hand (the "dam" tool's own shape is the kernel's to find). */
  let damDraft = $state.raw<Dam | null>(null);
  let worksBusy = $state(false);
  let worksRefused = $state("");
  const mayShape = $derived.by(() => mayMark && !!ctx?.session.groundworksOn && phase === "down");
  const toolLine = $derived([...GROUND_TOOLS, ...HOLLOW_TOOLS].find((t) => t.id === tool)!.line);
  // Under the ground: the caves that run here with what was dug among them, and the hollow in hand (ui-contract hollows.ts).
  let hollowSizes = $state(structuredClone(HOLLOW_START));
  let naturalCaves = $state.raw<GroundSolid[]>([]);
  /** The natural caves as last shaped, and what they were shaped from. */
  let cavesOf: { from: unknown[]; made: Map<object, GroundSolid[]> } | null = null;
  const local_ = (la: number, lo: number) => siteLocal([Math.cos((la * Math.PI) / 180) * Math.cos((lo * Math.PI) / 180), Math.cos((la * Math.PI) / 180) * Math.sin((lo * Math.PI) / 180), Math.sin((la * Math.PI) / 180)]);
  const hollowsKept = $derived(site && world ? hollowsAmong(works.map((k) => ({ id: k.groundwork, shape: k.shape })), local_, 2 * WALK_HALF) : []);
  const caveLines = $derived<CaveLine[]>([...naturalCaves.flatMap((k) => (k.line ? [{ id: k.id, points: k.line }] : [])), ...hollowsKept.map((k) => ({ id: k.id, points: k.points.map((q) => ({ ...q, half_m: k.half_m, high_m: k.high_m })) }))]);
  const hollowDraft = $derived(toolsOut && isHollowTool(tool) && site && world && toolPoints.length ? hollowMade(tool, toolLine ? toolPoints : toolPoints.slice(-1), caveLines, hollowSizes[tool]) : null);
  const draftShape = $derived(!toolsOut ? null : tool === "dam" ? (damDraft && damShape(damDraft)) : isHollowTool(tool) ? (hollowDraft && "points" in hollowDraft ? hollowShape(hollowDraft, placeOf) : null) : toolShape(tool, toolLine ? toolPoints : toolPoints.slice(-1), toolWide, toolHigh));
  /** What stands round here that work may be for: nearest first, and whatever an earlier work names. */
  const FOR_MOST = 8;
  const guessFor = $derived(draftShape && world ? (dugFor(draftShape, world.radius_m, works, foundHere) ?? "") : "");
  const forThings = $derived.by(() => {
    const near = foundHere.slice(0, FOR_MOST);
    const other = guessFor && !near.some((b) => b.id === guessFor) ? [foundHere.find((b) => b.id === guessFor) ?? { id: guessFor, name: "what the work it digs into is for" }] : [];
    return [...near, ...other];
  });
  /** What the baked ground lays: every work but the walls of dams, which are drawn as built things. */
  const keptWorks = $derived<DrawnWork[]>(works.filter((w) => !isDam(w.shape) && !w.shape.under).map((w) => ({ ...w.shape, ...(!w.artificial || w.natural !== undefined ? { grown: true } : {}) })));
  const newRuts = $derived<GroundShape[]>([...leftRuts.filter((r) => !r.as || !works.some((w) => w.groundwork === r.as)).map((r) => r.shape), ...liveRuts]);
  const drawnWorks = $derived<DrawnWork[]>([...keptWorks, ...newRuts, ...scarDrawn.filter((_, i) => !scarAs[i] || !works.some((w) => w.groundwork === scarAs[i])), ...(draftShape && tool !== "dam" && !draftShape.under ? [draftShape] : [])]);
  /** Every hollow drawn: the kept ones and the one in hand. */
  const hollowsDrawn = $derived([...hollowsKept, ...(draftShape?.under ? hollowsAmong([{ id: "in hand", shape: draftShape }], local_, 2 * WALK_HALF) : [])]);
  const hollowsKey = $derived(JSON.stringify(hollowsDrawn));
  /** Draws the caves with everything dug among them; set each time the ground is built. */
  let layCaves: ((again: boolean) => void) | null = null;
  /** Places in a record cave here to be put down at: for who runs the game. */
  const caveWays = $derived.by(() => (mayMark && phase === "down" ? recordsHere.flatMap(caveStops) : []));
  function goDown(id: string) {
    const s = caveWays.find((w) => w.id === id);
    if (!s) return;
    ((drone = false), (hover = null));
    walk = { x: s.x, y: s.y, yaw: s.yaw, pitch: s.pitch };
    feet = s.floor_m + 0.3;
    groundStage?.invalidate();
  }
  /** The record caves' own lamps, lit while their tick is on, and those the eye has a clear line to from where it last stood. */
  let caveLit = $state(true);
  const caveBulbs = $derived(world ? recordsHere.map((c) => ({ c, lamps: caveLamps(c, world!.radius_m) })) : []);
  let bulbs: { of: unknown; at: readonly number[]; lit: LampLight[] } = { of: null, at: [0, 0, 0], lit: [] };
  /** Whether the eye is shut in a record cave with no sky to see; asked again each metre. A hollow somebody dug may open it elsewhere. */
  let shut: { at: readonly number[]; of: unknown; yes: boolean } = { at: [1e9, 0, 0], of: null, yes: false };
  function shutIn(eye: readonly [number, number, number]): boolean {
    if (hollowsDrawn.length) return false;
    if (shut.of !== recordsHere || Math.hypot(eye[0] - shut.at[0]!, eye[1] - shut.at[1]!, eye[2] - shut.at[2]!) > 1) shut = { at: [...eye], of: recordsHere, yes: recordsHere.some((c) => caveSealed(c, eye)) };
    return shut.yes;
  }
  function caveLampsNow(eye: readonly number[]): LampLight[] {
    if (!caveLit || !(below > 1) || !caveBulbs.length) return [];
    if (bulbs.of !== caveBulbs || Math.hypot(eye[0]! - bulbs.at[0]!, eye[1]! - bulbs.at[1]!, eye[2]! - bulbs.at[2]!) > 1) bulbs = { of: caveBulbs, at: [...eye], lit: caveBulbs.flatMap(({ c, lamps }) => lamps.filter((l) => caveClear(c, eye, l.at))) };
    return bulbs.lit;
  }
  let hollowsLaid = "[]";
  $effect(() => {
    if (hollowsKey === hollowsLaid) return;
    // A slider moves many times a second; the rock is cut once it rests.
    const t = setTimeout(() => {
      if (built && layCaves) (layCaves(true), groundStage?.invalidate());
    }, 120);
    return () => clearTimeout(t);
  });
  const drawnLaid = $derived(world && drawnWorks.length ? new GroundWorks(drawnWorks, world.radius_m) : null);
  $effect(() => {
    const now = drawnWorks;
    void look;
    untrack(() => {
      if (clip && clip.setWorks(now) > 0) groundStage?.invalidate();
      layWorked();
    });
  });
  /** The ground before anyone worked it, m: the baked ground's, or the kernel's where none is baked. */
  function bareHeight(x: number, y: number): number {
    const baked = clip ? clip.heightBeforeWorks(x, y) : Number.NaN;
    return Number.isFinite(baked) ? baked : near && Math.max(Math.abs(x), Math.abs(y)) <= near.half_m ? patchPoint(near, x, y).z : Number.NaN;
  }
  /** What is drawn of the works on the plain mesh of the near ground (ground-worked.ts), for the looks that show it. */
  let workedDrawn: readonly DrawnWork[] = [];
  let workedOut = "";
  function layWorked() {
    if (!gpu || !built || !near || !site || !world || (clip && look !== "3d") || drawnWorks === workedDrawn) return;
    workedDrawn = drawnWorks;
    const [g, R] = [near, world.radius_m];
    const cells = workedCells(drawnWorks, g, siteLocal);
    const out = cells.join();
    if (!out && !workedOut) return;
    const at = (x: number, y: number) => patchPoint(g, x, y);
    const [layer, looks] = [mid ? 2 : 1, clip ? { looks: ["3d" as const] } : {}];
    gpu.swapMeshes([
      { ...workedMesh("worked", drawnWorks, cells, g, site, R, at, layer), ...looks },
      ...(out === workedOut ? [] : [{ ...groundMesh("near", g.n, g.half_m, 0, R, at, layer, new Set(cells)), ...looks }]),
    ]);
    workedOut = out;
    groundStage?.invalidate();
  }
  // ── Dams and their lakes (DM1) ──────────────────────────────────────────────────────────────────────
  // A dam is kept as a wall filled up to its top; the lake behind it is the kernel's (`read_dams`), worked out from the
  // ground and never kept. Players are sent the game master's.
  const isDam = (g: { freeboard_m?: number }) => g.freeboard_m !== undefined;
  let damDraftSays = $state("");
  let damGen = 0;
  /** The dam in hand: the shortest wall through the spot pressed, then bowed toward its lake and asked again. */
  async function shapeDam(at: { lat: number; lon: number } | undefined, height_m: number) {
    const g = ++damGen;
    const s = ctx?.session;
    if (!at || !s?.readDams || !system || !subject || !world) return void ((damDraft = null), (damDraftSays = ""));
    damDraftSays = "Finding the shortest wall here, and what it holds back…";
    const where = { system, body: subject.address, at_s: worksAt() };
    const r = await damThrough(s, where, [at.lat, at.lon], height_m, world.radius_m);
    if (g !== damGen) return;
    damDraft = r.dam;
    damDraftSays = r.dam ? damSays(r.dam, r.liquid) : `${r.why.replace(/^./, (c) => c.toUpperCase()).replace(/\.$/, "")}. Try a narrower valley, or a lower wall.`;
  }
  $effect(() => {
    const at = toolsOut && tool === "dam" ? toolPoints[toolPoints.length - 1] : undefined;
    const high = damHigh;
    const t = setTimeout(() => void untrack(() => shapeDam(at, high)), at ? 150 : 0);
    return () => clearTimeout(t);
  });
  let ownDams = $state.raw<Record<string, Dam>>({});
  const damsText = $derived(watching ? JSON.stringify(show?.dams ?? {}) : "");
  const damsKept = $derived<Record<string, Dam>>(watching ? (JSON.parse(damsText) as Record<string, Dam>) : ownDams);
  const damWorks = $derived(works.filter((k) => isDam(k.shape)));
  /** The storm over the dams: the rain falling here now, or one the game master tries (`how`), which may break the wall. */
  let damStorm = $state.raw<{ how: "weather" | DamWater; rain_mm_day: number; hours: number }>({ how: "weather", rain_mm_day: 60, hours: 10 });
  const damRain = $derived(damStorm.how === "weather" ? Math.round(weatherHere?.now.falling_mm_day ?? 0) : damStorm.rain_mm_day);
  const flooded = $derived(floodPlaces(works));
  /** The dams among what players are told of. */
  const damsForPlayers = $derived(toldDams(ownWorks, worksForPlayers, ownDams));
  /** Their names, without the set's own name before each where they all have it. */
  const placeNames = $derived.by(() => {
    const set = flooded.map((k) => k.name!.replace(/ ground$/, "").split(" "));
    let same = 0;
    while (set.length > 1 && set.every((n) => n.length > same + 1 && n[same] === set[0]![same])) same++;
    return set.map((n) => n.slice(same).join(" "));
  });
  /** What the kernel is asked again for: the walls, the ground worked round them, and the storm. */
  const damsAsk = $derived(watching || !damWorks.length ? "" : JSON.stringify([subject?.address, works.map((k) => k.shape), damRain, damStorm.how, damStorm.hours]));
  /** The tiles a flood's woods are read off: some 80 km across on an Earth. */
  const WOODS_LEVEL = 7;
  /** How much of the sky the trees close over the country round a place, 0 to 1: they hold its floods back. */
  const woodsRound = async ([la, lo]: readonly [number, number]) => {
    if (!reads?.livingCover || !system || !subject) return 0;
    const r = await reads.livingCover({ system, body: subject.address, tiles: tilesNear(siteFrame(la, lo).up, WOODS_LEVEL, 1) });
    const c = Array.from(r.ok ? (r.living.tiles[0]?.closure ?? []) : []);
    return c.length ? c.reduce((a, v) => a + v, 0) / c.length / 255 : 0;
  };
  /** A dam with what its water is doing: out through the broken wall where that is asked, else over the top where the storm fills it. */
  const watered = (d: Dam, how: "weather" | DamWater): Dam => (how === "break" && d.flood?.breaks ? { ...d, water: "break" } : d.flood?.spill ? { ...d, water: "spill" } : d);
  let damsGen = 0;
  $effect(() => {
    void damsAsk;
    untrack(async () => {
      const g = ++damsGen;
      const s = ctx?.session;
      if (!damsAsk || !s?.readDams || !system || !subject) return void (Object.keys(ownDams).length && (ownDams = {}));
      const body = subject.address;
      const how = damStorm.how;
      const storm = damRain > 0 ? { rain_mm_day: damRain, ...(how === "weather" ? {} : { lasts_s: damStorm.hours * 60 * 60 }), woods: await woodsRound(damWorks[0]!.shape.line[0]!), places: flooded.map((k) => k.shape.line[0]!) } : undefined;
      const read = await Promise.all(damWorks.map(async (k) => ({ k, r: await s.readDams!({ system: system!, body, at_s: worksAt(), wall: k.shape.line, crest_m: "to_m" in k.shape.change ? k.shape.change.to_m[0]! : 0, freeboard_m: k.shape.freeboard_m!, ...(storm ? { storm } : {}) }) })));
      if (g === damsGen) ownDams = Object.fromEntries(read.flatMap(({ k, r }) => (r.ok && r.read.dams[0] ? [[k.id, watered(r.read.dams[0], how)]] : [])));
    });
  });
  /** A dam as this picture has it: its line and its lake in the site's frame. */
  interface DamHere {
    id: string;
    dam: Dam;
    line: [number, number][];
    half_m: number;
    side: 1 | -1;
    lake: LakeHere | null;
    flood: FloodHere | null;
  }
  const damsHere = $derived.by<DamHere[]>(() => {
    if (!site || !world) return [];
    const R = world.radius_m;
    const here = (la: number, lo: number) => siteLocal(siteFrame(la, lo).up);
    const all = [...damWorks.flatMap((k) => (damsKept[k.id] ? [{ id: k.id, dam: damsKept[k.id]!, half_m: k.shape.half_width_m }] : [])), ...(toolsOut && tool === "dam" && damDraft ? [{ id: "draft", dam: damDraft, half_m: damShape(damDraft).half_width_m }] : [])];
    return all.flatMap(({ id, dam, half_m }) => {
      const line = dam.wall.map(([la, lo]) => here(la, lo));
      const l = dam.lake;
      const f = l && siteFrame(...l.middle);
      const lake: LakeHere | null = l && f ? {
        lake: l,
        toSite: (e, n) => siteLocal(localToDir(f, e, n, R)),
        toLake: (x, y) => {
          const d = localToDir(siteFrame(site!.lat, site!.lon), x, y, R);
          const up = dot3(d, f.up);
          return [(R * dot3(d, f.east)) / up, (R * dot3(d, f.north)) / up];
        },
      } : null;
      const side = lakeSide(dam, R);
      const runs = dam.water && dam.flood ? (dam.water === "spill" ? dam.flood.spill : dam.flood.breaks) : undefined;
      const flood: FloodHere | null = runs && l ? { cuts: runs.cuts.map((c) => ({ left: here(...c.left), right: here(...c.right), level_m: c.level_m, speed_m_s: c.speed_m_s })), wall: line, half_m, side, crest_m: dam.crest_m, broken: dam.water === "break", from_m: dam.water === "break" ? l.level_m : dam.crest_m + dam.flood!.over_deep_m } : null;
      return Math.hypot(...line[0]!) < FAR_HALF ? [{ id, dam, line, half_m, side, lake, flood }] : [];
    });
  });
  /** Where a wall that gave way is gone: all the lake stood against, as the flood's sums have it. */
  const wallGone = (d: DamHere) => (d.flood?.broken ? (x: number, y: number) => bareGroundAt(x, y).z < d.flood!.from_m : undefined);
  /** How far a spot is from a dam's line, m: under zero on the side its lake does not lie on. */
  const fromWall = (d: DamHere, x: number, y: number) => {
    let best = Infinity;
    let side = 1;
    for (let i = 0; i + 1 < d.line.length; i++) {
      const [a, b] = [d.line[i]!, d.line[i + 1]!];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const off = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
      if (off < best) ((best = off), (side = (dx * (y - a[1]) - dy * (x - a[0])) * d.side < 0 ? -1 : 1));
    }
    return side * best;
  };
  const offWall = (d: DamHere, x: number, y: number) => Math.abs(fromWall(d, x, y));
  /** The way along a dam, or its lake's surface, where one lies over ground at `z`; else -Infinity. */
  function damTop(x: number, y: number, z: number): number {
    let top = -Infinity;
    for (const d of damsHere) {
      if (d.dam.crest_m > z && offWall(d, x, y) <= d.half_m) top = Math.max(top, d.dam.crest_m);
      // The lake is told by the kernel's cells, which reach a little past the wall: it stops there.
      else if (d.lake && fromWall(d, x, y) > 0) top = Math.max(top, lakeAt(d.lake, x, y, z) || -Infinity);
    }
    return top;
  }
  const drowned = (x: number, y: number) => {
    const kept = damsHere.filter((d) => d.id !== "draft");
    if (!kept.length) return false;
    const bare = near && Math.max(Math.abs(x), Math.abs(y)) <= near.half_m ? patchPoint(near, x, y).z : Number.NaN;
    return kept.some((d) => offWall(d, x, y) < d.half_m + 12 || (d.lake && Number.isFinite(lakeAt(d.lake, x, y, bare - 1))));
  };
  /** The lakes drawn, as one text each: laid again when one changes. */
  let lakesDrawn = new Map<string, Dam>();
  function layLakes() {
    if (!gpu || !built || !near || !world) return;
    const now = new Map(damsHere.map((d) => [d.id, d]));
    const optics = (subject && liquidOf(undefined, subject.address)) || undefined;
    const bed = (x: number, y: number) => (near && Math.max(Math.abs(x), Math.abs(y)) <= near.half_m ? patchPoint(near, x, y).z : far ? patchPoint(far, x, y).z : Number.NaN);
    const none = { positions: new Float32Array(), albedo: new Float32Array(), chart: new Float32Array(), kernel_z: new Float32Array(), indices: new Uint32Array(), layer: 2 };
    const out = [];
    for (const id of lakesDrawn.keys()) if (!now.get(id)?.lake) (out.push({ key: `lake-${id}`, ...none }, { key: `flood-${id}`, ...none }), lakesDrawn.delete(id));
    for (const [id, d] of now) {
      if (!d.lake || lakesDrawn.get(id) === d.dam) continue;
      const m = lakeMesh(`lake-${id}`, d.lake, world.radius_m, bed, d.line, d.side, optics);
      out.push(m ?? { key: `lake-${id}`, ...none });
      out.push((d.flood && floodMesh(`flood-${id}`, d.flood, world.radius_m, world.gravity_m_s2 ?? 9.8, bed, optics)) || { key: `flood-${id}`, ...none });
      lakesDrawn.set(id, d.dam);
    }
    if (out.length) (gpu.swapMeshes(out), groundStage?.invalidate());
  }
  /** The kept dams the baked ground was built for: a new one's bed is cleared of woods and loose rock by building it again. */
  let bedsBuilt = "";
  const bedsKey = $derived(damsHere.filter((d) => d.id !== "draft").map((d) => `${d.id}:${d.dam.crest_m}:${d.dam.lake?.level_m}`).join());
  $effect(() => {
    void damsHere;
    untrack(() => {
      if (built && bedsKey !== bedsBuilt) ((built = false), buildMeshes());
      layLakes();
      standsKey = "";
      groundStage?.invalidate();
    });
  });

  /** What the change in hand would move. */
  const draftSays = $derived.by(() => {
    if (tool === "dam") return damDraftSays;
    if (hollowDraft && "why" in hollowDraft) return hollowDraft.why;
    if (hollowDraft) {
      const h = hollowsDrawn[hollowsDrawn.length - 1];
      if (!h || h.id !== "in hand") return "";
      // The cave it widens or comes down into is no rock to dig; what else it may cross is not taken off.
      const was = hollowDraft.was;
      const before = !was ? 0 : hollowVolume({ ...h, half_m: Math.min(h.half_m, was.half_m), high_m: Math.min(h.high_m, was.high_m) }, () => h.points[0]!.floor_m + was.high_m);
      const m3 = Math.max(0, hollowVolume(h, (x, y) => groundAt(x, y).z) - before);
      const roof = Math.min(...h.points.map((q) => groundAt(q.x, q.y).z - q.floor_m)) - h.high_m;
      const thin = !h.open && h.points.length === 1 && roof < Math.max(0.3, 0.1 * h.high_m) ? " Its roof would be too thin to stand, so it is open to the sky." : "";
      return `This ${was ? rockSays(m3, 0) : rockSays(m3, 0).replace("digs out", "digs out up to")}. ${hollowDraft.says}${thin}`;
    }
    if (!draftShape || !world || !site) return "";
    const R = world.radius_m;
    const under = new GroundWorks(works.map((w) => w.shape), R);
    const m = rockMoved(draftShape, R, (d) => {
      const [x, y] = siteLocal(d);
      const z = bareHeight(x, y);
      return Number.isFinite(z) ? under.over(d, z) : undefined;
    });
    return `This ${rockSays(m.dug_m3, m.filled_m3)}.`;
  });
  function placeOf(x: number, y: number) {
    const d = localToDir(siteFrame(site!.lat, site!.lon), x, y, world!.radius_m);
    return { d, lat: (Math.asin(Math.max(-1, Math.min(1, d[2]))) * 180) / Math.PI, lon: (Math.atan2(d[1], d[0]) * 180) / Math.PI };
  }
  /** Where a press on the picture meets the ground, in the site's frame; null on the sky. */
  function groundUnderPress(px: number, py: number): [number, number] | null {
    if (!near || !world || !(w > 0 && h > 0)) return null;
    const tan = Math.tan(LAND_FOV / 2);
    const [right, up] = [((2 * px) / w - 1) * tan * (w / h), (1 - (2 * py) / h) * tan];
    const [cy, sy, cp, sp] = [Math.cos(walk.yaw), Math.sin(walk.yaw), Math.cos(walk.pitch), Math.sin(walk.pitch)];
    const ray = [cp * cy + right * sy - up * sp * cy, cp * sy - right * cy - up * sp * sy, sp + up * cp] as const;
    const e = eyeNow;
    if (below > 1) {
      // In a cave a press meets its floor, or stops at its wall.
      let met: [number, number] = [walk.x, walk.y];
      for (let t = 0.5; t < 200; t += 0.5) {
        const [x, y, z] = [e[0] + ray[0] * t, e[1] + ray[1] * t, e[2] + ray[2] * t + curveDrop(Math.hypot(e[0] + ray[0] * t, e[1] + ray[1] * t), world.radius_m)];
        const top = groundAt(x, y).z;
        const floor = standAt(solids, x, y, feet, top, Infinity);
        if (floor >= top || z < floor) break;
        met = [x, y];
      }
      return met;
    }
    const low = hover !== null && hover < eyeM;
    const over = (t: number) => {
      const [x, y] = [e[0] + ray[0] * t, e[1] + ray[1] * t];
      return e[2] + ray[2] * t - ((low ? Math.max(groundAt(x, y).z, clip?.rockTop(x, y, 1) || -Infinity) : groundAt(x, y).z) - curveDrop(Math.hypot(x, y), world!.radius_m));
    };
    // A dam's wall stands up out of the ground and is thin: the ray is met with it on its own.
    const wall = damsHere.flatMap((d) =>
      d.line.slice(1).flatMap((b, i) => {
        const a = d.line[i]!;
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const cross = ray[0] * dy - ray[1] * dx;
        const t = ((a[0] - e[0]) * dy - (a[1] - e[1]) * dx) / cross;
        const along = ((a[0] - e[0]) * ray[1] - (a[1] - e[1]) * ray[0]) / cross;
        const z = e[2] + ray[2] * t;
        return t > 0 && along >= 0 && along <= 1 && z < d.dam.crest_m && over(t) < 0 ? [t] : [];
      }),
    );
    const met = Math.min(...wall);
    let from = 0;
    // From close to the ground the steps are as small as the eye is low, and a stone is met as well.
    const first = low ? hover! / 2 : 0.5;
    for (let t = first; Math.hypot(e[0] + ray[0] * t, e[1] + ray[1] * t) < WALK_HALF; t = t * 1.03 + 0.4 * first) {
      if (t >= met) return [e[0] + ray[0] * met, e[1] + ray[1] * met];
      if (over(t) > 0) {
        from = t;
        if (t > 4 * WALK_HALF) return null;
        continue;
      }
      let to = t;
      for (let i = 0; i < 24; i++) over((from + to) / 2) > 0 ? (from = (from + to) / 2) : (to = (from + to) / 2);
      return [e[0] + ray[0] * to, e[1] + ray[1] * to];
    }
    return null;
  }
  /** Where a spot of ground is in the picture, px; null behind the eye. */
  function inPicture(x: number, y: number): [number, number] | null {
    if (!world || !near || !(w > 0 && h > 0)) return null;
    const v = [x - eyeNow[0], y - eyeNow[1], (below > 1 ? feet : groundAt(x, y).z) - curveDrop(Math.hypot(x, y), world.radius_m) - eyeNow[2]] as const;
    const [cy, sy, cp, sp] = [Math.cos(walk.yaw), Math.sin(walk.yaw), Math.cos(walk.pitch), Math.sin(walk.pitch)];
    const ahead = v[0] * cp * cy + v[1] * cp * sy + v[2] * sp;
    if (ahead < 0.1) return null;
    const tan = Math.tan(LAND_FOV / 2) * ahead;
    return [((v[0] * sy - v[1] * cy) / (tan * (w / h)) + 1) * (w / 2), (1 - (-v[0] * sp * cy - v[1] * sp * sy + v[2] * cp) / tan) * (h / 2)];
  }
  /** Heights here are over a sea's level, where the world has one; else over its zero height. */
  const hasSea = $derived(seaHere || !!(far && subject && liquidOf(undefined, subject.address)));
  /** The spot pressed, whose label is open. */
  let spot = $state.raw<{ x: number; y: number } | null>(null);
  const spotNow = $derived.by(() => {
    if (!spot || !world || !site || phase !== "down") return null;
    void drawnWorks;
    const { d } = placeOf(spot.x, spot.y);
    const dug = caveAt(caveLines.slice(naturalCaves.length), spot.x, spot.y, 0);
    const its = dug ? works.findIndex((k) => k.groundwork === dug.cave.id) : -1;
    if (dug && its >= 0) return hollowSays(works[its]!, its, groundAt(spot.x, spot.y).z - dug.floor_m);
    const was_m = bareHeight(spot.x, spot.y);
    if (!Number.isFinite(was_m)) return spotSays([], [], { now_m: groundAt(spot.x, spot.y).z, was_m: 0, sea: hasSea });
    const laid = new GroundWorks(works.map((k) => k.shape), world.radius_m);
    const now_m = laid.over(d, was_m);
    const lakes = damsHere.flatMap((k) => (k.lake && fromWall(k, spot!.x, spot!.y) > k.half_m ? [{ work: works.findIndex((g) => g.id === k.id), level_m: lakeAt(k.lake, spot!.x, spot!.y, now_m) || -Infinity }] : []));
    const lake = lakes.sort((p, q) => q.level_m - p.level_m).find((l) => l.work >= 0 && l.level_m > now_m);
    return spotSays(works, laid.at(d, was_m), { now_m, was_m, sea: hasSea, ...(lake ? { lake } : {}) });
  });
  /** Players have a cave where the game master stands in one: a natural one, or a hollow they are told of. */
  function caveForPlayers(): boolean {
    if (caveAt(caveLines.slice(0, caveLines.length - hollowsKept.length), walk.x, walk.y, 0)) return true;
    const told = new Set(worksForPlayers.filter((k) => k.shape.under).map((k) => JSON.stringify(k.shape)));
    return hollowsKept.some((h, i) => !!caveAt([caveLines[caveLines.length - hollowsKept.length + i]!], walk.x, walk.y, 0) && told.has(JSON.stringify(works.find((k) => k.groundwork === h.id)?.shape)));
  }
  /** The cave or dug hollow under the spot pressed, which the game master may go down into. */
  const spotCave = $derived(spot && mayShape ? caveAt(caveLines, spot.x, spot.y, 0) : null);
  /** Where the game master stood when they went into a hollow: they come back up there. */
  let wentIn: { x: number; y: number; yaw: number; pitch: number; drone: boolean; hover: number | null } | null = null;
  function goInside(to: { x: number; y: number; floor_m: number }) {
    wentIn = { ...walk, drone, hover };
    [drone, hover, spot] = [false, null, null];
    walk = { ...walk, x: to.x, y: to.y, pitch: 0 };
    feet = to.floor_m;
    groundStage?.invalidate();
  }
  function comeOut() {
    if (wentIn) {
      const { drone: d, hover: up, ...stood } = wentIn;
      [walk, drone, hover, wentIn] = [stood, d, up, null];
    }
    feet = groundAt(walk.x, walk.y).z;
    groundStage?.invalidate();
  }
  const spotWork = $derived(mayShape && spotNow?.work !== undefined ? (works[spotNow.work] ?? null) : null);
  const spotAt = $derived(spot && spotNow ? inPicture(spot.x, spot.y) : null);
  // A press on the sky (Y5e, Y5j): the one press rule (renderer sky-press.ts) over the stars and the system's worlds as
  // drawn here, and the one sky card, as in the system's True. The card reads what is already known: a press keeps nothing.
  let skyHit = $state.raw<{ kind: "star"; i: number } | { kind: "body"; id: string } | null>(null);
  $effect(() => {
    void [keptSky?.observer, site?.lat, site?.lon, look, phase];
    untrack(() => (skyHit = null));
  });
  const skyProject = $derived.by(() => (w > 0 && h > 0 ? lookProjection({ forward: [Math.cos(walk.pitch) * Math.cos(walk.yaw), Math.cos(walk.pitch) * Math.sin(walk.yaw), Math.sin(walk.pitch)], up: [0, 0, 1], fovY: LAND_FOV, width: w, height: h }) : null));
  function pressOnSky(x: number, y: number) {
    if (watching || look !== "true" || !skyProject) return;
    // A world wide enough to press on its face comes first, then the brightest light in reach.
    const px = h / 2 / Math.tan(LAND_FOV / 2);
    const on = others.worlds.find((b) => {
      const p = b.dir[2] > -b.half ? skyProject!(b.dir) : null;
      return p && Math.hypot(p.x - x, p.y - y) <= Math.max(SKY_PRESS_REACH_PX, b.half * px) && (b.half * px > 2 || b.light[1] > 0);
    });
    if (on) return void (skyHit = { kind: "body", id: on.id });
    const hit = starsAlone ? pressSky(starsAlone.dirs, starsAlone.light, skyProject, x, y) : null;
    skyHit = hit ? { kind: "star", i: hit.i } : null;
  }
  const skyHitBody = $derived.by(() => (skyHit?.kind === "body" ? others.worlds.find((b) => b.id === (skyHit as { id: string }).id) : undefined));
  /** Where what was pressed is drawn now: the card and its ring follow it as the head turns; none off screen. */
  const skyHitAt = $derived.by(() => {
    if (!skyHit || !skyProject) return null;
    const d = skyHit.kind === "body" ? skyHitBody?.dir : starsAlone && skyHit.i * 3 < starsAlone.dirs.length ? starsAlone.dirs.subarray(skyHit.i * 3, skyHit.i * 3 + 3) : undefined;
    const p = d && skyProject([d[0]!, d[1]!, d[2]!]);
    return p && p.x > -20 && p.x < w + 20 && p.y > -20 && p.y < h + 20 ? p : null;
  });
  /** The system's worlds up in the sky, each by its name (the HUD's Names), where no ground hides it. */
  const skyNames = $derived.by(() => {
    if (watching || look !== "true" || phase !== "down" || below > 1 || !skyProject || !el("names")) return [];
    const faint = starsAlone ? faintestOf(starsAlone.light) : 0;
    const px = h / 2 / Math.tan(LAND_FOV / 2);
    // The widest then the brightest first: a name that would lie over one already told is left out (a giant's moons).
    const told: { x: number; y: number; wide: number }[] = [];
    const clear = (x: number, y: number, wide: number) => !told.some((t) => Math.abs(t.y - y) < 16 && x < t.x + t.wide && t.x < x + wide) && !!told.push({ x, y, wide });
    const order = [...others.worlds].sort((p, q) => Math.max(q.half * px, 1) - Math.max(p.half * px, 1) || q.light[1] - p.light[1]);
    return order.flatMap((b) => {
      // Lost in the light: one dimmer than the faintest star drawn.
      if (b.dir[2] < 0 || (b.light[1] < faint && b.half * px < 2)) return [];
      const p = skyProject!(b.dir);
      return p && p.x > 0 && p.x < w && p.y > 0 && p.y < h && !groundUnderPress(p.x, p.y) && clear(p.x + b.half * px, p.y, 12 + 8 * b.name.length) ? [{ id: b.id, name: b.name, x: p.x + b.half * px, y: p.y }] : [];
    });
  });
  function faintestOf(light: Float32Array): number {
    let f = Infinity;
    for (let i = 1; i < light.length; i += 3) if (light[i]! > 0) f = Math.min(f, light[i]!);
    return Number.isFinite(f) ? f : 0;
  }
  // A press that does not turn the head is a press on the ground.
  let pressed: { x: number; y: number; at: number } | null = null;
  function groundDown(e: PointerEvent) {
    focusGround(e);
    pressed = e.isPrimary && e.button === 0 && !(e.target as HTMLElement).closest(GROUND_IGNORE) ? { x: e.clientX, y: e.clientY, at: e.timeStamp } : null;
  }
  function groundUp(e: PointerEvent) {
    const p = pressed;
    pressed = null;
    if (!p || phase !== "down" || mapOpen || mapPage || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 5 || e.timeStamp - p.at > 600) return;
    const box = groundEl!.getBoundingClientRect();
    const g = groundUnderPress(e.clientX - box.left, e.clientY - box.top);
    worksRefused = "";
    skyHit = null;
    if (!g) return void ((spot = null), pressOnSky(e.clientX - box.left, e.clientY - box.top));
    if (!toolsOut) return void (spot = { x: g[0], y: g[1] });
    const { d, lat, lon } = placeOf(...g);
    const bare = bareHeight(...g);
    const z = Number.isFinite(bare) ? new GroundWorks(works.map((k) => k.shape), world!.radius_m).over(d, bare) : groundAt(...g).z;
    toolPoints = [...(toolLine ? toolPoints : []), { x: g[0], y: g[1], lat, lon, z }];
    // A cave is offered half as wide again as it is, so a press shows at once what widening does.
    const wider = tool === "widen" ? caveAt(caveLines, g[0], g[1], 60) : null;
    const s = hollowSizes.widen;
    if (wider && s.wide_m <= 2 * wider.half_m) Object.assign(s, { wide_m: Math.round(3 * wider.half_m), high_m: Math.max(s.high_m, Math.round(1.25 * wider.high_m)) });
  }
  function openTools() {
    toolsOut = !toolsOut;
    toolPoints = [];
    toolFor = null;
    spot = null;
    worksRefused = "";
  }
  async function writeWork(was: Groundwork | null, now: GroundworkDraft | null, joined = false): Promise<boolean> {
    if (!ctx || worksBusy) return false;
    worksBusy = true;
    worksRefused = "";
    const r = await commitGroundwork(ctx.session, ctx.workspace, was, now, worksAt(), joined).finally(() => (worksBusy = false));
    if (r.status !== "applied") worksRefused = r.status === "refused" ? r.reason : r.status === "error" ? r.message : "It waits for the game master's screen.";
    else {
      // On screen at once as the record now has it; the record's own list follows.
      worksGen++;
      const at = was ? ownWorks.findIndex((k) => k.groundwork === was.groundwork) : ownWorks.length;
      const kept: Groundwork[] = now?.shape ? [{ ...now, shape: now.shape, groundwork: was?.groundwork ?? `${now.world}/groundwork:${now.id}`, artificial: true }] : [];
      ownWorks = [...ownWorks.slice(0, at), ...kept, ...ownWorks.slice(at + 1)];
      void readWorks();
    }
    return r.status === "applied";
  }
  async function keepWork() {
    if (!draftShape || !subject) return;
    const name = toolName.trim();
    if (await writeWork(null, { world: subject.address, id: nextGroundworkId(works), shape: draftShape, ...((toolFor ?? guessFor) ? { made_for: toolFor ?? guessFor } : {}), ...(name ? { name } : {}), ...(tool === "dam" ? { kind: "dam" } : {}), ...(isHollowTool(tool) ? { kind: HOLLOW_TOOLS.find((t) => t.id === tool)!.kind } : {}) })) ((toolPoints = []), (toolName = ""), (toolFor = null));
  }
  /** The same change to every part of the work pressed on: a pit's benches go, or are passed off, as one. */
  async function toAllOfIt(change: (k: Groundwork) => GroundworkDraft | null) {
    const k = spotWork;
    const parts = k ? works.filter((o) => oneWork(o, k)) : [];
    for (const [i, part] of parts.entries()) if (!(await writeWork(part, change(part), i > 0))) return;
  }
  const passOff = (natural: string | null) =>
    toAllOfIt((k) => ({ world: k.world, id: k.id, shape: k.shape, ...(k.name ? { name: k.name } : {}), ...(k.made_by ? { made_by: k.made_by } : {}), ...(k.kind ? { kind: k.kind } : {}), ...(k.reason ? { reason: k.reason } : {}), ...(natural === null ? {} : { natural }) }));

  /** A placed light on the ground in the site's frame, metres; null off the walk's patch (beyond 25 km). */
  function placedLamp(l: PlacedLight): LampLight | null {
    if (!onGround(l) || !site || !world) return null;
    const la = (l.at.lat_deg * Math.PI) / 180;
    const lo = (l.at.lon_deg * Math.PI) / 180;
    const d: [number, number, number] = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    const f = siteFrame(site.lat, site.lon);
    if (d[0] * f.up[0] + d[1] * f.up[1] + d[2] * f.up[2] < Math.cos(25e3 / world.radius_m)) return null;
    const [x, y] = siteLocal(d);
    return lampOf(l.light, l, [x, y, groundAt(x, y).z + (l.at.up_m ?? 0)], aimOf(l.aim, l.beam_deg), l.on, l.spread_m);
  }
  /** Set a lamp down where the walker stands (a deed in the record): the hand lamp's light, shining all round. */
  async function setLampDown() {
    const s = ctx?.session;
    const n = lightParts["hand-lamp"];
    if (!s?.setLight || !n || !site || !world || !subject) return;
    const f = siteFrame(site.lat, site.lon);
    const d = localToDir(f, walk.x, walk.y, world.radius_m);
    const lat = (Math.asin(Math.max(-1, Math.min(1, d[2]))) * 180) / Math.PI;
    const lon = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
    const r = await s.setLight({ parent: subject.address, id: nextLightId(placed, subject.address), kind: "lamp", name: "lamp set down", flux_lm: n.flux_lm, beam_deg: 180, at: { lat_deg: lat, lon_deg: lon, up_m: 0.5 }, audience: "everyone", at_s: ctx?.workspace.clock ? Math.round(clockAt(ctx.workspace.clock, performance.now())) : 0 });
    if (r.ok) readPlaced();
  }
  /**
   * The star's lux at the top of the air over the drawing's unit there (the drawn star colour's luminance), so a lamp's
   * lumens come out as bright against this sky as they really are; 0 for an unknown star or orbit (no lamp drawn).
   */
  function luxPerUnit(): number {
    if (!world?.host_lsun || !world.orbit_m) return 0;
    // The starlight at the top of the air through the renderer's one copy of the light door's sum (hot-glow.ts).
    const flux = daylightFlux({ t_k: world.star_k, r_m: world.sun_radius, d_m: 1 });
    const c = linear(thermalColour(world.star_k, world.star_left));
    return starLuxAtTop(flux, world.star_k) / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] || 1);
  }
  /** The lamps on what is built here come on when the sun is near the horizon, as the lander's may. */
  let builtLit = false;
  /** So dull a day that the picture is exposed this many times longer: the lamps come on. */
  const GLOOM = 2.5;
  /** How much a look at the cloud counts to the camera's meter beside a look at the land, from under it. */
  const DECK_METER = 0.15;
  /** The flame as the camera's meter sees it: its light and its share of the picture. */
  function flameLook(eye: readonly number[], fwd: readonly number[], aspect: number): { L: number; share: number } | null {
    const base = (phase === "flying" || rising) && tel && tel.thrust > 0 ? gpu?.landerBase() : null;
    if (!base) return null;
    const v = base.at.map((x, k) => x - eye[k]!);
    const d = Math.hypot(...v);
    const z = (v[0]! * fwd[0]! + v[1]! * fwd[1]! + v[2]! * fwd[2]!) / Math.hypot(...fwd);
    // Within the picture's corners, near enough.
    if (!(d > 1 && z > d * 0.7)) return null;
    const f = craftGlow().flame;
    const tall = 2 * Math.tan(Math.PI / 6);
    const area = 2 * FLAME_SIZE.r * FLAME_SIZE.length * base.r_m ** 2;
    return { L: FLAME_SIZE.share * (0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]), share: Math.min(1, area / (z * z) / (tall * tall * aspect)) };
  }
  /**
   * The entry's fire as the camera's meter sees it: the glowing air, and the hot belly where it is turned to the eye.
   * From the window it is all there is; from outside, each by its share of the picture.
   */
  function fireLooks(aspect: number): { L: number; share: number }[] {
    if (phase !== "flying" || !craft || !filmLens || !tel || !(tel.heat_w_cm2 > 0)) return [];
    // The film camera's own place: far downrange the meter's level frame is turned from the site's, where the craft is.
    const { eye, fwd } = filmLens;
    const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    const g = craftGlow();
    const air = SHEATH_SEEN * lum(g.sheath);
    if (shotOn.camera === "window") return [{ L: air, share: 1 }];
    const top = craft.up;
    const v = craft.at.map((x, k) => x + (top[k]! * landerH) / 2 - eye[k]!);
    const d = Math.hypot(...v);
    const z = (v[0]! * fwd[0]! + v[1]! * fwd[1]! + v[2]! * fwd[2]!) / Math.hypot(...fwd);
    if (!(d > 1 && z > d * 0.7)) return [];
    const tall = 2 * Math.tan((filmLens.fov_deg * Math.PI) / 360);
    // Its belly's half-length and half-width; a stock craft is about as wide as its base.
    const hull = landerShip?.belly?.hull;
    const [a, b] = hull ? [(hull[1][0] - hull[0][0]) / 2, (hull[1][1] - hull[0][1]) / 2] : [0.35 * landerH, 0.35 * landerH];
    const part = (m2: number) => Math.min(1, m2 / (z * z) / (tall * tall * aspect));
    // How squarely the belly faces the eye.
    const faced = Math.max(0, (v[0]! * top[0] + v[1]! * top[1] + v[2]! * top[2]) / d);
    return [{ L: air, share: part(2.6 * a * 3 * b) }, { L: lum(g.face) * (landerShip?.belly ? bellyMean(g.face_k) : 1), share: part(4 * a * b * faced) }].filter((x) => x.L > 0 && x.share > 0);
  }
  /** The lamps' clock, s, for the ones that flash; null where motion is reduced: they burn steadily. */
  let lampClock: number | null = null;
  /** A lamp at this moment of its beat. */
  const beating = (lamp: LampLight, l: { flash_s?: number; lit?: number }): LampLight => (l.flash_s ? { ...lamp, lit_lm: lamp.flux_lm, flux_lm: lamp.flux_lm * Math.max(1e-4, flashAt(l.flash_s, lampClock, l.lit)) } : lamp);
  /** The scene's lamps this frame, in the site's frame. */
  function lampsNow(eye: [number, number, number], fwd: [number, number, number], landerLit: boolean): LampLight[] {
    const out: LampLight[] = [];
    const hand = lightParts["hand-lamp"];
    if (carry && hand && !drone) out.push(carriedLamp(hand, eye, fwd, true));
    out.push(...caveLampsNow(eye));
    const flood = lightParts["floodlight"];
    const beacon = lightParts["beacon"];
    if (landerLit && gpu && flood) {
      // Side lamps look out from the lander's axis and down; a lamp on the axis (the bow or the cabin top) is its beacon.
      for (const [i, p] of gpu.landerLamps().entries()) {
        const ox = p[0] - landerAt[0];
        const oy = p[1] - landerAt[1];
        const h = Math.hypot(ox, oy);
        // Its own lamps carry their own numbers: a belly lander's are all its own, a tail lander's come after the stock five.
        const l = landerShip?.belly ? landerShip.belly.lamps[i] : landerShip ? landerShip.lamps?.[i - 5] : undefined;
        if (l && l.beam_deg >= 180) {
          out.push(beating(lampOf(`lander/lamp-${i}`, l, p), l));
          continue;
        }
        if (!l && h < 0.05 * Math.max(1, landerH)) {
          if (beacon) out.push(lampOf(`lander/beacon-${i}`, beacon, p));
          continue;
        }
        const down = Math.sin((40 * Math.PI) / 180);
        const across = Math.cos((40 * Math.PI) / 180);
        out.push(lampOf(`lander/flood-${i}`, l ?? flood, p, [(ox / h) * across, (oy / h) * across, -down]));
      }
    }
    // The engines' flame lights what it comes down to, as any lamp does.
    const flame = (phase === "flying" || rising) && craft && tel && tel.thrust > 0 ? craftGlow().flame : null;
    const base = flame ? gpu?.landerBase() : null;
    if (flame && base && craft) {
      const below = (FLAME_SIZE.length / 3) * base.r_m;
      const at: [number, number, number] = [base.at[0] - craft.up[0] * below, base.at[1] - craft.up[1] * below, base.at[2] - craft.up[2] * below];
      out.push(lampOf("lander/flame", { flux_lm: flameLumens(flame, luxPerUnit(), base.r_m), beam_deg: 180, colour_k: FLAMES[exhaust].lamp_k }, [at[0], at[1], Math.max(at[2], groundAt(at[0], at[1]).z + base.r_m)]));
    }
    out.push(...takeoff.lamps());
    if (builtLit && takeoff.scene)
      for (const [i, l] of (takeoff.scene.things.find((q) => q.id === "pad")?.model.lamps ?? []).entries()) out.push(beating(lampOf(`pad/lamp-${i}`, l, takeoff.lampAt(l.at), l.aim ? takeoff.lampWay(l.aim) : undefined), l));
    if (builtLit)
      for (const { thing: t, stand } of stands)
        if (!t.wrecked) for (const [i, l] of t.model.lamps.entries()) out.push(beating(lampOf(`${t.id}/lamp-${i}`, l, lampPoint(t, stand, l), builtWay(stand, l.aim)), l));
    for (const l of placed) {
      const lamp = placedLamp(l);
      if (lamp) out.push(lamp);
    }
    return out;
  }
  $effect(() => {
    if (!groundEl || !tubeEl || (!shares && (!canvas || !line))) return;
    const seat = shares ? onePicture!.sit(tubeEl, { level: "ground", frame: () => null, arrive: () => undefined }) : null;
    const drawnOn = seat ? tubeEl.querySelector<HTMLCanvasElement>("[data-level-picture] canvas.gpu") : null;
    const s = createStage({
      host: groundEl,
      ...(seat ? { shared: seat } : { canvas: canvas!, canvas2d: line! }),
      layer: SURFACE_DEVICE,
      backend: untrack(() => String(params.tier ?? "auto")) === "canvas" ? "canvas2d" : "auto",
      // One pixel a point while it moves (every pixel is ground and air marched), the screen's own at rest or at Full.
      pixelRatio: "rest",
      // Quality in True (VP4 part 2b, VP5): placed by the device's measured speed on the land-true recipe, stepped
      // down on slow frames, and sharpened while the view holds still (jittered frames averaged in the finish).
      quality: { recipe: LAND_TRUE, source: "render.land" },
      // While the clock runs a sea never comes to rest, so nothing else would smooth a tower's struts or draw them at the
      // screen's own sharpness: the card's own time lets Auto sharpen while it moves, and every frame's edges are smoothed.
      timing: true,
      keeping: () => bakingNow,
      // The sky's own reads, several asks each, one after another: until they are all in, a hazy world is drawn without its
      // haze, and between two of them nothing else is waiting (Titan stood green under a picture said to be at rest).
      busy: () => look === "true" && skyComing,
      smooths: () => true,
      sharpens: () => look === "true",
      animate: moving,
      drawLayer: drawGround,
      paintPlain: paintGround,
      camera: landCamera(),
      onstatus: (st) => {
        const u = st.backend === "canvas2d" ? "canvas" : st.backend === "webgpu" || st.backend === "webgl2" ? "gpu" : "";
        if (u !== using) using = u;
        if (st.reason !== reason) reason = st.reason;
        if (st.quality && st.quality.tier !== "still") movingTier = st.quality.tier;
        const q = look === "true" ? st.quality : null;
        const said = q ? `${q.tier}|${q.level}|${q.rest}|${q.rest_frames}` : "";
        if (said !== quality) quality = said;
        if (drawnOn) said ? (drawnOn.dataset.quality = said) : delete drawnOn.dataset.quality;
        if ((q?.lowered ?? null) !== lowered) lowered = q?.lowered ?? null;
        const how = q ? [q.note, ...q.badge.detail].join(" ") : "";
        if (how !== drawnHow) drawnHow = how;
      },
    });
    groundStage = s;
    untrack(() => onport)?.(s.port);
    void s.setLayer(surfaceLayer).then((g) => {
      if (groundStage === s) gpu = g;
    });
    return () => {
      untrack(() => onport)?.(null);
      s.dispose();
      if (drawnOn) delete drawnOn.dataset.quality;
      groundStage = null;
      gpu = null;
      built = false;
      landerSet = "";
    };
  });
  // Flying down or standing on the ground, every frame counts: pictures built ahead for other screens wait until the
  // eye is back at the map or Land is left (ui-contract settle.ts `holdBackground`; 6 Dec 2026, stalls of up to 2.3 s
  // behind Land on Mars while the world-picture warm-up ran).
  $effect(() => {
    if (phase === "flying" || phase === "down") return holdBackground();
  });

  /** The quality controller's place for True (tier|level|rest|frames), on the canvas for tests and measuring. */
  let quality = $state("");
  /** What Auto has stopped drawing here to keep the picture moving, in the controller's words; null when nothing. */
  let lowered = $state<string | null>(null);
  /** Why it is drawn at this quality, and what was reduced, for the note. */
  let drawnHow = $state("");
  /** The tier that draws a few trees at most, and none on a phone (ground-clipmap.ts `groundMarch`). */
  const plantsFew = $derived(planted && quality.startsWith("gpu-basic"));
  /**
   * The meshes and the baked ground (GU2). True and Wireframe draw the baked ground round the eye over the far
   * ground, with the sea as its own surface over it; the 3D diagram draws the kernel's ground alone (near and far),
   * contoured. The clipmap's size is the drawing tier's, so a new tier builds it again.
   */
  let builtThings: BuiltThing[] | null = null;
  /** How far the works here may go below the lowest natural ground, in steps of the tools' deepest dig, so the ground is built again only for a dig beyond them all. */
  const DEEP_STEP = 200;
  const worksDeep = $derived.by(() => {
    if (!near) return 0;
    const lowest = near.height_m.reduce((a, b) => Math.min(a, b), Infinity);
    const taken = drawnWorks.reduce((a, w) => a + ("by_m" in w.change ? Math.max(0, -w.change.by_m) : 0), 0);
    return Math.ceil((taken + Math.max(0, lowest - Math.min(lowest, ...drawnWorks.flatMap((w) => ("to_m" in w.change ? w.change.to_m : [])), ...hollowsDrawn.flatMap((h) => h.points.map((q) => q.floor_m))))) / DEEP_STEP);
  });
  let builtDeep = 0;
  /** The lowest ground (or sea) round the site, m: the datum, or below it. */
  const lowGround = $derived(far ? far.height_m.reduce((a, b) => Math.min(a, b), 0) : 0);
  /**
   * The ground past the far ground's edge: the world's own map, out to the horizon, laid a little under the far ground
   * where the two overlap. Under the film's first shots that is the horizon round the whole track; for an eye standing
   * high over the lowest ground round it (a peak, or the shore of an empty sea) it is how far that low ground runs.
   */
  function wideGround(R: number) {
    let half = 0;
    if (fliesDown()) {
      const p = track[0]!;
      half = Math.hypot(p.x, p.y) + 0.8 * horizonDistance(Math.max(0, Math.hypot(p.x, p.y, p.z + R) - R), R);
    } else {
      half = 1.1 * horizonDistance(Math.max(0, near!.height_m[Math.floor((near!.height_m.length - 1) / 2)]! + eyeM - lowGround), R);
    }
    if (takeoff.reach) half = Math.max(half, takeoff.reach.far_m + horizonDistance(takeoff.reach.up_m, R));
    half = Math.min(0.6 * R, half);
    if (!(half > FAR_HALF * 1.2) || !tiles?.length) return (wideKept = null), [];
    const key = `${gen}|${landRun}|${grows}|${Math.round(half)}`;
    if (wideKept?.key !== key) void readWide(key, half);
    return wideMeshes(wideKept?.patch ?? readPatch(tiles, site!.lat, site!.lon, R, half, WIDE_N, seaZ(), world!.figure ? smallBodyShape(world!.figure, subject!.address).mean : undefined), R);
  }
  function wideMeshes(wide: Patch, R: number) {
    // The diagram looks draw every cell's edge, so there its cells are four times as wide, or they run together into a band.
    const laid = (key: string, n: number, looks: ("true" | "3d" | "wireframe")[]) => ({ looks, ...groundMesh(key, n, wide.half_m, FAR_HALF, R, (x, y) => {
      const g = patchPoint(wide, x, y);
      return Math.max(Math.abs(x), Math.abs(y)) < FAR_HALF + wide.step_m ? { ...g, z: g.z - 300 } : g;
    }) });
    return [{ ...laid("wide", wide.n, ["true", "3d"]), sheet: wide.step_m }, laid("wide-lines", 49, ["wireframe"])];
  }
  /**
   * That ground read finer, behind the picture and put in the place of the world's map. The map has a
   * sample every 40 km on Earth: from 90 km up its coasts ran in long straight edges, and the Bahamas were one flat green
   * triangle (the takeoff film, RTX 4070, 31 Dec 2026).
   */
  async function readWide(key: string, half: number) {
    wideKept = { key, patch: null };
    const level = tiles![0]!.key.level + levelFor(tiles![0]!.spacing_m, (2 * half) / (WIDE_FINE_N - 1));
    if (level === tiles![0]!.key.level || patchKeys(site!.lat, site!.lon, half, level, world!.radius_m, tiles![0]!.samples).length > WIDE_TILES) return;
    // Another landing, or the ground left meanwhile (`near`): the map stays.
    const wanted = () => wideKept?.key === key && !!near && !!gpu && !!world;
    // Not at once: the flight's own ground comes first, and a flight skipped to the ground asks for none of this.
    await new Promise((r) => setTimeout(r, WIDE_AFTER_MS));
    if (!wanted()) return;
    const got = await readGround(level, half, () => WIDE_FINE_N);
    if (typeof got === "string" || got.missing) return;
    // Its points and its mesh are two pieces of work: the page draws and hears a press between them.
    await new Promise((r) => setTimeout(r));
    if (!wanted() || !wideKept || !gpu || !world) return;
    wideKept.patch = got;
    gpu.swapMeshes(wideMeshes(got, world.radius_m));
  }
  /** The length of the rocket stood on a pad here, metres: its pad's ground is cleared by it. */
  const padRocket = $derived(takeoff.standing && shipsPack ? (takeoff.rocket(shipsPack.palette)?.flown.length_m ?? 0) : (armsHeld?.rocket.flown.length_m ?? 0));
  let builtPad = 0;
  /** How far round the craft that comes down here nothing grows, metres; with none, room for whoever stands here. A larger
   * one than the ground was built for builds it again, never a smaller: so not for a guess from its weight while its own
   * shape is still being read, or which trees stand near it depends on what was read first. */
  const landerClears = $derived(craftDue ? clearedTo(1, 1.8, false) : clearedTo(landerReach, landerH || 1.8, false));
  let builtLander = 0;
  /** The tier the ground was last laid for; null: with no tiles to bake from, when no tier changes it. */
  let builtTier: ClipmapTier | null = null;
  /** The ground out to the horizon as `readWide` read it, and what it was read for; no patch while it is read, or where it could not be. */
  let wideKept: { key: string; patch: Patch | null } | null = null;
  /** Its points a side, from the world's map and read finer, and the most tiles that may take. */
  const WIDE_N = 193;
  const WIDE_FINE_N = 385;
  const WIDE_TILES = 16;
  /** How long after the ground is laid the finer reading is asked for, ms. */
  const WIDE_AFTER_MS = 2000;
  /** Whether the ground was laid as wide as the flight down sees (`wideGround`). */
  let builtFlown = false;
  /** How many times the ground was laid since this landing began, for tests: each is a pause. */
  let groundLaid = $state(0);
  const fliesDown = () => phase === "flying" && track.length > 0;
  let builtReach: typeof takeoff.reach = null;
  /** The rivers round the site: their beds stay when there is no water left to run in them. */
  const riversHere = (): River[] => (dry ? groundChar!.rivers.map((r) => ({ ...r, state: "dry" })) : groundChar!.rivers);
  function buildMeshes() {
    if (!gpu || !near || !far) return;
    const tier = tierNow ?? clipmapTier("gpu-basic");
    if (built && (clipTiles.length ? tier : null) === builtTier && builtChar === groundChar && builtPending === charPending && builtThings === things && builtPad === padRocket && landerClears < builtLander + 0.5 && builtReach === takeoff.reach && builtDeep >= worksDeep && (builtFlown || !fliesDown())) return;
    builtFlown = fliesDown();
    groundLaid = untrack(() => groundLaid) + 1;
    // Not `clipTier`: before the baked ground's tiles arrive there is none, and the whole ground was laid again every frame.
    builtTier = clipTiles.length ? tier : null;
    builtDeep = Math.max(1, worksDeep);
    builtThings = things;
    builtPad = padRocket;
    builtLander = landerClears;
    builtReach = takeoff.reach;
    clearList.splice(0, clearList.length, ...things.flatMap(covers), ...(padRocket ? [{ x: 0, y: 0, r: 1.3 * padRocket }] : []));
    woodsList.splice(0, woodsList.length, ...things.flatMap(clearing), ...(padRocket ? [{ x: 0, y: 0, r: padCleared(padRocket), kept: true }] : []), { x: 0, y: 0, r: landerClears, low: landerClears });
    built = true;
    builtChar = groundChar;
    builtPending = charPending;
    const R = world!.radius_m;
    const nf = far;
    const nm = mid;
    const nr = near;
    const { n, finest_m } = CLIPMAP_TIERS[tier];
    const usual = levelCount(nr.spacing_m, finest_m);
    // A seat never comes closer to the ground than a standing person's eyes.
    const close = watching ? 0 : closeLevels(nr.spacing_m, usual);
    const f = siteFrame(site!.lat, site!.lon);
    // A direction to the site's local frame (the tangent plane's projection), for ground beyond the tiles read.
    const local = (d: [number, number, number]): [number, number] => {
      const up = d[0] * f.up[0] + d[1] * f.up[1] + d[2] * f.up[2];
      return [(R * (d[0] * f.east[0] + d[1] * f.east[1] + d[2] * f.east[2])) / up, (R * (d[0] * f.north[0] + d[1] * f.north[1] + d[2] * f.north[2])) / up];
    };
    // The clipmap before this build, baked where the eye has been: the cave walls keep its ground structure until the new one bakes.
    const was = clip;
    clip = clipTiles.length
      ? new GroundClipmap({
          // The kernel's own seed for what it places on this world, so a rock drawn is the rock it keeps. Until its read
          // lands the ground is drawn smooth, with nothing placed: no plants either (`living_next` below), or a wood of
          // other trees stood for seconds and was swapped, one trunk of it across the picture (RTX 4070, 31 Dec 2026).
          seed: groundChar?.seed ?? seedOf(subject!.address),
          tiles: clipTiles,
          level: nr.level,
          samples: clipTiles[0]!.samples,
          spacing_m: nr.spacing_m,
          radius_m: R,
          site: site!,
          n,
          sea_m: seaZ(),
          levels: usual + close,
          close_levels: close,
          ...(world!.figure ? { lump: smallBodyShape(world!.figure, subject!.address).mean } : {}),
          beyond: (d) => {
            const [x, y] = local(d);
            const g = patchPoint(patchAt(x, y), x, y);
            return { z: g.cover !== 0 ? g.z - g.depth : g.z, cover: g.cover, depth: g.depth, material: g.material, albedo: g.albedo, ...(g.bare ? { bare: g.bare } : {}), ...(g.plants ? { plants: g.plants } : {}) };
          },
          detail: { roughness_m: charPending ? 0 : roughness },
          air: (worldNow!.pressure_bar ?? 0) > 0,
          // Standing rock is drawn as itself (ground-standing.ts), never as a stamp in the height map.
          ...(groundChar ? { character: groundChar.tiles, landforms: groundChar.landforms.filter((f) => !standsAsRock(f)), stamped: groundChar.stamped, rivers: riversHere() } : {}),
          reach_m: WALK_HALF,
          middle,
          works: drawnWorks,
          drowned,
          holes: holeList,
          clear: clearList,
          woods: woodsList,
          worn: wornHere,
          unread: charPending && !groundChar,
          ...(clipLiving ? (groundChar || !charPending ? { living: clipLiving } : { living_next: clipLiving }) : {}),
        })
      : null;
    // The caves as true 3D pieces: walls meet the drawn ground where it is baked, else the kernel's.
    const surfaceZ = (x: number, y: number) => {
      const b = clip ? clip.heightAt(x, y) : Number.NaN;
      return Number.isFinite(b) ? b : patchPoint(patchAt(x, y), x, y).z;
    };
    // A cave is under the plants and the snow, so it shows the rock itself; rock that stands out of the ground wears them.
    const rockAt = (x: number, y: number) => rockColour(patchPoint(patchAt(x, y), x, y));
    const faceAt = (x: number, y: number) => groundColours(patchPoint(patchAt(x, y), x, y)).albedo as [number, number, number];
    // An opening's rim cuts through the kernel's loose top layer, which slumps back at its angle of repose.
    const airy = (worldNow!.pressure_bar ?? 0) > 0;
    const looseAt = (x: number, y: number) => ({ depth_m: clip ? clip.looseAt(x, y) : 0, tan: looseReposeTan(patchPoint(patchAt(x, y), x, y).material, airy) });
    // Its broken rock faces bend by the ground's own roughness law (the site's roughness at the kernel's fact floor).
    const rough = { sigma_m: charPending ? 0 : roughness, baseline_m: nr.spacing_m, hurst: (MATERIAL_SHAPE[patchPoint(nr, 0, 0).material] ?? MATERIAL_SHAPE[0]!).hurst };
    // Only the caves this tier's baked ground can reach, each shaped once. They hang from the kernel's ground (nothing is
    // baked in a clipmap just made), so a change of tier keeps them. While the ground character is on its way they wait
    // for it (it gives their loose rims and rough faces), and any already shaped stay.
    if (!clip || !caveSurvey) ((cavesOf = null), (naturalCaves = []));
    else if (!charPending) {
      const from = [nr, groundChar, roughness, airy];
      if (!cavesOf || cavesOf.from.some((v, i) => v !== from[i])) cavesOf = { from, made: new Map() };
      const made = cavesOf.made;
      naturalCaves = cavesWithin(caveSurvey, clipReach(nr, n)).passages.flatMap((p) => {
        if (!made.has(p)) made.set(p, caveSolids({ passages: [p] }, surfaceZ, rockAt, R, looseAt, rough));
        return made.get(p)!;
      });
    }
    const cut: CaveGround = { groundZ: surfaceZ, rockAt, radius_m: R, loose: looseAt, rough };
    if (!clip || !recordsHere.length) recordsMade = null;
    else if (!charPending) {
      const from = [nr, groundChar, recordsHere];
      if (!recordsMade || recordsMade.from.some((v, i) => v !== from[i]))
        recordsMade = { from, solids: recordsHere.flatMap((c) => withHollows([], recordHollows(c), cut)), extra: recordsHere.flatMap((c) => [dripsMesh(c, rockAt, R), fallsMesh(c, R), caveRiver(c, R)].filter((m) => m !== null)) };
    }
    // The landforms that are rock with true faces (towers, stacks, hoodoos, buttes, fins and their arches, cliff faces).
    const rocksStanding = () => clip && groundChar ? landformSolids(groundChar.landforms, (la, lo) => {
      const [a, o] = [(la * Math.PI) / 180, (lo * Math.PI) / 180];
      return local([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]);
    }, surfaceZ, faceAt, R, (worldNow!.pressure_bar ?? 0) > 0) : null;
    let standing = rocksStanding();
    clipTier = clip ? tier : null;
    gpu.setGround(clip, groundMarch(tier, isPhone()));
    // True draws standing rock in the ground's own material (gpu-standing.ts); the other looks keep the mesh below.
    // The open cuts' rim, walls and rubble draw there too: the ground's rock faces, its sun and shadow picture.
    // A rebuilt clipmap (a new tier, the ground character arriving) starts unbaked, so the open cuts' faces would show
    // the first structure until the bake and then switch (the 4070's late wall texture). Each vertex starts with the
    // structure the last baked ground had there, else the kernel's material's own (ground-materials.ts recipeOf).
    const kindOf = (o: { positions: Float32Array }) => {
      const k = new Float32Array(o.positions.length / 3);
      for (let i = 0; i < k.length; i++) {
        const x = o.positions[i * 3]!;
        const y = o.positions[i * 3 + 1]!;
        const now_ = clip?.recipeAt(x, y) ?? -1;
        const baked = now_ >= 0 ? now_ : was ? was.recipeAt(x, y) : -1;
        k[i] = baked >= 0 ? baked : recipeOf({ material: ((m) => (m < 0 ? 1 : m))(patchPoint(patchAt(x, y), x, y).material), era: 12, snow: 0, dust: 0, air: airy }).a;
      }
      return k;
    };
    // The rock under a cave's roof draws there too, in the same material, with no sun and its share of the daylight
    // scattered in: drawn apart (flat, untextured) it stood in the pits as flat brown sheets beside the textured cut.
    const roofed = (sd: GroundSolid) => {
      const m = sd.mesh;
      const under = new Float32Array((m.positions.length / 3) * 2);
      for (let i = 0; i < under.length / 2; i++) under[i * 2 + 1] = m.cave[i * 4 + 3]!;
      return { positions: m.positions, albedo: m.albedo, indices: sd.open ? sd.open.inside : m.indices, kind: kindOf(m), under, ground: m.ground, pin: m.pin };
    };
    layCaves = (again) => {
      hollowsLaid = hollowsKey;
      const before = solids;
      const caves = clip ? withHollows([...naturalCaves, ...(recordsMade?.solids ?? [])], hollowsDrawn, cut) : [];
      solids = [...caves, ...(standing ? [standing] : [])];
      holeList.length = 0;
      for (const s of solids) holeList.push(...s.holes);
      gpu?.setStanding(groundMaterialMesh([...(standing ? [{ ...standing.mesh, kind: standing.structures }] : []), ...caves.flatMap((sd) => (sd.open ? [{ ...sd.open, kind: kindOf(sd.open) }] : [])), ...caves.map(roofed), ...(recordsMade?.extra ?? [])]));
      if (!again) return;
      // Only what is new or gone is sent to the other looks.
      const looks = ["wireframe"] as ("true" | "wireframe")[];
      const here = new Set(solids.map((sd) => sd.mesh.key));
      gpu?.swapMeshes([...before.filter((sd) => !here.has(sd.mesh.key)).map((sd) => ({ ...sd.mesh, indices: new Uint32Array(0), looks })), ...solids.filter((sd) => !before.includes(sd)).map((sd) => ({ ...sd.mesh, looks }))]);
    };
    layCaves(false);
    // The far ground leaves a hole where the baked ground's coarsest level always covers it, wherever the eye walks.
    const baked = clip?.coverage(WALK_HALF) ?? { square_m: 0, circle_m: 0, out_m: 0 };
    /** What is laid again when the ground goes further on: the coarser ground, open where the baked ground is, and what lies on it. */
    function* layCoarse(again = false): Generator<void, Parameters<NonNullable<typeof gpu>["swapMeshes"]>[0], void> {
      const [cx, cy] = middle;
      // The rivers' water over their carved channels (GU3c's rivers), drawn where the baked ground is.
      const riversDrawn = groundChar?.rivers.length ? riverMesh(riversHere(), local, R, world!.gravity_m_s2 ?? plan?.gravity_m_s2 ?? 9.8, liquidOf(undefined, subject!.address) ?? undefined) : null;
      // The coarser ground's cells (the middle ground's, or the far's with none) chord across valleys, so where it overlaps
      // the baked ground it would stand above a valley floor as a flat sheet (seen on the RTX 4070 once WebGPU drew it,
      // 11 Dec 2026). Inside the radius the baked ground always covers, it is laid below the lowest near ground, out of
      // sight under the baked ground; it rises to its own heights by the hole's edge.
      const nc = nm ?? nf;
      const sinkR = clip ? Math.max(0, baked.circle_m - nc.step_m) : 0;
      let lowZ = Number.POSITIVE_INFINITY;
      if (sinkR > 0)
        for (let a = -32; a <= 32; a++) for (let b = -32; b <= 32; b++) {
          const [x, y] = [cx + (a / 32) * Math.min(sinkR, nr.half_m), cy + (b / 32) * Math.min(sinkR, nr.half_m)];
          lowZ = Math.min(lowZ, patchPoint(patchAt(x, y), x, y).z);
        }
      // Below the true 3D pieces too: a cave's cut shows what lies under the baked ground, so the sheet goes under the
      // deepest of them where it is sunk (laid only under the kernel's ground it crossed a pit part way down).
      if (sinkR > 0)
        for (const sd of solids)
          for (let i = 0; i < sd.mesh.positions.length; i += 3)
            if (Math.hypot(sd.mesh.positions[i]! - cx, sd.mesh.positions[i + 1]! - cy) <= sinkR) lowZ = Math.min(lowZ, sd.mesh.positions[i + 2]!);
      // And below the floor of anything dug here, or that the tools could dig next.
      lowZ -= builtDeep * DEEP_STEP;
      /** The lowest a finer patch lies within `reach` metres of a point, as a height at that point (the world's curve taken out). */
      const lowestNear = (fine: Patch, x: number, y: number, reach: number) => {
        const drop = curveDrop(Math.hypot(x, y), R);
        let low = Number.POSITIVE_INFINITY;
        for (let a = -4; a <= 4; a++)
          for (let b = -4; b <= 4; b++) {
            const [u, v] = [x + (a / 4) * reach, y + (b / 4) * reach];
            if (onPatch(fine, u, v)) low = Math.min(low, groundHeightAt(fine, u, v) - curveDrop(Math.hypot(u, v), R) + drop);
          }
        return low;
      };
      const sunk = (q: Patch) => (x: number, y: number) => {
        const p = { ...patchPoint(q, x, y) };
        // The far ground starts under the middle ground's rim, by the lowest of it within a far cell, so no line of sight
        // slips between the two (a pale sliver of sky on a far slope, RTX 4070, 26 Dec 2026).
        const out = Math.max(Math.abs(x), Math.abs(y));
        if (q === nc && sinkR > 0 && Math.hypot(x - cx, y - cy) <= sinkR && Number.isFinite(lowZ)) return { ...p, z: Math.min(p.z, lowZ - 20) };
        if (q === nf && nm && out < nm.half_m - nf.step_m / 2 && out > nm.half_m - 4 * nf.step_m) p.z = Math.min(p.z, lowestNear(nm, x, y, q.step_m));
        // So does whichever lies round the baked ground: across a valley at its rim the sheet's cells stood as a flat lid.
        else if (q === nc && clip && Math.max(Math.abs(x - cx), Math.abs(y - cy)) <= baked.out_m) p.z = Math.min(p.z, lowestNear(patchAt(x, y), x, y, q.step_m));
        return p;
      };
      // Rings, finest drawn over coarser where they overlap (a higher layer): the near ground (3D, or every look with no
      // baked ground), the middle ground, the far ground; each coarser one leaves a hole where the finer always covers.
      // The plain ground shown until the baked ground is ready is the near ground, so the hole is never wider than that.
      const innerHole = (q: Patch) => Math.max(0, Math.min(clip ? baked.square_m : Infinity, NEAR_HALF) - 2 * q.step_m);
      const open = { hole_about: middle };
      const out: Parameters<NonNullable<typeof gpu>["swapMeshes"]>[0] = [];
      // Under a middle ground the far ground's hole never moves.
      if (!again || !nm) out.push({ ...groundMesh("far", nf.n, nf.half_m, nm ? nm.half_m - 2 * nf.step_m : innerHole(nf), R, sunk(nf), 0, undefined, nm ? {} : open), sheet: nf.step_m });
      yield;
      if (nm) out.push({ ...groundMesh("mid", nm.n, nm.half_m, innerHole(nm), R, sunk(nm), 1, undefined, open), sheet: nm.step_m });
      yield;
      // As far as the baked ground lies with the walker at the edge of the ground that can be walked.
      if (clip) {
        // True's water stands in waves near the middle; every other look has it level.
        const sea = nearSea(nr, nc, baked.out_m + WALK_HALF, R, { about: middle, at: patchAt });
        yield;
        const { rest, near: waves } = swellSea(sea, nr.step_m, cx, cy, middle);
        // With no water here the waves of where one came from go.
        out.push({ ...rest, looks: ["true", "wireframe"] }, waves ? { ...waves, looks: ["true"] } : { ...sea, key: "swell", indices: new Uint32Array(0) });
      }
      if (clip && riversDrawn) out.push({ ...riversDrawn, looks: ["true", "wireframe"] });
      yield;
      if (ahead) out.push({ ...groundMesh("ahead", ahead.n, ahead.half_m, 0, R, (x, y) => patchPoint(patchAt(x, y), x, y), nm ? 2 : 1, undefined, { about: middle }), looks: clip ? ["3d"] : ["true", "3d", "wireframe"] });
      return out;
    }
    gpu.setLand(farLandTable((x, y) => groundHeightAt(Math.abs(x) < nr.half_m && Math.abs(y) < nr.half_m ? nr : nm && Math.abs(x) < nm.half_m && Math.abs(y) < nm.half_m ? nm : nf, x, y), [nf.half_m, nm ? nm.half_m : nf.half_m / 4, nr.half_m], R));
    const nearMesh = groundMesh("near", nr.n, nr.half_m, 0, R, (x, y) => patchPoint(nr, x, y), nm ? 2 : 1);
    gpu.setMeshes([
      ...wideGround(R),
      ...drain(layCoarse()),
      clip ? { ...nearMesh, looks: ["3d"] } : nearMesh,
      // True draws the caves in the ground's own material (above); the other looks keep the mesh here.
      ...solids.map((sd) => ({ ...sd.mesh, looks: ["wireframe"] as ("true" | "wireframe")[] })),
    ]);
    layAhead = async () => {
      const mine = clip;
      // The page keeps drawing while the coarser ground is laid out; then all of it changes at once.
      const coarse = await inSlices(layCoarse(true));
      if (!clip || clip !== mine || !gpu) return;
      clip.feed({ tiles: clipTiles, middle, ...(clipLiving ? { living: clipLiving } : {}), ...(groundChar ? { character: groundChar.tiles, landforms: groundChar.landforms.filter((f) => !standsAsRock(f)), stamped: groundChar.stamped, rivers: riversHere() } : {}) });
      standing = rocksStanding();
      layCaves?.(true);
      gpu.swapMeshes(coarse);
    };
    ((workedDrawn = []), (workedOut = ""), (lakesDrawn = new Map()));
    bedsBuilt = bedsKey;
    layWorked();
    layLakes();
  }

  // The flown descent: the kernel's track laid toward the site from the west (prograde), drawn from where the far
  // ground is in sight; the kernel's clock runs at the true time beside it.
  const engineOf = (p: DescentPlan) => {
    const full_n = (p.lander["engine"] as { thrust_n?: number } | null | undefined)?.thrust_n ?? 0;
    return full_n > 0 && p.lander.mass_kg > 0 ? { gravity_m_s2: p.gravity_m_s2, full_m_s2: full_n / p.lander.mass_kg } : null;
  };
  const flightTel = $derived(plan ? toTouchdown(plan.descent, engineOf(plan)) : []);
  /** When its engines light, on the flight's own clock. */
  const litAt = $derived(flightTel.find((x) => x.thrust > 0)?.t_s ?? null);
  const wayIn = $derived(plan && near ? descentTrack(flightTel, siteZ, world?.radius_m ?? 1, 90) : []);
  /** The height of an aurora the way in goes down through in the dark: the film opens over it. */
  const glowHere = $derived.by(() => {
    const lux = world ? sunLux(world.host_lsun ?? 0, world.orbit_m ?? 0, world.star_k) : 0;
    const a = wayIn.length && look === "true" && site ? auroraHere(lux) : null;
    if (!a || !world) return null;
    const sun = sunDirection(site!.lat, sunHour, sunDecl);
    const brightest = a.layers.reduce((x, l) => (l.rgb[1] > x.rgb[1] ? l : x));
    return glowOnWay(wayIn, world.radius_m, (brightest.radius - 1) * world.radius_m, (up) => lux * auroraOnGround(a, sun, up)[1]);
  });
  const filmFrom = $derived(flightTel.length ? filmStart(flightTel, world?.radius_m ?? 1, glowHere) : 0);
  const track = $derived(wayIn.slice(filmFrom));
  // The film (TV13, landing-film.ts): shots cut on the flight's own marks. The camera is the film's until one is
  // chosen; then that one is flown from end to end, and Film goes back to the cuts.
  const cloudOver = $derived(skyHere?.deck && skyHere.deck.cover > 0.5 ? { top_m: skyHere.deck.lift_m + skyHere.deck.top_m - skyHere.deck.base_m, base_m: skyHere.deck.lift_m } : null);
  /** Which take of the film (film-take.ts), and what is left out of it. */
  let takeChosen = $state<number | null>(null);
  let withoutPick = $state.raw<FilmKind[]>([]);
  /** The campaign's own rules for how a landing is filmed (TV23): null on a seat, and where no pack brings any. */
  const filmRules = $derived.by(() => (void ctx?.workspace.revision, watching || !ctx ? null : rulesIn(ctx.session, ctx.session.stack().base)));
  const filmTake = $derived(watching ? (show?.film?.take ?? 0) : (takeChosen ?? (filmRules ? 1 : 0)));
  const filmWithout = $derived(watching ? FILM_KINDS.filter((k) => show?.film?.without?.includes(k)) : withoutPick);
  /** Cut by the campaign's own rules past take 0 (TV23, directing.svelte.ts). The legs and their speeds stay the hand-cut film's. */
  const directing = new Directing();
  const handCuts = $derived(track.length ? dealCuts(cutFilm(armsHeld ? CAUGHT_FILM : plan?.descent.outcome.roll ? RUNWAY_FILM : LANDING_FILM, flightTel, filmFrom, cloudOver, glowHere), filmRules || show?.film?.cut ? 0 : filmTake, filmWithout) : []);
  const directed = $derived(!track.length ? null : watching ? cutsSent(show?.film?.cut, track[0]!.t_s) : directing.cut(filmTake, filmWithout));
  const cuts = $derived(directed ?? handCuts);
  $effect(() => {
    const way = filmTake > 0 && filmRules && track.length ? filmedHere(flightTel, clockOfFilm, { cloud: cloudOver, glow_m: glowHere, size_m: landerSize || 3 }, !!armsHeld) : null;
    const by = filmRules;
    untrack(() => void directing.about(by, way));
  });
  /** From the shot on the screen to the rule behind it, with that moment's readings. */
  function openShot() {
    const why = directing.why(shotOn.camera, !!shotOn.screen, flyT);
    if (why) ctx!.workspace.openFlow(why.flow, { node: why.node, ref: why.ref, label: `your ship, ${fmtT(flyT)} into its landing` });
  }
  /** Another take from the same moment of the flight: a take has its own length. */
  function retake(take: number, without: FilmKind[] = withoutPick) {
    takeChosen = Number.isFinite(take) ? Math.min(9999, Math.max(0, Math.round(take))) : 0;
    withoutPick = without;
    flyU = Math.min(0.999, filmPlace(clockOfFilm, flyT));
    groundStage?.invalidate();
  }
  /** When its last hard burn begins, on the flight's own clock (LA8). */
  const blastAt = $derived(plan?.descent.events.find((e) => e.kind === "last-blast")?.t_s ?? null);
  const clockOfFilm = $derived(filmClock(track, handCuts, wantS / FILM_S));
  /** How long that comes to. */
  const flightS = $derived(clockOfFilm.length_s);
  type FilmChoice = "film" | "screen" | FilmCamera;
  let filmPick = $state<FilmChoice>("film");
  let pacePick = $state(1);
  /** A player's screen may hold a view of its own while the game master's moves (RG1): one display the ship's screen, another the window. */
  const seatView = $derived.by(() => {
    const v = watching ? (follow?.landing_view?.get() ?? null) : null;
    return FILM_CHOICES.some((c) => c.id === v) ? (v as FilmChoice) : null;
  });
  const filmChoice = $derived<FilmChoice>(watching ? (seatView ?? (show?.film?.camera as FilmChoice | undefined) ?? "film") : filmPick);
  const pace = $derived(watching ? (show?.film?.pace ?? 1) : pacePick);
  let playedAt = 0;
  /** Seconds since she touched down with the ground's own camera still on her (landing-film.ts RESTS_S). */
  let rested_s = $state(0);
  /** What the flame shows over the kernel's thrust: winding down once she stands. */
  const burnNow = () => windsDown(rested_s);
  // The craft's swings and rattle keep to the time watched: how far through its swings it is, and the seconds so far.
  let swung = 0;
  let shaken_s = 0;
  /** The shot on, for the HUD and for tests. */
  let shotOn = $state<{ id: string; camera: FilmCamera; screen: boolean }>({ id: "", camera: "window", screen: false });
  /** The film pictured for the tests and the overlay: what the camera is this frame. */
  let filmLens = $state.raw<{ eye: [number, number, number]; fwd: [number, number, number]; up: [number, number, number]; fov_deg: number; /** The ship's screen's own: the picture's clock, the spot it comes down on, and that spot's place beside the aim. */ screen?: { at_s: number; site: [number, number, number]; rest: [number, number] } } | null>(null);

  // Walking: position, facing, and the keys held.
  let walk = $state({ x: 0, y: 0, yaw: Math.PI / 2, pitch: -0.05 });
  let drone = $state(false);
  let hour = $state(-30);
  // The world's own clock (Land part 2): its star's hour and declination at the time being viewed, from its spin and
  // its place on its orbit; the GM can shift the hour from there. Without a known spin, the hour is the GM's choice.
  // `shift` is in the world's own local hours (a 24th of its solar day, 15° of its turn), so 6 is a quarter turn.
  let shift = $state(0);
  const clock = $derived.by(() => {
    if (watching || !world || !site) return null;
    const orb = world.orbiter ? scene!.subjects.find((x) => x.address === world!.orbiter) : undefined;
    const own = sunAt({ tilt_deg: world.tilt_deg, orbit_phase_deg: orb?.orbit?.phase_deg ?? 0, ...(world.spin_s ? { spin_s: world.spin_s } : {}), ...(world.orbit_s ? { orbit_s: world.orbit_s } : {}), t_s: ctx!.workspace.now_yr * constant("yr_julian"), lon_deg: site.lon });
    // A world the kernel turns by date (its axes at the time in view, the same that turn its globe on the system view)
    // has its star where that face puts it; the star's direction from the world's place and its hosts' places.
    const me = subject ? scene!.subjects.find((x) => x.address === subject!.address) : undefined;
    const toStar = starward(me);
    return me?.orbit?.axes && toStar ? sunFromAxes({ axes: me.orbit.axes, to_star: toStar, lon_deg: site.lon, solar_day_s: own?.solar_day_s ?? Number.NaN }) : own;
  });
  /** From a body to its star in the system's frame: back along its place from its host, and its hosts', to the star. */
  function starward(b: SystemScene["subjects"][number] | undefined): [number, number, number] | null {
    const v: [number, number, number] = [0, 0, 0];
    for (let i = 0; b && b.kind !== "star" && i < 8; i++) {
      const r = b.orbit?.r_m;
      if (!r) return null;
      ((v[0] -= r[0]), (v[1] -= r[1]), (v[2] -= r[2]));
      const up: string | undefined = b.parent;
      b = up ? scene!.subjects.find((x) => x.address === up) : undefined;
    }
    return b?.kind === "star" ? v : null;
  }
  // The stars over the site at night (True): the one sky store's stars (Y5b, shared with every view), turned onto the
  // site's sky round the same pole as the sun (night-sky.ts). The eye adapts to the light about it, so they show when
  // the sky is dark; and as each step of the sky arrives its stars fade up by the same eye rule as everywhere
  // (settle.ts `eyeAdapts`). A system with no place in the galaxy gets the Sun's sky, laid square on its frame (its
  // turn against the galaxy is not on record: fudge register, "Stars over the site at night").
  const SQUARE: SiteSkyFrame = { to_galactic: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
  let keptSky = $state.raw<KeptSky | null>(null);
  let skyOpened = 0;
  let skyNow = $state(0);
  $effect(() => {
    const sys = scene?.system;
    // The sky waits behind the ground: nothing is asked of the kernel for it until the near ground is read, so a first
    // visit's sky reads never hold up the landing (a place already kept shows at once).
    const grounded = !!near;
    if (!sys || !ctx || look !== "true") return;
    return untrack(() => {
      if (keptSky?.observer !== sys) ((keptSky = null), (skyOpened = pictureNow()));
      if (!grounded) return void (keptSky = skyStore.peek(ctx!.session, sys) ?? keptSky);
      return skyStore.read(ctx!.session, sys, (k) => void (scene?.system === sys && (keptSky = k)), { dome: true });
    });
  });
  $effect(() => {
    const k = keptSky;
    if (!k) return;
    // The sky's fade-in, on the picture time (CLK4) like the frames that read it.
    let cancel = () => {};
    const tick = (t: number) => {
      skyNow = t;
      if (!adaptingWeights(k, t, skyOpened).settled) cancel = pictureFrame(tick);
    };
    cancel = pictureFrame(tick);
    return () => cancel();
  });
  const skyRead = $derived(keptSky ? { system: keptSky.observer ?? "", frame: (keptSky.frame ?? SQUARE) as SiteSkyFrame, stars: seenLights(keptSky) as SiteSkyStar[] } : null);
  /** The one turn of the sky over the site: by the world's own axes where the kernel turns it, else by its tilt, its season and the hour. */
  const skyTurn = $derived.by<SiteTurn | null>(() => {
    if (!scene || !world || !site || !subject) return null;
    const me = scene.subjects.find((x) => x.address === subject!.address);
    if (clock && me?.orbit?.axes && starward(me)) return siteTurnFromAxes({ axes: me.orbit.axes, lat_deg: site.lat, lon_deg: site.lon, ahead_deg: shift * 15 });
    const orb = world.orbiter ? scene.subjects.find((x) => x.address === world!.orbiter) : undefined;
    return siteSkyTurn({ tilt_deg: world.tilt_deg, orbit_phase_deg: orb?.orbit?.phase_deg ?? 0, sun_hour_deg: sunHour, lat_deg: site.lat, retrograde: (world.spin_s ?? 0) < 0 });
  });
  // The system's other worlds over the site, and an eclipse's light (sky-worlds.svelte.ts). At another date of the star's life their places are not known.
  const others = new SkyWorlds({
    ctx: () => ctx,
    scene: () => (watching ? undefined : scene),
    site: () => (!watching && look === "true" && skyTurn && world?.star && site && subject && !then ? { world: subject.address, star: world.star, turn: skyTurn, sun: sunDirection(site.lat, sunHour, sunDecl), radius_m: world.radius_m, star_k: world.star_k, star_rgb: linear(thermalColour(world.star_k, world.star_left)), air: world.air } : null),
    told: () => (watching ? (show?.sky ?? { worlds: [], eclipse: null }) : null),
    star_rgb: () => (world ? linear(thermalColour(world.star_k, world.star_left)) : [1, 1, 1]),
  });
  // As the stars do, they wait behind the near ground.
  others.start(() => look === "true" && !!near);
  /** The sine of half the star's width in the sky: from where the world is on its way round, not its mean distance. */
  const sunSine = $derived.by(() => {
    const s = others.sky;
    return s ? s.star_radius_m / Math.hypot(...s.star_m) : (world?.sun_radius ?? 0);
  });
  const siteStars = $derived.by(() => {
    if (!skyRead || !keptSky || !world || !site || !world.host_lsun || !world.orbit_m) return null;
    const orb = world.orbiter ? scene!.subjects.find((x) => x.address === world!.orbiter) : undefined;
    const list = starsOverSite({ stars: skyRead.stars, frame: skyRead.frame, tilt_deg: world.tilt_deg, orbit_phase_deg: orb?.orbit?.phase_deg ?? 0, sun_hour_deg: sunHour, lat_deg: site.lat, retrograde: (world.spin_s ?? 0) < 0, host_lsun: world.host_lsun, orbit_m: world.orbit_m, ...(skyTurn ? { turn: skyTurn } : {}) });
    const near = others.points;
    const fade = adaptingWeights(keptSky, skyNow, skyOpened);
    const dirs = new Float32Array((list.length + near.length) * 3);
    const light = new Float32Array((list.length + near.length) * 3);
    // The system's worlds too narrow to show a face, after the stars.
    near.forEach((x, i) => (dirs.set(x.dir, (list.length + i) * 3), light.set(x.light, (list.length + i) * 3)));
    list.forEach((x, i) => {
      const w = fade.weight ? fade.weight[i]! : 1;
      dirs.set(x.dir, i * 3);
      light.set([x.light[0] * w, x.light[1] * w, x.light[2] * w], i * 3);
    });
    // Their light is told against the home star's here, which a date changes a million times over.
    return { key: `${skyRead.system}|${list.length}|${site.lat}|${site.lon}|${sunHour}|${sunDecl}|${world.host_lsun}|${world.orbit_m}|${fade.version}|${near.map((x) => `${x.id}${x.dir.map((v) => Math.round(v * 1e5))}${roundTo(x.light[1], 3)}`)}`, dirs, light };
  });
  // The band, the galaxies and the nebulae over the site (the same dome as every True view's), turned as the stars are.
  // Its radiance is π times its share of the Sun's light a steradian; the ground's units take the home star's light as 1.
  const skyDomeNow = $derived(keptSky?.glow ? skyDome(keptSky) : null);
  /** The whole sky is in and its fade over: a film from here waits for it (scripts/trailer/ground-ages.mjs). */
  const skyWhole = $derived(!!keptSky?.done && !!keptSky.nebulae && !!skyDomeNow && adaptingWeights(keptSky, skyNow, skyOpened).settled);
  const siteDome = $derived.by(() => {
    if (!skyDomeNow || !keptSky || !world || !skyTurn || !world.host_lsun || !world.orbit_m) return null;
    const turn = skyTurn;
    const gain = adaptingWeights(keptSky, skyNow, skyOpened).dome / (Math.PI * homeShare(world.host_lsun, world.orbit_m));
    // Never lifted here: the ground's own exposure opens up at night, as an eye or a camera does.
    const { dome } = domeFor(skyDomeNow, shown.skyLight === "eye" ? "eye" : "camera", 1);
    return { dome, turn, gain };
  });
  /** What the star threw off, over the site at the date shown (GD2): the space view's shell, from where this world is. */
  const siteShell = $derived.by(() => {
    const shed = scene?.shed;
    if (!shed || !then || !world || !site || !skyTurn || !world.host_lsun || !world.orbit_m) return null;
    const turn = skyTurn;
    const sun = sunDirection(site.lat, sunHour, sunDecl);
    const star = [0, 1, 2].map((c) => turn[0][c]! * sun[0] + turn[1][c]! * sun[1] + turn[2][c]! * sun[2]) as [number, number, number];
    const sky = shellOver(shed, world.orbit_m, star, sunLux(world.host_lsun, world.orbit_m, world.star_k), starFilmed !== null);
    return sky ? { sky, turn } : null;
  });
  /** The system's narrow worlds on their own, while the stars are still being read. */
  const worldPoints = $derived(others.points.length ? { key: others.points.map((x) => `${x.id}${x.dir.map((v) => Math.round(v * 1e5))}${roundTo(x.light[1], 3)}`).join(), dirs: new Float32Array(others.points.flatMap((x) => [...x.dir])), light: new Float32Array(others.points.flatMap((x) => [...x.light])) } : null);
  const starsAlone = $derived(siteStars && others.points.length ? { dirs: siteStars.dirs.subarray(0, siteStars.dirs.length - others.points.length * 3), light: siteStars.light.subarray(0, siteStars.light.length - others.points.length * 3) } : siteStars);
  /** The night sky's light on level ground, the shell's and the other worlds' in it. */
  const nightLight = (lux: number, sun: readonly number[], level: EyeLevel): [number, number, number] => {
    // The worlds' own light is told apart from the stars', which have a least amount: moonlight comes through the air.
    const n = nightSkyOnGround(starsAlone, lux);
    const s = siteShell?.sky.on_ground ?? [0, 0, 0];
    const T = [0, 0, 0];
    const m = others.onGround((z, c) => (airNow ? (sunThrough(airNow, 0, z, T), T[c]!) : 1));
    // An aurora is light from all over the sky too: a strong one lights the cloud tops and the ground (AU4).
    const g = auroraOnGround(auroraOver(lux, level), sun);
    // Starlight comes from all over the sky, and haze takes its share of it on the way down.
    const a = airNow ? nightAir(airNow).ground : [1, 1, 1];
    return [0, 1, 2].map((c) => (n[c]! + s[c]!) * a[c]! + m[c]! + g[c]!) as [number, number, number];
  };
  /** What the air over an eye at `eye_z` glows with of the stars' light (night-air.ts); null with no air. */
  const nightGlow = (lux: number, eye_z: number): NightAir["sky"] | null => {
    if (!airNow) return null;
    const n = nightSkyOnGround(starsAlone, lux);
    const s = siteShell?.sky.on_ground ?? [0, 0, 0];
    return nightAir(airNow, eye_z).sky.map((k) => k.map((v, c) => v * (n[c]! + s[c]!))) as NightAir["sky"];
  };
  // The exposure last drawn at, for the page's marks (tests read the eye opening up at night).
  let seenExposure = $state(6);
  /**
   * The camera (ui-contract camera.ts) over auto's exposure `auto`: the metered shutter time is the one that shows grey
   * level ground under a 45° sun (`day`, 6) at auto's exposure, from the star's lux here (a reflected-light meter's
   * reading, K = 12.5, at f/8 and ISO 100); compensation and Manual scale from it. The meter's reading goes to the
   * view controls, so the dials move as auto picks (rounded to a third of a stop, so they do not flicker). The eye
   * (camera.ts `eyeOver`) reads the same luminance.
   */
  // The meter's reading leaves with the view (or when it is not True).
  $effect(() => {
    if (look !== "true") untrack(() => ctx?.workspace && (ctx.workspace.metered = null));
    return () => untrack(() => ctx?.workspace && (ctx.workspace.metered = null));
  });
  function cameraOn(auto: number): number {
    const lux = sunLux(world?.host_lsun ?? 0, world?.orbit_m ?? 0, world?.star_k ?? 0);
    const greyAt = (0.18 * Math.SQRT1_2 * lux) / Math.PI;
    const La = greyAt > 0 && auto > 0 ? (greyAt * 6) / auto : 0;
    const read = La > 0 ? meteredAt(2 ** (Math.round(Math.log2(La) * 3) / 3), 60) : null;
    const m = ctx?.workspace;
    if (m && (m.metered?.auto_s ?? null) !== (read?.auto_s ?? null)) m.metered = read;
    return auto * exposureScale(shown.camera, read?.auto_s, read?.eye_scale);
  }
  /**
   * The eye's adaptation to what is in view (ground-air.ts `adaptedExposureView`): a grid of looks over the picture,
   * each meeting the kernel's ground or the sky, keyed to the star's light so a dim scene reads dim.
   */
  // The near ground's mean reflectance: what sunlit ground bounces into the shadows and onto cliffs (LT2).
  const nearAlbedo = $derived.by(() => {
    const a = near?.albedo;
    if (!a || !a.length) return null;
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i]!;
    return s / a.length;
  });
  /** The night sky's light along a look, for the meter: with the dome drawn, the stars alone beside it. */
  const skyLightAlong = $derived.by(() => {
    const dome = siteDome;
    const stars = siteStars;
    const shell = siteShell?.sky.on_ground[1] ?? 0;
    const alone = starsOnGround(stars)[1] + shell;
    return (lux: number) => nightSkyAlong(dome ? alone : nightSkyOnGround(stars, lux)[1] + shell, dome);
  });
  const eyeIn = (ga: GroundAir, eye: readonly number[], fwd: readonly number[], aspect: number, sun: readonly number[], lamps: readonly LampLight[] = [], luxUnit = 0, time_s = 0, level: EyeLevel = null) => {
    const p = near;
    if (!p) return adaptedExposureIn(ga, 6, sun[2]!);
    const cl = (v: number) => Math.max(-NEAR_HALF, Math.min(NEAR_HALF, v));
    // The ground as drawn and walked on (the baked clipmap where it reaches, groundAt), not the kernel's coarser patch:
    // metres apart, and a carried lamp a hand below the eye sat under the patch's ground, so the meter read its pool as
    // dark and Auto blew it out (Mars at night, 11 Dec).
    const drawnZ = (x: number, y: number) => groundAt(cl(x), cl(y)).z;
    // Inside a cave the meter reads its walls, not the sunlit ground over its roof.
    const cave = below > 1 ? caveLooks(solids, eye, drawnZ) : null;
    const looks = viewLooks({ eye, forward: fwd, up: [0, 0, 1], fovY: (60 * Math.PI) / 180, aspect }, drawnZ, (x, y) => {
      const { point: g, wet } = seenAt(p, cl(x), cl(y), drawnZ(x, y));
      return { albedo: g.bare ? 0.2126 * g.bare[0] + 0.7152 * g.bare[1] + 0.0722 * g.bare[2] : g.albedo, wet, kind: clip?.recipeAt(x, y) ?? -1 };
    }, cave);
    // By day under a cloud deck the sky is one bright sheet several stops over the land it lights: metered as it lies it leaves
    // the land near black, so whoever holds the camera there exposes for the land (fudge register, JD2-worn-ground).
    if (skyHere?.deck && sun[2]! > 0 && eye[2]! < skyHere.deck.base_m) for (const l of looks) if (!l.hit) l.w = (l.w ?? 1) * (1 + (DECK_METER - 1) * skyHere.deck.cover);
    // The lamps' light where each look meets the ground, in the drawing's units (lux over the unit's lux), so the meter
    // reads a lamp's pool as the picture draws it.
    const lampAt = lamps.length && luxUnit > 0 ? (l: ViewSample) => {
      const h = l.hit!;
      const at: [number, number, number] = [eye[0]! + l.d[0]! * h.dist_m, eye[1]! + l.d[1]! * h.dist_m, eye[2]! + l.d[2]! * h.dist_m];
      let lux = 0;
      for (const lp of lamps) lux += lampLux(lp, at, h.n as [number, number, number], airHere(ga.shape, ga.radius_m, at[2]))[1];
      return lux / luxUnit;
    } : undefined;
    const lux = sunLux(world?.host_lsun ?? 0, world?.orbit_m ?? 0, world?.star_k ?? 0);
    const pools = lampPoolLooks(lamps, { eye: eye as [number, number, number], forward: fwd as [number, number, number], up: [0, 0, 1], fovY: (60 * Math.PI) / 180, aspect }, cave ? feet : drawnZ(eye[0]!, eye[1]!), luxUnit, airHere(ga.shape, ga.radius_m, eye[2]!));
    const airEye = airHere(ga.shape, ga.radius_m, eye[2]!);
    // The flame itself, when it is in the picture: far too small for the grid of looks, and the brightest thing there.
    const seenFlame = flameLook(eye, fwd, aspect);
    if (seenFlame) pools.push(seenFlame);
    pools.push(...fireLooks(aspect));
    const moonT = [0, 0, 0];
    const inView = others.looks(fwd, (60 * Math.PI) / 180, aspect, (z) => (sunThrough(ga, Math.max(0, eye[2]!), z, moonT), moonT[1]!));
    pools.push(...inView);
    const hull = takeoff.flying ? hullSeen(ga, sun[2]!, eye[2]!) : null;
    if (hull) pools.push(hull);
    const glowAt = lamps.length && luxUnit > 0 && airEye.gas[1] + airEye.haze[1] > 0 ? (l: ViewSample) => {
      let g = 0;
      for (const lp of lamps) g += lampGlow(lp, eye as [number, number, number], l.d as [number, number, number], l.hit ? l.hit.dist_m : 1e4, airEye)[1];
      return g / luxUnit;
    } : undefined;
    const seen = (open: number) => {
      coronaHeld = 1;
      if (cave && "n" in cave(sun)) return open;
      const dark = others.eclipse?.total;
      const e = inView.reduce((v, x) => holdWorld(v, x.face, x.half, 6, sun[2]! > 0 && !dark), open);
      const r = Math.asin(sunSine);
      const off = Math.acos(Math.max(-1, Math.min(1, fwd[0]! * sun[0]! + fwd[1]! * sun[1]! + fwd[2]! * sun[2]!)));
      // In the picture: its edge inside the half diagonal of a view 60 degrees high.
      if (off - r > Math.atan(Math.tan(Math.PI / 6) * Math.hypot(1, aspect)) || Math.asin(Math.max(-1, Math.min(1, sun[2]!))) < -r) return e;
      const T = [0, 0, 0];
      sunThrough(ga, Math.max(0, eye[2]!), Math.max(0, sun[2]!), T);
      if (dark) return forCorona(e, holdCorona(e, coronaAt(others.eclipse!, CORONA_WHITE_AT) * trueDisc(Math.max(r, 1e-4)) * T[1]!));
      return holdDisc(e, discRadiance(Math.max(r, 1e-4)) * T[1]!, r);
    };
    // Ground hot enough to glow is light the meter reads too; under a deck it is over the share the picture is opened by.
    const stars = nightLight(lux, sun, level)[1];
    const glow = glowNow?.[1] ?? 0;
    const opened = skyHere?.deck ? deckExposed(eye[2]!, topOverClear(ga, skyHere, sun[2]!, eye[2]!, stars), glowOver(ga, glow, sun[2]!, eye[2]!, stars)) : 1;
    // The cloud over the view, and the shade it lays on the ground, as they are drawn.
    const deck = deckMeter(ga, skyHere, sun, eye[2]!, stars, glow, time_s);
    const shade = deck ? { sun: (l: ViewSample) => deck.ground.sun(eye[0]! + l.d[0]! * l.hit!.dist_m, eye[1]! + l.d[1]! * l.hit!.dist_m, l.hit!.z_m), sky: deck.ground.sky } : undefined;
    // The aurora overhead is light the meter reads too: its even mean, as a meter averages (AU3).
    const night = skyLightAlong(lux);
    const starlit = nightGlow(lux, eye[2]!);
    const au = auroraOver(lux, level);
    const even = au?.layers.map(({ curtains: _c, ...l }) => l);
    const from = [0, 0, 1 + Math.max(0, eye[2]!) / world!.radius_m];
    const behind = au && even ? (d: readonly number[]) => night(d) + (d[2]! > 0 ? auroraAlong(even, au.axis, sun, from, d, 6)[1] : 0) : night;
    // From over it, a look down goes through it before it meets the ground.
    const before = au && even && from[2]! > ovalsOf(even).low ? (d: readonly number[]) => (d[2]! > 0 ? 0 : auroraAlong(even, au.axis, sun, from, d, 6)[1]) : undefined;
    return seen(adaptedExposureView(ga, 6, sun, eye[2]!, looks, lux, lampAt, stars, pools, glowAt, behind, deck?.seen, glow * opened, shade, others.eclipse, before, starlit ? (up) => nightGlowAt({ ground: [1, 1, 1], sky: starlit }, up, 1) : undefined));
  };
  /** How far the last reading was held down for a hidden star's corona. Auto draws the stars as if it were not: the planets beside an eclipsed Sun are seen with its corona. */
  let coronaHeld = 1;
  const forCorona = (open: number, held: number) => ((coronaHeld = open / held), held);
  /** With no air, in a cave: read from its walls and the lamps (`airlessCaveExposure`); null where the eye is in none. */
  const airlessCave = (eye: readonly number[], fwd: readonly number[], aspect: number, sun: readonly number[], lamps: readonly LampLight[], luxUnit: number) => {
    if (!(below > 1)) return null;
    const z = (x: number, y: number) => groundAt(x, y).z;
    const cave = caveLooks(solids, eye, z);
    if (!cave) return null;
    const view = { eye: eye as [number, number, number], forward: fwd as [number, number, number], up: [0, 0, 1] as [number, number, number], fovY: (60 * Math.PI) / 180, aspect };
    const lampAt = (l: ViewSample) => {
      const at = [0, 1, 2].map((i) => eye[i]! + l.d[i]! * l.hit!.dist_m) as [number, number, number];
      return lamps.reduce((e, lp) => e + lampLux(lp, at, l.hit!.n as [number, number, number])[1], 0) / luxUnit;
    };
    return airlessCaveExposure(6, sun, viewLooks(view, z, () => ({ albedo: 0.1 }), cave), sunLux(world?.host_lsun ?? 0, world?.orbit_m ?? 0, world?.star_k ?? 0), lamps.length && luxUnit > 0 ? lampAt : undefined, lampPoolLooks(lamps, view, feet, luxUnit));
  };
  /** With no air to read, the exposure held for what hangs in view: a world wide enough to show its face, or a hidden star's corona. */
  const airlessHold = (fwd: readonly number[], aspect: number, sun_z: number, open: number) => {
    const dark = others.eclipse?.total;
    const e = others.looks(fwd, (60 * Math.PI) / 180, aspect, () => 1).reduce((v, x) => holdWorld(v, x.face, x.half, 6, sun_z > 0 && !dark), open);
    return forCorona(e, dark && sun_z > 0 ? holdCorona(e, coronaAt(others.eclipse!, CORONA_WHITE_AT) * trueDisc(Math.asin(sunSine))) : e);
  };
  // The aurora's plan for this world (aurora.ts), and its words as last drawn. Long exposure, the default in every True
  // view (Alex, 24 Nov), until VP1's shared Exposure control carries the choice here.
  let auroraPlan = $state.raw<AuroraPlan | null>(null);
  /** The days past the present the plan holds for: a storm from the star comes and goes with the date (AU3). */
  let auroraHolds = $state.raw<[number, number]>([0, 0]);
  /** The aurora over the site as it is, unlifted, per unit of the star's light: the meter reads it, and it lights the ground. Made
   * once for each plan and place; `level`: far along a flight, told about the eye's own up (surface-patch.ts). */
  type EyeLevel = ReturnType<typeof eyeLevel>;
  const auroraOver = (lux: number, level: EyeLevel): AuroraSky | null => {
    const a = auroraHere(lux);
    return a && level ? { ...a, axis: level.turn(a.axis) } : a;
  };
  const auroraHere = (lux: number): AuroraSky | null => {
    if (!auroraPlan?.layers.length || !(lux > 0) || !site || !world) return null;
    const k = overKept;
    if (k && k.plan === auroraPlan && k.lux === lux && k.lat === site.lat && k.lon === site.lon) return k.sky;
    const sky = auroraSky(auroraPlan, world.radius_m, { lat_deg: site.lat, lon_deg: site.lon }, "camera", lux, 1);
    overKept = { plan: auroraPlan, lux, lat: site.lat, lon: site.lon, sky };
    return sky;
  };
  let overKept: { plan: AuroraPlan; lux: number; lat: number; lon: number; sky: AuroraSky | null } | null = null;
  const auroraDay = (): number => seenFromPresent(ctx!.workspace) / DAY_S;
  let auroraAsked: (() => void) | null = null;
  $effect(() => {
    const day = ctx ? auroraDay() : 0;
    const [from, to] = auroraHolds;
    if (auroraPlan && auroraAsked && (day < from || day >= to)) untrack(() => auroraAsked!());
  });
  let auroraSays = $state("");
  // VE2: the world's volcanoes at the date in view, their plumes standing over the site (eruptions.ts).
  let eruptFacts = $state.raw<EruptionFacts | null>(null);
  $effect(() => {
    const [sys, a, tm] = [system, subject?.address, ctx?.workspace.time?.view_s];
    void tm;
    const c = ctx;
    if (look !== "true" || !c || !sys || !a || !site || !world) return void (eruptFacts = null);
    untrack(() => void readEruptions(c, sys, a, Number(seenSecond(c.workspace))).then(() => {
      if (system === sys && subject?.address === a) eruptFacts = trueEruptions.get(`${sys}|${a}`) ?? null;
    }));
  });
  const eruptSays = $derived(eruptFacts && world && site ? plumesSeenNote(plumesSeen(eruptFacts, world.radius_m, { lat_deg: site.lat, lon_deg: site.lon })) : "");
  const eruptions = $derived(eruptFacts && world ? eruptionDraw(eruptFacts, { radius_m: world.radius_m, at_s: eruptFacts.at_s % 1e9, star: null, ground_k: 0 }) : null);
  const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
  const sunHour = $derived(watching ? (show?.hour_deg ?? hour) : clock ? wrapDeg(clock.hour_deg + shift * 15) : hour);
  const sunDecl = $derived(watching ? (show?.decl_deg ?? 0) : (clock?.declination_deg ?? 0));
  /** Local solar time as a clock face (12:00 is noon), for the note. */
  const localTime = $derived(`${String(Math.floor((((sunHour / 15 + 12) % 24) + 24) % 24)).padStart(2, "0")}:${String(Math.floor((((((sunHour / 15 + 12) % 24) + 24) % 24) % 1) * 60)).padStart(2, "0")}`);
  /** Local solar hour now, 0 to 24 (12 is noon). */
  const localHour = $derived((((sunHour / 15 + 12) % 24) + 24) % 24);
  const outsideHere = $derived(weatherHere ? weatherWords(weatherHere, localHour).outside : null);
  // Quick choices of the hour (LR2): the GM can set a landing in daylight with a press. Each moves the world's own clock
  // to the next such hour (or the hand-set hour without a known spin); nothing else about the world changes.
  const TIMES = [
    { id: "dawn", label: "Dawn", local: 6.5 },
    { id: "midday", label: "Midday", local: 12 },
    { id: "dusk", label: "Dusk", local: 17.5 },
    { id: "night", label: "Night", local: 0 },
  ] as const;
  function setLocal(local: number) {
    const target = (local - 12) * 15;
    if (clock) {
      const base = wrapDeg(clock.hour_deg);
      // Forward from now when that fits on the slider, else back.
      let h = ((((target - base) / 15) % 24) + 24) % 24;
      if (h > 12) h -= 24;
      shift = Math.round(h * 4) / 4;
    } else hour = Math.max(-100, Math.min(100, target));
  }
  const nearTime = $derived(TIMES.find((t) => Math.min(Math.abs(localHour - t.local), 24 - Math.abs(localHour - t.local)) < 0.5)?.id ?? null);
  let flyU = $state(0);
  let playRateNow = $state(1);
  let flySpeed = $state.raw(NO_SPEED);
  /** How fast the film on this picture runs, as its speed mark shows it: 1 at true speed, or with no film running. */
  const filmSpeed = $derived(phase === "flying" ? flySpeed.rate : takeoff.flying ? takeoff.speed.rate : 1);

  // ── The table's view of this landing (the landing run-through) ──────────────────────────────
  // The GM's screen keeps the shell's copy up to date, a few times a second at most; nothing reaches the table until
  // the GM sends it ("Send this view"). A seat follows what arrives.
  let sentAt = 0;
  let sentKey = "";
  // The pose goes from the frame loop at most every 250 ms, but frames are drawn only when something changes: a change
  // whose one frame fell inside those 250 ms (the Lamps switch just after the hour moved) was never sent, and the seat
  // stayed dark (7 Dec 2026, run-through e2e). A skipped frame leaves one send for when the 250 ms are up.
  let trailing: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(trailing));
  function landingNow(): LandingShow | null {
    if (!site || !subject || !world) return null;
    const p = phase === "loading" ? "choose" : phase;
    return {
      system,
      body: subject.address,
      label: subject.label,
      site: { lat_deg: site.lat, lon_deg: site.lon, label: site.label },
      lander: flies(),
      ...(flownPick ? { design: flownPick.id } : {}),
      phase: p,
      flight_s: wantS,
      ...(p === "flying" ? { fly_u: Math.round(flyU * 1000) / 1000, film: { camera: filmPick, pace: pacePick, ...(alertPick === undefined ? {} : { alert: alertPick }), ...(filmTake ? { take: filmTake } : {}), ...(withoutPick.length ? { without: withoutPick } : {}), ...(directed ? { cut: sentCuts(directed) } : {}) } } : {}),
      ...(p === "down" ? { pose: roundPose({ x_m: walk.x, y_m: walk.y, yaw: walk.yaw, pitch: walk.pitch, drone, lamps, ...(below > 1 && caveForPlayers() ? { below_m: below } : {}), ...toldDrive(driven, standHere) }) } : {}),
      ...(p === "down" && takeoff.standing && !watching ? { launch: takeoff.show()! } : {}),
      ...(catching.show && !watching ? { arms: catching.show } : {}),
      ...(p === "down" && touched && !watching ? { rest: [Math.round(touched.rest.at_m[0] * 100) / 100, Math.round(touched.rest.at_m[1] * 100) / 100] as [number, number] } : {}),
      ...(p !== "choose" && !watching ? cargo.show() : {}),
      ...(p === "down" && nextThing.on && !watching ? { next: true as const } : {}),
      sea: seaHere ? seaRead : null,
      haze: hazeRead,
      ...(roughHere?.length ? { rough: roughHere } : {}),
      ...(soundAir ? { sound_air: soundAir.air } : {}),
      ...(siteWeather ? { weather: placeWeatherForPlayers(siteWeather, weatherAll) } : {}),
      hour_deg: Math.round(sunHour * 100) / 100,
      decl_deg: Math.round(sunDecl * 100) / 100,
      look,
      ...(plantsKey !== "|" ? { plants: plantsKey } : {}),
      ...(!watching && look === "true" ? { sky: others.forPlayers() } : {}),
      world: { ...worldNow!, ...(then ? {} : { sun_radius: roundTo(sunSine, 4) }), air: worldNow!.air ? { ...worldNow!.air, unknown_gases: [...worldNow!.air.unknown_gases] } : null },
      ...(then ? { then, then_air: thenAir } : {}),
      ...(ownModel ? { ship_model: ownModel } : {}),
      ...(ownFace ? { face: ownFace } : {}),
      ...(builtForPlayers.length ? { built: builtForPlayers } : {}),
      ...(worksForPlayers.length ? { works: worksForPlayers } : {}),
      works_at_s: worksReadAt,
      ...(Object.keys(damsForPlayers).length ? { dams: damsForPlayers } : {}),
    };
  }
  function publish(now: number, force = false) {
    const send = ctx?.workspace.sendLanding;
    if (!send) return;
    const l = landingNow();
    if (!l) return;
    // The flight's progress alone moves every frame; it is worth sending only every second or so.
    const { fly_u: down_u, ...rest } = l;
    const fly_u = down_u ?? l.launch?.fly?.u;
    const key = JSON.stringify(l.launch?.fly ? { ...rest, launch: { ...l.launch, fly: { ...l.launch.fly, u: 0 } } } : rest);
    if (!force && key === sentKey && (fly_u === undefined || now - sentAt < 1000)) return;
    sentKey = key;
    sentAt = now;
    // Plain data (no reactive proxies), as the wire and structuredClone want it.
    send(JSON.parse(JSON.stringify(l)) as Json);
  }
  // The choosing moments (a site, a lander, landing, taking off) go at once; the pose goes from the frame loop.
  $effect(() => {
    if (watching) return;
    void [cargo.has, cargo.letAt, cargo.leftAt, site, landerKey, phase, filmPick, pacePick, alertPick, filmTake, withoutPick, directed, world, sunHour, sunDecl, drone, look, seaRead, seaHere, hazeRead, roughHere, ownModel, ownFace, standHere, worksForPlayers, damsForPlayers, siteWeather, soundAir, weatherAll, plantsKey, takeoff.standing, takeoff.flying, takeoff.gone, takeoff.camera, takeoff.pace, catching.show];
    untrack(() => publish(pictureNow(), true));
  });

  // A seat: follow the GM's site, lander, moment and pose.
  $effect(() => {
    const l = show;
    if (!watching || !l) return;
    untrack(() => {
      if (!site || site.lat !== l.site.lat_deg || site.lon !== l.site.lon_deg) {
        site = { lat: l.site.lat_deg, lon: l.site.lon_deg, label: l.site.label };
        if (phase !== "choose") takeOff();
      }
      if (l.pose) {
        walk = { x: l.pose.x_m, y: l.pose.y_m, yaw: l.pose.yaw, pitch: l.pose.pitch };
        drone = l.pose.drone;
        lamps = !!l.pose.lamps;
        // The game master is driving: this screen rides along, from where it last heard the vehicle was.
        const d = l.pose.drive;
        if (!d) driven = null;
        else if (driven?.id !== d.id) driven = d;
      }
      if (l.phase === "choose" && (phase === "flying" || phase === "down")) takeOff();
      // Keep pace with the GM's flight: a second or more apart, jump to where the GM is.
      if (l.phase === "flying" && phase === "flying" && l.fly_u !== undefined && playedAt && Math.abs(flyU - l.fly_u) * flightS > (pace > 0 ? 1.5 : 0.05)) flyU = l.fly_u;
      if (l.phase === "down" && phase === "flying") toGround(l.pose);
    });
  });
  // Land once the seat's own descent is planned (it plans from the same site and lander as the GM's).
  $effect(() => {
    if (!watching || !show || !plan || !world || !tiles) return;
    const want = show.phase;
    untrack(() => {
      if ((want === "flying" || want === "down") && phase === "choose") void land().then(() => (want === "down" || show?.phase === "down") && phase === "flying" && toGround(show?.pose));
    });
  });
  // The walk keys held (keyboard and the pad): kept by the one camera controller's walk mode (STG5b).
  const NONE: ReadonlySet<string> = new Set();
  const held = { has: (k: string) => (groundStage?.control?.held() ?? NONE).has(k) };
  const WALK_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d"];
  /** The last frame's time while frames run on (0 after a pause, so a walk starting again does not leap). */
  let last = 0;
  const tok = (name: string) => (host ? getComputedStyle(host).getPropertyValue(name).trim() || getComputedStyle(host).color : "");

  function linear(hex: string): [number, number, number] {
    const n = parseInt(hex.replace("#", ""), 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.pow(v / 255, 2.2));
    const m = Math.max(...c, 1e-6);
    return [c[0]! / m, c[1]! / m, c[2]! / m];
  }

  let eyeNow = $state<[number, number, number]>([0, 0, 0]);
  /** The eye's height over the site's level, round the world's curve (far down the track the straight line is well under it). */
  const heightHere = $derived((eyeLevel(eyeNow, world?.radius_m ?? 1e9)?.height_m ?? eyeNow[2]) - siteZ);
  let headingNow = $state(90);
  // The head as last drawn (plain, not reactive): a change is told to the port.
  let headNow = $state.raw<[number, number]>([NaN, NaN]);
  /**
   * Frames run on while anything in the picture moves by itself: the flown descent, a walk (keys held), the sea's
   * waves and running rivers (on the picture's clock), and the baked ground still baking round the eye. Anything else
   * that changes the picture draws it once (`groundStage.invalidate()`, below) and it rests and sharpens.
   */
  function moving(): boolean {
    // The sea and the rivers go by the campaign's clock (timesAt): stopped, they are drawn still, and the picture comes to
    // rest. Counted as moving all the same, a coast was drawn again for ever and never sharpened (29 Dec 2026).
    // A film steps the clocks itself: between its pictures nothing moves, so each comes to rest and its edges are smoothed.
    if (phase === "down" && clockFilmed !== null && (starFilmed !== null || !starStirs)) return bakingNow;
    const on = phase === "flying" || takeoff.flying || rising || (phase === "down" && (cargo.letting(pictureNow()) || nextThing.moving(pictureNow()) || (starStirs && pictureWhole) || WALK_KEYS.some((k) => held.has(k)) || !!wheel?.moving || (flying && lifting > 0) || (watching && !!driven) || (!!seaNow && !stopped()) || floatSettles || (look === "true" && !!skyHere?.falls) || !!lightningHere || (!!faceOn && look === "true" && !reducedMotion()) || (landerLit && !calm && !stopped() && look === "true" && (landerShip?.belly?.lamps ?? landerShip?.lamps ?? []).some((l) => l.flash_s)) || (builtLit && !calm && !stopped() && look === "true" && stands.some((s) => !s.thing.wrecked && s.thing.model.lamps.some((l) => l.flash_s))) || (!stopped() && look === "true" && !!clip?.s.rivers?.some((r) => r.state === "flowing")) || bakingNow));
    if (!on) last = 0;
    return on;
  }
  // The diagram looks take the theme's colours: a change of theme draws them again.
  $effect(() => {
    if (!groundStage || typeof MutationObserver !== "function") return;
    const l = groundStage;
    const mo = new MutationObserver(() => l.invalidate());
    mo.observe(document.documentElement, { attributes: true });
    return () => mo.disconnect();
  });
  // The night sky comes in over up to a minute, faint stars last. Under a day's sky none of it shows, so there each part
  // only waits for the next frame, and the whole of it draws one: woken by each, a coast at noon went soft for a second or
  // two five or six times in its first minute (RTX 4070, 29 Dec 2026).
  const skyWakes = $derived(look === "true" && site && (world?.air?.zenith_depth[1] ?? 0) > 0.05 && sunDirection(site.lat, sunHour, sunDecl)[2] > 0.1 ? skyWhole : siteStars);
  // Its own sum, so stars still arriving by day do not run the picture again.
  const domeWakes = $derived(skyWakes === siteStars ? siteDome : null);
  // What the picture is drawn from: any change draws it again (frames that run on read the rest themselves).
  $effect(() => {
    void [phase, look, eruptions, shown.ev, shown.grade, shown.wire, shown.wireDetail, walk.x, walk.y, walk.yaw, walk.pitch, drone, hover, eyeM, sunHour, sunDecl, world, starLive, site, near, mid, far, plan, track, clockOfFilm, filmChoice, pace, flightS, openings, skyWakes, domeWakes, others.worlds, others.stills, others.eclipse, waveSlopes, airNow, auroraPlan, seaNow, seaOptics, lamps, landerH, landerShip, modelText, faceText, things, roughness, w, h, carry, placed, lightParts, ctx?.workspace.clock?.rate, takeoff.standing, takeoff.plan, takeoff.flying, takeoff.u];
    untrack(() => groundStage)?.invalidate();
  });
  // All read and laid for the date after the last frame of it was drawn: one more, so the page can say it is whole.
  $effect(() => {
    if (readyFor !== null && readyFor !== wholeAt && groundStill) untrack(() => groundStage)?.invalidate();
  });
  /** The sea's clock and the weather's at this moment (render() says why they are as they are). */
  /** Lamps flash at their own rate while the campaign's clock runs, and burn steady while it is stopped (Alex, 26 Dec 2026). While a craft flies down or up, time goes by: they flash. */
  const stopped = () => !watching && ctx?.workspace.clock?.rate === 0;
  const flashTimeAt = (now: number) => (stopped() && phase !== "flying" && !takeoff.flying ? null : timesAt(now)[1]);
  /** The time the last frame drew its rain and lightning at: a script that films reads when flashes will come. */
  let skyAt_s = 0;
  let bell_k = 0;
  function timesAt(now: number): [number, number] {
    if (clockFilmed !== null) return [clockFilmed, clockFilmed];
    const clk = watching ? null : (ctx?.workspace.clock ?? null);
    const seaT = clk ? clockAt(clk, now) : now / 1000;
    const seaTime = seaT - Math.floor(seaT / SEA_WRAP_S) * SEA_WRAP_S;
    // Rain and lightning keep to the clock at its true pace. When it runs faster or stands still they take the page's: a
    // storm sped up would flicker, and one held still is drops hanging in the air.
    return [seaTime, clk && clk.rate !== 0 && Math.abs(clk.rate) <= 1.5 ? seaTime : now / 1000];
  }

  /** The craft at a second of its flight: its base on the drawn ground's own height, where it heads and which way up. */
  let craft: { at: [number, number, number]; heading: [number, number, number]; up: [number, number, number]; velocity: [number, number, number] } | null = null;
  function craftAt(t: number, rest: [number, number] = touchdownNow()?.rest.at_m ?? [0, 0]): NonNullable<typeof craft> {
    const R = world!.radius_m;
    const top = heightFar(0, 0);
    // On a raised pad it comes down on the pad's top, not on the ground under it.
    const pad = (armsZ() ?? slabTop(rest[0], rest[1])) - heightFar(rest[0], rest[1]);
    // It comes down where it will stand (LR7: beside the aim when that spot was too steep): it moves across from 1,500 m
    // up and is over the spot by 100 m, so the last of the way is straight down and it does not lean as it lands.
    const at = (s: number): [number, number, number] => {
      const p = { ...flownAt(track, s) };
      const alt = Math.hypot(p.x, p.y, p.z + R) - R - siteZ;
      const across = Math.min(1, Math.max(0, (1500 - alt) / 1400));
      const near01 = across * across * (3 - 2 * across);
      const [x, y] = [p.x + rest[0] * near01, p.y + rest[1] * near01];
      const under = heightFar(x, y);
      // Never under the drawn ground: the kernel flies down to its own coarser ground (Kala Patthar, 18 m).
      return [x, y, flownEyeZ(p.z, siteZ, top, Number.isFinite(under) ? under - curveDrop(Math.hypot(x, y), R) : Number.NaN, 0) + (pad > 0 ? pad * near01 : 0)];
    };
    const h = 0.5;
    const end = track[track.length - 1]!.t_s;
    const [a, b] = [at(Math.max(track[0]!.t_s, t - h)), at(Math.min(end, t + h))];
    const dt = Math.max(1e-3, Math.min(end, t + h) - Math.max(track[0]!.t_s, t - h));
    const velocity: [number, number, number] = [(b[0] - a[0]) / dt, (b[1] - a[1]) / dt, (b[2] - a[2]) / dt];
    const p = at(t);
    if (flip) {
      const over = upAt(p, R);
      const top = flipUp(velocity, over, [1, 0, 0], Number(plan?.lander["lift_to_drag"] ?? 0), flipTurn(t, litAt, flip.s));
      // It turns about its middle, which keeps to the way down.
      const half = landerH / 2;
      return { at: [0, 1, 2].map((k) => p[k]! + (over[k]! - top[k]!) * half) as [number, number, number], heading: [1, 0, 0], up: top, velocity };
    }
    const nose = telemetryAt(flightTel, t).nose_up_deg;
    if (nose !== undefined && lies) {
      // Drawn from its tail up, so its nose is its top: its main wheels are on the way down, and it turns about them.
      const over = upAt(p, R);
      const top = gliderNose(velocity, over, [1, 0, 0], nose);
      const { main_m, under_m } = landerShip?.wheels ?? { main_m: landerH / 2, under_m: 0 };
      const back = onCraft([0, 0, 0], over, top, 1, 0);
      return { at: [0, 1, 2].map((k) => p[k]! + back[k]! * under_m - top[k]! * main_m) as [number, number, number], heading: [1, 0, 0], up: top, velocity };
    }
    // The track is laid from the west: it heads east, level where it is.
    return { at: p, heading: [1, 0, 0], up: craftUp(velocity, upAt(p, R), bellyDown ? Number(plan?.lander["lift_to_drag"] ?? 0) : 0), velocity };
  }
  /** Whoever holds the ground's camera now (ground-hand.ts): where they had it a little ago, and how far through the shot they are. */
  function handNow(t: number, stand: [number, number, number]) {
    const size = landerSize || 3;
    const h = handAt(clockOfFilm, cuts, flightTel, flyU, flightS, size, filmChoice !== "film");
    const middle = (s: number) => {
      const c = craftAt(Math.max(h.on_t_s, s)).at;
      return [c[0], c[1], c[2] + (landerShip?.belly ? landerH : size) / 2] as [number, number, number];
    };
    const [a, b] = [0.2, 0.55].map((ago) => middle(filmTime(clockOfFilm, Math.min(1, Math.max(0, flyU + (rested_s - ago) / flightS)))));
    const found = middle(h.on_t_s);
    return { at_s: flyU * flightS + rested_s, since_s: h.since_s + rested_s, pull_s: h.pull_s + rested_s, found_m: Math.hypot(found[0] - stand[0], found[1] - stand[1], found[2] - stand[2]), behind: [0, 1, 2].map((k) => (a![k]! + b![k]!) / 2) as [number, number, number], kick: Math.max(blastKick(blastAt, t), rested_s > 0 ? 0.5 * Math.exp(-rested_s / 0.3) : 0), ...(calm ? { still: true } : {}) };
  }
  /** Where the ground's own camera stands beside the landing place, at eye height: well back, to see it come down. */
  function standBy(): [number, number, number] {
    const by = armsHeld && catching.watch(shipsPack?.palette);
    if (by) return [by[0], by[1], groundAt(by[0], by[1]).z + eyeM];
    const at = touchdownNow()?.rest.at_m ?? [0, 0];
    const [a, b] = [track[0], track[track.length - 1]];
    const deck = deckHere && Math.hypot(deckHere.at_m[0] - at[0], deckHere.at_m[1] - at[1]) <= 1 ? deckHere.deck.radius_m : 0;
    // On the open ground about the place where there is some, else back along its track or among whatever grows.
    const open = a && b ? standToWatch(wornHere, [at[0], at[1]], [b.x - a.x, b.y - a.y], landerSize, deck > landerSize + 2 ? deck : undefined) : null;
    const [x, y] = open ?? standBack(Math.max(45, landerShip?.belly ? 5 * landerSize : 12 * landerH));
    const slab = slabTop(x, y);
    // From the ground beside a raised pad its edge would hide the craft: the camera is held over it.
    const pad = deck ? slabTop(at[0], at[1]) : Number.NaN;
    const [on, over] = [slab, pad].map((z) => (Number.isFinite(z) ? z : -Infinity)) as [number, number];
    return [x, y, Math.max(groundAt(x, y).z, on, over) + eyeM];
  }
  /** A way of looking turned a little to its right and up, radians. */
  function turned(f: [number, number, number], up: readonly [number, number, number], right: number, raise: number): [number, number, number] {
    if (!right && !raise) return f;
    const side = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
    const v = [0, 1, 2].map((k) => f[k]! + side[k]! * right + up[k]! * raise) as [number, number, number];
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  /** The eye and the way it looks at this moment: along the descent, or where the walk (or the GM's) stands. */
  function poseAt(now: number): { eye: [number, number, number]; fwd: [number, number, number] } | null {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    // Asked each frame, walking or not, so time spent at a wheel is not walked afterwards.
    const keyed = groundStage?.control?.walked();
    if (!near || !world || w === 0 || h === 0 || (phase !== "flying" && phase !== "down")) return null;
    let eye: [number, number, number];
    let fwd: [number, number, number];
    let driving: ReturnType<typeof driveStep> = null;
    if (rising && track.length) {
      flyT = cargo.upAt(now, track[0]!.t_s, track[track.length - 1]!.t_s);
      craft = craftAt(flyT);
      if (watchesUp && !watching && craft && walk.yaw === watchesUp.yaw && walk.pitch === watchesUp.pitch) {
        const [e, n] = [craft.at[0]! - walk.x, craft.at[1]! - walk.y];
        const off = Math.hypot(e, n);
        if (off > 2) {
          walk.yaw = Math.atan2(n, e);
          walk.pitch = Math.max(-0.5, Math.min(1.2, Math.atan2(craft.at[2]! + landerH / 2 - groundAt(walk.x, walk.y).z - eyeM, off)));
          watchesUp = { yaw: walk.yaw, pitch: walk.pitch };
        }
      } else watchesUp = null;
    }
    if (phase === "flying" && track.length) {
      // The film played on by the time watched since the last frame (a hidden tab's gap is not played).
      const watched_s = playedAt && pace > 0 ? Math.min(2, (now - playedAt) / 1000) : 0;
      if (playedAt) flyU = playOn(clockOfFilm, flyU, Math.min(2, (now - playedAt) / 1000), flightS, pace);
      playedAt = now;
      const t = filmTime(clockOfFilm, flyU);
      const cut = cutAt(cuts, t);
      const camera = filmChoice === "film" ? (cut?.cut.shot.camera ?? "window") : filmChoice === "screen" ? "window" : filmChoice;
      const screen = filmChoice === "screen" || (filmChoice === "film" && !!cut?.cut.shot.screen);
      const id = filmChoice === "film" ? (cut?.cut.shot.id ?? "") : filmChoice;
      if (id !== shotOn.id || camera !== shotOn.camera || screen !== shotOn.screen) shotOn = { id, camera, screen };
      const steady = craftAt(t);
      const felt = rideAt(ride, plan?.descent.telemetry ?? [], t);
      if (felt.swing_s > 0) swung += (2 * Math.PI * watched_s) / felt.swing_s;
      shaken_s += watched_s;
      const [sx, sy] = filmShake(felt.jolt_g, shaken_s);
      // Still where motion is reduced.
      const rock = calm ? { pitch: 0, roll: 0 } : rockNow(felt, swung);
      // Lying along its heading, it rocks about what is square to both: the way its back faces.
      const back: [number, number, number] = flip || lies ? [-steady.up[2], 0, steady.up[0]] : steady.heading;
      craft = { ...steady, up: rocked(steady.up, back, steady.up, rock) };
      const stand = standBy();
      const seen = filmView(camera, { ...(camera === "ground" ? { hand: handNow(t, stand) } : {}), at: craft.at, height_m: landerSize || 3, ...(lies ? { at: onCraft(craft.at, craft.up, craft.up, 0, landerH / 2), mid_m: 0, windscreen: onCraft(craft.at, craft.up, craft.up, 0, landerH) } : {}), ...(landerShip?.belly ? { mid_m: landerH / 2, windscreen: onCraft(craft.at, craft.heading, craft.up, ...landerShip.belly.bow) } : {}), heading: craft.heading, radius_m: world.radius_m, stand, ground: heightFar }, shotShare(filmChoice, cut, flyU), filmChoice === "film" ? (cut?.cut.shot.angle ?? 0) : 0);
      // The ship's screen keeps the landing site in its picture (RG1).
      const rest: [number, number] = screen ? (touchdownNow()?.rest.at_m ?? [0, 0]) : [0, 0];
      const comesDown = craftAt(track[track.length - 1]!.t_s, rest).at;
      const v = screen ? displayView(seen, comesDown, world.radius_m) : seen;
      // From the window the whole view turns with the hull. A jolt rattles what flies with the craft, never the ground's own camera.
      const aboard = camera === "window";
      const turn = (d: [number, number, number]) => (aboard ? rocked(d, steady.heading, v.up, rock) : d);
      const viewUp = turn(v.up);
      eye = v.eye;
      fwd = camera === "ground" || calm ? turn(v.forward) : turned(turn(v.forward), viewUp, sx, sy);
      filmLens = { eye, fwd, up: viewUp, fov_deg: v.fov_deg, ...(screen ? { screen: { at_s: now / 1000, site: comesDown, rest } } : {}) };
      flyT = t;
      const rate = playRate(clockOfFilm, flyU, flightS, pace);
      if (Math.abs(rate - playRateNow) > 0.05 * playRateNow || (rate === 0) !== (playRateNow === 0)) playRateNow = rate;
      flySpeed = speedShown(flySpeed, rate, now / 1000, id);
      // Seen from the ground she is watched a little longer: cut at the touch, the landing had no end.
      const rests = flyU < 1 ? 0 : rested_s + watched_s;
      if (rests !== rested_s) rested_s = rests;
      if (flyU >= 1 && (camera !== "ground" || rests >= RESTS_S)) (toGround(), (flewDown = true));
    } else if (takeoff.flying && takeoff.scene && takeoff.plan) {
      // A player's screen is told to watch before its own kernel has worked the climb out.
      const v = takeoff.pose(now, w / h, heightFar, (clipLiving?.kinds ?? []).reduce((t, k) => (k.part === "tall" ? Math.max(t, k.height_m) : t), 0))!;
      eye = v.eye;
      fwd = v.forward;
      filmLens = { eye, fwd, up: v.up, fov_deg: v.fov_deg };
    } else if (driven && ((step) => (driving = step))(driveStep(dt))) {
      ({ eye, fwd } = driving!);
    } else if (watching) {
      const gz = groundAt(walk.x, walk.y).z;
      if (!Number.isFinite(feet)) feet = gz;
      lookAhead(walk.x, walk.y, [0, 0]);
      const under = show?.pose?.below_m;
      feet = drone ? gz : under ? standAt(solids, walk.x, walk.y, gz - under, gz) : standAt(solids, walk.x, walk.y, feet, gz, Infinity);
      eye = [walk.x, walk.y, feet + (drone ? 40 : eyeM)];
      fwd = [Math.cos(walk.pitch) * Math.cos(walk.yaw), Math.cos(walk.pitch) * Math.sin(walk.yaw), Math.sin(walk.pitch)];
    } else {
      const speed = (hover !== null ? (hover < eyeM ? (1.4 * hover) / eyeM : Math.max(14, hover / 4)) : drone ? 14 : 1.4) * (held.has("Shift") ? 4 : 1);
      // By how long each key was down, not by the frames drawn: on a slow picture a short press still walks. A pause longer
      // than a second is not walked through, and no single step is longer than a tenth of one, so no wall is stepped over.
      const down = (a: string, b: string) => Math.min(1, Math.max(keyed?.get(a) ?? 0, keyed?.get(b) ?? 0));
      const turns = down("ArrowLeft", "a") - down("ArrowRight", "d");
      const ahead = down("ArrowUp", "w") - down("ArrowDown", "s");
      if (!Number.isFinite(feet)) feet = groundAt(walk.x, walk.y).z;
      // The walk ends at the ground's edge; someone put down past it walks on from there, never pulled back in.
      const edge = (to: number, from: number, m: number) => Math.max(m - Math.max(WALK_HALF, m - from), Math.min(m + Math.max(WALK_HALF, from - m), to));
      lookAhead(walk.x, walk.y, [Math.cos(walk.yaw) * speed * ahead, Math.sin(walk.yaw) * speed * ahead]);
      const steps = Math.ceil(Math.max(Math.abs(turns), Math.abs(ahead)) / 0.1);
      for (let i = 0; i < steps; i++) {
        walk.yaw += (1.4 * turns) / steps;
        if (!ahead) continue;
        const nx = edge(walk.x + (Math.cos(walk.yaw) * speed * ahead) / steps, walk.x, middle[0]);
        const ny = edge(walk.y + (Math.sin(walk.yaw) * speed * ahead) / steps, walk.y, middle[1]);
        // Into a cave the walk follows its floor (dropping in at an opening); a wall higher than a step stops it.
        const to = drone ? groundAt(nx, ny).z : standAt(solids, nx, ny, feet, groundAt(nx, ny).z);
        // Standing rock is gone round, or under where it clears a body; a cliff is not walked up.
        if (drone || !solids.length || (to - feet <= CLIMB_M && !blockedAt(solids, nx, ny, feet))) ((walk.x = nx), (walk.y = ny), (feet = to));
      }
      const gz = groundAt(walk.x, walk.y).z;
      feet = drone || (hover ?? 0) > eyeM || !solids.length ? gz : standAt(solids, walk.x, walk.y, feet, gz);
      const b = Math.max(0, Math.round(gz - feet));
      // Going under, a hand lamp comes on: past the daylight a cave is as dark as it really is. Coming out it goes off again.
      if (b > 1 !== below > 1) {
        if (b > 1 && !carry && !drone) [carry, lampForCave] = [true, true];
        else if (b <= 1 && lampForCave) [carry, lampForCave] = [false, false];
      }
      if (b !== below) below = b;
      eye = [walk.x, walk.y, hover === null ? feet + (drone ? 40 : eyeM) : hover > eyeM ? gz + hover : overStones(walk.x, walk.y, feet, gz) + hover];
      fwd = [Math.cos(walk.pitch) * Math.cos(walk.yaw), Math.cos(walk.pitch) * Math.sin(walk.yaw), Math.sin(walk.pitch)];
    }
    const headTurned = walk.yaw !== headNow[0] || walk.pitch !== headNow[1];
    const stepped = eye.some((x, i) => x !== eyeNow[i]);
    if (stepped) eyeNow = eye;
    if (headTurned) headNow = [walk.yaw, walk.pitch];
    // A walk step or a key's turn moved the camera outside the controller: the port tells its listeners (once drawn).
    if ((stepped || headTurned) && phase === "down") groundStage?.moved();
    if (!watching && now - sentAt > 250) publish(now);
    else if (!watching && trailing === undefined)
      trailing = setTimeout(() => {
        trailing = undefined;
        publish(pictureNow());
      }, 260 - (now - sentAt));
    const heading = ((90 - (Math.atan2(fwd[1], fwd[0]) * 180) / Math.PI) % 360 + 360) % 360;
    if (heading !== headingNow) headingNow = heading;
    return { eye, fwd };
  }
  /** The drawn ground's height anywhere it is drawn (the baked ground, else the near, middle or far ground), NaN beyond. */
  function heightFar(x: number, y: number): number {
    if (!near || !far) return Number.NaN;
    if (!onPatch(far, x, y)) return Number.NaN;
    const p = patchAt(x, y);
    const b = clip && (p === near || p === ahead) ? clip.heightAt(x, y) : Number.NaN;
    return Number.isFinite(b) ? b : patchPoint(p, x, y).z;
  }
  /** No GPU: the ground's lines (the stage's plain picture). */
  function paintGround(g: CanvasRenderingContext2D, f: StageFrame) {
    const p = poseAt(f.now);
    if (p) drawLines(g, f.dpr, p.eye, p.fwd);
  }
  /** The green screen's colours, and its look: the filled Wireframe chosen, else Flat lit (never Lines or Vector: a vector screen has no scan lines). */
  const screenWire = $derived<"flat" | "flat-lit">(shown.wire === "flat" ? "flat" : "flat-lit");
  /** How much longer the picture is exposed under the deck, coming in as the eye goes down through it. */
  function deckExposed(eye_z: number, top_over_clear: number, glow_over_clear = 0): number {
    // Under a cave's roof the sky's cover darkens nothing the eye sees.
    if (roofed) return 1;
    const d = skyHere?.deck;
    const under = d ? Math.min(1, Math.max(0, (d.top_m - eye_z) / Math.max(1, d.top_m - d.base_m))) : 1;
    return Math.pow(deckExposure(skyHere, top_over_clear, glow_over_clear), under);
  }
  /** The craft's daylight and what glows on it now. */
  function craftGlow() {
    const t = tel;
    const star = world?.host_lsun && world.orbit_m ? { t_k: world.star_k, r_m: world.sun_radius, d_m: 1 } : null;
    return craftLight(t?.heat_w_cm2 ?? 0, (t?.thrust ?? 0) * burnNow(), star, exhaust);
  }
  /** How wide its parachute is now, metres: the small one first, then the main, each filling as the kernel fills it. */
  function chuteNow(): number {
    if (tel?.phase !== "parachute" || !plan) return 0;
    const from = (kind: string) => plan!.descent.events.find((e) => e.kind === kind)?.t_s ?? Infinity;
    const [small, main] = [from("drogue"), from("chute")];
    const c = plan.lander[flyT >= main ? "chute" : "drogue"] as { area_m2?: number; fill_s?: number } | undefined;
    return chuteRadius(c?.area_m2 ?? 0) * Math.min(1, Math.max(0.05, (flyT - (flyT >= main ? main : small)) / Math.max(0.1, c?.fill_s ?? 4)));
  }
  /** How far down its engines and feet are, 0 to 1: they swing for three seconds, are down half a second before the engines light, and stay down. */
  function enginesDown(): number {
    return litAt === null ? 0 : Math.min(1, Math.max(0, (flyT - (litAt - 3.5)) / 3));
  }
  /** Her engines' bells: hot while they burn, then cooling by their own glow for as long as anyone watches (landing-film.ts `bellNow`). */
  function bellsNow(now: number): number {
    if (litAt === null || !flightTel.length || (phase !== "flying" && !(phase === "down" && flewDown))) return 0;
    const end = flightTel[flightTel.length - 1]!;
    if (rising) return bellNow(tel?.thrust ?? 0, 10, 0);
    const down_s = phase === "down" ? (now - downAt) / 1000 : rested_s;
    const thrust = phase === "flying" && !(rested_s > 0) ? (tel?.thrust ?? 0) : end.thrust;
    return bellNow(thrust, (phase === "flying" ? flyT : end.t_s) - litAt, down_s - WINDS_DOWN_S);
  }
  /** A craft that came down on a liquid, as it lies there now: going under and coming up, over, and then with the waves. */
  const riding = new Riding();
  let floatSettles = false;
  function floatsNow(at: readonly [number, number], now: number): { at_m: [number, number]; ground_m: number; up: readonly [number, number, number] } | null {
    const s = phase === "down" ? plan?.splash : undefined;
    floatSettles = false;
    if (!s || !site || !subject || armsHeld) return null;
    const toward = ((90 - landerTurn) * Math.PI) / 180;
    const lean = s.rest?.lean_deg ?? 0;
    const sea = seaDrawn ? { trains: seaTrains, tide_m: seaDrawn.tide_m, time_s: timesAt(now)[0] } : null;
    const ride = sea && s.rest ? riding.at(reads?.floatCraft?.bind(reads), { system, body: subject.address, lat_deg: site.lat, lon_deg: site.lon }, s.hull, lean, sea, at[0], at[1], Math.abs(Math.sin((lean * Math.PI) / 180)) > 0.5 ? toward : undefined) : null;
    const p = liesAfloat(s, flewDown ? (now - downAt) / 1000 : Infinity, groundZ(at[0], at[1]) + (sea?.tide_m ?? 0), at, toward, ride);
    floatSettles = !!p && !p.settled;
    // A belly lander's shape lies as it is: only its height is the liquid's.
    if (p && landerShip?.belly) return { at_m: [at[0], at[1]], ground_m: p.foot[2] + s.hull.mass_at_m * p.up[2] - landerH / 2, up: [0, 0, 1] };
    return p && { at_m: [p.foot[0], p.foot[1]], ground_m: p.foot[2], up: p.up };
  }
  /** Every boat and dock on the drawn sea goes with its waves and its tide, as the kernel says that hull does (FL5). One aground, or on a river, keeps still. */
  const boats = new Map<string, { ride: Riding; hull: ReturnType<typeof kernelHullOf>; of: BuiltThing["model"]; set: string; lifted?: Ridden; level_m?: number }>();
  function rideBuilt(now: number) {
    if (!gpu || !near || !site || !subject || !seaDrawn) return void boats.clear();
    const sea = { trains: seaTrains, tide_m: seaDrawn.tide_m, time_s: timesAt(now)[0] };
    for (const { thing: t, stand } of stands) {
      const h = t.wrecked ? undefined : t.model.floats;
      const l = h && liquidOfPatch(near, ...t.at_m);
      if (!h || !l) continue;
      if (weighs?.kg_m3 && draughtOf(h, weighs.kg_m3) > l.depth_m + sea.tide_m) continue;
      let b = boats.get(t.id);
      if (b?.of !== t.model) boats.set(t.id, (b = { ride: new Riding(), hull: kernelHullOf(t.name || t.id, h, t.model.bounds), of: t.model, set: "" }));
      const toward = Math.atan2(stand.axes[0][1]!, stand.axes[0][0]!);
      const r = b.ride.at(reads?.floatCraft?.bind(reads), { system, body: subject.address, lat_deg: site.lat, lon_deg: site.lon }, b.hull, 90, sea, t.at_m[0], t.at_m[1], toward) ?? { rise_m: 0, east: 0, north: 0 };
      const lifted = { ...r, rise_m: r.rise_m + sea.tide_m };
      (b.lifted = lifted), (b.level_m = l.level_m);
      // A centimetre, and a thousandth of a radian: less than that is not worth a new shadow pass.
      const set = `${standsDrawn}|${Math.round(lifted.rise_m * 100)}|${Math.round(r.east * 1000)}|${Math.round(r.north * 1000)}`;
      if (set === b.set) continue;
      b.set = set;
      gpu.moveBuilt(t.id, ridden(stand, lifted, l.level_m, t.at_m));
    }
  }
  /** A craft down on a floating deck goes with it, from the moment it is down. */
  function onDeckNow(at: readonly [number, number], base_m: number, now: number): ReturnType<typeof floatsNow> {
    const d = phase === "down" && deckHere?.floats ? deckHere : null;
    const b = d && boats.get(d.floats!);
    if (!b?.lifted) return null;
    const s = ridden({ origin: [at[0], at[1], base_m], axes: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], foundation_m: 0 }, eased(b.lifted, flewDown ? Math.min(1, (now - downAt) / 2000) : 1), b.level_m!, d!.at_m);
    return { at_m: [s.origin[0]!, s.origin[1]!], ground_m: s.origin[2]!, up: s.axes[0] as [number, number, number] };
  }
  function flyLander(c: NonNullable<typeof craft>, lights: boolean, sun: readonly number[]) {
    // Set again on the ground, whatever it was.
    landerSet = restSet = "-";
    const g = craftGlow();
    const lampH = landerHeightOf(plan!.lander.mass_kg);
    gpu!.setLander({
      at_m: [c.at[0], c.at[1]],
      ground_m: c.at[2],
      heading_deg: turnNow(),
      height_m: landerH,
      ship: landerShip,
      dress: stockDress,
      lamp_m: LAMP_DISC * lampH,
      lights: lights && (tel?.altitude_m ?? 0) < 3000,
      lamp: landerLamp,
      // Her crew fly by night with the cabin lights down.
      room: roomLight(cabinNits(((u) => u[0]! * sun[0]! + u[1]! * sun[1]! + u[2]! * sun[2]!)(upAt(c.at, world!.radius_m)))),
      face: faceOn,
      flight: { up: c.up, ...(lies || (flip && flipTurn(flyT, litAt, flip.s) < 1) ? { on_belly: true } : {}), ...(highEngines && (tel?.altitude_m ?? Infinity) < highEngines.from_m ? { on_high: true } : {}), ...(turning ? { blades_turn: true } : {}), legs_out: (tel?.speed_m_s ?? 0) < 150, wheels_out: wheelsOut(flyT, touchedAt), engines_down: enginesDown(), chute_m: chuteNow(), face: g.face, face_k: g.face_k, sheath: g.sheath, flame: g.flame, flame_long: Math.min(1.8, Math.max(0.75 * windsDown(rested_s), burnNow())), t_s: skyAt_s },
    });
  }
  /** A craft that rolled out stands as its flight left it: along its way, on its belly's side. */
  function rolledOut() {
    const c = craftAt(track[track.length - 1]!.t_s);
    const none: [number, number, number] = [0, 0, 0];
    return { at_m: [c.at[0], c.at[1]] as [number, number], ground_m: c.at[2], flight: { up: c.up, on_belly: true, legs_out: false, wheels_out: 1, engines_down: 0, chute_m: 0, face: none, sheath: none, flame: none, t_s: 0 } };
  }
  /** The window for this frame: the fire past it, and what runs on it under the cloud. */
  function windowNow(eye: readonly [number, number, number], time_s: number) {
    const d = skyHere?.deck;
    // Wet in the cloud too: its drops are what the glass sweeps up.
    const inWet = d ? eye[2] < d.top_m : true;
    return { glow: craftGlow().sheath, wet: inWet && skyHere?.falls ? wetness(skyHere.falls) : 0, airspeed_m_s: tel?.speed_m_s ?? 0, t_s: time_s };
  }
  /** The way the sky's pole stands from the site, which the star's own pole is drawn along. */
  const poleHere = $derived<[number, number, number]>([0, Math.cos(((site?.lat ?? 0) * Math.PI) / 180), Math.sin(((site?.lat ?? 0) * Math.PI) / 180)]);
  /** The ground's own light at the date shown: a world hot enough glows (hot-glow.ts), in the drawing's units. */
  const glowNow = $derived.by<[number, number, number] | null>(() => {
    return world && then ? glowOf(world.t_k) : null;
  });
  /** The light of something at a temperature beside this world's day, in the drawing's units; null where it gives the eye none. */
  function glowOf(t_k: number): [number, number, number] | null {
    if (!world) return null;
    const g = hotGlow(t_k, { t_k: world.star_k, r_m: world.sun_radius, d_m: 1 });
    if (!g) return null;
    const c = linear(thermalColour(world.star_k, world.star_left));
    const white = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / Math.PI;
    return [g.rgb[0] * white, g.rgb[1] * white, g.rgb[2] * white];
  }
  /** LB1: the dust under the engines as it comes down, and while it settles after (moving pictures only). */
  function dustHere(now: number) {
    if (!raises || !world || !plan || calm || (deckHere && phase === "down")) return null;
    const down = (phase === "down" && !rising) || rested_s > 0;
    const since = phase === "down" ? (now - downAt) / 1000 : rested_s;
    if (phase === "down" && !rising && !(flewDown && since >= 0)) return null;
    const at = down ? touchdownNow()?.rest.at_m : craft && [craft.at[0], craft.at[1]];
    if (!at || (!down && !(tel && tel.thrust > 0))) return null;
    const z = groundAt(at[0]!, at[1]!).z;
    const height = down ? 0 : Math.max(0, craft!.at[2] - z);
    const d = dustNow(raises, [at[0]!, at[1]!, z], world.pressure_bar > 0, height, down ? plan.descent.outcome.touchdown_m_s : Math.max(0.5, -craft!.velocity[2]), since);
    return d && { now: d, albedo: clip?.colourAt(at[0]!, at[1]!) ?? ([0.12, 0.12, 0.12] as const), time_s: down ? flightTel[flightTel.length - 1]!.t_s + since : flyT };
  }
  /** GD2: the flames over the plants round the site, while what the heat has just killed burns (gpu-fire.ts); laid once for a ground. */
  let flames: { over: Patch; laid: Flame[] } | null = null;
  function fireNow(time_s: number) {
    if (!thenAir?.burning || phase !== "down" || !near) return null;
    const light = glowOf(PLANT_FIRE_K);
    if (!light) return null;
    if (flames?.over !== near) {
      const p = near;
      const reach = NEAR_HALF - p.step_m;
      const share = (x: number, y: number) => (Math.max(Math.abs(x), Math.abs(y)) < reach ? (patchPoint(p, x, y).plants?.[3] ?? 0) / 255 : 0);
      // A flame stands about as tall as what it burns; low cover burns waist high and more.
      flames = { over: p, laid: flamesOver(share, (x, y) => groundAt(x, y).z, Math.min(12, Math.max(2, 0.3 * (clipLiving?.canopy_max_m ?? 0)))) };
    }
    return { flames: flames.laid, light, time_s };
  }
  $effect(() => {
    const key = starLiveKey;
    if (!key) return void ((starLive = null), (starFor = ""));
    const { a, given } = untrack(() => ({ a: worldNow!.star!, given: starGiven(scene!, worldNow!.star!) }));
    const kept = keptStar(key);
    if (kept) return void ((starLive = typeof kept === "string" ? null : kept), (starFor = key));
    starLive = carriedStar(untrack(() => starLive), a, given);
    let off = false;
    const wait = setTimeout(() => {
      void readLiveStar(ctx!.session as unknown as StarReader, untrack(() => system), a, given).then((r) => {
        keepStar(key, r);
        if (!off) ((starLive = typeof r === "string" ? null : r), (starFor = key));
      });
    }, STAR_SETTLE_MS);
    return () => ((off = true), clearTimeout(wait));
  });
  const STAR_PICTURES_PER_S = 10;
  /** How high the picture the star was last drawn in is, px. */
  let starSeenH = $state(0);
  /** In a look ahead, where nothing is watched at its true pace, a cell of a star big enough to show them lives this long, s. */
  const CELL_LIVES_S = 1.4;
  /** How fast the star lives in the picture: with the campaign's clock, as seen from space, or sped up in a look ahead. */
  const starRate = $derived.by(() => {
    if (watching || !starLive || !world) return 0;
    const own = ctx?.workspace.clock?.rate ?? 0;
    const c = starLive.activity.convection as { granule_lifetime_s?: number; granules_across?: number } | null | undefined;
    const shows = !!c?.granules_across && granulesShow(c.granules_across, (2 * Math.asin(world.sun_radius) * starSeenH) / LAND_FOV);
    return then && !calm && shows ? Math.max(own, Number(c?.granule_lifetime_s ?? 0) / CELL_LIVES_S) : own;
  });
  /** Where the star's own time stands, kept between pictures of it so no change of pace makes it jump. */
  let starAt = { now: 0, s: 0 };
  function starTime(now: number): number {
    if (starFilmed !== null) return starLive!.age_s + starFilmed * Number((starLive!.activity.convection as { granule_lifetime_s?: number } | null | undefined)?.granule_lifetime_s ?? 0);
    const dt = now - starAt.now;
    if (dt < 0 || dt >= 1000 / STAR_PICTURES_PER_S - 1) starAt = { now, s: starAt.s + (Math.max(0, Math.min(dt, 1000)) / 1000) * starRate };
    return starLive!.age_s + starAt.s;
  }
  /** Whether its cells turn over fast enough to be seen to. */
  const starStirs = $derived.by(() => {
    const life = Number((starLive?.activity.convection as { granule_lifetime_s?: number } | null | undefined)?.granule_lifetime_s ?? 0);
    return !calm && look === "true" && life > 0 && Math.abs(starRate) > life / 1000;
  });
  const starPaceSays = $derived(then && starStirs && starRate > (ctx?.workspace.clock?.rate ?? 0) ? `${starName}'s surface is shown sped up: each second is ${spanWords(starRate)} of its boiling.` : "");
  /** Its face for this frame, as wide as the disc is drawn. */
  function starFaceNow(f: StageFrame) {
    if (!starLive || !world) return null;
    if (starSeenH !== f.css_h) starSeenH = f.css_h;
    const t = starTime(f.now);
    const px = (2 * Math.asin(sunSine) * f.css_h) / LAND_FOV;
    const { face } = liveFace(`land:${starLive.address}`, starLive, { px, t, clock: starRate, ...(starFilmed === null ? { span: starRate / STAR_PICTURES_PER_S, calm } : { span: 0, calm: false, fine: true }) });
    return { key: `${face.key}:${face.version}`, width: face.width, data: face.data, disc: face.disc, round: face.round };
  }
  /** One frame of the ground on the stage's renderer; `rest` while it sharpens (True). */
  function drawGround(f: StageFrame, rest: RestStep | null): boolean | "part" | "held" {
    const now = f.now;
    const p = gpu ? poseAt(now) : null;
    if (!p || !gpu || !world) return false;
    const { eye, fwd } = p;
    // The eye over the ground under it, for what the air and the cloud do to the light there.
    const over = eyeLevel(eye, world.radius_m);
    const eyeL: [number, number, number] = over ? [eye[0], eye[1], over.height_m] : eye;
    const lens = phase === "flying" || takeoff.flying ? filmLens : null;
    // The ship's own screen (Alex, 19 Dec 2026): the filled Wireframe in green, whatever style the rest is in.
    const screen = (phase === "flying" && shotOn.screen) || (takeoff.flying && climbOn);
    const lookNow = screen ? "wireframe" : look;
    const wireNow = screen ? screenWire : shown.wire;
    const sun = sunDirection(site!.lat, sunHour, sunDecl);
    const sunL = over ? over.turn(sun) : sun;
    const air = world.air;
    // At rest the controller hands its still passes ("still"), but the baked ground keeps the moving tier's size: a new
    // size is a new mesh, shaders and a fresh bake and rock scatter, a 420 to 510 ms frame each time the eye stopped and
    // rocks gone until it moved (RTX 4070 trace, 12 Dec 2026). Resting sharpens the picture, never rebuilds the ground.
    const t = f.quality?.tier ?? "gpu-basic";
    tierNow = t !== "still" ? clipmapTier(t) : (clipTier ?? clipmapTier(movingTier ?? t));
    // Nor does stepping back up to the finest: it is the same ground on a wider mesh, and the page stood still for up to a
    // second as the eye turned (RTX 4070, 27 Dec 2026). The passes and the sharpness still go up with the controller.
    if (tierNow === "ultra" && clipTier === "high") tierNow = "high";
    buildMeshes();
    // Lit at dusk, under a cloud that makes a dusk of its own, and for whoever is coming down.
    builtLit = sun[2] < 0.1 || phase === "flying" || deckExposed(eye[2], 1) > GLOOM;
    placeThings(builtLit);
    const padGround: TakeoffGround | null = shipsPack && { gpu, palette: shipsPack.palette, library: shipsPack.library, albedo: hullAlbedo, height: (x, y) => bareGroundAt(x, y).z, soil: groundSoil(), lamp: lampFaces(builtLit), star: world.host_lsun && world.orbit_m ? { t_k: world.star_k, r_m: world.sun_radius, d_m: 1 } : null, lux_unit: luxPerUnit(), wind: (weatherHere ? [weatherHere.now.wind_m_s, 0] : [0, 0]) as [number, number], ...(seaDrawn ? { sea: { trains: seaTrains, tide_m: seaDrawn.tide_m, time_s: timesAt(now)[0] } } : {}) };
    if (padGround && (takeoff.standing || takeoff.drawn)) takeoff.draw(padGround);
    if (takeoff.standing) catching.clear();
    else if (padGround) catching.draw(padGround, flightTel.at(-1)?.t_s ?? 0, phase === "down" ? Infinity : phase === "flying" ? flyT : -Infinity);
    // The lander where it touched down (LR6), on the ground there; its lamps lit once the sun is near the horizon.
    const lights = lamps && sun[2] < 0.1;
    const inAir = (phase === "flying" || rising) && craft && landerH > 0 ? craft : null;
    if (inAir) flyLander(inAir, lights, sun);
    const under = hung && stands.find((x) => x.thing.id === ABOARD);
    const hangs = under ? hungStand(now) : null;
    if (under && hangs) (under.stand = hangs), gpu.moveBuilt(ABOARD, hangs);
    const lk = phase === "down" && landerH > 0 && !takeoff.standing && !cargo.away ? `${landerH}|${lights}|${landerShip ? modelText : ""}|${throughAir}|${!!stockDress}|${!!faceOn}${wearText}` : "";
    if (lk !== landerSet) {
      landerSet = lk;
      // The lamps are sized for the lander's mass (landerHeightOf), on the stock shape or the ship's own model alike.
      const lampH = plan ? landerHeightOf(plan.lander.mass_kg) : landerH;
      // The lamp's face glows at its own lumens over its disc (L = Φ / (π² r²), lux per steradian), in the drawing's
      // units; before the parts pack arrives, the lander's stock lamp (landing.ts lampRadiance).
      const fl = lightParts["floodlight"];
      const unit = luxPerUnit();
      const lr = LAMP_DISC * lampH;
      const lamp = !lights ? 0 : fl && unit > 0 ? fl.flux_lm / (Math.PI * Math.PI * lr * lr) / unit : lampRadiance(lampH, world.host_lsun ?? 0, world.orbit_m ?? 0);
      const c = linear(thermalColour(LAMP_K));
      landerLit = lamp > 0;
      landerLamp = [c[0] * lamp, c[1] * lamp, c[2] * lamp];
      landerShown = lk ? (lamp > 0 ? "lit" : "dark") : "";
      // A lit hull is the brightest large thing in view: the eye adapts to it (and the stars fade, as they do).
      hullLight = lamp > 0 ? (LANDER_HULL_ALBEDO * lamp * LAMP_SPILL * Math.min(1, (lampH / landerH) ** 2)) / Math.PI : 0;
      // Set again below, whatever the rest (lamps, model, or no lander now).
      restSet = "-";
    }
    // It rests on the drawn ground where it set down (LR7): settled again whenever that ground under its feet changes.
    const td = lk ? touchdownNow() : null;
    const doing = landerShip?.belly?.next;
    const next = td && doing ? nextThing.k(now) : 0;
    const howFar = next <= 0 ? "" : next < 1 ? "going" : "done";
    if (howFar !== nextShown) nextShown = howFar;
    const lean = next > 0 ? doing!.lean_m.map((d) => d * easeInOut(next)) : null;
    const r = td ? settle(footing, landerH, landerTurn, td.rest.at_m, restsOn(), lean) : null;
    // Millimetres and tenths of a thousandth of slope: finer changes are not worth a new shadow pass.
    rideBuilt(now);
    const afloat = r ? (floatsNow(r.at_m, now) ?? onDeckNow(r.at_m, r.base_m, now)) : null;
    const rk = afloat ? `${[...afloat.at_m, afloat.ground_m].map((v) => Math.round(v * 1000))}|${afloat.up.map((v) => Math.round(v * 1e4))}|${next}` : r ? `${r.at_m}|${Math.round(r.base_m * 1000)}|${Math.round(r.slope[0] * 1e4)},${Math.round(r.slope[1] * 1e4)}|${r.legs_m.map((v) => Math.round(v * 1000))}|${next}` : "";
    if (rk !== restSet && !inAir) {
      restSet = rk;
      const lampH = plan ? landerHeightOf(plan.lander.mass_kg) : landerH;
      if (r) landerAt = r.at_m;
      gpu.setLander(r ? { at_m: r.at_m, ground_m: r.base_m, slope: r.slope, ...(footing.stroke > 0 ? { legs_m: r.legs_m } : {}), ...(next > 0 ? { next } : {}), heading_deg: landerTurn, height_m: landerH, ship: landerShip, dress: stockDress, face: faceOn, lamp_m: LAMP_DISC * lampH, lights: landerLit, lamp: landerLamp, room: roomLight(), ...(lies && track.length ? rolledOut() : {}), ...(afloat ?? {}) } : null);
      // What it says of how it came to rest is of how it landed, not of how it kneels.
      if (!next) {
        const now = r && td && !afloat ? restedAt(td, footing, r, landerH, TOUCHDOWN) : null;
        const mark = now ? `${Math.round(now.rest.tilt_deg * 10) / 10}|${Math.round(now.moved_m)}|${now.level}` : "";
        if (mark !== restMark) (restMark = mark), (restNow = now);
      }
    }
    feelNow(now);
    bell_k = bellsNow(now);
    gpu.heatBells(heatSeen(bell_k, world.host_lsun && world.orbit_m ? { t_k: world.star_k, r_m: world.sun_radius, d_m: 1 } : null), bell_k);
    // The lamps (one light system): the star's lux at the top of the air over the drawing's unit there (the drawn
    // star colour's luminance), so a lamp's lumens come out as bright against this sky as they really are.
    const luxUnit = luxPerUnit();
    lampClock = calm ? null : flashTimeAt(now);
    const lampList = look === "true" ? lampsToDraw(lampsNow(eye, fwd, lights), eye) : [];
    const airEye = airNow ? airHere(airNow.shape, airNow.radius_m, eyeL[2]) : undefined;
    // The eye settles on the lamp-lit ground when it outshines the sky: what the lamp lights shows its own colours.
    const lampSeen = lampList.length ? lampSceneLight(lampList, eye, groundAt(eye[0], eye[1]).z, luxUnit, airEye) : 0;
    let inCave: number | null = null;
    const above = below > 1 && look === "true" ? caveLooks(solids, eyeL, (x, y) => groundAt(x, y).z)?.([0, 0, 1]) : null;
    roofed = !!above && "n" in above;
    inHollow = !!above;
    if (lampList.length !== lampsDrawn) lampsDrawn = lampList.length;
    // The sea's waves on the picture's clock (CLK1): real time when the clock runs at real time, faster as it runs
    // faster, still when it is stopped. A players' screen with no clock of its own keeps the page's time. Wrapped to a
    // day (the drawing counts in 32-bit floats, which would lose the fraction of a second after a few months of
    // clock time): the waves jump once a day of clock time (fudge register, "The sea's clock wraps each day").
    const [seaTime, flashTime] = timesAt(now);
    skyAt_s = flashTime;
    const starLight = nightLight(sunLux(world.host_lsun ?? 0, world.orbit_m ?? 0, world.star_k), sunL, over);
    const starlit = nightGlow(sunLux(world.host_lsun ?? 0, world.orbit_m ?? 0, world.star_k), eyeL[2]);
    const flowing = look === "true" && !!clip?.s.rivers?.some((r) => r.state === "flowing");
    const liquidHere = flowing ? liquidSeaOptics(liquidOf(undefined, subject!.address)) : undefined;
    // True through the stage's quality controller: its tier's glare and drawing size, and at rest the running mean.
    const q = lookNow === "true" ? f.quality : null;
    const step = q ? rest : null;
    const fin = q?.params["finish"] ?? {};
    const came = gpu.draw({
      ...(q ? { quality: { ...(typeof fin["glare_rungs"] === "number" ? { rungs: fin["glare_rungs"] } : {}), ...(typeof fin["glare_scale"] === "number" ? { glare_scale: fin["glare_scale"] } : {}), render_scale: q.render_scale, samples: q.samples, ...(typeof q.params["ground"]?.["clouds"] === "number" ? { clouds: q.params["ground"]["clouds"] } : {}), ...(step ? { accumulate: step.k, jitter: step.jitter } : {}) } } : {}),
      ...(lookNow === "true" && shown.grade ? { grade: shown.grade } : {}),
      look: lookNow,
      wire: wireNow,
      ...(shown.wireDetail !== undefined ? { wire_detail: shown.wireDetail } : {}),
      ...(lampClock !== null ? { lamp_time_s: lampClock } : {}),
      eye,
      forward: fwd,
      up: lens?.up ?? [0, 0, 1],
      fovY: ((lens?.fov_deg ?? 60) * Math.PI) / 180,
      ...(lens && phase === "flying" && shotOn.camera === "window" ? { window: windowNow(eyeL, flashTime) } : {}),
      width: f.width,
      height: f.height,
      ratio: f.dpr,
      sun,
      sunRgb: linear(thermalColour(world.star_k, world.star_left)),
      tau: air ? air.zenith_depth : [0, 0, 0],
      ...(airNow ? { air: airNow } : {}),
      scale_height_m: air?.scale_height_m ?? 8000,
      radius_m: world.radius_m,
      // The disc's edge stands at the angle whose sine is the star's radius over its distance.
      sun_radius: Math.asin(sunSine),
      ...(lookNow === "true" ? { low_m: lowGround, star_face: starFaceNow(f), star_up: poleHere, ground_glow: glowNow } : {}),
      ...(lookNow === "true" ? { sun_seen: sunSeenFrom(eye, sun, Math.asin(sunSine), world.radius_m, FAR_HALF, heightFar) } : {}),
      // The eye adapts: a dark sky opens it up until the stars show (night-sky.ts).
      // The amount on the view controls (design 3.7, stops) scales what the eye adapts to.
      exposure: (seenExposure = lookNow === "true" ? cameraOn(openedUp(deckExposed(eyeL[2], airNow ? topOverClear(airNow, skyHere, sunL[2], eyeL[2], starLight[1]) : 1, airNow ? glowOver(airNow, glowNow?.[1] ?? 0, sunL[2], eyeL[2], starLight[1]) : 0) * Math.min(airNow ? eyeIn(airNow, eyeL, over ? over.turn(fwd) : fwd, w / Math.max(1, h), sunL, lampList, luxUnit, flashTime, over) : (inCave = airlessCave(eyeL, fwd, w / Math.max(1, h), sunL, lampList, luxUnit)) ?? airlessHold(fwd, w / Math.max(1, h), sunL[2], adaptedExposure(6, { sun_z: sunL[2], sun_radius: Math.asin(sunSine), tau_green: air ? air.zenith_depth[1] : 0, radius_m: world.radius_m, scale_height_m: air?.scale_height_m ?? 8000 })), hullLight > 0 ? HULL_GREY / hullLight : Infinity, !airNow && inCave === null && lampSeen > 0 ? 0.18 / lampSeen : Infinity))) : 6),
      ...(lampList.length ? { lights: lampList, lux_per_unit: luxUnit } : {}),
      ...(inHollow ? { roofed: true, ...(shutIn(eye) ? { sealed: true } : {}) } : {}),
      ...(lookNow === "true" && (siteStars ?? worldPoints) ? { stars: (siteStars ?? worldPoints)!, ...(skyLightOf(shown.camera.mode) === "lifted" ? { star_lift: coronaHeld } : {}) } : {}),
      ...(lookNow === "true" ? { worlds: others.drawn(f.height / (2 * Math.tan(((lens?.fov_deg ?? 60) * Math.PI) / 360)), linear(thermalColour(world.star_k, world.star_left))), eclipse: others.eclipse, ...(others.eclipse && starLive ? { corona_round: cycleActivity(starLive) } : {}), sky_lights: others.lights, ...(waveSlopes !== null ? { wave_slopes: waveSlopes } : {}) } : {}),
      ...(lookNow === "true" && siteDome ? { skyDome: siteDome } : {}),
      ...(lookNow === "true" && siteShell ? { shell: siteShell } : {}),
      ...(lookNow === "true" ? { starSky: starLight, ...(starlit ? { nightGlow: starlit } : {}), ...(nearAlbedo !== null ? { groundAlbedo: nearAlbedo } : {}) } : {}),
      ...(lookNow === "true" && auroraPlan?.layers.length && world.air && world.host_lsun && world.orbit_m ? { aurora: skyAurora(auroraPlan, world.host_lsun, world.orbit_m) } : {}),
      ...(lookNow === "true" && site && eruptions?.plumes.length ? { eruptions: { draw: { ...eruptions, at_s: eruptions.at_s + flashTime }, site: { lat_deg: site.lat, lon_deg: site.lon } } } : {}),
      ...(screen ? { tube: { glass: screenGlass, rim: SHIP_SCREEN.rim, vector: oldScreens.vector } } : {}),
      ground: screen ? oldScreens.inks.ground : tok("--sse-ground"),
      ink: screen ? (display?.alert ? oldScreens.inks.alertPicture : oldScreens.inks.ink) : tok("--sse-ink"),
      index_ink: tok("--sse-field-out"), // the one brown every theme has
      contour_m: contourFor(eyeL[2] - siteZ),
      ...(screen && siteRelief ? { relief: siteRelief } : {}),
      ...(skyHere ? { weather: { here: inHollow ? skyOverCave! : skyHere, time_s: flashTime, gravity_m_s2: world.gravity_m_s2 ?? plan?.gravity_m_s2 ?? 9.8, ...(inAir && shotOn.camera !== "ground" ? { eye_m_s: over ? over.turn(inAir.velocity) : inAir.velocity } : {}), ...(phase === "down" ? { ground_z: groundZ } : {}), ...(lightningHere ? { lightning: { ask: lightningHere, site_z: siteZ, lux_per_unit: luxUnit, colour: linear(thermalColour(CHANNEL_K)), calm, time_s: flashTime } } : {}) } } : {}),
      ...(lookNow === "true" ? { fire: fireNow(flashTime), dust: dustHere(now) } : {}),
      ...(flowing ? { flow_time_s: seaTime } : {}),
      ...(flowing && liquidHere ? { liquid: liquidHere } : {}),
      ...(seaDrawn ? { sea: { ...seaDrawn, time_s: seaTime } } : {}),
    });
    // The baked ground's line (GU2), and while it is still sharpening (or its rocks are being placed or lit again,
    // one size class a frame) the view is not at rest.
    const gs = gpu.groundStats();
    bakingNow = !!gs && (gs.baked > 0 || gs.busy);
    const still = !!gs && gs.levels > 0 && !bakingNow;
    if (still !== groundStill) groundStill = still;
    if (still && came === "drawn" && readyFor !== null && wholeAt !== readyFor) wholeAt = readyFor;
    const says = groundLine(gs, roughness, clip?.s.character ? (clip.stamps?.count ?? 0) : null, clip?.s.rivers ?? []);
    if (says !== groundSays) groundSays = says;
    const lv = look === "3d" ? 0 : (gs?.levels ?? 0);
    if (lv !== groundLevels) groundLevels = lv;
    const lfn = clip?.s.character ? (clip.stamps?.count ?? 0) : null;
    if (lfn !== groundLandforms) groundLandforms = lfn;
    const rvn = clip?.s.rivers?.length ?? 0;
    if (rvn !== groundRivers) groundRivers = rvn;
    const rkn = gs?.rocks ?? 0;
    if (rkn !== groundRocks) groundRocks = rkn;
    const grown = (gs?.plants.shapes ?? 0) + (gs?.plants.cards ?? 0) + (gs?.plants.low ?? 0) > 0;
    const plantsSaid = groundPlants === "early" || (grown && charPending && !groundChar) ? "early" : grown ? "yes" : "";
    if (plantsSaid !== groundPlants) groundPlants = plantsSaid;
    return came === "drawn" ? true : came;
  }
  /** The aurora for this frame: its plan at the site at its true brightness under the frame's exposure (the camera's
   * long shutter brings it out), and its words kept for the note. */
  function skyAurora(p: AuroraPlan, host_lsun: number, orbit_m: number) {
    const a = auroraSky(p, world!.radius_m, { lat_deg: site!.lat, lon_deg: site!.lon }, shown.camera.mode === "eye" ? "eye" : "camera", sunLux(host_lsun, orbit_m, world!.star_k), seenExposure);
    const words = a ? `${p.note} ${a.says}` : "";
    if (words !== auroraSays) auroraSays = words;
    return a;
  }
  /** The heights the ship's screen shades its hills between (RG1). */
  const siteRelief = $derived(far ? reliefRange(far, Math.max(RELIEF_WITHIN_M, 6 * far.step_m)) : null);
  const contourFor = (alt: number) => (alt > 20000 ? 500 : alt > 3000 ? 100 : alt > 300 ? 20 : 10);

  /** No GPU: the ground ahead as lines of its profile (the line-terrain style), nearest drawn last. */
  function drawLines(g: CanvasRenderingContext2D, dpr: number, eye: [number, number, number], fwd: [number, number, number]) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = tok("--sse-ground");
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const fl = Math.hypot(fwd[0], fwd[1]) || 1;
    const fx = fwd[0] / fl;
    const fy = fwd[1] / fl;
    const focal = h / 2 / Math.tan(Math.PI / 6);
    const proj = (x: number, y: number, z: number) => {
      const dx = x - eye[0];
      const dy = y - eye[1];
      const along = dx * fx + dy * fy;
      const side = dx * fy - dy * fx;
      if (along < 1) return null;
      return { sx: w / 2 + (side / along) * focal, sy: h / 2 - ((z - eye[2]) / along) * focal + fwd[2] * focal };
    };
    const p = near!;
    g.strokeStyle = tok("--sse-ink");
    g.lineWidth = 1;
    const rows = 48;
    for (let r = rows; r >= 1; r--) {
      const d = Math.pow(r / rows, 2) * NEAR_HALF;
      g.beginPath();
      let started = false;
      for (let s = -40; s <= 40; s++) {
        const side = (s / 40) * d * 0.9;
        const x = eye[0] + fx * d + fy * side;
        const y = eye[1] + fy * d - fx * side;
        if (Math.abs(x) > p.half_m || Math.abs(y) > p.half_m) continue;
        const q = proj(x, y, groundHeightAt(p, x, y) - (d * d) / (2 * world!.radius_m));
        if (!q) continue;
        if (started) g.lineTo(q.sx, q.sy);
        else ((started = true), g.moveTo(q.sx, q.sy));
      }
      g.lineTo(w, h);
      g.lineTo(0, h);
      g.closePath();
      g.fillStyle = bg;
      g.fill();
      g.stroke();
    }
  }

  // Look about and walk through the one camera controller's walk mode (STG5b, `camera` on the stage above): a drag
  // turns the head the way it always did here (the head follows the hand, 0.004 rad a pixel), and the walk keys are
  // held there; this view steps the walker over its own ground each frame. A press on the picture gives it the keys.
  function focusGround(e: PointerEvent) {
    if (!(e.target as HTMLElement).closest(GROUND_IGNORE)) (e.currentTarget as HTMLElement).focus();
  }
  /** L: the walker's own lamp on or off (the camera controller keeps the walk keys). Driving: space brakes, Escape gets out. */
  function groundKey(e: KeyboardEvent) {
    if (!watching && (e.key === "l" || e.key === "L")) carry = !carry;
    if (!wheel) return;
    // In the air space climbs and C comes down; on the ground space brakes.
    if (flying && (e.key === " " || e.key === "PageUp")) (lift(1), e.preventDefault());
    else if (flying && (e.key === "c" || e.key === "C" || e.key === "PageDown")) (lift(-1), e.preventDefault());
    else if (e.key === " ") ((braking = true), e.preventDefault());
    if (e.key === "Escape") (e.stopPropagation(), void climbOut());
  }
  const press = (k: string, on: boolean) => groundStage?.control?.press(k, on);

  const events = $derived(plan ? plan.descent.events.filter((e) => phase !== "flying" || e.t_s <= flyT) : []);
  /** The views offered on the way down: the film's own cuts, each camera held, and the ship's own screen. */
  const FILM_CHOICES: { id: FilmChoice; label: string; says: string }[] = [
    { id: "film", label: "Cinematic", says: "Cuts between the views by itself, and hurries through the long fall" },
    ...FILM_CAMERAS.map((id) => ({ id, ...FILM_CAMERA_WORDS[id] })),
    { id: "screen", label: "Ship's screen", says: "The view ahead as the ship's own old screen draws it" },
  ];
  /** The film keeps its own speeds. One camera that follows her all the way down does so as it happens, until the speed or the moment is moved (Alex, 1 Jan 2027). */
  function seeFrom(id: FilmChoice) {
    if (paceAt >= REAL_AT / 2 && (id === "film") !== (filmPick === "film")) paceAt = id === "film" ? 1 : REAL_AT;
    filmPick = id;
  }
  /** The Play speed's slider: stopped at the left, then real time, then on up to the film's own pace. */
  const REAL_AT = 0.12;
  let paceAt = $state(1);
  $effect(() => void (pacePick = paceAt < REAL_AT / 2 ? 0 : Math.max(1e-6, (paceAt - REAL_AT) / (1 - REAL_AT))));
  const paceSays = $derived(pace <= 0 ? "stopped" : playRateNow < 1.5 ? "real time" : `${sayNumber(playRateNow, 2)} times real time`);
  /** The ship's screen's faults, by the campaign's CRT level (ui-contract tube.ts): its usual ones at the middle, none at the clean end. */
  // Its lines keep to the picture: on a tall one three pixels each would be too fine to see. A vector screen has no raster.
  const screenFeed = $derived.by(() => {
    const s = (usual: number) => Math.min(1, usual * 2 * oldScreens.now.level);
    const raster = oldScreens.vector ? [] : ([{ kind: "scanlines", strength: s(0.7), spacing: Math.max(3, Math.round(h / 360)) }, { kind: "grain", strength: s(0.5) }, { kind: "flicker", strength: s(0.8) }] as const);
    return filterLayers([...raster, { kind: "vignette", strength: s(oldScreens.vector ? 0.4 : 0.8) }], { reducedMotion: reducedMotion() });
  });
  /** The ship's own screen is a CRT: its glass is curved (Alex, 27 Dec 2026), unless the players' whole screen is one already, or more contrast is asked for. */
  const onScreen = $derived(phase === "flying" && shotOn.screen);
  /** A screen that holds the ship's own display, once it is down and nothing is leaving. */
  const seatDown = $derived(seatView === "screen" && phase === "down" && !climbOn);
  const moreContrast = typeof matchMedia === "function" && matchMedia("(prefers-contrast: more)").matches;
  const screenGlass = $derived((onScreen || climbOn || seatDown) && !moreContrast && !groundEl?.closest("[data-crt-glass]") ? crtGlass.strength : 0);
  const faceNow = $derived.by(() => {
    const k = tel ? craftLight(tel.heat_w_cm2, 0, null).face_k : 0;
    return tel && tel.heat_w_cm2 >= 0.5 ? `${say(k, "temperature").text}` : "";
  });
  const tel = $derived(plan && (phase === "flying" || rising) && flightTel.length ? telemetryAt(flightTel, flyT) : null);
  /** The ship's own screen (RG1): the figures against the craft's limits, and a red alert from them or from the game master. */
  let alertPick = $state<boolean | undefined>();
  const alertCalled = $derived(watching ? show?.film?.alert : alertPick);
  const landerCraft = $derived(plan && flightTel.length ? landingCraft(plan, flightTel) : null);
  const trackLeft = $derived(pathLeft(track));
  const display = $derived.by(() => {
    if (!onScreen || !landerCraft) return null;
    const f = landingFigures(landerCraft, ride, flyT);
    const alarms = landingAlarms(landerCraft, f);
    return { f, alarms, alert: redAlert(alertCalled, alarms) };
  });
  const rideNow = $derived.by(() => {
    const { rock_deg, swing_s, jolt_g, gust_m_s, load } = rideAt(ride, plan?.descent.telemetry ?? [], flyT);
    return { rock_deg, swing_s, jolt_g, gust_m_s, load };
  });
  /** This frame's figures as plain numbers, for whoever films the way down and lays them beside the picture. */
  const filmNow = $derived(
    tel ? JSON.stringify({ t_s: flyT, altitude_m: tel.altitude_m, speed_m_s: tel.speed_m_s, decel_g: tel.decel_g, heat_w_cm2: tel.heat_w_cm2, face_k: craftLight(tel.heat_w_cm2, 0, null).face_k, heat_limit_w_cm2: plan?.lander["heat_limit_w_cm2"] ?? null, thrust: tel.thrust, phase: tel.phase, camera: shotOn.camera, shot: shotOn.id, ...(bell_k > 0 ? { bell_k } : {}), ...(rested_s > 0 ? { down_s: rested_s } : {}), ...rideNow, exposure: seenExposure, u: flyU, film_s: flightS, flash_s: skyAt_s, lightning: lightningHere, lens: filmLens, craft: untrack(() => craft) }) : undefined,
  );
  /** The same of a climb. */
  const ascentNow = $derived(takeoff.flying && takeoff.now ? JSON.stringify({ ...takeoff.now, camera: takeoff.shot.camera, shot: takeoff.shot.id, u: takeoff.shownU, verdict: takeoff.plan?.verdict }) : undefined);
  const fromSite = $derived(Math.hypot(eyeNow[0], eyeNow[1]));
  const horizon = $derived(world ? horizonDistance(Math.max(0.1, phase === "flying" ? heightHere : eyeNow[2] - (near ? groundAt(eyeNow[0], eyeNow[1]).z : 0)), world.radius_m) : 0);
  const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const compass = $derived(DIRS[Math.round(headingNow / 45) % 8]);
  /** The nearest lava tube opening, while one lies within the near ground. */
  const caveNear = $derived(nearestOpening(openings, eyeNow[0], eyeNow[1]));
  const caveLine = $derived(openingLine(caveNear));
  /** Landmarks near enough to name over the ground, with their bearing. */
  const nearMarks = $derived(
    site && world
      ? landmarks
          .map((l) => {
            const la = (site!.lat * Math.PI) / 180;
            const dl = ((l.lon_deg - site!.lon) * Math.PI) / 180;
            const lb = (l.lat_deg * Math.PI) / 180;
            const c = Math.sin(la) * Math.sin(lb) + Math.cos(la) * Math.cos(lb) * Math.cos(dl);
            const d = Math.acos(Math.min(1, Math.max(-1, c))) * world!.radius_m;
            const brg = ((Math.atan2(Math.sin(dl) * Math.cos(lb), Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dl)) * 180) / Math.PI + 360) % 360;
            return { l, d, brg };
          })
          .filter((m) => m.d < 300000)
          .slice(0, 6)
      : [],
  );

  // ── The map on the ground (NAV1): where you stand, the world's points, a press goes there ──────────────────────
  let mapOpen = $state(false);
  /** The ground's Chart 2D (CF1): the map fills the picture. In any other style the same map opens in a box (`mapOpen`). */
  const mapPage = $derived(!watching && phase === "down" && viewed.chartFace === "flat");
  /** Metres to a pixel of that map. */
  let mapScale = $state<number | null>(null);
  const latLonOf = (d: readonly [number, number, number]) => ({ lat: (Math.asin(Math.max(-1, Math.min(1, d[2]))) * 180) / Math.PI, lon: (Math.atan2(d[1], d[0]) * 180) / Math.PI });
  /** Where the eye stands now, as a place on the world. */
  const eyePlace = $derived(site && world ? latLonOf(localToDir(siteFrame(site.lat, site.lon), eyeNow[0], eyeNow[1], world.radius_m)) : { lat: 0, lon: 0 });
  /** What is already known before any scan: the register's landmarks and the cave survey's open roofs round the site. */
  const mapSeed = $derived.by<PointOfInterest[]>(() => {
    if (!site || !world) return [];
    const f = siteFrame(site.lat, site.lon);
    const caves = openings.map((o) => ({ passage: o.passage, kind: o.kind, width_m: o.width_m, ...((p) => ({ lat_deg: p.lat, lon_deg: p.lon }))(latLonOf(localToDir(f, (o.ax + o.bx) / 2, (o.ay + o.by) / 2, world!.radius_m))) }));
    return [...poisFromLandmarks(landmarks, measured), ...poisFromCaves(subject!.address, caves)];
  });
  /**
   * Who may jump about on the ground from the map: a seat that may scout (the game master by default; another seat as
   * its role says, through the one permission check). Players land with their ship.
   */
  const mayHop = $derived(!watching && mayScout(ctx!.session.seat));
  /** Who may mark a place by hand: the game master (the kernel's `make_thing` needs it). */
  const mayMark = $derived(!watching && access.holds(ctx!.session.seat, "gm"));
  /**
   * Mark a place where the eye stands (NAV5): one thing of the collapse engine's authored `place` level, named with the
   * one `rename`, both through the one write door so players' screens follow. Null when made, or why not.
   */
  async function markPlace(at: { lat: number; lon: number }, name: string, kind: string): Promise<string | null> {
    if (!subject || !mayMark || !ctx) return "Only the game master marks places.";
    const body = subject.address;
    const address = `${body}/feature:@${placeKey(name, new Set(places.map((p) => p.id.replace(/^@/, ""))))}`;
    const made = await ctx.session.send({ kind: "write", op: "make_thing", ask: { address, level: "place", facts: { "feature.kind": kind, "place.lat": (at.lat * Math.PI) / 180, "place.lon": (at.lon * Math.PI) / 180 }, ...(PLACED_IS_KNOWN ? {} : { known: "gm_only" }) } });
    if (made.status !== "applied") return made.status === "refused" ? made.reason : made.status === "error" ? made.message : "The place waits for the game master's screen.";
    const why = await nameThing(address, name, "Marked");
    if (!why) await rereadRecord(body);
    return why;
  }
  /** Name a thing on the record, by the one `rename`: null when done, or why not. */
  async function nameThing(address: string, name: string, did: string): Promise<string | null> {
    // A made place has no date (it is there at every time the map is read), so its name is not dated either.
    const named = await ctx!.session.send({ kind: "rename", address, layer: "common", text: name, at_yr: 0 });
    if (named.status !== "applied") return `${did}, but not named: ${named.status === "refused" ? named.reason : named.status === "error" ? named.message : "waiting"}`;
    return null;
  }
  /** The world's record again after a write: its hand-made places and kept features. */
  async function rereadRecord(body: string) {
    const rs = await ctx!.session.resolvedSystem(system);
    if (rs.ok && subject?.address === body) places = poisFromRecord(rs.result.facts as Record<string, Record<string, Json>>, body);
  }
  /** Put what the map's scan found on the campaign's record (R3): one event, only what is new. */
  async function keepScan(scan: { lat_deg: number; lon_deg: number; radius_m: number; min_size_m: number }): Promise<{ kept: number } | { why: string }> {
    const body = subject!.address;
    const r = await ctx!.session.send({ kind: "write", op: "keep_scan", ask: { system, body, site: scan } });
    if (r.status !== "applied") return { why: r.status === "refused" ? r.reason : r.status === "error" ? r.message : "they wait for the game master's screen." };
    const kept = Number(r.reply?.new ?? 0);
    if (kept) await rereadRecord(body);
    return { kept };
  }
  /** The rock beside the eye: the nearest drawn within a few steps. */
  const ROCK_REACH_M = 12;
  const rockBeside = () => clip?.rocksNear(eyeNow[0], eyeNow[1], 200, 0.1).filter((r) => Math.hypot(r.x - eyeNow[0], r.y - eyeNow[1]) <= ROCK_REACH_M).sort((a, b) => Math.hypot(a.x - eyeNow[0], a.y - eyeNow[1]) - Math.hypot(b.x - eyeNow[0], b.y - eyeNow[1]))[0]?.rock ?? null;
  /** Name that rock, which keeps it as it stands (the engine's `rock` level): null when done, or why not. */
  async function nameRock(name: string): Promise<string | null> {
    const rock = rockBeside();
    if (!rock || !clip || !subject) return "No rock stands beside you.";
    const body = subject.address;
    const why = await nameThing(`${body}/feature:${clip.rockId(rock)}`, name, "Found");
    await rereadRecord(body);
    return why;
  }
  /** Put something on the ground a little way ahead of the walker (CP1), through the one `add_construct` command. */
  /** Stand back far enough to see a pad and its rocket whole, south-west of it. */
  function viewPad() {
    const L = shipsPack ? (takeoff.rocket(shipsPack.palette)?.flown.length_m ?? 50) : 50;
    const back = 2.7 * L;
    walk = { x: -0.8 * back, y: -0.6 * back, yaw: Math.atan2(0.6, 0.8), pitch: Math.atan2(0.62 * L, back) };
    groundStage?.invalidate();
  }
  function putHere() {
    if (!subject || !world || !site) return;
    const craft = touched?.rest.at_m;
    const ahead = putAhead(walk, craft ? { x: craft[0], y: craft[1], reach_m: landerReach } : null);
    const d = localToDir(siteFrame(site.lat, site.lon), walk.x + ahead * Math.cos(walk.yaw), walk.y + ahead * Math.sin(walk.yaw), world.radius_m);
    // To about a decimetre: what a person would read and type.
    const deg = (rad: number) => Math.round((rad * 180e6) / Math.PI) / 1e6;
    ctx?.putOnGround?.({ world: subject.address, lat_deg: deg(Math.asin(Math.max(-1, Math.min(1, d[2])))), lon_deg: deg(Math.atan2(d[1], d[0])) });
  }
  /** Put something at the spot chosen on the map, before going down to it: a pad there is what the landing comes down on. */
  const putAtSite = () => void (subject && site && ctx?.putOnGround?.({ world: subject.address, lat_deg: site.lat, lon_deg: site.lon }));
  /** Go there on the ground: the one "go to this place" command (the way down's ground arrival), standing at eye height, no descent. */
  function hopTo(to: { lat: number; lon: number; label: string }) {
    if (!subject || !mayHop || !ctx?.goPlace) return;
    mapOpen = false;
    ctx.goPlace(groundPlace(system, subject.address, to.lat, to.lon, { height_m: 0, heading_deg: headingNow }));
  }

  // ── The one frame (UF4): the words line, the scale bar, Home, the Depths, and the campaign's own clock ────────────
  const choosing = $derived(phase === "choose" || phase === "loading");
  const grounded = $derived(phase === "flying" || phase === "down");
  // On a phone the site's card is a sheet over the picture: it goes once the way down begins, so the landing is seen.
  $effect(() => {
    if (grounded) untrack(() => onPhone() && (cardOpen = false));
  });
  /** The world's map drawn as large as the picture allows beside the card (it is twice as wide as it is high). */
  const mapPx = $derived(framed && picW > 0 && picH > 0 ? Math.max(240, Math.min(picW - cardRoom - (onPhone() ? 24 : 96), 2 * (picH - 64))) : 0);
  /**
   * The scale bar. On the world's map: the equator's length over the map's width (an equal-angle map holds that scale
   * along the equator only, and the words say so). On the ground: metres a pixel where the middle of the picture meets
   * the ground, found by stepping out along that ray; none when the middle of the picture is sky.
   */
  const LAND_TAN = Math.tan(LAND_FOV / 2);
  const groundMPerPx = $derived.by(() => {
    if (phase !== "down" || !near || h <= 0 || walk.pitch > -0.01) return null;
    const e = eyeNow;
    const f = [Math.cos(walk.pitch) * Math.cos(walk.yaw), Math.cos(walk.pitch) * Math.sin(walk.yaw), Math.sin(walk.pitch)] as const;
    const first = Math.min(0.5, (hover ?? eyeM) / 2);
    let t = 0;
    for (let i = 0; i < 220; i++) {
      t = t * 1.08 + first;
      if (t > WALK_HALF) return null;
      if (e[2] + f[2] * t <= groundAt(e[0] + f[0] * t, e[1] + f[1] * t).z) return (t * 2 * LAND_TAN) / h;
    }
    return null;
  });
  const mPerPx = $derived.by(() => {
    if (mapPage) return mapScale;
    const m = grounded ? groundMPerPx : (choosing || arriving) && tiles && world && mapPx > 0 ? (2 * Math.PI * world.radius_m) / mapPx : null;
    // Two figures: the bar moves by its own steps, so the frame is not written afresh every frame of a walk.
    if (!m || !(m > 0)) return null;
    const step = 10 ** (Math.floor(Math.log10(m)) - 1);
    return Math.round(m / step) * step;
  });
  const frameWords = $derived.by(() => {
    if (!subject || subject.kind === "star") return "Choose a world to land on: the World cell opens the system's list.";
    if (inside?.at) return `In the air of ${subject.label}, beside what floats there. The ground is far below.`;
    if (inside) return `${subject.label} has no ground to stand on: going down into its air from the cloud tops, as deep as its physics is checked.`;
    if (failed) return failed;
    if (arriving) return `Coming down over ${fmtLat(arriving.lat)}, ${fmtLon(arriving.lon)} at ${fmtM(arriving.height_m)}: reading the ground there.`;
    if (!tiles) return `Reading ${subject.label}'s surface…`;
    if (choosing) {
      const where = site ? `${site.label || "This spot"}, ${fmtLat(site.lat)}, ${fmtLon(site.lon)}: ${plan ? (plan.can_land?.can === "unknown" ? "Not known yet whether it can land" : (DESCENT_VERDICT_WORDS[plan.verdict] ?? plan.verdict)) : planning ? "planning the descent" : "chosen"}.` : watching ? `The game master is choosing where to land on ${subject.label}.` : `Where to land on ${subject.label}: pick a landmark, or press anywhere on the map.`;
      return `${where} The scale holds along the equator.`;
    }
    const at = site ? `${site.label ? `${site.label}, ` : ""}${fmtLat(site.lat)}, ${fmtLon(site.lon)}` : subject.label;
    if (phase === "flying") return `Flying the descent to ${at}, on the kernel's own clock.`;
    return `On ${subject.label} at ${at}: the ground is the kernel's to ${near ? Math.round(near.spacing_m) : "?"} m.${reason ? ` Drawn on ${reason}.` : ""}`;
  });
  /** Home on the ground: face north and level the view where you stand. */
  const goHome = () => {
    walk = { ...walk, yaw: Math.PI / 2, pitch: -0.05 };
  };
  $effect(() => {
    if (!framed) return;
    if (watching) return follow!.frame!({ words: show ? frameWords : "Waiting for the game master to send a landing.", refining: phase === "loading" || !!arriving || (phase === "down" && look === "true" && groundLevels === 0), m_per_px: mPerPx });
    if (!ctx) return;
    ctx.workspace.frame = { words: frameWords, refining: planning || phase === "loading" || !!arriving || (phase === "down" && look === "true" && groundLevels === 0), m_per_px: mPerPx, time: null, campaignClock: true, ...(phase === "flying" ? { flying: true } : {}), ...(phase === "down" ? { home: goHome } : {}), ...(inside ? { depths: true } : {}) };
  });
  $effect(() => () => {
    if (framed && ctx) ctx.workspace.frame = null;
    if (watching) follow?.frame?.(null);
  });
  const cardKind = $derived(grounded ? (phase === "flying" ? "Landing" : "On the ground") : "Landing site");
</script>

{#snippet hourControls()}
  <span class="time-presets" role="group" aria-label="Time of day">
    {#each TIMES as t (t.id)}<button type="button" aria-pressed={nearTime === t.id} onclick={() => setLocal(t.local)} data-time={t.id}>{t.label}</button>{/each}
  </span>
  {#if clock}<label>Local hours from now <input type="range" min="-12" max="12" step="0.25" bind:value={shift} data-hour /> <span data-local-time>{localTime}</span></label>{:else}<label>Time of day <input type="range" min="-100" max="100" step="1" bind:value={hour} data-hour /> <span data-local-time>{localTime}</span></label>{/if}
{/snippet}

{#snippet plantControls()}
  <h4>Plants</h4>
  <span class="time-presets" role="group" aria-label="How thickly plants grow">
    {#each PLANT_GROWTHS as g (g.id)}<button type="button" aria-pressed={(PLANT_GROWTHS.some((x) => x.id === plantsShown.growth) ? plantsShown.growth : "") === g.id} disabled={!!plantsHeld} onclick={() => setPlants("growth", g.id)} data-plant-growth={g.id || "as-grown"}>{g.label}</button>{/each}
  </span>
  <span class="time-presets shapes" role="group" aria-label="What shapes plants take">
    <button type="button" aria-pressed={!plantShapesOf(plantsShown.shapes).length} disabled={!!plantsHeld} onclick={() => setPlants("shapes", "")} title="The shapes this world's own gravity, air and light give" data-plant-shape="own">This world's own</button>
    {#each PLANT_SHAPES as s (s.id)}<button type="button" aria-pressed={plantShapesOf(plantsShown.shapes).includes(s.id)} disabled={!!plantsHeld} onclick={() => flipShape(s.id)} data-plant-shape={s.id}>{s.label}</button>{/each}
  </span>
  {#if plantsHeld}<p class="quiet" data-plants-held>{plantsHeld}</p>{:else if plantsFailed}<p class="quiet">{plantsFailed}</p>{:else if plantsBusy || plantsAsked}<p class="quiet" data-plants-busy>Growing…</p>{/if}
{/snippet}

{#snippet siteCard()}
  {#if !framed}<h3>{watching ? `Landing on ${subject?.label}` : `Where to land on ${subject?.label}`}</h3>{/if}
  {#if choosing}
    {#if watching}<p class="quiet">The game master has chosen where to land; this screen follows.</p>{:else}<p class="quiet">Pick a landmark, or press anywhere on the map. Every spot is allowed; its dangers are shown.</p>{/if}
    {#if !watching}
    <div class="find">
      <button onclick={() => void openKinds()} disabled={looking || !tiles || !world} aria-expanded={kindsOpen} title="The kinds of land this world has: pick one to go to a good example of it" data-find-place>{looking ? "Looking…" : "Find a place"}</button>
      {#if seaOnMap}<button onclick={() => void goToShore()} disabled={looking || !tiles || !world} title="Look over the whole world for green land beside a deep sea, and stand there looking out over the water" data-find-shore>{looking ? "Looking…" : "Stand on a shore"}</button>{/if}
      {#each wanting as { group } (group.id)}<button onclick={() => void goToSetting(group)} disabled={looking || !tiles || !world} title={`Look over the whole world for woods with ${group.setting!.join(", ")}: where ${group.name} belongs`} data-find-setting={group.id}>{looking ? "Looking…" : `Find a place for ${group.name}`}</button>{/each}
      {#if site && mayMark && ctx?.putOnGround}<button onclick={putAtSite} title="Put a base, a pad, a ship or wrecks at the spot chosen" data-put-at-site>Put something here</button>{/if}
    </div>
    {#if heldPlacesHere.length}
      <label class="lander">Here on this day
        <select value="" onchange={(e) => { const p = heldPlacesHere.find((x) => x.id === e.currentTarget.value); if (p) void visitHeld(p); e.currentTarget.value = ""; }} data-held-here>
          <option value="" disabled>{heldPlacesHere.length} from the packs…</option>
          {#each heldList(heldPlacesHere) as g (g.site)}
            {#if g.site}<optgroup label={g.site}>{#each g.places as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</optgroup>{:else}{#each g.places as p (p.id)}<option value={p.id}>{p.name}</option>{/each}{/if}
          {/each}
        </select>
      </label>
    {/if}
    {#if kindsOpen && kinds}
      <div class="kinds" data-land-kinds>
        {#each LAND_GROUPS as g (g.id)}
          {@const mine = kinds.kinds.filter((k) => k.group === g.id)}
          {#if mine.length}
            <div role="group" aria-label={g.label}>
              <span class="quiet">{g.label}</span>
              {#each mine as k (k.id)}<button onclick={() => void goToKind(k)} disabled={looking} aria-pressed={lookedFor?.id === k.id} title={`${k.because}${k.share === undefined ? "" : ` ${landShare(k.share)} of the land.`} Press again for another.`} data-land-kind={k.id}>{k.label}</button>{/each}
            </div>
          {/if}
        {/each}
      </div>
    {/if}
    {#if foundSays}<p class="quiet" data-found-place>{foundSays}</p>{/if}
    {#if stormIn}<div class="find"><button onclick={goBeforeStorm} title="Move the date in view to a few hours before the storm gets there" data-before-storm>Go to just before the storm</button></div>{/if}
    <ul class="marks">
      {#each landmarks.slice(0, 12) as l (l.id)}
        <li><button onclick={() => pickLandmark(l)} class:on={site?.label === (l.name ?? l.original_name)} data-landmark-row={l.id}>{l.name ?? l.original_name}<span class="quiet">{` ${l.kind}${l.remarkable.length ? `, ${l.remarkable[0]}` : ""}`}</span></button></li>
      {/each}
      {#if !landmarks.length}<li class="quiet">Reading the landscape's names…</li>{/if}
    </ul>
    {/if}
  {/if}
  {#if site}
    <div class="verdict" data-verdict-card data-worst={worst}>
      <h4>{site.label || "This spot"} <span class="quiet">{fmtLat(site.lat)}, {fmtLon(site.lon)}</span></h4>
      {#if choosing}
        {#if watching}
          <p class="quiet" data-lander-shown>Lander: {typeof show?.lander === "object" && typeof show.lander.name === "string" ? show.lander.name : "the party's ship"}</p>
        {:else}
        <label class="lander">Lander
          <select bind:value={landerPick} onchange={() => ((landerChosen = true), (lastBlast = null))} data-lander>
            {#if partyHere}<option value="party">{partyHere.name} (the party's ship)</option>{/if}
            <optgroup label="Landers">{#each flown as d (d.id)}<option value="design:{d.id}">{d.name ?? d.id}</option>{/each}</optgroup>
            {#if otherCraft.length}<optgroup label="Any other craft">{#each otherCraft as d (d.id)}<option value="design:{d.id}">{d.name ?? d.id}</option>{/each}</optgroup>{/if}
          </select>
        </label>
        {#if blastOffered}
          <label class="lander" style:display="block" title="A late, hard last burn, also called a suicide burn: it falls for longer, then stops in one short burn just over the ground, its engines pushed past full"><input type="checkbox" checked={lastBlast ?? plan?.lander["last_blast"] === true} onchange={(e) => (lastBlast = e.currentTarget.checked)} data-last-blast data-blast-s={blastAt ?? undefined} /> Hoverslam (late, hard last burn)</label>
          {#if noBlast}<p class="quiet" data-no-blast>{noBlast}</p>{/if}
        {/if}
        {#if catching.found}<label class="lander"><input type="checkbox" bind:checked={catching.on} data-caught /> Caught by a tower's arms</label>{/if}
        {#if sling && cargo.offered.length}
          <label class="lander" title="A vehicle to hang under her deck and set down where she lands">Under her
            <select bind:value={cargo.pick} data-cargo>
              <option value="">Nothing</option>
              {#each cargo.offered as v (v.id)}<option value={v.id} disabled={!!v.not} title={v.not}>{v.name}{v.not ? ` (${v.not})` : ""}</option>{/each}
            </select>
          </label>
        {/if}
        {/if}
      {/if}
      {#if planning}<p class="quiet">Planning the descent…</p>{/if}
      {#if planFailed}<p class="quiet">{planFailed}</p>{/if}
      {#if plan}
        {#if plan.can_land}<p class="says {plan.can_land.can === "yes" ? "ok" : plan.can_land.can === "no" ? "danger" : "caution"}" data-can-land={plan.can_land.can}>{plan.can_land.words}</p>{/if}
        {#if plan.held_up}<p class="says {plan.held_up.held.is === "floats" ? "ok" : "caution"}" data-held-up={plan.held_up.held.is}>{plan.held_up.words}</p>{/if}
        <p class="says {worst}">{plan.can_land?.can === "unknown" ? "Flown on only what its pack gives: " : ""}<strong>{DESCENT_VERDICT_WORDS[plan.verdict] ?? plan.verdict}</strong>: {plan.descent.outcome.method.replace(/-/g, " ")}, {fmtT(plan.descent.outcome.duration_s)} from {fmtM(plan.entry.altitude_m)} up, peak {plan.descent.outcome.peak_g.toFixed(1)} g{plan.descent.outcome.roll?.distance_m ? `, then ${fmtM(plan.descent.outcome.roll.distance_m)} along the ground on its wheels` : ""}.</p>
        <ul class="hazards">
          {#each plan.hazards as z (z.kind)}<li class={z.level} data-hazard={z.kind} data-level={z.level}><span class="lv">{z.level}</span> {z.kind}: {z.why}</li>{/each}
        </ul>
        <details><summary>How the site was read</summary><ul>{#each plan.site.why as y, i (i)}<li>{y}</li>{/each}{#each plan.descent.outcome.why as y, i (i)}<li>{y}</li>{/each}</ul></details>
        {#if choosing && !watching && reads?.fuelLoads && subject && plan.lander.engine}
          <details bind:open={weighing} data-land-fuel><summary>How much fuel should it carry?</summary>{#if weighing}<FuelLoads reader={reads} trip={{ way: "down", system, body: subject.address, lat_deg: site.lat, lon_deg: site.lon, lander: JSON.parse(landerKey), ...(deckText !== "null" ? { deck: JSON.parse(deckText) } : {}) }} aboard_kg={plan.lander.engine.propellant_kg} />{/if}</details>
        {/if}
        {#if choosing}
          {#if !watching}<div class="times" data-times>{@render hourControls()}</div>{/if}
          {#if watching}<p class="quiet" data-watch-phase>{phase === "loading" ? "Reading the ground…" : "Waiting for the game master to land."}</p>{:else}<button class="land" onclick={() => land()} disabled={phase === "loading"} data-land>{phase === "loading" ? "Reading the ground…" : worst === "danger" ? "Land anyway" : "Land"}</button>{/if}
        {/if}
        {#if leaves}<p class="quiet" data-can-leave={leaves.can ? "yes" : "no"}>{leaves.words}</p>{/if}
        {#if groundFailed}<p class="quiet">{groundFailed}</p>{/if}
      {/if}
    </div>
    {#if weatherHere || weatherBusy || weatherFailed}
      <WeatherCard where={site.label || latLonWords(site.lat, site.lon)} weather={weatherHere} hour={localHour} over={weatherHere && (cloudPatch || (look === "true" && skyHere?.from)) ? cloudOverhead(skyHere) : null} busy={weatherBusy} failed={weatherFailed} shown={watching ? null : { on: weatherAll, set: (on) => (weatherAll = on) }} />
    {/if}
    {#if !watching && subject}
      <ListenPanel reads={ctx!.session} {system} body={subject.address} lat={site.lat} lon={site.lon} day={campaignDay} when={weatherHere} />
    {/if}
  {/if}
{/snippet}

{#snippet groundNote()}
  {#if thenSays.length}<div class="note" data-then-note>{#each thenSays as line}<p>{line}</p>{/each}{#if starPaceSays}<p data-star-pace>{starPaceSays}</p>{/if}</div>{/if}
  <p class="note quiet" data-ground-note>
    The ground is the kernel's to {near ? Math.round(near.spacing_m) : "?"} m (its fact floor here). {groundSays} {#if scout}Scouting: no landing was flown; the wheel moves you up and down ({hover !== null ? `${fmtFine(hover)} up now` : "standing now"}, as high as {fmtM(hoverTop)}{backUp ? ", and on up back to where you came down from" : ""}). You can go {fmtM(WALK_HALF)} from where you came down; further means taking off.{:else}You can walk {fmtM(WALK_HALF)} from where you landed; further means taking off.{/if}
    {#if openings.length}{openings.length} cave opening{openings.length === 1 ? "" : "s"} lie within 25 km (the kernel's cave survey){#if naturalCaves.length}. The ground is open over those near here, and the passages under it can be walked into{/if}.{/if}
    {#if world && !world.air}No air: the sky is black and nothing dims the far ground.{:else}Sky from the kernel's air optics, its light scattered many times{hazeNow ? ", with today's dust and haze over the site from the weather, each colour scattered and absorbed by the grains" : ""}.{/if}
    {#if look === "true" && auroraSays}<span data-aurora-sky>{auroraSays}</span>{/if}
    {#if look === "true" && others.why.length}<span data-eclipse-sky>{others.why.join(" ")}</span>{/if}
    {#if look === "true" && eruptSays}<span data-plumes-sky>{eruptSays}</span>{/if}
    {#if seaNow}{seaNow.line ?? ""}{seaNow.line ? "." : ""} {seaOptics ? `${seaWords(seaOptics.optics, seaOptics.missing)} ` : ""}{seaOptics?.optics.trains ? `The sea is drawn as the kernel's own ${seaOptics.optics.trains.length} wave trains for this liquid` : "The sea is drawn as a few wave trains of that height and period round the wind"}{seaOptics?.optics.whitecap_fraction ? `, white with froth over ${Math.round(seaOptics.optics.whitecap_fraction * 100)}% of it` : ""}; the tide stands {Math.abs(seaNow.tide_m).toFixed(2)} m {seaNow.tide_m >= 0 ? "above" : "below"} mean sea level.{/if}
    {#if watching}The sun stands where the game master's clock puts it, local time {localTime}.{:else if clock}The sun stands where {subject?.label}'s spin and its place on its orbit put it at the time in view: local time {localTime}{clock.solar_day_s === Infinity ? " (it keeps one face to its star)" : ""}, declination {sunDecl.toFixed(1)}°{shift ? `, moved ${shift > 0 ? "+" : ""}${shift} local h by hand` : ""}.{:else}The world's spin is not on record, so the hour is chosen by hand and the sun stands as at an equinox.{/if} Drawn on {reason}.{#if drawnHow}{" "}<span data-drawn-how>{drawnHow}{#if plantsFew && !lowered}{" "}At Light {isPhone() ? "no plant is drawn on its own, only their colour on the ground." : "only a few trees are drawn on their own; other plants are colour on the ground."}{/if}</span>{/if}
  </p>
{/snippet}

<section class="surface" class:framed bind:this={host} data-surface data-haze={airNow?.shape.haze?.tau || undefined} data-sky-coming={skyComing || undefined} data-left={leftNow} data-arms={armsHeld ? Math.round(armsHeld.hang_m) : undefined} data-aboard={hung ? cargo.has?.id : undefined} data-lander-gone={cargo.away || undefined} data-next={nextShown || undefined} data-driven-m={wheel ? drivenFar : undefined} data-ground-ahead={movedOn || undefined} data-dirt={dirtShown || undefined} data-ground-laid={groundLaid} data-ground-laying={(groundLevels > 0 && !groundStill) || undefined} data-true-sky={siteStars ? (skyWhole ? "whole" : "filling") : undefined} data-face={faceShown || undefined} data-shot={phase === "flying" ? shotOn.id : takeoff.flying ? takeoff.shot.id : undefined} data-film-now={filmNow ?? ascentNow} data-rocket={takeoff.standing ? (takeoff.flying ? "leaving" : takeoff.gone ? "gone" : takeoff.plan ? "ready" : "standing") : undefined} data-rocket-drawn={takeoff.drawn ? "yes" : undefined} data-then={then ? dateKey : undefined} data-star-rate={starLive ? starRate : undefined} data-then-read={then ? kFor : undefined} data-then-sea={then ? then.sea_left : undefined} data-then-k={then_k ? Math.round(then_k) : undefined} data-place={site ? `${site.lat},${site.lon},${Math.round(headingNow)}` : undefined} data-dam-water={Object.values(damsKept).map((d) => d.water ?? "held").join() || undefined} data-ruts={drawnWorks.filter((w) => w.ruts_m !== undefined).length || undefined} data-dams={Object.keys(damsKept).length || undefined} data-land-whole={pictureWhole ? "whole" : "part"} data-watching={watching || undefined} data-phase={phase} data-look={look} data-cloud-from={patchLaying ? "laying" : cloudPatch ? "orbit" : skyHere?.deck ? "site" : undefined} data-growth={growthRead || undefined} data-wire={look === "wireframe" ? shown.wire : undefined} data-hud={hud ? "on" : "off"} data-tier={using} data-site={site ? `${site.lat.toFixed(2)},${site.lon.toFixed(2)}` : ""} data-verdict={plan?.verdict ?? ""} data-walk={phase === "down" ? `${eyeNow[0].toFixed(1)},${eyeNow[1].toFixed(1)}` : ""} data-floor-m={near ? near.spacing_m.toFixed(0) : ""} data-ground-levels={groundLevels} data-ground-still={(phase === "down" && groundStill) || undefined} data-ground-landforms={groundLandforms ?? undefined} data-ground-rivers={groundRivers || undefined} data-ground-rocks={groundRocks || undefined} data-ground-plants={groundPlants || undefined} data-stars={siteStars ? siteStars.dirs.length / 3 : 0} data-nebulae={siteDome && keptSky?.nebulae ? keptSky.nebulae.n : undefined} data-exposure={Math.round(seenExposure)} data-lamps-drawn={lampsDrawn || undefined} data-lander-drawn={landerShown || undefined} data-lander-rest={restMark || undefined} data-lander-ship={landerShown && landerShip ? Math.round(shipLength) : undefined} data-arrive={scout ? (hover !== null ? "over" : "ground") : undefined} data-arrived={scout && phase === "down" && (groundLevels > 0 || look !== "true") ? "yes" : undefined} data-hover-m={scout && phase === "down" ? Math.round(hover ?? eyeM) : undefined} data-cave-near={caveNear ? `${caveNear.o.kind}|${Math.round((caveNear.o.ax + caveNear.o.bx) / 2)},${Math.round((caveNear.o.ay + caveNear.o.by) / 2)}|${Math.round(caveNear.o.width_m)}` : undefined} data-cave-openings={openings.length || undefined}  data-cave-solids={solids.length || undefined}  data-below={below || undefined} data-built={builtShown || undefined} data-built-at={builtAt || undefined} data-built-lit={builtLitShown || undefined} data-deck={deckHere?.deck.name}>
  <div class="picture" bind:clientWidth={picW} bind:clientHeight={picH}>
  {#if watching && !show}
    <p class="quiet" data-surface-waiting>Waiting for the game master to send a landing.</p>
  {:else if !subject || subject.kind === "star"}
    <p class="quiet">Choose a world to land on.</p>
  {:else if inside}
    <div class="godown-at"><GoDown session={ctx!.session} system={inside.system} body={inside.body} label={inside.label} day={inside.day} since_present_s={goneDownAt} first={inside.first} depth={el("depth")} startAt={inside.at ?? null} startFrom={ctx!.workspace.airAsk?.from ?? null} onseat={(at) => ((ctx!.workspace.camera = at?.pose ?? null), (ctx!.workspace.airSeat = at?.seat ?? null))} flashing={!stopped()} picture={onePicture} tier={String(params.tier ?? "auto")} from={inside.from} onup={inside.from?.back ? () => backAbove(inside!.from!.back!) : undefined} onground={inside.at ? () => (ctx!.workspace.airAsk = null) : undefined} /></div>
  {:else if failed}
    <p class="quiet" data-surface-failed>{failed}</p>
  {:else if arriving}
    <!-- Always a picture (DN5): the world's own map with the place marked, while the ground there is read. -->
    <div class="arriving" style:right={framed ? `${cardRoom}px` : undefined} data-arriving>
      {#if tiles}
        {@const p = toMap(arriving.lat, arriving.lon)}
        <div class="map" style:width={mapPx ? `${mapPx}px` : undefined}>
          <canvas bind:this={mapCanvas}></canvas>
          <span class="site" style:left="{p.x}%" style:top="{p.y}%" data-site-mark></span>
        </div>
      {/if}
      {#if !framed}<p class="quiet">Coming down over {fmtLat(arriving.lat)}, {fmtLon(arriving.lon)} at {fmtM(arriving.height_m)}: reading the ground there…</p>{/if}
    </div>
  {:else if !tiles}
    <p class="quiet">Reading {subject.label}'s surface…</p>
  {:else if choosing}
    <div class="choose" style:right={framed ? `${cardRoom}px` : undefined}>
      <div class="map" style:width={mapPx ? `${mapPx}px` : undefined} role="button" tabindex="0" aria-label="Press anywhere on {subject.label} to land there" onclick={pickMap} onkeydown={() => {}} data-site-map>
        <canvas bind:this={mapCanvas}></canvas>
        {#each pins as l (l.id)}
          {@const p = toMap(l.lat_deg, l.lon_deg)}
          <button class="pin" class:remarkable={l.remarkable.length > 0} style:left="{p.x}%" style:top="{p.y}%" title="{l.name ?? l.original_name}: {l.kind}" onclick={(e) => (e.stopPropagation(), pickLandmark(l))} data-landmark={l.id}></button>
        {/each}
        {#each places as l (l.id)}
          {@const p = toMap(l.lat_deg, l.lon_deg)}
          {@const secret = secretPlaces.has(`${subject.address}/feature:${l.id}`)}
          {@const says = `${poiWords(l)}${secret ? ", only you know of it" : ""}`}
          <button class="pin placed" class:secret style:left="{p.x}%" style:top="{p.y}%" title={says} aria-label={says} onclick={(e) => (e.stopPropagation(), pickPlace(l))} data-placed={l.id}></button>
        {/each}
        {#each madeHere as g (g.id)}
          {@const p = toMap(g.lat_deg, g.lon_deg)}
          <button class="pin made" style:left="{p.x}%" style:top="{p.y}%" title="{g.name}: {g.kind}" aria-label="{g.name}: {g.kind}" onclick={(e) => (e.stopPropagation(), pickHeld(g, g.size_m / 2 + 25))} data-made-ground={g.id}></button>
        {/each}
        {#if site}
          {@const p = toMap(site.lat, site.lon)}
          <span class="site" style:left="{p.x}%" style:top="{p.y}%" data-site-mark></span>
        {/if}
      </div>
      {#if !framed}<aside class="card">{@render siteCard()}</aside>{/if}
    </div>
  {/if}
  {#if tiles}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div class="stage" data-eye-m={phase === "down" ? roundTo(hover ?? eyeM, 4) : undefined} bind:this={groundEl} class:hidden={!grounded} style:background={screenGlass > 0 ? SHIP_SCREEN.rim : undefined} style:right={framed ? `${cardRoom}px` : undefined} bind:clientWidth={w} bind:clientHeight={h} role="application" aria-label={watching ? `The ground at ${site ? fmtLat(site.lat) : ""}, as the game master sees it` : `The ground at ${site ? fmtLat(site.lat) : ""}: drag to look about, arrow keys or W A S D to walk`} tabindex="0" onpointerdown={groundDown} onpointerup={groundUp} onkeydown={groundKey} onkeyup={(e) => (e.key === " " && (braking = false), (" cC".includes(e.key) || e.key.startsWith("Page")) && lift(0))} onwheel={hoverWheel} data-ground data-sky-pressed={skyHit?.kind} data-sky-worlds={others.worlds.map((b) => `${b.name}:${b.dir[2] > 0 ? "up" : "down"}:${others.stills.get(b.id)?.width ?? 0}`).join(",") || undefined} data-star-left={others.eclipse ? roundTo(others.eclipse.light[1], 3) : undefined}>
      <!-- The picture and what is drawn on it, bent together by the ship's screen's glass. Nothing in it is pressed on the way down. -->
      <div class="tube" bind:this={tubeEl} class:crt={screenGlass > 0 && using === "canvas"} use:curvedGlass={{ strength: using === "canvas" ? screenGlass : 0 }}>
      {#if !shares}
        <canvas bind:this={canvas} class:hidden={using === "canvas"} data-quality={quality || undefined}></canvas>
        <canvas bind:this={line} class:hidden={using !== "canvas"}></canvas>
      {/if}
      <!-- Only once the picture has its size: as the next landing begins it has none yet, and the lines came out as NaN. -->
      {#if display && landerCraft && filmLens?.screen && world && w > 0 && h > 0}
        {@const at = filmLens.screen}
        <!-- Drawn bent, not bent by the page: its lines are as smooth as the picture's. With no graphics card the page bends all of it. -->
        <LandingDisplay craft={landerCraft} {ride} t_s={flyT} lens={filmLens} {w} {h} radius_m={world.radius_m} site={{ at: at.site, ring_m: deckHere?.deck.radius_m ?? landerSize, label: deckHere?.deck.name ?? "Landing site" }} {track} left={trackLeft} place={(t) => craftAt(t, at.rest).at} reach_m={Math.max(2, 0.7 * landerSize)} cloud={cloudOver} names={{ craft: flownPick?.name ?? plan?.lander.name ?? "", phase: tel ? legOf(flightTel, tel) : "" }} f={display.f} alarms={display.alarms} alert={display.alert} seconds={at.at_s} inks={oldScreens.inks} vector={oldScreens.vector} glass={using === "canvas" ? 0 : screenGlass} still={calm} path={el("trajectory")} horizon={el("horizon")} figures={el("landing")} />
      {/if}
      {#if climbOn && takeoff.climb_of && w > 0 && h > 0}
        {@const over = takeoff.flying && !!filmLens && using !== "canvas"}
        <div class="ship-tube" style:background={over ? undefined : oldScreens.inks.ground}><ClimbDisplay climb={takeoff.climb_of} craft={takeoff.standing?.name ?? ""} world={subject?.label ?? ""} t_s={takeoff.flying || takeoff.gone ? takeoff.t_s + ranOn_s : Math.min(-10, takeoff.t_s)} {w} {h} glass={using === "canvas" ? 0 : screenGlass} seconds={screenAt} still={calm} called={alertCalled} lens={over ? filmLens : null} path={el("trajectory")} figures={el("landing")} /></div>
      {:else if seatDown && w > 0 && h > 0}
        <div class="ship-tube" style:background={oldScreens.inks.ground}><ShipFrame frame={groundFrame(flownPick?.name ?? plan?.lander.name ?? "", subject?.label ?? "", site ? `${fmtLat(site.lat)} ${fmtLon(site.lon)}` : "")} {w} {h} glass={using === "canvas" ? 0 : screenGlass} seconds={screenAt} still={calm} called={alertCalled} /></div>
      {/if}
      <!-- The graphics card bends its own picture (gpu-tube.ts); this bends what the page lays over it to match. -->
      <div class="tube over" class:crt={screenGlass > 0 && using !== "canvas"} use:curvedGlass={{ strength: using === "canvas" ? 0 : screenGlass }}>
      {#if (phase === "flying" && shotOn.screen) || climbOn || seatDown}<div class="feed" data-film-screen={screenWire}><FilterChain layers={screenFeed} within /></div>{/if}
      {#if fallingHere && !climbOn && !seatDown && (look !== "true" || (phase === "flying" && shotOn.screen))}
        {#if look === "wireframe" || (phase === "flying" && shotOn.screen)}
          <span class="falling said" class:in-frame={phase === "flying" && shotOn.screen} class:on-dark={shown.wire === "vector"} role="status" style:color={phase === "flying" && shotOn.screen ? oldScreens.inks.ink : undefined} data-falling="text">[{fallingHere.name.toUpperCase()}]</span>
        {:else}
          <span class="falling" role="img" aria-label={fallingHere.name} title={fallingHere.name} data-falling="icon"><svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 19.5a5.5 5.5 0 0 1 .6-11A7.5 7.5 0 0 1 24 10.6a4.5 4.5 0 0 1-.6 8.9z" />{#if fallingHere.flakes}<path d="M10 23v4M8.3 24l3.4 2M11.7 24l-3.4 2M16.5 25v4M14.8 26l3.4 2M18.2 26l-3.4 2M23 23v4M21.3 24l3.4 2M24.7 24l-3.4 2" />{:else}<path d="M11 23l-1.6 4M17 23l-2.4 6M23 23l-1.6 4" />{/if}</svg></span>
        {/if}
      {/if}
      {#if !display && phase === "flying" && filmLens && world && (el("trajectory") || el("horizon"))}
        <FilmHud lens={filmLens} {w} {h} radius_m={world.radius_m} gates={el("trajectory") && (shotOn.camera === "window" || shotOn.camera === "chase") ? gatesAhead(track, clockOfFilm, flyU, flightS, pace) : []} horizon={el("horizon") && shotOn.camera === "window"} />
      {/if}
      </div>
      </div>
      <div style:--speed-mark-right={(phase === "flying" ? !display : !!takeoff.now && !climbOn) && el("landing") ? "calc(min(260px, 40%) + 32px)" : undefined}><SpeedMark rate={filmSpeed} height={h} drawn={look !== "true" && shown.wire !== "vector" && !(phase === "flying" && shotOn.screen) && !climbOn} /></div>
      {#if then?.gone && subject}
        <!-- GD1: a look ahead took the world itself. -->
        <p class="gone" role="status" data-then-gone={then.gone}>{then.gone === "swallowed" ? `${starName} has swallowed ${subject.label}. There is no ground left to stand on.` : `${subject.label} has left ${starName} for the dark between the stars.`}</p>
      {/if}
      {#if look === "3d" && !mapPage && phase === "down" && builtTops.length && el("names")}
        <BuiltNames tops={builtTops} lens={{ eye: eyeNow, fwd: [Math.cos(headNow[1]) * Math.cos(headNow[0]), Math.cos(headNow[1]) * Math.sin(headNow[0]), Math.sin(headNow[1])], up: [0, 0, 1], fov_deg: 60 }} {w} {h} />
      {/if}
      {#each mapPage ? [] : skyNames as n (n.id)}<span class="sky-name" style:left="{n.x}px" style:top="{n.y}px" data-sky-name={n.id}>{n.name}</span>{/each}
      {#if !mapPage && skyHit && skyHitAt && ctx && (skyHitBody || keptSky)}
        <svg class="sky-mark" style:left="{skyHitAt.x}px" style:top="{skyHitAt.y}px" viewBox="-12 -12 24 24" aria-hidden="true" data-sky-mark={skyHit.kind}><circle r="6" /><path d="M0 -11V-8M0 8V11M-11 0H-8M8 0H11" /></svg>
        <div class="sky-card-layer"><SkyCard sky={keptSky} hit={{ kind: skyHit.kind, i: skyHit.kind === "star" ? skyHit.i : 0, x: skyHitAt.x, y: skyHitAt.y }} body={skyHitBody ? { id: skyHitBody.id, name: skyHitBody.name, star: skyHitBody.star, distance_m: Math.hypot(...skyHitBody.at_m), radius_rad: skyHitBody.half, lit: skyHitBody.lit } : undefined} onlook={(id) => ctx?.workspace.select(id)} session={ctx.session} onclose={() => (skyHit = null)} ongrown={(system, title, note, hash) => (ctx?.adopted?.([{ system, title }], note, hash), (skyHit = null), ctx?.showSystem?.(system))} /></div>
      {/if}
      {#if hud && !mapPage && !display && !climbOn && !seatDown}
        <!-- The one HUD's elements on the ground (19.3, 21.5), each by its own tick: the compass and ranges are the grid
             and scale; height and caves the depth; the air, wind and sea the outside; landmarks the names. -->
        <div class="hud" data-surface-hud>
          {#if el("scale")}<span data-hud-el="scale">{compass} {Math.round(headingNow)}°</span>{/if}
          {#if el("depth")}<span data-hud-el="depth">{fmtM(Math.abs(heightHere))} {heightHere < 0 ? "below" : "above"} the site</span>
            {#if below > 1}<span data-cave-inside>in a cave, {say(below, "length", undefined, { sig: 2 }).text} below the ground</span>{:else if caveLine}<span data-cave-opening>{caveLine}</span>{/if}{/if}
          {#if el("scale")}<span>{fmtM(fromSite)} from it</span>
          <span>horizon {fmtM(horizon)}</span>{/if}
          {#if el("outside") && world}<span data-hud-el="outside">outside {outsideFigures(thenAir ? null : weatherHere, world, localHour)}{outsideHere ? `, ${outsideHere.says.charAt(0).toLowerCase()}${outsideHere.says.slice(1)}` : ""}{weatherHere && weatherHere.now.falling !== "none" && (skyHere?.falls || !weatherHere.now.falls) ? `, ${fallingName(weatherHere.now.falling, weatherHere.now.falling_of).toLowerCase()}` : ""}</span>
            {#if seaNow}<span data-sea>waves {seaNow.wave_m.toFixed(1)} m every {Math.round(seaNow.period_s)} s · tide {seaNow.tide_m >= 0 ? "+" : ""}{seaNow.tide_m.toFixed(2)} m</span>{/if}{/if}
          {#if el("names")}{#each nearMarks as m (m.l.id)}<span class="quiet" data-hud-el="names">{m.l.name ?? m.l.original_name} {fmtM(m.d)} at {Math.round(m.brg)}°</span>{/each}{/if}
          {#if lowered && using === "gpu"}<span class="lowered" role="status" data-quality-lowered>{lowered} To keep them, set Quality in Performance to Full.</span>{/if}
        </div>
      {/if}
      {#if phase === "down" && !mapOpen && !mapPage}
        {#if toolsOut && isHollowTool(tool)}<HollowLines caves={caveLines} drawn={hollowsDrawn} at={inPicture} {w} {h} eye={eyeNow} heading={walk.yaw} pitch={walk.pitch} />{/if}
        {#each toolsOut ? toolPoints : [] as p, i (i)}{@const at = inPicture(p.x, p.y)}{#if at && (toolLine || i === toolPoints.length - 1)}<span class="peg" style:transform="translate({at[0]}px, {at[1]}px)" data-ground-peg></span>{/if}{/each}
        {#if spotNow && spotAt && !toolsOut}
          <span class="peg" style:transform="translate({spotAt[0]}px, {spotAt[1]}px)" data-spot-peg></span>
          <div class="spot-at" use:opensFrom={() => document.querySelector("[data-spot-peg]")} style:left="{Math.max(8, Math.min(spotAt[0] + 12, w - 316))}px" style:top={spotAt[1] < h / 2 ? `${Math.max(8, spotAt[1] + 12)}px` : undefined} style:bottom={spotAt[1] < h / 2 ? undefined : `${Math.max(8, h - spotAt[1] + 12)}px`}>
            <GroundSpot says={spotNow} work={spotWork} busy={worksBusy} refused={worksRefused} onnatural={passOff} onaway={() => void toAllOfIt(() => null)} onclose={() => (spot = null)} dam={spotWork ? (ownDams[spotWork.id] ?? null) : null} storm={damStorm} places={placeNames} rain_now={damRain} onstorm={(v) => (damStorm = v)} cave_m={spotCave ? groundAt(spotCave.x, spotCave.y).z - spotCave.floor_m : null} oninside={() => spotCave && goInside(spotCave)} />
          </div>
        {/if}
      {/if}
      {#if (mapOpen || mapPage) && phase === "down" && !watching && subject && site && world && tiles}
        <!-- The map on the ground opens in the picture's place, beside the card (as the World level's planet map does). -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="map-layer" onpointerdown={(e) => e.stopPropagation()} onkeydown={(e) => mapPage || e.stopPropagation()}>
          <SurfaceMap system={system} body={subject.address} label={subject.label} radius_m={world.radius_m} {tiles} {far} site={site} eye={eyePlace} heading_deg={headingNow} seed={mapSeed} places={[...places, ...heldPins(heldPlacesHere), ...madeHere]} {mayMark} onMark={markPlace} rockHere={() => rockBeside()?.d ?? null} onNameRock={nameRock} onKeep={mayMark ? keepScan : undefined} reads={ctx!.session} {measured} mayGo={mayHop} cannotGo="Only a seat that may scout jumps about on the ground; players land with their ship." onGo={hopTo} onClose={() => (mapOpen = false)} page={mapPage} onScale={(m) => (mapScale = m)} />
        </div>
      {/if}
      {#if faceShown && facePack && !watching && (phase === "flying" || phase === "down") && el("landing")}
        <button class="feels" onclick={openFace} title="Open the rules that give your ship this face" data-face-why={faceShown}>{facePack.expressions[faceShown]?.label ?? "Calm"}<span>Why this face?</span></button>
      {/if}
      {#if phase === "flying" && plan}
        {#if el("landing") && !display}
          <!-- The figures of this moment and the last thing that happened; the whole log is in the card. -->
          <div class="log" data-descent-log>
            <p class="clock">T+{fmtT(flyT)} {#if tel}· {fmtM(tel.altitude_m)} · {Math.round(tel.speed_m_s)} m/s · {legOf(flightTel, tel)}{/if}</p>
            {#if tel && faceNow}<p data-film-face>{Math.round(tel.heat_w_cm2)} W/cm² on its face, {faceNow}</p>{/if}
            {#each events.slice(-1) as e (e.t_s + e.kind)}<p>T+{fmtT(e.t_s)} {e.text}</p>{/each}
          </div>
        {/if}
        {#if watching && follow?.landing_view?.set}
          <label class="walk film seat-view" data-chart-overlay>Seen from <select value={seatView ?? ""} onchange={(e) => follow?.landing_view?.set?.(e.currentTarget.value || null)} data-seat-view><option value="">As the game master</option>{#each FILM_CHOICES as c (c.id)}<option value={c.id}>{c.label}</option>{/each}</select></label>
        {/if}
        {#if !watching}
          <div class="walk film" data-film-bar data-chart-overlay>
            {#if display}
              <div class="glass">
                <button aria-pressed={display.alert} onclick={() => (alertPick = !display.alert)} title={display.alert ? "Take the ship's screen, and the players', out of red alert" : "Call a red alert on the ship's screen, and on the players'"} data-call-alert>Red alert</button>
                <GlassSlider />
              </div>
            {/if}
            <div class="views" role="group" aria-label="Seen from">
              {#each FILM_CHOICES as c, i (c.id)}{#if i === 1}<span class="says">Follow:</span>{/if}<button aria-pressed={filmPick === c.id} class:on-air={filmPick === "film" && c.id === (shotOn.screen ? "screen" : shotOn.camera)} title={c.says} onclick={() => seeFrom(c.id)} data-film-view={c.id}>{c.label}</button>{/each}
            </div>
            {#if filmPick === "film"}
              <div class="views" role="group" aria-label="The cinematic cut">
                <label title="Each number is one cut of this landing, the same every time. 0 is the one cut by hand; 1 is cut by your rules as they stand, and each one after sees things a little differently.">Take <input type="number" min="0" max="9999" step="1" value={filmTake} onchange={(e) => retake(Number(e.currentTarget.value))} data-film-take /></label>
                <button onclick={() => retake(filmTake + 1)} title="Cut this landing again from other angles" data-film-new-take>New take</button>
                {#if directed}<button onclick={openShot} title="Chosen for: {directing.words(shotOn.id)}. Open the rule that chose it, to change it or add your own" data-shot-why={shotOn.id}>Why this shot?</button>{/if}
                <span class="says">Show:</span>
                {#each FILM_KINDS as k (k)}<button aria-pressed={!withoutPick.includes(k)} onclick={() => retake(filmTake, withoutPick.includes(k) ? withoutPick.filter((x) => x !== k) : [...withoutPick, k])} data-film-kind={k}>{FILM_KIND_WORDS[k]}</button>{/each}
              </div>
            {/if}
            <label>Moment <input type="range" min="0" max="1" step="0.001" value={flyU} oninput={(e) => ((flyU = Math.min(0.999, Number(e.currentTarget.value))), groundStage?.invalidate())} aria-valuetext="T+{fmtT(flyT)}" data-film-at /></label>
            <label>Play speed <input type="range" min="0" max="1" step="0.02" value={paceAt} oninput={(e) => (paceAt = Number(e.currentTarget.value))} aria-valuetext={paceSays} data-film-pace /> <span class="says">{paceSays}</span></label>
            <button onclick={skip} data-skip>Skip to the ground</button>
          </div>
        {/if}
      {:else if takeoff.flying || rocketsOut}
        {#if el("landing") && takeoff.now && !climbOn}
          <div class="log" data-ascent-log>
            <p class="clock">T{takeoff.t_s < 0 ? "-" : "+"}{fmtT(Math.abs(takeoff.t_s))} {#if takeoff.flying}· {fmtM(takeoff.now.altitude_m)} · {say(takeoff.now.speed_m_s, "speed").text} · {fmtM(takeoff.now.downrange_km * 1000)} downrange{/if}</p>
            {#each takeoff.events.slice(-1) as e (e.t_s + e.kind)}<p>T{e.t_s < 0 ? "-" : "+"}{fmtT(Math.abs(e.t_s))} {e.text}</p>{/each}
          </div>
        {/if}
        {#if !watching}<div class="walk film"><TakeoffPanel {takeoff} {reads} liquid={afloatHere} packs={ctx!.session.stack().base} palette={shipsPack?.palette ?? null} rules={filmRules} cloud={cloudOver} onwhy={(why, label) => ctx!.workspace.openFlow(why.flow, { node: why.node, ref: why.ref, label })} onstand={viewPad} onchange={() => groundStage?.invalidate()} onclose={() => (rocketsOut = false)} /></div>{/if}
      {:else if watching}
        <p class="walk quiet" data-following>Following the game master on the ground{drone ? " (drone)" : ""}.</p>
      {:else}
        <div class="walk" data-walk-pad data-chart-overlay>
          {#if toolsOut && mayShape}<GroundTools bind:tool bind:wide={() => (isHollowTool(tool) ? hollowSizes[tool].wide_m : toolWide), (v) => (isHollowTool(tool) ? (hollowSizes[tool].wide_m = v) : (toolWide = v))} bind:high={() => (isHollowTool(tool) ? hollowSizes[tool].high_m : tool === "dam" ? damHigh : toolHigh), (v) => (isHollowTool(tool) ? (hollowSizes[tool].high_m = v) : tool === "dam" ? (damHigh = v) : (toolHigh = v))} bind:deep={() => (isHollowTool(tool) ? hollowSizes[tool].deep_m : 0), (v) => isHollowTool(tool) && (hollowSizes[tool].deep_m = v)} bind:name={toolName} points={toolPoints.length} says={worksRefused || draftSays} busy={worksBusy} ready={!!draftShape} onkeep={() => void keepWork()} bind:made_for={() => toolFor ?? guessFor, (v) => (toolFor = v)} things={forThings} onclear={() => ((toolPoints = []), (toolFor = null))} onclose={openTools} />{/if}
          {#if below > 1 && mayShape}<button onclick={comeOut} data-out-of-cave>Back up to the ground</button>{/if}
          <!-- What the landing did waits while the tools are in hand: a line of it that came late moved every tool up, under a press on the ground. -->
          {#if phase === "down" && restWords && el("landing") && !wheel && !(toolsOut && mayShape)}<p class="touchdown" data-touchdown={restNow?.level}>{restWords}</p>{/if}
          {#if phase === "down" && scarWords && el("landing") && !(toolsOut && mayShape) && (!scarKept || works.some((w) => w.groundwork === scarKept))}<p class="touchdown" data-landing-mark={scarKept ? "kept" : "shown"}>{scarWords}</p>{/if}
          {#if cargo.says}<p class="touchdown" aria-live="polite">{cargo.says}</p>{/if}
          {#if driveSays}<p class="touchdown" aria-live={wheel ? "off" : "polite"} data-driving={wheel ? "on" : "off"}>{driveSays}</p>{/if}
          <button onpointerdown={() => press("ArrowLeft", true)} onpointerup={() => press("ArrowLeft", false)} onpointerleave={() => press("ArrowLeft", false)} aria-label="Turn left">◀</button>
          <button onpointerdown={() => press("ArrowUp", true)} onpointerup={() => press("ArrowUp", false)} onpointerleave={() => press("ArrowUp", false)} aria-label="Walk forward" data-walk-forward>▲</button>
          <button onpointerdown={() => press("ArrowDown", true)} onpointerup={() => press("ArrowDown", false)} onpointerleave={() => press("ArrowDown", false)} aria-label="Walk back">▼</button>
          <button onpointerdown={() => press("ArrowRight", true)} onpointerup={() => press("ArrowRight", false)} onpointerleave={() => press("ArrowRight", false)} aria-label="Turn right">▶</button>
          {#if wheel}
            {#if flying}
              <button onpointerdown={() => lift(1)} onpointerup={() => lift(0)} onpointerleave={() => lift(0)} title="Climb (space)" data-fly-up>Up</button>
              <button onpointerdown={() => lift(-1)} onpointerup={() => lift(0)} onpointerleave={() => lift(0)} title="Come down (C)" data-fly-down>Down</button>
            {:else}
              <button onpointerdown={() => (braking = true)} onpointerup={() => (braking = false)} onpointerleave={() => (braking = false)} title="Brake (space)" data-drive-brake>Brake</button>
            {/if}
            <label title="See it as the driver does"><input type="checkbox" bind:checked={seat} data-drive-seat /> From the seat</label>
            <label title="The vehicle's own lamps, lit once the sun is down"><input type="checkbox" bind:checked={lamps} data-lamps /> Lamps</label>
            <button onclick={() => void climbOut()} title={flying ? "It comes down where it is, and you step out (Escape)" : "Leave it here (Escape)"} disabled={outWhenDown} data-drive-out>{outWhenDown ? "Coming down" : "Get out"}</button>
          {:else}
          {#if aboard}<button onclick={() => void climbAboard()} disabled={driveBusy} title={flier(aboard) ? "Take the controls: the arrow keys fly it, space climbs, C comes down" : "Take the wheel: the arrow keys drive it"} data-drive>{flier(aboard) ? "Fly" : "Drive"} {aboard.name}</button>{/if}
          <label><input type="checkbox" bind:checked={drone} data-drone /> Drone</label>
          {#if caveWays.length}
            <label title="Go to a place in the cave under here">Down the cave <select data-cave-stop onchange={(e) => (goDown(e.currentTarget.value), (e.currentTarget.value = ""))}><option value="">choose</option>{#each caveWays as s (s.id)}<option value={s.id}>{s.name}</option>{/each}</select></label>
            <label title="Lamps set out through the cave, so its halls and pits can be seen whole; off, there is only what you carry"><input type="checkbox" bind:checked={caveLit} onchange={() => groundStage?.invalidate()} data-cave-lit /> Light the cave</label>
          {/if}
          <!-- With the tools in hand only the walk stays beside them, so they cover less of the ground being shaped. -->
          {#if !(toolsOut && mayShape)}
            <label title="The lander's floodlamps, lit once the sun is down"><input type="checkbox" bind:checked={lamps} data-lamps /> Lamps</label>
            <label title="Your own hand lamp, white light that shows the ground's own colours (L)"><input type="checkbox" bind:checked={carry} data-carry-lamp /> My lamp</label>
            {#if ctx?.session.setLight && lightParts["hand-lamp"]}<button onclick={setLampDown} title="Leave a lamp here, shining all round; it stays in the campaign's record" data-set-lamp>Set a lamp down</button>{/if}
            {#if mayMark && ctx?.putOnGround}<button onclick={putHere} title="Put a base, a pad, a ship or wrecks on the ground a little way ahead" data-put-here>Put something here</button>{/if}
            {#if mayMark}<button onclick={() => (rocketsOut = true)} title="Stand a rocket on a launch pad here and watch it leave" data-rockets-open>Launch a rocket</button>{/if}
            {#if mayShape}<button onclick={openTools} aria-pressed={toolsOut} title="Dig, raise, level, cut or bank the ground here" data-shape-ground>Shape the ground</button>{/if}
            <button onclick={() => (mapPage ? ctx?.workspace.pickView?.(pickChart(ctx.workspace.view ?? DEFAULT_VIEW, SURFACE_CONTROLS)) : (mapOpen = !mapOpen))} aria-pressed={mapOpen || mapPage} data-map-open>Map</button>
            {#if !watching && cargo.has && cargo.letAt === null}<button onclick={letItGo} disabled={cargo.busy} title="Set it down on its wheels: from then on it is a vehicle of the campaign, to drive or leave" data-let-go>Let the {cargo.has.name.replace(/ .*$/, "")} go</button>{/if}
            {#if !watching && sling && !cargo.has && cargo.leftAt === null}<button onclick={sendUp} disabled={leaves?.can === false} title={leaves?.can === false ? leaves.words : "She flies off and you stay here"} data-send-up>Send her up</button>{/if}
            {#if !watching && phase === "down" && landerShip?.belly?.next && !cargo.away && !rising}<button onclick={askNext} aria-pressed={nextThing.on} title={nextThing.on ? "Back to how it stood" : "What it does once it stands"} data-next-thing>{landerShip.belly.next.name}</button>{/if}
            <button onclick={takeOff} data-take-off>Take off</button>
          {/if}
          {/if}
        </div>
      {/if}
    </div>
  {/if}
  </div>
  {#if framed && (!watching || follow?.own_card) && subject && subject.kind !== "star" && !inside && !failed && tiles}
    <!-- The site's card (UF4): where to land and its verdict, then, once down, the hour and how the ground is drawn. -->
    <div class="card-at">
      <InfoPanel kind={cardKind} name={site?.label || (grounded ? subject.label : `Where to land on ${subject.label}`)} open={cardOpen} onopen={(o) => (cardOpen = o)}>
        {@render siteCard()}
        {#if grounded}
          {#if !watching}<section class="times" data-times>{@render hourControls()}</section>{/if}
          {#if mayMark && planted}<section class="times" data-plants>{@render plantControls()}</section>{/if}
          {#if events.length}<details class="flown" open={phase === "flying"} data-flight-log><summary>The way down</summary>{#each events as e (e.t_s + e.kind)}<p>T+{fmtT(e.t_s)} {e.text}</p>{/each}</details>{/if}
          {@render groundNote()}
        {/if}
      </InfoPanel>
    </div>
  {:else if !framed && tiles && grounded}
    {@render groundNote()}
  {/if}
</section>

<style>
  .gone {
    position: absolute;
    inset: 0;
    margin: 0;
    display: grid;
    place-content: center;
    padding: 2rem;
    text-align: center;
    background: var(--sse-ground);
    color: var(--sse-ink);
  }
  .surface {
    display: grid;
    gap: var(--sse-space-2, 8px);
    color: var(--sse-ink);
  }
  .picture {
    position: relative;
  }
  /* The one frame (UF4): the map, the way down or the ground fill the frame's picture; the card overlays its right edge;
     the rail is on the left (72 px) and the scale bar at the foot on the left. */
  .surface.framed {
    position: absolute;
    inset: 0;
    display: block;
  }
  .framed .picture {
    position: absolute;
    inset: 0;
  }
  .framed .picture > p.quiet {
    margin: 0;
    padding: 24px 24px 24px 84px;
  }
  .framed .choose,
  .framed .arriving {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    right: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    max-width: none;
    padding: 24px 24px 40px 72px;
    box-sizing: border-box;
  }
  .framed .map {
    flex: none;
  }
  .framed .godown-at {
    position: absolute;
    inset: 0;
    overflow: auto;
    padding: 12px 24px 24px 84px;
    box-sizing: border-box;
  }
  /* The ground is drawn only where it is seen: beside the card, not under it (the card's room is the stage's right). */
  .framed .stage {
    position: absolute;
    inset: 0;
    height: auto;
  }
  .framed .stage.hidden {
    display: none;
  }
  .framed .hud {
    left: 84px;
    top: 12px;
    bottom: auto;
  }
  /* Clear of the scale bar in the corner, which stays pinned there (ScaleMark). */
  /* At the foot, to the right of the scale bar, so it neither lies under that nor over the ground a press is for. */
  .ship-tube {
    position: absolute;
    inset: 0;
  }
  /* On a display that is full screen, only while the pointer is over it. */
  @media (hover: hover) {
    :global(:fullscreen) .seat-view:not(:focus-within) {
      opacity: 0;
    }
    :global(:fullscreen) .picture:hover .seat-view {
      opacity: 1;
    }
  }
  .framed .walk {
    left: auto;
    right: 10px;
    bottom: 10px;
    width: max-content;
    max-width: calc(100% - 250px);
  }
  /* No room beside the scale bar: above it. */
  @media (max-width: 1000px) {
    .framed .walk {
      bottom: 60px;
      max-width: calc(100% - 100px);
    }
  }
  .card-at .verdict,
  .card-at .times,
  .card-at .note {
    margin-top: 10px;
  }
  @media (max-width: 760px) {
    .framed .choose,
    .framed .arriving {
      padding: 12px;
    }
    .framed .walk {
      max-width: calc(100% - 24px);
    }
  }
  .choose {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(220px, 1fr);
    gap: var(--sse-space-3, 12px);
    align-items: start;
  }
  @media (max-width: 760px) {
    .choose {
      grid-template-columns: 1fr;
    }
    /* The map lies above the site's sheet, clear of the tabs. */
    .framed .choose {
      align-content: start;
      padding-top: 64px;
    }
  }
  .arriving {
    display: grid;
    gap: 10px;
    max-width: 720px;
  }
  .map {
    position: relative;
    cursor: crosshair;
    border: 1px solid var(--sse-ink-faint, var(--sse-ink));
    line-height: 0;
  }
  .map canvas {
    width: 100%;
    height: auto;
    image-rendering: auto;
  }
  .pin {
    position: absolute;
    width: 9px;
    height: 9px;
    margin: -5px 0 0 -5px;
    border-radius: 50%;
    border: 1px solid var(--sse-ground);
    background: var(--sse-ink);
    padding: 0;
    cursor: pointer;
  }
  /* Placed, not found: a square, as a made place is on the ground's own map. */
  .pin.placed {
    border-radius: 0;
    background: var(--sse-accent);
  }
  .pin.placed.secret {
    background: var(--sse-ground);
    border-color: var(--sse-accent);
  }
  .pin.made {
    border-radius: 0;
    background: var(--sse-accent);
  }
  .pin.remarkable {
    background: var(--sse-accent);
  }
  .site {
    position: absolute;
    width: 16px;
    height: 16px;
    margin: -8px 0 0 -8px;
    border: 2px solid var(--sse-target);
    border-radius: 50%;
    pointer-events: none;
  }
  .card h3,
  .card h4 {
    margin: 0 0 4px;
  }
  .kinds {
    margin: 8px 0 0;
  }
  .kinds > div {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px;
    margin: 0 0 6px;
  }
  .kinds .quiet {
    flex: 0 0 100%;
    font-size: 0.85em;
  }
  .marks {
    list-style: none;
    padding: 0;
    margin: 0 0 8px;
    max-height: 220px;
    overflow: auto;
  }
  .marks button {
    background: none;
    border: none;
    color: inherit;
    text-align: left;
    padding: 2px 0;
    cursor: pointer;
  }
  .marks button.on {
    color: var(--sse-accent);
  }
  .hazards {
    list-style: none;
    padding: 0;
    margin: 4px 0;
  }
  .lv {
    display: inline-block;
    min-width: 4.5em;
    font-size: 0.8em;
    text-transform: uppercase;
    color: var(--sse-ink-muted, var(--sse-ink));
  }
  .hazards .danger .lv,
  .says.danger strong {
    color: var(--sse-alert);
  }
  .hazards .caution .lv {
    color: var(--sse-alert);
  }
  .land {
    margin-top: 6px;
  }
  .stage {
    position: relative;
    height: min(64vh, 640px);
    outline: none;
    touch-action: none;
  }
  .tube {
    position: absolute;
    inset: 0;
    isolation: isolate;
  }
  .tube.over {
    pointer-events: none;
    container-type: size;
  }
  /* The tube's rounded corners; what is past the glass is its dark rim. */
  .tube.crt {
    overflow: hidden;
    border-radius: 4%;
  }
  .stage canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .sky-mark {
    position: absolute;
    width: 24px;
    height: 24px;
    transform: translate(-50%, -50%);
    pointer-events: none;
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.5;
  }
  .sky-name {
    position: absolute;
    transform: translate(8px, -50%);
    pointer-events: none;
    font-size: 0.8em;
    color: var(--sse-accent);
    white-space: nowrap;
  }
  .sky-card-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .sky-card-layer :global(.sky-card) {
    pointer-events: auto;
  }
  .hidden {
    display: none;
  }
  .hud {
    position: absolute;
    left: 8px;
    bottom: 52px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 0.85em;
    color: var(--sse-ink);
    background: color-mix(in srgb, var(--sse-ground) 70%, transparent);
    padding: 4px 8px;
    pointer-events: none;
  }
  .lowered {
    max-width: 24rem;
  }
  .map-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .map-layer :global([data-surface-map]) {
    pointer-events: auto;
  }
  .feels {
    position: absolute;
    left: 50%;
    top: 8px;
    transform: translateX(-50%);
    display: grid;
    min-height: 44px;
    padding: 4px 16px;
    border: var(--sse-line) solid var(--sse-ink);
    background: color-mix(in srgb, var(--sse-ground) 80%, transparent);
    color: var(--sse-ink);
    font-family: var(--sse-font-display);
    font-size: 1.2em;
    line-height: 1.15;
    cursor: pointer;
  }
  .feels span {
    font-family: var(--sse-font-body, inherit);
    font-size: 0.65em;
    text-decoration: underline;
  }
  .log {
    position: absolute;
    right: 8px;
    top: 8px;
    width: min(260px, 40%);
    max-height: calc(100% - 16px);
    overflow: auto;
    font-size: 0.85em;
    background: color-mix(in srgb, var(--sse-ground) 75%, transparent);
    padding: 6px 8px;
  }
  /* What falls, at the head of the picture in the middle: clear of the readings at one side and the log at the other. */
  .falling {
    position: absolute;
    top: max(12px, 1.6cqh);
    left: 50%;
    transform: translateX(-50%);
    padding: 4px 8px;
    color: var(--sse-ink);
    pointer-events: none;
  }
  .falling:not(.said) {
    display: flex;
    background: color-mix(in srgb, var(--sse-ground) 75%, transparent);
    border-radius: var(--sse-radius);
  }
  .falling svg {
    width: clamp(32px, 4.5cqh, 96px);
    height: auto;
  }
  /* Inside the ship's screen, under its rim. */
  .falling.in-frame {
    top: 9.5cqh;
  }
  /* Vector's screen is dark whatever the theme. */
  .falling.on-dark {
    color: color-mix(in srgb, var(--sse-ink) 25%, white);
  }
  .falling.said {
    font: 600 clamp(16px, 2.8cqh, 72px)/1 ui-monospace, "Cascadia Mono", Consolas, monospace;
    letter-spacing: 0.08em;
  }
  .feed {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .views {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .views button[aria-pressed="true"] {
    border-color: var(--sse-accent);
    color: var(--sse-accent);
  }
  .views .on-air {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .flown p {
    margin: 0 0 3px;
    font-size: 0.85em;
  }
  .film {
    font-size: 0.85em;
    justify-content: center;
  }
  /* The ship's screen is known a while into the way down: on a row of its own above, it moves no button under a press. */
  .film .glass {
    display: flex;
    flex-basis: 100%;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: center;
  }
  .film label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .film input {
    width: 110px;
  }
  .film .says {
    min-width: 11em;
  }
  .film .views .says {
    min-width: 0;
  }
  .film input[data-film-take] {
    width: 4.5em;
  }
  .log p {
    margin: 0 0 3px;
  }
  .clock {
    font-variant-numeric: tabular-nums;
  }
  .touchdown {
    flex-basis: 100%;
    margin: 0;
    font-size: 0.85em;
  }
  .walk {
    position: absolute;
    left: 8px;
    bottom: 8px;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    background: color-mix(in srgb, var(--sse-ground) 75%, transparent);
    padding: 4px 8px;
  }
  .peg {
    position: absolute;
    left: -5px;
    top: -5px;
    width: 10px;
    height: 10px;
    border: 2px solid var(--sse-ink);
    border-radius: 50%;
    box-shadow: 0 0 0 1px var(--sse-ground);
    pointer-events: none;
  }
  .spot-at {
    position: absolute;
    z-index: 1;
  }
  .note {
    font-size: 0.85em;
    margin: 0;
  }
  .quiet {
    color: var(--sse-ink-muted, var(--sse-ink));
  }
  .times {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 6px;
    align-items: center;
    margin: 6px 0;
  }
  .time-presets {
    display: inline-flex;
    gap: 2px;
  }
  .time-presets.shapes {
    flex-wrap: wrap;
  }
  .kinds button[aria-pressed="true"],
  .time-presets button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
</style>
