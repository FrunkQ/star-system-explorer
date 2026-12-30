<!--
  The frame of the ship's own two-colour screen (RG2): the figures, tapes, bars, warnings and alert, in the same places for
  every part of a flight. What is outside (`scene`) and the small picture at the lower right (`side`) are each part's own.
  The second colour never stands alone: the target has brackets and its name, a warning a sign and words, an alert bars and a slow flash.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { flashOn, onTape, tapeMarks } from "../../../renderer/src/index.ts";
  import { tube, type Tube } from "./tube.ts";
  import { share, type DisplayFrame, type Tape } from "./frame.ts";
  import { oldScreens } from "../../../chart-grammar/src/index.ts";
  import type { TubeInks } from "../../../ui-contract/src/index.ts";

  let {
    frame, w, h, glass = 0, seconds, still = false, called = undefined, figures = true, inks = oldScreens.inks, vector = oldScreens.vector, scene, side,
  }: {
    frame: DisplayFrame;
    w: number;
    h: number;
    /** How curved the glass is that this is drawn on, 0 to 1. */
    glass?: number;
    /** The picture's own clock, for the flash. */
    seconds: number;
    still?: boolean;
    /** The game master's own red alert, on or off; missing: the figures decide. */
    called?: boolean;
    figures?: boolean;
    /** The campaign's old screens (ui-contract tube.ts) unless told: the colours, and whether the beam draws it with no raster. */
    inks?: TubeInks;
    vector?: boolean;
    scene?: Snippet<[Tube]>;
    side?: Snippet<[Tube, { x: number; y: number; w: number; h: number }]>;
  } = $props();

  const uid = $props.id();
  const clip = `ship-display-${uid}`;
  const k = $derived(tube(Math.max(1, w), Math.max(1, h), glass));
  const u = $derived(k.u);
  const fs = $derived(k.fs);
  const edge = $derived(k.edge);
  const alert = $derived(called ?? frame.alarms.some((a) => a.level === "danger"));
  const lit = $derived(flashOn(seconds, still));
  const au = $derived(k.narrow ? 1.6 * u : u);
  const alertY = $derived(Math.max(0.17 * h, 0.095 * h + Math.max(16, 0.028 * h) + 8 + 4 * au));
  const y = (at: number) => k.tape.mid - at * k.tape.half;
  const scaleOf = (t: Tape) => tapeMarks(t.value / (t.unit ?? 1), t.decades, t.least / (t.unit ?? 1)).filter((m) => m.v * (t.unit ?? 1) <= (t.most ?? Infinity) * 1.0001);
  const marksOf = (t: Tape) => t.marks.map((m) => ({ ...m, at: onTape(t.value, m.v, t.decades, t.least) })).filter((m) => Math.abs(m.at) <= 1);
  const shown = $derived(frame.alarms.slice(0, 3));
  const sideBox = $derived({ x: w - edge.x - 33.5 * u, y: h - edge.y - 14.5 * u, w: 30 * u, h: 13 * u });
  const said = $derived([alert ? inks.alertWords : "", ...frame.alarms.map((a) => `${a.says}. ${a.why}`)].filter(Boolean).join(". "));
</script>

