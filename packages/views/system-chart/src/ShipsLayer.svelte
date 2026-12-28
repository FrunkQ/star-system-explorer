<!--
  Ships and their tracks on the system chart (TV5, ship flight design 9.1 and 9.2, Chart 2D): every ship the kernel
  places in the system at the date shown (`ships_at`), as a small arrowhead pointing the way it is going, and its
  track (`flight_track`): the flown part in ink behind it, the plan ahead in pencil, small ticks at even steps of time
  so speed reads from their spacing, and a mark at each burn, turnover, flyby and stop, named on hover. A stretch the
  log has words for but no path is a dotted join, said as "not recorded". A pack's historic craft round a world are
  one quiet count beside it. The chart's scale is log-radial, so a straight torch flight draws as a curve: the
  placing is the kernel's, the bending the chart's. Nothing here works out where a ship is.
-->
<script lang="ts">
  import { splitAtNow, type ShipNow, type ShipsAt, type Track, type ShipV3 as V3 } from "../../../ui-contract/src/index.ts";
  import { shipNames } from "./ship-names.ts";

  let {
    now,
    tracks,
    at_s,
    project,
    selection,
    onselect,
    showTracks = true,
    names = true,
  }: {
    now: ShipsAt;
    tracks: ReadonlyMap<string, Track>;
    at_s: number;
    /** Where a point in the star's frame (metres) lies on the chart, or null off it. */
    project: (r: V3) => [number, number] | null;
    selection: string | null;
    onselect: (construct: string) => void;
    showTracks?: boolean;
    names?: boolean;
  } = $props();

  const drawn = $derived(
    showTracks
      ? now.ships.flatMap((s) => {
          const t = tracks.get(s.construct);
          if (!t) return [];
          const runs = splitAtNow(t, at_s).map((r) => ({ ...r, d: path(r.points) })).filter((r) => r.d);
          const marks = t.marks.flatMap((m) => {
            const p = m.r_m ? project(m.r_m) : null;
            return p ? [{ ...m, x: p[0], y: p[1] }] : [];
          });
          const ticks = t.ticks.flatMap((k) => {
            const p = project(k.r_m);
            return p ? [{ t_s: k.t_s, x: p[0], y: p[1], ahead: k.t_s > at_s }] : [];
          });
          return [{ construct: s.construct, sel: s.construct === selection, own: s.source === "record", ended: !!s.ended, runs, marks, ticks }];
        })
      : [],
  );

  function path(pts: readonly V3[]): string {
    let d = "";
    for (const r of pts) {
      const p = project(r);
      if (!p) continue;
      d += `${d ? "L" : "M"}${Math.round(p[0] * 10) / 10} ${Math.round(p[1] * 10) / 10}`;
    }
    return d.includes("L") ? d : "";
  }

  // The way a ship is going, on the chart: where it is and where it will be a little later, both projected.
  function heading(s: ShipNow): number {
    const p = project(s.r_m);
    if (!p || !s.v_m_s) return 0;
    const r = Math.hypot(...s.r_m);
    const v = Math.hypot(...s.v_m_s);
    if (!(v > 0)) return 0;
    const dt = (0.01 * r) / v;
    const q = project([s.r_m[0] + s.v_m_s[0] * dt, s.r_m[1] + s.v_m_s[1] * dt, s.r_m[2] + s.v_m_s[2] * dt]);
    return q ? (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI : 0;
  }

  const placed = $derived(
    now.ships.flatMap((s) => {
      const p = project(s.r_m);
      return p ? [{ s, x: p[0], y: p[1], deg: heading(s), sel: s.construct === selection, own: s.source === "record" }] : [];
    }),
  );
  const named = $derived(names ? shipNames(placed.filter((p) => p.own || p.sel).map((p) => ({ id: p.s.construct, name: p.s.name || p.s.construct, x: p.x, y: p.y, sel: p.sel }))) : []);
  const gathered = $derived(
    now.gathered.flatMap((g) => {
      const p = g.r_m ? project(g.r_m) : null;
      return p ? [{ ...g, x: p[0], y: p[1] }] : [];
    }),
  );
  const markWords: Record<string, string> = { burn: "Burn", capture: "Capture", flyby: "Flyby", turnover: "Turnover", stop: "Stop", launch: "Launch", landing: "Landing", entry: "Entry", split: "Split", join: "Joined" };
</script>

<g class="ships" data-ships={placed.length} data-gathered={gathered.reduce((n, g) => n + g.count, 0)} data-tracks={drawn.length}>
  {#each drawn as t (t.construct)}
    <g class="track" class:sel={t.sel} class:own={t.own} class:ended={t.ended} data-track={t.construct} aria-hidden="true">
      {#each t.runs as r, i (i)}
        <path d={r.d} class={r.recorded ? r.pen : "unrecorded"} data-pen={r.recorded ? r.pen : "not-recorded"}><title>{r.words}</title></path>
      {/each}
      {#each t.ticks as k (k.t_s)}<circle class="tick" class:ahead={k.ahead} cx={k.x} cy={k.y} r="1.3" />{/each}
      {#each t.marks as m, i (i)}
        <g class="tmark {m.kind}" data-mark={m.kind}>
          <rect x={m.x - 3} y={m.y - 3} width="6" height="6" transform="rotate(45 {m.x} {m.y})" />
          <title>{markWords[m.kind] ?? m.kind}: {m.words}{m.mark !== "recorded" ? ` (${m.mark})` : ""}</title>
        </g>
      {/each}
    </g>
  {/each}
  {#each gathered as g (g.with)}
    <text class="gathered" x={g.x + 9} y={g.y - 9} data-gathered-at={g.with}>{g.count}<title>{g.count} craft {g.stood_in ? "round its moons" : "here"}: {g.names.join(", ")}{g.count > g.names.length ? ", …" : ""}</title></text>
  {/each}
  {#each placed as p (p.s.construct)}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <g
      class="ship"
      class:sel={p.sel}
      class:own={p.own}
      class:ended={p.s.ended}
      data-ship={p.s.construct}
      data-ended={p.s.ended ? "" : undefined}
      data-kind={p.s.kind}
      role="button"
      tabindex="0"
      aria-label="{p.s.name || p.s.construct}, {p.s.words}"
      aria-pressed={p.sel}
      onpointerdown={(e) => e.button === 0 && onselect(p.s.construct)}
      oncontextmenu={() => onselect(p.s.construct)}
      onkeydown={(e) => (e.key === "Enter" || e.key === " ") && onselect(p.s.construct)}
    >
      <circle class="hit" cx={p.x} cy={p.y} r="9" />
      <path d="M{p.x + 6} {p.y}L{p.x - 4} {p.y - 4}L{p.x - 2} {p.y}L{p.x - 4} {p.y + 4}Z" transform="rotate({p.deg} {p.x} {p.y})" />
      {#if p.sel}<circle class="ring" cx={p.x} cy={p.y} r="10" />{/if}
      <title>{p.s.name || p.s.construct}: {p.s.words}{p.s.ended ? " (its mission is over: drifting)" : ""}</title>
    </g>
  {/each}
  {#each named as n (n.id)}<text class="sname" data-ship-name={n.id} x={n.x} y={n.y} aria-hidden="true">{n.text}</text>{/each}
</g>

<style>
  .track path {
    fill: none;
    stroke: var(--sse-ink, currentColor);
    stroke-width: 1.2;
    opacity: 0.55;
  }
  .track.own path,
  .track.sel path {
    opacity: 0.9;
  }
  .track.sel path {
    stroke: var(--sse-accent, currentColor);
    stroke-width: 1.8;
  }
  .track path.pencil {
    stroke-dasharray: 5 4;
    opacity: 0.45;
  }
  .track path.unrecorded {
    stroke-dasharray: 1 4;
    stroke-linecap: round;
    opacity: 0.5;
  }
  /* Past its end of mission (Alex, 15 Dec 2026): greyed a little, so it reads as dead and drifting. */
  .ship.ended,
  .track.ended {
    filter: grayscale(1);
    opacity: 0.5;
  }
  /* Chosen, it is still read clearly: grey, not faint. */
  .ship.ended.sel,
  .track.ended.sel {
    opacity: 0.9;
  }
  .tick {
    fill: var(--sse-ink, currentColor);
    opacity: 0.55;
  }
  .tick.ahead {
    opacity: 0.3;
  }
  .tmark rect {
    fill: var(--sse-ground);
    stroke: var(--sse-ink, currentColor);
    stroke-width: 1;
  }
  .ship path {
    fill: var(--sse-ink, currentColor);
    opacity: 0.75;
  }
  .ship.own path {
    fill: var(--sse-accent, currentColor);
    opacity: 1;
  }
  .ship.sel path {
    fill: var(--sse-accent, currentColor);
    opacity: 1;
  }
  .ship .hit {
    fill: transparent;
    cursor: pointer;
  }
  .ship .ring {
    fill: none;
    stroke: var(--sse-accent, currentColor);
    stroke-width: 1.5;
  }
  .ship:focus-visible {
    outline: none;
  }
  .ship:focus-visible .hit {
    stroke: var(--sse-accent, currentColor);
  }
  .sname {
    font-size: 11px;
    font-family: var(--sse-font-body);
    fill: var(--sse-ink, currentColor);
    pointer-events: none;
  }
  .gathered {
    font-size: 10px;
    fill: var(--sse-ink, currentColor);
    opacity: 0.6;
  }
</style>
