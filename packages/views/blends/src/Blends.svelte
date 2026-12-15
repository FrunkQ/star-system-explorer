<!-- The Workshop's Sensors screen (camera bar CB3; Alex 11 Dec 2026). The blends on offer, built in and the viewer's
     own, and the maker for one of them. Built on the one lens record and the one sensor panel drawing, not a second
     system: a kept blend joins the lens list (the shell reads `writeMade("blends")`), so it is in the sensor panel's
     blends beside the built-ins at every level and in every view that lays layers, and a postcard taken in it carries
     it whole. The viewer's blends leave the browser as a pack and come back exactly. Presentation only. -->
<script lang="ts">
  import { untrack } from "svelte";
  import { BlendMaker } from "../../../chart-grammar/src/index.ts";
  import { EYE_LENS, blendLenses, blendPack, blendsFromPack, copyBlend, deviceMaxLayers, newBlend, onMade, readBlends, readMade, savedBlend, viewLensById, viewLenses, withLens, writeMade, type ViewContext, type ViewLens } from "../../../ui-contract/src/index.ts";

  let { ctx }: { ctx: ViewContext } = $props();
  const ws = untrack(() => ctx.workspace);

  let mine = $state<ViewLens[]>(readBlends(readMade("blends")));
  $effect(() => onMade((k) => k === "blends" && (mine = readBlends(readMade("blends")))));
  // What is open in the maker: a new draft, or one of the viewer's own by id.
  let open = $state<{ start: ViewLens; fresh: boolean } | null>(null);
  let said = $state<string | null>(null);

  // Lenses a blend can start from: every lens that takes light (the chart's own colours and fields are left out).
  const starts = $derived((void mine, viewLenses().filter((l) => l.mode !== "symbols" && !l.layers.some((x) => "field" in x.source))));
  const builtIn = $derived((void mine, blendLenses().filter((l) => l.origin === "shipped" || l.origin === "pack")));
  const ids = $derived(mine.map((l) => l.id));
  const inUse = $derived(ws.view?.lens);

  function startNew(fromId?: string) {
    const from = fromId ? viewLensById(fromId, ws.view?.blend) : undefined;
    open = { start: newBlend(from, ids), fresh: true };
    said = null;
  }
  function edit(id: string) {
    const l = mine.find((x) => x.id === id);
    if (l) ((open = { start: l, fresh: false }), (said = null));
  }
  // The sensor panel's ask: Make a new blend from the sensor in use, or Edit one of yours.
  let lastAsk = 0;
  $effect(() => {
    const a = ws.blendAsk;
    if (!a || a.n === lastAsk) return;
    lastAsk = a.n;
    untrack(() => (a.edit && mine.some((l) => l.id === a.from) ? edit(a.from) : startNew(a.from)));
  });
  // First visit with nothing asked: start from the lens in use.
  if (!untrack(() => ws.blendAsk)) untrack(() => startNew(ws.view?.lens));

  function keep(list: ViewLens[]): string | null {
    const why = writeMade("blends", list.map(savedBlend));
    if (why) return `Not kept: ${why}`;
    mine = list;
    return null;
  }
  function save(l: ViewLens, look: boolean): string | null {
    const b = { ...l, origin: "mine" as const };
    const why = keep([...mine.filter((x) => x.id !== b.id), b]);
    if (why) return why;
    open = { start: b, fresh: false };
    said = look ? `Kept ${b.name}, and on the view.` : `Kept ${b.name}. It is in the sensor panel's blends.`;
    // The view in front follows: Keep and look puts it on; a blend already in use there takes the new layers.
    const v = ws.view;
    if (v && (look || v.lens === b.id)) ws.pickView?.(withLens(v, b.id, b));
    return null;
  }
  function remove(id: string) {
    const name = mine.find((x) => x.id === id)?.name ?? id;
    if (keep(mine.filter((x) => x.id !== id))) return;
    open = null;
    said = `${name} is deleted. Postcards taken in it still carry it.`;
    const v = ws.view;
    if (v?.lens === id) ws.pickView?.(withLens(v, EYE_LENS));
  }
  function copy(l: ViewLens) {
    open = { start: copyBlend(l, `${l.name} (copy)`, ids), fresh: true };
  }

  // Leaving the browser: the viewer's blends as a pack, and a pack's blends taken in as the viewer's own.
  const packHref = $derived(mine.length ? URL.createObjectURL(new Blob([JSON.stringify(blendPack(mine, { id: "mine.blends" }), null, 1)], { type: "application/json" })) : "");
  $effect(() => {
    const h = packHref;
    return () => h && URL.revokeObjectURL(h);
  });
  async function load(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!f) return;
    let doc: unknown;
    try {
      doc = JSON.parse(await f.text());
    } catch {
      return void (said = "That file is not a pack (it is not JSON).");
    }
    const r = blendsFromPack(doc, "mine");
    const ids = new Set(r.blends.map((b) => b.id));
    const why = r.blends.length ? keep([...mine.filter((x) => !ids.has(x.id)), ...r.blends]) : null;
    said = why ?? [r.blends.length ? `Loaded ${r.blends.map((b) => b.name).join(", ")}.` : r.problems.length ? "" : "That pack has no blends.", ...r.problems.map((p) => `Left out ${p}.`)].filter(Boolean).join(" ");
  }
