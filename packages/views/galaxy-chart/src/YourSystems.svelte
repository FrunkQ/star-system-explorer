<!--
  Your systems (V3 gaps 17 and 39, U6 part 2b, part 1): every system in the campaign on one map, seen from above,
  where its own data puts it (a V3 starmap's positions), with a stalk for its height above or below the map. Resting
  the mouse on a system says what it holds (GM only: stars, planets, moons, minor bodies, ships and stations, life,
  anything remarkable) without opening it; a press opens it. A system with no place yet is listed beside the map,
  never put somewhere made up. Presentation only: the kernel's facts, read back once per system.
  LG1 (the Local galaxy, parity F1, F1a, F2): the map is drawn by LocalMap in every view style (Chart, 3D, True,
  Wireframe), with a depth stretch, square, hex or Traveller grids, the galaxy's own stars round a centre system (the
  kernel's `local_stars`), and on the GM's Edit desk SSE3's hand tools: move a system, set its depth, link two systems
  (the record's `set_link`), take a link away, and centre the map on a system.
  GZ18: the level is the one frame's, like every other: the map fills the picture and everything said or set about it is
  in the card over its right side. True draws the neighbourhood as light, with the Grand Zoom's own stars (LocalSky).
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { InfoPanel, onPhone } from "../../../chart-grammar/src/index.ts";
  import { type LevelPicture, type NearStar, wayPlace, type WayPlace } from "../../../renderer/src/index.ts";
  import { NamesHere } from "../../reference/src/index.ts";
  import { YOUR_SYSTEMS_CONTROLS } from "./controls.ts";
  import HomeCell from "./HomeCell.svelte";
  import ClosePasses from "./ClosePasses.svelte";
  import PlaceSystem from "./PlaceSystem.svelte";
  import { StarEngines } from "../../star-engines/src/index.ts";
  import LocalMap, { type MapSky, type MapStar, type MapSystem } from "./LocalMap.svelte";
  import { constant, exposureScale, longerWords, type CameraMetered, type ViewPort } from "../../../ui-contract/src/index.ts";
  import { assetId, keepAsset, listAssets, removeAsset, reviseAsset } from "../../../ui-contract/src/index.ts";
  import { LOCAL_REACHES_PC, MOTION_FRAMES, MOTION_SPANS_MYR, MOTION_SPAN_WORDS, motionOnMap, type MotionFrame, MAP_FADES, MAP_FADE_WORDS, MAP_GRIDS, MAP_GRID_WORDS, PARSEC_GRIDS, MAP_TURNS, bearingTo, mapDistance, parsecInUnit, readLocalStars, sayNumber, starOnMap, systemShort, type LocalStar, type LocalStars, type MapFade, type MapGrid, type ViewStyle } from "../../../ui-contract/src/index.ts";
  import { pathsOnMap, type StarEnginesRead } from "../../../ui-contract/src/index.ts";
  import { commitFields, drawAt, mapPointAt, nearestPlaced, pointNear, positionEdits, type MapPoint } from "../../../ui-contract/src/index.ts";
  import { AreaKey, Overlays, PEN_WORDS, Pencilled, penOf, penStyle, type Pen } from "../../../chart-grammar/src/index.ts";
  import { AREA_REACH_DEFAULT, areasFromHoldings, assignSlots, overlaySpecsOf, placeOnMap, reachInMapUnits, type AreaItem, type Holding, type ViewOverlay } from "../../../ui-contract/src/index.ts";
  import { DEFAULT_VIEW, gridLines, tableLandmarks, hudLayerOn, systemRoutes, viewOptions, type RecordLink, layoutSystems, placeHash, readCampaignSystems, mapScaleBar, summaryWords, systemSummary, type CampaignSystem, type Json, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";

  let { ctx, scene, onport }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json>; onport?: (p: ViewPort | null) => void } = $props();

  let listed = $state<CampaignSystem[] | null>(null);
  // The system whose names are open below its row (the names gallery block: read, and on Edit set the scheme).
  let naming = $state<string | null>(null);
  let failed = $state<string | null>(null);
  let gen = 0;
  // Read again when the campaign changes (a system adopted, a body added): the workspace's revision moves.
  $effect(() => {
    void ctx.workspace.revision;
    const g = ++gen;
    readCampaignSystems(ctx.session).then((r) => {
      if (g !== gen) return;
      if (!r.ok) return void ((failed = r.message), (listed = []));
      failed = null;
      listed = r.systems;
    });
    ctx.session.linksIn?.().then((r) => g === gen && (links = r.ok ? r.links : []));
  });
  // Routes between the campaign's systems: the record's links (HW1) between places in two of them.
  let links = $state<RecordLink[]>([]);
  // HUD (rule 12, one HUD design 19): the grid and the names, each with its own tick; routes and systems always show.
  const shown = $derived(viewOptions(YOUR_SYSTEMS_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW).shown);
  const hud = $derived(shown.hud);
  const style = $derived(shown.style as ViewStyle);
  const turn = $derived(MAP_TURNS[shown.seen]);
  const wireLook = $derived(((shown as { wire?: string }).wire ?? "lines") as "lines" | "vector" | "flat" | "flat-lit");
  // Bodies the shell has shown this session, by system: a system whose read-back holds no bodies (the campaign's
  // own, which lives in the shipped fixture, not the universe) still says what it holds once the chart has drawn it.
  let seen = $state<Record<string, SystemScene["subjects"]>>({});
  let ownSystem = $state<string | null>(null);
  $effect(() => {
    if (!scene.subjects.length) return;
    if (untrack(() => seen[scene.system]) !== scene.subjects) seen = { ...untrack(() => seen), [scene.system]: scene.subjects };
    if (scene.fixture) ownSystem = scene.system;
  });
  const filled = (x: CampaignSystem): CampaignSystem => {
    const s = !x.subjects.length ? seen[x.system] : undefined;
    return s ? { ...x, subjects: s, summary: systemSummary(s) } : x;
  };
  // The campaign's own system is on the chart but not always in the universe's list: it joins from the scene.
  const all = $derived.by<CampaignSystem[]>(() => {
    if (!listed) return [];
    const own = ownSystem ?? (scene.fixture ? scene.system : null);
    const rows = listed.map(filled);
    const mine = own && !rows.some((x) => x.system === own) && seen[own] ? [{ system: own, title: scene.fixture ? scene.title : "This campaign's own system", source: "campaign", position: null, unit: null, subjects: seen[own]!, summary: systemSummary(seen[own]!) }] : [];
    return [...mine, ...rows];
  });
  // Pencil and ink (SV3): on the GM's Edit and Play desks a system the table does not know is drawn in pencil (heard of:
  // an outline), on the map and in the list. Players never see pencil; Explore draws everything in ink.
  let pens = $state<Record<string, Pen>>({});
  let pgen = 0;
  $effect(() => {
    const addrs = all.map((x) => x.system);
    void ctx.workspace.revision;
    const gmDesk = ctx.session.seat.authority === "gm" && (ctx.workspace.desk === "build" || ctx.workspace.desk === "run");
    const g = ++pgen;
    if (!gmDesk || !addrs.length) return void (pens = {});
    void tableLandmarks(ctx.session, addrs).then((m) => {
      if (g === pgen) pens = Object.fromEntries(addrs.map((a) => [a, penOf(m.get(a))]));
    });
  });
  const penFor = (x: CampaignSystem): Pen => pens[x.system] ?? "ink";
  /** The campaign's own system opens as itself (an empty system in the link); the others by address. */
  const link = (x: CampaignSystem) => placeHash({ scale: "system", system: x.system === (ownSystem ?? "") ? "" : x.system });
  const S = 560;
  const MIN_SPAN = 10;
  // Add by hand (parity P5a): on the GM's Edit desk a system can be put at a point on the map, a listed one placed, or a
  // new one added at a bearing and distance from one already there. The kernel makes it; its place is one change.
  const canPlace = $derived(ctx.session.seat.authority === "gm" && ctx.workspace.mode === "edit");
  let placing = $state<{ what: "new" } | { what: "move"; system: string; title: string } | null>(null);
  let form = $state<{ at: MapPoint; near: { title: string; position: MapPoint } | null } | null>(null);
  let placedNote = $state<{ text: string; system: string | null } | null>(null);
  const round2 = (v: number) => Math.round(v * 100) / 100;
  function arm(p: typeof placing) {
    placing = p;
    form = null;
    placedNote = null;
  }
  async function drop(at: MapPoint): Promise<void> {
    const p = placing;
    if (!p) return;
    placing = null;
    if (p.what === "new") {
      const n = nearestPlaced(placed, at);
      form = { at, near: n && n.system.position ? { title: n.system.title, position: n.system.position } : null };
      return;
    }
    const before = all.find((x) => x.system === p.system)?.position ?? null;
    const to = before ? { ...at, z: before.z } : at;
    const r = await commitFields(ctx.session, ctx.workspace, { address: p.system, edits: positionEdits(to, unit, before), display: `${p.title} at ${round2(to.x)}, ${round2(to.y)}`, before_display: before ? `${p.title} where it was` : "not on the map" });
    placedNote = { text: r.status === "applied" ? `${p.title} ${before ? "moved" : "placed on the map"}. Undo takes it back.` : `Could not place ${p.title}: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "sent to the game master"}.`, system: null };
  }
  function nearHere(x: CampaignSystem) {
    if (!x.position) return;
    arm(null);
    form = { at: pointNear(x.position, 90, round2(laid.unitsPerPx * 60) || 1), near: { title: x.title, position: x.position } };
  }
  function placedOne(system: string, title: string, note: string, hash: string) {
    form = null;
    placedNote = { text: note, system };
    ctx.adopted?.([{ system, title }], note, hash);
  }
  function onkey(e: KeyboardEvent) {
    // Heard before the level's own Esc, which goes up one.
    if (e.key === "Escape" && (placing || linking)) (e.stopPropagation(), arm(null), (linking = null));
  }
  const routes = $derived(systemRoutes(links, all.map((x) => x.system)));
  // A lone system (or an empty map the GM is about to place on) is drawn in a frame at least this many units across.
  const laid = $derived(layoutSystems(all, S, 56, MIN_SPAN));
  const at = $derived(new Map(laid.marks.map((m) => [m.system, m])));
  const placed = $derived(all.filter((x) => at.has(x.system)));
  const unplaced = $derived(all.filter((x) => !at.has(x.system)));
  const unit = $derived(placed.find((x) => x.unit)?.unit ?? null);
  const ghostSay = (p: MapPoint) => {
    const n = nearestPlaced(placed, p);
    return n ? `${round2(n.distance)} ${unitWords} from ${n.system.title}, bearing ${Math.round(n.bearing_deg)}°` : `${round2(p.x)}, ${round2(p.y)} ${unitWords}`;
  };
  // Map layers (territory OV3 and OV4): a stacked pack's area layer, its holdings coloured out from each held system to
  // the layer's reach on this map, nearest held system winning where reaches meet. Shown when a pack declares one.
  const packs = $derived.by(() => {
    void ctx.workspace.revision;
    const st = ctx.session.stack();
    return [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown[];
  });
  const areaLayers = $derived(overlaySpecsOf(packs).filter((o) => o.areas));
  let layer = $state("");
  let holdings = $state<Holding[]>([]);
  let hgen = 0;
  $effect(() => {
    const id = layer;
    const root = all[0]?.system.split("/")[0];
    void ctx.workspace.revision;
    const g = ++hgen;
    if (!id || !root || !ctx.session.holdingsIn) return void (holdings = []);
    ctx.session.holdingsIn({ bounds: root, layer: id }).then((r) => g === hgen && (holdings = r.ok ? r.holdings : []));
  });
  const layerSpec = $derived(areaLayers.find((o) => o.id === layer) ?? null);
  const layerReach = $derived.by(() => {
    const b = layerSpec?.areas?.fill?.between_stars;
    return typeof b === "object" && b ? b.reach : AREA_REACH_DEFAULT;
  });
  const unitDerived = $derived(placed.find((x) => x.unit)?.unit ?? null);
  const reachMap = $derived(reachInMapUnits(layerReach, unitDerived));
  const areaItems = $derived.by<AreaItem[]>(() => {
    if (!holdings.length || !placed.length) return [];
    const reach = reachMap ?? layerReach.value;
    const u = laid.unitsPerPx;
    const bounds: [number, number, number, number] = [laid.centre[0] - (S / 2) * u, laid.centre[1] - (S / 2) * u, laid.centre[0] + (S / 2) * u, laid.centre[1] + (S / 2) * u];
    const keys = [...new Set(holdings.map((h) => h.key))];
    const where = (k: string) => holdings.filter((h) => h.key === k).map((h) => placeOnMap(h.place, all)).filter((p): p is [number, number] => !!p);
    const touching: [string, string][] = [];
    for (const a of keys) for (const b of keys) if (a < b && where(a).some((p) => where(b).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 2 * reach))) touching.push([a, b]);
    const slots = assignSlots(keys.map((key) => ({ key })), touching);
    return areasFromHoldings(holdings, { frame: "galaxy-plane-pc", bounds, positionOf: (p) => placeOnMap(p, all), reach, inkOf: (k) => ({ slot: slots.get(k) ?? 1 }), cells: 120 });
  });
  const areaOverlays = $derived<ViewOverlay[]>(areaItems.length ? [{ id: layer, label: layerSpec?.label ?? layer, pack: layerSpec?.pack ?? "", frame: "galaxy-plane-pc", layers: [{ kind: "areas", as: "fill", items: areaItems }] }] : []);
  let lift = $state<string | null>(null);
  const unitWords = $derived(unit === "ly" ? "light years" : unit === "pc" ? "parsecs" : unit ? unit : "map units");
  // One of them: "1 light year", "1 map unit".
  const unitOne = $derived(unitWords.endsWith("s") ? unitWords.slice(0, -1) : unitWords);
  // The hover peek (dynamic minimalism): with a mouse, resting on a system says what it holds.
  let peek = $state<{ system: string; x: number; y: number } | null>(null);
  const peeked = $derived(peek ? all.find((x) => x.system === peek!.system) : undefined);
  function rest(e: PointerEvent, x: CampaignSystem) {
    if (e.pointerType !== "mouse" && e.pointerType !== "") return;
    const host = (e.currentTarget as Element).closest(".ys")?.getBoundingClientRect();
    // Under the star itself, not its name beside it.
    const r = ((e.currentTarget as Element).querySelector("circle") ?? (e.currentTarget as Element)).getBoundingClientRect();
    if (!host) return;
    peek = { system: x.system, x: Math.max(90, Math.min(host.width - 90, r.left + r.width / 2 - host.left)), y: r.bottom - host.top };
  }
  const leave = (x: CampaignSystem) => peek?.system === x.system && (peek = null);

  // ── LG1: the map's own settings, the galaxy's stars, and SSE3's hand tools ──

  // The map's settings, kept on this device per universe. Its picture is the campaign's own (an asset, below).
  const root = $derived(all[0]?.system.split("/")[0] ?? "");
  const prefKey = $derived(`sse4.local-map.${root}`);
  type MapPicture = { url: string; width: number; aspect: number; cx: number; cy: number; rot_deg: number; opacity: number };
  type MapPrefs = { grid: MapGrid; fade: MapFade; motion: number; against: MotionFrame; stretch: number; reach: number; centre: string | null; flatDistances: boolean; picture: MapPicture | null };
  const DEFAULT_PREFS: MapPrefs = { grid: "squares", fade: "view", motion: 0.01, against: "centre", stretch: 1, reach: 10, centre: null, flatDistances: false, picture: null };
  let prefs = $state<MapPrefs>({ ...DEFAULT_PREFS });
  let prefsFor = "";
  $effect(() => {
    if (!root || prefsFor === root) return;
    prefsFor = root;
    try {
      const raw = globalThis.localStorage?.getItem(prefKey);
      prefs = raw ? { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<MapPrefs>) } : { ...DEFAULT_PREFS };
    } catch {
      prefs = { ...DEFAULT_PREFS };
    }
  });
  function setPref<K extends keyof MapPrefs>(k: K, v: MapPrefs[K]) {
    prefs = { ...prefs, [k]: v };
    try {
      globalThis.localStorage?.setItem(prefKey, JSON.stringify(prefs));
    } catch {
      /* a full or blocked store only loses the setting */
    }
  }
  const hexSize = $derived(parsecInUnit(unit ?? (placed.length ? null : "pc")));
  const gridChoices = $derived(MAP_GRIDS.filter((g) => !PARSEC_GRIDS.includes(g) || hexSize !== null));
  const shownGrid = $derived<MapGrid>(PARSEC_GRIDS.includes(prefs.grid) && hexSize === null ? "hex" : MAP_GRIDS.includes(prefs.grid) ? prefs.grid : "squares");

  // The centre system: the GM's "Centre the map here", else the campaign's own, else the first placed.
  // With nothing placed yet (a Solar System campaign, say), the galaxy's stars still show, round the campaign's own
  // system (or its first), which then stands at the map's middle.
  // The wheel brings its own system with it. Any other way here the one looked at is the shell's last for a moment, and a
  // map that followed it showed that system and then another, under the hand.
  const wheeled = untrack(() => ((ctx.picture as LevelPicture | undefined)?.crossing ? scene.system : null));
  const loneCentre = $derived(placed.length ? null : (all.find((x) => x.system === wheeled) ?? all.find((x) => x.system === ownSystem) ?? all[0] ?? null));
  const centre = $derived(
    placed.find((x) => x.system === prefs.centre) ?? placed.find((x) => x.system === ownSystem) ?? placed[0] ?? (loneCentre ? { ...loneCentre, position: { x: 0, y: 0, z: 0 } } : null),
  );
  let local = $state<LocalStars | null>(null);
  let localProblem = $state<string | null>(null);
  let lgen = 0;
  $effect(() => {
    const reach = prefs.reach;
    const c = centre?.system;
    const systems = all.map((x) => x.system);
    void ctx.workspace.revision;
    const g = ++lgen;
    if (!reach || !c || !ctx.session.localStars) return void ((local = null), (localProblem = null));
    localProblem = null;
    const ask = { radius_pc: reach, systems, limit: 4000 };
    void ctx.session.localStars({ centre: c, ...ask }).then(async (r) => {
      if (g !== lgen) return;
      if (!r.ok && r.code === "bad_address" && ctx.session.localStars) {
        // Not adopted, so no star of its own: show the stars at the Sun's distance from the galaxy's centre, and say so.
        const sun = await ctx.session.localStars(ask);
        if (g !== lgen) return;
        if (sun.ok) {
          local = readLocalStars(sun.local);
          localProblem = `${centre?.title ?? "This system"} has no star of its own among the galaxy's yet (it is given one when it is adopted), so these are the stars at the Sun's distance from the galaxy's centre.`;
          return;
        }
      }
      if (!r.ok) return void ((local = null), (localProblem = r.message));
      local = readLocalStars(r.local);
    });
  });
  // Laid round the centre on the map; a campaign system's own slot star is the system itself, so it is not drawn twice.
  // Each star's arrow: its velocity against the centre (the kernel's own), or against the local standard of rest.
  const span = $derived((MOTION_SPANS_MYR as readonly number[]).includes(prefs.motion) ? prefs.motion : 0.1);
  const against = $derived<MotionFrame>(MOTION_FRAMES.includes(prefs.against) ? prefs.against : "centre");
  // They are the HUD's Paths of motion (hud.ts): one tick takes them away, and True opens without them.
  const pathsOn = $derived(hudLayerOn(YOUR_SYSTEMS_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW, hud, "orbits"));
  const motionOf = (v: readonly [number, number, number] | null) => (v && local && pathsOn ? motionOnMap(v, span, unit, against === "lsr" ? local.centre_v_lsr_kms : undefined) : null);
  const systemMotion = $derived(new Map((local?.systems ?? []).map((x) => [x.system, motionOf(x.v_kms)])));
  const fieldStars = $derived.by<MapStar[]>(() => {
    if (!local || !centre?.position) return [];
    const out: MapStar[] = [];
    for (const s of local.stars) {
      if (s.system || s.centre) continue;
      const at = starOnMap(s, centre.position, unit);
      if (at) out.push({ at, star: s, motion: motionOf(s.v_kms) });
    }
    return out;
  });
  const mapSystems = $derived<MapSystem[]>(
    (placed.length ? placed : centre && fieldStars.length ? [centre] : []).map((x) => ({ system: x.system, title: x.title, position: x.position!, pen: penFor(x), life: x.summary.life.length > 0, stars: x.summary.stars, href: link(x), unnamed: penFor(x) === "pencil" && x !== centre, motion: x.system === centre?.system && against === "centre" ? null : (systemMotion.get(x.system) ?? (x.system === centre?.system && local ? motionOf([0, 0, 0]) : null)) })),
  );

  // ── GZ18: True, the neighbourhood as light ──

  const perPc = $derived(hexSize ?? 1);
  const placeOf = (p: MapPoint): [number, number, number] => {
    const c = centre?.position ?? { x: 0, y: 0, z: 0 };
    return [(p.x - c.x) / perPc, (p.y - c.y) / perPc, (p.z - c.z) / perPc];
  };
  // Every star here at its own place: the galaxy's, and each campaign system by its own stars where its record has
  // them, else the star the galaxy has for it. A system the GM is hiding keeps its light: a star is hard to hide.
  const near = $derived.by<NearStar[]>(() => {
    const slot = new Map((local?.stars ?? []).flatMap((s) => (s.system ? [[s.system, s] as const] : s.centre && centre ? [[centre.system, s] as const] : [])));
    return [
      ...mapSystems.map((m) => {
        const own = all.find((x) => x.system === m.system)?.lights ?? [];
        const s = slot.get(m.system);
        return { id: m.system, at_pc: placeOf(m.position), stars: own.length ? own : s ? [s] : [] };
      }),
      ...fieldStars.map((f) => ({ id: f.star.address, at_pc: placeOf(f.at), stars: [f.star] })),
    ];
  });
  const known = $derived(new Set([...(local?.stars ?? []).map((s) => s.address), ...all.map((x) => x.system)]));
  // Where in our galaxy the centre stands, for the wheel to go on out to it (UR5b). A map whose unit is no length has no place there.
  let place = $state.raw<WayPlace | null>(null);
  $effect(() => {
    const c = centre?.system;
    void ctx.workspace.revision;
    if (!c || !ctx.picture || hexSize === null) return void (place = null);
    const asked = ctx.session.want(`way:place:${c}`, 1, () => wayPlace(ctx.session, c));
    void asked.answer.then((p) => p && centre?.system === c && (place = p));
    return asked.drop;
  });
  let metered = $state.raw<CameraMetered | null>(null);
  let times = $state(1);
  let light = $state(false);
  const sky = $derived<MapSky | null>(
    centre?.position
      ? {
          session: ctx.session,
          centre: centre.system,
          at: centre.position,
          near,
          known,
          camera: shown.camera,
          skyLight: shown.skyLight,
          grade: shown.grade,
          on: shown.sky !== false,
          onmetered: (m) => ((metered = m), (ctx.workspace.metered = m)),
          ontimes: (t) => (times = t),
          onport: (p) => onport?.(p),
          picture: (ctx.picture as LevelPicture | undefined) ?? null,
          place,
        }
      : null,
  );

  /** Pushed on past either end of the picture: into a system, or out to the galaxy, as the Grand Zoom goes. */
  function cross(way: "in" | "out", system: string | null) {
    const x = system ? all.find((s) => s.system === system) : null;
    if (way === "in" && x) location.hash = link(x);
    else if (way === "out") location.hash = "#chart/galaxy";
  }

  // ── The one frame ──

  let cardOpen = $state(!onPhone());
  let cardW = $state(0);
  let unitsPerPx = $state(0);
  $effect(() => {
    if (star || enginesOpen) untrack(() => (cardOpen = true));
  });
  const frameWords = $derived.by(() => {
    if (!listed) return "Reading the campaign's systems.";
    if (!centre) return "No system here yet.";
    const what = `${mapSystems.length === 1 ? "1 system" : `${mapSystems.length} systems`} of this campaign${fieldStars.length ? ` among ${sayNumber(fieldStars.length, 3)} of the galaxy's own stars` : ""}, round ${centre.title}`;
    if (style !== "true") return `${what}.`;
    return `${what}${localProblem ? "" : ", each star at its true place"}${light && times > 1.5 ? `. These near stars are exposed ${longerWords(times)} than the sky behind them` : ""}.`;
  });
  $effect(() => {
    const u = unitsPerPx;
    ctx.workspace.frame = {
      words: frameWords,
      refining: !listed,
      m_per_px: hexSize && u > 0 && mapSystems.length + fieldStars.length > 0 ? (constant("pc") * u) / hexSize : null,
      time: null,
      campaignClock: true,
      home: () => {
        arm(null);
        linking = null;
        cardOpen = !onPhone();
      },
    };
  });
  $effect(() => () => {
    ctx.workspace.frame = null;
    ctx.workspace.metered = null;
  });

  // The engines on the centre system's star, and where they take it: both paths go on the map while the panel is open.
  let enginesOpen = $state(false);
  let engineRead = $state.raw<StarEnginesRead | null>(null);
  let wholePaths = $state(false);
  const enginePaths = $derived(enginesOpen && engineRead && centre?.position ? pathsOnMap(engineRead, centre.position, unit) : null);

  // A field star pressed: it says what it is, and on the GM's seat it can be grown into a system (the home cell's way).
  let star = $state<LocalStar | null>(null);
  let growNote = $state<string | null>(null);
  async function growStar(s: LocalStar) {
    growNote = "Growing…";
    const r = await ctx.session.adopt({ formation: { seed: s.address, from_star: s.address } });
    if (!r.ok) return void (growNote = r.code === "already_adopted" ? "This star is already a system in the campaign." : r.message);
    const sys = r.result.systems[0] ?? s.address;
    const note = `${systemShort(s.address)} is now a system in the campaign, grown from its own birth.`;
    growNote = note;
    ctx.adopted?.([{ system: sys, title: systemShort(s.address) }], note, r.result.state_hash);
  }

  // Link two systems (SSE3's "Link"): press Link on one, then the other on the map or in the list.
  let linking = $state<{ from: string; title: string } | null>(null);
  let linkForm = $state<{ a: string; b: string; name: string; kind: string; one_way: boolean } | null>(null);
  let linkNote = $state<string | null>(null);
  function linkTo(b: string) {
    const l = linking;
    if (!l || b === l.from) return;
    linking = null;
    linkForm = { a: l.from, b, name: "", kind: "", one_way: false };
  }
  async function saveLink() {
    const f = linkForm;
    if (!f || !ctx.session.setLink) return;
    const id = `map-${links.length + 1}-${f.a.split("/").pop()}-${f.b.split("/").pop()}`.replace(/[^A-Za-z0-9_.@-]/g, "_");
    const r = await ctx.session.setLink({ id, a: f.a, b: f.b, ...(f.name.trim() ? { name: f.name.trim() } : {}), ...(f.kind.trim() ? { kind: f.kind.trim() } : {}), ...(f.one_way ? { one_way: true } : {}) });
    linkForm = null;
    linkNote = r.ok ? "Linked." : `Could not link them: ${r.message}`;
  }
  async function unlink(r: (typeof routes)[number]) {
    if (!ctx.session.setLink) return;
    for (const id of r.links) {
      const l = links.find((x) => x.id === id);
      if (l) await ctx.session.setLink({ id: l.id, a: l.a, b: l.b, withdraw: true });
    }
    linkNote = "Link taken away.";
  }
  const titleOf = (sys: string) => all.find((x) => x.system === sys)?.title ?? sys;
  const routeLength = (r: { a: string; b: string }) => {
    const p = all.find((x) => x.system === r.a)?.position;
    const q = all.find((x) => x.system === r.b)?.position;
    return p && q ? mapDistance(p, q, prefs.flatDistances) : null;
  };

  // Set depth (SSE3's "Set Depth…"): its height above or below the plane, one change, one Undo.
  let depthOf = $state<{ system: string; title: string; z: number } | null>(null);
  async function saveDepth() {
    const d = depthOf;
    const before = d ? all.find((x) => x.system === d.system)?.position : null;
    if (!d || !before) return;
    depthOf = null;
    const r = await commitFields(ctx.session, ctx.workspace, { address: d.system, edits: positionEdits({ ...before, z: Number(d.z) || 0 }, unit, before), display: `${d.title} at height ${round2(Number(d.z) || 0)} ${unitWords}`, before_display: `${d.title} at height ${round2(before.z)}` });
    placedNote = { text: r.status === "applied" ? `${d.title} is now ${round2(Number(d.z) || 0)} ${unitWords} ${Number(d.z) >= 0 ? "above" : "below"} the plane. Undo takes it back.` : `Could not set its depth: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "sent to the game master"}.`, system: null };
  }

  // A picture behind the stars (SSE3's map background, parity F2): a scan of a printed map, a sector sheet, a nebula.
  // Shrunk to at most 1600 pixels and kept as one of the campaign's assets (ui-contract assets.ts, 7 Dec 2026), with
  // how it sits on the map as the asset's `place`: it travels in the campaign file and is never another campaign's.
  let pictureOpen = $state(false);
  let pictureProblem = $state<string | null>(null);
  type Placed = Omit<MapPicture, "url">;
  let mapPicture = $state<(MapPicture & { asset: string }) | null>(null);
  const mapSubject = $derived(`map:${root}`);
  let pictureFor = "";
  $effect(() => {
    const subject = mapSubject;
    if (!root || pictureFor === subject) return;
    pictureFor = subject;
    void listAssets({ kind: "map-picture", subject }).then((l) => {
      const a = l[0];
      if (!a?.blob || pictureFor !== subject) return;
      mapPicture = { ...(a.place as unknown as Placed), url: URL.createObjectURL(a.blob), asset: a.id };
    });
  });
  async function takePicture(file: File) {
    pictureProblem = null;
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("the picture could not be drawn"))), "image/jpeg", 0.85));
      const span = Math.max(MIN_SPAN, laid.unitsPerPx * (S - 112));
      const mid = centre?.position ?? { x: laid.centre[0], y: laid.centre[1], z: 0 };
      const place: Placed = { width: round2(span), aspect: c.height / c.width, cx: round2(mid.x), cy: round2(mid.y), rot_deg: 0, opacity: 0.6 };
      if (mapPicture) await removeAsset(mapPicture.asset);
      const id = assetId("map-picture");
      const where = await keepAsset({ id, kind: "map-picture", subject: mapSubject, title: file.name, mime: "image/jpeg", sha256: "", bytes: blob.size, created: new Date().toISOString(), width: c.width, height: c.height, place: place as unknown as Json, blob });
      mapPicture = { ...place, url: URL.createObjectURL(blob), asset: id };
      if (where === "page") pictureProblem = "This browser would not keep the picture: it shows until the page is reloaded.";
    } catch (e) {
      pictureProblem = `That picture could not be read: ${(e as Error).message}`;
    }
  }
  function setPicture<K extends keyof Placed>(k: K, v: Placed[K]) {
    if (!mapPicture) return;
    mapPicture = { ...mapPicture, [k]: v };
    const { url: _u, asset, ...place } = mapPicture;
    void reviseAsset(asset, { place: place as unknown as Json });
  }
  async function dropPicture() {
    if (mapPicture) await removeAsset(mapPicture.asset);
    mapPicture = null;
  }

  // The list view (SSE3's list): every system with its place and its distance from the centre.
  let listView = $state(false);
  const fromCentre = (x: CampaignSystem) => (centre?.position && x.position ? mapDistance(centre.position, x.position, prefs.flatDistances) : null);
  const bearingFromCentre = (x: CampaignSystem) => (centre?.position && x.position && x !== centre ? bearingTo(centre.position, x.position).bearing_deg : null);
