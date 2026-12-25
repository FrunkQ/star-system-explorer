<!-- The frame's time bar (track UF1; one render engine design 14.9, 16.1 and 17.4): one row, the same at every level.
     1. The date, always shown; press it to type another.
     2. Jog: to the mark before and the mark after, never an arbitrary stride.
     3. Run: plays at the level's own pace; press again to stop (the latch).
     4. The shuttle: sprung. Push it and time winds, further is faster (three rates each way); let go and it stops.
     5. The line of marks: the level's named moments in order, now a diamond. Press one to go there.
     What needs the kernel is worked out once, where time comes to rest: while winding only the date moves, and the
     moment the shuttle is let go is the one asked for. Run steps as fast as each moment is worked out. Read only
     (Play from Web to Galaxy, 17.5): the date and the marks show where now sits; nothing moves time. -->
<script lang="ts">
  import { untrack } from "svelte";
  import { frameDate, jogTo, markAt, pictureFrame, pictureNow, shuttleNotch, windTo, sayNumber, type FrameTime } from "../../ui-contract/src/index.ts";

  let { time }: { time: FrameTime } = $props();

  // Where the bar shows time while it is being wound or run (null: at rest, the level's own time).
  let winding = $state<number | null>(null);
  const shown = $derived(winding ?? time.at);
  let running = $state(false);
  let notch = $state<-3 | -2 | -1 | 0 | 1 | 2 | 3>(0);
  let push = $state(0);

  // Run: the level's pace, stepping only as fast as the kernel works each moment out. On the picture time, so a film can
  // step it frame by frame.
  $effect(() => {
    if (!running) return;
    let last = pictureNow();
    let t = untrack(() => (time.again !== undefined && time.at >= time.max - 1e-9 ? time.again : (winding ?? time.at)));
    let stop = () => {};
    const step = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      t = Math.min(time.max, t + time.run * dt);
      winding = t;
      if (time.follow) {
        time.follow(t);
        if (t >= time.max) return void rest();
        stop = pictureFrame(step);
        return;
      }
      if (!time.busy && Math.abs(t - time.at) > 1e-9) time.go(t);
      if (t >= time.max) {
        // Still working out a moment before the end: wait for it, so the end itself is asked for once it is free (a run
        // that reached the end while the level was busy used to stop short, at whatever moment was last asked for).
        if (time.busy) {
          stop = pictureFrame(step);
          return;
        }
        running = false;
        winding = null;
        return;
      }
      stop = pictureFrame(step);
    };
    stop = pictureFrame(step);
    return () => stop();
  });
  $effect(() => {
    // At rest again once the level has caught up with where the run stopped.
    if (!running && notch === 0 && winding !== null && !time.busy && Math.abs(time.at - winding) < 1e-6) winding = null;
  });

  /** Run stops here: a level that follows is asked for the moment itself now. */
  function rest() {
    running = false;
    if (time.follow && winding !== null) time.go(winding);
    winding = null;
  }

  // The shuttle: wind while held, at the notch's rate; let go and the moment is worked out once, there.
  let track = $state<HTMLElement | null>(null);
  $effect(() => {
    if (notch === 0) return;
    let last = pictureNow();
    let stop = () => {};
    const step = (now: number) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      winding = windTo(time, winding ?? time.at, notch, dt);
      time.follow?.(winding);
      stop = pictureFrame(step);
    };
    stop = pictureFrame(step);
    return () => stop();
  });
  function grab(e: PointerEvent) {
    if (time.readOnly || !track) return;
    running = false;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    move(e);
  }
  function move(e: PointerEvent) {
    if (!track || !(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
    const r = track.getBoundingClientRect();
    push = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
    notch = shuttleNotch(push);
  }
  function release() {
    if (notch === 0 && push === 0) return;
    push = 0;
    notch = 0;
    if (winding !== null && Math.abs(winding - time.at) > 1e-9) time.go(winding);
  }
  // The keyboard: arrows push the shuttle a notch while held; letting go goes there.
  function key(e: KeyboardEvent) {
    if (time.readOnly) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const n = Math.min(3, Math.max(1, Math.abs(notch) + (e.repeat ? 0 : 1))) * (e.key === "ArrowLeft" ? -1 : 1);
    push = n / 3;
    notch = n as typeof notch;
  }

  function jog(dir: -1 | 1) {
    running = false;
    const m = jogTo(time.marks, shown, dir);
    if (m) (winding = null), time.go(m.t);
  }
  const prev = $derived(jogTo(time.marks, shown, -1));
  const next = $derived(jogTo(time.marks, shown, 1));

  // The typed date, in the level's unit.
  function typed(v: string) {
    const t = Number(v.replace(/[,\s]/g, "").replace("−", "-"));
    if (!Number.isFinite(t)) return;
    running = false;
    winding = null;
    time.go(Math.min(time.max, Math.max(time.min, t)));
  }
  const UNIT_WORDS = { gyr: "Gyr" } as const;
  const UNIT_LINE = { gyr: "billion years after the Big Bang" } as const;

  // Marks along the line, thinned where they would crowd; the now diamond always kept.
  const placed = $derived.by(() => {
    const ms = [...time.marks].sort((a, b) => a.t - b.t).map((m) => ({ ...m, x: markAt(time, m.t) }));
    let last = -1;
    return ms.map((m) => {
      const named = m.kind !== "event" && (m.kind === "now" || m.x - last > 0.07);
      if (named) last = m.x;
      return { ...m, named };
    });
  });
</script>

<div class="timebar" role="group" aria-label="Time" data-frame-time data-at={time.at} data-read-only={time.readOnly ? "" : undefined} data-busy={time.busy ? "" : undefined}>
  <label class="date" data-unit={UNIT_WORDS[time.unit]} title="The time in view. Type another to go there.">
    <span class="sr">Time in view, {UNIT_WORDS[time.unit]}</span>
    <input type="text" inputmode="decimal" value={sayNumber(shown, 3, { upTo: 2 })} onchange={(e) => typed(e.currentTarget.value)} disabled={time.readOnly} data-frame-date aria-describedby="frame-date-words" />
    <span class="words" id="frame-date-words" data-frame-date-words title={frameDate(shown, time.unit)}>{UNIT_LINE[time.unit]}</span>
  </label>
  {#if !time.readOnly}
    <div class="deck">
      <button type="button" class="jog" aria-label="Back to the mark before{prev ? `: ${prev.label}` : ''}" title={prev ? `Back to ${prev.label}` : "Nothing earlier"} disabled={!prev} onclick={() => jog(-1)} data-jog="back">⏮</button>
      <button type="button" class="run" aria-pressed={running} aria-label={running ? "Stop" : "Run time"} title={running ? "Stop" : "Run time at this level's pace"} onclick={() => (running ? rest() : (running = true))} data-run>{running ? "⏸" : "▶"}</button>
      {#if time.paces?.length}
        <select class="pace" aria-label="Pace of Run" title="How fast Run plays" value={time.run} onchange={(e) => time.pace?.(Number(e.currentTarget.value))} data-run-pace>
          {#each time.paces as p (p.rate)}<option value={p.rate}>{p.label}</option>{/each}
        </select>
      {/if}
      <button type="button" class="jog" aria-label="On to the mark after{next ? `: ${next.label}` : ''}" title={next ? `On to ${next.label}` : "Nothing later"} disabled={!next} onclick={() => jog(1)} data-jog="on">⏭</button>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (the slider takes the arrow keys) -->
      <div class="shuttle" bind:this={track} role="slider" tabindex="0" aria-label="Shuttle: push to wind time, further is faster; let go to stop" aria-valuemin={-3} aria-valuemax={3} aria-valuenow={notch} aria-valuetext={notch === 0 ? "still" : `${notch < 0 ? "back" : "on"} at rate ${Math.abs(notch)}`} title="Push to wind time, further is faster; let go and it stops there" onpointerdown={grab} onpointermove={move} onpointerup={release} onpointercancel={release} onkeydown={key} onkeyup={release} onblur={release} data-shuttle={notch}>
        <span class="ticks" aria-hidden="true">«‹ · ›»</span>
        <span class="knob" style:left="{50 + push * 44}%" aria-hidden="true"></span>
      </div>
    </div>
  {/if}
  <div class="line" role="group" aria-label="Marks">
    <span class="rule" aria-hidden="true"></span>
    {#each placed as m (m.label + m.t)}
      <button type="button" class="mark {m.kind}" class:authored={m.authored} class:named={m.named} style:left="{m.x * 100}%" title="{m.label}: {frameDate(m.t, time.unit)}" aria-label="{m.label}, {frameDate(m.t, time.unit)}" disabled={time.readOnly} onclick={() => ((running = false), (winding = null), time.go(m.t))} data-mark-at={m.t}>
        <span class="dot" aria-hidden="true"></span>{#if m.named}<span class="label">{m.label}</span>{/if}
      </button>
    {/each}
    <span class="here" style:left="{markAt(time, shown) * 100}%" aria-hidden="true"></span>
  </div>
</div>

<style>
  .timebar {
    display: flex;
    align-items: center;
    gap: 10px 14px;
    min-height: 52px;
    padding: 4px 14px;
    box-sizing: border-box;
    color: var(--sse-ink);
    font-size: 13px;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .date {
    display: flex;
    align-items: baseline;
    gap: 6px;
    flex: 0 0 auto;
  }
  .date input {
    width: 4.5em;
    min-height: 36px;
    padding: 0 6px;
    font-family: var(--sse-font-display);
    font-size: 18px;
    color: var(--sse-ink);
    background: transparent;
    border: 0;
    border-bottom: var(--sse-line) dotted var(--sse-ink-muted);
    text-align: right;
  }
  .date input:disabled {
    border-bottom-color: transparent;
  }
  .words {
    color: var(--sse-ink-muted);
    white-space: nowrap;
  }
  .deck {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 0 0 auto;
  }
  .jog,
  .run {
    min-width: 40px;
    min-height: 40px;
    font: inherit;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    cursor: pointer;
  }
  .pace {
    height: 40px;
    font: inherit;
    color: inherit;
    background: transparent;
    border: 1px solid var(--sse-line, currentColor);
  }
  .jog:disabled {
    color: var(--sse-ink-faint);
    border-color: var(--sse-ink-faint);
    cursor: default;
  }
  .run[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .shuttle {
    position: relative;
    width: 120px;
    height: 40px;
    margin-left: 6px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: 20px;
    touch-action: none;
    cursor: ew-resize;
  }
  .shuttle:focus-visible {
    outline: 2px solid var(--sse-focus, var(--sse-accent));
    outline-offset: 2px;
  }
  .ticks {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--sse-ink-muted);
    letter-spacing: 0.3em;
    pointer-events: none;
  }
  .knob {
    position: absolute;
    top: 50%;
    width: 14px;
    height: 28px;
    margin: -14px 0 0 -7px;
    background: var(--sse-ink);
    border-radius: 7px;
    transition: left var(--sse-motion-quick, 120ms) var(--sse-ease, ease-out);
    pointer-events: none;
  }
  .line {
    position: relative;
    flex: 1 1 200px;
    min-width: 120px;
    height: 40px;
    margin: 0 8px;
  }
  .rule {
    position: absolute;
    left: 0;
    right: 0;
    top: 12px;
    border-top: var(--sse-line) solid var(--sse-ink);
  }
  .mark {
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 24px;
    min-height: 40px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--sse-ink-muted);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
  }
  .mark:disabled {
    cursor: default;
  }
  .dot {
    display: block;
    width: 1px;
    height: 12px;
    margin-top: 6px;
    background: var(--sse-ink);
  }
  .mark.event .dot {
    width: 7px;
    height: 7px;
    margin-top: 9px;
    border-radius: 50%;
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-ink);
  }
  .mark.authored .dot {
    background: var(--sse-accent);
    border-color: var(--sse-accent);
  }
  .mark.now .dot {
    width: 10px;
    height: 10px;
    margin-top: 7px;
    transform: rotate(45deg);
    background: var(--sse-accent);
  }
  .label {
    max-width: 9em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .here {
    position: absolute;
    top: 2px;
    height: 22px;
    border-left: 2px solid var(--sse-accent);
    pointer-events: none;
  }
  @media (max-width: 760px) {
    .timebar {
      flex-wrap: wrap;
      gap: 2px 8px;
      padding: 4px 10px 0;
    }
    /* The date and the deck share one row; the unit's long words are the date's own title and label. */
    .timebar:not([data-read-only]) .words {
      display: none;
    }
    .date {
      flex: 1 1 auto;
    }
    .date::after {
      content: attr(data-unit);
      color: var(--sse-ink-muted);
    }
    .timebar[data-read-only] .date::after {
      content: none;
    }
    .shuttle {
      width: 100px;
    }
    .line {
      flex-basis: calc(100% - 24px);
      margin: 0 12px;
    }
  }
</style>
