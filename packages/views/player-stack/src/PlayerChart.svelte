<!--
  Chart: the 2D orbital chart a player is allowed to see. Bodies whose orbit
  the audience has are drawn on a log-radial scale; bodies known only to
  exist are listed beside the chart as "position not known", never placed by
  guess. Selecting a body selects it for the other views of the screen.
-->
<script lang="ts">
  import { readShapes, type SmallShape, pictureFrame, constant, controlOn, fact, subjectName, wordsFor, type PlayerContext, type PlayerScene } from "../../../ui-contract/src/index.ts";
  import { smallBodyOutline } from "../../../renderer/src/small-body.ts";
  import { fitScale, radius, polar } from "../../../chart-grammar/src/scale.ts";
  import { FormsFeed } from "../../system-chart/src/forms-feed.svelte.ts";
  import { topLevel } from "./pick.ts";
  import HatchDefs from "../../../chart-grammar/src/HatchDefs.svelte";
  import Mark from "../../../chart-grammar/src/Mark.svelte";

  let { ctx, scene }: { ctx: PlayerContext; scene: PlayerScene } = $props();
  const AU = constant("au");
  let w = $state(600);
  let h = $state(400);
  const star = $derived(scene.subjects.find((s) => s.address === scene.scope));
  const field = $derived(String(ctx.params.distance_field ?? "orbit.semi_major_axis"));
  const bodies = $derived(
    topLevel(scene).map((s) => {
      const f = fact(s, field);
      const a = typeof f?.value === "number" ? f.value / AU : f?.band ? (f.band[0] + f.band[1]) / 2 / AU : null;
      // How stretched its path is, where they know it: one much out of round is drawn so.
      const e = fact(s, "orbit.eccentricity")?.value;
      return { s, a, e: typeof e === "number" && e >= 0.25 && e < 1 ? e : 0, name: subjectName(s) };
    }),
  );
  // MG1: the megastructures right round the star that this audience has been shown.
  const picture = $derived(ctx.picture?.() ?? null);
  const built = new FormsFeed(() => picture && { ctx: picture.ctx, system: picture.scene.system, ground: false });
  // A body too small to be round, in its own outline (issue 1564), asked only from what this audience has of it.
  let lumps = $state.raw(new Map<string, SmallShape>());
  $effect(() => {
    const p = picture;
    if (!p) return;
    let on = true;
    void readShapes(p.ctx.session, p.scene.system, p.scene.subjects.filter((s) => placed.some((b) => b.s.address === s.address)), () => on).then((m) => on && (m.size || lumps.size) && (lumps = m));
    return () => (on = false);
  });
  const formOf = (at: string) => (lumps.has(at) ? smallBodyOutline(lumps.get(at)!, at) : null);
  const suns = $derived(picture?.scene.subjects.filter((s) => s.kind === "star" && !s.orbit) ?? []);
  const rings = $derived(suns.flatMap((s) => built.round(s.address)).map(({ f, far_m }) => ({ f, au: far_m / AU })));
  const placed = $derived(bodies.filter((b) => b.a !== null));
  const unplaced = $derived(bodies.filter((b) => b.a === null));
  // In the one frame (UF5) the chart is the whole picture: the star stands in its middle, clear of the tool rail.
  const cx = $derived(ctx.frame ? w / 2 : Math.min(w, h) / 2 + 8);
  $effect(() => {
    ctx.frame?.({ words: `${star ? subjectName(star) : "The system"}: the worlds you know, by distance. Where each is on its ring is not known here, so they are spread round.` });
  });
  const cy = $derived(h / 2);
  const scale = $derived(fitScale([...placed.flatMap((b) => (b.e ? [b.a! * (1 - b.e), b.a! * (1 + b.e)] : [b.a!])), ...rings.map((x) => x.au)], 26, Math.max(60, Math.min(w, h) / 2 - 18)));
  // Phase angles are not player data; bodies are spread evenly by order so labels never collide.
  // With `animate` on, bodies drift round their orbits (presentation only; still under reduced motion).
  let drift = $state(0);
  $effect(() => {
    if (ctx.params.animate !== true || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    // On the picture time (CLK4): 0.15° a frame at 60 frames a second, by time, so a stepped film steps it.
    let cancel = () => {};
    let last: number | null = null;
    const tick = (t: number) => {
      if (last !== null) drift = (drift + ((t - last) / 1000) * 9) % 360;
      last = t;
      cancel = pictureFrame(tick);
    };
    cancel = pictureFrame(tick);
    return () => cancel();
  });
  /** How far out a stretched path is, this many degrees round from its farthest. */
  const along = (b: { a: number | null; e: number }, deg: number) => radius((b.a! * (1 - b.e * b.e)) / (1 - b.e * Math.cos((deg * Math.PI) / 180)), scale);
  const pathOf = (b: { a: number | null; e: number }, far: number) => Array.from({ length: 73 }, (_, k) => polar(cx, cy, along(b, k * 5), far + k * 5).join(",")).join(" ");
  const angle = (i: number) => 20 + i * (300 / Math.max(1, placed.length)) + drift / (1 + i);
  const showNames = $derived(ctx.params.labels !== false);
  const fontPx = $derived(Number(ctx.params.label_size ?? 15));
  const markScale = $derived(Number(ctx.params.mark_scale ?? 1));
  const sel = $derived(ctx.selection());
  // AT13: with "select" off the bodies are drawn, not pressed: no button role, no tab stop, no click.
  const pick = $derived(controlOn(ctx.controls, "select"));

  function key(e: KeyboardEvent, address: string) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      ctx.select(address);
    }
  }
