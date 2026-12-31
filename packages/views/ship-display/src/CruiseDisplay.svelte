<!--
  The ship's display between worlds (RG2): the way still to go across the plane the planets move in, as diamonds that
  close on where the target will be, with its burns along a line at the foot. In orbit it shows the world it is round.
-->
<script lang="ts">
  import { reducedMotion } from "../../../chart-grammar/src/index.ts";
  import type { FlightFiguresRead, Track, TubeInks } from "../../../ui-contract/src/index.ts";
  import ShipFrame from "./ShipFrame.svelte";
  import { cruiseFrame, cruiseGates, cruiseLens, orbitFrame, wayOf } from "./cruise.ts";
  import { eyeOf, type Pt, type Tube, type V3 } from "./tube.ts";

  let { read, track, craft, worlds = [], star = "", w, h, glass = 0, seconds, still = reducedMotion(), called, figures = true, path = true, inks, vector }: {
    read: FlightFiguresRead;
    track?: Track;
    craft: string;
    /** The worlds of this system: where each is now, and the ring it moves on, metres from the star. */
    worlds?: { id: string; name: string; at: V3; ring: V3[] }[];
    star?: string;
    w: number;
    h: number;
    glass?: number;
    seconds: number;
    still?: boolean;
    called?: boolean;
    figures?: boolean;
    path?: boolean;
    inks?: TubeInks;
    /** Drawn by the beam, with no raster. */
    vector?: boolean;
  } = $props();

  const flying = $derived(!!read.voyage && read.figures.length > 0);
  const leaves = $derived(track && track.from_s > read.at_s ? track.from_s - read.at_s : null);
  const frame = $derived(flying ? cruiseFrame(read, craft) : orbitFrame(read, craft, leaves));
  const way = $derived(flying ? wayOf(track, read.at_s) : null);
  const look = $derived(way ? cruiseLens(way, w / h, 1e7) : null);
  const eye = $derived(look ? eyeOf(look, w, h) : null);
  const gates = $derived(way && path ? cruiseGates(way, read.at_s) : []);
  const target = $derived(read.target);
  const flown = $derived(way ? [...way.points.filter((p) => p.t_s < read.at_s).map((p) => p.r_m), way.ship] : []);
  const ahead = $derived(way ? [way.ship, ...way.points.filter((p) => p.t_s > read.at_s).map((p) => p.r_m)] : []);
  const inside = (p: Pt | null, k: Tube) => !!p && p[0] > k.edge.x && p[0] < w - k.edge.x && p[1] > k.edge.y && p[1] < h - k.edge.y;
  /** A word clear of the tapes and the lines at the top and foot. */
  const clear = (p: Pt | null, k: Tube): p is Pt => !!p && inside(p, k) && (k.narrow || (p[0] > 0.24 * w && p[0] < 0.76 * w)) && p[1] > 0.17 * h && p[1] < 0.8 * h;
</script>

