<!--
  Launching a rocket from where you stand (LP3): pick one the campaign's packs hold and a pad for it, stand it up, and
  watch it go. The bar under the film is the landing's: who is looking, the moment, and how fast.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { ASCENT_WORDS, say, stayed, sayNumber, type PartsPalette } from "../../../ui-contract/src/index.ts";
  import { LAUNCH_LOOKS, LAUNCH_WORDS, TAKEOFF_CAMERAS, TAKEOFF_CAMERA_WORDS, type LaunchLook } from "../../../renderer/src/index.ts";
  import { padOf, rocketsIn, type Takeoff, type TakeoffChoice } from "./takeoff.svelte.ts";

  import type { Rules } from "./directing.svelte.ts";
  import { FuelLoads } from "../../../chart-grammar/src/index.ts";
  import type { FuelReader } from "../../../ui-contract/src/index.ts";

  let { takeoff, reads, packs, palette, liquid = false, rules = null, cloud = null, onwhy, onstand, onchange, onclose }: { takeoff: Takeoff; /** Who flies it at other fuel loads. */ reads?: FuelReader; packs: readonly { id: string }[]; palette: PartsPalette | null; /** The place is open liquid: a rocket may stand in it. */ liquid?: boolean; /** The campaign's rules for how a way home is filmed (TV23). */ rules?: Rules | null; /** The cloud over the place. */ cloud?: { top_m: number; base_m: number } | null; onwhy?: (why: NonNullable<ReturnType<Takeoff["directing"]["why"]>>, label: string) => void; onstand: () => void; onchange: () => void; onclose: () => void } = $props();

  const held = $derived(palette ? rocketsIn(packs, palette) : null);
  let find = $state("");
  const shown = $derived((held?.rockets ?? []).filter((r) => r.name.toLowerCase().includes(find.trim().toLowerCase())).slice(0, 200));
  let picked = $state("");
  let weighing = $state(false);
  $effect(() => {
    void [takeoff.take, takeoff.home, takeoff.plan, rules, cloud];
    untrack(() => void takeoff.direct(rules, cloud).then(onchange));
  });
  function whyShot() {
    const why = takeoff.directing.why(takeoff.shot.camera, false, takeoff.t_s);
    if (why) onwhy?.(why, `its first stage, ${Math.round(takeoff.t_s)} seconds after launch`);
  }
  const choice = $derived(shown.find((r) => r.id === picked) ?? shown.find((r) => /saturn v/i.test(r.name)) ?? shown[0] ?? null);
  let picks = $state<LaunchLook | null>(null);
  const looks = $derived(LAUNCH_LOOKS.filter((l) => l !== "afloat" || liquid));
  const look = $derived<LaunchLook>(picks && looks.includes(picks) ? picks : padOf(choice));
  let said = $state("");
  async function stand() {
    if (!choice) return;
    said = "";
    if (await takeoff.stand(choice, look, packs)) onstand();
    else said = "That one has no build to stand here.";
  }
  const VIEWS = $derived<{ id: TakeoffChoice; label: string; says: string }[]>([{ id: "film", label: "Film", says: "Cuts between the views by itself as the climb goes" }, ...TAKEOFF_CAMERAS.filter((id) => id !== "home" || takeoff.home).map((id) => ({ id, ...TAKEOFF_CAMERA_WORDS[id] })), { id: "screen", label: "Ship's screen", says: "The way up as the ship's own old screen draws it, all the way to orbit" }]);
  /** The slider: stopped at the left, then life's own pace, then on up to the film's. */
  const REAL_AT = 0.12;
  let paceAt = $state(1);
  const paceSays = $derived(takeoff.pace <= 0 ? "stopped" : takeoff.rate < 1.5 ? "real time" : `${sayNumber(takeoff.rate, 2)} times real time`);
  const words = $derived.by(() => {
    const p = takeoff.plan;
    if (takeoff.failed) return takeoff.failed;
    if (!p) return takeoff.planning ? "Working out its climb…" : "";
    const o = p.ascent.outcome;
    const push = `it pushes ${sayNumber(o.thrust_to_weight, 3)} times its own weight`;
    return stayed(p) ? `${ASCENT_WORDS[p.verdict]}: ${push}.` : `${ASCENT_WORDS[p.verdict] ?? p.verdict}: ${push}, ${say(o.max_q_pa, "pressure").text} of wind at its worst, ${sayNumber(o.peak_g, 2)} g at the most.${takeoff.home ? ` Its first stage comes back to the arms ${Math.round(takeoff.home.from_s + (takeoff.home.path.at(-1)?.[0] ?? 0))} seconds after it leaves.` : takeoff.homeSays ? ` Its first stage does not come home: ${takeoff.homeSays}.` : ""}`;
  });
</script>

