<!-- A part's fields, drawn from its sheet (track MK). Words change as they are typed and clear in one press, with their
     length against the most they may be; a figure, a date or a pick is read when it is finished. What the app decides
     shows its mark; typed over it is yours, and "Let the app decide" puts it back. -->
<script lang="ts">
  import { fieldText, getAt, readField, type FieldRow, type Json, type MadeDoc } from "../../ui-contract/src/index.ts";

  let {
    sheet,
    value,
    within,
    doc,
    holds,
    faults = [],
    onset,
  }: {
    sheet: readonly FieldRow[];
    /** The part, or the thing itself. */
    value: Json;
    /** The part an item sits in. */
    within?: Json;
    /** The whole thing, for picks that read it. */
    doc: MadeDoc;
    holds?: unknown;
    faults?: readonly { level: "broken" | "warned"; words: string; field?: string }[];
    /** A field changed; undefined clears it, or lets the app decide. */
    onset: (field: string, value: Json | undefined) => void;
  } = $props();

  const uid = $props.id();
  /** What was typed and could not be read, by field, with why. */
  let odd = $state<Record<string, { text: string; why: string }>>({});
  const has = (r: FieldRow): Json | undefined => (r.read ? r.read(value, within) : getAt(value, r.at));
  function typed(r: FieldRow, text: string) {
    const got = readField(r, text);
    if ("why" in got) return void (odd[r.at] = { text, why: got.why });
    delete odd[r.at];
    if (got.value !== has(r)) onset(r.at, got.value);
  }
  const choices = (r: FieldRow, v: Json | undefined) => {
    const all = r.kind === "pick" ? r.options(doc, holds) : r.kind === "choice" ? r.choices : [];
    // One that is no longer there still shows, so what is wrong can be seen and changed.
    return typeof v === "string" && v && !all.some((c) => c.value === v) ? [...all, { value: v, word: `${v} (not here)` }] : all;
  };
  function clear(r: FieldRow, e: MouseEvent) {
    onset(r.at, r.optional || r.decides ? undefined : "");
    (e.currentTarget as HTMLElement).closest("[data-field]")?.querySelector<HTMLElement>("textarea, input")?.focus();
  }
</script>

