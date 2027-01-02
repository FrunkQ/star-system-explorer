<!--
  System 3D (V6): one frame at a time, in perspective. The centre body sits
  at the origin and the bodies orbiting it lie on log-scaled rings. Every
  position is composed in f64 relative to the camera and only then narrowed
  for the GPU (handover/rendering-rules.md). Zooming in on a body with moons
  hands over to its frame; zooming out of a planet's frame hands back. Tiers:
  GPU (three.js WebGPU, WebGL2 when the device has no WebGPU), else Canvas
  2D drawing the same projection. The overlay buttons are the keyboard path.
  True (V10a): the same frame against black space, each world wrapped in its
  own surface (given in `surfaces`, read from its tiles) and lit by its star,
  the star in its own colour; given `star` (V10c), the star itself as the
  kernel has it, turning on its spin with its spots and flares. Everything that
  moves (the star, the worlds round their orbits, the belts' members) moves on
  the campaign's clock (`clock`, CLK1): still while it is stopped. HUD (every style, Alex 23 Nov): orbit lines,
  belts, names and locator rings; off, names show on hover only and True
  looks like a photograph. Scale Real: distances and sizes in proportion.
-->
<script lang="ts">
  import { tick, untrack } from "svelte";
  import { paintWashes, type GpuWash, darkLight, darkLux, starlight, linear255, closeMin, outlineRadius, starHour, surfaceToward, intoAxes, haloReachDeg, FACE_STEPS, grazeLook, groundUnder, globeAxes, standOver, towardBasis, type Axes, zoomNear, type GroundView, longGain, domeFor, basis, trueLook as trueFace, shadeFor, umbraKey, BELT_DUST, beltAt, beltParticles, drawStarNow, liveFace, readingStar, poleOf, starView, viewStep, onStep, magShape, placeMag, type FieldReadJson, type MagShape, thermalGrey, infraredSoft, THERMAL_DECADES, turnAt, project, projectPoint, discPx, createStage, clearCentre, type Insets, orbitOfPose, poseOfOrbit, tree, type Camera, type OrbitCam, type GpuHalo, type GpuLight, type Stage, type StageCamera, type StageFrame, type StageScene, type StarNow, type LiveStar, shellCloud, shellNote, type TrueTexture, type CloudDecks, type Vec3, type AirShape, type AirFlow, cometNote, cometDrawn, cometCloud, cometReach_m, hasLight, hexLight, type CometDrawn, type CometLight, type LightCloud, spotCloud, type GlowSpot, exposeAurora, daylightFlux, starLuxAtTop, type AuroraDraw, type AuroraPlan, type PairFlowRead, rocheMesh, pairFrame, frameAxes, streamLine, discRings, hotSpotGlow, jetBeams, jetKey, windGlow, type HullTables, pressSky, firstLook, type EyeAt, type LevelFrame, type LevelPicture, type WayPlace, closingIn, orbitIn, outEnd, placeFrame, skyUpIn, type EruptionFacts, eruptionDraw, eruptionNote } from "../../../renderer/src/index.ts";
  import { SYSTEM_TRUE } from "../../../renderer/src/recipes.ts";
  import type { Pose, ShedShell, SkyLight, ViewPort, WireLook, Grade } from "../../../ui-contract/src/index.ts";
  import { isShell, clockAt, roundTo, pictureFrame, pictureNow, constant, WHOLE_BODY_DECADES, motionWords, orbitLoop, phaseAt, pictureSpan, SEEN_ELEVATION, heatRgb, thermalColour, tooFast, type PictureClock, type RangeRing, type SeenFrom } from "../../../ui-contract/src/index.ts";
  import { meteredAt, splitAtNow, type CameraMetered, type ShipsAt, type Track } from "../../../ui-contract/src/index.ts";
  import { frameStepWords, frameSteps, nextFrameStep, shotFor, shotForSet, type FrameAsk, type FrameFacts, type FrameStep, type Framing } from "../../../ui-contract/src/index.ts";
  import { edgeMarks, eyeAtPlace, horizonOf, overPlace, readAngle, FLY_KEEP_OUT, flySpeed, rollFor, rollWords, HEAD_PITCH_MAX, ORBIT_PITCH_MAX, ZOOM_MM_MAX, ZOOM_MM_MIN, ZOOM_STOPS, clampMm, fovOfMm, headOf, holdSizeDistance, lookOfHead, mmOfFov, mmOfSlider, orbitOfEye, zoomSlider, zoomWords, drawn, cameraNumbers, readFigure, sayNumber, sayText } from "../../../ui-contract/src/index.ts";
  import { reducedMotion } from "../../../chart-grammar/src/motion.ts";
  import HeatKey from "../../../chart-grammar/src/HeatKey.svelte";
  import PictureNotes from "../../../chart-grammar/src/PictureNotes.svelte";
  import { fromAxes, groundAhead, nearOut } from "../../../renderer/src/close-up.ts";
  import { rangeRingLines } from "./range-rings.ts";
  import { shipNames } from "../../system-chart/src/ship-names.ts";
  import { besideOf, CraftFaces, craftDrawn, NO_CRAFTS, standing, VISIT_FAR, VISIT_NEAR, visitFrom, type CraftHere, carried } from "./crafts.ts";
  import { docksDrawn, formAnchor, formDrawn, formLines, formMiddle, formReach, formShapes, hasHull, HULL_NEAR, lightAfter, NO_FORMS, type FormHere, type FormMiddle, type FormPlace } from "./forms.ts";
  import { type FlatPlan, layoutFlat, bandLines, CENTRE_DRAWN, hasChildren, layout, layoutReal, metresPerUnit, placedBodies, placeNear, sameMetres, restOfSystem, shellDots, type Band3D, type Body3D, openSpace, wayOf, acrossFrames, COME_IN, GO_OUT, daylightAt } from "./bodies.ts";
  import { keepFigures, keepWorn, mayBeSeen, type Figure, type Worn } from "./worn.ts";

  let {
    wire = null,
    bodies: given,
    selection,
    onselect,
    title,
    tier = "auto",
    labels = true,
    orbitLines = true,
    distanceNote = "",
    bands = [],
    plan = null,
    heldOrbits = null,
    shed = null,
    seen = "free",
    onturned,
    trueLook = false,
    surfaces = new Map(),
    eruptions = new Map(),
    pairs = [],
    aurorae = new Map(),
    airs = new Map(),
    umbras = new Map(),
    starColour = "",
    trueNote = "",
    progress = "",
    realScale: scaleAsked = false,
    hud = true,
    star = null,
    starStands = 0,
    companionStars = new Map(),
    band = "visible",
    glow,
    fields = new Map(),
    pencil,
    reframe = 0,
    sky,
    onsky,
    skyMark = null,
    long = false,
    eyes = false,
    skyLight = "eye",
    behind = null,
    exposure = 1,
    grade = null,
    heatColours = true,
    onmetered,
    onground,
    groundDown = false,
    ondown,
    onport,
    busy,
    range = [],
    clock = null,
    epoch_s = undefined,
    since_s = 0,
    ships = null,
    tracks = true,
    course = null,
    crafts: craftsGiven = NO_CRAFTS,
    craftsAt_s,
    forms = NO_FORMS,
    hullTables = null,
    onbetween,
    onship,
    pressFrames = true,
    frameAsk = null,
    onframeask,
    zoomAsk = null,
    onzoomask,
    onzoom,
    onframing,
    cameraTools = false,
    covered = null,
    levels = null,
  }: {
    /** The one picture behind the levels (renderer stage/level-picture.ts), in place of a canvas of its own: the wheel then
     * goes on out to the stars round this system, once it is known where among them it is (`place`). `waits`: what is
     * behind it is not read yet. */
    levels?: { picture: LevelPicture; system: string; place: WayPlace | null; waits(): boolean } | null;
    /** What lies over the picture (the screen's side card), insets in CSS pixels: the line of sight goes through the
     * middle of the rest and framing fits it (PRESS2), so a selected world's card never covers the world or its
     * neighbours. */
    covered?: Insets | null;
    bands?: Band3D[];
    /** The flat chart this is the turned face of (CF1). */
    plan?: FlatPlan | null;
    /** The star's innermost and outermost orbit the scale is made for, metres, whatever is there now (a look ahead: today's). */
    heldOrbits?: readonly [number, number] | null;
    /** The outer layers the star is throwing off (a look ahead): drawn as a glowing shell in True (renderer star-nebula.ts). */
    shed?: ShedShell | null;
    bodies: Body3D[];
    selection: string | null;
    onselect: (id: string) => void;
    title: string;
    tier?: string;
    labels?: boolean;
    distanceNote?: string;
    seen?: SeenFrom;
    onturned?: () => void;
    /** The True view style (V10a); the GPU tier draws it, the canvas tier keeps the plain look. */
    /** Wireframe (WF2): the 3D frame drawn in this look (wire-look.ts) on the GPU tier; null draws plain 3D. */
    wire?: WireLook | null;
    trueLook?: boolean;
    /** True look: each world's surface by body id, as far as it has been read. */
    surfaces?: ReadonlyMap<string, TrueTexture>;
    /** True look: each world's volcanoes at work by body id (the kernel's `read_eruptions`, eruptions.ts). */
    eruptions?: ReadonlyMap<string, EruptionFacts>;
    /** GP5: the flows between the system's close stars as they are now (kernel `pair_now`): each star's shape drawn out
     * by its partner, the stream between them and the disc it feeds (renderer pair-look.ts). */
    pairs?: readonly PairFlowRead[];
    /** True look: each world's aurora plan by body id (renderer true-aurora.ts), drawn as shells in Visible. */
    aurorae?: ReadonlyMap<string, { plan: AuroraPlan; radius_m: number }>;
    /** True look: each world's air, by body id (renderer true-air.ts `readTrueFace`): its clouds alone, drawn over its ground, and its air's rim (VP-A3, VP-A4). */
    airs?: ReadonlyMap<string, { flow?: AirFlow; faceAt_s?: number; ground?: TrueTexture; clouds?: TrueTexture; cloudsNext?: CloudDecks | null; air?: AirShape; flatten?: number; stretch?: [number, number, number]; sea?: { slope_variance: number; normal_reflectance: number } }>;
    /** True look: the light each body's air bends into its shadow on another (renderer eclipse-read.ts `readUmbras`), by `umbraKey(caster, receiver)`; none, a black umbra. */
    umbras?: ReadonlyMap<string, [number, number, number]>;
    /** True look: the star's colour (its surface temperature's, as a CSS colour). */
    starColour?: string;
    /** True look: what is still being read, said under the chart. */
    trueNote?: string;
    /** Work still running for this picture, said in one short line by "About this picture" until it is done. */
    progress?: string;
    /** Scale: Real (Alex, 23 Nov 2026): distances in proportion and every body at its true size on that scale. */
    realScale?: boolean;
    /** HUD (True only): orbit lines, names and locator rings over the picture; off, it looks like a photograph. */
    /** The HUD's Orbit lines tick (camera bar, CB1): each world's orbit drawn while the HUD is on. */
    orbitLines?: boolean;
    hud?: boolean;
    /** True look: the star as the kernel has it (live-star.ts), drawn turning, spotted and flaring. */
    /** GP5: each companion star's read activity, by address (the chart reads them as it reads the main star). */
    companionStars?: Map<string, LiveStar>;
    star?: LiveStar | null;
    /** While a look ahead runs, how long the picture of the star's one age stands for, s (scene.ts `StarThen.stands_s`). */
    starStands?: number;
    /** True look: the band it is seen in (rule 12). Visible, X-ray (the star's corona; worlds dark) and Infrared (each
     * body's own heat, mapped grey) are drawn; the others draw Visible and say so. */
    band?: string;
    /** The whole-body floor (one lens design 3.6, LN2): in a band True has no picture of its own, each body's level, 0
     * (dark) to 1 (the brightest), from its light in that band as the kernel's light model gives it (ui-contract
     * whole-body.ts). Absent while it is read: the band is then drawn as Visible and says so. */
    glow?: ReadonlyMap<string, number>;
    /** Mag (V10e): each world's field facts (read_field) by body id; worlds without are drawn dark and fieldless. */
    fields?: ReadonlyMap<string, FieldReadJson>;
    /** Who knows (track SV, pencil and ink): true for a body the table does not know, drawn in pencil like the
     * chart's names (quiet, dotted); read afresh whenever the table's knowledge changes. */
    pencil?: (id: string) => boolean;
    /** Bumped each time a fixed "Seen from" is picked: the camera goes back to that framing (turn, zoom and slide). */
    reframe?: number;
    /** True: the sky's stars from this system (stars-behind.ts), drawn behind everything (VP2). */
    sky?: { key: string; dirs: Float32Array; share: Float32Array; weight?: Float32Array; version?: string; dome?: { key: string; width: number; height: number; data: Float32Array; camera?: Float32Array; bright: number }; dome_weight?: number; galaxies?: { dirs: Float32Array; radius_rad: Float32Array } };
    /** Y5e: a press on a star or a galaxy in the sky behind True (its index in `sky`), where it was pressed. */
    onsky?: (hit: { kind: "star" | "galaxy"; i: number; x: number; y: number }) => void;
    /** The star or galaxy whose card is open: a small target sits on it, following it as the camera turns. */
    skyMark?: { kind: "star" | "galaxy"; i: number } | null;
    /** True: a long exposure that lifts the aurorae (a composite; the note says so). */
    long?: boolean;
    /** True: seen by an eye, which loses colour in faint light, rather than by a camera, which records it (aurora.ts). */
    eyes?: boolean;
    /** True: how the sky behind is lit (view-controls.ts `SkyLight`). */
    skyLight?: SkyLight;
    /** True, with no sky: the plain colour behind everything, "#rrggbb" (view-controls.ts `behindColour`); null for black. */
    behind?: string | null;
    /** True: the camera's brightness over the view's own exposure (ui-contract camera.ts `exposureScale`), in the shared finish. */
    exposure?: number;
    /** True: the camera's contrast and filter (renderer grade.ts), in visible light. */
    grade?: Grade | null;
    /** True's infrared in false colour by temperature; false: in grey, for a composite to lay in one colour. */
    heatColours?: boolean;
    /** True: the camera's meter (camera.ts): auto's shutter time for a grey card face-on in the star's light at the
     * selected world (or the first lit one), for the camera's dials; null where nothing is lit. */
    onmetered?: (read: CameraMetered | null) => void;
    /** Close-up: the ground under the camera while it is near the world at the centre in True (null when it leaves). */
    onground?: (g: GroundView | null) => void;
    /** DN5: Zoom in at the nearest the camera comes over the world at the centre goes on down to its ground (Land). */
    groundDown?: boolean;
    /** DN5: where the camera stands over the world at the centre when a zoom goes on down: the chart opens Land there. */
    ondown?: (at: { body: string; lat_deg: number; lon_deg: number; height_m: number; heading_deg: number; pitch_deg: number; hour_deg?: number }) => void;
    /** The camera's port (step E): handed up once the stage is made, null when it goes. */
    onport?: (p: ViewPort | null) => void;
    /** Still reading what the picture shows (a world in view without its surface yet): the port's "proper" waits. */
    busy?: () => boolean;
    /** Range rings (RK12), drawn with the HUD round each holder (a body id) in this frame. */
    range?: readonly { holder: string; rings: readonly RangeRing[] }[];
    /** The picture's clock (CLK1, ui-contract picture-clock.ts): every motion here reads its time from it; stopped, the picture is still. */
    clock?: PictureClock | null;
    /** The campaign's epoch on the kernel's clock, seconds: a giant's face carries the kernel's date it is for (JB7). */
    epoch_s?: number | undefined;
    /** The same epoch in seconds from the present, exact: what goes round in hours is placed by it. */
    since_s?: number;
    /** Ships and their tracks (TV5), as the shell reads them for this system at the date shown; drawn in the star's frame. */
    ships?: { now: ShipsAt; tracks: ReadonlyMap<string, Track>; at_s: number } | null;
    /** Whether ships' tracks are drawn with the HUD (the HUD's Tracks tick, TV6). */
    tracks?: boolean;
    /** A course being planned (Voyages' place picker): the kernel's track in the star's frame, metres; drawn in the
     * accent whatever the HUD shows, since choosing where to go is the point of the picture. */
    course?: readonly (readonly [number, number, number])[] | null;
    /** UR8: the campaign's own craft in orbit and what each is built as, drawn beside its world in True. */
    crafts?: readonly CraftHere[];
    /** The moment they were read at, on the picture clock: they are carried on from it while the clock runs. */
    craftsAt_s?: number;
    /** MG1: the system's megastructures, as the kernel works them out (`built_forms`). */
    forms?: readonly FormHere[];
    /** MY1: the districts and styles a hull is dressed from. */
    hullTables?: HullTables | null;
    /** Whether the camera stands beside a craft between the stars: the sky is then wanted on the star map's axes, as that craft's place is told. */
    onbetween?: (is: boolean) => void;
    /** A ship pressed: follow it. */
    onship?: (construct: string) => void;
    /** FC1: a press on a body frames it and a further press steps the ladder (Explore, Play); false: a press only
     * selects and a double-click frames (Edit). */
    pressFrames?: boolean;
    /** FC1: frame this body, at this step or (no step) as a press would; `n` changes for each ask. Taken once. */
    frameAsk?: FrameAsk | null;
    /** The ask was taken. */
    onframeask?: () => void;
    /** The camera bar's lens dial (CB1): a focal length asked from outside, mm, taken once by `n`. */
    zoomAsk?: { mm: number; n: number } | null;
    onzoomask?: () => void;
    /** The focal length drawn at, mm, for the camera bar's lens dial; null when the view goes. */
    onzoom?: (z: { mm: number } | null) => void;
    /** FC1: the steps the selected body has and the one in view (null after the hand has moved the camera). */
    onframing?: (f: Framing | null) => void;
    /** FC3: the free camera's own tools on the view (Orbit or Look around, the Zoom with its stops, Hold its size): the
     * GM's, on every desk (design question 9). A player's seat leaves them off. */
    cameraTools?: boolean;
  } = $props();
  const trueBand = $derived(band === "xray" || band === "infrared" ? band : glow && band !== "visible" && band !== "mag" ? "whole" : "visible");
  /** By the heat of things: hulls and worlds alike. */
  const hot = $derived(trueBand === "infrared");
  /** Its colours are a key's: temperature. */
  const keyed = $derived(hot && heatColours && band !== "mag");
  const craftsShow = $derived(hot || trueBand === "visible");
  const overlay = $derived(hud);
  // Mag (V10e): the picture gives way to the fields, in 3D and True alike: each world's lines and the wind's bubble.
  const mag = $derived(band === "mag");
  // Traced once per change of facts (a few ms a world), never per frame.
  const magShapes = $derived.by(() => {
    const out = new Map<string, MagShape>();
    if (!mag) return out;
    for (const [id, r] of fields) {
      const s = magShape(r);
      if (s) out.set(id, s);
    }
    return out;
  });
  const isTrue = $derived(trueLook);
  // UR8: the craft the camera has gone to, in its world's frame: it circles that instead of the world. Everything is
  // then at its real scale, since the craft stands where it really is.
  let visiting = $state<string | null>(null);
  // SB5: a comet is its coma and its tails, a million times larger than its body, and only lie as they do to scale.
  const cometOf = (b: Body3D | undefined) => (trueLook && b?.comet && hasLight(b.comet) ? b.comet : null);
  const realFor = (b: Body3D | undefined) => scaleAsked || visiting !== null || cometOf(b) !== null;

  /** The bodies, and the places between the stars where craft are. */
  const places = $derived([...new Set(craftsGiven.flatMap((c) => (c.open ? [c.with] : [])))].join("\n"));
  const bodies = $derived(places ? [...given, ...places.split("\n").map(openSpace)] : given);
  const root = $derived(bodies.find((b) => b.parent === null)?.id ?? bodies[0]?.id ?? "");
  let frame = $state<string | null>(null);
  const centreId = $derived(frame && bodies.some((b) => b.id === frame) ? frame : root);
  const realScale = $derived(realFor(bodies.find((b) => b.id === centreId)));
  // The picture's time (CLK1): seconds since the campaign's epoch, from the clock. While it runs, a frame loop moves it
  // on; stopped, it sits at the time in view and nothing moves. Positions follow every frame (at most thirty a
  // second); the star's face, drawn on the CPU, ten times a second.
  const PICTURES_PER_S = 30;
  /** Beside a craft that spins, its turn is the thing watched. */
  const SPIN_PICTURES_PER_S = 60;
  /** How long the picture has run, seconds: a spinning craft turns at its own rate while the clock runs, whatever the
   * clock's rate, and holds where it is while the clock is stopped, as its lamps do. */
  let turned_s = $state(0);
  /**
   * JB7: how far a giant's face is rolled by its jets from its own date (renderer gpu-face-roll.ts); past it the picture
   * waits for the fresh face the chart reads every couple of days of clock, rather than shearing its belts apart.
   */
  const GIANT_ROLL_CAP_S = 4 * constant("day");
  /** `?roll=off` in the page's address: giants' faces drawn as read, unrolled (to tell the roll from the face). */
  const ROLL_OFF = typeof location !== "undefined" && new URLSearchParams(location.search).get("roll") === "off";
  const STAR_PICTURES_PER_S = 10;
  let pictureT = $state(0);
  let starClockT = $state(0);
  // The stage's frame loop runs on while the clock runs (its `clock`); each frame moves the picture's time on at most
  // PICTURES_PER_S times a second and the star's face STAR_PICTURES_PER_S, and a stopped clock sits at the time in view.
  let pictureAt = 0;
  let starAt = 0;
  function followClock(now: number, clock_s: number | null) {
    if (clock_s === null) return;
    const runs = !!clock && clock.rate > 0;
    const per_s = visited?.model?.pose?.spin || visited?.model?.pose?.sections.length || visited?.tie || visited?.heading?.turn ? SPIN_PICTURES_PER_S : PICTURES_PER_S;
    // A gap (the page was away) is not caught up on.
    if (runs && now - pictureAt >= 1000 / per_s - 1 && !reducedMotion()) turned_s += Math.min(0.5, Math.max(0, now - pictureAt) / 1000);
    if (!runs || now - pictureAt >= 1000 / per_s - 1) ((pictureAt = now), pictureT !== clock_s && (pictureT = clock_s));
    if (!runs || now - starAt >= 1000 / STAR_PICTURES_PER_S - 1) ((starAt = now), starClockT !== clock_s && (starClockT = clock_s));
  }
  $effect(() => {
    const c = clock;
    if (!c) return;
    // A new clock (a step, a drag of the ruler, play or stop) sets the picture's time at once.
    untrack(() => {
      const t = pictureNow();
      followClock(t, clockAt(c, t));
    });
  });
  // Each body where its orbit has carried it since the kernel's last answer (its own period, mean motion).
  const moving = $derived(clock ? bodies.map((b) => (b.period_s && b.phase_at_s !== undefined ? (b.path && b.r_m && b.v_m_s ? { ...b, r_m: onward(b, pictureT - b.phase_at_s) } : { ...b, phase_deg: phaseAt(b.phase_deg, b.phase_at_s, b.period_s, pictureT), drawn_at_s: pictureT }) : b)) : bodies);
  /** A stretched orbit's pace changes all the way round, so between the kernel's answers it goes straight on, and no further than they stay good for. */
  const onward = (b: Body3D, dt_s: number): [number, number, number] => {
    const most = (0.05 * Math.hypot(...b.r_m!)) / Math.max(1, Math.hypot(...b.v_m_s!));
    const dt = Math.max(-most, Math.min(most, dt_s));
    return [b.r_m![0] + dt * b.v_m_s![0], b.r_m![1] + dt * b.v_m_s![1], b.r_m![2] + dt * b.v_m_s![2]];
  };
  // The star's frame keeps the scale it is given in a look ahead; every other frame fits its own orbits.
  // Round a star whose worlds' distances nobody here knows, what is built round it says how far out the picture goes.
  const builtOut = (list: readonly Body3D[], id: string): readonly [number, number] | null => {
    const comet = cometOf(list.find((b) => b.id === id));
    if (comet) return [0, cometReach_m(comet, luxAt(list.find((b) => b.id === id)))];
    if (list.some((b) => b.parent === id && b.a_m) || !list.some((b) => b.id === id && (b.parent === null || b.star))) return null;
    const out = forms.flatMap((f) => (f.host === id ? (formReach(f) ?? []) : []));
    return out.length ? [Math.min(...out), Math.max(...out)] : null;
  };
  const layFor = (list: readonly Body3D[], id: string) =>
    (realFor(list.find((b) => b.id === id)) ? layoutReal : layout)(list, id, (list.some((b) => b.id === id && b.parent === null) ? heldOrbits : null) ?? builtOut(list, id));
  /** Chart, turned: the flat chart of the same thing, whose rings, zones and ticks it keeps. */
  const flatOf = $derived(!trueLook && !wire && plan?.centre === centreId ? plan : null);
  /** As far off as it opens. */
  const FRAMED = 26;
  const LENS_DEG = 45;
  let h = $state(0);
  /** The display units one pixel of the flat chart is, seen from there. */
  const flatUnit = $derived((2 * FRAMED * Math.tan((LENS_DEG * Math.PI) / 360)) / Math.max(1, h));
  const lay = $derived.by(() => {
    const l = layFor(moving, centreId);
    return l && flatOf && !realScale ? layoutFlat(l, flatOf, flatUnit) : l;
  });
  /** Where a camera straight above sees just what the flat chart shows. */
  const overFlat = (): Pick<OrbitCam, "dist" | "pan"> | null =>
    flatOf && !realScale ? { dist: FRAMED, pan: [(centre[0] * w - flatOf.at[0]) * flatUnit, (flatOf.at[1] - centre[1] * h) * flatUnit, 0] } : null;
  const t = $derived(lay ? tree(lay.nodes) : tree([]));
  const byId = (id: string | null) => moving.find((b) => b.id === id);
  /** The sky as the GPU draws it: the stars at their gain, and the dome at its own when the sky is lifted (Y5d). */
  function starsDrawn(s: NonNullable<typeof sky>, gain: number, light = skyLight) {
    // Lifted, the dome drawn has the sky's even level taken off (sky-dome.ts `domeFor`), so the band stands on black.
    return s.dome ? { ...s, gain, ...domeFor(s.dome, light, gain) } : { ...s, gain };
  }

  // A body chosen elsewhere opens the frame it is drawn in (a moon: its planet's). Only on a change of selection: a
  // framing step that shows the body from its parent's frame (FC1) must not be pulled back by it.
  let selSeen: string | null = null;
  $effect(() => {
    const s = byId(selection);
    const cid = untrack(() => centreId);
    if (selection === selSeen) return;
    selSeen = selection;
    if (!s || s.id === cid || s.id === ladder?.id) return;
    // Already in sight here as a disc (the rest of the system in True: Earth over the Moon), it stays where it is drawn.
    if ((untrack(() => restDrawn.get(s.id))?.disc_px ?? 0) >= REST_SPOT_PX) return;
    const centreId_ = cid;
    const p = s.parent;
    if (p && p !== root && p !== centreId_) frame = p;
    else if (p === root && centreId_ !== root) frame = null;
  });

  // Camera: orbiting the centre, in display units of this frame.
  let yaw = $state(-0.6);
  let pitch = $state(0.55);
  let dist = $state(26);
  // Slide (rule 11): where the camera looks, in this frame's display units.
  let pan = $state<[number, number, number?]>([0, 0]);
  // "Seen from" (rule 12): picking a fixed view frames it afresh (height, turn, zoom and slide), even when it is the
  // one already shown; Free keeps what the hands did.
  // Only a real change of either reframes: the props are read again whenever the view choice changes at all (HUD,
  // band, exposure), and those must leave the camera where it is.
  let framedAs = "";
  $effect(() => {
    const s = seen;
    const key = `${s}|${reframe ?? 0}`;
    if (key === framedAs) return;
    framedAs = key;
    if (s === "free") return;
    pitch = SEEN_ELEVATION[s];
    yaw = -0.6;
    dist = 26;
    pan = [0, 0];
    fovDeg = LENS_DEG;
    ladder = null;
    dropHead();
    roll = 0;
    following = null;
  });
  // Changing the scale changes what a distance means: start the camera again from its usual place.
  let lastScale: boolean | null = null;
  $effect(() => {
    const r = realScale;
    if (lastScale !== null && r !== lastScale && !untrack(() => visiting)) ((dist = 26), (pan = [0, 0]), (fovDeg = LENS_DEG), (ladder = null), dropHead(), (following = null));
    lastScale = r;
  });
  // Real scale lets the camera come much closer: the worlds are small. True lets it come down to a grazing orbit over
  // the world at the centre (close-up, Alex 25 Nov): a few km over its ground (renderer close-up.ts). A star at the
  // centre lets it come in until its whole disc fills the view, limb and prominences in sight.
  const centreBody = $derived(lay?.centre);
  /** Between the stars: nothing is at the centre. */
  const between = $derived(!!centreBody?.open);
  const centreStar = $derived(!!centreBody && centreBody.parent === null);
  const centreR = $derived(!centreBody ? 0 : realScale ? (lay ? lay.dist(centreBody.radius_m ?? 0) : 0) : 0.55);
  /** The drawing's units in a metre, round the world at the centre. */
  const perM = $derived(centreBody?.radius_m && centreR > 0 ? centreR / centreBody.radius_m : 0);
  // One clear of every world is placed by its star (TV12), which the log knows only as that.
  // A flight's log names its worlds by their names or their addresses, and what it is clear of them all beside is the star.
  // One put in orbit round the star by hand names the system it is in.
  const worldOf = (w: string) => (w === "star" || root.startsWith(`${w}/`) ? root : bodies.some((b) => b.id === w) ? w : bodies.find((b) => b.name === w)?.id) || w;
  const craftsRead = $derived(craftsGiven.some((c) => worldOf(c.with) !== c.with) ? craftsGiven.map((c) => ({ ...c, with: worldOf(c.with) })) : craftsGiven);
  const crafts = $derived(craftsRead.length ? standing(craftsAt_s === undefined || !clock ? craftsRead : craftsRead.map((c) => carried(c, pictureT - craftsAt_s, clock.rate > 0)), turned_s, clock?.rate ?? 0) : craftsRead);
  // The craft visited, once its build is here, and where it is.
  const visited = $derived(visiting && isTrue && perM > 0 ? (crafts.find((c) => c.id === visiting && c.with === centreId && c.model) ?? null) : null);
  // Told once the craft is here to be seen: the sky, asked for first, would hold up the reading of its build.
  const standsBetween = $derived(between && !!visited);
  $effect(() => onbetween?.(standsBetween));
  const beside = $derived(visited ? besideOf(visited, crafts) : null);
  // MY1: a megastructure with a hull is gone to as a craft is, and stands far bigger than the camera's way round it.
  let besideIt = $state(false);
  const visitedForm = $derived.by<({ f: FormHere } & FormMiddle) | null>(() => {
    if (!visiting || visited || !isTrue || !lay || !centreBody) return null;
    const f = forms.find((x) => x.address === visiting && x.host === centreId);
    const place = f && formPlace(f, centreBody, null);
    const g = place && formDrawn(f, place);
    const middle = g && formMiddle(g);
    return f && middle ? { f, ...(besideIt && middle.other ? { ...middle.other, other: middle.other } : middle) } : null;
  });
  const visitAt = $derived<Vec3 | null>(beside ? [beside.at_m[0] * perM, beside.at_m[1] * perM, beside.at_m[2] * perM] : visitedForm?.at ?? null);
  const visitR = $derived(beside ? beside.reach_m * perM : (visitedForm?.r ?? 0));
  // Two on a line that is let out (AT2): the camera draws back with them, so both stay as they were in the frame.
  let framed: { id: string; r: number } | null = null;
  $effect(() => {
    const now = visited && visitR > 0 ? { id: visited.id, r: visitR } : null;
    if (now && framed?.id === now.id && Math.abs(now.r / framed.r - 1) > 1e-6) dist = untrack(() => dist) * (now.r / framed.r);
    framed = now;
  });
  const pivot = $derived<Vec3>(visitAt ? [visitAt[0] + pan[0], visitAt[1] + pan[1], visitAt[2] + (pan[2] ?? 0)] : [pan[0], pan[1], pan[2] ?? 0]);
  const FOV_NARROW = fovOfMm(ZOOM_MM_MAX);
  const FOV_WIDE = fovOfMm(ZOOM_MM_MIN);
  // Look around (FC3, design 4.2): the eye held where it was and the head turned; null while the camera orbits.
  let heldEye = $state<Vec3 | null>(null);
  let head = $state<{ yaw: number; pitch: number } | null>(null);
  const lookingAround = $derived(!!heldEye && !!head);
  function dropHead() {
    heldEye = null;
    head = null;
    fly = false;
  }
  // FC6, Fly (design 4.2): Look around with the eye free to go anywhere. Keys or the stick move it; speed follows how
  // near the nearest thing drawn is. A camera, no more: no mass, no fuel, nothing piloted.
  let fly = $state(false);
  const camMove = $derived<"orbit" | "look" | "fly">(fly && lookingAround ? "fly" : lookingAround ? "look" : "orbit");
  // What each move is for, and what the mouse, wheel, keys and fingers do in it (Alex, 10 Dec 2026): Orbit keeps the
  // subject in the middle and circles it; Look around keeps the camera where it is and turns its head; Fly goes
  // anywhere, steered as a space sim is.
  const MOVE_HINT = {
    orbit: "Orbit: circles what is in the middle, over the poles too · drag to circle · wheel or + − nearer and farther",
    look: "Look around: the camera stays put and turns · drag to look · wheel or + − zoom the lens",
    fly: "Fly: go anywhere · drag to steer · right-drag to slide · wheel forward and back · W S A D R F move, Q E roll, Shift faster",
  } as const;
  const MOVE_FINGERS = {
    orbit: "Orbit: one finger circles, two fingers pinch nearer and farther.",
    look: "Look around: one finger looks, two fingers pinch the zoom.",
    fly: "Fly: the stick moves, one finger steers, two fingers slide, pinch forward and back, twist to roll.",
  } as const;
  const MOVE_HELP = {
    orbit: "Orbit: what is in the middle stays there and the camera circles it, over the poles with no stop. Drag circles (Shift-drag slides the middle), the wheel and + − go nearer and farther, the arrows circle. Fingers: one circles, two pinch.",
    look: "Look around: the camera stays where it is and turns its head, near a world about its upright so the horizon stays level. Drag or the arrows look, the wheel and + − zoom the lens. Fingers: one looks, two pinch the zoom.",
    fly: "Fly: go anywhere, steered as a space sim is. Drag steers (the view follows the hand), right-drag slides across, the wheel goes forward and back. Keys with the picture chosen: W S forward and back, A D sideways, R F up and down, Q E roll, arrows steer, Shift is faster. Fingers: the stick moves, one finger steers, two slide, pinch goes forward and back, twist rolls. Speed follows how near the nearest thing is.",
  } as const;
  // FC5: roll about the line of sight (design 4.4), radians, the picture turned clockwise positive; kept as the record's up.
  let roll = $state(0);
  // FC5: Follow (design 4.4): the camera keeps a body framed as the clock runs; null when it follows nothing.
  let following = $state<string | null>(null);
  const closeUp = $derived((isTrue || !!wire) && centreR > 0 && pan[0] === 0 && pan[1] === 0 && !pan[2] && !lookingAround && !visitAt);
  /** The drawn surface of the world at the centre on the way to `eye`, from its middle: it is not round where its spin flattens it. */
  const surfaceR = (eye: Vec3): number => (centreBody && !centreStar && figures.has(centreBody.id) ? centreR * surfaceToward(intoAxes(eye, ownAxes(centreBody)), figures.get(centreBody.id)) : centreR);
  const underR = $derived(closeUp ? surfaceR([Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)]) : centreR);
  const MIN = $derived(visitedForm ? visitR * (visitedForm.near ?? (visitedForm.from ? 0.05 : HULL_NEAR)) : visitAt ? visitR * VISIT_NEAR : closeUp ? closeMin(underR, centreBody?.radius_m, centreStar) : realScale ? 0.3 : 4);
  const MAX = $derived(visitAt ? visitR * VISIT_FAR : 60);
  let w = $state(0);
  // The notes fold behind "About this picture" on every width (PictureNotes): unfolded they covered the worlds on a
  // phone (3 Dec 2026, a tap meant for Mars) and buried the picture on a desk (7 Dec 2026, System True on entering Sol).
  const narrow = $derived(w > 0 && w < 700);
  // The lens (FC1): 45 degrees across the height unless a framing step chose a longer or wider one (shotFor).
  let fovDeg = $state(LENS_DEG);
  const FOV = $derived((fovDeg * Math.PI) / 180);
  // Low over a flattened world and turned toward its equator, the eye rises with the ground: it never goes under it.
  const eyeDist = $derived(closeUp && !centreStar ? Math.max(dist, underR + 0.1 * (MIN - underR)) : dist);
  const orbitEyeAt = $derived<Vec3>([pivot[0] + eyeDist * Math.cos(pitch) * Math.cos(yaw), pivot[1] + eyeDist * Math.cos(pitch) * Math.sin(yaw), pivot[2] + eyeDist * Math.sin(pitch)]);
  const eyeAt = $derived<Vec3>(lookingAround ? heldEye! : orbitEyeAt);

  // ── Out among the stars (UR6): one turn of the wheel goes on between this system and the stars round it. ──
  /** Where the wheel that came in was closing on, parsecs: where this stands, till it is next opened. */
  let metAt = $state.raw<Vec3 | null>(null);
  /** As far off as frames the whole system: past it the picture leans over to the star map's north and the worlds are one with their star. */
  const ROUND = 40;
  const amongStars = $derived.by<LevelFrame | null>(() => {
    const at = levels?.place;
    if (!at || !lay || centreId !== root || between || visitAt || lookingAround || !(isTrue || wire)) return null;
    const r = centreBody?.radius_m ?? 0;
    // Beyond its outermost orbit a readable drawing goes on at that orbit's own scale.
    const m_per_unit = lay.outer_m > 10 * r ? lay.outer_m / 10 : r > 0 && centreR > 0 ? r / centreR : 0;
    return m_per_unit > 0 ? placeFrame(metAt ?? at.pc, at.to_galaxy, m_per_unit) : null;
  });
  /** As far out as the wheel goes. */
  const OUT = $derived(amongStars ? Math.max(MAX, outEnd("system", amongStars, FOV)) : MAX);
  /** How much of the way out to the stars the camera is, 0 with the system framed. */
  const outward = (d: number) => (amongStars && OUT > ROUND ? Math.max(0, Math.min(1, Math.log(d / ROUND) / Math.log(OUT / 1.2 / ROUND))) : 0);
  const lean = $derived.by(() => {
    const u = outward(dist);
    if (!(u > 0) || !amongStars) return 0;
    const f: Vec3 = [-Math.cos(pitch) * Math.cos(yaw), -Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch)];
    return u * u * (3 - 2 * u) * rollFor(f, skyUpIn(amongStars));
  });
  let coming = $state.raw<EyeAt | null>(null);
  $effect(() => {
    const [at, f] = [coming, amongStars];
    if (!at || !f) return;
    untrack(() => {
      // Told again with the system where the wheel found it, so nothing moves as it is come to.
      if (at.goal && !metAt) return void (metAt = at.goal.map((x) => x * 1e6) as Vec3);
      const { cam: c } = orbitIn(f, at);
      ((flying += 1), (framings += 1), (tweening = false));
      ((yaw = c.yaw), (pitch = c.pitch), (pan = [0, 0]), (roll = 0), (fovDeg = LENS_DEG), (following = null), (ladder = null));
      dist = Math.min(OUT, Math.max(MIN, c.dist));
      handMoved = true;
      coming = null;
    });
  });
  const headDir = $derived<Vec3 | null>(lookingAround ? lookOfHead(head!) : null);
  // Where the line of sight meets the picture, as shares (renderer stage/project.ts `clearCentre`), and the size of
  // the part nothing covers, which framing fits.
  const centre = $derived(clearCentre(w, h, covered));
  const clearW = $derived(Math.max(1, w - 2 * Math.abs(centre[0] - 0.5) * w));
  const clearH = $derived(Math.max(1, h - 2 * Math.abs(centre[1] - 0.5) * h));
  const cx = $derived(w * centre[0]);
  const cy = $derived(h * centre[1]);
  const cam = $derived<Camera>({
    frame: centreId,
    eye: eyeAt,
    // Near the world the view tips toward its horizon; from three radii out it looks at the centre. Looking around,
    // along the head.
    look: headDir ? [eyeAt[0] + headDir[0] * Math.max(1, dist), eyeAt[1] + headDir[1] * Math.max(1, dist), eyeAt[2] + headDir[2] * Math.max(1, dist)] : closeUp ? grazeLook(eyeAt, [0, 0, 0], underR, FOV, Math.cos(roll) < 0 ? [0, 0, -1] : [0, 0, 1]) : pivot,
    fovY: FOV,
    width: Math.max(1, w),
    height: Math.max(1, h),
    roll: roll + lean,
    centre,
  });
  // The near plane comes down under the camera's height, so the ground is never clipped.
  const nearIn = $derived(closeUp ? Math.min(1e-3, Math.max(1e-9, (eyeDist - underR) * 0.2)) : visitedForm ? Math.min(1e-3, Math.max(1e-9, visitedForm.gap(eyeAt) * 0.2)) : visitAt ? Math.min(1e-3, Math.max(1e-9, (Math.hypot(...eyeAt) - centreR) * 0.05)) : lookingAround && centreR > 0 ? Math.min(1e-3, Math.max(1e-9, (Math.hypot(...eyeAt) - centreR) * 0.2)) : 1e-3);
  // The ground under the camera, for the detail ladder's deep tiles (VP3 part 4), at most five times a second.
  let groundAt = 0;
  let groundSent: string | null = null;
  // The world under the camera, said on the chart for tests ("" when none).
  let groundUnderId = $state("");
  $effect(() => {
    if (!onground) return;
    // Any camera near the world at the centre has ground under it: orbiting close in, and held there too (Look around,
    // Fly, Stand over; 10 Dec 2026, an Earthrise stood 110 km over the Moon drew no ground). groundUnder says null
    // beyond its reach.
    const g = (closeUp || visitAt || (isTrue && lookingAround && centreR > 0)) && centreBody && !centreStar && !between ? groundUnder(centreBody.id, cam.eye, [0, 0, 0], surfaceR(cam.eye), centreBody.radius_m, cam.fovY, cam.height, ownAxes(centreBody)) : null;
    // OB2: where the ground under the camera is out of the picture (a world's edge behind a ship), the ground in it.
    const ahead = g && centreBody?.radius_m ? groundAhead(cam, [0, 0, 0], centreR, centreBody.radius_m, ownAxes(centreBody)) : undefined;
    if (g && ahead) g.ahead = ahead;
    const now = performance.now();
    const k = g ? `${g.body}|${g.toward.join(",")}|${g.m_per_px}|${ahead?.map((a) => a.toward.map((x) => Math.round(x * 1e5)).join(",")).join(";") ?? ""}` : "";
    if (k === groundSent || (g && groundSent && now - groundAt < 200)) return;
    groundAt = now;
    groundSent = k;
    groundUnderId = g?.body ?? "";
    onground(g);
  });

  // The world a pose last brought to the centre (the port's `place`, below), marked on the chart for scripts.
  let aimedAt = $state("");
  $effect(() => {
    // The centred world's axes now (x toward longitude 0, z its pole), for tools that read them on demand (the
    // reference postcards, scripts/trailer/match-frame.mjs): a property on the chart, so a turning world writes nothing.
    if (host) (host as HTMLElement & { axesNow?: () => unknown }).axesNow = () => untrack(() => centreBody?.axes ?? null);
  });

  function enter(id: string) {
    flying += 1; // a fly-in still under way stops here, or it would drag the camera on in the new frame
    framings += 1;
    tweening = false;
    visiting = null;
    frame = id;
    dist = 26;
    fovDeg = LENS_DEG;
    dropHead();
    roll = 0;
    following = null;
    ladder = { id, step: "moons" };
    onselect(id);
  }
  // A click on a body flies in to its close-up (Alex, 24 Nov: "do some zoom tricks to fool the user into feeling we are
  // zooming"). Not one continuous zoom across scales: the camera rushes at the body in this frame, the frame changes
  // to the body's own while the eye is close, and the camera eases back out to show it with its moons. Two short
  // moves that read as one; no motion when the person asks for less.
  let flying = 0;
  // Whether a fly-in is under way, from the first move to the last, said on the chart (data-flying) so a test can wait
  // for it to finish rather than guess from the camera holding still.
  let tweening = $state(false);
  let flights = 0;
  const easeIn = (u: number) => u * u * u;
  const easeOut = (u: number) => 1 - (1 - u) ** 3;
  function tweenCam(to: { pan: [number, number, number?]; dist: number; fov?: number }, ms: number, ease: (u: number) => number): Promise<boolean> {
    const run = ++flying;
    const from = { pan: [...pan] as [number, number, number?], dist, fov: fovDeg };
    // On the picture time (CLK4): a held, stepped picture steps a fly-in frame by frame.
    const t0 = pictureNow();
    return new Promise((done) => {
      const step = (now: number) => {
        if (run !== flying) return done(false);
        const u = Math.min(1, (now - t0) / ms);
        const e = ease(u);
        pan = [from.pan[0] + (to.pan[0] - from.pan[0]) * e, from.pan[1] + (to.pan[1] - from.pan[1]) * e, (from.pan[2] ?? 0) + ((to.pan[2] ?? 0) - (from.pan[2] ?? 0)) * e];
        // Distance in proportion, so the rush feels even from far out to close in.
        dist = from.dist * (to.dist / from.dist) ** e;
        if (to.fov) fovDeg = from.fov * (to.fov / from.fov) ** e;
        if (u < 1) pictureFrame(step);
        else done(true);
      };
      pictureFrame(step);
    });
  }
  // Arriving at a world in True, the camera turns to three-quarter light: this far round from its star (about 50°),
  // as a globe is lit to be photographed, so its craters and ranges cast shadows near the terminator. Seen from the
  // star's side (full phase) the same relief shows no shadow at all and a world reads flat (Alex, 25 Nov).
  const LIT_TURN = 0.9;
  async function litTurn(id: string) {
    if (!isTrue || hasChildren(bodies, id)) return;
    await tick();
    const b = byId(id);
    if (!b || centreId !== id) return;
    const l = lightOf(b);
    if (Math.hypot(l[0], l[1]) > 0) yaw = Math.atan2(l[1], l[0]) + LIT_TURN;
  }

  // FC1, the framing ladder (free camera design 4.4): a press frames a body with its moons, again alone, again with its
  // parent, then round; the star leads with its close-up, then the whole system. Where each step stands and which lens
  // it takes is ui-contract framing.ts (`shotFor`), the one shot function, from what this view draws: sizes and orbits
  // in this view's own display units, so the shot and the picture cannot disagree.
  let ladder = $state<{ id: string; step: FrameStep } | null>(null);
  /** The hand has turned or zoomed since the last step: the camera is the person's (V3's rule), the strip marks no step. */
  let handMoved = $state(false);
  /** A body drawn at the centre of its frame: Readable draws every centre 0.55 across; Real, its own size. */
  /** Of the ten display units its light reaches out to, how many a comet is framed by. */
  const COMET_FILLS = 3;
  const centreSize = (b: Body3D, l: NonNullable<ReturnType<typeof layout>>) => (realFor(b) ? l.dist(b.radius_m ?? 0) : 0.55);
  function factsOf(list: readonly Body3D[], id: string): { facts: FrameFacts; parent: Body3D | undefined } | null {
    const b = list.find((x) => x.id === id);
    const own = b ? layFor(list, id) : null;
    if (!b || !own) return null;
    // The furthest moon's ring, and its own drawn size (Readable draws a moon about 0.13 across).
    const ringMax = own.placed.reduce((m, k) => Math.max(m, own.ring.get(k.id) ?? 0), 0);
    const satellites = ringMax > 0 ? ringMax + (realFor(b) ? 0 : 0.2) : 0;
    const up = b.parent ? list.find((x) => x.id === b.parent) : undefined;
    let parent = 0;
    if (up) {
      const pl = layFor(list, up.id);
      const n = pl?.nodes.find((x) => x.id === id);
      if (pl && n) parent = Math.hypot(n.local[0], n.local[1], n.local[2]) + centreSize(up, pl);
    }
    // A comet is as large as what is seen of it.
    return { facts: { radius: cometOf(b) ? COMET_FILLS : centreSize(b, own), satellites, parent, system: up ? 0 : satellites }, parent: up };
  }
  const LENSES = { fov_min_deg: 0.5, fov_max_deg: 90 };
  let framings = 0;
  /** Whether the last step framed a comet by its light: until the kernel has said how it looks, only its body is there to frame. */
  let framedLit = false;
  $effect(() => {
    if (!cometOf(bodies.find((b) => b.id === centreId))) return;
    untrack(() => {
      if (!framedLit && ladder?.id === centreId && !handMoved && ladder.step !== "parent") void frameAt(ladder.id, ladder.step);
    });
  });
  // A comet's frame fits its light, so it grows tens of thousands of times when that arrives, and goes on changing as
  // the comet nears its star. A camera stood somewhere in metres (a postcard's) stays there; one held still to look round
  // does too. Otherwise a card opened before the light was in was left far outside the whole comet.
  let posed: { pose: Pose; took: OrbitCam } | null = null;
  let drawnTo: { id: string; lit: boolean; per_m: number } | null = null;
  $effect.pre(() => {
    const now = { id: centreId, lit: !!cometOf(centreBody ?? undefined), per_m: perM };
    untrack(() => {
      const was = drawnTo;
      if (!(now.per_m > 0)) return;
      drawnTo = now;
      if (!was || was.id !== now.id || was.per_m === now.per_m || !(was.lit || now.lit) || !(posed || lookingAround)) return;
      // Nobody has moved it since: it is stood again, as the old frame may have been too small to hold where it was asked to be.
      const at = posed?.took;
      if (posed && at && at.dist === dist && at.yaw === yaw && at.pitch === pitch) {
        const again = camOfPose(posed.pose, at);
        if (typeof again !== "string") return camTake(again);
      }
      ({ dist, pan, heldEye } = sameMetres({ dist, pan, heldEye }, now.per_m / was.per_m));
    });
  });
  async function frameAt(id: string, step: FrameStep) {
    const f = factsOf(moving, id);
    if (!f) return;
    posed = null;
    framedLit = !!cometOf(moving.find((b) => b.id === id));
    const target = step === "parent" ? (f.parent?.id ?? root) : step === "system" ? root : id;
    if (visiting) endVisit();
    ladder = { id, step };
    handMoved = false;
    dropHead();
    following = null;
    const run = ++framings;
    const still = reducedMotion() || typeof requestAnimationFrame !== "function";
    tweening = !still;
    try {
      // Into a body drawn in this frame: the camera rushes at it first (Alex, 24 Nov: "do some zoom tricks to fool the
      // user into feeling we are zooming"), then the frame changes while the eye is close and it eases out to the shot.
      const node = target !== centreId ? lay?.nodes.find((n) => n.id === target) : undefined;
      if (node && !still) {
        const near = Math.max(MIN, Math.min(3, dist / 6));
        if (!(await tweenCam({ pan: [...node.local] as [number, number, number], dist: near }, 380, easeIn))) return;
      }
      // With its parent: the parent's frame, looking at the body where it is drawn there. Worked out before the frame
      // changes, so the frame, the look and the distance change in one step: a picture drawn between them would put the
      // body off screen for a moment and take the keyboard's focus with its pin.
      const at = target !== id ? layFor(moving, target)?.nodes.find((n) => n.id === id)?.local : undefined;
      const toPan: [number, number, number?] = at ? [at[0], at[1], at[2]] : [0, 0];
      const changed = target !== centreId;
      if (changed) {
        flying += 1;
        frame = target === root ? null : target;
        pan = toPan;
        dist = node ? 2.5 : Math.max(0.3, Math.min(MAX, dist * 0.35));
      }
      await tick();
      if (run !== framings) return;
      const shot = shotFor(step, f.facts, { fov_deg: LENS_DEG, aspect: clearW / clearH }, { min: MIN, max: MAX, ...LENSES });
      if (target === id) await litTurn(id);
      if (run !== framings) return;
      if (still) ((pan = toPan), (dist = shot.distance), (fovDeg = shot.fov_deg));
      else await tweenCam({ pan: toPan, dist: shot.distance, fov: shot.fov_deg }, 620, easeOut);
    } finally {
      if (run === framings) tweening = false;
    }
  }
  /** A press on a body: select it and, where presses frame (or `frames`), frame it, or step its ladder if it is framed. */
  function press(id: string, frames = pressFrames) {
    onselect(id);
    if (!frames) return;
    const f = factsOf(moving, id);
    if (!f) return;
    void frameAt(id, nextFrameStep(frameSteps(f.facts), ladder?.id === id ? ladder.step : null));
  }
  // Leaving the view takes its strip with it.
  $effect(() => () => untrack(() => onframing)?.(null));
  // An ask from outside the view (the steps strip, the picker): taken once.
  // An ask made before this view opened (on the flat chart, say) is not for it.
  let askSeen = untrack(() => frameAsk?.n ?? -1);
  $effect(() => {
    const a = frameAsk;
    if (!a || a.n === askSeen) return;
    askSeen = a.n;
    untrack(() => {
      const id = a.id === "@system" ? root : a.id;
      if (crafts.some((c) => c.id === id)) (onship?.(id), void visit(id));
      else if (forms.some((f) => f.address === id)) void visitForm(id);
      else if (byId(id) && a.move) cameraMove(id, a.move);
      else if (byId(id)) {
        if (a.step) (a.id !== "@system" && onselect(id), void frameAt(id, a.step));
        else press(id, true);
      }
      onframeask?.();
    });
  });
  // What the strip shows: the selected body's steps (from the bodies as they are, not as the clock moves them) and the
  // step in view. Said only when it changes.
  let framingSent = "";
  $effect(() => {
    if (!onframing) return;
    const id = selection && bodies.some((b) => b.id === selection) ? selection : null;
    const f = id ? factsOf(bodies, id) : null;
    const steps = f ? frameSteps(f.facts) : [];
    const step = id && ladder?.id === id && !handMoved ? ladder.step : null;
    const out: Framing | null = id && f ? { subject: id, steps: steps.map((s) => ({ step: s, label: frameStepWords(s, f.parent?.name) })), step } : null;
    const k = JSON.stringify(out);
    if (k === framingSent) return;
    framingSent = k;
    onframing(out);
  });
  // UR8: go to a craft: its world comes to the centre, and the camera stands off it with the world's edge behind.
  async function visit(id: string) {
    const c = crafts.find((x) => x.id === id);
    if (!c || !isTrue || !byId(c.with)) return;
    // OB2: asked again while already beside it, a view turned by hand stays as it was turned.
    if (visited?.id === id && handMoved) return;
    flying += 1;
    const run = ++framings;
    tweening = false;
    ladder = null;
    dropHead();
    roll = 0;
    following = null;
    visiting = id;
    frame = c.with === root ? null : c.with;
    pan = [0, 0];
    fovDeg = LENS_DEG;
    // Its build may still be on its way, behind a world's reads: nine seconds in headless Chromium, so up to a minute.
    for (let i = 0; i < 3750 && !visited; i++) {
      await new Promise((r) => setTimeout(r, 16));
      if (run !== framings || visiting !== id) return;
      // Asked for as the date or its flight changed, it may turn out to be beside something else.
      const now = crafts.find((x) => x.id === id)?.with;
      if (now && byId(now)) frame = now === root ? null : now;
    }
    if (!visited || !centreBody?.radius_m) return void (visiting = null);
    // With no world to look down on, from a little ahead of it and to one side, the brighter half of the sky behind the camera.
    const v = visited.way?.v ?? [1, 0, 0];
    const at = between ? { yaw: Math.atan2(v[1], v[0]) + 0.9, pitch: 0.3 } : firstLook(visited.near.r_m, centreBody.radius_m, FOV, lightOf(centreBody));
    ({ yaw, pitch } = at);
    dist = visitFrom(visitR, FOV, Math.min(clearW, clearH) / Math.max(1, h));
    handMoved = false;
  }
  /** Go to a megastructure's hull: its host comes to the centre, and the camera stands off it on its lit side. */
  async function visitForm(id: string, other = false) {
    const f = forms.find((x) => x.address === id);
    if (!f || !isTrue || !byId(f.host)) return;
    flying += 1;
    const run = ++framings;
    tweening = false;
    ladder = null;
    dropHead();
    roll = 0;
    following = null;
    visiting = id;
    besideIt = other;
    frame = f.host === root ? null : f.host;
    pan = [0, 0];
    fovDeg = LENS_DEG;
    for (let i = 0; i < 60 && !visitedForm; i++) {
      await new Promise((r) => setTimeout(r, 16));
      if (run !== framings || visiting !== id) return;
    }
    if (!visitedForm || !centreBody) return void (visiting = null);
    const at = visitedForm.at;
    const away = Math.hypot(...at) || 1;
    // A little to the side of the star, so its relief shows. A ring round a star is lit on its inside alone: from there,
    // over its rim.
    const from = visitedForm.from;
    ({ yaw, pitch } = from ? { yaw: Math.atan2(from[1], from[0]), pitch: Math.max(-1.2, Math.min(1.2, Math.asin(from[2]))) } : centreStar ? { yaw: Math.atan2(-at[1], -at[0]) + 0.6, pitch: 0.7 } : firstLook([at[0] / away, at[1] / away, at[2] / away], 1 / 3, FOV, lightOf(centreBody)));
    dist = (visitR / Math.sin((Math.min(1, clearW / clearH) * FOV) / 2)) * 1.15;
    // Ground on the inside of a shell: what is overhead there is the star.
    if (from && visitedForm.up) roll = rollFor([-from[0], -from[1], -from[2]], visitedForm.up);
    handMoved = false;
  }
  function endVisit() {
    if (between) frame = null;
    if (visitedForm?.up) roll = 0;
    visiting = null;
    dist = 26;
    pan = [0, 0];
    fovDeg = LENS_DEG;
    dropHead();
  }
  function leave() {
    if (visiting) return endVisit();
    // Coming back out stops a fly-in still under way: left running, it carried on setting the camera after the frame
    // changed, so a quick "‹ back" (or a slow device) left the view part-way into a close-up of the frame just left.
    flying += 1;
    framings += 1;
    tweening = false;
    const back = centreId;
    frame = byId(centreId)?.parent && byId(centreId)!.parent !== root ? byId(centreId)!.parent : null;
    dist = 26;
    pan = [0, 0];
    fovDeg = LENS_DEG;
    ladder = null;
    dropHead();
    onselect(back);
  }
  // At the nearest the camera may come, with nothing chosen to enter, Zoom in has nothing left to do.
  const atFloor = $derived(lookingAround ? fovDeg <= FOV_NARROW * (1 + 1e-9) : dist <= MIN * (1 + 1e-9) && !canEnterNow() && !canGoDown());
  // DN5 (Alex, 7 Dec 2026): at the floor over a world whose ground the chart can open, Zoom in goes on down to it, at
  // the point under the camera and the same height, looking the same way; the camera here does not move.
  function canGoDown(): boolean {
    return closeUp && groundDown && !!ondown && !!centreBody && !centreStar && !!centreBody.radius_m;
  }
  let wentDown = $state(0);
  function goDown(): boolean {
    const b = centreBody;
    if (!canGoDown() || !b?.radius_m) return false;
    const at = standOver(cam.eye, cam.look, [0, 0, 0], underR, b.radius_m, ownAxes(b));
    if (!at) return false;
    wentDown++;
    const [here, star] = [localOf(b.id), localOf(root)];
    const hour = here && star ? { hour_deg: starHour(at.lon_deg, [star[0] - here[0], star[1] - here[1], star[2] - here[2]], ownAxes(b)) } : {};
    ondown!({ body: b.id, ...at, ...hour });
    return true;
  }
  function canEnterNow(): boolean {
    const sel = byId(selection);
    return !!sel && sel.id !== centreId && hasChildren(bodies, sel.id);
  }
  // ── On to the world under the hand (UR6). The wheel closes on it where it is drawn, and its own frame takes over with the
  // camera where it stands; going out it gives back to the one round it the same way. ──
  const WORLD_PX = 40;
  /** One turn of the wheel goes on to what it set out for, ms between notches. */
  const SAME_TURN_MS = 600;
  let wheelAt: { clientX: number; clientY: number; timeStamp: number } | null = null;
  let toward: { id: string; at: number } | null = null;
  const wheelGoesOn = $derived(!!levels && (isTrue || !!wire) && !visitAt && !between);
  function underHand(): string | null {
    const e = wheelAt;
    wheelAt = null;
    if (!e || !host || !wheelGoesOn || dist > ROUND) return null;
    if (!toward || e.timeStamp - toward.at > SAME_TURN_MS || !drawnAt(toward.id)) {
      const box = host.getBoundingClientRect();
      const [x, y] = [e.clientX - box.left, e.clientY - box.top];
      let near = WORLD_PX;
      toward = null;
      for (const { b, p } of pins) {
        if (!p || !drawnAt(b.id)) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < near) ((near = d), (toward = { id: b.id, at: 0 }));
      }
    }
    if (toward) toward.at = e.timeStamp;
    return toward?.id ?? null;
  }
  /** How many of this frame's units a world drawn in it has to one of its own frame's. */
  function unitsOf(id: string, l: typeof lay): number {
    const b = moving.find((x) => x.id === id);
    const own = b && layFor(moving, id);
    if (!b || !own || !l) return 0;
    // A comet's own frame is to scale though the one round it is not: its reach of light is as large here as its tail is drawn.
    if (cometOf(b) && !realFor(moving.find((x) => x.id === b.parent))) return Math.hypot(...placeNear(b, l, false)([own.outer_m, 0, 0])) / 10;
    return realScale ? l.dist(b.radius_m ?? 0) / own.dist(b.radius_m ?? 0) : sizeOf(b, false) / sizeOf(b, true);
  }
  function takeFrame(id: string, c: { pan: [number, number, number]; dist: number }) {
    flying += 1;
    framings += 1;
    ((tweening = false), (ladder = null), (following = null));
    frame = id === root ? null : id;
    ((pan = c.pan), (dist = c.dist));
  }
  /** The wheel, going in to a world: true when it has taken this notch. */
  function wheelIn(f: number): boolean {
    const id = underHand();
    const at = id && drawnAt(id);
    if (!at || (id === centreId && pan[0] === 0 && pan[1] === 0 && !pan[2])) return false;
    const size = id === centreId ? 1 : unitsOf(id!, lay);
    if (!(size > 0)) return false;
    const end = id === centreId ? Math.min(dist, ROUND / 4) : COME_IN * size;
    const to = Math.max(id === centreId ? MIN : 0, dist * f);
    const off = closingIn([pan[0] - at[0], pan[1] - at[1], (pan[2] ?? 0) - at[2]], dist, to, end);
    const k = Math.hypot(...off) < 1e-3 * to ? 0 : dist > end ? 1 : f * f;
    pan = [at[0] + off[0] * k, at[1] + off[1] * k, at[2] + off[2] * k];
    dist = to;
    if (id === centreId || dist > end) return true;
    takeFrame(id!, acrossFrames({ pan, dist }, at, size, true));
    // A card already open follows; none is opened, or it would come up under the hand and take the wheel.
    if (selection && selection !== root) onselect(id!);
    return true;
  }
  /** The wheel, going out from a world's own frame: true when it has gone over to the one round it. */
  function wheelOut(to: number): boolean {
    const up = centreBody?.parent;
    if (!wheelGoesOn || !up || to < GO_OUT) return false;
    const l = layFor(moving, up);
    const at = l?.nodes.find((n) => n.id === centreId)?.local;
    const size = at ? unitsOf(centreId, l) : 0;
    if (!at || !(size > 0)) return false;
    takeFrame(up, acrossFrames({ pan, dist: to }, at, size, false));
    return true;
  }

  // Rule 4: zoom past what the frame carries hands over to the chosen body's frame, or back up.
  function zoomBy(f: number) {
    // Near a world in True a step scales the height over its ground, so the last kilometres take as many steps as the first.
    handMoved = true;
    // Looking around the eye stays put: the wheel and + and − change the Zoom instead (design 4.2).
    if (lookingAround) return setZoomFov(fovDeg * f);
    if (f < 1 && wheelIn(f)) return;
    wheelAt = null;
    const next = closeUp ? zoomNear(dist, underR, f) : dist * f;
    if (f > 1 && wheelOut(next)) return;
    if (next < MIN && dist <= MIN * (1 + 1e-9) && goDown()) return;
    const sel = byId(selection);
    if (f < 1 && next < MIN && sel && sel.id !== centreId && hasChildren(bodies, sel.id)) return enter(sel.id);
    if (next > MAX && (visiting || centreId !== root)) return leave();
    const to = Math.min(OUT, Math.max(Math.min(MIN, dist), next));
    // In from the stars to a fixed way of seeing it: it is that by the time the system is framed.
    const [u, v] = [outward(dist), outward(to)];
    if (v < u && seen !== "free") pitch = SEEN_ELEVATION[seen] + ((pitch - SEEN_ELEVATION[seen]) * v) / u;
    // Out from a world, its star comes back to the middle by the time the system is framed.
    if (f > 1 && wheelGoesOn && dist < FRAMED && (pan[0] || pan[1] || pan[2])) {
      const k = Math.max(0, (FRAMED - to) / (FRAMED - dist));
      pan = [pan[0] * k, pan[1] * k, (pan[2] ?? 0) * k];
    }
    dist = to;
    if (amongStars) queueMicrotask(() => levels?.picture.zoomed());
  }

  // FC3, the Zoom (design 4.3; Alex, 4 Dec 2026: the focal control is Zoom, Lens means which light): the field of view
  // apart from the distance, in mm and degrees, with named stops. Hold its size (design 4.4) moves the camera as the
  // field changes so the subject keeps its size; in Look around the eye stays, so it holds nothing there.
  const unitOf = (v: Vec3): Vec3 => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  let holdSize = $state(false);
  let zoomOpen = $state(false);
  function setZoomFov(next: number) {
    const to = Math.max(FOV_NARROW, Math.min(FOV_WIDE, next));
    if (!(to > 0) || to === fovDeg) return;
    handMoved = true;
    flying += 1;
    framings += 1;
    tweening = false;
    if (holdSize && !lookingAround) dist = Math.min(MAX * 1e3, Math.max(MIN, holdSizeDistance(dist, fovDeg, to)));
    fovDeg = to;
  }
  const setZoomMm = (mm: number) => setZoomFov(fovOfMm(clampMm(mm)));
  const zoomMm = $derived(Math.round(mmOfFov(fovDeg)));
  // The camera bar's lens dial reads the zoom and turns it (CB1): one zoom, two places to turn it until the Framing
  // fold moves onto the bar.
  $effect(() => {
    const z = cameraTools ? { mm: zoomMm } : null;
    untrack(() => onzoom?.(z));
  });
  $effect(() => () => untrack(() => onzoom)?.(null));
  let zoomAskSeen = untrack(() => zoomAsk?.n ?? -1);
  $effect(() => {
    const a = zoomAsk;
    if (!a || a.n === zoomAskSeen) return;
    zoomAskSeen = a.n;
    untrack(() => {
      setZoomMm(a.mm);
      onzoomask?.();
    });
  });
  // Orbit swings round the subject; Look around holds the eye and turns the head; Fly frees the eye (design 4.2).
  function setMove(m: "orbit" | "look" | "fly") {
    if (m === camMove) return;
    flying += 1;
    framings += 1;
    tweening = false;
    if (seen !== "free") onturned?.();
    if (m === "look" || m === "fly") {
      if (!lookingAround) {
        const sight = unitOf([cam.look[0] - eyeAt[0], cam.look[1] - eyeAt[1], cam.look[2] - eyeAt[2]]);
        heldEye = [...eyeAt];
        head = headOf(sight);
      }
      fly = m === "fly";
      // The keys move the camera while the picture has the keyboard: it takes it at once.
      if (fly) void tick().then(() => host?.focus({ preventScroll: true }));
      else stopFly();
      return;
    }
    stopFly();
    // Back to Orbit: round the point the eye is looking at on the plane, or (looking level or away) round the centre.
    const eye = heldEye!;
    const slide = orbitOfEye(eye, lookOfHead(head!));
    dropHead();
    if (slide) return void ((yaw = slide.yaw), (pitch = slide.pitch), (dist = slide.dist), (pan = slide.pan));
    const r = Math.hypot(...eye) || dist;
    yaw = Math.atan2(eye[1], eye[0]);
    pitch = Math.max(-ORBIT_PITCH_MAX, Math.min(ORBIT_PITCH_MAX, Math.asin(Math.max(-1, Math.min(1, eye[2] / r)))));
    dist = Math.min(MAX, Math.max(MIN, r));
    pan = [0, 0];
  }
  /** Where a body is drawn in the frame in view (the centre at the origin); null when it is drawn in another frame. */
  function drawnAt(id: string): Vec3 | null {
    if (id === centreId) return [0, 0, 0];
    const n = lay?.nodes.find((x) => x.id === id);
    return n ? [n.local[0], n.local[1], n.local[2]] : null;
  }
  // FC4 (design 4.5): the object menu's camera moves. Orbit frames it as a press would, so the camera then circles
  // it. Look at turns the head only (the eye stays). Look from puts the eye just off its near side, looking at what
  // was in view. A body drawn in another frame is first framed with its parent, where it is drawn.
  function cameraMove(id: string, m: "orbit" | "look-at" | "look-from") {
    if (m === "orbit") return press(id, true);
    onselect(id);
    // Look at: a body of the rest of the system drawn here is looked at where it truly is, from where the eye stands.
    const at = drawnAt(id) ?? (m === "look-at" ? (restAt.get(id)?.local ?? null) : null);
    if (!at) {
      const b = byId(id);
      if (b?.parent) void frameAt(id, "parent").then(() => cameraMove(id, m));
      return;
    }
    flying += 1;
    framings += 1;
    tweening = false;
    ladder = null;
    handMoved = true;
    if (seen !== "free") onturned?.();
    following = null;
    const eye = eyeAt;
    if (m === "look-at") {
      heldEye = [...eye];
      const f = unitOf([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
      head = headOf(f);
      // Near a world the horizon comes level as the head turns to it (as Look around keeps it).
      if (centreR > 0 && Math.hypot(...eye) < centreR * 6) roll = rollFor(f, unitOf(eye));
      return;
    }
    // Look from: the eye stands four of its drawn radii off it, toward where the camera was, looking where it looked.
    const b = byId(id)!;
    const off = unitOf([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]);
    const r = Math.max(1e-6, sizeOf(b, id === centreId)) * 4;
    const from: Vec3 = [at[0] + off[0] * r, at[1] + off[1] * r, at[2] + off[2] * r];
    const lookAt = cam.look;
    heldEye = from;
    head = headOf([lookAt[0] - from[0], lookAt[1] - from[1], lookAt[2] - from[2]]);
  }
  // FC5 (design 4.4): the camera numbers, said through the units engine, and the distance typed straight in (a real
  // photograph's stated distance goes in as written). Guides (picture shape, thirds, centre) are composition aids over
  // the picture; the shape is not yet kept on the record (with LN4, which owns the card's frame).
  const subjectNumbers = $derived.by(() => {
    const b = centreBody;
    if (!b?.radius_m || !(centreR > 0)) return null;
    const d_m = (Math.hypot(...eyeAt) / centreR) * b.radius_m;
    const n = cameraNumbers(d_m, b.radius_m, fovDeg);
    return { name: b.name, d_m, n };
  });
  let distTyped = $state<string | null>(null);
  let distWhy = $state<string | null>(null);
  function typeDistance(text: string) {
    distTyped = null;
    const b = centreBody;
    if (!b?.radius_m || !(centreR > 0)) return;
    const r = readFigure(text, "length", { unit: "km" });
    if (!r.ok) return void (distWhy = r.why);
    if (!(r.si > b.radius_m)) return void (distWhy = `That is inside ${b.name}`);
    distWhy = null;
    flying += 1;
    framings += 1;
    tweening = false;
    handMoved = true;
    ladder = null;
    following = null;
    // From the centre of the subject, along the line the camera is on now.
    const e = unitOf(eyeAt);
    const toDist = (r.si / b.radius_m) * centreR;
    if (lookingAround || pan[0] !== 0 || pan[1] !== 0 || pan[2]) {
      dropHead();
      pan = [0, 0];
      yaw = Math.atan2(e[1], e[0]);
      pitch = Math.max(-ORBIT_PITCH_MAX, Math.min(ORBIT_PITCH_MAX, Math.asin(Math.max(-1, Math.min(1, e[2])))));
    }
    dist = Math.max(MIN, toDist);
    if (toDist < MIN) distWhy = `As near as the camera comes here: ${sayText((MIN / centreR) * b.radius_m, "length")}${realScale ? "" : " (Real scale comes closer)"}`;
  }
  const GUIDE_SHAPES: readonly { v: number; name: string }[] = [
    { v: 0, name: "Screen" },
    { v: 1, name: "Square" },
    { v: 1.5, name: "3:2" },
    { v: 16 / 9, name: "16:9" },
    { v: 0.8, name: "Upright 4:5" },
  ];
  let guideShape = $state(0);
  let thirds = $state(false);
  let centreCross = $state(false);
  /** The picture's frame for a guide shape, in host pixels: about the line of sight, as large as fits in what the side
   * card leaves clear. */
  const guideBox = $derived.by(() => {
    if (!(w > 0) || !(h > 0)) return { x: 0, y: 0, w, h };
    if (!guideShape) return { x: cx - clearW / 2, y: cy - clearH / 2, w: clearW, h: clearH };
    let bw = clearW;
    let bh = clearW / guideShape;
    if (bh > clearH) ((bh = clearH), (bw = clearH * guideShape));
    return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
  });

  // FC4: the camera's menu on empty space. Fly here waits for FC6; the guides, typed numbers and Frame these are FC5.
  let camMenu = $state<{ x: number; y: number } | null>(null);
  /** The direction from the eye through a point on the picture (host pixels), as the renderer's basis has it. */
  function rayAt(x: number, y: number): Vec3 {
    const { f, r, u } = basis(cam.eye, cam.look, cam.roll);
    const t = Math.tan(FOV / 2);
    const sx = ((x - cx) / Math.max(1, h / 2)) * t;
    const sy = (-(y - cy) / Math.max(1, h / 2)) * t;
    return unitOf([f[0] + sx * r[0] + sy * u[0], f[1] + sx * r[1] + sy * u[1], f[2] + sx * r[2] + sy * u[2]]);
  }
  function lookHere(x: number, y: number) {
    const d = rayAt(x, y);
    flying += 1;
    framings += 1;
    tweening = false;
    ladder = null;
    handMoved = true;
    if (seen !== "free") onturned?.();
    heldEye = [...eyeAt];
    head = headOf(d);
  }
  function resetCamera() {
    flying += 1;
    framings += 1;
    tweening = false;
    dropHead();
    ladder = null;
    pitch = SEEN_ELEVATION.tilted;
    yaw = -0.6;
    dist = 26;
    pan = [0, 0];
    fovDeg = LENS_DEG;
    roll = 0;
    following = null;
  }
  // FC5: Level the horizon: near a world its local vertical (out from its centre) goes to the top of the picture, so its
  // horizon lies level; out among the worlds the system's pole does, which is no roll.
  function level() {
    const near = centreR > 0 && Math.hypot(...eyeAt) < centreR * 6;
    const f = unitOf([cam.look[0] - eyeAt[0], cam.look[1] - eyeAt[1], cam.look[2] - eyeAt[2]]);
    roll = visitedForm?.up ? rollFor(f, visitedForm.up) : near ? rollFor(f, unitOf(eyeAt)) : 0;
    handMoved = true;
  }
  /** Up for Look around and Fly's horizon: near the world at the centre (within six of its radii, as Level does) its
   * local vertical, so its horizon stays level as the head turns; out among the worlds the system's pole. */
  function verticalAt(eye: Vec3): Vec3 {
    if (visitedForm?.up) return visitedForm.up;
    return centreR > 0 && Math.hypot(...eye) < centreR * 6 ? unitOf(eye) : [0, 0, 1];
  }
  // Stand over a place (Alex, 10 Dec 2026, an Earthrise "not from the right place on the moon"): the eye over a typed
  // latitude, longitude and height on the world at the centre, in its own axes, looking level along the way it looked,
  // the horizon level. The camera then looks around from there (or flies on, if it was flying).
  const over = $derived.by(() => {
    const b = centreBody;
    if (!b?.radius_m || !(centreR > 0) || centreStar) return null;
    const p = overPlace(eyeAt, ownAxes(b));
    return { name: b.name, lat: p.lat, lon: p.lon, h_m: ((p.d - surfaceR(eyeAt)) / centreR) * b.radius_m };
  });
  let overTyped = $state<{ lat?: string; lon?: string; h?: string }>({});
  let overWhy = $state<string | null>(null);
  function standOverTyped() {
    const b = centreBody;
    const now = over;
    if (!b?.radius_m || !now) return;
    const lat = overTyped.lat === undefined ? now.lat : readAngle(overTyped.lat, "lat");
    const lon = overTyped.lon === undefined ? now.lon : readAngle(overTyped.lon, "lon");
    if (lat === null) return void (overWhy = "A latitude from 90 S to 90 N, such as 11 S or -11");
    if (lon === null) return void (overWhy = "A longitude such as 114 E or -66");
    let h_m = now.h_m;
    if (overTyped.h !== undefined) {
      const r = readFigure(overTyped.h, "length", { unit: "km" });
      if (!r.ok) return void (overWhy = r.why);
      h_m = r.si;
    }
    if (!(h_m > 0)) return void (overWhy = `Above the ground of ${b.name}, please`);
    overWhy = null;
    overTyped = {};
    const way = eyeAtPlace(lat, lon, 1, ownAxes(b));
    const eye = eyeAtPlace(lat, lon, surfaceR(way) + (centreR * h_m) / b.radius_m, ownAxes(b));
    const v = unitOf(eye);
    // Ahead: the way the camera looked, laid on the new horizon (north where it looked straight up or down).
    const f0 = unitOf([cam.look[0] - eyeAt[0], cam.look[1] - eyeAt[1], cam.look[2] - eyeAt[2]]);
    const fv = f0[0] * v[0] + f0[1] * v[1] + f0[2] * v[2];
    let ahead: Vec3 = [f0[0] - v[0] * fv, f0[1] - v[1] * fv, f0[2] - v[2] * fv];
    if (Math.hypot(...ahead) < 1e-6) {
      const z = ownAxes(b)[2];
      const zv = z[0] * v[0] + z[1] * v[1] + z[2] * v[2];
      ahead = [z[0] - v[0] * zv, z[1] - v[1] * zv, z[2] - v[2] * zv];
    }
    const f = unitOf(ahead);
    flying += 1;
    framings += 1;
    tweening = false;
    ladder = null;
    handMoved = true;
    following = null;
    if (seen !== "free") onturned?.();
    heldEye = eye;
    head = headOf(f);
    roll = rollFor(f, v);
  }
  // Fly's HUD (Alex, 10 Dec 2026): an artificial horizon against the vertical, the height and speed, and arrows at the
  // picture's edge toward the nearest worlds out of sight. Presentation only.
  const flyHud = $derived.by(() => {
    if (camMove !== "fly" || !(w > 0) || !(h > 0) || !lay) return null;
    const ax = basis(cam.eye, cam.look, cam.roll);
    const k = h / 2 / Math.tan(cam.fovY / 2);
    const vert = verticalAt(cam.eye);
    const hz = horizonOf(ax, vert, k);
    const things = [
      ...(centreBody ? [{ id: centreBody.id, name: centreBody.name, at: [0, 0, 0] as Vec3 }] : []),
      ...lay.nodes.flatMap((n) => (n.id !== centreId && byId(n.id) ? [{ id: n.id, name: byId(n.id)!.name, at: [n.local[0], n.local[1], n.local[2]] as Vec3 }] : [])),
      ...rest.map((r) => ({ id: r.b.id, name: r.b.name, at: [r.local[0], r.local[1], r.local[2]] as Vec3 })),
    ];
    // The world just under the camera is the ground, not something to point at.
    const under = centreR > 0 && Math.hypot(...cam.eye) < centreR * 6 ? centreId : null;
    const marks = edgeMarks(cam.eye, ax, k, w, h, [cx, cy], things.filter((t) => t.id !== under), 6);
    const m_per = centreBody?.radius_m && centreR > 0 && realScale ? centreBody.radius_m / centreR : 0;
    const height_m = m_per && centreR > 0 && Math.hypot(...cam.eye) < centreR * 6 ? (Math.hypot(...cam.eye) - centreR) * m_per : null;
    const speed = m_per ? flySpeedAt(cam.eye, false) * m_per : null;
    const ladderLines = [-60, -45, -30, -15, 15, 30, 45, 60].map((deg) => ({ deg, off: Math.tan(Math.max(-1.5, Math.min(1.5, hz.pitch - (deg * Math.PI) / 180))) * k })).filter((l) => Math.abs(l.off) < h * 0.45);
    return { hz, marks, height_m, speed, ladderLines, near: Math.hypot(...cam.eye) < centreR * 6 };
  });
  const DEG = 180 / Math.PI;
  // FC5: Frame these (design 4.4): two or more things drawn here, fitted by the one shot function given a set.
  let framer = $state<{ x: number; y: number; ids: string[] } | null>(null);
  const framable = $derived<{ id: string; name: string }[]>(!lay ? [] : [...(centreBody ? [{ id: centreBody.id, name: centreBody.name }] : []), ...lay.nodes.filter((n) => n.id !== centreId && byId(n.id)).map((n) => ({ id: n.id, name: byId(n.id)!.name }))]);
  function frameSet(ids: readonly string[]) {
    framer = null;
    const ms = ids.flatMap((id) => {
      const at = drawnAt(id);
      const b = byId(id);
      return at && b ? [{ at, r: Math.max(1e-6, sizeOf(b, id === centreId)) }] : [];
    });
    const shot = shotForSet(ms, { fov_deg: fovDeg, aspect: clearW / clearH }, { min: realScale ? 0.3 : 4, max: MAX, ...LENSES });
    if (!shot) return;
    flying += 1;
    framings += 1;
    tweening = false;
    dropHead();
    ladder = null;
    handMoved = true;
    following = null;
    if (seen !== "free") onturned?.();
    const to = { pan: [...shot.centre] as [number, number, number], dist: Math.min(MAX, shot.distance), fov: shot.fov_deg };
    if (reducedMotion() || typeof requestAnimationFrame !== "function") ((pan = to.pan), (dist = to.dist), (fovDeg = to.fov));
    else void tweenCam(to, 620, easeOut);
  }
  // FC5: Follow: the followed body's place, read as the clock moves it; the eye stays, the camera turns or slides to it.
  $effect(() => {
    const id = following;
    if (!id) return;
    const at = drawnAt(id);
    untrack(() => {
      if (!at) return void (following = null);
      if (lookingAround && heldEye) head = headOf([at[0] - heldEye[0], at[1] - heldEye[1], at[2] - heldEye[2]]);
      else pan = [at[0], at[1], at[2]];
    });
  });
  // FC6: Fly's keys and the stick move the eye through the one controller (renderer stage/control.ts `bindCam`); the
  // view says how fast (by how near the nearest thing drawn is) and keeps the eye out of every world.
  let stick = $state<[number, number] | null>(null);
  function stopFly() {
    stick = null;
    stage?.control?.stick(null);
  }
  /** Everything drawn here as spheres: the centre at the origin and each body where it is drawn. */
  function drawnSpheres(): { at: Vec3; r: number }[] {
    const out: { at: Vec3; r: number }[] = [];
    if (centreBody) out.push({ at: [0, 0, 0], r: Math.max(1e-9, realScale ? centreR : sizeOf(centreBody, true)) });
    for (const n of lay?.nodes ?? []) {
      const b = byId(n.id);
      if (b && n.id !== centreId) out.push({ at: [n.local[0], n.local[1], n.local[2]], r: Math.max(1e-9, sizeOf(b, false)) });
    }
    if (visitedForm?.solid) out.push({ at: visitedForm.at, r: visitedForm.r });
    return out;
  }
  /** Fly's speed from an eye: how near the nearest thing drawn is (free-camera.ts `flySpeed`), display units a second. */
  function flySpeedAt(eye: Vec3, fast: boolean): number {
    const spheres = drawnSpheres();
    const gap = spheres.length ? Math.min(...spheres.map((sp) => Math.hypot(eye[0] - sp.at[0], eye[1] - sp.at[1], eye[2] - sp.at[2]) - sp.r)) : dist;
    return flySpeed(Math.max(gap, 1e-9), fast);
  }
  /** Never inside a world: a sphere a little larger than each drawn one keeps the eye out. */
  function keepOut(eye: Vec3): Vec3 {
    let next = eye;
    for (const sp of drawnSpheres()) {
      const d = Math.hypot(next[0] - sp.at[0], next[1] - sp.at[1], next[2] - sp.at[2]);
      const keep = sp.r * (1 + FLY_KEEP_OUT);
      if (d < keep) {
        const o = d > 0 ? unitOf([next[0] - sp.at[0], next[1] - sp.at[1], next[2] - sp.at[2]]) : ([0, 0, 1] as Vec3);
        next = [sp.at[0] + o[0] * keep, sp.at[1] + o[1] * keep, sp.at[2] + o[2] * keep];
      }
    }
    return next;
  }
  // The stick (phones, and anyone without keys): drag from its centre; how far is how fast.
  let stickBox: HTMLDivElement | undefined = $state();
  function stickAt(e: PointerEvent) {
    if (!stickBox) return;
    const b = stickBox.getBoundingClientRect();
    const half = Math.max(1, b.width / 2);
    let x = (e.clientX - (b.left + half)) / half;
    let y = (e.clientY - (b.top + b.height / 2)) / half;
    const l = Math.hypot(x, y);
    if (l > 1) ((x /= l), (y /= l));
    stick = [x, y];
    stage?.control?.stick(stick);
  }
  function camPick(what: string) {
    const at = camMenu;
    camMenu = null;
    if (!at) return;
    if (what === "look-here") return lookHere(at.x, at.y);
    if (what === "fly") return setMove("fly");
    if (what === "level") return level();
    if (what === "follow") return void (following = following ? null : selection && selection !== centreId && drawnAt(selection) ? selection : null);
    if (what === "frame-these") return void (framer = { x: at.x, y: at.y, ids: [...new Set([centreId, ...(selection && drawnAt(selection) ? [selection] : [])])] });
    if (what === "move") return setMove(lookingAround ? "orbit" : "look");
    if (what === "hold") return void (holdSize = !holdSize);
    if (what === "postcard") return void host?.dispatchEvent(new CustomEvent("sse:take-postcard", { bubbles: true }));
    if (what === "reset") return resetCamera();
  }
  $effect(() => {
    if (!camMenu) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".cam-menu")) camMenu = null;
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && ((camMenu = null), e.stopPropagation());
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
    };
  });
  /** Turn the head by a drag or a key: radians right and up. */
  function turnHead(right: number, upBy: number) {
    if (!head) return;
    head = { yaw: head.yaw - right, pitch: Math.max(-HEAD_PITCH_MAX, Math.min(HEAD_PITCH_MAX, head.pitch + upBy)) };
  }

  // Ink from the theme: marks without a colour draw in it.
  let host: HTMLDivElement | undefined = $state();
  // Theme tokens, read at draw time; the computed text colour stands in for a token a theme leaves out.
  const token = (name: string, fallback?: string) => {
    if (!host) return "";
    const cs = getComputedStyle(host);
    return cs.getPropertyValue(name).trim() || (fallback ? cs.getPropertyValue(fallback).trim() : "") || cs.color;
  };
  // Readable: sizes for reading. Real: the body's own radius on the frame's scale, but never under a pixel or two at
  // the camera's distance, so a world too small to show as a disc still shows as a point of light (fudge register).
  const sizeOf = (b: Body3D, centre: boolean) => {
    // A belt member is drawn smaller than a world (it is one), but large enough to see its shape when chosen.
    if (!realScale && flatOf && !b.small && b.mark) return b.mark.size * (centre && b.parent !== null ? 2.2 : 1) * flatUnit;
    if (!realScale) return centre ? 0.55 : b.small ? 0.06 : 0.13 * Math.max(0.6, (b.mark?.size ?? 5) / 5);
    const n = lay?.nodes.find((x) => x.id === b.id);
    const far = n ? Math.hypot(n.local[0] - cam.eye[0], n.local[1] - cam.eye[1], n.local[2] - cam.eye[2]) : Math.hypot(...cam.eye);
    const px = (2 * Math.tan(cam.fovY / 2) * far) / Math.max(1, h);
    return Math.max((b.parent === null ? 1.5 : 0.75) * px, lay ? lay.dist(b.radius_m ?? 0) : 0);
  };

  // Camera-relative positions, f64 until the last step (frames.ts).
  const SEG = 96;
  // A body's orbit in its own plane, at the distance it is laid out at; a stretched one as it lies.
  const ringPoints = (b: Body3D): Vec3[] => loopOf(b).map((q) => rel(q));
  const loopOf = (b: Body3D): Vec3[] => {
    const path = lay!.paths.get(b.id);
    if (path) return path;
    const r = lay!.ring.get(b.id)!;
    return orbitLoop({ ...b, at_s: b.phase_at_s }, SEG).map((q) => [r * q[0], r * q[1], r * q[2]]);
  };
  // The worlds' pictures as the scene reads them (worn.ts): the same objects until something it draws has changed.
  let keptFigures: ReadonlyMap<string, Figure> | null = null;
  const figures = $derived((keptFigures = keepFigures(keptFigures, airs)));
  let keptWorn: Worn<NonNullable<ReturnType<typeof surfaces.get>>, NonNullable<ReturnType<typeof airs.get>>> | null = null;
  const worn = $derived.by(() => {
    // Only in visible light does a world wear them; by its heat or in X-rays it is a ball of one shade.
    const whole: string[] = [];
    const shapes: string[] = [];
    // The world a craft stands by lights it with its colour, in every band.
    const spots = crafts.length && centreId ? [centreId] : [];
    if (isTrue && lay) {
      const { f } = basis(cam.eye, cam.look, cam.roll);
      const see = (to: string[], id: string, rel: Vec3, radius: number) => mayBeSeen(rel, radius, f, cam.fovY, cam.width / cam.height) && to.push(id);
      const lit = trueBand === "visible" && !mag;
      const drawn = lit ? whole : shapes;
      for (const b of shown) see(drawn, b.id, relOf(b.id), sizeOf(b, b === lay.centre));
      for (const [id, q] of restDrawn) if (lit || q.disc_px >= REST_SPOT_PX) see(q.disc_px < REST_SPOT_PX ? spots : drawn, id, q.rel, q.radius);
    }
    return (keptWorn = keepWorn(keptWorn, surfaces, airs, { whole, shapes, spots }));
  });
  // The axes a world's globe is drawn turned to, as the items below give them to the drawing (gpu.ts): its spin frame;
  // else its pole when it is drawn flattened or stretched along it; else unturned. Its ground's tiles are on these.
  function ownAxes(b: (typeof bodies)[number]): Axes {
    if (b.axes) return spinFrame(b.axes);
    const a = figures.get(b.id);
    // A locked moon is turned long axis to its host (P10b), unless it has its own figure (as true-body.ts).
    if (a?.stretch && b.parent && !b.small && !b.figure) return towardBasis(poleOf(b.tilt_rad), towardHost(b.id, b.parent));
    return globeAxes(null, a?.flatten ? poleOf(b.tilt_rad) : null);
  }
  // A world with a spin model is turned by its real axes (RW17 part 3): x to longitude 0, z its pole, y = z × x.
  function spinFrame([x, z]: [[number, number, number], [number, number, number]]): [Vec3, Vec3, Vec3] {
    return [x, [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], z];
  }
  // A locked moon's long axis points at its host (P10b): the way to it from the moon, in the drawing's space.
  const towardHost = (id: string, host: string): Vec3 => {
    const [m, h] = [localOf(id), localOf(host)];
    return m && h ? [h[0] - m[0], h[1] - m[1], h[2] - m[2]] : [1, 0, 0];
  };
  /** Where a body is in this frame's display units: laid out by the frame, else the rest of the system's true place. */
  const localOf = (id: string): readonly [number, number, number] | undefined => lay!.nodes.find((x) => x.id === id)?.local ?? restAt.get(id)?.local;
  const relOf = (id: string): Vec3 => {
    const n = lay!.nodes.find((x) => x.id === id);
    if (!n) return restDrawn.get(id)?.rel ?? [0, 0, 0];
    return [Math.fround(n.local[0] - cam.eye[0]), Math.fround(n.local[1] - cam.eye[1]), Math.fround(n.local[2] - cam.eye[2])];
  };
  // The rest of the system in True (bodies.ts `restOfSystem`; Alex 7 Dec 2026: from the Moon "i cant see teh earth",
  // "all system can be there", "just spots of the right colour"): every body this frame does not lay out, at its true
  // place, size and phase, lit by the same star. Mag draws fields round the frame's own worlds only.
  const rest = $derived(isTrue && lay && !mag ? restOfSystem(moving, lay, realScale) : []);
  // Out from the worlds it goes with the camera (close-up.ts `nearOut`), but for a ship beside it, a head turned,
  // or megastructures about, which can stand far out from their world.
  const nearPlane = $derived(
    !isTrue || visitAt || lookingAround || !lay || forms.length
      ? nearIn
      : Math.max(nearIn, nearOut(eyeAt, dist, [...lay.nodes.map((n) => ({ at: n.local as Vec3, r: worldR(n.id) })), ...rest.map((x) => ({ at: x.local as Vec3, r: x.radius }))])),
  );
  const worldR = (id: string): number => {
    const b = bodies.find((x) => x.id === id);
    return !b ? 0 : b.id === centreBody?.id ? centreR : realScale ? (lay?.dist(b.radius_m ?? 0) ?? 0) : sizeOf(b, false);
  };
  const restAt = $derived(new Map(rest.map((r) => [r.b.id, r])));
  /**
   * Beyond REST_PULL display units a body is drawn nearer along the same line, its radius shrunk in proportion, so it
   * keeps its true angular size and direction but stays inside the far plane and the sky's dome (8000 units).
   */
  const REST_PULL = 2000;
  /** Said under the picture while the rest of the system is drawn. */
  const restNote = $derived(rest.length ? ` The rest of the system (${rest.length === 1 ? rest[0]!.b.name : `${rest.length} bodies`}) is drawn where it truly is from ${lay?.centre.name ?? "here"}, at its true size and phase${realScale ? "" : ", on the scale true round it"}; one a few pixels across is a spot of its own colour.` : "");
  /** Under this many pixels across, a body of the rest of the system is drawn as a plain spot of its mean colour. */
  const REST_SPOT_PX = 4;
  /** Never under this many pixels across (Real scale's rule for a world too small to show as a disc: fudge register). */
  const REST_MIN_PX = 1.5;
  const restDrawn = $derived.by(() => {
    const out = new Map<string, { rel: Vec3; radius: number; disc_px: number }>();
    for (const r of rest) {
      const x = r.local[0] - cam.eye[0];
      const y = r.local[1] - cam.eye[1];
      const z = r.local[2] - cam.eye[2];
      const d = Math.hypot(x, y, z);
      if (!(d > 0)) continue;
      const k = d > REST_PULL ? REST_PULL / d : 1;
      const px = (2 * Math.tan(cam.fovY / 2) * d * k) / Math.max(1, h);
      const radius = Math.max(r.radius * k, (REST_MIN_PX / 2) * px * (r.b.parent === null ? 2 : 1));
      out.set(r.b.id, { rel: [Math.fround(x * k), Math.fround(y * k), Math.fround(z * k)], radius, disc_px: (2 * r.radius * k) / px });
    }
    return out;
  });
  const shown = $derived(lay && !between ? [lay.centre, ...lay.placed] : []);
  // A world set loose goes round nothing, so it has no orbit to draw.
  const orbitsDrawn = $derived(lay ? lay.placed.filter((b) => !b.leaving) : []);
  // Belts and the Oort cloud belong to the star's frame; a sphere far out is drawn just past the outermost orbit.
  const bandLocal = $derived(lay && centreId === root ? bands.flatMap((b) => bandLines(b, lay!.dist, 11.5, SEG).map((pts) => ({ b, pts }))) : []);
  const shellLocal = $derived(lay && centreId === root ? bands.map((b) => ({ b, pts: shellDots(b, lay!.dist, 14) })).filter((x) => x.pts.length) : []);
  /** The flat chart's distance rings, belts and zones, laid in the same plane. */
  const loopAt = (r: number): Vec3[] => Array.from({ length: SEG + 1 }, (_, i) => [r * Math.cos((i / SEG) * 2 * Math.PI), r * Math.sin((i / SEG) * 2 * Math.PI), 0]);
  // A little past the outermost orbit: a ring a light year out says nothing about the worlds.
  const MOST_OUT = $derived(Math.max(4, ...(lay?.ring.values() ?? [])) * 1.5);
  const scaleLocal = $derived(lay && flatOf && hud ? flatOf.rings.map((g) => ({ ...g, d: lay!.dist(g.a_m) })).filter((g) => g.d > 0 && g.d < MOST_OUT).map((g) => ({ ...g, pts: loopAt(g.d) })) : []);
  const washLocal = $derived(
    !lay || !flatOf
      ? []
      : [
          ...(hud ? flatOf.zones.map((z) => ({ id: "", zone: true, from: z[0], to: z[1] })) : []),
          ...(centreId === root ? bands.filter((b) => !isShell(b)).map((b) => ({ id: b.id, zone: false, from: b.a_in_m, to: b.a_out_m })) : []),
        ].map((z) => ({ ...z, inner: loopAt(Math.min(MOST_OUT, lay!.dist(z.from))), outer: loopAt(Math.min(MOST_OUT, lay!.dist(z.to))) })),
  );
  /** The theme's zone colour is see-through: its ink, and how much of the ground it covers. */
  function zoneTint(): readonly [string, number] {
    const c = token("--sse-zone", "--sse-accent");
    const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*[,/]\s*([\d.]+)\s*\)$/.exec(c);
    return m ? [`rgb(${m[1]}, ${m[2]}, ${m[3]})`, Number(m[4])] : [c, 1];
  }
  const washInk = (z: { zone: boolean; id: string }): GpuWash["tints"] => [z.zone ? zoneTint() : [token(z.id === selection ? "--sse-accent" : "--sse-ink-muted"), 0.22]];
  const scaleWords = $derived(scaleLocal.flatMap((g) => {
    const p = g.text ? project(t, cam, lay!.centre.id, [0, g.d, 0]) : null;
    return p && p.x > 0 && p.x < w && p.y > 12 && p.y < h ? [{ text: g.text!, out: g.d, x: p.x, y: p.y }] : [];
  }));
  const moonsOf = (id: string) => (flatOf?.ticks && id !== centreId ? Math.min(4, bodies.filter((b) => b.parent === id).length) : 0);
  // Range rings (RK12): metres from the frame's centre into display units by the frame's own scale (log or Real), so
  // a ring round a world bends as the orbits do; loops kept in frame-local units, projected by each tier.
  const rangeLocal = $derived.by(() => {
    if (!lay || !range.length) return [];
    const toLocal = (p: readonly [number, number, number]): Vec3 => {
      const r = Math.hypot(p[0], p[1], p[2]);
      const k = r > 0 ? lay!.dist(r) / r : 0;
      return [k * p[0], k * p[1], k * p[2]];
    };
    return range.flatMap((g) => {
      const b = g.holder === lay!.centre.id ? null : lay!.placed.find((x) => x.id === g.holder);
      if (b === undefined) return [];
      const at = b ? wayOf(b) : null;
      const centre: [number, number, number] = b && at ? [b.a_m! * at[0], b.a_m! * at[1], b.a_m! * at[2]] : [0, 0, 0];
      return rangeRingLines(g.rings, centre, toLocal, { ring: "accent", odds: "faint" });
    });
  });
  // Ships and tracks (TV5): metres from the star into the frame's units by the frame's own scale, as the range rings
  // are; the height out of the plane is scaled with the distance, so a track rises out of the plane as it truly does.
  const shipToLocal = (p: readonly [number, number, number]): Vec3 => {
    const r = Math.hypot(p[0], p[1], p[2]);
    const d = r > 0 && lay ? lay.dist(r) : 0;
    return r > 0 ? [(d * p[0]) / r, (d * p[1]) / r, (d * p[2]) / r] : [0, 0, 0];
  };
  const shipsLocal = $derived.by(() => {
    // In a world's own frame: the campaign's craft round it, each where it is on the world's own scale (UR8).
    if (lay && ships && centreId !== root) return { lines: [], marks: perM > 0 ? crafts.filter((c) => c.with === centreId && c.id !== visited?.id).map((c) => ({ id: c.id, name: c.name, words: c.words, local: [c.near.r_m[0] * perM, c.near.r_m[1] * perM, c.near.r_m[2] * perM] as Vec3, strong: true })) : [] };
    if (!lay || !ships) return { lines: [], marks: [] };
    const own = new Set(ships.now.ships.filter((x) => x.source === "record").map((x) => x.construct));
    const lines = ships.now.ships.flatMap((x) => {
      const tr = ships!.tracks.get(x.construct);
      if (!tr) return [];
      const strong = own.has(x.construct) || x.construct === selection;
      return splitAtNow(tr, ships!.at_s).map((run) => ({ points: run.points.map(shipToLocal), strong: strong && run.pen === "ink" && run.recorded }));
    });
    const marks = ships.now.ships.map((x) => ({ id: x.construct, name: x.name || x.construct, words: x.words, local: shipToLocal(x.r_m), strong: own.has(x.construct) || x.construct === selection }));
    return { lines, marks };
  });
  const courseLocal = $derived(lay && course && course.length > 1 && centreId === root ? course.map(shipToLocal) : null);
  const rel = (p: [number, number, number]): Vec3 => [Math.fround(p[0] - cam.eye[0]), Math.fround(p[1] - cam.eye[1]), Math.fround(p[2] - cam.eye[2])];
  /** From out among the stars a system is its star: the worlds within a finger of it there have no name or press of their own. */
  const APART_PX = 12;
  const oneWith = (local: readonly [number, number, number]) => dist > ROUND && (Math.hypot(local[0], local[1], local[2]) * h) / 2 / Math.tan(FOV / 2) / dist < APART_PX;
  const pins = $derived(shown.filter((b) => b.id === centreId || !(dist > ROUND) || !oneWith(drawnAt(b.id) ?? [0, 0, 0])).map((b) => ({ b, p: project(t, cam, b.id) })));
  const shipPins = $derived(lay ? shipsLocal.marks.filter((m) => !oneWith(m.local)).map((m) => ({ m, p: project(t, cam, lay!.centre.id, m.local) })) : []);
  /** Where the worlds' own names are written. A ship's is asked for by its foot, a world's by its middle: 4 px between. */
  const worldNames = $derived(
    pins.flatMap(({ b, p }) => {
      const x0 = p ? p.x + Math.max(7, radiusPx(b, p.depth)) + 6 : 0;
      return p ? [{ x0: p.x - 7, x1: x0 + NAME_CHAR_PX * b.name.length, y: p.y + 4 }] : [];
    }),
  );
  // Craft at one world lie on one spot: their names go in lines under it, as on the chart.
  const shipNamed = $derived(new Map(!labels ? [] : shipNames(shipPins.flatMap(({ m, p }) => (p && m.strong ? [{ id: m.id, name: m.name, x: p.x, y: p.y, sel: m.id === selection }] : [])), worldNames).map((n) => [n.id, n])));

  let canvas: HTMLCanvasElement | undefined = $state();
  let canvas2d: HTMLCanvasElement | undefined = $state();
  let stage = $state.raw<Stage | null>(null);
  let using = $state<"gpu" | "canvas" | "">("");
  let reason = $state("");
  // Quality in True (VP4 part 2b, VP5): the stage's one controller places the view by the device's measured speed,
  // steps it down on slow frames by the system-true recipe, and sharpens the picture once the view holds still.
  let quality = $state("");
  // The one world stage (renderer stage/stage.ts): canvas, GPU or the chart's 2D picture, the frame loop on the
  // picture clock, quality and rest. The view builds its scene (below) and the stage draws it.
  $effect(() => {
    const el = host;
    const one = untrack(() => levels?.picture);
    if (!el || (!one && (!canvas || !canvas2d))) return;
    const seat = one?.sit(el, {
      level: "system",
      frame: () => amongStars,
      goal: () => (amongStars ? [0, 0, 0] : null),
      system: () => levels?.system ?? null,
      centre: () => centre,
      tips: () => !isTrue && !wire,
      above: overFlat,
      arrive: (at) => ((coming = at), (metAt = null)),
    });
    const drawnOn = seat ? el.querySelector<HTMLCanvasElement>("[data-level-picture] canvas.gpu") : canvas!;
    const st = createStage({
      host: el,
      ...(seat ? { shared: seat } : { canvas: canvas!, canvas2d: canvas2d! }),
      size: () => ({ width: w, height: h }),
      pixelRatio: "rest",
      backend: untrack(() => tier) === "canvas" ? "canvas2d" : "auto",
      timing: true,
      clock: () => clock,
      busy: () => !!busy?.() || !!coming || (isTrue && !!levels?.waits()),
      frame: stageFrame,
      paint2d,
      covered: () => covered,
      // The one camera controller on the chart (drag, wheel, keys, look around, Fly) and the port every caller drives
      // the camera through: a pose in metres about the centred world.
      camera: {
        target: el,
        get: camNow,
        set: camTake,
        limits: camLimits,
        fovY: () => FOV,
        touchTurns: () => seen === "free",
        onturned: () => seen !== "free" && onturned?.(),
        onpress: pressAt,
        ignore: "button, .note, [data-picture-notes], .cam, .cam-menu, .framer, .stick",
        scrolls: "[data-picture-notes]",
        zoom: (_o, f) => void zoomBy(f),
        fly: { on: () => fly, speed: (o, fast) => flySpeedAt(o.held ? o.held.eye : eyeAt, fast), keep: keepOut },
        vertical: verticalAt,
        toPose: (c) => {
          const f = camFrame();
          return f ? poseOfOrbit(c, f) : null;
        },
        fromPose: camOfPose,
        place: placeFor,
        // GZ3: where a body is drawn, in metres about the centred world (a journey aims at its world from afar).
        where: (id) => {
          // The rest of the system, drawn round a world framed on its own, is where it truly is.
          const at = aboutFrame(drawnAt(id) ?? restAt.get(id)?.local ?? null);
          const f = camFrame();
          return at && f ? [at[0] * f.m_per_unit, at[1] * f.m_per_unit, at[2] * f.m_per_unit] : null;
        },
      },
      onstatus: (s) => {
        using = s.backend === "webgpu" || s.backend === "webgl2" ? "gpu" : s.backend === "canvas2d" ? "canvas" : "";
        reason = s.reason;
        if (seat && drawnOn) s.quality ? (drawnOn.dataset.quality = `${s.quality.tier}|${s.quality.level}|${s.quality.rest}|${s.quality.rest_frames}`) : delete drawnOn.dataset.quality;
        quality = s.quality ? `${s.quality.tier}|${s.quality.level}|${s.quality.rest}|${s.quality.rest_frames}` : "";
      },
      ondrawn: (f) => {
        // PC2: each True frame is offered to a still being taken (photograph-view.ts), in the same task as the draw so
        // the canvas still holds it; how sharp it is goes with it.
        if (built?.scene.look !== "true" || f.backend === "canvas2d") return;
        host?.dispatchEvent(new CustomEvent("sse-frame", { bubbles: true, detail: { canvas: drawnOn, rest: quality ? quality.split("|")[2] : "sharp", backend: f.backend } }));
      },
    });
    stage = st;
    untrack(() => onport)?.(st.port);
    return () => {
      untrack(() => onport)?.(null);
      st.dispose();
      if (seat && drawnOn) delete drawnOn.dataset.quality;
      stage = null;
    };
  });
  // The camera moved (the hand, a framing step, a fly-in, Follow, the port): the port's listeners hear it.
  $effect(() => {
    void [stage, cam];
    untrack(() => stage?.moved());
  });
  // The controller runs only in True.
  $effect(() => {
    const st = stage;
    const on = isTrue;
    untrack(() => st?.setQuality(on ? { recipe: SYSTEM_TRUE, source: "render.system" } : null));
  });

  // The star's light: from the star itself when it is in the frame, else from where it lies as seen from this frame's
  // centre (opposite the centre's own place on its orbit round the star).
  // Hot glow (hot-glow.ts): the star's temperature, radius and distance from a world, through its parents.
  const daylightOf = (b: Body3D) => daylightAt(bodies, b);
  // Aurorae (aurora.ts): the world's plan under the view's exposure, its star's light at the top of its air as the
  // point light's strength (3) gives it (hot-glow.ts `daylightFlux`, the renderer's one copy of the light door's sum, weighed by the eye through lights.ts `starLuxAtTop`), so the shells and the lit ground share one exposure; Long lifts faint light.
  function auroraOf(b: Body3D): AuroraDraw | null {
    const a = aurorae.get(b.id);
    const day = daylightOf(b);
    if (!a || !day) return null;
    return exposeAurora(a.plan, a.radius_m, long ? "long" : eyes ? "eye" : "camera", 3, starLuxAtTop(daylightFlux(day), day.t_k));
  }
  // The camera's meter: an incident reading in the light at the selected world (or the first lit one).
  const luxAt = (b: Body3D | undefined) => {
    const day = b ? daylightOf(b) : null;
    return day ? starLuxAtTop(daylightFlux(day), day.t_k) : 0;
  };
  // The light a craft at a world is in. A player may not know the star's own size: its light is then taken as the Sun's,
  // never as none (the frame's words say so).
  const starR_m = $derived(byId(root)?.radius_m ?? constant("R_sun"));
  /** Between the stars: the stars' own light on a craft, all there is to see it by, and the Sun's from 1 au, which it is told against. */
  const plainBehind = $derived(behind ? ([1, 3, 5].map((i) => parseInt(behind.slice(i, i + 2), 16) / 255) as Vec3) : null);
  const starlit = $derived(between && sky ? starlight(sky.dirs, sky.share) : null);
  const sunFlux = daylightFlux({ t_k: constant("T_sun"), r_m: constant("R_sun"), d_m: constant("au") });
  const sunLux = starLuxAtTop(sunFlux, constant("T_sun"));
  const craftLux = (b: Body3D | undefined, id: string) => {
    if (between) return (starlit?.of_sun ?? 0) * sunLux;
    const d_m = Math.hypot(...(ships?.now.ships.find((x) => x.construct === id)?.r_m ?? [0, 0, 0]));
    return luxAt(b) || (d_m > 0 ? starLuxAtTop(daylightFlux({ t_k: starK, r_m: starR_m, d_m }), starK) : 0);
  };
  // This view's linear units for one cd/m² of light given off (a dying star's shell): worlds are lit by a star of
  // strength 3 whatever it truly is, so 3 stands for the lux at the world the camera is set for. The auroras' scale too.
  const perNit = $derived.by(() => {
    if (!shed) return 0;
    const lux = luxAt(byId(selection) ?? undefined) || luxAt(moving.find((x) => daylightOf(x) && !x.leaving));
    return lux > 0 ? 3 / lux : 0;
  });
  $effect(() => {
    if (!onmetered) return;
    const lux = luxAt(byId(selection) ?? moving.find((x) => daylightOf(x)));
    const read = isTrue && lux > 0 ? meteredAt((0.18 * lux) / Math.PI) : null;
    untrack(() => onmetered?.(read));
  });
  const auroraNote = $derived(isTrue && trueBand === "visible" && !mag ? shown.filter((b) => aurorae.has(b.id)).map((b) => `${b.name}: ${aurorae.get(b.id)!.plan.note}`).join(" ") : "");
  const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];
  // From a world toward its light, camera-relative (as lightFor gives it).
  function lightOf(b: Body3D): Vec3 {
    const l = lightFor();
    const r = relOf(b.id);
    return l.at ? [l.at[0] - r[0], l.at[1] - r[1], l.at[2] - r[2]] : (l.from ?? [0, 0, 1]);
  }
  const eruptionNotes = $derived(isTrue && (trueBand === "visible" || hot) && !mag ? shown.filter((b) => eruptions.has(b.id)).map((b) => eruptionNote(b.name, eruptions.get(b.id)!)).filter(Boolean).join(" ") : "");
  /** VE1: a world's volcanoes as they are drawn now, by eye or in infrared. */
  function eruptionsOf(b: Body3D) {
    const f = eruptions.get(b.id);
    if (!f || !b.radius_m) return null;
    return { draw: eruptionDraw(f, { radius_m: b.radius_m, at_s: ((epoch_s ?? f.at_s) % 1e9) + (Number.isFinite(pictureT) ? pictureT : 0), star: daylightOf(b), ground_k: b.t_k ?? 0 }), ...(hot ? { heat: heatColours ? ("colour" as const) : ("grey" as const) } : {}) };
  }

  /** The star's light from there, with what shades and mirrors at the world in the middle do to it (MG1). */
  function built3(from: Vec3): GpuLight {
    if (!forms.length || trueBand !== "visible" || mag) return { from };
    const { left, mirrors } = lightAfter(forms, centreId, from);
    return { from, ...(left < 1 ? { left } : {}), ...(mirrors.length ? { mirrors } : {}) };
  }
  function lightFor(): GpuLight {
    const c = lay!.centre;
    if (c.parent === null) return { at: relOf(c.id) };
    // The star lies opposite the world that circles it, whatever frame inside that world's family is shown: a moon is
    // lit from where its planet's star is, not from its own place round the planet (the Moon was lit from behind the
    // camera, evenly, with no day and night).
    // Where the rest of the system has the star, the light comes from it, so its disc and the day sides agree.
    const st = rest.find((r) => r.b.parent === null);
    const sd = st ? Math.hypot(...st.local) : 0;
    if (st && sd > 0) return built3([st.local[0] / sd, st.local[1] / sd, st.local[2] / sd]);
    let top = c;
    for (let up = byId(top.parent); up && up.parent !== null; up = byId(up.parent)) top = up;
    const a = wayOf(top);
    return { from: [-a[0], -a[1], 0.15 - a[2]] };
  }

  // The living star (V10c) on the picture's clock (CLK1): it turns on its own spin, its cells live their own lives and
  // its flares rise and fade at their own speeds, as fast as the clock runs. Its time is its age at the campaign's
  // epoch plus the clock's seconds, so the same date always shows the same face. Ten pictures a second; each shows
  // any flare that peaked since the last, and the cells blur as a picture stands for more of their lives.
  const starRate = $derived(clock?.rate ?? 0);
  const starT = $derived(star ? star.age_s + starClockT : 0);
  const starK = $derived(bodies.find((b) => b.parent === null)?.t_k ?? star?.teff ?? constant("T_sun"));
  const bandNote = $derived(
    !isTrue
      ? ""
      : trueBand === "xray"
        ? "X-rays, in mapped colour: the star's corona on a log scale, brighter over its spots and flares. Worlds give off almost none, so they are dark."
        : trueBand === "infrared"
          ? `Thermal infrared (10 µm), ${heatColours ? "in false colour by temperature, blue cold to white as hot as a star, the same colours in every system; the camera's exposure does not change them" : `in mapped grey on a log scale ${THERMAL_DECADES} decades deep from the star`}: each body glows by its own temperature, the same over its whole disc; a ship by what its star, its world and any engine near by warm each side of it to, and a drive of light at its own wavelength; all of it as soft as a thermal camera draws it (the Light panel's near-infrared recipes paint the flat chart).`
          : trueBand === "whole"
            ? `Each body as one brightness in this band, in mapped grey, from its own light here as the light model gives it (the starlight it reflects and its own glow), spread over its disc, on a log scale ${WHOLE_BODY_DECADES} decades deep from the brightest. A body drawn dark gives off almost none here; nothing is mapped across a disc yet.`
            : band !== "visible" && band !== "mag"
              ? "Reading each body's light in this band; drawn as Visible until it is in."
              : "",
  );
  const magNote = $derived(
    !mag
      ? ""
      : using === "canvas"
        ? "Mag lines are drawn on the GPU tier; open a world for its field's cut."
        : !magShapes.size
          ? "Mag: no world here has field facts yet. Fields come from the Solar System's own bodies for now; other worlds get theirs once the kernel publishes a field for every world."
          : `Mag: ${magShapes.size === 1 ? "one world's" : `${magShapes.size} worlds'`} magnetic fields from the kernel's facts (read_field), traced as on each world's own Mag layer. Orange where the field points away from the world, blue where it points in; the faint outlines are the wind's bubble (magnetopause), its nose toward the star.${realScale ? " Real scale: each field at its true size." : " Readable scale: each field is drawn to its world's enlarged size and stopped short of the nearest body drawn; Real shows them at their true size."}`,
  );
  // What the star showed in its last picture (star-now.ts): flares on screen, ejections leaving, words for the note.
  let starNow = $state.raw<StarNow | null>(null);
  const flaringNow = $derived(starNow ? starNow.shown.length : 0);
  const calm = reducedMotion();
  // The face is drawn at about the size the disc shows on the screen, in steps so its texture is not remade each zoom
  // (renderer star-now.ts FACE_STEPS, up to 512 for the star close-up).
  const FACE_DISC = 0.92;
  const XRAY_DISC = 0.6;
  /** The band a star's face is drawn in (the primary's and every companion's alike): X-ray, else visible light. */
  const faceLight = () => (trueBand === "xray" ? "xray" : "visible");
  /** One star's face and halo buffers and what they were last drawn for (the main star's, and each companion's). */
  type StarSlot = { face: { width: number; data: Uint8ClampedArray } | null; halo: { width: number; data: Uint8ClampedArray } | null; drawn: string; who: string; version: number; now: StarNow | null };
  const newSlot = (): StarSlot => ({ face: null, halo: null, drawn: "", who: "", version: 0, now: null });
  const mainSlot = newSlot();
  const companionSlots = new Map<string, StarSlot>();
  /**
   * Any star's face and halo (GP5: the same for the main star and every companion), drawn into `slot` at star time `t`.
   * Returns the face for its GPU item and the halo to add as light (null in X-rays).
   */
  function paintStar(slot: StarSlot, b: Body3D, s: LiveStar, radius: number, t: number, camera: { forward: Vec3; up: Vec3 }): { face: { key: string; version: number; width: number; data: Uint8ClampedArray; disc: number; round: boolean; roll: number }; halo: GpuHalo | null } {
    const r = relOf(b.id);
    const d = Math.hypot(r[0], r[1], r[2]);
    // Drawn as seen from where the camera is (star-view.ts): orbit the star and its far side comes round.
    const seen = starView(b.axes ? b.axes[1] : poleOf(b.tilt_rad), [-r[0], -r[1], -r[2]], camera);
    const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;
    const px = ((radius / Math.max(1e-6, d)) * (h / 2)) / Math.tan(cam.fovY / 2) * 2 * dpr / FACE_DISC;
    const xray = trueBand === "xray";
    // While a press flies the camera in, the star keeps the face it has: drawn on the CPU, a fresh face and glare on
    // each frame of the flight held the page for most of a second after the press (7 Dec 2026, "I click... it is never
    // selected"). It is drawn afresh at its new size once the camera rests (`tweening` turns false, the scene is built
    // again).
    const who = `${b.id}|${starId(s)}|${xray ? 1 : 0}`;
    const kept = tweening && !!slot.face && (xray || !!slot.halo) && slot.who === who;
    const width = kept ? slot.face!.width : (FACE_STEPS.find((n) => n >= px) ?? FACE_STEPS[FACE_STEPS.length - 1]!);
    if (!slot.face || slot.face.width !== width) slot.face = { width, data: new Uint8ClampedArray(width * width * 4) };
    // In X-rays the corona reaches past the disc: the disc takes less of the square.
    const disc = xray ? XRAY_DISC : FACE_DISC;
    // The glow round the star (star-glow.ts) is an angle on the screen: the disc's angular radius sets its shape.
    // `radius` is the outline's (outlineRadius), so this is the sphere's true angular radius, asin(r/d).
    const discDeg = (Math.atan(radius / Math.max(1e-9, d)) * 180) / Math.PI;
    // Seen large, the halo reaches further past the limb (haloReachDeg) and is drawn finer, in steps by its size on
    // the screen, so what stands over the limb keeps its shape in the close-up.
    const reachDeg = haloReachDeg(discDeg);
    const haloSpan = d * Math.tan((reachDeg * Math.PI) / 180);
    const haloPx = ((haloSpan / Math.max(1e-6, d)) * h) / Math.tan(cam.fovY / 2) * dpr;
    const haloWidth = kept && slot.halo ? slot.halo.width : (HALO_STEPS.find((n) => n >= haloPx) ?? HALO_STEPS[HALO_STEPS.length - 1]!);
    if (!slot.halo || slot.halo.width !== haloWidth) slot.halo = { width: haloWidth, data: new Uint8ClampedArray(haloWidth * haloWidth * 4) };
    // The face and halo are drawn on the CPU, so only when the star's picture time (ten a second), their sizes or the
    // angle the disc fills (to a thousandth) move; every other frame reuses them as they are. Redrawing them each
    // frame cost the Sun's system most of its frame rate (GPU check, 28 Nov 2026).
    // The eye's place on the star, held to about a pixel's move at the disc's centre, so an orbit redraws the face only
    // as fast as it shows a change.
    const step = viewStep(width * disc);
    const lat = onStep(seen.lat_deg, step);
    const lon = onStep(seen.lon_deg, step);
    const drawn = `${b.id}|${starId(s)}|${width}|${haloWidth}|${t}|${starRate}|${slot === mainSlot ? starStands : 0}|${xray ? 1 : 0}|${calm ? 1 : 0}|${Math.round(Math.log(discDeg) * 1000)}|${lat}|${lon}`;
    if (!kept && (drawn !== slot.drawn || slot.face.width !== width)) {
      slot.now = drawStarNow(slot.face, xray ? null : slot.halo, s, { t, clock: starRate, span: starRate / STAR_PICTURES_PER_S, ...(slot === mainSlot && starStands > 0 ? { stands_s: starStands } : {}), calm, light: faceLight(), disc, seen_px: px * FACE_DISC, lat_deg: lat, lon_view_deg: lon, disc_deg: discDeg, reach_deg: reachDeg });
      slot.drawn = drawn;
      slot.who = who;
      ++slot.version;
    }
    const version = slot.version;
    return {
      face: { key: `star:${b.id}:${xray ? "x" : "v"}`, version, width, data: slot.face.data, disc, round: !!slot.now?.round, roll: seen.roll_rad },
      halo: xray ? null : { key: `star-glow:${b.id}`, version, texture: slot.halo, radius: haloSpan, roll: seen.roll_rad },
    };
  }
  function faceFor(b: Body3D, radius: number, camera: { forward: Vec3; up: Vec3 }) {
    const s = star;
    if (!s || b.parent !== null) return undefined;
    const got = paintStar(mainSlot, b, s, radius, starT, camera);
    if (mainSlot.now !== starNow) starNow = mainSlot.now;
    halo = got.halo;
    return got.face;
  }
  // GP5: a star's shape in its pair, its mesh made once per shape (pair-look.ts), framed toward its partner.
  const rocheMeshes = new Map<object, ReturnType<typeof rocheMesh> & { key: string }>();
  let rocheCount = 0;
  function rocheOf(b: Body3D) {
    for (const p of pairs) {
      const side = p.a === b.id ? 0 : p.b === b.id ? 1 : null;
      const shape = side === null ? null : p.shapes?.[side];
      if (!shape || shape.fill < 0.3) continue;
      const partner = side === 0 ? p.b : p.a;
      if (!byId(partner)) continue;
      let m = rocheMeshes.get(shape);
      if (!m) {
        if (rocheMeshes.size > 32) rocheMeshes.clear();
        rocheMeshes.set(shape, (m = { ...rocheMesh(shape, b.t_k ?? 5800), key: `roche:${b.id}:${++rocheCount}` }));
      }
      const f = pairFrame(relOf(b.id), relOf(partner), [0, 0, 1]);
      return { radius: f.scale, roche: m, frame: frameAxes(f) };
    }
    return null;
  }
  // A companion star: drawn from its own read activity (`companionStars`, read by the chart the same way as the main
  // star's, its spin held by tides to a close partner's orbit), else bare from its scene facts (readingStar) while that
  // read comes; its own face and halo (GP5).
  const companions = new Map<string, LiveStar | null>();
  let companionHalos = new Map<string, GpuHalo>();
  function companionFace(b: Body3D, radius: number, camera: { forward: Vec3; up: Vec3 }) {
    let s: LiveStar | null | undefined = companionStars.get(b.id);
    if (!s) {
      s = companions.get(b.id);
      if (s === undefined) {
        s = b.t_k && b.radius_m && b.mass_kg ? readingStar(b.id, { teff_k: b.t_k, radius_sun: b.radius_m / constant("R_sun"), mass_sun: b.mass_kg / constant("M_sun") }) : null;
        companions.set(b.id, s);
      }
    }
    if (!s) return undefined;
    let slot = companionSlots.get(b.id);
    if (!slot) companionSlots.set(b.id, (slot = newSlot()));
    // The companion's own time on the same clock as the main star's.
    const got = paintStar(slot, b, s, radius, s.age_s + starClockT, camera);
    if (got.halo) companionHalos.set(b.id, got.halo);
    return got.face;
  }
  // Each star read gets its own number, so a new read of the same body is drawn afresh.
  const starIds = new WeakMap<object, number>();
  let starCount = 0;
  const starId = (x: object) => starIds.get(x) ?? (starIds.set(x, ++starCount), starCount);
  // The halo: the eye's glare round the star and any mass ejection leaving it, drawn with the star's own body item.
  const HALO_STEPS = [160, 320, 640];
  let halo: GpuHalo | null = null;

  // Mag lines in camera-relative points: each world's field drawn to its drawn size, x toward the star. Readable
  // enlarges the worlds, so a field there is stopped short of the nearest other body drawn (fudge register); Real
  // draws every field at its true size.
  function magRings(outInk: string, inInk: string, edge: string): { points: Vec3[]; colour: string }[] {
    if (!mag || !lay || !magShapes.size) return [];
    const starNode = lay.nodes.find((n) => n.id === root);
    const from = lightFor();
    const out: { points: Vec3[]; colour: string }[] = [];
    for (const b of shown) {
      const s = magShapes.get(b.id);
      const n = lay.nodes.find((x) => x.id === b.id);
      if (!s || !n) continue;
      const radius = realScale ? lay.dist(b.radius_m ?? 0) : sizeOf(b, b === lay.centre);
      if (!(radius > 0)) continue;
      const sun: [number, number] = starNode && starNode.id !== b.id ? [starNode.local[0] - n.local[0], starNode.local[1] - n.local[1]] : "from" in from && from.from ? [from.from[0], from.from[1]] : [-n.local[0], -n.local[1]];
      let reach = Infinity;
      if (!realScale) for (const o of lay.nodes) if (o.id !== b.id) reach = Math.min(reach, 0.45 * Math.hypot(o.local[0] - n.local[0], o.local[1] - n.local[1], o.local[2] - n.local[2]));
      const placed = placeMag(s, n.local as [number, number, number], radius, sun, reach);
      for (const r of placed.runs) out.push({ points: r.points.map(rel), colour: r.out ? outInk : inInk });
      for (const e of placed.bubble) out.push({ points: e.map(rel), colour: edge });
    }
    return out;
  }

  // Belts in True: a haze of points between each disc belt's drawn edges, in the star's frame, as faint as starlight
  // on dust allows a screen to show (fudge register: the count is a drawing's, not the belt's).
  const BELT_POINTS = 2400;
  // Each member keeps its own orbit (made once per belt) and goes round at the Kepler rate √(GM/a³) on the picture's
  // clock (CLK1), so the inner edge laps the outer; the same date always puts every member in the same place.
  const beltMembers = $derived(bands.filter((b) => b.shape !== "sphere").map((b) => ({ b, ps: beltParticles(b.a_in_m, b.a_out_m, 0.08, BELT_POINTS) })));
  const beltHazes = $derived(lay && centreId === root ? beltMembers.map(({ b, ps }) => ({ b, pts: beltAt(ps, b.gm ? pictureT : 0, b.gm ?? 1, (a) => lay!.dist(a), 11.5) })) : []);
  // What moves faster than the pictures can show (CLK1, picture-clock.ts `tooFast`): drawn where it truly is at each
  // picture, never slowed to look smooth, and named in the note. The star's cells blur instead (granuleBlur): a
  // picture that stands for many of their lives shows their average, as a long exposure would.
  const fastNames = $derived.by(() => {
    if (!clock || !(clock.rate > 0) || !lay) return [] as string[];
    const span = pictureSpan(clock, PICTURES_PER_S);
    const out = lay.placed.filter((b) => b.period_s && tooFast(b.period_s, span)).map((b) => b.name);
    const spin = Number(star?.activity.rotation_period_s ?? 0);
    if (isTrue && star && tooFast(spin, pictureSpan(clock, STAR_PICTURES_PER_S))) out.unshift("the star's spin");
    const inner = beltMembers.filter(({ b }) => b.gm && tooFast(2 * Math.PI * Math.sqrt(b.a_in_m ** 3 / b.gm), span)).map(({ b }) => `the ${b.name}`);
    return [...out, ...(isTrue && centreId === root ? inner : [])];
  });
  // Said while the clock runs, and in True while it is stopped (where a still star could look broken).
  const motionNote = $derived(clock && (clock.rate > 0 || (isTrue && using === "gpu")) ? motionWords(clock, fastNames) : "");
  const ringed = $derived(shown.filter((b) => b.rings?.length).map((b) => b.name));
  const ringsAssumed = $derived(shown.some((b) => !b.ring_kernel && b.rings?.some((r) => r.tau === null || r.albedo === null)));
  // The kernel's rings (VP-R3): what it says about the one in the middle of the frame, else a line for all of them.
  const kernelRinged = $derived(shown.filter((b) => b.ring_kernel));
  const ringWhy = $derived(kernelRinged.find((b) => b.id === centreId)?.ring_kernel?.why.slice(0, 3).join("; ") ?? "");
  const ringNote = $derived(
    [
      kernelRinged.length
        ? `Rings of ${kernelRinged.map((b) => b.name).join(", ")} as the kernel works them out: bands, gaps and waves placed by the moons, depth varying across each band, grains coloured by what they are made of, lit from each side with the opposition surge and backlit dust.${ringWhy ? ` ${ringWhy[0]!.toUpperCase()}${ringWhy.slice(1)}.` : ""}`
        : "",
      ringed.length > kernelRinged.length ? `Rings of ${shown.filter((b) => b.rings?.length && !b.ring_kernel).map((b) => b.name).join(", ")} from their edges, optical depth and albedo${ringsAssumed ? " (a ring with none on record is drawn as a middling one)" : ""}, in the world's equator.` : "",
      beltHazes.length ? "Belts are a haze of points between their edges, each going round at the Kepler rate on the campaign's clock (the inner edge laps the outer): their number is a drawing's, not the belt's." : "",
    ]
      .filter(Boolean)
      .join(" "),
  );

  // Comets in True (renderer comet.ts, SB5): every icy body with a coma or a tail, in whichever frame it is seen. Its
  // clouds of light are built about where the body is drawn and kept until the kernel says how it looks at a later
  // time or the frame's scale changes; each frame only moves them.
  const cometsDrawn = new Map<string, CometDrawn>();
  const starLight = $derived(hexLight(thermalColour(starK, bodies.find((b) => b.parent === null)?.light_left)));
  const cometLooks = $derived.by(() => {
    if (!isTrue || !lay || mag || trueBand !== "visible") return [];
    const out: { b: Body3D; light: CometLight; drawn: CometDrawn; lux: number }[] = [];
    const keys = new Set<string>();
    for (const b of moving) {
      const light = cometOf(b);
      if (!light || !localOf(b.id)) continue;
      const lux = luxAt(b);
      const key = `comet|${b.id}|${centreId}|${realScale}|${roundTo(lay.inner_m, 4)}|${roundTo(lay.outer_m, 4)}|${light.r_m.map((x) => roundTo(x, 6)).join()}`;
      keys.add(key);
      let drawn = cometsDrawn.get(key);
      if (!drawn) cometsDrawn.set(key, (drawn = cometDrawn(light, { key, lux, star_rgb: starLight, place: placeNear({ ...b, r_m: light.r_m }, lay, realScale), per_nit: lux > 0 ? 3 / lux : 0 })));
      out.push({ b, light, drawn, lux });
    }
    for (const k of cometsDrawn.keys()) if (!keys.has(k)) cometsDrawn.delete(k);
    return out;
  });
  /**
   * A comet's clouds for this frame. The coma is brighter the nearer its body one looks, so the exposure shortens step for
   * step from the whole tail's to the sunlit body's as the eye goes in: what fills the picture sets it.
   */
  function cometClouds(pixel_sr: number): LightCloud[] {
    return cometLooks.map(({ b, light, drawn, lux }) => {
      const at = relOf(b.id);
      // One far off in the rest of the system is drawn nearer and smaller, as its body is.
      const l = localOf(b.id)!;
      const size = Math.hypot(...at) / Math.max(1e-12, Math.hypot(l[0] - cam.eye[0], l[1] - cam.eye[1], l[2] - cam.eye[2]));
      const perUnit = metresPerUnit(lay!, realScale);
      const [far, body] = [cometReach_m(light, lux) / perUnit, (4 * (b.radius_m ?? 0)) / perUnit];
      const d = Math.hypot(l[0] - cam.eye[0], l[1] - cam.eye[1], l[2] - cam.eye[2]);
      const near = far > body && body > 0 ? Math.max(0, Math.min(1, Math.log(far / Math.max(1e-12, d)) / Math.log(far / body))) : 0;
      const day = lux > 0 ? 3 / lux : drawn.scale;
      return { ...cometCloud(drawn, at, size, pixel_sr), scale: drawn.scale * (day / drawn.scale) ** near };
    });
  }
  const smallShown = $derived(isTrue ? shown.filter((b) => b.small) : []);
  const smallNote = $derived(
    smallShown.length
      ? [`Belt members drawn in their own shapes, as the kernel resolves them: the largest, 10th, 100th and 1000th largest of each belt, where their orbits put them (${smallShown.length} shown).`].join(" ")
      : "",
  );

  const cometSaid = $derived(cometLooks.map((c) => cometNote(c.b.name, c.light, c.lux)).filter(Boolean).join(" "));

  // Megastructures round the worlds of this frame (MG1). Their ink is the chart's; the one selected takes the accent.
  const pixelOf = $derived((2 * Math.tan(cam.fovY / 2)) / Math.max(1, h));
  /** One as this frame draws it; `eye` null says only where it stands, which the camera itself goes by. */
  function formPlace(f: FormHere, b: Body3D, eye: { rel: Vec3; light: Vec3; pixel: number } | null): FormPlace | null {
    const radius_m = b.radius_m || f.host_radius_m;
    if (!lay || !radius_m) return null;
    // A sheet stands by where its star is, so the camera has to go by the same star as the picture.
    const l = eye?.light ?? (lay.centre.parent === null ? undefined : lightFor().from) ?? [0, 0, 1];
    const d = Math.hypot(...l) || 1;
    const host = {
      rel: eye?.rel ?? ([0, 0, 0] as Vec3),
      radius_m,
      radius: b.id === centreId ? centreR : sizeOf(b, false),
      axes: ownAxes(b) as [Vec3, Vec3, Vec3],
      star: [l[0] / d, l[1] / d, l[2] / d] as Vec3,
      is_star: b.parent === null || !!b.star,
      ...(b.t_k ? { star_k: b.t_k } : {}),
      ...(b.parent ? { hostward: towardHost(b.id, b.parent) } : {}),
    };
    return { host, dist: lay.dist, real: realScale, centre: b.id === centreId, first: b.id === centreId && lay.placed[0] ? { r_m: lay.placed[0].a_m!, drawn: lay.dist(lay.placed[0].a_m!) } : null, t_s: since_s + (Number.isFinite(pictureT) ? pictureT : 0), pixel: eye?.pixel ?? 0, colour: token(f.address === selection ? "--sse-accent" : "--sse-ink"), selected: f.address === selection, tables: hullTables };
  }
  const formsDrawn = $derived.by(() => {
    if (!lay || !forms.length || h === 0) return [];
    return forms.flatMap((f) => {
      const b = shown.find((x) => x.id === f.host);
      if (!b) return [];
      const eye = { rel: relOf(b.id), light: lightOf(b), pixel: pixelOf };
      const place = formPlace(f, b, eye);
      const g = place && formDrawn(f, place);
      if (!g) return [];
      // Its docks are marked at its own world, and wherever it is the one chosen.
      return [{ f, g, docks: f.address === selection || f.host === centreId ? docksDrawn(f, g, place) : [] }];
    });
  });
  // Each has its name where it can be read, and is pressed there.
  const formPins = $derived(lay ? formsDrawn.flatMap(({ f, g }) => {
    const a = formAnchor(g);
    const p = a && project(t, cam, lay!.centre.id, [a[0] + g.rel[0] + cam.eye[0], a[1] + g.rel[1] + cam.eye[1], a[2] + g.rel[2] + cam.eye[2]]);
    const q = p && project(t, cam, lay!.centre.id, [g.rel[0] + cam.eye[0], g.rel[1] + cam.eye[1], g.rel[2] + cam.eye[2]]);
    // Its name goes on the side away from its host, clear of a cable that runs back to it.
    // Off at another world the names would lie over the worlds' own: they wait for a pointer or for the world.
    const named = f.address === selection || f.host === centreId || lay!.centre.id === f.host || shown.find((b) => b.id === f.host)?.parent === null;
    return p ? [{ f, p, named, up: !!q && p.y < q.y }] : [];
  }) : []);
  // Where a ship can hold to one. Names that would lie over one another wait for a pointer: the first keeps its place.
  const dockPins = $derived.by(() => {
    if (!lay || mag) return [];
    // Boxes on the screen that names already fill: the structures' own, and the worlds'.
    type Box = { x: number; y: number; w: number };
    const wide = (words: string) => words.length * 6.5;
    const kept: Box[] = [
      ...formPins.filter((x) => x.named).map((x) => ({ x: x.p.x + 14, y: x.p.y + (x.up ? -8 : 12), w: wide(x.f.label) })),
      ...pins.flatMap(({ b, p }) => (p ? [{ x: p.x + 8, y: p.y, w: wide(b.name) * 1.5 }] : [])),
    ];
    return formsDrawn.flatMap(({ f, g, docks }) => {
      const mid = project(t, cam, lay!.centre.id, [g.rel[0] + cam.eye[0], g.rel[1] + cam.eye[1], g.rel[2] + cam.eye[2]]);
      return docks.flatMap((d) => {
        const p = project(t, cam, lay!.centre.id, [d.at[0] + cam.eye[0], d.at[1] + cam.eye[1], d.at[2] + cam.eye[2]]);
        if (!p || p.x < 0 || p.x > w || p.y < 0 || p.y > h) return [];
        // Off to the side of the cable it is on: under one that lies across the screen, beside one that stands.
        const under = !!mid && Math.abs(p.x - mid.x) > Math.abs(p.y - mid.y);
        const box: Box = under ? { x: p.x - wide(d.name) / 2, y: p.y + 14, w: wide(d.name) } : { x: p.x + 8, y: p.y, w: wide(d.name) };
        const named = !kept.some((k) => k.x < box.x + box.w && box.x < k.x + k.w && Math.abs(k.y - box.y) < 14);
        if (named) kept.push(box);
        return [{ key: `${f.address}#${d.id}`, form: f, d, p, named, under }];
      });
    });
  });

  // The scene, built whenever anything it reads changes (Svelte follows every value read here), then drawn by the
  // stage: on the next frame, and again each frame while the clock runs. The stage adds the controller's settings and
  // the jitter and running mean of a sharpening frame.
  let built: { scene: StageScene; camera: StageCamera } | null = null;
  $effect(() => {
    built = buildScene();
    untrack(() => stage?.invalidate());
  });

  function buildScene(): { scene: StageScene; camera: StageCamera } | null {
    if (!lay || w === 0 || h === 0) return null;
    const ink = token("--sse-ink");
    const faint = token("--sse-ink-faint", "--sse-ink-muted");
    const accent = token("--sse-accent");
    // A shell's haze is faint ink: it surrounds everything and must not crowd the orbits.
    const haze = token("--sse-ink-faint", "--sse-ink-muted");
    const ground = token("--sse-ground", "--sse-ground-raised");
    const fieldOut = token("--sse-field-out", "--sse-accent");
    const fieldIn = token("--sse-field-in", "--sse-ink");
    const colour = (b: Body3D) => b.mark?.colour ?? ink;
    const { f, u } = basis(cam.eye, cam.look, cam.roll);
    const camera: StageCamera = { forward: f, up: u, fovY: cam.fovY, near: nearPlane, ...(dist > 1500 ? { far: dist * 6 } : {}), centre };
    if (isTrue) {
      // True: worlds in their own surfaces, a world not read yet plain and faint; only the selected orbit drawn.
      const tex = (b: Body3D) => worn.surfaces.get(b.id);
      halo = null;
      companionHalos = new Map();
      // Shadows and eclipses (renderer eclipse.ts): every body where it really is, each world's casters turned onto
      // the way the drawing lights it. Visible light only; a star casts none on itself.
      const placed = trueBand === "visible" && !mag ? placedBodies(bodies) : null;
      const starP = placed ? [...placed.values()].find((p) => byId(p.id)?.parent === null) : undefined;
      const shadeOf = (b: Body3D) => {
        const me = placed?.get(b.id);
        if (!placed || !starP || !me || b.parent === null) return null;
        const others = [...placed.values()].filter((p) => p.id !== b.id && p.id !== starP.id).map((p) => {
          const u = umbras.get(umbraKey(p.id, b.id));
          return u ? { ...p, umbra: u } : p;
        });
        return shadeFor(me, others, starP, lightOf(b));
      };
      const trueItem = (b: Body3D) => {
          // A companion star is a star too: its own face, never a lit world with a world's picture or heat glow.
          const isStar = b.parent === null || !!b.star;
          const far = restDrawn.get(b.id);
          // Mag: the worlds dark under their fields, the star a dim grey (its own field is not drawn yet).
          const emit = mag ? (isStar ? 0.35 : magShapes.has(b.id) ? 0.18 : 0.08) : hot ? (heatColours ? heatRgb(b.t_k ?? 0) : thermalGrey(b.t_k ?? 0, starK)) : trueBand === "whole" ? (glow?.get(b.id) ?? 0) : trueBand === "xray" && !isStar ? 0 : undefined;
          // The rest of the system: a world a few pixels across is a spot of its own colour, lit by the star (its
          // phase), with no picture, air or rings to draw (Alex: "just spots of the right colour"); in another band it
          // gives off what the same body would.
          if (far && !isStar && far.disc_px < REST_SPOT_PX) {
            const m = tex(b)?.mean;
            const shade = emit === undefined ? shadeOf(b) : null;
            return { id: b.id, rel: far.rel, radius: far.radius, colour: m ? `rgb(${m[0]}, ${m[1]}, ${m[2]})` : colour(b), selected: b.id === selection, ...(emit !== undefined ? { emit } : {}), ...(shade ? { shade } : {}) };
          }
          const t = isStar ? undefined : tex(b);
          const drawnR = far ? far.radius : sizeOf(b, b === lay!.centre);
          // The star's face is a flat picture facing the camera: up close it is drawn at the sphere's outline.
          const outline = isStar ? outlineRadius(drawnR, Math.hypot(...relOf(b.id))) : drawnR;
          // Infrared draws every body by its own heat, the star included; X-ray draws the star's corona and leaves
          // the worlds dark (they give off almost none).
          const face = isStar && !mag && trueBand !== "infrared" && trueBand !== "whole" ? (b.parent === null ? faceFor(b, outline, camera) : companionFace(b, outline, camera)) : undefined;
          // A face picture stands at the outline; a sphere (Mag, Infrared) at the body's own radius. A pulsating star's
          // face swells and shrinks with it (XO19, the kernel's radius now over its steady radius).
          const radius = (face ? outline : drawnR) * (isStar && face ? (starNow?.pulse.radius ?? 1) : 1);
          // The body's face from the one door every True view uses (renderer true-body.ts): surface, rings, and
          // whatever looks other builders hook in there.
          // Its own heat in Visible (hot-glow.ts), visible light only.
          const visible = emit === undefined && !isStar;
          const a = worn.airs.get(b.id);
          const look = trueFace({ key: b.id, star: isStar, colour: isStar ? (b.parent === null && starColour) || colour(b) : faint, ...(b.radius_m ? { radius_m: b.radius_m } : {}), ...(a?.ground && a.clouds ? { surface: a.ground, clouds: a.clouds, cloudsNext: a.cloudsNext ?? null, cloudsAt_s: pictureT } : t ? { surface: t, ...(!ROLL_OFF && a?.flow && a.faceAt_s !== undefined && epoch_s !== undefined && epoch_s + pictureT !== a.faceAt_s ? { roll: { flow: a.flow, since_s: Math.max(-GIANT_ROLL_CAP_S, Math.min(GIANT_ROLL_CAP_S, epoch_s + pictureT - a.faceAt_s)) } } : {}) } : {}), ...(a?.air && emit === undefined ? { air: a.air } : {}), ...(a?.flatten ? { flatten: a.flatten } : {}), ...(a?.stretch && b.parent ? { stretch: a.stretch, toward: towardHost(b.id, b.parent) } : {}), ...(b.rings && emit === undefined ? { rings: b.rings, ...(b.ring_kernel ? { ring_kernel: b.ring_kernel } : {}) } : {}), pole: b.axes ? b.axes[1] : poleOf(b.tilt_rad), ...(face ? { face } : {}), ...(visible && b.t_k ? { heat: { t_k: b.t_k, star: daylightOf(b) } } : {}), ...(b.small ? { figure: b.small.figure } : b.figure ? { figure: b.figure } : {}), ...(visible && !mag ? { aurora: auroraOf(b) } : {}), ...((visible || (hot && !isStar)) && !mag ? { eruptions: eruptionsOf(b) } : {}) });
          const shade = emit === undefined && !isStar ? shadeOf(b) : null;
          // GP5: a star drawn out by its partner is drawn as its shape, to the pair's own scale (its size against the
          // drawn separation is its true size against the real one), wearing its face.
          const drawnOut = face && trueBand === "visible" && !far ? rocheOf(b) : null;
          // The star's halo goes with its own body item (gpu.ts GpuHalo).
          const starHalo = face ? (b.parent === null ? halo : companionHalos.get(b.id)) : null;
          const withHalo = starHalo ? { halo: starHalo } : {};
          if (drawnOut) return { id: b.id, rel: relOf(b.id), radius: drawnOut.radius, selected: b.id === selection, ...look, ...withHalo, roche: drawnOut.roche, frame: drawnOut.frame };
          return { id: b.id, rel: relOf(b.id), radius, ring: !far && (b.mark?.ring ?? false), selected: b.id === selection, ...look, ...withHalo, ...(b.axes && !isStar ? { frame: spinFrame(b.axes) } : {}), ...(emit !== undefined ? { emit } : {}), ...(shade ? { shade } : {}) };
        };
      // GP5: the stream and disc of each pair passing gas, in the visible band, both stars in the frame.
      const pairLooks: { flows: { points: Vec3[]; colour: [number, number, number]; width: number; normal: Vec3 }[]; hot: GlowSpot[]; discs: { rel: Vec3; normal: Vec3; inner: number; outer: number; colours: Float32Array }[] } = { flows: [], hot: [], discs: [] };
      if (trueBand === "visible" && !mag) {
        const inFrame = new Set(shown.map((x) => x.id));
        for (const p of pairs) {
          const st = p.stream;
          if (!st || !inFrame.has(st.fed) || !inFrame.has(st.donor)) continue;
          const f = pairFrame(relOf(st.fed), relOf(st.donor), [0, 0, 1]);
          const donorK = byId(st.donor)?.t_k ?? 5800;
          const line = streamLine(st, f, p.separation_au, donorK);
          pairLooks.flows.push(line);
          // Where the stream strikes: the hot spot at the kernel's temperature for it, the stream's width across.
          const spot = hotSpotGlow(st, f, p.separation_au, donorK);
          if (spot) pairLooks.hot.push(spot);
          if (st.disc) pairLooks.discs.push(discRings(st.disc, f, p.separation_au, donorK));
          // GP6: a disc fed past its limit hides behind its wind's photosphere.
          const wind = windGlow(st, f, p.separation_au, donorK);
          if (wind) pairLooks.hot.push(wind);
        }
      }
      // GP6: jets shine mostly in radio. In a band drawn body by body (whole-body), each pair's jets are one more
      // "body" on the same log scale (SystemChart adds their light), drawn as two beams along the disc's pole to their
      // real reach, the one coming toward the eye brightened by beaming. In Visible their beams give off nothing.
      if (trueBand === "whole" && glow && !mag) {
        const inFrame = new Set(shown.map((x) => x.id));
        for (const p of pairs) {
          const st = p.stream;
          const j = st?.disc?.jet;
          const level = st ? glow.get(jetKey(st.fed)) : undefined;
          if (!st || !j || !level || !inFrame.has(st.fed) || !inFrame.has(st.donor)) continue;
          const f = pairFrame(relOf(st.fed), relOf(st.donor), [0, 0, 1]);
          pairLooks.flows.push(...jetBeams(j, f, p.separation_au, level, neg(relOf(st.fed)), WHOLE_BODY_DECADES));
        }
      }
      const pixel_sr = (cam.fovY / Math.max(1, h)) ** 2; // A point of the page, whatever it is drawn at.
      const shell = shed && centreId === root && root && trueBand === "visible" && !mag ? shellCloud(shed, relOf(root), Math.max(realScale ? 0 : CENTRE_DRAWN, lay.dist(shed.radius_m)), perNit, pixel_sr) : null;
      // The frame's own bodies, then the rest of the system behind them.
      const items = [...shown.map(trueItem), ...rest.map((r) => trueItem(r.b))];
      return {
        scene: {
          look: "true",
          items,
          rings: [...(hud && orbitLines ? orbitsDrawn.map((b) => ({ points: ringPoints(b), colour: b.id === selection ? accent : faint })) : []), ...(hud ? rangeLocal.map((l) => ({ points: l.points.map((q) => rel(q as [number, number, number])), colour: l.kind === "even odds" ? faint : accent })) : []), ...(hud ? shipsLocal.lines.map((l) => ({ points: l.points.map(rel), colour: l.strong ? accent : faint })) : []), ...(courseLocal ? [{ points: courseLocal.map(rel), colour: accent }] : []), ...magRings(fieldOut, fieldIn, faint)],
          // Belts as haze in visible light only: in the other bands they give off next to nothing a screen could show.
          dots: trueBand === "visible" && !mag ? [...beltHazes.map(({ pts }) => ({ points: pts.map(rel), colour: BELT_DUST, size: 1.5 }))] : [],
          ...(pairLooks.flows.length ? { flows: pairLooks.flows } : {}),
          ...(pairLooks.discs.length ? { discs: pairLooks.discs } : {}),
          // Small glows on the Light mechanism (glow-spots.ts): where a pair's stream strikes, a fed disc's wind. And comets.
          lightClouds: [...pairLooks.hot.map((g) => spotCloud(g, pixel_sr)), ...cometClouds(pixel_sr), ...(shell ? [shell] : [])],
          ground,
          light: lightFor(),
          ...(craftsShow && !mag ? { builts: craftsDrawn() } : {}),
          // In the other bands a structure is as dark as what gives off nothing there.
          ...(formsDrawn.length && !mag ? { forms: formsDrawn.map(({ g }) => (trueBand === "visible" ? g : { ...g, emit: 0.02 })) } : {}),
          // The shared finish (VP1). While the star draws its own glow (SG1's sprite) the eye's glare stays off, so
          // the star is not glared twice; the glow moves onto the finish when the star is drawn at its real brightness.
          // Beside a craft it stays off as well where the star has not been read, as on a player's screen (no sprite is
          // drawn then), in the bands where it would be: its engines and lamps look there as on the game master's.
          finish: {
            glare: halo === null && !(visited && !star && !mag && trueBand === "visible"),
            ...(hot && !mag ? { soft: infraredSoft() } : {}),
            ...(keyed ? { mapped: true } : exposure !== 1 ? { exposure } : {}),
            ...(grade ? { grade } : {}),
            ...(plainBehind ? { behind: plainBehind } : {}),
          },
          ...(plainBehind ? { clear: true } : {}),
          ...(sky && trueBand === "visible" && !mag ? { stars: between ? starsDrawn(sky, longGain(sky.share, cam.fovY / h), "lifted") : starsDrawn(sky, skyLight === "lifted" ? longGain(sky.share, cam.fovY / h) : 1) } : {}),
        },
        camera,
      };
    }
    return {
      scene: {
        look: wire ? "lines" : "shaded",
          // Wireframe turns each globe to its own pole, so its grid shows the world's tilt.
          items: shown.map((b) => ({ id: b.id, rel: relOf(b.id), radius: sizeOf(b, b === lay!.centre), colour: colour(b), ring: b.mark?.ring ?? false, selected: b.id === selection, ...(wire ? { pole: b.axes ? b.axes[1] : poleOf(b.tilt_rad) } : {}) })),
          washes: washLocal.map((z): GpuWash => ({ inner: z.inner.map(rel), outer: z.outer.map(rel), tints: washInk(z) })),
          rings: [...scaleLocal.map((g) => ({ points: g.pts.map(rel), colour: faint, opacity: g.major ? 0.7 : 0.35 })), ...magRings(fieldOut, fieldIn, faint), ...(courseLocal ? [{ points: courseLocal.map(rel), colour: accent }] : []), ...(!hud ? [] : [
            ...rangeLocal.map((l) => ({ points: l.points.map((q) => rel(q as [number, number, number])), colour: l.kind === "even odds" ? faint : accent })),
            ...shipsLocal.lines.map((l) => ({ points: l.points.map(rel), colour: l.strong ? accent : faint })),
            ...bandLocal.map(({ b, pts }) => ({ points: pts.map(rel), colour: b.id === selection ? accent : faint })),
            ...orbitsDrawn.map((b) => ({ points: ringPoints(b), colour: b.id === selection ? accent : faint })),
          ]), ...(wire ? [] : formsDrawn.flatMap(({ g }) => formLines(g).map((points) => ({ points, colour: g.colour }))))],
          dots: [...(hud ? shellLocal.map(({ b, pts }) => ({ points: pts.map(rel), colour: b.id === selection ? accent : haze })) : []), ...shipsLocal.marks.map((m) => ({ points: [rel(m.local)], colour: m.strong ? accent : faint, size: 4 }))],
          ground,
          ...(wire ? { wire: { look: wire, line: token("--sse-ink"), ...(formsDrawn.length ? { shapes: formsDrawn.flatMap(({ g }) => formShapes(g)) } : {}) } } : {}),
      },
      camera: { forward: f, up: u, fovY: cam.fovY, ...(dist > 1500 ? { far: dist * 6 } : {}), centre },
    };
  }

  const craftFaces = new CraftFaces();
  /** UR8: the craft round the world at the centre, and that world, which hides those behind it. */
  function craftsDrawn(): NonNullable<StageScene["builts"]> | undefined {
    const b = centreBody;
    const here = b?.radius_m && perM > 0 ? crafts.filter((c) => c.with === b.id && c.model) : [];
    if (!b || !here.length) return undefined;
    const m = worn.surfaces.get(b.id)?.mean;
    const albedo: Vec3 = m ? [linear255(m[0]), linear255(m[1]), linear255(m[2])] : [0.3, 0.3, 0.3];
    const star = byId(root);
    const away = Math.hypot(...(ships?.now.ships.find((x) => x.construct === here[0]!.id)?.r_m ?? [0, 0, 0]));
    const star_rad = star?.radius_m && away > 0 ? Math.atan(star.radius_m / away) : 0;
    const l = lightOf(b);
    // Lamps flash at their own rate while the clock runs, however fast it runs, and burn steady while it is stopped
    // (Alex, 26 Dec 2026). The picture's time is read so that they are drawn again as it moves on.
    const t_s = !reducedMotion() && clock && clock.rate > 0 && Number.isFinite(pictureT) ? pictureNow() / 1000 : null;
    // Beside its star the light comes from the thing at the centre, as strong as it is out there, and nothing else lights it.
    const own = b.parent === null;
    // Between the stars the picture is set for the light on the one it stands beside, whether the stars' or a lamp's. By their heat they are told against the stars alone.
    const by_stars = between ? craftLux(b, here[0]!.id) : 0;
    // Next to no heat comes from the stars, and none is known of until the sky is read: a thousandth of a watt keeps the sums in numbers a shader holds, and warms nothing past 5 K.
    const dark_w = Math.max((starlit?.of_sun ?? 0) * sunFlux, 1e-3);
    const each = new Map(here.map((c) => [c.id, { model: c.model!, r_m: c.near.r_m }]));
    const by = (id: string) => (hot ? [] : [...each].filter(([x]) => x !== id).map(([, x]) => x));
    const main = visited ?? here[0]!;
    const set = !between ? 0 : hot ? (dark_w / sunFlux) * sunLux : darkLux(each.get(main.id)!, by(main.id), by_stars);
    const luxOut = (r: Vec3) => starLuxAtTop(daylightFlux({ t_k: starK, r_m: b.radius_m!, d_m: Math.hypot(...r) }), starK);
    // In infrared each is as warm as the light it takes in makes it, and its world's own heat is part of that.
    const heatAt = (r: Vec3) => {
      if (!hot) return null;
      if (between) return { star_k: starK, full_w_m2: dark_w, world_w_m2: 0, ...(heatColours ? {} : { grey: true }) };
      const d_m = own ? Math.hypot(...r) : away;
      return d_m > 0 ? { star_k: starK, full_w_m2: daylightFlux({ t_k: starK, r_m: starR_m, d_m }), world_w_m2: constant("sigma_SB") * (b.t_k ?? 0) ** 4, ...(heatColours ? {} : { grey: true }) } : null;
    };
    const things = here.flatMap((c) => craftDrawn(c, { heat: heatAt(c.near.r_m), eye: cam.eye, per_m: perM, radius_m: b.radius_m!, sun: own ? null : l, between: between ? darkLight(each.get(c.id)!, by(c.id), starlit, by_stars, set) : null, star_rad, albedo, lux: between ? set : own ? luxOut(c.near.r_m) : craftLux(b, here[0]!.id), t_s, turned_s, calm: reducedMotion(), faces: craftFaces }) ?? []);
    return { things, world: between ? null : { rel: relOf(b.id), radius: centreR } };
  }

  /** One frame for the stage: the clock moved on, the built scene with the controller's settings for this frame. */
  function stageFrame(fr: StageFrame): { scene: StageScene; camera: StageCamera } | null {
    // The clock moving the picture's time on rebuilds the scene (the effect above), drawn on the next frame.
    followClock(fr.now, fr.clock_s);
    const b = built;
    if (!b) return null;
    const q = fr.quality;
    if (b.scene.look !== "true" || !q) return b;
    const fin = q.params["finish"] ?? {};
    const bodiesQ = q.params["bodies"] ?? {};
    return {
      camera: b.camera,
      scene: {
        ...b.scene,
        ...(typeof bodiesQ["sphere_detail"] === "number" ? { sphere_detail: bodiesQ["sphere_detail"] } : {}),
        finish: {
          ...b.scene.finish,
          ...(typeof fin["glare_rungs"] === "number" ? { rungs: fin["glare_rungs"] } : {}),
          ...(typeof fin["glare_scale"] === "number" ? { glare_scale: fin["glare_scale"] } : {}),
          render_scale: q.render_scale,
        },
      },
    };
  }

  /** No GPU (or the canvas tier chosen): the chart's look projected on a 2D canvas, in the same camera-relative sums. */
  function paint2d(g: CanvasRenderingContext2D) {
    if (!lay || w === 0 || h === 0) return;
    const ink = token("--sse-ink");
    const faint = token("--sse-ink-faint", "--sse-ink-muted");
    const accent = token("--sse-accent");
    const haze = token("--sse-ink-faint", "--sse-ink-muted");
    const colour = (b: Body3D) => b.mark?.colour ?? ink;
    const c2 = g.canvas;
    const dpr = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;
    c2.width = Math.round(w * dpr);
    c2.height = Math.round(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    paintWashes(g, washLocal.map((z) => ({ inner: z.inner, outer: z.outer, tints: washInk(z) })), (q) => project(t, cam, lay!.centre.id, q));
    for (const r of scaleLocal) {
      g.beginPath();
      r.pts.forEach((q, i) => {
        const p = project(t, cam, lay!.centre.id, q);
        if (p) i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y);
      });
      g.strokeStyle = faint;
      g.globalAlpha = r.major ? 0.7 : 0.35;
      g.lineWidth = 1;
      g.stroke();
    }
    g.globalAlpha = 1;
    // Belts and the Oort cloud first, dotted and faint, under the orbits (all HUD).
    g.setLineDash([2, 4]);
    for (const { b, pts } of hud ? bandLocal : []) {
      g.beginPath();
      let started = false;
      for (const q of pts) {
        const p = project(t, cam, lay.centre.id, q);
        if (!p) continue;
        if (started) g.lineTo(p.x, p.y);
        else (g.moveTo(p.x, p.y), (started = true));
      }
      g.strokeStyle = b.id === selection ? accent : faint;
      g.lineWidth = 1;
      g.stroke();
    }
    g.setLineDash([]);
    for (const { b, pts } of hud ? shellLocal : []) {
      g.fillStyle = b.id === selection ? accent : haze;
      for (const q of pts) {
        const p = project(t, cam, lay.centre.id, q);
        if (p) g.fillRect(p.x - 0.75, p.y - 0.75, 1.5, 1.5);
      }
    }
    // Ships' tracks (TV5) with the HUD, as projected lines; the ships themselves are the buttons over the picture.
    for (const l of hud && tracks ? shipsLocal.lines : []) {
      g.beginPath();
      let started = false;
      for (const q of l.points) {
        const p = project(t, cam, lay.centre.id, q);
        if (!p) continue;
        if (started) g.lineTo(p.x, p.y);
        else (g.moveTo(p.x, p.y), (started = true));
      }
      g.strokeStyle = l.strong ? accent : faint;
      g.lineWidth = 1;
      g.stroke();
    }
    // The course being planned, whatever the HUD shows.
    for (const pts of courseLocal ? [courseLocal] : []) {
      g.beginPath();
      let started = false;
      for (const q of pts) {
        const p = project(t, cam, lay.centre.id, q);
        if (!p) continue;
        if (started) g.lineTo(p.x, p.y);
        else (g.moveTo(p.x, p.y), (started = true));
      }
      g.strokeStyle = accent;
      g.lineWidth = 1.5;
      g.stroke();
    }
    // Range rings (RK12) with the HUD, as projected loops.
    for (const l of hud ? rangeLocal : []) {
      g.beginPath();
      let started = false;
      for (const q of l.points) {
        const p = project(t, cam, lay.centre.id, q as [number, number, number]);
        if (!p) continue;
        if (started) g.lineTo(p.x, p.y);
        else (g.moveTo(p.x, p.y), (started = true));
      }
      g.strokeStyle = l.kind === "even odds" ? faint : accent;
      g.lineWidth = 1;
      g.stroke();
    }
    // Orbits as projected polylines, in the same camera-relative arithmetic.
    for (const b of hud && orbitLines ? orbitsDrawn : []) {
      g.beginPath();
      let started = false;
      for (const q of loopOf(b)) {
        const p = project(t, cam, lay.centre.id, q);
        if (!p) continue;
        if (started) g.lineTo(p.x, p.y);
        else (g.moveTo(p.x, p.y), (started = true));
      }
      g.strokeStyle = b.id === selection ? accent : faint;
      g.lineWidth = b.id === selection ? 2 : 1;
      g.stroke();
    }
    for (const { g: f } of formsDrawn) {
      g.strokeStyle = f.colour;
      g.lineWidth = 1;
      for (const l of formLines(f)) {
        g.beginPath();
        let started = false;
        for (const q of l) {
          const p = project(t, cam, lay.centre.id, [q[0] + cam.eye[0], q[1] + cam.eye[1], q[2] + cam.eye[2]]);
          if (!p) continue;
          if (started) g.lineTo(p.x, p.y);
          else (g.moveTo(p.x, p.y), (started = true));
        }
        g.stroke();
      }
    }
    const k = h / 2 / Math.tan(cam.fovY / 2);
    for (const { b, p } of [...pins].sort((x, y) => (y.p?.depth ?? 0) - (x.p?.depth ?? 0))) {
      if (!p) continue;
      g.beginPath();
      g.arc(p.x, p.y, Math.max(2, (sizeOf(b, b === lay.centre) * k) / p.depth), 0, 2 * Math.PI);
      g.fillStyle = colour(b);
      g.fill();
    }

  }

  // The camera as the one controller and the port see it (renderer stage/control.ts, stage/port.ts): turn, tilt,
  // distance and slide, the held eye and head while looking around, the field and the roll. Dragging turns it (with a
  // mouse the choice becomes Free), Shift-drag or two fingers slide, looking around the picture follows the hand; on
  // touch one finger scrolls the page until Free is chosen, so the chart never traps a scroll.
  const RAD = Math.PI / 180;
  // A right angle of tilt: the orbit goes on over the poles with no stop (control.ts `turnCam`; Alex, 10 Dec 2026).
  const camLimits = () => ({ pitch: Math.PI / 2, near: MIN, far: OUT, fov: [FOV_NARROW * RAD, FOV_WIDE * RAD] as [number, number] });
  function camNow(): OrbitCam {
    return { yaw, pitch, dist, pan: [pan[0], pan[1], pan[2] ?? 0], held: lookingAround ? { eye: [...heldEye!], head: { ...head! } } : null, fov: FOV, roll };
  }
  function camTake(o: OrbitCam) {
    // A fly-in still under way stops: the hand or the port has the camera now.
    if (tweening) ((flying += 1), (framings += 1), (tweening = false));
    if (o.pan[0] !== pan[0] || o.pan[1] !== pan[1] || (o.pan[2] ?? 0) !== (pan[2] ?? 0)) ((following = null), (pan = [o.pan[0], o.pan[1], o.pan[2] ?? 0]));
    yaw = o.yaw;
    pitch = o.pitch;
    dist = o.dist;
    if (o.held) ((heldEye = [...o.held.eye]), (head = { ...o.held.head }));
    else if (heldEye || head) dropHead();
    if (o.fov !== undefined && Math.abs(o.fov - FOV) > 1e-12) fovDeg = o.fov / RAD;
    if (o.roll !== undefined) roll = o.roll;
    handMoved = true;
  }
  /** Where the camera's frame has its middle, in the drawing's units about the centred world: the craft it stands beside, or the world. */
  const frameMiddle = (): Vec3 => visitAt ?? [0, 0, 0];
  const aboutFrame = (at: Vec3 | null): Vec3 | null => {
    const o = frameMiddle();
    return at && [at[0] - o[0], at[1] - o[1], at[2] - o[2]];
  };
  /** The frame a pose is said in: metres about the centred world, its drawn radius the scale, or about the craft the camera stands beside. */
  function camFrame() {
    const r_m = centreBody?.radius_m;
    if (visited) return { about: visited.id, m_per_unit: 1 / perM, fovY: FOV, frame: "still" as const };
    return centreBody && r_m && centreR > 0 ? { about: centreBody.id, m_per_unit: r_m / centreR, fovY: FOV, frame: "still" as const } : null;
  }
  function camOfPose(p: Pose, now: OrbitCam): OrbitCam | string {
    const asked = p;
    // A world whose size this view is not given (a players' screen under fog of war, PV): no metres to stand by, so the
    // camera's angle, slide and field are taken and its distance is kept where it is.
    const f = camFrame() ?? (centreBody?.id === p.about && centreR > 0 && now.dist > 0 && p.eye_m > 0 ? { about: p.about, m_per_unit: p.eye_m / now.dist, fovY: FOV, frame: "still" as const } : null);
    if (!f) return "this view has no world at its centre to stand the camera by";
    // A pose that rides with the ground (from Land, as the wheel comes back up) is told in the world's own axes: turned to
    // where they point now. Looking at the world, its up is this view's own.
    const axes = p.frame === "turning" && centreBody ? ownAxes(centreBody) : null;
    if (axes) {
      const out = (v: Vec3) => fromAxes(v, axes);
      p = { ...p, eye_dir: out(p.eye_dir), up: p.look ? out(p.up) : [0, 0, 1], ...(p.look && "dir" in p.look ? { look: { dir: out(p.look.dir) } } : {}) };
    }
    const c = orbitOfPose(p, f, camLimits(), { slide: true, hold: true, placeOf: (id) => aboutFrame(drawnAt(id)) });
    if (typeof c === "string") return c;
    const took = { ...now, ...c, held: c.held ?? null, roll: c.roll ?? 0, fov: p.fov_deg > 0 && p.fov_deg < 170 ? p.fov_deg * RAD : now.fov };
    posed = { pose: asked, took };
    return took;
  }
  /** Its world first comes to the centre (the frame it is drawn in), then the camera can go where the pose says. */
  async function placeFor(p: Pose): Promise<string | null> {
    if (visited?.id === p.about) return null;
    // A pose about a craft: the camera stands beside it. It may still be on its way from the kernel.
    if (!byId(p.about)) {
      for (let i = 0; i < 300 && !crafts.some((c) => c.id === p.about); i++) await new Promise((r) => setTimeout(r, 16));
      if (crafts.some((c) => c.id === p.about)) {
        await visit(p.about);
        aimedAt = p.about;
        return visited?.id === p.about ? null : `${crafts.find((c) => c.id === p.about)?.name ?? p.about} has no build to draw here`;
      }
    } else if (visiting) endVisit();
    if (centreBody?.id === p.about && centreR > 0) return null;
    if (!byId(p.about)) return `${p.about} is not in this system`;
    if (centreBody?.id !== p.about) ((flying += 1), (framings += 1), (tweening = false), (frame = p.about));
    for (let i = 0; i < 300 && !(centreBody?.id === p.about && centreR > 0); i++) await new Promise((r) => setTimeout(r, 16));
    if (centreBody?.id !== p.about || !(centreR > 0)) return `${p.about} did not come to the centre`;
    aimedAt = p.about;
    following = null;
    return null;
  }
  /** A press that did not move: the body nearest it, else the sky's star or smudge under it. */
  function pressAt(e: PointerEvent) {
    const id = nearestAt(e.clientX, e.clientY);
    // A body of the rest of the system is chosen where it is drawn: the frame stays (10 Dec 2026, on the PC a press on
    // Earth from the Moon framed Earth, and a short drag in Orbit that landed on it jumped there).
    if (id && restDrawn.has(id)) onselect(id);
    else if (id) press(id);
    else if (onsky) {
      const hit = skyAt(e.clientX, e.clientY);
      if (hit) onsky(hit);
    }
  }
  // A click picks the body nearest the pointer, not whichever pin happens to lie on top (at Real scale the inner worlds'
  // pins overlap) and not only a 26 px pin: anywhere on a body's drawn disc, or a little round a point of light.
  /** A name's letters, about how wide, and its line, px. */
  const NAME_CHAR_PX = 8;
  const NAME_LINE_PX = 18;
  const radiusPx = (b: Body3D, depth: number) => (sizeOf(b, b === lay?.centre) * (b.mark?.ring ? 1.9 : 1) * (h / 2 / Math.tan(cam.fovY / 2))) / depth;
  // A press on a world's name is that world's unless it is right on another's dot (3 Dec 2026, a phone in True: a press
  // on Venus's name went to Earth). The buttons keep one order: moving them while the camera turns loses a press.
  /** At Real scale the inner worlds crowd about their sun: a name that would lie on another's waits for room (or a pointer on
   * it), the centre's and the chosen world's first, then the larger world's. */
  const crowded = $derived.by(() => {
    const out = new Set<string>();
    if (!realScale || !labels) return out;
    const kept: [number, number, number][] = [];
    const rank = (b: Body3D): number => (b.id === centreId ? Infinity : b.id === selection ? Number.MAX_VALUE : (b.radius_m ?? 0));
    for (const { b, p } of [...pins].sort((x, y) => rank(y.b) - rank(x.b))) {
      if (!p) continue;
      const left = p.x + Math.max(7, radiusPx(b, p.depth)) + 6;
      const box: [number, number, number] = [left, left + NAME_CHAR_PX * b.name.length + 8, p.y];
      if (kept.some((k) => box[0] < k[1] && box[1] > k[0] && Math.abs(box[2] - k[2]) < NAME_LINE_PX)) out.add(b.id);
      else kept.push(box);
    }
    return out;
  });
  /** The world whose centre is nearest a press, within reach of it. On a name (`onName`) only a press on a world's own
   * dot is taken from the name's world: a name is generous to press, and a neighbour's reach must not steal it. */
  function nearestAt(clientX: number, clientY: number, onName = false): string | null {
    if (!host) return null;
    const r = host.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    let best: { id: string; d: number } | null = null;
    for (const { b, p } of pins) {
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d > (onName ? Math.max(8, radiusPx(b, p.depth) + 2) : Math.max(22, radiusPx(b, p.depth) + 6))) continue;
      if (!best || d < best.d) best = { id: b.id, d };
    }
    // The rest of the system (True): a body drawn as a disc here (not a spot) can be pressed where it is drawn.
    const c = built?.camera;
    if (!best && c)
      for (const [id, q] of restDrawn) {
        if (q.disc_px < REST_SPOT_PX) continue;
        const p = projectPoint(c, Math.max(1, w), Math.max(1, h), q.rel);
        if (!p) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d <= discPx(c, Math.max(1, w), Math.max(1, h), q.radius, p.depth) + (onName ? 2 : 6) && (!best || d < best.d)) best = { id, d };
      }
    return best?.id ?? null;
  }
  // Y5e: the sky's point or smudge under a press, when the sky is drawn: the brightest star within 8 px (the one a
  // person sees there), else a galaxy whose half-light disc, or 10 px round it, holds the press.
  // A direction in the drawing's frame on screen, as the camera sees it now (mirrors `projectRel`); null behind.
  function skyPoint(d: Float32Array, i: number): { x: number; y: number } | null {
    const { f, r, u } = basis(cam.eye, cam.look, cam.roll);
    const k = h / 2 / Math.tan(cam.fovY / 2);
    const v: Vec3 = [d[i * 3]!, d[i * 3 + 1]!, d[i * 3 + 2]!];
    const z = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
    if (!(z > 0)) return null;
    return { x: cx + ((v[0] * r[0] + v[1] * r[1] + v[2] * r[2]) * k) / z, y: cy - ((v[0] * u[0] + v[1] * u[1] + v[2] * u[2]) * k) / z };
  }
  function skyAt(clientX: number, clientY: number): { kind: "star" | "galaxy"; i: number; x: number; y: number } | null {
    if (!host || !sky || !trueLook || trueBand !== "visible" || mag) return null;
    const box = host.getBoundingClientRect();
    const x = clientX - box.left;
    const y = clientY - box.top;
    const k = h / 2 / Math.tan(cam.fovY / 2);
    // The one press rule for the sky (renderer sky-press.ts), the same as Land's: the brightest star in reach.
    const one = new Float32Array(3);
    const star = pressSky(sky.dirs, sky.share, (d) => (one.set(d), skyPoint(one, 0)), x, y);
    if (star) return { kind: "star", ...star };
    let at: { x: number; y: number } | null = null;
    const g = sky.galaxies;
    if (!g) return null;
    let best = -1;
    let near = Infinity;
    for (let i = 0; i < g.radius_rad.length; i++) {
      const p = skyPoint(g.dirs, i);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= Math.max(10, g.radius_rad[i]! * k) && d < near) ((near = d), (best = i), (at = p));
    }
    return best >= 0 && at ? { kind: "galaxy", i: best, x: at.x, y: at.y } : null;
  }
  // The target on the star or galaxy whose card is open, where it is on screen now; none when it is off screen.
  const skyMarkAt = $derived.by(() => {
    if (!skyMark || !sky || !trueLook || trueBand !== "visible" || mag) return null;
    const d = skyMark.kind === "star" ? sky.dirs : sky.galaxies?.dirs;
    if (!d || skyMark.i * 3 >= d.length) return null;
    const p = skyPoint(d, skyMark.i);
    return p && p.x > -20 && p.x < w + 20 && p.y > -20 && p.y < h + 20 ? p : null;
  });
  // The menu on any object (V3 gap 38): a right-click near a body on the canvas asks for that body's menu, as a
  // right-click on its pin does (the pin carries data-address, which the shell watches).
  function context(e: MouseEvent) {
    if (e.shiftKey || (e.target as HTMLElement).closest("[data-address], .cam, .cam-menu, .framer, .stick")) return;
    const id = nearestAt(e.clientX, e.clientY);
    // Empty space: the camera's own menu (FC4, design 4.5 and question 7), on the GM's seats.
    if (!id && cameraTools && host) {
      e.preventDefault();
      const box = host.getBoundingClientRect();
      camMenu = { x: e.clientX - box.left, y: e.clientY - box.top };
      return;
    }
    if (!id) return;
    e.preventDefault();
    host?.dispatchEvent(new CustomEvent("sse:object-menu", { bubbles: true, detail: { address: id, x: e.clientX, y: e.clientY } }));
  }
  // On Edit a press only selects; a double-click frames, and steps the ladder (FC1). Where a press frames, a double
  // press is two presses already.
  function dbl(e: MouseEvent) {
    if (pressFrames) return;
    const id = nearestAt(e.clientX, e.clientY) ?? (e.target as HTMLElement).closest<HTMLElement>("[data-body]")?.dataset.body ?? null;
    if (id) press(id, true);
  }
  // Wheel, arrows, + and −, and Fly's keys are the controller's; Escape (back up a frame) is the view's.
  function key(e: KeyboardEvent) {
    if (e.key === "Escape" && (visiting || centreId !== root)) (leave(), e.preventDefault());
  }
  /**
   * The arrow keys turn the camera even when nothing has the keyboard (the page just opened, or the last press was on
   * the bar and focus left with it): before, they did nothing until the picture had been clicked (found on the real-GPU
   * shoot, 1 Dec). Only with nothing focused, no modifier held, and only the first 3D chart showing, so a text box, a
   * list or a second chart keeps its own arrows.
   */
  function windowKey(e: KeyboardEvent) {
    if (!e.key.startsWith("Arrow") || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as Element | null;
    if (t && t !== document.body && t !== document.documentElement) return;
    if (!host?.getClientRects().length || document.querySelector(".s3d") !== host) return;
    stage?.control?.key(e);
  }
  const sel = $derived(byId(selection));
  const canEnter = $derived(sel && sel.id !== centreId && sel.parent === centreId && hasChildren(bodies, sel.id) ? sel : undefined);
</script>

<svelte:window onkeydown={windowKey} />

<!-- The canvas area takes drag, wheel and arrow keys to turn the camera; the body buttons inside are the controls. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  class="s3d"
  bind:this={host}
  data-aimed={aimedAt || undefined}
  bind:clientWidth={w}
  bind:clientHeight={h}
  role="application"
  aria-roledescription="3D chart"
  aria-label={centreId === root ? `3D chart of ${title}` : `3D chart of ${byId(centreId)?.name} and its moons`}
  tabindex="0"
  ondblclick={dbl}
  onwheelcapture={(e) => (wheelAt = e)}
  oncontextmenu={context}
  data-seen={seen}
  style:touch-action={seen === "free" ? "none" : "pan-y"}
  onkeydown={key}
  data-tier={using}
  data-frame={centreId}
  data-visiting={visited?.id ?? visitedForm?.f.address}
  data-visiting-burn={visited?.burn?.throttle}
  data-visiting-spin={visited?.model?.pose?.spin?.rpm}
  data-visiting-sections={visited?.model?.pose?.sections.map((x) => sayNumber(x.rpm, 3)).join(" ") || undefined}
  data-visiting-turn={visited?.model?.pose?.spin || visited?.model?.pose?.sections.length ? turned_s : undefined}
  data-course={courseLocal?.length || undefined}
  data-selection={selection ?? undefined}
  data-look={isTrue && using === "gpu" ? "true" : "plain"}
  data-wire={wire ?? undefined}
  data-scale={realScale ? "real" : "readable"}
  data-zoom-down={wentDown || undefined}
  data-ground-down={canGoDown() ? "yes" : undefined}
  data-close-ground={closeUp && centreBody && !centreStar && dist < centreR * 1.5 ? "" : undefined}
  data-centre-face={centreBody && surfaces.has(centreBody.id) ? "" : undefined}
  data-ground-under={groundUnderId || undefined}
  data-turned={bodies.filter((b) => b.axes).map((b) => `${b.name}:${Math.round((Math.atan2(b.axes![0][1], b.axes![0][0]) * 180) / Math.PI)}`).join(" ") || undefined}
  data-hud={overlay ? "on" : "off"}
  data-dist={Math.round(dist * 1000) / 1000}
  data-yaw={Math.round(yaw * 1000) / 1000}
  data-pitch={Math.round(pitch * 1000) / 1000}
  data-sky-stars={sky ? sky.share.length / 3 : 0}
  data-rest={rest.length ? [...restDrawn].filter(([, q]) => q.disc_px >= 1).map(([id, q]) => `${byId(id)?.name ?? id}:${Math.round(q.disc_px * 10) / 10}`).join(" ") : undefined}
  data-sight={`${Math.round(cx)},${Math.round(cy)}`}
  data-flying={tweening ? "yes" : undefined}
  class:true-look={isTrue && using === "gpu"}
>
  {#if !levels}
  <canvas bind:this={canvas} class="gpu" class:off={using !== "gpu"} aria-hidden="true" data-quality={quality || undefined}></canvas>
  <canvas bind:this={canvas2d} class="c2d" class:off={using !== "canvas"} aria-hidden="true"></canvas>
  {/if}
  {#if cameraTools && (guideShape || thirds || centreCross) && w > 0 && h > 0}
    {@const g = guideBox}
    <svg class="guides" viewBox="0 0 {w} {h}" width={w} height={h} aria-hidden="true" data-guides={guideShape || "screen"}>
      {#if guideShape}
        <path class="mask" fill-rule="evenodd" d="M0 0H{w}V{h}H0Z M{g.x} {g.y}V{g.y + g.h}H{g.x + g.w}V{g.y}Z" />
        <rect class="edge" x={g.x} y={g.y} width={g.w} height={g.h} />
      {/if}
      {#if thirds}
        {#each [1 / 3, 2 / 3] as t (t)}
          <line x1={g.x + g.w * t} y1={g.y} x2={g.x + g.w * t} y2={g.y + g.h} />
          <line x1={g.x} y1={g.y + g.h * t} x2={g.x + g.w} y2={g.y + g.h * t} />
        {/each}
      {/if}
      {#if centreCross}
        <line x1={cx - 18} y1={cy} x2={cx + 18} y2={cy} />
        <line x1={cx} y1={cy - 18} x2={cx} y2={cy + 18} />
      {/if}
    </svg>
  {/if}
  {#if skyMarkAt}
    <svg class="sky-mark" style="left: {skyMarkAt.x}px; top: {skyMarkAt.y}px" viewBox="-12 -12 24 24" aria-hidden="true" data-sky-mark={skyMark?.kind}>
      <circle r="6" />
      <path d="M0 -11V-8M0 8V11M-11 0H-8M8 0H11" />
    </svg>
  {/if}
  {#each scaleWords as s (s.out)}<span class="scale-word" aria-hidden="true" data-scale-word style="left: {s.x + 4}px; top: {s.y}px">{s.text}</span>{/each}
  {#each pins as { b, p } (b.id)}
    {#if p && p.x > -40 && p.x < w + 40 && p.y > -40 && p.y < h + 40}
      <button
        type="button"
        class="pin"
        class:sel={b.id === selection && overlay}
        class:locate={realScale && overlay}
        style="left: {p.x}px; top: {p.y}px; --r: {Math.max(7, radiusPx(b, p.depth))}px"
        aria-pressed={b.id === selection}
        aria-label="{b.name}{pencil?.(b.id) ? ', not known to the table' : ''}"
        data-body={b.id}
        data-address={b.id}
        data-x={p.x.toFixed(2)}
        data-y={p.y.toFixed(2)}
        onclick={(e) => press(e.detail ? (nearestAt(e.clientX, e.clientY, !!(e.target as Element).closest(".name")) ?? b.id) : b.id)}
        ondblclick={(e) => (e.stopPropagation(), dbl(e))}
        data-known={pencil ? (pencil(b.id) ? "no" : "yes") : undefined}
      ><span class="dot"></span>{#each { length: p ? moonsOf(b.id) : 0 } as _, k (k)}{@const a = ((200 + k * 28) * Math.PI) / 180}<span class="moontick" aria-hidden="true" style="--x: {Math.cos(a) * (radiusPx(b, p!.depth) + 5)}px; --y: {-Math.sin(a) * (radiusPx(b, p!.depth) + 5)}px"></span>{/each}{#if labels}<span class="name" class:hover={!hud} class:crowded={crowded.has(b.id)} class:pencil={pencil?.(b.id)}>{b.name}{#if pencil?.(b.id)}<span class="sr"> (not known to the table)</span>{/if}</span>{/if}</button>
    {/if}
  {/each}
  {#each shipPins as { m, p } (m.id)}
    {@const n = shipNamed.get(m.id)}
    {#if p && p.x > -20 && p.x < w + 20 && p.y > -20 && p.y < h + 20}
      <button type="button" class="ship-pin" class:sel={m.id === selection} class:strong={m.strong} style="left: {p.x}px; top: {p.y}px" aria-pressed={m.id === selection} aria-label="{m.name}, {m.words}" title="{m.name}: {m.words}" data-ship={m.id} onclick={() => (onship?.(m.id), pressFrames && void visit(m.id))}>{#if n && p}<span class="name" style="left: {n.x - p.x + 5}px; top: {n.y - p.y - 6}px">{n.text}</span>{/if}</button>
    {/if}
  {/each}
  {#each dockPins as { key, form, d, p, named, under } (key)}
    <button type="button" class="dock-pin" class:under style="left: {p.x}px; top: {p.y}px" aria-label="{form.label}: {d.name}" title="{form.label}: {d.name}" data-dock-pin={d.id} onclick={() => onselect(form.address)}><i></i>{#if named}<span>{d.name}</span>{/if}</button>
  {/each}
  {#each formPins as { f, p, named, up } (f.address)}
    {#if p.x > -20 && p.x < w + 20 && p.y > -20 && p.y < h + 20}
      <button type="button" class="ship-pin form-pin" class:up class:sel={f.address === selection} style="left: {p.x}px; top: {p.y}px" aria-pressed={f.address === selection} aria-label="{f.label}, {f.name}" title="{f.label}: {f.name}" data-form={f.address} onclick={() => (onselect(f.address), pressFrames && hasHull(f) && void visitForm(f.address))}>{#if labels && named}<span class="name">{f.label}</span>{/if}</button>
    {/if}
  {/each}
  <div class="bar" data-fill-hides>
    {#if visited}<button type="button" onclick={endVisit}>‹ {between ? (byId(root)?.name ?? title) : centreBody?.name}</button><span>Beside <b>{visited.name}</b></span>
    {:else if visitedForm}<button type="button" onclick={endVisit}>‹ {centreBody?.name}</button><span>At <b>{visitedForm.f.label}</b></span>{#if visitedForm.other}<button type="button" data-form-other onclick={() => void visitForm(visitedForm!.f.address, !besideIt)}>{besideIt ? visitedForm.other.back : visitedForm.other.name}</button>{/if}
    {:else if centreId !== root}<button type="button" onclick={leave}>‹ {byId(root)?.name ?? title}</button><span>{hasChildren(bodies, centreId) ? "Moons of" : "Close up of"} <b>{byId(centreId)?.name}</b></span>{/if}
    {#if canEnter}<button type="button" onclick={() => enter(canEnter.id)}>Moons of {canEnter.name} ›</button>{/if}
  </div>
  {#if cameraTools}
    <div class="cam" class:narrow role="group" aria-label="Camera" data-fill-hides data-camera-move={camMove} data-zoom-mm={zoomMm} data-fov={drawn(fovDeg, 3)} data-roll={Math.round((roll * 180) / Math.PI)} data-following={following ?? undefined}>
      {#snippet moves()}
        <button type="button" aria-pressed={!lookingAround} title={MOVE_HELP.orbit} onclick={() => setMove("orbit")} data-camera-orbit>Orbit</button>
        <button type="button" aria-pressed={camMove === "look"} title={MOVE_HELP.look} onclick={() => setMove("look")} data-camera-look>Look around</button>
        <button type="button" aria-pressed={camMove === "fly"} title={MOVE_HELP.fly} onclick={() => setMove("fly")} data-camera-fly>Fly</button>
      {/snippet}
      {#if following}<button type="button" class="follow-chip" title="Stop following" onclick={() => (following = null)} data-following-chip>Following {byId(following)?.name ?? ""} ✕</button>{/if}
      <!-- A phone keeps the picture clear for taps: the moves fold into the Zoom's panel, and the chip sits in the
           bottom row beside + and −. -->
      {#if !narrow}{@render moves()}{/if}
      <!-- What the move in use does and what each hand does in it, one line under the moves (Alex, 10 Dec 2026: the role
           of each was unclear). The full list is on each move's button. -->
      {#if !narrow && !zoomOpen}<p class="cam-hint" data-camera-hint={camMove}>{MOVE_HINT[camMove]}</p>{/if}
      <button type="button" class="zchip" aria-expanded={zoomOpen} aria-controls="s3d-zoom" title="Zoom: the lens's focal length, apart from the distance" onclick={() => (zoomOpen = !zoomOpen)} data-zoom-chip>{zoomMm} mm ▾</button>
      {#if zoomOpen}
        <div class="zpop" id="s3d-zoom" role="group" aria-label="Zoom">
          {#if narrow}<div class="stops moves">{@render moves()}</div><p class="zwhy" data-camera-hint={camMove}>{MOVE_FINGERS[camMove]}</p>{/if}
          <span class="k">Zoom</span>
          <div class="stops">
            {#each ZOOM_STOPS as st (st.mm)}
              <button type="button" aria-pressed={zoomMm === st.mm} title="{st.mm} mm" onclick={() => setZoomMm(st.mm)} data-zoom-stop={st.mm}>{st.name}</button>
            {/each}
          </div>
          <input type="range" min="0" max="1000" value={zoomSlider(zoomMm)} aria-label="Zoom" oninput={(e) => setZoomMm(mmOfSlider(Number((e.currentTarget as HTMLInputElement).value)))} data-zoom-slider />
          <output data-zoom-words>{zoomWords(fovDeg)}</output>
          {#if subjectNumbers}
            <span class="k">Camera numbers</span>
            <dl class="nums" data-camera-numbers>
              <dt><label for="s3d-dist">From the centre of {subjectNumbers.name}</label></dt>
              <dd><input id="s3d-dist" type="text" inputmode="decimal" value={distTyped ?? sayText(subjectNumbers.d_m, "length")} oninput={(e) => (distTyped = (e.currentTarget as HTMLInputElement).value)} onkeydown={(e) => e.key === "Enter" && typeDistance((e.currentTarget as HTMLInputElement).value)} onchange={(e) => typeDistance((e.currentTarget as HTMLInputElement).value)} data-camera-distance /></dd>
              {#if subjectNumbers.n}
                <dt>Field at {subjectNumbers.name}</dt><dd data-camera-field>{sayText(subjectNumbers.n.field_m, "length")}</dd>
                <dt>{subjectNumbers.name} fills</dt><dd data-camera-fills>{sayNumber(subjectNumbers.n.fills * 100, 2)}% of the height</dd>
              {/if}
            </dl>
            {#if distWhy}<p class="zwhy" role="status">{distWhy}</p>{/if}
            {#if !realScale}<p class="zwhy">Readable scale: the distance is to {subjectNumbers.name} itself; other worlds are not drawn to scale.</p>{/if}
          {/if}
          {#if over}
            <span class="k">Stand over {over.name}</span>
            <dl class="nums" data-camera-over>
              <dt><label for="s3d-lat">Latitude</label></dt>
              <dd><input id="s3d-lat" type="text" value={overTyped.lat ?? `${sayNumber(Math.abs(over.lat), 3)}° ${over.lat < 0 ? "S" : "N"}`} oninput={(e) => (overTyped = { ...overTyped, lat: (e.currentTarget as HTMLInputElement).value })} onkeydown={(e) => e.key === "Enter" && standOverTyped()} data-camera-lat /></dd>
              <dt><label for="s3d-lon">Longitude</label></dt>
              <dd><input id="s3d-lon" type="text" value={overTyped.lon ?? `${sayNumber(Math.abs(over.lon), 3)}° ${over.lon < 0 ? "W" : "E"}`} oninput={(e) => (overTyped = { ...overTyped, lon: (e.currentTarget as HTMLInputElement).value })} onkeydown={(e) => e.key === "Enter" && standOverTyped()} data-camera-lon /></dd>
              <dt><label for="s3d-height">Height</label></dt>
              <dd><input id="s3d-height" type="text" inputmode="decimal" value={overTyped.h ?? sayText(Math.max(0, over.h_m), "length")} oninput={(e) => (overTyped = { ...overTyped, h: (e.currentTarget as HTMLInputElement).value })} onkeydown={(e) => e.key === "Enter" && standOverTyped()} data-camera-height /></dd>
            </dl>
            <button type="button" onclick={standOverTyped} title="The camera stands here, looking level along the way it looked, the horizon level; then Look around or Fly from there" data-camera-stand>Stand here</button>
            {#if overWhy}<p class="zwhy" role="status">{overWhy}</p>{/if}
          {/if}
          <span class="k">Guides</span>
          <div class="stops">
            <select aria-label="Picture shape" value={String(guideShape)} onchange={(e) => (guideShape = Number((e.currentTarget as HTMLSelectElement).value))} data-guide-shape>
              {#each GUIDE_SHAPES as g (g.v)}<option value={String(g.v)}>{g.name}</option>{/each}
            </select>
            <button type="button" aria-pressed={thirds} onclick={() => (thirds = !thirds)} data-guide-thirds>Thirds</button>
            <button type="button" aria-pressed={centreCross} onclick={() => (centreCross = !centreCross)} data-guide-centre>Centre</button>
          </div>
          <span class="k">Roll</span>
          <div class="stops">
            <input type="range" min="-180" max="180" step="1" value={Math.round((roll * 180) / Math.PI)} aria-label="Roll, degrees clockwise" oninput={(e) => ((roll = (Number((e.currentTarget as HTMLInputElement).value) * Math.PI) / 180), (handMoved = true))} data-camera-roll />
            <button type="button" onclick={level} data-camera-level>Level the horizon</button>
          </div>
          <output data-roll-words>{rollWords(roll)}</output>
          <button type="button" aria-pressed={holdSize} disabled={lookingAround} title={lookingAround ? "Hold its size moves the camera, which stays put while looking around" : "Moves the camera as the zoom changes so the subject stays the same size"} onclick={() => (holdSize = !holdSize)} data-zoom-hold>Hold its size</button>
        </div>
      {/if}
    </div>
  {/if}
  {#if camMenu}
    <div class="cam-menu" role="menu" aria-label="Camera" style="left: {Math.max(4, Math.min(camMenu.x, w - 230))}px; top: {Math.max(4, Math.min(camMenu.y, h - 230))}px" data-camera-menu>
      <p class="cm-head">Camera</p>
      <button type="button" role="menuitem" onclick={() => camPick("look-here")} data-camera-action="look-here">Look here</button>
      <button type="button" role="menuitem" onclick={() => camPick("move")} data-camera-action="move">{lookingAround ? "Orbit again" : "Look around from here"}</button>
      <button type="button" role="menuitem" disabled={fly} onclick={() => camPick("fly")} data-camera-action="fly">Fly from here</button>
      <hr />
      <button type="button" role="menuitem" disabled={framable.length < 2} onclick={() => camPick("frame-these")} data-camera-action="frame-these">Frame these…</button>
      {#if following}
        <button type="button" role="menuitem" onclick={() => camPick("follow")} data-camera-action="follow">Stop following {byId(following)?.name ?? ""}</button>
      {:else if selection && selection !== centreId && drawnAt(selection)}
        <button type="button" role="menuitem" onclick={() => camPick("follow")} data-camera-action="follow">Follow {byId(selection)?.name ?? ""}</button>
      {/if}
      <button type="button" role="menuitem" disabled={Math.abs(roll) < 1e-6 && !(centreR > 0 && Math.hypot(...eyeAt) < centreR * 6)} onclick={() => camPick("level")} data-camera-action="level">Level the horizon</button>
      <hr />
      <button type="button" role="menuitem" onclick={() => camPick("postcard")} data-camera-action="postcard">Take a postcard</button>
      <button type="button" role="menuitem" disabled={lookingAround} onclick={() => camPick("hold")} data-camera-action="hold">{holdSize ? "Stop holding its size" : "Hold its size, change the zoom"}</button>
      <hr />
      <button type="button" role="menuitem" onclick={() => camPick("reset")} data-camera-action="reset">Reset the camera</button>
    </div>
  {/if}
  {#if framer}
    <div class="framer" role="dialog" aria-label="Frame these" style="left: {Math.max(4, Math.min(framer.x, w - 240))}px; top: {Math.max(4, Math.min(framer.y, h - 300))}px" data-frame-these>
      <p class="cm-head">Frame these</p>
      <div class="picks">
        {#each framable as fb (fb.id)}
          <label><input type="checkbox" checked={framer.ids.includes(fb.id)} onchange={(e) => framer && (framer.ids = (e.currentTarget as HTMLInputElement).checked ? [...framer.ids, fb.id] : framer.ids.filter((x) => x !== fb.id))} data-frame-pick={fb.id} /> {fb.name}</label>
        {/each}
      </div>
      <div class="stops">
        <button type="button" disabled={framer.ids.length < 2} onclick={() => framer && frameSet(framer.ids)} data-frame-these-go>Frame them</button>
        <button type="button" onclick={() => (framer = null)}>Cancel</button>
      </div>
    </div>
  {/if}
  {#if flyHud}
    <!-- Fly's HUD: the level line and pitch ladder against the vertical (the world's near it), and arrows toward the
         nearest worlds out of sight. -->
    <svg class="hud" width={w} height={h} aria-hidden="true" data-fly-hud data-hud-pitch={Math.round(flyHud.hz.pitch * DEG)} data-hud-bank={Math.round(flyHud.hz.bank * DEG)} data-hud-marks={flyHud.marks.map((m) => m.id).join(" ")}>
      <g transform="translate({cx + flyHud.hz.x} {cy + flyHud.hz.y}) rotate({flyHud.hz.bank * DEG})">
        <line class="hz" x1={-Math.min(w, h) * 0.32} x2={-Math.min(w, h) * 0.06} y1="0" y2="0" />
        <line class="hz" x1={Math.min(w, h) * 0.06} x2={Math.min(w, h) * 0.32} y1="0" y2="0" />
      </g>
      <g transform="translate({cx} {cy}) rotate({flyHud.hz.bank * DEG})">
        {#each flyHud.ladderLines as l (l.deg)}
          <line class="ladder" class:below={l.deg < 0} x1="-36" x2="36" y1={l.off} y2={l.off} />
          <text class="hud-t" x="42" y={l.off + 4}>{l.deg > 0 ? "+" : ""}{l.deg}°</text>
        {/each}
      </g>
      <path class="wings" d="M {cx - 26} {cy} h 14 l 6 6 l 6 -6 l 6 6 l 6 -6 h 14" />
      <text class="hud-t" x={cx} y={h - 140} text-anchor="middle">{flyHud.near ? "Pitch" : "Above the plane"} {Math.round(flyHud.hz.pitch * DEG)}° · Bank {Math.round(flyHud.hz.bank * DEG)}°{flyHud.height_m !== null ? ` · Height ${sayText(flyHud.height_m, "length")}` : ""}{flyHud.speed !== null ? ` · ${sayText(flyHud.speed, "length")}/s` : ""}</text>
      {#each flyHud.marks as m (m.id)}
        <g transform="translate({m.x} {m.y})" data-hud-mark={m.id}>
          <path class="arrow" transform="rotate({m.angle * DEG})" d="M 12 0 L -4 -7 L -1 0 L -4 7 Z" />
          <text class="hud-t" x={m.x > w / 2 ? -16 : 16} y={m.y > h / 2 ? -10 : 18} text-anchor={m.x > w / 2 ? "end" : "start"}>{m.name}</text>
        </g>
      {/each}
    </svg>
  {/if}
  {#if cameraTools && camMove === "fly"}
    <div
      class="stick"
      class:narrow
      role="slider"
      tabindex="-1"
      aria-label="Fly: drag up to go forward, down back, sideways to slide"
      aria-valuenow={stick ? Math.round(-stick[1] * 100) : 0}
      bind:this={stickBox}
      onpointerdown={(e) => ((e.currentTarget as HTMLElement).setPointerCapture(e.pointerId), stickAt(e))}
      onpointermove={(e) => stick && stickAt(e)}
      onpointerup={stopFly}
      onpointercancel={stopFly}
      data-fly-stick={stick ? "on" : "off"}
    ><span class="knob" style="transform: translate({(stick?.[0] ?? 0) * 30}px, {(stick?.[1] ?? 0) * 30}px)"></span></div>
  {/if}
  <div class="zoom" role="group" aria-label="Zoom" data-fill-hides>
    <button type="button" aria-label="Zoom in" disabled={atFloor} onclick={() => zoomBy(1 / 1.25)}>+</button>
    <button type="button" aria-label="Zoom out" onclick={() => zoomBy(1.25)}>−</button>
  </div>
  {#if keyed && isTrue && using === "gpu" && hud && !narrow}<div class="heat"><HeatKey /></div>{/if}
  <PictureNotes id="s3d-notes" busy={progress}>
    {#if lay?.unplaced.length}<span>Position not known: {lay.unplaced.map((b) => b.name).join(", ")}.</span>{/if}
    <span>{realScale ? "Real scale: distances and sizes in proportion (a world smaller than a pixel shows as a point)" : "Distances on a log scale, sizes not to scale"}{distanceNote}.{restNote} Drawn with {using === "gpu" ? reason : using === "canvas" ? `Canvas 2D (${reason})` : "…"}.</span>
    {#if isTrue && (using === "canvas" || trueNote)}<span data-true-note>{using === "canvas" ? "True needs a GPU: this device draws the chart's look." : trueNote}</span>{/if}
    {#if isTrue && using === "gpu" && ringNote && trueBand === "visible" && !mag}<span data-true-rings={ringed.length} data-true-belts={beltHazes.length}>{ringNote}</span>{/if}
    {#if using === "gpu" && eruptionNotes}<span data-true-eruptions>{eruptionNotes}</span>{/if}
    {#if isTrue && using === "gpu" && shed && centreId === root && trueBand === "visible" && !mag}<span data-true-shell={shed.age_s}>{shellNote(shed, perNit)}</span>{/if}
    {#if isTrue && using === "gpu" && auroraNote}<span data-true-aurorae={shown.filter((b) => aurorae.has(b.id)).length}>{auroraNote}</span>{/if}
    {#if isTrue && using === "gpu" && smallNote && trueBand === "visible" && !mag}<span data-true-small={smallShown.length}>{smallNote}</span>{/if}
    {#if isTrue && using === "gpu" && cometSaid}<span data-true-comets={cometLooks.length}>{cometSaid}</span>{/if}
    {#if isTrue && bandNote && using === "gpu"}<span data-true-band={trueBand}>{bandNote}</span>{/if}
    {#if mag}<span data-true-band="mag" data-mag-worlds={magShapes.size}>{magNote}</span>{/if}
    {#if motionNote}<span data-clock-rate={clock?.rate ?? 0} data-clock-fast={fastNames.length}>{motionNote}</span>{/if}
    {#if isTrue && star?.reading && using === "gpu"}<span data-star-reading data-star-teff={Math.round(star.teff)}>{(starNow?.words ?? []).join(" ")}</span>{:else if isTrue && star && using === "gpu"}<span data-star-live={flaringNow ? "flaring" : "quiet"} data-star-teff={Math.round(star.teff)} data-star-turn={turnAt(star, starT).toFixed(1)} data-star-ejections={starNow?.ejections.length ?? 0} data-star-calm={calm ? "yes" : "no"}>The star turns on its own spin, its spots go round with it and its cells live their own lives, on the campaign's clock{flaringNow ? "; it is flaring now" : ""}. {(starNow?.words ?? []).join(" ")}</span>{/if}
  </PictureNotes>
</div>

<style>
  .s3d {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 240px;
    overflow: hidden;
    touch-action: none;
    background: var(--sse-ground);
    outline: none;
    cursor: grab;
  }
  .cam-hint {
    position: absolute;
    right: 0;
    bottom: calc(100% + 4px);
    white-space: nowrap;
    margin: 0;
    padding: 2px 8px;
    font-size: 0.72rem;
    background: var(--sse-ground-raised);
    color: var(--sse-ink-muted);
    border: var(--sse-line) solid var(--sse-ink);
    text-align: right;
    pointer-events: none;
  }
  .hud {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: visible;
  }
  .hud .hz,
  .hud .ladder,
  .hud .wings {
    stroke: var(--sse-accent);
    stroke-width: 1.5;
    fill: none;
    opacity: 0.8;
  }
  .hud .ladder {
    stroke-width: 1;
    opacity: 0.5;
  }
  .hud .ladder.below {
    stroke-dasharray: 5 4;
  }
  .hud .arrow {
    fill: var(--sse-accent);
    opacity: 0.85;
  }
  .hud .hud-t {
    fill: var(--sse-ground-raised);
    font-family: var(--sse-font-body);
    font-size: 11px;
    paint-order: stroke;
    stroke: var(--sse-ink);
    stroke-width: 2.5px;
  }
  .s3d:focus-visible {
    box-shadow: inset 0 0 0 2px var(--sse-focus);
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .off {
    visibility: hidden;
  }
  .ship-pin {
    position: absolute;
    transform: translate(-50%, -50%);
    width: 14px;
    height: 14px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
  }
  .ship-pin.sel {
    box-shadow: 0 0 0 1.5px var(--sse-accent);
  }
  /* Craft crowd together (a pack's historic craft round the Earth): the chosen one, and the one a guided walk points
     at, sit above the rest so a press lands on it, not on a neighbour drawn later. */
  .ship-pin.sel,
  .ship-pin:global([data-walk-target]) {
    z-index: 1;
  }
  .ship-pin .name {
    position: absolute;
    white-space: nowrap;
    font-size: 11px;
    font-family: var(--sse-font-body);
    color: var(--sse-ink);
    pointer-events: none;
  }
  .form-pin.up .name {
    top: -12px;
  }
  .dock-pin {
    position: absolute;
    transform: translate(-7px, -50%);
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 4px;
    border: 0;
    background: transparent;
    font: 11px var(--sse-font-body);
    color: var(--sse-ink-muted);
    white-space: nowrap;
    cursor: pointer;
  }
  .dock-pin.under span {
    position: absolute;
    left: 7px;
    top: 14px;
    transform: translateX(-50%);
  }
  .dock-pin i {
    width: 6px;
    height: 6px;
    border: 1.5px solid var(--sse-accent);
    border-radius: 50%;
    background: var(--sse-ground);
  }
  .pin {
    position: absolute;
    transform: translate(-50%, -50%);
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px;
    border: 0;
    background: transparent;
    color: var(--sse-ink);
    font-family: var(--sse-font-display);
    font-style: italic;
    font-size: 14px;
    cursor: pointer;
  }
  /* Pencil (track SV): a name the table does not know, quiet and dotted, the same as on the flat chart. */
  .pin .name.pencil {
    color: var(--sse-ink-muted);
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
  }
  .pin .dot {
    width: 14px;
    height: 14px;
    border-radius: 50%;
  }
  /* The flat chart's own: a tick for each of a world's moons, and how far out each ring is. */
  .pin .moontick {
    position: absolute;
    left: calc(13px + var(--x));
    top: calc(50% + var(--y));
    width: 3.2px;
    height: 3.2px;
    margin: -1.6px;
    border-radius: 50%;
    background: var(--sse-ink-muted);
  }
  .scale-word {
    position: absolute;
    transform: translateY(-110%);
    color: var(--sse-ink-muted);
    font-family: var(--sse-font-mono);
    font-size: 10px;
    white-space: nowrap;
    pointer-events: none;
  }
  /* Real scale: a faint ring finds a world too small to see (its name on hover in True). */
  .pin.locate .dot {
    box-shadow: 0 0 0 1px var(--sse-ink-faint, var(--sse-ink-muted));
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
  .pin.sel .dot {
    outline: 1.5px dashed var(--sse-accent);
    outline-offset: 3px;
  }
  .pin:focus-visible .dot {
    outline: 2px dashed var(--sse-focus);
    outline-offset: 3px;
  }
  .pin .name {
    position: absolute;
    left: calc(50% + var(--r) + 6px);
    white-space: nowrap;
    text-shadow: 0 0 3px var(--sse-ground), 0 0 3px var(--sse-ground);
  }
  /* HUD off: names only on hover or focus. True: text sits on a chip over black space. */
  .pin .name.hover {
    visibility: hidden;
  }
  .pin .name.crowded {
    visibility: hidden;
  }
  .pin:hover .name.crowded,
  .pin:focus-visible .name.crowded,
  .pin:hover .name.hover,
  .pin:focus-visible .name.hover {
    visibility: visible;
  }
  .true-look .pin .name,
  .true-look .ship-pin .name,
  .true-look .dock-pin span,
  .true-look .bar > span {
    background: var(--sse-ground);
    padding: 0 4px;
    text-shadow: none;
  }
  /* Low in the stage: the view controls run along the top. */
  .bar {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    bottom: 64px;
    /* Over the note: in True the note can run to more lines than the gap below the bar, and it must never cover
       the way back out of a close-up. */
    z-index: 2;
    display: flex;
    gap: 10px;
    align-items: center;
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .bar b {
    color: var(--sse-ink);
    font-family: var(--sse-font-display);
    font-style: italic;
    font-weight: normal;
  }
  .bar button,
  .zoom button {
    min-height: 36px;
    min-width: 40px;
    padding: 0 10px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    cursor: pointer;
  }
  /* Beside "About this picture"; a phone has it in the sensor panel. */
  .heat {
    position: absolute;
    left: 142px;
    bottom: 12px;
    width: 220px;
    max-width: calc(100% - 280px);
    padding: 6px 8px 0;
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    pointer-events: none;
  }
  .zoom {
    position: absolute;
    right: 12px;
    bottom: 12px;
    display: flex;
  }
  /* FC3: the camera's own tools, beside the + and −. Quiet until used; the Zoom opens upward over the picture. */
  .cam {
    position: absolute;
    right: 12px;
    bottom: 56px;
    z-index: 3;
    display: flex;
  }
  .cam > button {
    min-height: 36px;
    padding: 0 10px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink-muted);
    font-family: var(--sse-font-body);
    font-size: 12.5px;
    cursor: pointer;
  }
  .cam > button + button {
    border-left: 0;
  }
  .guides {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
  }
  .guides .mask {
    fill: var(--sse-ground);
    fill-opacity: 0.6;
  }
  .guides .edge {
    fill: none;
    stroke: var(--sse-accent, var(--sse-ink));
    stroke-width: 1.5;
  }
  .guides line {
    stroke: var(--sse-accent, var(--sse-ink));
    stroke-opacity: 0.6;
    stroke-width: 1;
  }
  .zpop .nums {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 10px;
    margin: 0;
  }
  .zpop .nums dt {
    color: var(--sse-ink-muted);
  }
  .zpop .nums dd {
    margin: 0;
  }
  .zpop .nums input {
    width: 100%;
    font: inherit;
  }
  .zpop .zwhy {
    margin: 0;
    font-size: 11.5px;
    color: var(--sse-ink-muted);
  }
  .cam-menu {
    position: absolute;
    z-index: 4;
    display: flex;
    flex-direction: column;
    min-width: 220px;
    padding: 4px 0;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 13px;
  }
  .cam-menu .cm-head {
    margin: 2px 12px 4px;
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .cam-menu button {
    text-align: left;
    padding: 7px 12px;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .cam-menu button:hover,
  .cam-menu button:focus-visible {
    background: var(--sse-ground);
  }
  .cam-menu button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .cam-menu hr {
    width: 100%;
    margin: 4px 0;
    border: 0;
    border-top: var(--sse-line) solid var(--sse-rule, var(--sse-ink-muted));
  }
  .cam.narrow {
    right: 104px;
    bottom: 12px;
  }
  .framer {
    position: absolute;
    z-index: 4;
    width: 230px;
    padding: 6px 12px 10px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 13px;
  }
  .framer .cm-head {
    margin: 2px 0 6px;
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .framer .picks {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 180px;
    overflow: auto;
    margin-bottom: 8px;
  }
  .framer .stops {
    display: flex;
    gap: 6px;
  }
  .framer button {
    font: inherit;
    padding: 4px 10px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground);
    color: inherit;
    cursor: pointer;
  }
  .framer button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .follow-chip {
    margin-left: 6px;
    color: var(--sse-accent) !important;
  }
  /* The stick sits at the picture's lower left, clear of the camera tools and their panel on the right. */
  .stick {
    position: absolute;
    left: 12px;
    bottom: 52px;
    width: 88px;
    height: 88px;
    border-radius: 50%;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    opacity: 0.85;
    touch-action: none;
    display: grid;
    place-items: center;
    z-index: 3;
  }
  .stick.narrow {
    bottom: 56px;
  }
  .stick .knob {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: var(--sse-ink);
    pointer-events: none;
  }
  .cam > button[aria-pressed="true"] {
    color: var(--sse-ink);
    background: var(--sse-ground);
    font-weight: 600;
  }
  .cam .zchip {
    margin-left: 6px;
    border-left: var(--sse-line) solid var(--sse-ink) !important;
    color: var(--sse-ink);
  }
  .zpop {
    position: absolute;
    right: 0;
    bottom: 44px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px;
    min-width: 260px;
    max-height: min(70vh, 560px);
    overflow: auto;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-size: 12.5px;
  }
  .zpop .k {
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .zpop .stops {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .zpop button {
    min-height: 30px;
    padding: 0 8px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    cursor: pointer;
  }
  .zpop button[aria-pressed="true"] {
    font-weight: 600;
    box-shadow: inset 0 -2px 0 var(--sse-accent, var(--sse-ink));
  }
  .zpop button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .zpop input[type="range"] {
    width: 100%;
  }
  .zoom button + button {
    border-left: 0;
  }
</style>
