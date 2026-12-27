<!-- What infrared's false colours mean (ui-contract heat-ramp.ts): the one ramp, with a few temperatures along it. -->
<script lang="ts">
  import { HEAT_CSS, HEAT_MARKS, heatKeyAt } from "../../ui-contract/src/index.ts";
</script>

<div class="heat-key" role="img" aria-label="Colour by temperature: blue is cold, green is about room temperature, yellow to red is hot, white is as hot as a star" title="Each colour is the temperature that would look this bright in thermal infrared. Blue is cold, green about room temperature, yellow to red hot, white as hot as a star." data-heat-key>
  <div class="ramp" style:background={HEAT_CSS}></div>
  <div class="marks" aria-hidden="true">
    {#each HEAT_MARKS as t, i (t)}<span class:first={i === 0} class:last={i === HEAT_MARKS.length - 1} style:left="{heatKeyAt(t) * 100}%">{t}{i === HEAT_MARKS.length - 1 ? " K" : ""}</span>{/each}
  </div>
</div>

<style>
  .heat-key {
    width: 100%;
    min-width: 160px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .ramp {
    height: 8px;
    border: var(--sse-line, 1px) solid currentColor;
  }
  .marks {
    position: relative;
    height: 1.4em;
  }
  .marks span {
    position: absolute;
    transform: translateX(-50%);
    white-space: nowrap;
  }
  .marks .first {
    transform: none;
  }
  .marks .last {
    transform: translateX(-100%);
  }
</style>
