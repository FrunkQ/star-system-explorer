<!--
  A megastructure that stands, chosen on the chart (MG1): what it is and does, and on the GM's desks its settings and a
  way to take it away. One Undo puts back whatever was done.
-->
<script lang="ts">
  import { withdrawBodies, type FormHere, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
  import FormMaker from "./FormMaker.svelte";
  import FormSays from "./FormSays.svelte";

  let { session, workspace, form, host, on }: { session: ViewSession; workspace: Workspace; form: FormHere; host: string; on: "star" | "world" } = $props();

  let changing = $state(false);
  let problem = $state<string | null>(null);
  const gm = $derived(session.seat.authority === "gm" && workspace.mode === "edit");
  async function away() {
    const r = await withdrawBodies(session, workspace, { roots: [form.address], words: form.label });
    if (r.status !== "applied") return void (problem = r.status === "refused" ? r.reason : r.status === "error" ? r.message : "it waits for the game master's screen");
    workspace.select(null);
  }
</script>

<div class="fc" data-form-card={form.address}>
  {#if changing}
    <FormMaker {session} {workspace} at={form.host} label={host} {on} standing={form} onadded={() => (changing = false)} />
  {:else}
    <FormSays {form} {workspace} thing={form.address} />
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
