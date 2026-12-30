<!--
  Make a world this warm (MG1): name a temperature, and the kernel sizes the mirror or the sunshade that gives it by
  asking the world's own climate. Nothing is typed onto the world: the temperature is what the light left makes it.
  A mirror or shade already there is changed rather than joined by another. Where none can do it, it says why.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { readFigure, say, sayNumber, systemOfPlace, type FormHere, type ViewSession, type WarmedTo, type Workspace } from "../../../ui-contract/src/index.ts";
  import { changeForm, putForm } from "./put-form.ts";

  let { session, workspace, world, label, onadded }: { session: ViewSession; workspace: Workspace; world: string; label: string; onadded: (address: string, words: string) => void } = $props();

  let there = $state.raw<FormHere[]>([]);
  $effect(() => {
    void workspace.revision;
    const w = world;
    void untrack(() => session)
      .builtForms(systemOfPlace(w) ?? w)
      .then((r) => r.ok && (there = r.forms.filter((f) => f.host === w && (f.takes > 0 || f.adds > 0))));
  });
  let text = $state("15 °C");
  let answer = $state.raw<WarmedTo | null>(null);
  let problem = $state<string | null>(null);
  let busy = $state(false);
  // Said back in the degrees it was asked in.
  const reading = $derived(/f\s*$/i.test(text) ? "imperial" : /k\s*$/i.test(text) ? "kelvin" : "celsius");
  // To a tenth of a degree from where that scale starts, or a hair under it reads as a tiny number.
  const zero = readFigure("0 °C", "temperature");
  const from = $derived(reading === "kelvin" || !zero.ok ? 0 : zero.si);
  const t = (k: number) => say(from + Math.round((k - from) * 10) / 10, "temperature", undefined, { reading }).text;
  // The one a new answer takes the place of: the only one there. With several, another is added to them.
  const old = $derived(there.length === 1 ? there[0]! : null);
  async function ask() {
    const r = readFigure(text, "temperature", { unit: "°C" });
    if (!r.ok) return void (problem = r.why);
    busy = true;
    const a = await session.warmTo({ world, t_k: r.si, ...(old ? { instead_of: old.address } : {}) });
    busy = false;
    problem = a.ok ? null : a.message;
    answer = a.ok ? a.warmed : null;
  }
  const kind = $derived(answer?.form?.type === "sunshade" ? "sunshade" : "mirror");
  const wide = $derived(answer?.form?.settings["radius_m"]);
  const many = $derived(answer?.form?.settings["count"] ?? 1);
  async function build() {
    if (!answer?.form || busy) return;
    busy = true;
    const swap = old && old.type === answer.form.type ? old : null;
    if (old && !swap) {
      const gone = await session.retire?.(old.address, `replaced by a ${kind}`);
      if (gone && !gone.ok) return void ((busy = false), (problem = gone.message));
    }
    const name = swap?.label ?? `${label} ${kind}`;
    const r = swap ? await changeForm(session, workspace, swap, answer.form) : await putForm(session, workspace, world, name, answer.form);
    busy = false;
    if (!r.ok) return void (problem = r.message);
    answer = null;
    onadded(r.address, `${name}, which makes ${label} ${text}`);
  }
</script>

<form class="wt" onsubmit={(e) => (e.preventDefault(), void ask())} data-warm-to>
  <label>Make it this warm <input type="text" bind:value={text} oninput={() => (answer = null)} data-warm-text /></label>
  <button type="submit" disabled={busy} data-warm-ask>Work it out</button>
  {#if answer}
    <p data-warm-answer>
      {#if answer.form && wide !== undefined}
        {label} is {t(answer.now_k)}{old ? " without what is there now" : ""}. {many > 1 ? `${sayNumber(many)} mirrors, each` : `A ${kind}`} {say(2 * wide, "length").text} across, {many > 1 ? "make" : "makes"} it {t(answer.gives_k ?? answer.want_k)}.
        <button type="button" class="go" disabled={busy} onclick={build} data-warm-build>{old && old.type === answer.form.type ? "Change it to that" : "Build it"}</button>
      {:else}{answer.why}{/if}
    </p>
  {/if}
  {#if problem}<p role="alert" class="why">{problem}</p>{/if}
</form>

<style>
  .wt {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .wt input {
    width: 7em;
  }
  p {
    flex-basis: 100%;
    margin: 0;
  }
  .why {
    color: var(--sse-accent);
  }
  .go {
    font-weight: 600;
  }
</style>
