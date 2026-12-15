<!--
  The planet map (thread "Show climate zones and extremes"; Alex 15 Dec 2026: a climate map "that also includes the
  ocean currents", with overlays "to show info" that you "click between simply and easy - or have them as overlays that
  can be combined"). One flat map of the world from its six level-0 tiles, with three overlays switched on and off
  together: points of interest (the survey register's places, the climate's extremes among them), climate zones (the
  kernel's per-place zones, coloured, with a key) and ocean currents (OC1, warm red, cold blue dashed, arrows with the
  flow). A press on a point says what it is and why. Read-only; nothing here works anything out (planet-map.ts).
  OC1's currents diagram lived in its own CurrentsMap until this map took it in, so a current is drawn one way.
-->
<script lang="ts">
  import { currentTone, MAP_OVERLAYS, poiOrder, poisFromLandmarks, poiWords, worldMapPixels, zoneColour, type ClimateSummary, type CurrentLine, type Globe, type Landmark, type MapOverlay, type PointOfInterest } from "../../../ui-contract/src/index.ts";

  let {
    globe,
    climate,
    places,
    made = [],
    measured = false,
    on = $bindable<MapOverlay[]>(["zones", "currents"]),
    label,
  }: {
    globe: Globe;
    climate: ClimateSummary | null;
    /** The register's places, when read (the points-of-interest overlay is offered only then). */
    places?: readonly Landmark[] | null;
    /** The GM's hand-made places on the world (NAV5). */
    made?: readonly PointOfInterest[];
    /** The world's ground is measured (no made-up names shown; points-of-interest.ts). */
    measured?: boolean;
    on?: MapOverlay[];
    label: string;
  } = $props();

  const W = 360;
  const H = 180;
  const x = (lon: number) => lon + 180;
  const y = (lat: number) => 90 - lat;
  const zones = $derived(climate?.zones ?? null);
  const currents = $derived<CurrentLine[]>(climate?.currents ?? []);
  const has = (o: MapOverlay) => on.includes(o);
  const offered = $derived(MAP_OVERLAYS.filter((o) => (o.id === "places" ? !!places : o.id === "zones" ? !!zones?.areas.length : currents.length > 0)));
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

  // A line crossing the map's edge at ±180° is cut there, not drawn across.
  function paths(l: CurrentLine): string[] {
    const out: string[] = [];
    let d = "";
    let prev: number | null = null;
    for (const [la, lo] of l.points) {
      if (d && prev !== null && Math.abs(lo - prev) > 180) {
        out.push(d);
        d = "";
      }
      d += `${d ? "L" : "M"}${x(lo)} ${y(la)} `;
      prev = lo;
    }
    if (d) out.push(d);
    return out;
  }
  const drawn = $derived(currents.filter((l) => l.points.length >= 2).map((l) => ({ l, tone: currentTone(l.warm_k), d: paths(l) })));

  // Points: the notable ones (the remarkable, and every named landscape feature that is not a plain crater).
  const points = $derived.by(() => {
    const list = places ?? [];
    const byId = new Map(list.map((l) => [l.id, l]));
    const why = (p: PointOfInterest) => byId.get(p.id) ?? { remarkable: [] as string[], cause: p.from === "place" ? `a ${p.kind} the GM marked` : "" };
    return poiOrder([...made, ...poisFromLandmarks(list, measured)])
      .filter((p) => p.notable)
      .slice(0, 60)
      .map((p) => ({ p, l: why(p), climate: p.id.startsWith("climate@") }));
  });
  let picked = $state<string | null>(null);
  const pick = $derived(points.find((q) => q.p.id === picked) ?? null);
  const pct = (s: number) => (s >= 0.995 ? "all" : s < 0.005 ? "under 1%" : `${Math.round(s * 100)}%`);
</script>

<figure class="planet-map" data-planet-map data-currents={has("currents") ? drawn.length : 0} data-overlays={on.join(" ")}>
  <div class="switches" role="group" aria-label="What the map of {label} shows">
    {#each offered as o (o.id)}
      <button type="button" class="switch" class:on={has(o.id)} aria-pressed={has(o.id)} data-overlay={o.id} onclick={() => flip(o.id)}>{o.label}</button>
    {/each}
  </div>
  <div class="frame">
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="Map of {label}{on.length ? `: ${MAP_OVERLAYS.filter((o) => has(o.id)).map((o) => o.label.toLowerCase()).join(", ")}` : ""}">
      <defs>
        {#each ["warm", "cold", "mild"] as t (t)}
          <marker id="pm-cur-{t}" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0 L6 3 L0 6 z" class="head {t}" />
          </marker>
        {/each}
      </defs>
      {#each [-60, -30, 0, 30, 60] as la (la)}<line x1="0" x2={W} y1={y(la)} y2={y(la)} class={la === 0 ? "eq" : "grid"} />{/each}
      {#if has("currents")}
        {#each drawn as c, i (c.l.gyre + c.l.part + i)}
          {#each c.d as d, k (k)}
            <path {d} class="line {c.tone}" marker-end={k === c.d.length - 1 ? `url(#pm-cur-${c.tone})` : undefined} data-current={c.tone} data-part={c.l.part} />
          {/each}
        {/each}
      {/if}
      {#if has("places")}
        {#each points as q (q.p.id)}
          <g class="poi" class:climate={q.climate} class:picked={picked === q.p.id} data-poi={q.p.id} transform="translate({x(q.p.lon_deg)} {y(q.p.lat_deg)})">
            <!-- A press target bigger than the mark. -->
            <circle r="6" class="hit" role="button" tabindex="0" aria-label={poiWords(q.p)} onclick={() => (picked = picked === q.p.id ? null : q.p.id)} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (picked = picked === q.p.id ? null : q.p.id)} />
            {#if q.climate}<path d="M0 -3 L3 0 L0 3 L-3 0 z" class="mark" />{:else}<circle r="1.8" class="mark" />{/if}
            {#if q.climate || q.l.remarkable.length || q.p.from === "place"}<text x="4" y="1.5" class="name">{poiWords(q.p)}</text>{/if}
          </g>
        {/each}
      {/if}
    </svg>
  </div>
  {#if pick && has("places")}
    <p class="said" data-poi-said={pick.p.id}><b>{poiWords(pick.p)}</b>{#if pick.l.remarkable.length && !pick.climate} ({pick.l.remarkable.join(", ")}){/if}{#if pick.l.cause}: {pick.l.cause}{/if}</p>
  {/if}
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
      <span class="muted">gyres driven by the wind; arrows show the flow</span>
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
