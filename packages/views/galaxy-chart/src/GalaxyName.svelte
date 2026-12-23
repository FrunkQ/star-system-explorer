<!-- A galaxy's Name field on its card (GZM1): the same field a star or a planet is named in, typed where it is shown.
     Emptied, the galaxy goes back to its catalogue name. Nothing where it cannot be named. -->
<script lang="ts">
  import { CardField } from "../../../chart-grammar/src/index.ts";
  let { name, given, onname }: { name: string; /** Somebody named it. */ given: boolean; onname?: (text: string) => Promise<string | null> } = $props();
</script>

{#if onname}
  <div class="name" data-galaxy-name title={given ? "Empty it to put its catalogue name back" : undefined}><CardField label="Name" display={name} set={given} editable oncommit={onname} /></div>
{/if}

<style>
  /* The card has its own padding. */
  .name {
    margin: 0 -18px 4px;
  }
</style>