</script>

<div class="pchart" bind:clientWidth={w} bind:clientHeight={h} style="--label-px: {fontPx}px" data-animate={ctx.params.animate === true}>
  <svg width={w} height={h} role="group" aria-label="Chart of {star ? subjectName(star) : 'the system'}">
    {#if ctx.mark}<HatchDefs prefix="pc" />{/if}
    {#each rings as { f, au } (f.address)}
      {@const r = radius(au, scale)}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (as below) -->
      <g class="body built" class:sel={sel === f.address} data-chart-form={f.address} role={pick ? "button" : "img"} tabindex={pick ? 0 : undefined} aria-pressed={pick ? sel === f.address : undefined} aria-label="{f.label}, {f.name}" onclick={() => pick && ctx.select(f.address)} onkeydown={(e) => pick && key(e, f.address)}>
        <circle class="reach" {cx} {cy} {r} />
        <circle class="wall" {cx} {cy} r={r - 1.5} />
        <circle class="wall" {cx} {cy} r={r + 1.5} />
        {#if showNames}<text x={cx - r * Math.SQRT1_2 - 6} y={cy + r * Math.SQRT1_2 + 12} text-anchor="end">{f.label}</text>{/if}
      </g>
    {/each}
    {#each placed as b, i (b.s.address)}
      {@const r = b.e ? along(b, 90) : radius(b.a!, scale)}
      {@const [x, y] = polar(cx, cy, r, angle(i))}
      {#if b.e}<polyline class="orbit" points={pathOf(b, angle(i) - 90)} />{:else}<circle class="orbit" {cx} {cy} {r} />{/if}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (a button while "select" is on; then it has a tab stop) -->
      <g
        class="body"
        class:sel={sel === b.s.address}
        role={pick ? "button" : "img"}
        tabindex={pick ? 0 : undefined}
        aria-pressed={pick ? sel === b.s.address : undefined}
        aria-label="{b.name}, {b.a!.toPrecision(2)} AU"
        onclick={() => pick && ctx.select(b.s.address)}
        onkeydown={(e) => pick && key(e, b.s.address)}
      >
        <circle cx={x} cy={y} r="14" class="hit" />
        {#if sel === b.s.address}<circle cx={x} cy={y} r={11 * markScale} class="ring" />{/if}
        {#if ctx.mark}
          {@const m = ctx.mark(b.s)}
          <Mark mark={{ ...m, size: Math.max(4, Math.min(8, m.size)) * markScale }} cx={x} cy={y} prefix="pc" form={formOf(b.s.address)} />
          {#if showNames}<text x={x + 12 * markScale} y={y - 10 * markScale}>{b.name}</text>{/if}
        {:else}
          <circle cx={x} cy={y} r={6 * markScale} class="dot" />
          {#if showNames}<text x={x + 10 * markScale} y={y - 9 * markScale}>{b.name}</text>{/if}
        {/if}
      </g>
    {/each}
    {#if star}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (as above) -->
      <g class="body star" class:sel={sel === star.address} role={pick ? "button" : "img"} tabindex={pick ? 0 : undefined} aria-pressed={pick ? sel === star.address : undefined} aria-label={subjectName(star)} onclick={() => pick && ctx.select(star.address)} onkeydown={(e) => pick && key(e, star.address)}>
        <circle {cx} {cy} r="16" class="hit" />
        <circle {cx} {cy} r="9" class="sun" />
        {#if sel === star.address}<circle {cx} {cy} r="14" class="ring" />{/if}
        {#if showNames}<text x={cx + 13} y={cy + 22}>{subjectName(star)}</text>{/if}
      </g>
    {/if}
    {#if (placed.length || rings.length) && ctx.params.show_scale !== false}
      <text class="scale" x="10" y={h - 10}>log scale · {scale.inner_au.toPrecision(2)} to {scale.outer_au.toPrecision(2)} AU</text>
    {/if}
  </svg>
  {#if unplaced.length && ctx.params.show_unplaced !== false}
    <div class="unplaced" class:under-tab={!!ctx.frame} aria-label="Position not known">
      <span class="k">{wordsFor(ctx.vocab, field).label}: not known</span>
      {#each unplaced as b (b.s.address)}
        {#if pick}<button type="button" aria-pressed={sel === b.s.address} onclick={() => ctx.select(b.s.address)}>{b.name}</button>{:else}<span class="name">{b.name}</span>{/if}
      {/each}
    </div>
  {/if}
</div>

<style>
  .pchart {
    position: relative;
    width: 100%;
    height: 100%;
    min-height: 240px;
    background: var(--sse-chart-ground);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    filter: drop-shadow(var(--sse-text-glow));
  }
  svg {
    position: absolute;
    inset: 0;
    display: block;
  }
  .orbit {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 0.8;
    opacity: 0.55;
  }
  .hit {
    fill: transparent;
  }
  .wall {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1;
  }
  .reach {
    fill: none;
    stroke: transparent;
    stroke-width: 12;
    pointer-events: stroke;
  }
  .built.sel .wall,
  .built:focus-visible .wall {
    stroke: var(--sse-accent);
  }
  .dot {
    fill: var(--sse-ink);
  }
  .sun {
    fill: var(--sse-accent);
  }
  .body {
    cursor: pointer;
    outline: none;
  }
  .body[role="img"] {
    cursor: default;
  }
  .body text {
    fill: var(--sse-ink);
    font-family: var(--sse-title-font);
    font-style: var(--sse-title-style);
    font-size: var(--label-px, 15px);
  }
  .body.sel .dot {
    fill: var(--sse-target);
  }
  /* The one chosen wears a ring as well, so its colour never stands alone. */
  .ring {
    fill: none;
    stroke: var(--sse-target);
    stroke-width: 1.5;
    pointer-events: none;
  }
  .body.sel text {
    font-weight: 600;
  }
  .body:focus-visible .hit {
    stroke: var(--sse-focus);
    stroke-width: 2;
  }
  .scale {
    fill: var(--sse-ink-muted);
    font-family: var(--sse-font-mono);
    font-size: 11px;
  }
  .unplaced {
    position: absolute;
    right: 10px;
    top: 10px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
  }
  .k {
    font-size: 11px;
    letter-spacing: var(--sse-label-tracking);
    text-transform: var(--sse-label-case);
    color: var(--sse-ink-muted);
  }
  .unplaced .name {
    color: var(--sse-ink);
    font-family: var(--sse-title-font);
    font-size: 15px;
  }
  .unplaced button {
    min-height: 32px;
    border: var(--sse-line) dashed var(--sse-ink-muted);
    background: var(--sse-chart-ground);
    color: var(--sse-ink);
    font-family: var(--sse-title-font);
    font-size: 15px;
    padding: 0 10px;
    cursor: pointer;
  }
  .unplaced button[aria-pressed="true"] {
    border: calc(2 * var(--sse-line)) solid var(--sse-target);
    color: var(--sse-target);
  }
  /* On a phone in the frame the card's tab has the corner. */
  @media (max-width: 760px) {
    .unplaced.under-tab {
      top: 64px;
    }
  }
</style>
