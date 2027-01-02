// Renderer packages (H8.1, SSE4-surfaces-and-rendering.md). Frames and the
// camera-relative rule are plain f64 code here; the GPU wrapper loads three.js
// only when a view asks for it, so pages without 3D never fetch it.
export { tree, pathTo, relative, basis, project, projectExact, projectFlattened, rebase, frameFor } from "./frames.ts";
export type { Vec3, FrameNode, Tree, Camera, Pixel } from "./frames.ts";
export type { Gpu, GpuDots, GpuHalo, GpuItem, GpuLight, GpuRing, WireDraw, WireShape } from "./gpu.ts";
export * from "./wire-look.ts";
export { ballPlace, byItsStar, cableWay, dockPlace, formAnchor, formLight, formMeshes, logHeight, nightsOf, onLogScale, ringAt as formRingAt, shellRadius, standsAt, type FormDraw, type FormMesh, type FormPart } from "./forms.ts";
export type { GpuForm } from "./gpu-forms.ts";
export { canHaveGround, groundPicture, type GroundPicture } from "./built-ground.ts";
export { cloudMeter, cloudNoise, dustOrder, GALAXY_BANDS, GALAXY_CLOUDS, GALAXY_SHAPES, galaxyLightCloud, galaxyLightWords, lightFacePicture, TELESCOPE, telescopeColour } from "./galaxy-light.ts";
export type { GalaxyBand, GalaxyLightCloud } from "./galaxy-light.ts";
export { galaxyLightCloudOff } from "./galaxy-light-runner.ts";
export * from "./torn-marks.ts";
export { makeDissolve, type Dissolve } from "./dissolve.ts";
export { turnedBy } from "./turned.ts";
export { movingGalaxy, MOTION, takenFrom, turnedAt, TAILS, tailShares, tailShown, tailsShow, restMoment, TIDAL, tidalAt, tidalShown, tidalStars, satelliteAt, starAt, strandThen, type MovingGalaxy, type MovingLights, type MovingTails, type LitAt } from "./galaxy-motion.ts";
export { besideHeavy, columnLight, faintLight, longerFor, wholeDwarfs } from "./multi-exposure.ts";
export { cubeEdges, densityLevel, galaxyLight, mixCss, SPACE_CSS, SPACE_MARK_CSS, webGlow, webLights, webParcelLevels, webParcelPlaces, webParcels, WEB_DARK_GLOW, WEB_DENSITY_LEVELS, WEB_LEVEL_INK, WEB_LEVELS, WEB_KINDS, WEB_MARKS, webMarks, WEB_LIGHT_K, WEB_LIGHT_SHOW, webThreads } from "./web-cube.ts";
export type { WebCubeData, WebGalaxyData, WebKind, WebLightGroup } from "./web-cube.ts";
export { FAR_EXPOSURE, FAR_SHAPES, farAxes, farLonger, farGalaxies, farLight, farParts, movedGalaxies, PROFILE, type FarGalaxies } from "./galaxies-far.ts";
export { longTimeWords, webGlowMeter, webLightCloud, WEB_GLOW, WEB_GLOW_REFS, type WebLightCloud } from "./web-light.ts";
export { lifeLayer, readGas, sliceDepth, strandCloud, strandMeter, WEB_STRANDS, WEB_STRANDS_REFS, WEB_LIFE, type Slab, type StrandCloud, type StrandLayer } from "./web-strands.ts";
export { r200Mpc, unitColour, webLensLight, WEB_LENS, WEB_LENS_REFS, type WebLens, type WebLensLight } from "./web-lenses.ts";
export type { LightCloud } from "./gpu-light-cloud.ts";
export { NEAR, nearVolumes, widths, type NearVolumes, type VolumeKind } from "./near-volumes.ts";
export { GIVEN, keptShare, softVolumes, splitVolume, widest, type LiveVolume, type SoftVolume, type Looking, type SplitLook, type VolumeRoots, type VolumeSource } from "./soft-volumes.ts";
export { VOLUME_TILE, volumeTile } from "./volume-tile.ts";
export { spotCloud, type GlowSpot } from "./glow-spots.ts";
// V10a: True in the system view, each world wrapped in its own surface.
export { equirect, infraredSoft, starCss, thermalGrey, THERMAL_DECADES, THERMAL_IR_M, trueSurface } from "./true-look.ts";
export type { TrueTexture } from "./true-look.ts";
// R1 to R3, R6: air in True (clouds, hazes, giants from their cloud decks), true-air.ts.
export { flowAtWidth, flowFace, gasAbove, gasInFront, gasTint, readAirTiles, readCloudDecks, readCloudRows, readTrueAir, readTrueFace, readRoughAir, readRoughFace, readGasAbsorb, withGasAbsorb, sheetColours, CLOUD_ROW_NAMES, trueGiant, withAir, AIR_REFS, type AirFlow, type AirLook, type FaceReader, type FlowStorm } from "./true-air.ts";
export { decksAreFor, type CloudDecks } from "./cloud-cover.ts";
// VP-A3: the air's look-up tables (Hillaire 2020) for its rim and terminator in True.
export { airLuts, airShapeOf, AIR_LUT_REFS, type AirLuts, type AirShape } from "./air-luts.ts";
// GU1: the sky and light at the ground on the shared tables, with the dust in the air at the site.
export { adaptedExposureIn, adaptedExposureView, airlessCaveExposure, sunLux, viewLooks, discRadiance, CORONA_WHITE_AT, holdCorona, holdDisc, holdWorld, trueDisc, sunThrough, groundAir, hazeAt, grainPhase, GROUND_AIR_REFS, type GroundAir, type ViewSample } from "./ground-air.ts";
export { AUTO_DIM_FLOOR, AUTO_RANGE, CAMERA_REFS, centreWeight, meterLuminance, type MeterLook } from "./camera.ts";
// VP3 part 5: bare ground in its measured colour (data sheet reflectance rows, kernel SW1 maturity), ground-optics.ts.
export { bandsOf, groundReflectance, groundRowsOf, readGroundOptics, reflectanceAt, withGround, withGroundSteps, GROUND_BANDS_NM, GROUND_ROWS, type GroundOptics, type GroundRowNames, type MatterReader, type ReflectanceTable } from "./ground-optics.ts";
// A sea coloured by its own liquid's optics from the kernel (Alex 6 Dec, "Liquid may not be blue!"), liquid-optics.ts.
export { liquidOf, liquidSeaOptics, withLiquid } from "./liquid-optics.ts";
// TA6: a world flattened by its spin (Darwin-Radau flow), true-shape.ts.
export { flattenScale, surfaceToward, readTrueShape, towardBasis, SHAPE_FLOW, type ShapeReader, type TrueShape } from "./true-shape.ts";
// V10f: rings and belts in True, from the universe's ring and belt data.
export { BELT_DUST, beltAt, beltHaze, beltParticles, kernelProfile, poleOf, RING_FALLBACK, RING_LOOK_SCALE, ringLook, ringProfile } from "./rings.ts";
export type { BeltParticle } from "./rings.ts";
export type { KernelRing, RingBand, RingLookData, RingPhase, RingProfile } from "./rings.ts";
// R1: render recipes, the pass library, the governor and the globe runtime.
export { checkRecipe, plan, estimateMs, pickRecipe, bestTier, maxLevel, stepsFrom, TIER_ORDER, DEFAULT_BUDGET_MS, withGrid } from "./recipe.ts";
export type { RecipeDoc, RecipePass, PassSpec, PassCost, Knob, DegradeStep, Plan, RecipeCheck } from "./recipe.ts";
export { Governor, badge } from "./governor.ts";
export type { Badge, GovernorOptions, GovernorMove } from "./governor.ts";
export { LIBRARY } from "./passes.ts";
export { mountGlobe, airRender, deviceReadout, measureAgain, passShares, quality, setQuality, TRUE_RELIEF } from "./runtime.ts";
export { isPhone } from "./device.ts";
// VP4 part 2b, VP5: one quality controller per True view (placement, governor, heat, sharpen at rest).
export { TrueRun, type TrueSettings, type TrueStatus } from "./true-run.ts";
export { REST_FRAMES, RestClock, restJitter, type RestState } from "./still.ts";
// VP4: the speed probe and placement by measured speed.
export { BENCH_PIXELS, drawingBench, factorsFrom, gpuTiersAllowed, HeatWatch, loadProbe, loadQuality, place, PLACE_MARGIN, PROBE_SCENES, probeKey, QUALITY_WORDS, tierWords, ULTRA_HEADROOM } from "./probe.ts";
export type { Capabilities, DeviceFactors, DrawingBench, Placement, ProbeResult, ProbeScene, QualityChoice, TierPrediction } from "./probe.ts";
export { air, airFactsOf, gasMixOf, surfacePressureOf, airFromOptics, airRequest, KERNEL_GASES } from "./atmosphere.ts";
export type { Air, AirFacts } from "./atmosphere.ts";
export type { GlobeRun, GlobeRunOptions, GlobeStatus } from "./runtime.ts";

