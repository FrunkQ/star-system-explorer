<!-- A tag's page on a role's console (CN1): everything that wears the tag, as this role knows it. A press goes there. -->
<script lang="ts">
  import type { ConsoleEntry } from "../../../ui-contract/src/index.ts";

  let { entry, onopen }: { entry: ConsoleEntry; onopen: (address: string) => void } = $props();
</script>

<section class="list" aria-label={entry.title} data-console-list={entry.id}>
  <h2>{entry.title}</h2>
  <ul>
      {#each entry.rows ?? [] as r (r.address)}
        <li>
          <button type="button" data-console-row={r.address} disabled={!r.shown} onclick={() => onopen(r.address)}>
            <span class="name">{r.name}</span>{#if r.where}<span class="where">{r.where}</span>{/if}
          </button>
        </li>
      {/each}
  </ul>
  {#if entry.more}<p class="where">And {entry.more} more.</p>{/if}
</section>

<style>
  .list {
    position: absolute;
    inset: 0;
    z-index: 12;
    box-sizing: border-box;
    overflow: auto;
    padding: 20px 24px;
    background: var(--sse-ground);
    color: var(--sse-ink);
  }
  h2 {
    margin: 0 0 12px;
    font-family: var(--sse-font-display);
    font-size: 26px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    max-width: 46em;
  }
  li {
    border-bottom: var(--sse-line) solid var(--sse-rule);
  }
  button {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 16px;
    width: 100%;
    min-height: 44px;
    padding: 8px 4px;
    font: inherit;
    text-align: left;
    color: inherit;
    background: transparent;
    border: 0;
    cursor: pointer;
  }
  button:hover:not(:disabled) .name {
    color: var(--sse-accent);
  }
  button:disabled {
    cursor: default;
  }
  .where {
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
</style>
