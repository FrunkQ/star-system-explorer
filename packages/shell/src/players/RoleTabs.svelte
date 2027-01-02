<!--
  The roles one screen plays (CN2): a tab for each, above that role's own console. A role with something it has not
  opened wears a dot. Whoever plays them all knows what any of them knows, whichever tab is in front.
-->
<script lang="ts">
  import { isNew, type ConsoleEntry } from "../../../ui-contract/src/index.ts";

  let { roles, playing, seen, onplay }: { roles: readonly { id: string; label: string; tabs: readonly ConsoleEntry[] }[]; playing: string; seen: ReadonlySet<string>; onplay: (id: string) => void } = $props();
</script>

<nav class="roles" aria-label="Your roles" data-role-tabs>
  {#each roles as r (r.id)}
    {@const fresh = r.id !== playing && r.tabs.some((t) => isNew(t, seen))}
    <button type="button" aria-current={r.id === playing ? "true" : undefined} data-role-tab={r.id} data-new={fresh ? "" : undefined} onclick={() => onplay(r.id)}>{r.label}{#if fresh}<span class="dot" role="img" aria-label="something new"></span>{/if}</button>
  {/each}
</nav>

<style>
  .roles {
    display: flex;
    gap: 6px;
    padding: 6px 12px;
    overflow-x: auto;
    background: var(--sse-ground);
    flex: none;
  }
  button {
    flex: none;
    min-height: 36px;
    padding: 0 14px;
    font: inherit;
    font-size: 14px;
    color: var(--sse-ink-muted);
    background: transparent;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: 999px;
    cursor: pointer;
  }
  button:hover {
    color: var(--sse-ink);
  }
  button[aria-current] {
    color: var(--sse-ground);
    background: var(--sse-ink);
    border-color: var(--sse-ink);
  }
  .dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 7px;
    border-radius: 50%;
    background: var(--sse-accent);
    vertical-align: middle;
  }
</style>