// The one world stage (architecture review row 1): every view of worlds, stars, galaxies and the web hands it a scene
// and a camera each frame; it owns the canvas, the GPU or plain 2D picture, the frame loop, quality, rest, picking and
// stills (stage/stage.ts). three.js loads only when a stage starts its GPU.
export { createStage, type RestStep, type Stage, type StageBackend, type StageCameraSpec, type StageDevice, type StageFrame, type Insets, type StageOptions, type StageScene, type StageStatus } from "./stage/stage.ts";
export { createSharedPicture, sharedFinish, togetherAs, type Share, type SharedPicture, type SharedSeat } from "./stage/shared.ts";
export { closingIn, createLevelPicture, CROSS_MS, starMapFrame, placeFrame, skyUpIn, outEnd, orbitIn, LEVEL_WIDTHS, levelOfWidth, pageHand, type EyeAt, type LevelFrame, type LevelPicture, type PageAt, type SitAt } from "./stage/level-picture.ts";
import type { StageDevice } from "./stage/stage.ts";
export { cameraAxes, clearCentre, coverOf, sameCover, discPx, pickItem, pixelScale, projectPoint, type StageCamera } from "./stage/project.ts";
export { drawStill, withStills, STILL_IDLE_MS, type Still, type StillOptions, type StillScene } from "./stage/stills.ts";
export { paintScene } from "./stage/paint2d.ts";
export { modelOfPose, orbitOfPose, poseOfModel, poseOfOrbit, type ModelFrame, type OrbitAsk, type OrbitFrame } from "./stage/port.ts";
export { betweenCams, bindCam, camAxes, DRAG_SLOP_PX, FLY_KEYS, WALK_KEYS, WALK_TURN_PER_PX, flyCam, fovCam, holdCam, KEY_LOOK_SHARE, KEY_TILT, KEY_TURN, KEY_ZOOM, keyCam, lookCam, orbitCamEye, orbitCamLook, orbitCamSight, releaseCam, screenSlideCam, slideCam, turnCam, turnHead, TURN_PER_PX, wheelCam, wheelNotches, WHEEL_MAX_NOTCHES, WHEEL_NOTCH_PX, WHEEL_STEP, zoomCam, zoomOf, type CamControl, type CamInput, type CamLimits, type Head, type OrbitCam } from "./stage/control.ts";
export type { GpuDraw } from "./gpu.ts";
// R3: the still tier, "take photograph", and photographs kept on this device.
export { photograph, stillSide } from "./photograph.ts";
export { photographCraft, type CraftPhotoAsk } from "./photograph-craft.ts";
export { halton } from "./still.ts";
export type { Photo, PhotoOptions } from "./photograph.ts";
export { keepPhoto, listPhotos, removePhoto } from "./media.ts";
export type { MediaItem } from "./media.ts";
// R4: recipe editing through checked edits, costed against the device budget.
export { applyEdits, editableSettings, tierCosts } from "./recipe-edit.ts";
export type { EditContext, EditResult, RecipeEdit, TierCost } from "./recipe-edit.ts";
// R5a: stars drawn from their physics (photosphere, spots, corona in X-rays).
// O10 convection: granules drawn where the disc resolves them.
export { coronaScaleHeight, CORONA_K, drawStar, GRANULE_DT, granulesFor, granulesShow, limbDarkening, narrateGranules, narrateStar, SPOT_DELTA_K, spotsFor, STAR_REFERENCES } from "./star.ts";
export type { Convection, FlarePatch, Granules, Spot, StarDraw } from "./star.ts";
export { cycleOf, drawLiveStar, flarePlace, flareProfile, flaresAt, PROMINENCE_WINDOW_S, partnerOf, readLiveStar, readPlaceAndStar, readStarAges, starStorms, keepStar, keptStar, carriedStar, readingStar, LOOK_AHEAD_MOMENT_S, NO_LIGHT, STAR_SETTLE_MS, starGiven, starKey, spotsOf, targetsFromFacts, turnAt, type ActivityTarget } from "./live-star.ts";
export type { Flare, GivenStar, LiveStar, StarReader } from "./live-star.ts";
export { drawGlow, glarePsf, glareProfile, glowReach, GLARE_EYE, GLOW_REACH_DEG, HALO_STRENGTH, FLARE_GLOW_GAIN, FLARE_GLOW_MAX, flareGlow, GLOW_REFERENCES, haloReachDeg, narrateGlow } from "./star-glow.ts";
export { BIG_CELL_DT_MAX, BIG_CELLS_LEAST, bigCellContrast, cellsAcross, churningBigCells, GAMMA_PHOTOSPHERE, CELL_DRIFT, CHURN_REFERENCES, churningGranules, granuleBlur, limbLumps, LUMP_SCALE_HEIGHTS, narrateLumps } from "./star-churn.ts";
export { addEjections, capFlashes, EJECTION_SCALE, ejectionShare, ejectionShown, ejectionsAt, EVENT_REFERENCES, FLASHES_PER_SECOND_MAX, flareBoost, flareWhiteLight, narrateEvents, patchContrast, patchRadiusDeg, shownFlares } from "./star-events.ts";
export type { EjectionNow, FlashEvent, ShownFlare } from "./star-events.ts";
export { drawStarNow, FACE_STEPS, liveFace } from "./star-now.ts";
export { onStep, starView, viewStep, type StarView } from "./star-view.ts";
export { beatPoints, beatsPerSecond, curveAt, narratePulse, phaseAt as pulsePhaseAt, pulseAt, pulseFrom, pulseLine } from "./star-pulse.ts";
export type { Pulse, PulseMode, PulseNow } from "./star-pulse.ts";
export { addProminences, narrateProminences, PROMINENCE_REFERENCES, PROMINENCE_SCALE, prominenceColour, prominencePoints, prominenceShown, prominencesAt } from "./star-prominences.ts";
export type { Prominence, ProminenceNow } from "./star-prominences.ts";
export { rateShareOf, regionLon, regionShare, spotsFromRegions, type Region, type Regions } from "./star-regions.ts";
export type { StarNow, StarNowAsk } from "./star-now.ts";
// Time-lapse layers on the Body globe (surface_frames): read, bracket, colour, pick, narrate.
export { bracket, cellOf, drawnCellOf, eventsBetween, FIELDS, LAYERS, layerColour, layersFor, narrateFrame, pickAt, plateCellAngle, readFrames, recolour, seaLevelAt, valueAt } from "./timelapse.ts";
export type { FieldName, Frame, FrameEvent, LayerSpec, RawFrames, TimeLapse } from "./timelapse.ts";
export { addLayers, CLOUD_G, cloudReflectance, facingStorm, HAZE_G, liveSystems, narrateWeather, readWeather, slabReflectance, stormAt, WEATHER_REFS, weatherAt, withWeather } from "./weather.ts";
export type { WeatherCell, WeatherLayer, WeatherMap, WeatherSystem, WeatherTile } from "./weather.ts";
export { ang2pixRing, drawSky, exposureFor, glowLevel, glowPixel, glowSample, narrateSky, pickStar, pix2angRing, pointSpread, projectSky, readSky, readKeptSky, skyCamera, skyView, systemView, toGalactic, toSystem, SKY_POINTS_MAX, SKY_WHITE_MAG_ARCSEC2, starRgb, tempFromBV, unprojectSky } from "./sky.ts";
export type { Sky, SkyCamera, SkyGlowBand, SkyStar, SkyView, SystemFrame } from "./sky.ts";
export { bubbleOutline, chartCut, compressed, cutPaths, degreeOf, dipole, dipoleAxis, dipoleB0, drawField3D, FIELD_LINES, FIELD_REFS, fieldAt, fieldFromRead, inBubble, insideBubble, lineBuffers, narrateField, project3D, schmidt, seeds, traceField, traceLine } from "./field.ts";
export { MAG_SYSTEM_LINES, magExtent, magShape, placeMag } from "./mag-true.ts";
export type { MagRun, MagShape } from "./mag-true.ts";
export type { Bubble, ChartCut, FieldCamera, FieldLine, FieldModel, FieldReadJson, FieldTrace, Pen, Run, TraceOptions } from "./field.ts";
// V3 gap item 14, part 1: ship hulls and drive plumes built from the ship record's own physics.
export { drawnTanks, STAND_IN_KG_M3 } from "./ship.ts";
export type { DriveFacts, ShipRecord, TankNeed } from "./ship.ts";
// V3 gap item 14, stage 2: ships designed from their parts, in styles from the base-ships pack.
export { designShip, narrateDesign, needsFrom, remixes } from "./ship-design.ts";
export type { DesignBay, DesignOverrides, DesignRecipe, DesignRules, DesignShip, Needs, Piece, ShipLayout, ShipStyle, SystemKind } from "./ship-design.ts";
// V3 gap item 14, stage 3: the 3D model from the same layout; its surfaces from the material library (below).
export { compoundMesh, shipMesh, SURFACE_OF } from "./ship-mesh.ts";
// YD9: one material and texture library for every built thing (the Yard design 10.3 and 10.4). The GPU side
// (materials/gpu-material.ts) pulls in three/webgpu, so the layers load it with themselves.
export { FINISH_MATERIAL, hexToLinear, Library, paintedMaterial, readLooks, skinMaterial, swatch } from "./materials/library.ts";
export type { Looks, SkinLook, SkinPanels } from "./materials/library.ts";
export { checkMaterial, DRIVES, MATERIAL_FORMAT, MAX_LAYERS, resolveMaterial } from "./materials/material.ts";
export type { Drive, Layer as MaterialLayer, Material, Resolved as ResolvedMaterial, Rgb } from "./materials/material.ts";
export { checkTexture, JOINS, MAX_STEPS, PIECES, TEXTURE_FORMAT, textureStats, textureValue, NUM_T } from "./materials/texture-recipe.ts";
export type { Step as TextureStep, TextureRecipe, TextureStats } from "./materials/texture-recipe.ts";
export { DEFAULT_SETTINGS as TEXTURIZER_DEFAULTS, FAMILIES as TEXTURE_FAMILIES, FAMILY_WORDS as TEXTURE_FAMILY_WORDS, settingsOf, surprise, texturize, texturizedLayers } from "./materials/texturizer.ts";
export type { Family as TextureFamily, TexturizerSettings } from "./materials/texturizer.ts";
export { baysFromFacts, designCompound, mountFromFacts, placeCompound, portsFromFacts, reachOf, ringPoints, sizeBays } from "./compound-layout.ts";
export type { BayFacts, CompoundLayout, CompoundMember, CompoundRules, MountFacts, MountPlace, PlacedMember, PortFacts, PortMark } from "./compound-layout.ts";
export { budgets, PAINT_SWATCHES, buildLayout, buildPieces, buildShape, buildSize, buildTotals, freePoints, fromLayout, frameOf, partAsBuilt, placeBuild, portFacts } from "./ship-build.ts";
export { PARTS_YEAR, betterDriveYear, brokerDoors, brokerDrives, brokerRecipe, drawUp, driveFor, enginesThatFit, jobLegs, readFuelRecipes, waysOut } from "./ship-broker.ts";
export type { BrokerCourse, BrokerDoors, BrokerDrive, BrokerJob, BrokerLeg, BrokerResult, BrokerSize, BrokerWayOut, FuelRecipes } from "./ship-broker.ts";
export { doorOfPort, doorPlaces, IN_WAYS, insideOf, insidePort, wayClear, type DoorPlace, type Inside, type InWay, type Within } from "./inside.ts";
export { designSizes, doorwayOf, acrossOf, withSizes } from "./door-sizes.ts";
export { DOOR_POSES, doorAsBuilt, doorLimits, doorSides, doorStates, withoutDoors, leafOf, takesDoor, usualDoor, type BuiltDoor, type DoorOpens, type DoorPose, type DoorSide, builtShut } from "./doors.ts";
export { ease as easeInOut, hangingOff, wayOut, MAX_DRAWN_RPM, ShipStand, shipPose, type ShipFrame, type ShipPose, carriedBy, sectionAxis, sectionId, steadyTurns, turnsSummed, withFloors, type SpinAbout, type StateTurns } from "./ship-states.ts";
export { legsFor, stance, standOnLegs } from "./landing-legs.ts";
export { addCrewWheel, crewWheelOf, setCrewWheel, spinCrewWheel, wheelLimits, wheelSection, WHEEL_ACROSS_M, WHEEL_FLOOR_MAX_M, WHEEL_PODS, type CrewWheel, type WheelAt, type WheelSettings } from "./crew-wheel.ts";
export { movingHits, type MovingHit } from "./moving-hits.ts";
export type { Fleet, Budget, BuildPlace, BuildRecipe, BuildTotals, BuiltPart, BuiltWay, FreePoint, PlacedPart } from "./ship-build.ts";
export { beatAt, indoorLights, lightsSetting, partLamps, runningLights, SIMPLE_LIGHTS, type ShipLamp } from "./running-lights.ts";
export { warningLights, type WarningLight } from "./warning-lights.ts";
export { windowed } from "./hull-windows.ts";
export { cabinNits, litRooms, ROOM_NITS } from "./lit-rooms.ts";
export { asDesigned, lookOf, assemblyAt, assemblySteps, craftModel, dayAt, dayOf, dressed, everyPart, heldBuilds, packDesigns } from "./assembly.ts";
export type { Assembly, AssemblyElement, CraftDesign, Placement as AssemblyPlacement } from "./assembly.ts";
export { engineRing, rocketLine, rocketRecipe, withTop } from "./rockets.ts";
export type { Rocket, RocketStage } from "./rockets.ts";
export type { ShipMesh, SkinSpec, Surface, SurfaceBuffers, SurfaceLook } from "./ship-mesh.ts";
// GH9: every collision leaves its mark: warps, ripples, rings, lopsided discs, drawn from the kernel's dated marks.
export { brightnessAt, edgeOnPaths, faceOnPaths, heightAt, markStrengthAt, SCAR_SHAPES, scarsAt, scarWords } from "./galaxy-marks.ts";
export type { DiscScars, Frame as ScarFrame, Ring as ScarRing, Ripple } from "./galaxy-marks.ts";
// V3 gap item 14, stage 4: abilities (aerobraking, landing, skimming) size a shield, lift, legs, chute and scoop.
export { stagedRocket, type RocketBody, type RocketJet, type StagedRocket } from "./rocket-stages.ts";
export { afloatRide, eased, lies, ridden, wavesFor, type Ridden } from "./float-ride.ts";
export { CATCH_STANDS, launchPad, PAD_LOOKS, PAD_WORDS, type CatchArms, type CatchStand, type LaunchPad, type PadAsk, type PadLook, LAUNCH_LOOKS, LAUNCH_WORDS, noPad, type LaunchLook } from "./launch-pad.ts";
export { armsShut, armsShutBy, hangsAt, homeAsk, homeBurn, homeFrom, homePose, homeView, inner } from "./stage-home.ts";
export { TAKEOFF_CAMERAS, TAKEOFF_CAMERA_WORDS, TAKEOFF_FILM, HOME_FILM, ascentAt, placeOver, cutTakeoff, padCleared, padMoves, padWatch, rocketAt, takeoffClock, takeoffSpan, takeoffView, type TakeoffCamera, type TakeoffCut, type TakeoffShot, AFLOAT_FILM } from "./takeoff-film.ts";
export { BIG_FLAME_K, exhaustOf, flameAt, flameBright, type RocketFlame, type Puff } from "./launch-fire.ts";
export { catchStands, padFor, launchCloud, launchScene, launchStands, type LaunchScene } from "./launch-scene.ts";
export type { LaunchFrame, PlacedFlame } from "./gpu-launch.ts";
export { cutsSent, directFilm, filmMoments, homeMoments, homeTelemetry, wayHome, withHome, sentCuts, shotReadings, showsOf, type FilmedCraft, type FilmMoments } from "./film-director.ts";
export { dealCuts, dealFilm, FILM_KINDS, FILM_KIND_WORDS, TAKE_LENGTHS, type FilmKind, type FilmLook } from "./film-take.ts";
export { type FilmClock, FILM_CAMERAS, FILM_CAMERA_WORDS, CAUGHT_FILM, FILM_S, FORWARD_PAST, LANDING_FILM, RUNWAY_FILM, gliderNose, SHIP_SCREEN, SHEATH_SEEN, FLAMES, FLAME_K, FLAME_SIZE, chuteRadius, bellNow, heatSeen, craftLight, flameLumens, craftUp, cutAt, shotShare, cutFilm, filmClock, filmPlace, filmShake, rideAt, rockNow, rocked, loadNow, SHAKE_A_G, filmStart, filmTime, filmView, handAt, RESTS_S, WINDS_DOWN_S, windsDown, flownAt, gatesAhead, onCraft, playOn, playRate, legOf, telemetryAt, toTouchdown, upAt, type Exhaust, type FilmCamera, type FilmCut, type FilmShot, flipUp, flipTurn, FILM_ANGLES, GLOW_FROM, glowOnWay } from "./landing-film.ts";
export { blastKick, type Hand } from "./ground-hand.ts";
export { RELIEF_WITHIN_M, reliefRange, SCREEN_RED, diamondsAhead, displayView, flashOn, keptPlaces, landingAlarms, landingCraft, landingFigures, SKIN_HOT_K, skinAt, onTape, pastHorizon, pathLeft, redAlert, siteRing, tapeMarks, type Alarm, type LandingCraft, type LandingFigures } from "./landing-display.ts";
export { fitAbilities, fittedChecks, outlineOf, passGlow } from "./ship-abilities.ts";
export type { Abilities, AbilityRules, AskShipAtWorld, FitResult, Fitted, ShieldKind } from "./ship-abilities.ts";
export type { ShipView3D } from "./gpu-ship.ts";

