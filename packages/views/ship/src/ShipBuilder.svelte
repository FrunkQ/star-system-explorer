<!--
  The ship builder (CM14b), built to the interactive mock-up Alex accepted (sse4/handover-screens/CM-builder-mockup/,
  compound ships design 8A.4, rulings 14A.2 to 14A.4, his two modes of 27 Nov 11:47 and his "where is the ship
  builder" of 28 Nov 13:17). One dark working screen: parts on the left by era with a "Parts from" year slider; the
  build in 3D over a blueprint room whose side, top and front drawings never turn with it; glowing connection points
  to press or drag a part onto; the selected part, the build tree and paint on the right; and the shopping list along
  the bottom, counting down to a plan or showing what the build can do as it grows. It keeps a recipe, never a
  drawing. The sums are the kernel's (`ship_sums`, SS1: the parts' own figures through the editable ship blocks); every judgement of what the ship can do at a
  world is the kernel's (`ship_at_world`). With `readonly` it is the picture alone: the build turning over its room.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { modelOfPose, poseOfModel, type OrbitCam } from "../../../renderer/src/index.ts";
  import { PAINT_SWATCHES, SIMPLE_LIGHTS, indoorLights, lightsSetting, windowed, assemblyAt, assemblySteps, heldBuilds, rocketLine, rocketRecipe, type CraftDesign, portFacts, type Assembly, type Rocket, brokerDrives, budgets, buildLayout, buildTotals, drawUp, placeBuild, readFuelRecipes, freePoints, fromLayout, designShip, builderLayer, createStage, SHIP_DEVICE, type BrokerJob, type BrokerResult, type BuildRecipe, type BuiltPart, type BuilderMarker, type BuilderScene, type Stage, type DesignRules, type DesignShip, type FreePoint, type ShipStyle, ShipStand, turnsSummed, withFloors, sectionAxis, type ShipFrame, buildShape, needsFrom, FINISH_MATERIAL, Library, readLooks, swatch, texturize, texturizedLayers, surprise, TEXTURIZER_DEFAULTS, TEXTURE_FAMILIES, TEXTURE_FAMILY_WORDS, type Looks, type TexturizerSettings, type TextureFamily, hullIs, addCrewWheel, crewWheelOf, setCrewWheel, spinCrewWheel, wheelLimits, wheelSection, WHEEL_ACROSS_M, WHEEL_PODS, movingHits, type CrewWheel, type MovingHit, type WheelAt, type WheelSettings, PARTS_YEAR, brokerDoors, DOOR_POSES, doorAsBuilt, doorLimits, doorSides, doorStates, leafOf, takesDoor, usualDoor, withoutDoors, type BuiltDoor, type DoorOpens, type DoorPose, type DoorSide, builtShut } from "../../../renderer/src/index.ts";
  import { pictureFrame, pictureNow, nextWireLook, wireframeLabel, WIRE_LOOK_SAYS, type WireLook, constant, eraOf, navFromScene, paletteByUse, readPartsFile, type PartsFile, rangeRings, sayNumber, shipRecordOf, stackPalette, verdictWords, type SystemScene, type NavShip, type Part, type PartsPalette, type ShipAtWorld, type ViewContext, type WorldCheck, type ShipNeeds, type ShipSums, type Words as SaidWords, sensorWords, seenFromPresent, statesFor, spinSection, stateName, type ShipState, type ShipSpin, type WheelKit } from "../../../ui-contract/src/index.ts";
  import { CALM, FACE_IRIS, FACE_STYLES, FACE_STYLE_WORDS, FacePlay, poseOf, type FacePose, type FaceWear, type PoseData } from "../../../renderer/src/index.ts";
  import { facesHere } from "../../../ui-contract/src/index.ts";
  import Words from "../../../chart-grammar/src/Words.svelte";
  import ShipStates from "./ShipStates.svelte";
  import SpinRow from "./SpinRow.svelte";

  let {
    ctx,
    ship = null,
    saved = null,
    onkeep,
    keepLabel = "Keep with the ship",
    readonly = false,
    catalogue = [],
    onopen,
    scene: chart = null,
    onport,
    about,
    look = "3d",
    states: savedStates = [],
    standing = null,
    still = false,
    ontrue,
  }: {
    ctx: ViewContext;
    /** The ship to open as parts when nothing is saved: a catalogue ship, or a construct's record. */
    ship?: DesignShip | null;
    /** A build kept before. */
    saved?: BuildRecipe | null;
    /** Keep the build with its ship (offered on the Edit desk). */
    /** Keep the build with the ship: the recipe, and its free docking ports as `port.<id>.*` facts (portFacts). */
    onkeep?: (r: BuildRecipe, ports: Record<string, unknown>, states: ShipState[]) => void;
    /** The Keep button's words: "Keep with the ship" on a ship's Edit desk, "Keep as a design" on the Workshop. */
    keepLabel?: string;
    /** The picture alone: a card off its edit desk. */
    readonly?: boolean;
    /** Example ships to open (the catalogue, the default start), and how to open one ("" for a blank build). */
    catalogue?: readonly { id: string; name: string; drive?: string; vehicle?: boolean }[];
    onopen?: (id: string) => void;
    /** The system on the chart: the ship broker's places, and the worlds its verdict is asked at. */
    scene?: SystemScene | null;
    /** The build camera's port (step E2): handed up once the stage is made, null when it goes. */
    onport?: (p: import("../../../ui-contract/src/index.ts").ViewPort | null) => void;
    /** What the camera's pose names (a kept design, `design:<id>`); left out, the build's name. */
    about?: string;
    /** The style it opens in: 3D (True) or Wireframe. A postcard's still opens in the card's own. */
    look?: "3d" | "wire";
    /** The design's named states (YD19): shown and edited on the States tab, and what `standing` names. */
    states?: readonly ShipState[];
    /** Read-only: the state the ship stands in. `from` and `k` (0 to 1) hold it part way through a change the campaign's
     * clock is timing; a new state without them is changed to in a few seconds, as a look at it. */
    standing?: { state: string; from?: string; k?: number } | null;
    /** A picture being taken (a postcard): the end of any change, not turning. */
    still?: boolean;
    /** UR8: this one is in orbit now, and True goes there to see it beside its world. */
    ontrue?: (() => void) | undefined;
  } = $props();
  const vehicles = $derived(catalogue.filter((c) => c.vehicle));

  type Pack = { rules: DesignRules; styles: Record<string, ShipStyle> };
  let pack = $state<Pack | null>(null);
  let palette = $state<PartsPalette | null>(null);
  let missing = $state<string | null>(null);
  // The material library (YD9): the base pack's materials and textures, and the build's own on top.
  let looks = $state<Looks | null>(null);
  // Packs served beside the page (scripts/build-shell.sh).
  const SHIPS_PACK = "packs/base-ships.json";
  const read = (path: string) => fetch(new URL(path, document.baseURI)).then((r) => r.json());
  $effect(() => {
    void Promise.all([read(SHIPS_PACK), readPartsFile()])
      .then(([s, p]: [{ provides: { other: { ship_design: DesignRules; ship_styles: Record<string, ShipStyle> } } }, PartsFile | null]) => {
        if (!p) throw new Error("the parts pack did not arrive");
        pack = { rules: s.provides.other.ship_design, styles: s.provides.other.ship_styles };
        looks = readLooks(s.provides.other as Record<string, unknown>);
        palette = withHeld(p.palette);
        partSources = p.sources;
        examples = p.examples as Example[];
        // The app's own designs of craft beside the packs' (the drop ship, the open landers), a pack's of the same id winning.
        const known = new Set([...craft, ...examples].map((d) => d.id));
        craft = [...craft, ...heldBuilds([{ provides: { other: { designs: p.designs } } }]).craft.filter((d) => d.class !== "site" && !known.has(d.id))];
      })
      .catch((e) => (missing = `The parts could not be read (${e instanceof Error ? e.message : String(e)}).`));
  });

  // Historic craft (track HC): the parts and station assemblies held by packs in the campaign (Sol today, once added),
  // joined to the palette, and each station opened as it stood on a day, stepped through the days it changed.
  let assemblies = $state<Assembly[]>([]);
  let rockets = $state<Rocket[]>([]);
  let rocketFind = $state("");
  // Every pack design built from parts (the spaceflight parts pack's historic craft, one per family and probe).
  let craft = $state<CraftDesign[]>([]);
  let craftFind = $state("");
  const craftShown = $derived.by(() => {
    const words = craftFind.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = craft.filter((d) => words.every((w) => `${d.name} ${d.about ?? ""}`.toLowerCase().includes(w)));
    // Short until searched, so the rockets' search box below stays in view.
    return hit.sort((a, b) => (a.year ?? 0) - (b.year ?? 0)).slice(0, words.length ? 40 : 12);
  });
  function openCraft(d: CraftDesign) {
    push();
    recipe = structuredClone($state.snapshot(d.build)) as BuildRecipe;
    openStates(d.states ?? []);
    notes = [];
    opened = `design:${d.id}`;
    station = null;
    selected = null;
    placing = null;
    if (d.year !== undefined && d.year > year) year = d.year;
    reframe++;
    toast(`${d.name} opened from its parts${d.year ? ` (${d.year})` : ""}. Every part can be picked, swapped or removed.`);
  }
  // The rockets whose name has every word typed, the most flown first; a few dozen at a time.
  const rocketsShown = $derived.by(() => {
    const words = rocketFind.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = rockets.filter((r) => words.every((w) => `${r.name} ${r.family ?? ""}`.toLowerCase().includes(w)));
    return hit.sort((a, b) => (b.launches ?? 0) - (a.launches ?? 0)).slice(0, words.length ? 40 : 12);
  });
  function openRocket(rk: Rocket) {
    if (!palette) return;
    push();
    const got = rocketRecipe(rk, palette);
    recipe = got.build;
    openStates([]);
    notes = got.notes;
    opened = `rocket:${rk.id}`;
    station = null;
    selected = null;
    placing = null;
    if (rk.year !== undefined && rk.year > year) year = rk.year;
    reframe++;
    toast(`${rk.name} opened from its ${rk.flown === false ? "designed" : "real"} stages${rk.year ? `, ${rk.flown === false ? "designed" : "first flown"} ${rk.year}` : ""}. Every stage and engine can be picked, swapped or removed.`);
  }
  function withHeld(pal: PartsPalette): PartsPalette {
    let held: ReturnType<typeof heldBuilds> = { parts: [], assemblies: [], rockets: [], craft: [] };
    try {
      const stack = ctx.session.stack().base;
      // The palette in force: every stacked pack's parts by id over the base (a set's own parts, a fan pack's drives).
      pal = stackPalette(pal, stack);
      held = heldBuilds(stack);
    } catch {
      // No campaign behind this builder (a card off its desk): the base parts alone.
    }
    assemblies = held.assemblies;
    rockets = held.rockets;
    craft = held.craft;
    const have = new Set(pal.parts.map((x) => x.id));
    return { ...pal, parts: [...pal.parts, ...held.parts.filter((x) => !have.has(x.id))] };
  }
  let station = $state<{ a: Assembly; days: string[]; i: number } | null>(null);
  const stationDay = $derived(station ? station.days[station.i]! : "");
  const stationNews = $derived(station ? assemblySteps(station.a).filter((x) => x.day === stationDay) : []);
  function openStation(a: Assembly) {
    const days = [...new Set(assemblySteps(a).map((x) => x.day))];
    station = { a, days, i: days.length - 1 };
    push();
    showStation();
    reframe++;
    toast(`${a.name} opened as it stands now. Step back through the days it changed with the slider.`);
  }
  function showStation() {
    if (!station) return;
    const got = assemblyAt(station.a, stationDay);
    recipe = got.build;
    openStates([]);
    notes = got.notes;
    opened = `assembly:${station.a.id}`;
    selected = null;
    placing = null;
    const y = Number(stationDay.slice(0, 4));
    if (y > year) year = y;
  }
  /** An element's name in words: its part's, so "Destiny laboratory joined". */
  const nameOf = (k: string) => {
    const e = station?.a.elements.find((x) => x.key === k);
    return (e && palette?.parts.find((x) => x.id === e.part)?.name) ?? k;
  };

  // Example ships assembled from parts (the parts pack's, as the mock-up's): each is only a recipe, opened as it is.
  type Example = { id: string; name: string; about: string; year?: number; build: BuildRecipe; states?: ShipState[] };
  let examples = $state<Example[]>([]);
  function openExample(e: Example) {
    push();
    recipe = structuredClone($state.snapshot(e.build) as BuildRecipe);
    openStates(e.states ?? []);
    notes = [];
    opened = `example:${e.id}`;
    selected = null;
    placing = null;
    if (e.year !== undefined && e.year > year) year = e.year;
    reframe++;
    toast(`${e.name} opened. Every part can be picked, resized, repainted or removed.`);
  }
  const blank = (name: string): BuildRecipe => ({ format: "sse.build/1", name, parts: [] });
  let recipe = $state<BuildRecipe>(untrack(() => saved ?? blank(ship?.name ?? "New ship")));
  // YD19: the ship's named states, kept true to the build as parts come and go, and the one the picture stands in.
  let ownStates = $state.raw<ShipState[]>(untrack(() => [...savedStates]));
  const states = $derived.by(() => {
    const own = statesFor(readonly ? savedStates : ownStates, recipe.parts);
    // Measured on the build alone: the layout waits for the sums, and the sums are asked with these.
    return palette && own.some((x) => x.spin || x.sections) ? withFloors(own, placeBuild(recipe, palette).placed) : own;
  });
  let shownState = $state<string | null>(untrack(() => standing?.state ?? savedStates[0]?.id ?? null));
  function openStates(s: readonly ShipState[]) {
    ownStates = [...s];
    shownState = s[0]?.id ?? null;
  }
  let opened = $state<string | null>(untrack(() => (saved ? "saved" : null)));
  let notes = $state<string[]>([]);
  let reframe = $state(1);
  let partSources = $state<Record<string, string>>({});

  // Open the ship as parts once the palette is here (convert on open); a saved build wins.
  // What was open when each ship was asked for: for the first, what the builder began with, since its record may come
  // only after something was pressed.
  const began = untrack(() => opened);
  let asked: { ship: DesignShip; was: string | null } | null = null;
  $effect(() => {
    const s = ship;
    if (!s || !pack || !palette || saved) return;
    const key = `${s.name}|${s.wet_t}|${s.dry_t}`;
    if (untrack(() => opened) === key) return;
    const styles = pack.styles;
    const pal = palette;
    // The old generator's layout needs the ship's needs, which are the kernel's (ship_sums).
    // Whatever is opened while the kernel answers (a pack's craft, an example, a rocket: pressed in the first moments)
    // stays: before 30 Dec 2026 this answer replaced it with the catalogue ship, and the press looked dead.
    // Read once a ship: the palette can grow meanwhile and bring us here again.
    if (asked?.ship !== s) asked = { ship: s, was: asked ? untrack(() => opened) : began };
    const was = asked.was;
    if (untrack(() => opened) !== was) return;
    void ctx.session.shipSums({ ship: $state.snapshot(s) }).then((r) => {
      if (!r.ok || ship !== s || untrack(() => opened) !== was) return;
      const style = Object.keys(styles)[0]!;
      const old = designShip(s, needsFrom(r.sums.needs), style, styles[style]!, 1);
      const got = fromLayout(old, s, pal);
      untrack(() => ((recipe = got.recipe), (notes = got.notes), (opened = key), (selected = null), reframe++));
    });
  });

  // --- what is being worked on ---
  let year = $state(PARTS_YEAR);
  const NOW = PARTS_YEAR;
  let selected = $state<string | null>(null);
  let placing = $state<string | null>(null);
  let sym = $state(1);
  let hover = $state<number | null>(null);
  let tab = $state<"part" | "tree" | "states" | "fit" | "paint">("part");
  // Chart is the 3D model seen edge-on (a picture of a ship is its model from one angle: Alex 15 Dec 2026), not a style.
  let viewStyle = $state<"3d" | "wire">(untrack(() => look));
  // Wireframe's look (WF1): the viewer's one device choice, shared with every other view; a press on Wireframe while
  // it is shown moves to the next look.
  let ownWire = $state<WireLook | undefined>(undefined);
  const wireLook = $derived<WireLook>(ownWire ?? ctx.workspace.view?.wire ?? "lines");
  /** The style shown, told to the shell's view choice (3D as True), so a bookmark or postcard keeps the look it was taken in. */
  function showStyle(to: "3d" | "wire") {
    viewStyle = to;
    const v = ctx.workspace.view;
    const want = to === "wire" ? "wireframe" : "true";
    if (!readonly && v && v.style !== want && ctx.workspace.pickView) ctx.workspace.pickView({ ...v, style: want });
  }
  function pressWire() {
    if (viewStyle !== "wire") return void showStyle("wire");
    const next = nextWireLook(wireLook);
    ownWire = next;
    const v = ctx.workspace.view;
    if (v && ctx.workspace.pickView) ctx.workspace.pickView({ ...v, wire: next });
  }
  let cut = $state(false);
  let seen = $state<"above" | "tilted" | "edge" | "free">("tilted");
  let sheet = $state<"palette" | "inspector" | null>(null);

  const style = $derived(pack ? (pack.styles.spine ?? Object.values(pack.styles)[0]!) : null);
  // The build's sums: the kernel's ship_sums of the recipe in the "Parts from" year (masses from the parts' figures,
  // the tank-wall block, the kind rows and the truss rule; propellant, thrust, exhaust and the ship record). Only the
  // latest ask lands (an older answer arriving late must not overwrite it).
  let sums = $state.raw<ShipSums | null>(null);
  /** The recipe `sums` answers: its words never pair a newer edit with an older answer. */
  let sumsFor = $state.raw<BuildRecipe | null>(null);
  let sumsFailed = $state<string | null>(null);
  let sumsAsk = 0;
  $effect(() => {
    const build = $state.snapshot(recipe);
    const y = year;
    const st = $state.snapshot(states) as ShipState[];
    const id = ++sumsAsk;
    void ctx.session
      .shipSums({ build, year: y, ...(st.length ? { states: st } : {}) })
      .then((r) => id === sumsAsk && (r.ok ? ((sums = r.sums), (sumsFor = build as BuildRecipe), (sumsFailed = null)) : (sumsFailed = r.message)))
      .catch((e) => id === sumsAsk && (sumsFailed = e instanceof Error ? e.message : String(e)));
  });
  const layout = $derived(pack && palette && sums ? buildLayout(recipe, palette, sums, year, sumsFor ?? recipe) : null);
  const massOf = (key: string): string => layout?.totals.mass_said[key] ?? "";
  const facts = $derived(layout ? layout.needs.drive : null);
  // A part with no mass yet leaves the build's masses unknown: delta-v and push are said as needing them.
  const massKnown = $derived(!!layout && !layout.totals.unmassed.length);
  const needsMass = $derived(layout?.totals.unmassed.length ? `needs part masses (${layout.totals.unmassed.length > 2 ? `${layout.totals.unmassed.slice(0, 2).join(", ")} and more` : layout.totals.unmassed.join(", ")})` : "");
  const partOf = (id: string) => palette?.parts.find((p) => p.id === id) ?? null;
  /** A ready-made wheel being placed (CW1): offered at ends and side ports, since against a hull it would turn through it. */
  const placingWheel = $derived(palette?.wheels?.find((w) => `wheel:${w.id}` === placing) ?? null);
  const placingPart = $derived(placingWheel ? partOf(placingWheel.hub) : placing ? partOf(placing) : null);
  const free = $derived(layout && placing ? freePoints(recipe, layout.placed, { sym: placingWheel ? 1 : sym, ...(placingPart ? { part: placingPart } : {}) }).filter((f) => !placingWheel || (!f.flip && f.place !== "hull" && f.place !== "bay")) : []);
  const chosen = $derived(layout?.placed.find((q) => q.key === selected) ?? null);
  // Copies clipped together round a hull move and paint together (the mock-up's symmetry groups).
  const groupOf = (key: string | null): string[] => {
    const b = recipe.parts.find((x) => x.key === key);
    if (!b) return [];
    const g = b.sym;
    return g ? recipe.parts.filter((x) => x.sym === g).map((x) => x.key) : [b.key];
  };

  const wheelAt = (f: FreePoint): WheelAt => ({ on: f.key, place: f.place, ...(f.point ? { point: f.point } : {}), ...(f.flip ? { flip: true } : {}) });
  // The ghost: the part being placed, tried at the hovered point.
  const ghostParts = (f: FreePoint, p: Part): BuiltPart[] => {
    // Clipping ×3 onto one of three copies clips onto each of the three.
    const on = groupOf(f.key);
    if (sym > 1 && on.length === sym && f.place !== "hull") return on.map((k, i) => ({ key: i ? `ghost-${i}` : "ghost", part: p.id, on: k, place: f.place, ...(f.point ? { point: f.point } : {}), ...(f.flip ? { flip: true } : {}) }));
    const n = f.place === "hull" ? sym : 1;
    const g = n > 1 ? `sym-${recipe.parts.length}` : undefined;
    return Array.from({ length: n }, (_, i) => ({ key: i ? `ghost-${i}` : "ghost", part: p.id, on: f.key, place: f.place, ...(f.point ? { point: f.point } : {}), ...(f.flip ? { flip: true } : {}), ...(f.place === "hull" ? { along: f.along ?? 0.5, clock_deg: ((f.clock_deg ?? 0) + (i * 360) / n) % 360 } : {}), ...(g ? { sym: g } : {}) }));
  };
  const shown = $derived.by(() => {
    if (!pack || !palette) return null;
    if (!layout) return buildShape(recipe, palette);
    const f = hover !== null ? free[hover] : undefined;
    if (!f || !placingPart) return layout;
    // The ghost is drawing alone: no sums for a part not yet placed.
    const wheel = placingWheel && addCrewWheel(recipe, [], palette, wheelAt(f), { kit: placingWheel.id, key: "ghost" });
    if (wheel) return buildShape(wheel.build, palette, wheel.parts.length);
    const tried = ghostParts(f, placingPart);
    return buildShape({ ...recipe, parts: [...recipe.parts, ...tried] }, palette, tried.length);
  });

  // --- the plan and the shopping list ---
  let planId = $state<string>(untrack(() => (saved?.plan ? "saved" : "")));
  let planShip = $state<DesignShip | null>(untrack(() => saved?.plan ?? null));
  $effect(() => {
    const id = planId;
    if (id === "") return void (planShip = null);
    if (id === "this") return void (planShip = ship);
    if (id === "saved" || id === "broker") return;
    void shipRecordOf(ctx.session, id).then((r) => planId === id && (planShip = r.ok ? (r.ship as unknown as DesignShip) : null));
  });
  // The plan's needs are the kernel's ship_sums of the plan record, with the crew set on this build.
  let planNeeds = $state.raw<ShipNeeds | null>(null);
  $effect(() => {
    const p = planShip ? { ...$state.snapshot(planShip), ...(recipe.crew !== undefined ? { crew: recipe.crew } : {}) } : null;
    if (!p) return void (planNeeds = null);
    void ctx.session.shipSums({ ship: p }).then((r) => planShip && (planNeeds = r.ok ? r.sums.needs : null));
  });
  const bars = $derived(planNeeds && layout ? budgets(needsFrom(planNeeds), layout.totals) : []);

  // --- fit-out (Alex 29 Nov 02:17: couches, sensors, shields and weapons are fitted on the designer) ---
  const seats = $derived(Object.values(recipe.fittings ?? {}).reduce((a, n) => a + n, 0) - (recipe.fittings?.berth ?? 0));
  const sensors = $derived((layout?.placed ?? []).filter((q) => q.part.kind === "dish"));
  // Weapons: their rings against a ship like this one, worked out by the kernel's reach block (effect_at_range).
  const weapons = $derived((layout?.placed ?? []).filter((q) => q.part.kind === "weapon" && q.part.weapon));
  let weaponSaid = $state<Record<string, string[]>>({});
  $effect(() => {
    const ws = weapons;
    const t = layout?.totals;
    const g = layout?.record.accel_g ?? 0;
    const target = palette?.weapon_target;
    if (tab !== "fit" || !ws.length || !t || !target) return;
    const tgt = { skin: { material: target.material, thickness_m: target.thickness_m }, radius_m: Math.max(1, t.across_m / 2), accel_m_s2: g * constant("g0") };
    void ctx.session.effectAtRange(ws.map((q) => ({ weapon: q.part.weapon!, target: tgt, distance_m: 1e5 }))).then((r) => {
      if (!r.ok) return void (weaponSaid = Object.fromEntries(ws.map((q) => [q.key, [r.message]])));
      weaponSaid = Object.fromEntries(ws.map((q, i) => {
        const e = r.effects[i]!;
        const said = rangeRings(e, q.part.name).map((x) => x.words);
        if (e.load) said.push(`It draws ${sayNumber(e.load.electric_w / 1e6, 3)} MW while it fires.`);
        return [q.key, [...said, ...e.missing]];
      }));
    });
  });
  function setShield(g: number) {
    recipe = { ...recipe, shield_g_cm2: g > 0 ? g : undefined };
  }
  function setLights(k: number) {
    recipe = { ...recipe, running_lights: k };
  }
  const lightsNow = $derived(indoorLights(recipe));
  /** Nothing said, and no engines: its rooms are lit, and it wears no lights outside. */
  const roomsOnly = $derived(lightsNow > 0 && !!layout && lightsSetting(recipe, layout.placed) === 0);
  function setFitting(id: string, n: number) {
    const f = { ...(recipe.fittings ?? {}) };
    if (n > 0) f[id] = Math.round(n);
    else delete f[id];
    recipe = { ...recipe, fittings: Object.keys(f).length ? f : undefined };
  }
  function setCrew(n: number) {
    recipe = { ...recipe, crew: n > 0 ? Math.round(n) : undefined };
  }

  // --- editing, with undo ---
  let undo: string[] = [];
  const push = () => {
    undo.push(JSON.stringify({ recipe: $state.snapshot(recipe), states: ownStates }));
    if (undo.length > 60) undo.shift();
  };
  function doUndo() {
    const u = undo.pop();
    if (!u) return toast("Nothing to undo");
    const was = JSON.parse(u) as { recipe: BuildRecipe; states: ShipState[] };
    recipe = was.recipe;
    ownStates = was.states;
    if (!ownStates.some((x) => x.id === shownState)) shownState = ownStates[0]?.id ?? null;
    selected = null;
    report = null;
  }
  /** A part's keys with its door's leaves, which are drawn as parts of their own. */
  const withLeaves = (keys: string[], placed: readonly { key: string }[]) => (keys.length ? [...keys, ...placed.filter((q) => keys.includes(leafOf(q.key) ?? "")).map((q) => q.key)] : keys);
  let n = 0;
  const keyFor = (id: string) => {
    let k: string;
    do k = `${id.replace(/[^a-z0-9]+/gi, "-")}-${++n}`;
    while (recipe.parts.some((b) => b.key === k));
    return k;
  };
  function arm(p: Part, w?: WheelKit) {
    if (readonly) return;
    if (placing === (w ? `wheel:${w.id}` : p.id)) return disarm();
    const from = p.year ?? (palette?.eras ? eraOf(p, palette.eras)?.from : undefined);
    if (from !== undefined && from > year) ((year = from), toast(`Moved the year to ${from} so the ${p.name.toLowerCase()} is offered${from > NOW ? " (a predicted part)" : ""}.`));
    // The first part needs no point: it starts the build.
    if (!recipe.parts.length && w) return void addWheel(w, null);
    if (!recipe.parts.length) {
      push();
      const b: BuiltPart = { key: keyFor(p.id), part: p.id };
      recipe = { ...recipe, parts: [b], ...(p.kind === "tank" && !recipe.fuels?.length && ship?.fuels ? { fuels: [...ship.fuels] } : {}) };
      selected = b.key;
      tab = "part";
      reframe++;
      return;
    }
    placing = w ? `wheel:${w.id}` : p.id;
    hover = null;
  }
  /** A crew wheel clipped on whole and turning (CW1): picked, so its settings are beside it. */
  function addWheel(w: WheelKit, at: WheelAt | null) {
    const got = palette && addCrewWheel($state.snapshot(recipe) as BuildRecipe, ownStates, palette, at, { kit: w.id }, shownState);
    if (!got) return;
    push();
    const first = !ownStates.length;
    recipe = got.build;
    ownStates = got.states;
    if (first) shownState = got.states[0]!.id;
    report = null;
    selected = got.hub;
    tab = "part";
    disarm();
    if (!at) reframe++;
    toast(`${w.name.replace(/^./, (c) => c.toUpperCase())} clipped on, turning for weight. Its size, rooms and weight are on the Selected tab.`);
  }
  function setWheel(w: CrewWheel, to: Partial<WheelSettings>) {
    if (!palette) return;
    const got = setCrewWheel($state.snapshot(recipe) as BuildRecipe, ownStates, palette, w.hub, to);
    recipe = got.build;
    ownStates = got.states;
    report = null;
    if (!recipe.parts.some((b) => b.key === selected)) selected = w.hub;
  }
  function spinWheel(w: CrewWheel, spin: ShipSpin | null, fresh: boolean) {
    if (!palette) return;
    if (fresh) push();
    const first = !ownStates.length;
    ownStates = spinCrewWheel($state.snapshot(recipe) as BuildRecipe, ownStates, palette, w.hub, shownState, spin);
    if (first) shownState = ownStates[0]?.id ?? null;
  }
  function disarm() {
    placing = null;
    hover = null;
  }
  function commit(i: number) {
    const f = free[i];
    if (!f || !placingPart) return;
    if (placingWheel) return addWheel(placingWheel, wheelAt(f));
    push();
    const parts = ghostParts(f, placingPart).map((b) => ({ ...b, key: keyFor(placingPart.id) }));
    const g = parts.length > 1 && f.place !== "hull" ? `sym-${parts[0]!.key}` : undefined;
    if (g) for (const b of parts) b.sym = g;
    recipe = { ...recipe, parts: [...recipe.parts, ...parts], ...(placingPart.kind === "tank" && !recipe.fuels?.length && (planShip ?? ship)?.fuels ? { fuels: [...(planShip ?? ship)!.fuels!] } : {}) };
    report = null;
    const on = layout?.placed.find((q) => q.key === f.key)?.part.name ?? "the build";
    toast(`${placingPart.name}${parts.length > 1 ? ` ×${parts.length}` : ""} clipped ${f.place === "hull" ? "on the hull" : f.place === "bay" ? "inside" : f.place === "port" ? "at a side port" : f.flip ? "nose to nose" : f.place === "front" ? "in front" : "behind"} of ${on.toLowerCase()}.`);
    // The part stays picked after clipping (the mock-up's default), and the next drop clips the same part again.
    selected = parts[0]!.key;
    tab = "part";
    hover = null;
  }
  function edit(keys: string[], f: (b: BuiltPart, part: Part) => BuiltPart) {
    if (readonly || !palette) return;
    recipe = { ...recipe, parts: recipe.parts.map((b) => { const p = partOf(b.part); return keys.includes(b.key) && p ? f(b, p) : b; }) };
    report = null;
  }
  // Stretch and widen by the part's own law; real hardware says it comes in its sizes.
  const sizeOf = (b: BuiltPart, p: Part) => ({ L: b.length_m ?? p.shape.length_m, R: b.radius_m ?? p.shape.radius_m });
  function setSize(keys: string[], L: number | null, R: number | null) {
    edit(keys, (b) => ({ ...b, ...(L !== null ? { length_m: Math.max(0.2, L) } : {}), ...(R !== null ? { radius_m: Math.max(0.05, R) } : {}) }));
  }
  function setClock(keys: string[], c: number) {
    const base = recipe.parts.find((b) => b.key === keys[0])?.clock_deg ?? 0;
    edit(keys, (b) => ({ ...b, clock_deg: ((((b.clock_deg ?? 0) - base + c) % 360) + 360) % 360 }));
  }
  function setAlong(keys: string[], a: number) {
    edit(keys, (b) => ({ ...b, along: a }));
  }
  const endsOf = (b: BuiltPart): [number, number] => b.ends ?? [1, 1];
  function setEnds(keys: string[], stern: number | null, nose: number | null) {
    edit(keys, (b) => {
      const [s, n] = endsOf(b);
      const to: [number, number] = [stern ?? s, nose ?? n];
      const { ends: _, ...own } = b;
      return to[0] === 1 && to[1] === 1 ? own : { ...own, ends: to };
    });
  }
  function setLean(keys: string[], m: number, end: "lean_m" | "lean_nose_m" = "lean_m") {
    edit(keys, ({ [end]: _, ...own }) => (Math.abs(m) < 0.01 ? own : { ...own, [end]: m }) as BuiltPart);
  }
  function setTip(keys: string[], m: number) {
    edit(keys, ({ tip_m: _, ...own }) => (Math.abs(m) < 0.01 ? own : { ...own, tip_m: m }));
  }
  function setOut(keys: string[], m: number) {
    edit(keys, ({ out_m: _, ...own }) => (m < 0.01 ? own : { ...own, out_m: m }));
  }
  function setSink(keys: string[], m: number) {
    edit(keys, ({ sink_m: _, ...own }) => (m < 0.01 ? own : { ...own, sink_m: m }));
  }
  const lengthOf = (key: string): number => {
    const b = recipe.parts.find((q) => q.key === key);
    return b?.length_m ?? (b && partOf(b.part)?.shape.length_m) ?? 1;
  };
  // --- a door for craft to go through (doors.ts): one record on the part, and a pose for it in the ship's states ---
  const DOOR_SIDES: readonly [DoorSide, string][] = [["nose", "Front end"], ["stern", "Back end"], ["top", "Top"], ["underside", "Underside"], ["starboard", "Starboard side"], ["port-side", "Port side"]];
  const DOOR_WAYS: readonly [DoorOpens, string][] = [["leaves", "Two leaves"], ["slide", "Slides apart"], ["ramp", "Ramp"], ["up", "Swings up"]];
  function addDoor(keys: string[], p: Part) {
    push();
    edit(keys, (b) => ({ ...b, door: usualDoor(p) }));
    const got = doorStates(ownStates, keys, shownState);
    ownStates = got.states;
    showState(got.shown);
  }
  function removeDoor(keys: string[]) {
    push();
    edit(keys, ({ door: _d, shut: _s, visitors: _v, ...own }) => own);
    ownStates = withoutDoors(ownStates, keys, recipe.parts.some((b) => b.door));
    if (!ownStates.some((s) => s.id === shownState)) shownState = ownStates[0]?.id ?? null;
  }
  const setDoor = (keys: string[], to: Partial<BuiltDoor>) => edit(keys, (b) => (b.door ? { ...b, door: { ...b.door, ...to } } : b));
  /** Whether a door stands shut in the state shown. */
  const doorShut = (b: BuiltPart): boolean => ((p) => (p ? p === "shut" : builtShut(b)))(states.find((s) => s.id === shownState)?.poses?.[b.key]);
  /** The room behind a part's door, or behind the gate it comes with. */
  const behindOf = (key: string) => layout?.placed.find((q) => q.key === key)?.behind;
  function standDoor(keys: string[], pose: DoorPose) {
    push();
    if (!ownStates.length) return void edit(keys, (b) => ({ ...b, shut: pose === "shut" }));
    const at = shownState ?? ownStates[0]!.id;
    ownStates = ownStates.map((s) => (s.id === at ? { ...s, poses: { ...s.poses, ...Object.fromEntries(keys.map((k) => [k, pose])) } } : s));
  }
  function removeSel() {
    if (readonly || !selected) return;
    push();
    // A part comes off with everything clipped to it, and its copies round the hull with it.
    const gone = new Set(groupOf(selected));
    for (let grew = true; grew; ) {
      grew = false;
      for (const b of recipe.parts) if (b.on && gone.has(b.on) && !gone.has(b.key)) (gone.add(b.key), (grew = true));
    }
    const doors = recipe.parts.filter((b) => (b.door || behindOf(b.key)) && gone.has(b.key)).map((b) => b.key);
    recipe = { ...recipe, parts: recipe.parts.filter((b) => !gone.has(b.key)) };
    if (doors.length) {
      ownStates = withoutDoors(ownStates, doors, recipe.parts.some((b) => b.door));
      if (!ownStates.some((s) => s.id === shownState)) shownState = ownStates[0]?.id ?? null;
    }
    toast(`Removed ${gone.size} part${gone.size > 1 ? "s" : ""}.`);
    selected = null;
    report = null;
  }
  function paint(keys: string[], c: string) {
    push();
    edit(keys, (b) => ({ ...b, paint: c }));
  }
  // Paints are the build's own data (a recipe value, like a name), not the screen's colours.
  const PAINTS = PAINT_SWATCHES;
  // Finishes: the material library's materials (YD9), and the build's own, each shown as a small flat swatch drawn
  // from its recipe. The builder's own surfaces (lit windows, dark openings) are not offered as paint.
  const library = $derived(looks ? new Library(looks, recipe.looks) : null);
  const HIDDEN = new Set<string>(Object.values(FINISH_MATERIAL).filter((id) => id !== "solar-cells"));
  const finishes = $derived(library ? library.materials.filter((m) => !HIDDEN.has(m.id)) : []);
  const swatchUrls = new Map<string, string>();
  function swatchUrl(lib: Library, id: string, px = 52, metres = 2.5): string {
    const key = `${id}|${px}|${metres}|${JSON.stringify(lib.material(id))}`;
    let url = swatchUrls.get(key);
    if (url) return url;
    const c = document.createElement("canvas");
    c.width = c.height = px;
    const x = c.getContext("2d");
    if (!x) return "";
    x.putImageData(new ImageData(swatch(lib, id, px, metres), px, px), 0, 0);
    url = c.toDataURL();
    swatchUrls.set(key, url);
    return url;
  }
  // The texturizer (design 10.4): a family and a few settings write a texture recipe; "Use on this part" keeps it with
  // the build as a finish of its own.
  let tz = $state<TexturizerSettings>({ ...TEXTURIZER_DEFAULTS });
  let tzOpen = $state(false);
  const TZ_SLIDERS: [keyof TexturizerSettings, string][] = [["regularity", "Even"], ["contrast", "Contrast"], ["relief", "Relief"], ["wear", "Wear"], ["spread", "Spread"]];
  const tzPreview = $derived.by(() => {
    if (!library || !tzOpen) return "";
    const t = texturize(tz, "preview-texture");
    const lib = new Library(looks ?? undefined, recipe.looks, { textures: [t], materials: [{ id: "preview", colour: [0.62, 0.62, 0.6], layers: texturizedLayers(tz, t.id) }] });
    return swatchUrl(lib, "preview", 96, Math.max(0.02, tz.size_m * 3));
  });
  function useTexture(keys: string[]) {
    if (!keys.length) return;
    const own = recipe.looks ?? { materials: [], textures: [] };
    const n = (own.materials?.length ?? 0) + 1;
    const t = texturize(tz, `own-texture-${n}`);
    const was = chosen?.built.paint;
    const base = was && !was.startsWith("#") ? was : "paint-white";
    const colour = was?.startsWith("#") ? hexColour(was) : undefined;
    const m = { id: `own-${n}`, name: `${TEXTURE_FAMILY_WORDS[tz.family].name} finish ${n}`, base, ...(colour ? { colour } : {}), layers: texturizedLayers(tz, t.id) };
    push();
    recipe = { ...recipe, looks: { ...own, materials: [...(own.materials ?? []), m], textures: [...(own.textures ?? []), t] } };
    edit(keys, (b) => ({ ...b, paint: m.id }));
    toast(`Made ${m.name} and painted it on. It is kept with this build.`);
  }
  // One drag of the slider is one step back.
  let wearing = false;
  function wearHull(wear: number) {
    if (!wearing) push();
    wearing = true;
    recipe = { ...recipe, looks: { ...recipe.looks, livery: { ...recipe.looks?.livery, wear } } };
  }
  // Its face (SF1): kept with the build's looks, so it is worn wherever the ship is drawn. The expressions are a pack's;
  // trying one here is only a look, since in the picture the ship's readings choose.
  const faceSet = $derived(ctx ? facesHere(ctx.session.stack().base) : null);
  const faceNow = $derived(recipe.looks?.face && !recipe.looks.face.off ? recipe.looks.face : null);
  let faceTried = $state<string | null>(null);
  const faceTriedPose = $derived<FacePose>(faceTried && faceSet?.expressions[faceTried] ? poseOf(faceSet.expressions[faceTried] as PoseData) : CALM);
  const facePlay = new FacePlay("shipyard");
  function setFace(f: FaceWear) {
    push();
    recipe = { ...recipe, looks: { ...recipe.looks, face: f } };
  }
  const hexColour = (h: string): [number, number, number] => {
    const n = parseInt(h.slice(1), 16);
    const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
    return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
  };

  // --- toasts and popovers ---
  let toastText = $state<string | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  function toast(t: string) {
    toastText = t;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastText = null), 3600);
  }
  let pop = $state<"ships" | "can" | "notes" | "broker" | null>(null);

  // "What can it do?": the kernel judges the build as it stands at a few worlds; nothing is refused.
  const WORLDS = ["Earth", "Mars", "Venus"];
  let report = $state<{ ship: NavShip; worlds: ShipAtWorld[] } | null>(null);
  let asking = $state(false);
  let askFailed = $state<string | null>(null);
  async function whatCanItDo() {
    if (!layout) return;
    pop = "can";
    asking = true;
    askFailed = null;
    const r = await ctx.session.shipAtWorld({ fixture: "sol", ship: layout.record as unknown as NavShip, worlds: WORLDS });
    asking = false;
    if (r.ok) report = { ship: r.report.ship, worlds: r.report.worlds };
    else askFailed = r.message;
  }

  // --- the ship broker (CM16 part 1): "Build it for me" from a plain sentence; "I'll build her myself" sets the same sums as
  // budgets on a blank build. The sums are renderer ship-broker.ts drawUp: the planner's courses, the ledger's masses
  // and the rocket equation. The broker's name is the GM's to change, kept per device.
  const BROKER_KEY = "sse4.builder.broker-name";
  const storedBroker = () => { try { return localStorage.getItem(BROKER_KEY); } catch { return null; } };
  let brokerName = $state(storedBroker() || "Halvard Yards");
  const keepBroker = (v: string) => { brokerName = v; try { localStorage.setItem(BROKER_KEY, v); } catch { /* per device only */ } };
  const where = $derived(chart ? navFromScene(chart, [], seenFromPresent(ctx.workspace)) : null);
  const places = $derived(where?.bodies ?? []);
  const placeName = (a: string) => places.find((b) => b.address === a)?.label ?? a;
  let job = $state<BrokerJob>({ name: "", what: "cargo", cargo_t: 50, crew: 3, from: "", to: "", back: true, loaded: "out", reuse: true, refuel: false, pace: "cheap", year: untrack(() => year) });
  $effect(() => {
    const bs = places;
    if (bs.length < 2) return;
    untrack(() => {
      if (!bs.some((b) => b.address === job.from)) job.from = bs[Math.min(2, bs.length - 1)]!.address;
      if (!bs.some((b) => b.address === job.to) || job.to === job.from) job.to = bs.find((b) => b.address !== job.from)!.address;
    });
  });
  let brokering = $state(false);
  let brokerSaid = $state<BrokerResult | null>(null);
  let brokerWorlds = $state<ShipAtWorld[] | null>(null);
  let brokerAskFailed = $state<string | null>(null);
  let fuelRecipes: Record<string, string[]> | null = null;
  const herName = (j: BrokerJob) => j.name.trim() || `${placeName(j.to)} ${j.back ? "runner" : "one-way"}`;
  async function drawHerUp(j: BrokerJob, mine = false) {
    const nav = where?.nav;
    if (!pack || !palette?.broker || !nav || !j.from || !j.to || j.from === j.to) return;
    job = j;
    year = j.year;
    brokering = true;
    brokerSaid = null;
    brokerWorlds = null;
    brokerAskFailed = null;
    try {
      fuelRecipes ??= await readFuelRecipes(ctx.session);
      const drives = brokerDrives(palette, fuelRecipes);
      const doors = brokerDoors(ctx.session, { year: j.year, nav, placeName });
      const named = { ...j, name: herName(j) };
      const got = await drawUp(named, palette, palette.broker, drives, doors);
      brokerSaid = got;
      if (!got.ok) return;
      const summed = await ctx.session.shipSums({ build: got.recipe, year: j.year });
      if (!summed.ok) throw new Error(summed.message);
      const record = summed.sums.record as unknown as DesignShip;
      push();
      notes = [];
      selected = null;
      placing = null;
      if (mine) {
        // The same questions, a blank canvas: the drawn-up ship becomes the plan whose needs set the budgets.
        openStates([]);
        recipe = { format: "sse.build/1", name: named.name, parts: [], fuels: [got.drive.fuel], ...(j.crew > 0 ? { crew: j.crew } : {}), ...(j.cargo_t > 0 ? { cargo_t: j.cargo_t } : {}) };
        planShip = { ...record, name: named.name };
        planId = "broker";
        opened = "broker:mine";
        pop = null;
        toast(`The budgets are ${named.name}'s, as ${brokerName} would draw her. Fill them part by part.`);
      } else {
        openStates([]);
        recipe = got.recipe;
        planId = "";
        opened = "broker";
        reframe++;
        // The system's own record carries each world's air, as the Route screen asks it; a fixture chart or a player's
        // seat asks the inline system, which has none.
        const at = chart && !chart.fixture && ctx.session.seat.authority === "gm" ? { system: chart.system } : { nav };
        const w = await ctx.session.shipAtWorld({ ...at, ship: record as unknown as NavShip, worlds: [j.to, j.from] });
        if (w.ok) brokerWorlds = w.report.worlds;
        else brokerAskFailed = w.message;
      }
    } catch (e) {
      brokerSaid = { ok: false, why: `The broker could not finish the sums: ${e instanceof Error ? e.message : String(e)}`, outs: [] };
    } finally {
      brokering = false;
    }
  }
  const kmsOf = (m_s: number) => `${sayNumber(m_s / 1e3, 0, { decimals: 1 })} km/s`;
  const tonnes = (x: number) => `${sayNumber(x, 0, { decimals: x >= 100 || Number.isInteger(x) ? 0 : 1 })} t`;
  /** The broker's verdict on one world: can she land and take off there, in words. The reason is the check's worst
   * danger as the kernel words it (what goes wrong, and the figures). */
  const worst = (c: WorldCheck | undefined): string => {
    const d = c?.dangers?.find((x) => x.level === "danger") ?? c?.dangers?.find((x) => x.level === "caution");
    return d ? `${d.if_wrong} (${d.why})` : (c?.why.at(-1) ?? "");
  };
  function landingWords(w: ShipAtWorld): string {
    const land = w.checks.filter((c) => c.id === "powered-landing" || c.id === "runway-landing" || c.id === "entry");
    const up = w.checks.find((c) => c.id === "take-off");
    const can = land.find((c) => c.verdict === "safe" || c.verdict === "risky");
    if (!can) {
      const why = worst(land.find((c) => c.id === "powered-landing") ?? land[0]);
      return `She can't land on ${w.name}${why ? `: ${why}` : ""}. She waits in orbit there.`;
    }
    if (!up || up.verdict === "not-here" || up.verdict === "dangerous") return `She could get down onto ${w.name}, but not back up${up ? `: ${worst(up)}` : ""}.`;
    return `She can land on ${w.name} and lift off again (${verdictWords(up.verdict)}).`;
  }


  // --- the stage: 3D over the fixed blueprint room ---
  let stage = $state<HTMLElement | null>(null);
  let canvas = $state<HTMLCanvasElement | null>(null);
  let scene = $state<BuilderScene | null>(null);
  let noGpu = $state(false);
  let box = $state({ w: 800, h: 500 });
  const PRESET = { above: { yaw: -90, pitch: 89 }, tilted: { yaw: -62, pitch: 24 }, edge: { yaw: -90, pitch: 0 } } as const;
  let cam = $state({ yaw: -62, pitch: 24, zoom: 1, pan: [0, 0] as [number, number] });
  // The 3D: a layer on the world stage (step D), clear so the blueprint room's page shows through. The stage owns the
  // renderer, its size and the frames; the build's scene is made again only when the skin changes.
  let world = $state.raw<Stage | null>(null);
  $effect(() => {
    if (!canvas || !stage) return;
    const s = createStage({
      host: stage,
      canvas,
      layer: SHIP_DEVICE,
      clear: true,
      fallback: "none",
      onnogpu: () => (noGpu = true),
      // The one camera controller on the canvas (drag turns and makes "Seen from" Free, Shift, two fingers or the
      // middle button slide, the wheel zooms where it does not stretch the chosen part, a press picks or places) and
      // the build camera's port.
      camera: {
        target: canvas,
        get: camNow,
        set: camTake,
        limits: () => CAM_LIMITS,
        fovY: () => scene?.framing().fovY ?? 0.6,
        slide: "screen",
        enabled: () => true,
        onturned: () => seen !== "free" && (seen = "free"),
        onpress: pressAt,
        toPose: (o) => {
          const f = buildFrame();
          return f ? poseOfModel(o, f) : null;
        },
        fromPose: (p) => {
          const f = buildFrame();
          if (!f) return "the build is not drawn yet";
          // A card of this ship in one of its states (YD19): it is put in that state first, so the camera frames it.
          const [of, state] = p.about.split("#");
          if (of !== f.about.split("#")[0]) return modelOfPose(p, f, CAM_LIMITS);
          if (state && state !== shownState && states.some((x) => x.id === state)) {
            shownState = state;
            stand?.go(state, pictureNow(), 0);
            standFresh = true;
            standNow();
          }
          const g = buildFrame() ?? f;
          return modelOfPose({ ...p, about: g.about }, g, CAM_LIMITS);
        },
      },
      // Each frame is offered to a postcard's still being taken (photograph-build.ts), in the same task as the draw so
      // the canvas still holds it.
      ondrawn: (f) => {
        if (scene && f.backend !== "canvas2d") stage?.dispatchEvent(new CustomEvent("sse-frame", { bubbles: true, detail: { canvas, backend: f.backend } }));
      },
      animate: () => (standMoves || (!!faceNow && !calm())) && !covered(),
      drawLayer: (f) => {
        if (!scene) return false;
        standNow();
        if (faceNow) scene.feel(facePlay.at(faceTriedPose, pictureNow() / 1000, calm()));
        // Its lamps: a frame is drawn again when the next one changes, and none in between.
        const wait = scene.beat(calm() ? null : pictureNow() / 1000);
        clearTimeout(beat);
        if (Number.isFinite(wait) && !covered()) beat = setTimeout(() => world?.invalidate(), Math.max(20, wait * 1000 + 5));
        scene.draw({ yaw_deg: cam.yaw, pitch_deg: cam.pitch, zoom: cam.zoom, pan: cam.pan }, f.width, f.height);
        // A state that makes the ship longer or sets it turning is stood further off at the same zoom: the camera is told
        // again, or a postcard taken now would stand as near as the last state's did.
        const r = scene.framing().radius_m;
        if (r !== framedAt) {
          framedAt = r;
          world?.moved();
        }
        return true;
      },
    });
    world = s;
    untrack(() => onport)?.(s.port);
    // `close` does not bubble, so it is heard on its way down.
    const uncovered = () => s.invalidate();
    document.addEventListener("close", uncovered, true);
    return () => {
      document.removeEventListener("close", uncovered, true);
      untrack(() => onport)?.(null);
      clearTimeout(beat);
      s.dispose();
      world = null;
      scene = null;
    };
  });
  // The camera of a kept design, kept current on the workspace, so Take a postcard puts it on the card (a build not
  // kept as a design has none to keep).
  $effect(() => {
    const w = world;
    if (!w || readonly || !about || !onport) return;
    const ws = ctx.workspace;
    const off = w.port.onpose((c) => (ws.camera = c));
    ws.camera = w.port.pose();
    return () => {
      off();
      untrack(() => (ws.camera = null));
    };
  });
  $effect(() => {
    const w = world;
    const lk = looks;
    if (!w || !style?.skin || !lk) return;
    void w.setLayer(builderLayer(style.skin, { segments: 24, looks: [lk] })).then((m) => {
      if (world === w) scene = m;
    });
  });
  $effect(() => {
    if (!stage) return;
    const ro = new ResizeObserver(() => stage && (box = { w: Math.max(1, stage.clientWidth), h: Math.max(1, stage.clientHeight) }));
    ro.observe(stage);
    return () => ro.disconnect();
  });
  const markers = $derived<BuilderMarker[]>(free.map((f) => ({ at: f.at, kind: f.place === "hull" ? "hull" : f.place === "bay" ? "bay" : "end" })));
  // The blueprint's inks from the theme; read again when the theme changes (the shell rewrites the root's style).
  let ink = $state<{ line: string; label: string } | undefined>(undefined);
  let stageGround = $state<string | undefined>(undefined);
  $effect(() => {
    if (!stage) return;
    const el = stage;
    const read = () => {
      const cs = getComputedStyle(el);
      const line = cs.getPropertyValue("--sse-bench-stage-line").trim();
      const label = cs.getPropertyValue("--sse-bench-stage-ink").trim();
      if (line && label && (line !== ink?.line || label !== ink?.label)) ink = { line, label };
      const g = cs.getPropertyValue("--sse-bench-stage").trim();
      if (g && g !== stageGround) stageGround = g;
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true });
    return () => mo.disconnect();
  });
  let lastFrame = 0;
  $effect(() => {
    const s = scene;
    const l = shown;
    if (!s || !l || !l.pieces.length) return;
    const paints: Record<string, string> = {};
    for (const b of recipe.parts) if (b.paint) paints[b.key] = b.paint;
    // A door's leaves are the part's own wall.
    for (const q of l.placed) if (leafOf(q.key) && q.built.paint) paints[q.key] = q.built.paint;
    const frame = reframe !== lastFrame;
    lastFrame = reframe;
    s.show({ layout: l, placed: l.placed, name: recipe.name, ghost: hover !== null ? "ghost" : null, selected: withLeaves(groupOf(selected), l.placed), paints, ...(recipe.looks ? { looks: recipe.looks } : {}), markers, hover, wire: viewStyle === "wire" ? wireLook : false, ...(stageGround ? { wireGround: stageGround } : {}), cut, face: faceNow, indoor: indoorLights(recipe), windows: windowed(recipe), lights: lightsSetting(recipe, l.placed), frame, ...(ink ? { ink } : {}) });
    standFresh = true;
    world?.invalidate();
  });
  // --- how the ship stands (YD19): its state, a change between two, and its spin, on the picture's clock ---
  const calm = () => still || matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** A change is shown in a few seconds here, however long it takes on the ship: a look at it, not the deed. */
  const LOOK_MS = 4000;
  const stand = $derived.by(() => {
    if (!states.length || !layout) return null;
    const at = untrack(() => shownState);
    return new ShipStand(layout.placed, states, states.some((x) => x.id === at) ? at : (states[0]?.id ?? null), turnsSummed(sums?.states));
  });
  let beat: ReturnType<typeof setTimeout> | undefined;
  let standMoves = false;
  /** A dialog over the yard (Orac's, Help): the ship rests behind it, so the frames of a turning wheel or a
   * blinking lamp do not hold up the work in front. Its clock runs on, so it is where it should be when the dialog closes. */
  const covered = () => [...document.querySelectorAll("dialog:modal")].some((d) => !d.contains(stage ?? null));
  let standFrame: ShipFrame | null = null;
  let standFresh = true;
  /** The framed radius the camera was last reported at. */
  let framedAt = 0;
  function standNow() {
    if (!scene || (!standFresh && !standMoves)) return;
    standFresh = false;
    // A part being placed is offered on the ship as built, where its points are.
    const s = placing ? null : stand;
    const held = readonly && standing?.k !== undefined && standing.k < 1 ? standing : null;
    standFrame = !s ? null : held ? s.partWay(held.from ?? null, held.state, held.k!) : s.at(pictureNow(), calm());
    standMoves = standFrame?.moving ?? false;
    scene.stand(standFrame);
  }
  $effect(() => {
    void [stand, placing, standing?.state, standing?.from, standing?.k, scene];
    standFresh = true;
    untrack(() => world?.invalidate());
  });
  /** The part picked, turning by itself from here on: in the state shown, or in the first of its own beside the ship as built. */
  function spinPicked(keys: string[]) {
    push();
    if (!ownStates.length) {
      ownStates = [{ id: "as-built", name: "As built", to: [{ state: "turning", s: 60 }] }, { id: "turning", name: "Turning", to: [{ state: "as-built", s: 60 }] }];
      showState("turning");
    }
    const at = shownState ?? ownStates[0]!.id;
    ownStates = ownStates.map((s) => (s.id === at ? spinSection(s, keys) : s));
    tab = "states";
  }
  function showState(id: string | null) {
    if (id === shownState && stand?.state === id) return;
    shownState = id;
    // A state just added is not in the stand yet: the stand made with it opens on it.
    if (!stand || stand.state === id) return;
    stand.go(id, pictureNow(), calm() ? 0 : LOOK_MS);
    standFresh = true;
    world?.invalidate();
  }
  $effect(() => {
    const to = standing?.state;
    if (readonly && to !== undefined) untrack(() => showState(to));
  });
  // Turning, sliding or zooming only draws again: the build's scene stays as shown.
  $effect(() => {
    void [cam.yaw, cam.pitch, cam.zoom, cam.pan];
    untrack(() => world?.moved());
  });
  // "Seen from": a short turn to the preset; a drag makes it Free.
  let tween = 0;
  function seeFrom(s: typeof seen) {
    seen = s;
    if (s === "free") return;
    const to = PRESET[s];
    const from = { ...cam };
    // On the picture time (CLK4).
    const t0 = pictureNow();
    const id = ++tween;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = (t: number) => {
      if (id !== tween) return;
      const k = reduce ? 1 : Math.min(1, (t - t0) / 240);
      const e = 1 - (1 - k) ** 3;
      cam = { yaw: from.yaw + (to.yaw - from.yaw) * e, pitch: from.pitch + (to.pitch - from.pitch) * e, zoom: from.zoom + (1 - from.zoom) * e, pan: [from.pan[0] * (1 - e), from.pan[1] * (1 - e)] };
      if (k < 1) pictureFrame(step);
    };
    pictureFrame(step);
  }

  // --- pointer: turn, slide, pick, place, stretch ---
  let tip = $state<{ x: number; y: number; said: SaidWords } | null>(null);
  let paletteDrag: { part: Part; wheel?: WheelKit; x: number; y: number; moved: boolean } | null = null;
  const local = (e: PointerEvent | WheelEvent) => {
    const r = stage!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, inside: e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom };
  };
  const pickAt = (x: number, y: number) => {
    const h = scene?.pick(x, y, box.w, box.h) ?? { marker: null, part: null };
    return h.part ? { ...h, part: leafOf(h.part) ?? h.part } : h;
  };
  const placeWords = (f: FreePoint): SaidWords => {
    const on = layout?.placed.find((q) => q.key === f.key)?.part.name.toLowerCase() ?? "";
    // A part's name comes from whichever pack supplied it, so it stays plain words (Words), never markup.
    return f.place === "hull" ? [{ b: "On the hull" }, ` of ${on} · ${Math.round(f.clock_deg ?? 0)}° round, ${Math.round((f.along ?? 0.5) * 100)}% along${sym > 1 ? ` · ×${sym}` : ""}`] : f.place === "bay" ? [{ b: "Inside" }, ` ${on}`] : f.place === "port" ? [{ b: "At a side port" }, ` of ${on}`] : f.flip ? [{ b: "Nose to nose" }, ` with ${on}`] : [{ b: f.place === "front" ? "In front" : "Behind" }, ` of ${on}`];
  };
  function hoverAt(L: { x: number; y: number; inside: boolean }) {
    if (!L.inside) return void (tip = null);
    const h = pickAt(L.x, L.y);
    if (placing) {
      if (h.marker !== hover) hover = h.marker;
      const f = h.marker !== null ? free[h.marker] : undefined;
      tip = f ? { x: L.x, y: L.y, said: placeWords(f) } : null;
    } else {
      const q = h.part ? layout?.placed.find((p) => p.key === h.part) : undefined;
      tip = q ? { x: L.x, y: L.y, said: [`${q.part.name} · `, { mut: q.built.on ? (q.built.place === "hull" ? "on the hull" : q.built.place === "bay" ? "inside" : q.built.place === "front" ? "in front" : "behind") : "root" }] } : null;
    }
  }
  // The camera as the one controller and the port see it (renderer stage/control.ts, stage/port.ts): turn and tilt in
  // radians, `dist` the inverse of the zoom, the slide across the picture in framed radii. A hand on it stops a turn to
  // a "Seen from" preset.
  const RAD = Math.PI / 180;
  const CAM_LIMITS = { pitch: 89 * RAD, near: 1 / 40, far: 1 / 0.3 };
  const camNow = (): OrbitCam => ({ yaw: cam.yaw * RAD, pitch: cam.pitch * RAD, dist: 1 / cam.zoom, pan: [cam.pan[0], cam.pan[1]] });
  function camTake(o: OrbitCam) {
    tween++;
    cam = { yaw: o.yaw / RAD, pitch: o.pitch / RAD, zoom: 1 / o.dist, pan: [o.pan[0], o.pan[1]] };
  }
  /** What a pose of this camera names: the design, and the state it stands in when it has any (YD19). */
  const aboutNow = $derived.by(() => {
    const of = about ?? `design:${recipe.name}`;
    return !shownState || !states.length || of.includes("#") ? of : `${of}#${shownState}`;
  });
  function buildFrame() {
    const f = scene?.framing();
    return f && f.radius_m > 0 ? { about: aboutNow, ...f } : null;
  }
  // Hover says what is under the pointer while no button is down; a press that did not move picks or places.
  function stageHover(e: PointerEvent) {
    if (e.buttons) return;
    hoverAt(local(e));
  }
  function pressAt(e: PointerEvent) {
    const L = local(e);
    const h = pickAt(L.x, L.y);
    if (placing) return void (h.marker !== null && commit(h.marker));
    selected = h.part;
    if (h.part && tab !== "states") tab = "part";
  }
  // Over the chosen part the wheel stretches it (taken here, before the camera controller sees it); elsewhere the
  // controller zooms.
  function stageWheel(e: WheelEvent) {
    const L = local(e);
    // Over the selected part the wheel stretches it, Shift widens; elsewhere it zooms.
    if (!placing && selected && !readonly) {
      const h = pickAt(L.x, L.y);
      const grp = groupOf(selected);
      if (h.part && grp.includes(h.part) && chosen) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const p = chosen.part;
        const k = e.deltaY < 0 ? 1.06 : 1 / 1.06;
        const base = partOf(chosen.built.part);
        if (base && (e.shiftKey ? base.scale.widen : base.scale.stretch)) {
          if (!wheelBusy) push();
          wheelBusy = true;
          clearTimeout(wheelT);
          wheelT = setTimeout(() => (wheelBusy = false), 500);
          const s = sizeOf(chosen.built, base);
          if (e.shiftKey) setSize(grp, null, s.R * k);
          else setSize(grp, s.L * k, null);
        } else toast(`${p.name} comes in the sizes its pack offers.`);
        return;
      }
    }
  }
  let wheelBusy = false;
  let wheelT: ReturnType<typeof setTimeout> | undefined;
  // Drag a part from the list onto a glowing point; a press without a drag arms it.
  function paletteDown(e: PointerEvent, p: Part, w?: WheelKit) {
    paletteDrag = { part: p, ...(w ? { wheel: w } : {}), x: e.clientX, y: e.clientY, moved: false };
    e.preventDefault();
  }
  function docMove(e: PointerEvent) {
    const d = paletteDrag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
      d.moved = true;
      if (placing !== (d.wheel ? `wheel:${d.wheel.id}` : d.part.id)) arm(d.part, d.wheel);
      sheet = null;
    }
    if (d.moved && stage) hoverAt(local(e));
  }
  function docUp(e: PointerEvent) {
    const d = paletteDrag;
    if (!d) return;
    paletteDrag = null;
    if (!d.moved) {
      arm(d.part, d.wheel);
      if (matchMedia("(max-width: 820px)").matches) sheet = null;
      return;
    }
    if (!stage) return;
    const L = local(e);
    if (L.inside) {
      const h = pickAt(L.x, L.y);
      if (h.marker !== null) commit(h.marker);
    }
  }
  function key(e: KeyboardEvent) {
    if ((e.target as HTMLElement | null)?.matches?.("input,select,textarea") || readonly) return;
    if (e.key === "Escape") (placing ? disarm() : (selected = null), (pop = null));
    if ((e.key === "Delete" || e.key === "Backspace") && selected) (removeSel(), e.preventDefault());
    if ((e.ctrlKey || e.metaKey) && e.key === "z") (doUndo(), e.preventDefault());
  }

  // --- the parts list, by what parts are for (the mock-up's groups), every part shown; those not yet flown by the year are faint ---
  const fromYear = (p: Part) => p.year ?? (palette?.eras ? eraOf(p, palette.eras)?.from : undefined);
  // Rocket stages and engines (some 1,200, from the history pack) are listed only while the build uses them; every one
  // still resolves, so a rocket opens whole. The base and station parts are always listed.
  const listed = $derived.by(() => {
    if (!palette) return null;
    const used = new Set((recipe.parts).map((x) => x.part));
    return { ...palette, parts: palette.parts.filter((x) => !x.id.startsWith("lv-") || used.has(x.id)) };
  });
  const groups = $derived(listed ? paletteByUse(listed) : []);
  const later = (p: Part) => (fromYear(p) ?? -Infinity) > year;
  const predicted = (p: Part) => (fromYear(p) ?? -Infinity) > NOW;
  const dryOf = (p: Part) => p.figures.dry_t?.v ?? p.figures.mass_t?.v;
  const kindIcon = (k: Part["kind"]) => (k === "engine" || k === "habitat" ? "M3 14 L8 3 L14 3 L19 14 Z" : k === "node" ? "M11 3 A5.5 5.5 0 1 1 10.99 3 Z" : k === "solar" || k === "radiator" ? "M2 6 L20 6 L20 11 L2 11 Z M6 6 L6 11 M10 6 L10 11 M14 6 L14 11" : k === "dish" ? "M3 5 Q11 15 19 5 M11 10 L11 15" : k === "truss" ? "M2 5 L20 5 L20 12 L2 12 Z M2 12 L6 5 L10 12 L14 5 L18 12" : "M4 5 L18 5 Q21 8.5 18 12 L4 12 Q1 8.5 4 5 Z");

  // --- the build tree ---
  type TreeRow = { key: string; depth: number; name: string; where: string };
  const tree = $derived.by(() => {
    const out: TreeRow[] = [];
    const visit = (on: string | undefined, depth: number) => {
      for (const b of recipe.parts.filter((x) => x.on === on)) {
        out.push({ key: b.key, depth, name: partOf(b.part)?.name ?? b.part, where: b.on ? (b.place === "hull" ? `hull ${Math.round(b.clock_deg ?? 0)}°` : b.place ?? "front") : "root" });
        visit(b.key, depth + 1);
      }
    };
    visit(undefined, 0);
    return out;
  });

  /** The build's parts as the States tab lists them, copies of one part numbered apart. */
  const stateRows = $derived.by(() => {
    const seen = new Map<string, number>();
    const many = new Map<string, number>();
    for (const b of recipe.parts) many.set(b.part, (many.get(b.part) ?? 0) + 1);
    return recipe.parts.map((b) => {
      const p = partOf(b.part);
      const i = (seen.get(b.part) ?? 0) + 1;
      seen.set(b.part, i);
      if (p && (b.door || behindOf(b.key))) return { key: b.key, part: { ...p, id: `${p.id}.door`, motion: { kind: "hinge" as const, axis: [1, 0, 0] as [number, number, number], poses: { open: 0, shut: 0 } } }, name: `${p.name}${many.get(b.part)! > 1 ? ` ${i}` : ""}`, ...(b.on !== undefined ? { on: b.on } : {}) };
      return { key: b.key, part: p, name: `${p?.name ?? b.part}${many.get(b.part)! > 1 ? ` ${i}` : ""}`, ...(b.on !== undefined ? { on: b.on } : {}) };
    });
  });

  // --- words ---
  const t = (v: number) => (v >= 100 ? `${sayNumber(v, 0, { decimals: 0 })} t` : `${sayNumber(v, 0, { decimals: v >= 10 ? 1 : 2 })} t`);
  const m3 = (v: number) => `${sayNumber(v, 0, { decimals: v >= 100 ? 0 : 1 })} m³`;
  const kms = (v: number) => `${sayNumber(v / 1000, 0, { decimals: 2 })} km/s`;
  const share = (b: { need: number; built: number }) => (b.need > 0 ? Math.max(0, Math.min(1, b.built / b.need)) : 1);
  const whereWords = (b: BuiltPart) => {
    const on = recipe.parts.find((x) => x.key === b.on);
    const onName = on ? (partOf(on.part)?.name ?? on.part).toLowerCase() : "";
    return !b.on ? "The root of the build" : b.place === "hull" ? `On the hull of ${onName} · ${Math.round(b.clock_deg ?? 0)}° round, ${Math.round((b.along ?? 0.5) * 100)}% along` : b.place === "bay" ? `Inside ${onName}` : `${b.place === "behind" ? "Behind" : "In front of"} ${onName}`;
  };
  const shopping = $derived(bars.filter((b) => b.left > 0).map((b) => `${sayNumber(b.left, 0, { decimals: 0 })} ${b.unit} more ${b.label.toLowerCase()}`));
  // What would hit what as it turns or changes shape (CW1), once the build has held still for a moment.
  let hits = $state.raw<MovingHit[]>([]);
  $effect(() => {
    const [placed, st] = [layout?.placed, states];
    if (readonly || !placed || !st.length) return void (hits = []);
    const wait = setTimeout(() => (hits = movingHits(placed, st)), 150);
    return () => clearTimeout(wait);
  });
  const allNotes = $derived([...notes, ...(layout?.notes ?? []), ...new Set(hits.map((h) => h.words))]);
  /** The crew wheel the picked part belongs to, how it turns in the state shown, and the kernel's figures for that. */
  const wheel = $derived(palette && selected ? crewWheelOf(recipe, palette, selected) : null);
  const wheelSpin = $derived(wheel && wheelSection(wheel, states.find((s) => s.id === shownState) ?? states[0]));
  const wheelSaid = $derived(wheelSpin ? (sums?.states?.find((s) => s.id === (shownState ?? states[0]?.id))?.sections?.find((x) => x.parts.join() === wheelSpin.parts.join()) ?? null) : null);
  const wheelTonnes = $derived.by(() => {
    let kg = 0;
    for (const k of wheel?.parts ?? []) {
      const m = sums?.totals?.mass_from[k];
      if (!m || !("kg" in m)) return null;
      kg += m.kg;
    }
    return wheel ? kg / 1000 : null;
  });
  const hint = $derived<SaidWords>(placing && placingPart ? ["Placing ", { b: placingWheel?.name ?? placingPart.name }, `${sym > 1 && !placingWheel ? ` ×${sym}` : ""}: press a glowing point to clip it on · Esc to stop`] : [!recipe.parts.length ? "Press a part on the left to start the build" : "Drag to turn · Shift-drag to slide · wheel to zoom · press a part to select it"]);

  // The working screen fills the area it is given; Full screen gives it the whole display.
  let root = $state<HTMLElement | null>(null);
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : root?.requestFullscreen?.())?.catch?.(() => {});
</script>

