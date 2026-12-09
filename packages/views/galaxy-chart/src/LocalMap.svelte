<!--
  The Local galaxy map's drawing (LG1, parity F1 and F2): the campaign's systems and the galaxy's own stars round them
  in one space, in every view style. Chart is the map seen from above with each system lifted on its stalk (SSE3's
  2D map); 3D turns it (above, tilted, edge-on, or Free by dragging) with a depth stretch and drop lines to the plane
  (SSE3's 3D map); True shows every star in its own colour and light against black; Wireframe is the same space as
  lines only (the shared Wireframe looks). Grids lie on the map's plane in every style: square, hex, or Traveller's
  parsec hexes with their subsector lines. Presentation only: every place is the campaign's or the kernel's.
-->
<script lang="ts" module>
  /** Each map on the page its own mask ids. */
  let maps = 0;
  import type { Pen as PenT } from "../../../chart-grammar/src/index.ts";
  import type { LocalStar as LocalStarT, MapPoint as MapPointT } from "../../../ui-contract/src/index.ts";
  export interface MapSystem {
    system: string;
    title: string;
    position: MapPointT;
    pen: PenT;
    life: boolean;
    stars: number;
    href: string;
    /** Where it goes in the map's chosen span (its arrow), in map units; none for no arrow. */
    motion?: MapPointT | null;
  }
  export interface MapStar {
    at: MapPointT;
    star: LocalStarT;
    motion?: MapPointT | null;
  }

</script>

<script lang="ts">
  import { Pencilled, penStyle, type Pen } from "../../../chart-grammar/src/index.ts";
  import { compassGrid, dragTurn, fitProjected, hexAt, hexCentres, hexGrid, projectPoint, squareGrid, starDot, subsectorLines, travellerHex, mapScaleBar, starColour, sayNumber, type LocalStar, type MapGrid, type MapPoint, type MapSegment, type MapFade, type MapTurn, type ViewStyle, type SystemRoute } from "../../../ui-contract/src/index.ts";
  import { wireInk, wireSvg, type WireLook } from "./wire.ts";

  let {
    systems,
    routes,
    stars = [],
    style,
    turn,
    stretch = 1,
    grid = "squares",
    hexSize = null,
    names = true,
    showGrid = true,
    wire = "lines",
    unitWords,
    armed = null,
    flatDistances = false,
    chosen = null,
    onpoint,
    onsystem,
    onstar,
    onrest,
    onleave,
    under,
    picture = null,
    compassCentre = null,
    fade = "view",
  }: {
    systems: readonly MapSystem[];
    routes: readonly SystemRoute[];
    stars?: readonly MapStar[];
    style: ViewStyle;
    /** The turn of the 3D styles as the Seen from choice gives it; a drag turns from here. */
    turn: MapTurn;
    stretch?: number;
    grid?: MapGrid;
    /** One hex across in map units (Traveller: a parsec), or null when the map's unit is not a length. */
    hexSize?: number | null;
    names?: boolean;
    showGrid?: boolean;
    wire?: WireLook;
    unitWords: string;
    /** A press on the map does something other than open: place a system, or pick the other end of a link. */
    armed?: { what: "place" | "link"; from?: MapPoint; say: (p: MapPoint) => string } | null;
    flatDistances?: boolean;
    chosen?: string | null;
    onpoint?: (p: MapPoint) => void;
    onsystem?: (system: string) => void;
    onstar?: (s: LocalStar) => void;
    onrest?: (e: PointerEvent, system: string) => void;
    onleave?: (system: string) => void;
    /** Drawn on the map's plane under everything else (a pack's area layer): a plane point to the drawing, and drawing units per map unit. */
    /** The GM's own picture behind the stars (SSE3's map background): pinned on the plane, `width` map units across, centred at cx, cy, turned `rot_deg` clockwise. */
    picture?: { url: string; width: number; aspect: number; cx: number; cy: number; rot_deg: number; opacity: number } | null;
    /** Where the compass overlay's rings are centred (the map's centre system); left out, the middle of the map. */
    compassCentre?: MapPoint | null;
    /** How the overlay fades away from the middle: by view (True and Vector fade, as a HUD; the others even), even, softly or fast. */
    fade?: MapFade;
    under?: import("svelte").Snippet<[(p: readonly number[]) => { x: number; y: number }, number]>;
  } = $props();

  const S = 560;
  const MARGIN = 56;
  const MIN_SPAN = 10;
  // The turn the picture shows: the Seen from choice's, until a drag turns it (Free).
  let dragged = $state<MapTurn | null>(null);
  let lastTurn: MapTurn | null = null;
  $effect.pre(() => {
    if (lastTurn && (lastTurn.yaw_deg !== turn.yaw_deg || lastTurn.tilt_deg !== turn.tilt_deg)) dragged = null;
    lastTurn = turn;
  });
  const flat = $derived(style !== "3d" && style !== "true" && style !== "wireframe");
  const shownTurn = $derived<MapTurn>(flat ? { yaw_deg: 0, tilt_deg: 90 } : (dragged ?? turn));

  // One frame for every turn: the points' bounding ball, so the picture does not jump as it turns.
  const everything = $derived<MapPoint[]>([...systems.map((s) => s.position), ...stars.map((s) => s.at)]);
  const middle = $derived.by<MapPoint>(() => {
    if (!everything.length) return { x: 0, y: 0, z: 0 };
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of everything) [p.x, p.y, p.z].forEach((v, i) => ((lo[i] = Math.min(lo[i]!, v)), (hi[i] = Math.max(hi[i]!, v))));
    return { x: (lo[0]! + hi[0]!) / 2, y: (lo[1]! + hi[1]!) / 2, z: flat ? 0 : (lo[2]! + hi[2]!) / 2 };
  });
  const rel = (p: MapPoint): MapPoint => ({ x: p.x - middle.x, y: p.y - middle.y, z: p.z - middle.z });
  const frame = $derived.by(() => {
    const r = Math.max(MIN_SPAN / 2, ...everything.map((p) => Math.hypot(p.x - middle.x, p.y - middle.y, (flat ? p.z : p.z - middle.z) * (flat ? 1 : stretch))));
    return fitProjected([{ x: -r, y: -r, depth: 0 }, { x: r, y: r, depth: 0 }], S, MARGIN, MIN_SPAN);
  });
  const upp = $derived(frame.unitsPerPx);
  /** A map point on the drawing: x, y in drawing units, and its depth (farther is bigger). */
  function at(p: MapPoint): { x: number; y: number; d: number } {
    if (flat) {
      // The chart: seen from above, a system lifted up the page by its height, on its stalk.
      const q = rel(p);
      return { x: S / 2 + q.x / upp, y: S / 2 - (q.y + q.z * stretch) / upp, d: 0 };
    }
    const q = projectPoint(rel(p), shownTurn, stretch);
    return { x: S / 2 + q.x / upp, y: S / 2 - q.y / upp, d: q.depth };
  }
  const ground = (p: MapPoint): MapPoint => ({ x: p.x, y: p.y, z: 0 });
  /** The map point on the plane under a drawing point (when the plane is not seen edge-on). */
  function planeAt(px: number, py: number): MapPoint | null {
    const sx = (px - S / 2) * upp;
    const sy = -(py - S / 2) * upp;
    if (flat) return { x: sx + middle.x, y: sy + middle.y, z: 0 };
    const tilt = (shownTurn.tilt_deg * Math.PI) / 180;
    if (Math.sin(tilt) < 0.2) return null;
    // On the plane (map z = 0): screen y = y' sin(tilt) + (0 - middle.z) stretch cos(tilt).
    const y1 = (sy + middle.z * stretch * Math.cos(tilt)) / Math.sin(tilt);
    const yaw = (shownTurn.yaw_deg * Math.PI) / 180;
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    return { x: sx * c + y1 * s + middle.x, y: -sx * s + y1 * c + middle.y, z: 0 };
  }

  // Zoom and slide (rule 11), and in 3D a drag turns (Free); shift-drag slides there.
  let zoom = $state(1);
  let pan = $state<[number, number]>([0, 0]);
  const view = $derived(`${S / 2 - S / 2 / zoom - pan[0]} ${S / 2 - S / 2 / zoom - pan[1]} ${S / zoom} ${S / zoom}`);
  let svg = $state<SVGSVGElement | null>(null);
  function toDrawing(e: { clientX: number; clientY: number }): [number, number] {
    const r = svg?.getBoundingClientRect();
    if (!r || !r.width) return [S / 2, S / 2];
    const [vx, vy, vw] = view.split(" ").map(Number) as [number, number, number];
    return [vx + ((e.clientX - r.left) / r.width) * vw, vy + ((e.clientY - r.top) / r.height) * vw];
  }
  function onwheel(e: WheelEvent) {
    e.preventDefault();
    const [mx, my] = toDrawing(e);
    const z = Math.min(40, Math.max(1, zoom * (e.deltaY < 0 ? 1.25 : 0.8)));
    const cx = S / 2 - pan[0];
    const cy = S / 2 - pan[1];
    const nx = mx - ((mx - cx) * zoom) / z;
    const ny = my - ((my - cy) * zoom) / z;
    zoom = z;
    pan = z === 1 ? [0, 0] : [S / 2 - nx, S / 2 - ny];
  }
  let drag: { x: number; y: number; pan: [number, number]; turn: MapTurn; slide: boolean; moved: boolean } | null = null;
  let ghost = $state<[number, number] | null>(null);
  function ondown(e: PointerEvent) {
    if (e.button !== 0) return;
    if (armed?.what === "place") {
      const [mx, my] = toDrawing(e);
      const p = planeAt(mx, my);
      if (p) {
        e.preventDefault();
        onpoint?.(p);
      }
      return;
    }
    drag = { x: e.clientX, y: e.clientY, pan, turn: shownTurn, slide: flat || e.shiftKey, moved: false };
  }
  function onmove(e: PointerEvent) {
    if (armed) ghost = toDrawing(e);
    if (!drag || !svg) return;
    const r = svg.getBoundingClientRect();
    const dxPx = e.clientX - drag.x;
    const dyPx = e.clientY - drag.y;
    if (Math.abs(dxPx) + Math.abs(dyPx) > 3) drag.moved = true;
    if (!drag.moved) return;
    if (drag.slide) {
      const k = S / zoom / (r.width || 1);
      pan = [drag.pan[0] + dxPx * k, drag.pan[1] + dyPx * k];
    } else dragged = dragTurn(drag.turn, dxPx, dyPx);
  }
  function onup() {
    drag = null;
  }
  function press(e: MouseEvent, system: string) {
    if (drag?.moved) return void e.preventDefault();
    if (armed?.what === "link") {
      e.preventDefault();
      onsystem?.(system);
    }
  }

  // The grid on the map's plane, round everything drawn.
  const box = $derived.by<[number, number, number, number]>(() => {
    const r = (S / 2) * upp * 1.1;
    return [middle.x - r, middle.y - r, middle.x + r, middle.y + r];
  });
  const bar = $derived(mapScaleBar(upp / zoom, 110));
  // The overlay's fade (SSE3's falloff): a mask bright in the middle, gone toward the edge.
  const fadeIs = $derived(fade === "view" ? (style === "true" || (style === "wireframe" && wire === "vector") ? "soft" : "even") : fade);
  const fadeId = `lm-fade-${++maps}`;
  const fadeAt = $derived(at({ ...(compassCentre && (grid === "compass" || grid === "compass-scaled") ? compassCentre : middle), z: 0 }));
  // Ring distances in the short form ("5 pc"), so neighbouring rings' labels do not run into each other.
  const ringUnit = $derived(unitWords === "parsecs" ? "pc" : unitWords === "light years" ? "ly" : unitWords);
  // A hex's number grows with the hex, a fifth of its width, so it always sits inside it.
  const hexFont = $derived(Math.min(18 / Math.sqrt(zoom), (hexSize ?? 1) / upp / 5));
  // Arrows in the drawing's own space, with a head: two short strokes back from the tip. Too short to see: left out.
  const arrows = $derived.by(() => {
    const out: { id: string; p: { x: number; y: number }; q: { x: number; y: number }; head: string; ours: boolean }[] = [];
    const add = (id: string, from: MapPoint, d: MapPoint | null | undefined, ours: boolean) => {
      if (!d) return;
      const p = at(from);
      const q = at({ x: from.x + d.x, y: from.y + d.y, z: from.z + d.z });
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      if (len < 2) return;
      const hl = Math.min(7, len * 0.35) * k;
      const ux = (q.x - p.x) / len;
      const uy = (q.y - p.y) / len;
      const h1 = `M${q.x - hl * (ux * 0.87 - uy * 0.5)} ${q.y - hl * (uy * 0.87 + ux * 0.5)} L${q.x} ${q.y} L${q.x - hl * (ux * 0.87 + uy * 0.5)} ${q.y - hl * (uy * 0.87 - ux * 0.5)}`;
      out.push({ id, p, q, head: h1, ours });
    };
    for (const m of stars) add(m.star.address, m.at, m.motion, false);
    for (const s of systems) add(s.system, s.position, s.motion, true);
    return out;
  });
  type Words = { at: MapPoint; text: string; kind: "hex" | "ring" | "bearing" | "edge" };
  const gridLines = $derived.by<{ thin: MapSegment[]; thick: MapSegment[]; words: Words[] }>(() => {
    const none = { thin: [], thick: [], words: [] };
    if (!showGrid || grid === "none") return none;
    if (grid === "squares") {
      // Ruled like a chart: every fifth line heavier; on the Chart the lines are numbered along the top and left.
      const step = mapScaleBar(upp, 110).units;
      const major = (v: number) => Math.abs(v / (5 * step) - Math.round(v / (5 * step))) < 1e-6;
      const all = squareGrid(box, step);
      const words: Words[] = [];
      if (flat) {
        const top = middle.y + (S / 2 - 16) * upp;
        const left = middle.x - (S / 2 - 22) * upp;
        for (const [a, b] of all) {
          if (a.x === b.x) words.push({ at: { x: a.x, y: top, z: 0 }, text: sayNumber(a.x, 3), kind: "edge" });
          else words.push({ at: { x: left, y: a.y, z: 0 }, text: sayNumber(a.y, 3), kind: "edge" });
        }
      }
      return { thin: all.filter(([a, b]) => !major(a.x === b.x ? a.x : a.y)), thick: all.filter(([a, b]) => major(a.x === b.x ? a.x : a.y)), words };
    }
    if (grid === "compass" || grid === "compass-scaled") {
      // SSE3's compass: rings and bearings round the map's centre system, out past everything drawn.
      const c = compassCentre ?? middle;
      const reach = Math.max(MIN_SPAN / 2, ...everything.map((p) => Math.hypot(p.x - c.x, p.y - c.y)));
      const g = compassGrid({ x: c.x, y: c.y, z: 0 }, reach, grid === "compass-scaled");
      return {
        thin: g.spokes,
        thick: g.rings,
        words: [
          ...g.ringLabels.map((l) => ({ at: l.at, text: `${sayNumber(l.value, 3)} ${ringUnit}`, kind: "ring" as const })),
          ...g.bearings.map((b) => ({ at: b.at, text: `${b.deg}°`, kind: "bearing" as const })),
        ],
      };
    }
    const size = grid === "traveller" || grid === "subsector" ? hexSize : mapScaleBar(upp, 60).units;
    if (!size) return none;
    // Hexes too small to see are left out; the subsector borders stay. Traveller numbers each hex once it is big
    // enough to read (CCRR, counted from the map's own hex 0101).
    const px = size / upp;
    const thin = px >= 5 ? hexGrid(box, size) : [];
    const thick = grid === "traveller" || grid === "subsector" ? subsectorLines(box, size) : [];
    const words: Words[] =
      grid === "traveller" && px * zoom >= 30
        ? hexCentres(box, size, 600).map((h) => ({ at: { x: h.x, y: h.y + size * 0.3, z: 0 }, text: travellerHex(h.col, h.row).hex, kind: "hex" as const }))
        : [];
    return { thin, thick, words };
  });

  // Draw far things first.
  const systemsDrawn = $derived(systems.map((s) => ({ s, p: at(s.position), g: at(ground(s.position)) })).sort((a, b) => b.p.d - a.p.d));
  const starsDrawn = $derived(stars.map((m) => ({ m, p: at(m.at), g: at(ground(m.at)) })).sort((a, b) => b.p.d - a.p.d));
  const byId = $derived(new Map(systemsDrawn.map((x) => [x.s.system, x.p])));
  const size = (s: MapSystem) => 5 + Math.min(4, s.stars) * 1.5;
  const k = $derived(1 / Math.sqrt(zoom));
  /** Each name's baseline: names that would sit on one another step down a line, top of the page first. */
  const nameY = $derived.by(() => {
    const out = new Map<string, number>();
    const line = 20 * k;
    const placed: { x0: number; x1: number; y: number }[] = [];
    for (const { s, p } of [...systemsDrawn].sort((a, b) => a.p.y - b.p.y || a.p.x - b.p.x)) {
      const x0 = p.x + (size(s) + 6) * k;
      const x1 = x0 + s.title.length * 10 * k;
      let y = p.y + 4 * k;
      for (let guard = 0; guard < 12 && placed.some((o) => o.x0 < x1 && x0 < o.x1 && Math.abs(o.y - y) < line); guard++) y += line;
      placed.push({ x0, x1, y });
      out.set(s.system, y);
    }
    return out;
  });
  const ink = $derived(wireSvg(wire, (void style, wireInk(svg))));
  const isTrue = $derived(style === "true");
  const isWire = $derived(style === "wireframe");
  const ghostPoint = $derived(ghost && armed?.what === "place" ? planeAt(ghost[0], ghost[1]) : null);
  const hexWords = (p: MapPoint) => {
    if ((grid !== "traveller" && grid !== "subsector") || !hexSize) return "";
    const [c, r] = hexAt(p.x, p.y, hexSize);
    const h = travellerHex(c, r);
    return `hex ${h.hex}, subsector ${h.subsector}`;
  };
