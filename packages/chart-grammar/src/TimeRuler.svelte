<!--
  The time ruler: always present, and the system's history. One ruler from
  the Big Bang to hours (U11): it shows a window of the span that zooms
  (wheel, the − and + buttons, or the Show list) and changes register as it
  goes, from billions of years to calendar dates and hours. Events sit below
  the line, authored edits are inked in the accent, the time being viewed is
  a heavy accent stroke, and the campaign's own "now" is a stamped marker.
  Viewing another time never moves the campaign's now; "Make this now" does.
  While the view is at the campaign's now, stepping and playing move both:
  time passes in the campaign. The track itself (pointer or keyboard) only
  looks: arrows 1 % of the window, Page Up/Down 10 %, Home/End, + and − zoom.
-->
<script lang="ts">
  import { tick, untrack } from "svelte";
  import { fraction, keyStep, labelRows, type RulerEvent } from "./ruler.ts";
  import { motionMs } from "./motion.ts";
  import { constant, drawn, pictureFrame, pictureNow, pictureTime, type StarSpan } from "../../ui-contract/src/index.ts";
  import { around, between, calendarTicks, dateWords, defaultCalendar, readDate, spanWords, stepCount, steps, stepWords, timeWords, zoom, type Calendar, type RulerWindow } from "./calendar.ts";
  import { formatYears } from "./ruler.ts";
  import { ageClock, ageWords, bornWords, dateFrom, deathWords, timeLead, universeTicks, universeWindow, universeWords, type AgeOf } from "./clocks.ts";

  let {
    from,
    to,
    now,
    campaignNow,
    nowS,
    campaignNowS,
    calendar,
    events = [],
    label = "Time",
    of,
    bigBang,
    span_of = null,
    onuniverse,
    onchange,
    onmakenow,
    onrate,
    note,
    opens,
    onspan,
    ondate,
  }: {
    from: number;
    to: number;
    now: number;
    /** The campaign's own now; without it the ruler is a plain history slider. */
    campaignNow?: number;
    /**
     * The same two times in whole seconds on the session clock's axis (TP3), when the caller has them: the readouts
     * then say the date from the seconds exactly, as the Play desk's clock does, so the two never differ by a minute.
     */
    nowS?: bigint;
    campaignNowS?: bigint;
    calendar?: Calendar;
    events?: RulerEvent[];
    label?: string;
    /** Whose age the ruler's years are: the system's stars, by name. */
    of?: AgeOf;
    /** Where the Big Bang falls on the ruler's years (before the star's birth, so below 0), when the birth is known: the ruler then zooms out once more, to the universe's whole age. */
    bigBang?: number;
    /** The star's span on that line, once read: its system's settling and each star's death. */
    span_of?: StarSpan | null;
    /** The ruler was zoomed out to the universe: read the span now, not before. */
    onuniverse?: () => void;
    onchange?: (yr: number) => void;
    onmakenow?: (yr: number) => void;
    /** How fast time passes while playing, years per real second (0 when stopped): the picture's clock runs at it (CLK1). */
    onrate?: (yr_per_s: number) => void;
    /** A caveat shown while the window is in human time (under 10,000 years). */
    note?: string;
    /**
     * The span the ruler opens on (top-level design 12.1, by desk and level): a length of time around the time in view,
     * one of the Show list's ids ("week"), or null for the whole history. Applied when `key` changes (a desk or level switch), not on every new span, so a
     * zoom is never re-centred. With it, "Whole life ›" shows beside a narrower window.
     */
    opens?: { key: string; span: number | string | null };
    /** The GM changed the span (zoom, Show, Whole life ›): its length, or null for the whole history, to remember. */
    onspan?: (span: number | null) => void;
    /**
     * Look at a date the GM typed (the shell's `date` command, through its one door): why not, in words, or null when it
     * went. With it, the readout is pressed to type a date.
     */
    ondate?: (text: string) => Promise<string | null>;
  } = $props();

  const cal = $derived(calendar ?? defaultCalendar(campaignNow ?? now));
  const bounds = $derived({ from, to });
  let win = $state<RulerWindow | null>(null);
  // One step out past the star's whole life (Alex, 28 Dec 2026): the universe from the Big Bang to today, with the star's
  // years so far along it. Only its own window: nothing before the star's birth can be looked at, so a press there goes to it.
  let wide = $state(false);
  const universe = $derived(wide && bigBang !== undefined && bigBang < 0);
  // The window follows the bounds until the GM zooms; it is clamped if the span shrinks.
  const wt = $derived.by((): RulerWindow => {
    if (universe) return universeWindow(bigBang!, Math.max(now, campaignNow ?? now), span_of?.deaths.map((d) => d.at_yr));
    if (!win) return { from, to };
    const span = Math.min(win.to - win.from, to - from);
    const f = Math.min(Math.max(from, win.from), to - span);
    return { from: f, to: f + span };
  });
  // What is drawn: the target window, or a glide towards it after a button,
  // key or Show (the wheel is continuous already). Readout, register and
  // stepping always use the target, so nothing waits on the motion.
  let anim = $state<RulerWindow | null>(null);
  const w = $derived(anim ?? wt);
  const span = $derived(wt.to - wt.from);
  let glideRaf = 0;
  function glide(next: RulerWindow | null, remember = true, out = false) {
    const prev = w;
    win = next;
    wide = out;
    if (remember) said();
    const target = wt;
    cancelAnimationFrame(glideRaf);
    anim = null;
    const ms = motionMs(track ?? null);
    if (ms <= 0 || (prev.from === target.from && prev.to === target.to)) return;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      anim = k >= 1 ? null : between(prev, target, 1 - Math.pow(1 - k, 3));
      if (k < 1) glideRaf = requestAnimationFrame(step);
    };
    glideRaf = requestAnimationFrame(step);
  }
  $effect(() => () => cancelAnimationFrame(glideRaf));
  const full = $derived(!universe && span >= (to - from) * 0.999);
  /** The universe is one more step out from the whole life, where the star's birth is known. */
  const canWiden = $derived(!universe && bigBang !== undefined && bigBang < 0);
  const widen = () => glide(null, false, true);
  $effect(() => {
    if (universe) untrack(() => onuniverse?.());
  });

  let width = $state(0);
  let track: HTMLDivElement | undefined = $state();
  // Compact leaves the track more room than it had (a smaller date, less padding: some 40 to 90 px), so it is left only
  // when the track has clearly room for both. One edge for in and out flipped the bar's height on every frame at a window
  // 1100 wide, and the buttons over it could not be pressed (31 Dec 2026).
  let wasCompact = false;
  const compact = $derived((wasCompact = width > 0 && width < (wasCompact ? 620 : 520)));
  const tk = $derived(universe ? universeTicks(w, bigBang!, compact ? 4 : 8) : calendarTicks(w.from, w.to, cal, compact ? 4 : 8));
  const pct = (yr: number) => `${drawn(fraction(yr, w.from, w.to) * 100, 3)}%`;
  const inView = (yr: number) => yr >= w.from && yr <= w.to;

  const shown = $derived(events.filter((e) => inView(e.at_yr)));
  const labelled = $derived.by(() => {
    const sorted = shown.filter((e) => e.tone !== "authored").sort((a, b) => a.at_yr - b.at_yr);
    const rows = labelRows(sorted, w.from, w.to, width || 800);
    return sorted.map((e, i) => ({ ...e, row: rows[i]! }));
  });
  const authored = $derived(shown.filter((e) => e.tone === "authored"));

  const linked = $derived(campaignNow !== undefined && Math.abs(now - campaignNow) <= Math.max(1e-6, Math.abs(now) * 1e-15));
  function set(yr: number, moveCampaign = false) {
    const v = Math.min(to, Math.max(from, yr));
    if (v !== now) onchange?.(v);
    if (moveCampaign && campaignNow !== undefined && v !== campaignNow) onmakenow?.(v);
    // Keep the viewed time on screen.
    if (win && !inView(v)) win = around(v, span, bounds);
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "+" || e.key === "=") return void (e.preventDefault(), zoomBy(0.5, now));
    if (e.key === "-" || e.key === "_") return void (e.preventDefault(), zoomBy(2, now));
    const v = keyStep(e.key, now, wt.from, wt.to);
    if (v === null) return;
    e.preventDefault();
    // keyStep rounds to whole years; inside a human window keep the fraction.
    const step = span < 1e4 ? { ArrowRight: 0.01, ArrowUp: 0.01, ArrowLeft: -0.01, ArrowDown: -0.01, PageUp: 0.1, PageDown: -0.1 }[e.key] : undefined;
    set(step !== undefined ? now + span * step : v);
  }

  function at(e: PointerEvent | WheelEvent): number {
    const r = track!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const t = w.from + f * (w.to - w.from);
    return span > 1e4 ? Math.round(t) : t;
  }
  function onpointerdown(e: PointerEvent) {
    track!.setPointerCapture(e.pointerId);
    track!.focus();
    set(at(e));
  }
  function onpointermove(e: PointerEvent) {
    if (track!.hasPointerCapture(e.pointerId)) set(at(e));
  }
  function zoomBy(factor: number, about: number, smooth = true) {
    // Out from the whole life is the universe; in from the universe is the whole life.
    if (universe) return void (factor < 1 && glide(null));
    if (full && factor > 1) return void (canWiden && widen());
    const next = zoom(wt, factor, about, bounds);
    if (smooth) glide(next);
    else ((anim = null), (win = next), said());
  }
  /** Tell the shell the span the GM chose, as a length (a difference of times), or null for the whole history. */
  function said() {
    onspan?.(full ? null : span);
  }
  // The opening span, once per key (a desk or level switch).
  let openedKey: string | null = null;
  $effect(() => {
    const o = opens;
    if (!o || o.key === openedKey) return;
    untrack(() => {
      openedKey = o.key;
      const len = typeof o.span === "string" ? SHOWS.find((x) => x.id === o.span)?.span : o.span;
      // At once, not a glide: the desk or level changed the whole screen, and the ruler arrives with it.
      cancelAnimationFrame(glideRaf);
      anim = null;
      wide = false;
      win = len === null || len === undefined || !(len > 0) || len === Infinity ? null : around(now, len, bounds);
    });
  });
  // The time in view can move from outside the ruler: the Sol door opens on today, a jump of tens of millions of years
  // from the system before; a campaign's now set elsewhere. When it leaves the window, the window goes with it at its
  // span, at once, as the ruler's own moves keep it on screen (set). A time still inside the window moves nothing, so a
  // zoom or a step is never re-centred.
  $effect(() => {
    const v = now;
    untrack(() => {
      if (!win || (v >= wt.from && v <= wt.to)) return;
      cancelAnimationFrame(glideRaf);
      anim = null;
      win = around(v, span, bounds);
    });
  });
  // Wheel zoom about the pointer (non-passive, so the page does not scroll).
  $effect(() => {
    const el = track;
    if (!el) return;
    const h = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      zoomBy(Math.pow(1.0015, e.deltaY), at(e), false);
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  });

  // "Show": windows around the time being viewed.
  const DAY = $derived(cal.day_s / constant("yr_julian"));
  const SHOWS = $derived([
    ...(bigBang !== undefined && bigBang < 0 ? [{ id: "universe", label: "Age of the universe", span: Infinity }] : []),
    { id: "all", label: "Whole history", span: Infinity },
    { id: "myr", label: "10 million years", span: 1e7 },
    { id: "kyr", label: "1,000 years", span: 1e3 },
    { id: "decade", label: "10 years", span: (10 * cal.year_days * cal.day_s) / constant("yr_julian") },
    { id: "year", label: "A year", span: (cal.year_days * cal.day_s) / constant("yr_julian") },
    { id: "month", label: "A month", span: 30 * DAY },
    { id: "week", label: "A week", span: 7 * DAY },
    { id: "day", label: "A day", span: DAY },
  ]);
  function show(id: string) {
    const s = SHOWS.find((x) => x.id === id);
    if (!s) return;
    if (id === "universe") return void widen();
    glide(s.span === Infinity ? null : around(now, s.span, bounds));
  }

  // Stepping and playing.
  const STEPS = $derived(steps(cal));
  let stepId = $state("day");
  const stepUnit = $derived(STEPS.find((s) => s.id === stepId) ?? STEPS[1]!);
  /** How many of the unit one step is (issue 1282: six months at a time); the back, forward and play buttons all use it. */
  let stepN = $state<number | null>(1);
  const stepMany = $derived(stepCount(stepN));
  const stepYr = $derived(stepUnit.yr * stepMany);
  const stepSaid = $derived(stepWords(stepUnit, stepMany));
  let playing = $state(false);
  /**
   * Play, and make the time passing visible: when the window is far wider than the step (a day a second on the whole
   * of history moves nothing you can see), the ruler first closes in on the smallest "Show" window that holds about
   * thirty steps, so the readout and the marker move. The GM can zoom out again while it plays.
   */
  function play() {
    if (span > stepYr * 600) {
      const fit = SHOWS.filter((x) => x.span !== Infinity && x.span >= stepYr * 30).sort((a, b) => a.span - b.span)[0];
      if (fit && fit.span < span) glide(around(now, fit.span, bounds), false);
    }
    playing = true;
  }
  // The picture's clock (CLK1) runs at the rate play moves the time, and stops with it.
  $effect(() => {
    const r = playing ? stepYr : 0;
    untrack(() => onrate?.(r));
  });
  $effect(() => () => untrack(() => onrate?.(0)));
  $effect(() => {
    if (!playing) return;
    let first: number | null = null;
    let sent = 0;
    const from_yr = untrack(() => now);
    // Read here, so another step or amount chosen while playing carries on from the time reached, never a jump.
    const per_s = stepYr;
    let t = from_yr;
    const move = linked;
    let cancel = () => {};
    // The time is the start plus the time played, worked out afresh each frame: adding each frame's step to a year
    // near a star's age loses up to half of it to rounding (a year then resolves about 30 s), so the ruler ran slow
    // or fast at an hour a second and the picture's clock (CLK1) would have parted from it. Played on the picture
    // time (CLK4), so a held picture plays exactly a step's worth per step.
    first = pictureNow();
    const frame = (ms: number) => {
      t = from_yr + ((ms - first!) / 1000) * per_s;
      if (t >= to) ((t = to), (playing = false));
      // Ten updates a second is plenty for the chart and keeps the kernel calm; every step while held.
      if (ms - sent >= 100 || !playing || pictureTime.held()) ((sent = ms), set(t, move));
      if (playing) cancel = pictureFrame(frame);
    };
    cancel = pictureFrame(frame);
    return () => cancel();
  });
  // A typed date: the readout pressed becomes a field; what it understood shows as it is typed, Enter goes there.
  let typing = $state(false);
  let typed = $state("");
  let typedWhy = $state<string | null>(null);
  const typedRead = $derived(typing && typed.trim() ? readDate(typed, cal, nowS) : null);
  function startTyping() {
    typed = timeWords(now, cal, Math.min(span, 29 * DAY), nowS);
    typedWhy = null;
    typing = true;
  }
  async function goTyped() {
    const text = typed.trim();
    if (!text || !ondate) return;
    const deep = !!typedRead && "s" in typedRead && typedRead.deep;
    const why = await ondate(text);
    if (why) return void (typedWhy = why);
    typing = false;
    await tick();
    // A date opens on its day, so the readout says the date and the hour; an age keeps the window it was typed in.
    if (!deep && span > DAY * 2) glide(around(now, DAY, bounds));
  }
  const lead = $derived(timeLead(now, cal, span, of, nowS));
  const nowWords = $derived(lead.lead);
  const age = $derived(ageClock(now, of));
  const born = $derived(universe ? bornWords(age.who, bigBang!, span_of?.settled_yr) : "");
  const deaths = $derived((span_of?.deaths ?? []).filter((d): d is { label: string; at_yr: number } => d.at_yr !== null));
  // The words of deaths too close to share the line: the later star's stay, the others keep their pin and its title.
  const deathMarks = $derived.by(() => {
    let next = Infinity;
    return deaths
      .map((d) => ({ ...d, at: fraction(d.at_yr, w.from, w.to) }))
      .sort((a, b) => b.at_yr - a.at_yr)
      .map((d) => {
        const said = next - d.at > 0.2;
        if (said) next = d.at;
        return { ...d, said };
      });
  });
  const bangFits = $derived(fraction(0, w.from, w.to) > 0.08 && deathMarks.every((d) => !d.said || d.at > 0.25));
  const lastDeath = $derived(deaths.length ? Math.max(...deaths.map((d) => d.at_yr)) : null);
  const campaignWords = $derived(campaignNow === undefined ? "" : timeWords(campaignNow, cal, Math.min(span, 1e4 - 1), campaignNowS));