{#snippet stands(b: BuiltPart, keys: string[])}
  <div class="seg" role="group" aria-label="The door in the state shown">{#each DOOR_POSES as p (p)}<button type="button" aria-pressed={doorShut(b) === (p === "shut")} onclick={() => standDoor(keys, p)} data-door-stands={p}>{p === "open" ? "Open" : "Shut"}</button>{/each}</div>
  <p class="note">{shownState ? `Open or shut in the state shown: ${stateName(states.find((s) => s.id === shownState) ?? { id: shownState })}. ` : ""}Attach another craft to this one and it can stand inside, if its own size fits.</p>
  <label class="check"><input type="checkbox" checked={b.visitors !== false} onchange={(e) => { const on = e.currentTarget.checked; push(); edit(keys, ({ visitors: _v, ...own }) => (on ? own : { ...own, visitors: false })); }} data-door-visitors /> Opens by itself for a craft that comes</label>
{/snippet}

<svelte:document onpointermove={docMove} onpointerup={docUp} onkeydown={key} />

{#snippet stageView()}
  <section class="stage" bind:this={stage} data-builder-stage>
      <canvas bind:this={canvas} data-ship-model data-standing={shownState ?? undefined} data-parts={shown?.placed.filter((q) => !leafOf(q.key)).length ?? 0} data-markers={markers.length} onpointermove={stageHover} onpointerleave={() => (tip = null)} onwheelcapture={stageWheel}></canvas>
      {#if noGpu}<p class="nogpu">This device cannot draw 3D, so the build is told in words.</p>{/if}
    <div class="viewbar">
      <div class="vgroup"><span class="lbl">View style</span>
        <div class="seg" role="group" aria-label="View style">
          <button type="button" aria-pressed={viewStyle === "3d" && seen === "edge"} onclick={() => (showStyle("3d"), seeFrom("edge"))} title="The model seen side on" data-view="chart">Chart</button>
          <button type="button" aria-pressed={viewStyle === "3d" && seen !== "edge"} onclick={() => (showStyle("3d"), seen === "edge" && seeFrom("tilted"))} data-view="3d">3D</button>
          <button type="button" disabled={!ontrue} onclick={() => ontrue?.()} title={ontrue ? "See it where it is, beside its world and lit by its star" : "True shows a craft where it is: put this one in orbit of a world to see it there"} data-view="true">True</button>
          <button type="button" aria-pressed={viewStyle === "wire"} onclick={pressWire} data-view="wire" data-wire={wireLook} title={WIRE_LOOK_SAYS[wireLook]}>{wireframeLabel(viewStyle === "wire", wireLook)}</button>
        </div>
      </div>
      <div class="vgroup"><span class="lbl">Seen from</span>
        <div class="seg" role="group" aria-label="Seen from">
          {#each [["above", "Above"], ["tilted", "Tilted"], ["edge", "Edge-on"], ["free", "Free"]] as const as [s, w] (s)}
            <button type="button" aria-pressed={seen === s} onclick={() => seeFrom(s)} data-seen={s}>{w}</button>
          {/each}
        </div>
      </div>
      {#if !readonly}
        <button type="button" class="chip" class:on={cut} aria-pressed={cut} onclick={() => (cut = !cut)} title="Open bays and habitats on this side, so what they hold shows" data-cutaway>Cutaway</button>
        <button type="button" class="chip" disabled title="Sensor views come with sensor parts and their fields of view (CM13 part 3)">Sensor views</button>
        <button type="button" class="chip" onclick={doUndo} title="Undo (Ctrl+Z)" data-undo>Undo</button>
        {#if onport}<button type="button" class="chip" disabled={!about} onclick={(e) => e.currentTarget.dispatchEvent(new CustomEvent("sse:take-postcard", { bubbles: true }))} title={!about ? "Keep the build as a design first: a postcard draws a kept design" : "Take a postcard: this build from this camera, in this look, kept on a card"} data-take-postcard>Take a postcard</button>{/if}
      {/if}
    </div>
    {#if !readonly}
      <div class="legend" aria-label="Connection points">
        <span style="color: var(--b-accent)"><i></i>In front / behind</span>
        <span style="color: var(--b-good)"><i></i>On the hull</span>
        <span style="color: var(--b-violet)"><i></i>Inside a bay</span>
      </div>
      <div class="hint" data-hint><Words words={hint} /></div>
    {/if}
    {#if states.length && !readonly}
      <div class="states" role="group" aria-label="The ship's states">
        <span class="lbl">State</span>
        {#each states as s (s.id)}<button type="button" class="chip" class:on={shownState === s.id} aria-pressed={shownState === s.id} onclick={() => showState(s.id)} data-state={s.id}>{stateName(s)}</button>{/each}
      </div>
    {/if}
    {#if tip}<div class="tip" style="left: {tip.x}px; top: {tip.y}px" data-builder-tip><Words words={tip.said} /></div>{/if}
    {#if !readonly}
      <div class="phonebar"><button type="button" class="btn" onclick={() => (sheet = "palette")}>Parts</button><button type="button" class="btn" onclick={() => (sheet = "inspector")}>Selected · paint</button></div>
    {/if}
  </section>
{/snippet}

{#if readonly}
  <section class="builder readonly" data-builder aria-label="Ship from its parts" bind:this={root}>
    {#if missing}<p class="note">{missing}</p>{/if}
    {@render stageView()}
  </section>
{:else}
  <section class="builder" data-builder aria-label="Ship builder" bind:this={root}>
    <header class="top">
      <div class="place"><span class="desk">Edit ›</span><h1>Ship builder</h1></div>
      <label class="namefield"><span class="lbl">Name</span><input value={recipe.name} maxlength="40" aria-label="Ship name" oninput={(e) => (recipe = { ...recipe, name: e.currentTarget.value })} data-name /></label>
      <label class="era"><span class="lbl">Parts from</span><input type="range" min="1940" max="2250" step="1" bind:value={year} aria-label="Parts flown by this year" data-year /><b data-year-out>{year}</b>{#if year > NOW}<span class="tag">predicted parts</span>{/if}</label>
      <div class="grow"></div>
      {#if station && opened === `assembly:${station.a.id}`}<label class="era" data-station><span class="lbl">{station.a.name} on</span><input type="range" min="0" max={station.days.length - 1} step="1" value={station.i} oninput={(e) => station && ((station.i = Number(e.currentTarget.value)), showStation())} aria-label="The day the station is shown on" data-station-day /><b data-station-day-out>{stationDay}</b>{#if stationNews.length}<span class="tag" title={stationNews.map((x) => `${nameOf(x.key)} ${x.what}`).join(", ")}>{stationNews.length === 1 ? `${nameOf(stationNews[0]!.key)} ${stationNews[0]!.what}` : `${stationNews.length} changes`}</span>{/if}</label>{/if}
      {#if (catalogue.length || examples.length || assemblies.length || rockets.length) && onopen}<button type="button" class="btn" onclick={() => (pop = pop === "ships" ? null : "ships")} data-example-ships>Example ships ▾</button>{/if}
      {#if onkeep}<button type="button" class="btn" onclick={() => { const r = $state.snapshot(recipe) as BuildRecipe; onkeep?.(r, layout ? portFacts(r, layout.placed) : {}, $state.snapshot(states) as ShipState[]); }} disabled={!recipe.parts.length} data-keep-build>{keepLabel}</button>{/if}
      {#if places.length > 1 && palette?.broker}<button type="button" class="btn" onclick={() => (pop = pop === "broker" ? null : "broker")} data-broker>Build it for me</button>{/if}
      <button type="button" class="btn primary" onclick={whatCanItDo} disabled={asking || !layout?.pieces.length || !massKnown} title={massKnown ? undefined : `What it can do ${needsMass}`} data-what-can-it-do>{asking ? "Asking..." : "What can it do?"}</button>
      <button type="button" class="btn icon" onclick={fullscreen} title="Full screen" aria-label="Full screen">⛶</button>
    </header>

    <div class="work">
      <aside class="palette" class:open={sheet === "palette"} aria-label="Parts" data-palette>
        <div class="panel-h"><h2>Parts</h2><span class="lbl">{listed?.parts.length ?? 0} parts</span><button type="button" class="btn small sheetclose" onclick={() => (sheet = null)}>Done</button></div>
        <div class="symrow"><span class="lbl">Clip on</span>
          <div class="seg" role="group" aria-label="Copies round the hull">
            {#each [1, 2, 3, 4, 6] as k (k)}<button type="button" aria-pressed={sym === k} onclick={() => (sym = k)} data-sym={k}>×{k}</button>{/each}
          </div>
          <span class="note">copies round the hull</span>
        </div>
        {#if palette?.wheels?.length}
          <div class="grp">
            <span class="lbl">Ready-made</span>
            {#each palette.wheels as w (w.id)}
              {@const hub = partOf(w.hub)}
              {#if hub}
                <button type="button" class="part" class:armed={placing === `wheel:${w.id}`} onpointerdown={(e) => paletteDown(e, hub, w)} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), arm(hub, w))} data-palette-wheel={w.id} title="{w.about}: goes on in one press, already turning">
                  <svg class="ic" viewBox="0 0 22 16" aria-hidden="true"><path d="M11 1 A7 7 0 1 1 10.99 1 Z M11 1 L11 15 M4 8 L18 8" /></svg>
                  <span><span class="nm">{w.name}</span><span class="yr">{w.pods} crew rooms, {sayNumber(w.floor_m, 3)} m out</span></span>
                </button>
              {/if}
            {/each}
          </div>
        {/if}
        {#each groups as g (g.label)}
          <div class="grp">
            <span class="lbl">{g.label}</span>
            {#each g.parts as p (p.id)}
              {@const yr = fromYear(p)}
              {@const dry = dryOf(p)}
              <button type="button" class="part" class:armed={placing === p.id} class:later={later(p)} onpointerdown={(e) => paletteDown(e, p)} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), arm(p))} data-palette-part={p.id} title={p.year ? `First flew ${p.year}` : p.advance ? `Figures from the tech advance ${p.advance}` : "A shape: geometry only"}>
                <svg class="ic" viewBox="0 0 22 16" aria-hidden="true"><path d={kindIcon(p.kind)} /></svg>
                <span><span class="nm">{p.name}</span><span class="yr">{yr !== undefined ? `${later(p) ? "from " : ""}${yr}` : "any year"}{dry !== undefined ? ` · ${sayNumber(dry, 0, { decimals: dry >= 10 ? 0 : 2 })} t dry` : ""}</span></span>
                {#if predicted(p)}<span class="pred">predicted</span>{/if}
              </button>
            {/each}
          </div>
        {/each}
      </aside>

      {@render stageView()}

      <aside class="inspector" class:open={sheet === "inspector"} aria-label="Selected part and paint">
        <div class="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "part"} onclick={() => (tab = "part")} data-tab="part">Selected</button>
          <button type="button" role="tab" aria-selected={tab === "tree"} onclick={() => (tab = "tree")} data-tab="tree">Build tree</button>
          <button type="button" role="tab" aria-selected={tab === "states"} onclick={() => (tab = "states")} data-tab="states">States</button>
          <button type="button" role="tab" aria-selected={tab === "fit"} onclick={() => (tab = "fit")} data-tab="fit">Fit out</button>
          <button type="button" role="tab" aria-selected={tab === "paint"} onclick={() => (tab = "paint")} data-tab="paint">Paint and name</button>
          <button type="button" class="btn small sheetclose" onclick={() => (sheet = null)}>Done</button>
        </div>
        {#if tab === "part"}
          {#if chosen}
            {@const base = partOf(chosen.built.part)}
            {@const grp = groupOf(chosen.key)}
            <div class="sect" data-picked={chosen.key}>
              <h3 class="selname">{chosen.part.name}{grp.length > 1 ? ` ×${grp.length}` : ""}</h3>
              <div class="where">{whereWords(chosen.built)}</div>
              <div>{#if fromYear(chosen.part) !== undefined}<span class="pill">{fromYear(chosen.part)}</span>{/if} {#if chosen.part.maker}<span class="pill">{chosen.part.maker}</span>{/if} {#if predicted(chosen.part)}<span class="pill pred">predicted</span>{/if}</div>
              {#if !readonly && !wheel && !states.find((s) => s.id === shownState)?.sections?.some((x) => x.parts.includes(chosen.key))}<div><button type="button" class="btn small" title="It turns by itself while the rest of the ship stays still" onclick={() => spinPicked(grp)} data-spin-this>Spin this section</button></div>{/if}
            </div>
            {#if wheel}
              {@const w = wheel}
              {@const lim = wheelLimits(w, palette!, recipe)}
              <div class="sect" data-wheel={w.hub}>
                <span class="lbl">Crew wheel</span>
                <div class="row"><label for="w-floor" title="From its middle to the floor people stand on">Floor out</label><input id="w-floor" type="range" min={Math.log(lim.floor_m[0])} max={Math.log(Math.max(150, 2 * w.floor_m))} step="0.005" value={Math.log(w.floor_m)} onpointerdown={push} oninput={(e) => setWheel(w, { floor_m: Math.exp(+e.currentTarget.value) })} data-wheel-floor /><output>{sayNumber(w.floor_m, 0, { decimals: 1 })} m</output></div>
                <div class="row rooms"><span>Crew rooms</span>
                  <div class="seg" role="group" aria-label="Crew rooms round the wheel">
                    {#each WHEEL_PODS as k (k)}<button type="button" aria-pressed={w.pods === k} onclick={() => (push(), setWheel(w, { pods: k }))} data-wheel-pods={k}>{k}</button>{/each}
                  </div>
                </div>
                <div class="row"><label for="w-pod" title="At its longest each meets the next, and the wheel is a closed ring">Room length</label><input id="w-pod" type="range" min={lim.pod_m[0]} max={lim.pod_m[1]} step="any" value={w.pod_m} onpointerdown={push} oninput={(e) => setWheel(w, { pod_m: +e.currentTarget.value })} data-wheel-pod /><output>{sayNumber(w.pod_m, 0, { decimals: 1 })} m</output></div>
                <div class="row"><label for="w-across">Room across</label><input id="w-across" type="range" min={WHEEL_ACROSS_M[0]} max={WHEEL_ACROSS_M[1]} step="0.1" value={w.across_m} onpointerdown={push} oninput={(e) => setWheel(w, { across_m: +e.currentTarget.value })} data-wheel-across /><output>{sayNumber(w.across_m, 0, { decimals: 1 })} m</output></div>
                <label class="check"><input type="checkbox" checked={w.pair} onchange={(e) => (push(), setWheel(w, { pair: e.currentTarget.checked }))} data-wheel-pair /> Two wheels, turning opposite ways</label>
                <p class="note">{w.pair ? "Turning against each other, they leave the ship still as they start." : "One alone pushes the ship round the other way as it starts. Two turning opposite ways cancel."}</p>
                {#if wheelTonnes !== null}<p class="note" data-wheel-mass>The {w.pair ? "pair weighs" : "wheel weighs"} {t(wheelTonnes)} empty.</p>{/if}
              </div>
              <div class="sect" data-wheel-spin>
                <span class="lbl">How it turns</span>
                {#if wheelSpin}
                  <SpinRow id="wheel" spin={wheelSpin.spin} said={wheelSaid} onfocus={push} onset={(x, fresh) => spinWheel(w, x, fresh)} />
                  <div><button type="button" class="btn small" onclick={() => spinWheel(w, null, true)} data-wheel-still>Hold it still</button></div>
                {:else}
                  <div><button type="button" class="btn small" onclick={() => spinWheel(w, { felt_g: w.kit.felt_g }, true)} data-wheel-turn>Turn it for weight</button></div>
                {/if}
                {#each [...new Set(hits.filter((h) => h.state === shownState && [...h.a, ...h.b].some((k) => w.parts.includes(k))).map((h) => h.words))] as said (said)}<p class="note warn" data-hit>{said}</p>{/each}
              </div>
            {:else if base}
              {@const s = sizeOf(chosen.built, base)}
              <div class="sect">
                <div class="row"><label for="b-len">Length</label><input id="b-len" type="range" min={Math.log(base.shape.length_m / 4)} max={Math.log(base.shape.length_m * 25)} step="0.01" value={Math.log(s.L)} disabled={!base.scale.stretch} onpointerdown={push} oninput={(e) => setSize(grp, Math.exp(+e.currentTarget.value), null)} data-length /><output>{sayNumber(s.L, 0, { decimals: 1 })} m</output></div>
                <div class="row"><label for="b-r">Across</label><input id="b-r" type="range" min={Math.log(base.shape.radius_m / 8)} max={Math.log(base.shape.radius_m * 12)} step="0.01" value={Math.log(s.R)} disabled={!base.scale.widen} onpointerdown={push} oninput={(e) => setSize(grp, null, Math.exp(+e.currentTarget.value))} data-across /><output>{sayNumber(2 * s.R, 0, { decimals: 1 })} m</output></div>
                {#if chosen.built.place === "hull"}
                  <div class="row"><label for="b-c">Round</label><input id="b-c" type="range" min="0" max="359" step="1" value={chosen.built.clock_deg ?? 0} onpointerdown={push} oninput={(e) => setClock(grp, +e.currentTarget.value)} data-clock /><output>{Math.round(chosen.built.clock_deg ?? 0)}°</output></div>
                {/if}
                {#if chosen.built.place === "hull"}
                  <div class="row"><label for="b-a">Along</label><input id="b-a" type="range" min="0" max="1" step="0.01" value={chosen.built.along ?? 0.5} onpointerdown={push} oninput={(e) => setAlong(grp, +e.currentTarget.value)} data-along /><output>{Math.round(100 * (chosen.built.along ?? 0.5))}%</output></div>
                  <div class="row"><label for="b-o" title="Held this far off the hull; put a strut plate in the gap to carry it">Stand off</label><input id="b-o" type="range" min="0" max="7" step="0.01" value={Math.log1p(chosen.built.out_m ?? 0)} onpointerdown={push} oninput={(e) => setOut(grp, Math.expm1(+e.currentTarget.value))} data-stand-off /><output>{sayNumber(chosen.built.out_m ?? 0, 0, { decimals: 1 })} m</output></div>
                {/if}
                {#if chosen.built.on && chosen.built.place === "front"}
                  {@const deep = lengthOf(chosen.built.on)}
                  <div class="row"><label for="b-sink" title="Slid back along what it stands on, from its nose end">Slide back</label><input id="b-sink" type="range" min="0" max={deep} step="0.05" value={chosen.built.sink_m ?? 0} onpointerdown={push} oninput={(e) => setSink(grp, +e.currentTarget.value)} data-slide-back /><output>{sayNumber(chosen.built.sink_m ?? 0, 0, { decimals: 1 })} m</output></div>
                {/if}
                {#if base.shape.hint === "panel" && chosen.built.place === "hull"}
                  {@const reach = chosen.part.shape.span_m ?? s.L}
                  <div class="row"><label for="b-t" title="How far its tip is carried towards the nose: a slanted strut">Tip ahead</label><input id="b-t" type="range" min={-1.5 * reach} max={1.5 * reach} step="0.01" value={chosen.built.tip_m ?? 0} onpointerdown={push} oninput={(e) => setTip(grp, +e.currentTarget.value)} data-tip /><output>{sayNumber(chosen.built.tip_m ?? 0, 0, { decimals: 1 })} m</output></div>
                {/if}
                {#if base.scale.taper}
                  {@const [es, en] = endsOf(chosen.built)}
                  {@const off = Math.hypot(chosen.y, chosen.z)}
                  <div class="row"><label for="b-es">Stern end</label><input id="b-es" type="range" min="0" max="1" step="0.01" value={es} onpointerdown={push} oninput={(e) => setEnds(grp, +e.currentTarget.value, null)} data-end-stern /><output>{sayNumber(2 * s.R * es, 0, { decimals: 1 })} m</output></div>
                  <div class="row"><label for="b-en">Nose end</label><input id="b-en" type="range" min="0" max="1" step="0.01" value={en} onpointerdown={push} oninput={(e) => setEnds(grp, null, +e.currentTarget.value)} data-end-nose /><output>{sayNumber(2 * s.R * en, 0, { decimals: 1 })} m</output></div>
                  {#if off > 0.01}
                    <div class="row"><label for="b-le" title="How far its stern end is drawn in towards the ship's middle line">Stern in</label><input id="b-le" type="range" min={-off} max={off} step="0.01" value={chosen.built.lean_m ?? 0} onpointerdown={push} oninput={(e) => setLean(grp, +e.currentTarget.value)} data-lean /><output>{sayNumber(chosen.built.lean_m ?? 0, 0, { decimals: 1 })} m</output></div>
                    <div class="row"><label for="b-ln" title="How far its nose end is drawn in towards the ship's middle line">Nose in</label><input id="b-ln" type="range" min={-off} max={off} step="0.01" value={chosen.built.lean_nose_m ?? 0} onpointerdown={push} oninput={(e) => setLean(grp, +e.currentTarget.value, "lean_nose_m")} data-lean-nose /><output>{sayNumber(chosen.built.lean_nose_m ?? 0, 0, { decimals: 1 })} m</output></div>
                  {/if}
                {/if}
                {#if !base.scale.stretch && !base.scale.widen}<p class="note">Real hardware: it comes in the sizes its pack offers.</p>{:else}<p class="note">Over the part, the mouse wheel stretches it and Shift + wheel widens it. The figures follow.</p>{/if}
              </div>
            {/if}
            {#if !readonly && takesDoor(chosen.whole ?? chosen.part)}
              {@const whole = chosen.whole ?? chosen.part}
              <div class="sect" data-door={chosen.built.door?.side ?? "none"}>
                <span class="lbl">Door for craft</span>
                {#if chosen.built.door}
                  {@const d = doorAsBuilt(whole, chosen.built.door)}
                  {@const most = doorLimits(whole, d.side)}
                  {@const end = d.side === "nose" || d.side === "stern"}
                  <div class="row"><label for="d-side">In its</label><select id="d-side" class="inp" value={d.side} onchange={(e) => { push(); const u = usualDoor(whole, e.currentTarget.value as DoorSide); setDoor(grp, { side: u.side, long_m: u.long_m, across_m: u.across_m }); }} data-door-side>{#each DOOR_SIDES.filter(([id]) => doorSides(whole).includes(id)) as [id, name] (id)}<option value={id}>{name}</option>{/each}</select></div>
                  {#if !end}<label class="check"><input type="checkbox" checked={d.floor === "stern"} onchange={(e) => { const on = e.currentTarget.checked; push(); edit(grp, (b) => { if (!b.door) return b; const { floor: _f, ...own } = b.door; return { ...b, door: on ? { ...own, floor: "stern" } : own }; }); }} data-door-stands-up /> It stands on its back end, as a building does</label>{/if}
                  <div class="row"><label for="d-long">{end ? "Wide" : d.floor ? "High" : "Long"}</label><input id="d-long" type="range" min="0.5" max={most.long_m} step="0.05" value={d.long_m} onpointerdown={push} oninput={(e) => setDoor(grp, { long_m: +e.currentTarget.value })} data-door-long /><output>{sayNumber(d.long_m, 0, { decimals: 1 })} m</output></div>
                  <div class="row"><label for="d-across">{end || (!d.floor && (d.side === "starboard" || d.side === "port-side")) ? "High" : "Wide"}</label><input id="d-across" type="range" min="0.5" max={most.across_m} step="0.05" value={d.across_m} onpointerdown={push} oninput={(e) => setDoor(grp, { across_m: +e.currentTarget.value })} data-door-across /><output>{sayNumber(d.across_m, 0, { decimals: 1 })} m</output></div>
                  <div class="seg" role="group" aria-label="How it opens">{#each DOOR_WAYS as [id, name] (id)}<button type="button" aria-pressed={d.opens === id} onclick={() => (push(), setDoor(grp, { opens: id }))} data-door-opens={id}>{name}</button>{/each}</div>
                  {#if end && d.opens === "ramp"}
                    <div class="row"><label for="d-falls" title="How far past level the ramp goes, to reach the ground">Ramp drops</label><input id="d-falls" type="range" min="0" max="45" step="0.5" value={d.falls_deg ?? 0} onpointerdown={push} oninput={(e) => setDoor(grp, { falls_deg: +e.currentTarget.value })} data-door-falls /><output>{Math.round(d.falls_deg ?? 0)}°</output></div>
                  {/if}
                  {@render stands(chosen.built, grp)}
                  <div><button type="button" class="btn small" onclick={() => removeDoor(grp)} data-door-remove>Remove the door</button></div>
                {:else}
                  <div><button type="button" class="btn small" onclick={() => addDoor(grp, whole)} data-door-add>Add a door</button></div>
                  <p class="note">It opens and shuts, and another craft can dock or park inside.</p>
                {/if}
              </div>
            {:else if !readonly && chosen.behind}
              <div class="sect" data-door="gate">
                <span class="lbl">Gate</span>
                {@render stands(chosen.built, grp)}
              </div>
            {/if}
            <div class="sect">
              <dl class="kv">
                {#each Object.entries(chosen.part.figures) as [k, f] (k)}
                  <dt>{k.replaceAll("_", " ")}</dt><dd>{sayNumber(f.v, 0, { decimals: Math.abs(f.v) >= 100 ? 0 : 2 })} {f.unit} {#if f.mark !== "cited"}<span class="mark">{f.mark}</span>{/if}</dd>
                {/each}
              </dl>
              {#if massOf(chosen.key)}<p class="note" data-mass-from title={Object.values(partSources).length ? (partSources[(chosen.part.figures.dry_t ?? chosen.part.figures.mass_t)?.src ?? ""] ?? "") : ""}>Mass: {massOf(chosen.key)}.</p>{:else}<p class="note" data-mass-from="none">Mass: not known yet, so the build's Δv waits for it.</p>{/if}
              {#if chosen.part.to_read?.length}<p class="note">Still to read: {chosen.part.to_read.join("; ")}</p>{/if}
            </div>
            <div class="sect actions"><button type="button" class="btn" onclick={removeSel} data-remove>Remove{groupOf(chosen.key).length > 1 ? " all copies" : ""}</button>{#if wheel && chosen.key !== wheel.hub}{@const hub = wheel.hub}<button type="button" class="btn" onclick={() => ((selected = hub), removeSel())} data-wheel-remove>Remove the whole wheel</button>{/if}</div>
          {:else}
            <div class="sect help">
              <p class="note"><b>Pick a part</b> on the left, then press one of the glowing points to clip it on. Or drag it straight onto a point.</p>
              <p class="note">Press a part of the ship to select it. Over a selected part the <b>mouse wheel stretches</b> it and <b>Shift + wheel widens</b> it. The figures follow.</p>
              <p class="note">Drag the empty space to turn the ship. The blueprint behind stays still: its side, top and front drawings come from the same build and fill in as you clip parts on.</p>
            </div>
          {/if}
        {:else if tab === "tree"}
          <div class="sect"><div class="tree" data-tree>
            {#each tree as r (r.key)}
              <button type="button" class:sel={groupOf(selected).includes(r.key)} style="padding-left: {4 + r.depth * 12}px" onclick={() => ((selected = r.key), (tab = "part"))}><span>{r.name}</span><span class="pl">{r.where}</span></button>
            {:else}<p class="note">Nothing yet.</p>{/each}
          </div></div>
        {:else if tab === "states"}
          <ShipStates {states} hits={hits.filter((h) => h.state === shownState)} rows={stateRows} sums={sums?.states ?? []} shown={shownState} {selected} picked={groupOf(selected)} axisOf={(keys) => (layout ? sectionAxis(layout.placed, keys) : [1, 0, 0])} onshow={showState} onselect={(k) => (selected = k)} onchange={(s, fresh) => { if (fresh) push(); ownStates = s; }} />
        {:else if tab === "fit"}
          <div class="sect" data-fit-lights>
            <div class="row"><label for="b-lights">Lights</label><input id="b-lights" type="range" min="0" max="1" step="0.05" value={lightsNow} onpointerdown={push} oninput={(e) => setLights(+e.currentTarget.value)} data-lights /><output>{lightsNow === 0 ? "none" : roomsOnly ? "rooms only" : lightsNow < SIMPLE_LIGHTS ? "sparse" : lightsNow === SIMPLE_LIGHTS ? "usual" : lightsNow < 1 ? "more" : "full rows"}</output></div>
            <p class="note">Red to port, green to starboard, white low on the sides and aft, and beacons that flash: white on top, orange beneath. Each has a row of its own, longer on a longer ship. Turn it down for fewer, up for full rows. They find their own places as the ship changes. The same setting lights the rooms behind the windows: more of them as you turn it up, and a ship with none is dark inside and out.</p>
          </div>
          <div class="sect" data-fit-crew>
            <div class="row fitrow"><label for="b-crew">Crew aboard</label><input id="b-crew" type="number" class="inp num" min="0" max="10000" step="1" value={recipe.crew ?? 0} onfocus={push} oninput={(e) => setCrew(+e.currentTarget.value)} data-fit-crew-count /></div>
            <span class="lbl">Crew fittings</span>
            {#each palette?.fittings ?? [] as f (f.id)}
              <div class="row fitrow"><label for="b-fit-{f.id}" title={f.does}>{f.name}</label><input id="b-fit-{f.id}" type="number" class="inp num" min="0" max="10000" step="1" value={recipe.fittings?.[f.id] ?? 0} onfocus={push} oninput={(e) => setFitting(f.id, +e.currentTarget.value)} data-fitting={f.id} /></div>
              {#if f.g_said && (recipe.fittings?.[f.id] ?? 0) > 0}<p class="note">{f.name}: {f.g_said}.</p>{/if}
            {/each}
            {#if (recipe.crew ?? 0) > seats}<p class="note" data-fit-short>{(recipe.crew ?? 0) - seats} of the crew {(recipe.crew ?? 0) - seats === 1 ? "has" : "have"} no seat or couch for a burn. Allowed: the flight says what a hard push does to them.</p>{/if}
            <p class="note">What each lets a person take is read by the crew limits on the flight (still to come); fittings carry no mass until one is cited.</p>
          </div>
          <div class="sect" data-fit-shield>
            <div class="row"><label for="b-shield">Shielding</label><input id="b-shield" type="range" min="0" max="50" step="0.5" value={recipe.shield_g_cm2 ?? 0} onpointerdown={push} oninput={(e) => setShield(+e.currentTarget.value)} data-shield /><output>{sayNumber(recipe.shield_g_cm2 ?? 0, 3, { upTo: 1 })} g/cm²</output></div>
            <p class="note" data-shield-said>{layout?.totals.shield_said || "Radiation shielding round the crew rooms, as aluminium-equivalent grams per square centimetre. Its mass is that times the rooms' outer shell; the route planner reads it for the dose on the way."}</p>
          </div>
          <div class="sect" data-fit-sensors>
            <span class="lbl">Sensors and comms</span>
            {#each sensors as q (q.key)}
              <p class="note">{q.part.name}{q.part.figures.aperture_m ? `, ${sayNumber(q.part.figures.aperture_m.v, 3, { decimals: 2 })} m across` : ""}</p>
            {:else}<p class="note">None fitted: clip a dish on the hull from the parts list (Sensors and dishes).</p>{/each}
          </div>
          <div class="sect" data-fit-weapons>
            <span class="lbl">Weapons</span>
            {#each weapons as q (q.key)}
              <div data-weapon={q.key}>{#each weaponSaid[q.key] ?? ["Working out its range…"] as w, i (i)}<p class="note">{w}</p>{/each}</div>
            {:else}<p class="note">None fitted: clip a laser turret or coilgun on the hull from the parts list (Weapons).</p>{/each}
            {#if weapons.length && palette?.weapon_target}<p class="note">Read against {palette.weapon_target.why}.</p>{/if}
          </div>
        {:else}
          <div class="sect">
            <label class="lbl" for="b-name">Name</label>
            <input id="b-name" class="inp" value={recipe.name} maxlength="40" oninput={(e) => (recipe = { ...recipe, name: e.currentTarget.value })} />
          </div>
          <div class="sect">
            <span class="lbl">{chosen ? `Paint ${chosen.part.name.toLowerCase()}` : "Paint: select a part first"}</span>
            <div class="swatches">
              {#each PAINTS as c (c)}<button type="button" class="sw" style="background: {c}" aria-label="Paint {c}" aria-pressed={chosen?.built.paint === c} disabled={!chosen} onclick={() => chosen && paint(groupOf(chosen.key), c)} data-paint={c}></button>{/each}
            </div>
            <span class="lbl">Finish</span>
            <div class="swatches finishes" data-finishes>
              {#if library}{#each finishes as m (m.id)}<button type="button" class="sw fin" style="background-image: url({swatchUrl(library, m.id)})" title={m.name ?? m.id} aria-label="Finish {m.name ?? m.id}" aria-pressed={chosen?.built.paint === m.id} disabled={!chosen} onclick={() => chosen && paint(groupOf(chosen.key), m.id)} data-finish={m.id}></button>{/each}{/if}
            </div>
            <button type="button" class="btn small" disabled={!chosen?.built.paint} onclick={() => { const c = chosen?.built.paint; if (c) paint(recipe.parts.filter((b) => { const k = partOf(b.part)?.kind; return k !== "solar" && k !== "radiator" && k !== "engine"; }).map((b) => b.key), c); toast("Painted the hull. Solar wings, radiators and engines keep their own surfaces."); }}>Paint the whole hull</button>
            <p class="note">A colour keeps the surface's plating; a finish is a whole material. Lettering and badges come later; the name is kept with the build.</p>
          </div>
          <div class="sect">
            <label class="lbl" for="b-wear">Hull wear</label>
            <div class="row wear"><span>New</span><input id="b-wear" type="range" min="0" max="1" step="0.05" value={hullIs(recipe.name, recipe.looks?.livery).wear} oninput={(e) => wearHull(+e.currentTarget.value)} onchange={() => (wearing = false)} data-hull-wear /><span>Battered</span></div>
            <p class="note">Only how it looks. The ship's name sets its panels, so it always looks the same.</p>
          </div>
          <div class="sect" data-face-choice>
            <span class="lbl">Face</span>
            <div class="row faces">
              <button type="button" class="btn small" aria-pressed={!faceNow} onclick={() => setFace({ ...recipe.looks?.face, off: true })} data-face-style="none">None</button>
              {#each FACE_STYLES as st (st)}<button type="button" class="btn small" title={FACE_STYLE_WORDS[st].says} aria-pressed={!!faceNow && (faceNow.style ?? "cartoon") === st} onclick={() => setFace({ ...recipe.looks?.face, off: false, style: st })} data-face-style={st}>{FACE_STYLE_WORDS[st].label}</button>{/each}
            </div>
            {#if faceNow}
              <div class="row faces">
                {#each [["side", "On its sides"], ["front", "On its nose"]] as const as [w, label] (w)}<button type="button" class="btn small" aria-pressed={(faceNow.where ?? "side") === w} onclick={() => setFace({ ...faceNow, where: w })} data-face-where={w}>{label}</button>{/each}
                <label class="iris">Eyes <input type="color" value={faceNow.iris ?? FACE_IRIS} onchange={(e) => setFace({ ...faceNow, iris: e.currentTarget.value })} data-face-iris /></label>
              </div>
              {#if faceSet}
                <label class="lbl" for="b-face-try">Try an expression</label>
                <select id="b-face-try" class="inp" bind:value={faceTried} data-face-try>
                  <option value={null}>Calm</option>
                  {#each Object.entries(faceSet.expressions) as [id, x] (id)}<option value={id}>{x.label}</option>{/each}
                </select>
                <p class="note">This is only a look. When it flies, what happens to the ship picks its face.</p>
              {:else}
                <p class="note">It blinks, and that is all, until a pack such as Ships with faces gives it expressions.</p>
              {/if}
            {/if}
          </div>
          <div class="sect texturizer" data-texturizer>
            <button type="button" class="btn small" aria-expanded={tzOpen} onclick={() => (tzOpen = !tzOpen)} data-texturizer-open>{tzOpen ? "Close the texture maker" : "Make a texture"}</button>
            {#if tzOpen}
              <div class="tzgrid">
                {#if tzPreview}<img class="tzprev" src={tzPreview} alt="The texture as it will look" data-texturizer-preview />{/if}
                <div class="tzset">
                  <label class="lbl" for="tz-fam">Family</label>
                  <select id="tz-fam" class="inp" value={tz.family} onchange={(e) => (tz = { ...tz, family: e.currentTarget.value as TextureFamily })} data-texturizer-family>
                    {#each TEXTURE_FAMILIES as f (f)}<option value={f}>{TEXTURE_FAMILY_WORDS[f].name}: {TEXTURE_FAMILY_WORDS[f].about}</option>{/each}
                  </select>
                  <div class="row"><label for="tz-size">Size</label><input id="tz-size" class="inp num" type="number" min="0.01" max="1000" step="any" value={tz.size_m} onchange={(e) => { const v = +e.currentTarget.value; if (v > 0) tz = { ...tz, size_m: v }; }} data-texturizer-size /><output>m</output></div>
                  {#each TZ_SLIDERS as [k, name] (k)}
                    <div class="row"><label for="tz-{k}">{name}</label><input id="tz-{k}" type="range" min="0" max="1" step="0.01" value={tz[k]} oninput={(e) => (tz = { ...tz, [k]: +e.currentTarget.value })} data-texturizer-setting={k} /></div>
                  {/each}
                  <div class="row btns"><button type="button" class="btn small" onclick={() => (tz = surprise(Math.floor(Math.random() * 1e9), tz.size_m))} data-texturizer-surprise>Surprise me</button><button type="button" class="btn small" onclick={() => (tz = { ...tz, seed: (tz.seed + 1) % 289 })}>Another scatter</button></div>
                </div>
              </div>
              <button type="button" class="btn small" disabled={!chosen} onclick={() => chosen && useTexture(groupOf(chosen.key))} data-texturizer-use>{chosen ? `Use on ${chosen.part.name.toLowerCase()}` : "Select a part to use it on"}</button>
              <p class="note">It is a recipe of a few steps, not a picture, so it costs nothing to keep and stays sharp at any size.</p>
            {/if}
          </div>
        {/if}
      </aside>
    </div>

    <footer class="budgets" data-totals>
      <div class="brief">
        <span class="lbl">Shopping list for</span>
        <select class="inp" bind:value={planId} aria-label="What the ship must do" data-plan>
          <option value="">Nothing set: show what it can do</option>
          {#if ship}<option value="this">As capable as {ship.name}</option>{/if}
          {#if saved?.plan}<option value="saved">The kept plan ({saved.plan.name})</option>{/if}
          {#if planId === "broker" && planShip}<option value="broker">The broker's plan ({planShip.name})</option>{/if}
          {#each catalogue.filter((c) => c.name !== ship?.name && !/^(mine|pack):/.test(c.id)) as c (c.id)}<option value={c.id}>As capable as {c.name}</option>{/each}
        </select>
      </div>
      <div class="bars" data-budgets={bars.length ? "" : undefined}>
        {#if bars.length}
          {#each bars as b (b.id)}
            <div class="bar" class:done={b.left <= 0 && b.left > -b.need * 0.5} class:over={b.left < -b.need * 0.5} data-budget={b.id}>
              <div class="t"><span>{b.label}</span><b>need {sayNumber(b.need, 0, { decimals: 0 })} {b.unit}</b></div>
              <div class="track"><div class="fill" style="width: {share(b) * 100}%"></div></div>
              <div class="left" data-left={b.left}>{b.left <= 0 ? `covered · ${sayNumber(-b.left, 0, { decimals: 0 })} ${b.unit} spare` : `${sayNumber(b.left, 0, { decimals: 0 })} ${b.unit} to go`}</div>
            </div>
          {/each}
        {:else if layout && facts}
          {#if massKnown}
            <div class="bar fig"><div class="t"><span>Δv</span></div><div class="left" data-dv>{kms(facts.delta_v_m_s)}</div></div>
            <div class="bar fig"><div class="t"><span>Mass full / empty</span></div><div class="left">{t(layout.record.wet_t)} / {t(layout.record.dry_t)}</div></div>
          {:else}
            <div class="bar fig" data-needs-mass title={needsMass}><div class="t"><span>Δv and mass</span></div><div class="left muted">needs part masses</div></div>
            <div class="bar fig"><div class="t"><span>Propellant</span></div><div class="left">{t(layout.totals.propellant_t)}</div></div>
          {/if}
          <div class="bar fig"><div class="t"><span>Tank room</span></div><div class="left">{m3(Object.values(layout.totals.tank_m3).reduce((a, v) => a + v, 0))}</div></div>
          <div class="bar fig"><div class="t"><span>Room aboard</span></div><div class="left">{m3(layout.totals.habitat_m3)}</div></div>
          <div class="bar fig"><div class="t"><span>Radiator</span></div><div class="left">{sayNumber(layout.totals.radiator_m2, 0, { decimals: 0 })} m²</div></div>
          <div class="bar fig"><div class="t"><span>Size</span></div><div class="left">{sayNumber(layout.length_m, 0, { decimals: 1 })} m long</div></div>
          <!-- SN1: the lenses the build's sensor parts give, as the kernel's ship_sums works them out from each instrument's span. -->
          <div class="bar fig" data-sensors title={sums?.sensors?.map((x) => x.label ?? x.kind).join(", ")}><div class="t"><span>Sensors see</span></div><div class="left" class:muted={!sums?.bands}>{sensorWords(sums) || "eyes only"}</div></div>
        {/if}
      </div>
      <div class="shop">
        {#if shopping.length}<span><b>Parts you should use:</b> {shopping.join(" · ")}</span>{/if}
        {#if layout && facts && massKnown}<span>{#if bars.length}Δv <b data-dv>{kms(facts.delta_v_m_s)}</b> · {/if}Mass about <b>{t(layout.record.wet_t)}</b> · thrust to weight at Earth <b>{sayNumber(layout.record.accel_g, 0, { decimals: 2 })}</b></span>{:else if layout && needsMass}<span data-needs-mass>Δv, mass and push: {needsMass}, until their sizing blocks read them</span>{:else if sumsFailed}<span data-sums-failed>The sums could not be worked out: {sumsFailed}</span>{/if}
        <button type="button" class="btn small notesbtn" onclick={() => (pop = pop === "notes" ? null : "notes")} data-notes>{allNotes.length ? `${allNotes.length} note${allNotes.length > 1 ? "s" : ""} to look at` : "No warnings"}</button>
      </div>
    </footer>

    {#if pop}
      <div class="pop" class:wide={pop === "broker"} role="dialog" aria-label={pop === "ships" ? "Example ships" : pop === "can" ? "What can it do?" : pop === "broker" ? "Build it for me" : "Notes on this build"}>
        <button type="button" class="close" aria-label="Close" onclick={() => (pop = null)}>×</button>
        {#if pop === "ships"}
          <h3>Example ships</h3>
          <div class="sub">Each opens as the same parts, so you can pull any of them apart.</div>
          <div class="ships">
            {#if examples.length}<span class="lbl">Assembled from parts</span>{/if}
            {#each examples as e (e.id)}<button type="button" onclick={() => ((pop = null), openExample(e))} data-example-ship={e.id}><b>{e.name}</b><span>{e.about}{e.year !== undefined ? ` · ${e.year}` : ""}</span></button>{/each}
            {#if assemblies.length}<span class="lbl">From the history of spaceflight</span>{/if}
            {#each assemblies as a (a.id)}<button type="button" onclick={() => ((pop = null), openStation(a))} data-assembly={a.id}><b>{a.name}</b><span>built piece by piece, {a.elements.length} pieces; step through the days it grew</span></button>{/each}
            {#if craft.length}<span class="lbl">Every craft from its parts ({craft.length})</span>
              <input type="search" class="find" placeholder="Find a craft: Soyuz, Voyager, Dragon..." bind:value={craftFind} aria-label="Find a craft" data-craft-find />
              {#each craftShown as d (d.id)}<button type="button" onclick={() => ((pop = null), openCraft(d))} data-craft={d.id}><b>{d.name}</b><span>{d.year ?? ""}{d.class ? ` · ${d.class}` : ""}</span></button>{/each}
            {/if}
            {#if rockets.length}<span class="lbl">Every rocket flown ({rockets.length})</span>
              <input type="search" class="find" placeholder="Find a rocket: N1, Saturn, Soyuz..." bind:value={rocketFind} aria-label="Find a rocket" data-rocket-find />
              {#each rocketsShown as r (r.id)}<button type="button" onclick={() => ((pop = null), openRocket(r))} data-rocket={r.id}><b>{r.name}</b><span>{rocketLine(r)}</span></button>{/each}
            {/if}
            {#if vehicles.length}<span class="lbl" data-ground-vehicles>Ground vehicles: put one down and drive it from the ground, with Put something here</span>{/if}
            {#each vehicles as c (c.id)}<button type="button" onclick={() => ((pop = null), onopen?.(c.id))} data-catalogue-ship={c.id}><b>{c.name}</b>{#if c.drive}<span>{c.drive}</span>{/if}</button>{/each}
            {#if catalogue.length > vehicles.length}<span class="lbl">From the catalogue (converted from the old layout)</span>{/if}
            {#each catalogue.filter((c) => !c.vehicle) as c (c.id)}<button type="button" onclick={() => ((pop = null), onopen?.(c.id))} data-catalogue-ship={c.id}><b>{c.name}</b>{#if c.drive}<span>{c.drive}</span>{/if}</button>{/each}
            <button type="button" onclick={() => ((pop = null), onopen?.(""))} data-catalogue-ship=""><b>Nothing</b><span>a blank build</span></button>
          </div>
        {:else if pop === "broker"}
          <div class="broker-h"><input class="brokername" value={brokerName} maxlength="40" aria-label="The broker's name, yours to change" title="The broker's name, yours to change" onchange={(e) => keepBroker(e.currentTarget.value.trim() || "Halvard Yards")} data-broker-name /></div>
          <div class="sub">"Evening. Tell me what she has to do and I'll draw her up."</div>
          <p class="sentence" data-broker-sentence>
            I need a ship that carries
            <input type="number" min="0" step="1" class="inp num" bind:value={job.cargo_t} aria-label="Tonnes she carries" data-job-cargo /> t of
            <input class="inp word" bind:value={job.what} maxlength="24" aria-label="What she carries" />
            and <input type="number" min="0" max="500" step="1" class="inp num" bind:value={job.crew} aria-label="Crew aboard" data-job-crew /> crew
            from <select class="inp" bind:value={job.from} aria-label="From" data-job-from>{#each places as b (b.address)}<option value={b.address}>{b.label}</option>{/each}</select>
            to <select class="inp" bind:value={job.to} aria-label="To" data-job-to>{#each places.filter((b) => b.address !== job.from) as b (b.address)}<option value={b.address}>{b.label}</option>{/each}</select>
            <label class="tick"><input type="checkbox" bind:checked={job.back} data-job-back /> and back</label>,
            with <input type="number" min="1940" max="2250" step="1" class="inp num" bind:value={job.year} aria-label="Parts flown by this year" data-job-year /> parts.
          </p>
          <div class="asks">
            {#if job.back}
              <div class="ask"><span>"Loaded which way?"</span><div class="seg" role="group" aria-label="Loaded which way">{#each [["out", "Out"], ["back", "Back"], ["both", "Both ways"]] as const as [v, l] (v)}<button type="button" aria-pressed={job.loaded === v} onclick={() => (job.loaded = v)} data-job-loaded={v}>{l}</button>{/each}</div></div>
            {/if}
            <div class="ask"><span>"One trip, or will you fly her again?"</span><div class="seg" role="group" aria-label="One trip or reusable"><button type="button" aria-pressed={!job.reuse} onclick={() => (job.reuse = false)}>One trip</button><button type="button" aria-pressed={job.reuse} onclick={() => (job.reuse = true)}>Fly her again</button></div></div>
            {#if job.back}
              <div class="ask"><span>"Same fuel there and back, or do you refuel out there?"</span><div class="seg" role="group" aria-label="Refuel"><button type="button" aria-pressed={!job.refuel} onclick={() => (job.refuel = false)}>Same fuel</button><button type="button" aria-pressed={job.refuel} onclick={() => (job.refuel = true)} data-job-refuel>Refuel there</button></div></div>
            {/if}
            <div class="ask"><span>"Fast, or cheap?"</span><div class="seg" role="group" aria-label="Fast or cheap"><button type="button" aria-pressed={job.pace === "fast"} onclick={() => (job.pace = "fast")}>Fast</button><button type="button" aria-pressed={job.pace === "cheap"} onclick={() => (job.pace = "cheap")}>Cheap</button></div></div>
          </div>
          <div class="row">
            <button type="button" class="btn primary" onclick={() => drawHerUp($state.snapshot(job) as BrokerJob)} disabled={brokering} data-draw-up>{brokering ? "Drawing her up..." : "Draw her up"}</button>
            <button type="button" class="btn" onclick={() => drawHerUp($state.snapshot(job) as BrokerJob, true)} disabled={brokering} title="The same sums as budgets on a blank build" data-build-myself>I'll build her myself</button>
            <button type="button" class="btn" onclick={() => (pop = null)} data-just-build>Just let me build</button>
          </div>
          {#if brokerSaid}
            {#if brokerSaid.ok}
              {@const d = brokerSaid}
              <div class="said" data-broker-said>
                <p>"Here she is. {d.recipe.name}: {tonnes(d.dry_t)} empty, {tonnes(d.propellant_t)} of {d.drive.fuel.replace(/-/g, " and ")}, {d.size.engines} {d.drive.part.name.replace(/ engine$/, "")} engine{d.size.engines > 1 ? "s" : ""}{job.cargo_t > 0 ? `, room for ${tonnes(job.cargo_t)} of ${job.what}` : ""}."</p>
                <ul class="verdicts">
                  {#each d.courses as c (c.from + c.to)}<li>{placeName(c.from)} to {placeName(c.to)}: {kmsOf(c.dv_m_s)} of push, about {sayNumber(c.days, 0, { decimals: 0 })} days: {c.label.toLowerCase()}</li>{/each}
                </ul>
                {#if brokerWorlds}
                  <ul class="verdicts" data-broker-verdict>{#each brokerWorlds as w (w.body)}<li>{landingWords(w)}</li>{/each}</ul>
                {:else if brokerAskFailed}<p class="note">{brokerAskFailed}</p>{:else}<p class="note">Asking the physics about landing...</p>{/if}
                {#if d.notes.length}<ul class="notes">{#each d.notes as w, i (i)}<li>{w}</li>{/each}</ul>{/if}
                <p class="note">Travel on the clock is not built yet, so these are the planner's courses, not a flight. Landing legs, a heat shield, dishes and power clip on from the parts list; couches and radiation shielding are on the Fit out tab. Then ask "What can it do?" again.</p>
              </div>
              <label class="namefield ask"><span>"What will you call her?"</span><input class="inp" value={recipe.name} maxlength="40" aria-label="Her name" oninput={(e) => (recipe = { ...recipe, name: e.currentTarget.value })} data-broker-ship-name /></label>
            {:else}
              <p class="said" data-broker-no>"{brokerSaid.why}"</p>
              {#if brokerSaid.outs.length}<div class="row">{#each brokerSaid.outs as o (o.id)}<button type="button" class="btn" onclick={() => drawHerUp(o.job)} data-way-out={o.id}>{o.label}</button>{/each}</div>{/if}
            {/if}
          {/if}
        {:else if pop === "can"}
          <h3>What can it do?</h3>
          <div class="sub">The physics' verdict on {recipe.name} as built, at a few worlds. It never refuses a build.</div>
          {#if asking}<p class="note">Asking...</p>{/if}
          {#if askFailed}<p class="note" data-ask-failed>{askFailed}</p>{/if}
          {#if report}
            <ul class="verdicts" data-can-do>
              {#each report.worlds as w (w.body)}
                {@const can = w.checks.filter((c) => c.verdict !== "not-here")}
                {#if can.length}
                  {#each can as c (c.id)}<li class={c.verdict}>{w.name}, {c.words.toLowerCase()}: {verdictWords(c.verdict)}</li>{/each}
                {:else}
                  <li class="not-here">{w.name}: nothing it can do there as built{w.checks[0]?.why?.[0] ? ` (${w.checks[0].why[0]})` : ""}</li>
                {/if}
              {/each}
            </ul>
          {/if}
        {:else}
          <h3>Notes on this build</h3>
          <div class="sub">It never refuses a build. These say what the parts cannot count yet, and what was carried over.</div>
          {#if allNotes.length}<ul class="notes">{#each allNotes as w, i (i)}<li>{w}</li>{/each}</ul>{:else}<p class="note">Nothing to warn about.</p>{/if}
        {/if}
      </div>
    {/if}
    {#if toastText}<div class="toast" role="status">{toastText}</div>{/if}
    {#if missing}<p class="note">{missing}</p>{/if}
  </section>
{/if}

<style>
  /* The builder's own dark blueprint look, from the mock-up (one look on purpose). */
  .builder {
    --b-ground: var(--sse-bench-ground); --b-raised: var(--sse-bench-raised); --b-raised2: var(--sse-bench-raised-2); --b-ink: var(--sse-bench-ink); --b-muted: var(--sse-bench-ink-muted); --b-faint: var(--sse-bench-ink-faint);
    --b-accent: var(--sse-bench-accent); --b-accent-ink: var(--sse-bench-accent-ink); --b-line: var(--sse-bench-line); --b-good: var(--sse-bench-good); --b-warn: var(--sse-bench-warn); --b-bad: var(--sse-bench-bad); --b-violet: var(--sse-bench-violet);
    --b-ease: var(--sse-ease);
    --b-mono: var(--sse-font-mono);
    --b-stage: var(--sse-bench-stage);
    background: var(--b-ground); color: var(--b-ink); font-size: 13px; position: relative;
    display: grid; grid-template-rows: auto minmax(0, 1fr) auto; height: min(760px, 90vh); min-height: 420px; border: 1px solid var(--b-line); border-radius: 8px; overflow: hidden; min-width: 0;
  }
  .builder:fullscreen { border-radius: 0; height: 100vh !important; }
  .builder.readonly { display: block; min-height: 0; height: var(--builder-height, 360px); }
  .builder.readonly .stage { height: 100%; }
  button, input, select { font: inherit; color: inherit; }
  button { cursor: pointer; }
  .top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; padding: 8px 16px; border-bottom: 1px solid var(--b-line); }
  .place { display: flex; align-items: baseline; gap: 8px; white-space: nowrap; }
  .place .desk { color: var(--b-muted); font-size: 12px; }
  .place h1 { font-weight: 700; font-size: 17px; margin: 0; }
  .namefield, .era { display: flex; align-items: center; gap: 6px; color: var(--b-muted); }
  .namefield input { background: var(--b-raised); border: 1px solid var(--b-line); border-radius: 6px; padding: 5px 8px; width: 150px; font-weight: 500; }
  .era input { width: 150px; accent-color: var(--b-accent); }
  .era b { font-family: var(--b-mono); color: var(--b-ink); font-weight: 500; min-width: 3.2em; }
  .era .tag { font-size: 10.5px; color: var(--b-violet); }
  .grow { flex: 1; }
  .btn { background: var(--b-raised); border: 1px solid var(--b-line); border-radius: 7px; padding: 6px 11px; transition: transform 0.12s var(--b-ease), border-color 0.12s; }
  .btn:hover:not(:disabled) { border-color: color-mix(in srgb, var(--b-accent) 55%, var(--b-line)); transform: translateY(-1px); }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn.primary { background: var(--b-accent); color: var(--sse-bench-on-accent); border-color: var(--b-accent); font-weight: 600; }
  .btn.small { padding: 3px 8px; font-size: 12px; }
  .btn.icon { padding: 6px 9px; }
  .lbl { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--b-faint); }
  .work { display: grid; grid-template-columns: 232px minmax(0, 1fr) 272px; grid-template-rows: minmax(0, 1fr); min-height: 0; }
  aside { min-height: 0; overflow: auto; border-right: 1px solid var(--b-line); background: var(--b-ground); }
  .inspector { border-right: 0; border-left: 1px solid var(--b-line); }
  .panel-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px 6px; position: sticky; top: 0; background: var(--b-ground); z-index: 2; }
  .panel-h h2 { font-size: 13px; margin: 0; font-weight: 600; }
  .symrow { display: flex; align-items: center; gap: 6px; padding: 4px 12px 10px; flex-wrap: wrap; }
  .grp { padding: 4px 8px 8px; }
  .grp > .lbl { padding: 6px 4px 4px; display: block; }
  .pop .ships > .lbl { display: block; padding: 8px 2px 2px; }
  .left.muted { color: var(--b-muted); font-size: 0.9em; }
  .part { display: grid; grid-template-columns: 22px 1fr auto; align-items: center; gap: 8px; width: 100%; text-align: left; background: transparent; border: 1px solid transparent; border-radius: 7px; padding: 5px 6px; touch-action: none; transition: background 0.12s, border-color 0.12s; }
  .part:hover { background: var(--b-raised); border-color: var(--b-line); }
  .part.armed { border-color: var(--b-accent); background: color-mix(in srgb, var(--b-accent) 12%, var(--b-raised)); }
  .part.later { opacity: 0.45; }
  .part .ic { width: 22px; height: 16px; fill: none; stroke: var(--b-accent-ink); stroke-width: 1.4; }
  .part .nm { display: block; font-size: 12.5px; line-height: 1.2; }
  .part .yr { display: block; font-family: var(--b-mono); font-size: 10.5px; color: var(--b-faint); }
  .pred { font-family: var(--b-mono); font-size: 9.5px; color: var(--b-violet); letter-spacing: 0.04em; }
  .seg { display: inline-flex; border: 1px solid var(--b-line); border-radius: 7px; overflow: hidden; }
  .seg button { background: transparent; border: 0; padding: 4px 8px; font-size: 12px; color: var(--b-muted); border-right: 1px solid var(--b-line); }
  .seg button:last-child { border-right: 0; }
  .seg button[aria-pressed="true"] { background: color-mix(in srgb, var(--b-accent) 18%, transparent); color: var(--b-ink); }
  .seg button:disabled { color: var(--b-faint); cursor: not-allowed; }
  .stage { position: relative; min-width: 0; min-height: 0; overflow: hidden; background: radial-gradient(120% 90% at 50% 40%, color-mix(in srgb, var(--b-stage) 82%, white) 0%, var(--b-stage) 70%); }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
  .viewbar { position: absolute; top: 10px; left: 12px; right: 12px; display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; pointer-events: none; }
  .viewbar > * { pointer-events: auto; }
  .viewbar .seg { background: color-mix(in srgb, var(--b-ground) 82%, transparent); backdrop-filter: blur(6px); }
  .vgroup { display: flex; align-items: center; gap: 6px; }
  .chip { background: color-mix(in srgb, var(--b-ground) 82%, transparent); border: 1px solid var(--b-line); border-radius: 999px; padding: 4px 10px; font-size: 12px; color: var(--b-muted); }
  .chip:disabled { color: var(--b-faint); cursor: not-allowed; }
  .chip.on { color: var(--b-accent); border-color: var(--b-accent); }
  .states { position: absolute; left: 12px; bottom: 54px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; max-width: 60%; }
  .hint { position: absolute; left: 12px; bottom: 12px; background: color-mix(in srgb, var(--b-ground) 88%, transparent); border: 1px solid var(--b-line); border-radius: 999px; padding: 6px 14px; font-size: 12px; color: var(--b-muted); white-space: nowrap; max-width: calc(100% - 190px); overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
  .hint :global(b), .tip :global(b) { color: var(--b-ink); font-weight: 500; }
  .tip { position: absolute; pointer-events: none; background: var(--b-raised2); border: 1px solid var(--b-line); border-radius: 6px; padding: 4px 8px; font-size: 12px; white-space: nowrap; transform: translate(12px, -130%); }
  .tip :global(.mut) { color: var(--b-muted); }
  .legend { position: absolute; right: 12px; bottom: 12px; display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--b-muted); background: color-mix(in srgb, var(--b-ground) 85%, transparent); border: 1px solid var(--b-line); border-radius: 8px; padding: 6px 9px; }
  .legend i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; vertical-align: -1px; border: 2px solid currentColor; box-sizing: border-box; }
  .nogpu { position: absolute; left: 12px; top: 56px; color: var(--b-muted); }
  .tabs { display: flex; gap: 2px; padding: 8px 10px 0; border-bottom: 1px solid var(--b-line); position: sticky; top: 0; background: var(--b-ground); z-index: 3; }
  .tabs button { background: transparent; border: 0; padding: 7px 9px; color: var(--b-muted); border-bottom: 2px solid transparent; font-size: 12.5px; }
  .tabs button[aria-selected="true"] { color: var(--b-ink); border-bottom-color: var(--b-accent); }
  .sect { padding: 10px 12px 12px; border-bottom: 1px solid var(--b-line); display: grid; gap: 8px; }
  .sect:last-child { border-bottom: 0; }
  .row { display: grid; grid-template-columns: 64px 1fr auto; align-items: center; gap: 8px; }
  .row.rooms { grid-template-columns: 1fr auto; }
  .row.fitrow { grid-template-columns: 1fr 6em; }
  .row.fitrow label { text-transform: none; }
  .row label { color: var(--b-muted); font-size: 12px; }
  .row input[type="range"] { width: 100%; accent-color: var(--b-accent); }
  .row output { font-family: var(--b-mono); font-size: 11.5px; min-width: 4.5em; text-align: right; }
  .kv { display: grid; grid-template-columns: 1fr auto; gap: 3px 10px; font-size: 12px; margin: 0; }
  .kv dt { color: var(--b-muted); }
  .kv dd { margin: 0; font-family: var(--b-mono); font-size: 11.5px; text-align: right; }
  .mark { font-size: 10px; color: var(--b-warn); font-family: var(--b-mono); }
  .selname { font-weight: 600; font-size: 15px; margin: 0; }
  .where { color: var(--b-muted); font-size: 12px; }
  .pill { display: inline-block; font-size: 10.5px; border: 1px solid var(--b-line); border-radius: 999px; padding: 1px 7px; color: var(--b-muted); }
  .warn { color: var(--b-warn); }
  .check { display: flex; gap: 6px; align-items: center; font-size: 12px; }
  .note { font-size: 11.5px; color: var(--b-muted); line-height: 1.45; margin: 0; }
  .help .note { margin-bottom: 8px; }
  .note :global(b), .help b { color: var(--b-ink); }
  .tree { display: grid; gap: 1px; font-size: 12px; }
  .tree button { display: flex; align-items: center; gap: 6px; background: transparent; border: 0; border-radius: 5px; padding: 3px 4px; text-align: left; width: 100%; }
  .tree button:hover { background: var(--b-raised); }
  .tree button.sel { background: color-mix(in srgb, var(--b-accent) 16%, transparent); }
  .tree .pl { color: var(--b-faint); font-size: 11px; margin-left: auto; white-space: nowrap; }
  .inp { background: var(--b-raised); border: 1px solid var(--b-line); border-radius: 6px; padding: 5px 7px; width: 100%; box-sizing: border-box; }
  .swatches { display: flex; flex-wrap: wrap; gap: 6px; }
  .sw { width: 26px; height: 26px; border-radius: 6px; border: 2px solid var(--b-line); padding: 0; }
  .sw[aria-pressed="true"] { border-color: var(--b-accent); }
  .sw.fin { background-size: cover; }
  .tzgrid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; justify-items: start; }
  .tzprev { width: 96px; height: 96px; border-radius: 8px; border: 1px solid var(--b-line); image-rendering: auto; }
  .tzset { display: grid; gap: 6px; min-width: 0; width: 100%; }
  .tzset select { width: 100%; min-width: 0; }
  .tzset .row { display: grid; grid-template-columns: 6.5em minmax(0, 1fr) auto; gap: 8px; align-items: center; }
  .tzset .row input[type="range"] { width: 100%; min-width: 0; }
  .row.faces { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 6px; }
  .row.faces .iris { display: flex; gap: 6px; align-items: center; }
  .row.wear { display: flex; gap: 8px; align-items: center; font-size: 12px; }
  .row.wear input { flex: 1; min-width: 0; }
  .tzset .row.btns { grid-template-columns: auto auto; justify-content: start; }
  .inp.num { width: 6em; }
  .budgets { border-top: 1px solid var(--b-line); padding: 8px 16px; display: grid; grid-template-columns: auto 1fr; gap: 8px 16px; align-items: start; }
  .brief { display: grid; gap: 6px; min-width: 190px; }
  .brief select { max-width: 240px; }
  .bars { display: grid; grid-template-columns: repeat(6, minmax(110px, 1fr)); gap: 10px; min-width: 0; }
  .bar { display: grid; gap: 3px; min-width: 0; }
  .bar .t { display: flex; justify-content: space-between; gap: 6px; font-size: 11.5px; color: var(--b-muted); }
  .bar .t b { color: var(--b-ink); font-weight: 500; }
  .bar .track { height: 6px; border-radius: 3px; background: var(--b-raised2); overflow: hidden; position: relative; }
  .bar .fill { position: absolute; inset: 0 auto 0 0; border-radius: 3px; background: var(--b-accent); transition: width 0.22s var(--b-ease); }
  .bar .left { font-family: var(--b-mono); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bar.fig .left { font-size: 13px; }
  .bar.done .fill { background: var(--b-good); }
  .bar.done .left { color: var(--b-good); }
  .bar.over .fill { background: var(--b-warn); }
  .shop { grid-column: 2; display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; font-size: 12px; color: var(--b-muted); }
  .shop b { color: var(--b-ink); font-weight: 500; }
  .notesbtn { margin-left: auto; }
  .pop { box-sizing: border-box; position: absolute; z-index: 50; right: 16px; top: 52px; background: var(--b-raised); border: 1px solid var(--b-line); border-radius: 12px; box-shadow: var(--sse-card-shadow); width: min(420px, calc(100% - 24px)); max-height: min(70%, 680px); overflow: auto; padding: 14px 16px; animation: grow 0.18s var(--b-ease); transform-origin: 90% 0; }
  @keyframes grow { from { opacity: 0; transform: scale(0.92); } to { opacity: 1; transform: none; } }
  .pop.wide { width: min(640px, calc(100% - 24px)); max-height: min(86%, 820px); }
  .pop h3 { margin: 0 0 2px; font-size: 16px; }
  .brokername { font: inherit; font-size: 16px; font-weight: 600; color: var(--b-ink); background: transparent; border: 0; border-bottom: 1px dashed var(--b-line); padding: 0 0 2px; width: 80%; }
  .sentence { font-size: 13.5px; line-height: 2.1; margin: 6px 0 10px; }
  .sentence .inp { display: inline-block; width: auto; padding: 2px 6px; }
  .sentence .num { width: 6.5em; }
  .sentence .word { width: 7em; }
  .sentence .tick { white-space: nowrap; }
  .asks { display: grid; gap: 8px; margin-bottom: 10px; }
  .ask { display: grid; gap: 4px; font-size: 12.5px; color: var(--b-muted); }
  .pop .row { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
  .said { font-size: 13px; margin: 8px 0; }
  .said > p { margin: 0 0 6px; }
  .pop .sub { color: var(--b-muted); font-size: 12px; margin-bottom: 10px; }
  .pop .close { position: absolute; top: 8px; right: 10px; background: transparent; border: 0; color: var(--b-muted); font-size: 18px; }
  .ships { display: grid; gap: 6px; }
  .ships button { display: grid; text-align: left; background: var(--b-ground); border: 1px solid var(--b-line); border-radius: 9px; padding: 8px 10px; }
  .ships button:hover { border-color: var(--b-accent); }
  .ships b { font-size: 13.5px; }
  .ships .find { background: var(--b-ground); border: 1px solid var(--b-line); border-radius: 9px; padding: 7px 10px; color: inherit; font: inherit; }
  .ships span { color: var(--b-muted); font-size: 11.5px; }
  .verdicts, .notes { margin: 0; padding-left: 1.2em; font-size: 12.5px; display: grid; gap: 4px; }
  .verdicts .dangerous { color: var(--b-bad); }
  .toast { position: absolute; left: 50%; bottom: 110px; transform: translateX(-50%); background: var(--b-raised2); border: 1px solid var(--b-line); padding: 8px 14px; border-radius: 9px; z-index: 60; font-size: 12.5px; animation: grow 0.16s var(--b-ease); max-width: calc(100% - 32px); }
  .phonebar, .sheetclose { display: none; }
  @media (max-width: 820px) {
    .builder:not(.readonly) { grid-template-rows: auto minmax(360px, 1fr) auto; }
    .work { grid-template-columns: minmax(0, 1fr); }
    aside { position: absolute; left: 0; right: 0; bottom: 0; max-height: 62%; z-index: 40; border: 0; border-top: 1px solid var(--b-line); border-radius: 14px 14px 0 0; transform: translateY(105%); transition: transform 0.22s var(--b-ease); box-shadow: var(--sse-card-shadow); visibility: hidden; }
    aside.open { transform: none; visibility: visible; }
    .inspector { border-left: 0; }
    .era input { width: 100px; }
    .namefield input { width: 110px; }
    .bars { display: flex; overflow-x: auto; gap: 12px; padding-bottom: 2px; }
    .bar { min-width: 130px; }
    .budgets { grid-template-columns: minmax(0, 1fr); }
    .shop { grid-column: 1; }
    .legend { display: none; }
    .phonebar { display: flex; gap: 8px; position: absolute; left: 12px; bottom: 12px; right: 12px; justify-content: center; }
    .hint { bottom: 58px; }
    .states { bottom: 100px; max-width: calc(100% - 24px); }
    .viewbar .lbl, .namefield .lbl, .era .lbl, .grow { display: none; }
    .sheetclose { display: inline-block; margin-left: auto; }
    .seg button { padding: 4px 7px; }
  }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
</style>
