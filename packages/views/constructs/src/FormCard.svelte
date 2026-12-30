<!--
  A megastructure that stands, chosen on the chart (MG1): what it is and does, and on the GM's desks its settings and a
  way to take it away, and who knows of it. One Undo puts back whatever was done.
-->
<script lang="ts">
  import { KnownTo } from "../../../chart-grammar/src/index.ts";
  import { knownAt, withdrawBodies, type FormHere, type IntentResult, type KnownChange, type KnownTo as KnownRead, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
  import FromAfar from "./FromAfar.svelte";
  import FormMaker from "./FormMaker.svelte";
  import FormSays from "./FormSays.svelte";

  let { session, workspace, form, host, on }: { session: ViewSession; workspace: Workspace; form: FormHere; host: string; on: "star" | "world" } = $props();

  let changing = $state(false);
  let problem = $state<string | null>(null);
  const gm = $derived(session.seat.authority === "gm" && workspace.mode === "edit");
  const why = (r: IntentResult) => (r.status === "refused" ? r.reason : r.status === "error" ? r.message : "it waits for the game master's screen");
  async function away() {
    const r = await withdrawBodies(session, workspace, { roots: [form.address], words: form.label });
    if (r.status !== "applied") return void (problem = why(r));
    workspace.select(null);
  }

  // Who knows of it: placed, it is the game master's alone.
  let known = $state.raw<KnownRead | null>(null);
  $effect(() => {
    const a = form.address;
    void workspace.revision;
    if (session.seat.authority !== "gm") return;
    let live = true;
    void session.knownTo(a, undefined, BigInt(knownAt(workspace).at_s)).then((r) => live && (known = r.ok ? r.value : null));
    return () => (live = false);
  });
  async function setKnown(c: KnownChange): Promise<{ ok: true; undo?: string } | { ok: false; why: string }> {
    const r = await session.send({ kind: "set_known", address: form.address, ...c, ...knownAt(workspace) });
    return r.status === "applied" ? { ok: true, ...(r.event_id ? { undo: r.event_id } : {}) } : { ok: false, why: why(r) };
  }
  async function undoKnown(undo: string): Promise<string | null> {
    const r = await session.send({ kind: "undo_known", undo, ...knownAt(workspace) });
    return r.status === "applied" ? null : why(r);
  }
</script>

<div class="fc" data-form-card={form.address}>
  {#if known && workspace.mode === "edit"}
    <div class="who">Who knows of it <KnownTo read={known} label={form.label} hold={(workspace.players_online ?? 0) > 0} onset={setKnown} onundo={undoKnown} /></div>
  {/if}
  {#if changing}
    <FormMaker {session} {workspace} at={form.host} label={host} {on} standing={form} onadded={() => (changing = false)} />
  {:else}
    <FormSays {session} {form} {workspace} thing={form.address} />
    {#if on === "star" && session.seat.authority === "gm"}<FromAfar {session} {workspace} {form} star={host} />{/if}
  {/if}
  {#if gm}
    <div class="row">
      <button type="button" onclick={() => (changing = !changing)} data-form-change>{changing ? "Leave it as it was" : "Change it"}</button>
      {#if !changing}<button type="button" onclick={away} data-form-away>Take it away</button>{/if}
    </div>
  {/if}
  {#if problem}<p role="alert">{problem}</p>{/if}
</div>

<style>
  .fc {
    display: grid;
    gap: 10px;
    padding: 12px 18px 16px;
  }
  .who {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--sse-ink-muted);
  }
  .row {
    display: flex;
    gap: 8px;
  }
  .row button {
    font: inherit;
    font-size: 13px;
    color: inherit;
    background: none;
    border: 1px solid var(--sse-rule);
    border-radius: 999px;
    padding: 5px 12px;
    cursor: pointer;
  }
  .row button:hover {
    border-color: var(--sse-accent);
  }
  p {
    margin: 0;
    color: var(--sse-accent);
  }
</style>