</script>

<div class="ruler" class:compact data-span={span} data-from={wt.from} data-to={wt.to} data-linked={linked ? "yes" : "no"}>
  <div class="readout">
    {#if typing}
      <form class="typed" onsubmit={(e) => (e.preventDefault(), void goTyped())}>
        <!-- svelte-ignore a11y_autofocus -->
        <input type="text" bind:value={typed} autofocus aria-label="Go to a date" data-ruler-date-input onkeydown={(e) => e.key === "Escape" && (e.preventDefault(), (typing = false))} onblur={() => !typed.trim() && (typing = false)} />
        <div class="sub" data-ruler-date-reads aria-live="polite">
          {#if typedWhy}{typedWhy}{:else if typedRead && "s" in typedRead}Enter goes to {typedRead.deep ? ageWords(Number(typedRead.s) / constant("yr_julian"), of) : dateWords(typedRead.s, cal, true)}{:else if typedRead}{typedRead.why}{:else}A date, a time or an age{/if}
        </div>
      </form>
    {:else if ondate}
      <button type="button" class="now pressable" data-viewing={now} data-ruler-date onclick={startTyping} title="Type a date to go to it, forwards or back (24 Dec 1968 16:40)">{nowWords}</button>
    {:else}
      <div class="now" data-viewing={now}>{nowWords}</div>
    {/if}
    {#if campaignNow !== undefined}
      {#if linked}
        <div class="sub"><span class="stamp">Now</span> in the campaign{lead.date ? `, ${dateFrom(cal)}` : ""}</div>
      {:else}
        <div class="sub" data-campaign-now={campaignNow}>
          Campaign now: {campaignWords}
        </div>
      {/if}
    {/if}
    {#if !typing}
      <!-- The other clock: the star's own age, and what it counts from. A date is only a convention. -->
      <div class="sub" data-ruler-age title="A star's age counts from its birth. The date is a calendar's, and counts from wherever its people chose.">{lead.date ? `${age.words}, ${age.since}` : age.since}</div>
      {#if universe}<div class="sub" data-ruler-universe>{universeWords(now - bigBang!)}, since the Big Bang</div>
        {#if compact}<div class="sub" data-ruler-span>{[born, ...deaths.map((d) => deathWords(d.label, d.at_yr, now))].join(". ")}</div>{/if}{/if}
    {/if}
  </div>
  <div class="mid">
    <div class="bar" role="toolbar" aria-label="Time controls">
      <span class="grp">
        <button type="button" onclick={() => zoomBy(2, now)} disabled={universe || (full && !canWiden)} aria-label="Zoom out" title="Zoom out (−)">−</button>
        <button type="button" onclick={() => zoomBy(0.5, now)} aria-label="Zoom in" title="Zoom in (+)">+</button>
        {#if opens && !full}<button type="button" class="link" data-whole-life onclick={() => glide(null)} title="Show the whole of this place's life, birth to death">Whole life ›</button>{/if}
        {#if full && canWiden}<button type="button" class="link" data-ruler-widen onclick={widen} title="Show the universe from the Big Bang to today, and how much of it this star has been here for">Universe ›</button>{/if}
        <select aria-label="Show" onchange={(e) => (show(e.currentTarget.value), (e.currentTarget.value = ""))}>
          <option value="">{universe ? "Age of the universe" : full ? "Whole history" : `Showing ${spanWords(span, cal)}`}</option>
          {#each SHOWS as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
        </select>
      </span>
      {#if campaignNow !== undefined}
        <span class="grp">
          <button type="button" onclick={() => set(now - stepYr, linked)} aria-label="Back {stepSaid}" title="Back {stepSaid}">‹</button>
          <button type="button" class:on={playing} onclick={() => (playing ? (playing = false) : play())} aria-label={playing ? "Pause" : "Play"} aria-pressed={playing} title={linked ? "Play: time passes in the campaign" : "Play: look ahead without moving the campaign's now"}>{playing ? "❚❚" : "▶"}</button>
          <button type="button" onclick={() => set(now + stepYr, linked)} aria-label="Forward {stepSaid}" title="Forward {stepSaid}">›</button>
          <input class="many" type="number" min="1" step="1" bind:value={stepN} aria-label="How many" title="How many to step at a time" data-step-many onblur={() => (stepN = stepMany)} />
          <select aria-label="Step" bind:value={stepId}>
            {#each STEPS as s (s.id)}<option value={s.id}>{s.id === "kyr" ? "× 1,000 years" : stepWords(s, stepMany).replace(/^\S+ /, "")}</option>{/each}
          </select>
          <span class="hint">{playing ? `${stepSaid} a second` : ""}</span>
        </span>
        <span class="grp end-grp">
          {#if !linked}
            <button type="button" class="link" onclick={() => (set(campaignNow), win && (win = around(campaignNow, span, bounds)))}>Back to now</button>
            <button type="button" class="link accent" onclick={() => onmakenow?.(now)} title="Move the campaign's now to the time you are viewing; players' screens follow">Make this now</button>
          {/if}
        </span>
      {/if}
      {#if note && span <= 1e4}<span class="note" data-note>{note}</span>{/if}
      <span class="end" aria-hidden="true">to {universe ? `universe age ${formatYears(wt.to - bigBang!)}` : span > 1e4 ? ageWords(full ? to : wt.to, of) : timeWords(wt.to, cal, span)}</span>
    </div>
    <div class="trackwrap" bind:clientWidth={width}>
      <div
        bind:this={track}
        class="track"
        role="slider"
        tabindex="0"
        aria-label={label}
        aria-valuemin={wt.from}
        aria-valuemax={wt.to}
        aria-valuenow={now}
        aria-valuetext={nowWords}
        {onkeydown}
        {onpointerdown}
        {onpointermove}
      >
        <div class="line"></div>
        {#if universe}
          <!-- The star's life along the universe's: what it has lived in full, what is left of it open, the young system
               settling at its start, and its death. A life longer than the line runs off its end. -->
          {#if lastDeath !== null && lastDeath > now}<div class="left-to-live" data-left style="left: {pct(Math.max(0, now))}; width: calc({pct(lastDeath)} - {pct(Math.max(0, now))})"></div>{/if}
          <div class="lived" data-lived style="left: {pct(0)}; width: calc({pct(lastDeath === null ? now : Math.min(now, lastDeath))} - {pct(0)})" title="{age.words}, {age.since}"></div>
          {#if span_of?.settled_yr}<div class="settling" data-settling style="left: {pct(0)}; width: max(3px, calc({pct(span_of.settled_yr)} - {pct(0)}))" title="The young system: its worlds' orbits stopped crossing {formatYears(span_of.settled_yr)} after the star formed"></div>{/if}
          {#if !compact && bangFits}<div class="ev past" style="left: 0"><span class="evl start">Big Bang</span></div>{/if}
          <div class="ev past" style="left: {pct(0)}"><span class="pin"></span>{#if !compact}<span class="evl row1" class:ends={fraction(0, w.from, w.to) > 0.6} data-born title={span_of?.settled_why}>{born}</span>{/if}</div>
          {#if !compact && !span_of && onuniverse}<div class="ev past" style="left: 100%"><span class="evl ends" data-reading>Working out its life…</span></div>{/if}
          {#each deathMarks as d}
            <div class="ev future" style="left: {pct(d.at_yr)}" title={deathWords(d.label, d.at_yr, now)}>
              {#if inView(d.at_yr)}<span class="pin"></span>{/if}
              {#if !compact && d.said}<span class="evl {d.at < 0.2 ? "" : "ends"}" data-death>{deathWords(d.label, d.at_yr, now)}{inView(d.at_yr) ? "" : " ›"}</span>{/if}
            </div>
          {/each}
        {/if}
        {#each tk as t}
          <div class="tick" class:major={t.major} style="left: {pct(t.at)}"></div>
          {#if t.label && !compact && t.at > w.from && t.at < w.to}<div class="tl" style="left: {pct(t.at)}" aria-hidden="true">{t.label}</div>{/if}
        {/each}
        {#each labelled as e (e.id)}
          <div class="ev {e.tone}" style="left: {pct(e.at_yr)}" title="{e.label}, {timeWords(e.at_yr, cal, span)}">
            <span class="pin"></span>
            {#if !compact && !universe && e.row >= 0}<span class="evl" class:row1={e.row === 1}>{e.label}<span class="evdate">, {timeWords(e.at_yr, cal, span)}</span></span>{/if}
          </div>
        {/each}
        {#each authored as e (e.id)}
          <div class="inked" style="left: {pct(e.at_yr)}" data-event-id={e.id} title="{e.label}, {timeWords(e.at_yr, cal, span)}"></div>
        {/each}
        {#if campaignNow !== undefined && inView(campaignNow)}<div class="cnow" style="left: {pct(campaignNow)}" title="The campaign's now: {campaignWords}"></div>{/if}
        {#if inView(now)}<div class="present" style="left: {pct(now)}"></div>{/if}
      </div>
    </div>
  </div>
</div>

<style>
  .ruler {
    display: flex;
    align-items: center;
    gap: 20px;
    height: 100%;
    padding: 0 24px;
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
  }
  .compact {
    gap: 12px;
    padding: 0 16px;
  }
  .readout {
    flex: none;
    min-width: 132px;
    max-width: 260px;
  }
  .now {
    font-family: var(--sse-font-display);
    font-size: 20px;
    line-height: 1.2;
  }
  .pressable {
    display: block;
    padding: 0;
    border: 0;
    border-bottom: var(--sse-line, 1px) dotted transparent;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: text;
  }
  .pressable:hover,
  .pressable:focus-visible {
    border-bottom-color: var(--sse-ink-muted);
  }
  .typed input {
    width: 100%;
    font: inherit;
    font-size: 15px;
    height: 28px;
    padding: 0 6px;
  }
  .compact .readout {
    min-width: 84px;
  }
  .compact .now {
    font-size: 16px;
  }
  .sub {
    font-size: 11px;
    color: var(--sse-ink-muted);
    margin-top: 2px;
  }
  .stamp {
    display: inline-block;
    border: 1.5px solid var(--sse-accent);
    color: var(--sse-accent-ink);
    font-size: 9px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    padding: 0 4px;
    transform: rotate(-3deg);
  }
  .mid {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    align-items: center;
    font-size: 12px;
  }
  .grp {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .bar button,
  .bar select {
    font: inherit;
    font-size: 12px;
    min-height: 24px;
    background: transparent;
    color: var(--sse-ink);
    border: var(--sse-line) solid var(--sse-ink);
  }
  .bar .many {
    font: inherit;
    font-size: 12px;
    width: 4.5em;
    min-height: 24px;
    padding: 0 0 0 4px;
    background: transparent;
    color: var(--sse-ink);
    border: var(--sse-line) solid var(--sse-ink);
  }
  .bar button {
    min-width: 26px;
    padding: 0 6px;
  }
  .bar button.on {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .bar button:disabled {
    opacity: 0.4;
  }
  .bar button.link {
    border: 0;
    text-decoration: underline;
    padding: 0;
  }
  .bar button.accent {
    color: var(--sse-accent-ink);
  }
  .hint {
    color: var(--sse-ink-muted);
  }
  .note {
    color: var(--sse-ink-muted);
    font-style: italic;
  }
  .end {
    font-family: var(--sse-font-mono);
    font-size: 12px;
    color: var(--sse-ink-muted);
    pointer-events: none;
    white-space: nowrap;
    margin-left: auto;
  }
  .compact .end {
    display: none;
  }
  .trackwrap {
    min-width: 0;
    height: 52px;
    /* Labels near the ends (and mid-glide) never push the page sideways. */
    overflow-x: clip;
    overflow-clip-margin: 8px;
  }
  .track {
    position: relative;
    height: 100%;
    cursor: ew-resize;
    touch-action: none;
  }
  .track:focus-visible {
    outline: 2px solid var(--sse-focus);
    outline-offset: 4px;
  }
  .line {
    position: absolute;
    left: 0;
    right: 0;
    top: 20px;
    border-top: var(--sse-line) solid var(--sse-ink);
  }
  .tick {
    position: absolute;
    top: 14px;
    height: 6px;
    border-left: var(--sse-line) solid var(--sse-ink);
  }
  .tick.major {
    top: 10px;
    height: 10px;
  }
  .tl {
    position: absolute;
    top: -4px;
    transform: translateX(-50%);
    font-family: var(--sse-font-mono);
    font-size: 10px;
    color: var(--sse-ink-muted);
    white-space: nowrap;
  }
  .ev {
    position: absolute;
    top: 20px;
  }
  .pin {
    position: absolute;
    left: -0.5px;
    top: 0;
    height: 6px;
    border-left: var(--sse-line) solid var(--sse-ink-muted);
  }
  .evl {
    position: absolute;
    top: 8px;
    left: -4px;
    white-space: nowrap;
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .evl.row1 {
    top: 20px;
  }
  .evl.ends {
    left: auto;
    right: 0;
  }
  .evl.start {
    left: 0;
  }
  /* Resting on an event lifts it and says when (U12). */
  .ev::before {
    content: "";
    position: absolute;
    left: -6px;
    top: -4px;
    width: 12px;
    height: 16px;
  }
  .pin {
    transition:
      height var(--sse-motion-quick) var(--sse-ease),
      border-color var(--sse-motion-quick) var(--sse-ease);
  }
  .ev:hover .pin {
    height: 10px;
    border-color: var(--sse-ink);
  }
  .ev:hover .evl {
    color: var(--sse-ink);
    z-index: 1;
    background: var(--sse-ground-raised);
  }
  .evdate {
    display: none;
  }
  .ev:hover .evdate {
    display: inline;
  }
  .ev.future .evl {
    color: var(--sse-accent-ink);
    font-style: italic;
  }
  .inked {
    position: absolute;
    top: 14px;
    width: 8px;
    height: 8px;
    margin-left: -4px;
    transform: rotate(45deg);
    background: var(--sse-accent);
  }
  .cnow {
    position: absolute;
    top: 21px;
    margin-left: -5px;
    width: 0;
    height: 0;
    border-left: 5px solid transparent;
    border-right: 5px solid transparent;
    border-bottom: 8px solid var(--sse-ink);
    pointer-events: none;
  }
  .present {
    position: absolute;
    top: 2px;
    height: 40px;
    border-left: 2px solid var(--sse-accent);
    pointer-events: none;
  }
  /* Phones: the readout goes on its own line above the controls and track. */
  @media (max-width: 600px) {
    .ruler {
      flex-wrap: wrap;
      gap: 4px 12px;
      padding: 8px 16px;
    }
    .readout {
      flex: 1 1 100%;
      max-width: none;
      display: flex;
      align-items: baseline;
      gap: 0 10px;
      flex-wrap: wrap;
    }
    .mid {
      flex: 1 1 100%;
    }
  }
  .lived,
  .left-to-live,
  .settling {
    position: absolute;
    top: 17px;
    height: 7px;
    box-sizing: border-box;
    pointer-events: none;
  }
  .lived {
    background: var(--sse-accent);
  }
  .left-to-live {
    border: 1px solid var(--sse-accent);
    background: var(--sse-ground-raised);
  }
  .settling {
    top: 13px;
    height: 15px;
    background: var(--sse-ink);
  }
</style>
