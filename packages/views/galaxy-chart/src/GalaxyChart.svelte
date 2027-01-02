<!--
  The galaxy chart (U6). One galaxy from the kernel's galaxy_chart: face-on,
  rings shaded by a layer, arm crests and the green band at the chosen time,
  history curves on cosmic time with the epochs and active-nucleus episodes,
  and the ledger of a picked ring (what died there, conditions now, whether
  it is green and why). Presentation only.
-->
<script lang="ts">
  import { tick, untrack } from "svelte";
  import GalaxyScars from "./GalaxyScars.svelte";
  import GalaxyEdgeOn from "./GalaxyEdgeOn.svelte";
  import GalaxyTorn from "./GalaxyTorn.svelte";
  import TornStars from "./TornStars.svelte";
  import GalaxyName from "./GalaxyName.svelte";
  import { Galaxy3D } from "../../galaxy-3d/src/index.ts";
  import { CompositeStack, InfoPanel, onPhone } from "../../../chart-grammar/src/index.ts";
  import { GALAXY_CONTROLS } from "./controls.ts";
  import { LEVEL_WIDTHS, type LevelPicture, pageHand, readWayStars, wayPlace, type WayPlace, type WayStars, markStrengthAt, MOTION, restMoment, TAILS, tornPaths, tornStars } from "../../../renderer/src/index.ts";
  import { PRESENT_S, constant, type GalaxyMotion, type GalaxySpin, type GalaxyTails, spinWords, sayNumber, discNames, frameDate, partShows, pictureTime, type FrameMark, announcePlace, canNameGalaxy, cellHalo, galaxyLabel, nameGalaxy, type GalaxyNames, leadingArmWords, LEADING_ARM_SEEN, GROUP_WORDS, LAYER_WORDS, MORPHOLOGY_WORDS, NAMED_HALOES, armPath, cosmicAxis, DEFAULT_VIEW, dex, hudOn, TELESCOPE_LENS, viewOptions, editWords, toggleRemoval, commitEdit, deskTries, exposureScale, type CameraMetered, GALAXY_EDITS, discFrame, epochTicks, greenAt, logCurve, ringAt, ringShades, sci, timesSun, type GalaxyChart, type GalaxyEdit, type GalaxyMark, type Group, type Json, type RingLayer, type SystemScene, type ViewContext, type ViewPort } from "../../../ui-contract/src/index.ts";

  let { ctx, scene, params, onport }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json>; onport?: (p: ViewPort | null) => void } = $props();
  // The one set of view controls (V9t): Chart is the face-on diagram below; 3D and True turn the disc (Galaxy3D).
  const viewed = $derived(viewOptions(GALAXY_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW));
  const shownView = $derived(viewed.shown);
  const turned = $derived(shownView.style === "3d" || shownView.style === "true" || shownView.style === "wireframe");
  // The one HUD (design 19): the Sun's orbit (Paths of motion) and the disc's edge rings (Grid and scale rings), the
  // same over the face-on chart, the turned disc, True and Wireframe.
  const sunPathOn = $derived(hudOn(GALAXY_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW, shownView.hud, "orbits"));
  const namesOn = $derived(hudOn(GALAXY_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW, shownView.hud, "names"));
  const edgesOn = $derived(hudOn(GALAXY_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW, shownView.hud, "scale"));
  // Drawn flat, the chart has no camera: its port says so, so the drive door's settled does not wait for one (DR3c).
  $effect(() => {
    if (!turned) untrack(() => onport?.(null));
  });
  const first = untrack(() => ({ halo: String(params.halo ?? "home"), layer: String(params.layer ?? "metals") }));
  // A named halo, or a catalogued halo's address picked on the cluster map (V9).
  type HaloKey = string;
  // A link's place (U24) opens first, then a galaxy picked on the cluster map, then the screen's own choice.
  const named = (k: unknown): k is string => typeof k === "string" && NAMED_HALOES.some((h) => h.key === k);
  const startHalo = untrack(() => {
    const p = params.place;
    if (typeof p === "string" && (cellHalo(p) || named(p))) return p;
    const sel = ctx.workspace.selection;
    return cellHalo(sel) ? sel! : named(first.halo) ? first.halo : "home";
  });
  let halo = $state<HaloKey>(startHalo);
  const catalogued = $derived(cellHalo(halo));
  // Picking a galaxy on the cluster map charts it here.
  $effect(() => {
    const sel = ctx.workspace.selection;
    if (cellHalo(sel)) untrack(() => chooseHalo(sel!));
  });
  let layer = $state<RingLayer>((["metals", "heavy", "stars", "supernovae"].includes(first.layer) ? first.layer : "metals") as RingLayer);
  let at = $state<number | null>(null);
  // Time playing (GE3b): the moment shown while it runs or is wound, Gyr; null at rest, where the chart's own is. The
  // dwarfs and torn stars follow it every frame; the disc, which changes slowly, is grown anew as it goes.
  let playing = $state<number | null>(null);
  let resting = false;
  let motion = $state.raw<GalaxyMotion | null>(null);
  let tails = $state.raw<GalaxyTails | null>(null);
  /** How far the disc may fall behind the moment shown, Gyr: small enough that it reddens in steps the eye passes over,
   * large enough that a slow device is not always growing it. Held picture time (a film) waits for each, so it goes finer. */
  const BEHIND = 0.2;
  const BEHIND_HELD = 0.02;
  /** Run's paces, Gyr a second: Alex's 100 million years a second first. */
  const PACES = [{ rate: 0.02, label: "20 million years a second" }, { rate: 0.1, label: "100 million years a second" }, { rate: 0.5, label: "500 million years a second" }, { rate: 2, label: "2 billion years a second" }];
  let pace = $state(0.1);
  let picked = $state<number | null>(null);
  // Raw: it is only ever put in whole, and it crosses to the worker that lays its disc (galaxy-light-runner.ts).
  let chart = $state.raw<GalaxyChart | null>(null);
  // True's camera meter (UR2): the galaxy's light read under the camera, as the web's is.
  let metered = $state<CameraMetered | null>(null);
  let failed = $state<string | null>(null);
  let busy = $state(false);
  let gen = 0;
  // Inked history (G6). On a desk whose changes are the campaign, a catalogued galaxy's edits are one authored fact on
  // its halo: kept in the record, undone like any edit and read by every view of that galaxy. Elsewhere (a named
  // reference galaxy, Explore, an open what-if, a player) they are a preview the kernel draws and nothing keeps.
  const keeps = $derived(
    ctx.session.seat.authority === "gm" && !deskTries(ctx.workspace.desk) && !ctx.workspace.branch && (halo === "home" || !!catalogued),
  );
  // A preview over the record; null shows the record's own edits.
  let preview = $state<GalaxyEdit[] | null>(null);
  const edits = $derived<GalaxyEdit[]>(preview ?? chart?.edits ?? []);
  const inkedWords = (e: readonly GalaxyEdit[]) => (e.length ? e.map((x) => editWords(x, chart?.mergers ?? [])).join("; ") : "the galaxy as grown");
  async function setEdits(e: GalaxyEdit[]) {
    const address = chart?.halo;
    if (!keeps || !address || !cellHalo(address)) return void (preview = e);
    const before = chart!.edits;
    const r = await commitEdit(ctx.session, ctx.workspace, {
      address,
      field: GALAXY_EDITS,
      value: e.length ? e : null,
      display: inkedWords(e),
      before: { value: before.length ? before : null, display: inkedWords(before) },
    });
    if (r.status === "refused") failed = r.reason;
    else if (r.status === "error") failed = r.message;
  }
  // The ink form.
  let inkKind = $state<"merger" | "starburst" | "quiet_nucleus">("merger");
  let inkT = $state(8);
  let inkTo = $state(10);
  let inkRatio = $state(0.33);
  let inkGas = $state(0.3);
  function ink() {
    const t = Math.round(inkT * 10) / 10;
    const e: GalaxyEdit = inkKind === "merger" ? { kind: "merger", t_gyr: t, ratio: inkRatio } : inkKind === "starburst" ? { kind: "starburst", t_gyr: t, gas_fraction: inkGas } : { kind: "quiet_nucleus", from_gyr: t, to_gyr: Math.max(t + 0.1, Math.round(inkTo * 10) / 10) };
    setEdits([...edits, e]);
  }

  /** A chart without the ring it was asked about and without its light: the galaxy its light is drawn from. */
  const galaxyItself = (c: GalaxyChart) => JSON.stringify({ ...c, place: null, light: null });
  // One call returns the galaxy, its rings and the conditions at the picked ring.
  $effect(() => {
    const h = halo;
    const t = at;
    const p = picked;
    const ed = preview;
    // An edit inked, undone or redone anywhere redraws the galaxy from the record.
    void ctx.workspace.revision;
    const r = untrack(() => (p !== null && chart && (chart.key === h || chart.halo === h || (h === "home" && !!chart.home)) ? chart.rings[p]?.radius_kpc : undefined));
    const g = ++gen;
    busy = true;
    const ch = cellHalo(h);
    // The light for True is read only when True shows (below): the chart, the first thing a fresh device sees, waits
    // for the chart alone.
    ctx.session.galaxyChart({ ...(ch ? { cell: ch.cell, halo: ch.halo } : { halo: h }), ...(t !== null ? { at_gyr: t } : {}), ...(r !== undefined ? { place_kpc: r } : {}), ...(ed !== null ? { edits: ed } : {}) }, { light: untrack(() => shownView.style === "true") }).then((res) => {
      if (g !== gen) return;
      busy = false;
      if (!res.ok) return void ((failed = res.message), (chart = null));
      failed = null;
      // Another ring picked is the same galaxy: it keeps its light, so what is drawn from that never blinks away.
      const was = untrack(() => chart);
      chart = !res.chart.light && was?.light && galaxyItself(was) === galaxyItself(res.chart) ? { ...res.chart, light: was.light } : res.chart;
      if (resting) (resting = false), (playing = null);
      if (picked === null) picked = ringAt(res.chart.rings, res.chart.sun_radius_kpc);
    });
  });
  // A chart read without its light reads it once, for this chart and its edits: at once when True shows, and behind
  // the drawn chart when the galaxy has taken others in, whose torn stars the chart marks (GE3b).
  // Asked by the chart itself: a ring picked on arrival asks for the chart again, and that second one needs its own.
  let lightFor: { chart: GalaxyChart; lit: boolean } | null = null;
  $effect(() => {
    const c = chart;
    const lit = shownView.style === "true";
    if (!c || c.light || !ctx.session.galaxyLight || !(lit || (!turned && (c.assembly?.stellar_halo_msun ?? 0) > 0))) return;
    const g = gen;
    if (lightFor?.chart === c && lightFor.lit === lit) return;
    lightFor = { chart: c, lit };
    const ed = untrack(() => preview);
    void ctx.session.galaxyLight(c, ed ?? undefined, !lit).then((l) => {
      if (!l || g !== gen || chart !== c) return;
      chart = { ...c, light: l };
    });
  });
  // AM1: where its turning is, read once for each galaxy and its edits, behind the chart.
  let spin = $state.raw<GalaxySpin | null>(null);
  let spinFor = "";
  $effect(() => {
    const c = chart;
    if (!c?.assembly || !ctx.session.galaxySpin) return;
    const ed = preview;
    const key = `${c.halo}|${JSON.stringify(ed ?? c.edits)}`;
    if (spinFor === key) return;
    spinFor = key;
    spin = null;
    void ctx.session.galaxySpin(c, ed ?? undefined).then((x) => {
      if (spinFor === key) spin = x;
    });
  });
  const turns = $derived(spin && chart ? spinWords(spin, Math.round(Number(PRESENT_S) * (chart.at_gyr / chart.now_gyr))) : null);
  // How its dwarfs and torn stars move: read once for each galaxy and its edits, behind its light, for True to play.
  let motionFor = "";
  $effect(() => {
    const c = chart;
    if (!c?.light || shownView.style !== "true" || !ctx.session.galaxyMotion) return;
    const ed = preview;
    const key = `${c.halo}|${JSON.stringify(ed ?? c.edits)}`;
    if (motionFor === key) return;
    motionFor = key;
    motion = null;
    tails = null;
    void ctx.session.galaxyTails?.(c, TAILS.over_msun, ed ?? undefined).then((x) => {
      if (motionFor === key) tails = x;
    });
    void ctx.session.galaxyMotion(c, MOTION.over_msun, ed ?? undefined).then((m) => {
      if (motionFor === key) motion = m;
    });
  });
  // The way on in (UR5b): where the campaign's own system stands in our galaxy, which the wheel closes on, and, once it is
  // coming in, the stars that place's sky has, each where it is. Asked for through the one want list.
  let way = $state.raw<WayPlace | null>(null);
  let wayStars = $state.raw<WayStars | null>(null);
  let nearing = $state(false);
  const goesIn = $derived(!!ctx.picture && !!scene.system && !!chart?.home);
  $effect(() => {
    const sys = scene.system;
    void ctx.workspace.revision;
    if (!goesIn) return;
    const asked = ctx.session.want(`way:place:${sys}`, 1, () => wayPlace(ctx.session, sys));
    void asked.answer.then((p) => p && (way = p));
    return asked.drop;
  });
  $effect(() => {
    const [sys, at] = [scene.system, way];
    if (!goesIn || shownView.style !== "true" || !nearing || !at || untrack(() => wayStars)) return;
    const asked = ctx.session.want(`way:stars:${sys}`, 2, () => readWayStars(ctx.session, sys, at, null, 1));
    void asked.answer.then((s) => s && (wayStars = s)).catch(() => {});
    return asked.drop;
  });
  const wayIn = $derived(way ? { address: scene.system, kpc: way.pc.map((x) => x / 1e3) as [number, number, number] } : null);
  const follows = $derived(shownView.style === "true" && !!motion?.satellites.length);
  /** The moment shown, whole seconds from the origin (the chart's now is the present itself). At rest it is the chart's own
   * date, where a galaxy it collides with, or what that left, is there then: that picture is drawn as a moment of the play. */
  const momentOf = (gyr: number) => Math.round(Number(PRESENT_S) * (gyr / chart!.now_gyr));
  const moment = $derived(!chart ? null : playing !== null ? momentOf(playing) : motion ? restMoment(tails, momentOf(chart.at_gyr)) : null);
  function chooseHalo(h: HaloKey) {
    if (h === halo) return;
    playing = null;
    resting = false;
    picked = null;
    at = null;
    preview = null;
    halo = h;
  }

  // The place line: this galaxy is the place in view. Nothing is placed in it below yet (systems join with GH).
  let root = $state<HTMLDivElement | null>(null);
  // A catalogued galaxy (home is one) goes by the name it was given; the reference galaxies are kinds, not places.
  let given = $state.raw<GalaxyNames>({});
  $effect(() => {
    void ctx.workspace.revision;
    void ctx.session.galaxyNames().then((n) => (given = n));
  });
  let homeHalo = $state<string | null>(null);
  $effect(() => {
    if (chart?.home) homeHalo = chart.home.halo;
  });
  const addressOf = (h: string) => (cellHalo(h) ? h : h === "home" ? homeHalo : null);
  const galaxyName = (h: string) => (addressOf(h) ? galaxyLabel(addressOf(h)!, given, homeHalo) : (NAMED_HALOES.find((n) => n.key === h)?.label ?? galaxyLabel(h)));
  const nameable = $derived(canNameGalaxy(ctx.session, ctx.workspace) ? addressOf(halo) : null);
  $effect(() => {
    const h = halo;
    if (root) announcePlace(root, { scale: "galaxy", id: h, name: galaxyName(h) });
  });

  const W = 520;
  // The page, zoomed and slid by the wheel and the hand (UR4e): how wide it is, kpc, and what is in its middle.
  const KPC_M = constant("pc") * 1e3;
  const pageKpc = $derived(chart ? W / discFrame(W, W, chart).k : 0);
  let zoomed = $state(1);
  let slid = $state.raw<[number, number]>([0, 0]);
  const f = $derived.by(() => {
    if (!chart) return null;
    const d = discFrame(W, W, chart);
    const k = d.k * zoomed;
    return { ...d, k, cx: d.cx - slid[0] * k, cy: d.cy + slid[1] * k };
  });
  let pageEl = $state<HTMLElement | undefined>();
  /** Going in, the page closes on the campaign's own place, as far as the star map (UR5b). */
  const GOES_IN = LEVEL_WIDTHS.find((l) => l.level === "galaxy")!.down! * 1e3;
  const inTo = $derived(goesIn && !turned ? wayIn : null);
  const GOES_UP = LEVEL_WIDTHS.find((l) => l.level === "galaxy")!.up! * 1e3;
  $effect(() => {
    const [el, front] = [pageEl, ctx.picture as LevelPicture | undefined];
    if (turned || !el || !front || !chart) return;
    return untrack(() => {
      const p = front.page(el, {
        level: "galaxy",
        frame: () => (chart?.home && chart.at_gyr >= chart.now_gyr - 1e-6 ? { home: [0, 0, 0], m_per_unit: KPC_M } : null),
        goal: () => (inTo ? [inTo.kpc[0], inTo.kpc[1], 0] : null),
        // Its middle comes back to the galaxy's as it goes, so the galaxies round it are met about ours.
        arrive: ({ eye, look }) => ((zoomed = pageKpc / (Math.hypot(eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]) * 1e3)), (slid = [look[0] * 1e3, look[1] * 1e3])),
        hand: pageHand({ width: () => pageKpc / zoomed, at: () => slid, put: (w, at) => ((zoomed = pageKpc / w), (slid = at)), least: () => (inTo ? GOES_IN * 0.9 : pageKpc / 8), home: () => (inTo ? { at: [inTo.kpc[0], inTo.kpc[1]], by: GOES_IN } : null), widest: () => Math.max(pageKpc, chart?.home ? GOES_UP * 1.1 : 0) }),
        drawn: () => tick(),
      });
      return () => p.dispose();
    });
  });
  // The stars other galaxies lost here, on streams and shells: on the disc in its own frame, and whole beside it.
  const torn = $derived(chart?.light ? tornStars(chart.light.children ?? []) : null);
  const tornOnDisc = $derived(torn && f ? tornPaths(torn, "above", f) : null);
  const shades = $derived(chart ? ringShades(chart.rings, layer) : []);
  const tNow = $derived(chart ? chart.at_gyr : 13.8);
  const green = $derived(chart ? greenAt(chart, tNow) : null);
  const ring = $derived(chart && picked !== null ? chart.rings[picked] : null);
  // The galaxy as it was at the chosen time (the history point at or before it).
  const then = $derived.by(() => {
    if (!chart) return null;
    let s = chart.history[0] ?? chart.now;
    for (const h of chart.history) if (h.t_gyr <= chart.at_gyr + 1e-9) s = h;
    return chart.at_gyr >= chart.now_gyr - 1e-6 ? chart.now : s;
  });
  const sunRing = $derived(chart ? ringAt(chart.rings, chart.sun_radius_kpc) : -1);

  // The one frame (UF1): the card opens on a pick and closes to a tab; the frame is handed the words, the scale, the
  // time and Home through the workspace.
  let cardOpen = $state(!onPhone());
  let picW = $state(0);
  let picH = $state(0);
  // The card opens on a pick. On a phone it is a sheet over the picture, so only a press opens it, never the level's own
  // first pick.
  $effect(() => {
    void picked;
    if (!onPhone()) cardOpen = true;
  });
  // Metres one pixel spans on the face-on chart: the square drawing sits in the picture's shorter side. A turned disc's
  // camera says nothing of its scale yet, so there is no bar there.
  const mPerPx = $derived(chart && f && !turned && picW > 0 && picH > 0 ? (constant("pc") * 1e3 * W) / (f.k * Math.min(picW, picH - 24)) : null);
  const marks = $derived.by((): FrameMark[] => {
    if (!chart) return [];
    const ms: FrameMark[] = chart.epochs.map((e) => ({ t: 10 ** e.log10_yr / 1e9, label: e.name, kind: "era" as const })).filter((m) => m.t >= chart!.t_start_gyr && m.t < chart!.now_gyr - 0.05);
    for (const e of chart.events) if (e.kind === "merger" || e.kind === "starburst") ms.push({ t: e.t_myr / 1000, label: e.kind === "merger" ? "Merger" : "Starburst", kind: "event", authored: e.id.startsWith("edit/") });
    ms.push({ t: chart.now_gyr, label: "Now", kind: "now" });
    return ms;
  });
  const frameWords = $derived(
    chart
      ? `${galaxyName(halo)}, ${frameDate(chart.at_gyr, "gyr")}: a ${MORPHOLOGY_WORDS[chart.morphology] ?? chart.morphology} grown from the universe's seed, rings shaded by ${LAYER_WORDS[layer].label.toLowerCase()}.`
      : failed
        ? "The galaxy could not be charted."
        : "Growing the galaxy from the universe's seed.",
  );
  $effect(() => {
    const c = chart;
    const ws = ctx.workspace;
    ws.frame = {
      words: frameWords,
      refining: busy,
      m_per_px: mPerPx,
      time: c
        ? {
            at: c.at_gyr,
            min: Math.ceil(c.t_start_gyr * 10) / 10,
            max: c.now_gyr,
            unit: "gyr",
            marks,
            rates: [0.1, 0.5, 2],
            run: follows ? pace : 0.5,
            busy,
            // Play is read only from Web to Galaxy (17.5): where the free ruler is not offered, the bar only shows where now sits.
            readOnly: !!ws.desk && !partShows("ruler", ws.desk),
            go: (t: number) => {
              const to = Math.round(Math.min(c.now_gyr, Math.max(Math.ceil(c.t_start_gyr * 10) / 10, t)) * 1000) / 1000;
              if (playing !== null && to === at && !busy) playing = null;
              else resting = playing !== null;
              at = to;
            },
            ...(follows
              ? {
                  paces: PACES,
                  pace: (r: number) => (pace = r),
                  // Pressed at today, it plays the last few billion years up to it.
                  again: Math.max(c.t_start_gyr, c.now_gyr - 3),
                  follow: (t: number) => {
                    playing = t;
                    resting = false;
                    if (!busy && Math.abs(t - c.at_gyr) > (pictureTime.held() ? BEHIND_HELD : BEHIND)) at = Math.round(t * 1000) / 1000;
                  },
                }
              : {}),
          }
        : null,
      home: () => {
        if (chart) picked = ringAt(chart.rings, chart.sun_radius_kpc);
        cardOpen = !onPhone();
      },
    };
  });
  $effect(() => () => {
    ctx.workspace.frame = null;
  });

  // History curves.
  const HW = 880;
  const HH = 150;
  const ax = $derived(chart ? cosmicAxis(0, chart.now_gyr, HW, 10) : null);
  const curves = $derived.by(() => {
    if (!chart || !ax) return [];
    const series: { id: string; label: string; v: (s: GalaxyChart["now"]) => number }[] = [
      { id: "stars", label: "stars", v: (s) => s.stars },
      { id: "gas", label: "gas", v: (s) => s.gas },
      { id: "sfr", label: "star formation", v: (s) => s.sfr },
    ];
    const c = chart;
    return series.map((s) => {
      const cur = logCurve(c.history.map((h) => ({ t: h.t_gyr, v: s.v(h) })), ax, 22, HH - 44);
      // The galaxy as grown, before the inked edits: a ghost on the same scale.
      const was = c.compare?.curves.find((k) => k.name === s.id);
      const ghost = was ? logCurve(was.t_gyr.map((t, i) => ({ t, v: was.before[i]! })), ax, 22, HH - 44, cur).d : "";
      return { ...s, ...cur, ghost };
    });
  });
  const ticks = $derived(chart && ax ? epochTicks(chart.epochs, ax).filter((t, i, a) => i === 0 || t.x - a[i - 1]!.x > 40) : []);
  const reached = $derived.by(() => {
    if (!chart || !ring) return null;
    const b = chart.green_bands.find((g) => g.habitable && ring.radius_kpc >= g.habitable[0] && ring.radius_kpc <= g.habitable[1]);
    return b ? b.t_gyr : null;
  });
  const gyr = (t: number) => `${t.toFixed(t < 1 ? 2 : 1)} Gyr`;
  // GH3's assembly read-out: a member's address shortened to its last part, ratios in plain words.
  const shortAddress = (a: string) => a.split("/").at(-1)!.replace(/^prog:/, "progenitor ");
  const fewer = (r: number) => (r >= 1 ? `${r.toFixed(1)} times as rich` : `${(1 / r).toFixed(r > 0.1 ? 1 : 0)} times poorer`);
  // Marks grouped by kind at the chart's time: a grown galaxy carries well over a thousand.
  function markKinds(marks: readonly GalaxyMark[], t: number) {
    const by = new Map<string, { kind: string; n: number; live: number; strongest: number; first: number; by: Set<string> }>();
    for (const m of marks) {
      const k = by.get(m.kind) ?? { kind: m.kind, n: 0, live: 0, strongest: 0, first: Infinity, by: new Set<string>() };
      const now = markStrengthAt(m, t);
      k.n += 1;
      if (now >= 0.02) (k.live += 1), (k.strongest = Math.max(k.strongest, now));
      k.first = Math.min(k.first, m.began_gyr);
      k.by.add(m.caused_by);
      by.set(m.kind, k);
    }
    return [...by.values()].map((k) => ({ ...k, culprits: k.by.size })).sort((a, b) => b.live - a.live || b.n - a.n || a.kind.localeCompare(b.kind));
  }
  // GH8: the latest leading arm made by the chart's time, in words.
  // When this galaxy's history made a leading arm strong enough to be seen (Gyr), for a test or a GM to scrub to.
  const seenArms = $derived((chart?.assembly?.marks ?? []).filter((m) => m.kind === "leading_arm" && m.strength >= LEADING_ARM_SEEN).map((m) => Math.round(m.began_gyr * 100) / 100).join(" "));
  const lead = $derived(chart?.assembly ? leadingArmWords(chart.assembly.marks, chart.at_gyr, markStrengthAt) : null);
  const MARK_WORDS: Record<string, string> = {
    warp: "Warped edge",
    ripples: "Ripples",
    tilt: "Tilted outer disc",
    thick_disc: "Thickened disc",
    driven_arms: "Driven arms",
    leading_arm: "Leading arm (wound against the spin)",
    ring: "Collision ring",
    burst_knots: "Knots of new stars",
    lopsided: "Lopsided disc",
    gas_trail: "Gas trail",
    warm_side: "Warm side of the hot halo",
    fresh_gas: "Fresh gas",
  };
  const CRITERIA: { key: keyof NonNullable<GalaxyChart["place"]>["green"]; words: string }[] = [
    { key: "metals_enough", words: "enough metals for rocky worlds" },
    { key: "metals_not_too_many", words: "not so metal-rich that migrating giants dominate" },
    { key: "few_supernovae", words: "few sterilising supernovae nearby" },
    { key: "few_passages", words: "few close stellar passes" },
    { key: "few_bursts", words: "few gamma-ray bursts" },
    { key: "nucleus_quiet", words: "the central black hole quiet enough" },
    { key: "quiet_long_enough", words: "quiet long enough for complex life" },
  ];
