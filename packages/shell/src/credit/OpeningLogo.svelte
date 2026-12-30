<!--
  Our logo over Fill the screen (US1; Alex, 30 Dec 2026: "show the sse logo for the first 10 seconds and fade... still
  honour off... but lets not be annoying"). Ten seconds, a fade, then it is out of the page until the screen is filled
  again. It never takes a press. White on a faint black plate over a dark picture, the page's ink on a faint plate of its paper
  over a drawn one: the plate is lost against either, and keeps the logo readable when a world passes behind it.
-->
<script lang="ts">
  import { onMount } from "svelte";
  import { LOGO } from "./stamp.ts";

  let { dark }: { /** The picture is drawn on black. */ dark: boolean } = $props();
  let gone = $state(false);
  // By the clock, not the animation's end: a browser that runs no animations must still lose the logo.
  onMount(() => {
    const t = setTimeout(() => (gone = true), 11500);
    return () => clearTimeout(t);
  });
</script>

{#if !gone}
  <div class="opening" class:dark data-opening-logo role="img" aria-label="Star System Explorer">
    <div class="mark" style:mask-image="url({LOGO})"></div>
  </div>
{/if}

<style>
  .opening {
    position: fixed;
    top: 24px;
    right: 24px;
    z-index: 37;
    padding: 10px 14px;
    border-radius: var(--sse-radius);
    background: color-mix(in srgb, var(--sse-ground) 65%, transparent);
    color: var(--sse-ink);
    pointer-events: none;
    animation: opening-out 1.5s ease-out 10s forwards;
  }
  .dark {
    background: rgb(0 0 0 / 0.6);
    color: #fff;
  }
  /* The logo is a light mark, so its brightness is how much ink there is (as the letterhead draws it). */
  .mark {
    height: clamp(64px, 13vh, 150px);
    aspect-ratio: 400 / 229;
    background: currentColor;
    mask-size: 100% 100%;
    mask-mode: luminance;
  }
  @keyframes opening-out {
    to {
      opacity: 0;
    }
  }
</style>
