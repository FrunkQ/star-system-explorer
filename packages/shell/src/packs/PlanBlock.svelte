<!--
  A mission plan on a pack's page (track PP, the `scenario` block; agreed with the colony planner, 29 Dec 2026). It
  computes nothing of its own: the sentence and the figures are the planner's `scenarioSummary` of its `scenarioCount`,
  so this block and the Mission scenarios screen cannot disagree. The name and what it is about show at once; the
  count follows (a plan with no flights in the pack asks the kernel). "Open the plan" is the planner's own command.
-->
<script lang="ts">
  import { keyOf, scenarioCount, scenarioSummary, type FlightBooks, type Scenario, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";

  let { ctx, scene, pack, sc, books }: { ctx: ViewContext; scene: SystemScene; pack: string; sc: Scenario; books: FlightBooks } = $props();

  const names = $derived(new Map(scene.subjects.map((s) => [s.address, s.label])));
  const nameOf = (a: string) => {
    const name = names.get(a) ?? keyOf(a).replace(/^./, (c) => c.toUpperCase());
    return name === "Moon" ? "the Moon" : name;
  };

  let short = $state<ReturnType<typeof scenarioSummary> | null>(null);
  let why = $state<string | null>(null);
  $effect(() => {
    const [s, b] = [sc, books];
    short = null;
    why = null;
    let gone = false;
    scenarioCount(ctx.session, b, s).then(
      (c) => gone || (short = scenarioSummary(s, c, b.calendar, nameOf)),
      () => gone || (why = "This plan could not be added up here. Mission scenarios says why."),
    );
    return () => void (gone = true);
  });
</script>

<section class="plan" data-block="scenario" data-scenario={sc.id} aria-busy={!short && !why}>
  <h2>{sc.name}</h2>
  {#if short}
    <p class="answer" data-plan-answer>{short.answer}</p>
    <dl class="figures">
      {#each short.figures as f (f.k)}<div data-plan-figure={f.k}><dt>{f.text}</dt><dd>{f.label}</dd></div>{/each}
    </dl>
  {:else}
    <p class="about">{sc.about}</p>
    <p class="wait" role="status">{why ?? "Adding it up…"}</p>
  {/if}
  {#if ctx.openScenario}<p class="acts"><button type="button" class="go alt" data-plan-open onclick={() => ctx.openScenario?.(`${pack}/${sc.id}`)}>Open the plan ›</button></p>{/if}
</section>

<style>
  .plan {
    margin: 18px 0;
    padding: 12px 16px 14px;
    border: var(--sse-line, 1px) solid var(--sse-rule, currentColor);
  }
  h2 {
    margin: 0 0 6px;
    font-size: 16px;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
    color: var(--sse-ink);
  }
  p {
    margin: 0 0 10px;
  }
  .answer {
    font-size: 17px;
    line-height: 1.4;
    text-wrap: pretty;
  }
  .about,
  .wait {
    color: var(--sse-ink-muted);
  }
  .figures {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 10px 20px;
    margin: 12px 0;
  }
  .figures dt {
    font-family: var(--sse-font-mono);
    font-size: 20px;
    font-variant-numeric: tabular-nums;
  }
  .figures dd {
    margin: 0;
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
  .acts {
    margin: 12px 0 0;
  }
  .go {
    font: inherit;
    padding: 6px 14px;
    border: var(--sse-line, 1px) solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .go:focus-visible {
    outline: 2px solid var(--sse-accent);
    outline-offset: 2px;
  }
</style>
