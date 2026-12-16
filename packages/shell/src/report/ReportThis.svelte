<!--
  "Ask Tars" and "Report this" beside an error message (feedback loop FB1, design section 5; Alex 16 Dec 2026: Tars
  kicks in whenever an error is shown). Ask Tars puts the error to Tars as a question; Report this opens the Report
  sheet with it attached. Each press goes through the shell's one door (the `agents` and `report` screen commands),
  set once by App.svelte, so they behave the same from every screen that draws an error.
-->
<script lang="ts">
  import { askTarsAbout, reportThis } from "./report.ts";

  let { error }: { error: string } = $props();
</script>

<span class="report-this-pair"><button type="button" class="report-this" data-ask-tars onclick={() => askTarsAbout(error)}>Ask Tars</button><button type="button" class="report-this" data-report-this onclick={() => reportThis(error)}>Report this</button></span>

<style>
  .report-this-pair {
    white-space: nowrap;
  }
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
