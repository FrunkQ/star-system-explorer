<!--
  The flight computer (TV15, ship flight design 8A): for one destination and what to do there, every named course
  with its real name and one line, the path and burns picture on each row (never a thumbnail; stacked on a phone),
  the three dials (push, fuel to spend, risk accepted), and the recommendation that says which wish decided it.
  Choosing a course is not piloting: the kernel's `plan_route` has already charted each one, and "Fly this" hands the
  chosen one back to the console to commit. Presentation only.
-->
<script lang="ts">
  import { constant, hardestWords, riskWord, spanWords, whenWords, type Course, type CourseRow, type FlightAim, type FlightComputer, type FlightDials, type NavSystem, type RouteAsk, type RoutePlan, type ViewContext } from "../../../ui-contract/src/index.ts";
  import CourseDetail from "./CourseDetail.svelte";
  import CoursePicture from "./CoursePicture.svelte";

  let {
    ctx,
    ask,
    toName,
    aim = $bindable("hold"),
    mayPick,
    flyingFamily = null,
    busy = false,
    gm = false,
    controls = false,
    oncontrols,
    onfly,
    ondials,
    oncourse,
    nav = null,
    nameOf = (a: string) => a,
    starName,
  }: {
    ctx: ViewContext;
    /** The ask without aim and dials: where from, where to, which ship, from when; null when nothing is picked. */
    ask: RouteAsk | null;
    toName: string;
    aim?: FlightAim;
    /** Whether this seat may pick a course (the GM, or a player with flight controls). */
    mayPick: boolean;
    flyingFamily?: string | null;
    busy?: boolean;
    gm?: boolean;
    controls?: boolean;
    oncontrols?: (on: boolean) => void;
    onfly: (row: CourseRow, cand: Course | undefined, plan: RoutePlan) => void;
    /** The dials as set, so the place list above words its places from the same wishes. */
    ondials?: (d: FlightDials) => void;
    /** The course to draw on the map: the one opened in full, else the one recommended (null when none). */
    oncourse?: (c: Course | null) => void;
    /** The system drawn behind a course opened in full (its orbits and belts). */
    nav?: NavSystem | null;
    nameOf?: (a: string) => string;
    starName?: string;
  } = $props();
  /** The course opened in full under its row (Route's chart and burns), by family. */
  let opened = $state<string | null>(null);

  const AIMS: { id: FlightAim; words: string; does: string }[] = [
    { id: "hold", words: "Hold in orbit", does: "Brakes into a low orbit round {to} and stays there until told otherwise." },
    { id: "dock", words: "Dock", does: "Matches orbit with a station at {to} and docks." },
    { id: "land", words: "Land", does: "Brakes, comes down through the air if there is any, and lands on {to}." },
    { id: "fly_past", words: "Fly past", does: "Passes {to} without stopping, at the closest point the course allows." },
  ];
  const FUEL = [0.25, 0.5, 0.75, 1];
  const DAY_S = constant("day");
  let push = $state<number | null>(null);
  let fuel = $state(0.5);
  let risk = $state<"safe" | "some" | "any">("some");
  const dials = $derived<FlightDials>({ ...(push !== null ? { push_g: push } : {}), fuel_share: fuel, risk });
  $effect(() => ondials?.(dials));

  let plan = $state.raw<RoutePlan | null>(null);
  let failed = $state<string | null>(null);
  let asking = $state(false);
  let gen = 0;
  $effect(() => {
    const a = ask;
    const d = dials;
    const m = aim;
    const g = ++gen;
    if (!a) return void ((plan = null), (failed = null));
    asking = true;
    ctx.session.planRoute({ ...a, aim: m, dials: d }).then((r) => {
      if (g !== gen) return;
      asking = false;
      if (!r.ok) return void ((failed = r.message), (plan = null));
      failed = null;
      plan = r.plan;
    });
  });
  const fc = $derived<FlightComputer | null>(plan?.computer ?? null);
  const rows = $derived(fc ? [...fc.courses.filter((c) => c.offered), ...fc.courses.filter((c) => !c.offered)] : []);
  const recommended = $derived(fc && fc.recommended !== undefined ? fc.courses[fc.recommended] : undefined);
  // The course on the map (FL3): the one opened in full, else the one recommended.
  const shown = $derived.by(() => {
    const row = (opened !== null ? fc?.courses.find((c) => c.family === opened && c.offered) : undefined) ?? recommended;
    return row ? (cand(row) ?? null) : null;
  });
  $effect(() => oncourse?.(shown));
  const pushNow = $derived(push ?? fc?.dials.push_g ?? fc?.push_max_g ?? 0.1);
  const pushMax = $derived(Math.max(0.01, fc?.push_max_g ?? 1));
  const marksAt = (g: number) => `${Math.min(100, (g / pushMax) * 100)}%`;
  const redFrom = $derived(fc?.push_marks.filter((m) => m.red).reduce((lo, m) => Math.min(lo, m.g), Infinity) ?? Infinity);
  const start_s = $derived(typeof ask?.depart_s === "number" ? ask.depart_s : 0);
  const cand = (r: CourseRow): Course | undefined => (r.candidate !== undefined ? plan?.candidates[r.candidate] : undefined);
  /** The kernel's phrases as sentences: a capital first, a full stop last. */
  const sentence = (t: string) => (t ? `${t[0]!.toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}` : "");
  // Marks at the same push are one mark ("1 g: home gravity; the engine's most now").
  const marks = $derived.by(() => {
    const out: { g: number; words: string; red: boolean }[] = [];
    for (const m of fc?.push_marks ?? []) {
      const same = out.find((o) => Math.abs(o.g - m.g) < pushMax / 50);
      if (same) (same.words = `${same.words}; ${m.words}`), (same.red ||= m.red);
      else out.push({ ...m });
    }
    return out;
  });
  const gWords = (g: number) => `${g >= 1 ? Math.round(g * 10) / 10 : Math.round(g * 100) / 100} g`;
  const overFuel = (r: CourseRow) => r.fuel_share > fuel + 1e-9;
  const overRisk = (r: CourseRow) => (risk === "safe" && r.risk.level !== "safe") || (risk === "some" && (r.risk.level === "high" || r.risk.level === "deadly"));
