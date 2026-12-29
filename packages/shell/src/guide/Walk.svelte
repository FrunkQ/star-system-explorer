<!--
  A guided walk on the real app (GW1; top-level design 3.2 tours and 10 the animated guide). One step at a time: a
  caption of one or two sentences beside the control it is about, joined to it by a curved inked arrow; an inked
  pointer that shows the gesture once (a press, or a drag), then "Your turn"; and the step moves on by itself when the
  person has done it. Next, Back and Leave are always there and nothing is blocked: the layer takes no pointer events
  except on the caption itself. Under reduced motion the pointer is two still frames, where it starts and where it ends.

  Self-contained (Alex plans a UI refresh from separate components): it reads the walk, what is built, and a
  `GuideSeen` from the shell, finds controls on the page by their role and words (find.ts), and changes nothing
  itself. A step's place mark is opened through `goPlace`. The demonstration is drawn, not performed: the person does
  the real thing, so what the app shows afterwards is always the app's own answer.
-->
<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { GUIDE_PHONE_W, guideSteps, stepDone, type ViewRecord, type GuideDoc, type GuideSeen, type GuideStep } from "../../../ui-contract/src/index.ts";
  import { reducedMotion } from "../../../chart-grammar/src/index.ts";
  import { findTarget, panelOf, shows } from "./find.ts";

  let {
    guide,
    built,
    seen,
    goPlace,
    onend,
  }: {
    guide: GuideDoc;
    built: ReadonlySet<string>;
    seen: GuideSeen;
    goPlace?: (b: ViewRecord) => void;
    onend: (how: "done" | "left") => void;
  } = $props();

  // How long a missing control is waited for before the step says it is not on screen here.
  const LOST_MS = 25000;
  const steps: GuideStep[] = untrack(() => guideSteps(guide, built, typeof window !== "undefined" && window.innerWidth < GUIDE_PHONE_W));
  let at = $state(0);
  let finished = $state(false);
  const step = $derived(steps[at]!);
  /** "show": the pointer is demonstrating; "turn": the person's turn; "done": this step is done. */
  let phase = $state<"show" | "turn" | "done">("turn");
  let pressed = $state(false);
  let doneAtStart = $state(false);
  /** Between entering a step and knowing whether it was already done then: the done check waits, or a step done at
   * the start counted as done now and moved on by itself, so the Next it asks for skipped the step after it. */
  let entering = $state(true);
  let start: GuideSeen = untrack(() => ({ ...seen }));
  let tickN = $state(0);
  /** The gesture has been shown on this step; the control has been looked for a while and is not there. */
  let demoed = false;
  let lost = $state(false);
  // The control not there yet, but the screen may still be opening (a postcard takes ~10 s, landing sites ~20 s).
  let waiting = $state(false);
  /** How many times the gesture has been shown (on the page as data-walk-shown, for the browser test). */
  let shown = $state(0);
  let entered = 0;

  // The target, looked for a few times a second (the page changes under the walk), and its box every frame.
  let el = $state<HTMLElement | null>(null);
  let box = $state<{ x: number; y: number; w: number; h: number } | null>(null);
  let vw = $state(typeof window === "undefined" ? 1280 : window.innerWidth);
  let vh = $state(typeof window === "undefined" ? 800 : window.innerHeight);
  let capW = $state(320);
  let capH = $state(160);
  const phone = $derived(vw < GUIDE_PHONE_W);

  // A control brought into view in its panel stays in view when the panel's own contents move it: figures landing late
  // add a row above it (22 Dec 2026, CI: "Mars could…" came with the system read and pushed the strip's line under the
  // card's foot, so the drag the step asks for missed it). Scrolling it away is the person's own doing, and is left.
  let kept: { el: HTMLElement; panel: HTMLElement | null; top: number; h: number; ph: number; inView: boolean } | null = null;
  function keepInView(e: HTMLElement) {
    const panel = kept?.el === e ? kept.panel : panelOf(e);
    const read = () => {
      const r = e.getBoundingClientRect();
      const p = panel!.getBoundingClientRect();
      return { el: e, panel, top: r.top - p.top + panel!.scrollTop, h: r.height, ph: p.height, inView: r.top >= p.top - 1 && r.bottom <= p.bottom + 1 };
    };
    if (!panel) return void (kept = { el: e, panel, top: 0, h: 0, ph: 0, inView: false });
    let now = read();
    const was = kept?.el === e ? kept : null;
    if (was?.inView && !now.inView && (Math.abs(now.top - was.top) > 0.5 || Math.abs(now.h - was.h) > 0.5 || Math.abs(now.ph - was.ph) > 0.5)) {
      e.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      now = read();
    }
    kept = now;
  }

  // The layer is moved into an open modal dialog and back; `home` is the component's own node, which Svelte owns and
  // removes, so the layer is removed by hand when the walk ends wherever it is.
  let root: HTMLElement | undefined = $state();
  let homeEl: HTMLElement | undefined = $state();
  let home: HTMLElement | null = null;
  onMount(() => {
    home = homeEl ?? null;
    let raf = 0;
    const frame = () => {
      const e = el;
      if (e && e.isConnected) {
        keepInView(e);
        const r = e.getBoundingClientRect();
        if (!box || Math.abs(box.x - r.x) > 0.5 || Math.abs(box.y - r.y) > 0.5 || Math.abs(box.w - r.width) > 0.5 || Math.abs(box.h - r.height) > 0.5) box = { x: r.x, y: r.y, w: r.width, h: r.height };
      } else if (box) box = null;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const look = setInterval(() => {
      tickN++;
      const s = steps[at];
      const found = s?.target ? findTarget(s.target) : null;
      if (found !== el) {
        el?.removeAttribute("data-walk-target");
        el = found;
        found?.setAttribute("data-walk-target", "");
        // A control scrolled out of its panel is brought into view, so the arrow and the person can reach it.
        found?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      }
      // A modal dialog makes everything outside it inert, so the walk goes inside the open one, and back after.
      const modal = [...document.querySelectorAll("dialog[open]")].filter((d) => d.matches(":modal")).pop() ?? null;
      const host = modal ?? home;
      if (root && host && root.parentElement !== host) host.appendChild(root);
      // The control drawn late (a screen still opening): show the gesture once it is there.
      if (found && s && !demoed && phase === "turn" && gestureOf(s) !== "none") void demo();
      const gone = performance.now() - entered;
      if (!found && s?.target) ((waiting = gone > 2500), (lost = gone > LOST_MS));
      else if (found) ((lost = false), (waiting = false));
    }, 200);
    const size = () => ((vw = window.innerWidth), (vh = window.innerHeight));
    // A press on the step's control, seen before the control's own handler runs (capture), so a control that closes
    // itself still counts.
    // A pointerup is counted a moment later, after the click it makes: counted at once, the caption changes (Done.) and
    // can move over the control before the browser picks where a tap's click goes, so the control never gets it (4 Dec
    // 2026, a phone: +20 Gyr and Throw away tapped during the demonstration did nothing, yet the walk moved on).
    const press = (e: Event) => {
      const t = e.target as Node | null;
      if (!el || !t || !el.contains(t)) return;
      if (e.type === "pointerup") setTimeout(() => (pressed = true));
      else pressed = true;
    };
    window.addEventListener("resize", size);
    document.addEventListener("click", press, true);
    document.addEventListener("pointerup", press, true);
    document.addEventListener("contextmenu", press, true);
    return () => {
      cancelAnimationFrame(raf);
      el?.removeAttribute("data-walk-target");
      if (root && root.parentElement !== homeEl) root.remove();
      clearInterval(look);
      window.removeEventListener("resize", size);
      document.removeEventListener("click", press, true);
      document.removeEventListener("pointerup", press, true);
      document.removeEventListener("contextmenu", press, true);
    };
  });

  // Entering a step: open its place, find its control, then show the gesture once.
  async function enter(i: number) {
    entering = true;
    at = i;
    pressed = false;
    phase = "turn";
    stopDemo();
    demoed = false;
    lost = false;
    waiting = false;
    entered = performance.now();
    const s = steps[i]!;
    if (s.place && goPlace) goPlace(s.place);
    await tick();
    start = { ...seen };
    el?.removeAttribute("data-walk-target");
    el = s.target ? findTarget(s.target) : null;
    el?.setAttribute("data-walk-target", "");
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    // The caption is placed against the new control at once, not a frame later against the last step's.
    const r = el?.getBoundingClientRect();
    box = r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
    doneAtStart = stepDone(s, seen, start, false, (c) => shows(c));
    entering = false;
    if (doneAtStart) return void (phase = "done");
    if (el && gestureOf(s) !== "none") void demo();
  }
  onMount(() => void enter(0));

  // Done: every condition holds. A step that was already done when it began waits for Next; one done now moves on.
  $effect(() => {
    void tickN;
    const s = step;
    if (finished || entering || phase === "done" || !s) return;
    if (stepDone(s, seen, start, pressed, (c) => shows(c))) {
      phase = "done";
      stopDemo();
      const was = at;
      setTimeout(() => {
        if (at === was && !finished) next();
      }, 450);
    }
  });

  function next() {
    if (at + 1 < steps.length) void enter(at + 1);
    else ((finished = true), stopDemo());
  }
  function back() {
    if (finished) return void ((finished = false), void enter(at));
    if (at > 0) void enter(at - 1);
  }

  const gestureOf = (s: GuideStep) => s.gesture ?? (s.target ? "press" : "none");

  // The inked pointer: from the caption to the control, a press (a ring) or a drag along `drag`, then gone. Drawn only.
  let pointer: HTMLElement | undefined = $state();
  let ring: HTMLElement | undefined = $state();
  let anims: Animation[] = [];
  let still = $state<{ from: [number, number]; to: [number, number] } | null>(null);
  function stopDemo() {
    for (const a of anims) a.cancel();
    anims = [];
    still = null;
  }
  async function demo() {
    stopDemo();
    const s = steps[at]!;
    await tick();
    const e = el;
    if (!e) return;
    demoed = true;
    shown++;
    const r = e.getBoundingClientRect();
    const tx = r.x + r.width / 2;
    const ty = r.y + r.height / 2;
    const [dx, dy] = gestureOf(s) === "drag" ? (s.drag ?? [0, 0]) : [0, 0];
    if (reducedMotion() || !pointer || typeof pointer.animate !== "function") {
      // Two still frames: where the gesture starts and, for a drag, where it ends.
      still = { from: [tx, ty], to: [tx + dx, ty + dy] };
      phase = "turn";
      return;
    }
    phase = "show";
    const sx = cap.x + (cap.x + capW / 2 < tx ? capW : 0);
    const sy = cap.y + capH / 2;
    const at0 = `translate(${sx}px, ${sy}px)`;
    const atT = `translate(${tx}px, ${ty}px)`;
    const atD = `translate(${tx + dx}px, ${ty + dy}px)`;
    const travel = pointer.animate(
      [
        { transform: `${at0} scale(1)`, opacity: 0 },
        { transform: `${at0} scale(1)`, opacity: 1, offset: 0.1 },
        { transform: `${atT} scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `${atT} scale(0.82)`, opacity: 1, offset: 0.62 },
        ...(dx || dy ? [{ transform: `${atD} scale(0.82)`, opacity: 1, offset: 0.9 }] : [{ transform: `${atT} scale(1)`, opacity: 1, offset: 0.7 }]),
        { transform: `${dx || dy ? atD : atT} scale(1)`, opacity: 0 },
      ],
      { duration: dx || dy ? 2200 : 1500, easing: "ease-out", fill: "none" },
    );
    anims.push(travel);
    if (ring && typeof ring.animate === "function")
      anims.push(
        ring.animate(
          [
            { transform: `${atT} scale(0.3)`, opacity: 0 },
            { transform: `${atT} scale(0.3)`, opacity: 0.9, offset: 0.58 },
            { transform: `${atT} scale(1.4)`, opacity: 0, offset: 0.8 },
            { transform: `${atT} scale(1.4)`, opacity: 0 },
          ],
          { duration: dx || dy ? 2200 : 1500, easing: "ease-out", fill: "none" },
        ),
      );
    try {
      await travel.finished;
    } catch {
      return; // stopped: the person did it, or moved on
    }
    if (phase === "show") phase = "turn";
  }

  // Where the caption sits: beside the control (right, left, below, above, whichever fits), kept on the screen; on a
  // phone, a sheet at the foot. Without a control, at the foot of the stage.
  const GAP = 28;
  const cap = $derived.by(() => {
    // On a phone the sheet sits at the foot, or just above the control when the control is where the sheet would be.
    if (phone) return box && box.y + box.h > vh - capH - 16 ? { x: 8, y: Math.max(8, box.y - capH - 16) } : { x: 8, y: vh - capH - 8 };
    const b = box;
    if (!b) return { x: Math.max(8, (vw - capW) / 2), y: vh - capH - 72 };
    const clampY = (y: number) => Math.min(Math.max(8, y), vh - capH - 8);
    const clampX = (x: number) => Math.min(Math.max(8, x), vw - capW - 8);
    if (b.x + b.w + GAP + capW <= vw - 8) return { x: b.x + b.w + GAP, y: clampY(b.y + b.h / 2 - capH / 2) };
    if (b.x - GAP - capW >= 8) return { x: b.x - GAP - capW, y: clampY(b.y + b.h / 2 - capH / 2) };
    if (b.y + b.h + GAP + capH <= vh - 8) return { x: clampX(b.x + b.w / 2 - capW / 2), y: b.y + b.h + GAP };
    return { x: clampX(b.x + b.w / 2 - capW / 2), y: Math.max(8, b.y - GAP - capH) };
  });

  // How many of the caption's own slides (left, top) are running.
  let slides = $state(0);
  const slid = (by: number) => (e: TransitionEvent) => void (e.target === e.currentTarget && (slides = Math.max(0, slides + by)));

  // The curved inked arrow from the caption's nearest edge to the control's.
  const arrow = $derived.by(() => {
    const b = box;
    if (!b || finished) return null;
    const cx = cap.x + capW / 2;
    const cy = cap.y + capH / 2;
    const tx = b.x + b.w / 2;
    const ty = b.y + b.h / 2;
    // Start on the caption's edge facing the control; end just outside the control's box.
    const sx = Math.abs(tx - cx) * capH > Math.abs(ty - cy) * capW ? (tx > cx ? cap.x + capW : cap.x) : Math.min(Math.max(tx, cap.x + 12), cap.x + capW - 12);
    const sy = Math.abs(tx - cx) * capH > Math.abs(ty - cy) * capW ? Math.min(Math.max(ty, cap.y + 12), cap.y + capH - 12) : ty > cy ? cap.y + capH : cap.y;
    const ex = tx < b.x - 6 ? b.x - 6 : tx > b.x + b.w + 6 ? b.x + b.w + 6 : Math.min(Math.max(sx, b.x - 6), b.x + b.w + 6);
    const ey = sy < b.y ? b.y - 6 : sy > b.y + b.h ? b.y + b.h + 6 : Math.min(Math.max(sy, b.y - 6), b.y + b.h + 6);
    const mx = (sx + ex) / 2;
    const my = (sy + ey) / 2;
    const len = Math.hypot(ex - sx, ey - sy) || 1;
    // Bend to one side by a fifth of the length, the way a hand draws it.
    const bend = Math.min(60, len / 5);
    const qx = mx + ((ey - sy) / len) * bend;
    const qy = my - ((ex - sx) / len) * bend;
    if (len < 10) return null;
    return { d: `M ${sx} ${sy} Q ${qx} ${qy} ${ex} ${ey}` };
  });

  const turnWords = $derived(step?.turn ?? (step?.done ? "Your turn." : ""));
</script>

<div class="guide-walk-home" bind:this={homeEl}>
<div class="guide-walk" bind:this={root} data-walk={guide.id} data-walk-step={finished ? "end" : step?.id} data-walk-phase={finished ? "end" : phase} data-walk-auto={!finished && phase === "done" && !doneAtStart ? "" : undefined} data-walk-shown={shown} aria-live="polite">
  <svg class="ink" width={vw} height={vh} aria-hidden="true">
    <defs>
      <marker id="walk-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
        <path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </marker>
    </defs>
    {#if box && !finished}<rect class="mark" x={box.x - 4} y={box.y - 4} width={box.w + 8} height={box.h + 8} rx="3" />{/if}
    {#if arrow}<path class="arrow" d={arrow.d} marker-end="url(#walk-head)" />{/if}
    {#if still && !finished}
      <circle class="still" cx={still.from[0]} cy={still.from[1]} r="10" />
      {#if still.to[0] !== still.from[0] || still.to[1] !== still.from[1]}
        <path class="still-path" d="M {still.from[0]} {still.from[1]} L {still.to[0]} {still.to[1]}" marker-end="url(#walk-head)" />
        <circle class="still" cx={still.to[0]} cy={still.to[1]} r="10" />
      {/if}
    {/if}
  </svg>
  <span class="ring" bind:this={ring} aria-hidden="true"></span>
  <span class="pointer" bind:this={pointer} aria-hidden="true">
    <svg width="22" height="26" viewBox="0 0 22 26"><path d="M 2 2 L 2 20 L 7 15.5 L 10.5 23.5 L 14 22 L 10.5 14 L 17 14 Z" /></svg>
  </span>

  <div class="caption" class:sheet={phone} class:sliding={slides > 0} ontransitionrun={slid(1)} ontransitionend={slid(-1)} ontransitioncancel={slid(-1)} role="dialog" aria-modal="false" aria-label="Walk: {guide.title}" style="left: {cap.x}px; top: {cap.y}px" bind:clientWidth={capW} bind:clientHeight={capH} data-walk-caption>
    <p class="head"><span class="title">{guide.title}</span><span class="count">{finished ? "Done" : `${at + 1} of ${steps.length}`}</span></p>
    {#if finished}
      <p class="say" data-walk-end>{guide.end ?? "That is the walk. Everything you just did is still there to use."}</p>
      <div class="row">
        <button type="button" class="quiet" onclick={back}>‹ Back</button>
        <button type="button" class="go" data-walk-finish onclick={() => onend("done")}>Done</button>
      </div>
    {:else}
      <p class="say">{step.caption}</p>
      {#if step.target && !el && lost}<p class="lost" data-walk-lost>It isn't on screen here. Next moves on.</p>
      {:else if step.target && !el && waiting}<p class="lost" data-walk-waiting>Still opening: it will be here in a moment.</p>
      {:else if phase === "done"}<p class="turn done" data-walk-done>{doneAtStart ? "Done already." : "Done."}</p>
      {:else if phase === "turn" && turnWords}<p class="turn" data-walk-turn>{turnWords}</p>{/if}
      <div class="row">
        <button type="button" class="quiet" disabled={at === 0} onclick={back}>‹ Back</button>
        {#if step.target && el && gestureOf(step) !== "none" && phase !== "done"}<button type="button" class="quiet" data-walk-replay onclick={() => void demo()}>Show me again</button>{/if}
        <button type="button" class:go={phase === "done" || !step.done} class="next" data-walk-next onclick={next}>{at + 1 < steps.length ? "Next ›" : "Finish ›"}</button>
        <button type="button" class="quiet leave" data-walk-leave onclick={() => onend("left")}>Leave</button>
      </div>
    {/if}
  </div>
</div>
</div>

<style>
  .guide-walk-home {
    display: contents;
  }
  .guide-walk {
    position: fixed;
    inset: 0;
    z-index: 60;
    pointer-events: none;
    color: var(--sse-accent);
  }
  .ink {
    position: absolute;
    inset: 0;
    overflow: visible;
  }
  .mark {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-dasharray: 5 4;
  }
  .arrow,
  .still-path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
  }
  .still-path {
    stroke-dasharray: 4 4;
  }
  .still {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
  }
  .pointer,
  .ring {
    position: absolute;
    left: 0;
    top: 0;
    opacity: 0;
    will-change: transform, opacity;
  }
  .pointer svg {
    display: block;
    fill: var(--sse-ground);
    stroke: var(--sse-ink);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
  .ring {
    width: 40px;
    height: 40px;
    margin: -20px 0 0 -20px;
    border: 1.5px solid currentColor;
    border-radius: 50%;
  }
  .caption {
    position: absolute;
    box-sizing: border-box;
    width: min(340px, calc(100vw - 16px));
    pointer-events: auto;
    background: var(--sse-ground-raised, var(--sse-ground));
    color: var(--sse-ink);
    border: 1px solid var(--sse-ink);
    box-shadow: var(--sse-card-shadow);
    padding: 10px 12px 10px;
    font-family: var(--sse-font-body);
    font-size: 14px;
    line-height: 1.4;
    transition:
      left 200ms ease-out,
      top 200ms ease-out;
  }
  /* Sliding to a control it can cross it, and took the press meant for it (29 Dec 2026, CI: Drop into the jungle's
     right-click on Ixora). Its buttons still answer: beside a control that keeps moving, it slides all the time. */
  .caption.sliding {
    pointer-events: none;
  }
  .caption.sliding button {
    pointer-events: auto;
  }
  /* A phone's sheet jumps to its place, never slides: sliding up from the foot to above the next step's control, it
     crossed the control for 200 ms and took a tap meant for it (4 Dec 2026, CI: Age the Sun's +20 Gyr tapped as its step
     began went to the caption). */
  .caption.sheet {
    width: calc(100vw - 16px);
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .caption {
      transition: none;
    }
  }
  .head {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    margin: 0 0 6px;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .title {
    color: var(--sse-accent);
  }
  .say {
    margin: 0;
  }
  .turn,
  .lost {
    margin: 6px 0 0;
    font-weight: 600;
    color: var(--sse-accent);
  }
  .lost {
    font-weight: 400;
    color: var(--sse-ink-muted);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
    align-items: center;
  }
  .row button {
    font: inherit;
    font-size: 13px;
    padding: 3px 9px;
    border: 1px solid var(--sse-line);
    background: transparent;
    color: var(--sse-ink);
    border-radius: var(--sse-radius, 2px);
    cursor: pointer;
  }
  .row button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .row button:not(:disabled):hover {
    border-color: var(--sse-ink);
  }
  .row button.go {
    background: var(--sse-ink);
    color: var(--sse-ground);
    border-color: var(--sse-ink);
  }
  .row .leave {
    margin-left: auto;
  }
</style>
