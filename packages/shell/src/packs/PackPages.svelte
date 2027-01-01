<!--
  About this pack (track PP, design sse4/designs/SSE4-pack-pages-design.md): the pages an added pack carries, drawn
  from the app's own blocks. A pack brings data only; every word here is a text node (chart-grammar Words), a picture
  is never loaded from an address, and an action is one of the app's own (a screen, a desk, a walk). A link leaves the
  app only after a second press that shows where it goes. The foot is the app's: what the pack needs, its credits, its
  notice and its licence are always shown and a pack cannot leave them out.
  A mission plan (`scenario`) is the colony planner's own summary (PlanBlock). Not drawn yet: postcards and dates
  (their own package); such a block is passed over.
  Pages of your own (PP2) are made here by hand on the Edit desk, with the shared editor (chart-grammar Maker, track
  MK): the page in pencil is drawn beside it by the same blocks, as it will read. They are kept in the campaign's own
  pack ("Yours"), which shows here like any pack.
-->
<script lang="ts">
  import Maker from "../../../chart-grammar/src/Maker.svelte";
  import Words from "../../../chart-grammar/src/Words.svelte";
  import { blockFaults, draftKey, draftName, MAKING_ON, PAGE_SCHEMA, shows, YOURS_PACK, type Json, type PageKindHolds } from "../../../ui-contract/src/index.ts";
  import { countWords, httpsHost, packFoot, packPages, packScenarios, plainPage, sayNumber, pagePlain, type PackFoot, type PackPage, type PageBlock, type PageOpens, type PageWords, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { about } from "./about.svelte.ts";
  import { loadSets, postcardSets } from "../postcards/sets.svelte.ts";
  import { goPostcard } from "../postcards/visits.svelte.ts";
  import PlanBlock from "./PlanBlock.svelte";

  let { ctx, scene }: { ctx: ViewContext; scene: SystemScene } = $props();
  const ws = $derived(ctx.workspace);

  // Every pack of the stack that has something to show, newest first. Read again when the stack changes.
  const shown = $derived.by(() => {
    void ws.revision;
    const st = ctx.session.stack();
    const out: { id: string; foot: PackFoot; pages: PackPage[]; faults: number; counts: ReadonlyMap<string, number>; own: ReadonlySet<string> }[] = [];
    for (const p of [...st.base].reverse()) {
      const got = packPages(p, ctx.pages?.screens);
      // An added pack that wrote no pages still says what it is and what it adds.
      if (!got.pages.length && st.added.some((a) => a.id === p.id)) {
        const plain = plainPage(p);
        if (plain) got.pages.push(plain);
      }
      if (!got.pages.length || out.some((o) => o.id === p.id)) continue;
      // The two things a published pack owes (`need`) are not parts that could not be shown.
      const own = (p as { provides?: { other?: { pages?: unknown } } }).provides?.other?.pages;
      out.push({ id: p.id, foot: packFoot(p, st), pages: got.pages, faults: got.faults.filter((f) => !f.need).length, counts: got.holds.counts, own: new Set(Array.isArray(own) ? own.map((x) => String((x as { id?: unknown } | null)?.id)) : []) });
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

  // The pack's own postcards along the top of its first page, each a press from where it was taken (postcards/arrive.ts).
  $effect(() => {
    void ws.revision;
    void loadSets(ctx.session.stack().base);
  });
  const cards = $derived(pack ? postcardSets.list.filter((x) => x.pack === pack.id).flatMap((set) => set.cards.map((card) => ({ set, card }))) : []);

  const parts = (w: PageWords) => (typeof w === "string" ? [w] : w);
  const DRAWN: ReadonlySet<PageBlock["block"]> = new Set(["lead", "heading", "words", "steps", "figures", "walk", "open", "table", "link", "scenario"]);
  const drawn = (p: PackPage) => p.blocks.filter((b) => DRAWN.has(b.block));

  // Pages of your own, by hand (PP2). A page in pencil is in front: the editor, and the page as it will read.
  const desk = $derived(ctx.making?.desk);
  const kind = $derived(desk?.kind("page"));
  const canMake = $derived(!!kind && shows(MAKING_ON, ws.desk ?? "explore"));
  const draft = $derived.by(() => {
    const d = canMake ? desk?.front : undefined;
    return d && d.kind === "page" ? d : null;
  });
  const drafts = $derived(canMake ? (desk?.drafts ?? []).filter((d) => d.kind === "page") : []);
  const pencil = $derived.by(() => {
    void ws.revision;
    if (!draft || !kind || !desk) return null;
    const holds = desk.holds(kind) as PageKindHolds;
    const all = Array.isArray(draft.doc.blocks) ? draft.doc.blocks : [];
    const good = all.filter((b) => !blockFaults(b, holds).length) as unknown as PageBlock[];
    return { holds, page: { schema: PAGE_SCHEMA, id: String(draft.doc.id), title: draftName(kind, draft.doc), blocks: good } as PackPage, left: all.length - good.length };
  });
  let why = $state<string | null>(null);
  async function make(command: string, args: Record<string, Json> = {}) {
    why = (await ctx.making?.run(command, args)) ?? null;
    return why;
  }
  /** The editor's door: a saved page is the one in front afterwards. */
  async function run(command: string, args?: Record<string, Json>) {
    const id = draft ? String(draft.doc.id) : null;
    const said = await ctx.making?.run(command, args);
    if (command === "draft_save" && said === undefined && id) (about.pack = YOURS_PACK), (about.page = id);
    return said;
  }
  const mine = $derived(pack?.id === YOURS_PACK);
  type Table = { block?: string; columns?: string[]; rows?: string[][] };

  // A link is shown as where it goes; the first press asks, the second leaves.
  let leaving = $state<string | null>(null);
  $effect(() => {
    void page;
    leaving = null;
    why = null;
  });
  function go(o: PageOpens | { walk: string }) {
    ctx.pages?.open(o);
  }
</script>

{#snippet sheet(pg: PackPage, packId: string, counts: ReadonlyMap<string, number>, over: string | null)}
    <article class="page" data-page={pg.id}>
      {#if over && over !== pg.title}<p class="eyebrow">{over}</p>{/if}
      <h1>{pg.title}</h1>
      {#each drawn(pg) as b, i (i)}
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
                {@const v = counts.get(g.count) ?? 0}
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
          {@const plan = planOf(packId, b.id)}
          {#if plan}<PlanBlock {ctx} {scene} pack={packId} sc={plan.sc} books={plan.books} />{/if}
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
{/snippet}

{#snippet making()}
  {#if canMake}
    <p class="make" data-page-make>
      {#if pack && page && mine}
        <button type="button" data-page-change onclick={() => make("draft_open", { kind: "page", id: page.id })}>Change this page</button>
        {#if pack.pages.length > 1}
          <button type="button" data-page-earlier disabled={pack.pages[0] === page} onclick={() => make("yours_move", { kind: "page", id: page.id, by: -1 })}>Earlier</button>
          <button type="button" data-page-later disabled={pack.pages.at(-1) === page} onclick={() => make("yours_move", { kind: "page", id: page.id, by: 1 })}>Later</button>
        {/if}
        <button type="button" data-page-remove onclick={() => make("yours_remove", { kind: "page", id: page.id })}>Take it out</button>
      {:else if pack && page && pack.own.has(page.id)}
        <button type="button" data-page-copy onclick={() => make("start_from", { kind: "page", thing: `${pack.id}/${page.id}` })}>Make my own from this</button>
      {/if}
      <button type="button" data-page-new onclick={() => make("make_new", { kind: "page" })}>New page of your own</button>
      {#each drafts as d (draftKey(d))}
        <button type="button" class="pencil" data-page-draft={String(d.doc.id)} onclick={() => make("draft_open", { kind: "page", id: String(d.doc.id) })}>Go back to {draftName(kind!, d.doc)}, not saved yet</button>
      {/each}
      {#if why}<span class="why" role="status" data-page-why>{why}</span>{/if}
    </p>
  {:else if kind && ctx.toEdit}
    <p class="make"><button type="button" class="linkbtn" data-page-to-edit onclick={() => ctx.toEdit?.()}>Write pages of your own on the Edit desk</button></p>
  {/if}
{/snippet}

<section class="about" aria-label="About this pack" data-about-pack={draft ? YOURS_PACK : (pack?.id ?? "")}>
  {#if ctx.pages?.back}
    <p class="out"><button type="button" data-about-back onclick={() => ctx.pages?.back?.go()}>‹ Back to {ctx.pages.back.to}</button></p>
  {/if}
  <div class:editing={!!draft}>
  {#if draft && kind && pencil && desk}
    <div class="edit" data-page-editor>
      <Maker {kind} {draft} part={desk.part} holds={pencil.holds} faults={desk.faults(draft)} canUndo={desk.canUndo(draft)} {run}>
        {#snippet own(p)}
          {@const t = p.value as Table}
          {#if t.block === "table" && Array.isArray(t.columns) && Array.isArray(t.rows)}
            <div class="scroll cells" data-table-cells>
              <table>
                <thead><tr>{#each t.columns as c, n (n)}<th scope="col"><input type="text" aria-label="Column {n + 1}" value={c} oninput={(e) => run("draft_set", { part: p.id, field: `columns.${n}`, value: e.currentTarget.value })} /></th>{/each}</tr></thead>
                <tbody>
                  {#each t.rows as r, m (m)}
                    <tr>{#each r as c, n (n)}<td><input type="text" aria-label="Row {m + 1}, {t.columns[n] || `column ${n + 1}`}" value={c} oninput={(e) => run("draft_set", { part: p.id, field: `rows.${m}.${n}`, value: e.currentTarget.value })} /></td>{/each}</tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        {/snippet}
      </Maker>
      <p class="small marks">Put <b>**</b> round words to make them bold, <b>~~</b> to make them quiet.</p>
    </div>
    <div class="live" data-page-live>
      <p class="eyebrow">As it will read</p>
      {@render sheet(pencil.page, YOURS_PACK, pencil.holds.counts, null)}
      {#if pencil.left}<p class="small" data-page-left>{pencil.left === 1 ? "One part is not shown until it is put right." : `${pencil.left} parts are not shown until they are put right.`}</p>{/if}
    </div>
  {:else if !pack || !page || !foot}
    <p class="none" data-about-none>No pack has pages yet. Add one from <b>Packs</b>.</p>
    {@render making()}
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
    {@render making()}

    {#if cards.length && page.id === pack.pages[0]?.id}
      <section class="cards" data-about-postcards>
        <p class="small">Press a postcard to go there.</p>
        <ul>
          {#each cards as { set, card } (`${set.id}:${card.id}`)}
            <li><button type="button" data-postcard-press={card.id} onclick={() => goPostcard(card, set)}>{#if card.stamp}<img src={card.stamp} alt="" loading="lazy" />{:else}<span class="blank"></span>{/if}<span>{card.name}</span></button></li>
          {/each}
        </ul>
      </section>
    {/if}
    {@render sheet(page, pack.id, pack.counts, foot.title)}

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
  </div>
</section>

<style>
  .about {
    padding: 0 28px 40px;
    color: var(--sse-ink);
    font-size: 15px;
    line-height: 1.5;
  }
  /* The way back stays in sight however far down the page is read: the page does not scroll itself (the screen's own
     area does), or this would have nothing to stay in. */
  .out {
    position: sticky;
    top: 0;
    z-index: 1;
    margin: 0 0 12px;
    padding: 12px 0 8px;
    background: var(--sse-ground);
  }
  .out button {
    padding: 5px 12px;
    border: var(--sse-line, 1px) solid var(--sse-ink);
    background: none;
    color: inherit;
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  /* The editor and the page side by side. */
  .editing {
    display: grid;
    grid-template-columns: minmax(0, 440px) minmax(0, 1fr);
    gap: 28px;
  }
  .edit,
  .live {
    min-height: 0;
    overflow: auto;
  }
  .edit {
    border-right: var(--sse-line) solid var(--sse-rule);
    padding-right: 18px;
  }
  @media (max-width: 900px) {
    .editing {
      grid-template-columns: minmax(0, 1fr);
    }
    .edit,
    .live {
      overflow: visible;
    }
    .edit {
      border-right: 0;
      padding-right: 0;
    }
  }
  .cards ul {
    display: flex;
    gap: 10px;
    margin: 0 0 18px;
    padding: 0 0 6px;
    overflow-x: auto;
    list-style: none;
  }
  .cards button {
    display: grid;
    align-content: start;
    width: 132px;
    padding: 0 0 5px;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    background: var(--sse-ground-raised);
    color: inherit;
    font: inherit;
    font-size: 12px;
    text-align: left;
    overflow: hidden;
    cursor: pointer;
  }
  .cards button:hover {
    border-color: var(--sse-ink);
  }
  .cards img,
  .cards .blank {
    display: block;
    width: 100%;
    aspect-ratio: 1 / 1;
    object-fit: cover;
    background: #000;
  }
  .cards button span:last-child {
    padding: 4px 6px 0;
  }
  .marks {
    padding: 0 10px;
  }
  .make {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px;
    margin: 0 0 14px;
  }
  .make button:not(.linkbtn) {
    padding: 3px 10px;
    border: var(--sse-line) solid var(--sse-rule);
    background: none;
    color: inherit;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  .make button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .make .pencil {
    border-style: dashed;
  }
  .make .why {
    color: var(--sse-alert);
    font-size: 13px;
  }
  .cells input {
    width: 100%;
    min-width: 7ch;
    box-sizing: border-box;
    padding: 2px 4px;
    border: var(--sse-line) solid var(--sse-rule);
    background: none;
    color: inherit;
    font: inherit;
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
