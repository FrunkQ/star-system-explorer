<!--
  "Report this" beside an error message (feedback loop FB1, design section 5): one press opens the Report sheet with
  the error already attached. The press goes through the shell's one door (the `report` screen command), set once by
  App.svelte, so it behaves the same from every screen that draws an error.
-->
<script lang="ts">
  import { reportThis } from "./report.ts";

  let { error }: { error: string } = $props();
</script>

<button type="button" class="report-this" data-report-this onclick={() => reportThis(error)}>Report this</button>

<style>
  .report-this {
    border: none;
    background: none;
    padding: 0;
    height: auto;
    margin-left: 6px;
    color: var(--sse-accent-ink);
    font: inherit;
    font-size: 0.92em;
    text-decoration: underline;
    cursor: pointer;
  }
</style>
