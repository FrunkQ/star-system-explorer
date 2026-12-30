<!--
  The figures a plan rests on, to argue with (MS2): each with where it comes from, a slider, and how many launches a
  quarter more or a quarter less of it makes. A change goes through the `scenario_set` command.
-->
<script lang="ts">
  import { MARK_WORDS, changedScenario, packFigure, fitFigure, sayNumber, type FleetPlan, type Scenario, type ScenarioFigure, type ViewContext } from "../../../ui-contract/src/index.ts";

  let { ctx, sc, changes, work }: { ctx: ViewContext; sc: Scenario; changes: Record<string, number>; work: (sc: Scenario) => Promise<FleetPlan[]> } = $props();

  const figures = $derived(sc.figures ?? []);
  const valueOf = (f: ScenarioFigure) => changes[f.id] ?? packFigure(sc, f);
  const say = (f: ScenarioFigure, v: number) => `${sayNumber(v, 4)}${f.unit ? ` ${f.unit}` : ""}`;

  // A figure that moves one step's numbers is listed under that step; the rest are the whole plan's.
  const groups = $derived.by(() => {
    const stepOf = (f: ScenarioFigure) => {
      const ids = new Set(f.moves.map((m) => m.split(".")[0]!));
      return ids.size === 1 ? [...ids][0]! : "";
    };
    return [{ id: "", name: "The whole plan" }, ...sc.steps, ...(sc.home ?? [])].map((g) => ({ id: g.id, name: g.name, figures: figures.filter((f) => stepOf(f) === g.id) })).filter((g) => g.figures.length);
  });

  // What a quarter more and a quarter less of each does to the launches, once the sliders rest.
  let moved = $state.raw<Record<string, { less: number; more: number }>>({});
  const launches = (all: FleetPlan[]) => all.slice(0, sc.steps.length).reduce((a, p) => a + p.ship_launches + p.tankers + p.stores, 0);
  $effect(() => {
    const [now, list] = [{ ...changes }, figures];
    let live = true;
    const wait = setTimeout(async () => {
      try {
        const base = launches(await work(changedScenario(sc, now)));
        const out: Record<string, { less: number; more: number }> = {};
        for (const f of list) {
          const v = now[f.id] ?? packFigure(sc, f);
          const by = Math.max(v / 4, f.by);
          const [less, more] = await Promise.all([v - by, v + by].map(async (x) => launches(await work(changedScenario(sc, { ...now, [f.id]: fitFigure(f, x) }))) - base));
          if (!live) return;
          out[f.id] = { less: less!, more: more! };
        }
        moved = out;
      } catch {
        if (live) moved = {};
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  });
  const change = (x: number) => (x > 0 ? `+${sayNumber(x, 9)}` : x < 0 ? `−${sayNumber(-x, 9)}` : "no change");
  const most = $derived(Math.max(1, ...Object.values(moved).flatMap((m) => [Math.abs(m.less), Math.abs(m.more)])));
</script>

<section class="figures" aria-label="Change the figures" data-scenario-figures>
  <h3>Change the figures</h3>
  <p class="lede">Move one and the flights are worked out again. Nothing in the pack changes. The bars show the launches a quarter less, or a quarter more, of it makes.</p>
  {#each groups as g (g.id)}
    <h4>{g.name}</h4>
    <ul>
      {#each g.figures as f (f.id)}
        {@const v = valueOf(f)}
        {@const m = moved[f.id]}
        <li class:mine={changes[f.id] !== undefined} data-figure={f.id}>
          <div class="what">
            <label for="figure-{f.id}">{f.name}</label> <span class="tag">{MARK_WORDS[f.mark]}</span>
            {#if f.why}<p>{f.why}</p>{/if}
          </div>
          <div class="set">
            <input id="figure-{f.id}" type="range" min={f.least} max={f.most} step={f.by} value={v} aria-valuetext={say(f, v)} oninput={(e) => ctx.setScenario?.(f.id, e.currentTarget.valueAsNumber)} />
            <output for="figure-{f.id}" data-figure-value>{say(f, v)}</output>
            {#if changes[f.id] !== undefined}<button type="button" onclick={() => ctx.resetScenario?.(f.id)} data-figure-back>Back to {say(f, packFigure(sc, f))}</button>{/if}
          </div>
          <p class="moves" data-figure-moves={m ? `${m.less},${m.more}` : undefined}>
            {#if m}
              {#each [["less", m.less], ["more", m.more]] as const as [way, x] (way)}
                <span><i class:fewer={x < 0} style:width="{(Math.abs(x) / most) * 60}px"></i>{way}: {change(x)}</span>
              {/each}
            {/if}
          </p>
        </li>
      {/each}
    </ul>
  {/each}
</section>

<style>
  .figures {
    margin-top: 28px;
  }
  h3,
  h4 {
    margin: 0;
    font-family: var(--sse-font-display);
    font-weight: 600;
    line-height: 1.15;
  }
  h3 {
    font-size: 24px;
  }
  h4 {
    margin-top: 18px;
    font-size: 19px;
  }
  p {
    margin: 0;
    color: var(--sse-ink-muted);
  }
  .lede {
    margin-top: 6px;
    max-width: 68ch;
  }
  ul {
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.2fr) minmax(0, 0.8fr);
    gap: 4px 32px;
    align-items: center;
    padding: 8px 0;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  .what p {
    font-size: 13px;
    line-height: 1.4;
  }
  .tag {
    display: inline-block;
    margin-left: 6px;
    padding: 0 7px;
    border: var(--sse-line) solid var(--sse-ink-muted);
    font: 400 12px/1.7 var(--sse-font-body);
    color: var(--sse-ink-muted);
  }
  .set {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 14px;
  }
  input {
    flex: 1 1 150px;
    min-width: 0;
    height: 28px;
    accent-color: var(--sse-ink);
  }
  output {
    min-width: 84px;
    font: 500 15px var(--sse-font-mono);
  }
  .mine output {
    color: var(--sse-accent-ink);
  }
  button {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
    text-decoration: underline;
    cursor: pointer;
  }
  button:hover {
    color: var(--sse-accent-ink);
  }
  .moves {
    display: grid;
    gap: 2px;
    font-size: 13px;
  }
  .moves span {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .moves i {
    height: 7px;
    background: var(--sse-map-2);
  }
  .moves i.fewer {
    background: var(--sse-map-1);
  }
  @media (max-width: 860px) {
    li {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
