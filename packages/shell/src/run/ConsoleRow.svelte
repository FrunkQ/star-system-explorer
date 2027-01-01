<!--
  One console on the Switchboard (CN1, handover/packages/CN1-consoles.md): the tabs a role keeps on its screen, or
  Everyone's. Empty, it is one quiet button. "+" keeps where the GM is, a postcard, or everything with a tag. A press on a
  tab says what waits (what the role has not been told of, by name, for the GM alone), shows it now, or takes it off.
  Anything dragged onto the row is put there.
-->
<script lang="ts">
  import { itemTitle, type Card, type ConsoleItem, type TagsRead, type Waiting } from "../../../ui-contract/src/index.ts";

  let {
    of,
    label,
    items,
    waits,
    bookmarks,
    tags,
    roles = [],
    armed,
    ondrop,
    onput,
    ontake,
    ontell,
    onshow,
    onexcept,
  }: {
    of: string;
    label: string;
    items: readonly ConsoleItem[];
    waits: Readonly<Record<string, readonly Waiting[]>>;
    bookmarks: readonly Card[];
    tags: TagsRead | null;
    /** On Everyone's: the roles an entry can be kept from. */
    roles?: readonly { id: string; label: string }[];
    /** Something is picked up and waits for its place. */
    armed: boolean;
    ondrop: (el: HTMLElement) => void;
    /** Returns the new entry's id, so it opens when something on it waits. */
    onput: (what: { here: true } | { postcard: string } | { tag: string }) => string | null;
    ontake: (id: string) => void;
    ontell: (item: ConsoleItem, list: readonly Waiting[]) => void;
    onshow: (item: ConsoleItem) => void;
    onexcept: (id: string, roles: string[]) => void;
  } = $props();

  let choosing = $state(false);
  let open = $state<string | null>(null);
  let find = $state("");
  const item = $derived(items.find((i) => i.id === open) ?? null);
  const theirs = $derived(of === "everyone" ? "every screen" : `${label}${label.endsWith("s") ? "'" : "'s"} screen`);
  const has = (s: string) => s.toLowerCase().includes(find.trim().toLowerCase());
  const cards = $derived(bookmarks.filter((b) => !items.some((i) => i.postcard === b.id) && has(b.name)));
  const counts = $derived.by(() => {
    const n = new Map<string, number>();
    for (const t of Object.values(tags?.things ?? {})) for (const o of t.on) n.set(o.tag, (n.get(o.tag) ?? 0) + 1);
    return n;
  });
  const title = (i: ConsoleItem) => itemTitle(i, { bookmarks, tags });
  const tagList = $derived(
    (tags?.tags ?? [])
      .filter((t) => !t.gone && !items.some((i) => i.tag === t.id))
      .map((t) => ({ id: t.id, name: title({ id: "", to: of, tag: t.id }), n: counts.get(t.id) ?? 0 }))
      .filter((t) => has(t.name))
      .sort((a, b) => Number(b.n > 0) - Number(a.n > 0) || a.name.localeCompare(b.name, "en")),
  );
  function put(what: Parameters<typeof onput>[0]) {
    open = onput(what);
    choosing = false;
    find = "";
  }
  function key(e: KeyboardEvent) {
    if (e.key !== "Escape" || (!choosing && !open)) return;
    e.stopPropagation();
    choosing = false;
    open = null;
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="console" class:armed data-console={of} onkeydown={key} onclickcapture={(e) => armed && (e.stopPropagation(), e.preventDefault(), ondrop(e.currentTarget as HTMLElement))}>
  {#if items.length}<span class="sub">Console</span>{/if}
  {#each items as i (i.id)}
    {@const w = waits[i.id]?.length ?? 0}
    <button type="button" class="chip" aria-expanded={open === i.id} data-console-item={i.id} onclick={() => ((open = open === i.id ? null : i.id), (choosing = false))}
      >{#if i.tag}<span aria-hidden="true">#</span>{/if}{title(i)}{#if w}<span class="wait" data-waiting={w}>{w} waiting</span>{/if}</button
    >
  {/each}
  <button type="button" class="add" aria-expanded={choosing} aria-label="Keep something on {theirs}" title="Something they keep: it stays as a tab on {theirs} until you take it off" data-console-add={of} onclick={() => ((choosing = !choosing), (open = null))}>{items.length ? "+" : "+ Console"}</button>
</div>

{#if choosing}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="panel" role="group" aria-label="Keep on {theirs}" data-console-choose={of} onkeydown={key} tabindex="-1">
    <p><b>Keep on {theirs}</b> <span class="sub">A tab that stays until you take it off. It does not interrupt what they are looking at.</span></p>
    {#if bookmarks.length + (tags?.tags.length ?? 0) > 12}<input type="search" placeholder="Find a postcard or a tag" aria-label="Find a postcard or a tag" data-console-find bind:value={find} />{/if}
    <div class="two">
      <div>
        <h4>Postcards</h4>
        <button type="button" class="pick" data-console-put="here" onclick={() => put({ here: true })}>Where I am now</button>
        {#each cards as b (b.id)}<button type="button" class="pick" data-console-put={`card:${b.id}`} onclick={() => put({ postcard: b.id })}>{b.name}</button>{/each}
      </div>
      <div>
        <h4>Everything with a tag</h4>
        {#each tagList as t (t.id)}<button type="button" class="pick" data-console-put={`tag:${t.id}`} onclick={() => put({ tag: t.id })}>{t.name} <span class="sub">{t.n}</span></button>
        {:else}<p class="sub">{find ? "No tag by that name." : "No tags yet. Put one on any world or ship from its card."}</p>{/each}
      </div>
    </div>
  </div>
{/if}

{#if item}
  {@const list = waits[item.id] ?? []}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="panel" role="group" aria-label={title(item)} data-console-open={item.id} onkeydown={key} tabindex="-1">
    {#if list.length}
      <p><b>Waiting for you</b> <span class="sub">{of === "everyone" ? "Players have" : `${label} has`} not been told of {list.length === 1 ? "this" : "these"}, so {list.length === 1 ? "it is" : "they are"} not on {theirs}.</span></p>
      <ul>
        {#each list.slice(0, 12) as w (w.address)}<li><span>{w.name}</span> <button type="button" data-console-tell={w.address} onclick={() => ontell(item!, [w])}>Tell them</button></li>{/each}
      </ul>
      {#if list.length > 12}<p class="sub">And {list.length - 12} more.</p>{/if}
      {#if list.length > 1}<button type="button" data-console-tell-all onclick={() => ontell(item!, list)}>Tell them all {list.length}</button>{/if}
    {:else if item.tag}
      <p class="sub">Fills by itself as you tag more. Anything they have not been told of waits here for you first.</p>
    {/if}
    {#if of === "everyone" && roles.length > 1}
      <p class="but">Not for {#each roles as r (r.id)}<label><input type="checkbox" data-console-not={r.id} checked={item.except?.includes(r.id) ?? false} onchange={(e) => onexcept(item!.id, e.currentTarget.checked ? [...(item!.except ?? []), r.id] : (item!.except ?? []).filter((x) => x !== r.id))} /> {r.label}</label> {/each}</p>
    {/if}
    <p class="acts">
      <button type="button" data-console-show={item.id} onclick={() => onshow(item!)} title="Turn {theirs} to it now">Show now</button>
      <button type="button" data-console-take={item.id} onclick={() => (ontake(item!.id), (open = null))}>Take off</button>
    </p>
  </div>
{/if}

<style>
  .console {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    margin: 4px 0 4px 16px;
    min-height: 28px;
  }
  .armed {
    outline: 1px dashed var(--sse-accent);
    outline-offset: 2px;
    cursor: pointer;
  }
  .sub {
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  button {
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    padding: 3px 9px;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--sse-ink);
  }
  .chip {
    max-width: 18em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .chip[aria-expanded="true"] {
    border-color: var(--sse-ink);
  }
  .wait {
    margin-left: 6px;
    color: var(--sse-accent);
  }
  .add {
    color: var(--sse-ink-muted);
    background: transparent;
    border-color: transparent;
  }
  .panel {
    margin: 4px 0 8px 16px;
    padding: 10px 12px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    font-size: 14px;
  }
  .panel p {
    margin: 0 0 8px;
  }
  .panel input[type="search"] {
    width: 100%;
    box-sizing: border-box;
    margin-bottom: 8px;
    padding: 4px 8px;
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
    background: var(--sse-ground);
    border: var(--sse-line) solid var(--sse-rule);
  }
  .two {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px;
  }
  .two > div {
    max-height: 220px;
    overflow: auto;
  }
  h4 {
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 600;
  }
  .pick {
    display: block;
    width: 100%;
    text-align: left;
    background: transparent;
    border-color: transparent;
    padding: 4px 6px;
  }
  ul {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
  }
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 3px 0;
  }
  .but label {
    margin-left: 8px;
    white-space: nowrap;
  }
  .panel .acts {
    display: flex;
    gap: 6px;
    margin: 0;
  }
</style>
