<!--
  System chart view: the star at the centre, orbits on a log-radial scale,
  zones and belts as bands, unsurveyed territory hatched, and every body a
  keyboard-reachable control. Marks come from the symbology; the view only
  places them. A planet with moons opens its own frame: the planet at the
  centre and its moons about it (handover/rendering-rules.md), in kilometres.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { drawnSmall, isCloudBody, pressFrames, KM_PER_AU, gearing, nearestCatch, resonanceCatches, roundFigures, chosenReading, sayText, sheetUnitFactor, isShell, asPlayers, distanceWords, lightWords, separation, hasLayer, hasTool, childrenOf, commitEdit, factEdit, formsHere, roundTo, sayNumber, frameFor, legendFor, primaryOf, sig, subjectOf, viewOptions, hudShows, hudLayerOn, hudOn, placeLabels, textWidth, DEFAULT_VIEW, type Box, type Json, type SceneSubject, type SystemScene, type ViewContext, type ViewPort, readShapes, type SmallShape } from "../../../ui-contract/src/index.ts";
  import { coverOf, sameCover, smallBodyOutline } from "../../../renderer/src/index.ts";
  import { SYSTEM_CHART_CONTROLS } from "./controls.ts";
  import RangeRings from "./RangeRings.svelte";
  import FlightHud from "./FlightHud.svelte";
  import ShipsLayer from "./ShipsLayer.svelte";
  import { chartProject, holderAt } from "./range-place.ts";
  import PairPage from "./PairPage.svelte";
  import { pairPage, scenePair } from "./pair-page.ts";
  import { stretchedPath, type StretchedPath } from "../../system-3d/src/bodies.ts";
  import { ChartGround, HatchDefs, Hatch, Ink, Legend, Mark, Pencilled, PEN_WORDS, penOf, penStyle, Stamp, markExtent, distanceAt, scaleRings, easing, fitScale, motionMs, polar, radius } from "../../../chart-grammar/src/index.ts";
  import type { FlatPlan } from "../../system-3d/src/index.ts";
  import SystemPicture from "./SystemPicture.svelte";
  import { FormsFeed } from "./forms-feed.svelte.ts";

  let {
    ctx,
    scene: whole,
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

  // The small things its viewer has left out are in no style of it (R4); the cards and lists still have them.
  const scene = $derived(drawnSmall(whole, ctx.workspace.view ?? DEFAULT_VIEW, ctx.workspace.selection));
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
  // A body too small to be round is drawn in its own outline (issue 1564), the same lump its globe is.
  let lumps = $state.raw(new Map<string, SmallShape>());
  $effect(() => {
    const [sys, subs] = [scene.system, orbiting];
    untrack(() => void readShapes(ctx.session, sys, subs, () => scene.system === sys).then((m) => scene.system === sys && m.size && (lumps = new Map([...lumps, ...m]))));
  });
  const formOf = (s: SceneSubject) => (lumps.has(s.address) ? smallBodyOutline(lumps.get(s.address)!, s.address) : null);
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
  // A long, stretched orbit (a comet's) is drawn as it is seen from above, each place at its own distance: on a circle
  // at its orbit's size it would stand far outside the planets on the day it passes among them.
  const AU_M = KM_PER_AU * 1000;
  const paths = $derived(
    new Map<string, StretchedPath>(
      orbiting.flatMap((s) => {
        const o = s.orbit!;
        const p = s.leaving ? null : stretchedPath(o.r_m, o.v_m_s, o.a_au * AU_M, o.period_s);
        return p ? [[s.address, p] as const] : [];
      }),
    ),
  );
  const scale = $derived(
    fitScale(
      // A sphere round the system (the Oort cloud) is drawn as a haze from where it begins; the fit frames the worlds and
      // belts, so they fill the chart instead of huddling in the middle of a cloud a thousand times wider. Nor is it made to fit a
      // comet or anything else picked out of a cloud.
      [...(frame ? [] : (scene.drawn_au ?? [])), ...orbiting.filter((s) => !s.leaving && !isCloudBody(s.address)).map((s) => s.orbit!.a_au), ...[...paths].filter(([a]) => !isCloudBody(a)).flatMap(([, p]) => [p.near_m / AU_M, p.far_m / AU_M]), ...bands.filter((b) => !isShell(b)).flatMap((b) => b.band_au!)],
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
    return { entries: legendFor(m, { present: scene.subjects.map(subjectOf), names: host.names(), order: Array.isArray(doc?.legend) ? doc.legend : [], kinds: doc?.kinds }), note: m.collapse, name: doc?.name ?? m.id };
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
  /** A place (metres, the system's frame) from above: at its whole distance on the chart's scale. */
  const fromAbove = (m: readonly [number, number, number]): [number, number] => polar(cx, cy, rr(Math.hypot(...m) / AU_M), (Math.atan2(m[1], m[0]) * 180) / Math.PI);
  const pos = (s: SceneSubject): [number, number] => (paths.has(s.address) && s.orbit!.r_m ? fromAbove(s.orbit!.r_m) : polar(cx, cy, rr(aOf(s)), s.orbit!.phase_deg));
  const pathLine = (p: StretchedPath) => `M${p.points_m.map((m) => fromAbove(m).map((x) => Math.round(10 * x) / 10).join(",")).join("L")}Z`;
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
    const card = stage?.querySelector(".area-card:not([hidden])[data-chart-overlay]");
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
      .map((g) => ({ g, y: cy - r(g.au) - 4, text: ringWords(g) }))
      .filter((d) => !under({ x: cx + 2, y: d.y - 10, w: d.text.length * 6.6 + 4, h: 12 })),
  );
  const ringWords = (g: (typeof rings)[number]) => (frame ? km(g.au) : `${sayNumber(g.units, 0, { upTo: 3 })} AU`);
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
  // Its name and what it is doing are the drawn ship's own, so the panel calls a carrier what the picture does.
  const flightShip = $derived(flightFigs ? ctx.ships?.()?.now.ships.find((x) => x.construct === flightFigs.construct) : undefined);
  // Pencil (track SV): a body the table does not know is drawn in pencil on the GM's chart, on the Edit and Play desks
  // whatever the lens, and wherever a lens carries the "What the table knows" layer; never through a player lens.
  const pencilOn = $derived(!!known && !through && hudShows(shownView.hud, "known") && (hasLayer(L, "known") || ctx.workspace.desk === "build" || ctx.workspace.desk === "run"));
  // MG1: the system's megastructures, and those right round what the chart is centred on as circles on the 2D chart, au.
  const built = new FormsFeed(() => ({ ctx, system: scene.system, ground: shownView.style === "true" }));
  const formRings = $derived(built.round(centre?.address).map(({ f, far_m }) => ({ f, au: far_m / 1000 / KM_PER_AU })));
  // What the 3D picture has read so far, on this box for the page's checks (SystemPicture).
  let marks = $state<Record<string, string | number | undefined>>({});
  const dims = $derived(shownView.style === "3d" || shownView.style === "true" || shownView.style === "wireframe" ? "3d" : "2d");
  // The same chart, turned (CF1): Chart 3D is laid out by this one's scale and keeps what it draws.
  const M_PER_AU = KM_PER_AU * 1000;
  const plan = $derived<FlatPlan | null>(
    dims === "3d" && centre && w > 0 && h > 0
      ? {
          centre: centre.address,
          at: [cx, cy],
          px: (a_m) => radius(a_m / M_PER_AU, scale),
          rings: rings.map((g) => ({ a_m: g.au * M_PER_AU, major: g.major, text: g.major && on("distances") ? ringWords(g) : null })),
          zones: on("zones") ? bands.filter((b) => b.kind === "zone").map((b) => [b.band_au![0] * M_PER_AU, b.band_au![1] * M_PER_AU] as const) : [],
          ticks: !frame && on("moons"),
        }
      : null,
  );
  // Measure (V14): pick two bodies; the chart draws the line and says how far apart they are now.
  // The one frame's places (UF7): the words line says what this picture is; the scale bar measures at the world the camera
  // is about, at Real scale only (Readable draws worlds large and close, and the flat chart's scale is a log one).
  const pictured = $derived.by(() => {
    const what = `${scene.title}${frame && framed ? `, round ${framed.label}` : ""}`;
    if (dims !== "3d") return `${what}: a chart seen from above, distances on a log scale.`;
    return shownView.scale === "real" ? `${what}: sizes and distances as they are.` : `${what}: worlds drawn larger and closer together than they are, so you can see them all.`;
  });
  // Only the chart that fills the stage speaks for the frame: a place picker's little one is a guest on the same workspace.
  let onStage = $state(false);
  $effect(() => {
    onStage = !!chartEl?.closest("[data-framed] .area-chart");
  });
  $effect(() => {
    if (!onStage) return;
    const c = ctx.workspace.camera;
    const m_per_px = dims === "3d" && shownView.scale === "real" && c && h > 0 ? (2 * c.eye_m * Math.tan((c.fov_deg * Math.PI) / 360)) / h : null;
    const fill = {
      words: pictured,
      m_per_px,
      time: null,
      campaignClock: true,
      home: () => (zoom = Number(params.zoom)),
      ...(dims !== "3d" ? { measure: { on: measuring, press: toggleMeasure } } : {}),
    };
    untrack(() => (ctx.workspace.frame = fill));
  });
  $effect(() => {
    if (onStage) return () => void (ctx.workspace.frame = null);
  });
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

<div class="chart" bind:this={chartEl} bind:clientWidth={w} bind:clientHeight={h} {...marks}>
  {#if flightFigs}<FlightHud figures={flightFigs} name={flightShip?.name ?? ""} doing={flightShip?.words} why={hudTick("why")} />{/if}
  <SystemPicture {ctx} {scene} {shipsHere} forms={built.laid} pencilled={pencilOn ? pencilled : undefined} zones={on("zones")} plan={plan && !on("grid") ? { ...plan, rings: [] } : plan} {onport} {course} pressFrames={framesOnPress} {cover} tracks={tracksOn} names={namesOn} orbits={orbitsOn} cameraTools={!asPlayers(L)} bind:marks />
  {#if dims !== "3d"}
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
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the list of places is the keyboard's way in) -->
            <circle class="belt-hit" {cx} {cy} r={(r0 + r1) / 2} data-belt-hit={b.address} onclick={() => !measuring && ctx.workspace.select(b.address)} />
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
            {@const long = paths.get(s.address)}
            <Ink {...long ? { d: pathLine(long) } : { circle: { cx, cy, r: rr(s.orbit!.a_au) } }} tone={sel ? "accent" : peek?.address === s.address ? "ink" : "faint"} weight={sel ? "heavy" : "line"} />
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
          {#each bandLabels.filter((l) => l.b.kind === "belt") as l (l.b.address)}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (the list of places is the keyboard's way in) -->
            <rect x={l.box.x} y={l.box.y - 3} width={l.box.w} height={l.box.h + 6} data-name-hit={l.b.address} onclick={() => !measuring && ctx.workspace.select(l.b.address)} />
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
              <g data-pencil><Pencilled pen={penOf("gm_only")} cx={x} cy={y} r={markExtent(m)}><Mark mark={m} cx={x} cy={y} {prefix} form={formOf(s)} /></Pencilled></g>
            {:else}
              <!-- The mark lifts a little under the pointer (dynamic minimalism): a body answers before it is pressed. -->
              <g class="lift" style="transform-origin: {x}px {y}px"><Mark mark={m} cx={x} cy={y} {prefix} form={formOf(s)} /></g>
            {/if}
            {#each { length: on("moons") ? Math.min(moons, 4) : 0 } as _, k (k)}
              {@const [mx, my] = polar(x, y, markExtent(m) + 5, 200 + k * 28)}
              <circle class="moontick" cx={mx} cy={my} r="1.6" aria-hidden="true" />
            {/each}
            {#if sel}<circle class="sel" cx={x} cy={y} r={Math.max(markExtent(m) + 4, m.size * 2 + 6)} />{/if}
            {#if drag?.address === s.address}
              {@const [gx, gy] = polar(cx, cy, rr(drag.a_au), s.orbit!.phase_deg)}
              <g class="ghost" data-ghost aria-hidden="true"><Mark mark={m} cx={gx} cy={gy} {prefix} form={formOf(s)} /></g>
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
          {#each rangeSets as r}<RangeRings rings={r.rings} centre_m={r.centre_m} project={rangeProject} label={r.label} />{/each}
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
        {#if !onStage}<button type="button" aria-pressed={measuring} onclick={toggleMeasure} title="Measure the distance between two bodies">Measure</button>{/if}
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
    top: 16px;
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
    stroke: var(--sse-target);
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
  .belt-hit {
    fill: none;
    stroke: transparent;
    stroke-width: 14;
    pointer-events: stroke;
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
      /* Beside the tools' tab. */
      left: 70px;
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
