<!--
  When a megastructure does what it is for (MG1): always, switched off, between two dates, or while a condition of what
  it stands by holds. The dates are the campaign calendar's; the conditions are the ones a chain's own start takes.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { dateWords, defaultCalendarAt, fromPackCalendar, readDate } from "../../../chart-grammar/src/index.ts";
  import type { FormRuns, Workspace } from "../../../ui-contract/src/index.ts";
  import ConditionRows from "../../flow-editor/src/ConditionRows.svelte";

  /** `pushes`: it moves its star, so with no first date it starts now, not at the beginning. */
  let { workspace, runs, id, pushes = false, onruns }: { workspace: Workspace; runs: FormRuns | undefined; id: string; pushes?: boolean; onruns: (runs: FormRuns | undefined) => void } = $props();

  const calendar = $derived(workspace.pack_calendar ? fromPackCalendar(workspace.pack_calendar, workspace.birth_s ?? null) : workspace.time ? defaultCalendarAt(workspace.time.epoch_s, workspace.birth_s ?? null) : null);
  type Way = "always" | "off" | "dates" | "when";
  const wayOf = (r: FormRuns | undefined): Way => (r?.off ? "off" : r?.when !== undefined ? "when" : r?.from_s !== undefined || r?.to_s !== undefined ? "dates" : "always");
  let way = $state<Way>(untrack(() => wayOf(runs)));
  let why = $state<string | null>(null);
  const said = (s: string | undefined) => (s !== undefined && calendar ? dateWords(BigInt(s), calendar) : "");

  function turn(w: Way) {
    way = w;
    why = null;
    onruns(w === "off" ? { off: true } : w === "dates" && workspace.time ? { from_s: String(workspace.time.view_s) } : undefined);
  }
  function date(end: "from_s" | "to_s", text: string) {
    if (!calendar) return;
    const { [end]: _, ...rest } = runs ?? {};
    if (!text.trim()) return void ((why = null), onruns(Object.keys(rest).length ? rest : undefined));
    const r = readDate(text, calendar, workspace.time?.view_s);
    if (!("s" in r)) return void (why = r.why);
    why = null;
    onruns({ ...rest, [end]: String(r.deep ? r.s + (workspace.birth_s ?? 0n) : r.s) });
  }
</script>

<div class="runs" data-form-runs={way}>
  <label>It runs
    <select value={way} onchange={(e) => turn(e.currentTarget.value as Way)} data-form-runs-way>
      <option value="always">{pushes ? "from now on" : "always"}</option>
      {#if calendar}<option value="dates">between two dates</option>{/if}
      <option value="when">while something holds</option>
      <option value="off">not now: switched off</option>
    </select>
  </label>
  {#if way === "dates"}
    <label>from <input type="text" value={said(runs?.from_s)} placeholder={pushes ? "now" : "the beginning"} onchange={(e) => date("from_s", e.currentTarget.value)} data-form-from /></label>
    <label>until <input type="text" value={said(runs?.to_s)} placeholder="for good" onchange={(e) => date("to_s", e.currentTarget.value)} data-form-to /></label>
  {:else if way === "when"}
    <ConditionRows when={runs?.when} seen={[]} {id} onwhen={(when, w) => ((why = w), w === null && onruns(when === undefined ? undefined : { when }))} />
  {/if}
  {#if why}<p role="alert">{why}</p>{/if}
</div>

<style>
  .runs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
  }
  input {
    width: 11em;
  }
  p {
    margin: 0;
    flex-basis: 100%;
    color: var(--sse-accent);
  }
</style>
