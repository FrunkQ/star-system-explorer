<!--
  A base's floor plan, put together by hand (BM1; Alex 25 Dec 2026: "allow manual assemplby of basic barts like this"):
  the standard blocks on their grid, seen from above. Pick a block and press where it goes, drag one to move it, turn it,
  paint it, take it away, and draw the paths, tracks and roads between. What the base maker lays out opens here too, so
  a generated base and a hand-made one are the same thing (renderer base-plan.ts). A block goes only where there is room
  for it: the nearest free place is shown before the press.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { cellsOf, coveredBy, fits, joinsOf, quarter, roomChanged, roomsOnDug, snapped, withoutRoom, WAY_HALF_M, withRoom, type BasePlan, type BuiltWay, type PlanRoom } from "../../../renderer/src/index.ts";
  import { drawn, sayNumber, type PartsPalette } from "../../../ui-contract/src/index.ts";

  import type { StandsApart } from "./put-base.ts";

  let {
    plan,
    palette,
    style,
    beyond = [],
    onchange,
    onmove,
    more,
    tall = false,
  }: {
    plan: BasePlan;
    palette: PartsPalette;
    /** The style and paints new blocks are given. */
    style?: { id: string; paints?: readonly string[] } | null;
    /** What stands apart from the rooms: pads, a field of panels, a mine. Metres from the first room. */
    beyond?: StandsApart[];
    onchange: (p: BasePlan) => void;
    onmove?: (id: string, east_m: number, north_m: number) => void;
    /** More to choose from, under the blocks. */
    more?: Snippet;
    /** The plan fills the height it is given. */
    tall?: boolean;
  } = $props();

  const parts = $derived(new Map(palette.parts.map((p) => [p.id, p])));
  const blocks = $derived(palette.parts.filter((p) => p.shape.look === "room" && !/^(launch-|works-(hoop|lift)$|room-loft$)/.test(p.id))); // bare structure is nobody's room
  const xy = (v: number) => drawn(v, 3);
  const short = (name: string) => name.replace(/,.*$/, "").replace(/ module$/, "").replace(/^./, (c) => c.toUpperCase());

  type Tool = { kind: "move" } | { kind: "put"; part: string } | { kind: "way"; way: BuiltWay["kind"]; points: [number, number][] };
  let tool = $state<Tool>({ kind: "move" });
  let turn = $state(0);
  let chosen = $state<string | null>(null);
  let at = $state<{ e: number; n: number } | null>(null);
  let drag = $state<{ key: string; de: number; dn: number; beyond?: boolean } | null>(null);
  const room = $derived(plan.rooms.find((r) => r.key === chosen) ?? null);
  const joins = $derived(joinsOf(plan, palette));

  // The frame: everything, with room to add round it; held still while a hand is on the plan.
  const root = $derived(plan.rooms[0] ?? { e: 0, n: 0 });
  const metres = (e: number, n: number): [number, number] => [(e - root.e) * plan.cell_m, (n - root.n) * plan.cell_m];
  const cells = (x: number, y: number): [number, number] => [x / plan.cell_m + root.e, y / plan.cell_m + root.n];
  let whole = $state(false);
  const fitted = $derived.by(() => {
    let [a, b, c, d] = [root.e - 8, root.n - 7, root.e + 8, root.n + 7];
    const grow = (e: number, n: number, m = 3) => ([a, b, c, d] = [Math.min(a, e - m), Math.min(b, n - m), Math.max(c, e + m), Math.max(d, n + m)]);
    for (const r of plan.rooms) {
      const p = parts.get(r.part);
      if (!p) continue;
      const [w, h] = cellsOf(p, r.turn);
      grow(r.e - w / 2, r.n - h / 2);
      grow(r.e + w / 2, r.n + h / 2);
    }
    if (whole) for (const q of beyond) for (const s of [-1, 1]) grow(...cells(q.east_m + s * q.r_m, q.north_m + s * q.r_m));
    return { x: a, y: -d, w: c - a, h: d - b };
  });
  let held = $state.raw<typeof fitted | null>(null);
  const box = $derived(held ?? fitted);

  let svg: SVGSVGElement | undefined = $state();
  function where(ev: PointerEvent): { e: number; n: number } {
    const m = svg!.getScreenCTM()!.inverse();
    const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m);
    return { e: q.x, n: -q.y };
  }
  /** The place nearest the pointer where a block fits, within a few cells; else right there, which does not. */
  function placeFor(r: Omit<PlanRoom, "key"> & { key?: string }, e: number, n: number): { e: number; n: number; ok: boolean } {
    const p = parts.get(r.part)!;
    const [e0, n0] = snapped(p, r.turn, e, n);
    let best: { e: number; n: number; d: number } | null = null;
    for (let i = -3; i <= 3; i++)
      for (let k = -3; k <= 3; k++) {
        const d = Math.hypot(e0 + i - e, n0 + k - n);
        if ((!best || d < best.d) && fits(plan, { key: "", ...r, e: e0 + i, n: n0 + k }, palette)) best = { e: e0 + i, n: n0 + k, d };
      }
    return best ? { e: best.e, n: best.n, ok: true } : { e: e0, n: n0, ok: false };
  }
  const paintOf = (part: string): string | undefined => {
    const same = plan.rooms.find((r) => r.part === part)?.paint;
    return same ?? style?.paints?.[0] ?? plan.rooms[0]?.paint;
  };
  const ghost = $derived.by(() => {
    if (tool.kind !== "put" || !at || !parts.has(tool.part)) return null;
    const r = { part: tool.part, turn, e: at.e, n: at.n };
    return { ...r, ...placeFor(r, at.e, at.n) };
  });

  // A block may stand on dug or heaped ground, but whoever puts it there is told.
  const dug = $derived(beyond.flatMap((b) => (b.dug ? [{ ...b, name: b.dug }] : [])));
  const onDug = $derived(roomsOnDug(plan, palette, dug));
  const wouldBe = $derived(ghost?.ok && plan.rooms[0] ? roomsOnDug({ cell_m: plan.cell_m, rooms: [...plan.rooms.slice(0, 1), { key: "", ...ghost }] }, palette, dug)[0] : undefined);

  function press(ev: PointerEvent) {
    const q = where(ev);
    at = q;
    if (tool.kind === "put") {
      const g = ghost;
      if (!g?.ok) return;
      const paint = paintOf(g.part);
      const cover = plan.rooms.find((r) => r.cover_m)?.cover_m;
      const s = style?.id ?? plan.rooms[0]?.style;
      const got = withRoom(plan, { part: g.part, e: g.e, n: g.n, turn: g.turn, ...(paint ? { paint } : {}), ...(s ? { style: s } : {}), ...(cover ? { cover_m: cover } : {}) });
      chosen = got.key;
      onchange(got.plan);
      if (!ev.shiftKey) tool = { kind: "move" };
      return;
    }
    if (tool.kind === "way") {
      const p = metres(q.e, q.n).map((x) => Math.round(x * 10) / 10) as [number, number];
      const last = tool.points.at(-1);
      // A second press on the same spot ends it.
      if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < plan.cell_m / 2) return endWay();
      tool = { ...tool, points: [...tool.points, p] };
      return;
    }
    if (ev.target === svg) chosen = null;
  }
  function endWay() {
    if (tool.kind !== "way") return;
    if (tool.points.length > 1) onchange({ ...plan, ways: [...plan.ways, { kind: tool.way, points: tool.points }] });
    tool = { kind: "way", way: tool.way, points: [] };
  }
  function grab(ev: PointerEvent, r: PlanRoom) {
    if (tool.kind !== "move") return;
    ev.stopPropagation();
    chosen = r.key;
    const q = where(ev);
    drag = { key: r.key, de: r.e - q.e, dn: r.n - q.n };
    held = fitted;
    svg!.setPointerCapture(ev.pointerId);
  }
  function grabBeyond(ev: PointerEvent, b: (typeof beyond)[number]) {
    if (tool.kind !== "move" || !onmove) return;
    ev.stopPropagation();
    const q = where(ev);
    const [e, n] = cells(b.east_m, b.north_m);
    drag = { key: b.id, de: e - q.e, dn: n - q.n, beyond: true };
    held = fitted;
    svg!.setPointerCapture(ev.pointerId);
  }
  function go(ev: PointerEvent) {
    const q = where(ev);
    at = q;
    if (!drag) return;
    if (drag.beyond) {
      const [x, y] = metres(q.e + drag.de, q.n + drag.dn);
      return onmove!(drag.key, Math.round(x), Math.round(y));
    }
    const r = plan.rooms.find((x) => x.key === drag!.key);
    if (!r) return;
    const to = placeFor(r, q.e + drag.de, q.n + drag.dn);
    if (to.ok && (to.e !== r.e || to.n !== r.n)) onchange(roomChanged(plan, r.key, { e: to.e, n: to.n }));
  }
  function drop() {
    drag = null;
    held = null;
  }
  function turnBy() {
    if (!room) return void (turn = (turn + 90) % 360);
    const to = { ...room, turn: (room.turn + 90) % 360 };
    const p = placeFor(to, room.e, room.n);
    if (p.ok) onchange(roomChanged(plan, room.key, { turn: to.turn, e: p.e, n: p.n }));
  }
  function remove() {
    if (!room || plan.rooms.length < 2) return;
    onchange(withoutRoom(plan, room.key));
    chosen = null;
  }
  function nudge(de: number, dn: number) {
    if (!room) return;
    const to = { ...room, e: room.e + de, n: room.n + dn };
    if (fits(plan, to, palette)) onchange(roomChanged(plan, room.key, { e: to.e, n: to.n }));
  }
  function key(ev: KeyboardEvent) {
    const by: Record<string, () => void> = {
      r: turnBy,
      Delete: remove,
      Backspace: remove,
      ArrowLeft: () => nudge(-1, 0),
      ArrowRight: () => nudge(1, 0),
      ArrowUp: () => nudge(0, 1),
      ArrowDown: () => nudge(0, -1),
      Enter: endWay,
    };
    const f = by[ev.key];
    if (f) (ev.preventDefault(), ev.stopPropagation(), f());
    else if (ev.key === "Escape" && (tool.kind !== "move" || chosen)) (ev.preventDefault(), ev.stopPropagation(), (tool = { kind: "move" }), (chosen = null));
  }
  const WAYS: { id: BuiltWay["kind"]; name: string }[] = [{ id: "path", name: "Path" }, { id: "track", name: "Track" }, { id: "road", name: "Road" }];
  const line = (points: readonly (readonly [number, number])[]) => points.map(([x, y]) => cells(x, y)).map(([e, n]) => `${xy(e)},${xy(-n)}`).join(" ");
  /** Where a door is: the wall the block faces, for blocks that have one. */
  function doorOf(r: PlanRoom): [number, number, number, number] | null {
    const p = parts.get(r.part);
    const o = r.opening ?? p?.shape.opening;
    if (!p || (o !== "door" && o !== "gate")) return null;
    const [w, h] = cellsOf(p, r.turn);
    const s = quarter(r.turn);
    const half = o === "gate" ? 0.42 * (s % 2 ? h : w) : 0.28;
    return s === 0 ? [r.e - half, r.n - h / 2, r.e + half, r.n - h / 2] : s === 2 ? [r.e - half, r.n + h / 2, r.e + half, r.n + h / 2] : s === 1 ? [r.e - w / 2, r.n - half, r.e - w / 2, r.n + half] : [r.e + w / 2, r.n - half, r.e + w / 2, r.n + half];
  }
  const alone = $derived(new Set(plan.rooms.length > 1 ? plan.rooms.filter((r) => !joins.get(r.key)?.size && doorOf(r) === null).map((r) => r.key) : []));
