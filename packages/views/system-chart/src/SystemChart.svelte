<!--
  System chart view: the star at the centre, orbits on a log-radial scale,
  zones and belts as bands, unsurveyed territory hatched, and every body a
  keyboard-reachable control. Marks come from the symbology; the view only
  places them. A planet with moons opens its own frame: the planet at the
  centre and its moons about it (handover/rendering-rules.md), in kilometres.
-->
<script lang="ts" module>
  import { composeFaces, coverOf, sameCover, withFiner, TILE_SAMPLES, type AirShape as AirKept, type FieldReadJson, type LiveStar, type TrueTexture as Kept } from "../../../renderer/src/index.ts";
  import { roughAir } from "../../body/src/true-store.ts";
  // Every world's True look, read once for the page and shared with the body card's globe (body/src/true-store.ts).
  import { trueSurfaces, truePlumes, trueSaid, trueAirs, finerGround, readRoughWorld, readTrueWorld, trueRough, onStirred, onTrue, noteClockRunning, type TrueAir } from "../../body/src/true-store.ts";
  /** read_field's Solar System fixture, read once for the page (Mag, V10e). */
  let solFields: Promise<FieldReadJson[]> | null = null;
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { BLACK_HOLE, LIGHT_ASKED, reachStart, pressFrames, KM_PER_AU, gearing, nearestCatch, resonanceCatches, roundFigures, chosenReading, sayText, sheetUnitFactor, isShell, asPlayers, distanceWords, lightWords, separation, hasLayer, hasTool, childrenOf, commitEdit, factEdit, formsHere, roundTo, sayNumber, frameFor, legendFor, primaryOf, sig, subjectOf, viewOptions, lightConditions, wholeBodyLevels, type BodyLightRead, type ViewBand, hudShows, hudLayerOn, hudOn, placeLabels, textWidth, DEFAULT_VIEW, readShapes, skyStore, SKY_LIFT_SAYS, SKY_STEPS, type KeptSky, type SmallShape, type Box, type Json, type SceneSubject, type SystemScene, type ViewContext, type ViewPort } from "../../../ui-contract/src/index.ts";
  import { SYSTEM_CHART_CONTROLS } from "./controls.ts";
  import RangeRings from "./RangeRings.svelte";
  import SkyCard from "./SkyCard.svelte";
  import FlightHud from "./FlightHud.svelte";
  import ShipsLayer from "./ShipsLayer.svelte";
  import { chartProject, holderAt } from "./range-place.ts";
  import PairPage from "./PairPage.svelte";
  import { pairPage, scenePair } from "./pair-page.ts";
  import { CraftModels } from "./crafts-here.ts";
  import { formReach, type FormHere } from "../../system-3d/src/forms.ts";
  import { readHullTables, type HullTables, type SpaceModel } from "../../../renderer/src/index.ts";
  import { System3D, bandsFromScene, fromSmallSample, fromSystemScene, readRings, readSmallSample, type RingReader, type SmallReader, type SmallSample } from "../../system-3d/src/index.ts";
  import { readCloudDecks, type CloudDecks, type KernelRing, type PairFlowRead, jetLights } from "../../../renderer/src/index.ts";
  import { readShipsFile, exposureScale, type CameraMetered } from "../../../ui-contract/src/index.ts";
  import { sincePresent, clockAt, pictureFrame, pictureNow, constant as sheetConstant, groundPlace, mayScout } from "../../../ui-contract/src/index.ts";
  import { loadSystemAurorae, type AuroraPlan, type AuroraSystemReader, readSeaGlint, readUmbras, type GlintReader, type SeaGlint, type UmbraReader, plumeFacts, carriedStar, keepStar, keptStar, readLiveStar, readStarAges, NO_LIGHT, STAR_SETTLE_MS, starGiven, starKey, readTrueFace, readTrueShape, starsBehind, galaxiesBehind, adaptingWeights, skyDome, starCss, type AirShape, type FaceReader, type PlumeFacts, type ShapeReader, type StarReader, type TrueTexture, type GroundView } from "../../../renderer/src/index.ts";
  import { finerTiles, nearStack, type StackReport, wantFiner, onFinerDropped, keepSystem, noteInput, setGroundHost, mayReadAhead, readingInView, readLevel, finerNotWanted, WARM_LEVEL } from "../../body/src/finer-tiles.ts";
  import { drawnSize, groundWants } from "../../../renderer/src/ground-wants.ts";
  import { quality as qualityNow } from "../../../renderer/src/device.ts";
  import { thenLook, wantThen } from "../../body/src/true-then.ts";
  import { dropFiner } from "../../body/src/finer-tiles.ts";
  import { warmOrder, worldUses } from "../../body/src/warm-worlds.ts";
  import { campaignAt, seasonal, seasonKey, yearOf } from "../../body/src/ground-season.ts";
  import { ChartGround, CompositeStack, HatchDefs, Hatch, Ink, Legend, Mark, Pencilled, PEN_WORDS, penOf, penStyle, Stamp, markExtent, distanceAt, scaleRings, easing, fitScale, motionMs, polar, radius } from "../../../chart-grammar/src/index.ts";

  let {
    ctx,
    scene,
    params,
    onport,
    course = null,
    pressFrames: framesOnPress,
  }: {
    ctx: ViewContext;
    scene: SystemScene;
    params: Record<string, Json>;
    onport?: (p: ViewPort | null) => void;
    /** A course being planned (Voyages' place picker, FL3): the kernel's track in the star's frame, metres; drawn in the
     * star's frame whatever the HUD shows. */
    course?: readonly (readonly [number, number, number])[] | null;
    /** Whether a press on a world frames it (left out: the desk's rule). The place picker passes false: a press picks,
     * and the voyage stays in view (FL3); a double press or "Moons of" steps in. */
    pressFrames?: boolean;
  } = $props();

  const prefix = "sc";
  let w = $state(0);
  let h = $state(0);
  let zoom = $state(1);
  // What lies over the chart, in its own pixels (measured in measureOverlays below).
  let overlays = $state<Box[]>([]);
  $effect(() => {
    zoom = Number(params.zoom);
  });

  const narrow = $derived(w < 700);
  const cx = $derived(w * (narrow ? 0.5 : Number(params.centre_x)));
  // On a phone the key and the zoom sit over the foot of the chart: the system is drawn in the band above them, so no
  // world hides under them (overlays are measured below; until then the whole height).
  const band = $derived.by(() => {
    if (!narrow) return { top: 0, bottom: h };
    const top = Math.max(0, ...overlays.filter((o) => o.y + o.h < h * 0.4).map((o) => o.y + o.h));
    const bottom = Math.min(h, ...overlays.filter((o) => o.y > h * 0.5).map((o) => o.y));
    return bottom - top > 160 ? { top, bottom } : { top: 0, bottom: h };
  });
  const cy = $derived((band.top + band.bottom) / 2);
  const star = $derived(primaryOf(scene));
  // Orbits are local to their parent (handover/rendering-rules.md). The chart shows one frame at a time:
  // the star's (frame null) with its planets, or a planet's with its moons. Choosing a moon anywhere opens
  // its planet's frame; choosing a planet returns to the star's unless that planet is the centre.
  let frame = $state<string | null>(null);
  const framed = $derived(frame ? scene.subjects.find((s) => s.address === frame) : undefined);
  const centre = $derived(framed ?? star);
  const orbiting = $derived(centre ? childrenOf(scene, centre.address) : []);
  const moonsOf = (s: SceneSubject) => childrenOf(scene, s.address).length;
  $effect(() => {
    const sel = ctx.workspace.selection;
    if (frame && !framed) frame = null;
    if (sel && sel !== frame) {
      const f = frameFor(scene, sel);
      if (f !== frame) frame = f;
    }
  });
  // Entering a planet's frame grows the chart out of the planet; leaving shrinks back into the system (U12).
  function frameMotion(into: boolean, from?: [number, number]) {
    const el = svgEl;
    const ms = motionMs(el ?? null);
    if (!el || ms <= 0 || typeof el.animate !== "function") return;
    const [ox, oy] = from ?? [cx, cy];
    el.animate(
      into
        ? [{ transformOrigin: `${ox}px ${oy}px`, transform: "scale(0.4)", opacity: 0 }, { transformOrigin: `${ox}px ${oy}px`, transform: "none", opacity: 1 }]
        : [{ transformOrigin: `${cx}px ${cy}px`, transform: "scale(1.6)", opacity: 0 }, { transformOrigin: `${cx}px ${cy}px`, transform: "none", opacity: 1 }],
      { duration: ms * 1.4, easing: easing(el) },
    );
  }
  function openFrame(s: SceneSubject) {
    frameMotion(true, pos(s));
    frame = s.address;
    zoom = Number(params.zoom);
    ctx.workspace.select(s.address);
  }
  function closeFrame() {
    const back = frame;
    frameMotion(false);
    frame = null;
    zoom = Number(params.zoom);
    if (back) ctx.workspace.select(back);
  }
  // A double world (pair-page.ts): the pair of the page's planet or the chosen world, and its own true-scale page once
  // opened. The page flips (Alex, 19 Dec 2026); choosing a world outside the pair flips back.
  const pairHere = $derived(scenePair(scene, framed?.address ?? ctx.workspace.selection ?? ""));
  let pairOpen = $state<string | null>(null);
  const pairShown = $derived(pairOpen ? scenePair(scene, pairOpen) : null);
  const pairPg = $derived(pairShown && w > 0 && h > 0 ? pairPage(scene, pairShown, w, h, 0.7) : null);
  $effect(() => {
    const sel = ctx.workspace.selection;
    const p = untrack(() => pairShown);
    if (pairOpen && (!p || (sel && sel !== p.primary && sel !== p.secondary))) pairOpen = null;
  });
  const bands = $derived(frame ? [] : scene.subjects.filter((s) => s.band_au));
  // A system read from a V3 save is authored there: its names (even "Earth") and values are the save's, not the physics'.
  const authoredImport = $derived(!scene.fixture && scene.subjects.some((s) => s.stamps.includes("imported")));
  const catalogued = $derived(!scene.fixture && !authoredImport && scene.subjects.length > 0 && scene.subjects.every((s) => s.stamps.includes("catalogued")));
  const scale = $derived(
    fitScale(
      // A sphere round the system (the Oort cloud) is drawn as a haze from where it begins; the fit frames the worlds and
      // belts, so they fill the chart instead of huddling in the middle of a cloud a thousand times wider.
      [...(frame ? [] : (scene.drawn_au ?? [])), ...orbiting.filter((s) => !s.leaving).map((s) => s.orbit!.a_au), ...bands.filter((b) => !isShell(b)).flatMap((b) => b.band_au!)],
      narrow ? 22 : 34,
      Math.max(60, Math.min(w, band.bottom - band.top) * (narrow ? 0.47 : 0.44) * zoom),
    ),
  );
  const r = (au: number) => radius(au, drag ? drag.scale : scale);
  const surveyR = $derived(r(scene.surveyed_to_au));
  // How far out a drag may move an orbit: the survey edge in the star's frame, a little past the outermost moon in a planet's.
  const limitAu = $derived(frame ? scale.outer_au * 2 : scene.surveyed_to_au);
  const km = (au: number) => `${sig(au * KM_PER_AU, 3).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} km`;
  // An orbit's size as the units engine says it (ED1a): AU round a star, thousand km round a planet, in the campaign's
  // chosen reading, at the workspace depth.
  const orbitAbout = $derived({ class: frame ? "moon" : "planet", what: "orbit" });
  const dist = (au: number) =>
    sayText(au * sheetUnitFactor("au"), "length", orbitAbout, { depth: ctx.workspace.depth ?? "science", reading: chosenReading(ctx.workspace.unit_choices, "length", orbitAbout) });
  const unsurveyed = $derived(
    `M0 0H${w}V${h}H0Z M${cx - surveyR} ${cy}a${surveyR} ${surveyR} 0 1 0 ${surveyR * 2} 0a${surveyR} ${surveyR} 0 1 0 ${-surveyR * 2} 0Z`,
  );
  // The grid is the scale (log-radial, so not squares): a solid ring at each power of ten (AU round a star, km round a
  // planet), fainter rings at 2 and 5 times it when there is room, out to the chart's corners.
  const rings = $derived(scaleRings(scale, Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)), frame ? 1 / KM_PER_AU : 1));
  const decades = $derived(rings.filter((g) => g.major));
  const unitWord = $derived(frame ? "km" : "AU");

  const label = (s: SceneSubject) => s.label;
  // The GM's lens (U9) decides which layers are drawn; it never changes the data.
  const L = $derived(ctx.workspace.lens);
  // HUD off (the shared view controls, Alex 23 Nov): the chart shows the bodies and their belts as they are, without
  // the overlay of scale rings, distances, orbit lines, names, the survey hatch or the temperate zone. HUD on, each
  // element's own tick turns its layers off (one HUD, design 19.2.4: names, grid and rings, orbits, unsurveyed).
  const on = (id: Parameters<typeof hasLayer>[1]) => hasLayer(L, id) && hudLayerOn(SYSTEM_CHART_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW, shownView.hud, id);
  // What the lens's audience knows: each body's data view, from the kernel's scene for them.
  const known = $derived(ctx.workspace.lensScene ? new Map(ctx.workspace.lensScene.subjects.map((x) => [x.address, x.view])) : null);
  const through = $derived(asPlayers(L) && known !== null);
  const knows = (s: SceneSubject) => !known || s === star || known.has(s.address);
  const pencilled = (id: string) => { const s = all.find((x) => x.address === id); return !!s && !knows(s); };
  // How the table knows most bodies here: said once in the legend, and under a name only where it differs.
  const usualView = $derived.by(() => {
    if (!known) return null;
    const n = new Map<string, number>();
    for (const v of known.values()) if (v) n.set(v, (n.get(v) ?? 0) + 1);
    let best: string | null = null;
    for (const [v, c] of n) if (best === null || c > n.get(best)!) best = v;
    return best;
  });
  const knownCount = $derived(known ? scene.subjects.filter((x) => (x.orbit || x.band_au) && known.has(x.address)).length : 0);
  const bodyCount = $derived(scene.subjects.filter((x) => x.orbit || x.band_au).length);
  // The key is generated from the symbology for the bodies on this chart.
  const key = $derived.by(() => {
    const host = ctx.symbology;
    if (!host) return null;
    const m = host.marker();
    const doc = host.registry().find((d) => d.id === m.id);
    return { entries: legendFor(m, { present: scene.subjects.map(subjectOf), names: host.names(), order: Array.isArray(doc?.legend) ? doc.legend : [] }), note: m.collapse, name: doc?.name ?? m.id };
  });

  // Dragging a body along its radius moves its orbit; the edit is an intent
  // sent when the drag ends. The scale is frozen during the drag.
  // ED3 part 2: the drag is geared (the further the pointer from the line, the less a move counts; Shift a tenth) and
  // lightly magnetic (round figures, resonances with the neighbours; named as it catches; Alt runs free).
  let drag = $state<{ address: string; a_au: number; moved: boolean; scale: typeof scale; lastD: number; rpx: number; caught: string | null } | null>(null);
  let problem = $state<string | null>(null);
  const editable = (s: SceneSubject) => ctx.workspace.mode === "edit" && hasTool(L, "drag") && !!s.orbit && !!s.facts.find((f) => f.field === "a_au" && f.editable);
  // The world stays put while dragging; a ghost and its orbit line follow the pointer (editing design section 4).
  const aOf = (s: SceneSubject) => s.orbit!.a_au;
  const rr = (au: number) => radius(au, drag ? drag.scale : scale);
  // Range rings (RK12): whatever the host feeds (a pack's weapons), placed round each holder shown on this chart.
  const rangeProject = $derived(chartProject(cx, cy, rr));
  const rangeSets = $derived(
    (ctx.rangeRings?.() ?? []).flatMap((g) => {
      const s = all.find((b) => b.address === g.holder);
      return s && g.rings.length ? [{ ...g, centre_m: s === centre ? ([0, 0] as [number, number]) : holderAt(s.orbit) }] : [];
    }),
  );
  const pos = (s: SceneSubject): [number, number] => polar(cx, cy, rr(aOf(s)), s.orbit!.phase_deg);
  // Ships (TV5), as the shell reads them for this system at the date shown; placed by the same log-radial scale as the
  // worlds: the distance from the star on the chart's scale, at the angle round it the kernel gives.
  const shipsHere = $derived(frame ? null : (ctx.ships?.() ?? null));
  const shipProject = (p: [number, number, number]): [number, number] | null => {
    const au = Math.hypot(p[0], p[1]) / KM_PER_AU / 1000;
    if (!Number.isFinite(au)) return null;
    return polar(cx, cy, rr(au), (Math.atan2(p[1], p[0]) * 180) / Math.PI);
  };
  // The course being planned, on the same log-radial scale as the ships' tracks (FL3).
  const coursePath = $derived.by(() => {
    if (frame || !course || course.length < 2) return "";
    let d = "";
    for (const r of course) {
      const p = shipProject(r as [number, number, number]);
      if (p) d += `${d ? "L" : "M"}${Math.round(p[0] * 10) / 10} ${Math.round(p[1] * 10) / 10}`;
    }
    return d.includes("L") ? d : "";
  });
  let svgEl: SVGSVGElement | undefined = $state();

  // Rounded to three figures in the frame's own unit (AU for planets, km for moons), held in AU.
  function round(a: number): number {
    return frame ? Number(sig(a * KM_PER_AU, 3)) / KM_PER_AU : Number(sig(a, 3));
  }

  function startDrag(e: PointerEvent, s: SceneSubject) {
    if (!editable(s) || e.button !== 0) return;
    svgEl!.setPointerCapture(e.pointerId);
    const box = svgEl!.getBoundingClientRect();
    drag = { address: s.address, a_au: s.orbit!.a_au, moved: false, scale, lastD: Math.hypot(e.clientX - box.left - cx, e.clientY - box.top - cy), rpx: radius(s.orbit!.a_au, scale), caught: null };
  }

  function moveDrag(e: PointerEvent) {
    if (!drag) return;
    const box = svgEl!.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left - cx, e.clientY - box.top - cy];
    const d = Math.hypot(x, y);
    const s = scene.subjects.find((q) => q.address === drag!.address);
    if (!s?.orbit) return;
    // Off the line: the pointer's distance from the radius through the world.
    const [ux, uy] = polar(0, 0, 1, s.orbit.phase_deg);
    const off = Math.abs(x * uy - y * ux);
    const lo = radius(drag.scale.inner_au, drag.scale);
    const hi = radius(limitAu, drag.scale);
    const rpx = Math.min(hi, Math.max(lo, drag.rpx + (d - drag.lastD) * gearing(off, e.shiftKey)));
    const raw = Math.min(limitAu, Math.max(drag.scale.inner_au, distanceAt(rpx, drag.scale)));
    const neighbours = scene.subjects.filter((q) => q.address !== s.address && q.orbit && q.parent === s.parent).map((q) => ({ label: q.label, a: q.orbit!.a_au }));
    const c = e.altKey ? null : nearestCatch(rpx, [...roundFigures(raw, frame ? KM_PER_AU : 1, frame ? "km" : "AU"), ...resonanceCatches(raw, neighbours)], (v) => radius(v, drag!.scale));
    const a = c ? c.at : round(raw);
    drag = { ...drag, rpx, lastD: d, caught: c?.says ?? null, ...(a !== drag.a_au ? { a_au: a, moved: true } : {}) };
  }

  // ED4, Add with the ghost first (editing design section 5): while the shell is adding round the body at this chart's
  // centre, a ghost and its orbit follow the pointer with the distance; a press drops it there (Add here opens with that
  // orbit), Esc puts it away. Catches as the drag's: round figures, resonances with the worlds already there.
  const adding = $derived.by(() => {
    const a = ctx.workspace.adding;
    return a && a.a_au === null && centre && a.host === centre.address ? a : null;
  });
  let ghostAt = $state<{ a_au: number; x: number; y: number; caught: string | null; world?: string } | null>(null);
  // Add by hand (parity P5a): a construct's ghost also catches a world it rests on (within a finger's width of its
  // mark), so the station goes above that world rather than round the star.
  const WORLD_CATCH_PX = 16;
  function worldUnder(x: number, y: number): SceneSubject | null {
    let best: SceneSubject | null = null;
    let bd = WORLD_CATCH_PX;
    for (const q of orbiting) {
      if (!q.orbit || q.kind === "belt") continue;
      const [qx, qy] = pos(q);
      const d = Math.hypot(qx - x, qy - y);
      if (d < bd) [best, bd] = [q, d];
    }
    return best;
  }
  function moveGhost(e: PointerEvent) {
    if (!adding) return void (ghostAt = null);
    const box = svgEl!.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const w = adding.what === "construct" ? worldUnder(x, y) : null;
    if (w) {
      const [wx, wy] = pos(w);
      return void (ghostAt = { a_au: w.orbit!.a_au, x: wx, y: wy, caught: `above ${w.label}`, world: w.address });
    }
    const d = Math.hypot(x - cx, y - cy);
    const raw = Math.min(limitAu, Math.max(scale.inner_au, distanceAt(d, scale)));
    const neighbours = orbiting.filter((q) => q.orbit).map((q) => ({ label: q.label, a: q.orbit!.a_au }));
    const c = e.altKey ? null : nearestCatch(d, [...roundFigures(raw, frame ? KM_PER_AU : 1, frame ? "km" : "AU"), ...resonanceCatches(raw, neighbours)], (v) => radius(v, scale));
    ghostAt = { a_au: c ? c.at : round(raw), x, y, caught: c?.says ?? null };
  }
  // ED4 part 2a: while the ghost rests on an orbit round a star, one formation run round a star like this one says
  // what forms there (the first of the runs Add here offers, so the two agree). Each orbit is asked once.
  let formsAt = $state<{ key: string; words: string } | null>(null);
  const formsSaid = new Map<string, string>();
  const formsKey = (a_au: number) => `${scene.system} ${centre?.address} ${roundTo(a_au, 3)}`;
  $effect(() => {
    const g = ghostAt;
    const c = centre;
    const system = scene.system;
    const m = c?.facts.find((f) => f.field === "mass_sun")?.value;
    if (!adding || adding.what === "construct" || !g || !c || c.kind !== "star" || !system || typeof m !== "number") return;
    const key = formsKey(g.a_au);
    const said = formsSaid.get(key);
    if (said !== undefined) return void (formsAt = { key, words: said });
    const t = setTimeout(async () => {
      const r = await formsHere(ctx.session, { system, star_mass_sun: m, a_au: g.a_au, tries: 1 });
      if (!r.ok) return;
      const f = r.found[0];
      const words = f ? `forms a world of ${sayNumber(f.mass_earth, 2)} Earth masses here` : "no world forms here in one run";
      formsSaid.set(key, words);
      formsAt = { key, words };
    }, 400);
    return () => clearTimeout(t);
  });
  function dropGhost(e: PointerEvent) {
    if (!adding) return;
    e.stopPropagation();
    e.preventDefault();
    if (!ghostAt) moveGhost(e);
    if (ghostAt) ctx.workspace.adding = { ...adding, a_au: ghostAt.a_au, angle_deg: (Math.atan2(cy - ghostAt.y, ghostAt.x - cx) * 180) / Math.PI, ...(ghostAt.world ? { world: ghostAt.world } : {}) };
    ghostAt = null;
  }
  $effect(() => {
    if (!adding) return void (ghostAt = null);
    const cancel = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      ctx.workspace.adding = null;
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  });

  // Esc while dragging puts the orbit back and writes nothing (editing design section 4).
  $effect(() => {
    if (!drag) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      drag = null;
    };
    window.addEventListener("keydown", cancel, true);
    return () => window.removeEventListener("keydown", cancel, true);
  });

  async function endDrag() {
    const d = drag;
    if (!d) return;
    const s = scene.subjects.find((x) => x.address === d.address)!;
    if (!d.moved || d.a_au === s.orbit!.a_au) {
      drag = null;
      ctx.workspace.select(d.address);
      return;
    }
    await moveOrbit(s, d.a_au);
    drag = null;
  }

  async function moveOrbit(s: SceneSubject, a: number) {
    const f = s.facts.find((x) => x.field === "a_au")!;
    const e = factEdit(f, a);
    const r = await commitEdit(ctx.session, ctx.workspace, {
      address: s.address,
      field: e.field,
      value: e.value,
      display: dist(a),
      before: { value: e.before, display: f.display },
    });
    problem = r.status === "applied" ? null : r.status === "pending" ? "Sent to the GM to approve." : r.status === "refused" ? r.reason : r.message;
    ctx.workspace.select(s.address);
  }
  const showLabel = (s: SceneSubject) =>
    on("labels") && (params.labels === "all" || (params.labels === "selected" && ctx.workspace.selection === s.address));

  const focusables: SVGGElement[] = $state([]);
  function onkey(e: KeyboardEvent, i: number, s: SceneSubject) {
    if ((e.key === "PageUp" || e.key === "PageDown") && editable(s)) {
      e.preventDefault();
      void moveOrbit(s, round(s.orbit!.a_au * (e.key === "PageUp" ? 1.05 : 1 / 1.05)));
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (measuring) measurePick(s);
      else ctx.workspace.select(s.address);
    } else if (e.key === "Escape" && frame) {
      e.preventDefault();
      closeFrame();
    } else if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      const n = focusables.length;
      const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % n : (i - 1 + n) % n;
      focusables[next]?.focus();
    }
  }
  const all = $derived(centre ? [centre, ...orbiting] : orbiting);
  // Where each mark is drawn, for the press targets: a body's target reaches at most halfway to its nearest
  // neighbour, so two bodies drawn close together (Earth and Mars in line, now that the real Solar System is where
  // it really is) can each still be pressed.
  const drawnAt = $derived(all.map((s) => (s === centre ? [cx, cy] : pos(s)) as [number, number]));
  function hitRadius(i: number, size: number): number {
    const [x, y] = drawnAt[i]!;
    let near = Infinity;
    drawnAt.forEach(([u, v], j) => j !== i && (near = Math.min(near, Math.hypot(u - x, v - y))));
    return Math.max(size + 4, Math.min(Math.max(22, size + 12), near / 2));
  }
  const selected = $derived(scene.subjects.find((s) => s.address === ctx.workspace.selection));
  // Where each name sits (chart-labels.ts): round its mark, clear of the other names and marks, the belt names and the
  // scale figures, inside the chart. A body that is not named takes no place.
  const bandLabels = $derived(
    (on("zones") && on("labels") ? bands : []).map((b) => {
      const [lx, ly] = polar(cx, cy, isShell(b) ? r(b.band_au![0]) + 14 : r(b.band_au![1]) + 10, b.kind === "zone" ? -62 : isShell(b) ? 132 : 58);
      const text = `${label(b)}${isShell(b) ? " · sphere" : ""}`;
      const bw = Math.ceil(text.length * 11 * 0.78);
      return { b, lx, ly, text, box: { x: lx, y: ly - 11, w: bw, h: 13 } as Box };
    }),
  );
  // What lies over the chart (the view controls, tools, card, key and zoom: anything marked data-chart-overlay), in the
  // chart's own pixels, measured after each layout change: no name or scale figure is put underneath.
  // A press in progress holds the chart still: overlays measured meanwhile (the "Moons of" button a choice brings, on a
  // phone) would move the system under the finger between the tap and the click the browser makes from it, and that
  // click then landed on another world's name (the walk on one core, 2 Dec 2026: a tap on Earth chose Uranus). The
  // measure waits until the press has ended in its click (or been let go without one), then runs.
  let pressing = false;
  let measureHeld = false;
  $effect(() => {
    let lift: ReturnType<typeof setTimeout> | undefined;
    const end = () => {
      clearTimeout(lift);
      if (!pressing) return;
      pressing = false;
      if (measureHeld) (measureHeld = false), measureOverlays(), measureCover();
    };
    const down = () => (clearTimeout(lift), (pressing = true));
    // A press that never becomes a click (a drag, a press let go elsewhere) ends a moment after it is let go.
    const up = () => (clearTimeout(lift), (lift = setTimeout(end, 350)));
    const clicked = () => setTimeout(end, 0);
    const opts = { capture: true, passive: true };
    addEventListener("pointerdown", down, opts);
    addEventListener("pointerup", up, opts);
    addEventListener("pointercancel", end, opts);
    addEventListener("click", clicked, opts);
    return () => {
      clearTimeout(lift);
      removeEventListener("pointerdown", down, opts);
      removeEventListener("pointerup", up, opts);
      removeEventListener("pointercancel", end, opts);
      removeEventListener("click", clicked, opts);
    };
  });
  function measureOverlays() {
    const svg = svgEl;
    if (!svg) return;
    if (pressing) return void (measureHeld = true);
    const sb = svg.getBoundingClientRect();
    const root = svg.closest(".stage") ?? svg.parentElement ?? document;
    overlays = [...root.querySelectorAll("[data-chart-overlay]")]
      .map((e) => e.getBoundingClientRect())
      .filter((b) => b.width > 0 && b.height > 0 && b.right > sb.left && b.left < sb.right && b.bottom > sb.top && b.top < sb.bottom)
      .map((b) => ({ x: b.left - sb.left, y: b.top - sb.top, w: b.width, h: b.height }));
  }
  $effect(() => {
    void [w, h, ctx.workspace.selection, frame, ctx.workspace.view, ctx.workspace.desk];
    const raf = requestAnimationFrame(measureOverlays);
    // Cards and dialogs open with a short motion; measure again once they have settled.
    const t = setTimeout(measureOverlays, 450);
    return () => (cancelAnimationFrame(raf), clearTimeout(t));
  });
  // The side card over the 3D picture (PRESS2, 7 Dec 2026): insets from the chart's sides, handed to System3D, whose
  // camera puts the line of sight through the middle of the rest. At a laptop's size the card sat over Uranus and
  // Neptune and a press there reached the card. Measured like the overlays, and not while a press is in progress.
  let chartEl: HTMLDivElement | undefined = $state();
  let cover = $state<{ left: number; top: number; right: number; bottom: number } | null>(null);
  function measureCover() {
    if (pressing) return void (measureHeld = true);
    const el = chartEl;
    const stage = el?.closest(".stage");
    const card = stage?.querySelector(".area-card [data-chart-overlay]");
    const pic = el?.getBoundingClientRect();
    let next = pic && card ? coverOf(pic, card.getBoundingClientRect()) : null;
    // The camera bar floats over the picture's foot (CB1): the worlds are framed above it, as beside the card.
    const bar = stage?.querySelector(".camera-at [data-camera-bar]")?.getBoundingClientRect();
    if (pic && bar && bar.height > 0 && bar.top < pic.bottom && bar.bottom > pic.top && bar.left < pic.right && bar.right > pic.left) {
      const foot = Math.round(pic.bottom - bar.top + 12);
      next = { left: next?.left ?? 0, top: next?.top ?? 0, right: next?.right ?? 0, bottom: Math.max(next?.bottom ?? 0, foot) };
    }
    if (!sameCover(next, cover)) cover = next;
  }
  // The bar grows and shrinks (More, Less): measure again when it does.
  $effect(() => {
    if (dims !== "3d" || !chartEl) return;
    const bar = chartEl.closest(".stage")?.querySelector(".camera-at");
    if (!bar) return;
    const ro = new ResizeObserver(() => measureCover());
    ro.observe(bar);
    return () => ro.disconnect();
  });
  $effect(() => {
    void [w, h, ctx.workspace.selection, ctx.workspace.view, ctx.workspace.desk, dims];
    if (dims !== "3d") return void (cover = null);
    const raf = requestAnimationFrame(measureCover);
    const t = setTimeout(measureCover, 450);
    return () => (cancelAnimationFrame(raf), clearTimeout(t));
  });
  const under = (b: Box) => overlays.some((o) => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h);
  const distLabels = $derived(
    (on("distances") ? decades : [])
      .filter((g) => cy - r(g.au) > 12)
      .map((g) => ({ g, y: cy - r(g.au) - 4, text: frame ? km(g.au) : `${sayNumber(g.units, 0, { upTo: 3 })} AU` }))
      .filter((d) => !under({ x: cx + 2, y: d.y - 10, w: d.text.length * 6.6 + 4, h: 12 })),
  );
  const named = $derived(all.filter((s) => showLabel(s) && (s.orbit || s === centre) && !(s === centre && !frame)));
  const places = $derived.by(() => {
    if (!w || !h) return new Map();
    const sel = ctx.workspace.selection;
    const bodies = all.map((s) => {
      const atCentre = s === centre;
      const [x, y] = atCentre ? [cx, cy] : pos(s);
      const m0 = ctx.mark(s);
      const m = atCentre && frame ? { ...m0, size: m0.size * 2.2 } : m0;
      const px = s.address === sel ? 18 : 16;
      return { s, b: { id: s.address, x, y, r: Math.max(markExtent(m), m.size) + 3, w: textWidth(label(s), px), h: px, first: s.address === sel } };
    });
    const label_ = new Set(named.map((s) => s.address));
    // Bodies that are not named still keep their marks clear.
    const clear: Box[] = [
      ...overlays.map((o) => ({ ...o, w: o.w, h: o.h })),
      ...bandLabels.map((l) => l.box),
      ...distLabels.map((d) => ({ x: cx + 2, y: d.y - 10, w: d.text.length * 6.6 + 4, h: 12 })),
      ...bodies.filter((x) => !label_.has(x.s.address)).map((x) => ({ x: x.b.x - x.b.r, y: x.b.y - x.b.r, w: x.b.r * 2, h: x.b.r * 2 })),
    ];
    const placed = placeLabels(bodies.filter((x) => label_.has(x.s.address)).map((x) => x.b), clear, { x: 4, y: 4, w: w - 8, h: h - 8 });
    return new Map(placed.map((p) => [p.id, p]));
  });

  const canOpen = $derived(!frame && selected && selected !== star && moonsOf(selected) > 0 ? selected : undefined);
  // V6: the same frame in 3D (view only; edits stay on the 2D chart).
  // The standard view controls (rule 12) choose it: Chart is this flat log chart, 3D turns. A view without a shell's
  // choice (a screen document elsewhere) stays on Chart.
  const viewed = $derived(viewOptions(SYSTEM_CHART_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW));
  const shownView = $derived(viewed.shown);
  // The HUD's elements (TV6): ships' tracks and the followed ship's flight figures, each its own tick.
  const hudTick = (id: string) => hudOn(SYSTEM_CHART_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW, shownView.hud, id);
  const tracksOn = $derived(hudTick("tracks"));
  const namesOn = $derived(hudTick("names"));
  const orbitsOn = $derived(hudTick("orbits"));
  // The followed ship's flight figures (TV6), when the HUD's Flight is ticked and the shell has read them for it.
  const flightFigs = $derived.by(() => {
    const f = ctx.ships?.()?.figures;
    return f && f.construct === ctx.workspace.selection && hudTick("flight") ? f : null;
  });
  const flightName = $derived(flightFigs ? (ctx.ships?.()?.now.ships.find((x) => x.construct === flightFigs.construct)?.name ?? "") : "");
  // Pencil (track SV): a body the table does not know is drawn in pencil on the GM's chart, on the Edit and Play desks
  // whatever the lens, and wherever a lens carries the "What the table knows" layer; never through a player lens.
  const pencilOn = $derived(!!known && !through && hudShows(shownView.hud, "known") && (hasLayer(L, "known") || ctx.workspace.desk === "build" || ctx.workspace.desk === "run"));
  const dims = $derived(shownView.style === "3d" || shownView.style === "true" || shownView.style === "wireframe" ? "3d" : "2d");
  // True (V10a): each world's surface is read from its level-0 tiles (the Body globe's own, about 3 s a world in the
  // kernel), one at a time, the selected world first, and kept for this page. Only on the GM's seat, which reads tiles.
  const looksTrue = $derived(shownView.style === "true");
  // UR8: the campaign's craft in orbit and what each is built as, for True to draw beside its world.
  const craftModels = new CraftModels();
  // MG1: the system's megastructures as the kernel works them out, read again when anything is changed and when the
  // date shown passes one that starts or stops one of them.
  let forms = $state.raw<readonly FormHere[]>([]);
  const turnsOn = $derived.by(() => {
    const t = ctx.workspace.time?.view_s;
    return t === undefined ? "" : forms.flatMap((f) => [f.kept.runs?.from_s, f.kept.runs?.to_s]).map((s) => (s !== undefined && t >= BigInt(s) ? 1 : 0)).join("");
  });
  $effect(() => {
    void ctx.workspace.revision;
    void turnsOn;
    const system = scene.system;
    let on = true;
    if (ctx.session.seat.authority === "gm") void ctx.session.builtForms(system, null, untrack(() => ctx.workspace.time?.view_s)).then((r) => on && r.ok && (forms = r.forms));
    return () => (on = false);
  });
  // What their hulls are dressed from, read once there is one.
  let hullTables = $state.raw<HullTables | null>(null);
  const anyForms = $derived(forms.length > 0);
  $effect(() => {
    if (anyForms && looksTrue && !untrack(() => hullTables)) void readShipsFile().then((o) => (hullTables = readHullTables(o ?? undefined).tables));
  });
  /** Those right round what the chart is centred on, as circles on the 2D chart: each at how far out it stands, au. */
  const formRings = $derived(forms.filter((f) => f.host === centre?.address).flatMap((f) => {
    const far = formReach(f);
    return far === null ? [] : [{ f, au: far / 1000 / KM_PER_AU }];
  }));
  let craftsBuilt = $state.raw<ReadonlyMap<string, SpaceModel | null>>(new Map());
  const craftsPlaced = $derived(looksTrue && ctx.session.seat.authority === "gm" ? CraftModels.placed(shipsHere?.now ?? null) : []);
  // Their places move with the clock; what they are built as is read again only when others are there, the campaign
  // changes, or one of them has finished changing its state.
  const craftIds = $derived(craftsPlaced.map((c) => c.id).join(" "));
  const crafts = $derived(craftsPlaced.map((c) => ({ ...c, model: craftsBuilt.get(c.id) ?? null })));
  const craftsAt_s = $derived(shipsHere && ctx.workspace.time ? shipsHere.now.at_s - sincePresent(ctx.workspace.time.epoch_s) : undefined);
  let craftsDue_s = $state(Infinity);
  const craftsChanged = $derived((shipsHere?.now.at_s ?? -Infinity) >= craftsDue_s);
  $effect(() => {
    void [ctx.workspace.revision, craftsChanged];
    const ids = craftIds;
    const now_s = untrack(() => shipsHere?.now.at_s ?? 0);
    let on = true;
    if (ids) void craftModels.of(ctx.session, scene.system, ids.split(" "), now_s).then((all) => on && ((craftsBuilt = all), (craftsDue_s = craftModels.due_s)));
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
  let skyOpened = 0;
  let skyNow = $state(0);
  // The sky waits behind the worlds in view: on the GM's seat nothing is asked of the kernel for it until their faces
  // are read (the speed assessment, 2 Dec: a first visit's sky reads take about 33 s on the one kernel thread), then it
  // fills in brightest first. A place already kept shows at once whatever is reading.
  const skyWaits = $derived.by(() => ctx.session.seat.authority === "gm" && (!reading || reading.inView));
  $effect(() => {
    const sys = scene.system;
    const waits = skyWaits;
    if (!looksTrue || ctx.workspace.held) return;
    return untrack(() => {
      if (keptSky?.observer !== sys) ((keptSky = null), (skyOpened = pictureNow()));
      // A fast rough sky first (Alex, 7 Dec: a black sky for up to a minute read as "no stars"): the brightest step,
      // to SKY_STEPS[0], is asked at once; it is cheap (about 1.4 s of kernel in headless Chromium, in parts, against
      // the 6.5 step's ten), so the first world's picture is barely held up. The fainter steps and the dome still wait.
      if (waits) {
        keptSky = skyStore.peek(ctx.session, sys) ?? keptSky;
        return skyStore.read(ctx.session, sys, (s) => void (scene.system === sys && (keptSky = s)), { upTo: SKY_STEPS[0] });
      }
      return skyStore.read(ctx.session, sys, (s) => void (scene.system === sys && (keptSky = s)), { dome: true });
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
  const skyBase = $derived(keptSky ? { key: `${keptSky.key}|${keptSky.points.n}`, ...starsBehind(keptSky), ...(keptSky.galaxies ? { galaxies: galaxiesBehind(keptSky) } : {}) } : null);
  // Y5e: a star or galaxy pressed in the sky, for its card; let go when the system changes.
  let skyHit = $state<{ kind: "star" | "galaxy"; i: number; x: number; y: number } | null>(null);
  $effect(() => void (scene.system, (skyHit = null)));
  // Y5d: the band and the galaxies behind the stars, baked once per kept sky (sky-dome.ts).
  const skyDomeNow = $derived(keptSky ? skyDome(keptSky) : null);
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
  // Each world's plume facts from the same read (its surface record), for plumes above the limb.
  let plumes = $state<Map<string, PlumeFacts>>(new Map());
  let airs = $state<Map<string, TrueAir>>(new Map());
  /** First faces: `inView` while a world drawn on screen (or the chosen one) is still to read; `ahead` the worlds left for quiet. */
  let reading = $state<{ done: number; of: number; none: number; why: string; inView: boolean; ahead: number } | null>(null);
  // At a look ahead's date the chosen world wears that date's face (body/src/true-then.ts), over today's.
  let thenSeen = $state(0);
  $effect(() => {
    const [at, sel] = [scene, ctx.workspace.selection];
    if (!looksTrue || !sel || ctx.session.seat.authority !== "gm") return;
    untrack(() => wantThen(ctx, at, sel));
    return onTrue(`${at.system}|${sel}`, () => thenSeen++);
  });
  const chosenThen = $derived((void thenSeen, looksTrue && ctx.workspace.selection ? thenLook(scene, ctx.workspace.selection) : null));
  const surfacesShown = $derived(chosenThen ? new Map(surfaces).set(ctx.workspace.selection!, chosenThen.surface) : surfaces);
  const airsShown = $derived(chosenThen?.air ? new Map(airs).set(ctx.workspace.selection!, chosenThen.air) : airs);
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
    if (!looksTrue || ctx.session.seat.authority !== "gm" || ctx.workspace.held) return void (reading = null);
    const worlds = scene.subjects.filter((s) => s.orbit && s.kind !== "star" && s.kind !== "belt");
    // The chosen world first, then the most chosen, then planets nearest the star (views/body warm-worlds.ts): the
    // same order the background pictures use, so worlds off screen come in most used first.
    const ordered = warmOrder(scene.subjects, sys, sel, worldUses());
    const order = [...ordered.filter((s) => worlds.includes(s)), ...worlds.filter((s) => !ordered.includes(s))];
    keepSystem(sys);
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
        trueSurfaces.delete(key), trueAirs.delete(key), truePlumes.delete(key), trueSaid.delete(key);
        trueSeasons.delete(key), trueSeasonal.delete(key);
        dropFiner(key);
      }
      // JB7: a giant's face is the kernel's stirred picture for one date, rolled by its jets while the clock runs
      // (System3D). It is read again once the clock is a couple of days from it (only the folds while the clock runs),
      // and once the clock stops away from its date or after a quick read (mixed face, folds, then the traced still).
      const c0 = untrack(() => ctx.workspace.clock);
      const tm0 = untrack(() => ctx.workspace.time);
      // The kernel's date now, as the faces carry theirs.
      const T0 = c0 && tm0 ? Number(tm0.epoch_s) + clockAt(c0, pictureNow()) : undefined;
      if (T0 !== undefined)
        for (const w of worlds) {
          const key = `${sys}|${w.address}`;
          const a = trueAirs.get(key);
          if (a?.faceAt_s === undefined || !trueSurfaces.has(key)) continue;
          const off = Math.abs(T0 - a.faceAt_s);
          const running = c0!.rate !== 0;
          if (running ? off < GIANT_REKEY_S : off < GIANT_REST_S && !a.quick) continue;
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
          await readTrueWorld(ctx, sys, addr, label(s), {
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
              if (g === trueGen && (!shown || shown === trueRough.get(key))) surfaces = new Map(untrack(() => surfaces)).set(addr, gr);
            },
            stirred: (was, still) => {
              if (untrack(() => surfaces.get(addr)) === was) surfaces = new Map(untrack(() => surfaces)).set(addr, still);
            },
          }).finally(release);
          trueSeasons.set(key, seasonOf(s.address));
        }
        const kp = truePlumes.get(key);
        if (kp && g === trueGen) plumes = new Map(plumes).set(s.address, kp);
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
      for (const [key, a] of trueAirs) if (key.startsWith(`${sys}|`) && a.faceAt_s !== undefined && Math.abs(T - a.faceAt_s) >= GIANT_REKEY_S) return void giantTick++;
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
  /** JB7: how far the clock runs from a giant's face before a fresh one is read while it plays, and once it stops. */
  const GIANT_REKEY_S = 2 * sheetConstant("day");
  const GIANT_REST_S = sheetConstant("day") / 4;
  $effect(() => {
    const sys = scene.system;
    const sel = ctx.workspace.selection;
    if (!looksTrue || ctx.session.seat.authority !== "gm" || ctx.workspace.held || !sel) return;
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
      // Until the clock first runs, the face read at the open is the kernel's picture: no second read of the same
      // date (the worker is shared, and an edit made meanwhile should not wait behind a cloud picture).
      if (c.rate === 0 && !keys.size) return;
      const T = clockAt(c, pictureNow());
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
  function laidFiner(sys: string, address: string, fine: Parameters<typeof withFiner>[1]) {
    const key = `${sys}|${address}`;
    const now = trueSurfaces.get(key);
    if (!now || typeof now === "string") return;
    const t = withFiner(now, fine);
    if (t !== now) {
      trueSurfaces.set(key, t);
      surfaces = new Map(surfaces).set(address, t);
    }
    const a = finerGround(key, fine);
    if (a) airs = new Map(airs).set(address, a);
  }
  /** Worlds whose finer ground is being read now, for the note ("Focussing"). */
  let focussing = $state<string[]>([]);
  $effect(() => {
    const sys = scene.system;
    if (!looksTrue || ctx.session.seat.authority !== "gm" || ctx.workspace.held) return;
    const addresses = new Set(scene.subjects.filter((s) => s.orbit && s.kind !== "star" && s.kind !== "belt").map((s) => s.address));
    const hasFaces = (address: string) => {
      const t = trueSurfaces.get(`${sys}|${address}`);
      return !!t && typeof t !== "string" && !!(t.faces || trueAirs.get(`${sys}|${address}`)?.ground?.faces);
    };
    const tick = () => {
      setGroundHost({ data_saver: !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData }, qualityNow());
      const busy: string[] = [];
      const seen = new Set<string>();
      for (const w of groundWants()) {
        if (!addresses.has(w.id) || !hasFaces(w.id)) continue;
        seen.add(w.id);
        if (readLevel(w.level, w.disc_px) > w.have) busy.push(w.id);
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
      const on = looksTrue && ctx.session.seat.authority === "gm" && below;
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
        stacker = { body, key, r: nearStack(ctx.session, sys, body, radius_m, faces.tiles[0]?.samples ?? TILE_SAMPLES, { stains: faces.stains, got: (rep) => layStack(key, body, rep) }) };
      }
      // The point's motion from the last view (views come at most five times a second); none after a pause.
      const now = performance.now();
      const was = lastBelow && lastBelow.body === below.body && now - lastBelow.t < 1000 ? lastBelow : null;
      const dt = was ? Math.max(0.05, (now - was.t) / 1000) : 0;
      const velocity = was ? below.toward.map((x, i) => (x - was.toward[i]!) / dt) : null;
      const v_m_s = velocity ? Math.hypot(...velocity) * radius_m : 0;
      lastBelow = { toward: below.toward, t: now, body: below.body };
      stacker.r.aim({ toward: below.toward, m_per_px: below.m_per_px, velocity, v_m_s });
      // Come to rest: the same view, standing still, so the cap lifts and the stack finishes to the floor.
      if (stillTimer) clearTimeout(stillTimer);
      const r = stacker.r;
      stillTimer = setTimeout(() => r.aim({ toward: below.toward, m_per_px: below.m_per_px }), 500);
    });
  });
  $effect(() => () => (stacker?.r.stop(), stillTimer && clearTimeout(stillTimer)));
  // DN5 (Alex, 7 Dec 2026): Zoom in at System True's lowest point goes on down to the world's ground (Land), at the
  // point under the camera, at the same height, looking the same way, through the one way in (`groundPlace`). A scouting
  // tool for the GM ("player view should not allow it by default - they need to land"): who may is `mayScout`. Only a
  // world the stack reads (its ground worn from tiles), so a giant or a world with no surface stops at the floor as before.
  const groundDown = $derived(looksTrue && mayScout(ctx.session.seat) && !!ctx.goPlace && !!groundView && groundView.body === ctx.workspace.selection && stackBody === groundView.body);
  function goDown(at: { body: string; lat_deg: number; lon_deg: number; height_m: number; heading_deg: number; pitch_deg: number }) {
    // Wheeling up past the top of the hover in Land comes back here, the camera as it was (a bookmark's way back).
    const camera = ctx.workspace.camera ? (JSON.parse(JSON.stringify(ctx.workspace.camera)) as NonNullable<typeof ctx.workspace.camera>) : undefined;
    const back = { place: { scale: "system" as const, system: scene.system, ...(ctx.workspace.screen ? { screen: ctx.workspace.screen } : {}) }, ...(camera ? { camera } : {}) };
    ctx.goPlace?.(groundPlace(scene.system, at.body, at.lat_deg, at.lon_deg, { height_m: at.height_m, heading_deg: at.heading_deg, pitch_deg: at.pitch_deg, back }));
  }
  // The living star (V10c): read once a star from the kernel (its facts and activity), on the GM's seat. In a look
  // ahead it is the star at the date shown (`starGiven`), read again at each age the slider rests on.
  let liveStar = $state.raw<LiveStar | null>(null); // raw: a deep proxy made every read of its prominences cost on each picture
  let liveStarWhy = $state("");
  const mainStarKey = $derived(star ? starKey(scene.system, star.address, starGiven(scene, star.address)) : "");
  $effect(() => {
    const key = mainStarKey;
    void agesRead;
    if (!looksTrue || !key || ctx.session.seat.authority !== "gm") return;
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
    if (!looksTrue || !ages || ctx.session.seat.authority !== "gm") return;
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
    return Number.isFinite(t) && t > 0 ? starCss(t) : "";
  });
  // Reading surfaces is live work, so it is status beside "About this picture" while it runs, not a note (7 Dec 2026).
  const surfaceProgress = $derived(ctx.session.seat.authority === "gm" && reading && (reading.inView || !chosenRead) ? `Reading surfaces: ${reading.done} of ${reading.of} worlds…` : "");
  const surfaceNote = $derived(
    ctx.session.seat.authority !== "gm"
      ? "Worlds are drawn plain: their surfaces are read on the GM's seat."
      : !reading || reading.inView || !chosenRead || reading.done < reading.of
        ? ""
        : reading.none
          ? `${reading.none} of ${reading.of} worlds are drawn plain, with no surface to show (the kernel: ${reading.why}).`
          : "",
  );
  // Auto's lifted sky (Alex, 22 Dec 2026: the starfield always there) says its lift, so the picture never claims to be
  // what an eye sees; at the eye's exposure the faint stars speak for themselves.
  const skyNote = $derived(!shownView.sky && looksTrue ? "Sky off: the background stars and galaxy glow are not drawn." : skyBehind && shownView.skyLight === "lifted" ? SKY_LIFT_SAYS : "");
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
        const list = kept ?? (await readSmallSample(ctx.session as unknown as SmallReader, sys, belts, () => scene.system === sys && looksTrue));
        smallsAsking = "";
        // Cut short (another system, or True left): nothing kept, it is asked again next time.
        if (scene.system !== sys || !looksTrue) return;
        smallsKept.set(sys, list);
        smalls = { key: sys, list };
      })(),
    );
  });
  // Aurorae in True: each world's plan read once per system (renderer true-aurora.ts: one field read, then the air of
  // each world that has an aurora; a few requests, so not held back for the surfaces), GM seat only, so system True
  // draws the shells the Body globe and Land draw.
  let aurorae = $state.raw<{ key: string; map: Map<string, { plan: AuroraPlan; radius_m: number }> } | null>(null);
  let auroraeAsking = "";
  $effect(() => {
    const sys = scene.system;
    if (!looksTrue || ctx.session.seat.authority !== "gm" || aurorae?.key === sys || auroraeAsking === sys) return;
    const worlds = untrack(() => bodies3d).filter((b) => b.parent !== null && !b.small).map((b) => ({ address: b.id, label: b.name, radius_m: b.radius_m ?? 0 }));
    auroraeAsking = sys;
    untrack(() =>
      void (async () => {
        const map = await loadSystemAurorae(ctx.session as unknown as AuroraSystemReader, sys, worlds, () => scene.system === sys && looksTrue);
        auroraeAsking = "";
        if (scene.system !== sys || !looksTrue) return;
        aurorae = { key: sys, map };
      })(),
    );
  });
  // RW16a: every scene body below the round size is drawn as its own lump in True, never a sphere: the kernel's
  // `small_shape` from its address, read once per system on every seat. It is a quick sum per body, so it does not
  // wait for the worlds' surfaces (a surface read that stalled left every lump a ball, P10).
  let lumps = $state<{ key: string; map: Map<string, SmallShape> } | null>(null);
  let lumpsAsking = "";
  $effect(() => {
    const sys = scene.system;
    if (!looksTrue || lumps?.key === sys || lumpsAsking === sys) return;
    lumpsAsking = sys;
    const subjects = scene.subjects;
    untrack(() =>
      void (async () => {
        const map = await readShapes(ctx.session, sys, subjects, () => scene.system === sys && looksTrue);
        lumpsAsking = "";
        if (scene.system !== sys || !looksTrue) return;
        lumps = { key: sys, map };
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
        const list = ringsKept.get(key) ?? (await readRings(ctx.session as unknown as RingReader, plain, () => ringKey === key && looksTrue));
        ringsAsking = "";
        if (ringKey !== key || !looksTrue) return;
        ringsKept.set(key, list);
        kernelRings = { key, list };
      })(),
    );
  });
  const bodies3d = $derived.by(() => {
    if (dims !== "3d") return [];
    const shaped = looksTrue && lumps?.key === scene.system ? lumps.map : null;
    const kr = looksTrue && kernelRings?.key === ringKey ? kernelRings.list : null;
    const out = fromSystemScene(scene, ctx.mark).map((b) => {
      const f = shaped?.get(b.id);
      const r = kr?.get(b.id);
      return f || r ? { ...b, ...(f ? { figure: f } : {}), ...(r ? { ring_kernel: r } : {}) } : b;
    });
    const star = out.find((b) => b.parent === null)?.id;
    return looksTrue && star && smalls?.key === scene.system ? [...out, ...smalls.list.map((s) => fromSmallSample(s, star))] : out;
  });
  // GP5: every other star read the same way as the main one (its activity, spots, flares and halo), its spin held to a
  // close partner's orbit by tides in the kernel. Kept per system and star like the main star's.
  let companionStars = $state.raw<Map<string, LiveStar>>(new Map());
  const companionsAsked = new Set<string>();
  $effect(() => {
    const sys = scene.system;
    if (!looksTrue || ctx.session.seat.authority !== "gm") return;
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
    if (!looksTrue || ctx.session.seat.authority !== "gm" || !bodies3d.length) return;
    const sys = scene.system;
    const top = bodies3d.find((b) => b.parent === null);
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
      let b = bodies3d.find((x) => x.id === id);
      while (b && b.parent !== null && b.parent !== top.id) b = bodies3d.find((x) => x.id === b!.parent);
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
  const bands3d = $derived(dims === "3d" && on("zones") ? bandsFromScene(scene) : []);
  // Measure (V14): pick two bodies; the chart draws the line and says how far apart they are now.
  let measuring = $state(false);
  let picks = $state<string[]>([]);
  function measurePick(s: SceneSubject) {
    picks = picks.length >= 2 || picks.includes(s.address) ? [s.address] : [...picks, s.address];
  }
  function toggleMeasure() {
    measuring = !measuring;
    picks = [];
  }
  const sep = $derived(picks.length === 2 ? separation(scene, picks[0]!, picks[1]!) : null);
  const at = (address: string): [number, number] | null => {
    const s = all.find((x) => x.address === address);
    if (!s) return null;
    return s === centre ? [cx, cy] : pos(s);
  };
  const zoomBy = (f: number) => (zoom = Math.min(6, Math.max(0.5, zoom * f)));
  // Hover peek (dynamic minimalism): with a mouse, resting on a body shows its
  // name and kind beside it; the card is one click away. Not on touch, and not
  // for the body already selected, which the card already describes.
  let peek = $state<{ address: string; x: number; y: number; r: number } | null>(null);
  const peeked = $derived(peek && peek.address !== ctx.workspace.selection && !drag && !measuring ? all.find((s) => s.address === peek!.address) : undefined);
</script>

<div class="chart" bind:this={chartEl} bind:clientWidth={w} bind:clientHeight={h} data-stack-live={stackLive ?? undefined} data-stack-laid={stackLaid ?? undefined} data-stack-body={stackBody ?? undefined} data-stack-floor={stackFloor ?? undefined} data-stack-capped={stackCapped ?? undefined} data-true-read={reading ? `${reading.done}/${reading.of}` : undefined} data-true-in-view={reading?.inView ? "reading" : undefined} data-true-sky={looksTrue ? (skyWhole ? "whole" : "filling") : undefined} data-true-chosen={reading ? (chosenRead ? "read" : "reading") : undefined}>
  {#if skyHit && keptSky && dims === "3d" && looksTrue}
    <SkyCard sky={keptSky} hit={skyHit} session={ctx.session} onclose={() => (skyHit = null)} ongrown={(system, title, note, hash) => (ctx.adopted?.([{ system, title }], note, hash), (skyHit = null), ctx.showSystem?.(system))} />
  {/if}
  {#if flightFigs}<FlightHud figures={flightFigs} doing={ctx.ships?.()?.now.ships.find((s) => s.construct === flightFigs?.construct && s.held)?.words} name={flightName} why={hudTick("why")} />{/if}
  {#if dims === "3d"}
    {#snippet in3d(band: string, base: boolean)}
      <System3D labels={!shownView.hud || namesOn} orbitLines={orbitsOn} wire={shownView.style === "wireframe" ? shownView.wire : null} bodies={bodies3d} bands={bands3d} heldOrbits={heldOrbits} shed={scene.shed ?? null} selection={ctx.workspace.selection} onselect={(id) => ctx.workspace.select(id)} title={scene.title} seen={shownView.seen} onturned={() => ctx.workspace.turned?.()} heatColours={!viewed.composite} trueLook={looksTrue} surfaces={surfacesShown} airs={airsShown} {umbras} {plumes} pairs={pairFlows.flows} aurorae={aurorae?.key === scene.system ? aurorae.map : undefined} {starColour} {trueNote} progress={surfaceProgress} star={liveStar} starStands={scene.star_then?.stands_s ?? 0} {companionStars} {band} glow={wholeGlow.get(band)} {fields} realScale={shownView.scale === "real"} hud={base && shownView.hud} reframe={shownView.framed} pencil={base && pencilOn ? pencilled : undefined} range={ctx.rangeRings?.() ?? []} sky={shownView.sky ? (skyBehind ?? undefined) : undefined} onsky={(hit) => (skyHit = hit)} skyMark={skyHit && keptSky && looksTrue ? skyHit : null} long={shownView.exposure === "long"} skyLight={shownView.skyLight} exposure={looksTrue ? exposureScale(shownView.camera, metered3d?.auto_s, metered3d?.eye_scale) : 1} onmetered={(m) => ((metered3d = m), (ctx.workspace.metered = m))} onground={(g) => (groundView = g)} {groundDown} ondown={goDown} onport={onport3d} busy={() => !!reading?.inView} clock={ctx.workspace.clock ?? null} epoch_s={ctx.workspace.time ? Number(ctx.workspace.time.epoch_s) : undefined} since_s={ctx.workspace.time ? sincePresent(ctx.workspace.time.epoch_s) : 0} ships={ctx.ships?.() ?? null} tracks={tracksOn} {course} {crafts} {craftsAt_s} {forms} {hullTables} onship={(c) => ctx.workspace.select(c)} pressFrames={framesOnPress ?? pressFrames(ctx.workspace.desk)} frameAsk={ctx.workspace.frameAsk ?? null} onframeask={() => (ctx.workspace.frameAsk = null)} zoomAsk={ctx.workspace.zoomAsk ?? null} onzoomask={() => (ctx.workspace.zoomAsk = null)} onzoom={(z) => (ctx.workspace.zoom = z)} onframing={(f) => (ctx.workspace.framing = f)} cameraTools={!asPlayers(L)} covered={cover} />
    {/snippet}
    {#if viewed.composite}
      <!-- Composite (XO17): the system drawn once per band and laid into one picture. -->
      <CompositeStack layers={viewed.layers} dark={looksTrue ? true : undefined}>{#snippet children(band, base)}{@render in3d(band, base)}{/snippet}</CompositeStack>
    {:else}
      {@render in3d(shownView.band, true)}
    {/if}
  {:else}
  <ChartGround>
    {#if pairPg}
      <PairPage page={pairPg} {w} {h} selection={ctx.workspace.selection} onselect={(a) => ctx.workspace.select(a)} onback={() => (pairOpen = null)} />
    {:else if w > 0 && h > 0}
      <svg
        bind:this={svgEl}
        width={w}
        height={h}
        viewBox="0 0 {w} {h}"
        role="group"
        aria-label={framed ? `Chart of ${framed.label} and its moons` : `System chart of ${scene.title}`}
        onpointermove={(e) => (moveDrag(e), moveGhost(e))}
        onpointerdowncapture={dropGhost}
        onpointerleave={() => (ghostAt = null)}
        onpointerup={endDrag}
        onpointercancel={() => (drag = null)}
        class:dragging={drag !== null}
        class:adding={adding !== null}
      >
        <HatchDefs {prefix} />
        {#if on("grid")}
          <g class="rings" aria-hidden="true" data-scale-rings={decades.map((g) => g.units).join(" ")}>
            {#each rings as g (g.au)}<circle class:major={g.major} cx={cx} cy={cy} r={r(g.au)} />{/each}
          </g>
        {/if}
        {#if params.unsurveyed_hatch && on("unsurveyed") && !frame}
          <Hatch {prefix} d={unsurveyed} pattern="hatch" opacity={0.5} />
          <Ink circle={{ cx, cy, r: surveyR }} tone="muted" dash="dashed" />
        {/if}
        {#each on("zones") ? bands : [] as b (b.address)}
          {@const r0 = r(b.band_au![0])}
          {@const r1 = r(b.band_au![1])}
          {#if b.kind === "zone"}
            {#if shownView.hud}<Ink circle={{ cx, cy, r: (r0 + r1) / 2 }} tone="zone" width={r1 - r0} />{/if}
          {:else if isShell(b)}
            <!-- A sphere seen from above: a haze from its inner edge out past the chart, not a ring in the plane. -->
            {@const edge = Math.min(r1, Math.hypot(w, h))}
            <!-- Its near and far sides lie over the whole system too, so the disc inside the inner edge is tinted, more faintly. -->
            <circle class="shell-in" cx={cx} cy={cy} r={r0} />
            <circle class="shell" cx={cx} cy={cy} r={(r0 + edge) / 2} stroke-width={Math.max(1, edge - r0)} data-shape="sphere" data-address={b.address} />
            <Ink circle={{ cx, cy, r: r0 }} tone="muted" dash="dotted" />
          {:else}
            <Ink circle={{ cx, cy, r: (r0 + r1) / 2 }} tone="muted" dash="belt" />
          {/if}
        {/each}
        {#each distLabels as d (d.g.au)}
          <text class="dist" x={cx + 4} y={d.y} aria-hidden="true">{d.text}</text>
        {/each}
        {#each orbiting as s (s.address)}
          {@const sel = ctx.workspace.selection === s.address}
          {#if drag?.address === s.address}
            <Ink circle={{ cx, cy, r: rr(s.orbit!.a_au) }} tone="faint" dash="dashed" />
            <Ink circle={{ cx, cy, r: rr(drag.a_au) }} tone="accent" weight="heavy" dash="dashed" />
          {:else if !s.leaving && (on("orbits") || sel)}
            <!-- Resting on a body lifts its orbit out of the grid, so the eye can follow it round. -->
            <Ink circle={{ cx, cy, r: rr(s.orbit!.a_au) }} tone={sel ? "accent" : peek?.address === s.address ? "ink" : "faint"} weight={sel ? "heavy" : "line"} />
          {/if}
        {/each}
        {#each bandLabels as l (l.b.address)}
          <text class="band {l.b.kind}" class:sphere={isShell(l.b)} x={l.lx} y={l.ly} aria-hidden="true">{l.text}</text>
        {/each}
        <!-- A press on a name chooses its body: the name's box is a quiet target under every world's own hit circle, so
             a name that lands near another world never takes that world's press or drag (the names drawn on top take none). -->
        <g class="name-hits" aria-hidden="true">
          {#each all as s (s.address)}
            {@const p = places.get(s.address)}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the body's own mark is the keyboard's way in) -->
            {#if p}<rect x={p.box.x} y={p.box.y} width={p.box.w} height={p.box.h} data-name-hit={s.address} onclick={() => (measuring ? measurePick(s) : ctx.workspace.select(s.address))} />{/if}
          {/each}
        </g>
        {#each all as s, i (s.address)}
          {@const atCentre = s === centre}
          {@const [x, y] = atCentre ? [cx, cy] : pos(s)}
          {@const m0 = ctx.mark(s)}
          {@const m = atCentre && frame ? { ...m0, size: m0.size * 2.2 } : m0}
          {@const moons = !frame && !atCentre ? moonsOf(s) : 0}
          {@const view = known?.get(s.address)}
          {@const sel = ctx.workspace.selection === s.address}
          <!-- A right press is the object menu's: picking on it would open the card under the pointer, which then took
               the menu; it is picked as the menu opens instead. -->
          <g
            bind:this={focusables[i]}
            class="body"
            data-address={s.address}
            class:unknown={through && !knows(s)}
            data-known={known ? (knows(s) ? (view ?? "yes") : "no") : undefined}
            role="button"
            tabindex="0"
            aria-label="{label(s)}{s.subtitle ? `, ${s.subtitle}` : ''}{through && !knows(s) ? ', not known to them' : ''}"
            aria-pressed={sel}
            aria-describedby={editable(s) ? "chart-drag-hint" : undefined}
            onpointerdown={(e) => e.button === 0 && (measuring ? measurePick(s) : editable(s) && !atCentre ? startDrag(e, s) : ctx.workspace.select(s.address))}
            oncontextmenu={() => !measuring && ctx.workspace.select(s.address)}
            ondblclick={() => moons > 0 && openFrame(s)}
            onpointerenter={(e) => e.pointerType === "mouse" && (peek = { address: s.address, x, y, r: markExtent(m) })}
            onpointerleave={() => peek?.address === s.address && (peek = null)}
            onkeydown={(e) => onkey(e, i, s)}
            data-moons={moons || undefined}
          >
            <circle class="hit" cx={x} cy={y} r={hitRadius(i, m.size)} />
            {#if pencilOn && !atCentre && !knows(s)}
              <!-- Pencil (SV3, the shared pencil kit): the mark of a body the table does not know is quiet, inside a thin dotted ring. -->
              <g data-pencil><Pencilled pen={penOf("gm_only")} cx={x} cy={y} r={markExtent(m)}><Mark mark={m} cx={x} cy={y} {prefix} /></Pencilled></g>
            {:else}
              <!-- The mark lifts a little under the pointer (dynamic minimalism): a body answers before it is pressed. -->
              <g class="lift" style="transform-origin: {x}px {y}px"><Mark mark={m} cx={x} cy={y} {prefix} /></g>
            {/if}
            {#each { length: on("moons") ? Math.min(moons, 4) : 0 } as _, k (k)}
              {@const [mx, my] = polar(x, y, markExtent(m) + 5, 200 + k * 28)}
              <circle class="moontick" cx={mx} cy={my} r="1.6" aria-hidden="true" />
            {/each}
            {#if sel}<circle class="sel" cx={x} cy={y} r={Math.max(markExtent(m) + 4, m.size * 2 + 6)} />{/if}
            {#if drag?.address === s.address}
              {@const [gx, gy] = polar(cx, cy, rr(drag.a_au), s.orbit!.phase_deg)}
              <g class="ghost" data-ghost aria-hidden="true"><Mark mark={m} cx={gx} cy={gy} {prefix} /></g>
              <text class="dragv" data-drag-readout data-caught={drag.caught ?? undefined} x={gx + m.size + 9} y={gy + m.size + 16}>{dist(drag.a_au)}{drag.caught && !drag.caught.startsWith("a round") ? ` · ${drag.caught}` : ""}</text>
            {/if}
          </g>
        {/each}
        {#if adding && ghostAt}
          {@const gr = radius(ghostAt.a_au, scale)}
          {@const [gx, gy] = polar(cx, cy, gr, (Math.atan2(cy - ghostAt.y, ghostAt.x - cx) * 180) / Math.PI)}
          <g class="add-ghost" data-add-ghost={adding.what ?? "world"} aria-hidden="true">
            {#if ghostAt.world}
              <!-- A construct's ghost resting on a world: a ring round that world, no orbit round the star. -->
              <circle class="ghost-dot" cx={gx} cy={gy} r="13" />
              <text class="dragv" data-add-readout x={gx + 18} y={gy + 22}>{ghostAt.caught}</text>
            {:else}
              <Ink circle={{ cx, cy, r: gr }} tone="accent" weight="heavy" dash="dashed" />
              <circle class="ghost-dot" cx={gx} cy={gy} r="6" />
              <text class="dragv" data-add-readout x={gx + 14} y={gy + 20}>{dist(ghostAt.a_au)} round {centre?.label}{ghostAt.caught && !ghostAt.caught.startsWith("a round") ? ` · ${ghostAt.caught}` : ""}</text>
            {/if}
            {#if formsAt && formsAt.key === formsKey(ghostAt.a_au)}<text class="dragv forms" data-add-forms x={gx + 14} y={gy + 36}>{formsAt.words}</text>{/if}
          </g>
        {/if}
        <!-- Names in their own layer, over every mark (chart-labels.ts places them); a press on a name chooses its body. -->
        <!-- Range rings (RK12), under the HUD like the grid: round each weapon's holder, bent by the chart's scale. -->
        {#if hudLayerOn(SYSTEM_CHART_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW, shownView.hud, "range") && rangeSets.length}
          {#each rangeSets as r (r.holder + r.label)}<RangeRings rings={r.rings} centre_m={r.centre_m} project={rangeProject} label={r.label} />{/each}
        {/if}
        <!-- Megastructures round what is in the middle (MG1), over the orbits and under the ships. -->
        {#each formRings as { f, au } (f.address)}
          {@const at = r(au)}
          <g class="built" class:sel={f.address === ctx.workspace.selection} role="button" tabindex="0" aria-label="{f.label}, {f.name}" data-chart-form={f.address} onclick={() => ctx.workspace.select(f.address)} onkeydown={(e) => e.key === "Enter" && ctx.workspace.select(f.address)}>
            <circle class="reach" {cx} {cy} r={at} />
            <circle class="wall" {cx} {cy} r={at - 1.5} />
            <circle class="wall" {cx} {cy} r={at + 1.5} />
            <text x={cx - at * Math.SQRT1_2 - 6} y={cy + at * Math.SQRT1_2 + 12} text-anchor="end">{f.label}</text>
          </g>
        {/each}
        <!-- Ships and their tracks (TV5): in the star's frame only; a planet's frame is too small a place to show them. -->
        {#if coursePath}<path class="course" data-course d={coursePath} />{/if}
        {#if shipsHere}
          <ShipsLayer now={shipsHere.now} tracks={shipsHere.tracks} at_s={shipsHere.at_s} project={shipProject} selection={ctx.workspace.selection} onselect={(c) => ctx.workspace.select(c)} showTracks={tracksOn} names={on("labels")} />
        {/if}
        <g class="names">
          {#each all as s (s.address)}
            {#if places.get(s.address)}
              {@const p = places.get(s.address)}
              {@const atCentre = s === centre}
              {@const view = known?.get(s.address)}
              {@const sel = ctx.workspace.selection === s.address}
              <!-- Who knows (track SV, pencil and ink): a name the table does not know is drawn in pencil, quiet and dotted,
                   with no words; one they know is in ink, with how they know it ("long range") under it. -->
              {@const pencil = pencilOn && !atCentre && !view && !knows(s)}
              <text class="name" class:selname={sel} class:pencil style={pencil ? penStyle(penOf("gm_only"), "name") : undefined} class:unknown={through && !knows(s)} x={p.x} y={p.y} text-anchor={p.anchor} data-label-side={p.side} data-label-for={s.address} aria-hidden="true">{label(s)}{#if pencil}<title>{PEN_WORDS.pencil}</title>{/if}</text>
              {#if on("known") && known && !atCentre && view && view !== usualView}
                <text class="knownv" x={p.x} y={p.y + 13} text-anchor={p.anchor} aria-hidden="true">{view.replace(/-/g, " ")}</text>
              {/if}
            {/if}
          {/each}
        </g>
        {#if measuring && picks.length}
          {@const p0 = at(picks[0]!)}
          {@const p1 = picks[1] ? at(picks[1]) : null}
          {#if p0}<circle class="mpick" cx={p0[0]} cy={p0[1]} r="14" />{/if}
          {#if p1}<circle class="mpick" cx={p1[0]} cy={p1[1]} r="14" />{/if}
          {#if p0 && p1}<line class="mline" x1={p0[0]} y1={p0[1]} x2={p1[0]} y2={p1[1]} />{/if}
        {/if}
      </svg>
      {#if peeked && peek}
        {#key peek.address}
          <div class="peek" class:up={peek.y > h - 90} style="left: {peek.x}px; top: {peek.y}px; --off: {peek.r + 14}px" aria-hidden="true" data-peek={peek.address}>
            <b>{label(peeked)}</b>{#if peeked.subtitle}<span>{peeked.subtitle}</span>{/if}
          </div>
        {/key}
      {/if}
      {#if measuring}
        <div class="measure" role="status" aria-label="Measurement" data-measure={sep ? sep.now_au : picks.length}>
          {#if sep}
            <b>{sep.from} to {sep.to}</b>
            <span>Now {distanceWords(sep.now_au)}, {lightWords(sep.light_s)}.</span>
            {#if sep.range_au && sep.range_au[0] !== sep.range_au[1]}<span>Closest {distanceWords(sep.range_au[0])}, farthest {distanceWords(sep.range_au[1])}.</span>{/if}
            <span class="fine">From the orbits as drawn: circular, in one plane, at the ruler's time. Distances on the chart are on a log scale; these are true.</span>
          {:else if picks.length === 1}
            <span>Now pick a second body.</span>
          {:else}
            <span>Measure: pick two bodies on the chart.</span>
          {/if}
        </div>
      {/if}
      {#if framed}
        <div class="frame" role="group" aria-label="Chart frame" data-chart-overlay>
          <button type="button" onclick={closeFrame}>‹ {scene.title}</button>
          <span>Moons of <b>{framed.label}</b>, distances from its centre</span>
          {#if pairHere}{@render pairButton(pairHere.primary, pairHere.secondary)}{/if}
        </div>
      {:else if canOpen || pairHere}
        <div class="frame" data-chart-overlay>
          {#if canOpen}<button type="button" onclick={() => openFrame(canOpen)}>Moons of {canOpen.label} ›</button>{/if}
          {#if pairHere}{@render pairButton(pairHere.primary, pairHere.secondary)}{/if}
        </div>
      {/if}
      {#snippet pairButton(a: string, b: string)}
        <button type="button" data-open-pair={a} onclick={() => (pairOpen = a)}>{scene.subjects.find((x) => x.address === a)?.label} and {scene.subjects.find((x) => x.address === b)?.label} at true scale ›</button>
      {/snippet}
      <p id="chart-drag-hint" class="sr">Drag along the radius, or press Page Up or Page Down, to move the orbit. Further from the line it moves more slowly, Shift slower still; it catches at round figures and at resonances with its neighbours, and Alt lets it run free.</p>
      {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
      <div class="legend" class:short={narrow} data-chart-overlay>
        {#if authoredImport}<span class="authored-import" data-authored-import><Stamp kind="authored" title="Every name and value here was written in a V3 save, not modelled by SSE4's physics. A body called Earth is the save's Earth, not the real one." /><span class="words">As written in a V3 save, not modelled</span></span>{/if}
        {#if catalogued}<span class="authored-import" data-catalogued><Stamp kind="catalogued" title="Every value here is a measurement from a catalogue, with its source on the card's why?." /><span class="words">As measured, each value with its source</span></span>{/if}
        {#if scene.fixture}<Stamp kind="fixture" title="The sample system's inputs are fixture data; every derived value comes from the kernel's base-physics pack." />{/if}
        <span data-scale-note>{narrow ? `Log scale${frame ? ", km" : ""}` : on("grid") && decades.length ? `Log scale${frame ? ", in kilometres" : ""}: each bold dotted ring is ten times the last (${decades.slice(0, 2).map((g) => `${sayNumber(g.units, 0, { upTo: 3 })} ${unitWord}`).join(", ")}…)` : `Distances on a log scale${frame ? ", in kilometres" : ""}`}</span>
        {#if on("known") && known && usualView && !through}<span class="usual-known" data-usual-known={usualView}>The table knows these at {usualView.replace(/-/g, " ")}; dotted names, not at all</span>{/if}
        {#if through}<span class="through" data-known-count={knownCount}>{L?.label}: {knownCount} of {bodyCount} known</span>{/if}
        {#if key?.entries.length && on("key")}
          <details class="key">
            <summary>Key · {key.name}</summary>
            <div class="key-body"><Legend entries={key.entries} prefix="sck" note={key.note} label="Key to the chart's marks" /></div>
          </details>
        {/if}
        {#if params.unsurveyed_hatch && on("unsurveyed") && !frame && !narrow}<span>Hatched: unsurveyed beyond {scene.surveyed_to_au} AU</span>{/if}
      </div>
      <div class="zoom" role="group" aria-label="Zoom" data-chart-overlay>
        <button type="button" aria-label="Zoom in" onclick={() => zoomBy(1.25)}>+</button>
        <button type="button" aria-label="Zoom out" onclick={() => zoomBy(0.8)}>−</button>
        <button type="button" aria-label={frame ? "Fit the moons" : "Fit the system"} onclick={() => (zoom = Number(params.zoom))}>Fit</button>
        <button type="button" aria-pressed={measuring} onclick={toggleMeasure} title="Measure the distance between two bodies">Measure</button>
      </div>
    {/if}
  </ChartGround>
  {/if}
</div>

<style>
  .course {
    fill: none;
    stroke: var(--sse-accent, currentColor);
    stroke-width: 1.8;
    pointer-events: none;
  }
  .chart {
    position: relative;
    width: 100%;
    height: 100%;
  }
  svg {
    display: block;
    font-family: var(--sse-font-body);
  }
  .body {
    cursor: pointer;
    outline: none;
  }
  .hit {
    fill: transparent;
  }
  .lift {
    transition: transform var(--sse-motion-quick) var(--sse-ease);
  }
  .body:hover .lift {
    transform: scale(1.3);
  }
  .dragging .body:hover .lift {
    transform: none;
  }
  .dragging,
  .dragging .body {
    cursor: grabbing;
  }
  .dragging {
    user-select: none;
  }
  svg.adding {
    cursor: crosshair;
  }
  .ghost-dot {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 2;
    stroke-dasharray: 3 2;
  }
  .ghost {
    opacity: 0.55;
    pointer-events: none;
  }
  .dragv.forms {
    fill: var(--sse-ink-muted);
    font-size: 11px;
  }
  .dragv {
    fill: var(--sse-accent-ink);
    font-family: var(--sse-font-mono);
    font-size: 12px;
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: 4px;
  }
  .moontick {
    fill: var(--sse-ink);
  }
  .frame {
    position: absolute;
    left: 92px;
    right: 16px;
    /* Below the shell's view controls (interface style rule 12), which sit at the top of the stage. */
    top: calc(var(--viewbar-h, 68px) + 16px);
    flex-wrap: wrap;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .frame b {
    color: var(--sse-ink);
    font-family: var(--sse-font-display);
    font-style: italic;
    font-weight: normal;
  }
  .frame button {
    min-height: 36px;
    padding: 0 12px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 13px;
    cursor: pointer;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .problem {
    position: absolute;
    left: 24px;
    top: 128px;
    margin: 0;
    padding: 6px 10px;
    border: var(--sse-line) solid var(--sse-accent-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-accent-ink);
    font-size: 13px;
  }
  .body:focus-visible .hit {
    stroke: var(--sse-focus);
    stroke-width: 2;
    stroke-dasharray: 3 3;
  }
  .sel {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.2;
    stroke-dasharray: 2 3;
    transform-box: fill-box;
    transform-origin: center;
    animation: sel-in var(--sse-motion) var(--sse-ease);
  }
  /* The selection ring closes in on the body chosen. */
  @keyframes sel-in {
    from {
      transform: scale(1.7);
      opacity: 0;
    }
  }
  .body:hover .hit {
    fill: var(--sse-rule);
    fill-opacity: 0.45;
  }
  .peek {
    position: absolute;
    transform: translate(-50%, var(--off));
    display: flex;
    align-items: center;
    flex-direction: column;
    gap: 1px;
    padding: 5px 9px;
    background: var(--sse-panel-ground);
    color: var(--sse-panel-ink);
    border: var(--sse-frame-width) solid var(--sse-frame-line);
    box-shadow: 3px 3px 0 var(--sse-frame-line);
    font-size: 12px;
    pointer-events: none;
    white-space: nowrap;
    z-index: 2;
    animation: peek-in var(--sse-motion-quick) var(--sse-ease);
  }
  @keyframes peek-in {
    from {
      opacity: 0;
    }
  }
  .peek.up {
    transform: translate(-50%, calc(-100% - var(--off)));
  }
  .peek b {
    font-family: var(--sse-title-font);
    font-weight: 600;
    font-size: 13px;
  }
  .peek span {
    color: var(--sse-panel-muted);
  }
  .name-hits rect {
    fill: transparent;
    cursor: pointer;
  }
  .name {
    pointer-events: none;
    fill: var(--sse-ink);
    font-family: var(--sse-font-display);
    font-style: italic;
    font-size: 16px;
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: 4px;
  }
  .selname {
    font-size: 18px;
  }
  .band {
    fill: var(--sse-ink-muted);
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: 4px;
  }
  .body.unknown,
  .name.unknown {
    opacity: 0.25;
  }
  .knownv {
    font-family: var(--sse-font-body);
    font-size: 10px;
    font-style: italic;
    fill: var(--sse-ink-muted);
  }
  .through {
    color: var(--sse-accent-ink);
  }
  /* The legend is a caption laid over the chart: its words never take a tap meant for a body. */
  .legend {
    pointer-events: none;
  }
  .legend :global(.stamp),
  .legend .key {
    pointer-events: auto;
  }
  .authored-import {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .built {
    cursor: pointer;
    outline: none;
  }
  .built .wall {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1;
  }
  .built .reach {
    fill: none;
    stroke: transparent;
    stroke-width: 12;
    pointer-events: stroke;
  }
  .built text {
    font: 11px var(--sse-font-body);
    fill: var(--sse-ink);
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: 3px;
  }
  .built.sel .wall,
  .built:focus-visible .wall {
    stroke: var(--sse-accent);
  }
  .shell-in {
    fill: var(--sse-ink-muted);
    fill-opacity: 0.03;
    pointer-events: none;
  }
  .shell {
    fill: none;
    stroke: var(--sse-ink-muted);
    stroke-opacity: 0.07;
    pointer-events: none;
  }
  .band.zone {
    fill: var(--sse-zone-ink);
  }
  /* Scale rings are the grid, not orbits: grid ink, dotted, so a solid line on the chart is always an orbit. */
  .rings circle {
    fill: none;
    stroke: var(--sse-grid);
    stroke-width: var(--sse-line);
    stroke-dasharray: 1 5;
    opacity: 0.7;
  }
  .rings circle.major {
    stroke: var(--sse-ink-faint);
    stroke-width: calc(var(--sse-line) * 1.5);
    stroke-dasharray: 1 3;
    opacity: 1;
  }
  .dist {
    fill: var(--sse-ink-muted);
    font-family: var(--sse-font-mono);
    font-size: 10px;
  }
  .legend {
    position: absolute;
    left: 24px;
    bottom: 30px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .key summary {
    cursor: pointer;
    color: var(--sse-ink);
  }
  .key[open] .key-body {
    position: absolute;
    left: 0;
    bottom: calc(100% + 6px);
    width: min(360px, calc(100vw - 48px));
    padding: 10px 12px;
    background: var(--sse-panel-ground);
    border: var(--sse-frame-width) solid var(--sse-frame-line);
    box-shadow: var(--sse-frame-shadow);
  }
  .measure {
    position: absolute;
    left: 24px;
    bottom: 64px;
    max-width: min(420px, calc(100% - 32px));
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 12px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    font-family: var(--sse-font-body);
    font-size: 13px;
    color: var(--sse-ink);
  }
  .measure .fine {
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .mline {
    stroke: var(--sse-accent);
    stroke-width: 1.5;
    stroke-dasharray: 5 4;
    pointer-events: none;
  }
  .mpick {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.5;
    pointer-events: none;
  }
  .zoom {
    position: absolute;
    right: 16px;
    bottom: 16px;
    display: flex;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
  }
  .zoom button {
    min-width: 44px;
    height: 40px;
    border: 0;
    background: transparent;
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 15px;
    cursor: pointer;
  }
  .zoom button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .zoom button + button {
    border-left: var(--sse-line) solid var(--sse-ink);
  }
  @media (max-width: 760px) {
    .frame {
      left: 16px;
      top: 12px;
    }
    .frame span {
      display: none;
    }
    .authored-import .words {
      display: none;
    }
    .legend {
      left: 16px;
      right: 250px;
      bottom: 12px;
      font-size: 11px;
    }
    .zoom {
      bottom: 12px;
      right: 12px;
    }
  }
</style>
