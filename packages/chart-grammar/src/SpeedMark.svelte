<!--
  How fast a film is running, in its corner ("▸▸ ×5"): the one mark for every film that runs faster than life
  (ui-contract speed-mark.ts). Put it inside whatever holds the picture and give it the speed; it shows nothing at true
  speed, or when the game master has turned it off. Its size follows the picture's height. `--speed-mark-top` and
  `--speed-mark-right` move it clear of what already stands in that corner.
-->
<script lang="ts">
  import { speedMarkWords } from "../../ui-contract/src/index.ts";
  import { speedMarks } from "./speed-marks.svelte.ts";

  let { rate, height = 720, inline = false, drawn = false }: { /** Times life. */ rate: number; /** The picture's height, CSS pixels. */ height?: number; /** In a line of words, not over the picture. */ inline?: boolean; /** On a drawn chart, not a lit picture: in the page's own ink. */ drawn?: boolean } = $props();
  const words = $derived(speedMarks.on ? speedMarkWords(rate) : null);
</script>

{#if words}
  <span class="speed" class:inline class:drawn role="img" aria-label="Speeded up: {words.replace("×", "")}{words.startsWith("×") ? " times" : ""}" style:--h="{height}px" data-speed-mark={words}>
    <svg viewBox="0 0 20 14" aria-hidden="true"><path d="M1 1l8 6-8 6zM11 1l8 6-8 6z" fill="currentColor" /></svg>{words}
  </span>
{/if}

<style>
  /* Near white with a soft shadow, whatever the theme: it lies on the picture, by day or in space. */
  .speed {
    position: absolute;
    top: var(--speed-mark-top, calc(var(--h) * 0.03));
    right: var(--speed-mark-right, calc(var(--h) * 0.035));
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 0.35em;
    font-family: Inter, var(--sse-font-body, system-ui), sans-serif;
    font-size: clamp(16px, calc(var(--h) * 0.037), 96px);
    font-weight: 500;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: rgb(245 247 250 / 0.88);
    filter: drop-shadow(0 0 0.12em rgb(0 0 0 / 0.75));
    pointer-events: none;
  }
  .drawn {
    color: var(--sse-ink);
    filter: none;
  }
  .inline {
    position: static;
    font-size: inherit;
    color: inherit;
    filter: none;
  }
  svg {
    height: 0.6em;
    width: auto;
  }
</style>
