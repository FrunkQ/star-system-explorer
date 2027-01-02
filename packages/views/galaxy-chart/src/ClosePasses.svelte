<!--
  LG2: a system's close passes (Alex 6 Dec, "collapse to reality"): read when first opened from the kernel's
  `site_history` over the last 100 Myr and the next 10 Myr. Over the campaign's own time the passes are the galaxy's
  real stars, named; elsewhere they are drawn from the same rate. The closest says what it strips. Read only.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { closePassWords, type ViewSession } from "../../../ui-contract/src/index.ts";

  let { session, system, title, now_myr }: { session: ViewSession; system: string; title: string; now_myr: number } = $props();

  let words = $state<ReturnType<typeof closePassWords> | null>(null);
  let failed = $state<string | null>(null);
  let asked = $state<string | null>(null);
  function ontoggle(e: Event) {
    if (!(e.currentTarget as HTMLDetailsElement).open || asked === system) return;
    asked = system;
    words = null;
    failed = null;
    const s = untrack(() => session);
    void s.siteHistory(system, { from_myr: Math.max(0, now_myr - 100), to_myr: now_myr + 10 }).then((r) => {
      if (asked !== system) return;
      if (r.ok) words = closePassWords(r.history);
      else failed = r.code === "no_slot" ? `${title} has no star of its own among the galaxy's yet (it is given one when it is adopted).` : r.message;
    });
  }
</script>

<details class="passes" data-close-passes={words ? words.lines.length : ""} {ontoggle}>
  <summary>Close passes</summary>
  {#if failed}
    <p class="hint">{failed}</p>
  {:else if !words}
    <p class="hint">Reading which stars pass {title}…</p>
  {:else}
    <p class="hint" data-real-passes>{words.real}. Passes within 0.1 pc (about 20,000 au) over the last 100 million years and the next 10 million.</p>
    {#if words.lines.length}<ul>{#each words.lines as l, i (i)}<li>{l}</li>{/each}</ul>{/if}
    {#if words.closest}<p data-closest-pass>{words.closest}.</p>{/if}
    {#if words.worlds.length}<p class="warn" data-worlds-stripped>A pass would take {words.worlds.length} of {title}'s own worlds.</p>{/if}
  {/if}
</details>

<style>
  .passes {
    margin-top: 12px;
    border-top: 1px solid var(--sse-rule);
    padding-top: 8px;
  }
  summary {
    cursor: pointer;
    font-weight: 600;
  }
  ul {
    margin: 4px 0;
    padding-left: 18px;
  }
  .warn {
    color: var(--sse-accent);
  }
</style>