</script>

<div class="floor" class:tall data-floor-plan>
  <div class="blocks" role="group" aria-label="Blocks">
    {#each blocks as b (b.id)}
      {@const [w, h] = cellsOf(b, 0)}
      <button type="button" aria-pressed={tool.kind === "put" && tool.part === b.id} onclick={() => ((tool = tool.kind === "put" && tool.part === b.id ? { kind: "move" } : { kind: "put", part: b.id }), (chosen = null))} data-block={b.id}>
        <svg viewBox="-2.2 -2.2 4.4 4.4" width="22" height="22" aria-hidden="true"><rect x={-w / 2} y={-h / 2} width={w} height={h} rx={b.shape.round_ends ? w / 2 : 0.1} /></svg>
        {short(b.name)}{#if blocks.some((x) => x !== b && short(x.name) === short(b.name))} <span class="cells">{w} by {h}</span>{/if}
      </button>
    {/each}
    {@render more?.()}
  </div>
  <div class="side">
    <div class="tools" role="group" aria-label="Tools">
      {#each WAYS as w (w.id)}
        <button type="button" aria-pressed={tool.kind === "way" && tool.way === w.id} onclick={() => ((tool = tool.kind === "way" && tool.way === w.id ? { kind: "move" } : { kind: "way", way: w.id, points: [] }), (chosen = null))} data-way={w.id}>{w.name}</button>
      {/each}
      {#if plan.ways.length}<button type="button" class="quiet" onclick={() => onchange({ ...plan, ways: plan.ways.slice(0, -1) })} data-way-undo>Take the last one up</button>{/if}
      <button type="button" onclick={turnBy} data-turn>Turn</button>
      <button type="button" disabled={!room || plan.rooms.length < 2} onclick={remove} data-remove>Remove</button>
      {#if room && (room.opening ?? parts.get(room.part)?.shape.opening) === "gate"}<button type="button" onclick={() => onchange(roomChanged(plan, room.key, { shut: room.shut === false }))} data-gate={room.shut === false ? "open" : "shut"}>{room.shut === false ? "Shut the gate" : "Open the gate"}</button>
        <label><input type="checkbox" checked={room.visitors !== false} onchange={(e) => onchange(roomChanged(plan, room.key, { visitors: e.currentTarget.checked }))} data-gate-visitors /> Opens by itself for a craft that comes</label>{/if}
      {#if room}<label class="paint">Paint <input type="color" value={/^#[0-9a-f]{6}$/i.test(room.paint ?? "") ? room.paint : (style?.paints?.[0] ?? palette.room_styles?.[0]?.paints?.[0])} onchange={(e) => onchange(roomChanged(plan, room.key, { paint: e.currentTarget.value }))} data-room-paint /></label>{/if}
      {#if beyond.length}<label><input type="checkbox" bind:checked={whole} data-floor-whole /> Show what stands apart</label>{/if}
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <svg bind:this={svg} class="plan" role="application" aria-label="Floor plan, north up. Arrow keys move the chosen block, R turns it, Delete removes it." tabindex="0" viewBox={`${xy(box.x)} ${xy(box.y)} ${xy(box.w)} ${xy(box.h)}`} onpointerdown={press} onpointermove={go} onpointerup={drop} onpointercancel={drop} onpointerleave={() => !drag && (at = null)} onkeydown={key} ondblclick={endWay} data-floor-svg data-rooms={plan.rooms.length}>
      <defs><pattern id="floor-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" class="grid" /></pattern></defs>
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="url(#floor-grid)" pointer-events="none" />
      {#each plan.ways as w, i (i)}<polyline class="way {w.kind}" points={line(w.points)} stroke-width={(2 * WAY_HALF_M[w.kind]) / plan.cell_m} />{/each}
      {#if tool.kind === "way" && tool.points.length}<polyline class="way {tool.way} drawing" points={line([...tool.points, ...(at ? [metres(at.e, at.n)] : [])])} stroke-width={(2 * WAY_HALF_M[tool.way]) / plan.cell_m} />{/if}
      {#each beyond as b (b.id)}
        {@const [e, n] = cells(b.east_m, b.north_m)}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <g class="beyond" class:dug={b.dug} class:still={!onmove} onpointerdown={(ev) => grabBeyond(ev, b)} data-beyond={b.id}><circle cx={e} cy={-n} r={b.r_m / plan.cell_m} /><text x={e} y={-n} font-size={Math.max(0.6, box.w / 45)}>{b.name}</text></g>
      {/each}
      {#each plan.rooms as r (r.key)}
        {@const p = parts.get(r.part)}
        {#if p}
          {@const [w, h] = cellsOf(p, r.turn)}
          {@const d = doorOf(r)}
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <g class="room" class:chosen={r.key === chosen} class:alone={alone.has(r.key)} onpointerdown={(ev) => grab(ev, r)} data-room={r.key}>
            <rect x={r.e - w / 2 + 0.04} y={-r.n - h / 2 + 0.04} width={w - 0.08} height={h - 0.08} rx={p.shape.round_ends ? Math.min(w, h) / 2.4 : 0.12} style:fill={r.paint ?? "var(--sse-line)"} />
            {#if d}<line x1={d[0]} y1={-d[1]} x2={d[2]} y2={-d[3]} class="door" />{/if}
            {#if w * h > 3}<text x={r.e} y={-r.n} font-size={Math.min(0.55, (1.7 * w) / short(p.name).length)}>{short(p.name)}</text>{/if}
            <title>{p.name}, {sayNumber(p.figures.volume_m3?.v ?? 0, 2)} m³{alone.has(r.key) ? ": it touches no other block and has no door of its own" : ""}</title>
          </g>
        {/if}
      {/each}
      {#if ghost}
        {@const [w, h] = cellsOf(parts.get(ghost.part)!, ghost.turn)}
        <rect class="ghost" class:no={!ghost.ok} class:warn={!!wouldBe} x={ghost.e - w / 2} y={-ghost.n - h / 2} width={w} height={h} rx="0.12" pointer-events="none" />
      {/if}
    </svg>
    {#if wouldBe || onDug.length}
      <p class="says warn" aria-live="polite" data-floor-dug>
        {#if wouldBe}Here it would stand on the {wouldBe.name}, where the ground is not level.
        {:else}{onDug.map((d) => `${d.rooms === 1 ? "One block stands" : `${sayNumber(d.rooms)} blocks stand`} on the ${d.name}`).join(". ")}, where the ground is not level. {onDug.length === 1 && onDug[0]!.rooms === 1 ? "It" : "They"} can stay there.{/if}
      </p>
    {/if}
    <p class="says" aria-live="polite">
      {#if tool.kind === "put"}Press where it goes. Hold Shift to put down several. R turns it.
      {:else if tool.kind === "way"}Press along the way it takes; press the last point again, or Enter, to finish.
      {:else if alone.size}{alone.size === 1 ? "One block touches" : `${alone.size} blocks touch`} no other and {alone.size === 1 ? "has" : "have"} no door.
      {:else}Pick a block to add it, or drag one to move it. Blocks that touch are joined.{/if}
    </p>
  </div>
</div>

<style>
  .floor {
    display: grid;
    grid-template-columns: minmax(130px, 190px) 1fr;
    gap: 10px;
    min-height: 0;
  }
  .tall {
    height: 100%;
    grid-template-columns: 200px minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
  }
  .tall .blocks {
    max-height: none;
  }
  .tall .side {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
  }
  .tall .plan {
    height: 100%;
  }
  .blocks {
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 420px;
    overflow: auto;
  }
  .cells {
    color: var(--sse-ink-muted);
  }
  button {
    font: inherit;
    background: transparent;
    border: 1px solid var(--sse-line);
    border-radius: 4px;
    color: var(--sse-ink);
    padding: 3px 8px;
    cursor: pointer;
  }
  .blocks button {
    display: flex;
    align-items: center;
    gap: 6px;
    text-align: left;
    border-color: transparent;
  }
  .blocks svg rect {
    fill: none;
    stroke: currentColor;
    stroke-width: 0.25;
  }
  button:hover {
    border-color: var(--sse-ink-muted);
  }
  button[aria-pressed="true"] {
    border-color: var(--sse-accent);
    background: color-mix(in srgb, var(--sse-accent) 12%, transparent);
  }
  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin-bottom: 6px;
  }
  .side {
    min-width: 0;
  }
  .plan {
    width: 100%;
    height: 370px;
    background: var(--sse-ground);
    border: 1px solid var(--sse-line);
    border-radius: 4px;
    touch-action: none;
    display: block;
  }
  .plan:focus-visible {
    outline: 2px solid var(--sse-accent);
  }
  .grid {
    fill: none;
    stroke: var(--sse-line);
    stroke-width: 0.03;
  }
  .way {
    fill: none;
    stroke: var(--sse-ink-muted);
    stroke-linejoin: round;
    stroke-linecap: round;
    opacity: 0.35;
    pointer-events: none;
  }
  .way.path {
    stroke-dasharray: 0.9 0.9;
  }
  .way.road {
    opacity: 0.55;
  }
  .way.drawing {
    stroke: var(--sse-accent);
  }
  .room {
    cursor: grab;
  }
  .room rect {
    stroke: var(--sse-ink);
    stroke-width: 0.06;
  }
  .room.chosen rect {
    stroke: var(--sse-accent);
    stroke-width: 0.18;
  }
  .room.alone rect {
    stroke-dasharray: 0.3 0.2;
  }
  text {
    fill: var(--sse-ink);
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
    paint-order: stroke;
    stroke: var(--sse-ground);
    stroke-width: 0.16px;
  }
  .door {
    stroke: var(--sse-accent);
    stroke-width: 0.2;
  }
  .beyond circle {
    fill: color-mix(in srgb, var(--sse-ink) 8%, transparent);
    stroke: var(--sse-ink-muted);
    stroke-width: 0.08;
    cursor: grab;
  }
  .beyond.still circle {
    cursor: default;
  }
  .beyond.dug circle {
    stroke-dasharray: 0.5 0.3;
  }
  .says.warn {
    color: var(--sse-ink);
  }
  .ghost.warn {
    stroke-width: 0.2;
  }
  .ghost {
    fill: color-mix(in srgb, var(--sse-accent) 30%, transparent);
    stroke: var(--sse-accent);
    stroke-width: 0.08;
  }
  .ghost.no {
    fill: none;
    stroke-dasharray: 0.3 0.2;
  }
  .says {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  @media (max-width: 640px) {
    .floor {
      grid-template-columns: 1fr;
    }
    .blocks {
      flex-direction: row;
      max-height: none;
    }
    .blocks button {
      white-space: nowrap;
    }
  }
</style>
