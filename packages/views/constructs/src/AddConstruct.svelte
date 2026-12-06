<!--
  A construct put by hand (parity P5a): a stock ship, station or site from the stacked packs' templates, where the GM
  dropped the chart's ghost, or chose on Edit the system. The kernel makes it (`create`) and one flight-log piece parks
  it there (a circular orbit round the star or above a world, or a site on a world's ground), so the chart draws it
  from that date on. Close enough is the aim: its distance or height can be typed here, and it flies anywhere after
  from Voyage. Every template, kind and word comes from the packs; constructs are a first cut until the megastructures
  design's components land.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { byKind, constructUnder, firstHeightKm, GROUND_KINDS, parkPiece, placeWords, PRESENT_S, sayNumber, sincePresent, templatesFor, type ConstructPlace, type ConstructTemplate, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

  let {
    session,
    workspace,
    place: start,
    star,
    onadded,
    oncancel,
  }: {
    session: ViewSession;
    workspace: Workspace;
    /** Where it goes, as dropped: round the star at a distance, or at a world. */
    place: ConstructPlace;
    /** The star's name, for the words. */
    star: string;
    onadded: (address: string, words: string) => void;
    oncancel?: () => void;
  } = $props();

  let templates = $state<ConstructTemplate[] | null>(null);
  let failed = $state<string | null>(null);
  $effect(() => {
    untrack(() => session)
      .templates?.()
      .then((t) => (t.ok ? (templates = t.templates) : (failed = t.message)));
  });
  // The distance or height, typed exactly or left where it was dropped.
  let a_au = $state(untrack(() => (start.around === "star" ? start.a_au : 1)));
  let height_km = $state(untrack(() => (start.around === "world" ? start.height_km || firstHeightKm(start.radius_m) : 0)));
  const place = $derived<ConstructPlace>(start.around === "star" ? { ...start, a_au: Number(a_au) || start.a_au } : { ...start, height_km: Math.max(0, Number(height_km) || 0) });
  const split = $derived(templates ? templatesFor(templates, place) : { offered: [], needWorld: [] });
  const groups = $derived(byKind(split.offered));
  let choice = $state<string | null>(null);
  const chosen = $derived(split.offered.find((t) => t.id === choice) ?? null);
  const ground = $derived(!!chosen && GROUND_KINDS.includes(chosen.kind));
  let name = $state("");
  let busy = $state(false);
  let problem = $state<string | null>(null);
  const au = (a: number) => `${sayNumber(a, 3)} AU`;

  async function add() {
    if (!chosen || !session.createFrom) return;
    busy = true;
    problem = null;
    const now = await session.campaignNow();
    const made = await session.createFrom({ template: chosen.id, under: constructUnder(place), ...(name.trim() ? { name: name.trim() } : {}), at_s: now.ok && now.at_s !== undefined ? now.at_s : 0n });
    if (!made.ok) return void ((busy = false), (problem = made.message));
    // Parked from the date the chart shows (the ruler's stroke), where it was dropped; else from the campaign's now.
    // On the flight door's axis: seconds from the universe's present (TP2).
    const at_s = sincePresent(workspace.time?.view_s ?? (now.ok ? now.at_s : PRESENT_S));
    const logged = await session.logFlight({ construct: made.result.address, at_s, piece: parkPiece(place, chosen.kind, at_s) });
    // Its log carries its name, so the chart and its card say it rather than its address.
    if (logged.ok) await session.logFlight({ construct: made.result.address, at_s, name: name.trim() || chosen.label });
    busy = false;
    const words = `${name.trim() || chosen.label} ${placeWords(place, chosen.kind, star, au)}`;
    if (!logged.ok) return void (problem = `${words} is made, but not placed on the chart: ${logged.message}. Ships and stations lists it.`);
    workspace.revision++;
    onadded(made.result.address, words);
  }
</script>

<section class="addc" aria-label="Add a ship, station or site" data-add-construct>
  <h3>A ship, station or site {place.around === "world" ? `at ${place.label}` : `round ${star}`}</h3>
  {#if failed}
    <p class="problem" role="alert">{failed}</p>
  {:else if !templates}
    <p class="muted">Reading the packs' ships and stations…</p>
  {:else if !templates.length}
    <p class="muted" data-no-templates>No pack in the stack gives ship or station templates. Add a game pack under Workshop, Packs, and its stock ships, stations and sites can be put here.</p>
  {:else}
    <div class="row">
      {#if place.around === "star"}
        <label>Distance <input type="number" step="0.01" min="0.001" bind:value={a_au} data-construct-au /> AU from {star}</label>
      {:else if !ground}
        <label>Height <input type="number" step="10" min="0" bind:value={height_km} data-construct-height /> km above {place.label}</label>
      {:else}
        <span class="muted">On the ground of {place.label}.</span>
      {/if}
      <label>Name <input type="text" bind:value={name} placeholder={chosen?.label ?? "its own name"} data-construct-name /></label>
    </div>
    {#each groups as g (g.kind)}
      <h4>{g.words}</h4>
      <ul class="lib">
        {#each g.templates as t (t.id)}
          <li>
            <button type="button" class="tpl" aria-pressed={choice === t.id} onclick={() => (choice = t.id)} data-construct-template={t.id}>
              <b>{t.label}</b>{#if t.explain}<span class="muted"> · {t.explain}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/each}
    {#if split.needWorld.length}<p class="muted small" data-construct-need-world>{split.needWorld.length} {split.needWorld.length === 1 ? "site goes" : "sites go"} on a world's ground: drop the ghost on a world to put one there.</p>{/if}
    <div class="row">
      <button type="button" class="go" disabled={!chosen || busy} onclick={add} data-construct-add>{busy ? "Adding…" : chosen ? `Add ${chosen.label}` : "Pick one"}</button>
      {#if oncancel}<button type="button" class="quiet" onclick={oncancel}>Cancel</button>{/if}
      <span class="small muted">{chosen ? `From ${chosen.pack}. Its facts start as the template gives them; change any after, and fly it from Voyage.` : ""}</span>
    </div>
  {/if}
  {#if problem}<p class="problem" role="alert" data-construct-problem>{problem}</p>{/if}
</section>

<style>
  .addc {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  h3,
  h4 {
    margin: 4px 0 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  .row input[type="number"] {
    width: 7em;
  }
  .lib {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .tpl {
    width: 100%;
    text-align: left;
    background: transparent;
    border: 1px solid var(--sse-rule);
    border-radius: 4px;
    padding: 4px 8px;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .tpl[aria-pressed="true"] {
    border-color: var(--sse-accent);
    background: color-mix(in srgb, var(--sse-accent) 12%, transparent);
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .small {
    font-size: 12px;
  }
  .problem {
    color: var(--sse-accent);
    margin: 0;
  }
  .go {
    font-weight: 600;
  }
</style>