</script>

<div class="gal" data-galaxy={chart?.halo ?? ""} data-morphology={chart?.morphology ?? ""} data-leading-seen={seenArms} bind:this={root}>
  <!-- The picture (the one frame, UF1): the disc fills the stage; everything said about it is in the card. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (the page takes + and − here) -->
  <div class="picture" class:page={!turned} tabindex={turned ? undefined : 0} bind:this={pageEl} bind:clientWidth={picW} bind:clientHeight={picH}>
    {#if failed}
      <p class="note" role="alert">Could not chart the galaxy: {failed}</p>
    {:else if chart && f}
      <div class="disc">
        {#if turned}
            <div class="frame3d">
              {#snippet turnedDisc(band: string, base: boolean)}<Galaxy3D {shades} green={green?.habitable ?? null} picture={viewed.composite ? null : ((ctx.picture as LevelPicture | undefined) ?? null)} chart={chart!} place={goesIn && !viewed.composite ? wayIn : null} stars={goesIn && nearing && shownView.style === "true" ? wayStars : null} onnear={() => (nearing = true)} {motion} {tails} {moment} running={playing !== null} wire={shownView.style === "wireframe" ? shownView.wire : null} look={shownView.style === "true" ? "true" : "3d"} {band} telescope={viewed.lens.id === TELESCOPE_LENS} multi={shownView.camera.mode === "multi"} hidden={ctx.workspace.view?.hidden} seen={shownView.seen} hud={base && shownView.hud} names={base && namesOn} sunPath={base && sunPathOn} edges={base && edgesOn} reframe={shownView.framed} onturned={() => ctx.workspace.turned?.()} onport={base ? onport : undefined} exposure={shownView.style === "true" ? exposureScale(shownView.camera, metered?.auto_s, metered?.eye_scale) : 1} grade={shownView.grade} onmetered={base ? (m) => ((metered = m), (ctx.workspace.metered = m)) : undefined} />{/snippet}
              {#if viewed.composite}
                <!-- Composite (XO17): the galaxy drawn once per band and laid into one picture. -->
                <CompositeStack layers={viewed.layers} dark={shownView.style === "true" ? true : undefined}>{#snippet children(band, base)}{@render turnedDisc(band, base)}{/snippet}</CompositeStack>
              {:else}
                {@render turnedDisc(shownView.band, true)}
              {/if}
            </div>
          {:else}
          <svg viewBox="0 0 {W} {W}" role="img" aria-label="The galaxy face-on at {gyr(chart.at_gyr)}: {chart.rings.length} rings shaded by {LAYER_WORDS[layer].label.toLowerCase()}, {chart.arms.length} arms, the green band{green?.habitable ? ` from ${green.habitable[0].toFixed(1)} to ${green.habitable[1].toFixed(1)} kpc` : ' absent'}">
            {#each chart.rings as g, i (i)}
              <circle class="ring" cx={f.cx} cy={f.cy} r={((g.inner_kpc + g.outer_kpc) / 2) * f.k} stroke-width={Math.max(1, (g.outer_kpc - g.inner_kpc) * f.k)} style="stroke-opacity: {0.06 + shades[i]! * 0.6}" onclick={() => ((picked = i), (cardOpen = true))} role="presentation"><title>Ring {i + 1}: {g.radius_kpc.toFixed(1)} kpc</title></circle>
            {/each}
            {#if green?.habitable}
              <circle class="green" cx={f.cx} cy={f.cy} r={((green.habitable[0] + green.habitable[1]) / 2) * f.k} stroke-width={(green.habitable[1] - green.habitable[0]) * f.k} />
              {#each green.habitable as edge, i (i)}<circle class="greenedge" cx={f.cx} cy={f.cy} r={edge * f.k} />{/each}
            {/if}
            {#each chart.arms as a, i (i)}<path class="arm" d={armPath(a, f)} style="stroke-width: {1 + (chart.arm_strengths?.[i] ?? chart.arm_contrast) * 4}" />{/each}
            <GalaxyScars {chart} frame={f} />
            {#if torn}<TornStars marks={tornOnDisc!} />{/if}
            {#if chart.barred}<line class="barline" x1={f.cx - chart.disc_kpc * f.k} y1={f.cy} x2={f.cx + chart.disc_kpc * f.k} y2={f.cy} />{/if}
            {#if edgesOn}{#each chart.rings.filter((g, i) => i % 4 === 3 && g.inner_kpc < f.outer_kpc) as g, i (i)}<circle class="hud-edge" cx={f.cx} cy={f.cy} r={g.outer_kpc * f.k} data-hud-edge />{/each}{/if}
            {#if sunPathOn && chart.sun_radius_kpc > 0}<circle class="hud-sun" cx={f.cx} cy={f.cy} r={chart.sun_radius_kpc * f.k} data-hud-sun><title>The Sun's orbit round the centre, {chart.sun_radius_kpc.toFixed(1)} kpc</title></circle>{/if}
            <circle class="sun" cx={f.cx + chart.sun_radius_kpc * f.k} cy={f.cy} r="4"><title>Where the disc's stars and dust are most like the Sun's surroundings</title></circle>
            {#if inTo}
              {@const [x, y] = [f.cx + inTo.kpc[0] * f.k, f.cy - inTo.kpc[1] * f.k]}
              <g class="place" data-place-mark><circle cx={x} cy={y} r="8"><title>Your systems</title></circle>{#if W / f.k < 12}<text x={x + 13} y={y + 4}>Your systems</text>{/if}</g>
            {/if}
            {#if ring}<circle class="pick" cx={f.cx} cy={f.cy} r={ring.radius_kpc * f.k} />{/if}
            <circle class="core" cx={f.cx} cy={f.cy} r="3" />
            {#if namesOn}
              {#each discNames(chart.sun_radius_kpc) as n (n.id)}<text class="disc-name" x={f.cx + n.kpc * f.k + 8} y={f.cy - 6} data-galaxy-name={n.id}>{n.name}</text>{/each}
            {/if}
          </svg>
          {/if}
      </div>
    {:else}
      <p class="note">Growing the galaxy from the universe's seed…</p>
    {/if}
  </div>

  <div class="card-at">
    <InfoPanel kind="Galaxy" name={galaxyName(halo)} open={cardOpen} onopen={(o) => (cardOpen = o)}>
      {#if nameable}<GalaxyName name={galaxyName(halo)} given={!!given[nameable]} onname={(t) => nameGalaxy(ctx.session, ctx.workspace, nameable!, t, given, homeHalo)} />{/if}
      <div class="pickers">
        <label>Galaxy
          <select value={halo} onchange={(e) => chooseHalo(e.currentTarget.value as HaloKey)} data-halo>
            {#each NAMED_HALOES as h (h.key)}<option value={h.key}>{h.key === "home" ? galaxyName("home") : h.label}</option>{/each}
            {#if catalogued}<option value={halo}>{given[halo] ?? `Halo ${catalogued.key} of cell ${catalogued.cell.join(".")}`} (cluster map)</option>{/if}
          </select>
        </label>
        <div class="seg" role="group" aria-label="Shade the rings by">
          {#each Object.entries(LAYER_WORDS) as [id, w] (id)}<button type="button" class:on={layer === id} aria-pressed={layer === id} onclick={() => (layer = id as RingLayer)} data-layer={id}>{w.label}</button>{/each}
        </div>
      </div>
      {#if chart && f && !failed}
        <p class="stamps"><span class="stamp">grown, not prebaked</span>{#if chart.edits.length}<span class="stamp authored" data-inked>history inked by the GM</span>{/if}</p>
      <p class="lede">
          {#if then && chart.at_gyr < chart.now_gyr - 1e-6}
            At {gyr(chart.at_gyr)} after the Big Bang: {sci(then.stars)} solar masses of stars, forming {sci(then.sfr)} a year, with {sci(then.gas)} of gas. Today it is a {MORPHOLOGY_WORDS[chart.morphology] ?? chart.morphology}.
          {:else}
            A {MORPHOLOGY_WORDS[chart.morphology] ?? chart.morphology} of {sci(chart.now.stars)} solar masses of stars, forming {sci(chart.now.sfr)} a year;
            {sci(chart.core_collapse_per_century)} core-collapse and {sci(chart.ia_per_century)} white-dwarf supernovae a century. Shown today, {gyr(chart.at_gyr)} after the Big Bang.
          {/if}
        </p>
        {#if chart.compare}
          <p class="lede" data-compare>
            {#if chart.compare.first_change_gyr !== null}
              The inked history changes this galaxy from {gyr(chart.compare.first_change_gyr)} on; everything before is as grown.
              {chart.compare.morphology[0] !== chart.compare.morphology[1] ? `It was a ${MORPHOLOGY_WORDS[chart.compare.morphology[0]] ?? chart.compare.morphology[0]}; now it is a ${MORPHOLOGY_WORDS[chart.compare.morphology[1]] ?? chart.compare.morphology[1]}.` : `It is still a ${MORPHOLOGY_WORDS[chart.morphology] ?? chart.morphology}.`}
              Stars today {sci(chart.compare.curves.find((c) => c.name === "stars")?.before.at(-1) ?? 0)} → {sci(chart.now.stars)} M☉.
            {:else}
              The inked edits change nothing in this galaxy's history.
            {/if}
          </p>
        {/if}
        <p class="hint">{LAYER_WORDS[layer].legend}. Arms in ink; the green band{green?.habitable ? "" : " (none at this time)"} where simple life could start; the dot where its stars and dust are most like the Sun's surroundings. {#if chart.assembly?.marks.length}The dashed outline, accent rings and knots are scars from passing and merging galaxies at this time.{" "}{/if}Pick a ring for its ledger.</p>
      {#if ring}
  <section class="ledger" aria-label="Ring {picked! + 1}" data-ring={picked}>
            <h3>Ring {picked! + 1}{picked === sunRing ? " · at the Sun's distance" : ""}</h3>
            <label class="ringpick">Ring
              <select value={picked} onchange={(e) => (picked = Number(e.currentTarget.value))} data-ring-pick>
                {#each chart.rings as g, i (i)}<option value={i}>{i + 1}: {g.radius_kpc.toFixed(1)} kpc{i === sunRing ? " (Sun's distance)" : ""}</option>{/each}
              </select>
            </label>
            <div class="row"><span>Distance from centre</span><span class="v">{ring.radius_kpc.toFixed(2)} kpc</span></div>
            <div class="row"><span>Iron, relative to the Sun</span><span class="v">{dex(ring.abundances.fe)}</span></div>
            {#each ["alpha", "cn", "r", "k40"] as const as gk (gk)}
              <div class="row"><span>{GROUP_WORDS[gk as Group]}</span><span class="v">{timesSun(ring.abundances[gk as Group])}</span></div>
            {/each}
            <h4>What died here</h4>
            <div class="row"><span>Massive-star deaths (core collapse)</span><span class="v">{sci(ring.deaths.core_collapse)}</span></div>
            <div class="row"><span>White-dwarf blasts (type Ia)</span><span class="v">{sci(ring.deaths.type_ia)}</span></div>
            <div class="row"><span>Neutron-star mergers</span><span class="v">{ring.deaths.neutron_star_mergers.toLocaleString("en-GB")}</span></div>
            <div class="row"><span>Gas returned by dying giants</span><span class="v">{sci(ring.deaths.agb_returned)} M☉</span></div>
            {#if chart.place}
              {@const l = chart.place.local}
              <h4>Conditions at {gyr(l.place.t_gyr)}</h4>
              <div class="row"><span>Star systems per cubic parsec</span><span class="v">{sci(l.systems_pc3)}</span></div>
              <div class="row"><span>Sterilising supernovae nearby, per Gyr</span><span class="v">{sci(l.sterilising_per_gyr)}</span></div>
              <div class="row"><span>Close stellar passes, per Myr</span><span class="v">{sci(l.encounters_per_myr)}</span></div>
              <div class="row"><span>Lethal gamma-ray bursts, per Gyr</span><span class="v">{sci(l.grb_per_gyr)}</span></div>
              <div class="row"><span>Carbon to oxygen</span><span class="v">{l.c_o.toFixed(2)}</span></div>
              <p class="verdict" data-green={chart.place.green.complex ? "complex" : chart.place.green.habitable ? "habitable" : "no"}>
                {chart.place.green.complex ? "Green: complex life has had time here." : chart.place.green.habitable ? "Green for simple life; not yet quiet long enough for complex life." : "Not green here at this time."}
              </p>
              <ul class="crit">{#each CRITERIA as c (c.key)}<li class:fail={!chart.place.green[c.key]}>{chart.place.green[c.key] ? "✓" : "✗"} {c.words}</li>{/each}</ul>
              {#if reached !== null}<p class="hint">The green band first reached this ring at {gyr(reached)}.</p>{/if}
            {/if}
          </section>
        {/if}
        <GalaxyEdgeOn {chart} width={W} />
        {#if torn}<GalaxyTorn {chart} {torn} />{/if}
        <section aria-label="History" class="hist">
          <h4>History, on cosmic time</h4>
          {#if ax}
            <svg viewBox="0 0 {HW} {HH}" class="curves" role="img" aria-label="Stars, gas and star formation over {gyr(chart.now_gyr)}">
              {#each ticks as t (t.e.id)}<line class="tick" class:spec={t.e.speculative} x1={t.x} x2={t.x} y1="14" y2={HH - 18}><title>{t.e.name}: {t.e.why}</title></line><text class="tlabel" x={t.x + 2} y="11">{t.e.name}</text>{/each}
              {#each chart.active_nuclei as [t, m], i (i)}<circle class="agn" cx={ax.x(t)} cy={HH - 22} r="3"><title>Active nucleus at {gyr(t)}: the black hole gained {sci(m)} M☉</title></circle>{/each}
              <line class="nowline" x1={ax.x(chart.at_gyr)} x2={ax.x(chart.at_gyr)} y1="14" y2={HH - 18} />
              {#each curves as c (c.id)}{#if c.ghost}<path class="ghost {c.id}" d={c.ghost}><title>{c.label} as grown, before the inked history</title></path>{/if}{/each}
              {#each chart.events.filter((e) => e.kind === "merger" || e.kind === "starburst") as e (e.id)}
                {@const x = ax.x(e.t_myr / 1000)}
                <path class="mark {e.kind}" class:inked={e.id.startsWith("edit/")} d="M{x} {HH - 30} l5 6 l-5 6 l-5 -6 z" data-event={e.id}><title>{e.kind === "merger" ? "Merger" : "Starburst"} at {gyr(e.t_myr / 1000)}{e.id.startsWith("edit/") ? " (inked by the GM)" : ""}</title></path>
              {/each}
              {#each curves as c (c.id)}{#if c.d}<path class="curve {c.id}" d={c.d}><title>{c.label}, log scale 10^{c.lo} to 10^{c.hi}</title></path>{/if}{/each}
              <text class="axis" x="10" y={HH - 4}>Big Bang</text>
              <text class="axis end" x={HW - 10} y={HH - 4}>{gyr(chart.now_gyr)}</text>
            </svg>
            <p class="hint key"><span class="sw stars"></span> stars <span class="sw gas"></span> gas <span class="sw sfr"></span> star formation (each on its own log scale, three decades tall) · dots: active-nucleus episodes · diamonds: mergers (filled when inked) · ticks: cosmic epochs{chart.compare ? " · faint: as grown, before the inked history" : ""}</p>
          {/if}
          <p class="hint">Model: {chart.model.join("; ")}.</p>
        </section>
        {#if chart.assembly}
          {@const a = chart.assembly}
          {@const share = chart.now.stars > 0 ? a.exsitu_msun / chart.now.stars : 0}
          <section aria-label="Built from other galaxies" class="built" data-assembly>
            <h4>Built from other galaxies</h4>
            <p class="hint">What {a.members} smaller galaxies brought by {gyr(chart.now_gyr)}: {a.merged} merged into this one and {a.torn_apart} were torn apart on the way in.</p>
            <div class="row" data-exsitu><span>Stars not born here</span><span class="v">{sci(a.exsitu_msun)} M☉{share > 0 ? ` · ${(share * 100).toFixed(share < 0.1 ? 1 : 0)}% of all stars` : ""}</span></div>
            <div class="row" data-stellar-halo><span>Stellar halo (stars torn off passing galaxies)</span><span class="v" title="Stripped by tides as each satellite fell in, left as streams, shells or mixed remains (GH4)">{sci(a.stellar_halo_msun)} M☉</span></div>
            {#if chart.now.z_gas > 0 && a.stellar_halo_z > 0}<div class="row"><span>Halo stars' metals, against the gas now</span><span class="v">{fewer(a.stellar_halo_z / chart.now.z_gas)}</span></div>{/if}
            <div class="row"><span>Thick disc (stars heated by the collisions)</span><span class="v">{sci(a.thick_disc_msun)} M☉</span></div>
            {#if a.biggest}<div class="row" data-biggest><span>Gave the most</span><span class="v" title={a.biggest}>{shortAddress(a.biggest)} · {(a.biggest_share * 100).toFixed(0)}% of the stars not born here</span></div>{/if}
            {#if turns}
              <div class="row" data-turning><span>Angular momentum (how much it turns)</span><span class="v" title="Added up from every galaxy and gas cloud that fell in: what their orbits lose, this galaxy's halo gains{turns.halo === null ? "" : `. The halo's spin is ${sayNumber(turns.halo, 2)}; simulated haloes are mostly 0.02 to 0.06 (Bullock et al. 2001)`}">{turns.where}</span></div>
              {#if turns.leans}<div class="row" data-leans><span>Its disc turns</span><span class="v">{turns.leans}</span></div>{/if}
            {/if}
            {#if lead}
              <!-- GH8: arms trail by the disc's own rotation; a leading arm is the mark of a backwards pass, and it fades. -->
              <p class="lead-arm" class:faded={!lead.live} data-leading-arm={lead.live ? "showing" : "wound back"}>
                {lead.line}{lead.made > 1 ? ` (${lead.made} in this galaxy's history so far.)` : ""}
                <span class="hint">Rare: spirals trail, and no more than about 1 in 100 shows a leading arm (Iye, Tadaki and Fukumoto 2019).</span>
              </p>
            {/if}
            {#if a.marks.length}
              {@const kinds = markKinds(a.marks, chart.at_gyr)}
              <details data-mark-list>
                <summary>The marks collisions left: {a.marks.length} in all, {kinds.reduce((n, k) => n + k.live, 0)} still showing at {gyr(chart.at_gyr)}</summary>
                <ul class="marks">
                  {#each kinds as k (k.kind)}
                    <li data-mark={k.kind} class:faded={!k.live}>{MARK_WORDS[k.kind] ?? k.kind.replace(/_/g, " ")}: {k.n} from {k.culprits} galax{k.culprits === 1 ? "y" : "ies"}, the first at {gyr(k.first)}; {k.live ? `${k.live} still showing, the strongest at ${k.strongest.toFixed(2)}` : chart.at_gyr < k.first ? "none made yet" : "all faded by this time"}.</li>
                  {/each}
                </ul>
              </details>
            {/if}
          </section>
        {/if}
        <section aria-label="Ink history" class="ink" data-ink>
          <h4>Ink history</h4>
          <p class="hint" data-ink-keeps={keeps ? "campaign" : "preview"}>Rewrite this galaxy's past: each edit acts from its own time on, so what came before is untouched. {keeps ? "Inked into the campaign, and undone like any edit." : halo === "home" || catalogued ? "A preview: ink it on the Edit desk to keep it." : "A preview of a reference galaxy: nothing keeps it."}</p>
          <div class="inkform">
            <label>Event
              <select bind:value={inkKind} data-ink-kind>
                <option value="merger">A merger</option>
                <option value="starburst">A starburst</option>
                <option value="quiet_nucleus">A quiet nucleus</option>
              </select>
            </label>
            <label>{inkKind === "quiet_nucleus" ? "From" : "At"} <input type="number" min={Math.ceil(chart.t_start_gyr * 10) / 10} max={chart.now_gyr} step="0.1" bind:value={inkT} data-ink-t /> Gyr</label>
            {#if inkKind === "merger"}
              <label>Size
                <select bind:value={inkRatio} data-ink-ratio>
                  <option value={0.1}>minor (1 : 10)</option>
                  <option value={0.33}>major (1 : 3)</option>
                  <option value={1}>equal (1 : 1)</option>
                </select>
              </label>
            {:else if inkKind === "starburst"}
              <label>Gas into stars
                <select bind:value={inkGas}>
                  <option value={0.1}>10%</option>
                  <option value={0.3}>30%</option>
                  <option value={0.6}>60%</option>
                </select>
              </label>
            {:else}
              <label>To <input type="number" min={inkT} max={chart.now_gyr} step="0.1" bind:value={inkTo} /> Gyr</label>
            {/if}
            <button type="button" class="act" onclick={ink} data-ink-add>Ink it</button>
          </div>
          {#if edits.length}
            <ul class="edits">
              {#each edits as e, i (i)}<li data-edit={i}>{editWords(e, chart.mergers)} <button type="button" class="x" aria-label="Remove this edit" onclick={() => setEdits(edits.filter((_, j) => j !== i))}>✕</button></li>{/each}
            </ul>
            <button type="button" class="act" onclick={() => setEdits([])} data-ink-clear>Back to the galaxy as grown</button>
          {/if}
          {#if chart.mergers.length}
            <h4>The halo's own mergers</h4>
            <ul class="edits">
              {#each chart.mergers as mg (mg.index)}
                <li class:out={mg.removed} data-merger={mg.index}>{gyr(mg.t_gyr)}, {mg.ratio >= 0.25 ? "major" : "minor"} (1 : {Math.round(1 / mg.ratio)}) <button type="button" class="act small" onclick={() => setEdits(toggleRemoval(edits, mg.index))}>{mg.removed ? "Put back" : "Take out"}</button></li>
              {/each}
            </ul>
          {/if}
        </section>
      {/if}
    </InfoPanel>
  </div>
</div>

<style>
  .frame3d {
    position: absolute;
    inset: 0;
  }
  .built .marks { margin: 4px 0 0; padding-left: 18px; }
  .built .marks li.faded { color: var(--sse-ink-muted); }
  .built summary { cursor: pointer; }
  .stamp.authored {
    border-style: dashed;
  }
  .ghost {
    fill: none;
    stroke: var(--sse-ink-muted);
    stroke-width: 1;
    stroke-dasharray: 3 3;
    opacity: 0.7;
  }
  .mark {
    fill: var(--sse-ground);
    stroke: var(--sse-ink);
    stroke-width: 1.2;
  }
  .mark.inked {
    fill: var(--sse-accent);
    stroke: var(--sse-accent);
  }
  .ink {
    border-top: 1px solid var(--sse-rule);
    padding-top: 8px;
  }
  .inkform {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 16px;
    align-items: center;
  }
  .inkform input {
    font: inherit;
    width: 5em;
    min-height: 30px;
    background: var(--sse-ground);
    color: var(--sse-ink);
    border: 1px solid var(--sse-rule);
  }
  .act {
    font: inherit;
    min-height: 34px;
    padding: 0 12px;
    border: 1px solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .act.small {
    min-height: 26px;
    padding: 0 8px;
    margin-left: 8px;
  }
  .edits {
    list-style: none;
    padding: 0;
    margin: 6px 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .edits li.out {
    text-decoration: line-through;
    color: var(--sse-ink-muted);
  }
  .x {
    font: inherit;
    border: none;
    background: transparent;
    color: var(--sse-ink-muted);
    cursor: pointer;
    min-width: 28px;
    min-height: 28px;
  }
  /* The one frame (UF1): the picture fills the stage and the card lies over its right edge. */
  .gal {
    position: absolute;
    inset: 0;
    color: var(--sse-ink);
    font-size: 13px;
  }
  .picture {
    position: absolute;
    inset: 0;
  }
  .picture.page {
    overflow: hidden;
    touch-action: none;
    cursor: grab;
    outline-offset: -2px;
  }
  .picture > .note {
    padding: 24px 24px 24px 80px;
  }
  .pickers {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 8px;
  }
  .stamps {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0 0 6px;
  }
  .card-at section {
    margin-top: 10px;
  }
  label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  select {
    font: inherit;
    min-height: 34px;
    background: var(--sse-ground);
    color: var(--sse-ink);
    border: 1px solid var(--sse-rule);
  }
  .seg {
    display: inline-flex;
    flex-wrap: wrap;
  }
  .seg button {
    font: inherit;
    min-height: 34px;
    padding: 0 12px;
    border: 1px solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    margin-right: -1px;
    cursor: pointer;
  }
  .seg button.on {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  h3 {
    font-family: var(--sse-font-display, serif);
    font-size: 18px;
    font-weight: 600;
    margin: 0 0 6px;
  }
  h4 {
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    margin: 12px 0 4px;
    font-weight: 500;
  }
  .lede {
    margin: 0;
    flex-basis: 100%;
    font-size: 14px;
  }
  .stamp {
    border: 1.5px solid var(--sse-accent);
    color: var(--sse-accent-ink);
    font-size: 10px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    padding: 1px 6px;
  }
  .hint,
  .note {
    color: var(--sse-ink-muted);
    margin: 0;
  }
  .hint {
    font-size: 12px;
  }
  .disc {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .disc svg {
    width: 100%;
    height: calc(100% - 24px);
  }
  .ring {
    fill: none;
    stroke: var(--sse-ink);
    cursor: pointer;
  }
  .green {
    fill: none;
    stroke: var(--sse-accent);
    stroke-opacity: 0.1;
    pointer-events: none;
  }
  .greenedge {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.5;
    stroke-dasharray: 2 4;
    pointer-events: none;
  }
  .arm {
    fill: none;
    stroke: var(--sse-ink);
    stroke-opacity: 0.75;
    stroke-linecap: round;
    pointer-events: none;
  }
  .barline {
    stroke: var(--sse-ink);
    stroke-width: 6;
    stroke-linecap: round;
    stroke-opacity: 0.6;
  }
  /* The one HUD over the face-on page: thin, so the page stays the subject. */
  .disc-name {
    font-size: 12px;
    fill: var(--sse-ink);
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: 3px;
  }
  .hud-edge {
    fill: none;
    stroke: var(--sse-ink-muted);
    stroke-opacity: 0.35;
    stroke-width: 1;
    pointer-events: none;
  }
  .hud-sun {
    fill: none;
    stroke: var(--sse-ink);
    stroke-opacity: 0.55;
    stroke-width: 1;
    stroke-dasharray: 6 4;
    pointer-events: none;
  }
  .sun {
    fill: var(--sse-ground);
    stroke: var(--sse-ink);
    stroke-width: 1.5;
  }
  .pick {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 2;
    stroke-dasharray: 5 3;
    pointer-events: none;
  }
  .place circle {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.5;
  }
  .place text {
    fill: var(--sse-ink);
    font-family: var(--sse-font-display);
    font-style: italic;
    font-size: 14px;
  }
  .core {
    fill: var(--sse-ink);
  }
  .v {
    font-family: var(--sse-font-mono, monospace);
  }
  .ledger {
    background: var(--sse-panel-ground, var(--sse-ground));
    border: var(--sse-frame-width, 1px) solid var(--sse-frame-line, var(--sse-ink));
    box-shadow: var(--sse-frame-shadow, none);
    border-radius: var(--sse-frame-radius, 0);
    padding: 12px 16px;
  }
  .ringpick {
    margin-bottom: 6px;
  }
  .row {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding: 4px 0;
    border-bottom: 1px dotted var(--sse-rule);
  }
  .verdict {
    margin: 10px 0 4px;
    font-weight: 600;
  }
  .crit {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .crit .fail {
    color: var(--sse-accent-ink);
  }
  .curves {
    width: 100%;
    height: auto;
    border: 1px solid var(--sse-rule);
    background: var(--sse-chart-ground, transparent);
  }
  .curve {
    fill: none;
    stroke-width: 2;
  }
  .curve.stars {
    stroke: var(--sse-ink);
  }
  .curve.gas {
    stroke: var(--sse-ink-muted);
    stroke-dasharray: 5 3;
  }
  .curve.sfr {
    stroke: var(--sse-accent);
  }
  .tick {
    stroke: var(--sse-rule);
  }
  .tick.spec {
    stroke-dasharray: 2 3;
  }
  .nowline {
    stroke: var(--sse-accent);
    stroke-width: 1.5;
  }
  .agn {
    fill: var(--sse-accent);
  }
  svg text {
    fill: var(--sse-ink-muted);
    font-size: 10px;
  }
  .axis.end {
    text-anchor: end;
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .sw {
    display: inline-block;
    width: 18px;
    height: 0;
    border-top: 2px solid var(--sse-ink);
  }
  .sw.gas {
    border-top: 2px dashed var(--sse-ink-muted);
  }
  .sw.sfr {
    border-top-color: var(--sse-accent);
  }
  .lead-arm {
    margin: 6px 0;
  }
  .lead-arm.faded {
    color: var(--sse-ink-muted);
  }
  .lead-arm .hint {
    display: block;
  }
</style>