{#snippet scene(k: Tube)}
  {#if eye && way}
    {@const sun = eye.point([0, 0, 0])}
    {#each worlds as b (b.id)}
      {@const mine = b.id === target?.id}
      {@const p = eye.point(b.at)}
      <path class={mine ? "thin" : "faint"} data-ring={b.id} d={k.pieces([...b.ring, b.ring[0]!].map(eye.point))} />
      {#if p && inside(p, k)}
        <path class="solid" d={k.ring(p[0], p[1], 0.8 * k.u, 12)} />
        {@const e = eye.point(way.end)}
        {#if clear(p, k) && !(mine && e && Math.hypot(e[0] - p[0], e[1] - p[1]) < 12 * k.u)}<text class="small" text-anchor="start" transform={k.stand(p[0] + 1.6 * k.u, p[1] + 0.3 * k.fs)}>{b.name.toUpperCase()}{mine ? " NOW" : ""}</text>{/if}
      {/if}
    {/each}
    {#if sun && inside(sun, k)}
      <path d={k.ring(sun[0], sun[1], 1.7 * k.u) + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const [c, s] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]; return k.draw([[sun[0] + 2.4 * k.u * c, sun[1] + 2.4 * k.u * s], [sun[0] + 3.3 * k.u * c, sun[1] + 3.3 * k.u * s]]); }).join("")} />
      {#if clear(sun, k)}<text class="small" text-anchor="middle" transform={k.stand(sun[0], sun[1] + 3.4 * k.u + k.fs)}>{star.toUpperCase()}</text>{/if}
    {/if}
    <path class="thin" stroke-dasharray="{0.5 * k.u} {0.9 * k.u}" d={k.pieces(flown.map(eye.point))} />
    <path class="thin" d={k.pieces(ahead.map(eye.point))} />
    {#each gates as g, i (g.t_s)}<path class={i === 0 ? "thick" : ""} d={k.draw(g.corners.map(eye.point), true)} data-diamond /><path class="point" d={k.points(g.corners.map(eye.point))} />{/each}
    {@const end = eye.point(way.end)}
    {#if end && !way.whole}
      <text text-anchor="middle" transform={k.stand(end[0], end[1] - 2.4 * k.u)}>CHART ENDS HERE</text>
    {:else if end}
      <g class="target">
        <path class="thick" d={k.brackets(end[0], end[1], 3.6 * k.u)} />
        <path d={k.draw([[end[0] - 0.9 * k.u, end[1]], [end[0] + 0.9 * k.u, end[1]]]) + k.draw([[end[0], end[1] - 0.9 * k.u], [end[0], end[1] + 0.9 * k.u]])} />
        <text text-anchor="middle" transform={k.stand(end[0], end[1] - 4.6 * k.u)}>{target ? `${target.name.toUpperCase()} ON ARRIVAL` : "ARRIVAL"}</text>
      </g>
    {/if}
    {@const ship = eye.point(way.ship)}
    {#if ship}
      <path class="solid" d={k.diamond(ship[0], ship[1], 1.5 * k.u)} />
      <path d={k.ring(ship[0], ship[1], 2.6 * k.u)} />
    {/if}
  {:else if flying && path && track}
    <text text-anchor="middle" transform={k.stand(w / 2, 0.46 * h)}>COURSE NOT ON THE CHARTS</text>
  {:else if read.round}
    <!-- The world as it fills the view from this height. -->
    {@const r = read.round}
    {@const half = Math.asin(r.radius_m / (r.radius_m + r.height_m))}
    {@const big = Math.min(3 * h, 0.62 * h * (Math.tan(Math.min(1.45, half)) / Math.tan(0.6)))}
    {@const top = Math.max(0.56 * h, 0.62 * h - 0.0 * big)}
    <path d={k.pieces(Array.from({ length: 121 }, (_, i): Pt => [w / 2 + big * Math.cos((i * Math.PI) / 60), top + big + big * Math.sin((i * Math.PI) / 60)]))} />
    {#each [0.75, 0.5, 0.25] as s (s)}<path class="faint" d={k.pieces(Array.from({ length: 121 }, (_, i): Pt => [w / 2 + big * s * Math.cos((i * Math.PI) / 60), top + big + big * Math.sin((i * Math.PI) / 60)]))} />{/each}
    <text text-anchor="middle" transform={k.stand(w / 2, top + 2.2 * k.fs)}>{r.name.toUpperCase()}</text>
  {/if}
{/snippet}

{#snippet side(k: Tube, b: { x: number; y: number; w: number; h: number })}
  {#if read.voyage && read.voyage.to_s}
    {@const [from, to] = [read.voyage.from_s, read.voyage.to_s]}
    {@const at = (t: number) => b.x + (b.w * Math.min(1, Math.max(0, (t - from) / (to - from))))}
    {@const y = b.y + 0.55 * b.h}
    <path class="thin" d={k.draw([[b.x, y], [b.x + b.w, y]])} />
    <path class="thick" d={k.draw([[b.x, y], [at(read.at_s), y]])} />
    {#each read.burns ?? [] as n, i (i)}
      {@const [x0, x1] = [at(read.at_s + n.in_s), at(read.at_s + n.in_s + (n.length_s ?? 0))]}
      <path class={n.share >= 1 ? "solid" : "box"} d={k.box(Math.min(x0, b.x + b.w - 0.9 * k.u), y - 1.5 * k.u, Math.max(0.9 * k.u, x1 - x0), 3 * k.u)} />
    {/each}
    <g class="target"><path class="thick" d={k.box(b.x + b.w - 1.1 * k.u, y - 2.4 * k.u, 2.2 * k.u, 4.8 * k.u)} /></g>
    <path class="solid" d={k.diamond(at(read.at_s), y - 3.6 * k.u, 1.4 * k.u)} />
    <text class="small dim" text-anchor="end" transform={k.stand(b.x + b.w, b.y + b.h)}>{read.at_s < from ? "NOT LEFT YET" : `${Math.round((100 * (read.at_s - from)) / (to - from))}% OF TIME GONE`}</text>
  {/if}
{/snippet}

<ShipFrame {frame} {w} {h} {glass} {seconds} {still} {called} {figures} {inks} {vector} {scene} {side} />
