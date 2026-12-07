<!--
  Picture notes (7 Dec 2026): the one way a picture says how it was drawn. The notes (scale, GPU, rings, aurorae,
  the star's glare, the clock...) are honest but long; laid over the picture as captions they buried it (Alex, System
  True on entering the Solar System). They fold behind one small "About this picture" press, open as a panel that
  scrolls, and close again; "Keep open" (also in More) keeps them open on every picture on this device.

  Live work is status, not a note: `busy` (for example "Reading surfaces: 2 of 42 worlds") shows as one short line
  above the press while the work runs, and is gone when it is done.

  The host places this inside its picture's positioned stage. The notes keep the class "note" so a host's pointer
  handlers can skip them; everything here carries data-picture-notes so drags and wheels never start on it.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { pictureNotes, setNotesAlways } from "./picture-notes.svelte.ts";

  let { id, busy = "", children }: { id: string; busy?: string; children: Snippet } = $props();
  let open = $state(false);
  const shown = $derived(open || pictureNotes.always);
</script>

<div class="pn-row" data-picture-notes>
  <button type="button" class="notes-btn" aria-expanded={shown} aria-controls={id} onclick={() => (shown ? ((open = false), pictureNotes.always && setNotesAlways(false)) : (open = true))} data-chart-notes-open title="How this picture is drawn: its scale, light and clock">About this picture</button>
  {#if busy}<span class="busy" role="status" aria-busy="true" data-picture-busy>{busy}</span>{/if}
</div>
<div class="note" {id} class:open={shown} data-picture-notes={shown ? "open" : "folded"}>
  <p class="words">{@render children()}</p>
  <label class="keep"><input type="checkbox" checked={pictureNotes.always} onchange={(e) => setNotesAlways(e.currentTarget.checked)} data-picture-notes-keep /> Keep open on every picture</label>
</div>

<style>
  .pn-row {
    position: absolute;
    left: 12px;
    bottom: 12px;
    display: flex;
    flex-direction: column-reverse;
    align-items: flex-start;
    gap: 4px;
    max-width: calc(100% - 24px);
    pointer-events: none;
  }
  .notes-btn {
    flex: none;
    min-height: 32px;
    padding: 0 10px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 12px;
    cursor: pointer;
    pointer-events: auto;
  }
  .notes-btn[aria-expanded="true"] {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .busy {
    font-size: 11px;
    color: var(--sse-ink-muted);
    background: var(--sse-ground);
    padding: 1px 6px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* Folded: not drawn, and no tap or drag lands on it. */
  .note {
    display: none;
    pointer-events: none;
  }
  /* Open: a panel above the press that scrolls; under the view controls, which must stay reachable. */
  .note.open {
    position: absolute;
    left: 12px;
    bottom: 52px;
    max-width: min(620px, calc(100% - 24px));
    max-height: 50%;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    background: var(--sse-panel-ground);
    border: var(--sse-frame-width) solid var(--sse-frame-line);
    box-shadow: var(--sse-frame-shadow);
    z-index: 1;
    pointer-events: auto;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .words {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .keep {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--sse-ink);
  }
</style>
