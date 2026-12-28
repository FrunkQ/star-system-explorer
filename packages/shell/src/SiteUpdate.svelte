<!--
  The notice for a page whose later code did not arrive, most often because the site was updated while it was open
  (site-update.ts). It says so in plain words and offers one press: keep the campaign, then reload. Nothing reloads
  until it is pressed, and not even then if the campaign could not be kept: the notice says why and offers it as a file.
-->
<script lang="ts">
  import { onPartMissing, missingWords, whyMissing, type MissingWhy } from "./site-update.ts";

  let {
    keep,
    file,
  }: {
    /** Keep the open work; null when kept, else why not. Absent where there is none to lose (a player's screen). */
    keep?: () => Promise<string | null>;
    /** Download the open work as a file. */
    file?: () => Promise<void>;
  } = $props();

  let why = $state<MissingWhy | null>(null);
  let notKept = $state<string | null>(null);
  let busy = $state(false);
  let asking = false;
  $effect(() =>
    onPartMissing(async () => {
      // One notice however many files are missing.
      if (asking || why) return;
      asking = true;
      why = await whyMissing();
      asking = false;
    }),
  );

  async function reload() {
    busy = true;
    try {
      notKept = keep ? await keep() : null;
    } catch (e) {
      notKept = String((e as Error)?.message ?? e);
    }
    busy = false;
    if (!notKept) location.reload();
  }
</script>

{#if why}
  <div class="site-update" role="alert" data-site-update={why}>
    {#if notKept}
      <span>Not reloaded: your campaign could not be kept in this browser ({notKept}). Download it first, then reload.</span>
      <button type="button" data-site-file onclick={() => void file?.()}>Download campaign</button>
      <button type="button" onclick={() => location.reload()}>Reload anyway</button>
    {:else}
      <span>{missingWords[why]} {keep ? "Your campaign is saved first; anything half typed is not." : ""}</span>
      <button type="button" data-site-reload disabled={busy} onclick={reload}>{keep ? "Save and reload" : "Reload"}</button>
      <button type="button" onclick={() => (why = null)}>Later</button>
    {/if}
  </div>
{/if}

<style>
  .site-update {
    position: fixed;
    left: 12px;
    bottom: 12px;
    z-index: 51;
    max-width: min(560px, calc(100vw - 24px));
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-left: 3px solid var(--sse-accent);
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-size: 13px;
    box-shadow: 0 2px 8px rgb(0 0 0 / 25%);
  }
  .site-update span {
    flex: 1 1 260px;
  }
  .site-update button {
    border: 1px solid var(--sse-ink);
    background: none;
    padding: 4px 8px;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
</style>