<svg class="display" class:vector viewBox="0 0 {k.w} {k.h}" style:--ink={inks.ink} style:--target={inks.target} style:--red={inks.alert} style:--ground={inks.ground} style:--on-alert={inks.ground} style:--line="{Math.max(1.2, 0.28 * u)}px" style:font-size="{fs}px" stroke-width={Math.max(1.2, 0.28 * u)} role="img" aria-label="{frame.craft}: {frame.doing}. {frame.clock}" data-ship-display={frame.phase} data-alert={alert ? "red" : undefined} data-alarms={frame.alarms.map((a) => a.id).join(" ") || undefined}>
  {#snippet word(x: number, yy: number, says: string, cls = "", anchor: "start" | "middle" | "end" = "start", size: number | null = null)}
    <text class={cls} transform={k.stand(x, yy)} text-anchor={anchor} style:font-size={size ? `${size}px` : undefined}>{says}</text>
  {/snippet}
  <clipPath id={clip}><path d={k.box(0, 0, w, h)} /></clipPath>
  <g clip-path="url(#{clip})">{#if scene}{@render scene(k)}{/if}</g>

  {#if figures}
    {@render word(edge.x + 1.5 * u, edge.y + fs, frame.craft.toUpperCase())}
    {@render word(edge.x + 1.5 * u, edge.y + 2.2 * fs, frame.doing.toUpperCase(), "dim")}
    {@render word(w - edge.x - 1.5 * u, edge.y + (k.narrow ? 3.6 : 1) * fs, frame.clock, "", "end")}
    {@render word(w - edge.x - 1.5 * u, edge.y + (k.narrow ? 4.8 : 2.2) * fs, frame.about, "dim", "end")}

    {#if !k.narrow}
      {@const bw = 8.2 * fs}
      {#snippet tape(t: Tape, x: number, way: 1 | -1, id: string)}
        {@const marks = marksOf(t)}
        {@const anchor = way > 0 ? "start" : "end"}
        <g data-tape={id}>
          <path class="thin" d={k.draw([[x, k.tape.top], [x, k.tape.foot]])} />
          {#each scaleOf(t) as m (m.v)}
            <path class="thin" d={k.draw([[x, y(m.at)], [x + way * (m.big ? 2 : 1.1) * u, y(m.at)]])} />
            {#if m.big && Math.abs(y(m.at) - k.tape.mid) > 1.6 * fs && marks.every((a) => Math.abs(y(a.at) - y(m.at)) > fs)}{@render word(x + way * 2.8 * u, y(m.at) + 0.3 * fs, t.short(m.v), "small dim", anchor)}{/if}
          {/each}
          {#each marks as m, i (i)}
            <g class:target={m.red}>
              <path class="solid" d={k.draw([[x, y(m.at)], [x - way * 1.8 * u, y(m.at) - 1.1 * u], [x - way * 1.8 * u, y(m.at) + 1.1 * u]], true)} />
              {#if Math.abs(y(m.at) - k.tape.mid) > 1.6 * fs}<path class:thin={!m.red} d={k.draw([[x, y(m.at)], [x + way * 3 * u, y(m.at)]])} />{@render word(x + way * 3.6 * u, y(m.at) + 0.3 * fs, m.says, "small", anchor)}{/if}
            </g>
          {/each}
          <path class="box" d={k.draw([[x, k.tape.mid], [x + way * 1.6 * u, k.tape.mid - 1.05 * fs], [x + way * (1.6 * u + bw), k.tape.mid - 1.05 * fs], [x + way * (1.6 * u + bw), k.tape.mid + 1.05 * fs], [x + way * 1.6 * u, k.tape.mid + 1.05 * fs]], true)} />
          {@render word(way > 0 ? x + 1.6 * u + bw - 0.4 * fs : x - 1.6 * u - 0.4 * fs, k.tape.mid + 0.46 * fs, t.says, "figure", "end", Math.min(1.35, 12.4 / Math.max(9, t.says.length)) * fs)}
          {@render word(x, k.tape.top - 0.8 * fs, t.title, "", anchor)}
          {#each t.under as line, i (i)}<g class:red={line.bad}>{@render word(x, k.tape.foot + (1.6 + 1.2 * i) * fs, `${line.bad ? "▲ " : ""}${line.says}`, line.dim ? "dim" : "", anchor)}</g>{/each}
        </g>
      {/snippet}
      {#if frame.left}{@render tape(frame.left, edge.x + 3.5 * u, 1, "left")}{/if}
      {#if frame.right}{@render tape(frame.right, w - edge.x - 3.5 * u, -1, "right")}{/if}
    {:else}
      {#each [frame.left, frame.right] as t, i (i)}
        {#if t}
          {@const x = i ? w - edge.x - 1.5 * u : edge.x + 1.5 * u}
          {@render word(x, h - edge.y - 5.1 * fs, t.title, "small dim", i ? "end" : "start")}
          {@render word(x, h - edge.y - 3.8 * fs, t.says, "figure", i ? "end" : "start", 1.35 * fs)}
        {/if}
      {/each}
    {/if}

    {#each frame.bars.slice(0, k.narrow ? 2 : 5) as b, i (b.id)}
      {@const n = Math.min(frame.bars.length, k.narrow ? 2 : 5)}
      {@const bx = edge.x + (k.narrow ? 1.5 : 3.5) * u}
      {@const by = h - edge.y - 1.5 * u - (n - 1 - i) * 1.25 * fs}
      {@const at = bx + 6.9 * fs}
      {@const last = frame.bars[n - 1]!}
      <!-- As long as they can be with the foot row's own words clear of what comes next beside them. -->
      {@const room = 0.575 * w - 0.31 * fs * (frame.next ? `${frame.next.says} ${frame.next.in}`.length + 4 : 0) - at - (1.6 + 0.62 * (last.text ?? share(last.v)).length) * fs}
      {@const wide = k.narrow ? 5 * fs : Math.max(3 * fs, Math.min(9 * fs, room))}
      <g class:red={b.bad} data-bar={b.id}>
        {@render word(bx, by, b.says)}
        <path class="thin" d={k.box(at, by - 0.72 * fs, wide, 0.72 * fs)} />
        {#if b.v > 0.004}<path class="solid" d={k.box(at, by - 0.72 * fs, wide * Math.min(1, b.v), 0.72 * fs)} />{/if}
        {@render word(at + wide + 0.6 * fs, by, `${b.bad ? "▲ " : ""}${b.text ?? share(b.v)}`)}
      </g>
    {/each}

    {#if frame.next && !(alert && k.narrow)}
      {@const soon = frame.next.in_s >= 0 && frame.next.in_s < 10}
      {@render word(k.narrow ? w / 2 : 0.575 * w, k.narrow ? edge.y + 6.6 * fs : h - edge.y - 1.5 * u, `${soon && lit ? "◆ " : ""}${frame.next.says} ${frame.next.in}${soon && lit ? " ◆" : ""}`, "", "middle")}
    {/if}
    {#if side && !k.narrow}<g data-side-view>{@render side(k, sideBox)}</g>{/if}
  {/if}

  {#if alert}
    {@const [bw, bh] = [40 * au, 8 * au]}
    <g class="red" clip-path="url(#{clip})" data-red-alert opacity={lit ? 1 : 0.45}>
      {#each [0, h - 3.4 * u] as by, j (j)}{#each Array.from({ length: Math.ceil(w / (4 * u)) + 1 }) as _, i (i)}<path class="solid" d={k.draw([[(i - 1) * 4 * u, by + 3.4 * u], [((i - 1) * 4 + 3.4) * u, by], [((i - 1) * 4 + 5.4) * u, by], [((i - 1) * 4 + 2) * u, by + 3.4 * u]], true)} />{/each}{/each}
      <path class={lit ? "solid" : "box"} d={k.box(w / 2 - bw / 2, alertY - bh / 2, bw, bh)} />
      {@render word(w / 2, alertY + 1.9 * au, inks.alertWords.toUpperCase(), lit ? "alert on" : "alert", "middle", 5.4 * au)}
    </g>
  {/if}
  {#each shown as a, i (a.id)}
    <g class="red" data-alarm={a.id} opacity={a.level === "danger" && !lit ? 0.5 : 1}>
      {@render word(w / 2, (alert ? alertY + 4 * au : 0.13 * h) + (i + 1) * 1.6 * fs, `▲ ${a.says}`, "", "middle")}
    </g>
  {/each}
</svg>
<p class="said" role="status">{said}</p>

<style>
  .display {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    font-family: var(--sse-font-mono);
    font-weight: 600;
    --now: var(--ink);
  }
  /* The scenes are other files' snippets, so what they draw is styled from here. */
  .display :global {
    .red {
      --now: var(--red);
    }
    .target {
      --now: var(--target);
    }
    path {
      fill: none;
      stroke: var(--now);
    }
    .faint {
      opacity: 0.3;
    }
    .thin {
      opacity: 0.6;
    }
    .thick {
      stroke-width: calc(1.7 * var(--line, 1.6px));
    }
    .solid {
      fill: var(--now);
      stroke: none;
    }
    .box {
      fill: var(--ground);
    }
    text {
      fill: var(--now);
      stroke: var(--ground);
      stroke-width: 0.22em;
      paint-order: stroke;
      letter-spacing: 0.04em;
    }
    .point {
      display: none;
      stroke: none;
      fill: color-mix(in srgb, var(--now) 40%, white);
      filter: drop-shadow(0 0 3px var(--now)) drop-shadow(0 0 7px var(--now));
    }
    .small {
      font-size: 0.82em;
    }
    .dim {
      opacity: 0.75;
    }
    .figure {
      letter-spacing: 0;
    }
    .alert {
      font-weight: 800;
      letter-spacing: 0.12em;
      stroke: none;
    }
    .alert.on {
      fill: var(--on-alert);
    }
  }
  /* The beam's own glow, and where it turns it dwells and burns whiter. */
  .display.vector :global {
    path:not(.point) {
      filter: drop-shadow(0 0 2px var(--now));
    }
    .point {
      display: inline;
    }
  }
  .said {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    margin: 0;
  }
</style>
