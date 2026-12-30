<!--
  A thing's name, typed over where it stands (ED15): the same line on a body's card, on the system edit screen's pages
  and for the system itself. One Undo step; the words about it are the caller's, or none.
-->
<script lang="ts">
  import { renameThing, type SceneFact, type ViewSession, type Workspace } from "../../ui-contract/src/index.ts";
  import CardField from "./CardField.svelte";

  let { session, workspace, address, fact, label = "Name" }: { session: ViewSession; workspace: Workspace; address: string; fact: SceneFact; label?: string } = $props();
  const editable = $derived(fact.editable && workspace.mode === "edit");
</script>

{#key address}
  <div class="name-field" class:editable data-name-of={address}>
    <CardField {label} display={fact.display} {editable} oncommit={(t) => renameThing(session, workspace, address, fact, t)} />
  </div>
{/key}

<style>
  .name-field :global(.field) {
    padding: 10px 0;
  }
  /* It stands alone, away from the other figures, so it shows at rest that it can be typed over. */
  .name-field.editable :global(input.v:not(:focus)) {
    border-bottom-color: var(--sse-ink-faint);
  }
</style>
