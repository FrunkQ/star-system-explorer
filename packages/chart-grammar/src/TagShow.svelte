<!--
  What a tag category shows (TG16; Alex, 1 Jan 2027: each category able to mute its names, colours and images, "just so
  they create cleaner views"): on the map and on players' cards. The card, Your tags and the key always say everything.
-->
<script lang="ts">
  import { muteGroup, mutesIn, TAG_MUTE, TAG_MUTES, type TagGroup, type TagMute, type ViewSession } from "../../ui-contract/src/index.ts";

  let { group, session, disabled = false }: { group: TagGroup; session: ViewSession; disabled?: boolean } = $props();

  const kept = $derived(mutesIn(group.carries?.[TAG_MUTE]));
  /** What was pressed, until it is kept and read back: a second press builds on the first, however quick. */
  let asked = $state.raw<ReadonlySet<TagMute> | null>(null);
  const quiet = $derived(asked ?? kept);
  const WORDS: Record<TagMute, string> = { names: "Names", colours: "Colours", images: "Images" };
  let why = $state<string | null>(null);
  const same = (a: ReadonlySet<TagMute>, b: ReadonlySet<TagMute>) => TAG_MUTES.every((m) => a.has(m) === b.has(m));
  $effect(() => {
    if (asked && same(asked, kept)) asked = null;
  });
  let turn = Promise.resolve();
  function press(m: TagMute) {
    const next = new Set(quiet);
    if (!next.delete(m)) next.add(m);
    asked = next;
    const g = group;
    turn = turn.then(async () => {
      why = await muteGroup(session, g, next).catch((e: unknown) => String(e));
      if (why) asked = null;
    });
  }
</script>

<span class="show" role="group" aria-label="What {group.label} shows on the map and on players' cards" data-tag-show={group.id}>
  {#each TAG_MUTES as m (m)}
    <button type="button" aria-pressed={!quiet.has(m)} {disabled} title="{WORDS[m]} of {group.label} on the map and on players' cards: {quiet.has(m) ? 'muted' : 'shown'}" data-tag-mute={m} onclick={() => press(m)}>{WORDS[m]}</button>
  {/each}
  {#if why}<span class="wrong" role="alert">{why}</span>{/if}
</span>

<style>
  .show {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
  }
  button {
    box-sizing: border-box;
    min-height: 32px;
    margin-right: calc(-1 * var(--sse-line));
    padding: 3px 8px;
    border: var(--sse-line) solid var(--sse-rule);
    background: transparent;
    font: inherit;
    font-size: 12px;
    color: var(--sse-ink-muted);
    text-decoration: line-through;
    cursor: pointer;
  }
  button[aria-pressed="true"] {
    color: var(--sse-ink);
    text-decoration: none;
  }
  button:not(:disabled):hover {
    background: color-mix(in srgb, var(--sse-ink) 8%, transparent);
  }
  button:disabled {
    cursor: default;
  }
  .wrong {
    flex-basis: 100%;
    color: var(--sse-accent-ink);
  }
  @media (pointer: coarse) {
    button {
      min-height: 44px;
    }
  }
</style>
