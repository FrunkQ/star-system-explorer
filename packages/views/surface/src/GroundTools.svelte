<script lang="ts">
  // The game master's tools for the ground: pick a tool, press the ground, see it at once, then keep it. Nothing is
  // written until it is kept; the picture shows the change as it will lie, with the rock it moves.
  import { GROUND_TOOLS, HOLLOW_TOOLS, isHollowTool, sayNumber, type GroundTool, type HollowTool } from "../../../ui-contract/src/index.ts";
  let {
    tool = $bindable(),
    wide = $bindable(),
    high = $bindable(),
    deep = $bindable(),
    name = $bindable(),
    made_for = $bindable(),
    things,
    points,
    says,
    busy,
    ready,
    onkeep,
    onclear,
    onclose,
  }: { tool: GroundTool | HollowTool; wide: number; high: number; /** How far under the ground, for a hollow; for a widened cave, how long a stretch. */ deep: number; name: string; /** The address of the thing it is for, "" for none. */ made_for: string; /** What stands round here that it may be for. */ things: readonly { id: string; name: string; gm_only?: boolean }[]; points: number; says: string; busy: boolean; /** There is something to keep. */ ready: boolean; onkeep: () => void; onclear: () => void; onclose: () => void } = $props();
  const t = $derived([...GROUND_TOOLS, ...HOLLOW_TOOLS].find((x) => x.id === tool)!);
  // Sliders run by ratio, so a hand's width and a quarry are both easy to reach.
  const WIDE: [number, number] = [2, 2000];
  const HIGH: [number, number] = [0.5, 200];
  const at = ([a, b]: [number, number], v: number) => Math.log(v / a) / Math.log(b / a);
  /** Two figures: finer than a hand can set. */
  const of = ([a, b]: [number, number], u: number) => {
    const v = a * (b / a) ** u;
    const step = 10 ** (Math.floor(Math.log10(v)) - 1);
    return step >= 1 ? Math.round(v / step) * step : Math.round(v / step) / Math.round(1 / step);
  };
  const DEEP: [number, number] = [2, 1000];
  const under = $derived(isHollowTool(tool));
  const need = $derived(tool === "widen" || tool === "join" ? (points === 0 ? (tool === "widen" ? "Press the ground over a cave: the lines show where they run." : "Press over one cave, then over the other.") : tool === "join" && points === 1 ? "Now press over the other cave." : "") : points === 0 ? (t.line ? "Press the ground where it starts." : tool === "dam" ? "Press the floor of a valley, on its river." : "Press the ground where you want it.") : t.line && points === 1 ? "Press again for the next point." : "");
</script>

<div class="tools" role="group" aria-label="Shape the ground" data-ground-tools={tool}>
  <div class="row tight">
    {#each GROUND_TOOLS as x (x.id)}<button aria-pressed={tool === x.id} title={x.says} onclick={() => (tool = x.id)} data-ground-tool={x.id}>{x.label}</button>{/each}
    <span class="under" role="group" aria-label="Under the ground" title="Under the ground">{#each HOLLOW_TOOLS as x (x.id)}<button aria-pressed={tool === x.id} title={x.says} onclick={() => (tool = x.id)} data-ground-tool={x.id}>{x.label}</button>{/each}</span>
    <button class="quiet" onclick={onclose} aria-label="Put the tools away" data-ground-tools-close>✕</button>
  </div>
  <div class="row">
    {#if tool !== "dam"}<label>{t.line ? "Width" : "Across"} <input type="range" min="0" max="1" step="0.01" value={at(WIDE, wide)} oninput={(e) => (wide = of(WIDE, Number(e.currentTarget.value)))} aria-valuetext="{wide} metres" data-ground-wide /><output>{sayNumber(wide, 0, { upTo: 1 })} m</output></label>{/if}
    {#if tool !== "level" && tool !== "shaft"}<label>{tool === "dig" || tool === "cut" ? "Deep" : "High"} <input type="range" min="0" max="1" step="0.01" value={at(HIGH, high)} oninput={(e) => (high = of(HIGH, Number(e.currentTarget.value)))} aria-valuetext="{high} metres" data-ground-high /><output>{sayNumber(high, 0, { upTo: 1 })} m</output></label>{/if}
    {#if under && tool !== "join"}<label title={tool === "widen" ? "How long a stretch of the cave" : "How far under the ground its floor is, where it does not meet a cave"}>{tool === "widen" ? "Long" : "Deep"} <input type="range" min="0" max="1" step="0.01" value={at(DEEP, deep)} oninput={(e) => (deep = of(DEEP, Number(e.currentTarget.value)))} aria-valuetext="{deep} metres" data-ground-deep /><output>{sayNumber(deep, 0, { upTo: 1 })} m</output></label>{/if}
  </div>
  <p class="says" aria-live="polite" data-ground-says>{need || says}</p>
  {#if points > 0 && !need}
    <div class="row">
      <input type="text" bind:value={name} placeholder="Name it (if you like)" aria-label="Its name" maxlength="80" data-ground-name />
      {#if things.length}<label title="Players have the ground as it was until they know of what this is for">Made for <select bind:value={made_for} data-ground-for><option value="">nothing here: players see it</option>{#each things as x (x.id)}<option value={x.id}>{x.name}{x.gm_only ? " (players do not know of it)" : ""}</option>{/each}</select></label>{/if}
      <button class="keep" onclick={onkeep} disabled={busy || !ready} data-ground-keep>Keep it</button>
      <button onclick={onclear} data-ground-clear>Start again</button>
    </div>
  {/if}
</div>

<style>
  .tools {
    display: grid;
    gap: 6px;
    flex: 1 1 100%;
    color: var(--sse-ink);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: center;
  }
  .tight,
  .under {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 4px;
  }
  .under {
    border-left: 1px solid var(--sse-ink);
    margin-left: 4px;
    padding-left: 8px;
  }
  label {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  input[type="range"] {
    width: 9em;
  }
  input[type="text"] {
    flex: 1 1 10em;
    min-width: 0;
  }
  output {
    min-width: 4.2em;
    font-variant-numeric: tabular-nums;
  }
  .says {
    margin: 0;
    min-height: 1.3em;
  }
  button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .quiet {
    margin-left: auto;
  }
</style>
