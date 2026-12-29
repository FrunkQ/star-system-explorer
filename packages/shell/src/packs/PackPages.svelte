<!--
  About this pack (track PP, design sse4/designs/SSE4-pack-pages-design.md): the pages an added pack carries, drawn
  from the app's own blocks. A pack brings data only; every word here is a text node (chart-grammar Words), a picture
  is never loaded from an address, and an action is one of the app's own (a screen, a desk, a walk). A link leaves the
  app only after a second press that shows where it goes. The foot is the app's: what the pack needs, its credits, its
  notice and its licence are always shown and a pack cannot leave them out.
  A mission plan (`scenario`) is the colony planner's own summary (PlanBlock). Not drawn yet: postcards and dates
  (their own package); such a block is passed over.
-->
<script lang="ts">
  import Words from "../../../chart-grammar/src/Words.svelte";
  import { countWords, httpsHost, packFoot, packPages, packScenarios, sayNumber, pagePlain, type PackFoot, type PackPage, type PageBlock, type PageOpens, type PageWords, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { about } from "./about.svelte.ts";
  import PlanBlock from "./PlanBlock.svelte";

  let { ctx, scene }: { ctx: ViewContext; scene: SystemScene } = $props();
  const ws = $derived(ctx.workspace);

  // Every pack of the stack that has something to show, newest first. Read again when the stack changes.
  const shown = $derived.by(() => {
    void ws.revision;
    const st = ctx.session.stack();
    const out: { id: string; foot: PackFoot; pages: PackPage[]; faults: number; counts: ReadonlyMap<string, number> }[] = [];
    for (const p of [...st.base].reverse()) {
      const got = packPages(p, ctx.pages?.screens);
      if (!got.pages.length || out.some((o) => o.id === p.id)) continue;
      out.push({ id: p.id, foot: packFoot(p, st), pages: got.pages, faults: got.faults.length, counts: got.holds.counts });
    }
    return out;
  });
  // Mission plans as the colony planner reads them (each pack's flights read once, malformed plans left out).
  const plans = $derived.by(() => {
    void ws.revision;
    return packScenarios(ctx.session.stack().base).found;
  });
  const planOf = (packId: string, id: string) => {
    const f = plans.find((x) => x.pack === packId);
    const sc = f?.scenarios.find((x) => x.id === id);
    return f && sc ? { sc, books: f.books } : null;
  };
  const pack = $derived(shown.find((p) => p.id === about.pack) ?? shown[0] ?? null);
  const page = $derived(pack ? (pack.pages.find((p) => p.id === about.page) ?? pack.pages[0]!) : null);
  const foot = $derived(pack?.foot ?? null);

  const parts = (w: PageWords) => (typeof w === "string" ? [w] : w);
  const DRAWN: ReadonlySet<PageBlock["block"]> = new Set(["lead", "heading", "words", "steps", "figures", "walk", "open", "table", "link", "scenario"]);
  const blocks = $derived(page ? page.blocks.filter((b) => DRAWN.has(b.block)) : []);

  // A link is shown as where it goes; the first press asks, the second leaves.
  let leaving = $state<string | null>(null);
  $effect(() => {
    void page;
    leaving = null;
  });
  function go(o: PageOpens | { walk: string }) {
    ctx.pages?.open(o);
  }
</script>

<section class="about" aria-label="About this pack" data-about-pack={pack?.id ?? ""}>
  {#if !pack || !page || !foot}
    <p class="none" data-about-none>No added pack has pages yet. Add a pack from <b>Packs</b>, and what it is and how it is used shows here.</p>
  {:else}
    {#if shown.length > 1}
      <nav class="which" aria-label="Packs">
        {#each shown as p (p.id)}
          <button type="button" class:on={p.id === pack.id} aria-pressed={p.id === pack.id} data-about-pick={p.id} onclick={() => ((about.pack = p.id), (about.page = null))}>{p.foot.title}</button>
        {/each}
      </nav>
    {/if}
    {#if pack.pages.length > 1}
      <nav class="tabs" aria-label="Pages of this pack">
        {#each pack.pages as p (p.id)}
          <button type="button" class:on={p.id === page.id} aria-pressed={p.id === page.id} data-about-page={p.id} onclick={() => (about.page = p.id)}>{p.title}</button>
        {/each}
      </nav>
    {/if}

    <article class="page" data-page={page.id}>
      {#if foot.title !== page.title}<p class="eyebrow">{foot.title}</p>{/if}
      <h1>{page.title}</h1>
      {#each blocks as b, i (i)}
        {#if b.block === "lead"}
          <p class="lead" data-block="lead"><Words words={parts(b.words)} /></p>
        {:else if b.block === "heading"}
          <h2 data-block="heading">{pagePlain(b.words)}</h2>
        {:else if b.block === "words"}
          <p data-block="words"><Words words={parts(b.words)} /></p>
        {:else if b.block === "steps"}
          <section data-block="steps">
            {#if b.title}<h2>{b.title}</h2>{/if}
            <ol class="steps">
              {#each b.steps as s, n (n)}
                {@const plain = typeof s === "string" || Array.isArray(s)}
                {@const w = (plain ? s : (s as { words: PageWords }).words) as PageWords}
                {@const o = plain ? undefined : (s as { opens?: PageOpens }).opens}
                <li><span><Words words={parts(w)} /></span>{#if o && ctx.pages}<button type="button" class="linkbtn" data-step-opens onclick={() => go(o)}>Show me ›</button>{/if}</li>
              {/each}
            </ol>
          </section>
        {:else if b.block === "figures"}
          <dl class="figures" data-block="figures">
            {#each b.figures as g, n (n)}
              {#if "count" in g}
                {@const v = pack.counts.get(g.count) ?? 0}
                <div><dt>{sayNumber(v, 3, { decimals: 0 })}</dt><dd>{countWords(g.count, v)}<span class="mark">counted</span></dd></div>
              {:else}
                <div><dt>{g.value}</dt><dd>{g.of}<span class="mark" data-mark={g.mark}>{g.mark}</span></dd></div>
              {/if}
            {/each}
          </dl>
        {:else if b.block === "table"}
          <div class="scroll" data-block="table">
            <table>
              <thead><tr>{#each b.columns as c, n (n)}<th scope="col">{c}</th>{/each}</tr></thead>
              <tbody>{#each b.rows as r, n (n)}<tr>{#each r as c, m (m)}<td>{c}</td>{/each}</tr>{/each}</tbody>
            </table>
          </div>
        {:else if b.block === "open"}
          {#if ctx.pages}<p class="acts" data-block="open"><button type="button" class="go" data-page-opens onclick={() => go(b.opens)}>{pagePlain(b.words)} ›</button></p>{/if}
        {:else if b.block === "walk"}
          {#if ctx.pages}<p class="acts" data-block="walk"><button type="button" class="go alt" data-page-walk={b.walk} onclick={() => go({ walk: b.walk })}>Show me how ›</button></p>{/if}
        {:else if b.block === "scenario"}
          {@const plan = planOf(pack.id, b.id)}
          {#if plan}<PlanBlock {ctx} {scene} pack={pack.id} sc={plan.sc} books={plan.books} />{/if}
        {:else if b.block === "link"}
          {@const host = httpsHost(b.href)}
          {#if host}
            <p class="link" data-block="link">
              {#if leaving === b.href}
                <span class="leave" role="group" aria-label="Leave SSE4">This opens <b>{host}</b> outside SSE4. <a href={b.href} target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" data-leave-go onclick={() => (leaving = null)}>Leave SSE4 ›</a> <button type="button" class="linkbtn" onclick={() => (leaving = null)}>Stay</button></span>
              {:else}
                <button type="button" class="linkbtn" data-leave-ask onclick={() => (leaving = b.href)}>{pagePlain(b.words)}</button> <span class="host">{host}</span>
              {/if}
            </p>
          {/if}
        {/if}
      {/each}
    </article>

    <!-- The app's own foot: never the pack's to write or to leave out. -->
    <footer class="foot" data-about-foot>
      {#if foot.needs.length}
        <p><b>Needs</b> {#each foot.needs as n, i (n.id)}{#if i}{" · "}{/if}<span data-need={n.id} data-met={n.met}>{n.id} {n.range}{n.met ? "" : " (not added)"}</span>{/each}</p>
      {/if}
      {#if foot.credits.length}
        <div><b>Credits</b><ul>{#each foot.credits as c, i (i)}<li>{c.text}{#if c.licence}{" "}<span class="host">{c.licence}</span>{/if}</li>{/each}</ul></div>
      {/if}
      {#if foot.notice}<p class="notice" data-about-notice>{foot.notice}</p>{/if}
      <p class="small"><span data-about-id>{pack.id} {foot.version}</span>{#if foot.licence}{" · "}<span data-about-licence>{foot.licence}</span>{/if}{#if foot.maker}{" · by "}{foot.maker}{/if}</p>
      {#if pack.faults}<p class="small" data-about-faults>{pack.faults === 1 ? "One part of this pack's pages could not be shown." : `${pack.faults} parts of this pack's pages could not be shown.`}</p>{/if}
    </footer>
  {/if}
</section>

<style>
  .about {
    height: 100%;
    overflow: auto;
    padding: 20px 28px 40px;
    color: var(--sse-ink);
    font-size: 15px;
    line-height: 1.5;
  }
  .none {
    color: var(--sse-ink-muted);
    max-width: 60ch;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0 0 10px;
  }
  nav button {
    font: inherit;
    font-size: 13px;
    padding: 4px 10px;
    border: var(--sse-line, 1px) solid var(--sse-rule, currentColor);
    background: transparent;
    color: var(--sse-ink-muted);
    cursor: pointer;
  }
  nav button.on {
    color: var(--sse-ink);
    border-color: var(--sse-ink);
  }
  .tabs {
    margin-bottom: 18px;
  }
  .page {
    max-width: 72ch;
  }
  .eyebrow {
    margin: 0 0 2px;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  h1 {
    margin: 0 0 10px;
    font-size: 26px;
    font-weight: 600;
    letter-spacing: 0;
    text-wrap: balance;
  }
  h2 {
    margin: 22px 0 6px;
    font-size: 16px;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
    color: var(--sse-ink);
  }
  p {
    margin: 0 0 10px;
  }
  .lead {
    font-size: 18px;
    line-height: 1.45;
    margin-bottom: 14px;
  }
  .steps {
    margin: 0 0 10px;
    padding-left: 1.4em;
  }
  .steps li {
    margin: 0 0 6px;
  }
  .steps li .linkbtn {
    margin-left: 8px;
  }
  .figures {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 28px;
    margin: 14px 0 16px;
  }
  .figures dt {
    font-family: var(--sse-font-mono);
    font-size: 24px;
    font-variant-numeric: tabular-nums;
  }
  .figures dd {
    margin: 0;
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
  .mark {
    margin-left: 6px;
    font-family: var(--sse-font-mono);
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .scroll {
    overflow-x: auto;
    margin: 0 0 12px;
  }
  table {
    border-collapse: collapse;
    font-size: 14px;
  }
  th,
  td {
    text-align: left;
    padding: 4px 14px 4px 0;
    border-bottom: var(--sse-line, 1px) solid var(--sse-rule, currentColor);
    vertical-align: top;
  }
  th {
    font-weight: 600;
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .acts {
    margin: 14px 0;
  }
  .go {
    font: inherit;
    padding: 6px 14px;
    border: var(--sse-line, 1px) solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-ground);
    cursor: pointer;
  }
  .go.alt {
    background: transparent;
    color: var(--sse-ink);
  }
  .linkbtn {
    font: inherit;
    padding: 0;
    border: 0;
    background: none;
    color: var(--sse-accent);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .host {
    font-family: var(--sse-font-mono);
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .leave a {
    color: var(--sse-accent);
  }
  .foot {
    max-width: 72ch;
    margin-top: 28px;
    padding-top: 12px;
    border-top: var(--sse-line, 1px) solid var(--sse-rule, currentColor);
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .foot b {
    color: var(--sse-ink);
    font-weight: 600;
    margin-right: 6px;
  }
  .foot ul {
    margin: 2px 0 10px;
    padding-left: 1.2em;
  }
  .notice {
    color: var(--sse-ink);
  }
  .small {
    font-family: var(--sse-font-mono);
    font-size: 11px;
    margin-bottom: 4px;
  }
  :is(button, a):focus-visible {
    outline: 2px solid var(--sse-accent);
    outline-offset: 2px;
  }
</style>
