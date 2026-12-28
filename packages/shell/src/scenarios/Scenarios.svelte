<!--
  Mission scenarios (MS1, design SSE4-mission-scenarios-design.md section 2): pick a plan, read the answer as a sentence
  and six figures, see its flights drawn against the distance between the worlds, then each step. Every number is
  counted from the pack's own flights (ui-contract scenario.ts). Changing a figure (MS2, Figures.svelte) has the kernel
  work each step out again (`fleet_plan`); the pack stays as it is, and one press puts everything back.
-->
<script lang="ts" module>
  // Which plan was open, kept while the page is, so leaving the screen and coming back does not lose it.
  let last = "";
</script>

<script lang="ts">
  import { MARK_WORDS, askScenario, canChange, canFly, constant, changedScenario, countPlanned, countScenario, isFlown, keyOf, planWarnings, scenarioSummary, fliesOf, formatDate, lookAtSecond, fromPresent, packScenarios, sayNumber, seenSecond, sincePresent, type Scenario, type ScenarioCount, type StepCount, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import Figures from "./Figures.svelte";
  import Plan from "./Plan.svelte";
  import { trying } from "./trying.svelte.ts";

  let { ctx, scene }: { ctx: ViewContext; scene: SystemScene } = $props();
  const ws = $derived(ctx.workspace);

  // Read again only when the stack changes: a pack's flights do not move with the campaign's edits.
  const hash = $derived((void ws.revision, ctx.session.stack().hash));
  const read = $derived((void hash, packScenarios(ctx.session.stack().base)));
  const plans = $derived(read.found.flatMap((p) => p.scenarios.map((sc) => ({ key: `${p.pack}/${sc.id}`, pack: p.pack, sc, label: p.label, books: p.books, flown: isFlown(p.books, sc) ? countScenario(p.books, sc) : null }))));
  let chosen = $state(last);
  const plan = $derived(plans.find((p) => p.key === chosen) ?? plans[0]);
  const pick = (key: string) => (chosen = last = key);

  // The plan in front, for the commands that change its figures.
  $effect(() => {
    trying.front(plan?.key ?? "", plan?.sc ?? null, plan?.pack);
    return () => trying.front("", null);
  });
  const changes = $derived(plan ? (trying.all[plan.key] ?? {}) : {});
  let failed = $state("");

  // The plan as it flies on the map, when it does (MS4): the figures it was flown with come back with a saved campaign.
  const flies = $derived((void hash, ctx.session.stack().base.map(fliesOf).find((f) => f && f.pack === plan?.pack && f.scenario === plan.sc.id) ?? null));
  $effect(() => {
    if (flies && plan && trying.all[plan.key] === undefined) trying.all[plan.key] = { ...flies.figures };
  });
  const same = (a: Record<string, number>, b: Record<string, number>) => Object.keys({ ...a, ...b }).every((k) => a[k] === b[k]);
  const flown = $derived(!!flies && same(flies.figures, changes));
  let busy = $state<"on" | "off" | null>(null);
  let notFlown = $state("");
  async function fly(on: boolean) {
    busy = on ? "on" : "off";
    notFlown = (await ctx.flyScenario?.(on)) ?? "";
    busy = null;
  }
  const changed = $derived(Object.keys(changes).length > 0);

  // Each step asked once for each set of figures it is given, while this physics is in force.
  const kept = new Map<string, ReturnType<typeof ctx.session.fleetPlan>>();
  const once: Pick<typeof ctx.session, "fleetPlan"> = {
    fleetPlan: (ask) => {
      const key = JSON.stringify(ask);
      const p = kept.get(key) ?? ctx.session.fleetPlan(ask);
      kept.set(key, p);
      return p;
    },
  };
  $effect(() => {
    void hash;
    return () => kept.clear();
  });
  const work = (sc: Scenario) => askScenario(once, sc);
  // A plan whose flights are not in its pack is worked out from its own figures.
  let sums = $state.raw<Record<string, ScenarioCount>>({});
  $effect(() => {
    let live = true;
    for (const p of plans)
      if (!p.flown)
        work(p.sc).then(
          (a) => live && (sums = { ...sums, [p.key]: countPlanned(p.sc, a) }),
          (e: Error) => live && (failed = e.message),
        );
    return () => (live = false);
  });
  const own = $derived(plan ? (plan.flown ?? sums[plan.key]) : undefined);
  let worked = $state.raw<{ key: string; sc: Scenario; count: ScenarioCount; warnings: string[] } | null>(null);
  $effect(() => {
    const [p, c] = [plan, changes];
    failed = "";
    if (!p || !Object.keys(c).length) return void (worked = null);
    let live = true;
    const sc = changedScenario(p.sc, c);
    work(sc).then(
      (a) => live && (worked = { key: p.key, sc, count: countPlanned(sc, a), warnings: planWarnings(sc, a, tonnes) }),
      (e: Error) => live && (failed = e.message),
    );
    return () => (live = false);
  });
  const tried = $derived(changed && worked?.key === plan?.key ? worked : null);

  const n = (x: number) => sayNumber(Math.round(x), 9);
  const tonnes = (x: number) => `${n(x)} t`;
  const many = (x: number, one: string, more: string) => `${n(x)} ${x === 1 ? one : more}`;
  const day = (s: number) => (plan ? formatDate(plan.books.calendar, s) : "");
  const days = (s: number) => (plan ? Math.round(s / plan.books.calendar.day_s) : 0);
  const names = $derived(new Map(scene.subjects.map((s) => [s.address, s.label])));
  const nameOf = (a: string) => {
    const name = names.get(a) ?? keyOf(a).replace(/^./, (c) => c.toUpperCase());
    return name === "Moon" ? "the Moon" : name;
  };

  const short = $derived(plan && own ? scenarioSummary(plan.sc, tried?.count ?? own, plan.books.calendar, nameOf) : null);

  // The least and the most of a step's crossings, said once when they agree.
  const span = (c: StepCount) => {
    const d = c.crossings.map((x) => days(x.arrive_s - x.leave_s));
    const [lo, hi] = [Math.min(...d), Math.max(...d)];
    return lo === hi ? many(lo, "day", "days") : `${n(lo)} to ${n(hi)} days`;
  };
  const at = $derived(sincePresent(seenSecond(ws)));
  const go = (s: number) => lookAtSecond(ws, fromPresent(s));
  /** The map at the day the first ship leaves: the place first, since going to one starts from its own now. */
  function seeLeave(leave_s: number | undefined) {
    ctx.goPlace?.({ system: scene.system, scale: "system", screen: "system" });
    if (leave_s !== undefined) go(leave_s + constant("day"));
  }
  // One square a launch, in the order they matter: tankers, stores, ships.
  const squares = (c: StepCount) => [["tanker", c.tankers], ["store", c.stores], ["ship", c.ships]] as const;
</script>

<section class="scenarios" data-scenarios aria-label="Mission scenarios">
  {#if !plan}
    <h2>Mission scenarios</h2>
    <p class="muted" data-scenarios-none>{read.problems[0] ?? "No pack in this campaign carries a plan to count. Add one that does, such as Starship to Mars, from Campaign."}</p>
  {:else}
    {@const sc = plan.sc}
    {#if plans.length > 1}
      <div class="pick" role="group" aria-label="Scenarios">
        {#each plans as p (p.key)}
          {@const c = p.flown ?? sums[p.key]}
          <button type="button" aria-pressed={p === plan} onclick={() => pick(p.key)} data-scenario-pick={p.sc.id}>
            <b>{p.sc.name}</b><span>{c ? many(c.all.launches, "launch", "launches") : "working it out…"}</span>
          </button>
        {/each}
      </div>
    {/if}
    {#if failed}<p class="warn" data-scenario-failed>These figures could not be worked out: {failed}</p>{/if}
    {#if own && short}
    {@const c = tried?.count ?? own}
    <div class="top">
      <div>
        <h2 data-scenario-answer aria-live="polite">{short.answer}</h2>
        <p class="lede">{sc.about}</p>
        {#if tried}
          <p class="tags" data-scenario-changed>Your figures: {many(tried.count.all.launches, "launch", "launches")} where the pack has {n(own.all.launches)}. <button type="button" class="link" onclick={() => ctx.resetScenario?.()} data-scenario-reset>Put it all back</button></p>
        {/if}
        {#if !tried && c.marks.length === 1}<p class="tags"><span class="tag" data-scenario-mark>The flights are {MARK_WORDS[c.marks[0]!] ?? c.marks[0]}{plan.flown || flown ? "" : ", and not on the map yet"}</span></p>{/if}
        {#if ctx.flyScenario && canFly(sc)}
          {@const wants = !flown && (changed || !plan.flown)}
          {#if wants || flies || busy}
            <p class="fly" data-scenario-flown={flown ? "yes" : flies ? "other" : "no"} aria-live="polite">
              {#if busy}{busy === "on" ? "Working the flights out and putting them on the map…" : "Taking them off the map…"}
              {:else}
                {#if wants}<button type="button" class="do" onclick={() => fly(true)} data-scenario-fly>{flies ? "Fly these instead" : "Fly it on the map"}</button>{/if}
                {#if flown}<span>These ships are on the map{plan.flown ? `, in place of ${plan.label}'s own` : ""}.</span> <button type="button" class="link" onclick={() => seeLeave(c.all.crossings[0]?.leave_s)} data-scenario-see>See them leave</button>{:else if flies}<span>The map still has the figures you flew before.</span>{/if}
                {#if flies}<button type="button" class="link" onclick={() => fly(false)} data-scenario-unfly>Take them off</button>{/if}
              {/if}
            </p>
          {/if}
          {#if notFlown}<p class="warn" data-scenario-not-flown>{notFlown}</p>{/if}
        {/if}
      </div>
      <dl>
        {#each short.figures as f (f.k)}<div data-scenario-figure={f.k}><dt>{f.label}</dt><dd>{f.text}</dd></div>{/each}
      </dl>
    </div>

    <Plan {ctx} {scene} {sc} count={c} calendar={plan.books.calendar} {nameOf} at_s={at} ongo={go} />

    {#if tried?.warnings.length}
      <ul class="warn" data-scenario-warnings>
        {#each tried.warnings as w (w)}<li>{w}</li>{/each}
      </ul>
    {/if}
    {#if canChange(sc)}<Figures {ctx} {sc} {changes} {work} />{/if}

    <div class="head">
      <h3>Step by step</h3>
      <p class="key"><span><i class="tanker"></i>tanker flight</span><span><i class="store"></i>fuel store</span><span><i class="ship"></i>ship that goes</span></p>
    </div>
    <ol>
      {#each c.steps as s, i (s.id)}
        {@const words = sc.steps[i]!}
        {@const first = s.crossings[0]}
        <li data-scenario-step={s.id}>
          <div>
            <h4>{words.name}{#if c.marks.length > 1 && first}<span class="tag">{MARK_WORDS[first.mark] ?? first.mark}</span>{/if}</h4>
            <p>{words.about}</p>
            {#if first}
              <p>Leaves <button type="button" class="link" onclick={() => go(first.leave_s)}>{day(first.leave_s)}</button>, lands <button type="button" class="link" onclick={() => go(first.arrive_s)}>{day(first.arrive_s)}</button>. {span(s)} on the way.</p>
            {/if}
          </div>
          <div>
            <p class="count"><b>{many(s.launches, "launch", "launches")}</b>{#if s.first_launch_s !== null && s.last_launch_s !== null}&nbsp;over {many(days(s.last_launch_s - s.first_launch_s), "day", "days")}{/if}</p>
            <div class="squares" aria-hidden="true">{#each squares(s) as [kind, count] (kind)}{#each { length: count } as _}<i class={kind}></i>{/each}{/each}</div>
            <p>{many(s.tankers, "tanker flight", "tanker flights")}, {many(s.stores, "store", "stores")}, {many(s.ships, "ship", "ships")}{#if s.people.length}, {many(s.people.length, "person", "people")}{/if}.</p>
          </div>
          <dl class="small">
            <div><dt>Poured into the ships</dt><dd>{tonnes(s.poured_t)}</dd></div>
            <div><dt>Boiled away waiting</dt><dd>{tonnes(s.boiled_t)}</dd></div>
            <div><dt>Landed</dt><dd>{tonnes(s.landed_t)}</dd></div>
          </dl>
        </li>
      {/each}
      {#each c.home as s, i (s.id)}
        {@const words = sc.home![i]!}
        {@const first = s.crossings[0]}
        <li data-scenario-home={s.id}>
          <div>
            <h4>{words.name}</h4>
            <p>{words.about}</p>
          </div>
          <div>
            {#if first}<p>Leaves <button type="button" class="link" onclick={() => go(first.leave_s)}>{day(first.leave_s)}</button>, back <button type="button" class="link" onclick={() => go(first.arrive_s)}>{day(first.arrive_s)}</button>. {span(s)} on the way.</p>{/if}
          </div>
          <dl class="small">
            {#if s.made_t}<div><dt>Fuel made at the base</dt><dd>{tonnes(s.made_t)}</dd></div>{/if}
            {#if s.people.length}<div><dt>Aboard</dt><dd>{many(s.people.length, "person", "people")}</dd></div>{/if}
          </dl>
        </li>
      {/each}
    </ol>
    <p class="foot">{tried ? `Worked out again from your figures. The flights in ${plan.label} are as they were.` : plan.flown ? `Counted from the flights in ${plan.label}.` : `Worked out from the figures in ${plan.label}${flown ? "" : "; no ship on the map flies this plan yet"}.`} Launches are from {nameOf(sc.from)}; the way home is not in them.</p>
    {/if}
  {/if}
</section>

<style>
  .scenarios {
    max-width: 1240px;
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 14px;
    line-height: 1.5;
  }
  h2,
  h3,
  h4,
  p,
  dl,
  dd,
  ol {
    margin: 0;
  }
  h2,
  h3,
  h4,
  dd,
  .pick b,
  .count b {
    font-family: var(--sse-font-display);
    font-weight: 600;
    line-height: 1.15;
  }
  h2 {
    font-size: clamp(28px, 3.4vw, 44px);
    max-width: 22ch;
    text-wrap: balance;
  }
  h3 {
    font-size: 24px;
  }
  h4 {
    font-size: 19px;
  }
  .muted,
  .lede,
  .foot,
  dt,
  li p {
    color: var(--sse-ink-muted);
  }
  .lede {
    margin-top: 10px;
    max-width: 56ch;
    font-size: 15px;
  }
  .tags {
    margin-top: 10px;
  }
  .fly {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin-top: 14px;
  }
  .do {
    padding: 9px 16px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-paper);
    font: inherit;
    cursor: pointer;
  }
  .do:hover {
    background: var(--sse-accent-ink);
  }
  .tag {
    display: inline-block;
    padding: 0 7px;
    border: var(--sse-line) solid var(--sse-ink-muted);
    font: 400 12px/1.7 var(--sse-font-body);
    color: var(--sse-ink-muted);
  }
  h4 .tag {
    margin-left: 8px;
    vertical-align: 2px;
  }
  .pick {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 24px;
  }
  .pick button {
    display: grid;
    gap: 2px;
    min-width: 180px;
    padding: 8px 14px;
    text-align: left;
    font: inherit;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    cursor: pointer;
    transition: transform var(--sse-motion-quick) var(--sse-ease);
  }
  .pick button:hover {
    transform: translateY(-1px);
  }
  .pick b {
    font-size: 17px;
  }
  .pick [aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
    gap: 20px 48px;
    align-items: end;
  }
  dl {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px 24px;
  }
  dl div {
    border-top: var(--sse-line) solid var(--sse-ink);
    padding-top: 5px;
  }
  dt {
    font-size: 13px;
  }
  dd {
    font-size: 26px;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: end;
    gap: 6px 24px;
    margin: 28px 0 10px;
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    font-size: 13px;
  }
  i {
    display: inline-block;
    width: 9px;
    height: 9px;
  }
  .key i {
    margin-right: 6px;
  }
  .tanker {
    background: var(--sse-map-2);
  }
  .store {
    background: var(--sse-map-3);
  }
  .ship {
    background: var(--sse-map-1);
  }
  ol {
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.2fr) minmax(0, 0.8fr);
    gap: 10px 32px;
    padding: 14px 0 18px;
    border-top: var(--sse-line) solid var(--sse-ink);
  }
  li p {
    margin-top: 4px;
  }
  li .count {
    margin: 0 0 7px;
    color: var(--sse-ink);
  }
  .count b {
    font-size: 19px;
  }
  .squares {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
  }
  .small {
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 0;
  }
  .small div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 4px 0;
    border-top: 0;
    border-bottom: var(--sse-line) solid var(--sse-rule);
  }
  .small dd {
    font: 500 14px var(--sse-font-mono);
    white-space: nowrap;
  }
  .warn {
    margin: 16px 0 0;
    padding: 8px 0 8px 14px;
    border-left: 3px solid var(--sse-accent);
    list-style: none;
  }
  .warn li {
    display: block;
    padding: 2px 0;
    border: 0;
  }
  .link {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--sse-ink);
    text-decoration: underline;
    cursor: pointer;
  }
  .link:hover {
    color: var(--sse-accent-ink);
  }
  .foot {
    margin-top: 8px;
    font-size: 13px;
  }
  @media (max-width: 860px) {
    .top,
    li {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 480px) {
    .top dl {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    dd {
      font-size: 22px;
    }
    .pick button {
      flex: 1 1 100%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .pick button {
      transition: none;
    }
  }
</style>
