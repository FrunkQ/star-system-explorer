<script lang="ts">
  // Send a postcard (design section 7 and 12A point 8): write on the back (it opens holding "Wish you were here!"),
  // see what goes with it, then copy it, copy a link, or save a file. The message belongs to this sending only.
  import { onMount } from "svelte";
  import { ownSite } from "../site.ts";
  import { DEFAULT_MESSAGE, FROM_MAX, MESSAGE_MAX, goesWith, makeMessage, postcardFile, postcardLink, postcardText, someNames, withMessage, type Postcard } from "../../../ui-contract/src/index.ts";

  import type { Packed } from "./pack.ts";

  let { card, stamp = null, onpack, shared = false, onclose }: { card: Postcard; stamp?: string | null; onpack?: (leave: boolean) => Promise<Packed | string>; shared?: boolean; onclose: () => void } = $props();

  let text = $state(DEFAULT_MESSAGE);
  let from = $state("");
  let packed = $state.raw<Postcard | null>(null);
  // What only the game master knows is said before it goes, and left out unless they untick the box. While players are
  // connected it always is.
  let onlyYou = $state.raw<string[]>([]);
  let left = $state.raw<string[]>([]);
  let leave = $state(true);
  let refused = $state<string | null>(null);
  let note = $state<string | null>(null);
  let asked = 0;
  async function pack() {
    if (card.world.how !== "here" || !onpack) return void (packed = card);
    const n = ++asked;
    packed = null;
    refused = note = null;
    left = [];
    // As the game master sees it first: that is what says whether there is anything to leave out.
    let r = shared ? await onpack(true) : await onpack(false);
    if (n === asked && !shared && typeof r !== "string") {
      onlyYou = r.only_you;
      if (leave && r.only_you.length) r = await onpack(true);
    }
    if (n !== asked) return;
    if (typeof r === "string") return void (refused = r);
    left = r.left;
    packed = r.card;
  }
  onMount(() => void pack());
  const ready = $derived(packed ? withMessage(stamp && !packed.stamp && !left.length ? { ...packed, stamp } : packed, text.trim() || from.trim() ? makeMessage(text, from) : null) : null);
  const goes = $derived(packed ? goesWith(packed) : null);
  const link = $derived(ready ? postcardLink(ready, ownSite()) : null);

  async function copy(what: "text" | "link") {
    if (!ready) return;
    const t = what === "link" ? (link?.ok ? link.url : "") : postcardText(ready);
    if (!t) return;
    try {
      await navigator.clipboard.writeText(t);
      note = what === "link" ? "Link copied. Anyone can open it, with or without SSE4." : "Copied. Paste it into SSE4 anywhere and it opens as a visit.";
    } catch {
      note = "The browser would not let SSE4 write to the clipboard.";
    }
  }
  function save() {
    if (!ready) return;
    const f = postcardFile(ready);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([f.text], { type: "application/json" }));
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    note = `Saved ${f.name}.`;
  }
</script>

<div class="send" role="group" aria-label="Send {card.name}" data-postcard-sendbox>
  <label>Write on the back <textarea bind:value={text} maxlength={MESSAGE_MAX} rows="3" data-postcard-message-input></textarea></label>
  <label>From <input bind:value={from} maxlength={FROM_MAX} placeholder="Your name" /></label>
  <p class="quiet">Plain words only. The message goes with this sending, never to the shop.</p>
  {#if onlyYou.length && !shared}
    <p class="only-you" data-postcard-only-you>
      {leave ? `Only you know of ${someNames(onlyYou)}.` : `Only you know of ${someNames(onlyYou)}, and it goes with this card.`}
      <label class="leave"><input type="checkbox" bind:checked={leave} onchange={() => void pack()} data-postcard-leave /> Leave out what players do not know of</label>
    </p>
  {/if}
  {#if refused}<p data-postcard-refused>{refused}</p>{/if}
  {#if left.length}<p class="quiet" data-postcard-left>Left out, as players do not know of it: {someNames(left)}. The kept picture stays behind too; the card is drawn afresh where it is opened.</p>{/if}
  {#if goes}<p class="goes" data-postcard-whatgoes><b>What goes with it:</b> {goes.words}</p>{/if}
  <div class="row">
    <button type="button" disabled={!ready} onclick={() => copy("text")} data-postcard-copy>Copy</button>
    <button type="button" disabled={!link?.ok} title={link && !link.ok ? link.why : "A link that opens it anywhere"} onclick={() => copy("link")} data-postcard-link>Copy link</button>
    <button type="button" disabled={!ready} onclick={save} data-postcard-file>Save file</button>
    <button type="button" onclick={onclose}>Close</button>
  </div>
  {#if link && !link.ok}<p class="quiet">{link.why}</p>{/if}
  {#if note}<p role="status" data-postcard-sent>{note}</p>{/if}
</div>

<style>
  .send {
    margin-top: 8px;
    padding: 12px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: var(--sse-ground-raised);
    display: grid;
    gap: 6px;
    font-size: 13px;
  }
  label {
    display: grid;
    gap: 2px;
  }
  textarea,
  input {
    font: inherit;
    padding: 4px 6px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: var(--sse-ground);
    color: var(--sse-ink);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  button {
    font: inherit;
    padding: 4px 10px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: transparent;
    color: inherit;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .quiet {
    opacity: 0.7;
    font-size: 12px;
    margin: 0;
  }
  .goes,
  .only-you {
    margin: 0;
  }
  .only-you {
    font-weight: 600;
  }
  .leave {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 400;
  }
</style>
