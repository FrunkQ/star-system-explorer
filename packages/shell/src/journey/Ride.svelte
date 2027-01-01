<!--
  The ride (travelogues TL3, design SSE4-travelogues-design.md section 3): a postcard that shows a ship's route and
  arrives "along the route" sweeps the date of the screen in front from the route's first second to its last, stopping
  at the flight log's own events with their words and source marks. The Grand Zoom's player shape (Journey.svelte): the
  line across the top is the progress bar (the route's dates, a tick per event), Go on (Space or Enter) leaves a stop,
  Back up returns to the one before, Escape leaves. The chart room stays in front and draws everything: the ship where
  the kernel puts it at each date, its track, the Flight HUD. A ride moves only this screen's date, never the campaign's
  clock (Alex 13 Dec 2026, question 7); the ride's own time is the picture time (CLK4), so it films frame by frame.
-->
<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { SpeedMark } from "../../../chart-grammar/src/index.ts";
  import { journeyHold, pictureFrame, rideAt, ridePlan, rideSpeed, routeSpan, sayNumber, stopBefore, stopCaption, undrawnAt, type Approach, type RidePlan, type RouteRef, type Track, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    session,
    route,
    system,
    name,
    approach = {},
    start = false,
    ready = true,
    from_s,
    setDate,
    dateWords,
    nameOf = (id) => id,
    onpick,
    onmoving,
    onclose,
    onend,
  }: {
    session: ViewSession;
    route: RouteRef;
    /** The system the ship flies in (its address), as the chart asks the flight door. */
    system: string;
    /** What the ride is of, for its line. */
    name: string;
    approach?: Approach;
    /** Go at once (after a zoom: the zoom's last Go on started the ride). */
    start?: boolean;
    /** The view has come to where the ride is seen from: one that goes at once waits for it, a while. */
    ready?: boolean;
    /** The screen's date when the ride opens, seconds from the universe's present: the route's start when it names none. */
    from_s: number;
    /** Put the screen's date (seconds from the universe's present); never the campaign's clock. */
    setDate: (at_s: number) => void;
    dateWords: (at_s: number) => string;
    /** What another craft on the route is called (a stage let go), from its id in the log. */
    nameOf?: (construct: string) => string;
    /** Make the view in front the postcard's picture, and where it opens; what to say of it. */
    onpick?: () => string;
    /** Whether the date is running now, so that what can wait (the sky filling in) does not hold the ship's picture back. */
    onmoving?: (is: boolean) => void;
    onclose: () => void;
    /** The ride has come to its end. */
    onend?: () => void;
  } = $props();

  let picked = $state<{ words: string; at_s: number } | null>(null);

  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let plan = $state.raw<RidePlan | null>(null);
  let gaps = $state.raw<Track["gaps"]>([]);
  let failed = $state<string | null>(null);

  // The route's events from the kernel's track of it. A pack's log is held around the date shown (ships-feed), so the
  // first asks may find it not held yet: ask again for a while before saying so.
  async function read() {
    if (!session.flightTrack) return void (failed = "This screen has no flight door, so the route cannot be ridden.");
    let last = "";
    for (let i = 0; i < 40; i++) {
      const at = route.from_s ?? from_s;
      const r = await session.flightTrack({ construct: route.ship, at_s: Math.round(at), ...(route.from_s !== undefined ? { from_s: route.from_s } : {}), ...(route.to_s !== undefined ? { to_s: route.to_s } : {}), system, points: 8 });
      if (r.ok) {
        const span = routeSpan(route, r.track);
        if (!span) return void (failed = "The route has no dates to ride.");
        const p = ridePlan({ ship: route.ship, ...span, events: r.track.marks.map((m) => (m.kind === "split" || m.kind === "join" ? { ...m, words: m.words.replace(/[\w:/@.-]+[\w]/g, nameOf) } : m)), approach, reduced_motion: reduced });
        if (!p.ok) return void (failed = `The route cannot be ridden: ${p.why}.`);
        gaps = r.track.gaps;
        plan = p.plan;
        return;
      }
      last = r.message;
      await new Promise((ok) => setTimeout(ok, 500));
    }
    failed = `The route's flight log could not be read: ${last}`;
  }
  void read();

  let t = $state(0);
  let released = $state(0);
  let playing = $state(true);
  let raf = () => {};
  let last = 0;
  function tick(now: number) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    if (plan && playing) t = journeyHold(plan, t + dt, released);
    last = now;
    raf = pictureFrame(tick);
  }
  raf = pictureFrame(tick);
  onDestroy(() => raf());

  const frame = $derived(plan ? rideAt(plan, t) : null);
  // The screen's date follows the ride (a whole second's change at least, so a rest asks nothing more of the kernel).
  let put: number | null = null;
  $effect(() => {
    const s = frame ? Math.round(frame.at_s) : null;
    if (s === null || s === put) return;
    put = s;
    untrack(() => setDate(s));
  });
  // After a zoom the ride goes at once: its start is released as the zoom's last Go on.
  let started = false;
  const READY_MOST_MS = 40_000;
  let waited = $state(false);
  const patience = setTimeout(() => (waited = true), READY_MOST_MS);
  onDestroy(() => clearTimeout(patience));
  $effect(() => {
    if (!plan || started || (start && !ready && !waited)) return;
    started = true;
    if (start) untrack(() => (released = 1));
  });

  const waits = $derived(plan ? plan.stops.filter((s) => s.hold_s === null) : []);
  const atStop = $derived(!!frame?.stop && frame.stop.hold_s === null && released <= waits.indexOf(frame.stop));
  const done = $derived(!!frame?.done);
  $effect(() => {
    if (done) untrack(() => onend?.());
  });
  const runs = $derived(!!frame?.moving && playing);
  $effect(() => onmoving?.(runs));
  onDestroy(() => onmoving?.(false));
  function goOn() {
    if (!plan) return;
    if (done) return void ((t = 0), (released = 0), (playing = true));
    if (atStop) released += 1;
    playing = true;
  }
  function backUp() {
    if (!plan) return;
    const b = stopBefore(plan, t);
    t = b.t;
    released = b.released;
  }
  // The ride waits where the picture was picked, so what was picked is what is still in front; Go on carries on.
  function pick() {
    if (!frame || !onpick) return;
    playing = false;
    picked = { words: onpick(), at_s: frame.at_s };
  }
  function key(e: KeyboardEvent) {
    if (e.key === "Escape") return void (e.preventDefault(), onclose());
    if (e.key === " " || e.key === "Enter") {
      if ((e.target as HTMLElement).closest("button, input, select, textarea")) return;
      e.preventDefault();
      goOn();
    }
  }
  const caption = $derived(frame && frame.hud !== false ? stopCaption(frame, frame.words) : "");
  const undrawn = $derived(!!plan && !!frame && !frame.done && frame.hud !== false && undrawnAt(gaps, frame.at_s));
  const tickAt = (s: number) => (plan ? `${(100 * (s - plan.from_s)) / (plan.to_s - plan.from_s)}%` : "0%");
  const stopNo = $derived(frame?.stop ? frame.stop.index : null);