</script>

<section class="computer" data-flight-computer data-asking={asking || busy} aria-label="Flight computer">
  <header class="top">
    <h4>Flight computer · Courses to {toName}</h4>
    {#if gm && oncontrols}
      <label class="controls" title="Let the players pick a course for this ship themselves">
        <input type="checkbox" checked={controls} onchange={(e) => oncontrols((e.currentTarget as HTMLInputElement).checked)} data-flight-controls />
        Players may fly
      </label>
    {:else if !mayPick}<span class="muted" data-no-controls>The GM picks the course; ask for the flight controls to pick it yourself.</span>{/if}
  </header>

  <div class="row-line">
    <span class="lbl">On arrival</span>
    <span class="seg" role="group" aria-label="On arrival">
      {#each AIMS as a (a.id)}<button type="button" data-aim={a.id} aria-pressed={aim === a.id} onclick={() => (aim = a.id)}>{a.words}</button>{/each}
    </span>
  </div>
  <p class="muted does">{AIMS.find((a) => a.id === aim)?.does.replace("{to}", toName)}</p>

  {#if failed}<p class="warn" data-computer-failed>{failed}</p>{/if}
  {#if fc}
    {#if recommended}<p class="rec" data-recommended={recommended.family}>{recommended.plain}: {sentence(fc.decided_by)}</p>{:else}<p class="rec" data-recommended="">No course meets what you set. {sentence(fc.decided_by)}</p>{/if}

    <div class="push">
      <label class="push-head">
        <span class="muted">Push, the most g to use</span>
        <b data-push-g>{gWords(pushNow)}</b>
        <input type="range" min={Math.min(0.01, pushMax / 100)} max={pushMax} step={pushMax / 200} value={pushNow} onchange={(e) => (push = Number((e.currentTarget as HTMLInputElement).value))} data-push aria-label="Push, the most g to use" />
      </label>
      <div class="marks" aria-hidden="true">
        {#if Number.isFinite(redFrom)}<span class="red-zone" style:left={marksAt(redFrom)}></span>{/if}
        {#each marks as m, i (i)}<span class="mark" class:red={m.red} class:end={m.g / pushMax > 0.8} class:start={m.g / pushMax < 0.12} style:left={marksAt(m.g)} data-push-mark={m.g}><b>{gWords(m.g)}</b>{m.words}</span>{/each}
      </div>
      {#if fc.off_slider.length}<p class="muted small" data-off-slider>{fc.off_slider.map(sentence).join(" ")}</p>{/if}
    </div>

    <div class="row-line">
      <label><span class="lbl-plain">Fuel to spend</span>
        <select bind:value={fuel} data-fuel-share>{#each FUEL as f (f)}<option value={f}>{f === 1 ? "The whole tank" : `${Math.round(f * 100)}% of the tank`}</option>{/each}</select>
      </label>
      <label><span class="lbl-plain">Risk accepted</span>
        <select bind:value={risk} data-risk-accepted><option value="safe">None</option><option value="some">Some</option><option value="any">Any</option></select>
      </label>
    </div>
    {#if fc.why_no_delay}<p class="muted small" data-why-no-delay>{sentence(fc.why_no_delay)}</p>{/if}

    <div class="table" role="table" aria-label="Courses">
      <div class="thead" role="row"><span>Course</span><span>Path and burns</span><span>Leaves</span><span>Time</span><span>Fuel</span><span>Hardest push</span><span>Risk</span><span></span></div>
      {#each rows as r (r.family)}
        {@const c = cand(r)}
        <div class="course" class:off={!r.offered} class:chosen={flyingFamily === r.family} role="row" data-course={r.family} data-offered={r.offered}>
          <div class="name">
            <b>{r.plain}</b>
            {#if recommended?.family === r.family}<span class="badge" data-badge>recommended</span>{/if}
            {#if r.facts.why}<p class="muted">{sentence(r.facts.why)}</p>{/if}
            <p class="real"><span data-real-name>{r.real_name}</span> <span class="muted">· {r.facts.burns} · {r.facts.time} · best for {r.facts.best_for}</span></p>
            {#if !r.offered}<p class="muted" data-needs>Not offered: {r.needs ?? "this ship cannot fly it"}.</p>{/if}
            {#each r.breaks as b, i (i)}<p class="warn small" data-breaks>{sentence(b)}</p>{/each}
            {#if r.offered && overFuel(r) && !r.breaks.length}<p class="warn small">uses {Math.round(r.fuel_share * 100)}% of the tank: over the fuel you set</p>{/if}
            {#if r.offered && overRisk(r) && !r.breaks.length}<p class="warn small">riskier than you accepted</p>{/if}
            {#each r.notes ?? [] as n, i (i)}<p class="muted small">{sentence(n)}</p>{/each}
          </div>
          {#if r.offered}
            <div class="pic"><CoursePicture row={r} track={c?.track} {start_s} /></div>
            <span class="fig" data-leaves><i>Leaves</i>{r.leaves_s - start_s < constant("day") ? "now" : whenWords(r.leaves_s, start_s)}</span>
            <span class="fig" data-time><i>Time</i>{spanWords(r.time_s)}</span>
            <span class="fig" data-fuel><i>Fuel</i>{Math.round(r.fuel_share * 100)}%</span>
            <span class="fig" data-hardest><i>Hardest push</i>{hardestWords(r.hardest)}</span>
            <span class="riskcell">
              <span class="risk" data-risk={r.risk.level}>{riskWord(r.risk.level)}</span>
              {#if r.risk.worst}<span class="muted small">{sentence(r.risk.worst)}</span>{/if}
              {#if r.weightless_s > 2 * DAY_S}<span class="muted small" data-weightless>{spanWords(r.weightless_s)} weightless</span>{/if}
            </span>
            <span class="act">
              {#if flyingFamily === r.family}<span data-flying-this>flying this</span>
              {:else if mayPick}<button type="button" class="quiet-btn" data-fly-this={r.family} disabled={busy} onclick={() => plan && onfly(r, c, plan)}>Fly this</button>{/if}
              {#if c}<button type="button" class="quiet-btn" data-course-open={r.family} aria-expanded={opened === r.family} onclick={() => (opened = opened === r.family ? null : r.family)}>{opened === r.family ? "Less" : "In full"}</button>{/if}
            </span>
          {/if}
        </div>
        {#if r.offered && c && plan && opened === r.family}
          <div class="full" role="row"><CourseDetail {ctx} {plan} course={c} {nav} where={ask ? Object.fromEntries(Object.entries(ask).filter(([k]) => k === "system" || k === "nav" || k === "fixture")) : null} now_s={start_s} {nameOf} {starName} /></div>
        {/if}
      {/each}
    </div>
    <p class="muted small foot">The picture on each row: the path round the star, and beside it (below it on a phone) the trip as a line with each burn as a bar; a taller bar is a harder push. Dotted is waiting, a hollow bar is braking in the air, and the day is counted from now. Choosing a course is not piloting: the computer has charted each one and flies the one chosen.</p>
  {:else if ask && !failed}<p class="muted" data-computer-asking>Charting courses to {toName}…</p>{/if}
</section>

<style>
  .computer {
    border: 1px solid var(--sse-rule);
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    container-type: inline-size;
  }
  .computer[data-asking="true"] .table {
    opacity: 0.6;
    transition: opacity 0.2s;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 8px;
    align-items: baseline;
  }
  h4,
  .lbl {
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    margin: 0;
    font-weight: 500;
  }
  .full {
    grid-column: 1 / -1;
    border-top: 1px dashed var(--sse-rule);
  }
  .controls {
    font-size: 13px;
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .row-line {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 18px;
    align-items: center;
  }
  .row-line label {
    display: inline-flex;
    gap: 8px;
    align-items: center;
  }
  .lbl-plain {
    color: var(--sse-ink-muted);
  }
  select {
    font: inherit;
    color: var(--sse-ink);
    background: var(--sse-ground);
    border: 1px solid var(--sse-rule);
    min-height: 32px;
  }
  .seg {
    display: inline-flex;
    flex-wrap: wrap;
  }
  .seg button,
  .quiet-btn {
    font: inherit;
    font-size: 13px;
    min-height: 34px;
    padding: 0 12px;
    border: 1px solid var(--sse-rule);
    background: transparent;
    color: var(--sse-ink);
    margin-right: -1px;
    cursor: pointer;
  }
  .seg button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .does,
  p {
    margin: 0;
  }
  .rec {
    font-size: 15px;
  }
  .push-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: baseline;
  }
  .push-head b {
    font-family: var(--sse-font-mono, monospace);
  }
  .push-head input {
    flex-basis: 100%;
    width: 100%;
    accent-color: var(--sse-accent);
  }
  .marks {
    position: relative;
    height: 48px;
    margin: 0 8px;
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .red-zone {
    position: absolute;
    top: 0;
    right: 0;
    height: 5px;
    background: var(--sse-alert, var(--sse-accent));
    opacity: 0.7;
  }
  .mark {
    position: absolute;
    top: 8px;
    transform: translateX(-50%);
    text-align: center;
    width: max-content;
    max-width: 16em;
    line-height: 1.2;
    border-left: 1px solid var(--sse-rule);
  }
  .mark.end {
    transform: translateX(-100%);
    text-align: right;
    border-left: 0;
    border-right: 1px solid var(--sse-rule);
    padding-right: 4px;
  }
  .mark.start {
    transform: none;
    text-align: left;
    padding-left: 4px;
  }
  .mark b {
    display: block;
    font-family: var(--sse-font-mono, monospace);
    color: var(--sse-ink);
  }
  .mark.red b {
    color: var(--sse-alert, var(--sse-accent));
  }
  .small {
    font-size: 12px;
  }
  .table {
    display: grid;
    grid-template-columns: minmax(220px, 1.3fr) minmax(300px, 2fr) repeat(3, max-content) minmax(8em, max-content) minmax(9em, 1fr) max-content;
    column-gap: 14px;
    margin-top: 6px;
  }
  .thead,
  .course {
    display: contents;
  }
  .thead span {
    font-size: 12px;
    color: var(--sse-ink-muted);
    padding: 4px 0;
    border-bottom: 1px solid var(--sse-rule);
  }
  .course > * {
    padding: 12px 0;
    border-bottom: 1px solid var(--sse-rule);
    min-width: 0;
  }
  .course.chosen > * {
    background: color-mix(in srgb, var(--sse-accent) 14%, transparent);
  }
  .course.off .name {
    grid-column: 1 / -1;
    color: var(--sse-ink-muted);
  }
  .name p {
    font-size: 13px;
    margin-top: 2px;
  }
  .badge {
    font-size: 11px;
    border: 1px solid var(--sse-accent);
    color: var(--sse-accent);
    border-radius: 10px;
    padding: 0 7px;
    margin-left: 6px;
  }
  .fig {
    font-family: var(--sse-font-mono, monospace);
    white-space: nowrap;
  }
  .fig i {
    display: none;
  }
  .riskcell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    align-items: flex-start;
  }
  .risk {
    font-family: var(--sse-font-mono, monospace);
    font-size: 11px;
    padding: 1px 8px;
    border: 1px solid currentColor;
    border-radius: 10px;
  }
  .risk[data-risk="some"] {
    color: var(--sse-accent);
  }
  .risk[data-risk="high"],
  .risk[data-risk="deadly"] {
    color: var(--sse-alert, var(--sse-accent));
  }
  .warn {
    color: var(--sse-alert, var(--sse-accent));
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .act {
    text-align: right;
  }
  .foot {
    margin-top: 6px;
  }
  /* A phone, or a narrow column: each course is a card, the picture under its name, the figures in a row. */
  @container (max-width: 1180px) {
    .table {
      display: block;
    }
    .thead {
      display: none;
    }
    .course {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      border-bottom: 1px solid var(--sse-rule);
      padding: 10px 0;
    }
    .course > * {
      border: 0;
      padding: 0;
    }
    .name,
    .pic {
      flex-basis: 100%;
    }
    .fig i {
      display: block;
      font-style: normal;
      font-family: inherit;
      font-size: 11px;
      color: var(--sse-ink-muted);
    }
    .act {
      margin-left: auto;
    }
  }
</style>