</script>

<div class="sensors" data-blends-screen>
  <aside class="list">
    <h2>Sensors</h2>
    <p class="lede">A blend lays several kinds of light into one picture, each in its own colour. The built-in ones are below; make your own and it joins them in every view's sensor panel.</p>
    <div class="k">Your blends</div>
    {#if mine.length}
      <ul data-blends-mine>
        {#each mine as l (l.id)}
          <li><button type="button" class="pick" class:on={open && !open.fresh && open.start.id === l.id} onclick={() => edit(l.id)} data-blend-mine={l.id}>{l.name}</button>{#if inUse === l.id}<small> · in use</small>{/if}</li>
        {/each}
      </ul>
    {:else}
      <p class="quiet">None yet.</p>
    {/if}
    <label class="from">
      <span class="k">Make a new blend from</span>
      <select onchange={(e) => startNew((e.currentTarget as HTMLSelectElement).value || undefined)} data-blend-from>
        <option value="">Choose a sensor…</option>
        {#each starts as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
      </select>
    </label>
    <div class="k">Built in</div>
    <ul class="quiet" data-blends-built-in>
      {#each builtIn as l (l.id)}<li title={l.why}>{l.name}{#if l.origin === "pack"} <small>· pack</small>{/if}</li>{/each}
    </ul>
    <div class="pack">
      {#if packHref}<a href={packHref} download="my-blends.pack.json" data-blends-pack>Keep my blends as a pack</a>{/if}
      <label class="file">Load blends from a pack <input type="file" accept="application/json,.json" onchange={load} data-blends-load /></label>
    </div>
    {#if said}<p class="said" role="status" data-blends-said>{said}</p>{/if}
  </aside>
  <section class="edit">
    {#if open}
      {#key open}
        <BlendMaker start={open.start} fresh={open.fresh} taken={ids} maxLayers={deviceMaxLayers()} onsave={save} ondelete={open.fresh ? undefined : remove} oncopy={copy} />
      {/key}
    {:else}
      <p class="quiet">Choose one of your blends, or make a new one.</p>
    {/if}
  </section>
</div>

<style>
  .sensors {
    display: grid;
    grid-template-columns: minmax(200px, 260px) minmax(0, 1fr);
    gap: 20px;
    padding: 16px 20px 96px;
    height: 100%;
    overflow: auto;
    box-sizing: border-box;
    color: var(--sse-ink);
    font-size: 12.5px;
  }
  h2 {
    margin: 0 0 4px;
    font-family: var(--sse-font-display, inherit);
    font-size: 18px;
  }
  .lede,
  .quiet {
    color: var(--sse-ink-muted);
    margin: 0 0 8px;
    line-height: 1.4;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .k {
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    margin-top: 6px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .pick {
    font: inherit;
    font-size: 12.5px;
    padding: 2px 8px;
    border: var(--sse-line) dashed var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    cursor: pointer;
  }
  .pick.on {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  small {
    color: var(--sse-ink-muted);
  }
  .from {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  select {
    font: inherit;
    font-size: 12.5px;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink-muted);
    padding: 2px 6px;
  }
  .pack {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 8px;
  }
  .pack a {
    color: var(--sse-ink);
  }
  .file input {
    display: block;
    margin-top: 2px;
    font-size: 11px;
  }
  .said {
    margin: 4px 0 0;
    color: var(--sse-ink-muted);
  }
  @media (max-width: 760px) {
    .sensors {
      grid-template-columns: 1fr;
    }
    /* The maker first on a phone: the list is a scroll below it. */
    .edit {
      order: -1;
    }
  }
</style>