/** What a ship's or station's stage asks of its renderer: kilometre radiators and arrays beside metre-scale modules sort cleanly only with a logarithmic depth buffer. */
export const SHIP_DEVICE = { logDepth: true } as const;
/** A designed ship's 3D scene for a layer stage (`stage.setLayer(shipLayer(...))`, world stage step D). three.js loads only when it is drawn. */
export function shipLayer(...a: Parameters<typeof import("./gpu-ship.ts").shipLayer>) {
  return async (d: StageDevice) => (await import("./gpu-ship.ts")).shipLayer(...a)(d);
}
// Stations and land constructs built from their description (Alex, 24 Nov): a self-contained builder, swappable.
export { buildStation, designStation, narrateStation, pickShape, stationAsk, stationPackData } from "./station-design.ts";
export type { Axis, DockClass, Megastructure, Part, StationForm, StationLayout, StationOverrides, StationPlace, StationRecipe, StationRecord, StationRules, StationShape, StationSurface } from "./station-design.ts";
export { stationMesh } from "./station-mesh.ts";
export type { StationMesh } from "./station-mesh.ts";
export type { StationSkin, StationView3D } from "./gpu-station.ts";
/** The station's 3D scene for a layer stage (asks `SHIP_DEVICE`), loaded only when drawn (three.js is heavy). */
export function stationLayer(...a: Parameters<typeof import("./gpu-station.ts").stationLayer>) {
  return async (d: StageDevice) => (await import("./gpu-station.ts")).stationLayer(...a)(d);
}

