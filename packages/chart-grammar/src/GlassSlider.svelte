<!-- How curved the glass of a CRT look is, from off up: one choice kept on the device (crt-glass.svelte.ts). -->
<script lang="ts">
  import { glassSays } from "../../ui-contract/src/index.ts";
  import { crtGlass } from "./crt-glass.svelte.ts";
</script>

<label>Curved glass <input type="range" min="0" max="1" step="0.05" value={crtGlass.strength} oninput={(e) => (crtGlass.strength = Number(e.currentTarget.value))} aria-valuetext={glassSays(crtGlass.strength)} data-crt-glass-pick /> <span class="says">{glassSays(crtGlass.strength)}</span></label>

<style>
  label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
</style>
