<!-- The parts of a thing being made, in order (track MK): each a kind and one line saying what is in it; a press opens
     it in place, with Up, Down and Remove. Add is at the foot. It holds nothing of its own: what it is given it draws,
     and every press is an event. Used again inside an open part for its one nested list (`flat`: every row's fields
     show, since they are a line or two). A new kind of thing never needs a new list. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { flip } from "svelte/animate";
  import { motionMs, opensFrom } from "./motion.ts";

  interface Row {
    id: string;
    kind: string;
    word: string;
    summary: string;
    faults: readonly { level: "broken" | "warned"; words: string }[];
  }
  let {
    parts,
    open = null,
    kinds,
    label,
    most,
    flat = false,
    fields,
    onopen,
    onadd,
    onmove,
    onremove,
  }: {
    parts: readonly Row[];
    /** The open part. */
    open?: string | null;
    /** What Add offers; one kind adds at once. */
    kinds: readonly { kind: string; word: string }[];
    /** The list's name ("Blocks"). */
    label: string;
    /** Add goes when the list is this long. */
    most?: number;
    flat?: boolean;
    /** What an open part shows. */
    fields: Snippet<[Row]>;
    onopen?: (id: string | null) => void;
    onadd: (kind: string, after?: string) => void;
    onmove: (id: string, by: -1 | 1) => void;
    onremove: (id: string) => void;
  } = $props();

  let list = $state<HTMLElement | null>(null);
  let picking = $state(false);
  let add = $state<HTMLButtonElement | null>(null);
  const shown = (p: Row) => flat || p.id === open;
  const rowOf = (id: string) => list?.querySelector<HTMLElement>(`[data-part="${CSS.escape(id)}"]`);

  // An opened part is ready to type in: its first words take the keyboard, except on a touch screen, where a keyboard
  // would cover the list.
  let was: string | null | undefined;
  $effect(() => {
    const id = open;
    if (flat || id === was) return;
    const first = was === undefined;
    was = id;
    if (first || !id || matchMedia("(pointer: coarse)").matches) return;
    queueMicrotask(() => rowOf(id)?.querySelector<HTMLElement>("[data-field] textarea, [data-field] input")?.focus());
  });
  function chosen(kind: string) {
    picking = false;
    onadd(kind, open ?? undefined);
  }
  function remove(p: Row, i: number) {
    const next = parts[i + 1] ?? parts[i - 1];
    onremove(p.id);
    // The keyboard goes to a neighbour, never back to the top of the page.
    queueMicrotask(() => (next ? rowOf(next.id)?.querySelector<HTMLElement>("[data-part-open], textarea, input, button") : add)?.focus());
  }
</script>

<section class="parts" class:flat aria-label={label} bind:this={list} data-parts>
  <ol>
    {#each parts as p, i (p.id)}
      {@const broken = p.faults.some((f) => f.level === "broken")}
      <li class:open={shown(p)} data-part={p.id} data-part-kind={p.kind} animate:flip={{ duration: () => motionMs(list) }}>
        {#if !flat}
          <button type="button" class="head" aria-expanded={shown(p)} onclick={() => onopen?.(shown(p) ? null : p.id)} data-part-open>
            <span class="kind">{p.word}</span>
            <span class="says">{shown(p) ? "" : p.summary}</span>
            {#if p.faults.length}<span class="mark" class:broken data-part-fault={broken ? "broken" : "warned"}>{broken ? "Fix" : "Check"}</span>{/if}
          </button>
        {/if}
        {#if shown(p)}
          <div class="body">
            {#each p.faults as f, n (n)}<p class="fault" class:broken={f.level === "broken"}>{f.words}</p>{/each}
            {@render fields(p)}
            <div class="does">
              <button type="button" disabled={i === 0} aria-label="Up: {p.word || `${label} ${i + 1}`}" onclick={() => onmove(p.id, -1)} data-part-up>Up</button>
              <button type="button" disabled={i === parts.length - 1} aria-label="Down: {p.word || `${label} ${i + 1}`}" onclick={() => onmove(p.id, 1)} data-part-down>Down</button>
              <button type="button" aria-label="Remove: {p.word || `${label} ${i + 1}`}" onclick={() => remove(p, i)} data-part-remove>Remove</button>
            </div>
          </div>
        {/if}
      </li>
    {/each}
  </ol>
  {#if (most === undefined || parts.length < most) && kinds.length}
    <button type="button" class="add" bind:this={add} aria-expanded={kinds.length > 1 ? picking : undefined} onclick={() => (kinds.length > 1 ? (picking = !picking) : chosen(kinds[0]!.kind))} data-part-add>
      {kinds.length > 1 ? "Add…" : `Add ${kinds[0]!.word}`}
    </button>
    {#if picking}
      <div class="kinds" role="group" aria-label="What to add" use:opensFrom={() => add} data-part-kinds>
        {#each kinds as k (k.kind)}<button type="button" onclick={() => chosen(k.kind)} data-add-kind={k.kind}>{k.word}</button>{/each}
      </div>
    {/if}
  {/if}
</section>

<style>
  .parts {
    font-family: var(--sse-font-body);
    font-size: 14px;
    color: var(--sse-ink);
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  li.open {
    background: var(--sse-ground-raised);
  }
  .flat li {
    background: none;
  }
  button {
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  button:focus-visible {
    outline: 2px solid var(--sse-focus);
    outline-offset: 1px;
  }
  .head {
    display: flex;
    align-items: baseline;
    gap: 10px;
    width: 100%;
    min-height: 40px;
    padding: 8px 10px;
    border: 0;
    background: transparent;
    text-align: left;
  }
  .head:hover .says {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .kind {
    flex: none;
    min-width: 72px;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .says {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mark {
    flex: none;
    padding: 0 7px;
    border: var(--sse-line) solid var(--sse-ink-muted);
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .mark.broken {
    border-color: var(--sse-accent-ink);
    color: var(--sse-accent-ink);
  }
  .body {
    padding: 2px 10px 10px;
  }
  .flat .body {
    padding: 8px 0 8px 10px;
  }
  .fault {
    margin: 0 0 8px;
    color: var(--sse-ink-muted);
  }
  .fault.broken {
    color: var(--sse-accent-ink);
  }
  .does {
    display: flex;
    gap: 14px;
    margin-top: 8px;
  }
  .does button,
  .add {
    min-height: 28px;
    padding: 2px 0;
    border: 0;
    border-bottom: 1px dotted var(--sse-ink-muted);
    background: transparent;
    font-size: 13px;
  }
  .does button:disabled {
    color: var(--sse-ink-faint);
    border-color: transparent;
    cursor: default;
  }
  .add {
    margin: 10px;
  }
  .kinds {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 0 10px 10px;
  }
  .kinds button {
    min-height: 32px;
    padding: 4px 12px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: var(--sse-ground);
    font-size: 13px;
  }
  .kinds button:hover {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  @media (pointer: coarse) {
    .does button,
    .add {
      min-height: 44px;
    }
  }
</style>
