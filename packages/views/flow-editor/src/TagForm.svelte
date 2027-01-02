<!--
  A tag block by hand: which tag a flow puts on the thing it runs for (or takes off it), by which of its values, and
  what that value must be above. It writes edits of the draft change set (`draftTagBlock`), so nothing changes until the
  Draft card adopts it. A tag says what was found; the physics that ships never reads one.
-->
<script lang="ts">
  import { declOf, draftTagBlock, dropTagBlock, siText, tagBlocks, tagForFlow, tagLabel, type FlowDoc, type TagsRead, type ViewContext } from "../../../ui-contract/src/index.ts";

  let { ctx, doc, node, dims, onclose }: { ctx: ViewContext; doc: FlowDoc; /** The tag block to change, or the block whose value a new one goes by. */ node: string; /** SI units of what the flow takes and publishes, by kind. */ dims: Readonly<Record<string, string>>; onclose: () => void } = $props();

  const uid = $props.id();
  const ws = $derived(ctx.workspace);
  const read = $derived<TagsRead>(ws.tags ?? { things: {}, tags: [], groups: [], tiers: [] });
  // The form is opened anew for each block, so what it was opened for never changes under it.
  // svelte-ignore state_referenced_locally
  const was = tagBlocks(doc).find((b) => b.node === node);
  const words = (kind: string) => kind.split(".").pop()!.replace(/_/g, " ");
  // svelte-ignore state_referenced_locally
  const values = [
    ...doc.publishes.map((p) => ({ from: p.from, name: words(p.kind), kind: p.kind })),
    ...doc.inputs.map((i) => ({ from: `in.${i.name}`, name: `${i.name.replace(/_/g, " ")}, as it comes in`, kind: i.kind })),
  ];
  if (was?.from && !values.some((v) => v.from === was.from)) values.unshift({ from: was.from, name: was.from.replace(".", ": ").replace(/_/g, " "), kind: "" });
  // svelte-ignore state_referenced_locally
  let from = $state(was?.from ?? values.find((v) => v.from.split(".")[0] === node)?.from ?? values[0]?.from ?? "");
  // svelte-ignore state_referenced_locally
  let tag = $state(was ? (ws.tags ? tagLabel(ws.tags, was.tag) : was.tag) : "");
  let off = $state(was?.off ?? false);
  let above = $state(String(was?.above ?? 0));
  let why = $state<string | null>(null);
  let busy = $state(false);
  const unit = $derived(siText(dims[values.find((v) => v.from === from)?.kind ?? ""] ?? "").replace(/^1$/, ""));

  async function put() {
    const limit = Number(above.trim());
    if (!above.trim() || !Number.isFinite(limit)) return void (why = "Type a number for the limit.");
    if (!from) return void (why = "This flow has no value to go by.");
    busy = true;
    // The words it opened with still mean the tag it has, whatever else is called that.
    const same = was && tag.trim() === (ws.tags ? tagLabel(ws.tags, was.tag) : was.tag);
    const t = same ? ({ ok: true, id: was.tag } as const) : await tagForFlow(ctx.session, read, tag);
    busy = false;
    if (!t.ok) return void (why = t.message);
    draftTagBlock(ctx.session, ws, doc.id, { ...(was ? { node: was.node } : {}), tag: t.id, off, from, above: limit });
    onclose();
  }
  function drop() {
    dropTagBlock(ws, doc.id, was!.node);
    onclose();
  }
</script>

<form class="tag-form" aria-label={was ? "Change this tag" : "Add a tag"} onsubmit={(e) => (e.preventDefault(), void put())}>
  <label>What it does <select bind:value={off} data-flow-tag-does><option value={false}>Put a tag on</option><option value={true}>Take a tag off</option></select></label>
  <label>Tag <input bind:value={tag} list="{uid}-tags" maxlength="64" placeholder="Type a tag, or pick one" autocomplete="off" spellcheck="false" data-flow-tag-name /></label>
  <datalist id="{uid}-tags">{#each read.tags.filter((t) => !t.gone) as t (t.id)}<option value={t.label}>{declOf(read, t.id)?.about ?? ""}</option>{/each}</datalist>
  <label>While <select bind:value={from} data-flow-tag-from>{#each values as v (`${v.from} ${v.kind}`)}<option value={v.from}>{v.name}</option>{/each}</select></label>
  <label>is above{unit ? ` (${unit})` : ""} <input class="limit" bind:value={above} inputmode="decimal" autocomplete="off" data-flow-tag-above /></label>
  <div class="go">
    <button type="submit" disabled={busy} data-flow-tag-put>Put it in the draft</button>
    {#if was}<button type="button" onclick={drop} data-flow-tag-drop>Take this block out</button>{/if}
    <button type="button" onclick={onclose}>Cancel</button>
    {#if why}<span role="alert">{why}</span>{/if}
  </div>
</form>

<style>
  .tag-form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px 16px;
    padding: 8px 0 4px;
    font-size: 12px;
  }
  label {
    display: grid;
    gap: 2px;
    min-width: 0;
    color: var(--sse-ink-muted);
  }
  input,
  select,
  button {
    font: inherit;
    font-size: 13px;
    box-sizing: border-box;
    min-height: 36px;
    max-width: 100%;
    padding: 2px 8px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
  }
  .limit {
    width: 12ch;
    font-family: var(--sse-font-mono);
  }
  .go {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  button {
    background: transparent;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
