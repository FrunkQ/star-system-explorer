<!--
  The planet map (thread "Show climate zones and extremes"; Alex 15 Dec 2026: a climate map "that also includes the
  ocean currents", with overlays "to show info" that you "click between simply and easy - or have them as overlays that
  can be combined"). One flat map of the world from its six level-0 tiles, with three overlays switched on and off
  together: points of interest (the survey register's places, the climate's extremes among them), climate zones (the
  kernel's per-place zones, coloured, with a key) and ocean currents (OC1, warm red, cold blue dashed, arrows with the
  flow). A press on a point says what it is and why. Read-only; nothing here works anything out (planet-map.ts).
  Chart 2D and Chart 3D are this one drawing (Alex, 1 Jan 2027: "the globe at world level showing the same currents and
  points of interest"): with `round` the same marks, switches and key are laid over the globe as it is turned.
  OC1's currents diagram lived in its own CurrentsMap until this map took it in, so a current is drawn one way.
-->
<script lang="ts">
  import { placeOnGlobe, siteHolds, siteName, sitesToShow, type OrePlace, stormAt, stormMarks, stormName, type StormMark } from "../../../ui-contract/src/index.ts";
  import { currentKinds, currentTone, MAP_OVERLAYS, poiOrder, poisFromLandmarks, poiWords, worldMapPixels, zoneColour, type ClimateSummary, type CurrentLine, type Globe, type Landmark, type MapOverlay, type PointOfInterest } from "../../../ui-contract/src/index.ts";

  let {
    globe,
    climate,
    places,
    made = [],
    ores = [],
    measured = false,
    on = $bindable<MapOverlay[]>(["zones", "currents"]),
    label,
    storms = [],
    day = 0,
    giant = false,
    mark = null,
    onpress,
    round = null,
  }: {
    globe: Globe;
    climate: ClimateSummary | null;
    /** The register's places, when read (the points-of-interest overlay is offered only then). */
    places?: readonly Landmark[] | null;
    /** What is on the world's record: hand-made places (NAV5) and kept features (R3). */
    made?: readonly PointOfInterest[];
    /** Where ore or ice gathered (RF1), from the same survey as the places. */
    ores?: readonly OrePlace[];
    /** The world's ground is measured (no made-up names shown; points-of-interest.ts). */
    measured?: boolean;
    on?: MapOverlay[];
    label: string;
    /** The world's storms on `day` (WX0), marked where they are with the way they go. */
    storms?: readonly StormMark[];
    day?: number;
    giant?: boolean;
    /** The place the card tells the weather of. */
    mark?: { lat: number; lon: number } | null;
    /** A press on any place: bare ground, sea, a point of interest or a storm's mark. */
    onpress?: (at: { lat: number; lon: number; label?: string; storm?: string }) => void;
    /** Over the globe instead of on a sheet: how it is turned, its picture's side and its radius, CSS pixels. */
    round?: { lon: number; lat: number; size: number; radius: number } | null;
  } = $props();

  const W = 360;
  const H = 180;
  const y = (lat: number) => 90 - lat;
  /** CSS pixels to one of the drawing's units over the globe, so its marks are the size they have on the sheet. */
  const UNIT = 2.4;
  /** Where a place falls on the drawing; null on the globe's far side. */
  const place = (lat: number, lon: number): { x: number; y: number } | null => {
    if (!round) return { x: lon + 180, y: y(lat) };
    const p = placeOnGlobe(lat, lon, round.lon, round.lat);
    return p ? { x: (p.x * round.radius) / UNIT, y: (-p.y * round.radius) / UNIT } : null;
  };
  const box = $derived(round ? `${-round.size / 2 / UNIT} ${-round.size / 2 / UNIT} ${round.size / UNIT} ${round.size / UNIT}` : `0 0 ${W} ${H}`);
  const zones = $derived(climate?.zones ?? null);
  const currents = $derived<CurrentLine[]>(climate?.currents ?? []);
  const has = (o: MapOverlay) => on.includes(o);
  const stormy = $derived(
    stormMarks(storms).map((s) => {
      const at = stormAt(s, day, giant);
      // Where it goes from here, along its own track.
      const ahead = giant ? [] : (s.track ?? []).filter((p) => p[0] > day);
      return { s, at, d: ahead.length ? paths({ points: [[at.lat, at.lon], ...ahead.map((p) => [p[1], p[2]] as [number, number])] }) : [] };
    }),
  );
  const offered = $derived(MAP_OVERLAYS.filter((o) => (o.id === "places" ? !!places : o.id === "zones" ? !!zones?.areas.length : o.id === "storms" ? stormy.length > 0 : o.id === "ores" ? ores.length > 0 : currents.length > 0)));
  function flip(o: MapOverlay) {
    on = has(o) ? on.filter((x) => x !== o) : [...on, o];
  }

  // The ground, painted again only when the world or the zones switch change.
  let canvas = $state<HTMLCanvasElement | undefined>();
  $effect(() => {
    const c = canvas;
    const g = globe;
    const z = has("zones") ? zones : null;
    if (!c || !g.some((t) => t)) return;
    c.width = 3 * W;
    c.height = 3 * H;
    const cx = c.getContext("2d");
    if (!cx) return;
    const img = cx.createImageData(c.width, c.height);
    img.data.set(worldMapPixels(g, c.width, c.height, z));
    cx.putImageData(img, 0, 0);
  });

  // A line crossing the map's edge at ±180° is cut there, not drawn across; over the globe it is cut at the limb.
  function paths(l: Pick<CurrentLine, "points">): string[] {
    const out: string[] = [];
    let d = "";
    let prev: number | null = null;
    for (const [la, lo] of l.points) {
      const at = place(la, lo);
      if (d && (!at || (!round && prev !== null && Math.abs(lo - prev) > 180))) {
        out.push(d);
        d = "";
      }
      if (at) d += `${d ? "L" : "M"}${at.x} ${at.y} `;
      prev = lo;
    }
    if (d) out.push(d);
    return out.filter((q) => q.includes("L"));
  }
  // A current right round the world is drawn in lengths of thirty degrees, an arrow at the end of each.
  const lengths = (l: CurrentLine) => l.points.flatMap((_, i) => (i % 3 === 0 && i + 1 < l.points.length ? paths({ points: l.points.slice(i, i + 4) }) : []));
  const drawn = $derived(currents.filter((l) => l.points.length >= 2).map((l) => ({ l, tone: currentTone(l.warm_k), d: l.part === "round" ? lengths(l) : paths(l) })));

  // Points: the notable ones (the remarkable, and every named landscape feature that is not a plain crater).
  const points = $derived.by(() => {
    const list = places ?? [];
    const byId = new Map(list.map((l) => [l.id, l]));
    const why = (p: PointOfInterest) => byId.get(p.id) ?? { remarkable: [] as string[], cause: p.from === "place" ? `a ${p.kind} the GM marked` : "" };
    // A feature on the record stands in place of the drawn one with its id.
    const drawn = new Map(poisFromLandmarks(list, measured).map((p) => [p.id, p]));
    for (const p of made) drawn.set(p.id, p);
    return poiOrder([...drawn.values()])
      .filter((p) => p.notable)
      .slice(0, 60)
      .map((p) => ({ p, l: why(p), climate: p.id.startsWith("climate@") }));
  });
  let picked = $state<string | null>(null);
  /** A press on the map itself, wherever it lands. */
  function press(e: MouseEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    if (!onpress || !(r.width > 0)) return;
    picked = null;
    onpress({ lat: 90 - (180 * (e.clientY - r.top)) / r.height, lon: (360 * (e.clientX - r.left)) / r.width - 180 });
  }
  function pressPoi(p: PointOfInterest) {
    picked = picked === p.id ? null : p.id;
    if (picked) onpress?.({ lat: p.lat_deg, lon: p.lon_deg, label: poiWords(p) });
  }
  const sites = $derived(has("ores") ? sitesToShow(ores) : []);
  function pressSite(p: OrePlace) {
    picked = picked === p.id ? null : p.id;
    if (picked) onpress?.({ lat: p.lat_deg, lon: p.lon_deg, label: siteName(p.kind) });
  }
  const site = $derived(sites.find((p) => p.id === picked) ?? null);
  const pressStorm = (q: (typeof stormy)[number]) => onpress?.({ ...q.at, storm: q.s.id });
  const byKey = (f: () => void) => (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    e.stopPropagation();
    f();
  };
  const pick = $derived(points.find((q) => q.p.id === picked) ?? null);
  const pct = (s: number) => (s >= 0.995 ? "all" : s < 0.005 ? "under 1%" : `${Math.round(s * 100)}%`);
</script>

<figure class="planet-map" class:round={!!round} data-planet-map={round ? "globe" : "flat"} data-currents={has("currents") ? drawn.length : 0} data-overlays={on.join(" ")}>
  <div class="switches" role="group" aria-label="What the map of {label} shows">
    {#each offered as o (o.id)}
      <button type="button" class="switch" class:on={has(o.id)} aria-pressed={has(o.id)} data-overlay={o.id} onclick={() => flip(o.id)}>{o.label}</button>
    {/each}
  </div>
  <div class="frame" style:width={round ? `${round.size}px` : undefined} style:height={round ? `${round.size}px` : undefined}>
    {#if !round}<canvas bind:this={canvas} aria-hidden="true"></canvas>{/if}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (a press anywhere tells the weather there; the points and storms are buttons of their own, and the globe takes Enter) -->
    <svg viewBox={box} class:pressable={!!onpress && !round} role="group" onclick={round ? undefined : press} data-map-press={round ? undefined : ""} aria-label="{round ? "Marks on the globe of" : "Map of"} {label}{on.length ? `: ${MAP_OVERLAYS.filter((o) => has(o.id)).map((o) => o.label.toLowerCase()).join(", ")}` : ""}">
      <defs>
        {#each ["warm", "cold", "mild"] as t (t)}
          <marker id="pm-cur-{t}" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0 L6 3 L0 6 z" class="head {t}" />
          </marker>
        {/each}
      </defs>
      {#if !round}{#each [-60, -30, 0, 30, 60] as la (la)}<line x1="0" x2={W} y1={y(la)} y2={y(la)} class={la === 0 ? "eq" : "grid"} />{/each}{/if}
      {#if has("currents")}
        {#each drawn as c, i (`under-${i}`)}{#each c.d as d, k (k)}<path {d} class="under" />{/each}{/each}
        {#each drawn as c, i (c.l.gyre + c.l.part + i)}
          {#each c.d as d, k (k)}
            <path {d} class="line {c.tone}" marker-end={c.l.part === "round" || k === c.d.length - 1 ? `url(#pm-cur-${c.tone})` : undefined} data-current={c.tone} data-part={c.l.part} />
          {/each}
        {/each}
      {/if}
      {#if has("places")}
        {#each points as q (q.p.id)}
          {@const at = place(q.p.lat_deg, q.p.lon_deg)}
          {#if at}<g class="poi" class:climate={q.climate} class:picked={picked === q.p.id} data-poi={q.p.id} transform="translate({at.x} {at.y})">
            <!-- A press target bigger than the mark. -->
            <circle r="6" class="hit" role="button" tabindex="0" aria-label={poiWords(q.p)} onclick={(e) => (e.stopPropagation(), pressPoi(q.p))} onkeydown={byKey(() => pressPoi(q.p))} />
            {#if q.climate}<path d="M0 -3 L3 0 L0 3 L-3 0 z" class="mark" />{:else}<circle r="1.8" class="mark" />{/if}
            {#if q.climate || q.l.remarkable.length || q.p.from === "place"}<text x="4" y="1.5" class="name">{poiWords(q.p)}</text>{/if}
          </g>{/if}
        {/each}
      {/if}
      {#each sites as p (p.id)}
        {@const at = place(p.lat_deg, p.lon_deg)}
        {#if at}<g class="ore" class:ice={p.kind === "ice-shadowed"} class:picked={picked === p.id} data-ore={p.id} data-ore-kind={p.kind} transform="translate({at.x} {at.y})">
          <circle r="6" class="hit" role="button" tabindex="0" aria-label={siteName(p.kind)} onclick={(e) => (e.stopPropagation(), pressSite(p))} onkeydown={byKey(() => pressSite(p))} />
          <path d="M-2.2 -2.2H2.2V2.2H-2.2z" class="mark" />
        </g>{/if}
      {/each}
      {#if has("storms")}
        {#each stormy as q (q.s.id)}
          {@const at = place(q.at.lat, q.at.lon)}
          {#each q.d as d, k (k)}<path {d} class="track halo" /><path {d} class="track" />{/each}
          {#if at}<g class="stormy" data-storm={q.s.id} transform="translate({at.x} {at.y})">
            <circle r="6" class="hit" role="button" tabindex="0" aria-label={stormName(q.s.kind)} onclick={(e) => (e.stopPropagation(), pressStorm(q))} onkeydown={byKey(() => pressStorm(q))} />
            <path d="M-3.4 -0.6 A3.4 3.4 0 0 1 2 -2.8 M3.4 0.6 A3.4 3.4 0 0 1 -2 2.8" class="swirl halo" />
            <path d="M-3.4 -0.6 A3.4 3.4 0 0 1 2 -2.8 M3.4 0.6 A3.4 3.4 0 0 1 -2 2.8" class="swirl" />
            <circle r="1.1" class="mark" />
          </g>{/if}
        {/each}
      {/if}
      {#if mark && !round}<g class="here" data-map-mark transform="translate({mark.lon + 180} {y(mark.lat)})"><circle r="3.4" /><path d="M-5 0H-2 M2 0H5 M0 -5V-2 M0 2V5" /></g>{/if}
    </svg>
  </div>
  {#if pick && has("places")}
    <p class="said" data-poi-said={pick.p.id}><b>{poiWords(pick.p)}</b>{#if pick.l.remarkable.length && !pick.climate} ({pick.l.remarkable.join(", ")}){/if}{#if pick.l.cause}: {pick.l.cause}{/if}</p>
  {/if}
  {#if site}<p class="said" data-ore-said={site.id}><b>{siteName(site.kind)}</b>: {siteHolds(site)}.</p>{/if}
  <figcaption>
    {#if has("zones") && zones?.areas.length}
      <ul class="key" data-zone-key>
        {#each zones.areas as a (a.area)}
          {@const c = zoneColour(a.area)}
          <li title={a.because} data-zone={a.area}><span class="swatch" style="background: rgb({c[0]} {c[1]} {c[2]})"></span>{a.label} <span class="muted">{pct(a.share)}</span></li>
        {/each}
      </ul>
    {/if}
    {#if has("currents") && drawn.length}
      {#if drawn.some((c) => c.tone === "warm")}<span class="cur warm">warm current</span>{/if}
      {#if drawn.some((c) => c.tone === "cold")}<span class="cur cold">cold current</span>{/if}
      {#if drawn.some((c) => c.tone === "mild")}<span class="cur mild" title="Within a degree of the water round it">current near the water's own temperature</span>{/if}
      <span class="muted">{currentKinds(drawn.map((c) => c.l))}</span>
    {/if}
    {#if has("zones") && zones?.areas.length}<span class="muted">Zones follow latitude and height: the climate has no longitude yet, so no monsoons or dry-summer coasts.</span>{/if}
  </figcaption>
</figure>

<style>
  .planet-map {
    margin: 0.5rem 0;
  }
  .switches {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 6px;
  }
  .switch {
    font: inherit;
    font-size: 12px;
    padding: 2px 10px;
    min-height: 26px;
    border: 1px solid var(--sse-ink-faint);
    border-radius: 13px;
    background: transparent;
    color: var(--sse-ink-muted);
    cursor: pointer;
  }
  .switch.on {
    border-color: var(--sse-ink);
    color: var(--sse-ground);
    background: var(--sse-ink);
  }
  .frame {
    position: relative;
    width: 100%;
    aspect-ratio: 2 / 1;
    background: var(--sse-ground-raised);
  }
  canvas,
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }
  /* Over the globe: the marks lie on its picture and let a turn through; the switches and the key stand beside it. */
  .round {
    position: absolute;
    inset: 12px 24px 12px 72px;
    margin: 0;
    z-index: 2;
    pointer-events: none;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  .round .frame {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    aspect-ratio: auto;
    background: none;
  }
  .round svg {
    overflow: visible;
  }
  .round .switches {
    flex-direction: column;
    align-items: flex-start;
    margin: 0;
    z-index: 1;
  }
  .round .switch,
  .round .hit,
  .round .key li {
    pointer-events: auto;
  }
  .round .switch:not(.on) {
    background: var(--sse-ground);
  }
  .round .said,
  .round figcaption {
    box-sizing: border-box;
    width: 150px;
    margin: 0;
    padding: 4px 6px;
    background: var(--sse-ground);
    z-index: 1;
  }
  .round figcaption,
  .round .key {
    flex-direction: column;
  }
  /* What the key cannot say in a word is on the flat map. */
  .round figcaption > .muted,
  .round figcaption:empty {
    display: none;
  }
  @media (max-width: 760px) {
    .round {
      inset: 12px;
    }
    .round .switches {
      flex-direction: row;
    }
    .round .said,
    .round figcaption {
      width: 100%;
      margin-top: auto;
    }
    .round figcaption,
    .round .key {
      flex-direction: row;
    }
    .round .said + figcaption {
      margin-top: 0;
    }
  }
  .grid {
    stroke: var(--sse-grid);
    stroke-width: 0.4;
    opacity: 0.6;
  }
  .eq {
    stroke: var(--sse-rule);
    stroke-width: 0.6;
    opacity: 0.7;
  }
  .line {
    fill: none;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  /* A pale edge under each line, so a grey one still reads on dark sea. */
  .under {
    fill: none;
    stroke: var(--sse-ground);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.6;
  }
  .line.warm,
  .head.warm {
    stroke: var(--sse-map-1);
    fill: var(--sse-map-1);
  }
  .line.cold,
  .head.cold {
    stroke: var(--sse-map-2);
    fill: var(--sse-map-2);
  }
  .line.mild,
  .head.mild {
    stroke: var(--sse-ink-muted);
    fill: var(--sse-ink-muted);
  }
  .line.warm,
  .line.cold,
  .line.mild {
    fill: none;
  }
  /* Cold runs dashed so the two read apart where a theme has no colour. */
  .line.cold {
    stroke-dasharray: 3 2;
  }
  .pressable {
    cursor: crosshair;
  }
  .track {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 0.6;
    stroke-dasharray: 1.5 1.5;
    opacity: 0.7;
    pointer-events: none;
  }
  .swirl,
  .here * {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 0.9;
    stroke-linecap: round;
    pointer-events: none;
  }
  /* The same line under itself in the paper's colour, so a storm reads on a dark sea as it does on ice. */
  .halo {
    stroke: var(--sse-ground);
    stroke-width: 2.2;
    stroke-dasharray: none;
    opacity: 0.85;
  }
  .track.halo {
    stroke-width: 1.4;
    opacity: 0.6;
  }
  .here * {
    stroke: var(--sse-accent-ink);
  }
  .hit {
    fill: transparent;
    cursor: pointer;
  }
  .mark {
    pointer-events: none;
    fill: var(--sse-ink);
    stroke: var(--sse-ground);
    stroke-width: 0.6;
  }
  .ore .mark {
    fill: var(--sse-map-4);
  }
  .ore.ice .mark {
    fill: var(--sse-map-6);
  }
  .ore.picked .mark {
    stroke: var(--sse-ink);
    stroke-width: 1.2;
  }
  .poi.climate .mark {
    fill: var(--sse-accent-ink);
  }
  .poi.picked .mark {
    stroke: var(--sse-accent-ink);
    stroke-width: 1.2;
  }
  .name {
    font-size: 5px;
    fill: var(--sse-ink);
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: 1.2px;
    pointer-events: none;
  }
  .said {
    font-size: 12px;
    margin: 4px 0;
  }
  figcaption {
    font-size: 0.8em;
    display: flex;
    gap: 0.4em 0.8em;
    flex-wrap: wrap;
    margin-top: 4px;
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    margin: 0;
    padding: 0;
    list-style: none;
    width: 100%;
  }
  .swatch {
    display: inline-block;
    width: 0.9em;
    height: 0.9em;
    margin-right: 0.3em;
    vertical-align: -0.1em;
    border: 1px solid var(--sse-ink-faint);
  }
  .cur::before {
    content: "";
    display: inline-block;
    width: 1em;
    height: 0.2em;
    margin-right: 0.3em;
    vertical-align: middle;
  }
  .cur.warm::before {
    background: var(--sse-map-1);
  }
  .cur.mild::before {
    background: var(--sse-ink-muted);
  }
  .cur.cold::before {
    background: repeating-linear-gradient(90deg, var(--sse-map-2) 0 0.3em, transparent 0.3em 0.45em);
  }
  .muted {
    opacity: 0.7;
  }
</style>