export { onPatch, curveDrop, eyeLevel, nearSea, swellSea, swellShare, descentTrack, floorFromRefusal, flownEyeZ, groundBack, groundColours, groundMesh, heightAt as groundHeightAt, horizonDistance, levelFor, localToDir, patchHasSea, patchKeys, patchPoint, seenAt, wetCover, COVER_ICE, readPatch, rockColour, siteFrame, sunSeenFrom, tileSpot, wetOnly, isSea } from "./surface-patch.ts";
export type { GroundPoint, Patch, TileKey as SurfaceTileKey } from "./surface-patch.ts";
// The baked ground below the fact floor (GU2).
export { finestLevel, levelCentre, levelSpacing, stackPlan, stackSignature, STACK_HALF_TILES, STACK_LEVELS, STACK_N, STACK_PX_PER_SAMPLE, STACK_TILES, STACK_TOP, type GroundStack, type StackLevel, type StackView } from "./ground-stack.ts";
export { CLIPMAP_TIERS, clipmapBudget, clipmapTier, closeLevels, GROUND_MARCH, groundMarch, GroundClipmap, levelCount, looseReposeTan, MATERIAL_SHAPE } from "./ground-clipmap.ts";
export { farLandTable, type FarLandTable } from "./gpu-far-land.ts";
export { STRUCTURES, recipeOf, sunRatio } from "./ground-materials.ts";
export { golombekQ, rockShareAbove, ROCK_MIN_M } from "./ground-rocks.ts";
export type { ClipmapTier, GroundDetail } from "./ground-clipmap.ts";
export { seedOf } from "./place-noise.ts";
export { LANDFORM_SHAPES, LandformStamps, landformProfile, unpackGroundTiles } from "./ground-landforms.ts";
export type { GroundCharacterTile, Landform, PackedGroundTile } from "./ground-landforms.ts";
export { RIVER_BANK_SLOPE, RIVER_FROTH_MAX, RiverCarves, riverFroth, riverMesh, riverWaterAt } from "./ground-rivers.ts";
export type { River, RiverMesh, RiverVertex } from "./ground-rivers.ts";
export { GroundWorks, rockMoved } from "./ground-works.ts";
export { blastOf, scarShapes } from "./landing-scar.ts";
export { dustNow, type LandingDust } from "./landing-dust.ts";
export { nozzlesAft } from "./drive-light.ts";
export { damModel, damStand, floodMesh, lakeAt, lakeMesh, type FloodHere, type LakeHere } from "./ground-dam.ts";
export { workedCells, workedMesh } from "./ground-worked.ts";
export type { DrawnWork } from "./ground-works.ts";
export { craterNear, craterOn, levellest, levelNear, patchRound, type Bowl, settleSet, type SetReader } from "./settle-set.ts";
export { type DamWork } from "./settle-dam.ts";
export { discSlopes, fresnel, MAX_TRAINS, readSeaOptics, ripplesLeft, SEA_STEPS, seaBody, seaGlint, seaWords, swellAt, trainsOf, trainsToDraw } from "./sea.ts";
export type { SeaOptics, TrainDraw, WaveTrain } from "./sea.ts";
export { airMass, rayleighPhase, skyIrradiance, skyRadiance, sunAt, sunFromAxes, sunDirection, sunTransmittance } from "./surface-sky.ts";
export { prepare, type Prepared } from "./surface.ts";
export type { SurfaceFrame, SurfaceGpu, SurfaceMesh } from "./gpu-surface.ts";
// Going down into a world with no ground ("From here" FH8, FH9 first cut).
export { beamAt, billow, deckAround, drawInside, facing, levelAt, lightHere, lightWords, longExposure, pressureAt, readFromHere, skyTable, skyTableWhenRead } from "./from-here.ts";
export type { FromHere, FromHereDeck, FromHereLevel, FromHereNamed, InsideView, SkyTable } from "./from-here.ts";
export { between, blinked, CALM, eyeNumbers, eyePaint, FACE_REACH, FACE_STYLES, FACE_STYLE_WORDS, facePicture, poseOf, type FacePose, type FaceStyle, type PoseData } from "./faces/face-look.ts";
export { FACE_IRIS, FACE_LID, facePlaces, faceSheet, faceWorn, type FacePlace, type FaceWear } from "./faces/face-patch.ts";
export { blinkAt, FacePlay } from "./faces/face-play.ts";
export { onlyPart } from "./ship-build.ts";
export { wayDown, wayDownAt } from "./on-the-way-down.ts";
export { bodyWidth, rollGear, wheelsOut, type RollGear } from "./roll-gear.ts";
export type { LanderFace, LanderPose, LanderShip } from "./surface-lander.ts";
export { bellyMean } from "./surface-lander.ts";
export { nearestWorn, offStrip, WAY_HALF_M, standOnTrack, standOnDeck, standToWatch, wornGround, type TrackEnd, type WornStrip } from "./ground-tracks.ts";
export { cellsOf, coveredBy, fits, joinsOf, planOfBuild, quarter, buildOfPlan, restyled, roomChanged, shellOf, snapped, withoutRoom, withRoom, type BasePlan, type PlanRoom } from "./base-plan.ts";
export { TOWN, digsOf, isSized, linkWords, linksOf, loadsOf, makeBase, powerWords, shipsFuelled, storeWords, programme, groundReach, ROOMS_MOST, styleFor, grownBy, waresOf, whyWords, withPiece, withPower, type BaseOrder, type Drawn, type MadeBase, type SetDig, type SetPiece } from "./base-maker.ts";
export { routeWays, type Blocked, type WayAsked } from "./base-ways.ts";
export { CANS_MOST, makeOrbital, type MadeOrbital, type OrbitOrder } from "./base-orbit.ts";
export { airHull, partsLetDown, letsDown, type HeldParts } from "./let-down.ts";
export { HeldMotion, heldAxes, rideDown, smoothLine, thrown, toEast, type HeldNow } from "./held-picture.ts";
export { drawGlares, drawHung, drawLine, LOOK_DOWN, standOff, type Hung, type SeenLamp } from "./afloat-picture.ts";
export { deepOf, digReach, movedBy, pitOf, tipOf, type Dig } from "./base-digs.ts";
export { comesToBases, flatOnceWorked, flatRound, fleetSpot, layRound, parkedAt, readBaseRules, readMotors, roundToPut, shortName, vehiclesToPut, afloatWords, wetRound, type Motors, type Round } from "./base-round.ts";
export { besideLiquid, shoreward, dockAt, findDock, isDock, liquidDensity, liquidOfPatch, liquidOfRivers, readWet, SHORE_WITHIN_M, shoreside, shoresideStands, type Dock, type LiquidAt, type Shoreside, type Wet } from "./base-shore.ts";
export { draughtOf, floats, floatHullOf, kernelHullOf, lineOf, type Hull as FloatHull, type Liquid } from "./floating.ts";
export { chooseFleet, fleetFor, fleetOfBuild, parkFleet, peopleOf, type FleetOne, type Parked } from "./base-vehicles.ts";
export { DIRT, dirtOf, drivenIn, type Dirt } from "./vehicle-dirt.ts";
export { grownMine, minedFor, roomsOnDug, type MineGrown, type WorkedAt } from "./mine-growth.ts";
export { makeRock } from "./base-rock.ts";
export { aloftWords, belowTheRoof, makeFloating } from "./base-float.ts";
export { smallPicture, type SmallScene } from "./small-picture.ts";
export { hullIs, standardLivery, type PaintedPlate, type Stance } from "./livery.ts";
export { fitsUnder, gone, hangs_m, leavingAt, letDown, LET_DOWN_S, LEAVES_S, slingRoom, slungStand, type SlingRoom } from "./lander-cargo.ts";
export { bellyShip, type BellyShip, type Livery, type PosedShip } from "./belly-lander.ts";
export { namesSeen, topsOf, type GroundLens, type NamedTop, type NameSeen } from "./built-names.ts";
export { type AfloatOver, builtModel, formedParts, builtPoint, builtWay, clearedTo, clearing, covers, deckOf, faceShare, flashAt, floatStand, footprint, lampPoint, lifted, onTheGround, standBuilt, standThings, type BuiltDeck, type BuiltLamp, type BuiltModel, type BuiltStand, type BuiltThing, wheelStand } from "./ground-built.ts";
export { settle, touchdown, restedAt, spotClear, touchdownWords, shipFooting, STOCK_FOOTING, type LanderFooting, type LanderRest, type Touchdown, type TouchdownLimits, stoneRoom, feetAt, tailFeet, tailSole } from "./lander-rest.ts";
export { rutsShape, trackShapes, type TrackPoint } from "./drive-tracks.ts";
export { farthestFrom, madeRound, mustSlow, nextMiddle, together } from "./ground-ahead.ts";
export { canFly, CEILING_M, columnsHit, columnsOf, flyFigures, flyLeft, flyLimits, flyTimeLeft, groundedWords, startFly, stepFly, type FlyFigures, type FlyKeys, type FlyLimits, type FlyState, type FlyWorld } from "./fly.ts";
export { airDensity, driveFigures, driveLimits, inTheWay, keepPath, LOOSE_LEAST_M, vehicleEdge, rangeLeft, readWheelGround, startDrive, stepDrive, cellsHit, underWheels, wheelRow, type DriveFigures, type DriveGround, type DriveKeys, type DriveLimits, type DriveReader, type DriveState } from "./drive.ts";
// One light system (track LT): lamps placed, carried or on a ship, their light and their glow in the air.
export { aimOf, airHere, beamSolidAngle, carriedLamp, lampCandela, glowPeak, lampGlow, lampLux, lampOf, lampPoolLooks, lampReach, lampRgb, lampSceneLight, lampsToDraw, luminousEfficacy, luxOfStar, MAX_GLOWS, MAX_LAMPS, NO_AIR, starLuxAtTop } from "./lights.ts";
export type { AirHere, LampLight, LightNumbers, StageLight, StarLight } from "./lights.ts";

