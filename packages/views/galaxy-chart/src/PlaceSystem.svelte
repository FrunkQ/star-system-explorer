<!--
  A system put on the map by hand (parity P5a, Alex 1 Dec 2026: "useful to hand craft systems for testing"): where the
  GM pressed on Your systems, or at a bearing and distance from a system already there ("Add near here"). One star
  choice, then either grow it (the formation's worlds arrive round that star, each one changeable after) or the star
  alone, for every world to be added by hand. Its place is typed exactly here or left where it was pressed: close
  enough. The kernel makes the system (adopt); its place is one change on the record, so Undo takes the place back.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import startData from "./star-starts.json" with { type: "json" };
  import { bearingTo, commitFields, placedFormation, pointNear, positionEdits, sayNumber, starAloneSave, type MapPoint, type StarStart, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

  let {
    session,
    workspace,
    at,
    near = null,
    unit,
    onplaced,
    oncancel,
  }: {
    session: ViewSession;
    workspace: Workspace;
    /** Where it was pressed on the map, in the map's units. */
    at: MapPoint;
    /** A system already on the map to measure from ("Add near here"), or the nearest one to the press. */
    near?: { title: string; position: MapPoint } | null;
    /** The map's unit as it says it ("pc", "ly"), or null on a map that gives none. */
    unit: string | null;
    onplaced: (system: string, title: string, note: string, state_hash: string) => void;
    oncancel: () => void;
  } = $props();

  const starts: StarStart[] = startData.starts;
  const unitWords = $derived(unit === "ly" ? "ly" : unit === "pc" || !unit ? "pc" : unit);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  let x = $state(untrack(() => r2(at.x)));
  let y = $state(untrack(() => r2(at.y)));
  let z = $state(untrack(() => r2(at.z)));
  // Measured from the system it is near: typing a bearing or distance moves x and y; typing x or y moves these.
  const from = $derived(near ? bearingTo(near.position, { x, y, z }) : null);
  function setFrom(bearing: number, distance: number) {
    if (!near || !Number.isFinite(bearing) || !Number.isFinite(distance)) return;
    const p = pointNear(near.position, bearing, distance);
    x = r2(p.x);
    y = r2(p.y);
  }
  let name = $state("");
  let star = $state<StarStart | null>(untrack(() => starts[0] ?? null));
  let busy = $state(false);
  let problem = $state<string | null>(null);
  const point = $derived<MapPoint>({ x: Number(x) || 0, y: Number(y) || 0, z: Number(z) || 0 });
  const title = $derived(name.trim() || "New system");

  async function place(system: string, words: string, hash: string, named = false) {
    // Its place (and the name typed, for a grown one), as one change on the record: Undo takes them back; the system
    // stays in the campaign.
    const edits = [...positionEdits(point, unit, null), ...(named ? [{ field: "name", value: title, before: null }] : [])];
    const r = await commitFields(session, workspace, { address: system, edits, display: `${title} placed at ${point.x}, ${point.y}, ${point.z} ${unitWords}`, before_display: "not on the map" });
    if (r.status !== "applied") return void (problem = `${title} is in the campaign but could not be placed: ${r.status === "refused" ? r.reason : r.status === "error" ? r.message : "sent to the game master"}. Press it in the list to place it.`);
    onplaced(system, title, words, r.state_hash ?? hash);
  }

  /** Grown round the chosen star: the formation's worlds arrive, and each can be changed after (fill in the detail). */
  async function grow() {
    busy = true;
    problem = null;
    const req = placedFormation(session.universe.root, title, star, point);
    const r = await session.adopt({ formation: req });
    if (!r.ok) {
      busy = false;
      return void (problem = r.code === "already_adopted" ? "A system grown from this name and place is already in the campaign: change the name or the place." : r.message);
    }
    const sys = r.result.systems[0];
    if (!sys) return void ((busy = false), (problem = "The kernel added no system."));
    await place(sys, `${title} grown round ${star ? `a ${star.label.toLowerCase()} star` : "a star of its own"}: ${r.result.facts} facts.`, r.result.state_hash, !!name.trim());
    busy = false;
  }

  /** The star alone, for the GM to add each world by hand (the system edit screen's New world, or Add on the chart). */
  async function alone() {
    const s = star ?? starts[0];
    if (!s || !session.describeStar) return;
    busy = true;
    problem = null;
    const d = await session.describeStar(s.mass_msun, s.age_gyr * 1e9);
    if (!d.ok) return void ((busy = false), (problem = d.message));
    const r = await session.adopt({ import_v3: starAloneSave(title, { mass_kg: d.star.now.mass_kg, radius_m: d.star.now.radius_m, teff_k: d.star.now.teff_k, age_gyr: s.age_gyr }, point) });
    if (!r.ok) return void ((busy = false), (problem = r.code === "already_adopted" ? "A system of this name and place is already in the campaign: change the name or the place." : r.message));
    const sys = r.result.systems[0];
    if (!sys) return void ((busy = false), (problem = "The kernel added no system."));
    await place(sys, `${title} added: its star alone, ready for worlds by hand.`, r.result.state_hash);
    busy = false;
  }
</script>

<section class="place" aria-label="Place a system" data-place-form>
  <h4>A new system here</h4>
  <div class="row">
    <label>Name <input type="text" bind:value={name} placeholder="New system" data-place-name /></label>
  </div>
  <div class="row where">
    <label>x <input type="number" step="0.1" bind:value={x} data-place-x /></label>
    <label>y <input type="number" step="0.1" bind:value={y} data-place-y /></label>
    <label title="Above (+) or below (−) the map">height <input type="number" step="0.1" bind:value={z} data-place-z /></label>
    <span class="muted">{unitWords}</span>
  </div>
  {#if near && from}
    <div class="row where" data-place-near>
      <span class="muted">From {near.title}:</span>
      <label>bearing <input type="number" step="1" value={Math.round(from.bearing_deg)} onchange={(e) => setFrom(Number(e.currentTarget.value), from.distance)} data-place-bearing />°</label>
      <label>distance <input type="number" step="0.1" min="0" value={r2(from.distance)} onchange={(e) => setFrom(from.bearing_deg, Number(e.currentTarget.value))} data-place-distance /> {unitWords}</label>
    </div>
  {/if}
  <div class="row stars" role="radiogroup" aria-label="Its star">
    {#each starts as s (s.label)}
      <button type="button" class="chip" role="radio" aria-checked={star === s} onclick={() => (star = s)} data-place-star={s.mass_msun}>{s.label} <span class="muted">{sayNumber(s.mass_msun, 2)} M☉</span></button>
    {/each}
    <button type="button" class="chip" role="radio" aria-checked={star === null} onclick={() => (star = null)} data-place-star="draw">Let it draw</button>
  </div>
  <div class="row">
    <button type="button" class="go" disabled={busy} onclick={grow} data-place-grow>{busy ? "Adding…" : "Grow it here"}</button>
    <button type="button" class="quiet" disabled={busy || !session.describeStar} onclick={alone} data-place-alone>Star alone</button>
    <button type="button" class="quiet" disabled={busy} onclick={oncancel}>Cancel</button>
  </div>
  <p class="muted small">Grow it: worlds form round the star and each can be changed after. Star alone: add every world yourself, on the chart or on Edit the system.</p>
  {#if problem}<p class="problem" role="alert" data-place-problem>{problem}</p>{/if}
</section>

<style>
  .place {
    border: 1px solid var(--sse-rule);
    border-radius: 6px;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: var(--sse-ground-raised);
  }
  h4 {
    margin: 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .where input {
    width: 6em;
  }
  label {
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  .chip {
    border: 1px solid var(--sse-rule);
    border-radius: 999px;
    padding: 2px 10px;
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .chip[aria-checked="true"] {
    border-color: var(--sse-accent);
    background: color-mix(in srgb, var(--sse-accent) 14%, transparent);
  }
  .go {
    font-weight: 600;
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .small {
    font-size: 12px;
    margin: 0;
  }
  .problem {
    color: var(--sse-accent);
    margin: 0;
  }
</style>
