<!-- Making a thing by hand (track MK): its title row, its own fields and its parts, beside the live screen that shows it.
     The same for a page, a mission plan or a card set: what differs is the kind's row in the kinds table. Every press is
     a command through the one door (`run`), so Orac and a hand change the draft the same way. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import FieldSheet from "./FieldSheet.svelte";
  import PartsList from "./PartsList.svelte";
  import { draftName, itemRows, lookUp, partRows, type Draft, type Json, type MadeFault, type MakeKind } from "../../ui-contract/src/index.ts";

  let {
    kind,
    draft,
    part = null,
    holds,
    faults,
    canUndo = false,
    run,
    own,
  }: {
    kind: MakeKind;
    draft: Draft;
    /** The open part. */
    part?: string | null;
    holds?: unknown;
    faults: readonly MadeFault[];
    canUndo?: boolean;
    /** The drive door: why not, in words. */
    run: (command: string, args?: Record<string, Json>) => Promise<string | undefined>;
    /** Drawn after an open part's own fields, and after each of its items' (`within` is then the part), for what a sheet
     * cannot say (a table's cells). */
    own?: Snippet<[{ id: string; value: Json; within?: Json }]>;
  } = $props();

  let why = $state<string | null>(null);
  let saving = $state(false);
  let dropping = $state(false);
  const rows = $derived(partRows(kind, draft, faults));
  // What is wrong with the open part is said in it; the rest is said under the list.
  const elsewhere = $derived(faults.filter((f) => !part || f.part?.split("/")[0] !== part));
  const broken = $derived(faults.filter((f) => f.level === "broken"));
  async function go(command: string, args: Record<string, Json> = {}) {
    dropping = false;
    why = (await run(command, args)) ?? null;
  }
  const given = (o: Record<string, Json | undefined>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Record<string, Json>;
  const set = (id: string | null, field: string, value: Json | undefined) => void go("draft_set", given({ part: id ?? undefined, field, value }));
  async function save() {
    saving = true;
    await go("draft_save");
    saving = false;
  }
</script>

<section class="maker" aria-label="Edit {draftName(kind, draft.doc)}" data-maker={kind.id}>
  <header>
    <h2>{draftName(kind, draft.doc)}</h2>
    <span class="tag" data-draft>Not saved yet</span>
    <span class="does">
      <button type="button" disabled={!canUndo} onclick={() => go("draft_undo")} data-draft-undo>Undo</button>
      {#if dropping}
        <button type="button" onclick={() => go("draft_drop")} data-draft-drop-sure>{draft.saved ? "Throw the changes away" : "Throw it away"}</button>
        <button type="button" onclick={() => (dropping = false)}>Keep it</button>
      {:else}
        <button type="button" onclick={() => (dropping = true)} data-draft-drop>Discard</button>
      {/if}
      <button type="button" class="save" disabled={saving || broken.length > 0} onclick={save} data-draft-save>{saving ? "Saving…" : "Save"}</button>
    </span>
  </header>
  {#if why}<p class="why" role="status" data-draft-why>{why}</p>{/if}
  {#if kind.sheet.length}<div class="own"><FieldSheet sheet={kind.sheet} value={draft.doc} doc={draft.doc} {holds} faults={faults.filter((f) => !f.part)} onset={(f, v) => set(null, f, v)} /></div>{/if}
  <PartsList
    parts={rows}
    open={part}
    label={kind.parts.word}
    kinds={kind.parts.kinds}
    most={kind.parts.most}
    onopen={(id) => go("draft_part", given({ part: id ?? undefined }))}
    onadd={(k, after) => go("draft_add", given({ kind: k, after }))}
    onmove={(id, by) => go("draft_move", { part: id, by })}
    onremove={(id) => go("draft_remove", { part: id })}
  >
    {#snippet fields(p)}
      {@const on = lookUp(kind, draft, p.id)}
      {#if on}
        <FieldSheet sheet={on.sheet} value={on.value} doc={draft.doc} {holds} faults={faults.filter((f) => f.part === p.id)} onset={(f, v) => set(p.id, f, v)} />
        {@render own?.({ id: p.id, value: on.value })}
        {#if on.kind.items}
          {@const items = on.kind.items}
          <div class="items">
            <PartsList flat parts={itemRows(kind, draft, p.id, faults)} label={items.word} kinds={[{ kind: "", word: items.word }]} most={items.most} onadd={() => go("draft_add", { inside: p.id })} onmove={(id, by) => go("draft_move", { part: id, by })} onremove={(id) => go("draft_remove", { part: id })}>
              {#snippet fields(x)}
                {@const at = lookUp(kind, draft, x.id)}
                {#if at}<FieldSheet sheet={at.sheet} value={at.value} within={at.within} doc={draft.doc} {holds} faults={faults.filter((f) => f.part === x.id)} onset={(f, v) => set(x.id, f, v)} />{@render own?.({ id: x.id, value: at.value, within: at.within })}{/if}
              {/snippet}
            </PartsList>
          </div>
        {/if}
      {/if}
    {/snippet}
  </PartsList>
  {#if elsewhere.length}
    <ul class="faults" aria-label="To put right" data-faults>
      {#each elsewhere as f, i (i)}
        <li class:broken={f.level === "broken"}>
          {#if f.part}<button type="button" onclick={() => go("draft_part", { part: f.part!.split("/")[0]! })}>{f.words}</button>{:else}{f.words}{/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .maker {
    font-family: var(--sse-font-body);
    font-size: 14px;
    color: var(--sse-ink);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px 10px;
    padding: 0 10px 8px;
  }
  h2 {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
    font: 600 20px/1.2 var(--sse-font-display);
  }
  .tag {
    padding: 0 7px;
    border: var(--sse-line) dashed var(--sse-ink-muted);
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .does {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-left: auto;
  }
  .does button {
    min-height: 32px;
    padding: 4px 12px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  .does .save:not(:disabled) {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .does button:disabled {
    border-color: var(--sse-ink-faint);
    color: var(--sse-ink-faint);
    cursor: default;
  }
  button:focus-visible {
    outline: 2px solid var(--sse-focus);
    outline-offset: 1px;
  }
  .own {
    padding: 0 10px 12px;
  }
  .items {
    margin-top: 10px;
  }
  .why {
    margin: 0;
    padding: 0 10px 8px;
    color: var(--sse-accent-ink);
  }
  .faults {
    margin: 0;
    padding: 8px 10px;
    list-style: none;
    border-top: var(--sse-line) solid var(--sse-rule);
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .faults .broken {
    color: var(--sse-accent-ink);
  }
  .faults button {
    padding: 2px 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
</style>
