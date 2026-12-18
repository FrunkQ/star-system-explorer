<!-- The scale bar (track UF1; one render engine design 17.6): at the bottom left of the picture at every level, a round
     number at the target's distance, its unit picked from one ladder (megaparsecs down to metres). A press changes it
     to the other common unit for that size. The one thing pinned on the picture. Sums: ui-contract frame.ts. -->
<script lang="ts">
  import { frameScale } from "../../ui-contract/src/index.ts";

  let { m_per_px, dark = false }: { m_per_px: number | null | undefined; /** Drawn over a dark picture (True). */ dark?: boolean } = $props();
  let alt = $state(false);
  const bar = $derived(frameScale(m_per_px, 140, alt));
</script>

{#if bar}
  <button type="button" class="scale" class:dark data-scale-bar={bar.unit} data-chart-overlay title="The scale at your target's distance. The unit picks itself{bar.other ? '; press for the other unit' : ''}." onclick={() => (alt = !alt)} disabled={!bar.other && !alt}>
    <span class="v">{bar.words}</span>
    <span class="bar" style:width="{bar.px}px"></span>
  </button>
{/if}

<style>
  .scale {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: flex-end;
    gap: 3px;
    min-height: 44px;
    padding: 0 4px;
    border: 0;
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
    text-shadow: 0 0 3px var(--sse-ground);
  }
  .scale.dark {
    color: #efeae0;
    text-shadow: 0 0 3px #000;
  }
  .scale:disabled {
    cursor: default;
  }
  .v {
    font-family: var(--sse-font-mono);
    font-size: 12px;
  }
  .bar {
    display: block;
    height: 6px;
    border: var(--sse-line) solid currentColor;
    border-top: 0;
  }
</style>