</script>

<svelte:window onkeydown={key} />

<section class="ride" aria-label="Riding the route of {name}" data-ride={route.ship} data-ride-t={sayNumber(t, 3, { decimals: 2 })} data-ride-at={frame ? Math.round(frame.at_s) : ""} data-ride-stop={stopNo ?? ""} data-ride-stops={plan?.stops.length ?? ""} data-ride-done={done ? "" : undefined}>
  <nav class="line" aria-label="Where the ride is">
    <span class="what">{name}</span>
    <div class="way">
      {#if failed}<p class="said" role="status" data-ride-failed>{failed}</p>{:else if caption}<p class="said" role="status" data-ride-caption>{caption}</p>{/if}
      {#if picked && picked.at_s === frame?.at_s}<p class="said" role="status" data-ride-picked>{picked.words}</p>{/if}
      {#if undrawn}<p class="said" role="status" data-ride-undrawn>Not drawn here: the log tells this stretch in words.</p>{/if}
      <span class="track" role="progressbar" aria-label="Along the route" aria-valuemin="0" aria-valuemax="100" aria-valuenow={frame ? Math.round(frame.along * 100) : 0}>
        {#if plan}
          {#each plan.events as e}<span class="tick" style:left={tickAt(e.at_s)} title={stopCaption({ events: [e] }, "captions")} data-ride-event={e.kind}></span>{/each}
          <span class="now" style:left={frame ? `${frame.along * 100}%` : "0%"}></span>
        {/if}
      </span>
    </div>
    {#if plan && playing}<SpeedMark rate={rideSpeed(plan, t)} inline />{/if}
    <span class="date" data-ride-date>{frame ? dateWords(frame.at_s) : failed ? "" : "Reading the route…"}</span>
    <button type="button" class="quiet" onclick={backUp} disabled={!plan} data-ride-back>Back up</button>
    <button type="button" class="go" onclick={goOn} disabled={!plan} data-ride-go>{!plan ? "Reading…" : done ? "Again" : atStop ? (t === 0 ? "Ride" : "Go on") : playing ? "Riding…" : "Go on"}</button>
    {#if onpick}<button type="button" class="quiet" onclick={pick} disabled={!plan} title="The postcard shows this view, and a press on it opens here" data-ride-pick>Use as its picture</button>{/if}
    <button type="button" class="quiet" onclick={onclose} aria-label="Leave the ride" data-ride-leave>Leave</button>
  </nav>
</section>

<style>
  .ride {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 60;
    color: var(--sse-ink);
    pointer-events: none;
  }
  .line {
    pointer-events: auto;
    background: var(--sse-ground);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--sse-rule);
  }
  .what {
    font-weight: 600;
  }
  /* What is said stands in the band, over the line: a box under it lay on the view's own buttons. */
  .way {
    flex: 1;
    min-width: 160px;
  }
  .track {
    display: block;
    position: relative;
    height: 18px;
    border-bottom: 2px solid var(--sse-ink-muted, var(--sse-ink));
  }
  .tick {
    position: absolute;
    bottom: -2px;
    width: 2px;
    height: 10px;
    margin-left: -1px;
    background: var(--sse-ink);
  }
  .now {
    position: absolute;
    bottom: -6px;
    width: 10px;
    height: 10px;
    margin-left: -5px;
    border-radius: 50%;
    background: var(--sse-accent);
  }
  .date {
    font-variant-numeric: tabular-nums;
  }
  .go,
  .quiet {
    font: inherit;
    min-height: 34px;
    padding: 0 12px;
    border: 1px solid var(--sse-ink);
    cursor: pointer;
  }
  .go {
    background: var(--sse-accent);
    border-color: var(--sse-accent);
    color: var(--sse-ground);
  }
  .quiet {
    background: transparent;
    color: var(--sse-ink);
  }
  button:disabled {
    cursor: default;
    opacity: 0.6;
  }
  .said {
    margin: 0;
    font-size: 13px;
    line-height: 1.25;
  }
</style>
