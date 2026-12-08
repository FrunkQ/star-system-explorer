<!--
  Words with a little emphasis (ui-contract safe-text.ts): every part is a text node, so a name from a pack, a save,
  a room or a person's typing is always shown as the words it is, never read as markup. Use this in place of {@html}.
-->
<script lang="ts">
  import type { Words } from "../../ui-contract/src/index.ts";

  let { words }: { words: Words } = $props();
</script>

{#each words as part, i (i)}{#if typeof part === "string"}{part}{:else if "b" in part}<b>{part.b}</b>{:else}<span class="mut">{part.mut}</span>{/if}{/each}
