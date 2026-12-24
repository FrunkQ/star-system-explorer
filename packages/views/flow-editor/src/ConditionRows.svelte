<!--
  CT3: a start's condition as rows: a fact (or a state, a class, a tag), what is asked of it, and the value in the
  reader's own units. A condition the rows cannot hold is said in words and kept as it is until it is written over.
-->
<script lang="ts">
  import { conditionFields, conditionIn, conditionOps, conditionOut, conditionUnit, conditionWords, isConditionField, takesValue, type ConditionForm, type ConditionRow } from "../../../ui-contract/src/index.ts";

  let { when, words, seen, id, onwhen }: { when: unknown; words?: string; seen: readonly string[]; id: string; onwhen: (when: unknown, why: string | null) => void } = $props();

  // svelte-ignore state_referenced_locally
  let form = $state<ConditionForm | null>(conditionIn(when));
  const fields = $derived(conditionFields(seen));

  function put() {
    if (!form) return;
    const r = conditionOut($state.snapshot(form));
    onwhen(r.ok ? r.when : undefined, r.ok ? null : r.why);
  }
  function add() {
    form = { join: form?.join ?? "all", rows: [...(form?.rows ?? []), { field: "", op: "is", value: "" }] };
    put();
  }
  function pick(r: ConditionRow, field: string) {
    const f = field.trim();
    r.field = f;
    if (isConditionField(f) && !conditionOps(f).some(([op]) => op === r.op)) r.op = conditionOps(f)[0]![0];
    put();
  }
</script>

<fieldset class="when" data-condition={id}>
  <legend>Only if</legend>
  {#if !form}
    <p>{words}</p>
    <button type="button" onclick={() => ((form = { join: "all", rows: [] }), put())}>Write another in its place</button>
  {:else}
    {#if form.rows.length > 1}
      <select bind:value={form.join} onchange={put} aria-label="All of these, or any" data-condition-join><option value="all">all of these hold</option><option value="any">any of these holds</option></select>
    {/if}
    {#each form.rows as r, i (i)}
      <div class="row" data-condition-row={i}>
        <input value={r.field} onchange={(e) => pick(r, e.currentTarget.value)} list="condition-facts-{id}" aria-label="What to look at" placeholder="pick a fact" title={conditionWords(r.field)} autocomplete="off" spellcheck="false" data-condition-field />
        <select bind:value={r.op} onchange={put} aria-label="What is asked of it" data-condition-op>{#each conditionOps(r.field) as [op, say] (op)}<option value={op}>{say}</option>{/each}</select>
        {#if takesValue(r)}
          <input class="value" bind:value={r.value} oninput={put} aria-label="Value" autocomplete="off" spellcheck="false" data-condition-value />
          {#if conditionUnit(r.field)}<span>{conditionUnit(r.field)}</span>{/if}
        {/if}
        <button type="button" aria-label="Take this one away" onclick={() => (form!.rows.splice(i, 1), put())}>×</button>
        {#if conditionWords(r.field)}<small>{conditionWords(r.field)}</small>{/if}
      </div>
    {/each}
    <button type="button" onclick={add} data-condition-add>{form.rows.length ? "Add another" : "Add a condition"}</button>
    {#if !form.rows.length}<span>Always: no condition.</span>{/if}
  {/if}
  <datalist id="condition-facts-{id}">
    {#each fields as f (f.id)}<option value={f.id}>{f.words}</option>{/each}
    {#each fields.filter((f) => f.id.includes(".")) as f (f.id)}<option value="parent.{f.id}">what it circles: {f.words}</option>{/each}
  </datalist>
</fieldset>

<style>
  .when {
    flex-basis: 100%;
    display: grid;
    justify-items: start;
    gap: 6px;
    margin: 0;
    padding: 6px 0 0;
    border: 0;
    color: var(--sse-ink-muted);
  }
  legend {
    padding: 0;
  }
  p {
    margin: 0;
    color: var(--sse-ink);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
  }
  small {
    flex-basis: 100%;
  }
  input,
  select,
  button {
    font: inherit;
    font-size: 13px;
    box-sizing: border-box;
    height: 36px;
    padding: 2px 8px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
  }
  button {
    background: transparent;
    cursor: pointer;
  }
  [data-condition-field] {
    width: 19em;
    max-width: 100%;
  }
  .value {
    width: 9em;
  }
</style>