{#snippet field(r: FieldRow, i: number)}
  {@const v = has(r)}
  {@const filled = v === undefined ? (r.decides?.(value, doc) ?? null) : null}
  {@const id = `${uid}-${i}`}
  {@const text = odd[r.at]?.text ?? fieldText(r, v)}
  {@const fault = faults.find((f) => f.field === r.at)}
  <div class="field" class:tick={r.kind === "tick"} data-field={r.at} data-field-kind={r.kind}>
    <div class="top">
      <label for={id}>{r.word}</label>
      {#if filled}<span class="tag">{filled.mark}</span>{:else if r.decides}<span class="tag">yours</span><button type="button" onclick={() => (delete odd[r.at], onset(r.at, undefined))} data-field-auto>Let the app decide</button>{/if}
      {#if r.kind === "words"}
        {#if r.most !== undefined}<span class="count" class:over={text.length > r.most} data-field-count>{text.length} of {r.most}</span>{/if}
        {#if text}<button type="button" class="clear" aria-label="Clear {r.word}" onclick={(e) => clear(r, e)} data-field-clear>Clear</button>{/if}
      {/if}
    </div>
    {#if r.kind === "words" && (r.long || (r.most ?? 0) > 80)}
      <textarea {id} rows={Math.min(10, Math.ceil(text.length / 45) || 1)} value={text} placeholder={filled ? fieldText(r, filled.value) : ""} aria-invalid={fault?.level === "broken" ? true : undefined} oninput={(e) => typed(r, e.currentTarget.value)}></textarea>
    {:else if r.kind === "words"}
      <input {id} type="text" value={text} placeholder={filled ? fieldText(r, filled.value) : ""} aria-invalid={fault?.level === "broken" ? true : undefined} oninput={(e) => typed(r, e.currentTarget.value)} />
    {:else if r.kind === "figure" || r.kind === "date"}
      <span class="unit"><input {id} type="text" class="short" inputmode={r.kind === "figure" && !r.figure ? "decimal" : undefined} value={text} placeholder={filled ? fieldText(r, filled.value) : ""} aria-invalid={odd[r.at] || fault?.level === "broken" ? true : undefined} onchange={(e) => typed(r, e.currentTarget.value)} />{#if r.kind === "figure" && r.unit}{r.unit_word ?? r.unit}{/if}</span>
    {:else if r.kind === "tick"}
      <input {id} type="checkbox" checked={(v ?? filled?.value) === true} onchange={(e) => onset(r.at, e.currentTarget.checked)} />
    {:else}
      <select {id} value={String(v ?? filled?.value ?? "")} aria-invalid={fault?.level === "broken" ? true : undefined} onchange={(e) => onset(r.at, e.currentTarget.value === "" ? undefined : e.currentTarget.value)}>
        {#if r.optional || v === undefined || v === ""}<option value="">{r.optional ? "None" : "Choose…"}</option>{/if}
        {#each choices(r, v) as c (c.value)}<option value={c.value}>{c.word}</option>{/each}
      </select>
    {/if}
    {#if odd[r.at]}<p class="why" role="status">{odd[r.at]!.why}</p>{/if}
  </div>
{/snippet}

<div class="sheet">
  {#each sheet as r, i (r.at)}{#if !r.more}{@render field(r, i)}{/if}{/each}
  {#if sheet.some((r) => r.more)}
    <details open={faults.some((f) => sheet.some((r) => r.more && r.at === f.field)) || undefined} data-more>
      <summary>More</summary>
      <div class="sheet">{#each sheet as r, i (r.at)}{#if r.more}{@render field(r, i)}{/if}{/each}</div>
    </details>
  {/if}
</div>

<style>
  .sheet {
    display: grid;
    /* Figures and dates sit side by side where there is room; words and picks take the line. */
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    align-items: end;
    gap: 10px;
    font-family: var(--sse-font-body);
    font-size: 14px;
    color: var(--sse-ink);
  }
  .field[data-field-kind="words"],
  .field[data-field-kind="pick"],
  .field[data-field-kind="tick"],
  details {
    grid-column: 1 / -1;
  }
  summary {
    width: fit-content;
    font-size: 13px;
    color: var(--sse-ink-muted);
    cursor: pointer;
  }
  details .sheet {
    margin-top: 8px;
  }
  .top {
    display: flex;
    align-items: baseline;
    gap: 10px;
    margin-bottom: 3px;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .field.tick {
    display: flex;
    flex-direction: row-reverse;
    justify-content: flex-end;
    align-items: center;
    gap: 8px;
  }
  .tick .top {
    margin: 0;
  }
  .tag {
    padding: 0 6px;
    border: var(--sse-line) solid var(--sse-ink-muted);
  }
  .count {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
  }
  .count.over {
    color: var(--sse-accent-ink);
  }
  .top button {
    padding: 0;
    border: 0;
    border-bottom: 1px dotted var(--sse-ink-muted);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .clear:only-of-type:not(.count + .clear) {
    margin-left: auto;
  }
  textarea,
  input:not([type="checkbox"]),
  select {
    box-sizing: border-box;
    width: 100%;
    padding: 6px 8px;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    background: var(--sse-ground);
    color: var(--sse-ink);
    font: inherit;
  }
  textarea {
    display: block;
    field-sizing: content;
    min-height: 2lh;
    line-height: 1.45;
    resize: vertical;
  }
  .unit {
    display: flex;
    align-items: baseline;
    gap: 6px;
  }
  .unit input.short {
    width: 12ch;
  }
  :is(textarea, input, select)[aria-invalid="true"] {
    border-color: var(--sse-accent-ink);
  }
  :is(textarea, input, select, button):focus-visible {
    outline: 2px solid var(--sse-focus);
    outline-offset: 1px;
  }
  .why {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--sse-accent-ink);
  }
  @media (pointer: coarse) {
    textarea,
    input:not([type="checkbox"]),
    select {
      font-size: 16px;
    }
  }
</style>
