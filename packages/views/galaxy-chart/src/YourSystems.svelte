<!--
  Your systems (V3 gaps 17 and 39, U6 part 2b, part 1): every system in the campaign on one map, seen from above,
  where its own data puts it (a V3 starmap's positions), with a stalk for its height above or below the map. Resting
  the mouse on a system says what it holds (GM only: stars, planets, moons, minor bodies, ships and stations, life,
  anything remarkable) without opening it; a press opens it. A system with no place yet is listed beside the map,
  never put somewhere made up. Presentation only: the kernel's facts, read back once per system.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { NamesHere } from "../../reference/src/index.ts";
  import { YOUR_SYSTEMS_CONTROLS } from "./controls.ts";
  import HomeCell from "./HomeCell.svelte";
  import PlaceSystem from "./PlaceSystem.svelte";
  import { commitFields, drawAt, mapPointAt, nearestPlaced, pointNear, positionEdits, type MapPoint } from "../../../ui-contract/src/index.ts";
  import { AreaKey, Overlays, PEN_WORDS, Pencilled, penOf, penStyle, type Pen } from "../../../chart-grammar/src/index.ts";
  import { AREA_REACH_DEFAULT, areasFromHoldings, assignSlots, overlaySpecsOf, placeOnMap, reachInMapUnits, type AreaItem, type Holding, type ViewOverlay } from "../../../ui-contract/src/index.ts";
  import { DEFAULT_VIEW, gridLines, tableLandmarks, hudShows, systemRoutes, viewOptions, type RecordLink, layoutSystems, placeHash, readCampaignSystems, mapScaleBar, summaryWords, systemSummary, type CampaignSystem, type Json, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";

  let { ctx, scene }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json> } = $props();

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
  // HUD (rule 12): the grid and the names are the overlay; routes and systems always show.
  const hud = $derived(viewOptions(YOUR_SYSTEMS_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW).shown.hud);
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
  let ghost = $state<[number, number] | null>(null);
  let form = $state<{ at: MapPoint; near: { title: string; position: MapPoint } | null } | null>(null);
  let placedNote = $state<{ text: string; system: string | null } | null>(null);
  const round2 = (v: number) => Math.round(v * 100) / 100;
  function arm(p: typeof placing) {
    placing = p;
    ghost = null;
    form = null;
    placedNote = null;
  }
  async function drop(e: PointerEvent): Promise<boolean> {
    const p = placing;
    if (!p) return false;
    e.preventDefault();
    const [mx, my] = toMap(e);
    const at = mapPointAt(laid, S, mx, my);
    placing = null;
    ghost = null;
    if (p.what === "new") {
      const n = nearestPlaced(placed, at);
      form = { at, near: n && n.system.position ? { title: n.system.title, position: n.system.position } : null };
      return true;
    }
    const before = all.find((x) => x.system === p.system)?.position ?? null;
    const r = await commitFields(ctx.session, ctx.workspace, { address: p.system, edits: positionEdits(at, unit, before), display: `${p.title} at ${round2(at.x)}, ${round2(at.y)}`, before_display: before ? `${p.title} where it was` : "not on the map" });
    placedNote = { text: r.status === "applied" ? `${p.title} placed on the map. Undo takes it back.` : `Could not place ${p.title}: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "sent to the game master"}.`, system: null };
    return true;
  }
  function nearHere(x: CampaignSystem) {
    if (!x.position) return;
    arm(null);
    form = { at: pointNear(x.position, 90, round2(laid.unitsPerPx * 60) || 1), near: { title: x.title, position: x.position } };
  }
  function placedOne(system: string, title: string, note: string, hash: string) {
    form = null;
    placedNote = { text: note, system };
    if (ctx.adopted) ctx.adopted([{ system, title }], note, hash);
    else ctx.workspace.revision++;
  }
  function onkey(e: KeyboardEvent) {
    if (e.key === "Escape" && placing) arm(null);
  }
  const routes = $derived(systemRoutes(links, all.map((x) => x.system)));
  let zoom = $state(1);
  let pan = $state<[number, number]>([0, 0]);
  // A lone system (or an empty map the GM is about to place on) is drawn in a frame at least this many units across.
  const laid = $derived(layoutSystems(all, S, 56, MIN_SPAN));
  const at = $derived(new Map(laid.marks.map((m) => [m.system, m])));
  const placed = $derived(all.filter((x) => at.has(x.system)));
  const unplaced = $derived(all.filter((x) => !at.has(x.system)));
  const unit = $derived(placed.find((x) => x.unit)?.unit ?? null);
  const ghostPoint = $derived(ghost ? mapPointAt(laid, S, ghost[0], ghost[1]) : null);
  const ghostNear = $derived(ghostPoint ? nearestPlaced(placed, ghostPoint) : null);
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
  const mapAt = (p: readonly number[]) => ({ x: S / 2 + (p[0]! - laid.centre[0]) * (1 / laid.unitsPerPx), y: S / 2 - (p[1]! - laid.centre[1]) * (1 / laid.unitsPerPx) });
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
  const bar = $derived(mapScaleBar(laid.unitsPerPx / zoom, 110));
  // The grid under HUD: one line every scale-bar length, through the map's middle.
  const grid = $derived(gridLines(S, mapScaleBar(laid.unitsPerPx, 110).px));

  // Zoom and slide (interface rule 11: a flat chart zooms and slides): the wheel or a pinch zooms about the pointer,
  // a drag slides. Double-click puts it back.
  const view = $derived(`${S / 2 - S / 2 / zoom - pan[0]} ${S / 2 - S / 2 / zoom - pan[1]} ${S / zoom} ${S / zoom}`);
  let svg = $state<SVGSVGElement | null>(null);
  function toMap(e: { clientX: number; clientY: number }): [number, number] {
    const r = svg?.getBoundingClientRect();
    if (!r || !r.width) return [S / 2, S / 2];
    const [vx, vy, vw] = view.split(" ").map(Number) as [number, number, number];
    return [vx + ((e.clientX - r.left) / r.width) * vw, vy + ((e.clientY - r.top) / r.height) * vw];
  }
  function onwheel(e: WheelEvent) {
    e.preventDefault();
    const [mx, my] = toMap(e);
    const z = Math.min(40, Math.max(1, zoom * (e.deltaY < 0 ? 1.25 : 0.8)));
    // Keep the point under the pointer where it is.
    const cx = S / 2 - pan[0];
    const cy = S / 2 - pan[1];
    const nx = mx - ((mx - cx) * zoom) / z;
    const ny = my - ((my - cy) * zoom) / z;
    zoom = z;
    pan = z === 1 ? [0, 0] : [S / 2 - nx, S / 2 - ny];
  }
  let drag: { x: number; y: number; pan: [number, number]; moved: boolean } | null = null;
  function ondown(e: PointerEvent) {
    if (e.button !== 0) return;
    if (placing) return void drop(e);
    drag = { x: e.clientX, y: e.clientY, pan, moved: false };
  }
  function onmove(e: PointerEvent) {
    if (placing) ghost = toMap(e);
    if (!drag || !svg) return;
    const r = svg.getBoundingClientRect();
    const k = S / zoom / (r.width || 1);
    const dx = (e.clientX - drag.x) * k;
    const dy = (e.clientY - drag.y) * k;
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
    if (drag.moved) pan = [drag.pan[0] + dx, drag.pan[1] + dy];
  }
  function onup() {
    drag = null;
  }

  // The hover peek (dynamic minimalism): with a mouse, resting on a system says what it holds.
  let peek = $state<{ system: string; x: number; y: number } | null>(null);
  const peeked = $derived(peek ? all.find((x) => x.system === peek!.system) : undefined);
  function rest(e: PointerEvent, x: CampaignSystem) {
    if (e.pointerType !== "mouse") return;
    const host = (e.currentTarget as Element).closest(".ys")?.getBoundingClientRect();
    const r = (e.currentTarget as Element).getBoundingClientRect();
    if (!host) return;
    peek = { system: x.system, x: r.left + r.width / 2 - host.left, y: r.bottom - host.top };
  }
  const leave = (x: CampaignSystem) => peek?.system === x.system && (peek = null);
  const size = (x: CampaignSystem) => 5 + Math.min(4, x.summary.stars) * 1.5;
</script>

<svelte:window onkeydown={onkey} />
<div class="ys" data-your-systems={listed ? all.length : "reading"}>
  <header class="head">
    <h2>Your systems</h2>
    <p class="lede" data-lede>
      {#if !listed}Reading the campaign's systems…{:else if !all.length}This campaign holds no systems yet. Make one, or open a V3 save.{:else}{all.length} {all.length === 1 ? "system" : "systems"} in this campaign{placed.length ? `, ${placed.length} placed by ${placed.length === 1 ? "its" : "their"} own map` : ""}. Rest on one to see what it holds; press it to open it.{/if}
    </p>
  </header>
  {#if failed}<p class="note" role="alert">Could not list the campaign's systems: {failed}</p>{/if}
  {#if canPlace && listed}
    <div class="placebar">
      <button type="button" class="go" aria-pressed={placing?.what === "new"} onclick={() => arm(placing?.what === "new" ? null : { what: "new" })} data-place-system>Place a system…</button>
      {#if placing}<span class="hint" role="status" data-place-armed>Press on the map where {placing.what === "new" ? "the new system" : placing.title} should go. Esc puts it away.</span>{/if}
      {#if placedNote}<span class="hint" role="status" data-placed-note>{placedNote.text}{#if placedNote.system} <a href={placeHash({ scale: "system", system: placedNote.system })} data-placed-open>Open it ›</a>{/if}</span>{/if}
    </div>
    {#if form}
      {#key form}<PlaceSystem session={ctx.session} workspace={ctx.workspace} at={form.at} near={form.near} {unit} onplaced={placedOne} oncancel={() => (form = null)} />{/key}
    {/if}
  {/if}

  <div class="split">
    {#if placed.length || canPlace}
      <figure class="map" class:placing={!!placing}>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <svg
          bind:this={svg}
          viewBox={view}
          role="img"
          aria-label="The campaign's systems seen from above"
          {onwheel}
          onpointerdown={ondown}
          onpointermove={onmove}
          onpointerup={onup}
          onpointerleave={onup}
          ondblclick={() => ((zoom = 1), (pan = [0, 0]))}
          data-zoom={zoom}
          data-placing={placing ? placing.what : undefined}
        >
          <rect class="box" x="8" y="8" width={S - 16} height={S - 16} />
          {#if hudShows(hud, "grid") && placed.length > 1}
            <g class="grid" data-grid>{#each grid as v (v)}<line x1={v} y1="8" x2={v} y2={S - 8} /><line x1="8" y1={v} x2={S - 8} y2={v} />{/each}</g>
          {/if}
          {#if areaOverlays.length}<Overlays overlays={areaOverlays} at={mapAt} scale={1 / laid.unitsPerPx} {lift} />{/if}
          {#each routes as r (r.a + "|" + r.b)}
            {@const p = at.get(r.a)}
            {@const q = at.get(r.b)}
            {#if p && q}
              <line class="route" class:one-way={r.one_way} x1={p.px} y1={p.py - p.pz} x2={q.px} y2={q.py - q.pz} marker-end={r.one_way ? "url(#ys-arrow)" : undefined} data-route={r.links.join(" ")}><title>{r.words.length ? r.words.join(", ") : "A route the record holds"}</title></line>
            {/if}
          {/each}
          <defs><marker id="ys-arrow" viewBox="0 0 8 8" refX="14" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="arrow" /></marker></defs>
          {#each placed as x (x.system)}
            {@const m = at.get(x.system)!}
            <a href={link(x)} class="sys" data-system={x.system} aria-label="{x.title}: {summaryWords(x.summary)}" onpointerenter={(e) => rest(e, x)} onpointerleave={() => leave(x)} onclick={(e) => drag?.moved && e.preventDefault()}>
              {#if Math.abs(m.pz) > 1}<line class="stalk" x1={m.px} y1={m.py} x2={m.px} y2={m.py - m.pz} />{/if}
              <Pencilled pen={penFor(x)} cx={m.px} cy={m.py - m.pz} r={(size(x) + (x.summary.stars > 1 ? 4 : 0)) / Math.sqrt(zoom)}>
                <circle class="star" class:life={x.summary.life.length > 0} cx={m.px} cy={m.py - m.pz} r={size(x) / Math.sqrt(zoom)} />
                {#if x.summary.stars > 1}<circle class="ring" cx={m.px} cy={m.py - m.pz} r={(size(x) + 4) / Math.sqrt(zoom)} />{/if}
              </Pencilled>
              {#if hudShows(hud, "labels")}<text class="name" x={m.px + (size(x) + 6) / Math.sqrt(zoom)} y={m.py - m.pz + 4 / Math.sqrt(zoom)} style="font-size: {18 / Math.sqrt(zoom)}px; {penStyle(penFor(x), 'name')}">{x.title}</text>{/if}
            </a>
          {/each}
          {#if placing && ghost && ghostPoint}
            <g class="ghost" data-place-ghost aria-hidden="true">
              {#if ghostNear && ghostNear.system.position}
                {@const f = drawAt(laid, S, ghostNear.system.position)}
                <line class="reach" x1={f.px} y1={f.py - f.pz} x2={ghost[0]} y2={ghost[1]} />
              {/if}
              <circle cx={ghost[0]} cy={ghost[1]} r={7 / Math.sqrt(zoom)} />
              <text x={ghost[0] + 12 / Math.sqrt(zoom)} y={ghost[1] - 8 / Math.sqrt(zoom)} style="font-size: {14 / Math.sqrt(zoom)}px" data-place-readout>{ghostNear ? `${round2(ghostNear.distance)} ${unitWords} from ${ghostNear.system.title}, bearing ${Math.round(ghostNear.bearing_deg)}°` : `${round2(ghostPoint.x)}, ${round2(ghostPoint.y)} ${unitWords}`}</text>
            </g>
          {/if}
          {#if !placed.length && !placing}<text class="empty" x={S / 2} y={S / 2} text-anchor="middle">No system has a place yet. Place a system, or place one from the list.</text>{/if}
        </svg>
        <figcaption class="hint">
          {#if placed.length > 1}<span class="bar" style="width: {(bar.px / S) * 100}%" data-scale-bar></span>
          {bar.units} {bar.units === 1 ? unitOne : unitWords}{" · "}{/if}seen from above, x across, y up; a stalk drops to the map from a system above or below it. A ringed dot holds more than one star; a coloured one holds life. Wheel to zoom, drag to slide, double-click to put it back.
        </figcaption>
      </figure>
    {/if}

    <aside class="unplaced">
      {#snippet row(x: CampaignSystem)}
        <li>
          <a href={link(x)} data-system={x.system} onpointerenter={(e) => rest(e, x)} onpointerleave={() => leave(x)}>
            <b style={penStyle(penFor(x), "name") || undefined} data-pen={penFor(x)}>{x.title}</b>{#if PEN_WORDS[penFor(x)]}<span class="pen-words"> · {PEN_WORDS[penFor(x)]}</span>{/if}
            <span class="sum">{x.subjects.length ? summaryWords(x.summary) : "Not counted yet: open it once and it says what it holds"}</span>
          </a>
          <button type="button" class="door" aria-expanded={naming === x.system} onclick={() => (naming = naming === x.system ? null : x.system)} data-names-door={x.system}>Names here {naming === x.system ? "‹" : "›"}</button>
          {#if canPlace && x.system !== ownSystem && x.source !== "campaign"}
            {#if x.position}<button type="button" class="door" onclick={() => nearHere(x)} data-add-near={x.system}>Add near here ›</button>
            {:else}<button type="button" class="door" aria-pressed={placing?.what === "move" && placing.system === x.system} onclick={() => arm({ what: "move", system: x.system, title: x.title })} data-place-on-map={x.system}>Place on the map</button>{/if}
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
      <HomeCell session={ctx.session} campaign={all.map((x) => x.system)} cangrow={ctx.session.seat.authority === "gm"} ongrown={(system, title, note, hash) => (ctx.adopted ? ctx.adopted([{ system, title }], note, hash) : ctx.workspace.revision++)} />
    </aside>
  </div>

  {#if peeked && peek}
    {#key peek.system}
      <div class="peek" style="left: {peek.x}px; top: {peek.y}px" aria-hidden="true" data-system-peek={peek.system}>
        <b>{peeked.title}</b>{#if PEN_WORDS[penFor(peeked)]}<span class="where">{PEN_WORDS[penFor(peeked)]}</span>{/if}
        <span data-peek-summary>{summaryWords(peeked.summary)}</span>
        {#each peeked.summary.remarkable as r (r)}<span class="mark">{r}</span>{/each}
        {#if peeked.position}<span class="where">at {[peeked.position.x, peeked.position.y, peeked.position.z].map((v) => Math.round(v * 100) / 100).join(", ")} {unitWords}</span>{/if}
      </div>
    {/key}
  {/if}
</div>

<style>
  .ys {
    position: relative;
    color: var(--sse-ink);
    font-size: 13px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 1180px;
    padding-top: 10px;
  }
  .head h2 {
    margin: 0;
    font-family: var(--sse-title-font);
  }
  .lede {
    margin: 4px 0 0;
    color: var(--sse-ink-muted);
  }
  .note {
    color: var(--sse-accent);
  }
  .split {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: flex-start;
  }
  .map {
    margin: 0;
    flex: 1 1 420px;
    max-width: min(640px, 72vh);
  }
  svg {
    width: 100%;
    aspect-ratio: 1;
    display: block;
    touch-action: none;
    cursor: grab;
  }
  .box {
    fill: none;
    stroke: var(--sse-rule);
    vector-effect: non-scaling-stroke;
  }
  .grid line {
    stroke: var(--sse-rule);
    stroke-width: 0.5;
    vector-effect: non-scaling-stroke;
  }
  .route {
    stroke: var(--sse-accent);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
  .route.one-way {
    stroke-dasharray: 6 4;
  }
  .arrow {
    fill: var(--sse-accent);
  }
  .star {
    fill: var(--sse-ink);
    stroke: var(--sse-ground);
    stroke-width: 1.5;
    vector-effect: non-scaling-stroke;
  }
  .star.life {
    fill: var(--sse-accent);
  }
  .ring {
    fill: none;
    stroke: var(--sse-ink);
    vector-effect: non-scaling-stroke;
  }
  .stalk {
    stroke: var(--sse-ink-muted);
    stroke-dasharray: 2 3;
    vector-effect: non-scaling-stroke;
  }
  .sys:hover .star,
  .sys:focus-visible .star {
    stroke: var(--sse-accent);
    stroke-width: 3;
  }
  .name {
    fill: var(--sse-ink);
    font-family: var(--sse-font-display);
    font-style: italic;
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: 4px;
  }
  .hint {
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .bar {
    display: block;
    height: 0;
    border-top: 2px solid var(--sse-ink);
    margin-bottom: 4px;
  }
  .unplaced {
    flex: 1 1 260px;
    max-width: 420px;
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
  @media (max-width: 600px) {
    .map,
    .unplaced {
      flex-basis: 100%;
      max-width: none;
    }
  }
  .placebar {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  .placebar .go[aria-pressed="true"] {
    border-color: var(--sse-accent);
  }
  .map.placing svg {
    cursor: crosshair;
  }
  .ghost circle {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.5;
    stroke-dasharray: 3 2;
  }
  .ghost .reach {
    stroke: var(--sse-accent);
    stroke-width: 0.8;
    stroke-dasharray: 4 4;
    opacity: 0.7;
  }
  .ghost text {
    fill: var(--sse-accent);
  }
  .empty {
    fill: var(--sse-ink-muted);
    font-size: 14px;
  }
</style>
