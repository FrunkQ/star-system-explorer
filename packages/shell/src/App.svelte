<!--
  The GM shell: a fixed, curated chart-room layout (H8.8) whose areas are
  filled from a screen document with view modules. The shell reaches the
  kernel only through the session, the same client API a player app uses.
-->
<script lang="ts">
  import { tick, untrack } from "svelte";
  import { inAir, type AirWay, litMarks, litRefuel, litResource, navFor, subjectName, type WorldResources, kernelsFor, placedOnly, setPictureBudget, pictureBudgetFor, knownAt, stackProvides, railOf, scalesOf, type RailScale, DEPTHS, isDepth, type Depth, cellHalo, firstView, readViewChoice, type ViewChoice, DEFAULT_VIEW, nextTrail, parsePlaceHash, placeHash, placeRank, placeSteps, levelOfPlace, type Level, LEVEL_SCALE, WHOLE_WEB_ID, FILAMENT_WEB_ID, isLocalGalaxy, LOCAL_GALAXY_SCREEN, readRecent, rememberPlace, samePlace, PLACE_EVENT, PLACE_SCALES, PLACE_WORDS, type Place, type PlaceNote, type PlaceScale, type Shown, partShows, SHIPPED_DESKS, deskDoc, deskKeeps, isDesk, type Desk, deskLevelOf, recallForDesk, viewByLevel, VIEW_BY_LEVEL, keepForDesk, rulerOpens, keepRulerSpan, deskFor, screenOnDesk, deskMemoryKey, landingLinkSite, landingMoved, landingTitle, orbitTitle, ORBIT_SCREEN, safeHref, besideable } from "../../ui-contract/src/index.ts";
  import { PLACE_SCREENS } from "./documents/scales.ts";
  import FlightFollower from "./run/FlightFollower.svelte";
  import { applyEdits, applySetup, type AtomInfo, type SifterDoc, enterFacts, observeOf, type AuthoredFacts, checkScreen, deriveScene, gmSeat, redoEdit, subjectOf, systemOrder, undoEdit, type CheckedScreen, type DerivationDoc, type ScreenDoc, type SystemScene, type ViewHandle, type ViewModule, type ViewContext, type ViewSession } from "../../ui-contract/src/index.ts";
  import { airFactsOf, airFromOptics, airRequest, createLevelPicture, isPhone, type LevelPicture } from "../../renderer/src/index.ts";
  import { GALAXY_TRUE } from "../../renderer/src/recipes.ts";
  import { openBrowserSession } from "../../ui-contract/src/host-browser.ts";
  import { APP_VERSION, createShare, type Share } from "./share.svelte.ts";
  import SiteUpdate from "./SiteUpdate.svelte";
  import { partMissing } from "./site-update.ts";
  import { cameFromExplorers, campaignUniverse, chooseNextUniverse, clearStored, download, downloadRescue, fileSave, fullSave, isLeaving, keepForReload, keepSave, offerBytes, packCameFrom, pruneKeptPacks, readToKeep, recordOf, readStored, setAside } from "./campaign-store.ts";
  import Publish from "./publish/Publish.svelte";
  import { PublishSheet } from "./publish/publish.svelte.ts";
  import OldScreens from "./OldScreens.svelte";
  import YourData from "./YourData.svelte";
  import ThisDevice from "./device/ThisDevice.svelte";
  import { appCopy, listen as listenForApp } from "./device/app-copy.svelte.ts";
  import { shelfFetch } from "./device/shelf.ts";
  import { bytesWords, clearAll, downloadText, opening as markOpening, resetSettings, restoreSetAside, setAsideText, unfinishedOpen, latestProblem, watchProblems, type DiagnosticState } from "./your-data.ts";
  import { SAMPLE_UNIVERSE, mintUniverse, reroot, listAssets, keepAsset, assetId, type Asset, checkCampaignSave, makeCampaignSave, saveFileName, savedEvents, type CampaignSave, allMade, keepComposed, takeMade, forgetMade, onMade, readMade, writeMade, campaignId, newCampaignId, takeAssetsSection, creditsFrom, type SeatPlan } from "../../ui-contract/src/index.ts";
  import { STARTER_IDS, clockFromSave, clockSaved, type SessionClock, ageYears, fromYears, lookAt, reopenAt, atAge, PRESENT_S, sincePresent } from "../../ui-contract/src/index.ts";
  import { CONVERTER_URL, NEEDS_CHOICE_KEY, askNeeds, choicePlan, unmetNeeds, fileText, checkPackDoc, heldVersion, fetchPlanned, needRowWords, readNeedsChoice, stackWith, type NeedRow, type NeedsChoice, type NeedsSheet, creditWords, fetchExplorers, previewStack, reportWords, sniffFile, stackPacks as addPacks, v3SaveText, type ExplorersListing, type PackDoc, type Sniffed, type StackPreview } from "../../ui-contract/src/index.ts";
  import TableStatus from "./run/TableStatus.svelte";
  import LensPanel from "./LensPanel.svelte";
  import SoundControl from "../../sound/src/SoundControl.svelte";
  import LightLegend from "./LightLegend.svelte";
  import MakeSystem from "./MakeSystem.svelte";
  import AddHere from "./AddHere.svelte";
  import { AddConstruct } from "../../views/constructs/src/index.ts";
  import { firstHeightKm, freeOrbit, worldRadiusM, type ConstructPlace, type SceneSubject } from "../../ui-contract/src/index.ts";
  import StartSheet, { type StartAction } from "./StartSheet.svelte";
  import Walk from "./guide/Walk.svelte";
  import { WALKS, walkById } from "./guide/walks.ts";
  import { WALKED_PREF, withWalked, walkedList, guideShown, packIntros, type GuideDoc, type GuideSeen } from "../../ui-contract/src/index.ts";
  import HelpDoor, { markNewsSeen, unseenNews, type HelpPage } from "./HelpDoor.svelte";
  import ReportThis from "./report/ReportThis.svelte";
  import { browserName, errorQuestion, notePress, quietError, recentPresses, setAskDoor, setReportDoor, type ReportContext } from "./report/report.ts";
  import { loadReports, looksAtOpen, moved, refreshReports } from "./report/my-reports.ts";
  import { explorersRefresher } from "./report/through-explorers.ts";
  import { connection as connectionOfDevice } from "../../ui-contract/src/index.ts";
  import { BUILD, buildLine } from "./site.ts";
  import startDoc from "./documents/start.lines.json";
  import LookAhead from "./LookAhead.svelte";
  import Journey from "./journey/Journey.svelte";
  import Ride from "./journey/Ride.svelte";
  import { canLand, canLaunch, fliesAt, travelFor, galaxyLabel, isGalaxy, splitApproach, factOfSceneField, rungOfPlace, rungRank, type LadderRung, type Approach, type JourneyCamera, type JourneyRoom, type ViewPort, type Pose, tableLandmarks, cardRung, cardEnd, ZOOM_IN_FROM, travelFrom, isCardFrom, overToWorld, journeyPose, endingOn, routeFrom, routeHere, ridesRoute, fromPresent, VOYAGES_INSTRUMENT, SYSTEM_INSTRUMENT as SYSTEM_SCREEN_ID, type RouteRef, doorSettled, SETTLE_LEVELS, type SettleLevel, type SettledResult, type DoorWhere } from "../../ui-contract/src/index.ts";
  import { enterSol, packSystemAddress, packSystems, packSystemsOffered, readSol, unverifiedRows, SOL_TITLE, type SheetEntered, type SolSheet } from "../../ui-contract/src/index.ts";
  import { aboutOf, findIndex, groundPlace, packWorlds, rootOf, standBeside, type FoundSystem, type ShipsAt } from "../../ui-contract/src/index.ts";
  import { fmtAge, formerNames, heldName, isCampaignSystem, listedTitle, typedName, namesInLayer, relabel, runFlowNow, sceneAt, sceneFromResolved, reachStart, thingsOf, draftChain, draftStarts, PAGE_BUILT, WORLD_RESOLVED, SYSTEM_FORMED, type LookedAhead, type OwnFrom, type SystemSpec } from "../../ui-contract/src/index.ts";
  import { viewOptions, describeLight, litFromSystem, paint, chosenLens, lensRecipe, viewLensById, SYMBOLS_LENS, EYE_LENS, readDeviceLens, deviceLens, levelLens, levelLensKey, withLevelHud, levelHudKey, deviceHud, hudChosen, LENS_PICKED, withDeviceLens, withDeviceWire, readBlends, blendsFromPack, savedBlend, withViewLenses, withoutViewLenses, type Mark } from "../../ui-contract/src/index.ts";
  import AgentsPanel from "../../agents/src/AgentsPanel.svelte";
  import type { OracHost } from "../../agents/src/OracTab.svelte";
  import type { MinervaHost } from "../../agents/src/MinervaTab.svelte";
  import type { TarsHost } from "../../agents/src/TarsTab.svelte";
  import { whyPassage } from "../../agents/src/tars.ts";
  import storyStarters from "../../views/story-finder/src/starters.json";
  import { showReference } from "../../ui-contract/src/index.ts";
  import { oracMay } from "../../agents/src/orac.ts";
  import type { IdeaDraft } from "../../agents/src/orac.ts";
  import { chainTarget, loadStarts, startEntries, startsTarget } from "../../agents/src/orac-chains.ts";
  import { figureEntries, figureLookup, settingTarget } from "../../agents/src/orac-figures.ts";
  import { jobTarget } from "../../agents/src/orac-job.ts";
  import { atomEntries, atomIssueTarget, blendTarget, flowEntries, lensEntries, lensTarget, loadAtoms, physicsTarget } from "../../agents/src/orac-targets.ts";
  import { programTarget, ruleEntries, sifterEntries, sifterTarget } from "../../agents/src/orac-rules.ts";
  import { blockEntries, boxTarget, tableTarget } from "../../agents/src/orac-blocks.ts";
  import { handbookEntries, sheetEntries, substanceTarget } from "../../agents/src/orac-sheet.ts";
  import { templateTarget, triggerEntries, triggerTarget } from "../../agents/src/orac-triggers.ts";
  import { lookups, shipEntries, shipLookup, shipTarget } from "../../agents/src/orac-ship.ts";
  import { placeEntries, revealTarget } from "../../agents/src/orac-known.ts";
  import { atlasEntries, editionTarget, kitTarget, noteSetTarget, sessionAtlasHost } from "../../agents/src/orac-atlas.ts";
  import guideVocab from "./documents/vocab.guide.json";
  import { ATLAS_LOOKS } from "./atlas/screens.atlas.ts";
  import { ATLAS_CONTROLS } from "../../views/atlas/src/controls.ts";
  import { partsOf } from "../../ui-contract/src/index.ts";
  import { dataViewEntries, dataViewTarget, lookEntries, screenTarget, styleTarget, symbologyTarget } from "../../agents/src/orac-looks.ts";
  import { orbitScene, voicesFromSystem, cardReachable, cardRefusal, cardsFrom, layoutsFrom, oldScreensArgs, readOldScreens, makeCard, playbookFrom, consolesFrom, emptyConsoles, sendOf, reachWords, PHOTO_MOST_CHARS, access, type SentPhoto, type Card, type ViewRecord, type Whereabouts } from "../../ui-contract/src/index.ts";
  import { anchorOf, skyCalendar, universeSecondOf, yearsToSeconds, epochSecond, seenSecond, tableClock } from "../../ui-contract/src/index.ts";
  import { compareScenes, dropWhatIf, keepWhatIf, onWhatIf, openWhatIf } from "../../ui-contract/src/index.ts";
  import { readStarFacts, withStarFacts, type StarFacts } from "../../ui-contract/src/index.ts";
  import { AU_M, placeBodies as placePasted, withdrawBodies, copyClip, missingPacks, placeClip, primaryOf, readClip, clipWords, type Clip } from "../../ui-contract/src/index.ts";
  import { EVERYONE, allLenses, tableLenses, checkLens, defaultLens, hasTool, lensAudience, type Lens, type Vocab } from "../../ui-contract/src/index.ts";
  import { OBJECT_ACTIONS, actionById, keyWords, menuFor, type ActionTarget } from "../../ui-contract/src/index.ts";
  import { commandForKey, describeCommands, driveCommand, isPlaceScale, keyName, startSteps, type CommandArgs, type DriveResult, type FrameAsk, type ScreenSeat, type SeatState } from "../../ui-contract/src/index.ts";
  import ObjectMenu from "./ObjectMenu.svelte";
  import { watchObjectMenu } from "./object-menu.ts";
  import { themeCss, THEMES } from "../../skins/chart-room/src/index.ts";
  import { ALL_THEMES } from "../../skins/player/src/index.ts";
  import { CampaignClock, oldScreens, speedMarks, Segmented, TimeBar, ToolButton, ViewControls, ageClock, ageWords, dateWords, defaultCalendar, defaultCalendarAt, fromPackCalendar, pictureNotes, readDate, setNotesAlways, starsOf } from "../../chart-grammar/src/index.ts";
  import LevelLine from "./nav/LevelLine.svelte";
  import Stage from "./chart/Stage.svelte";
  import { develop, expose, photograph } from "./run/photograph.ts";
  import workspaceDoc from "./documents/workspace.gm.json";
  import physicsDoc from "./documents/physics.gm.json";
  import packsDoc from "./documents/packs.gm.json";
  import referenceDoc from "./documents/reference.gm.json";
  import screensDoc from "./documents/screens.gm.json";
  import dataDoc from "./documents/dataviews.gm.json";
  import symbolsDoc from "./documents/symbols.gm.json";
  import bodyDoc from "./documents/body.gm.json";
  import compareDoc from "./documents/compare.gm.json";
  import { POSTCARD_SCREENS } from "./postcards/screens.postcards.svelte.ts";
  import { visit, openOwn, GO_POSTCARD_EVENT, PASTE_CLIP_EVENT, ROUTE_FRONT_EVENT, type GoPostcard } from "./postcards/visits.svelte.ts";
  import { loadSets, postcardSets, setsHere } from "./postcards/sets.svelte.ts";
  import { checkPostcard, isPng, type Postcard, looksLikePostcard, readPostcard, postcardBlocker, isPostcard, fixDate, addCard, withPicture, withRouteFront, dropStamp, envelope, campaignHolds, campaignSketch } from "../../ui-contract/src/index.ts";
  import { drawStill } from "./postcards/still.ts";
  import { arrival, cardHere, howToOpen, lacksWords, putThere, type Lacks, yardDesign } from "./postcards/arrive.ts";
  import lifeDoc from "./documents/life.gm.json";
  import stylesScreenDoc from "./documents/styles.gm.json";
  import windowDoc from "./documents/window.gm.json";
  import storiesDoc from "./documents/stories.gm.json";
  import cutawayDoc from "./documents/cutaway.gm.json";
  import { createStyles } from "./styles.svelte.ts";
  import { PLAYER_STACK } from "../../views/player-stack/src/index.ts";
  import oracDoc from "./documents/orac.requests.json";
  import sceneDoc from "./documents/kestrel.scene.json";
  import derivationsDoc from "./documents/derivations.base.json";
  import stackDoc from "./documents/stack.json";
  import factsDoc from "./documents/kestrel.player-facts.json";
  import plainVocab from "./documents/vocab.plain.json";
  import { REGISTRY } from "./registry.ts";
  import { MORE_SCREENS } from "./screens.more.ts";
  import { GAME_SCREENS } from "./screens.game.ts";
  import { RENDER_SCREENS } from "./screens.renderer.ts";
  import { EXOTIC_SCREENS } from "./screens.exotic.ts";
  import { FORMATION_SCREENS } from "./screens.formation.ts";
  import { SMALL_SCREENS } from "./screens.small.ts";
  import { BLEND_SCREENS, BLENDS_SCREEN } from "./screens.blends.ts";
  import { SYSTEM_EDIT_SCREENS } from "./screens.system-edit.ts";
  import { BUILDER_SCREENS } from "./screens.builder.ts";
  import { RUN_SCREENS } from "./run/screens.run.ts";
  import { ATLAS_SCREENS } from "./atlas/screens.atlas.ts";
  import { ROLLCALL_SCREENS } from "./rollcall/screens.rollcall.svelte.ts";
  import { SCENARIO_SCREENS } from "./scenarios/screens.scenarios.svelte.ts";
  import { ABOUT_SCREEN, ABOUT_SCREENS, about } from "./packs/about.svelte.ts";
  import { trying } from "./scenarios/trying.svelte.ts";
  import { draftsFrom, MakingDesk } from "../../ui-contract/src/index.ts";
  import { makeKinds } from "./making/kinds.ts";
  import { canLight, deskTries } from "../../ui-contract/src/index.ts";
  import LitKey from "./tags/LitKey.svelte";
  import TagGroups from "../../chart-grammar/src/TagGroups.svelte";
  import { TAG_SCREENS } from "./tags/your-tags.svelte.ts";
  import { followTags } from "./tags/feed.svelte.ts";
  import { planHere } from "./scenarios/here.svelte.ts";
  import { folderRead, heldRoll, packFolder } from "./rollcall/feed.ts";
  import { ShipsFeed } from "./chart/ships-feed.svelte.ts";
  import { OrbitsFeed } from "./chart/orbits-feed.svelte.ts";
  import { CometsFeed } from "./chart/comets-feed.svelte.ts";
  import Bookmarks from "./run/Bookmarks.svelte";
  import OnAir from "./run/OnAir.svelte";
  import BigScreen from "./run/BigScreen.svelte";
  import { tablePort } from "./run/table-port.ts";
  import { createWorkspace } from "./workspace.svelte.ts";
  import { loadPref, savePref } from "./prefs.ts";
  import { credit, setCredit } from "./credit/credit.svelte.ts";
  import OpeningLogo from "./credit/OpeningLogo.svelte";
  import { createSymbols } from "./symbols.svelte.ts";
  import PerfReadout from "./PerfReadout.svelte";
  import { noteWorldChosen, pictureWorlds, warmCount, warmWorlds } from "../../views/body/src/warm-worlds.ts";
  import { keepSurfaces } from "../../views/body/src/surface.ts";
  import { mayReadAhead, noteInput } from "../../views/body/src/finer-tiles.ts";
  import { perf } from "../../ui-contract/src/index.ts";
  import type { ChangeRequest, ChangeSet, Json } from "../../ui-contract/src/index.ts";
  import { buildPhysics } from "../../ui-contract/src/index.ts";

  // Every campaign its own universe (launch review 3.2): the sample's hand-made home system and recorded facts are
  // re-rooted under this campaign's universe id, and everything drawn around them comes from its own seed.
  const universe = campaignUniverse();
  const base = { ...reroot(sceneDoc as unknown as SystemScene, SAMPLE_UNIVERSE.id, universe.id), universe };
  const SAMPLE_TITLE = (sceneDoc as unknown as SystemScene).title;
  const factsAuthored = { ...reroot(factsDoc as unknown as AuthoredFacts, SAMPLE_UNIVERSE.id, universe.id), universe };
  const derivations = derivationsDoc as unknown as DerivationDoc;
  /** KR2c: the least time between two moves of the screens' revision from writes (see the session watch below). */
  const REVISION_GAP_MS = 250;
  const ws = createWorkspace(base.now_yr);
  // The standard view controls (rule 12): the viewer's view style and "seen from", kept on this device for every
  // diagram; a view turned by hand becomes Free.
  // Nothing chosen yet: the first view (True during the alpha, firstView in view-controls.ts).
  // The lens is each level's own (Alex, 22 Dec 2026): a galaxy opens in telescope colours, a world as the eye sees it,
  // and each remembers what was last chosen there, on every desk. It is kept on its own and laid over whichever view
  // choice is recalled. One picked in the Workshop, which has no level, is taken by the next level opened.
  const keptLens = (level: string | null) => {
    if (!level) return readDeviceLens(loadPref(LENS_PICKED)) ?? (ws.view ? deviceLens(ws.view) : undefined);
    const l = levelLens(loadPref, level);
    if (loadPref(LENS_PICKED)) {
      savePref(levelLensKey(level), JSON.stringify(l));
      savePref(LENS_PICKED, "");
    }
    return l;
  };
  // The viewer's own blends (CB3, the Workshop's Sensors maker) join the one lens list before any kept choice is read,
  // so a kept lens that names one is known; they follow every save and a reopened campaign's (onMade below).
  function syncBlends() {
    withoutViewLenses((l) => l.origin === "mine");
    withViewLenses(readBlends(readMade("blends")));
  }
  syncBlends();
  // Wireframe's look (WF1) is one per device too: every Wireframe everywhere draws the look last chosen.
  ws.view = withDeviceWire(readViewChoice(loadPref("view"), firstView()), loadPref("wire"), loadPref("wire-detail"));
  // One view through every level, or each level's own (view-by-level, in More): off until the viewer asks for it.
  let eachLevelView = $state(viewByLevel(loadPref));
  function setViewByLevel(on: boolean) {
    eachLevelView = on;
    savePref(VIEW_BY_LEVEL, on ? "1" : "");
    // The view in front stays: it becomes this level's own, or the one view for every level.
    setView($state.snapshot(ws.view!) as ViewChoice);
  }
  function setView(c: ViewChoice) {
    const level = deskLevelOf(railScale);
    const lens = JSON.stringify(deviceLens(c));
    if (level) savePref(levelLensKey(level), lens);
    else if (!ws.view || lens !== JSON.stringify(deviceLens(ws.view))) savePref(LENS_PICKED, lens);
    // The HUD is each level's own too, kept once something about it is chosen there.
    if (level && hudChosen(c)) savePref(levelHudKey(level), JSON.stringify(deviceHud(c)));
    ws.view = c;
    // Kept for this desk (and this level, when each has its own view), and as the latest choice anywhere, which a desk's first visit starts from.
    for (const k of keepForDesk(desk, "view", level, eachLevelView)) savePref(k, JSON.stringify(c));
    if (c.wire) savePref("wire", c.wire);
    if (c.wireDetail !== undefined) savePref("wire-detail", String(c.wireDetail));
  }
  /** A view pressed for: the chart's two faces are one camera, so Chart tips over, or up to lie flat, before it is changed (CF1). */
  let laying: ViewChoice | null = null;
  function pressView(c: ViewChoice) {
    const face = (v: ViewChoice | undefined) => (v && viewSpec && !("length" in viewSpec) ? viewOptions(viewSpec, v).chartFace : null);
    const [from, to] = [face(ws.view), face(c)];
    laying = null;
    if (!levelPicture || !from || !to || from === to) return setView(c);
    if (to === "turned") return levelPicture.turn(), setView(c);
    laying = c;
    levelPicture.lay(() => laying === c && ((laying = null), setView(c)));
  }
  ws.turned = () => {
    if (ws.view?.seen !== "free") setView({ ...ws.view!, seen: "free" });
  };
  // A view's own press may set the choice for the viewer (the size comparison's Gallery opens in True).
  ws.pickView = (c) => pressView(c);
  // Orac is not connected yet (A2): its sample requests come from a fixture document.
  for (const r of (oracDoc as unknown as { requests: ChangeRequest[] }).requests) ws.fileRequest(r);
  let scene = $state<SystemScene>(base);
  // The campaign's own system goes by the name the GM gave it, else the sample's (ED15).
  const ownTitle = $derived(String(typedName(ws.applied, base.system) ?? base.title));

  // Each screen document is checked before anything mounts; the GM switches between them.
  const SCREENS: Record<string, ScreenDoc> = { system: workspaceDoc as unknown as ScreenDoc, physics: physicsDoc as unknown as ScreenDoc, packs: packsDoc as unknown as ScreenDoc, reference: referenceDoc as unknown as ScreenDoc, screens: screensDoc as unknown as ScreenDoc, data: dataDoc as unknown as ScreenDoc, symbols: symbolsDoc as unknown as ScreenDoc, body: bodyDoc as unknown as ScreenDoc, compare: compareDoc as unknown as ScreenDoc, life: lifeDoc as unknown as ScreenDoc, styles: stylesScreenDoc as unknown as ScreenDoc, window: windowDoc as unknown as ScreenDoc, stories: storiesDoc as unknown as ScreenDoc, cutaway: cutawayDoc as unknown as ScreenDoc, ...Object.fromEntries(MORE_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(GAME_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(RENDER_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(RUN_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(ATLAS_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(ROLLCALL_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(SCENARIO_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(ABOUT_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(TAG_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(POSTCARD_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(EXOTIC_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(FORMATION_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(SMALL_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(BLEND_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(SYSTEM_EDIT_SCREENS.map((m) => [m.value, m.doc])), ...Object.fromEntries(BUILDER_SCREENS.map((m) => [m.value, m.doc])), ...PLACE_SCREENS };
  // What can be made by hand (track MK); a page may open any of these screens, named as the rail names them.
  const MAKE_KINDS = makeKinds(Object.entries(SCREENS).map(([value, d]) => ({ value, word: d.label ?? value })).sort((a, b) => a.word.localeCompare(b.word)), () => planHere);
  const checks = Object.fromEntries(Object.entries(SCREENS).map(([k, d]) => [k, checkScreen(d, REGISTRY)]));
  const badScreens = Object.values(checks).flatMap((c) => (c.ok ? [] : c.errors));
  const screen = $derived.by((): CheckedScreen | null => {
    const c = checks[ws.screen] ?? checks.system!;
    return c.ok && !badScreens.length ? c.screen : null;
  });
  const mountFor = (area: string) => screen?.mounts.find((m) => m.area === area);
  /** What the chart's view draws in each view style, when it is a diagram (rule 12). */
  const viewSpec = $derived.by(() => {
    const m = mountFor("chart")?.module;
    // A view whose controls depend on its subject (a star's disc in X-rays) says so; the one set of controls follows.
    return m?.controlsFor ? m.controlsFor(scene.subjects.find((x) => x.address === ws.selection)?.kind) : m?.controls;
  });
  // A view that opens on its own scale (the size comparison at Real) gets it each time it is opened; the viewer's own
  // scale comes back when they leave.
  let keptScale: ViewChoice["scale"] | null = null;
  $effect(() => {
    const opens = viewSpec?.opens?.scale;
    untrack(() => {
      if (opens && ws.view && keptScale === null) {
        keptScale = ws.view.scale ?? "readable";
        ws.view = { ...ws.view, scale: opens };
      } else if (!opens && keptScale !== null && ws.view) {
        setView({ ...ws.view, scale: keptScale });
        keptScale = null;
      }
    });
  });
  /** The place in view, as the table would be shown it: on the Land screen, with the landing the GM is flying. */
  let lastLanding = $state.raw<Json | null>(null);
  /** The last landing of the campaign's own world, the only kind a player's screen is sent: one on a what-if stays here (ED17). */
  let toldLanding = $state.raw<Json | null>(null);
  const landingToTell = () => (!ws.branch || (toldLanding as { body?: string } | null)?.body === ws.selection ? toldLanding : null);
  const LAND_SCREEN = "players.land.screen.json";
  // A send made on the Land screen before its first landing arrived waits for it, then goes again with it.
  let landingAwaited = false;
  const here = (): Shown => {
    landingAwaited = ws.screen === "surface" && !landingToTell();
    return hereNow();
  };
  /** Where the GM is, as a send would carry it, with nothing set aside: what the bar and the Switchboard compare and say. */
  const hereNow = (): Shown => {
    // A send is the postcard (PV1): where the GM is and how they are looking, whole; the live date follows the campaign's now.
    const star = primaryOf(scene)?.address;
    const rec = { ...sendOf(whereabouts()), ...(star ? { star } : {}) };
    const landing = landingToTell();
    if (ws.screen === "surface" && landing) return { ...rec, title: landingTitle(landing, selName), screen: LAND_SCREEN, landing };
    // A world's own screen (not Land): the table is shown it in orbit, turning below (LR4).
    const world = orbitWorld;
    const air = world && orbitAir?.key === `${scene.system}|${world.address}` && orbitAir.air ? { air: orbitAir.air } : {};
    const ship = world && ws.party && ws.party.at === world.address ? { ship: ws.party.name } : {};
    if (world) return { ...rec, title: orbitTitle(world.label, ws.party, world.address), screen: ORBIT_SCREEN, selected: world.address, ...air, ...ship };
    // An instrument players cannot draw yet goes with the photograph taken of it, if it is of this very view (PV2).
    const photo = photoKept && photoKept.key === photoKey(rec) ? { photo: photoKept.photo } : {};
    return { ...rec, title: scene.title, ...photo };
  };
  // Photographs (PV2, what players see design 4.3): an instrument whose document says "still" is photographed on this
  // machine as drawn, through the GM's See as, when a send is made from it and when the GM leaves it while on air. The
  // photograph is kept for that view only (its place, instrument, style and selection), so a send of anything else
  // never carries it.
  let photoKept = $state.raw<{ key: string; photo: SentPhoto } | null>(null);
  const photoKey = (r: ViewRecord) => JSON.stringify([r.scope, r.instrument, r.scale, r.above ?? "", r.selected ?? "", r.view?.style ?? ""]);
  const stillHere = (key: string) => SCREENS[key]?.players?.seat === "still";
  const stageEl = () => document.querySelector<HTMLElement>("main.stage .area-chart");
  function keepPhoto(picture: string | null, key: string, rec: ViewRecord) {
    // A photograph goes to players, so none is kept of what is only being tried (ED17).
    if (!picture || picture.length > PHOTO_MOST_CHARS || ws.branch) return;
    const doc = SCREENS[key];
    const what = rail.flatMap((g) => g.lines).find((l) => l.screen === key)?.label ?? doc?.label ?? "view";
    const t = new Date();
    // Seen as a role only where the instrument draws through See as; otherwise it is the GM's own view whatever the lens says.
    const audience = doc?.players?.seat === "still" && doc.players.sees_as ? (lens.view_as ?? access.GM) : access.GM;
    photoKept = { key: photoKey(rec), photo: { picture, audience, taken: `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`, what } };
  }
  const recNow = (): ViewRecord => sendOf(whereabouts());
  /**
   * The GM's own view as a photograph (no player gets it) for the view in Live: "held" until the GM lets it go, warned on
   * the Switchboard, then "shown"; "none" when Live carries no such photograph.
   */
  function ownView(): "none" | "held" | "shown" {
    const p = photoKept;
    if (!p || p.key !== photoKey(recNow()) || (p.photo.audience !== access.GM && !p.photo.gm_view)) return "none";
    return p.photo.gm_view ? "shown" : "held";
  }
  function showOwnView(on: boolean) {
    if (ownView() === "none" || !photoKept) return;
    const { gm_view: _was, ...photo } = photoKept.photo;
    photoKept = { key: photoKept.key, photo: on ? { ...photo, gm_view: true } : photo };
  }
  /** Photograph the instrument in front for a send, when it is one players cannot draw (Send this view waits for it). */
  async function photographForSend() {
    const key = ws.screen;
    const el = stageEl();
    if (!share?.state.link || !stillHere(key) || !el) return;
    const rec = recNow();
    keepPhoto(await photograph(el), key, rec);
  }
  // Leaving a still instrument while on air keeps its photograph, so the Switchboard's Send can take it along.
  let leaving = "";
  $effect.pre(() => {
    const key = ws.screen;
    const was = leaving;
    leaving = key;
    untrack(() => {
      if (!was || was === key || !share?.state.link || !stillHere(was)) return;
      const el = stageEl();
      if (!el) return;
      const rec = { ...recNow(), instrument: instrumentOf(was) };
      if (ws.branch) return;
      const shot = expose(el);
      void develop(shot).then((pic) => keepPhoto(pic, was, rec));
    });
  });
  // Driving a screen (PB3b, at Watch since PV1): as the GM moves, the screen follows. Never while on the Switchboard itself.
  $effect(() => {
    if (!share?.state.board.driving || ws.screen === "switchboard") return;
    // The camera is left behind while driving: every turn of it would be a message to every screen.
    const { pose: _pose, ...live } = here() as Extract<Shown, { scope: string }>;
    untrack(() => share?.follow(live));
  });
  // The kicker gives way whole when the bar is too full to say anything with it ("IN…" helped nobody).
  let kickerW = $state(999);

  // The instrument rail (top-level design 2.2) at the scale in view: system, world, or the Workshop.
  let railScale = $state<RailScale>("system");
  // A rail entry that `needs` something (a game pack's code sheets) shows only while a stacked pack gives it.
  const stackHas = $derived.by(() => {
    void ws.revision;
    const st = session?.stack();
    const packs = st ? [...st.base, ...(st.campaign ? [st.campaign] : [])] : [];
    return (need: string) => stackProvides(packs, need);
  });
  // A screen opened from elsewhere (a why?'s "Open the flow", a key) takes the rail to a scale that lists it.
  $effect(() => {
    const on = scalesOf(SCREENS[ws.screen] ?? {});
    untrack(() => {
      if (on.length && !on.includes(railScale)) railScale = on[0]!;
    });
  });
  function toScreen(id: string) {
    ws.screen = id;
    if (railScale === "world" && id === "system") void inSpace();
  }
  /**
   * The world rail's In space: the system's 3D view framed on the world, where it truly is with its neighbours and the
   * stars behind (ERISE3; 9 Dec 2026 the Moon's world view was its globe alone, so Earth could not be framed from it). A
   * flat chart is turned (Chart 3D); any other style is kept, as the view follows through every level.
   */
  async function inSpace() {
    const w = ws.selection;
    if (!w) return;
    const v = ws.view ?? DEFAULT_VIEW;
    if (v.style === "chart") setView({ ...v, style: "3d", seen: v.seen === "above" ? "tilted" : v.seen });
    for (let i = 0; i < 4; i++) await tick();
    ws.frameAsk = { id: w, n: ++frameAsks };
  }
  /** Down a step: the world selected (or the one given), on a world instrument; from the system's chart, its Globe. */
  function toWorld(address?: string) {
    if (address) ws.select(address);
    const from = railScale;
    railScale = "world";
    if (!scalesOf(SCREENS[ws.screen] ?? {}).includes("world") || (ws.screen === "system" && from !== "world")) ws.screen = "body";
  }
  /** Up to the whole system, on a system instrument. */
  function toSystem() {
    if (cellHalo(ws.selection)) ws.select(null);
    railScale = "system";
    if (!scalesOf(SCREENS[ws.screen] ?? {}).includes("system")) ws.screen = "system";
  }
  function toWorkshop() {
    railScale = "workshop";
  }
  /** Out to a scale above the system (U24): the galaxy, the galaxies nearby, the cosmic web, on that scale's first instrument. */
  function toScale(scale: PlaceScale) {
    if (scale === "system") return toSystem();
    if (scale === "world") return toWorld();
    railScale = scale;
    const first = railOf(SCREENS, scale)[0]?.lines[0]?.screen;
    if (first && !scalesOf(SCREENS[ws.screen] ?? {}).includes(scale)) ws.screen = first;
  }

  /** FC1: each ask to frame something is new, so the same step pressed twice is two asks. */
  let frameAsks = 0;
  /** FC1: a body pressed on the place line's trail or picked from a level or Find: at a system, select it and frame it
   * in the view in front (design 4.8: "the picker frames what you pick, in the view you are in"); elsewhere, go to it. */
  function pickBody(v: string) {
    if (railScale !== "system") return goTo(v);
    if (v === "@system") ws.select(null);
    else ws.select(v);
    ws.frameAsk = { id: v, ...(v === "@system" ? { step: "system" as const } : {}), n: ++frameAsks };
  }
  function goTo(v: string) {
    if (v === "@system") return toSystem();
    if (v) toWorld(v);
  }
  // Bookmarks (PB2b): where the GM is and how they look, and back again exactly as it was left.
  // The instrument a bookmark keeps: the Switchboard is where bookmarks are used, never where they point.
  let lastInstrument = "system";
  $effect(() => {
    if (ws.screen !== "switchboard") lastInstrument = ws.screen;
  });
  const instrumentNow = () => (ws.screen === "switchboard" ? lastInstrument : ws.screen);
  /** Away from the Switchboard, which is on every scale, so nothing else puts it away: back to the view it was opened over. */
  function leaveSwitchboard() {
    if (ws.screen !== "switchboard") return;
    const here = scalesOf(SCREENS[lastInstrument] ?? {}).includes(railScale as PlaceScale);
    ws.screen = here ? lastInstrument : (firstScreen(railScale) ?? "system");
  }
  // About this pack leads back to where it was opened from: the front page, or the view that was in front. Opening it is
  // a step in the browser's history, though the Workshop has no place of its own, so the browser's Back leaves it too.
  let beforeAbout: { screen: string; scale: RailScale } = { screen: "system", scale: "system" };
  const inAbout = $derived(ws.screen === ABOUT_SCREEN);
  const aboutEntry = () => typeof history !== "undefined" && !!(history.state as { sseAbout?: boolean } | null)?.sseAbout;
  $effect(() => {
    // Only a screen that is on the scale in view: on the way between two, one has changed before the other.
    if (!inAbout && scalesOf(SCREENS[ws.screen] ?? {}).includes(railScale as PlaceScale)) beforeAbout = { screen: ws.screen, scale: railScale };
  });
  $effect(() => {
    if (!inAbout) return;
    untrack(() => {
      if (aboutEntry()) return;
      navTop = ++navAt;
      history.pushState({ ...(history.state ?? {}), sseNav: navAt, sseAbout: true }, "", location.href);
    });
    return () => (about.start = false);
  });
  function putAboutAway() {
    if (about.start) startOpen = true;
    railScale = beforeAbout.scale;
    ws.screen = beforeAbout.screen;
  }
  function leaveAbout() {
    // Through the browser's own Back, so the step is not left behind in its history.
    if (aboutEntry()) history.back();
    else putAboutAway();
  }
  // The camera goes on the bookmark only while the view that keeps it is in front (PC1).
  const cameraNow = () => (ws.camera && ws.screen !== "switchboard" ? ws.camera : instrumentNow() === lastCameraScreen ? lastCamera : null);
  let lastCamera: Whereabouts["pose"] = null;
  let lastCameraScreen = "";
  $effect(() => {
    if (ws.screen !== "switchboard") {
      lastCamera = ws.camera ?? null;
      lastCameraScreen = ws.screen;
    }
  });
  /** An instrument as a record keeps it (its screen document's own id), and the screen for one: a record never keeps the shell's key. */
  const instrumentOf = (screenKey: string): string => SCREENS[screenKey]?.id ?? screenKey;
  const screenOf = (instrument: string): string | undefined => Object.keys(SCREENS).find((k) => SCREENS[k]!.id === instrument);
  const whereabouts = (): Whereabouts => ({ scope: scene.system, now_yr: ws.now_yr, ...(ws.time ? { now_s: sincePresent(ws.time.view_s) } : {}), instrument: instrumentOf(instrumentNow()), scale: railScale, ...(place?.id ? { above: place.id } : {}), ...(place?.site && !place.site.arrive && !(instrumentNow() === "surface" && ws.airSeat) ? { site: place.site } : {}), ...(ws.view ? { view: ws.view } : {}), selected: ws.selection, pose: cameraNow(), route: routeNow(), ...(instrumentNow() === "surface" && ws.airSeat ? { aloft: ws.airSeat() } : {}) });
  /**
   * The route the view in front shows (travelogues TL2): the ship selected, over its track as the chart draws it; on
   * Voyages, the party's ship while it flies a committed flight. The shutter keeps it on the card by itself.
   */
  function routeNow(): RouteRef | null {
    const tracks = shipsFeed.tracks;
    const here = routeHere(ws.selection, tracks);
    if (here) return here;
    const p = ws.party;
    if (instrumentOf(instrumentNow()) === VOYAGES_INSTRUMENT && p?.flight) return routeHere(p.ship, tracks) ?? routeFrom({ ship: p.ship });
    return null;
  }
  function markHere(): Card {
    const words = SCREENS[instrumentNow()]?.label ?? instrumentNow();
    // A card of a route is named for its ship, as the chart names it (TL2).
    const at = whereabouts();
    const ship = at.route ? (shipsFeed.tracks.get(at.route.ship)?.name ?? null) : null;
    return makeCard(ws.bookmarks ?? [], at, ship ?? (railScale === "world" || railScale === "system" ? (selName ?? scene.title) : scene.title), String(words));
  }
  ws.markHere = markHere;
  /** This view as a postcard: its date fixed, and the weather drawn on it now (never one left on the view by a card opened before). */
  function postcardHere(): Card & { at_yr: number } {
    const b = fixDate(markHere(), ageYears(seenSecond(ws), ws.birth_s ?? PRESENT_S));
    // Taken on the way down (TL8), it comes back by that landing: the moment itself is nowhere else to be found.
    const seen = lastLanding as { phase?: string; launch?: { fly?: unknown } } | null;
    if (canLand(b) && seen?.phase === "flying") b.travel = travelFor({ by: "landing" }, undefined)!;
    // One taken as a rocket leaves is of that launch (LP6), from the start of it.
    else if (canLaunch(b) && seen?.launch?.fly) b.travel = travelFor({ by: "launch" }, undefined)!;
    const { weather: _was, ...look } = b.view ?? DEFAULT_VIEW;
    const view = ws.weatherOn ? { ...look, weather: ws.weatherOn } : look;
    return b.view || ws.weatherOn ? { ...b, view } : b;
  }
  ws.postcardHere = postcardHere;
  /**
   * The one way to a record of where and how (DR3b, drive API design 4.4): a bookmark, a postcard's bookmark, a place
   * link, a walk's place step. The system first (a bookmark of another system opens it), then the scale and world, the
   * instrument, the landing site, the date, the view style and the camera. Refused in words, before anything moves, when it
   * cannot be reached from here.
   */
  function go(to: ViewRecord, fly: "landing" | "launch" | null = null): string | void {
    dropNext();
    // The system as the place line names it: "" is the campaign's own first system.
    const sys = to.scope === base.system ? "" : to.scope;
    if (!cardReachable(to, scene.system)) return "That place is in another universe, not this campaign's";
    if (sys && sys !== (viewing?.system ?? "") && !adoptedSystems.some((x) => x.system === sys)) return "That system is not in this campaign";
    const key = to.instrument === undefined ? undefined : screenOf(to.instrument);
    if (to.instrument !== undefined && !key) return "That instrument is not in this version of SSE4";
    const scale = to.scale && (to.scale === "workshop" || isPlaceScale(to.scale)) ? (to.scale as RailScale) : undefined;
    // Exact (a bookmark): its selection and camera are set, not kept.
    const exact = to.selected !== undefined;
    if (sys !== (viewing?.system ?? "")) showSystem(sys);
    if (exact) ws.select(to.selected ?? null);
    const world = to.world ?? (scale === "world" ? (to.selected ?? undefined) : undefined);
    if (scale === "workshop") toWorkshop();
    else if (scale === "world") toWorld(world);
    else if (scale) {
      // A place above a system that its view is not on yet: open the view on it.
      if (to.above && to.above !== notes[scale]?.id) {
        opening = { ...opening, [scale]: to.above };
        if (railScale === scale) openings++;
      }
      toScale(scale);
      // The whole galaxy from its Local galaxy: back on the galaxy's first instrument.
      if (scale === "galaxy" && !key && ws.screen === LOCAL_GALAXY_SCREEN) {
        const first = railOf(SCREENS, "galaxy")[0]?.lines[0]?.screen;
        if (first) ws.screen = first;
      }
    }
    // The instrument, where the scale has it (a screen on another scale's rail is not opened at this one).
    if (key) {
      const on = scalesOf(SCREENS[key]!);
      if (!scale || scale === "workshop" || !on.length || on.includes(scale)) ws.screen = key;
      // A world In space (a place link's `~system` at a world) is framed on it, unless the record keeps its own camera.
      if (railScale === "world" && key === "system" && !(exact && to.pose)) void inSpace();
    }
    // A landing site (Voyages' "Land here"): the Land screen picks it up once it has read the world.
    if (to.site && world) ((ws.landing_site = { body: world, ...to.site, ...(fly ? { fly } : {}) }), (lastLanding = toldLanding = null));
    // Watched from inside a world's air (HL1): the ground view goes down to the craft the camera is about.
    if (to.aloft && to.pose && world) ws.airAsk = { id: to.pose.about, body: world, from: { seat: to.aloft, pose: to.pose } };
    if (typeof to.at_s === "number" && ws.time) ws.setClock!(lookAt(ws.time, fromPresent(to.at_s)));
    else if (typeof to.at_yr === "number") ws.setTime(to.at_yr);
    if (to.view) setView({ ...to.view, framed: (ws.view?.framed ?? 0) + 1 });
    // The camera, through the view's camera port (the view takes the aim when it can).
    if (exact) ws.aim = to.aloft ? null : (to.pose ?? null);
  }
  /** A place, as the record it writes: its screen (the shell's key, as a link writes it) becomes the instrument. */
  const placeRecord = (p: Place): ViewRecord => {
    const scope = p.system || base.system;
    const instrument = p.screen && SCREENS[p.screen] && scalesOf(SCREENS[p.screen]!).includes(p.scale) ? instrumentOf(p.screen) : undefined;
    return { scope, scale: p.scale, ...(p.world ? { world: p.world } : {}), ...(p.id ? { above: p.id } : {}), ...(instrument ? { instrument } : {}), ...(p.site ? { site: p.site } : {}) };
  };
  // Postcards (PC3, PC4): the wall's Go there and Keep this system, and a postcard opened from outside as a visit.
  $effect(() => {
    const go = (e: Event) => ((wentOn = false), void goPostcardTo((e as CustomEvent<GoPostcard>).detail));
    const paste = (e: Event) => {
      const t = (e as CustomEvent<unknown>).detail;
      if (typeof t === "string") void drive("keep_clip", { text: t });
    };
    // FC4: Take a postcard from the camera's menu: this view, its camera, zoom, lens and date, kept on a card.
    const take = () => void drive("take_postcard");
    window.addEventListener(GO_POSTCARD_EVENT, go);
    window.addEventListener(PASTE_CLIP_EVENT, paste);
    const whole = (e: Event) => void drive("postcard_picture", { front: "route", id: (e as CustomEvent<string>).detail });
    window.addEventListener(ROUTE_FRONT_EVENT, whole);
    window.addEventListener("sse:take-postcard", take);
    return () => {
      window.removeEventListener(GO_POSTCARD_EVENT, go);
      window.removeEventListener(PASTE_CLIP_EVENT, paste);
      window.removeEventListener(ROUTE_FRONT_EVENT, whole);
      window.removeEventListener("sse:take-postcard", take);
    };
  });
  // A postcard pressed anywhere (the wall, a pack's own page): its system is opened first where it never has been, and
  // what it shows that the campaign does not hold is offered, never added unasked (postcards/arrive.ts).
  let lacking = $state.raw<{ card: Postcard; from: Card; to: Card; pack: string | null; lacks: Lacks } | null>(null);
  let putting = $state(false);
  let lackWhy = $state<string | null>(null);
  let lackDialog: HTMLDialogElement | undefined = $state();
  let going = 0;
  /** The second a card is of; the date in view where it keeps none. */
  const dateOfCard = (to: Card): bigint => (typeof to.at_s === "number" ? fromPresent(to.at_s) : typeof to.at_yr === "number" ? atAge(ws.birth_s ?? PRESENT_S, to.at_yr) : seenSecond(ws));
  async function goPostcardTo(g: GoPostcard) {
    const s = session;
    if (!s) return;
    const turn = ++going;
    const pack = g.set?.pack ?? null;
    let card = g.card;
    // A set kept for its pack's own world (the History of spaceflight) is placed once the Solar System is open.
    if (g.set?.here && card.bookmark.scope === g.set.here) {
      await drive("sol");
      const placed = () => postcardSets.list.find((x) => x.id === g.set!.id)?.cards.find((c) => c.id === card.id);
      for (let i = 0; i < 100 && placed()?.bookmark.scope !== SOL; i++) await new Promise((r) => setTimeout(r, 100));
      card = placed() ?? card;
    }
    const stack = s.stack().base as readonly PackDoc[];
    const r = checkPostcard({ schema: "sse.postcard/1", id: "go", name: "go", bookmark: cardHere(card.bookmark, base.universe.id, stack, STARTER_IDS), world: { how: "here" } });
    if (!r.ok) return void (clipNote = r.why);
    // A picture picked along a route is where a press goes; the journey plays when it is asked for.
    const { travel: way, ...still } = r.postcard.bookmark;
    const to: Card = way && !(still.picked && !g.play) ? { ...still, travel: way } : still;
    if (to.scope !== base.system && !adoptedSystems.some((x) => x.system === to.scope)) {
      const o = howToOpen(to.scope, stack, STARTER_IDS);
      if (!o) return void (clipNote = `“${card.name}” is of a system that is not in this campaign. ${card.world.how === "clip" ? "Open the card and press Keep this system to put it in." : ""}`);
      await drive(o.command, "id" in o ? { id: o.id } : {});
    }
    const a = await arrival(s, card, to, pack, dateOfCard(to), ws.birth_s ?? PRESENT_S);
    if (turn !== going) return;
    if (!a.lacks) return void setOff(a.to);
    lackWhy = null;
    lacking = { card, from: to, to: a.to, pack, lacks: a.lacks };
    lackDialog?.showModal();
  }
  /** Whether a camera stands by a ship: the campaign's, or one a pack flies, which goes by its log's own name and no address. */
  const flownBy = (about: string | undefined): boolean => !!about && (!about.includes("/") || /\/ship:[^/]+$/.test(about));
  async function setOff(to: Card) {
    const r = await drive("travel", { to });
    if (r.status === "refused") return void (clipNote = r.why);
    // A camera beside a ship cannot be aimed before the view has the ship (one just put there, or in a system just
    // opened), so it is asked again until it is there, or somebody takes the view in hand.
    const beside = to.pose?.about;
    // A card of a ship on the Shipyard's stage opens that ship.
    const built = beside && yardDesign(beside);
    if (built) return void (ws.yardAsk = { design: built, n: (ws.yardAsk?.n ?? 0) + 1 });
    if (!beside || !flownBy(beside)) return;
    const turn = going;
    const hands = new AbortController();
    for (const e of ["pointerdown", "wheel", "keydown"]) window.addEventListener(e, () => hands.abort(), { capture: true, once: true, signal: hands.signal });
    // Each asking starts the going there again, so one is given time: a slow page takes seconds to read the ship's build.
    for (let i = 0, asked = -16; i < 120 && turn === going && !hands.signal.aborted; i++) {
      await new Promise((r) => setTimeout(r, 500));
      if (ws.camera?.about === beside && ws.aim === null) break;
      if (i - asked >= 16 && shipsFeed.now?.ships.some((x) => x.construct === beside)) ((asked = i), (ws.aim = { ...to.pose! }));
    }
    hands.abort();
  }
  /** The answer: put it there first, or go and see the place as it is. */
  async function answerLack(put: boolean) {
    const l = lacking;
    if (!l || !session || putting) return;
    let to = l.to;
    if (put) {
      putting = true;
      lackWhy = null;
      const r = await putThere(session, ws, l.card, l.from, l.lacks, dateOfCard(l.from), l.pack, ws.birth_s ?? PRESENT_S);
      putting = false;
      if (!r.ok) return void (lackWhy = `It could not be put there: ${r.message}.`);
      if (r.note) clipNote = r.note;
      ws.revision++;
      to = r.to;
    }
    lackDialog?.close();
    void setOff(to);
  }
  // What the last shutter press says beside "Postcard kept": why its front cannot be drawn here, or nothing.
  let takenNote: string | null = null;
  function shutter(): string | null {
    takenNote = null;
    void drive("take_postcard", { then: "stay" });
    return takenNote;
  }
  // A kept view becomes a postcard: its date is fixed to now.
  function fixItsDate(b: Card): void {
    if (!isPostcard(b)) ws.bookmarks = (ws.bookmarks ?? []).map((x) => (x.id === b.id ? fixDate(x, ws.now_yr) : x));
  }
  // "Make a postcard" on a Bookmarks row (PC5): the bookmark's date is fixed and the wall opens on it.
  function makePostcard(b: Card): string | null {
    const why = postcardBlocker(b);
    if (why) return why;
    fixItsDate(b);
    openOwn(b.id);
    ws.screen = "postcards";
    return null;
  }
  function openPostcard(text: string): boolean {
    const r = readPostcard(text);
    if (!r.ok) {
      clipNote = r.why;
      return false;
    }
    visit(r.postcard);
    ws.screen = "postcards";
    return true;
  }
  // A picture saved from a card carries its postcard (PC9; Alex 11 Dec 2026): dropped back on the app it reopens the
  // view. One taken in this campaign goes straight there (its place, camera, zoom, lens and date); one from anywhere
  // else, or one whose place cannot be reached here, opens on the wall as a visit, drawn live from the same record.
  async function reopenPostcard(p: Postcard) {
    const w = p.world;
    const ours = !!session && (w.how === "here" || (w.how === "clip" && w.origin?.universe.id === session.universe.id));
    if (ours) {
      const r = await drive("go", { to: p.bookmark });
      if (r.status === "done") return void (clipNote = `Back at the view of the postcard "${p.name}".`);
    }
    visit(p);
    ws.screen = "postcards";
  }
  // A postcard link (`#postcard=…`) opens as a visit once the session is up; the address bar then drops it.
  const linkedPostcard = typeof location === "undefined" || !/[#&]postcard=/.test(location.hash) ? null : location.hash;
  let postcardTaken = false;
  $effect(() => {
    if (!session || postcardTaken || !linkedPostcard) return;
    postcardTaken = true;
    untrack(() => {
      if (openPostcard(linkedPostcard)) history.replaceState(history.state, "", location.pathname + location.search);
    });
  });
  let moreOpen = $state(false);
  // The performance readout (PF1): off by default, remembered per device.
  let perfOn = $state(loadPref("perf.readout") === "on");
  // At once, so a readout left on also times the start-up calls.
  perf.setEnabled(loadPref("perf.readout") === "on");
  let moreBtn = $state<HTMLElement | null>(null);
  $effect(() => {
    perf.setEnabled(perfOn);
    savePref("perf.readout", perfOn ? "on" : "off");
  });

  let theme = $state(loadPref("theme") === "night-chart" ? "night-chart" : "chart-room");
  // Symbols are chosen apart from the theme (H8.4A); the theme only says what it can carry.
  const previews = ALL_THEMES.map((t) => ({ id: t.id, name: t.name, style: themeCss(t.id, ALL_THEMES), capability: t }));
  const symbols = createSymbols((workspaceDoc as unknown as ScreenDoc).symbology, () => THEMES.find((t) => t.id === theme) ?? THEMES[0]!, () => previews);
  $effect(() => {
    const root = document.documentElement;
    root.setAttribute("style", themeCss(theme));
    root.style.colorScheme = THEMES.find((t) => t.id === theme)?.mode ?? "light";
    root.dataset.theme = theme;
    savePref("theme", theme);
  });

  let session = $state<ViewSession | null>(null);
  // KR2c: the screens' revision moves when a write lands that touches what they draw from: the universe's facts, the
  // galaxy and star map, the packs, or what players know (the op table's `touches`). The clock has its own follow
  // (`ws.time`), flights their own feed, branches and jobs their own panels, so a clock step or a held flight moves no
  // revision. Views no longer bump it by hand after a write.
  // At most one move a quarter second (the first at once, the last when the quarter is up), so a run of writes (rolling
  // every world of a sector) redraws the screens a few times, not once a write.
  $effect(() => {
    let last = 0;
    let trailing: ReturnType<typeof setTimeout> | undefined;
    const bump = () => {
      trailing = undefined;
      last = performance.now();
      ws.revision++;
    };
    const stop = session?.watch?.(() => {
      if (trailing !== undefined) return;
      const wait = REVISION_GAP_MS - (performance.now() - last);
      if (wait <= 0) bump();
      else trailing = setTimeout(bump, wait);
    }, ["system", "sky", "stack", "known"]);
    ws.reviseNow = () => {
      if (trailing === undefined) return;
      clearTimeout(trailing);
      bump();
    };
    return () => (stop?.(), clearTimeout(trailing), (ws.reviseNow = undefined));
  });
  // The Grand Zoom (GZ3/GZ8): a journey from the cosmic web down to a place, played over the chart room. Opened from
  // More (down to the place in front) or by a link whose way in starts at the web (`#chart/world/...?from=web`, the
  // link to share). The chart room behind is on the destination from the start, so it reads while the journey plays;
  // below the levels the player draws, the journey fades onto it at the end (the hand-over).
  let journeyOpen = $state(typeof location !== "undefined" && splitApproach(location.hash).approach?.from === "web");
  /** Where a journey opened now goes: the place in the link (or in front), its rung, and its system. */
  type JourneyGoes = { /** The world it goes to, else the system. */ world?: string | null; to: LadderRung; system: string; handover: boolean; card?: Card; approach?: Approach; room?: JourneyRoom; end?: { eye_dir: Pose["eye_dir"]; up: Pose["up"] } };
  const journeyEndOf = (j: JourneyGoes) => {
    const end = j.end ?? cardEnd(j.card?.pose);
    return end && { ...end, in_system: j.card?.instrument === SYSTEM_SCREEN_ID };
  };
  function journeyFor(hash: string, system: string): JourneyGoes {
    const pl = parsePlaceHash(splitApproach(hash).hash);
    const sys = pl?.system || system;
    // From the web itself there is nowhere further out to start, so it goes down to our galaxy (GZM2): where one looks
    // from after choosing a home there.
    const place: LadderRung = pl ? rungOfPlace(pl) : "cluster";
    const to: LadderRung = place === "web" ? (sys ? "galaxy" : "cluster") : place;
    return { to, system: sys, world: pl?.world ?? null, handover: !!sys && rungRank(to) > rungRank("galaxy"), approach: { ...ZOOM_IN_FROM, ...myZoom(), ...splitApproach(hash).approach } };
  }
  /** The viewer's own zoom goes as they last had it: straight or cinematic, the destination marked or not (GZM1). */
  const myZoom = (): Pick<Approach, "path" | "mark"> => ({ ...(loadPref("zoom.path") === "cinematic" ? { path: "cinematic" as const } : {}), ...(loadPref("zoom.mark") === "0" ? { mark: false } : {}) });
  // Worked out once when the journey opens (a link's place, or the place in front for More), not followed after. A
  // postcard's journey (TL4) carries the card, its way of arriving and the chart room's levels below the galaxy.
  let journeyGoes = $state.raw<JourneyGoes | null>(null);
  /**
   * The view in front at Real scale, for a zoom to end on (Alex, 26 Dec 2026: "a realistic dive means the bottom level should
   * probably be real scale"). A camera about a world stands as well there; one about a star at Readable frames orbits drawn
   * nowhere near their places, so the journey frames the system itself, from the same side. The flat Chart has no Real scale,
   * so from there it ends in True, as the zoom has been all the way.
   */
  function inRealScale(rec: ViewRecord): Card {
    if (rec.instrument !== SYSTEM_SCREEN_ID || (rec.view?.scale ?? "readable") === "real") return rec as Card;
    const real = { ...rec, view: { ...(rec.view ?? DEFAULT_VIEW), ...((rec.view ?? DEFAULT_VIEW).style === "chart" ? { style: "true" as const } : {}), scale: "real" as const } } as Card;
    const about = rec.pose && scene.subjects.find((s) => s.address === rec.pose!.about);
    if (!about || about.parent) return real;
    const { pose, ...rest } = real;
    return { ...rest, frames: { eye_dir: pose!.eye_dir, up: pose!.up } } as Card;
  }
  /** The campaign's other systems that a zoom may name as it passes: those the table has at least heard of ("Known to"). The
   * star of a hidden one is still drawn, with nothing said of it (Alex, 27 Dec 2026). */
  async function namedBeside(system: string): Promise<{ system: string; name: string }[]> {
    const all = [{ system: base.system, title: ownTitle }, ...adoptedSystems].filter((x) => x.system !== system && x.title);
    const told = await tableLandmarks(session!, all.map((x) => x.system), BigInt(knownAt(ws).at_s));
    return all.filter((x) => (told.get(x.system) ?? "gm_only") !== "gm_only").map((x) => ({ system: x.system, name: x.title }));
  }
  function openJourney() {
    // Down to a place inside a system (GZB1): the same journey a postcard of this very view would play, so the levels
    // below the galaxy are the chart room's own screens carried by their camera ports and it ends exactly on the view
    // in front, instead of fading from the whole galaxy straight onto the system (eight factors of ten in one fade).
    // Only when the place in front is below the galaxy (the link's place, as before); above it the journey ends there.
    const goes = journeyFor(location.hash, viewing?.system || scene.system || "");
    if (goes.handover && !travel({ ...inRealScale(recNow()), travel: { ...ZOOM_IN_FROM, ...myZoom(), from: "web" } })) return;
    journeyGoes = goes;
    journeyOpen = true;
  }

  // Travelogues (TL4, with the Grand Zoom's lower levels GZ3): Go there on a card with a way of arriving plays it. The
  // journey starts where the card says (the cosmic web, the galaxy, the system...), passes down through the chart room's
  // own screens and ends exactly on the card's camera. A card without one simply opens (`go`); one whose journey
  // starts from another card first opens that card, then travels down from there.
  function travel(to: ViewRecord & { travel?: unknown }): string | void {
    const card = to as Card;
    const t = travelFrom(card.travel);
    // A card that rides its route (TL3) opens as kept, then rides; after a zoom, the ride follows the zoom's end.
    const rides = ridesRoute({ travel: t ?? undefined, ...(card.route ? { route: card.route } : {}) });
    // One of a landing (TL8) or a launch (LP6) flies it: at once, or when the zoom to its site has ended.
    const flies = fliesAt(card);
    const cut = () => {
      const why = go(to, flies);
      if (!why && rides) openRide(card, wentOn);
      wentOn = false;
      if (!why) nextAfter(card);
      return why;
    };
    if (!t || t.from === undefined || t.from === "here") return cut();
    if (!cardReachable(card, scene.system)) return "That place is in another universe, not this campaign's";
    const end = cardRung(card);
    let from: LadderRung;
    if (isCardFrom(t.from)) {
      const startId = t.from.card;
      const other = (ws.bookmarks ?? []).find((b) => b.id === startId);
      if (!other) return "This journey starts from a postcard that is not in this campaign";
      const why = go(other);
      if (why) return why;
      // Down from the other card's level when it is above this one in the same system; else from the system.
      const r = cardRung(other);
      from = other.scope === card.scope && rungRank(r) < rungRank(end) ? r : "system";
    } else from = t.from;
    if (rungRank(from) >= rungRank(end)) return cut();
    journeyGoes = { to: end, system: card.scope, world: rungRank(end) >= rungRank("world") ? (card.world ?? card.pose?.about ?? card.selected ?? null) : null, handover: false, card, approach: { ...t, from }, room: cardRoom(card), ...(framesItself(card) ? { end: framesItself(card)! } : {}) };
    rideAfter = rides ? card : null;
    flyAfter = flies ? card : null;
    journeyOpen = true;
  }

  // The ride (TL3): the card's route swept on the screen in front, its date only. Opened by a card that rides, at once
  // or when its zoom has ended; the zoom's last Go on starts it.
  let riding = $state.raw<{ card: Card; start: boolean; from_s: number } | null>(null);
  let rideAfter: Card | null = null;
  let flyAfter: Card | null = null;
  // One travelogue over several cards (LP6): a card whose flight or ride has ended goes on to the card it names, after a
  // few seconds to look at how it ended. Going anywhere else, or Stay here, ends it.
  const NEXT_MS = 7000;
  let onward: { card: Card; by: "landing" | "launch" | "ride"; next: string } | null = null;
  let coming = $state.raw<{ id: string; name: string } | null>(null);
  let comingIn: ReturnType<typeof setTimeout> | undefined;
  /** The card being gone to was gone on to: its ride sets off without a press. */
  let wentOn = false;
  function dropNext() {
    clearTimeout(comingIn);
    onward = null;
    coming = null;
  }
  function nextAfter(card: Card) {
    const by = fliesAt(card) ?? (ridesRoute(card) ? "ride" : null);
    const next = travelFrom(card.travel)?.next?.card;
    if (by && next) onward = { card, by, next };
  }
  const nextCard = (id: string) => {
    const own = (ws.bookmarks ?? []).find((b) => b.id === id);
    if (own) return { name: own.name, go: () => void drive("travel", { to: own }) };
    for (const set of postcardSets.list) {
      const card = set.cards.find((c) => c.id === id);
      if (card) return { name: card.name, go: () => void goPostcardTo({ card, set, play: true }) };
    }
    return null;
  };
  function flightEnded(by: "landing" | "launch" | "ride") {
    if (onward?.by !== by) return;
    const id = onward.next;
    const next = nextCard(id);
    dropNext();
    if (!next) return void (clipNote = "The postcard this one goes on to is not in this campaign.");
    coming = { id, name: next.name };
    comingIn = setTimeout(goNext, NEXT_MS);
  }
  function goNext() {
    const next = coming && nextCard(coming.id);
    dropNext();
    if (!next) return;
    riding = null;
    wentOn = true;
    next.go();
  }
  /** What the Land screen last told, beside what it tells now: a flight there that has just ended. */
  function sawLanding(was: Json | null, now: Json) {
    type Told = { phase?: string; site?: { lat_deg: number; lon_deg: number }; launch?: { gone?: boolean } } | null;
    const [a, b, at] = [was as Told, now as Told, onward?.card.site];
    if (!at || !b?.site || Math.abs(b.site.lat_deg - at.lat_deg) > 1e-3 || Math.abs(b.site.lon_deg - at.lon_deg) > 1e-3) return;
    if (onward!.by === "landing" && a?.phase === "flying" && b.phase === "down") flightEnded("landing");
    if (onward!.by === "launch" && b.launch?.gone && !a?.launch?.gone) flightEnded("launch");
  }
  // Any picture along the ride may be the card's (Alex 31 Dec 2026): the view in front becomes its front and where a
  // press on it opens. A pack's own card is left alone, and the campaign keeps one of its own.
  let rideSays = "";
  function pictureFromRide(): string | void {
    if (!riding) return "No postcard's route is being ridden";
    const here = postcardHere();
    const why = postcardBlocker(here);
    if (why) return (rideSays = why);
    const { list, id } = withPicture(ws.bookmarks ?? [], riding.card, here);
    rideSays = id === riding.card.id ? "Its picture now. A press on the postcard opens here." : "Kept as a postcard of your own with this picture. A press on it opens here.";
    ws.bookmarks = list;
    dropStamp(here.scope, id);
    riding = { ...riding, card: list.find((b) => b.id === id)! };
  }
  function wholeRouteFront(id: string | undefined): string | void {
    const c = (ws.bookmarks ?? []).find((b) => b.id === (id ?? riding?.card.id));
    if (!c?.route) return "There is no such postcard of a route";
    ws.bookmarks = withRouteFront(ws.bookmarks ?? [], c.id);
    dropStamp(c.scope, c.id);
  }
  function openRide(card: Card, start: boolean) {
    if (!card.route) return;
    riding = { card, start, from_s: sincePresent(ws.time!.view_s) };
  }
  function journeyClosed(finished = false) {
    journeyOpen = false;
    journeyGoes = null;
    const then = rideAfter;
    const down = flyAfter;
    rideAfter = flyAfter = null;
    if (finished && then) openRide(then, true);
    if (finished && down) go(down, fliesAt(down));
    if (finished && (then ?? down)) nextAfter((then ?? down)!);
  }

  /** The port of the view in front now: the last mounted view with a camera. */
  const frontPort = (): ViewPort | null => [...handles].reverse().find((h) => h.port)?.port ?? null;
  /** Wait (a few seconds at most) for a view with a camera to be in front and to have one. */
  async function portReady(want?: (p: ViewPort) => boolean): Promise<ViewPort | null> {
    for (let i = 0; i < 400; i++) {
      const p = frontPort();
      if (p && p.pose() && (!want || want(p))) return p;
      await new Promise((r) => setTimeout(r, 25));
    }
    return null;
  }
  /**
   * The chart room's levels for a card's journey (GZ3). The system is System 3D in True at Real scale, centred on the
   * system's star and aimed at the card's world wherever it is drawn; the world is System 3D centred on that world;
   * the card's own level is the card's own screen, carried by its port to the card's exact camera. Each is a screen of
   * its own to the player, so a change between them dips through the page's ground (GZ-F1b).
   */
  const framesItself = (card: Card) => (card as Card & { frames?: { eye_dir: Pose["eye_dir"]; up: Pose["up"] } }).frames;
  function cardRoom(card: Card): JourneyRoom {
    const end = cardRung(card);
    const world = card.world ?? card.pose?.about ?? card.selected ?? null;
    const rungs = (["system", "world", "site"] as LadderRung[]).filter((r) => rungRank(r) <= rungRank(end) && (r !== "world" || !!world || end === "world"));
    const screenOf = (r: LadderRung) => (r === end ? "card" : r);
    let port: ViewPort | null = null;
    let screen = "";
    let about = "";
    // On the card's own screen: how wide it is once seen on its own, and the lens it opened with (it goes over to the card's
    // from there on).
    let alone_m = 0;
    let lens = 45;
    const trueView = { ...(ws.view ?? DEFAULT_VIEW), style: "true" as const, seen: "free" as const, scale: "real" as const, hud: false };
    const fovOf = (p: ViewPort | null) => p?.pose()?.fov_deg ?? 45;
    const poseFor = (cam: JourneyCamera) => {
      if (screen === "card") {
        const p = journeyPose(cam, { about, fov_deg: lens });
        return card.pose && !framesItself(card) ? endingOn(p, card.pose, cam.width_m, alone_m || cam.width_m) : p;
      }
      // The system: about the star, aimed at the world where the view draws it (the view slides its centre there).
      if (screen === "system" && world && port) {
        const at = port.where?.(world) ?? null;
        // From its star over to it, once the two stand well apart.
        if (at) {
          const u = overToWorld(cam.width_m, Math.hypot(...at));
          return journeyPose(cam, { about, target_m: [at[0] * u, at[1] * u, at[2] * u], ...(u >= 1 ? { look_at: world } : {}), fov_deg: fovOf(port) });
        }
      }
      return journeyPose(cam, { about, fov_deg: fovOf(port) });
    };
    return {
      rungs,
      screenOf,
      async prepare(r, cam) {
        screen = screenOf(r);
        if (screen === "card") {
          const why = go(card);
          if (why) return { ok: false, note: why };
          // A card kept no camera (the Land screen keeps none): its own screen opens as kept, and the journey ends there.
          if (framesItself(card)) {
            port = await portReady();
            about = port?.pose()?.about ?? "";
          } else if (!card.pose) {
            port = null;
            about = "";
            return { ok: true };
          }
          else {
            const want = card.pose.about;
            port = await portReady((p) => p.pose()?.about === want);
            about = want;
          }
        } else if (screen === "system") {
          const why = go({ scope: card.scope, scale: "system", instrument: SYSTEM_SCREEN_ID, view: trueView, selected: null, at_yr: card.at_yr });
          if (why) return { ok: false, note: why };
          port = await portReady();
          about = port?.pose()?.about ?? "";
        } else {
          // The world: System 3D brings it to its centre first (the port's aim), then the journey carries the camera.
          ws.select(world);
          port = await portReady();
          if (port && world) {
            const r2 = await port.aim(journeyPose(cam, { about: world, fov_deg: fovOf(port) }));
            if (!r2.ok) return { ok: false, note: r2.why };
          }
          about = world ?? "";
        }
        if (!port) return { ok: false, note: "the view did not open" };
        lens = fovOf(port);
        port.set(poseFor(cam));
        await port.settled("proper");
        return { ok: true };
      },
      set(cam, alone) {
        alone_m = alone;
        if (port && about) port.set(poseFor(cam));
      },
      finish() {
        // The card exactly: its own record, camera and all, as Go there without a journey. One the journey framed is there.
        if (framesItself(card)) return;
        go(card);
      },
      apart() {
        if (!world || !port?.where) return null;
        if (screen === "system") return port.where(world);
        // A view about the world itself: its star's place there, the other way round.
        if (about !== world) return null;
        const of = (id: string) => scene.subjects.find((s) => s.address === id);
        let top = of(world);
        for (let i = 0; top?.parent && i < 8; i++) top = of(top.parent);
        const star = top && top.address !== world ? port.where(top.address) : null;
        return star && [-star[0], -star[1], -star[2]];
      },
      box() {
        // The biggest picture of the screen in front.
        const all = [...document.querySelectorAll<HTMLCanvasElement>(".app canvas")].filter((c) => c.checkVisibility?.() ?? true).map((c) => c.getBoundingClientRect());
        const r = all.sort((a, b) => b.width * b.height - a.width * a.height)[0];
        if (!r || !(r.height > 0)) return null;
        const c = port?.centre?.() ?? [0.5, 0.5];
        return { x: r.left, y: r.top, w: r.width, h: r.height, at: [r.left + c[0] * r.width, r.top + c[1] * r.height] };
      },
      widest(r) {
        return screenOf(r) === screen && port ? (port.widths?.()?.widest_m ?? null) : null;
      },
    };
  }
  // Style documents (H8.9): checked for this device's measured tier.
  const styleHost = createStyles(() => [...REGISTRY, ...PLAYER_STACK] as never, () => session?.device()?.tier ?? "standard");
  let failure = $state<string | null>(null);
  watchProblems();
  listenForApp();
  // An error the page met that no message on screen shows (FB3; Alex 16 Dec 2026, Tars kicks in whenever an error is
  // shown): a small notice offers Ask Tars and Report this. Once per distinct message; the browser's own
  // housekeeping errors are left out.
  let pageProblem = $state<string | null>(null);
  const helpOffered = new Set<string>();
  function offerHelp(message: string) {
    // Code that did not arrive has its own notice (SiteUpdate.svelte).
    if (!message || quietError(message) || partMissing(message) || helpOffered.has(message)) return;
    helpOffered.add(message);
    pageProblem = message.slice(0, 300);
  }
  addEventListener("error", (e) => offerHelp(String(e.message || e.error || "")));
  addEventListener("unhandledrejection", (e) => offerHelp(String((e.reason as { message?: unknown })?.message ?? e.reason ?? "")));
  let status = $state({ kernel: "", tier: "", hash: "", stack: "", campaign: false });
  async function loadPacks(): Promise<unknown[]> {
    const packs = await Promise.all(stackDoc.packs.map(async (p) => (await fetch(new URL(p, document.baseURI))).json()));
    perf.stamp("startup.packs", performance.now());
    return packs;
  }

  // Sharing with players (V4): recording starts as the campaign opens, before any fact is entered.
  let share = $state<Share | null>(null);
  // The party's ship (run-through): the table always knows where it is, so every change goes to the players' screens.
  // It never moves their view: that is the GM's "Send this view".
  $effect(() => {
    const p = ws.party ? ($state.snapshot(ws.party) as unknown as Json) : null;
    if (share) share.host.setState({ party: p });
  });
  // The layouts the GM made (PB13) go to the players' screens, so a role or a send can name one.
  $effect(() => {
    const l = $state.snapshot(ws.layouts ?? []) as unknown as Json[];
    if (share) share.host.setState({ layouts: l });
  });
  // What each role keeps on its console (CN1), with the postcards and tags its tabs are drawn from.
  $effect(() => {
    const src = { consoles: $state.snapshot(ws.consoles) ?? emptyConsoles(), bookmarks: $state.snapshot(ws.bookmarks ?? []) as Card[], tags: ws.tags ?? null };
    const sh = share;
    if (sh) untrack(() => sh.setConsoles(src));
  });
  // How the campaign's old screens look (tube.ts): kept with it, drawn here, and sent to every players' screen.
  $effect(() => {
    const o = readOldScreens($state.snapshot(ws.old_screens));
    oldScreens.now = o;
    share?.setOldScreens(o);
  });
  // Films say how fast they run (speed-mark.ts) unless the game master turned it off, on every players' screen too.
  $effect(() => {
    const on = ws.speed_marks !== false;
    speedMarks.on = on;
    share?.setSpeedMarks(on);
  });
  // The table for the Switchboard (PB2): the share, with the live view as its first source.
  $effect(() => {
    ws.table = share && session
      ? tablePort(share, () => here(), {
          session,
          bodies: () => bodies.filter((b) => !b.parent || b.parent === bodies[0]?.address),
          scope: () => factsAuthored.scope,
          at_yr: () => factsAuthored.at_yr,
          onchange: () => (ws.revision++, ws.notePhysics()),
        }, goesWords, { state: ownView, set: showOwnView })
      : undefined;
  });
  /** How the live view goes to players (PV2): live, as a photograph, or not sent; said on the Switchboard's Live card. */
  function goesWords(): string {
    const key = instrumentNow();
    const live = hereNow();
    const what = rail.flatMap((g) => g.lines).find((l) => l.screen === key)?.label ?? SCREENS[key]?.label ?? "This view";
    return reachWords(SCREENS[key]?.players, { what, photo: "scope" in live ? live.photo : undefined, seenAs: lens.view_as ? lens.label : "the game master" });
  }
  let opened: unknown[] = [];
  // A second kernel draws the worlds on a desktop with room for one (world-pictures design, question 3), and more work for
  // that one by the machine's cores and memory (at-once.ts): never a phone, nor a browser that does not say how much memory
  // there is (Firefox, Safari). `?kernels=2` (or 1, or more) on the address says so outright, to try it on a phone; so does
  // the number chosen in More › Performance.
  const asked = Number(new URLSearchParams(location.search).get("kernels"));
  const kernelsAuto = isPhone() ? 1 : kernelsFor({ cores: navigator.hardwareConcurrency, memory_gb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory });
  const kernels = asked || Number(loadPref("perf.kernels")) || kernelsAuto;
  loadPacks()
    .then((packs) => ((opened = packs), openBrowserSession({ base: document.baseURI, seat: gmSeat(), universe: base.universe, packs, kernels })))
    .then(async (s) => {
      // U10: the campaign kept in this browser reopens first; players then join from it.
      const reopened = await reopenKept(s);
      const packs = [...opened, ...s.stack().added, ...(s.stack().campaign ? [s.stack().campaign] : [])];
      share = await createShare(s, { universe: base.universe, packs, ...(reopened ? { opening_export: reopened } : {}), clock_yr: campaignYr, views: () => observeOf(s.stack().base)?.setup.views.map((v) => v.id) ?? [], scope: factsAuthored.scope, formerly: (a) => formerNames(ws, a) });
      // Grounds on held screens (PC5): the campaign's postcards, and the postcard sets (PC6: the base set, then the stack's).
      void loadSets(s.stack().base);
      share.setGrounds({ bookmarks: () => ws.bookmarks ?? [], sets: () => postcardSets.list });
      // How each instrument reaches players (PV1, PV2): its screen document says.
      share.setReach((instrument) => Object.values(SCREENS).find((d) => d.id === instrument)?.players);
      if (keptSeats) share.restorePlan(keptSeats);
      // The player-facing facts the GM has recorded, entered when a fresh campaign opens (a reopened one has them).
      if (!reopened) {
        const bad = await enterFacts(s, factsAuthored);
        if (bad) throw new Error(`recorded facts refused: ${JSON.stringify(bad)}`);
      }
      scene = await deriveScene(s, { ...base, now_yr: ws.now_yr }, derivations);
      // Systems already adopted into this universe (kept by the kernel across reloads) go on the "On the chart" list.
      const listed = await s.listSystems();
      if (listed.ok) adoptedSystems = listed.systems.filter((x) => x.system !== base.system && isCampaignSystem(x, base.universe.id)).map((x) => ({ system: x.system, title: listedTitle(x) }));
      session = s;
      // Each change's own state hash, the moment it lands. Asked for afresh, it waited its turn behind queued reads, and an
      // Undo back to an earlier state (the same hash as before the change) looked like no change until the ask came back.
      s.watchHash?.((hash) => (status = { ...status, hash }));
      status = { kernel: await s.kernelVersion(), tier: s.device()?.tier ?? "unmeasured", hash: await s.stateHash(), stack: s.stack().hash, campaign: false };
      perf.stamp("startup.first_chart", performance.now());
      // Opened from an Explorers item page: the link is read once, then leaves the address bar.
      const fromExplorers = new URLSearchParams(location.search).get("explorers");
      if (fromExplorers) {
        const u = new URL(location.href);
        u.searchParams.delete("explorers");
        history.replaceState(history.state, "", u.pathname + u.search + u.hash);
        void openFromExplorers(fromExplorers);
      }
    })
    .catch((e) => (failure = String(e)));

  // Keeping the campaign (U10): the kernel's export plus the workspace overlay, in this browser and as a file.
  const ROOT = `u:${base.universe.id}`;
  let keptNote = $state<string | null>(null);
  let savedAt = $state<string | null>(null);
  let saveProblem = $state<string | null>(null);
  // A kept campaign that failed to open is set aside, never lost, and the recovery note offers it back (V3 gap 27).
  let recovery = $state(false);
  async function reopenKept(s: ViewSession): Promise<Json | null> {
    const stuck = unfinishedOpen();
    if (stuck) {
      setAside();
      markOpening(false);
      recovery = true;
      keptNote = `Last time, opening the campaign kept in this browser did not finish (started ${new Date(stuck).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}). It is set aside, not lost, and a fresh campaign given.`;
      return null;
    }
    const stored = readStored(ROOT);
    // Big packs are kept beside the save (CM0): put them back before anything reads it.
    const { save, problem } = stored.save ? await fullSave(stored.save) : stored;
    if (problem) {
      setAside();
      recovery = true;
      keptNote = `The campaign kept in this browser could not be reopened (${problem}). It is set aside, not lost, and a fresh campaign given.`;
      return null;
    }
    if (!save) return null;
    markOpening(true);
    try {
      return await reopenSave(s, save);
    } finally {
      markOpening(false);
    }
  }
  async function reopenSave(s: ViewSession, save: CampaignSave): Promise<Json | null> {
    if (save.stack?.added.length) await s.send({ kind: "stack_packs", packs: save.stack.added });
    // The campaign's own physics: built again from its adopted change sets (track BE), or a hand-made pack as saved.
    const sets = (save.stack?.changes ?? []) as unknown as ChangeSet[];
    // A set that no longer builds stays on the list (the Physics screen says why), never dropped at the next autosave.
    ws.changes = { adopted: sets, draft: null };
    if (sets.length) {
      const built = await buildPhysics(s, sets);
      if (built.status !== "applied") keptNote = `The campaign's own physics changes could not be built again (${built.status === "refused" ? built.reason : "not applied"}), so the shipped physics is in force. The changes are kept: see the Physics screen.`;
    } else if (save.stack?.campaign) await s.send({ kind: "adopt_physics", pack: save.stack.campaign, requests: [] });
    const im = await s.importChronicle(save.export);
    if (!im.ok) {
      setAside();
      recovery = true;
      keptNote = `The campaign kept in this browser could not be reopened (${im.message}). It is set aside, not lost, and a fresh campaign given.`;
      ws.changes = { adopted: [], draft: null };
      if (save.stack) await s.send({ kind: "stack_packs", packs: [] }).then(() => s.send({ kind: "adopt_physics", pack: null, requests: [] }));
      return null;
    }
    ws.applied = save.workspace.applied;
    ws.undo = save.workspace.undo;
    ws.redo = save.workspace.redo;
    // The clock as kept (sse.clock/2): universe seconds, the same dates the kernel's record replays to (TP2). A save
    // with none keeps the fresh clock.
    const kept = clockFromSave(save.workspace.clock);
    if (kept) keptClock(kept);
    ws.overlay_anchors = save.workspace.overlay_anchors ?? {};
    ws.unit_choices = save.workspace.unit_choices ?? {};
    ws.could_quiet = save.workspace.could_quiet ?? [];
    const rawDrafts = [...(save.workspace.drafts ?? []), ...(save.workspace.unread?.drafts ?? [])] as Json[];
    ws.drafts = draftsFrom(rawDrafts, MAKE_KINDS);
    ws.making = null;
    ws.party = save.workspace.party ?? null;
    // What this app cannot read (a newer kind of bookmark, say) is carried forward in the save untouched and said,
    // never dropped silently and lost at the next autosave (launch review 3.6).
    const u = save.workspace.unread ?? {};
    const rawMarks = [...(Array.isArray(save.workspace.bookmarks) ? save.workspace.bookmarks : []), ...(u.bookmarks ?? [])] as Json[];
    const rawLayouts = [...(Array.isArray(save.workspace.layouts) ? save.workspace.layouts : []), ...(u.layouts ?? [])] as Json[];
    ws.bookmarks = cardsFrom(rawMarks);
    ws.playbook = playbookFrom(save.workspace.playbook ?? u.playbook);
    ws.consoles = consolesFrom(save.workspace.consoles);
    ws.layouts = layoutsFrom(rawLayouts);
    ws.old_screens = save.workspace.old_screens ? readOldScreens(save.workspace.old_screens) : undefined;
    ws.speed_marks = save.workspace.speed_marks === false ? false : undefined;
    const idOf = (x: unknown) => (x && typeof x === "object" ? (x as { id?: unknown }).id : undefined);
    const markIds = new Set<unknown>(ws.bookmarks.map((b) => b.id));
    const layoutIds = new Set<unknown>(ws.layouts.map((l) => l.id));
    const playRaw = save.workspace.playbook ?? u.playbook;
    unread = {
      ...(rawMarks.some((r) => !markIds.has(idOf(r))) ? { bookmarks: rawMarks.filter((r) => !markIds.has(idOf(r))) } : {}),
      ...(rawDrafts.some((r) => !draftsFrom([r], MAKE_KINDS).length) ? { drafts: rawDrafts.filter((r) => !draftsFrom([r], MAKE_KINDS).length) } : {}),
      ...(rawLayouts.some((r) => !layoutIds.has(idOf(r))) ? { layouts: rawLayouts.filter((r) => !layoutIds.has(idOf(r))) } : {}),
      ...(playRaw && !ws.playbook.chapters.length && (playRaw as { chapters?: unknown[] }).chapters?.length ? { playbook: playRaw as unknown as Json } : {}),
    };
    ws.credits = creditsFrom(save.workspace.credits).credits;
    ws.homes = Array.isArray(save.workspace.homes) ? save.workspace.homes.filter((h) => !!h && typeof h.thing === "string" && typeof h.pack === "string") : [];
    takeMade(save.workspace.made);
    // The seat plan goes back to the table once the share is made (it is made after the reopen).
    keptSeats = save.seats ?? null;
    savedAt = save.saved_at;
    const events = savedEvents(save);
    keptNote = `Reopened the campaign kept ${new Date(save.saved_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}: ${events} ${events === 1 ? "event" : "events"}.`;
    // The determinism promise (docs/determinism.md): what the GM made or the table visited is held; a newer generator
    // may improve the rest. Said once, plainly, when a campaign meets a different epoch.
    const now = (await s.kernelIdentity()).epoch;
    const savedEpoch = save.made_by?.epoch;
    const made = im.made_epoch ?? (typeof savedEpoch === "number" ? savedEpoch : null);
    if (now !== null && made !== null && made < now) keptNote += ` It was made with an older generator (epoch ${made}; this build is epoch ${now}): everything you made, edited or kept stays as it was, and places nobody has kept may now come out differently.`;
    else if (now !== null && made !== null && made > now) keptNote += ` It was made with a newer generator (epoch ${made}) than this build (epoch ${now}): reload for the newest build before changing it.`;
    if (!im.stack_matches) keptNote += " The physics loaded now differs from the physics it was kept with: results may differ.";
    if (im.state_hash !== save.state_hash) keptNote += " Its state differs from when it was kept.";
    const notRead = (unread.bookmarks?.length ?? 0) + (unread.drafts?.length ?? 0) + (unread.layouts?.length ?? 0) + (unread.playbook ? 1 : 0);
    if (notRead) keptNote += ` ${notRead} kept ${notRead === 1 ? "thing this SSE4 cannot read is" : "things this SSE4 cannot read are"} carried forward untouched.`;
    // A bookmark from another version says which way it differs, in words (launch review 3.11).
    const markWhy = (unread.bookmarks ?? []).map(cardRefusal).find((x) => !!x);
    if (markWhy) keptNote += ` A postcard there is ${markWhy}.`;
    return save.export;
  }
  let keptSeats: SeatPlan | null = null;
  let unread: NonNullable<CampaignSave["workspace"]["unread"]> = {};
  /** The seat plan as the campaign file keeps it: never the live switches or a seat's own send (presentation only). */
  function seatsNow(): SeatPlan | null {
    const plan = share?.state.plan;
    if (!plan) return null;
    return JSON.parse(JSON.stringify({ ...plan, seats: plan.seats.map(({ live: _l, shown: _s, ...rest }) => rest) })) as SeatPlan;
  }
  /** The workspace as the campaign file keeps it: the one list, so the autosave watches exactly what is saved. */
  function workspaceNow(): CampaignSave["workspace"] {
    return { ...madeNow(), now_yr: ws.now_yr, clock: clockSaved(ws.time!) } as CampaignSave["workspace"];
  }
  /** All of it but where the clock stands: what someone made or chose. */
  function madeNow() {
    void madeChanges;
    return JSON.parse(JSON.stringify({ applied: ws.applied, undo: ws.undo, redo: ws.redo, overlay_anchors: ws.overlay_anchors ?? {}, unit_choices: ws.unit_choices ?? {}, could_quiet: ws.could_quiet ?? [], ...(ws.drafts?.length ? { drafts: ws.drafts } : {}), party: ws.party ?? null, bookmarks: ws.bookmarks ?? [], playbook: ws.playbook, ...(ws.consoles?.items.length || ws.consoles?.example ? { consoles: ws.consoles } : {}), layouts: ws.layouts ?? [], ...(ws.old_screens ? { old_screens: ws.old_screens } : {}), ...(ws.speed_marks === false ? { speed_marks: false } : {}), ...(ws.credits?.length ? { credits: ws.credits } : {}), ...(ws.homes?.length ? { homes: ws.homes } : {}), ...(Object.keys(unread).length ? { unread } : {}), made: allMade() }));
  }
  async function currentSave(): Promise<CampaignSave | null> {
    const s = session;
    if (!s) return null;
    const ex = await recordOf(s);
    if (!ex) return null;
    const st = s.stack();
    const id = await s.kernelIdentity();
    const seats = seatsNow();
    return makeCampaignSave({
      campaign: { id: campaignId(), universe: ROOT, seed: universe.seed },
      ...(seats ? { seats } : {}),
      title: ownTitle,
      root: ROOT,
      made_by: { app: APP_VERSION, build: id.build, ...(id.epoch !== null ? { epoch: id.epoch } : {}) },
      state_hash: ex.state_hash,
      export: ex.record.export,
      workspace: workspaceNow(),
      saved_at: new Date().toISOString(),
      ...(st.added.length || st.campaign || ws.changes?.adopted.length
        ? {
            stack: {
              added: st.added as unknown as Json[],
              // The adopted sets are the record; the pack built from them is not saved twice.
              campaign: (ws.changes?.adopted.length ? null : (st.campaign ?? null)) as unknown as Json,
              ...(ws.changes?.adopted.length ? { changes: ws.changes.adopted as unknown as Json[] } : {}),
            },
          }
        : {}),
    });
  }
  // Autosave: after each change of state, of the stack, or of anything the workspace keeps (read through the same
  // madeNow the save uses, so a field added to the save is watched too: party, unit choices, overlay anchors and
  // "could quiet" were saved but not watched before 6 Dec 2026), once things settle.
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** A change is not kept in this browser yet (its save is due or being made). */
  let keeping = $state(false);
  let changes = 0;
  // A running clock moves many times a second, so its own place is kept once it rests; a change someone made has a count
  // of its own that the ticks cannot put off (31 Dec 2026: with the clock running nothing was kept until it stopped).
  let clockTimer: ReturnType<typeof setTimeout> | undefined;
  let lastMade = "";
  /** The last autosave begun: an older one still asking for the record gives way to it. */
  let saving = 0;
  async function autosave(mine: number) {
    const s = session;
    const turn = ++saving;
    const save = await readToKeep(currentSave, () => turn === saving && mine === changes && !!s && session === s && !isLeaving(), () => (saveProblem = "Not kept in this browser yet: the campaign could not be read from the engine. Still trying."));
    if (!save) return;
    const bad = await keepSave(save);
    if (mine === changes) keeping = false;
    saveProblem = bad ? `Not kept in this browser: ${bad}. Use Save campaign to download it.` : null;
    if (!bad) (savedAt = save.saved_at), void pruneKeptPacks();
  }
  $effect(() => {
    const hash = status.hash;
    const stack = status.stack;
    void ws.campaign_now_yr;
    if (ws.time) void clockSaved(ws.time);
    const made = JSON.stringify([hash, stack, madeNow(), seatsNow()]);
    if (!session || !hash) return;
    if (made === lastMade) {
      clearTimeout(clockTimer);
      clockTimer = setTimeout(() => void autosave(changes), 600);
      return;
    }
    lastMade = made;
    clearTimeout(saveTimer);
    const mine = ++changes;
    keeping = true;
    saveTimer = setTimeout(() => void autosave(mine), 600);
  });
  /** Keep the campaign now, not when things settle (SiteUpdate, before its reload). Null when kept, or when none is open. */
  async function keepNow(): Promise<string | null> {
    if (!session) return null;
    clearTimeout(saveTimer);
    const mine = ++changes;
    const save = await currentSave().catch(() => null);
    const bad = save ? await keepSave(save) : "it could not be read from the engine";
    // Kept, or the GM is told it is not and chooses: either way there is nothing more to warn of.
    if (mine === changes) keeping = false;
    return bad;
  }
  // Closing or reloading the page before the last change is kept would lose it, so the browser asks first (31 Dec 2026).
  // Only in that gap, only where a campaign is kept, and never when the app itself reloads into another one.
  $effect(() => {
    if (!keeping || session?.seat.authority !== "gm") return;
    const ask = (e: BeforeUnloadEvent) => {
      if (!isLeaving()) e.preventDefault();
    };
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  });
  // "Include GM notes" (Alex 8 Dec 2026): chosen per download, off unless ticked; backups never mark it.
  let notesTravel = $state(false);
  async function saveFile(notes = false) {
    const save = await currentSave();
    if (save) await download(save, saveFileName(save.title, save.saved_at), notes);
  }
  async function diagnosticState(): Promise<DiagnosticState> {
    const save = session ? await currentSave() : null;
    return {
      kernel: status.kernel,
      tier: status.tier,
      state_hash: status.hash,
      stack_hash: status.stack,
      campaign: { title: ownTitle, events: save ? savedEvents(save) : null, saved_at: savedAt },
      notes: [failure, keptNote, saveProblem].filter((x): x is string => !!x),
    };
  }
  let campaignDialog: HTMLDialogElement | undefined = $state();
  // This device (OF1): the app and packs kept here. Read afresh each time it opens.
  let deviceDialog: HTMLDialogElement | undefined = $state();
  let deviceOpens = $state(0);
  const addedPacks = () => new Map((session?.stack().added ?? []).map((p) => [String((p as PackDoc).id), String((p as PackDoc).version)]));
  // Publish to Explorers (push to the store, PS4): one sheet from any pick; every step a screen command.
  let publishDialog: HTMLDialogElement | undefined = $state();
  const publishSheet = new PublishSheet({
    session: () => session,
    save: () => currentSave(),
    fileSave,
    fromStore: cameFromExplorers,
    offer: offerBytes,
    appVersion: APP_VERSION,
    // The listing's pictures: the campaign's postcards (the one camera; drawn by the postcard's own still), its photos
    // and art, and the maker's added pictures kept as its art. What it holds and its system, for the store's card.
    postcards: () => (ws.bookmarks ?? []).filter((b) => isPostcard(b) && !b.gm_only).map((b) => ({ id: b.id, name: b.name, ...(b.view?.style ? { style: b.view.style } : {}), ...(b.stamp ? { stamp: b.stamp } : {}) })),
    drawPostcard: async (id) => {
      const b = (ws.bookmarks ?? []).find((x) => x.id === id);
      if (!b || !session || !isPostcard(b)) return "That postcard is not in this campaign any more";
      const r = await drawStill({ ...viewContext(), session }, scene, envelope(b as Card & { at_yr: number }, { how: "here" }, { id: b.id, name: b.name }), 1200);
      return r.ok ? r.photo.canvas : r.why;
    },
    takePostcard: () => {
      const before = new Set((ws.bookmarks ?? []).map((b) => b.id));
      seat.takePostcard();
      const made = (ws.bookmarks ?? []).find((b) => !before.has(b.id));
      return made && isPostcard(made) ? { id: made.id } : (clipNote ?? "This view cannot be a postcard");
    },
    holds: async () => {
      const d = session ? await session.designs() : null;
      const marks = (ws.bookmarks ?? []).filter((b) => !b.gm_only);
      return campaignHolds(scene.subjects, { designs: d?.ok ? d.designs.length : 0, postcards: marks.length });
    },
    sketch: () => campaignSketch(scene.subjects),
    pictures: async () => (await listAssets()).filter((a) => a.kind === "photo" || a.kind === "art"),
    homes: () => ws.homes ?? [],
    keepHomes: (h) => ((ws.homes = h), ws.revision++),
    keepPicture: async (blob, name) => {
      const a: Asset = { id: assetId("art"), kind: "art", mime: blob.type, sha256: "", bytes: blob.size, created: new Date().toISOString(), title: name, name, blob };
      await keepAsset(a);
      return a;
    },
  });
  // Each opening reads Your data afresh (a save may have been set aside since the page loaded).
  let campaignOpens = $state(0);
  function openCampaign(pick = false) {
    campaignOpens++;
    campaignDialog?.showModal();
    if (pick) queueMicrotask(() => campaignDialog?.querySelector<HTMLInputElement>("[data-open-file]")?.click());
  }
  let offered = $state<{ save: CampaignSave | null; problems: string[]; name: string } | null>(null);
  let confirmFresh = $state(false);
  // The one Open door (V3 gap 28): any file, named by what is inside it, with the one way to open it.
  let given = $state<{ name: string; sniffed: Sniffed; text: string; bytes: Uint8Array; from?: ExplorersListing; link?: string } | null>(null);
  let makeFile = $state<{ text: string; name: string } | null>(null);
  let packCheck = $state<StackPreview | null>(null);
  let packNote = $state<string | null>(null);
  /** The version of the opened pack this campaign holds already: the opened one takes its place. */
  const heldHere = $derived.by(() => (void ws?.revision, given?.sniffed.kind === "pack" && packCheck?.ok && session ? heldVersion(given.sniffed.doc as PackDoc, session.stack().added as PackDoc[]) : null));
  // The "this needs" sheet (SP4): every pack the opened one needs, with the version this campaign has, the version it
  // needs and what Explorers has (Alex, 14 Dec 2026). Nothing is fetched until the GM chooses the needed versions or
  // the newest, unless this device was told not to ask; once fetched and checked, the packs go below it (an upgrade
  // takes its old version's place).
  let needSheet = $state<{ sheet: NeedsSheet | null; rows: NeedRow[]; why: string | null; suggests: string[]; busy: boolean; docs: PackDoc[] | null; chose: NeedsChoice | null; auto: boolean } | null>(null);
  let needsDontAsk = $state(false);
  // Needs Explorers can bring, not fetched yet: the kernel check waits for the GM's choice instead of refusing the pack.
  const needsWaiting = $derived(!!needSheet?.sheet && !needSheet.docs && needSheet.rows.some((r) => !r.met && r.fits));
  const deviceStore = () => (typeof localStorage === "undefined" ? undefined : localStorage);
  function stackParts() {
    const info = session!.stack();
    return { base: info.base as PackDoc[], added: info.added as PackDoc[], campaign: (info.campaign as PackDoc | null) ?? null };
  }
  function stackDocs(): PackDoc[] {
    const info = session!.stack();
    return [...info.base, ...(info.campaign ? [info.campaign] : [])] as PackDoc[];
  }
  /** What a choice would fetch, for its button (nothing: no button). */
  function choiceOf(choice: NeedsChoice) {
    return needSheet?.sheet && session ? choicePlan($state.snapshot(needSheet.sheet) as NeedsSheet, choice, stackParts()) : null;
  }
  async function fetchNeeds(choice: NeedsChoice, auto = false) {
    const o = given;
    if (!needSheet?.sheet || !session || o?.sniffed.kind !== "pack") return;
    const c = choiceOf(choice);
    if (!c || !c.plan.packs.length) return;
    if (!auto && needsDontAsk) deviceStore()?.setItem(NEEDS_CHOICE_KEY, choice);
    needSheet = { ...needSheet, busy: true, chose: choice, auto };
    const replaced = new Set(c.replaces);
    const r = await fetchPlanned(c.plan, stackDocs().filter((p) => !replaced.has(p.id)), timedFetch);
    if (!r.ok) {
      needSheet = { ...needSheet, busy: false, why: r.why };
      return;
    }
    const docs = r.packs.map((x) => x.doc);
    // Each fetched pack is named in saves by the link it came from (save size, 6 Dec 2026).
    for (const p of c.plan.packs) packCameFrom(p, p.metaUrl);
    needSheet = { ...needSheet, busy: false, docs, why: null };
    packCheck = null;
    packCheck = await previewStack(session, scene, $state.snapshot([...stackWith(session.stack().added as PackDoc[], docs), o.sniffed.doc as PackDoc]) as PackDoc[], { report: (o.sniffed.doc as PackDoc).id });
  }
  /** "Ask me next time": the device forgets its standing answer. */
  function askNeedsAgain() {
    deviceStore()?.removeItem(NEEDS_CHOICE_KEY);
    if (needSheet) needSheet = { ...needSheet, auto: false };
  }
  async function offerFile(name: string, given_bytes: Uint8Array, from?: ExplorersListing, link?: string) {
    // A downloaded campaign (and any gzipped file) is unzipped first (save size, 6 Dec 2026).
    let opened: { text: string; bytes: Uint8Array };
    try {
      opened = await fileText(given_bytes);
    } catch {
      opened = { text: "", bytes: given_bytes };
    }
    const { text, bytes } = opened;
    const sniffed = sniffFile(name, text, bytes);
    given = { name, sniffed, text, bytes, ...(from ? { from } : {}), ...(link ? { link } : {}) };
    offered = null;
    packCheck = null;
    packNote = null;
    needSheet = null;
    if (sniffed.kind === "v4-campaign") {
      // Any campaign opens, whatever its universe (launch review 3.2): reopening keeps it and the page opens in its universe.
      const problems = checkCampaignSave(sniffed.doc);
      offered = { save: problems.length ? null : (sniffed.doc as CampaignSave), problems, name };
    }
    if (sniffed.kind === "pack" && session) {
      const info = session.stack();
      const bad = checkPackDoc(sniffed.doc, [...info.base, ...(info.campaign ? [info.campaign] : [])].map((p) => p.id), info.added as PackDoc[]);
      if (!bad) {
        const doc = sniffed.doc as PackDoc;
        const suggests = unmetNeeds(doc, stackDocs()).suggests.map((n) => n.id);
        if (Array.isArray(doc.requires) && doc.requires.length) {
          needSheet = { sheet: null, rows: [], why: null, suggests, busy: true, docs: null, chose: null, auto: false };
          const r = await askNeeds(doc, stackParts(), timedFetch);
          needSheet = r.ok
            ? r.sheet ? { ...needSheet, busy: false, sheet: r.sheet, rows: r.sheet.rows } : null
            : { ...needSheet, busy: false, rows: r.rows, why: r.why };
          // This device said not to ask: fetch as it chose, and say so.
          const standing = readNeedsChoice(deviceStore());
          if (standing && needSheet?.sheet) await fetchNeeds(standing, true);
        }
      }
      if ((!packCheck && !needsWaiting) || bad) packCheck = bad ? { ok: false, problems: [bad], changes: [] } : await previewStack(session, scene, stackWith(info.added as PackDoc[], [sniffed.doc as PackDoc]), { report: (sniffed.doc as PackDoc).id });
    }
  }
  async function pickFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) await offerFile(file.name, new Uint8Array(await file.arrayBuffer()));
  }
  async function openOpened() {
    const o = given;
    if (!o) return;
    const k = o.sniffed.kind;
    if (k === "v4-campaign") return reopenOffered();
    if (k === "v4-postcard") {
      campaignDialog?.close();
      // A postcard picture's record was read and checked from inside the PNG (PC9); a postcard file is read here.
      if (isPng(o.bytes) && o.sniffed.doc) return void reopenPostcard($state.snapshot(o.sniffed.doc) as Postcard);
      return void openPostcard(o.text);
    }
    if (k === "v4-clip") {
      campaignDialog?.close();
      if (desk !== "build") chooseDesk("build");
      return pasteText(o.text);
    }
    if (k === "v3-save") {
      let text: string;
      try {
        text = await v3SaveText(o.bytes);
      } catch (e) {
        return void (given = { ...o, sniffed: { kind: "unknown", what: `That zip could not be read: ${(e as Error).message}.` } });
      }
      campaignDialog?.close();
      makeFile = { text, name: o.name };
      return openMake("import");
    }
    if (k === "pack" && session && packCheck?.ok) {
      if (o.link) packCameFrom(o.sniffed.doc as PackDoc, o.link);
      const held = heldVersion(o.sniffed.doc as PackDoc, session.stack().added as PackDoc[]);
      const r = await addPacks(session, ws, $state.snapshot([...stackWith(session.stack().added as PackDoc[], [...(needSheet?.docs ?? []), o.sniffed.doc as PackDoc])]) as PackDoc[]);
      packNote = r.status === "applied" ? `${held ? `Updated from ${held.version}` : "Added"}. Every value it touches is worked out again and labelled.` : r.status === "refused" ? r.reason : "Not added.";
    }
  }
  // Drop a file anywhere on the chart room: the same door.
  async function dropFile(e: DragEvent) {
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    await offerFile(f.name, new Uint8Array(await f.arrayBuffer()));
    // A postcard picture changes nothing here, so it reopens its view at once, with no dialog in between (PC9).
    if (given?.sniffed.kind === "v4-postcard" && isPng(given.bytes)) return void openOpened();
    openCampaign();
  }
  // ?explorers=<an Explorers /api/v4/<slug> URL>: the item page's Open in SSE4 button. The bytes are checked against
  // the listing before anything is offered, and the link leaves the address bar once read.
  let explorersNote = $state<string | null>(null);
  // Explorers can be slow or down: each request has a time limit, so the Open door says why instead of waiting forever.
  const EXPLORERS_WAIT_MS = { listing: 15_000, file: 90_000 };
  const timedFetch: typeof fetch = (u, init) => shelfFetch(u, { ...init, signal: AbortSignal.timeout(String(u).endsWith("/file") ? EXPLORERS_WAIT_MS.file : EXPLORERS_WAIT_MS.listing) });
  async function openFromExplorers(raw: string) {
    const r = await fetchExplorers(raw, timedFetch);
    if (!r.ok) return void (explorersNote = r.why);
    const name = r.listing.pack ? `${r.listing.pack.id}-${r.listing.pack.version}.json` : `${r.listing.source.title || "campaign"}.json`;
    await offerFile(name, r.bytes, r.listing, raw);
    openCampaign();
  }
  /** A pack kept on this device, offered to the open campaign as a chosen file is. */
  const addKept = (link: string) => (deviceDialog?.close(), void openFromExplorers(link));
  async function reopenOffered() {
    if (!offered?.save) return;
    // A file names its packs (save size, 6 Dec 2026): each must be in this browser or fetched from Explorers first.
    const got = await fullSave(offered.save, timedFetch);
    if (!got.save) return void (offered = { ...offered, problems: [got.problem ?? "a pack it uses is missing"], save: null });
    // The campaign keeps its own id (a file from before ids gets one); its pictures go into this browser's asset store
    // under that id, and the kept copy carries none of their bytes.
    const { assets, ...rest } = got.save;
    const opened = { ...rest, campaign: got.save.campaign ?? { id: newCampaignId() } };
    const taken = await takeAssetsSection(assets, opened.campaign.id);
    if (taken.refused.length) return void (offered = { ...offered, problems: [`${taken.refused.length} of its pictures do not match their fingerprints (damaged): ${taken.refused.join(", ")}`], save: null });
    const bad = await keepForReload(opened);
    if (bad) return void (offered = { ...offered, problems: [`it could not be kept to reopen: ${bad}`], save: null });
    location.reload();
  }
  // Start fresh (alpha aid; Alex 27 Nov 2026: "just during alpha - at beta we can calm down"). One door from the start
  // sheet and the top of More: forget this device's remembered choices (the campaign stays), or forget everything.
  // Each says what it clears; neither runs without the second press in its dialog. Revisit at beta.
  let freshDialog: HTMLDialogElement | undefined = $state();
  let freshWhich = $state<"settings" | "everything" | null>(null);
  function openFresh() {
    freshWhich = null;
    freshDialog?.showModal();
  }
  function reloadClean() {
    // The place in the address bar would reopen where the old visit was: a fresh start opens at the door.
    history.replaceState(null, "", location.pathname);
    location.reload();
  }
  async function freshSettings() {
    // The campaign stays, its last change with it.
    await keepNow();
    resetSettings();
    reloadClean();
  }
  async function freshEverything() {
    clearTimeout(saveTimer);
    // No autosave between here and the reload.
    session = null;
    await clearAll();
    reloadClean();
  }
  // New campaign (launch review 3.2): a universe of its own, from the seed the GM typed or a fresh one, or the sample
  // (Kestrel) as shipped. The choice is kept for the next page, which opens the campaign in it.
  let newSeed = $state("");
  function startFresh(own = false) {
    if (own) {
      const bad = chooseNextUniverse(mintUniverse(newSeed));
      if (bad) return void (keptNote = `A new universe could not be chosen: ${bad}.`);
    }
    // The old campaign's own things go with it (its file, if downloaded, still has them).
    forgetMade(campaignId());
    clearStored();
    clearTimeout(saveTimer);
    // No autosave between here and the reload.
    session = null;
    location.reload();
  }
  const savedWords = $derived(savedAt ? `Kept ${new Date(savedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "Not kept yet");

  // Lenses (U9, H8.6): what the GM sees for the job in hand. Switching never changes data, time or selection.
  function loadMine(): Lens[] {
    try {
      const raw = readMade("lenses") as unknown[];
      return raw.filter((l) => checkLens(l).length === 0).map((l) => ({ ...(l as Lens), origin: "mine" as const }));
    } catch {
      return [];
    }
  }
  let mine = $state<Lens[]>(loadMine());
  // Everything the user made outside the kernel travels with the campaign (made.ts): a reopened campaign puts its own
  // lenses back, and any change to a made thing is saved like any other change.
  let madeChanges = $state(0);
  $effect(() =>
    onMade((kind) => {
      madeChanges++;
      if (kind === "lenses") mine = loadMine();
      if (kind === "blends") syncBlends();
    }),
  );
  // Desks (top-level design 2.3): what the GM is doing. The desk arms the verbs (Build edits, Explore and Run do not) and
  // picks the lens it opens with; "See as" changes the lens for this desk only, remembered on this device.
  // The desks are data (TM1, three desks design section 10): the switch's words, keys and hints, the lens each opens
  // with and whether its changes are kept all come from the three `sse.desk/1` records.
  const DESKS = SHIPPED_DESKS.map((d) => ({ value: d.id, label: d.label, key: d.key, hint: d.hint }));
  const deskLensDefault = (d: Desk) => deskDoc(d).lens ?? defaultLens(session?.device()?.tier);
  const storedDesk = loadPref("desk");
  let desk = $state<Desk>(isDesk(storedDesk) ? storedDesk : "explore");
  let deskLens = $state<Partial<Record<Desk, string>>>(((): Partial<Record<Desk, string>> => {
    try {
      return JSON.parse(loadPref("desk-lens") ?? "{}") as Partial<Record<Desk, string>>;
    } catch {
      return {};
    }
  })());
  const lensId = $derived(deskLens[desk] ?? deskLensDefault(desk));
  function chooseDesk(d: Desk) {
    desk = d;
    savePref("desk", d);
  }
  // Depth (2.4): how much every card, number and why? says. A new visitor starts at Curious; remembered on this device.
  const storedDepth = loadPref("depth");
  let depth = $state<Depth>(isDepth(storedDepth) ? storedDepth : "curious");
  function chooseDepth(d: Depth) {
    depth = d;
    for (const k of keepForDesk(desk, "depth")) savePref(k, d);
  }
  // Remembered per desk on this device (TM6, three desks design question 9): coming back to a desk brings back its
  // depth, and at each level its view choice (View style, Seen from, Scale, HUD, Band). A desk or level visited for the
  // first time starts from the latest choice made anywhere.
  $effect(() => {
    const d = recallForDesk(loadPref, desk, "depth").value;
    untrack(() => {
      if (isDepth(d) && d !== depth) depth = d;
    });
  });
  // The ruler's span (TM6, top-level 12.1): each desk opens it on its own default at each level (Explore on human time at
  // a system or world, Build on the whole life), and keeps the span the GM last chose there. No fallback to another
  // desk's span: the desks differ on purpose.
  $effect(() => {
    const level = deskLevelOf(railScale);
    const d = desk;
    untrack(() => {
      const kept = level ? loadPref(deskMemoryKey(d, "ruler-span", level)) : null;
      ws.ruler_opens = { key: `${d}|${level}`, span: rulerOpens(d, level, kept) };
    });
  });
  ws.setRulerSpan = (span) => {
    const level = deskLevelOf(railScale);
    if (level) savePref(deskMemoryKey(desk, "ruler-span", level), keepRulerSpan(span));
  };
  let viewAt = "";
  $effect(() => {
    const level = deskLevelOf(railScale);
    const at = `${desk}|${level}`;
    untrack(() => {
      if (at === viewAt) return;
      viewAt = at;
      const v = withDeviceWire(withLevelHud(withDeviceLens(readViewChoice(recallForDesk(loadPref, desk, "view", level).value, firstView()), keptLens(level)), loadPref, level), loadPref("wire"), loadPref("wire-detail"));
      // A view that opens on its own scale keeps it; the recalled scale is what comes back when it is left.
      const opens = viewSpec?.opens?.scale;
      if (opens && keptScale !== null) {
        keptScale = v.scale ?? "readable";
        ws.view = { ...v, scale: opens };
      } else ws.view = v;
    });
  });
  $effect(() => {
    ws.depth = depth;
  });
  // The desk decides: a system read back from the universe (grown, adopted, the Solar System) is edited in place too,
  // each typed value going to the fact the universe holds (SceneFact.kernel), so Build means build everywhere.
  $effect(() => {
    // The Workshop changes the tool, not the universe, so its screens are always armed.
    ws.mode = railScale === "workshop" || deskKeeps(desk) ? "edit" : "view";
  });
  // Secrets (SV2): the desk decides whether the "Known to" eyes show; a share's connected players hold reveals.
  $effect(() => {
    ws.desk = desk;
  });
  // The rail at the scale in view, for this desk (TM2, three desks design section 5): an entry not listed on the desk
  // in front is left off; Find and the desk switch still reach it.
  const rail = $derived(railOf(SCREENS, railScale, stackHas, desk));
  /** A scale's rail for this desk: the level line's lists draw each level's ways of looking from it (UF1b, 17.1). */
  const railFor = (scale: RailScale) => railOf(SCREENS, scale, stackHas, desk);
  $effect(() => {
    ws.players_online = share?.state.players ?? 0;
    ws.sendLanding = (show) => {
      sawLanding(lastLanding, show);
      lastLanding = show;
      if (ws.branch) return;
      toldLanding = show;
      const sh = share?.state.shown;
      if (landingAwaited && share && ws.screen === "surface" && sh && "scope" in sh && sh.scope === scene.system && !sh.landing) return void share.show(here());
      landingAwaited = false;
      if (share && sh && "landing" in sh && sh.landing) share.show(landingMoved(JSON.parse(JSON.stringify(sh)) as typeof sh, show));
    };
    ws.shared = !!share?.state.link;
  });
  const lenses = $derived.by(() => {
    void ws.revision;
    const s = session;
    const st = s?.stack();
    return allLenses(mine, st ? [...st.base, ...st.added] : [], st ? observeOf(st.base)?.setup : undefined, share?.state.plan);
  });
  // Blends a pack in the stack brings (`provides.other.blends`, CB3) join the lens list beside the built-ins.
  $effect(() => {
    void ws.revision;
    const st = session?.stack();
    const brought = (st ? [...st.base, ...st.added] : []).flatMap((p) => blendsFromPack(p).blends);
    withoutViewLenses((l) => l.origin === "pack" && l.mode === "composite");
    if (brought.length) withViewLenses(brought);
  });
  // On Play, See as offers three kinds only (design 3.1): an override kept from before that is not one of them gives way.
  const lensChoices = $derived(partShows("see-as", desk, "every-lens") ? lenses : tableLenses(lenses));
  const lens = $derived(lensChoices.find((l) => l.id === lensId) ?? lensChoices.find((l) => l.id === deskLensDefault(desk)) ?? lenses.find((l) => l.id === defaultLens(session?.device()?.tier))!);
  $effect(() => {
    ws.lens = lens;
  });
  function chooseLens(id: string) {
    if (id === "__make") return void ((lensOpen = true), lensDialog?.showModal());
    // Choosing the desk's own lens clears the override, so the desk follows its default again.
    const next = { ...deskLens };
    if (id === deskLensDefault(desk)) delete next[desk];
    else next[desk] = id;
    deskLens = next;
    savePref("desk-lens", JSON.stringify(next));
  }
  function saveLens(l: Lens) {
    mine = [...mine.filter((x) => x.id !== l.id), l];
    writeMade("lenses", $state.snapshot(mine));
    chooseLens(l.id);
  }
  function deleteLens(id: string) {
    mine = mine.filter((x) => x.id !== id);
    writeMade("lenses", $state.snapshot(mine));
    chooseLens(defaultLens(session?.device()?.tier));
    lensDialog?.close();
  }
  let lensDialog: HTMLDialogElement | undefined = $state();
  let lensOpen = $state(false);
  // The scene a lens looks through: what one audience knows, or every body through one data view.
  let lensGen = 0;
  $effect(() => {
    void ws.revision;
    const l = lens;
    const s = session;
    // Pencil and ink (track SV): on the Edit and Play desks the GM's chart always knows what the table knows, so an
    // unknown body is drawn in pencil whatever the lens; a player lens looks through its own audience.
    const aud = lensAudience(l) ?? (desk === "build" || desk === "run" ? EVERYONE : null);
    const g = ++lensGen;
    // The system in view, not the shipped sample's: a lens on the Solar System looks at the Solar System.
    const sys = scene.system || factsAuthored.scope;
    if (!s || !aud) return void (ws.lensScene = null);
    s.scene(sys, { audience: aud, ...(l.data ? { data_view: l.data } : {}) }).then((r) => {
      if (g === lensGen) ws.lensScene = r.ok ? r.scene : null;
    });
  });
  // The fields a card rule can list: per kind of body, and all of them for "any body".
  const lensFields = $derived.by(() => {
    const list = (subs: typeof scene.subjects) => {
      const seen = new Map<string, string>();
      for (const sub of subs) for (const f of sub.facts) if (!seen.has(f.field)) seen.set(f.field, f.label);
      // Two fields may share a label (a star's mass and a planet's): the second says which it is.
      const used = new Set<string>();
      return [...seen].map(([id, label]) => {
        const l = used.has(label) ? `${label} (${id})` : label;
        used.add(label);
        return { id, label: l };
      });
    };
    const out: Record<string, { id: string; label: string }[]> = { "*": list(scene.subjects) };
    for (const k of new Set(scene.subjects.map((x) => x.kind))) out[k] = list(scene.subjects.filter((x) => x.kind === k));
    return out;
  });
  // N1: the sound bed for the frame in view (off until the GM turns it on; never touches the session).
  // The lens (LN1) paints the marks: the one chosen, whatever this style shows (a mark is a chart's, and a composite or
  // a field paints none). Presentation only, on this device.
  // The lens paints only in True (Alex, 1 Dec 2026): a chart, 3D or Wireframe keeps its own marks.
  // In True the chart's own colours are not a picture: nothing chosen yet shows as the eye, as the view controls say.
  const markLens = $derived.by(() => {
    if (ws.view?.style !== "true") return viewLensById(SYMBOLS_LENS)!;
    // A level that opens on a lens of its own (a galaxy's telescope) says which it is showing.
    if (viewSpec?.lens) return viewOptions(viewSpec, ws.view).lens;
    const l = chosenLens(ws.view);
    return l.mode === "symbols" ? viewLensById(EYE_LENS)! : l;
  });
  // U4 part 2: with a look-ahead open, the views show the snapshot the scrubber is on.
  let ahead = $state<LookedAhead | null>(null);
  let aheadAt = $state(0);
  let aheadRunning = $state(false);
  // The Look ahead panel, opened by "Age the Sun" (start sheet) and by the ruler's note when it is moved into deep time.
  let aheadOpen = $state(false);
  let aheadTarget = $state(0);
  let lookAhead = $state<{ run: (showEnd?: boolean) => Promise<void> } | null>(null);
  // "Age the Sun": once the Solar System is on the chart with its own spec, age it ten billion years in one run, so the
  // look-ahead's scrubber is the one slider the start sheet promises.
  let ageSunPending = $state(false);
  $effect(() => {
    if (!ageSunPending || viewing?.system !== SOL || !viewingSpec || !lookAhead) return;
    ageSunPending = false;
    aheadTarget = Math.round((campaignYr / 1e9 + 10) * 100) / 100;
    aheadOpen = true;
    void lookAhead.run();
  });
  // The device's tier on the page, so basic devices drop motion (U12).
  $effect(() => {
    if (status.tier) document.documentElement.dataset.tier = status.tier;
  });
  // U11 part 2: every body where it is on the day being viewed, from the kernel's orbits_at (two-body Kepler, local
  // to each host). Views draw from the scene, so the phases go onto it and the chart, 3D view and sound move together.
  // A fixture scene sends its own elements, with its drawn phases as their places at the campaign's start.
  const orbitsFeed = new OrbitsFeed();
  // R4: the comets near their star on that day, which nobody has named, stand in the scene with its bodies.
  const cometsFeed = new CometsFeed();
  const peopled = $derived(cometsFeed.on(scene));
  $effect(() => {
    const s = session;
    const sc = scene;
    const at = seenSecond(ws);
    const rev = ws.revision;
    if (s) untrack(() => cometsFeed.want(s, sc, at, rev));
  });
  $effect(() => {
    const s = session;
    const sc = peopled;
    // One axis (TP2): the clock's own universe seconds, the date in view and the calendar's start.
    const at = seenSecond(ws);
    const epoch = epochSecond(ws);
    if (!s) return;
    untrack(() => orbitsFeed.want(s, sc, at, epoch));
    shownSecond = at;
  });
  // Ships on the chart (TV5): every ship in the system shown at the date shown, from the kernel's ships_at, and each
  // wanted ship's track. With the spaceflight history pack in the stack (or named by ?spaceflight=), its flights are
  // drawn in the Solar System too, held beside the record (ships-feed.svelte.ts).
  const shipsFeed = new ShipsFeed();
  // The second the bodies are placed for (set beside the orbits' request above), so ships are read for the same one.
  let shownSecond = $state<bigint | null>(null);
  $effect(() => {
    const s = session;
    const sc = scene;
    void status.stack;
    const at = shownSecond;
    const followed = ws.selection;
    if (!s || at === null) return;
    const folder = packFolder();
    const held = sc.system === SOL ? (folder ? { key: folder, read: folderRead(folder) } : (() => { const h = heldRoll(s.stack().base); return h ? { key: `stack:${s.stack().hash}`, read: h.read } : null; })()) : null;
    // The Flight HUD (TV6) reads the party's ship as the table holds it when it is the one followed.
    const p = ws.party;
    const ship = p && p.ship === followed ? $state.snapshot(p.nav) : undefined;
    untrack(() => shipsFeed.want(s, sc.fixture ? null : sc.system, sincePresent(at), followed, held, ship));
  });
  // The history pack's own postcard sets (TL6, its "Missions") are placed in the Solar System its logs are held in, once
  // the chart has been there; a pack opened from a folder is read for its sets too, as it is for its logs.
  let folderPack: Promise<PackDoc | null> | null = null;
  $effect(() => {
    const s = session;
    if (!s || scene.system !== SOL || scene.fixture) return;
    void status.stack;
    const birth_s = ws.birth_s ?? PRESENT_S;
    const folder = packFolder();
    if (!folder) return void untrack(() => setsHere({ system: SOL, birth_s }));
    folderPack ??= folderRead(folder)("pack.json").then((d) => (d && typeof d === "object" && !Array.isArray(d) ? (d as unknown as PackDoc) : null));
    void folderPack.then((doc) => setsHere({ system: SOL, birth_s }, doc));
  });
  // World pictures in the background (Alex, 2 Dec 2026: "start at the 'most used' planets and render each in the
  // background... it should be there... automagically"): once the page is quiet, the open system's worlds are drawn
  // one at a time, most chosen first, in any view, so a world chosen later shows its picture at once
  // (views/body warm-worlds.ts). How many, and how many are kept, follow the device's memory.
  const warmN = warmCount((typeof navigator !== "undefined" ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined));
  keepSurfaces(warmN + 6);
  setPictureBudget(pictureBudgetFor((navigator as Navigator & { deviceMemory?: number }).deviceMemory));
  // Only a new system (or seat, or the stage held) restarts it: the scene object itself is replaced as bodies move.
  const warmSystem = $derived(scene.fixture ? null : scene.system);
  $effect(() => {
    const s = session;
    const system = warmSystem;
    if (!s || system === null || s.seat.authority !== "gm" || ws.held) return;
    s.keepGround?.(warmN + 2);
    let stop = false;
    const input = () => noteInput();
    for (const e of ["pointerdown", "keydown", "wheel"]) addEventListener(e, input, { passive: true });
    const subjects = untrack(() => scene.subjects);
    untrack(() => void warmWorlds({ get session() { return onWhatIf(s, ws.branch?.id); } }, system, subjects, { stopped: () => stop, mayRead: () => mayReadAhead(), pause: (ms) => new Promise((r) => setTimeout(r, ms)), selected: () => ws.selection, count: warmN, building: (a) => (a ? (document.documentElement.dataset.warming = a) : delete document.documentElement.dataset.warming) }));
    return () => {
      stop = true;
      for (const e of ["pointerdown", "keydown", "wheel"]) removeEventListener(e, input);
    };
  });
  // A world chosen counts toward "most used", for the order above.
  $effect(() => {
    const sel = ws.selection;
    const sc = untrack(() => scene);
    if (!sel || sc.fixture || !pictureWorlds(sc.subjects).some((x) => x.address === sel)) return;
    const t = setTimeout(() => noteWorldChosen(sc.system, sel), 1000);
    return () => clearTimeout(t);
  });
  // The calendar shown (kernel calendar): the campaign's own, else a pack's; read again whenever the pack stack or the
  // record changes (a GM or an import sets the campaign's calendars as a write).
  $effect(() => {
    const s = session;
    void status.stack;
    void status.hash;
    if (!s) return;
    const sky = viewAnchor;
    // A real-sky system counts its days from its own anchor (time.j2000_s), never a typed copy of it, unless the
    // campaign keeps a calendar of its own.
    s.calendar().then((r) => (ws.pack_calendar = r.ok && r.source === "campaign" ? (r.calendar ?? null) : sky !== null ? skyCalendar(sky) : r.ok ? (r.calendar ?? null) : null));
  });
  const timed = $derived(placedOnly(orbitsFeed.on(peopled)));
  // Names on the chart (NM6): a lens may label the chart by another name layer (designation, local); names only.
  let layerLabels = $state.raw<Map<string, string>>(new Map());
  $effect(() => {
    void ws.revision;
    const layer = lens.names ?? "";
    const s = session;
    const addrs = scene.subjects.map((x) => x.address);
    if (!s || !layer || layer === "common") return void (layerLabels = new Map());
    void namesInLayer(s, addrs, layer).then((m) => {
      if ((lens.names ?? "") === layer) layerLabels = m;
    });
  });
  const shown = $derived(relabel(ahead && ahead.snapshots[aheadAt] ? sceneAt(timed, ahead, ahead.snapshots[aheadAt]!, aheadRunning) : timed, layerLabels));
  // TG10: the campaign's tags, for the card, Find, the lit map and Your tags; the GM's own screens only.
  let findAsk = $state.raw<{ q?: string; n: number; from?: HTMLElement | null } | null>(null);
  // What the campaign's own chains last put on or took off: the tags are read again where that moves.
  const tagged = $derived(JSON.stringify(Object.values(ws.own ?? {}).flatMap((rows) => rows.flatMap((r) => (r.tags ? [[r.flow, r.thing, r.tags]] : [])))));
  const countedSystem = $derived(scene.system);
  $effect(() => {
    const [s, system] = [session, countedSystem];
    void tagged;
    if (!s || s.seat.authority !== "gm") return void (ws.tags = null);
    return followTags(s, (t) => (ws.tags = t), system);
  });
  // RF1: what this system's worlds hold, read while a resource is lit.
  let litWorlds = $state.raw<WorldResources[] | null>(null);
  let litShip = $state("");
  $effect(() => {
    void ws.revision;
    const [s, kind, system] = [session, ws.litResource, scene.system];
    const ship = ws.litRefuel;
    if (!s?.inventory || (!kind && !ship)) return void (litWorlds = null);
    let live = true;
    litWorlds = null;
    void (async () => {
      const known = ship ? await s.scene(ship.slice(0, ship.lastIndexOf("/"))) : null;
      const craft = known?.ok ? known.scene.subjects.find((x) => x.address === ship) : undefined;
      const nav = craft ? await navFor(s, craft) : undefined;
      const r = ship && !nav ? null : await s.inventory!(system, undefined, nav ?? undefined);
      if (!live) return;
      litShip = craft ? subjectName(craft) : "this ship";
      litWorlds = r?.ok ? r.worlds : [];
    })();
    return () => (live = false);
  });
  const lit = $derived(describeLight(litFromSystem(shown)));
  const lightNames = $derived(new Map(shown.subjects.map((x) => [x.address, x.label])));
  const lightColours = $derived.by(() => {
    const r = lensRecipe(markLens);
    // A composite of whole view bands is a picture's, not a mark's: the marks keep the chart's own colours under it.
    return r && !markLens.layers.some((l) => "view" in l.source) ? paint(r, lit.lights) : null;
  });
  // Stars that show what they do (V3 gap 19): each star's power and activity, read once per system, for its mark.
  let starFacts = $state<Map<string, StarFacts>>(new Map());
  const starKey = $derived(`${scene.system}|${scene.subjects.filter((x) => x.kind === "star").map((x) => x.address).join(",")}`);
  $effect(() => {
    const key = starKey;
    const sys = scene.system;
    const stars = untrack(() => scene.subjects.filter((x) => x.kind === "star").map((x) => x.address));
    if (!session || !sys) return;
    let live = true;
    void readStarFacts(session, sys, stars).then((f) => {
      if (live && key === starKey) starFacts = f;
    });
    return () => {
      live = false;
    };
  });
  const lightMark = (m: Mark, address: string): Mark => (lightColours ? { ...m, colour: lightColours.get(address) ?? null } : m);
  const soundScene = $derived(orbitScene(shown.system, voicesFromSystem(shown)));
  const selName = $derived(scene.subjects.find((x) => x.address === ws.selection)?.label ?? null);
  // The place line's list: every body in tree order, moons set in under their planets.
  const placeBodies = $derived.by(() => {
    const order = systemOrder(scene);
    const depth = (a: string | undefined): number => {
      let d = 0;
      for (let p = scene.subjects.find((x) => x.address === a)?.parent; p; p = scene.subjects.find((x) => x.address === p)?.parent) d++;
      return d;
    };
    return order.map((b) => ({ address: b.address, label: b.label, depth: Math.max(0, depth(b.address) - 1) }));
  });
  const lensKinds = $derived([...new Set(scene.subjects.filter((x) => x.facts.length).map((x) => x.kind))]);

  // The campaign's now, read in one place: the clock, the share and the players' screens all take it from here, so the
  // move to whole seconds (time scales design, TP3) is one edit in this file.
  const campaignYr = $derived(ws.campaign_now_yr ?? ws.now_yr);
  // The campaign's clock travels to players (U11): its now, not whatever time the GM is viewing.
  $effect(() => {
    if (share?.state.link) share.setClock(campaignYr, dateWords(ws.time!.now_s, clockCalendar, true), tableClock(ws.time!));
  });
  // The picture's clock (CLK1) follows the time in view however it was moved (a step, a bookmark, a save opened, a
  // campaign shifted to another system's present); play and the Play desk's clock set its rate.
  $effect(() => ws.followClock?.());
  // Physics changes over thousands of years, not hours: scenes re-derive when the viewed time moves by a kyr or more,
  // so stepping and playing through days does not call the kernel's derivations at every frame.
  const deriveNow = $derived(Math.abs(ws.now_yr - base.now_yr) < 1 ? base.now_yr : Math.round(ws.now_yr / 1000) * 1000);
  // The Play desk's clock (TM3a): the pack's calendar, as the ruler reads it; a step moves the campaign's now and the time
  // in view together, as stepping on the ruler does while it sits at now.
  const clockCalendar = $derived(ws.pack_calendar ? fromPackCalendar(ws.pack_calendar, ws.birth_s ?? null) : defaultCalendarAt(ws.time!.epoch_s, ws.birth_s ?? null));
  /** The other clock on the Play desk: the star's age at the campaign's now (above a system no star is in view). */
  const clockAge = $derived.by(() => {
    if (railScale !== "system" && railScale !== "world") return undefined;
    const a = ageClock(campaignYr, starsOf(scene));
    return `${a.words}, ${a.since}`;
  });
  /**
   * Look at a typed date (the `date` command): read in the ruler's calendar, forwards or back, kept inside the place's
   * life so the chart always has something to draw. The campaign's now stays; "Make this now" on the ruler moves it.
   */
  function lookAtDate(when: string): string | void {
    const r = readDate(when, clockCalendar, ws.time!.view_s);
    if ("why" in r) return r.why;
    // A date is a universe second; an age counts from the star's birth (TP2: one axis, no screen zero).
    const birth = ws.birth_s ?? PRESENT_S;
    const s = r.deep ? birth + r.s : r.s;
    const [lo, hi] = [atAge(birth, scene.span_yr[0]), atAge(birth, scene.span_yr[1])];
    ws.setClock?.(lookAt(ws.time!, s < lo ? lo : s > hi ? hi : s));
  }
  // The ruler's typed date comes through the one door, as a test or a script would.
  ws.lookAtDate = async (when) => {
    const r = await drive("date", { when });
    return r.status === "refused" ? r.why : null;
  };
  /** Planning ahead on Play (UF5, design 17.5): the time looked at moves, never the campaign, and stops with the star's life. */
  function planAhead(seconds: number) {
    const s = ws.time!.now_s + BigInt(seconds);
    const last = atAge(ws.birth_s ?? PRESENT_S, scene.span_yr[1]);
    ws.setClock?.(lookAt(ws.time!, s > last ? last : s));
  }
  /** The Play desk's clock moved the campaign to this second (whole seconds, TP3b). */
  function stepCampaign(s: bigint) {
    ws.stepCampaign?.(s - ws.time!.now_s);
  }

  // The kernel is told the campaign's now (TP3b; time scales audit finding 2), so weather, clouds, records, sectors and
  // world codes read the same date as the chart, and every system the campaign holds ages with it. The clock and the
  // kernel count the same universe seconds (TP2): when the clock is moved, its now is written as it is (a kernel nobody
  // has set sits at the universe's present). A clock put back as it was kept (a save reopened) is the baseline, not a
  // move: reopening writes nothing, so a reopened campaign is the same campaign, to its state hash. Written once the
  // clock has been still for a moment: Run ▸ would otherwise record four times a second.
  let kernelBusy = false;
  let kernelTimer: ReturnType<typeof setTimeout> | undefined;
  let kernelTold: bigint | null = null;
  function keptClock(c: SessionClock) {
    ws.setClock?.(c);
    kernelTold = c.now_s;
  }
  async function tellKernel() {
    const s = session;
    if (!s || kernelBusy || s.seat.authority !== "gm") return;
    const want = ws.time!.now_s;
    if (want === kernelTold) return;
    kernelBusy = true;
    try {
      const now = await s.campaignNow();
      if (!now.ok) return;
      if (now.at_s === want || (!now.set && want === PRESENT_S)) return void (kernelTold = want);
      const r = await s.setCampaignNow(want);
      if (!r.ok) return void (whatNote = `The campaign's date was not kept: ${r.message}`);
      kernelTold = want;
      ws.revision++;
    } finally {
      kernelBusy = false;
    }
    if (ws.time!.now_s !== want) void tellKernel();
  }
  $effect(() => {
    void ws.time!.now_s;
    clearTimeout(kernelTimer);
    kernelTimer = setTimeout(() => void tellKernel(), 750);
    return () => clearTimeout(kernelTimer);
  });

  // Scenes come from the kernel's derivations over the authored values; any
  // edit or a move of the ruler re-derives (K9 moves this into the kernel).
  let generation = 0;
  // The change the chart has caught up with (`data-scene-revision` against `data-revision`): set when a derivation's
  // scene lands, so a script, a test or a later screen can wait for the chart to show the latest change rather than guess.
  let sceneRevision = $state(-1);
  $effect(() => {
    const rev = ws.revision;
    const now = deriveNow;
    const applied = { ...ws.applied };
    const s = session;
    if (!s) return;
    const b = ws.branch ? { id: ws.branch.id, applied: { ...ws.branch.applied } } : null;
    const g = ++generation;
    s.stateHash().then((h) => (status = { ...status, hash: h, stack: s.stack().hash, campaign: s.stack().campaign !== null }));
    // U4: with a what-if open, the chart shows the branch; the main line is kept for comparing.
    if (b) s.branchStateHash(b.id).then((h) => g === generation && (branchHash = h));
    else branchHash = "";
    // V13 part 2: a system adopted into the campaign is read back from the universe, not derived from the fixture.
    const v = viewing;
    if (v) {
      // TP11 part 2: the system is read at the date in view (to the thousand years the scene re-derives at), so the
      // ruler ages its worlds; within that of the campaign's now it is read at the kernel's own now.
      const at_s = Math.abs(now - untrack(() => campaignYr)) < 1000 ? undefined : atAge(untrack(() => ws.birth_s) ?? PRESENT_S, now);
      s.resolvedSystem(v.system, at_s).then((r) => {
        if (g !== generation) return;
        if (!r.ok) return void (whatNote = `Could not read ${v.title} back: ${r.message}`);
        const read0 = sceneFromResolved(r.result, heldName(r.result.facts[v.system]) ?? v.title, at_s);
        // The Solar System's sheet marks a few values unverified: those bodies carry the mark on the GM's view.
        const marks = v.system === SOL ? solUnverified : null;
        const read = marks?.size ? { ...read0, subjects: read0.subjects.map((x) => (marks.has(x.address) ? { ...x, stamps: [...x.stamps, "unverified"] } : x)) } : read0;
        // One axis (TP2): the clock's date stays as it is across systems; the screen's years are this star's age at it,
        // read from its birth second, and a real-sky system's days count from its anchor.
        const birth = r.result.birth_s !== undefined ? BigInt(r.result.birth_s) : PRESENT_S - fromYears(read.now_yr);
        if (ws.birth_s !== birth) ws.birth_s = birth;
        viewAnchor = anchorOf(r.result.facts);
        v.fresh = false;
        const shown = ws.now_yr;
        viewingSpec = r.result.spec ?? null;
        mainScene = scene = { ...read, now_yr: shown, span_yr: [read.span_yr[0], Math.max(read.span_yr[1], shown * 1.25)] };
        sceneRevision = rev;
        reachOwn(s, { system: v.system, ...(at_s === undefined ? {} : { at_s }) }, r.result.source === "formation");
      });
      return;
    }
    // A now moved by a kept look-ahead can pass the fixture's ruler: the ruler grows to keep it in view.
    const at = { ...base, title: ownTitle, now_yr: now, span_yr: [base.span_yr[0], Math.max(base.span_yr[1], now * 1.25)] as [number, number] };
    // Bodies pasted or added by hand into the campaign's own system live in the universe, not the fixture: they are read back from it
    // and set in beside the fixture's (a withdrawn one, by Undo or Cut, has left the read-back).
    const added = pastedSubjects(s, at);
    const main = added.then((x) => deriveScene(s, applyEdits(x, applied), derivations));
    const what = b ? added.then((x) => deriveScene(s, applyEdits(x, { ...applied, ...b.applied }), derivations)) : main;
    Promise.all([main, what]).then(([m, w]) => {
      if (g !== generation) return;
      mainScene = m;
      scene = w;
      sceneRevision = rev;
      reachOwn(s, { things: thingsOf(w, derivations) }, false);
    });
  });
  // CT2: a page was built on these facts, so the campaign's own chains that start there, where the facts are worked out
  // or where the system was formed run after the kernel's own work.
  function reachOwn(s: ViewSession, from: OwnFrom, formed: boolean) {
    ws.ownFrom = () => from;
    for (const at of [...(formed ? [SYSTEM_FORMED] : []), WORLD_RESOLVED, PAGE_BUILT]) void reachStart(s, ws, at);
  }
  async function pastedSubjects(s: ViewSession, at: SystemScene): Promise<SystemScene> {
    const r = await s.resolvedSystem(at.system);
    if (!r.ok) return at;
    const have = new Set(at.subjects.map((x) => x.address));
    const read = sceneFromResolved(r.result).subjects.filter((x) => !have.has(x.address));
    if (!read.length) return at;
    // Read back alone, a pasted star would be taken for the system's primary: its host and orbit come from its facts.
    const placed = read.map((x) => {
      const f = r.result.facts[x.address] ?? {};
      const host = typeof f["orbit.host"] === "string" ? (f["orbit.host"] as string) : x.parent;
      const sma = f["orbit.semi_major_axis"];
      const orbit = x.orbit ?? (typeof sma === "number" && !x.band_au ? { a_au: sma / AU_M, phase_deg: 0 } : undefined);
      return { ...x, subtitle: `Added by hand · ${x.kind}`, stamps: x.stamps.filter((t) => t !== "imported"), ...(host ? { parent: host } : {}), ...(orbit ? { orbit } : {}) };
    });
    return { ...at, subjects: [...at.subjects, ...placed] };
  }
  let mainScene = $state<SystemScene>(base);
  // V13 part 2: systems adopted into the campaign this session, and the one on the chart (null: the campaign's own).
  let adoptedSystems = $state<{ system: string; title: string }[]>([]);
  let viewing = $state<{ system: string; title: string; fresh: boolean } | null>(null);
  // A journey opened by its link follows the system once the campaign has opened it (the link's own, or the base's).
  const journeyNow = $derived(journeyGoes ?? journeyFor(typeof location !== "undefined" ? location.hash : "", viewing?.system || scene.system || ""));
  // What it travels to, as the GM knows it: read off the scene once the room is on its system (GZM1).
  const journeyDest = $derived.by(() => {
    const j = journeyNow;
    if (!journeyOpen || !j.system) return null;
    const here = scene.system === j.system ? scene : null;
    const title = here?.title ?? adoptedSystems.find((x) => x.system === j.system)?.title ?? "";
    const w = j.world ? here?.subjects.find((x) => x.address === j.world) : undefined;
    if (w) {
      const r = w.facts.map((f) => (f.kernel ? { field: f.kernel.field, value: typeof f.value === "number" ? f.value * f.kernel.per_unit : f.value } : factOfSceneField(f.field, f.value))).find((f) => f.field === "body.radius")?.value;
      // The star the zoom falls to before the world: its own, or the system's name where several share it.
      const suns = here?.subjects.filter((x) => x.kind === "star") ?? [];
      return { name: w.label, within: title === w.label ? "" : title, star: suns.length === 1 ? suns[0]!.label : title, size_m: typeof r === "number" ? 2 * r : null };
    }
    const far = Math.max(0, ...(here?.subjects.filter((x) => x.orbit && !x.band_au).map((x) => x.orbit!.a_au) ?? []));
    const suns = here?.subjects.filter((x) => x.kind === "star") ?? [];
    return { name: title || j.card?.name || "The system", ...(suns.length === 1 ? { star: suns[0]!.label } : {}), size_m: far > 0 ? 2 * far * AU_M : null };
  });
  // The viewed system's real-sky anchor (its J2000.0 as a universe second).
  let viewAnchor = $state<bigint | null>(null);
  let viewingSpec = $state<SystemSpec | null>(null);
  // A system renamed, or its renaming undone: the list of systems and the one in view go by its name now (ED15).
  const systemsNamed = $derived(adoptedSystems.map((x) => `${x.system}=${JSON.stringify(typedName(ws.applied, x.system) ?? null)}`).join("\n"));
  let namedBefore = "";
  $effect(() => {
    const now = systemsNamed;
    const s = session;
    if (!s || now === untrack(() => namedBefore)) return;
    namedBefore = now;
    if (!Object.keys(untrack(() => ws.applied)).some((k) => /\/sys:[^/]*#name(\.common)?$/.test(k))) return;
    void s.listSystems().then((r) => {
      if (!r.ok) return;
      const titles = new Map(r.systems.map((x) => [x.system, listedTitle(x)]));
      if (adoptedSystems.some((x) => (titles.get(x.system) ?? x.title) !== x.title)) adoptedSystems = adoptedSystems.map((x) => ({ ...x, title: titles.get(x.system) ?? x.title }));
      const title = viewing && titles.get(viewing.system);
      if (viewing && title && title !== viewing.title) viewing = { ...viewing, title };
    });
  });
  function showSystem(system: string) {
    const a = adoptedSystems.find((x) => x.system === system);
    ws.select(null);
    if (a) viewing = { ...a, fresh: true };
    else ((viewing = null), (viewingSpec = null), (ws.birth_s = PRESENT_S - fromYears(base.now_yr)), (viewAnchor = null));
    ws.revision++;
  }
  // The place line at every scale (U24, top-level design 2.1): a breadcrumb up, the list of what is nested below for
  // going down, the trail back to where the GM was, recent places, and the place as a deep link in the address bar.
  // Above a system, the scale's own view says which place is in view and what is nested below it (an "sse:place" event,
  // ui-contract place-event.ts): the latest word from each scale names its step and fills the Below list.
  let notes = $state<Partial<Record<PlaceScale, PlaceNote>>>({});
  // A galaxy named from another level's screen, or its name undone there: its step keeps up (GZM1).
  $effect(() => {
    void status.hash;
    const s = session;
    const id = untrack(() => notes.galaxy?.id);
    if (!s || !id || (id !== "home" && !isGalaxy(id))) return;
    void (async () => {
      const names = await s.galaxyNames();
      const h = await s.homeGalaxy();
      const home = h.ok ? h.home.halo : null;
      const address = id === "home" ? home : id;
      const now = notes.galaxy;
      if (!address || now?.id !== id) return;
      const name = galaxyLabel(address, names, home);
      if (now.name !== name) notes = { ...notes, galaxy: { ...now, name } };
    })();
  });
  const UPPER: readonly PlaceScale[] = ["web", "cluster", "galaxy"];
  const noteId = (scale: RailScale) => (UPPER.includes(scale as PlaceScale) ? notes[scale as PlaceScale]?.id : undefined);
  // On the Land screen the place carries the landing being chosen (LR5b): its site, quick hour and lander, so the
  // address bar, a bookmark or a kept beat brings the whole landing back. Kept as text so a new pose (a few times a
  // second) never stirs the place; only a new site, hour or lander does.
  // A world's own screen (LR4): the planet or moon the table would be shown in orbit, and whether it has been sent.
  // The world's air for the table's orbit globe (LR4b): read on the GM's kernel (a seat cannot read resolved systems)
  // while the players are connected, and sent with the orbit; a send made before it is read goes again with it.
  let orbitAir = $state.raw<{ key: string; air: Json | null } | null>(null);
  $effect(() => {
    const w = orbitWorld;
    const s = session;
    const sys = scene.system;
    if (!w || !s || !share) return;
    const key = `${sys}|${w.address}`;
    if (untrack(() => orbitAir?.key) === key) return;
    void (async () => {
      const rs = await s.resolvedSystem(sys);
      if (!rs.ok) return;
      const surf = rs.result.surfaces.find((x) => x.address === w.address) as Parameters<typeof airFactsOf>[1];
      const facts = airFactsOf(rs.result.facts[w.address], surf);
      const req = facts ? airRequest(w.address, facts) : null;
      if (facts && req) {
        const ao = await s.readAirOptics([req.air]);
        facts.optics = ao.ok && ao.airs[0] ? airFromOptics(ao.airs[0] as Parameters<typeof airFromOptics>[0], req) : null;
      }
      orbitAir = { key, air: facts ? (JSON.parse(JSON.stringify(facts)) as Json) : null };
      const sh = share?.state.shown;
      if (facts && share && sh && "scope" in sh && sh.screen === ORBIT_SCREEN && sh.selected === w.address && !sh.air && orbitWorld?.address === w.address) share.show(here());
    })();
  });
  const orbitWorld = $derived(railScale === "world" && ws.screen !== "surface" ? scene.subjects.find((x) => x.address === ws.selection && (x.kind === "planet" || x.kind === "moon")) : undefined);
  const orbitUnsent = $derived.by(() => {
    const sh = share?.state.shown;
    return !!orbitWorld && !!sh && "scope" in sh && sh.scope === scene.system && !(sh.screen === ORBIT_SCREEN && sh.selected === orbitWorld.address);
  });
  const landSite = $derived.by(() => {
    if (railScale !== "world" || ws.screen !== "surface") return "";
    // A site a link asked for and Land has not taken yet wins over the last landing: setting the hash fires popstate
    // then hashchange, and the address bar written between them from the last landing sent Land back to it.
    const asked = ws.landing_site;
    if (asked && asked.body === ws.selection) {
      const { body: _b, arrive: _a, next: _n, fly: _f, ...site } = asked;
      return JSON.stringify(site);
    }
    if (!lastLanding) return "";
    const l = lastLanding as { body?: string };
    const site = l.body === ws.selection ? landingLinkSite(lastLanding) : null;
    return site ? JSON.stringify(site) : "";
  });
  const place = $derived<Place | null>(
    railScale === "workshop"
      ? null
      : { scale: railScale, system: viewing?.system ?? "", ...(railScale === "world" && ws.selection ? { world: ws.selection } : {}), ...(noteId(railScale) ? { id: noteId(railScale) } : {}), ...(ws.screen !== firstScreen(railScale) ? { screen: ws.screen } : {}), ...(landSite ? { site: JSON.parse(landSite) as Place["site"] } : {}) },
  );
  // A place to open a scale's view on (a link, a step, a child picked in Below), passed as its `place` param; a new one
  // mounts the view afresh. Without one, a scale's view opens on the place it last named.
  let opening = $state<Partial<Record<PlaceScale, string>>>({});
  let openings = $state(0);
  const chartMount = $derived.by(() => {
    const m = mountFor("chart");
    // Back at a scale, its view opens where the GM last was there.
    const id = opening[railScale as PlaceScale] ?? noteId(railScale);
    return m && id && m.module.params.some((x) => x.name === "place") ? { ...m, params: { ...m.params, place: id } } : m;
  });
  // The one frame (track UF1): the view in front sits in it when its module says so. The frame's tool rail may be tucked
  // away, and stays tucked on this device until brought back (17.10).
  const framed = $derived(!!chartMount?.module.frame);
  let railTucked = $state(loadPref("frame.rail") === "tucked");
  const tuckRail = (t: boolean) => {
    railTucked = t;
    savePref("frame.rail", t ? "tucked" : "shown");
  };
  $effect(() => {
    const hear = (e: Event) => {
      const d = (e as CustomEvent<PlaceNote>).detail;
      if (!d || !UPPER.includes(d.scale) || typeof d.id !== "string") return;
      // Only news changes anything: a view saying the same again must not stir the line (or the view) again.
      if (JSON.stringify(untrack(() => notes[d.scale])) !== JSON.stringify(d)) notes = { ...untrack(() => notes), [d.scale]: d };
      // Once the view is there, it is no longer being opened on it: a later visit opens wherever the GM goes next.
      if (untrack(() => opening[d.scale]) === d.id) opening = Object.fromEntries(Object.entries(untrack(() => opening)).filter(([k]) => k !== d.scale));
    };
    window.addEventListener(PLACE_EVENT, hear);
    return () => window.removeEventListener(PLACE_EVENT, hear);
  });
  /** The instrument a scale opens on: the first on its rail. */
  function firstScreen(scale: RailScale): string | undefined {
    return scale === "world" ? "body" : scale === "system" ? "system" : railOf(SCREENS, scale)[0]?.lines[0]?.screen;
  }
  // The place a link names, read before anything writes the address bar.
  const linkedPlace = typeof location === "undefined" ? null : parsePlaceHash(location.hash);
  let trail = $state<Place | null>(null);
  let linked = false;
  let recent = $state<Place[]>(readRecent(loadPref("places")));
  const placeName = (a: string | undefined | null) => (a ? (scene.subjects.find((x) => x.address === a)?.label ?? null) : null);
  const steps = $derived(
    place
      ? placeSteps(place, trail, { system: scene.title, world: placeName(railScale === "world" ? ws.selection : trail?.world), above: Object.fromEntries(UPPER.flatMap((k) => (notes[k] ? [[k, { id: notes[k]!.id, name: notes[k]!.name }]] : []))) })
      : [],
  );
  $effect(() => {
    const p = place;
    if (!p) return;
    untrack(() => {
      trail = nextTrail(trail, p);
      const label = p.scale === "world" ? placeName(p.world) : p.id ? (notes[p.scale]?.name ?? null) : null;
      // Above a system, a place is remembered once its view has said which one it is.
      if (p.scale === "system" || label) {
        recent = rememberPlace(recent, label ? { ...p, label } : p);
        savePref("places", JSON.stringify(recent));
      }
      // The address bar follows: a new place is a step in the browser's history; another instrument at the same place is not.
      if ((p.scale === "world" && !p.world) || !linked) return;
      const h = placeHash(p);
      if (typeof location === "undefined" || startOpen) return;
      // Out of About this pack another way (a level, a page's own button): the place is a step after it.
      const leftAbout = aboutEntry() && !inAbout;
      if (location.hash === h && !leftAbout) return;
      const was = parsePlaceHash(location.hash);
      // The view naming its place (an id arriving for the same scale) refines this step rather than making a new one.
      const refined = was && was.scale === p.scale && was.system === p.system && !was.id && !!p.id;
      // A new level (Galaxy and Local stars, World and Ground share a place) is a step too (UF1b).
      // So is opening the Switchboard, so the browser's Back puts it away.
      const opened = p.screen === "switchboard" && was?.screen !== "switchboard";
      if (was && !opened && !leftAbout && ((samePlace(was, p) && levelOfPlace(was) === levelOfPlace(p)) || refined)) history.replaceState(history.state, "", h);
      else {
        navAt++;
        navTop = navAt;
        history.pushState({ ...(history.state ?? {}), sseNav: navAt, sseAbout: undefined }, "", h);
      }
    });
  });
  /** Go to a place: the record a link writes, through the one `go`. */
  function goPlace(p: Place): string | void {
    return go(placeRecord(p));
  }
  /** Up one scale, from above the system (Esc); at a world, up to its system. */
  function upAStep() {
    // From the Local galaxy, up is the whole galaxy.
    if (isLocalGalaxy(place)) return goPlace({ scale: "galaxy", system: place!.system, ...(place!.id ? { id: place!.id } : {}) });
    const i = placeRank(railScale as PlaceScale);
    if (i > 0 && railScale !== "system") toScale(PLACE_SCALES[i - 1]!);
  }
  const recentElsewhere = $derived(place ? recent.filter((r) => !samePlace(r, place)) : recent);
  // Fill the screen (TM9a, three desks design question 11): on the Play desk F leaves the picture alone, full screen when
  // the browser allows. The bar comes back while the pointer is at the top edge; F or Esc brings everything back.
  let filled = $state(false);
  let peek = $state(false);
  // The bar slides in under a pointer that has not moved, so a browser that only works out what is under the pointer when
  // it moves (Firefox) never sees the pointer enter the bar, and then never sees it leave: peek stayed on (7 Dec 2026,
  // stepper e2e). While peeking, any move below the bar ends it, whatever the bar's own pointer events did.
  let barEl = $state<HTMLElement | undefined>();
  $effect(() => {
    if (!(filled && peek)) return;
    // The bar's place once shown (offset ignores the slide's transform: mid-slide its box is still above the window).
    const away = (e: PointerEvent) => {
      if (barEl && e.clientY > barEl.offsetTop + barEl.offsetHeight) peek = false;
    };
    window.addEventListener("pointermove", away);
    return () => window.removeEventListener("pointermove", away);
  });
  let fillNote = $state(false);
  let fillTimer: ReturnType<typeof setTimeout> | undefined;
  const canFill = $derived(partShows("fill-screen", desk));
  function setFilled(on: boolean) {
    if (on === filled) return;
    filled = on;
    peek = false;
    clearTimeout(fillTimer);
    fillNote = on;
    if (on) fillTimer = setTimeout(() => (fillNote = false), 3000);
    try {
      // Pressed again before the browser had filled the screen, there was nothing yet to leave: leave it once it has.
      if (on) void document.documentElement.requestFullscreen?.()?.then(() => (filled ? undefined : document.exitFullscreen()))?.catch(() => {});
      else if (document.fullscreenElement) void document.exitFullscreen?.()?.catch(() => {});
    } catch {
      /* a browser without full screen: the picture alone in the window is still the picture alone */
    }
  }
  $effect(() => {
    if (!canFill) untrack(() => setFilled(false));
  });
  // Leaving full screen the browser's own way (its Esc) brings the bar back too.
  $effect(() => {
    const sync = () => !document.fullscreenElement && filled && setFilled(false);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  });
  // Back and Forward on the level line (17.9): the places this visit has been, as the browser's history keeps them. Each
  // new place is one step (its index rides on the history entry); the line's arrows walk the browser's own history.
  let navAt = $state(0);
  let navTop = $state(0);
  if (typeof history !== "undefined") history.replaceState({ ...(history.state ?? {}), sseNav: 0 }, "");
  const navBack = () => navAt > 0 && history.back();
  const navForward = () => navAt < navTop && history.forward();
  // The address bar's Back and Forward, and a pasted link, move through places.
  // The browser tells one change twice (popstate, then hashchange), and by the second the address bar may have been
  // rewritten from the place just gone to, which carries less than the link did: the second telling is let pass.
  let hashTaken: string | null = null;
  function fromHash(e: PopStateEvent | HashChangeEvent) {
    const again = "newURL" in e && new URL(e.newURL).hash === hashTaken;
    hashTaken = e.type === "popstate" ? location.hash : null;
    if (again) return;
    const at = (history.state as { sseNav?: unknown } | null)?.sseNav;
    if (typeof at === "number") navAt = at;
    // Back out of About this pack, or forward into it again.
    if (inAbout && !aboutEntry()) return putAboutAway();
    if (aboutEntry()) {
      if (startOpen) about.start = true;
      startOpen = false;
      railScale = "workshop";
      ws.screen = ABOUT_SCREEN;
      return;
    }
    const p = parsePlaceHash(location.hash);
    if (session && p?.screen !== "switchboard") leaveSwitchboard();
    // A link with a landing site always goes (a bookmarked landing fired while the Land screen is already open).
    if (p && session && !(place && samePlace(place, p) && (!p.screen || p.screen === ws.screen) && !p.site)) goPlace(p);
  }
  // A chart can send the GM to another scale (the galaxies nearby's "Chart this galaxy"): a bubbling "sse:explore" event
  // naming the section. Inside the Explore screen its own tabs answer it; on the place line it is a scale.
  const SECTION_SCALE: Record<string, PlaceScale> = { foam: "web", cluster: "cluster", galaxy: "galaxy" };
  $effect(() => {
    const go = (e: Event) => {
      const to = SECTION_SCALE[(e as CustomEvent<{ section?: string }>).detail?.section ?? ""];
      if (to && ws.screen !== "explore") void drive("scale", { scale: to });
    };
    window.addEventListener("sse:explore", go);
    return () => window.removeEventListener("sse:explore", go);
  });
  $effect(() => {
    if (!session || linked) return;
    linked = true;
    untrack(() => {
      const p = linkedPlace;
      if (p && (p.scale !== "system" || p.system || p.screen)) goPlace(p);
    });
  });
  function adopted(systems: { system: string; title: string }[], note: string, hash: string) {
    adoptedSystems = [...adoptedSystems.filter((x) => !systems.some((y) => y.system === x.system)), ...systems];
    whatNote = note;
    status = { ...status, hash };
    // Choosing a system is not only a write: the screens read the new system now, even when the adopt landed before
    // the session's watch was in place (a first visit's Sol door).
    ws.revision++;
  }
  let branchHash = $state("");
  let whatNote = $state<string | null>(null);
  let compareDialog: HTMLDialogElement | undefined = $state();
  // A1: agents, on the GM's own key. The panel reads only what is on the chart.
  let agentsDialog: HTMLDialogElement | undefined = $state();
  let agentsOpen = $state(false);
  // Describe on a card (V3 gap 23): the subject handed to Minerva, until the Agents panel closes.
  let describing = $state<string | null>(null);
  function describe(address: string) {
    describing = address;
    agentsOpen = true;
    agentsDialog?.showModal();
  }
  // "Ask Orac to create it" (editing screens, Alex 24 Nov): opens Orac with the request written in; nothing is drafted until the GM presses Draft.
  let asking = $state<string | null>(null);
  // An error put to Tars ("Ask Tars" beside an error message, FB3): opens Tars with the question written in.
  let tarsAsking = $state<string | null>(null);
  function askTars(question: string) {
    tarsAsking = question;
    agentsOpen = true;
    agentsDialog?.showModal();
  }
  function askOrac(request: string) {
    asking = request;
    agentsOpen = true;
    agentsDialog?.showModal();
  }
  let makeDialog: HTMLDialogElement | undefined = $state();
  let makeOpen = $state(false);
  let makeStart = $state<"import" | "generate">("import");
  function openMake(tab: "import" | "generate") {
    if (!makeDialog?.open && tab === "generate") makeFile = null;
    makeStart = tab;
    makeOpen = true;
    makeDialog?.showModal();
  }

  // The start sheet (top-level design 3.1, step 3): what the app opens on, unless this device asked to skip it or the
  // address ends in #chart. Features the sheet may name once they are built ("sol", "tours", "find", ...): none yet.
  // Features the start sheet's lines and verbs may name: the Solar System once its sheet is in the build.
  const STARTED: ReadonlySet<string> = new Set(["sol"]);
  // The Solar System door (U21 part 2): SSE4's own Sol from packs/base-sol, entered once as catalogued facts, in one
  // event, then opened like any system in the campaign. Later opens go straight to it.
  const SOL = `u:${base.universe.id}/sys:sol`;
  let solUnverified = $state<ReadonlySet<string> | null>(null);
  // The same sheet for views (reference worlds on the editing strips), read once and kept.
  let solForViews: Promise<SolSheet | null> | null = null;
  const solSheetForViews = () =>
    (solForViews ??= fetch(new URL(stackDoc.catalogues.sol, document.baseURI))
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => (p ? readSol(p) : null))
      .catch(() => null));
  // A campaign keeps the values Sol was entered with, so a newer catalogue (more moons, a mass measured again) does not
  // reach it by itself: the kernel counts what is new (a look at `enter_sheet`), and the GM is offered it.
  let solNews = $state<SheetEntered | null>(null);
  // A Sol from before 26 December 2026, entered value by value at numbered addresses: no newer catalogue can be laid over
  // it, and where facts were renamed since (7 December) its Earth has no seas. It is said, never mended (no V4 backward compatibility).
  let solOld = $state(false);
  let solNewsQuiet = $state(false);
  let solRead = false;
  async function readSolNews() {
    const s = session;
    if (!s || solRead) return;
    solRead = true;
    const [sheet, r] = await Promise.all([solSheetForViews(), s.enterSheet({ system: SOL, title: SOL_TITLE, pack: "sse.base-sol", id: "sol" })]);
    if (!r.ok) {
      solOld = r.code === "not_from_a_sheet";
      return;
    }
    solNews = r.entered;
    if (sheet) solUnverified = new Set(unverifiedRows(sheet).map((id) => r.entered.addresses[id]!));
    ws.revision++;
  }
  // A campaign that holds Sol, entered now or kept from before: read its marks and what is new, once.
  $effect(() => {
    if (adoptedSystems.some((x) => x.system === SOL)) void readSolNews();
  });
  async function bringSol() {
    if (!session) return;
    try {
      await enterSol(session, SOL);
      whatNote = "The Solar System now has the newest catalogue's values.";
      solNews = null;
      ws.revision++;
    } catch (e) {
      whatNote = `Could not bring the Solar System up to date: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  // A door entering a system holds the stage's heavy reads until it is in (ws.held).
  let entering = $state(false);
  async function openSol() {
    const s = session;
    if (!s) return;
    if (!adoptedSystems.some((x) => x.system === SOL)) {
      // Its own real-sky scene, opened fresh: it opens on today unless the campaign's clock has been set (a saved
      // campaign, or a date the GM chose), which is left as it is.
      const set = await s.campaignNow();
      const clockFree = set.ok && !set.set && ws.time!.now_s === ws.time!.epoch_s;
      whatNote = "Entering the Solar System from its catalogue…";
      entering = true;
      try {
        await enterSol(s, SOL);
        // The date is part of entering it: the device's present on the universe clock. The campaign opens there (its
        // calendar starts there too), and the kernel is told before the chart opens.
        const rs = clockFree ? await s.resolvedSystem(SOL) : null;
        const anchor = rs?.ok ? anchorOf(rs.result.facts) : null;
        if (anchor !== null) {
          const at_s = universeSecondOf(Date.now(), anchor);
          const r = await s.setCampaignNow(at_s);
          if (r.ok) ws.setClock?.(reopenAt(ws.time!, at_s));
        }
      } catch (e) {
        return void (whatNote = `Could not open the Solar System: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        entering = false;
      }
      adoptedSystems = [...adoptedSystems, { system: SOL, title: SOL_TITLE }];
      whatNote = "The Solar System, as measured.";
    }
    // The door opens on the chart, whatever screen was in front.
    railScale = "system";
    ws.screen = "system";
    showSystem(SOL);
  }
  // The double-star doors (BC1's starters, packs/base-starters): Alpha Centauri, Sirius, Procyon, 61 Cygni and Kepler-16 as measured, entered
  // once as catalogued facts by the same door as the Solar System (same sheet shape), then opened
  // like any system in the campaign. They open at the campaign's own date; only Sol sets the clock to today.
  const STARTER_TITLES = { alpha_centauri: "Alpha Centauri", sirius: "Sirius", procyon: "Procyon", "61_cygni": "61 Cygni", kepler_16: "Kepler-16", varrow: "Varrow" } as const;
  async function openStarter(id: keyof typeof STARTER_TITLES) {
    const title = STARTER_TITLES[id];
    // Varrow is made up (the jungle drop's own system), so its facts go in as somebody's word, not as measured.
    const madeUp = id === "varrow";
    await openSheet("sse.base-starters", id, title, madeUp ? "authored" : "catalogued", async () => {
      const doc = (await (await fetch(new URL(stackDoc.catalogues.starters, document.baseURI))).json()) as { provides?: { other?: Record<string, unknown> } };
      const sheet = readSol(doc, id);
      if (!sheet) throw new Error(`the ${title} sheet could not be read`);
      return sheet;
    }, madeUp ? `${title}, a made-up system.` : `${title}, as measured.`);
  }
  // The star systems the campaign's own packs carry (`systems`, by id): entered once as the pack's word, then opened
  // like any other. A pack's facts are what somebody wrote, so they enter as authored, each with its source.
  const ownSystems = $derived(makeOpen && session ? packSystems(stackParts().added) : []);
  // The ones not opened yet stand beside the campaign's own in every list of systems (Alex, 31 Dec 2026: "it's not offered
  // to me. When I click on System, it offers me Kestrel and Sol"). Read again whenever the stack changes.
  const packOffers = $derived.by(() => {
    void status.stack;
    return session ? packSystemsOffered(stackParts().added, base.universe.id, adoptedSystems.map((x) => x.system)) : [];
  });
  // What a pack just added brings, to go to from where it was added.
  const givenSystems = $derived.by(() => {
    void status.stack;
    if (!packNote || !session || given?.sniffed.kind !== "pack") return [];
    const ids = [...(needSheet?.docs ?? []), given.sniffed.doc as PackDoc].map((p) => p.id);
    return packSystems(stackParts().added).filter((x) => ids.includes(x.pack));
  });
  async function openPackSystem(id: string) {
    const p = session ? packSystems(stackParts().added).find((x) => x.id === id) : undefined;
    if (!p) return void (whatNote = `No pack in this campaign carries a system called ${id}.`);
    makeDialog?.close();
    await openSheet(p.pack, p.id, p.title, "authored", async () => p.sheet, `${p.title}, from ${p.pack}.`);
  }
  const starterAddress = (id: string) => packSystemAddress(base.universe.id, id);
  async function openSheet(pack: string, id: string, title: string, evidence: "catalogued" | "authored", read: () => Promise<SolSheet>, said: string) {
    const s = session;
    if (!s) return;
    const address = starterAddress(id);
    if (!adoptedSystems.some((x) => x.system === address)) {
      whatNote = `Entering ${title} from its catalogue…`;
      entering = true;
      try {
        const sheet = await read();
        const r = await s.enterSheet({ system: address, title, pack, id, sheet, evidence, apply: true });
        if (!r.ok) throw new Error(r.message);
      } catch (e) {
        return void (whatNote = `Could not open ${title}: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        entering = false;
      }
      adoptedSystems = [...adoptedSystems, { system: address, title }];
      whatNote = said;
    }
    railScale = "system";
    ws.screen = "system";
    showSystem(address);
  }
  // The spaceflight front door (SH8 part 1, spaceflight history design section 7): an address with ?spaceflight=<a
  // "Sol today" folder> opens the Solar System and lands in Roll call, with no start sheet. A linked place (#...) wins.
  const spaceflightDoor = packFolder() !== null && typeof location !== "undefined" && !parsePlaceHash(location.hash);
  // A walk asked for by address (?walk=<id>, GW1): it opens where the walk begins, with no start sheet.
  const walkAsked = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("walk");
  // A physics block asked for by address (?block=<id>, from the acknowledgements page): its flow opens at it.
  const blockAsked = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("block");
  let startOpen = $state(!spaceflightDoor && !walkAsked && !blockAsked && typeof location !== "undefined" && !parsePlaceHash(location.hash) && !/[#&]postcard=/.test(location.hash) && loadPref("start") !== "skip");
  $effect(() => {
    ws.held = startOpen || entering;
  });
  let spaceflightOpened = false;
  $effect(() => {
    if (!spaceflightDoor || spaceflightOpened || !session) return;
    spaceflightOpened = true;
    void openSol().then(() => {
      if (viewing?.system === SOL) ws.screen = "rollcall";
    });
  });
  const keptSave = readStored(`u:${base.universe.id}`).save;
  // Carry on goes back to where the last visit was (the newest remembered place), and says where: before, it opened the
  // base system whatever the campaign was last looking at, so a GM working in the Solar System came back to Kestrel.
  const carryTo = untrack(() => recent[0] ?? null);
  const carryWhere = carryTo ? (carryTo.label ?? (carryTo.system === SOL ? SOL_TITLE : carryTo.system ? null : base.title)) : null;
  const carryOn = keptSave ? { title: carryWhere ?? keptSave.title, when: new Date(keptSave.saved_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) } : null;
  // A place asked for before the campaign has opened (Carry on pressed early): gone to once it has.
  let pendingPlace = $state<Place | null>(null);
  $effect(() => {
    const p = pendingPlace;
    if (!p || !session) return;
    untrack(() => {
      pendingPlace = null;
      void drive("place", { place: p });
    });
  });
  /** A world for the world instruments when none is selected: the selected body's world, else the first planet. */
  function someWorld(): string | undefined {
    const sel = scene.subjects.find((x) => x.address === ws.selection);
    if (sel && sel.kind !== "star") return sel.address;
    return systemOrder(scene).find((x) => x.kind === "planet")?.address;
  }
  /** What a start-sheet action opens must be on the desk it lands on (TM9c): a screen's rail entries, a control's part. */
  function startShows(a: StartAction, d: Desk): boolean {
    if ("screen" in a) return screenOnDesk(SCREENS[a.screen] ?? {}, d);
    if ("world" in a) return screenOnDesk(SCREENS[a.world] ?? {}, d);
    if ("control" in a) return partShows(a.control, d);
    return true;
  }
  function fromStart(a: StartAction) {
    startOpen = false;
    // A guided walk (GW3): it opens where it begins, then plays.
    if ("walk" in a) {
      return void drive("walk", { id: a.walk });
    }
    // "Carry on" keeps the desk last used; a verb lands on a desk that has what it opens (Explore first).
    void drive("desk", { desk: deskFor(desk, (d) => startShows(a, d)) });
    // Every option opens in the Solar System unless a campaign is open (Alex, 29 Nov): with no kept campaign, a verb
    // that opens a place's screen enters the Solar System first. With one, it opens in the system the last visit was
    // in (Carry on's place), so a person who was in the Solar System is not sent back to the base system (GW6).
    const placed = "screen" in a || "world" in a || "desk" in a || "control" in a;
    const back = carryOn && carryTo ? carryTo.system : null;
    const first = !placed
      ? Promise.resolve()
      : !carryOn
        ? built("sol") && viewing?.system !== SOL
          ? openSol()
          : Promise.resolve()
        : back !== null && back !== (viewing?.system ?? "")
          ? back === SOL && built("sol")
            ? openSol()
            : adoptedSystems.some((x) => x.system === back)
              ? (showSystem(back), tick())
              : Promise.resolve()
          : Promise.resolve();
    // After the desk's parts are drawn, so a control such as Light is there to press, the line's own steps, each a command of the one table through the one door (DR3a). "Carry on" waits for
    // the campaign to be open (pendingPlace), so it is gone to from there.
    // The steps start in the same tick, one after the other, as the presses they replace did.
    void first.then(tick).then(() => {
      if ("door" in a && a.door === "carry") return void (carryOn && carryTo && (pendingPlace = carryTo));
      for (const st of startSteps(a, { onWorkshop: (sc) => scalesOf(SCREENS[sc] ?? {}).includes("workshop"), world: "world" in a ? someWorld() : undefined })) void drive(st.command, st.args);
    });
  }
  // Guided walks (GW1, top-level design 3.2 and 10): a walk begins where it says (a start sheet action), then plays
  // its steps on the real app. Finishing or leaving it marks it walked on this device.
  let walking = $state<GuideDoc | null>(null);
  const WALKS_SHOWN: ReadonlySet<string> = new Set(WALKS.filter((w) => guideShown(w, STARTED)).map((w) => w.id));
  const built = (f: string) => STARTED.has(f);
  // Packs that introduce themselves (Alex, 15 Dec 2026): every added pack whose `provides.other.introduction` is well
  // formed is offered at the top of the start sheet, with its own walk. Read again whenever the stack changes.
  const APP_WALKS: ReadonlySet<string> = new Set(WALKS.map((w) => w.id));
  const intros = $derived.by(() => {
    void status.stack;
    const s = session;
    return s ? packIntros(s.stack().base, STARTED, APP_WALKS) : [];
  });
  // What a pack's page may open (track PP): every screen the app has. A page acts through the front page's own door.
  const PAGE_SCREENS: ReadonlySet<string> = new Set(Object.keys(SCREENS));
  const findWalk = (id: string): GuideDoc | null => walkById(id) ?? intros.find((p) => p.walk?.id === id)?.walk ?? null;
  const walkSeen = $derived<GuideSeen>({ screen: ws.screen, desk, scale: railScale, selected: ws.selection ?? null, branch: !!ws.branch, time: `${ws.time?.now_s ?? 0}:${ws.time?.view_s ?? 0}` });
  function startWalk(g: GuideDoc) {
    if (!guideShown(g, STARTED)) return;
    walking = null;
    if (g.opens) fromStart(g.opens);
    else startOpen = false;
    // A walk that opens the Solar System, or a starter, begins once it is on the chart, so its first step is not undone by the door.
    if (g.opens && "door" in g.opens && (g.opens.door === "sol" || g.opens.starter)) walkWaiting = g;
    else void tick().then(() => (walking = g));
  }
  let walkWaiting = $state<GuideDoc | null>(null);
  $effect(() => {
    const g = walkWaiting;
    const at = g?.opens && "door" in g.opens && g.opens.starter ? starterAddress(g.opens.starter) : SOL;
    if (g && viewing?.system === at && !entering && railScale === "system") untrack(() => ((walkWaiting = null), (walking = g)));
  });
  function endWalk() {
    if (walking) savePref(WALKED_PREF, withWalked(loadPref(WALKED_PREF), walking.id));
    walking = null;
  }
  let walkOpened = false;
  $effect(() => {
    if (!walkAsked || walkOpened || !session) return;
    walkOpened = true;
    const g = findWalk(walkAsked);
    if (g) untrack(() => void drive("walk", { id: g.id }));
    else whatNote = `There is no walk called "${walkAsked}".`;
  });
  let blockOpened = false;
  $effect(() => {
    if (!blockAsked || blockOpened || !session) return;
    blockOpened = true;
    const s = session;
    untrack(() => {
      for (const flow of s.flows()) {
        const node = s.flowDoc(flow)?.doc.nodes.find((n) => n.atom === blockAsked);
        if (node) return ws.openFlow(flow, { node: node.id, block: blockAsked });
      }
      whatNote = `No flow here uses the block ${blockAsked}.`;
    });
  });
  const agentContext = $derived.by(() => {
    const sub = scene.subjects.find((x) => x.address === ws.selection);
    const head = `${scene.title}: ${scene.subtitle}.`;
    return sub ? `${head}\nSelected: ${sub.label}${sub.subtitle ? ` (${sub.subtitle})` : ""}.\n${sub.facts.map((f) => `${f.label}: ${f.display} (${f.source})`).join("\n")}` : head;
  });
  // The kernel's atoms (parameter ranges and units) for Orac's catalogue, read once a session is open.
  let atoms = $state.raw<readonly AtomInfo[]>([]);
  $effect(() => {
    const s = session;
    if (s && oracMay(s.seat)) loadAtoms(s).then((a) => (atoms = a));
  });
  // What starts each chain (CT1), for the same catalogue: read again when the physics changes.
  let chainStarts = $state.raw<Awaited<ReturnType<typeof loadStarts>>>(null);
  const stackHash = $derived(status.stack);
  $effect(() => {
    void stackHash;
    const s = session;
    if (s && oracMay(s.seat)) loadStarts(s).then((r) => (chainStarts = r));
  });
  /** An accepted Orac screen goes to the players page on this device, as the composer's Show to players does. */
  function openOracScreen(d: ScreenDoc) {
    try {
      if (keepComposed(d)) throw new Error("not kept");
      const page = "players.html?screen=composed";
      window.open(new URL(page, document.baseURI).href, "_blank", "noopener");
    } catch {
      /* A browser that keeps nothing: the composer's download is the way. */
    }
  }
  /** The Ship builder, on one of the campaign's own designs (OS1: what Orac's Accept opens). */
  function openInYard(design: string) {
    ws.yardAsk = { design, n: (ws.yardAsk?.n ?? 0) + 1 };
    void drive("screen", { screen: "ship-builder" });
  }
  // A2: Orac's targets go through the GM's own paths (the kernel's checks, the Physics screen's queue, the lens list).
  const oracHost = $derived.by((): OracHost | undefined => {
    const s = session;
    if (!s || !oracMay(s.seat)) return undefined;
    const places = () => scene.subjects.map((x) => ({ address: x.address, name: x.label }));
    const atlasHost = sessionAtlasHost(s, ws, { looks: () => ATLAS_LOOKS.map((t) => t.id), vocabs: { plain: plainVocab as unknown as Vocab, guide: guideVocab as unknown as Vocab }, system: () => scene.system ?? null, parts: () => partsOf([...PLAYER_STACK, { id: "sse.view.atlas", switchable: ATLAS_CONTROLS }]) });
    const fields = () => Object.fromEntries(Object.entries(lensFields).filter(([k]) => k !== "*").map(([k, v]) => [k, v.map((f) => f.id)]));
    return {
      targets: () => [
        settingTarget(s, ws),
        jobTarget(s, ws),
        physicsTarget(s, ws),
        chainTarget(s, ws),
        startsTarget(s, ws),
        lensTarget({ taken: () => lenses.map((l) => l.id), fields, save: saveLens }),
        blendTarget({ taken: () => readBlends(readMade("blends")).map((l) => l.id), save: (l) => void writeMade("blends", [...readMade("blends").filter((d) => (d as unknown as { id: string }).id !== l.id), savedBlend(l)]) }),
        styleTarget({ registry: styleHost.registry, views: styleHost.views, tier: styleHost.tier, keep: styleHost.keep }),
        screenTarget({ views: () => PLAYER_STACK, taken: () => [], dataViews: () => observeOf(s.stack().base)?.setup.views.map((v) => v.id), styles: () => ({ registry: styleHost.registry(), tier: styleHost.tier() }), themes: () => ALL_THEMES.map((t) => t.id), symbologies: () => symbols.registry().map((d) => d.id), open: openOracScreen }),
        symbologyTarget({ registry: symbols.registry, keep: symbols.keep }),
        dataViewTarget({ setup: () => observeOf(s.stack().base)?.setup ?? null, apply: async (x) => {
          const r = await applySetup(s, ws, x);
          return r.status === "applied" ? null : r.status === "refused" ? r.reason : `not applied (${r.status})`;
        } }),
        programTarget(s, ws),
        sifterTarget(s, ws, storyScope),
        boxTarget(s, ws),
        tableTarget(s, ws),
        substanceTarget(s, ws),
        triggerTarget(s, ws),
        templateTarget(s, ws),
        revealTarget(s, ws, places),
        editionTarget(atlasHost),
        noteSetTarget(atlasHost),
        kitTarget(atlasHost),
        shipTarget(s, ws, { chart: () => scene, opened: openInYard }),
        // Orac's new-block issue goes out through the same Suggest an idea sheet as anyone's (FB3, Alex 16 Dec 2026).
        atomIssueTarget((d) => ((ideaDraft = { ...d, n: ideaDraft ? ideaDraft.n + 1 : 1 }), agentsDialog?.close(), openHelp("idea"))),
      ],
      live: () => lookups(figureLookup(s), shipLookup(s)),
      catalogue: () => [...figureEntries(s), ...shipEntries(s), ...flowEntries(s, atoms), ...atomEntries(atoms), ...startEntries(chainStarts), ...lensEntries(lenses, fields()), ...lookEntries({ views: [...REGISTRY, ...PLAYER_STACK] as never, styles: styleHost.registry(), symbologies: symbols.registry() }), ...dataViewEntries(observeOf(s.stack().base)?.setup ?? null), ...ruleEntries(s), ...sifterEntries(s, STORY_STARTERS), ...blockEntries(s), ...sheetEntries(s), ...triggerEntries(s), ...placeEntries(places()), ...atlasEntries(atlasHost), ...handbookEntries()],
      here: () => [agentContext, ws.bench ? `Flow on the bench: ${ws.bench.flow}${ws.bench.node ? `, node ${ws.bench.node}` : ""}` : "", `Lens in use: ${lens.label}`].filter(Boolean).join("\n"),
    };
  });
  // A4: Tars reads SSE's help passages and the kernel's "why?" for the selected body's derived values.
  const tarsHost = $derived.by((): TarsHost => {
    const s = session;
    const sub = scene.subjects.find((x) => x.address === ws.selection);
    return {
      here: () => agentContext,
      why: async () => {
        if (!s || !sub) return [];
        const derived = sub.facts.filter((f) => f.why).slice(0, 8);
        const out = await Promise.all(
          derived.map(async (f) => {
            const r = await s.explain(f.why!, f.why!.kind);
            if (!r.ok) return null;
            const x = r.explanation;
            const refs = x.references.map(showReference);
            return whyPassage({ subject: sub.label, field: f.field, label: f.label, display: f.display, curious: x.lenses.curious, science: x.lenses.science, validity: x.validity, references: refs });
          }),
        );
        return out.filter((p) => p !== null);
      },
    };
  });
  // Stories, and the agents that tell them, read the system in view, not the shipped sample's.
  const storyScope = $derived(scene.system || factsAuthored.scope);
  const STORY_STARTERS = storyStarters.sifters as unknown as SifterDoc[];
  // A3: Minerva reads one audience's scene (K9) and nothing else; the GM's scene is used only to check her text.
  const minervaHost = $derived.by((): MinervaHost | undefined => {
    const s = session;
    if (!s || !oracMay(s.seat)) return undefined;
    const scope = storyScope;
    return {
      audiences: () => (share?.state.plan.audiences ?? [{ id: "everyone", label: "Everyone" }]).map((a) => ({ id: a.id, label: a.label })),
      scene: async (audience) => {
        const r = await s.scene(scope, audience ? { audience } : {});
        return r.ok ? r.scene : null;
      },
      vocab: plainVocab as unknown as Vocab,
      title: `${scene.title}: ${scene.subtitle}`,
      // The stack's sifters and the story finder's starters, over what that audience is shown.
      sift: async (audience) => {
        const r = await s.sift({ scope, audience, sifters: STORY_STARTERS });
        return r.ok ? r.result : null;
      },
      // A kept description is a narrative note in the record, for the audience it was written for (the GM sees every note).
      // A Guide's note (AT11) is the GM's own until revealed: written from the audience's facts, kept GM only, tagged for the Atlas's margin.
      keep: async (address, text, audience, as = "description") => {
        if (!s.addNote) return "This session cannot write the record.";
        const r = await s.addNote({ address, text, audience: as === "guide-note" ? "gm" : audience === "everyone" ? "everyone" : [audience], tags: [as], narrative: true, at_s: yearsToSeconds(ws.now_yr) });
        return r.ok ? null : r.message;
      },
    };
  });
  const differences = $derived(ws.branch ? compareScenes(mainScene, scene, ws.branch.applied) : []);
  async function whatIf(action: "open" | "keep" | "drop") {
    if (!session) return;
    whatNote = null;
    if (action === "open") whatNote = await openWhatIf(session, ws, `What if, from ${ageWords(ws.now_yr, starsOf(scene))}`);
    else if (action === "drop") await dropWhatIf(session, ws);
    else {
      const n = ws.branch?.edits.length ?? 0;
      const bad = await keepWhatIf(session, ws);
      whatNote = bad ?? `Kept: ${n} ${n === 1 ? "change is" : "changes are"} now on the chart's history.`;
    }
    compareDialog?.close();
  }

  const handles: ViewHandle[] = [];
  $effect(() => {
    const s = shown;
    for (const h of handles) h.update(s);
  });

  // Things made by hand (track MK): one desk for every kind in the table.
  const making = new MakingDesk(() => session, ws, MAKE_KINDS);

  let undoNote = $state<string | null>(null);
  async function undo(back: boolean) {
    if (!session) return;
    const r = await (back ? undoEdit(session, ws) : redoEdit(session, ws));
    undoNote = r === null ? (back ? "Nothing to undo." : "Nothing to redo.") : r.status === "applied" ? null : `Could not change it back${r.status === "refused" ? `: ${r.reason}` : r.status === "error" ? `: ${r.message}` : ""}.`;
  }

  // Copy and paste (top-level design 8.2). Copy takes the selected body and everything under it as a clip on the
  // clipboard; Paste reads one on the Edit desk, shows where it would land, and places it as one change (the kernel's
  // batch edit), so one Undo takes the whole paste back. Cut is Copy, then the body is withdrawn, as one change too.
  let clipNote = $state<string | null>(null);
  // As a way down starts to fly, the last thing done (a base put there) goes from over its figures. Once, at the start:
  // what is said during the flight (a postcard kept) still shows.
  const flying = $derived(!!ws.frame?.flying);
  $effect(() => {
    if (flying) clipNote = null;
  });
  let clipDialog: HTMLDialogElement | undefined = $state();
  let pasted = $state<{ clip: Clip; words: string; host: string; hostKind: string; hostLabel: string; a_au?: number; missing: { id: string; version: string; have?: string }[]; placed: { address: string; label: string; kind: string }[] } | null>(null);
  const clipArmed = $derived(desk === "build" && railScale !== "workshop" && hasTool(ws.lens, "clip"));
  const stackPacks = () => (session?.stack().base ?? []).map((p) => ({ id: p.id, version: p.version }));
  function copyText(): { text: string; words: string; left: string[] } | null {
    const a = ws.selection;
    if (!a) return null;
    const c = copyClip(scene, a, { packs: stackPacks() });
    return c ? { text: c.text, words: c.words, left: c.left } : null;
  }
  function copiedNote(c: { words: string; left: string[] }) {
    clipNote = `Copied ${c.words}. Paste it on the Edit desk of any campaign${c.left.length ? `; ${c.left.slice(0, 3).join(", ").toLowerCase()}${c.left.length > 3 ? " and more" : ""} will be worked out again where it lands` : ""}.`;
  }
  async function copyBody() {
    const c = copyText();
    if (!c) return void (clipNote = "Select a body to copy.");
    try {
      await navigator.clipboard.writeText(c.text);
      copiedNote(c);
    } catch {
      // No clipboard permission (an insecure page, or a refused prompt): the copy event carries it instead.
      copyFallback = c;
      if (!document.execCommand("copy")) clipNote = "The browser would not let the chart room use the clipboard. Select the body and press Ctrl+C.";
    }
  }
  let copyFallback: { text: string; words: string; left: string[] } | null = null;
  function oncopy(e: ClipboardEvent) {
    const t = e.target as HTMLElement;
    if (!copyFallback && (!clipArmed || t.closest?.("input, textarea, select, dialog") || (window.getSelection()?.toString() ?? ""))) return;
    const c = copyFallback ?? copyText();
    copyFallback = null;
    if (!c || !e.clipboardData) return;
    e.clipboardData.setData("text/plain", c.text);
    e.preventDefault();
    copiedNote(c);
  }
  function oncut(e: ClipboardEvent) {
    const t = e.target as HTMLElement;
    if (!clipArmed || !cuttable || t.closest?.("input, textarea, select, dialog") || (window.getSelection()?.toString() ?? "")) return;
    const c = copyText();
    if (!c || !e.clipboardData) return;
    e.clipboardData.setData("text/plain", c.text);
    e.preventDefault();
    const a = ws.selection!;
    void withdrawBodies(session!, ws, { roots: [a], words: c.words }).then((r) => {
      if (r.status !== "applied") return void (clipNote = `Could not cut it: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "sent to the game master"}.`);
      ws.select(null);
      clipNote = `Cut ${c.words}. Paste it anywhere on the Edit desk; Undo puts it back.`;
    });
  }
  function onpaste(e: ClipboardEvent) {
    const t = e.target as HTMLElement;
    if (t.closest?.("input, textarea, select, dialog")) return;
    const text = e.clipboardData?.getData("text/plain") ?? "";
    if (looksLikePostcard(text)) {
      e.preventDefault();
      return void openPostcard(text);
    }
    const r = readClip(text);
    if (!r.ok && !r.v3 && desk !== "build") return;
    e.preventDefault();
    pasteText(text);
  }
  async function pasteFromMenu() {
    moreOpen = false;
    try {
      pasteText(await navigator.clipboard.readText());
    } catch {
      clipNote = "The browser would not let the chart room read the clipboard. Press Ctrl+V on the chart instead.";
    }
  }
  function pasteText(text: string) {
    const r = readClip(text);
    if (desk === "explore") return void (clipNote = "Paste works on the Edit desk. Press E to switch to Edit.");
    if (desk === "run") return void (clipNote = "On the Play desk only ships and stations from stock can be pasted. Press E to paste on the Edit desk.");
    if (!r.ok) return void (clipNote = r.why);
    const sel = scene.subjects.find((x) => x.address === ws.selection);
    const primary = primaryOf(scene);
    // What it orbits: a moon goes round the selected planet (or the planet of a selected moon); anything else goes
    // round the selected star, else the system's primary. The clip's own distance is kept.
    const rootKind = r.clip.nodes[0]!.kind;
    const planetOf = (x: typeof sel) => (x?.kind === "planet" ? x : x?.kind === "moon" ? scene.subjects.find((y) => y.address === x.parent) : undefined);
    const host = rootKind === "moon" ? (planetOf(sel) ?? primary) : sel?.kind === "star" ? sel : primary;
    if (!host) return void (clipNote = "There is no star here to paste around.");
    const a = r.clip.events.find((x) => x.node === r.clip.root && x.field === "orbit.semi_major_axis")?.value;
    const p = placeClip(r.clip, { system: scene.system, host: host.address, hostKind: host.kind, taken: scene.subjects.map((x) => x.address) });
    pasted = { clip: r.clip, words: clipWords(r.clip), host: host.address, hostKind: host.kind, hostLabel: host.label, ...(typeof a === "number" ? { a_au: a / AU_M } : {}), missing: missingPacks(r.clip, stackPacks()), placed: p.placed };
    clipNote = null;
    clipDialog?.showModal();
  }

  // An address once used keeps its history, withdrawn or not, so a paste never takes one with any.
  async function placement(clip: Clip, host: { address: string; kind: string }) {
    const taken = scene.subjects.map((x) => x.address);
    for (let i = 0; i < 64; i++) {
      const p = placeClip(clip, { system: scene.system, host: host.address, hostKind: host.kind, taken });
      const root = p.placed[0]!.address;
      if (!session || !(await session.history(root)).length) return p;
      taken.push(root);
    }
    return null;
  }
  let placing = $state(false);
  // Add here (V3 gap 2): one world or moon by hand, round the selected star or planet (else the primary).
  let addDialog: HTMLDialogElement | undefined = $state();
  // The time ruler's height, for what docks above it on a phone (the handles' open strip, ED7).
  let rulerH = $state(0);
  // On a phone the ruler is stuck to the foot of the screen: whatever is scrolled to (a walk's target, a pressed body)
  // stops above it, not under it (html's scroll-padding-bottom in the phone styles reads this).
  $effect(() => {
    document.documentElement.style.setProperty("--sse-ruler-h", `${rulerH}px`);
  });
  let addFor = $state<{
    address: string;
    label: string;
    kind: string;
    mass_sun: number | null;
    /** A planet's own figures and where it goes round its star, for the moon recipes. */
    planet?: { mass_earth: number; radius_earth: number; a_au: number | null; star_mass_sun: number | null };
  } | null>(null);
  const addOrbits = $derived(addFor ? scene.subjects.filter((x) => (addFor!.kind === "star" ? x.kind === "planet" : x.parent === addFor!.address) && x.orbit).map((x) => x.orbit!.a_au) : []);
  function openAdd() {
    const sel = scene.subjects.find((x) => x.address === ws.selection);
    const h = sel && (sel.kind === "star" || sel.kind === "planet") ? sel : primaryOf(scene);
    if (!h) return void (clipNote = "There is no star here to add round.");
    const m = h.facts.find((f) => f.field === "mass_sun")?.value;
    const fact = (x: typeof h, field: string) => {
      const v = x.facts.find((f) => f.field === field)?.value;
      return typeof v === "number" ? v : null;
    };
    const star = scene.subjects.find((x) => x.address === h.parent && x.kind === "star") ?? primaryOf(scene);
    const [me, re] = [fact(h, "mass_earth"), fact(h, "radius_earth")];
    addFor = {
      address: h.address,
      label: h.label,
      kind: h.kind,
      mass_sun: typeof m === "number" ? m : null,
      planet: h.kind === "planet" && me !== null && re !== null ? { mass_earth: me, radius_earth: re, a_au: h.orbit?.a_au ?? null, star_mass_sun: star ? fact(star, "mass_sun") : null } : undefined,
    };
    // ED4: round a star on the flat chart, the ghost comes first (editing design section 5): it follows the pointer
    // with the distance, and a press opens Add here at that orbit. Round a planet, or in 3D, Add here opens at once.
    const flat = ws.screen === "system" && (ws.view?.style ?? "chart") === "chart";
    if (h.kind === "star" && flat && h === primaryOf(scene)) ws.adding = { host: h.address, label: h.label, a_au: null };
    else showAdd();
  }
  function showAdd() {
    addShown = true;
    addDialog?.showModal();
  }
  let addShown = $state(false);
  // The ghost was dropped: Add here opens with that orbit.
  $effect(() => {
    const a = ws.adding;
    if (a && a.a_au !== null && a.what !== "construct") untrack(() => addFor && !addShown && showAdd());
  });
  // Add by hand (parity P5a): a stock ship, station or site. Round the star on the flat chart the ghost comes first and
  // says how far out, or rests on a world to go above it; at a world chosen from its menu, the picker opens at once.
  let constructDialog: HTMLDialogElement | undefined = $state();
  let constructAt = $state<ConstructPlace | null>(null);
  function constructPlaceAt(world: SceneSubject | null, a_au = 1, angle_deg = 0): ConstructPlace {
    return world && world.kind !== "star" ? { around: "world", world: world.address, label: world.label, radius_m: worldRadiusM(world), height_km: firstHeightKm(worldRadiusM(world)), angle_deg } : { around: "star", system: scene.system, a_au, angle_deg };
  }
  function showConstruct(p: ConstructPlace) {
    constructAt = p;
    constructDialog?.showModal();
  }
  function openAddConstruct(at?: string, ground?: { lat_deg: number; lon_deg: number }) {
    const star = primaryOf(scene);
    if (!star) return void (clipNote = "There is no star here to put a ship or station round.");
    // Where it goes is the command's to say (round the world selected, else the star): `at` is that world, or none.
    const sel = at ? scene.subjects.find((x) => x.address === at) : undefined;
    if (sel && sel.kind !== "star" && sel.kind !== "belt" && sel.kind !== "zone") {
      const p = constructPlaceAt(sel);
      return showConstruct(ground && p.around === "world" ? { ...p, ground } : p);
    }
    const flat = ws.screen === "system" && (ws.view?.style ?? "chart") === "chart";
    if (flat) ws.adding = { host: star.address, label: star.label, a_au: null, what: "construct" };
    else showConstruct(constructPlaceAt(null, freeOrbit(addOrbitsRoundStar)));
  }
  const addOrbitsRoundStar = $derived(scene.subjects.filter((x) => x.kind === "planet" && x.orbit).map((x) => x.orbit!.a_au));
  $effect(() => {
    const a = ws.adding;
    if (!a || a.what !== "construct" || a.a_au === null) return;
    untrack(() => {
      if (constructAt) return;
      const w = a.world ? (scene.subjects.find((x) => x.address === a.world) ?? null) : null;
      showConstruct(constructPlaceAt(w, a.a_au!, a.angle_deg ?? 0));
    });
  });
  function constructAdded(address: string, words: string, secret = false) {
    constructDialog?.close();
    const note = `Put ${words}.${secret ? " Only you know of it." : ""} Ships and stations lists it; fly it from Voyage.`;
    clipNote = note;
    // Read, then gone: it lies on the picture of what was just put there.
    setTimeout(() => clipNote === note && (clipNote = null), 15_000);
    // Put down from the ground, it stands there in front of them: the ground stays open.
    if (ws.screen !== "surface") ws.select(address);
  }
  async function addClip(clip: Clip, words: string): Promise<string | null> {
    if (!session || !addFor) return "The chart is not ready.";
    const p = await placement(clip, { address: addFor.address, kind: addFor.kind });
    if (!p) return "Could not find a free place for it.";
    const roots = p.placed.filter((x) => x.parent === addFor!.address).map((x) => x.address);
    const r = await placePasted(session, ws, { edits: p.edits, roots, words });
    if (r.status !== "applied") return `Could not add it: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "sent to the game master"}.`;
    addDialog?.close();
    clipNote = `Added ${words}, orbiting ${addFor.label}. Undo takes it back.`;
    ws.select(roots[0]!);
    return null;
  }
  async function placePaste() {
    const p0 = pasted;
    if (!session || !p0 || placing) return;
    placing = true;
    try {
      const p = await placement(p0.clip, { address: p0.host, kind: p0.hostKind });
      if (!p) return void (clipNote = "Could not find a free place for it.");
      const roots = p.placed.filter((x) => x.parent === p0.host).map((x) => x.address);
      const r = await placePasted(session, ws, { edits: p.edits, roots, words: p0.words });
      clipDialog?.close();
      if (r.status !== "applied") return void (clipNote = `Could not paste it: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "sent to the game master"}.`);
      clipNote = `Pasted ${p0.words}, orbiting ${p0.hostLabel}. Undo takes it back.`;
      ws.select(roots[0]!);
    } finally {
      placing = false;
    }
  }
  // Bodies in the universe rather than the fixture (pasted ones) can be cut; the sample's own are drawn from its file.
  const baseAddrs = new Set(base.subjects.map((x) => x.address));
  const cuttable = $derived(!viewing && !!ws.selection && !baseAddrs.has(ws.selection) && scene.subjects.some((x) => x.address === ws.selection));
  async function cutBody() {
    if (!session || !cuttable) return void (clipNote = "Only a pasted body can be cut for now; the sample's own bodies come from its file.");
    const a = ws.selection!;
    const c = copyText();
    if (!c) return;
    try {
      await navigator.clipboard.writeText(c.text);
    } catch {
      return void (clipNote = "The browser would not let the chart room use the clipboard, so nothing was cut.");
    }
    const r = await withdrawBodies(session, ws, { roots: [a], words: c.words });
    if (r.status !== "applied") return void (clipNote = `Could not cut it: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "sent to the game master"}.`);
    ws.select(null);
    clipNote = `Cut ${c.words}. Paste it anywhere on the Edit desk; Undo puts it back.`;
  }

  // The menu on any object (V3 gap 38): right-click, or press and hold, on anything carrying `data-address`. Its items
  // are the one action list (ui-contract actions.ts) for the desk in front; each runs the same function as the tool,
  // the key or the More entry that does it, on the object the menu was opened on.
  let objMenu = $state<{ target: ActionTarget; at: { x: number; y: number }; from: Element | null; kicker: string } | null>(null);
  $effect(() =>
    watchObjectMenu(window, (ask, from) => {
      const sub = scene.subjects.find((x) => x.address === ask.address);
      if (!sub || railScale === "workshop") return;
      const host = sub.parent ? scene.subjects.find((x) => x.address === sub.parent) : sub.orbit ? primaryOf(scene) : undefined;
      ws.select(sub.address);
      objMenu = { target: { address: sub.address, kind: sub.kind, label: sub.label }, at: { x: ask.x, y: ask.y }, from, kicker: `${sub.kind.replace(/_/g, " ")}${host ? ` · orbits ${host.label}` : ""}` };
    }),
  );
  // An action whose screen is not in this build is left out (the Atlas arrives with its own screen).
  const menuActions = OBJECT_ACTIONS.filter((a) => a.id !== "atlas" || "atlas" in SCREENS);
  const objMenuItems = $derived(
    objMenu ? menuFor(objMenu.target, { desk, sharing: !!share?.state.link, canDescribe: !!minervaHost, canCut: !viewing && !baseAddrs.has(objMenu.target.address), branch: !!ws.branch }, menuActions) : null,
  );
  // More's edit group says what the object menu says: the same words and keys, from the one list.
  const moreWords = (id: string) => actionById(id)!.label({ address: ws.selection ?? "", kind: "", label: selName ?? "" });
  const moreKey = (id: string) => keyWords(actionById(id)!.key!);
  /** FC4: a camera action from the object menu, in the system's 3D view: a flat chart turns to 3D first (suggest, never
   * refuse), and the ask waits for the view to be there to take it. */
  // Find (FA1): everything in the campaign, read afresh each time the list opens (two light asks), the last one shown meanwhile.
  let found = $state.raw<FoundSystem[] | null>(null);
  let finding = $state(false);
  let findFrom: HTMLElement | null = null;
  /** Where every craft of the campaign is now: any system with orbits can say, and one a GM drew by hand may have none. */
  async function craftNow(s: ViewSession, systems: string[]): Promise<{ ships: ShipsAt; ships_of: string } | null> {
    const at_s = sincePresent(shownSecond ?? ws.time!.now_s);
    for (const system of new Set(systems)) {
      const r = await s.shipsAt?.({ at_s, system });
      if (r?.ok) return { ships: r.ships, ships_of: system };
    }
    return null;
  }
  $effect(() => {
    if (finding) untrack(() => void readFound());
  });
  async function readFound(): Promise<FoundSystem[] | null> {
    const s = session;
    if (!s) return null;
    const at = scene.system;
    const [all, ships] = await Promise.all([s.scene(rootOf(base.system)), craftNow(s, [at, ...adoptedSystems.map((x) => x.system)])]);
    if (!all.ok || s !== session) return found;
    const added = stackParts().added;
    const packs = packSystems(added).filter((p) => packOffers.some((o) => o.id === p.id));
    const list = findIndex({
      scene: all.scene,
      systems: [{ system: base.system, title: ownTitle }, ...adoptedSystems],
      drawn: { [base.system]: base.subjects, [at]: scene.subjects },
      ...(ships ?? {}),
    });
    return (found = [...list, ...packs.map((p) => packWorlds(p, aboutOf(added.find((d) => d.id === p.pack)!).title ?? p.pack))]);
  }
  /** Wait for the chart to stand on a system with its craft read; false when the GM has gone somewhere else meanwhile. */
  async function standsOn(system: string): Promise<boolean> {
    for (let i = 0; i < 300; i++) {
      if (scene.system === system && shipsFeed.now) return true;
      if ((viewing?.system ?? base.system) !== system) return false;
      await new Promise((r) => setTimeout(r, 100));
    }
    return scene.system === system;
  }
  /** Go straight to anything in the campaign (FA1), wherever it is: `goPlace` for a world, the camera for what flies, the ground beside what stands on it. */
  async function goToThing(id: string): Promise<string | void> {
    const list = found ?? (await readFound());
    const it = (list ?? []).flatMap((f) => f.items).find((i) => i.id === id) ?? (await readFound())?.flatMap((f) => f.items).find((i) => i.id === id);
    if (!it) return "There is nothing by that address in this campaign";
    const s = session!;
    const place = (system: string) => (system === base.system ? "" : system);
    if (it.at === "pack") {
      const [sys, row] = it.id.split("|") as [string, string];
      const p = packSystems(stackParts().added).find((x) => x.id === sys);
      if (!p) return `No pack in this campaign carries a system called ${sys}`;
      const address = packSystemAddress(base.universe.id, sys);
      await openPackSystem(sys);
      if (!adoptedSystems.some((x) => x.system === address)) return whatNote ?? `Could not open ${p.title}`;
      const r = await s.enterSheet({ system: address, title: p.title, pack: p.pack, id: p.id, sheet: p.sheet, evidence: "authored", apply: false });
      const world = r.ok ? r.entered.addresses[row] : undefined;
      if (!world) return;
      return p.sheet.bodies.some((b) => b.id === row) ? goPlace({ scale: "world", system: address, world }) : frameThere(address, world);
    }
    if (it.at === "world") return goPlace({ scale: "world", system: place(it.system), world: it.id });
    if (it.at === "ground") {
      // Where it stands is asked now, of its own system: it may have been moved since the list was read.
      const now = await s.shipsAt?.({ at_s: sincePresent(shownSecond ?? ws.time!.now_s), system: it.system });
      const craft = now?.ok ? now.ships.ships.find((x) => x.construct === it.id) : undefined;
      const world = craft?.with ?? it.parent;
      const facts = await s.scene(world ?? it.system);
      const of = (a: string, field: string) => (facts.ok ? facts.scene.subjects.find((x) => x.address === a)?.facts.find((f) => f.field === field)?.value : undefined);
      const [lat, lon] = [of(it.id, "place.lat"), of(it.id, "place.lon")];
      const spot = craft?.ground ?? (typeof lat === "number" && typeof lon === "number" ? { lat_deg: (lat * 180) / Math.PI, lon_deg: (lon * 180) / Math.PI } : null);
      if (!world) return `${it.label} is on no world this campaign holds`;
      const r_m = of(world, "body.radius");
      if (!spot || typeof r_m !== "number") return goPlace({ scale: "world", system: place(it.system), world });
      const at = standBeside(spot.lat_deg, spot.lon_deg, r_m);
      return goPlace(groundPlace(place(it.system), world, at.lat_deg, at.lon_deg, at.arrive));
    }
    if (!it.system) return void (await cameraAction(it.id, "frame"));
    return frameThere(place(it.system), it.id);
  }
  /** Its system on the chart, with it selected and framed. */
  async function frameThere(system: string, address: string): Promise<string | void> {
    const why = goPlace({ scale: "system", system, screen: "system" });
    if (why) return why;
    if (!(await standsOn(system || base.system))) return;
    // A craft in the air floats in it, and one beside its world is drawn there; a belt or a craft under way, on the chart.
    if (shipsFeed.now?.ships.some((x) => x.construct === address)) return void (await seeCraft(address));
    pickBody(address);
  }
  /** See a craft where it is (UR8): beside its world in True, or in the air it floats in. */
  async function seeCraft(construct: string, through?: { world: string; way: AirWay }) {
    // What is docked with something afloat is seen with it.
    const air = through ? undefined : inAir(shipsFeed.now?.ships, construct);
    if (!air && !through) return void drive("camera", { address: construct, move: "frame" });
    const body = through?.world ?? air!.with!;
    ws.airAsk = { id: air?.construct ?? construct, body, ...(through ? { way: through.way } : {}) };
    ws.select(body);
    await drive("screen", { screen: "surface" });
  }
  async function cameraAction(address: string, move: "frame" | "orbit" | "look-at" | "look-from") {
    let opened = false;
    // A world's In space is the same view at the world's scale: the camera moves there without leaving it.
    if ((railScale !== "system" && railScale !== "world") || ws.screen !== "system") ((railScale = "system"), (ws.screen = "system"), (opened = true));
    const v = ws.view ?? DEFAULT_VIEW;
    // A craft in orbit is drawn beside its world in True alone (UR8).
    if (v.style !== "true" && besideable(shipsFeed.now, address)) (setView({ ...v, style: "true", seen: v.seen === "above" ? "tilted" : v.seen }), (opened = true));
    else if (v.style !== "3d" && v.style !== "true") (setView({ ...v, style: "3d", seen: v.seen === "above" ? "tilted" : v.seen }), (opened = true));
    if (opened) for (let i = 0; i < 4; i++) await tick();
    ws.select(address);
    ws.frameAsk = { id: address, ...(move === "frame" ? {} : { move }), n: ++frameAsks };
  }
  /** A link to an object on the chart, copied for the GM (the object menu's Copy a link). */
  async function copyLink(address: string) {
    const url = `${location.origin}${location.pathname}${location.search}${placeHash({ scale: "world", system: viewing?.system ?? "", world: address })}`;
    try {
      await navigator.clipboard.writeText(url);
      clipNote = `Copied a link to ${placeName(address) ?? "it"}. It opens the chart room on it.`;
    } catch {
      clipNote = `The browser would not let the chart room use the clipboard. The link is ${url}`;
    }
  }
  /** The object menu's Show the players: the world on the table, as far as they know it. */
  async function sendToPlayers(address: string) {
    if (!share) return;
    toWorld(address);
    await tick();
    share.show(here());
    clipNote = `The players now see ${placeName(address) ?? "it"}, as far as they know it.`;
  }
  // DR3a, the screen's one door (drive API design 4.2): every trigger in the chart room (a button, a key, the object
  // menu, a start sheet line, a place link, a walk) runs a command of the one table (ui-contract screen-commands.ts)
  // through `drive`, acting as the GM's own seat. The seat is the small set of moves the table composes; each is the
  // function above that does it, written once.
  const seat: ScreenSeat = {
    state: () => ({
      desk,
      selection: ws.selection,
      zoomable: !!ws.zoom,
      scale: railScale as SeatState["scale"],
      filled,
      switchboard: ws.screen === "switchboard",
      aboutPack: inAbout,
      canFill,
      clipArmed,
      publishing: publishSheet.open,
      action: (address) => ({ desk, sharing: !!share?.state.link, canDescribe: !!minervaHost, canCut: !viewing && !baseAddrs.has(address), branch: !!ws.branch }),
      target: (address) => {
        const sub = scene.subjects.find((x) => x.address === address);
        return sub ? { address: sub.address, kind: sub.kind, label: sub.label } : null;
      },
    }),
    screen: toScreen,
    world: toWorld,
    system: toSystem,
    workshop: toWorkshop,
    scale: toScale,
    place: goPlace,
    upAStep,
    railBack: () => goPlace(trail && trail.system === (viewing?.system ?? "") && placeRank(trail.scale) > placeRank("galaxy") ? trail : { scale: "system", system: viewing?.system ?? "" }),
    showSystem,
    pick: pickBody,
    goTo,
    select: (a) => ws.select(a),
    cycle,
    frame: (id, step) => (ws.frameAsk = { id, ...(step ? { step: step as NonNullable<FrameAsk["step"]> } : {}), n: ++frameAsks }),
    zoom: (mm) => (ws.zoomAsk = { mm, n: ++frameAsks }),
    blend: (from, edit) => {
      ws.blendAsk = { from: from ?? ws.view?.lens ?? EYE_LENS, edit: !!edit, n: ++frameAsks };
      toWorkshop();
      toScreen(BLENDS_SCREEN);
    },
    camera: cameraAction,
    togglePhysics: () => (ws.screen = ws.screen === "physics" ? "system" : "physics"),
    runFlow: async (flow) => {
      const id = flow ?? ws.bench?.flow;
      if (!id) return "No flow is on the bench";
      const r = await runFlowNow(session!, ws, scene, id);
      if (typeof r === "string") return r;
      ws.flowRun = r;
      if (ws.bench?.flow !== id || ws.screen !== "physics") ws.openFlow(id);
    },
    startChain: (a) => {
      if (!a.from && !session!.flowDoc(a.id)) return `There is no chain ${a.id}; say which flow or block to make it from`;
      draftChain(ws, a);
      if (ws.screen !== "physics") ws.screen = "physics";
    },
    redoWorld: async (world) => {
      const at = world ?? ws.selection;
      if (!at) return "Pick a star or world first";
      if (!session!.redoWorld) return "This table cannot work a world out again";
      const r = await session!.redoWorld(at);
      if (!r.ok) return r.message;
      ws.revision++;
      whatNote = `Working ${scene.subjects.find((x) => x.address === at)?.label ?? "it"} out again`;
    },
    changeStarts: (a) => {
      if (!session!.flowDoc(a.flow)) return `The physics in force has no flow ${a.flow}`;
      draftStarts(ws, a);
      if (ws.screen !== "physics") ws.screen = "physics";
    },
    focus: (what) => (what === "ruler" ? document.querySelector<HTMLElement>("[role=slider]") : document.querySelector<HTMLElement>(".area-chart [role=button][aria-pressed=true], .area-chart [role=button]"))?.focus(),
    lookAtDate,
    planAhead,
    openFind: (query) => {
      findAsk = { ...(query === undefined ? {} : { q: query }), n: ++frameAsks, from: findFrom };
      findFrom = null;
    },
    goToThing,
    lightTags: (l) => {
      if (l && !ws.tags) return "The campaign's tags are not read yet";
      ws.litTags = l;
      if (l) ws.litResource = ws.litRefuel = null;
    },
    lightResource: (kind) => {
      ws.litResource = kind;
      if (kind) ws.litTags = ws.litRefuel = null;
    },
    lightRefuel: (ship) => {
      ws.litRefuel = ship;
      if (ship) ws.litTags = ws.litResource = null;
    },
    openJourney,
    travel,
    travelPlay: () => {
      if (!share?.travel()) return "no travelogue on air is waiting for Play";
      share.play();
    },
    desk: (d) => (chooseDesk(d), leaveSwitchboard()),
    leaveSwitchboard,
    leaveAbout,
    depth: (d) => chooseDepth(d ?? DEPTHS[(DEPTHS.findIndex((x) => x.value === depth) + 1) % DEPTHS.length]!.value),
    lens: (id) => {
      if (id !== undefined) return chooseLens(id);
      const i = lensChoices.findIndex((x) => x.id === lens.id);
      chooseLens(lensChoices[(i + 1) % lensChoices.length]!.id);
    },
    theme: () => (theme = theme === "chart-room" ? "night-chart" : "chart-room"),
    fill: setFilled,
    perf: () => (perfOn = !perfOn),
    viewByLevel: (on) => setViewByLevel(on ?? !eachLevelView),
    pictureNotes: () => setNotesAlways(!pictureNotes.always),
    credit: (on) => setCredit(on ?? !credit.on),
    openViewMore: () => document.querySelector<HTMLButtonElement>("[data-view-controls] [data-view-more]")?.click(),
    sound: () => document.querySelector<HTMLButtonElement>(".sound .toggle")?.click(),
    help: (page) => openHelp(page ?? (reportsDot ? "report" : newsDot ? "new" : "start")),
    report: (error) => ((reportError = error ?? latestProblem()), openHelp("report")),
    agents: (w = {}) => (w.tars !== undefined ? askTars(w.tars) : w.orac !== undefined ? askOrac(w.orac) : w.describe !== undefined ? describe(w.describe) : ((agentsOpen = true), agentsDialog?.showModal())),
    startSheet: () => (startOpen = true),
    thisDevice: () => (deviceOpens++, deviceDialog?.showModal()),
    make: openMake,
    campaign: (pick) => {
      if (pick) given = null;
      offered = null;
      confirmFresh = false;
      openCampaign(pick);
    },
    fresh: openFresh,
    solNews: (what) => (what === "bring" ? bringSol() : (solNewsQuiet = true)),
    sol: (then) => ((ageSunPending = then === "ahead"), openSol()),
    starter: openStarter,
    packSystem: openPackSystem,
    walk: (id) => {
      const g = findWalk(id);
      if (g) startWalk(g);
    },
    // Only a web address opens (PR 1067): a line's link is pack text, never a script.
    link: (url) => {
      const href = safeHref(url);
      if (!href) return "Only a web address can be opened";
      window.open(href, "_blank", "noopener");
    },
    shareOpen: () => void (share && window.open(share.start(here()), "_blank", "noopener")),
    undo,
    whatIf,
    speedMarks: (on) => void (ws.speed_marks = on ? undefined : false),
    oldScreens: (change) => void (ws.old_screens = readOldScreens({ ...readOldScreens($state.snapshot(ws.old_screens)), ...change })),
    copy: copyBody,
    cut: cutBody,
    paste: pasteFromMenu,
    add: openAdd,
    addConstruct: openAddConstruct,
    typeAdd: () => (ws.adding?.what === "construct" ? showConstruct(constructPlaceAt(null, freeOrbit(addOrbitsRoundStar))) : showAdd()),
    go,
    openBigScreen: () => (bigScreen = !bigScreen),
    openBookmarks: () => document.querySelector<HTMLElement>("[data-bookmarks] > button")?.click(),
    postcardPicture: (front, id) => (front === "here" ? pictureFromRide() : wholeRouteFront(id)),
    postcardNext: (answer) => (!coming ? "No postcard is waiting to be gone on to" : answer === "go" ? goNext() : dropNext()),
    postcardLacks: (answer) => (answer === "stay" ? lackDialog?.close() : answerLack(answer === "put")),
    takePostcard: (then = "wall") => {
      const b = postcardHere();
      ws.bookmarks = addCard(ws.bookmarks ?? [], b);
      if (then === "stay") {
        // The camera bar's shutter (CB1): the card is kept with its date fixed and the view stays in front; the bar
        // says it was kept, and why its front cannot be drawn where that is so (the card keeps the view all the same).
        takenNote = postcardBlocker(b);
        return;
      }
      const why = makePostcard(b);
      if (why) clipNote = why;
    },
    keepClip: (text) => {
      if (desk !== "build") chooseDesk("build");
      pasteText(text);
    },
    postcard: (id) => {
      const b = ws.bookmarks?.find((x) => x.id === id);
      return b ? makePostcard(b) : "There is no such postcard";
    },
    copyLink,
    sendToPlayers,
    aboutPack: (pack, page) => {
      about.pack = pack ?? null;
      about.page = page ?? null;
      about.start = startOpen || (inAbout && about.start);
      fromStart({ screen: ABOUT_SCREEN });
    },
    publish: (pick) => {
      // One dialog at a time: the Campaign dialog's door hands over to the sheet.
      if (campaignDialog?.open) campaignDialog.close();
      if (!publishDialog?.open) publishDialog?.showModal();
      return publishSheet.start(pick);
    },
    publishSet: (field, value) => publishSheet.set(field, value),
    publishConnect: () => publishSheet.connect(),
    publishSaveFile: () => publishSheet.saveFile(),
    publishPostcard: () => publishSheet.shoot(),
    publishAddPictures: () =>
      new Promise((done) => {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/webp,image/jpeg,image/png";
        input.multiple = true;
        input.onchange = () => void publishSheet.addPictures([...(input.files ?? [])]).then(done);
        input.oncancel = () => done(undefined);
        input.click();
      }),
    publishSend: (release) => publishSheet.send(release),
    publishRelease: () => publishSheet.release(),
    making,
    scenarioOpen: (scenario) => (session ? (trying.open(session, scenario) ?? toScreen("scenarios")) : "Open a campaign first"),
    scenarioSet: (figure, value) => trying.set(figure, value),
    scenarioReset: (figure) => trying.reset(figure),
    scenarioFly: () => (session ? trying.fly(session, ws) : "Open a campaign first"),
    scenarioUnfly: () => (session ? trying.unfly(session, ws) : "Open a campaign first"),
    publishClose: () => {
      publishSheet.close();
      if (publishDialog?.open) publishDialog.close();
    },
  };
  /** The one door: run a command of the screen's table as the GM's own seat. */
  const drive = (id: string, args: CommandArgs = {}): Promise<DriveResult> => (notePress(id), driveCommand(seat, id, args));
  // "Report this" on any error message (feedback loop FB1) is the `report` command, wherever the message is drawn.
  setReportDoor((error) => void drive("report", error ? { error } : {}));
  setAskDoor((error) => void drive("agents", { tars: errorQuestion(error) }));
  // `sse.drive(command, args)` in the page (Alex, 7 Dec 2026, question 9): the same door, as the person's own seat, for
  // a script on the page or the browser's console. Every command is unsettled (`sse.commands()` says so) until the UI
  // overhaul has passed; a test may use it only to reach its start, never in place of the press it tests.
  // `sse.where()` and `sse.settled(level)` beside it (DR3c, drive API design 4.2): where the GM is now, as the one view
  // record, and one answer to "is it done" (the kernel has answered, the picture in front is at that level), so a test
  // or a script waits on the app, never on a fixed sleep.
  $effect(() => {
    const w = window as unknown as { sse?: Record<string, unknown> };
    w.sse = { ...(w.sse ?? {}), drive: (command: string, args?: CommandArgs) => drive(command, args ?? {}), commands: describeCommands, where: whereNow, settled: settledNow };
    return () => {
      if (w.sse) (delete w.sse.drive, delete w.sse.commands, delete w.sse.where, delete w.sse.settled);
    };
  });
  /** Where the GM is now (DR3c): the one view record, the screen and desk it is on, and the stamp of the state read. */
  function whereNow(): DoorWhere {
    return { record: recNow(), screen: ws.screen, desk: ws.desk ?? "", stamp: session?.stamp?.() ?? null, asking: session?.asking ?? 0, behind: session?.behind ?? 0 };
  }
  /** The port of the view in front, camera or not (a flat chart's says it has none). */
  const frontViewPort = (): ViewPort | null => [...handles].reverse().find((h) => h.port)?.port ?? null;
  /** A frame drawn, after the command's changes have landed. */
  const nextFrame = async () => {
    await tick();
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  };
  /** The door's settled (DR3c): kernel quiet, then the picture of the view in front at `level`; past the time, says why. */
  function settledNow(level: SettleLevel = "proper", o: { timeout_ms?: number } = {}): Promise<SettledResult> {
    if (!SETTLE_LEVELS.includes(level)) return Promise.reject(new Error(`settled: no level "${String(level)}" (${SETTLE_LEVELS.join(", ")})`));
    return doorSettled(session ?? {}, level, { port: frontViewPort, frame: nextFrame, ...(o.timeout_ms ? { timeout_ms: o.timeout_ms } : {}) });
  }

  /** The context every view is mounted with (and a postcard's still is drawn with). */
  function viewContext(params: Record<string, Json> = {}): ViewContext {
    return { get session() { return onWhatIf(session!, ws.branch?.id); }, workspace: ws, params, mark: (s) => lightMark(symbols.marker().mark(withStarFacts(subjectOf(s), starFacts.get(s.address))), s.address), symbology: symbols, styles: styleHost, solSheet: solSheetForViews, adopted: (sys, note, hash) => adopted([...sys], note, hash), showSystem: (sys) => void drive("show_system", { system: sys }), goBeside: (c, through) => void seeCraft(c, through), putOnGround: (g) => void drive("add_construct", { at: g.world, lat: g.lat_deg, lon: g.lon_deg }), publish: (pick) => void drive("publish", { pick: pick.join(",") }), goPlace: (p) => void drive("place", { place: p }), runFlow: (flow) => void drive("run_flow", { flow }), making: { desk: making, run: async (c, a) => { const r = await drive(c, a); return r.status === "done" ? undefined : r.why; } }, openScenario: (scenario) => void drive("scenario_open", { scenario }), setScenario: (figure, value) => void drive("scenario_set", { figure, value }), resetScenario: (figure) => void drive("scenario_reset", figure ? { figure } : {}), flyScenario: async (on) => { const r = await drive(on ? "scenario_fly" : "scenario_unfly"); return r.status === "done" ? undefined : r.why; }, toEdit: () => void drive("desk", { desk: "build" }), pages: { screens: PAGE_SCREENS, open: (a) => fromStart(a), get back() { return { to: about.start ? "the start sheet" : beforeAbout.scale === "workshop" ? (SCREENS[beforeAbout.screen]?.label ?? scene.title) : scene.title, go: () => void drive("back") }; } }, startChain: (a) => void drive("start_chain", { chain: a.id, ...(a.from ? { from: a.from } : {}), ...(a.starts ? { starts: a.starts } : {}), ...(a.to ? { to: a.to } : {}), ...(a.reads ? { reads: Object.entries(a.reads).map(([k, v]) => `${k}=${v}`).join(",") } : {}), ...(a.when ? { when: JSON.stringify(a.when) } : {}), ...(a.sets ? { sets: Object.entries(a.sets).map(([k, v]) => `${k}=${v}`).join(",") } : {}) }), redoWorld: (world) => void drive("redo_world", { world }), lightTags: (l) => void drive("light_tags", l ?? {}), lightResource: (k) => void drive("light_resource", k ? { resource: k } : {}), lightRefuel: (s) => void drive("light_refuel", s ? { ship: s } : {}), find: (query) => void drive("find", { query }), changeStarts: (a) => void drive("change_starts", { flow: a.flow, starts: JSON.stringify(a.starts) }), ships: () => shipsFeed.view(), ...(oracHost ? { askOrac: (r: string) => void drive("agents", { orac: r }) } : {}), openHelp: (page) => void drive("help", { page }), ...(minervaHost ? { describe: (a: string) => void drive("agents", { describe: a }) } : {}) };
  }
  // The one picture behind the levels, and the wheel across them (UR4b, renderer stage/level-picture.ts).
  let between = $state<HTMLElement | undefined>();
  let levelPicture: LevelPicture | null = null;
  let crossing: Level | null = null;
  const overPicture = (c: ViewContext): ViewContext => {
    if (between) levelPicture ??= createLevelPicture({ between, recipe: GALAXY_TRUE, oncross: crossTo });
    if (levelPicture) c.picture = levelPicture;
    return c;
  };
  function crossTo(to: Level, _from?: Level, into?: string): boolean {
    const system = (to === "system" ? into : null) ?? viewing?.system ?? "";
    const scale = LEVEL_SCALE[to];
    if (!session || !scale) return false;
    crossing = to;
    // It is home the wheel goes in to and out from, whatever galaxy was picked on the way.
    if (cellHalo(ws.selection)) ws.select(null);
    goPlace({ scale, system, ...(to === "local" ? { screen: LOCAL_GALAXY_SCREEN } : to === "web" ? { id: WHOLE_WEB_ID } : to === "filament" ? { id: FILAMENT_WEB_ID } : to === "galaxy" ? { id: "home" } : {}) });
    return true;
  }
  $effect(() => {
    // Gone somewhere else than the wheel was going: its picture does not stay on.
    const there = !!crossing && LEVEL_SCALE[crossing] === railScale && (crossing === "local") === (ws.screen === LOCAL_GALAXY_SCREEN);
    // Down to the ground, and back up from it, the last picture stays until the next is drawn (`hold`).
    const landing = railScale === "world" && ws.screen === "surface" ? "ground" : railScale === "system" ? "system" : "";
    if (!there) (crossing = null), levelPicture?.held !== landing && levelPicture?.drop();
  });
  $effect(() => () => levelPicture?.dispose());
  function view(node: HTMLElement, m: { module: ViewModule; params: Record<string, Json> }) {
    const h = m.module.mount(node, overPicture(viewContext(m.params)), shown);
    handles.push(h);
    return {
      destroy: () => {
        handles.splice(handles.indexOf(h), 1);
        h.dispose();
      },
    };
  }

  let help: HTMLDialogElement | undefined = $state();
  // The Help door (V3 gap 31): What's new, Getting started, Keyboard. The dot marks news this device has not seen.
  let helpPage = $state<HelpPage>("new");
  let newsDot = $state(unseenNews());
  // My reports (FB3): the reports this device sent are read from GitHub's public data when the page opens (at most every
  // few hours); one that moved since last seen puts the same dot on Help, and Help opens on the Report page.
  let reportsDot = $state(false);
  // Reports sent through Explorers (FB4) are read there with this device's key, each time.
  // Nothing is asked unless the person ticked it under Report a problem (OF1); what is already known still shows.
  void (() => {
    if (!looksAtOpen()) return Promise.resolve(loadReports());
    const c = connectionOfDevice();
    return refreshReports(undefined, undefined, false, c ? explorersRefresher(c.token) : undefined);
  })().then((rs) => (reportsDot = moved(rs).length > 0));
  // The Report sheet's attached details (feedback loop FB1): where the person is and what went wrong, never a name,
  // a note or campaign text. Read fresh each time Help opens.
  let reportError = $state<string | null>(null);
  // A draft Orac wrote for the Suggest an idea sheet; n moves with each new one.
  let ideaDraft = $state<(IdeaDraft & { n: number }) | null>(null);
  let reportContext = $state<ReportContext>({ build: "", kernel: "", browser: "", graphics: "", tier: "", desk: "", screen: "", level: "", selected: null, error: null, actions: [] });
  function reportDetails(): ReportContext {
    const sel = ws.selection ? scene.subjects.find((x) => x.address === ws.selection) : undefined;
    return {
      build: buildLine(BUILD) ?? "Local build",
      kernel: status.kernel,
      browser: browserName(navigator.userAgent),
      graphics: "gpu" in navigator ? "WebGPU offered" : "WebGL2 (no WebGPU)",
      tier: status.tier,
      desk,
      screen: ws.screen,
      level: railScale,
      selected: sel?.kind ?? null,
      error: reportError ?? (failure || null),
      actions: recentPresses(),
    };
  }
  function openHelp(page: HelpPage) {
    reportContext = reportDetails();
    helpPage = page;
    help?.showModal();
    if (page === "new") (markNewsSeen(), (newsDot = false));
    if (page === "report") reportsDot = false;
  }
  // V10: the seats panel opens from a quiet link once the session is shared.
  // Tree order: the star, then each planet followed by its moons.
  const bodies = systemOrder(base);
  function cycle(by: number) {
    const i = bodies.findIndex((b) => b.address === ws.selection);
    ws.select(bodies[(i + by + bodies.length) % bodies.length]!.address);
  }

  let bigScreen = $state(false);
  function onkeydown(e: KeyboardEvent) {
    // The start sheet takes no chart keys; Escape leaves it for the chart.
    if (startOpen) {
      if (e.key === "Escape") ((startOpen = false), e.preventDefault());
      return;
    }
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, select, dialog")) return;
    // The key's command, from the one table (its `keys` column). Help's Keyboard page is still written by hand.
    const name = keyName(e);
    const hit = name ? commandForKey(name) : undefined;
    if (hit) {
      e.preventDefault();
      void drive(hit.command.id, hit.args);
    }
  }
</script>

<svelte:window {onkeydown} {oncopy} {oncut} {onpaste} ondragover={(e) => e.dataTransfer?.types.includes("Files") && e.preventDefault()} ondrop={dropFile} onpopstate={fromHash} onhashchange={fromHash} onpointerdown={(e) => moreOpen && !(e.target as HTMLElement).closest(".more") && (moreOpen = false)} />

{#if journeyOpen && session}{@const j = journeyNow}<Journey {session} to={j.handover ? "galaxy" : j.to} system={j.system} handover={j.handover} {...j.approach ? { approach: j.approach } : {}} room={j.room ?? null} end={journeyEndOf(j)} goes={journeyDest} named={() => namedBeside(j.system)} changes={ws.revision} film={typeof location !== "undefined" && /[?&]film=1(&|$)/.test(location.hash)} onclose={journeyClosed} />{/if}
{#if riding && session}{@const r = riding}<Ride {session} route={r.card.route!} system={r.card.scope} name={r.card.name} approach={r.card.travel ?? {}} start={r.start} ready={!flownBy(r.card.pose?.about) || ws.camera?.about === r.card.pose?.about} from_s={r.from_s} setDate={(at_s) => ws.setClock?.(lookAt(ws.time!, fromPresent(at_s)))} dateWords={(at_s) => dateWords(fromPresent(at_s), clockCalendar, true)} nameOf={(id) => shipsFeed.heldName(id)} onmoving={(is) => (ws.rides = is)} onpick={() => { rideSays = ""; void drive("postcard_picture", { front: "here" }); return rideSays; }} onclose={() => ((riding = null), dropNext())} onend={() => flightEnded("ride")} />{/if}
{#if coming}<div class="next-card" role="status" data-next-card={coming.id}><span>Next: {coming.name}</span><button type="button" onclick={() => void drive("postcard_next", { answer: "go" })} data-next-go>Go on</button><button type="button" onclick={() => void drive("postcard_next", { answer: "stay" })} data-next-stay>Stay here</button></div>{/if}
{#if walking}{#key walking.id}<Walk guide={walking} built={STARTED} seen={walkSeen} goPlace={(b) => void drive("go", { to: b })} onend={endWalk} />{/key}{/if}
{#if startOpen}<StartSheet doc={startDoc as never} built={STARTED} {carryOn} sample={base.title === "Kestrel" ? "Kestrel Reach" : base.title} ready={!!session} walks={WALKS_SHOWN} walked={walkedList(loadPref(WALKED_PREF))} {intros} onabout={(pack) => void drive("about_pack", { pack })} onopen={fromStart} onsystem={(id) => ((startOpen = false), void drive("pack_system", { id }))} onfresh={() => void drive("fresh")} ondevice={() => void drive("this_device")} />{/if}
<div class="app" inert={startOpen} style="--sse-ruler-h: {rulerH}px" data-desk={desk} data-framed={framed ? "" : undefined} data-filled={filled ? "" : undefined} data-peek={filled && (peek || finding) ? "" : undefined} data-depth={depth} data-state-hash={status.hash} data-revision={ws.revision} data-scene-revision={sceneRevision} data-stack-hash={status.stack} data-physics={status.campaign ? "campaign" : "base"}>
  {#if filled}
    <!-- The top edge: the pointer there brings the bar back over the picture. -->
    <div class="fill-edge" aria-hidden="true" onpointerenter={() => (peek = true)}></div>
    {#if fillNote}<p class="fill-note" role="status" data-fill-note>The picture alone. F or Esc brings everything back; the bar is at the top edge.</p>{/if}
    {#if credit.on}<OpeningLogo dark={ws.view?.style === "true" || (ws.view?.style === "wireframe" && ws.view.wire === "vector")} />{/if}
  {/if}
  <!-- svelte-ignore a11y_no_static_element_interactions (the pointer leaving the bar only hides it again in Fill the screen) -->
  <header class="bar" bind:this={barEl} onpointerleave={() => (peek = false)}>
    <!-- Where (17.3): the level line, eight levels with the target's names and the camera's marker; each level's list
         holds what is in it and the ways of looking at it (17.1). -->
    <LevelLine
      {railScale}
      {place}
      {steps}
      title={scene.title}
      baseTitle={ownTitle}
      session={session ?? null}
      systemAddress={scene.system}
      subjects={scene.subjects}
      selection={ws.selection}
      {adoptedSystems}
      offered={packOffers}
      onoffered={(id) => void drive("pack_system", { id })}
      {viewing}
      {notes}
      {recentElsewhere}
      goPlace={(p) => void drive("place", { place: p })}
      goTo={(a) => void drive("go_to", { address: a })}
      switchSystem={(sys) => void drive("switch_system", { system: sys })}
      {railFor}
      screen={ws.screen}
      goScreen={(id) => void drive("screen", { screen: id })}
      toSystem={() => void drive("system")}
      stepper={partShows("stepper", desk)}
      framing={ws.framing ?? null}
      onframe={(step) => ws.framing && void drive("frame", { address: ws.framing.subject, step })}
      pickBody={(a) => void drive("pick", { address: a })}
      postcards={(ws.bookmarks ?? []).map((b) => ({ id: b.id, label: b.name }))}
      onpostcard={(id) => { const b = ws.bookmarks?.find((x) => x.id === id); if (b) void drive("go", { to: b }); }}
      canBack={navAt > 0}
      canForward={navAt < navTop}
      back={navBack}
      forward={navForward}
      depths={!!ws.frame?.depths}
      tags={ws.tags ?? null}
      litTags={ws.litTags ?? null}
      onlighttags={(l) => void drive("light_tags", l ?? {})}
      {findAsk}
      {found}
      ownSystem={base.system}
      bind:finding
      onfound={(id) => void drive("go_to_thing", { id })}
    />
    <!-- The system's subtitle belongs to the system; above it the line itself says where. -->
    {#if railScale === "system" || railScale === "world" || railScale === "workshop"}<div class="kicker" class:gone={kickerW < 140} bind:clientWidth={kickerW} title="{scene.subtitle} · {ageWords(ws.now_yr, starsOf(scene))}">{scene.subtitle} · {ageWords(ws.now_yr, starsOf(scene))}</div>{/if}
    <!-- What (2.3): the desk. Explore looks, Build changes, Run is the table. -->
    <Segmented label="Desk" value={desk} options={DESKS} onchange={(d) => void drive("desk", { desk: d })} slide />
    <!-- The big screen, from anywhere (CN1): always on Play, and on every desk while a screen is up; S opens it wherever you are. -->
    {#if share && session && ws.table && (partShows("big-screen", desk) || share.state.link || bigScreen)}<BigScreen table={ws.table} {ws} {session} bind:open={bigScreen} prepare={photographForSend} onswitchboard={() => void drive("screen", { screen: "switchboard" })} />{/if}
    {#if share && desk === "run"}<OnAir {share} onswitchboard={() => void drive("screen", { screen: "switchboard" })} bar />{/if}
    {#if session}
      <!-- The desk's own small menu: see the same place through another lens, for this desk only. -->
      <label class="lens" title="See as: what the chart and cards show at this desk (L)">
        <span class="lens-k">See as</span>
        <select value={lens.id} onchange={(e) => { void drive("lens", { id: e.currentTarget.value }); e.currentTarget.value = lens.id; }} aria-label="Lens" data-lens={lens.id}>
          {#each [["shipped", "For the job"], ["mine", "Your own"], ["pack", "From packs"], ["players", "As players see it"]] as [o, group] (o)}
            {@const ls = lensChoices.filter((x) => x.origin === o)}
            {#if ls.length}<optgroup label={group}>{#each ls as l (l.id)}<option value={l.id}>{l.label}{l.id === deskLensDefault(desk) ? " (this desk)" : ""}</option>{/each}</optgroup>{/if}
          {/each}
          {#if partShows("see-as", desk, "make")}<option value="__make">{lens.origin === "mine" ? "Change this lens…" : "Make your own…"}</option>{/if}
        </select>
      </label>
    {/if}
    <!-- How much (2.4): the depth. On a phone it lives in More. -->
    {#if partShows("depth", desk)}<div class="depth-bar"><Segmented label="Depth" value={depth} options={DEPTHS} onchange={(d) => void drive("depth", { depth: d })} slide /></div>{/if}
    <!-- Ask (2.5): the agents, promoted from the status line. Tars needs no key. -->
    <button type="button" class="barbtn ask" onclick={() => void drive("agents")} title="Ask Tars, Orac or Minerva: what can I do here?">Ask</button>
    <div class="more">
      <button type="button" class="barbtn" bind:this={moreBtn} aria-expanded={moreOpen} aria-controls="more-menu" onclick={() => (moreOpen = !moreOpen)}>More{#if newsDot || reportsDot}<span class="news-dot" aria-hidden="true" title="Something new in Help"></span>{/if}</button>
      {#if moreOpen}
        <div class="menu" id="more-menu" role="group" aria-label="More">
          <button type="button" data-more-fresh onclick={() => ((moreOpen = false), void drive("fresh"))} title="Alpha: forget this browser's remembered choices, or everything, and open as a new visitor">Start fresh… <small>alpha</small></button>
          <button type="button" class="ask-more" onclick={() => ((moreOpen = false), void drive("agents"))}>Ask Tars, Orac or Minerva</button>
          <div class="depth-more"><span class="depth-k">Depth</span><Segmented label="Depth in More" value={depth} options={DEPTHS} onchange={(d) => void drive("depth", { depth: d })} /></div>
          <div class="depth-more view-more"><span class="depth-k">View</span><Segmented label="View through the levels" value={eachLevelView ? "each" : "one"} options={[{ value: "one", label: "Same everywhere", hint: "The view you pick follows you through every level" }, { value: "each", label: "By level", hint: "Each level remembers its own view: the cosmic web in True, say, and the Solar System in Chart 3D" }]} onchange={(v) => void drive("view_by_level", { on: v === "each" })} /></div>
          {#if hasTool(ws.lens, "undo") && (partShows("tools", desk, "undo") || ws.branch)}
            <!-- On a phone the tools column is hidden, so More carries Undo and Redo (3 Dec 2026: a phone had no Undo). -->
            <button type="button" class="undo-more" data-more-undo disabled={ws.undo.length === 0 || ws.mode !== "edit" || !!ws.branch} onclick={() => ((moreOpen = false), void drive("undo"))}>Undo <kbd>Ctrl+Z</kbd></button>
            <button type="button" class="undo-more" data-more-redo disabled={ws.redo.length === 0 || ws.mode !== "edit" || !!ws.branch} onclick={() => ((moreOpen = false), void drive("redo"))}>Redo <kbd>Ctrl+Shift+Z</kbd></button>
          {/if}
          {#if clipArmed}
            <!-- The edit group reads its words and keys from the one action list (ui-contract actions.ts), as the object menu does. -->
            <button type="button" data-more-copy disabled={!ws.selection} onclick={() => ((moreOpen = false), void drive("copy"))}>{moreWords("copy")} {selName ?? "a body"} <kbd>{moreKey("copy")}</kbd></button>
            {#if cuttable}<button type="button" data-more-cut onclick={() => ((moreOpen = false), void drive("cut"))}>{moreWords("cut")} {selName} <kbd>{moreKey("cut")}</kbd></button>{/if}
            <button type="button" data-more-paste onclick={() => void drive("paste")}>{moreWords("paste")} <kbd>{moreKey("paste")}</kbd></button>
            <button type="button" data-more-add onclick={() => ((moreOpen = false), void drive("add"))}>{moreWords("add")} <kbd>{moreKey("add")}</kbd></button>
          {/if}
          <button type="button" data-more-workshop onclick={() => ((moreOpen = false), void drive("workshop"))}>Workshop</button>
          <button type="button" data-more-open onclick={() => ((moreOpen = false), void drive("campaign", { pick: true }))}>Open a file… <kbd>Ctrl+O</kbd></button>
          <button type="button" onclick={() => ((moreOpen = false), void drive("campaign"))}>Campaign… <small>save, open, your data</small></button>
          <button type="button" onclick={() => ((moreOpen = false), void drive("make", { tab: "import" }))} title="Import a V3 save or grow a new system, and add it to the campaign">Make a system…</button>
          <button type="button" data-more-device onclick={() => ((moreOpen = false), void drive("this_device"))}>This device… <small>{appCopy.offered || appCopy.ready ? "a newer version is out" : "work offline, what leaves it"}</small></button>
          <button type="button" data-more-start onclick={() => ((moreOpen = false), void drive("start_sheet"))}>Start sheet</button>
          <button type="button" aria-pressed={theme === "night-chart"} onclick={() => ((moreOpen = false), void drive("theme"))}>Night chart <kbd>N</kbd></button>
          <button type="button" data-more-help onclick={() => ((moreOpen = false), void drive("help"))}>Help and what's new{#if newsDot || reportsDot}<span class="news-dot" aria-hidden="true" title="Something new"></span>{/if} <kbd>?</kbd></button>
          <button type="button" data-more-zoom onclick={() => ((moreOpen = false), void drive("journey"))} title="One continuous zoom from the cosmic web down to the place in front">Grand Zoom</button>
          <button type="button" data-more-picture-notes aria-pressed={pictureNotes.always} onclick={() => ((moreOpen = false), void drive("picture_notes"))} title="How each picture is drawn (scale, light, clock): open on every picture, or behind its About this picture press">Picture notes <small>{pictureNotes.always ? "always open" : "on press"}</small></button>
          <button type="button" data-more-credit aria-pressed={credit.on} onclick={() => ((moreOpen = false), void drive("credit"))} title="A small starsystemx.com on saved pictures, and our logo for ten seconds when you fill the screen">Our credit <small>{credit.on ? "on" : "off"}</small></button>
          <button type="button" data-more-perf aria-pressed={perfOn} onclick={() => ((moreOpen = false), void drive("perf"))} title="Time every chunk of the app on this device, for the minimum spec">Performance readout <small>{perfOn ? "on" : "off"}</small></button>
        </div>
      {/if}
    </div>
  </header>

  {#if !screen}
    <main class="problem">
      <h2>The workspace document is not valid</h2>
      <ul>{#each badScreens as e}<li>{e}</li>{/each}</ul>
    </main>
  {:else if failure}
    <main class="problem" role="alert">
      <h2>The kernel did not start</h2>
      <p>{failure}<ReportThis error={failure} /></p>
      <p>Nothing kept in this browser has been changed. <button type="button" class="linkbtn" onclick={() => location.reload()}>Try again</button> · <button type="button" class="linkbtn" data-start-without onclick={() => (setAside(), location.reload())}>Start without the kept campaign</button> (it is set aside, not lost) · <button type="button" class="linkbtn" onclick={async () => downloadText(JSON.stringify({ kind: "sse4-diagnostic", failure, problems: [] }, null, 2), "sse4-diagnostic.json")}>Diagnostic file</button></p>
    </main>
  {:else if !session}
    <main class="problem" aria-busy="true"><p>Opening the chart…</p></main>
  {:else}
    <div class="middle">
      {#if ws.tags && ws.litTags && ws.screen !== "tags" && canLight(ws.tags, ws.litTags)}<LitKey marks={litMarks(ws.tags, ws.litTags)} of={{ tags: ws.tags, lit: ws.litTags, session, edits: !deskTries(ws.desk) }} systems={[base.system, ...adoptedSystems.map((a) => a.system)]} onoff={() => void drive("light_tags")} />{/if}
      {#if litWorlds && ws.litResource}<LitKey marks={litResource(litWorlds, ws.litResource)} systems={[]} onoff={() => void drive("light_resource")} />{/if}
      {#if litWorlds && ws.litRefuel}<LitKey marks={litRefuel(litWorlds, litShip)} systems={[]} onoff={() => void drive("light_refuel")} />{/if}
      <div class="between" bind:this={between} data-between-levels hidden></div>
      {#key ws.screen}
      <Stage
        {ws}
        {desk}
        lensId={lens.id}
        ahead={!!ahead}
        {viewSpec}
        setView={pressView}
        {chartMount}
        cardMount={mountFor("card")}
        {openings}
        {view}
        {clipArmed}
        {cuttable}
        {undoNote}
        {clipNote}
        undo={(back) => void drive(back ? "undo" : "redo")}
        copyBody={() => void drive("copy")}
        openAdd={() => void drive("add")}
        openAddConstruct={() => void drive("add_construct")}
        typeAdd={() => void drive("type_add")}
        cutBody={() => void drive("cut")}
        openKeys={() => void drive("help", { page: "keys" })}
        takePostcard={shutter}
        askZoom={(mm) => void drive("zoom", { mm })}
        askBlend={(a) => void drive("blend", a)}
        {framed}
        level={levelOfPlace(place)}
        {railTucked}
        {tuckRail}
        goPostcards={() => void drive("screen", { screen: "postcards" })}
        goFind={(from) => { findFrom = from; void drive("find"); }}
      >
        {#snippet extraTools()}<Bookmarks list={ws.bookmarks ?? []} scope={scene.system} mark={markHere} where={whereabouts} go={(b) => void drive("go", { to: b })} onchange={(next) => (ws.bookmarks = next)} postcard={async (b) => { const r = await drive("postcard", { id: b.id }); return r.status === "refused" ? r.why : null; }} />{/snippet}
      </Stage>
      {/key}
    </div>
    <footer class="area-ruler" aria-label="Time" bind:offsetHeight={rulerH}>
      {#if framed && !ws.frame?.campaignClock}
        <!-- The one frame's time bar (UF1) in the ruler's place: the level's own time, by jog, run and shuttle. A level
             whose time is the campaign's own clock (World, UF3) keeps the ruler or the Play desk's clock below. -->
        <div class="ruler-view">{#if ws.frame?.time}<TimeBar time={ws.frame.time} />{/if}</div>
      {:else if partShows("ruler", desk)}
        {#key ws.screen}<div class="ruler-view">{#if mountFor("ruler")}<div class="fill" use:view={mountFor("ruler")!}></div>{/if}</div>{/key}
      {:else}
        <!-- The Play desk's clock in the ruler's place (three desks design 7.3): the campaign's now in human time. Above the system nothing moves in human time, so it shows the date only. -->
        <div class="ruler-view"><CampaignClock age={clockAge} campaignNow={ws.time!.now_s} calendar={clockCalendar} moving={railScale === "system" || railScale === "world"} onstep={stepCampaign} onrate={(r) => ws.setRate?.(r)} viewing={ws.time!.view_s} onlook={(s) => void drive("plan_ahead", { seconds: Number(s - ws.time!.now_s) })} /></div>
      {/if}
      <!-- What if and Look ahead live on the ruler (2.7): both are about time. Light and Sound sit with them, as modifiers of any instrument. On Play only Sound stays, beside the clock; a what-if left open elsewhere still shows, so it can be kept or thrown away. -->
      <div class="ruler-side" aria-label="Time tools" role="group">
        {#if partShows("ruler", desk) || ws.branch}<span class="whatif" data-branch={ws.branch?.id}>
          {#if ws.branch}
            <b>{ws.branch.label}</b>
            <span data-whatif-edits={ws.branch.edits.length}>{ws.branch.edits.length} {ws.branch.edits.length === 1 ? "change" : "changes"}</span>
            {#if branchHash}<span class="engine" title="What-if state hash: {branchHash}" data-branch-hash={branchHash}>what-if {branchHash.slice(0, 10)}</span>{/if}
            <button type="button" class="linkbtn" onclick={() => compareDialog?.showModal()}>Compare</button>
            <button type="button" class="linkbtn" onclick={() => void drive("what_if", { does: "keep" })} disabled={!ws.branch.edits.length}>Keep it</button>
            <button type="button" class="linkbtn" onclick={() => void drive("what_if", { does: "drop" })}>Throw away</button>
          {:else}
            <!-- Look ahead first: What if goes once the system is resolved, and must not pull Look ahead from under a press. -->
            <LookAhead bind:this={lookAhead} bind:open={aheadOpen} bind:target={aheadTarget} {session} workspace={ws} {scene} seen_s={seenSecond(ws)} given={viewing ? viewingSpec : null} writeBack={!!viewing} bind:ahead bind:at={aheadAt} bind:running={aheadRunning} canKeep={deskDoc(desk).writes !== "try"} onbuild={() => void drive("desk", { desk: "build" })} onkept={(note, now_myr, h) => ((whatNote = note), now_myr !== null && ws.setClock?.(reopenAt(ws.time!, atAge(ws.birth_s ?? PRESENT_S, now_myr * 1e6))), (status = { ...status, hash: h }), ws.revision++)} />
            {#if !ahead && !viewing}<button type="button" class="linkbtn quiet" onclick={() => void drive("what_if", { does: "open" })} title="Try changes on a branch; the chart's history does not move until you keep them">What if…</button>{/if}
          {/if}
          {#if whatNote}<span class="note" role="status" title={whatNote}>{whatNote}</span>{/if}
        </span>{/if}
        {#if orbitsFeed.say}{@const motionSay = orbitsFeed.say}<span class="motion-say" data-motion={motionSay.word} title={motionSay.text}>{motionSay.word === "measured" ? "As measured" : motionSay.word === "plausible" ? "Plausible" : "Partly measured"}</span>{/if}
        <span class="strip">
          {#if partShows("light", desk) && lightColours}<LightLegend lens={markLens} enhanced={!!viewSpec && !!ws.view && !!viewOptions(viewSpec, ws.view).enhanced} lights={lit.lights} missing={lit.missing} names={lightNames} />{/if}
          <SoundControl scene={soundScene} deviceTier={status.tier} seed={base.universe.seed} key="sound.gm" />
        </span>
      </div>
    </footer>
    {#if explorersNote}<p class="kept-note" role="alert" data-explorers-note>{explorersNote} <button type="button" class="linkbtn" onclick={() => (explorersNote = null)}>OK</button></p>{/if}
    <!-- One note at a time in the same place: an old Sol first (its worlds look wrong), then the kept campaign's note, then
         the catalogue's news. -->
    {#if solOld && !solNewsQuiet}<p class="kept-note" role="alert" data-sol-old>The Solar System in this campaign is from an early version of SSE4, and its worlds may not read right today: Earth can lose its seas. A new campaign has today's. <button type="button" class="linkbtn" data-sol-old-new onclick={() => void drive("campaign")}>Save this one or start a new one…</button> · <button type="button" class="linkbtn" onclick={() => drive("sol_news", { do: "keep" })}>Keep it</button></p>{/if}
    {#if solNews && solNews.written + solNews.removed > 0 && !solNewsQuiet && !keptNote}<p class="kept-note" role="status" data-sol-news>The Solar System's catalogue has moved on since this campaign entered it: {solNews.written + solNews.removed} {solNews.written + solNews.removed === 1 ? "value is" : "values are"} new or changed. Your own edits stay as they are. <button type="button" class="linkbtn" data-sol-bring onclick={() => drive("sol_news", { do: "bring" })}>Bring it up to date</button> · <button type="button" class="linkbtn" onclick={() => drive("sol_news", { do: "keep" })}>Keep it</button></p>{/if}
    {#if keptNote && !(solOld && !solNewsQuiet)}<p class="kept-note" role="status" data-kept-note>{keptNote}{#if recovery && setAsideText()}{" "}<button type="button" class="linkbtn" data-recover-try onclick={() => restoreSetAside() && location.reload()}>Try again</button> · <button type="button" class="linkbtn" data-rescue onclick={() => void downloadRescue(setAsideText() ?? "", "sse4-set-aside-campaign.json.gz")}>Download it</button> ·{/if} <button type="button" class="linkbtn" onclick={() => (keptNote = null)}>{recovery ? "Carry on fresh" : "OK"}</button></p>{/if}
    {#if session && ws.party?.flight}<FlightFollower {session} {ws}/>{/if}
    <div class="status" aria-label="Session">
      {#if partShows("status-line", desk, "seat")}<span>Seat: {session.seat.label}</span>{/if}
      <span class="kept">
        <span data-kept={savedAt ?? ""} data-keeping={keeping ? "" : undefined} title={saveProblem ?? "The campaign is kept in this browser after every change"}>{saveProblem ? "Not kept" : savedWords}</span>
      </span>
      {#if share}
        <TableStatus
          ondevice={() => void drive("this_device")}
          {share}
          {session}
          system={scene.system}
          title={scene.title}
          subjects={scene.subjects}
          landingUnsent={ws.screen === "surface" && !!lastLanding}
          {orbitUnsent}
          focus={ws.selection ?? undefined}
          {here}
          peek={hereNow}
          prepare={photographForSend}
          onswitchboard={() => void drive("screen", { screen: "switchboard" })}
          chip={desk !== "run"}
          party={ws.party ?? null}
          now={knownAt(ws)}
          onchange={() => (ws.revision++, ws.notePhysics())}
        />
      {/if}
      <!-- The engine's own numbers by depth (2.4): Science adds the device tier, Engine the kernel and the hashes. -->
      {#if depth !== "curious" && partShows("status-line", desk, "engine")}
        <span class="engine-line">
          {#if depth === "engine"}<span>kernel {status.kernel}</span>{/if}
          <span title="Measured capability tier of this device">tier {status.tier}</span>
          {#if depth === "engine"}
            <span title="State hash: {status.hash}" data-engine="state">state {status.hash.slice(0, 10)}</span>
            <span title="Pack stack hash: {status.stack}" data-engine="physics">physics {status.campaign ? "campaign" : "base"} {status.stack.slice(0, 8)}</span>
          {/if}
        </span>
      {/if}
    </div>
  {/if}
</div>

<SiteUpdate keep={keepNow} file={saveFile} />
{#if pageProblem}
  <div class="page-problem" role="alert" data-page-problem>
    <span>Something went wrong: {pageProblem}</span><ReportThis error={pageProblem} />
    <button type="button" class="page-problem-close" aria-label="Dismiss" onclick={() => (pageProblem = null)}>×</button>
  </div>
{/if}

{#if perfOn}
  <PerfReadout kernel={status.kernel} kernels={{ now: kernels, auto: kernelsAuto }} edge={session?.device()} from={() => moreBtn} onclose={() => (perfOn = false)} />
{/if}

<dialog bind:this={lensDialog} class="help seats-dialog" aria-label="Lens editor" onclose={() => (lensOpen = !!lensDialog?.open)}>
  {#if lensOpen && session}
    <LensPanel from={lens} {lenses} fieldsByKind={lensFields} kinds={lensKinds} onsave={saveLens} ondelete={deleteLens} />
  {/if}
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>

<dialog bind:this={compareDialog} class="help seats-dialog" aria-label="Compare">
  <h2>Control and changed</h2>
  {#if ws.branch}
    <p class="hint">The main line against <b>{ws.branch.label}</b>, at {ageWords(ws.now_yr, starsOf(scene))}. Set: changed on the branch. Follows: derived from what was set.</p>
    {#if differences.length}
      <table class="diff">
        <thead><tr><th scope="col">Body</th><th scope="col">Value</th><th scope="col">Main line</th><th scope="col">What if</th><th scope="col"></th></tr></thead>
        <tbody>
          {#each differences as d (d.address + d.field)}
            <tr data-diff={d.field}><th scope="row">{d.label}</th><td>{d.field_label}</td><td>{d.before}</td><td>{d.after}</td><td class="how">{d.how === "set" ? "set" : "follows"}</td></tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p>No differences yet. Edit on the chart or a card; the edits go to the what-if.</p>
    {/if}
    <p class="row"><button type="button" onclick={() => void drive("what_if", { does: "keep" })} disabled={!ws.branch.edits.length}>Keep it</button> <button type="button" onclick={() => void drive("what_if", { does: "drop" })}>Throw away</button></p>
  {/if}
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>

<dialog bind:this={agentsDialog} class="help seats-dialog" aria-label="Agents" onclose={() => ((agentsOpen = !!agentsDialog?.open), agentsOpen || ((describing = null), (asking = null), (tarsAsking = null)))}>
  {#if agentsOpen}<AgentsPanel tars={tarsHost} orac={oracHost} minerva={minervaHost} describe={describing} ask={asking} tarsAsk={tarsAsking} />{/if}
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>

<dialog bind:this={makeDialog} class="help make-dialog" aria-label="Make a system" onclose={() => (makeOpen = !!makeDialog?.open)}>
  {#if makeOpen && session}<MakeSystem {session} packs={ownSystems} onpack={(id) => void drive("pack_system", { id })} start={makeStart} file={makeFile} view={ws.view} onview={setView} onadopted={(sys, note, hash) => (adopted(sys, note, hash), sys[0] && (makeDialog?.close(), void drive("show_system", { system: sys[0].system })))} context={{ mark: (s) => symbols.marker().mark(subjectOf(s)), symbology: symbols, styles: styleHost }} />{/if}
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>

<dialog bind:this={freshDialog} class="help seats-dialog" aria-labelledby="fresh-title" data-fresh>
  <h2 id="fresh-title">Start fresh</h2>
  <p class="hint">An alpha aid. This browser remembers your choices and your campaign between visits, so a new build can open looking as you left it.</p>
  {#if freshWhich === "settings"}
    <p role="alert">This forgets your remembered choices: view style, desk, depth, lenses, light, sound, theme and skipping the start sheet. Your campaign, where you were in it, and agent keys stay.</p>
    <p class="row"><button type="button" data-fresh-settings onclick={freshSettings}>Reset settings</button> <button type="button" onclick={() => (freshWhich = null)}>Back</button></p>
  {:else if freshWhich === "everything"}
    <p role="alert">This forgets everything SSE4 keeps in this browser: the campaign and any worlds you made or changed in it, a set-aside copy, installed packs, your settings and your agent keys. It cannot be undone. Download a backup first to keep the campaign.</p>
    <p class="row"><button type="button" onclick={() => saveFile()}>Download a backup</button> <button type="button" data-fresh-everything onclick={freshEverything}>Clear everything</button> <button type="button" onclick={() => (freshWhich = null)}>Back</button></p>
  {:else}
    <p class="row"><button type="button" onclick={() => (freshWhich = "settings")}>Reset settings… <small>keeps your campaign</small></button></p>
    <p class="row"><button type="button" onclick={() => (freshWhich = "everything")}>Clear everything… <small>campaign too</small></button></p>
  {/if}
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>

<dialog bind:this={publishDialog} class="help seats-dialog" aria-label="Publish to Explorers" data-publish-dialog onclose={() => publishSheet.open && void drive("publish_close")}>
  {#if publishSheet.open}<Publish sheet={publishSheet} {drive} />{/if}
</dialog>
<dialog bind:this={lackDialog} class="help seats-dialog" aria-labelledby="lack-title" data-postcard-lacks onclose={() => (lacking = null)}>
  {#if lacking}
    {@const w = lacksWords(lacking.card, lacking.lacks)}
    <h2 id="lack-title">{w.title}</h2>
    <p>{w.words}</p>
    {#if lackWhy}<p role="alert">{lackWhy}</p>{/if}
    <p class="row"><button type="button" data-lacks-put disabled={putting} onclick={() => void drive("postcard_lacks", { answer: "put" })}>{putting ? "Putting it there…" : w.put}</button> <button type="button" data-lacks-go disabled={putting} onclick={() => void drive("postcard_lacks", { answer: "without" })}>Go without it</button> <button type="button" disabled={putting} onclick={() => void drive("postcard_lacks", { answer: "stay" })}>Stay here</button></p>
  {/if}
</dialog>
<dialog bind:this={deviceDialog} class="help seats-dialog" aria-labelledby="this-device-title" data-this-device>
  {#if deviceOpens}{#key deviceOpens}<ThisDevice save={keepNow} added={startOpen ? null : addedPacks()} onadd={addKept} />{/key}{/if}
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>
<dialog bind:this={campaignDialog} class="help seats-dialog" aria-label="Campaign">
  <h2>Campaign</h2>
  <p class="hint">{saveProblem ?? `The campaign is kept in this browser after every change (${savedWords.toLowerCase()}). Save it as a file to keep a copy, move it to another device or hand it on.`}</p>
  <p class="row"><button type="button" onclick={() => saveFile(notesTravel)}>Save campaign</button> <label><input type="checkbox" data-notes-travel bind:checked={notesTravel} /> Include GM notes <small>if this file is published, other GMs who open it see your notes; players never do</small></label></p>
  <p class="row"><button type="button" data-publish-campaign onclick={() => void drive("publish", { pick: "campaign" })}>Publish to Explorers…</button> <small>share it on Explorers for other GMs; you choose what goes</small></p>
  <h3>Open a file</h3>
  <p class="hint">Any file: a saved campaign, a clip, a pack, a Star System Explorer 3 save, or a Universe Sandbox or SpaceEngine file. SSE4 looks inside and says what it is. You can also drop a file anywhere on the chart room.</p>
  <label class="row">File <input type="file" data-open-file onchange={pickFile} /></label>
  {#if given}
    <div class="opened" data-opened={given.sniffed.kind}>
      {#if given.from}<p class="hint" data-from-explorers>From Explorers: <b>{given.from.source.title}</b>{creditWords(given.from.source.creditChain) ? `. ${creditWords(given.from.source.creditChain)}` : ""}. Its bytes match the listing.</p>{/if}
      <p><b>{given.name}</b>: {given.sniffed.what}</p>
      {#if given.sniffed.kind === "v4-campaign"}
        {#if offered?.save}
          <p data-offered={offered.save.saved_at}><b>{offered.save.title}</b>, kept {new Date(offered.save.saved_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}: {savedEvents(offered.save)} events. Save the campaign open now first if you want to keep it; players' screens reload into the opened one.</p>
          <p class="row"><button type="button" onclick={openOpened}>Open it</button></p>
        {:else if offered}
          <p role="alert" data-offered-problem>{offered.name} cannot be opened here: {offered.problems.join("; ")}.<ReportThis error={`Opening a campaign file: ${offered.problems.join("; ")}`} /></p>
        {/if}
      {:else if given.sniffed.kind === "v4-postcard"}
        <p class="row"><button type="button" data-open-postcard onclick={openOpened}>Open the postcard</button></p>
      {:else if given.sniffed.kind === "v4-clip"}
        <p class="row"><button type="button" onclick={openOpened}>Paste it on the chart</button></p>
      {:else if given.sniffed.kind === "v3-save"}
        <p class="row"><button type="button" data-bring-v3 onclick={openOpened}>Bring it in</button></p>
      {:else if given.sniffed.kind === "pack"}
        {#if needSheet}
          {@const needed = choiceOf("needed")}
          {@const newest = choiceOf("newest")}
          {@const newestDiffers = !!newest?.plan.packs.length && JSON.stringify(newest.plan.packs.map((p) => p.id + p.version)) !== JSON.stringify(needed?.plan.packs.map((p) => p.id + p.version) ?? [])}
          <div class="needs" data-needs>
            {#if needSheet.busy && !needSheet.sheet && !needSheet.rows.length}<p class="hint">It needs other packs. Asking Explorers which it has…</p>{/if}
            {#if needSheet.rows.length}
              <p><b>{(given.sniffed.doc as PackDoc).id} needs:</b></p>
              <ul class="hint">{#each needSheet.rows as r (r.id)}<li data-needs-row={r.id} data-needs-met={r.met ? "yes" : "no"}>{needRowWords(r)}</li>{/each}</ul>
            {/if}
            {#if needSheet.sheet}
              {#each needSheet.sheet.fit.missing as m (m.id + m.range)}<p role="alert" data-needs-missing={m.id}>{m.id} {m.range}, needed by {m.neededBy}: {m.why}</p>{/each}
              {#if needSheet.sheet.fit.cut || needSheet.sheet.newest.cut}<p class="hint">Explorers' answer stopped at its limit of 32 packs or 8 levels, so it may not be complete.</p>{/if}
              {#if needSheet.docs}
                <p data-needs-words>Fetched {needSheet.docs.length} {needSheet.docs.length === 1 ? "pack" : "packs"} ({needSheet.chose === "newest" ? "the newest versions" : "the versions it needs"}), and every file matches its listing.</p>
                {#if needSheet.auto}<p class="hint" data-needs-auto>Fetched without asking, as you chose on this device. <button type="button" class="linkbtn" data-needs-ask-again onclick={askNeedsAgain}>Ask me next time</button></p>{/if}
              {:else if needed?.plan.packs.length || newestDiffers}
                <p class="hint">{(needed?.plan.packs.length ? needed : newest)?.plan.kept ? "Should it add them from this device?" : "Should it get them from Explorers?"}</p>
                <ul class="hint">{#each (needed?.plan.packs.length ? needed.plan.packs : newest?.plan.packs ?? []) as p (p.id)}<li data-needs-pack={p.id}>{p.id} {p.version}{p.maker ? `, by ${p.maker.name}` : ""}, {p.licence ?? "no licence given"}, {p.price === "free" ? "free" : p.price}, {bytesWords(p.byteSize)}{p.listed ? "" : ", withdrawn from Explorers by its maker"}</li>{/each}</ul>
                {#if newestDiffers && needed?.plan.packs.length}<p class="hint" data-needs-newest-list>The newest instead: {newest!.plan.packs.map((p) => `${p.id} ${p.version}`).join(", ")}.</p>{/if}
                <p class="row">
                  {#if needed?.plan.packs.length}<button type="button" data-needs-fetch disabled={needSheet.busy} onclick={() => fetchNeeds("needed")}>{needSheet.busy && needSheet.chose === "needed" ? "Fetching…" : `Get the versions it needs (${bytesWords(needed.plan.totalBytes)})`}</button>{/if}
                  {#if newestDiffers}<button type="button" data-needs-newest disabled={needSheet.busy} onclick={() => fetchNeeds("newest")}>{needSheet.busy && needSheet.chose === "newest" ? "Fetching…" : `Get the newest (${bytesWords(newest!.plan.totalBytes)})`}</button>{/if}
                </p>
                <label class="hint"><input type="checkbox" data-needs-dont-ask bind:checked={needsDontAsk} /> Don't ask next time: do the same whenever a pack needs others</label>
              {/if}
            {/if}
            {#if needSheet.why}<p role="alert" data-needs-problem>{needSheet.why}<ReportThis error={needSheet.why} /></p>{/if}
            {#if needSheet.suggests.length}<p class="hint">It also suggests {needSheet.suggests.join(", ")}; those are not fetched.</p>{/if}
          </div>
        {/if}
        {#if needsWaiting}<p class="hint" data-needs-waiting>Once it has the packs it needs, the kernel checks it here.</p>
        {:else if !packCheck}<p class="hint">Checking it with the kernel…</p>
        {:else if packCheck.ok}
          <p data-pack-check>The kernel accepts it. It would change {packCheck.changes.length} {packCheck.changes.length === 1 ? "value" : "values"} on this chart{packCheck.changes.length ? `, such as ${packCheck.changes.slice(0, 3).map((c) => c.label).join(", ")}` : ""}.</p>
          {#if packCheck.report}<p data-pack-report={packCheck.report.pack}>It brings {reportWords(packCheck.report)}{packCheck.report.sources.length ? `, citing ${packCheck.report.sources.map((x) => x.text).slice(0, 2).join(" and ")}${packCheck.report.sources.length > 2 ? " and more" : ""}` : ""}.</p>{/if}
          {#if packNote}<p role="status">{packNote}</p>{#if givenSystems.length}<p class="row" style="display: flex; flex-wrap: wrap; gap: 10px" data-added-systems>{#each givenSystems as x (x.id)}<button type="button" onclick={() => (campaignDialog?.close(), void drive("pack_system", { id: x.id }))} data-go-system={x.id}>Go to {x.title}</button>{/each}</p>{/if}{:else}<p class="row"><button type="button" onclick={openOpened}>{heldHere ? `Replace ${heldHere.version} with ${(given.sniffed.doc as PackDoc).version}${needSheet?.docs?.length ? `, and add the ${needSheet.docs.length} it needs` : ""}` : needSheet?.docs?.length ? `Add it and the ${needSheet.docs.length} it needs` : "Add it to this campaign"}</button></p>{/if}
        {:else}<p role="alert" data-pack-problem>It cannot be added: {packCheck.problems.join("; ")}.<ReportThis error={`Adding a pack: ${packCheck.problems.join("; ")}`} /></p>{/if}
      {:else if given.sniffed.kind === "other-app"}
        <p class="row"><a class="linkbtn" href={CONVERTER_URL} target="_blank" rel="noopener">Open the converter</a></p>
      {/if}
    </div>
  {/if}
  <OldScreens value={oldScreens.now} onchange={(c) => void drive("old_screens", oldScreensArgs(c))} />
  <h3>Films</h3>
  <p class="row"><label><input type="checkbox" checked={speedMarks.on} onchange={(e) => void drive("speed_marks", { on: e.currentTarget.checked })} data-speed-marks /> Show how fast a film is running (×2, ×5) in its corner, here and on players' screens</label></p>
  {#if session && ws.tags}
    <h3>Tag groups</h3>
    <p class="hint">Untick the ones you are not interested in: they appear nowhere, here or on players' screens. Nothing else changes, and a flow that starts on one of their tags still runs.</p>
    <TagGroups read={ws.tags} {session} disabled={deskTries(ws.desk)} />
  {/if}
  <h3>New campaign</h3>
  <p class="hint" data-universe>This campaign's universe is {ROOT}{universe.id === SAMPLE_UNIVERSE.id ? ", the sample" : ""}, made from the seed “{universe.seed}”. The same seed always makes the same universe.</p>
  {#if confirmFresh}
    <p role="alert">This forgets the campaign kept in this browser. Save campaign first to keep a copy.</p>
    <p class="row"><label>Seed <input type="text" bind:value={newSeed} placeholder="empty for a fresh one" data-new-seed /></label></p>
    <p class="row"><button type="button" data-new-universe onclick={() => startFresh(true)}>A universe of its own</button> <button type="button" onclick={() => startFresh(false)}>{SAMPLE_TITLE} as shipped</button> <button type="button" onclick={() => (confirmFresh = false)}>Keep it</button></p>
  {:else}
    <p class="row"><button type="button" onclick={() => (confirmFresh = true)}>New campaign…</button></p>
  {/if}
  {#key campaignOpens}<YourData onbackup={() => saveFile()} report={diagnosticState} />{/key}
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>

<dialog bind:this={addDialog} class="help seats-dialog" aria-labelledby="add-title" data-add onclose={() => !addDialog?.open && ((addFor = null), (addShown = false), (ws.adding = null))}>
  {#if addFor && session && addShown}<AddHere {session} system={scene.system} host={addFor} orbits={addOrbits} at_au={ws.adding?.a_au ?? undefined} packs={stackPacks()} onadd={addClip} />{/if}
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>

<dialog bind:this={constructDialog} class="help seats-dialog" data-construct-dialog onclose={() => !constructDialog?.open && ((constructAt = null), ws.adding?.what === "construct" && (ws.adding = null))}>
  {#if constructAt && session}<AddConstruct {session} workspace={ws} place={constructAt} star={primaryOf(scene)?.label ?? scene.title} starAt={primaryOf(scene)?.address} onadded={constructAdded} />{/if}
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>

<dialog bind:this={clipDialog} class="help seats-dialog" aria-labelledby="paste-title" data-paste onclose={() => !clipDialog?.open && (pasted = null)}>
  {#if pasted}
    <h2 id="paste-title">Paste {pasted.words}</h2>
    <p>{pasted.placed.length === 1 ? "It" : `The ${pasted.placed.length} bodies`} would join {scene.title}, orbiting <b>{pasted.hostLabel}</b>{pasted.a_au !== undefined ? ` at ${Number(pasted.a_au.toPrecision(3))} AU, as copied` : ""}, at {ageWords(ws.now_yr, starsOf(scene))}.</p>
    {#if pasted.clip.source.site !== "sse4" || pasted.clip.source.creditChain.length}<p class="hint">From {pasted.clip.source.site}{pasted.clip.source.creditChain.length ? `, made by ${pasted.clip.source.creditChain.join(", then ")}` : ""}.</p>{/if}
    {#if pasted.missing.length}
      <p data-paste-missing>It was made with {pasted.missing.map((m) => (m.have ? `${m.id} ${m.version} (this campaign has ${m.have})` : `${m.id} ${m.version}`)).join(", ")}, not stacked here as made. Values {pasted.missing.length === 1 ? "that pack sets" : "those packs set"} would be stamped IMPOSSIBLE until {pasted.missing.length === 1 ? "it is" : "they are"} stacked.</p>
    {/if}
    {#if depth === "engine"}<ul class="engine" data-depth="engine">{#each pasted.placed as b (b.address)}<li>{b.label} ({b.kind}) at {b.address}</li>{/each}</ul>{/if}
    <p class="hint">It goes in as one change: one Undo takes the whole paste back.</p>
  {/if}
  <form method="dialog" class="paste-actions">
    <button type="button" class="primary" data-paste-place disabled={placing || !!ws.branch} onclick={placePaste}>{placing ? "Pasting…" : "Paste here"}</button>
    <button type="submit">Close</button>
  </form>
  {#if ws.branch}<p class="hint">A what-if is open: keep it or throw it away, then paste.</p>{/if}
</dialog>

<dialog bind:this={help} class="help" aria-labelledby="help-title" onclose={() => ((newsDot = unseenNews()), (reportsDot = moved(loadReports()).length > 0), (reportError = null))}>
  <HelpDoor bind:page={helpPage} context={reportContext} draft={ideaDraft} onstart={() => (help?.close(), void drive("start_sheet"))} onask={() => (help?.close(), void drive("agents"))} onsol={() => (help?.close(), void drive("sol"))} onyard={() => (help?.close(), void drive("screen", { screen: "ship-builder" }))} />
  <form method="dialog"><button type="submit">Close</button></form>
</dialog>

{#if objMenu && objMenuItems}{@const om = objMenu}<ObjectMenu target={om.target} menu={objMenuItems} at={om.at} from={om.from} kicker={om.kicker} onpick={(id) => void drive(`object.${id}`, { address: om.target.address })} ondesk={(d) => void drive("desk", { desk: d })} onclose={() => (objMenu = null)} />{/if}

<style>
  .page-problem {
    position: fixed;
    left: 12px;
    bottom: 12px;
    z-index: 50;
    max-width: min(560px, calc(100vw - 24px));
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 8px 10px;
    border-left: 3px solid var(--sse-accent);
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-size: 13px;
    box-shadow: 0 2px 8px rgb(0 0 0 / 25%);
  }
  .page-problem span {
    overflow-wrap: anywhere;
  }
  .page-problem-close {
    border: none;
    background: none;
    padding: 0 2px;
    height: auto;
    cursor: pointer;
    color: var(--sse-ink-muted);
  }
  :global(html, body) {
    margin: 0;
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
  }
  :global(*:focus-visible) {
    outline: 2px solid var(--sse-focus);
    outline-offset: 2px;
  }
  /* Tactility (handover/interface-style.md): every control answers a touch at once, quietly. */
  :global(button, select, [role="button"]) {
    transition:
    background-color var(--sse-motion-quick) var(--sse-ease),
    color var(--sse-motion-quick) var(--sse-ease),
    box-shadow var(--sse-motion-quick) var(--sse-ease),
    transform var(--sse-motion-quick) var(--sse-ease);
  }
  :global(button:not(:disabled):active) {
    transform: translateY(1px);
  }
  /* Basic-tier devices drop motion too (interface-style rule 8). */
  :global([data-tier="basic"] *) {
    --sse-motion-quick: 0ms !important;
    --sse-motion: 0ms !important;
  }
  @media (prefers-reduced-motion: reduce) {
    :global(*) {
      --sse-motion-quick: 0ms !important;
      --sse-motion: 0ms !important;
    }
  }
  .app {
    display: grid;
    /* The time tools may need two lines: the ruler grows for them, so they never cover the status line below. */
    grid-template-rows: 64px minmax(0, 1fr) minmax(96px, auto) 28px;
    height: 100vh;
    height: 100dvh;
    overflow: hidden;
  }
  /* The one frame (UF1): the time bar is one row, so the picture gets the rest. */
  .app[data-framed]:not([data-filled]) {
    grid-template-rows: 64px minmax(0, 1fr) auto 28px;
  }
  /* Fill the screen (TM9a): the picture alone. The bar waits above the top edge and slides in while the pointer is there. */
  .app[data-filled] {
    grid-template-rows: minmax(0, 1fr);
  }
  /* The bar is out of the flow and the ruler and status are gone, so the stage takes the one row. */
  .app[data-filled] > .middle,
  .app[data-filled] > .problem {
    grid-row: 1;
  }
  .app[data-filled] > .bar {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 64px;
    z-index: 40;
    transform: translateY(-100%);
    transition: transform var(--sse-motion-short, 160ms) ease-out;
  }
  .app[data-filled][data-peek] > .bar {
    transform: none;
  }
  .app[data-filled] > .area-ruler,
  .app[data-filled] > .status,
  .app[data-filled] :global([data-chart-overlay]),
  .app[data-filled] :global([data-words-line]),
  .app[data-filled] :global([data-camera-bar]),
  .app[data-filled] :global([data-picture-notes]),
  .app[data-filled] :global([data-fill-hides]),
  .app[data-filled] :global(.area-card) {
    display: none;
  }
  .fill-edge {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 8px;
    z-index: 39;
  }
  .next-card {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 60;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    border: var(--sse-line) solid var(--sse-ink);
  }
  .fill-note {
    position: fixed;
    top: 16px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 38;
    margin: 0;
    padding: 6px 12px;
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    font-size: 13px;
    pointer-events: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .app[data-filled] > .bar {
      transition: none;
    }
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 14px;
    border-bottom: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground);
    min-width: 0;
  }
  /* The steps above the place in view are quiet; the ones below it are the way back to where the GM was. */
  /* The name keeps its room: the steps above it give way first, then the list beside it. */
  /* Above a system the name is the chart's own ("The cosmic web, 200 Mpc across"): it gives way only after the trail. */
  /* Narrower: the far steps say it in a word; narrower still, only the step above shows. */
  .barbtn {
    height: 32px;
    padding: 0 14px;
    white-space: nowrap;
    border: var(--sse-line) solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 13px;
    cursor: pointer;
  }
  .barbtn:hover,
  .barbtn[aria-expanded="true"] {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .more {
    position: relative;
  }
  .menu {
    position: absolute;
    right: 0;
    top: calc(100% + 6px);
    z-index: 40; /* over the readouts and panels (the performance card is 30): an open menu is always on top */
    display: flex;
    flex-direction: column;
    min-width: 200px;
    padding: 6px 0;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    box-shadow: var(--sse-card-shadow);
    animation: menu-in var(--sse-motion) var(--sse-ease);
    transform-origin: top right;
  }
  @keyframes menu-in {
    from {
      opacity: 0;
      transform: translateY(-4px) scale(0.97);
    }
  }
  .menu button {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    text-align: left;
    font: inherit;
    font-size: 14px;
    padding: 8px 16px;
    border: 0;
    background: none;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .menu button:hover {
    background: var(--sse-ground);
  }
  .menu button[aria-pressed="true"] {
    color: var(--sse-accent-ink);
  }
  .menu .ask-more,
  .menu .undo-more {
    display: none;
  }
  .menu small {
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .menu kbd {
    font-family: var(--sse-font-mono);
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  /* The picture takes the width: the ways of looking live in each level's list on the level line (UF1b, 17.1). */
  .middle {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
  }
  /* Where the picture stays while one level's view gives way to the next (UR4b): over the picture, under the tools. */
  .between {
    position: absolute;
    z-index: 1;
    overflow: hidden;
    touch-action: none;
  }
  /* When the bar is full the kicker gives way first, then the place's name ends in "…"; nothing overlaps. */
  .kicker {
    min-width: 0;
    /* A little room beside the level line, which takes the rest. */
    flex: 0 1 200px;
    font-size: 12px;
    color: var(--sse-ink-muted);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .kicker.gone {
    visibility: hidden;
  }
  .whatif {
    display: inline-flex;
    gap: 10px;
    align-items: center;
  }
  .kept {
    display: inline-flex;
    gap: 8px;
    align-items: center;
  }
  .kept-note {
    position: fixed;
    left: 24px;
    bottom: 40px;
    z-index: 5;
    margin: 0;
    max-width: min(560px, calc(100vw - 48px));
    padding: 8px 12px;
    font-size: 13px;
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-accent);
    color: var(--sse-ink);
  }
  /* The name, pressed, opens the list of the campaign's systems (the list is the name's own, laid over it unseen). */
  .whatif b {
    color: var(--sse-accent-ink);
    font-weight: normal;
  }
  .help .hint {
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .diff {
    border-collapse: collapse;
    font-size: 13px;
    margin: 8px 0;
  }
  .diff th,
  .diff td {
    text-align: left;
    padding: 4px 12px 4px 0;
    border-bottom: var(--sse-line) solid var(--sse-rule);
    font-weight: normal;
  }
  .diff td:nth-child(3),
  .diff td:nth-child(4) {
    font-family: var(--sse-font-mono);
  }
  .diff .how {
    color: var(--sse-ink-muted);
    font-size: 11px;
  }
  /* Depth sits in the bar on a wide screen and in More otherwise (design 2.4 and board 4). */
  .depth-bar :global(.seg button) {
    height: 32px;
    padding: 0 10px;
    font-size: 12px;
  }
  /* More carries the dial at every width (UF1b: the level line takes the bar, so the bar's dial shows only when very wide). */
  .depth-more {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 16px;
    border-bottom: var(--sse-line) solid var(--sse-rule);
  }
  .view-more {
    white-space: nowrap;
  }
  .depth-more .depth-k {
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .menu .depth-more :global(.seg button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 36px;
    padding: 0 10px;
    font-size: 12px;
  }
  /* The level line takes the bar's width (UF1b): the dial sits there only on a very wide screen. */
  @media (max-width: 1799px) {
    .depth-bar {
      display: none;
    }
    .lens-k,
    .kicker {
      display: none;
    }
    /* Named through the bar, so the plain rule further down doesn't undo it. */
    .bar .lens select {
      max-width: 128px;
    }
  }
  /* A small tablet: the seat's list and the gaps give way, so the line keeps clear of Find beside the Big screen button (CN1). */
  @media (min-width: 761px) and (max-width: 900px) {
    .bar {
      gap: 6px;
    }
    .bar .lens select {
      max-width: 84px;
    }
  }
  .lens {
    display: flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .lens select {
    height: 32px;
    max-width: 180px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 13px;
  }
  .fill {
    position: absolute;
    inset: 0;
  }
  .area-ruler .fill {
    position: relative;
    height: 100%;
  }
  /* The cutaway sits between the tools and the card instead of under them. */
  /* A screen with no card is a page: its one view scrolls in the stage. */
  /* The view controls (rule 12): always at the top of the stage, beside the tools, on every diagram. */
  /* Below the view controls however many rows they wrap to (their measured height). */
  .area-ruler {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    border-top: var(--sse-line) solid var(--sse-ink);
    min-width: 0;
  }
  .ruler-view {
    min-width: 0;
  }
  .ruler-side {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 6px;
    max-width: 340px;
    padding: 6px 18px;
    border-left: var(--sse-line) solid var(--sse-rule);
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .ruler-side .whatif {
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .ruler-side .note {
    flex-basis: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--sse-ink);
  }
  .ruler-side .motion-say {
    font-size: 11px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .ruler-side .motion-say[data-motion="plausible"] {
    font-style: italic;
  }
  .strip {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px 14px;
    align-items: center;
  }
  .engine-line {
    margin-left: auto;
    display: inline-flex;
    gap: 14px;
    opacity: 0.75;
  }
  .linkbtn {
    color: var(--sse-accent);
    font: inherit;
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;
  }
  .status {
    display: flex;
    gap: 16px;
    align-items: center;
    padding: 0 24px;
    border-top: var(--sse-line) solid var(--sse-rule);
    background: var(--sse-ground-raised);
    font-family: var(--sse-font-mono);
    font-size: 11px;
    color: var(--sse-ink-muted);
    white-space: nowrap;
    overflow: hidden;
  }
  .problem {
    padding: 48px 24px;
    max-width: 640px;
  }
  .problem h2 {
    font-family: var(--sse-font-display);
  }
  .help {
    max-width: 600px;
    width: calc(100vw - 32px);
    box-sizing: border-box;
    border: var(--sse-line) solid var(--sse-ink);
    box-shadow: var(--sse-card-shadow);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    padding: 20px 24px;
  }
  .seats-dialog {
    max-width: 640px;
    width: calc(100vw - 32px);
  }
  /* The base maker's picture and floor plan want room. */
  .seats-dialog:has(:global([data-base-maker])) {
    max-width: 920px;
  }
  .make-dialog {
    box-sizing: border-box;
    max-width: 1040px;
    width: calc(100vw - 32px);
    max-height: calc(100vh - 32px);
  }
  .make-dialog form[method="dialog"] {
    margin-top: 12px;
  }
  .seats-dialog form[method="dialog"] {
    margin-top: 16px;
  }
  .paste-actions {
    display: flex;
    gap: 10px;
  }
  .paste-actions .primary {
    background: var(--sse-ink);
    color: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink);
    padding: 6px 14px;
    font: inherit;
    cursor: pointer;
  }
  .paste-actions .primary:disabled {
    opacity: 0.5;
    cursor: progress;
  }
  .quiet {
    color: var(--sse-ink-muted);
  }
  .news-dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 6px;
    border-radius: 50%;
    background: var(--sse-accent);
    vertical-align: middle;
  }
  .help::backdrop {
    background: rgba(0, 0, 0, 0.25);
  }
  .help button {
    height: 40px;
    padding: 0 16px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-on-ink);
    font-family: var(--sse-font-body);
  }
  /* Phone: the same card and ruler without the wide chart (H8.5). */
  @media (max-width: 760px) {
    /* What is scrolled into view stops a finger's margin above the stuck ruler, never under it or flush on it. */
    :global(html) {
      scroll-padding-bottom: calc(var(--sse-ruler-h, 0px) + 16px);
    }
    /* Rows sit at the top and keep their own heights. With the grid's default stretch, a page shorter than the screen
       (a screen whose content is still on its way, such as Look up before its lists arrive) shared the spare height out
       among every row, so the rail, the view controls and the status line each grew by tens of pixels and shrank
       back the moment the content came, moving everything below them under a finger mid-tap (the walk on CI, 6 Dec
       2026: "look up an element" took 3 presses as the search box jumped 44 px up). */
    .app {
      grid-template-rows: auto auto auto auto auto;
      align-content: start;
      height: auto;
      min-height: 100dvh;
      overflow: visible;
    }
    .bar {
      gap: 10px;
      padding: 0 12px;
    }
    /* The header holds the place line, the lens, the mode switch, Ask and More; the place line gives way first. */
    /* The name gives way first on a phone (the desktop rule keeps it whole and shrinks the far steps). */
    .lens {
      flex: 0 1 auto;
      min-width: 56px;
    }
    .lens select {
      width: 100%;
      max-width: 72px;
      height: 44px;
    }
    /* The narrowest phones keep the place, the desk and More; "See as" waits for a wider screen. */
    @media (max-width: 370px) {
      .lens {
        display: none;
      }
    }
    /* The desk switch stays whole on a phone (design 4), only tighter. */
    .bar :global(.seg button) {
      height: 44px;
      padding: 0 9px;
      font-size: 12px;
    }
    .barbtn {
      height: 44px;
      padding: 0 10px;
    }
    /* Ask moves into More on a phone, so the place line keeps room for its name. */
    .barbtn.ask {
      display: none;
    }
    .menu .ask-more,
    .menu .undo-more {
      display: flex;
    }
    .lens-k,
    .kicker {
      display: none;
    }
    .middle {
      display: contents;
    }
    /* The row scrolls; nothing in it is squeezed (a squeezed group once ran "Life" into "Route to here"). */
    /* The view controls sit over the chart they set, one row, labels dropped. */
    /* Tool screens (symbols, styles, packs...) scroll in a taller window; the flow editor and the Body view flow with the page. */
    .area-ruler {
      position: sticky;
      bottom: 0;
      z-index: 2;
      min-width: 0;
      overflow-x: clip;
      grid-template-columns: minmax(0, 1fr);
      background: var(--sse-ground);
    }
    /* The ruler takes the height it needs on a phone, so it never runs over the time tools below it. */
    .area-ruler .fill {
      height: auto;
    }
    .ruler-side {
      max-width: none;
      flex-direction: row;
      flex-wrap: wrap;
      /* From the left, not centred: "As measured" lands late, and in a centred row it slid Look ahead 42 px from under a
         tap (27 Dec 2026, CI). */
      justify-content: flex-start;
      padding: 4px 12px 6px;
      border-left: 0;
      border-top: 1px solid var(--sse-rule);
    }
    .status {
      flex-wrap: wrap;
      gap: 4px 12px;
      padding: 6px 12px;
    }
    /* On a phone the level line is its own row under the bar, scrolling sideways (17.9; on Play, with Out and In: the
       stepper, three desks design section 8). */
    /* A level in the one frame (UF5) is the whole screen, never a page to scroll: the picture takes what is left. */
    .app[data-framed]:not([data-filled]) {
      display: flex;
      flex-direction: column;
      height: 100dvh;
      min-height: 0;
      overflow: hidden;
    }
    .app[data-framed]:not([data-filled]) > :global(*) {
      flex: none;
    }
    .app[data-framed]:not([data-filled]) > .middle {
      display: grid;
      flex: 1 1 0;
      min-height: 0;
    }
    .app[data-framed] .ruler-side {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      white-space: nowrap;
    }
    .app[data-framed] .ruler-side > :global(*) {
      flex: none;
      flex-wrap: nowrap;
    }
    .app[data-framed] .status {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .app > .bar {
      flex-wrap: wrap;
      row-gap: 0;
      padding-top: 6px;
      min-height: 56px;
    }
    .app > .bar :global(.place) {
      order: 10;
      flex: 1 0 100%;
      padding-top: 4px;
      border-top: 1px solid var(--sse-rule);
    }
  }
</style>
