<!--
  A still (PV2, what players see design 4.3): a photograph of an instrument players cannot draw live yet, taken on the
  game master's machine as this screen's role sees it and sent once. It cannot be turned, so the screen is at Watch
  for it, and it says so: "a still, as sent at 21:43". It reads nothing of the scene; the photograph is the send's.
-->
<script lang="ts">
  import { isSentPhoto, type PlayerContext, type PlayerScene } from "../../../ui-contract/src/index.ts";

  let { ctx }: { ctx: PlayerContext; scene: PlayerScene } = $props();
  const photo = $derived.by(() => {
    const s = ctx.shown?.();
    return s && "scope" in s && isSentPhoto(s.photo) ? s.photo : null;
  });
</script>

<figure class="pstill" data-still={photo ? photo.taken : ""}>
  {#if photo}
    <img src={photo.picture} alt="A still of the {photo.what}, as the game master sent it" />
    <figcaption data-still-caption>{photo.what}: {photo.gm_view ? "the game master's own view" : "a still"}, as sent at {photo.taken}</figcaption>
  {:else}
    <p class="none">No photograph came with this send.</p>
  {/if}
</figure>

<style>
  .pstill {
    margin: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--sse-panel-ground);
  }
  img {
    flex: 1;
    min-height: 0;
    width: 100%;
    height: 100%;
    display: block;
    object-fit: contain;
  }
  figcaption,
  .none {
    padding: 6px 10px;
    color: var(--sse-ink-muted);
    font-size: 13px;
    margin: 0;
  }
</style>
