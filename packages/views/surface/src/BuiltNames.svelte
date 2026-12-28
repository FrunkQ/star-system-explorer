<!-- What stands on the ground, by name, in the Chart: each name over its thing's top (built-names.ts). -->
<script lang="ts">
  import { namesSeen, type GroundLens, type NamedTop } from "../../../renderer/src/index.ts";

  let { tops, lens, w, h }: { tops: readonly NamedTop[]; lens: GroundLens; w: number; h: number } = $props();
  const seen = $derived(namesSeen(tops, lens, w, h));
</script>

<svg viewBox="0 0 {Math.max(1, w)} {Math.max(1, h)}" data-built-names={seen.length}>
  {#each seen as n (n.id)}<text x={n.x} y={n.y} data-built-name={n.id}>{n.name}</text>{/each}
</svg>

<style>
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  text {
    fill: var(--sse-ink);
    stroke: var(--sse-ground);
    stroke-width: 3px;
    paint-order: stroke;
    font-size: 12px;
    text-anchor: middle;
  }
</style>