</script>

<svelte:window onkeydowncapture={onkey} />
<div class="ys" data-your-systems={listed ? all.length : "reading"}>
  <!-- The picture (the one frame): the map, edge to edge; everything said or set about it is in the card. -->
  <div class="picture">
    {#if placed.length || canPlace || fieldStars.length || mapSystems.length || sky}
      <LocalMap
        systems={mapSystems}
        {routes}
        stars={fieldStars}
        {style}
        {turn}
        stretch={prefs.stretch}
        grid={shownGrid}
        compassCentre={centre?.position ?? null}
        fade={MAP_FADES.includes(prefs.fade) ? prefs.fade : "view"}
        {hexSize}
        names={hudLayerOn(YOUR_SYSTEMS_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW, hud, "labels")}
        showGrid={hudLayerOn(YOUR_SYSTEMS_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW, hud, "grid") && mapSystems.length + fieldStars.length > 1}
        wire={wireLook}
        unitWords={unitWords}
        armed={placing ? { what: "place", say: ghostSay } : linking ? { what: "link", from: all.find((x) => x.system === linking!.from)?.position ?? undefined, say: ghostSay } : null}
        flatDistances={prefs.flatDistances}
        picture={mapPicture}
        chosen={star?.address ?? null}
        paths={enginePaths}
        {wholePaths}
        {sky}
        free={shown.seen === "free"}
        reframe={shown.framed}
        covered={cardOpen ? cardW : 0}
        onturned={() => ctx.workspace.turned?.()}
        oncross={cross}
        onscale={(u) => (unitsPerPx = u)}
        onlight={(on) => (light = on)}
        onpoint={(p) => void drop(p)}
        onsystem={linkTo}
        onstar={(s) => ((star = s), (growNote = null))}
        onrest={(e, sys) => { const x = all.find((y) => y.system === sys); if (x) rest(e, x); }}
        onleave={(sys) => { const x = all.find((y) => y.system === sys); if (x) leave(x); }}
      >
        {#snippet under(at: (p: readonly number[]) => { x: number; y: number }, scale: number)}
          {#if areaOverlays.length}<Overlays overlays={areaOverlays} {at} {scale} {lift} />{/if}
        {/snippet}
      </LocalMap>
    {/if}
    {#if placing || linking}
      <div class="armed-note" data-chart-overlay>
      {#if placing}<span class="hint" role="status" data-place-armed>Press on the map where {placing.what === "new" ? "the new system" : placing.title} should go. Esc puts it away.</span>{/if}
      {#if linking}<span class="hint" role="status" data-link-armed>Press the system to link {linking.title} to, on the map or in the list. Esc puts it away.</span>{/if}
      </div>
    {/if}
  </div>

  <div class="card-at" bind:clientWidth={cardW}>
  <InfoPanel kind="Local stars" name={centre ? `Round ${centre.title}` : "Your systems"} open={cardOpen} onopen={(o) => (cardOpen = o)}>
    <p class="lede" data-lede>
      {#if !listed}Reading the campaign's systems…{:else if !all.length}This campaign holds no systems yet. Make one, or open a V3 save.{:else}{all.length} {all.length === 1 ? "system" : "systems"} in this campaign{placed.length ? `, ${placed.length} placed by ${placed.length === 1 ? "its" : "their"} own map` : ""}. Rest on one to see what it holds; press it to open it.{/if}
    </p>
      {#if star}
        <div class="starcard" data-field-card={star.address}>
          <b>{systemShort(star.address)}</b>
          <span>{sayNumber(star.distance_pc, 3)} pc from {centre?.title ?? "the centre"} · {star.phase || "a star"}, {sayNumber(star.mass_msun, 2)} M☉{star.companions ? ` with ${star.companions} companion${star.companions > 1 ? "s" : ""}` : ""}{star.teff_k ? ` · ${Math.round(star.teff_k)} K` : ""}</span>
          <span>Moving at {sayNumber(Math.hypot(...star.v_kms), 2)} km/s against {centre?.title ?? "the centre"}, {star.radial_kms < 0 ? "closing" : "opening"} at {sayNumber(Math.abs(star.radial_kms), 2)} km/s.</span>
          {#if ctx.session.seat.authority === "gm"}<button type="button" class="door" onclick={() => star && void growStar(star)} data-grow-field={star.address}>Grow a system here</button>{/if}
          <button type="button" class="door" onclick={() => (star = null)}>Put it away</button>
          {#if growNote}<span class="hint" data-grow-note>{growNote}</span>{/if}
        </div>
      {/if}

  {#if failed}<p class="note" role="alert">Could not list the campaign's systems: {failed}</p>{/if}
  {#if canPlace && listed}
    <div class="placebar">
      <button type="button" class="go" aria-pressed={placing?.what === "new"} onclick={() => arm(placing?.what === "new" ? null : { what: "new" })} data-place-system>Place a system…</button>
      {#if placedNote}<span class="hint" role="status" data-placed-note>{placedNote.text}{#if placedNote.system} <a href={placeHash({ scale: "system", system: placedNote.system })} data-placed-open>Open it ›</a>{/if}</span>{/if}
      {#if linkNote}<span class="hint" role="status" data-link-note>{linkNote}</span>{/if}
    </div>
    {#if form}
      {#key form}<PlaceSystem session={ctx.session} workspace={ctx.workspace} at={form.at} near={form.near} {unit} onplaced={placedOne} oncancel={() => (form = null)} />{/key}
    {/if}
    {#if linkForm}
      <form class="linkform" data-link-form onsubmit={(e) => (e.preventDefault(), void saveLink())}>
        <b>Link {titleOf(linkForm.a)} to {titleOf(linkForm.b)}</b>
        <label>Name <input bind:value={linkForm.name} placeholder="the Spinward Gate" data-link-name /></label>
        <label>Kind <input bind:value={linkForm.kind} placeholder="jump-2 lane" data-link-kind /></label>
        <label><input type="checkbox" bind:checked={linkForm.one_way} data-link-one-way /> One way, from {titleOf(linkForm.a)}</label>
        <button type="submit" class="go" data-link-save>Link them</button>
        <button type="button" onclick={() => (linkForm = null)}>Cancel</button>
      </form>
    {/if}
    {#if depthOf}
      <form class="linkform" data-depth-form onsubmit={(e) => (e.preventDefault(), void saveDepth())}>
        <label>{depthOf.title}'s height above the plane ({unitWords}, below is negative) <input type="number" step="any" bind:value={depthOf.z} data-depth-z /></label>
        <button type="submit" class="go" data-depth-save>Set depth</button>
        <button type="button" onclick={() => (depthOf = null)}>Cancel</button>
      </form>
    {/if}
  {/if}


  {#if listed && (placed.length || canPlace || loneCentre)}
    <div class="mapbar" data-map-bar>
      <label>Overlay
        <select value={shownGrid} onchange={(e) => setPref("grid", (e.currentTarget as HTMLSelectElement).value as MapGrid)} data-map-grid-choice>
          {#each gridChoices as g (g)}<option value={g}>{MAP_GRID_WORDS[g]}</option>{/each}
        </select>
      </label>
      {#if shownGrid !== "none"}
        <label>Fade
          <select value={MAP_FADES.includes(prefs.fade) ? prefs.fade : "view"} onchange={(e) => setPref("fade", (e.currentTarget as HTMLSelectElement).value as MapFade)} data-map-fade>
            {#each MAP_FADES as f (f)}<option value={f}>{MAP_FADE_WORDS[f]}</option>{/each}
          </select>
        </label>
      {/if}
      {#if !light && (style === "3d" || style === "true" || style === "wireframe" || placed.some((x) => x.position && x.position.z !== 0))}
        <label>Heights
          <select value={String(prefs.stretch)} onchange={(e) => setPref("stretch", Number((e.currentTarget as HTMLSelectElement).value))} data-map-stretch>
            {#each [1, 2, 5, 10] as k (k)}<option value={String(k)}>{k === 1 ? "as they are" : `stretched ${k}×`}</option>{/each}
          </select>
        </label>
      {/if}
      {#if ctx.session.seat.authority === "gm" && ctx.session.localStars && centre}
        <label>The galaxy's stars
          <select value={String(prefs.reach)} onchange={(e) => setPref("reach", Number((e.currentTarget as HTMLSelectElement).value))} data-map-reach>
            <option value="0">hidden</option>
            {#each LOCAL_REACHES_PC as r (r)}<option value={String(r)}>within {r} pc of {centre.title}</option>{/each}
          </select>
        </label>
        {#if prefs.reach}
          <label>Arrows
            <select value={String(span)} onchange={(e) => setPref("motion", Number((e.currentTarget as HTMLSelectElement).value))} data-map-motion>
              {#each MOTION_SPANS_MYR as m (m)}<option value={String(m)}>{m ? `where they go in ${MOTION_SPAN_WORDS[m]}` : MOTION_SPAN_WORDS[m]}</option>{/each}
            </select>
          </label>
          {#if span}
            <label>against
              <select value={against} onchange={(e) => setPref("against", (e.currentTarget as HTMLSelectElement).value as MotionFrame)} data-map-against>
                <option value="centre">{centre.title}</option>
                <option value="lsr">the stars round it on average</option>
              </select>
            </label>
          {/if}
        {/if}
      {/if}
      {#if ctx.session.seat.authority === "gm" && ctx.session.starEngines && centre}
        <button type="button" class="door" aria-expanded={enginesOpen} onclick={() => (enginesOpen = !enginesOpen)} data-map-engines-door>Move {centre.title} {enginesOpen ? "‹" : "›"}</button>
        {#if enginePaths}<label><input type="checkbox" bind:checked={wholePaths} data-map-whole-paths /> Fit its whole path</label>{/if}
      {/if}
      <label><input type="checkbox" checked={prefs.flatDistances} onchange={(e) => setPref("flatDistances", (e.currentTarget as HTMLInputElement).checked)} data-map-flat /> Distances leave height out</label>
      <button type="button" class="door" aria-pressed={listView} onclick={() => (listView = !listView)} data-map-list>List {listView ? "‹" : "›"}</button>
      {#if ctx.session.seat.authority === "gm"}<button type="button" class="door" aria-expanded={pictureOpen} onclick={() => (pictureOpen = !pictureOpen)} data-map-picture-door>Picture behind {pictureOpen ? "‹" : "›"}</button>{/if}
      {#if pictureOpen}
        <div class="picturebar" data-picture-bar>
          <label>Picture <input type="file" accept="image/*" onchange={(e) => { const f = (e.currentTarget as HTMLInputElement).files?.[0]; if (f) void takePicture(f); }} data-picture-file /></label>
          {#if mapPicture}
            <label>Across ({unitWords}) <input type="number" step="any" value={mapPicture.width} onchange={(e) => setPicture("width", Math.max(0.001, Number((e.currentTarget as HTMLInputElement).value) || mapPicture!.width))} data-picture-width /></label>
            <label>Centre x <input type="number" step="any" value={mapPicture.cx} onchange={(e) => setPicture("cx", Number((e.currentTarget as HTMLInputElement).value) || 0)} /></label>
            <label>y <input type="number" step="any" value={mapPicture.cy} onchange={(e) => setPicture("cy", Number((e.currentTarget as HTMLInputElement).value) || 0)} /></label>
            <label>Turned (°) <input type="number" step="any" value={mapPicture.rot_deg} onchange={(e) => setPicture("rot_deg", Number((e.currentTarget as HTMLInputElement).value) || 0)} /></label>
            <label>Strength <input type="range" min="0.1" max="1" step="0.05" value={mapPicture.opacity} oninput={(e) => setPicture("opacity", Number((e.currentTarget as HTMLInputElement).value))} /></label>
            <button type="button" class="door" onclick={() => void dropPicture()} data-picture-remove>Take it away</button>
          {/if}
          {#if pictureProblem}<span class="hint">{pictureProblem}</span>{/if}
        </div>
      {/if}
      {#if prefs.reach && local}<span class="hint" data-local-said={fieldStars.length}>{local.total} stars within {local.radius_pc} pc of {centre?.title}{local.total > local.stars.length ? `, the nearest ${local.stars.length} drawn` : ""}.</span>{/if}
      {#if localProblem}<span class="hint" data-local-problem>{localProblem}</span>{/if}
    </div>
  {/if}

    {#if enginesOpen && centre}
      <div class="engines">
        {#key centre.system}<StarEngines session={ctx.session} workspace={ctx.workspace} system={centre.system} canEdit={canPlace} name={(a) => (a.startsWith(`${centre.system}/`) ? (centre.subjects.find((s) => s.address === a)?.label ?? systemShort(a)) : systemShort(a))} onread={(r) => (engineRead = r)} />{/key}
      </div>
    {/if}
    {#if listView && placed.length}
      <div class="wide">
      <table class="list" data-system-list>
        <thead><tr><th>System</th><th>Holds</th><th>Place ({unitWords})</th><th>From {centre?.title ?? "the centre"}</th></tr></thead>
        <tbody>
          {#each [...placed].sort((a, b) => (fromCentre(a) ?? 0) - (fromCentre(b) ?? 0)) as x (x.system)}
            {@const d = fromCentre(x)}
            {@const br = bearingFromCentre(x)}
            <tr><td><a href={link(x)} data-system={x.system}>{x.title}</a></td><td>{summaryWords(x.summary)}</td><td>{[x.position!.x, x.position!.y, x.position!.z].map((v) => round2(v)).join(", ")}</td><td>{d === null ? "" : `${sayNumber(d, 3)} ${unitWords}${br === null ? "" : `, bearing ${Math.round(br)}°`}`}</td></tr>
          {/each}
        </tbody>
      </table>
      </div>
    {/if}
    <div class="unplaced">
      {#snippet row(x: CampaignSystem)}
        <li>
          <a href={link(x)} data-system={x.system} onpointerenter={(e) => rest(e, x)} onpointerleave={() => leave(x)}>
            <b style={penStyle(penFor(x), "name") || undefined} data-pen={penFor(x)}>{x.title}</b>{#if PEN_WORDS[penFor(x)]}<span class="pen-words"> · {PEN_WORDS[penFor(x)]}</span>{/if}
            <span class="sum">{x.subjects.length ? summaryWords(x.summary) : "Not counted yet: open it once and it says what it holds"}</span>
          </a>
          <button type="button" class="door" aria-expanded={naming === x.system} onclick={() => (naming = naming === x.system ? null : x.system)} data-names-door={x.system}>Names here {naming === x.system ? "‹" : "›"}</button>
          {#if canPlace && x.system !== ownSystem && x.source !== "campaign"}
            {#if x.position}<button type="button" class="door" onclick={() => nearHere(x)} data-add-near={x.system}>Add near here ›</button>
              <button type="button" class="door" aria-pressed={placing?.what === "move" && placing.system === x.system} onclick={() => arm({ what: "move", system: x.system, title: x.title })} data-move={x.system}>Move</button>
              <button type="button" class="door" onclick={() => ((depthOf = { system: x.system, title: x.title, z: round2(x.position!.z) }), (linkForm = null))} data-set-depth={x.system}>Set depth…</button>
            {:else}<button type="button" class="door" aria-pressed={placing?.what === "move" && placing.system === x.system} onclick={() => arm({ what: "move", system: x.system, title: x.title })} data-place-on-map={x.system}>Place on the map</button>{/if}
          {/if}
          {#if canPlace && ctx.session.setLink}
            {#if linking && linking.from !== x.system}<button type="button" class="door" onclick={() => linkTo(x.system)} data-link-here={x.system}>Link here</button>
            {:else}<button type="button" class="door" aria-pressed={linking?.from === x.system} onclick={() => ((linking = linking?.from === x.system ? null : { from: x.system, title: x.title }), arm(null), (linkNote = null))} data-link-from={x.system}>Link…</button>{/if}
          {/if}
          {#if x.position && placed.length > 1}
            <button type="button" class="door" aria-pressed={centre?.system === x.system} onclick={() => setPref("centre", x.system)} data-centre={x.system}>{centre?.system === x.system ? "The map's centre" : "Centre here"}</button>
          {/if}
          {#if naming === x.system}
            <div class="names" data-names-open={x.system}><NamesHere session={ctx.session} workspace={ctx.workspace} address={x.system} label={x.title} depth={ctx.workspace.depth ?? "science"} /></div>
          {/if}
        </li>
      {/snippet}
      {#if placed.length}
        <h3>On the map</h3>
        <ul data-placed={placed.length}>{#each placed as x (x.system)}{@render row(x)}{/each}</ul>
      {/if}
      {#if unplaced.length}
        <h3>{placed.length ? "Not on the map yet" : "In this campaign"}</h3>
        <ul data-unplaced={unplaced.length}>{#each unplaced as x (x.system)}{@render row(x)}{/each}</ul>
        <p class="hint">{placed.length ? "Their data gives no place among the others." : "None of them has a place of its own yet."} Placing systems in the galaxy's own stars comes with the campaign's galaxy (G7); until then a system sits where its V3 map put it, or here.</p>
      {/if}
      {#if areaLayers.length && placed.length}
        <div class="layers" data-map-layers={areaLayers.length}>
          <label>Map layer
            <select bind:value={layer} data-map-layer>
              <option value="">none</option>
              {#each areaLayers as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
            </select>
          </label>
          {#if layer}
            <p class="hint" data-layer-said={areaItems.length}>{holdings.length ? `${new Set(holdings.map((h) => h.key)).size} holders here, coloured out ${reachMap !== null ? `${Math.round(reachMap * 100) / 100} ${unitWords}` : `${layerReach.value} map units (the map gives no unit; the layer says ${layerReach.value} ${layerReach.unit})`} from each held system.` : "Nothing held on this layer yet."}</p>
            {#if areaItems.length}<AreaKey items={areaItems} bind:lift compact title="Key for {layerSpec?.label ?? layer}" />{/if}
          {/if}
        </div>
      {/if}
      {#if routes.length}
        <h3>Links</h3>
        <ul class="links" data-links={routes.length}>
          {#each routes as r (r.a + "|" + r.b)}
            {@const d = routeLength(r)}
            <li data-link-row={r.links.join(" ")}>
              <span>{titleOf(r.a)} {r.one_way ? "→" : "–"} {titleOf(r.b)}{r.words.length ? ` · ${r.words.join(", ")}` : ""}{d !== null ? ` · ${sayNumber(d, 3)} ${unitWords}` : ""}</span>
              {#if canPlace && ctx.session.setLink}<button type="button" class="door" onclick={() => void unlink(r)} data-unlink={r.links.join(" ")}>Take away</button>{/if}
            </li>
          {/each}
        </ul>
      {/if}
      <HomeCell session={ctx.session} campaign={all.map((x) => x.system)} cangrow={ctx.session.seat.authority === "gm"} ongrown={(system, title, note, hash) => ctx.adopted?.([{ system, title }], note, hash)} />
      {#if centre && local && ctx.session.seat.authority === "gm"}<ClosePasses session={ctx.session} system={centre.system} title={centre.title} now_myr={local.t_myr} />{/if}
    </div>
    <p class="hint">
      {#if style === "true"}Drag to turn it, shift-drag to slide, wheel to fly to the star under your pointer, and on into a system or out to the galaxy; double-click to put it back. {light ? "Every star is where it is in the galaxy, with its own light and colour; the sky behind is the one seen from here. " : ""}
      {:else if style === "3d" || style === "wireframe"}Turned in 3D{prefs.stretch !== 1 ? `, heights stretched ${prefs.stretch} times (distances are not)` : ""}; drag to turn, shift-drag to slide, wheel to zoom, double-click to put it back.
      {:else}Seen from above, x across, y up; a stalk drops to the plane from a system above or below it. Wheel to zoom, double-click to put it back.{/if}
      {#if fieldStars.length}The galaxy's own stars are laid round the map with x toward the galaxy's centre.{/if}
      {#if shownGrid === "traveller"}Traveller hexes are a parsec across, 0101 at the map's origin.{/if}
      {#if prefs.flatDistances}Distances leave height out.{/if}
    </p>
  </InfoPanel>
  </div>

  {#if peeked && peek}
    {#key peek.system}
      <div class="peek" style="left: {peek.x}px; top: {peek.y}px" aria-hidden="true" data-system-peek={peek.system}>
        <b>{peeked.title}</b>{#if PEN_WORDS[penFor(peeked)]}<span class="where">{PEN_WORDS[penFor(peeked)]}</span>{/if}
        <span data-peek-summary>{summaryWords(peeked.summary)}</span>
        {#each peeked.summary.remarkable as r}<span class="mark">{r}</span>{/each}
        {#if peeked.position}<span class="where">at {[peeked.position.x, peeked.position.y, peeked.position.z].map((v) => Math.round(v * 100) / 100).join(", ")} {unitWords}</span>{/if}
      </div>
    {/key}
  {/if}
</div>

<style>
  .ys,
  .picture {
    position: absolute;
    inset: 0;
    color: var(--sse-ink);
    font-size: 13px;
  }
  .armed-note {
    position: absolute;
    left: 50%;
    top: 14px;
    transform: translateX(-50%);
    padding: 6px 12px;
    background: var(--sse-panel-ground);
    border: var(--sse-frame-width) solid var(--sse-frame-line);
    pointer-events: none;
  }
  /* The card keeps its own column, so its width is known to the picture; the press goes through to the map beside it. */
  .card-at {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(384px, 100vw);
    pointer-events: none;
  }
  @media (max-width: 760px) {
    .card-at {
      width: 100%;
    }
  }
  .wide {
    overflow-x: auto;
    margin: 8px 0;
  }
  .lede {
    margin: 4px 0 0;
    color: var(--sse-ink-muted);
  }
  .note {
    color: var(--sse-accent);
  }
  .engines {
    margin: 8px 0;
  }
  .hint {
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .unplaced {
    margin-top: 10px;
  }
  .mapbar,
  .picturebar,
  .linkform {
    margin: 8px 0;
    display: flex;
    flex-wrap: wrap;
    gap: 10px 14px;
    align-items: center;
    font-size: 12px;
  }
  .linkform {
    border-left: 2px solid var(--sse-accent);
    padding: 6px 10px;
  }
  .list {
    border-collapse: collapse;
    font-size: 12px;
  }
  .list th,
  .list td {
    text-align: left;
    padding: 4px 8px;
    border-bottom: 1px solid var(--sse-rule);
  }
  .links {
    margin-bottom: 10px !important;
  }
  .links li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px;
    padding: 2px 8px;
  }
  .starcard {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 10px 0;
    padding: 6px 10px;
    border-left: 2px solid var(--sse-accent);
  }
  .layers {
    margin-top: 12px;
    border-top: 1px solid var(--sse-rule);
    padding-top: 8px;
  }
  .pen-words {
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .unplaced h3 {
    margin: 0 0 6px;
    font-size: 14px;
  }
  .unplaced ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .unplaced a {
    display: flex;
    flex-direction: column;
    padding: 6px 8px;
    color: inherit;
    text-decoration: none;
    border-left: 2px solid transparent;
  }
  .unplaced a:hover,
  .unplaced a:focus-visible {
    border-left-color: var(--sse-accent);
    background: color-mix(in srgb, var(--sse-accent) 8%, transparent);
  }
  .door {
    margin: 0 0 4px 8px;
    padding: 2px 6px;
    font: inherit;
    font-size: 12px;
    color: var(--sse-ink-muted);
    background: none;
    border: none;
    cursor: pointer;
  }
  .door:hover,
  .door[aria-expanded="true"] {
    color: var(--sse-accent);
  }
  .names {
    padding: 4px 8px 8px;
    border-left: 2px solid var(--sse-rule);
    margin-left: 8px;
  }
  .sum {
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .peek {
    position: absolute;
    transform: translate(-50%, 10px);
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
  .peek b {
    font-family: var(--sse-title-font);
    font-weight: 600;
    font-size: 13px;
  }
  .peek span {
    color: var(--sse-panel-muted);
  }
  .peek .mark {
    font-style: italic;
  }
  .placebar {
    margin: 10px 0;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  .placebar .go[aria-pressed="true"] {
    border-color: var(--sse-accent);
  }
</style>
