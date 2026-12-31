<!--
  Put a megastructure (MG1): pick a kind that goes with the star or the world chosen, set its figures with the kernel's
  sums beside them as they change, and put it there. The kinds and their settings are the ships pack's (`built_forms`);
  a slider's ends steer, and a figure typed past them stands. What is in the way is said, never refused.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { systemOfPlace, type BuiltForm, type FormHere, type FormKind, type FormRuns, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
  import { changeForm, offSlider, onSlider, putForm, readSetting, saySetting } from "./put-form.ts";
  import FormLook from "./FormLook.svelte";
  import FormSays from "./FormSays.svelte";
  import RunsRow from "./RunsRow.svelte";

  let { session, workspace, at, label, on, standing = null, onadded }: {
    session: ViewSession;
    workspace: Workspace;
    /** The star or world it stands by, and its name. */
    at: string;
    label: string;
    on: "star" | "world";
    /** One already there, to change; else a new one is put. */
    standing?: FormHere | null;
    onadded: (address: string, words: string) => void;
  } = $props();

  let kinds = $state.raw<FormKind[] | null>(null);
  $effect(() => {
    void untrack(() => session)
      .settings(["built_forms"])
      .then((s) => (kinds = ((s.built_forms as { types?: FormKind[] } | undefined)?.types ?? []).filter((k) => k.on === on || k.on === "any")));
  });
  // What was set on it, and no more: what was left alone still follows what it stands by.
  const was = untrack(() => standing?.kept);
  let kind = $state(untrack(() => standing?.type ?? ""));
  let set = $state<Record<string, number>>(untrack(() => ({ ...(was?.settings ?? {}) })));
  let name = $state("");
  const picked = $derived(kinds?.find((k) => k.id === kind) ?? null);
  let runs = $state.raw<FormRuns | undefined>(untrack(() => was?.runs));
  let dress = $state.raw<unknown>(untrack(() => was?.dress));
  const form = $derived({ type: kind, settings: { ...set }, ...(runs ? { runs } : {}), ...(dress === undefined ? {} : { dress }) });

  // The kernel works the one in hand out as its figures change; the last asked wins.
  let worked = $state.raw<BuiltForm | null>(null);
  let problem = $state<string | null>(null);
  let asks = 0;
  $effect(() => {
    const f = form;
    void workspace.revision;
    if (!f.type) return void (worked = null);
    const n = ++asks;
    const t = setTimeout(() => {
      void untrack(() => session)
        .builtForms(systemOfPlace(at) ?? at, { at, form: f, ...(standing ? { instead_of: standing.address } : {}) }, workspace.time?.view_s)
        .then((r) => {
          if (n !== asks) return;
          if (r.ok) ((worked = r.tried ?? null), (problem = null));
          else problem = r.message;
        });
    }, 40);
    return () => clearTimeout(t);
  });
  function pick(id: string) {
    kind = id;
    set = {};
    runs = undefined;
    dress = undefined;
    worked = null;
  }
  let typed = $state<Record<string, string>>({});
  function type(s: FormKind["settings"][number], text: string) {
    const v = readSetting(s, text);
    const { [s.id]: _, ...rest } = typed;
    typed = rest;
    if (v !== null) set = { ...set, [s.id]: v };
  }
  let busy = $state(false);
  async function put() {
    if (!picked || busy) return;
    busy = true;
    const called = name.trim() || standing?.label || `${label} ${picked.name.toLowerCase()}`;
    const r = standing ? await changeForm(session, workspace, standing, form) : await putForm(session, workspace, at, called, form);
    busy = false;
    if (!r.ok) return void (problem = r.message);
    onadded(r.address, `${called} ${on === "star" ? "round" : "at"} ${label}`);
  }
</script>

<div class="fm" data-form-maker>
  {#if !kinds}
    <p class="muted">Reading what can be built…</p>
  {:else}
    {#if !standing}
      <div class="kinds" role="group" aria-label="Kind">
        {#each kinds as k (k.id)}
          <button type="button" aria-pressed={kind === k.id} onclick={() => pick(k.id)} data-form-kind={k.id}><b>{k.name}</b> <span class="muted">{k.what}</span></button>
        {/each}
      </div>
    {/if}
    {#if picked}
      {#if !standing}<label class="nm">Name <input type="text" bind:value={name} placeholder="{label} {picked.name.toLowerCase()}" data-form-name /></label>{/if}
      <div class="sets">
        {#each picked.settings as s (s.id)}
          {@const v = set[s.id] ?? worked?.settings[s.id]}
          <label title={s.what}><span>{s.name}</span>
            <input type="range" min="0" max="1" step="0.001" disabled={v === undefined} value={v === undefined ? 0 : onSlider(s, v)} oninput={(e) => (set = { ...set, [s.id]: offSlider(s, Number(e.currentTarget.value)) })} data-form-slider={s.id} />
            <input type="text" aria-label="{s.name}, typed" value={typed[s.id] ?? (v === undefined ? "" : saySetting(s, v))} oninput={(e) => (typed = { ...typed, [s.id]: e.currentTarget.value })} onchange={(e) => type(s, e.currentTarget.value)} data-form-setting={s.id} />
          </label>
        {/each}
      </div>
      <RunsRow {workspace} {runs} id="form-{kind}" pushes={picked.settings.some((s) => s.id === "aim_deg")} onruns={(r) => (runs = r)} />
      {#if worked}
        <FormSays {session} form={worked} {workspace} />
        <FormLook form={worked} address={standing?.address} {dress} ondress={(d) => (dress = d)} />
      {/if}
      <div><button type="button" class="go" disabled={busy || !worked} onclick={put} data-form-put>{busy ? "Working…" : standing ? "Change it" : `Put it ${on === "star" ? "round" : "at"} ${label}`}</button></div>
    {/if}
  {/if}
  {#if problem}<p class="why" role="alert">{problem}</p>{/if}
</div>

<style>
  .fm {
    display: grid;
    gap: 10px;
  }
  .kinds {
    display: grid;
    gap: 4px;
  }
  .kinds button {
    text-align: left;
    background: transparent;
    border: 1px solid var(--sse-rule);
    border-radius: 4px;
    padding: 6px 8px;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .kinds button[aria-pressed="true"] {
    border-color: var(--sse-accent);
    background: color-mix(in srgb, var(--sse-accent) 12%, transparent);
  }
  .sets {
    display: grid;
    gap: 6px;
  }
  .sets label {
    display: grid;
    grid-template-columns: minmax(8em, 1.2fr) minmax(6em, 1.6fr) 9em;
    gap: 10px;
    align-items: center;
  }
  .sets input {
    min-width: 0;
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  p {
    margin: 0;
  }
  .why {
    color: var(--sse-accent);
  }
  .go {
    font-weight: 600;
  }
</style>
