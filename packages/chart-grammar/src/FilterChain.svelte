<!--
  A theme's filter chain drawn over a screen (V2): overlays that never take
  a click and are hidden from assistive technology. The host applies `root`
  (see filterLayers) to its own container. `within`: over the nearest
  positioned box (one picture on the screen) and not the whole screen.
-->
<script lang="ts">
  let { layers, within = false }: { layers: readonly { kind: string; overlay: string }[]; within?: boolean } = $props();
</script>

{#each layers.filter((l) => l.overlay) as l, i (i)}
  <div class="fx" class:within data-filter={l.kind} style={l.overlay} aria-hidden="true"></div>
{/each}

<style>
  .fx {
    position: fixed;
    inset: 0;
    z-index: 50;
    pointer-events: none;
  }
  .fx.within {
    position: absolute;
    z-index: 1;
  }
  @keyframes -global-sse-flicker {
    0% {
      opacity: 1;
    }
    100% {
      opacity: 0.4;
    }
  }
</style>
