<!-- Who knows of a thing about to be put somewhere: only the game master, until the box is ticked or its eye is pressed. -->
<script lang="ts">
  import { KnownEye } from "../../../chart-grammar/src/index.ts";

  let { known = $bindable() }: { known: boolean } = $props();
</script>

<label class="who" title="Its eye shows it to players, or hides it, at any time after">
  <KnownEye landmark={known ? "known" : "gm_only"} size={14} />
  <input type="checkbox" bind:checked={known} data-players-know /> Players know of it
</label>

<style>
  .who {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
</style>
