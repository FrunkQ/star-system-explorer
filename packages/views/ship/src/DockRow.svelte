<!--
  Holding a ship at a dock of a megastructure (MG1): an elevator's levels, a ring's hub. The structures here round the
  same world, the docks of the one chosen, and what becomes of a ship let go at each, in words. Presentation only: the
  kernel says where each dock is and carries the ship round with it.
-->
<script lang="ts">
  import { sayText, type FormDock, type FormHere } from "../../../ui-contract/src/index.ts";

  let { forms, world, puts, busy, onhold }: {
    forms: readonly FormHere[];
    /** The world the ship is at; none, or "star", where it goes round the star itself. */
    world: string | undefined;
    /** Whether the game master is placing things: then a ship can be put at what stands round the star, wherever it is. */
    puts: boolean;
    busy: boolean;
    onhold: (on: string, port: string) => void;
  } = $props();

  const roundStar = (f: FormHere) => /\/star:[^/]*$/.test(f.host);
  const near = (f: FormHere) => f.host === world || ((!world || world === "star") && roundStar(f));
  const here = $derived(forms.filter((f) => near(f) || (puts && roundStar(f))));
  let on = $state("");
  let port = $state("");
  const form = $derived(here.find((f) => f.address === on));
  const dock = $derived(form?.docks?.find((d) => d.id === port) ?? form?.docks?.[0]);
  const THEN: Record<FormDock["then"], string> = {
    ground: "It stands on the ground there.",
    falls: "Let go there, it falls to the ground.",
    lower: "Let go there, it swings lower and comes back.",
    stays: "Let go there, it stays beside it.",
    higher: "Let go there, it swings higher and comes back.",
    leaves: "Let go there, it leaves for good.",
  };
</script>

{#if here.length}
  <p>
    <label><span class="lbl">Hold at</span>
      <select value={on} onchange={(e) => ((on = e.currentTarget.value), (port = ""))} data-dock-on>
        <option value="">Nothing</option>
        {#each here as f (f.address)}<option value={f.address}>{f.label}</option>{/each}
      </select></label>
    {#if form && dock}
      <label><span class="lbl">by its</span>
        <select value={dock.id} onchange={(e) => (port = e.currentTarget.value)} data-dock-port>
          {#each form.docks ?? [] as d (d.id)}<option value={d.id}>{d.name}</option>{/each}
        </select></label>
      <button type="button" disabled={busy} onclick={() => onhold(form.address, dock.id)} data-dock-hold>{near(form) ? "Hold it there" : "Put it there"}</button>
    {/if}
  </p>
  {#if dock}<p class="muted" data-dock-then>{dock.along_m_s > 0 ? `It goes at ${sayText(dock.along_m_s, "speed")}. ` : ""}{THEN[dock.then]}</p>{/if}
{/if}

<style>
  p { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  label { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
  .lbl { color: var(--sse-ink-muted); }
  .muted { color: var(--sse-ink-muted); font-size: 12px; }
  select { font: inherit; font-size: 13px; color: inherit; background: var(--sse-paper, transparent); border: 1px solid var(--sse-rule); border-radius: 6px; padding: 4px 6px; max-width: 100%; }
  button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--sse-accent); }
  button:disabled { opacity: 0.5; }
</style>