</script>

<figure class="map" class:true-look={isTrue} class:wire-look={isWire} class:armed={!!armed}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <svg
    bind:this={svg}
    viewBox={view}
    role="img"
    aria-label="The campaign's systems{stars.length ? ' and the galaxy\'s stars round them' : ''}, {flat ? 'seen from above' : 'turned in 3D'}"
    {onwheel}
    onpointerdown={ondown}
    onpointermove={onmove}
    onpointerup={onup}
    onpointerleave={() => ((ghost = null), onup())}
    ondblclick={() => ((zoom = 1), (pan = [0, 0]), (dragged = null))}
    data-zoom={zoom}
    data-map-style={style}
    data-map-turn="{Math.round(shownTurn.yaw_deg)},{Math.round(shownTurn.tilt_deg)}"
    data-map-grid={showGrid ? grid : "none"}
    data-placing={armed?.what === "place" ? "new" : undefined}
  >
    <rect class="box" x="8" y="8" width={S - 16} height={S - 16} />
    {#if isTrue}<rect class="space" x={-S} y={-S} width={S * 3} height={S * 3} />{:else if isWire && wire === "vector"}<rect x={-S} y={-S} width={S * 3} height={S * 3} fill={ink.ground} data-wire-ground />{/if}
    {#if picture && !isWire}
      {@const o = at({ x: picture.cx, y: picture.cy, z: 0 })}
      {@const ex = at({ x: picture.cx + 1, y: picture.cy, z: 0 })}
      {@const ey = at({ x: picture.cx, y: picture.cy - 1, z: 0 })}
      <!-- The plane's own transform: the picture lies on the map and turns with it in 3D. -->
      <g transform="matrix({ex.x - o.x} {ex.y - o.y} {ey.x - o.x} {ey.y - o.y} {o.x} {o.y})" data-map-picture>
        <image href={picture.url} x={-picture.width / 2} y={-(picture.width * picture.aspect) / 2} width={picture.width} height={picture.width * picture.aspect} transform="rotate({picture.rot_deg})" opacity={picture.opacity} preserveAspectRatio="none" />
      </g>
    {/if}
    {#if gridLines.thin.length || gridLines.thick.length}
      {#if fadeIs !== "even"}
        <defs>
          <radialGradient id="{fadeId}-g" gradientUnits="userSpaceOnUse" cx={fadeAt.x} cy={fadeAt.y} r={S * (fadeIs === "fast" ? 0.38 : 0.62)}>
            <stop offset={fadeIs === "fast" ? 0.15 : 0.35} stop-color="white" />
            <stop offset="1" stop-color="black" />
          </radialGradient>
          <mask id={fadeId} maskUnits="userSpaceOnUse" x={-S} y={-S} width={S * 3} height={S * 3}><rect x={-S} y={-S} width={S * 3} height={S * 3} fill="url(#{fadeId}-g)" /></mask>
        </defs>
      {/if}
      <g class="grid" class:vector-glow={isWire && wire === "vector"} data-grid={grid} data-grid-fade={fadeIs} mask={fadeIs !== "even" ? `url(#${fadeId})` : undefined} style={isWire ? `stroke: ${ink.line.stroke}; color: ${ink.line.stroke}; stroke-opacity: ${ink.line.strokeOpacity * 0.5}` : undefined}>
        {#each gridLines.thin as [a, b], i (i)}{@const p = at(a)}{@const q = at(b)}<line x1={p.x} y1={p.y} x2={q.x} y2={q.y} />{/each}
        {#each gridLines.thick as [a, b], i ("t" + i)}{@const p = at(a)}{@const q = at(b)}<line class="thick" x1={p.x} y1={p.y} x2={q.x} y2={q.y} />{/each}
        {#each gridLines.words as w, i ("w" + i)}{@const p = at(w.at)}<text class="grid-word gw-{w.kind}" x={p.x} y={p.y} text-anchor="middle" style="font-size: {w.kind === 'hex' ? hexFont : (w.kind === 'edge' ? 10 : 12) * k}px" data-grid-word={w.kind}>{w.text}</text>{/each}
      </g>
    {/if}
    {#if under}{@render under((q) => at({ x: q[0] ?? 0, y: q[1] ?? 0, z: 0 }), 1 / upp)}{/if}
    {#each routes as r (r.a + "|" + r.b)}
      {@const p = byId.get(r.a)}
      {@const q = byId.get(r.b)}
      {#if p && q}
        <line class="route" class:one-way={r.one_way} x1={p.x} y1={p.y} x2={q.x} y2={q.y} marker-end={r.one_way ? "url(#lm-arrow)" : undefined} data-route={r.links.join(" ")} style={isWire ? `stroke: ${ink.line.stroke}` : undefined}><title>{r.words.length ? r.words.join(", ") : "A route the record holds"}</title></line>
      {/if}
    {/each}
    <defs>
      <marker id="lm-arrow" viewBox="0 0 8 8" refX="14" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,0 L8,4 L0,8 z" class="arrow" /></marker>
      <radialGradient id="lm-glow"><stop offset="0" stop-color="white" stop-opacity="1" /><stop offset="0.25" stop-color="white" stop-opacity="0.6" /><stop offset="1" stop-color="white" stop-opacity="0" /></radialGradient>
    </defs>
    <!-- Each star's arrow: where its present velocity takes it in the chosen span (a straight heading). -->
    {#if arrows.length}
      <g class="arrows" data-motion-arrows={arrows.length} style={isWire ? `stroke: ${ink.line.stroke}` : undefined}>
        {#each arrows as a (a.id)}
          <path d="M{a.p.x} {a.p.y} L{a.q.x} {a.q.y} {a.head}" class:ours={a.ours} data-arrow={a.id} />
        {/each}
      </g>
    {/if}
    <!-- The galaxy's own stars round the map: dim dots in the diagrams, their own light in True. -->
    {#each starsDrawn as { m, p, g } (m.star.address)}
      {@const r = starDot(m.star.luminosity_lsun, isTrue ? 1 : 0.9) * k}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <g class="field" class:picked={chosen === m.star.address} data-field-star={m.star.address} onclick={() => !drag?.moved && onstar?.(m.star)}>
        {#if !flat && !isTrue && Math.abs(p.y - g.y) > 1}<line class="drop" x1={p.x} y1={p.y} x2={g.x} y2={g.y} style={isWire ? `stroke: ${ink.line.stroke}; stroke-opacity: 0.35` : undefined} />{/if}
        {#if isTrue}
          <circle cx={p.x} cy={p.y} r={r * 3} fill="url(#lm-glow)" style="mix-blend-mode: screen; opacity: 0.9" />
          <circle cx={p.x} cy={p.y} r={r * 0.6} fill={starColour(m.star.teff_k || undefined)} style="mix-blend-mode: screen" />
          <circle cx={p.x} cy={p.y} r={r * 2.2} fill={starColour(m.star.teff_k || undefined)} opacity="0.35" style="mix-blend-mode: screen" />
        {:else if isWire}
          <circle cx={p.x} cy={p.y} r={ink.dot.r * k} fill={ink.dot.fill} style:filter={ink.dot.filter} />
        {:else}
          <circle class="fstar" cx={p.x} cy={p.y} r={r} />
        {/if}
        <title>{sayNumber(m.star.distance_pc, 3)} pc · {m.star.phase || "star"}{m.star.companions ? ` with ${m.star.companions} companion${m.star.companions > 1 ? "s" : ""}` : ""}</title>
      </g>
    {/each}
    {#each systemsDrawn as { s, p, g } (s.system)}
      <a href={s.href} class="sys" data-system={s.system} aria-label="{s.title}" onpointerenter={(e) => onrest?.(e, s.system)} onpointerleave={() => onleave?.(s.system)} onclick={(e) => press(e, s.system)}>
        {#if Math.abs(p.y - g.y) > 1 && !isTrue}<line class="stalk" x1={g.x} y1={g.y} x2={p.x} y2={p.y} style={isWire ? `stroke: ${ink.line.stroke}` : undefined} />{/if}
        {#if isTrue}
          <circle cx={p.x} cy={p.y} r={size(s) * 1.8 * k} fill="url(#lm-glow)" style="mix-blend-mode: screen" />
          <circle class="ours" cx={p.x} cy={p.y} r={(size(s) + 4) * k} />
        {:else if isWire}
          <circle cx={p.x} cy={p.y} r={size(s) * k} style="fill: {ink.face(0.8).fill}; fill-opacity: {ink.face(0.8).fillOpacity}; stroke: {ink.line.stroke}; stroke-width: {ink.line.strokeWidth}" />
          {#if s.stars > 1}<circle cx={p.x} cy={p.y} r={(size(s) + 4) * k} fill="none" style="stroke: {ink.line.stroke}" />{/if}
        {:else}
          <Pencilled pen={s.pen} cx={p.x} cy={p.y} r={(size(s) + (s.stars > 1 ? 4 : 0)) * k}>
            <circle class="star" class:life={s.life} class:chosen={chosen === s.system} cx={p.x} cy={p.y} r={size(s) * k} />
            {#if s.stars > 1}<circle class="ring" cx={p.x} cy={p.y} r={(size(s) + 4) * k} />{/if}
          </Pencilled>
        {/if}
        {#if names}<text class="name" class:on-black={isTrue} x={p.x + (size(s) + 6) * k} y={nameY.get(s.system) ?? p.y + 4 * k} style="font-size: {18 * k}px; {penStyle(s.pen, 'name')}">{s.title}</text>{/if}
      </a>
    {/each}
    {#if armed && ghost}
      <g class="ghost" data-place-ghost aria-hidden="true">
        {#if armed.from}{@const f = at(armed.from)}<line class="reach" x1={f.x} y1={f.y} x2={ghost[0]} y2={ghost[1]} />{/if}
        <circle cx={ghost[0]} cy={ghost[1]} r={7 * k} />
        {#if ghostPoint}<text x={ghost[0] + 12 * k} y={ghost[1] - 8 * k} style="font-size: {14 * k}px" data-place-readout>{armed.say(ghostPoint)}{hexWords(ghostPoint) ? ` · ${hexWords(ghostPoint)}` : ""}</text>{/if}
      </g>
    {/if}
    {#if !systems.length && !stars.length && !armed}<text class="empty" x={S / 2} y={S / 2} text-anchor="middle">No system has a place yet. Place a system, or place one from the list.</text>{/if}
  </svg>
  <figcaption class="hint">
    {#if everything.length > 1}<span class="bar" style="width: {(bar.px / S) * 100}%" data-scale-bar></span>{bar.units} {unitWords}{" · "}{/if}
    {#if flat}seen from above, x across, y up; a stalk drops to the plane from a system above or below it.{:else}turned in 3D{stretch !== 1 ? `, heights stretched ${stretch} times (distances are not)` : ""}; drag to turn, shift-drag to slide.{/if}
    {#if stars.length}The galaxy's own stars are laid round the map with x toward the galaxy's centre.{/if}
    {#if grid === "traveller" && showGrid}Traveller hexes are a parsec across, 0101 at the map's origin.{/if}
    {#if flatDistances}Distances leave height out.{/if}
    Wheel to zoom, double-click to put it back.
  </figcaption>
</figure>

<style>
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
  .armed svg {
    cursor: crosshair;
  }
  .box {
    fill: none;
    stroke: var(--sse-rule);
    vector-effect: non-scaling-stroke;
  }
  .space {
    fill: var(--sse-ink);
  }
  .grid line {
    stroke: var(--sse-rule);
    stroke-width: 0.5;
    vector-effect: non-scaling-stroke;
  }
  .grid line.thick {
    stroke-width: 1.4;
  }
  .grid-word.gw-edge {
    font-family: var(--sse-font-mono);
  }
  /* True draws the overlay as a HUD over the sky: thin, light and lifted, numbers in the instrument face. */
  .true-look .grid {
    mix-blend-mode: screen;
  }
  .true-look .grid-word {
    font-family: var(--sse-font-mono);
    letter-spacing: 0.04em;
  }
  /* Vector's lines glow like a beam on a screen. */
  .grid.vector-glow {
    filter: drop-shadow(0 0 1.5px currentColor);
  }
  .grid-word {
    fill: var(--sse-ink-muted);
    stroke: none;
    font-family: var(--sse-font-body);
  }
  .grid-word.gw-hex {
    opacity: 0.75;
  }
  .true-look .grid-word {
    fill: color-mix(in srgb, var(--sse-ground) 55%, var(--sse-ink));
  }
  .wire-look .grid-word {
    fill: currentColor;
  }
  .true-look .grid line {
    stroke: var(--sse-ground);
    stroke-opacity: 0.28;
  }
  .true-look .grid line.thick {
    stroke-opacity: 0.55;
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
  .fstar {
    fill: var(--sse-ink-muted);
    opacity: 0.75;
  }
  .field {
    cursor: pointer;
  }
  .field.picked .fstar {
    fill: var(--sse-accent);
    opacity: 1;
  }
  .arrows path {
    fill: none;
    stroke: var(--sse-ink-muted);
    stroke-width: 1;
    opacity: 0.7;
    vector-effect: non-scaling-stroke;
  }
  .arrows path.ours {
    stroke: var(--sse-accent);
    opacity: 1;
  }
  .true-look .arrows path {
    stroke: var(--sse-ground);
    opacity: 0.45;
  }
  .drop {
    stroke: var(--sse-ink-muted);
    stroke-width: 0.5;
    opacity: 0.45;
    vector-effect: non-scaling-stroke;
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
  .star.chosen {
    stroke: var(--sse-accent);
    stroke-width: 3;
  }
  .ring {
    fill: none;
    stroke: var(--sse-ink);
    vector-effect: non-scaling-stroke;
  }
  .ours {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-accent) 50%, var(--sse-ground));
    stroke-width: 1;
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
  .name.on-black {
    fill: var(--sse-ground);
    stroke: var(--sse-ink);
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
  @media (max-width: 600px) {
    .map {
      flex-basis: 100%;
      max-width: none;
    }
  }
</style>