/** What the ground's stage asks of its renderer: a pebble at 5 cm and the far ring 300 km off need a logarithmic depth buffer. */
export const SURFACE_DEVICE = { logDepth: true } as const;
/** The ground round a site as a layer stage's scene (`stage.setLayer(surfaceLayer)`, world stage step D). three.js loads only when it is drawn. */
export async function surfaceLayer(d: StageDevice) {
  return (await import("./gpu-surface.ts")).surfaceLayer(d);
}
/** The air inside a world as a layer's scene (UR7c), likewise loaded only when it is drawn. */
export async function insideAirLayer(d: StageDevice, again: () => void) {
  return (await import("./inside-layer.ts")).createInsideLayer(d.renderer, d.backend, again);
}
export type { InsideLayer } from "./inside-layer.ts";
// The size comparison's turning globes (3D, True, Wireframe).
export { circleSteps, globeFrame, graticule, bodySeconds, hoursPerSecond, nearSide, ringEdge, SECONDS_PER_TURN, spinAt } from "./lineup-3d.ts";
export type { Frame as GlobeFrame, GlobeLine, LineupView } from "./lineup-3d.ts";
export { linesRgb } from "./line-colour.ts";
export { shellCloud, shellLight, shellLuminance, shellNote, shellOver, SHELL_BRIGHTEST, type ShellSky } from "./star-nebula.ts";
export { baumbach, CORONA_DECADES, CORONA_REFERENCES, coronaShape, cycleActivity, drawCorona, narrateCorona } from "./star-corona.ts";
export { DIFFERENTIAL_ROTATION, rateShare, spotsAt } from "./live-star.ts";
// A body's face in True, one door for every view (true-body.ts).
export { meanColour, ringsAssumed, trueLook } from "./true-body.ts";
export { trueStill, trueTurn, type TrueStill, type TrueTurn } from "./true-still.ts";
export type { TrueBody, TrueLook } from "./true-body.ts";
// Hot things glow in Visible (third audit R11 and R12, track TRUE), and eruptions stand over the ground (VE1 to VE3).
export { PLANT_FIRE_K, flamesOver, type Flame } from "./gpu-fire.ts";
export { groundThen, readerThen } from "./face-then.ts";
export { airFactsThen, CHAR, FIRE_SMOKE, hazeUnder, readAirThen, seaStandsAt, steamSky, withSeaAt, type ThenAir } from "./ground-then.ts";
export { daylightDilution, daylightFlux, drawnGlow, GLOW_FLOOR, hotGlow } from "./hot-glow.ts";
export type { Daylight, HotGlow } from "./hot-glow.ts";
export { eruptionDraw, eruptionNote, eruptionsHold, plumesSeen, plumesSeenNote } from "./eruptions.ts";
export type { EruptionDraw, EruptionFacts, PlumeSeen } from "./eruptions.ts";
// Lava tube openings cut into the ground at a landing site (third audit, TRUE6).
export { caveCut, caveOpenings, nearestOpening, openingLine } from "./cave-mouths.ts";
export type { CaveOpening } from "./cave-mouths.ts";
export { blockedAt, caveSolids, cavesWithin, groundMaterialMesh, holesNear, inBlock, inHole, insideSolid, standAt } from "./ground-solids.ts";
export type { Block as GroundBlock, GroundSolid, Hole as GroundHole, Piece as GroundPiece } from "./ground-solids.ts";
export { hollowsAmong, hollowVolume, withHollows, type CaveGround, type DugHollow } from "./ground-dug.ts";
export { dripsMesh, fallsMesh, caveRiver, caveLamps, caveClear, caveSealed, recordHollows, wallBeds } from "./ground-record.ts";
export { caveLooks, type CaveLook } from "./cave-looks.ts";
export { landformId, landformSolids, standsAsRock } from "./ground-standing.ts";
export type { LandformSolid, SolidLandform } from "./ground-standing.ts";
// Surface stains hued from the data sheet's optics (TRUE4).
export { grainAlbedo, indexTableOf, layerReflectance, mixAlbedo, seenColour, GRAIN_UM } from "./sheet-optics.ts";
export type { GrainShare, IndexTable } from "./sheet-optics.ts";
export { CROWN_SHADE, grown, grownNear, kindRgb, kindWeight, MOIST_SPAN, plantsOver, plantsRgba, readLiving, standRgb, withLiving } from "./living-look.ts";
export type { LivingReader } from "./living-look.ts";
export { findSetting, stormOverhead } from "./find-ground.ts";
export { putSet, type PutSet } from "./put-set.ts";
export { readStains, stainFacts, stainHue, stainNote, stainPrepared, stainTiles, stainTilesSteps, STAIN_GRAIN_UM } from "./stain-look.ts";
export type { StainFact, StainHue, StainReader } from "./stain-look.ts";
// Small bodies' own shapes in True (SB3, small-body.ts).
export { figureRadius, meanRadius, smallBodyColour, smallBodyMesh, smallBodyShape, smallBodyOutline } from "./small-body.ts";
export { COMET_NIT, cometCloud, cometDrawn, cometNote, cometReach_m, hasLight, hexLight } from "./comet.ts";
export type { CometActivity, CometDrawn, CometLight, CometPuff } from "./comet.ts";
export { loadSystemAurorae, type AuroraSystemReader } from "./true-aurora.ts";
export type { SmallFigure, SmallLobe, SmallMesh } from "./small-body.ts";
// The other worlds over a landing site, and an eclipse's light there (ground-worlds.ts).
export { ballLight, coronaAt, eclipseAsk, eclipseLight, siteTurnFromAxes, skyLeftAlong, turned, turnedBack, WORLD_PICTURE_PX, worldsOverSite } from "./ground-worlds.ts";
export type { EclipseLight, EclipseRead, SiteSky, SiteTurn, SiteWorld } from "./ground-worlds.ts";
export { drawWorldStill, STILL_LIGHT, stillSize, type WorldStill, type WorldStillAsk } from "./ground-world-stills.ts";
export { MOST_WORLDS, type DrawnWorld } from "./gpu-ground-worlds.ts";
// The stars over a landing site and the eye's adaptation (night-sky.ts).
export { ADAPT_RANGE, adaptedExposure, NIGHT_SKY_LUX, homeShare, nightSkyAlong, nightSkyOnGround, siteSkyTurn, starsOnGround, starsOverSite } from "./night-sky.ts";
export type { SiteSkyFrame, SiteSkyStar, SiteStar } from "./night-sky.ts";
export { readCloudPatch, type CloudPatch } from "./ground-cloud-patch.ts";
export { cloudOverhead, pastDrops, wetness, deckExposure, deckMeter, glowOver, groundWeather, hullSeen, siteCloud, lightningAsk, topOverClear } from "./ground-weather.ts";
export { CHANNEL_K } from "./gpu-flash.ts";
export type { CloudDeck, GroundWeather } from "./ground-weather.ts";
// Aurorae (VP-AU5): the plan from read_field and the air, and its exposure.
export { auroraAlong, ovalsOf } from "./aurora-curtains.ts";
export { AURORA_REFERENCES, auroraInAir, auroraOnGround, auroraSky, lineName, cieXyz, COLOUR_VISION_CD_M2, exposeAurora, loadAurora, skyGlowAlong, starFluxAt, toSite, kiloRayleighRadiance, lineRgb, oxygenShare, OXYGEN_STAND_IN, planAurora, RAYLEIGH_PH_M2_S_SR } from "./aurora.ts";
export type { AuroraDraw, AuroraDrawLayer, AuroraSession, AuroraSky, AuroraEmissionJson, AuroraExposure, AuroraJson, AuroraLayer, AuroraOvalJson, AuroraPlan, AuroraWorld } from "./aurora.ts";
// Close-up: the camera down to a grazing orbit over a world in True, and the ground under it.
export { CLOSE_FLOOR_M, CLOSE_FLOOR_SHARE, CLOSE_REACH, starHour, STAR_CLOSE_SHARE, closeMin, outlineRadius, grazeLook, groundUnder, groundAhead, globeAxes, intoAxes, fromAxes, standOver, type Axes, orbitEye, orbitOf, zoomNear, type GroundView, type Orbit } from "./close-up.ts";
// The shared finish (VP1) and the sky's stars behind True (VP2).
export { startFinish, type Finish, type FinishFrame } from "./finish.ts";
export { GLARE_FLOOR_DEG, glareLadder, glareShare, glareTotal, rungScale, type GlareRung } from "./finish-glare.ts";
export { lookProjection, pressSky, SKY_PRESS_REACH_PX, type SkyPress } from "./sky-press.ts";
export { adaptingWeights, galaxiesBehind, LONG_STARS, longGain, seenLights, skyLight, starsBehind, starTint, type SeenLight } from "./stars-behind.ts";
export { localField, localLight, nearExposure, skyGainOf, NEAR_CLIP, type LocalField, type LocalLight, type NearStar } from "./local-stars.ts";
export { readWayStars, wayClouds, wayExposure, wayGasScale, targetLight, wayLeast, wayMeter, wayPlace, wayPointers, wayStars, WAY_EYES_PC, WAY_LIMIT, WAY_NEAR_PC, type SeenFromPlace, type WayFrame, type WayNamed, type WayPlace, type WayPointer, type WayStars, type WayTarget } from "./way-stars.ts";
export { DOME_LONG_WHITE, DOME_SKY_FLOOR, DOME_WIDTH, cameraDome, domeDir, domeFor, domeGain, domeSample, longDome, nebulaVeil, skyDome, texelSr, type NebulaVeil, type SkyDome } from "./sky-dome.ts";
export type { GpuStars } from "./gpu.ts";
// VP6: the detail ladder (rung table, bindings, seed and clock, HUD detail line). The GPU node is ladder-node.ts,
// imported by GPU code directly so pages without 3D never load three.js.
export { checkLayer, detailLine, profileShare, discScale, EDDY_EXPONENT, FLOW_REACH, LADDER_LAYERS, ladderAt, ladderLayer, ladderSeed, MAX_RUNGS, MAX_STRETCH, resolveLayer, RUNG_FADE, RUNG_MIN_PX, rungOrigin, rungs, sizeWords, TIER_RUNGS } from "./ladder.ts";
export type { Bound, LadderFacts, LadderLayer, NoiseKind, NotDrawn, ResolvedLayer, Rung, ViewScale } from "./ladder.ts";
export { cell, curl, NOISE_REFERENCES, NUM, PERIOD, ridged, simplex, SIMPLEX_SCALE, WRAP } from "./ladder-noise.ts";
export type { Ops, V3 } from "./ladder-noise.ts";
// VP3: the texture ladder (face sizes by screen, tiles to read, face pictures from any tile levels, relief normals).
// The GPU bake is texture-ladder-gpu.ts, used by gpu.ts.
export { BAKE_BUDGET, composeFaces, composeFacesSteps, COMPOSE_MAX, cubeBytes, directionFace, FACE_CAP, FACE_MIN, faceDirection, faceSize, faceWords, facesEquirect, laidBytes, levelFor as tileLevelFor, reliefNormal, sampleFaces, texelAngle, TILE_SAMPLES, tilesFacing, withFiner, withFinerSteps, composePatch, composePatchSteps, frameAt, patchDirection, patchFor, patchLevel, PATCH_N, PATCH_PX_PER_SAMPLE, PATCH_TILES, samplePatch, tilesNear } from "./texture-ladder.ts";
export type { AnyTile, Composite, FacePicture, GroundAsk, LaidTile, PatchPicture, TileKey } from "./texture-ladder.ts";
export { discCover, GLINT_FALLBACK, glintBrdf, MAX_CASTERS, ringPassAt, seenFrom, shadeFor, starLightAt, turnOnto, umbraLight, type Caster, type Placed, type Shade, type ShadowLightRead } from "./eclipse.ts";
export { readSeaGlint, readUmbras, umbraKey, type GlintReader, type SeaGlint, type UmbraPair, type UmbraReader } from "./eclipse-read.ts";
// The ship builder's working view (CM14b): the build part by part over its fixed blueprint room, with connection points.
export type { BuilderCamera, BuilderMarker, BuilderScene, BuilderShow } from "./builder-scene.ts";
/** The builder's 3D view for a layer stage made `clear` (asks `SHIP_DEVICE`), loaded only when drawn (three.js is heavy). */
export function builderLayer(...a: Parameters<typeof import("./builder-scene.ts").builderLayer>) {
  return async (d: StageDevice) => (await import("./builder-scene.ts")).builderLayer(...a)(d);
}
// The settle kit (FL2): its wind table and processor twins. The GPU pieces (settle-kit.ts) pull in three/webgpu, so a
// view imports them directly, as stirred-runner.ts does stirred-gpu.ts.
export { LOOP_MAX_S, loopLength, rowLat, windAt, windTable, type WindTable } from "./wind-table.ts";
export { EXPOSURE_TAPS, carryCpu, exposureCpu, fadeCpu, loopPhases, meanShare, rowMeans, sampleAt } from "./settle-kit-cpu.ts";
export { FIELD_DEG, paintSpaceBehind } from "./space-behind.ts";
export { bedAt, bedHeight, bedHere, type Bed, type Layers } from "./ground-beds.ts";
// GP5: a close pair of stars in True: shapes drawn out by the partner, the stream and the disc it feeds.
export { boostAt, darkeningExponent, discRings, hotSpotGlow, DISC_RINGS, frameAxes, JET_SEGMENTS, jetBeams, jetKey, jetLights, pairFrame, rocheMesh, streamLine, visibleOver, windGlow, type DiscRead, type JetRead, type PairFlowRead, type PairFrame, type RocheShapeRead, type StreamRead, type ThickRead } from "./pair-look.ts";
export { LONG_CLIP } from "./stars-behind.ts";
export { coastsOnMap, findShore, standOnShore, toWatersEdge, type FoundShore, type Shore } from "./find-shore.ts";
export { berthOf, meetingWay, steadiestWay, WAYS_ROUND, comeFrom, dockPlaces, spotsAlong, usualBerth, usualPlace, type Berthed, type Come, type DockPlace } from "./berth.ts";
export { HEADINGS, headingId, stood, type Berth, type Heading, type Standing, type Stands, type Triad, cross } from "./space-stand.ts";
export { lineEnd, pairNow, type HeldLine, type LineEnd } from "./pair.ts";
export { carriedOn, drawnShares, firstLook, darkLight, darkLux, hangingHeading, hangs, spaceLight, spaceModel, starlight, turning, type SpaceLight, type SpaceModel, drawnShare } from "./space-built.ts";
export { brokenDrawn, brokenModel, partMiddles, type BrokenDrawn } from "./space-broken.ts";
export type { GpuBuilt } from "./gpu-space-built.ts";
// A megastructure's hull (MY0 to MY2): its dress, its surfaces, and how it looks as a speck. Its drawing is gpu-hull.ts.
export { checkDress, MAX_DOCKS, farLook, readHullTables, wear, type HullDress, type HullFeature, type HullTables, type Worn } from "./hull-dress.ts";
export { dressOf, formMiddle, hasHull, hullsOf, nextPort, portedHull, type FormDress, type FormMiddle, type OpenPort } from "./form-hull.ts";
export { hullOf, usualFeatures, type Hull, type HullShape } from "./hull-sheets.ts";
export { HullTiles, type HullPort } from "./hull-tiles.ts";
export { linear255, linearCss } from "./srgb.ts";
export { nameInk, nameLines, type NameInk } from "./name-paint.ts";
export { drawWisps, wispsAbout, type Wisp } from "./wisps.ts";
export { contourSheet, patchReader, WET_M, type ContourSheet } from "./contour-map.ts";
export { NIGHT_KNOTS, nightAir, nightGlowAt, type NightAir } from "./night-air.ts";
