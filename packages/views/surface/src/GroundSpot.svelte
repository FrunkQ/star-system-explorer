<script lang="ts">
  // What a press on the ground says: natural, or artificial (dug out or filled in) and by how much. The game master may
  // pass a work off as a natural feature; players are then told it is one, and the game master still reads the truth.
  // A dam's label also says what the storm over it does, and lets the game master try a heavier one or break the wall.
  import { floodSays, sayNumber, type Dam, type DamWater, type Groundwork, type SpotSays } from "../../../ui-contract/src/index.ts";
  type Storm = { how: "weather" | DamWater; rain_mm_day: number; hours: number };
  let { says, work, busy, refused, onnatural, onaway, onclose, dam = null, storm, places = [], rain_now = 0, onstorm, cave_m = null, oninside }: { says: SpotSays; work: Groundwork | null; busy: boolean; refused: string; onnatural: (name: string | null) => void; onaway: () => void; onclose: () => void; dam?: Dam | null; storm?: Storm; places?: string[]; rain_now?: number; onstorm?: (s: Storm) => void; /** How far down the floor of a cave under the spot is, m. */ cave_m?: number | null; oninside?: () => void } = $props();
  const natural = $derived(work?.natural !== undefined);
</script>

<div class="spot" role="group" aria-label="This spot" data-ground-spot>
  <p class="title"><strong data-spot-title>{says.title}</strong><button class="quiet" onclick={onclose} aria-label="Close" data-spot-close>✕</button></p>
  {#each says.lines as l, i (i)}<p>{l}</p>{/each}
  {#if cave_m !== null && oninside}
    {#if !work?.shape.under}<p>A cave runs under here, its floor {sayNumber(cave_m, 0, { upTo: cave_m < 10 ? 1 : 0 })} m down.</p>{/if}
    <button onclick={oninside} data-spot-inside>Go inside</button>
  {/if}
  {#if dam?.lake && storm && onstorm}
    <label>The dam <select value={storm.how} onchange={(e) => onstorm({ ...storm, how: e.currentTarget.value as Storm["how"] })} data-dam-storm>
      <option value="weather">in the rain falling now</option>
      <option value="spill">in a storm</option>
      <option value="break">gives way</option>
    </select></label>
    {#if storm.how === "weather"}
      <p data-dam-flood>{dam.flood?.spill ? floodSays(dam, "spill", places).join(" ") : rain_now > 0 ? `${rain_now} mm of rain a day: the lake holds it.` : "No rain is falling. The lake holds."}</p>
    {:else}
      <label>Rain <input type="number" min="1" max="2000" step="5" value={storm.rain_mm_day} onchange={(e) => e.currentTarget.valueAsNumber > 0 && onstorm({ ...storm, rain_mm_day: e.currentTarget.valueAsNumber })} data-dam-rain /> mm a day for <input type="number" min="1" max="240" value={storm.hours} aria-label="Hours of rain" onchange={(e) => e.currentTarget.valueAsNumber > 0 && onstorm({ ...storm, hours: e.currentTarget.valueAsNumber })} /> hours</label>
      <div data-dam-flood>{#each floodSays(dam, storm.how, places) as l, i (i)}<p>{l}</p>{/each}</div>
    {/if}
  {/if}
  {#if work}
    <label title="Players who press here are told it is a natural feature"><input type="checkbox" checked={natural} disabled={busy} onchange={(e) => onnatural(e.currentTarget.checked ? "" : null)} data-spot-natural /> Tell players it is natural</label>
    {#if natural}<input type="text" value={work.natural} disabled={busy} placeholder="What players call it (if you like)" aria-label="The natural feature's name, for players" maxlength="80" onchange={(e) => onnatural(e.currentTarget.value.trim())} data-spot-natural-name />{/if}
    <button onclick={onaway} disabled={busy} title="Put the ground back as it was before this work" data-spot-away>Take this work away</button>
  {/if}
  {#if refused}<p class="refused" role="alert">{refused}</p>{/if}
</div>

<style>
  .spot {
    display: grid;
    gap: 6px;
    width: max-content;
    max-width: min(300px, 80vw);
    padding: 8px 10px;
    color: var(--sse-ink);
    background: color-mix(in srgb, var(--sse-ground) 88%, transparent);
    font-size: 0.9em;
  }
  p {
    margin: 0;
  }
  .title {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: baseline;
  }
  label {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  input[type="number"] {
    width: 4.5em;
  }
  .quiet {
    color: var(--sse-ink-muted, var(--sse-ink));
  }
</style>
