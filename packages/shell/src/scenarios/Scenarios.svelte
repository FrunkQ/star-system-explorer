<!--
  Mission scenarios (MS1, design SSE4-mission-scenarios-design.md section 2): pick a plan, read the answer as a sentence
  and six figures, see its flights drawn against the distance between the worlds, then each step. Every number is
  counted from the pack's own flights (ui-contract scenario.ts); the record gives only words. Read only.
-->
<script lang="ts" module>
  // Which plan was open, kept while the page is, so leaving the screen and coming back does not lose it.
  let last = "";
</script>

<script lang="ts">
  import { countScenario, keyOf, dateOf, formatDate, lookAtSecond, fromPresent, packScenarios, sayNumber, seenSecond, sincePresent, type StepCount, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import Plan from "./Plan.svelte";

  let { ctx, scene }: { ctx: ViewContext; scene: SystemScene } = $props();
  const ws = $derived(ctx.workspace);

  // Read again only when the stack changes: a pack's flights do not move with the campaign's edits.
  const hash = $derived((void ws.revision, ctx.session.stack().hash));
  const read = $derived((void hash, packScenarios(ctx.session.stack().base)));
  const plans = $derived(read.found.flatMap((p) => p.scenarios.map((sc) => ({ key: `${p.pack}/${sc.id}`, sc, label: p.label, books: p.books, count: countScenario(p.books, sc) }))));
  let chosen = $state(last);
  const plan = $derived(plans.find((p) => p.key === chosen) ?? plans[0]);
  const pick = (key: string) => (chosen = last = key);

  const n = (x: number) => sayNumber(Math.round(x), 9);
  const tonnes = (x: number) => `${n(x)} t`;
  const many = (x: number, one: string, more: string) => `${n(x)} ${x === 1 ? one : more}`;
  const day = (s: number) => (plan ? formatDate(plan.books.calendar, s) : "");
  const month = (s: number) => {
    const d = plan && dateOf(plan.books.calendar, s);
    return d ? `${d.month ?? ""} ${d.year}`.trim() : "";
  };
  const days = (s: number) => (plan ? Math.round(s / plan.books.calendar.day_s) : 0);
  const names = $derived(new Map(scene.subjects.map((s) => [s.address, s.label])));
  const nameOf = (a: string) => names.get(a) ?? keyOf(a).replace(/^./, (c) => c.toUpperCase());
  const MARKS: Record<string, string> = { recorded: "flown", planned: "announced", estimated: "our guess" };

  const answer = $derived(plan ? plan.sc.answer.replace("{launches}", n(plan.count.all.launches)).replace("{people}", n(plan.count.all.people.length)) : "");
  const figures = $derived.by(() => {
    if (!plan) return [];
    const a = plan.count.all;
    return [
      { k: "ships", label: `Ships that go to ${nameOf(plan.sc.to)}`, text: n(a.ships) },
      { k: "tankers", label: "Tanker flights", text: n(a.tankers) },
      { k: "stores", label: "Fuel stores in orbit", text: n(a.stores) },
      { k: "poured", label: "Fuel poured in orbit", text: tonnes(a.poured_t) },
      { k: "landed", label: "Cargo landed", text: tonnes(a.landed_t) },
      { k: "people", label: "First people land", text: plan.count.first_people_s === null ? "nobody goes" : month(plan.count.first_people_s) },
    ];
  });

  // The least and the most of a step's crossings, said once when they agree.
  const span = (c: StepCount) => {
    const d = c.crossings.map((x) => days(x.arrive_s - x.leave_s));
    const [lo, hi] = [Math.min(...d), Math.max(...d)];
    return lo === hi ? many(lo, "day", "days") : `${n(lo)} to ${n(hi)} days`;
  };
  const at = $derived(sincePresent(seenSecond(ws)));
  const go = (s: number) => lookAtSecond(ws, fromPresent(s));
  // One square a launch, in the order they matter: tankers, stores, ships.
  const squares = (c: StepCount) => [["tanker", c.tankers], ["store", c.stores], ["ship", c.ships]] as const;
</script>

<section class="scenarios" data-scenarios aria-label="Mission scenarios">
  {#if !plan}
    <h2>Mission scenarios</h2>
    <p class="muted" data-scenarios-none>{read.problems[0] ?? "No pack in this campaign carries a plan to count. Add one that does, such as Starship to Mars, from Campaign."}</p>
  {:else}
    {@const sc = plan.sc}
    {@const c = plan.count}
    {#if plans.length > 1}
      <div class="pick" role="group" aria-label="Scenarios">
        {#each plans as p (p.key)}
          <button type="button" aria-pressed={p === plan} onclick={() => pick(p.key)} data-scenario-pick={p.sc.id}>
            <b>{p.sc.name}</b><span>{many(p.count.all.launches, "launch", "launches")}</span>
          </button>
        {/each}
      </div>
    {/if}
    <div class="top">
      <div>
        <h2 data-scenario-answer>{answer}</h2>
        <p class="lede">{sc.about}</p>
        {#if c.marks.length === 1}<p class="tags"><span class="tag" data-scenario-mark>The flights are {MARKS[c.marks[0]!] ?? c.marks[0]}</span></p>{/if}
      </div>
      <dl>
        {#each figures as f (f.k)}<div data-scenario-figure={f.k}><dt>{f.label}</dt><dd>{f.text}</dd></div>{/each}
      </dl>
    </div>

    <Plan {ctx} {scene} {sc} count={c} calendar={plan.books.calendar} {nameOf} at_s={at} ongo={go} />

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
            <h4>{words.name}{#if c.marks.length > 1 && first}<span class="tag">{MARKS[first.mark] ?? first.mark}</span>{/if}</h4>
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
    <p class="foot">Counted from the flights in {plan.label}. Launches are from {nameOf(sc.from)}; the way home is not in them.</p>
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
