<script lang="ts">
  // What a press on the ground says: natural, or artificial (dug out or filled in) and by how much. The game master may
  // pass a work off as a natural feature; players are then told it is one, and the game master still reads the truth.
  import type { Groundwork, SpotSays } from "../../../ui-contract/src/index.ts";
  let { says, work, busy, refused, onnatural, onaway, onclose }: { says: SpotSays; work: Groundwork | null; busy: boolean; refused: string; onnatural: (name: string | null) => void; onaway: () => void; onclose: () => void } = $props();
  const natural = $derived(work?.natural !== undefined);
</script>

<div class="spot" role="group" aria-label="This spot" data-ground-spot>
  <p class="title"><strong data-spot-title>{says.title}</strong><button class="quiet" onclick={onclose} aria-label="Close" data-spot-close>✕</button></p>
  {#each says.lines as l, i (i)}<p>{l}</p>{/each}
  {#if work}
    <label title="Players who press here are told it is a natural feature"><input type="checkbox" checked={natural} disabled={busy} onchange={(e) => onnatural(e.currentTarget.checked ? "" : null)} data-spot-natural /> Tell players it is natural</label>
    {#if natural}<input type="text" value={work.natural} disabled={busy} placeholder="What players call it (if you like)" aria-label="The natural feature's name, for players" maxlength="80" onchange={(e) => onnatural(e.currentTarget.value.trim())} data-spot-natural-name />{/if}
    <button onclick={onaway} disabled={busy} title="Put the ground back as it was before this work" data-spot-away>Take this work away</button>
  {/if}
  {#if refused}<p class="refused" role="alert">{refused}</p>{/if}
</div>

<style>
  .spot {
    display: grid;
    gap: 6px;
    width: max-content;
    max-width: min(300px, 80vw);
    padding: 8px 10px;
    color: var(--sse-ink);
    background: color-mix(in srgb, var(--sse-ground) 88%, transparent);
    font-size: 0.9em;
  }
  p {
    margin: 0;
  }
  .title {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: baseline;
  }
  label {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .quiet {
    color: var(--sse-ink-muted, var(--sse-ink));
  }
</style>
