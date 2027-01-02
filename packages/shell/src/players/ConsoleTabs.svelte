<!--
  A role's console on its own screen (CN1): what the game master shows now, then a tab for each thing they keep. A tab
  with something not yet opened wears a dot. At Watch the game master has the screen and the tabs wait.
-->
<script lang="ts">
  import { isNew, type ConsoleEntry } from "../../../ui-contract/src/index.ts";

  let { tabs, open, seen, locked, onopen }: { tabs: readonly ConsoleEntry[]; open: string | null; seen: ReadonlySet<string>; locked: boolean; onopen: (id: string | null) => void } = $props();
</script>

<nav class="console" aria-label="Your console" data-console-tabs>
  <button type="button" aria-current={open === null ? "true" : undefined} data-console-tab="now" disabled={locked} onclick={() => onopen(null)} title="What the game master is showing">Now showing</button>
  {#each tabs as t (t.id)}
    {@const fresh = isNew(t, seen)}
    <button type="button" aria-current={open === t.id ? "true" : undefined} data-console-tab={t.id} data-new={fresh ? "" : undefined} disabled={locked} onclick={() => onopen(t.id)} title={locked ? "The game master has this screen for now" : t.title}>
      {t.title}{#if t.rows}<span class="n">{t.rows.length + (t.more ?? 0)}</span>{/if}{#if fresh}<span class="new">new</span>{/if}
    </button>
  {/each}
</nav>

<style>
  .console {
    display: flex;
    gap: 2px;
    padding: 0 12px;
    overflow-x: auto;
    border-bottom: var(--sse-line) solid var(--sse-rule);
    background: var(--sse-ground);
    flex: none;
  }
  button {
    flex: none;
    max-width: 22em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-height: 40px;
    padding: 0 12px;
    font: inherit;
    font-size: 14px;
    color: var(--sse-ink-muted);
    background: transparent;
    border: 0;
    border-bottom: 2px solid transparent;
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    color: var(--sse-ink);
  }
  button[aria-current] {
    color: var(--sse-ink);
    border-bottom-color: var(--sse-accent);
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .n {
    margin-left: 6px;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .new {
    margin-left: 6px;
    font-size: 12px;
    color: var(--sse-accent);
  }
</style>