{#if takeoff.flying}
  <div class="views" role="group" aria-label="Seen from">
    {#each VIEWS as c (c.id)}<button aria-pressed={takeoff.camera === c.id} class:on-air={takeoff.camera === "film" && c.id === takeoff.shot.camera} title={c.says} onclick={() => (takeoff.choose(c.id), onchange())} data-takeoff-view={c.id}>{c.label}</button>{/each}
  </div>
  {#if takeoff.home && rules && takeoff.camera === "film"}
    <div class="views" role="group" aria-label="The cut of its way home">
      <label title="How its first stage's way home is cut. 0 is the cut made by hand; 1 is by your rules as they stand, and each one after sees things a little differently.">Take <input type="number" min="0" max="9999" step="1" value={takeoff.take} onchange={(e) => (takeoff.retake(Number(e.currentTarget.value)), onchange())} data-takeoff-take /></label>
      {#if takeoff.directed && takeoff.shot.home && onwhy}<button onclick={whyShot} title="Chosen for: {takeoff.directing.words(takeoff.shot.id)}. Open the rule that chose it, to change it or add your own" data-takeoff-why={takeoff.shot.id}>Why this shot?</button>{/if}
    </div>
  {/if}
  <label>Moment <input type="range" min="0" max="1" step="0.001" value={takeoff.u} oninput={(e) => ((takeoff.u = Math.min(0.999, Number(e.currentTarget.value))), onchange())} aria-valuetext="{Math.round(takeoff.t_s)} s" data-takeoff-at /></label>
  <label>Play speed <input type="range" min="0" max="1" step="0.02" value={paceAt} oninput={(e) => ((paceAt = Number(e.currentTarget.value)), (takeoff.pace = paceAt < REAL_AT / 2 ? 0 : Math.max(1e-6, (paceAt - REAL_AT) / (1 - REAL_AT))), onchange())} aria-valuetext={paceSays} data-takeoff-pace /> <span class="says">{paceSays}</span></label>
  <button onclick={() => ((takeoff.u = 1), onchange())} data-takeoff-skip>Skip to the end</button>
{:else}
  {#if !held}
    <span class="says">Looking for rockets…</span>
  {:else if !held.rockets.length}
    <span class="says" data-rockets-none>No pack in this campaign holds a rocket. Add one, such as the spaceflight parts, and they are listed here.</span>
  {:else}
    {#if held.rockets.length > 12}<label>Find <input type="search" size="10" bind:value={find} data-rocket-find /></label>{/if}
    <label>Rocket <select value={choice?.id} onchange={(e) => (picked = e.currentTarget.value)} data-rocket-pick>{#each shown as r (r.id)}<option value={r.id}>{r.name}</option>{/each}</select></label>
    <label>Pad <select value={look} onchange={(e) => (picks = e.currentTarget.value as LaunchLook)} title={LAUNCH_WORDS[look].says} data-pad-pick>{#each looks as l (l)}<option value={l}>{LAUNCH_WORDS[l].label}</option>{/each}</select></label>
    <button onclick={() => void stand()} disabled={!choice} data-rocket-stand>{takeoff.standing ? "Stand this one instead" : "Stand it here"}</button>
    {#if takeoff.standing}
      <button onclick={() => (takeoff.launch(), onchange())} disabled={!takeoff.plan} data-rocket-launch>{takeoff.gone ? "Launch it again" : "Launch"}</button>
      {#if reads?.fuelLoads && takeoff.asked}<button onclick={() => (weighing = !weighing)} aria-expanded={weighing} title="Fly it at other fuel loads: how little gets it to orbit, and when more is only extra weight" data-rocket-fuel>How much fuel?</button>{/if}
      <button onclick={() => (takeoff.leave(), onchange())} data-rocket-away>Take it away</button>
    {/if}
  {/if}
  {#if choice?.worked_out}<span class="says" data-rocket-worked-out>Its nose cone is worked out from its top stage. Its launch record doesn't list one.</span>{/if}
  <button onclick={onclose} data-rockets-close>Close</button>
  {#if weighing && reads && takeoff.asked}<div class="fuel"><FuelLoads reader={reads} trip={{ way: "up", ...takeoff.asked }} aboard_kg={takeoff.asked.rocket.stages.reduce((sum, s) => sum + s.propellant_kg, 0)} note={takeoff.asked.rocket.stages.length > 1 ? "Every stage is filled to the same share." : ""} /></div>{/if}
  {#if said || words}<span class="says" role="status" data-rocket-says>{said || words}</span>{/if}
{/if}

<style>
  .fuel {
    flex-basis: 100%;
    min-width: 0;
    padding: 8px 12px;
    background: var(--sse-ground);
  }
  .views {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .views button[aria-pressed="true"] {
    border-color: var(--sse-accent);
    color: var(--sse-accent);
  }
  .views .on-air {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  input[type="range"] {
    width: 110px;
  }
  select {
    max-width: 14rem;
  }
</style>
