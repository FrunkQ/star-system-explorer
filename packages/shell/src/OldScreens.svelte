<!--
  How the campaign's old screens look (ui-contract tube.ts): one choice for every old-tube screen in it. Tube or vector,
  a pair of colours or one of any colour, and how much of a CRT it is, with a small screen that shows the choice.
-->
<script lang="ts">
  import { levelSays, tubePairOf, tubeInks, TUBE_KINDS, TUBE_KIND_SAYS, TUBE_KIND_WORDS, TUBE_PAIRS, type OldScreens } from "../../ui-contract/src/index.ts";
  import { FilterChain, Segmented } from "../../chart-grammar/src/index.ts";
  import { filterLayers, oldScreenFilters } from "../../skins/player/src/index.ts";

  let { value, onchange }: { value: OldScreens; onchange: (change: Partial<OldScreens>) => void } = $props();
  const t = $derived(tubeInks(value));
  const pair = $derived(tubePairOf(value));
  const vector = $derived(value.kind !== "tube");
  const layers = $derived(filterLayers(oldScreenFilters(value.kind, value.level), { reducedMotion: true }));
  const MORE = ["#6FA8FF", "#EECF46", "#DB6FE4"];
</script>

<section class="old" aria-label="Old screens" data-old-screens>
  <h3>Old screens</h3>
  <p class="hint">How every old-style screen in this campaign looks: players' Phosphor and Hauler screens, and the ship's own display.</p>
  <div class="cols">
    <div class="picks">
      <Segmented label="Drawn as" value={value.kind} options={TUBE_KINDS.map((k) => ({ value: k, label: TUBE_KIND_WORDS[k], hint: TUBE_KIND_SAYS[k] }))} onchange={(kind) => onchange({ kind })} />
      <div class="pairs" role="radiogroup" aria-label="Colours">
        {#each TUBE_PAIRS as p (p.id)}
          {@const on = pair?.id === p.id}
          <button type="button" role="radio" aria-checked={on} style:--a={p.ink} style:--b={p.second} title={p.name} aria-label={p.name} data-tube-pair={p.id} onclick={() => onchange({ ink: p.ink, second: p.second })}><i></i><b></b></button>
        {/each}
      </div>
      <p class="row">
        <label>Colour <input type="color" value={value.ink.toLowerCase()} oninput={(e) => onchange({ ink: e.currentTarget.value })} data-tube-ink /></label>
        <label><input type="checkbox" checked={value.second !== null} onchange={(e) => onchange({ second: e.currentTarget.checked ? (TUBE_PAIRS.find((p) => p.ink === value.ink) ?? TUBE_PAIRS[0]!).second : null })} data-tube-two /> Second colour, for targets and warnings</label>
        {#if value.second !== null}<input type="color" value={value.second.toLowerCase()} aria-label="Second colour" oninput={(e) => onchange({ second: e.currentTarget.value })} data-tube-second />{/if}
      </p>
      <label class="row">CRT level <input type="range" min="0" max="1" step="0.05" value={value.level} oninput={(e) => onchange({ level: Number(e.currentTarget.value) })} aria-valuetext={levelSays(value.level)} data-tube-level /> <span>{levelSays(value.level)}</span></label>
    </div>
    <div class="screen" style:--sse-ink={t.ink} style:background={t.ground} style:color={t.ink} aria-hidden="true">
      <svg viewBox="0 0 200 120" style={layers.map((l) => l.root).join(" ")} fill="none" stroke="currentColor" stroke-width={vector ? 1 : 1.3}>
        {#each [22, 40, 58] as r, i (r)}<ellipse cx="86" cy="62" rx={r * 1.35} ry={r * 0.72} opacity="0.7" stroke={value.kind === "colour-vector" ? MORE[i] : undefined} />{/each}
        <circle cx="86" cy="62" r="4" fill="currentColor" />
        <circle cx="57" cy="57" r="2.6" fill="currentColor" /><circle cx="131" cy="79" r="3.2" fill="currentColor" />
        <g stroke={t.target}><path d="M134 34v-6h6M150 28h6v6M156 44v6h-6M140 50h-6v-6" /><circle cx="145" cy="39" r="2.6" fill={t.target} /></g>
        {#if vector}{#each [[134, 34], [140, 28], [150, 28], [156, 34], [156, 44], [150, 50], [140, 50], [134, 44]] as [x, y] (`${x},${y}`)}<circle cx={x} cy={y} r="1.1" fill={t.target} stroke="none" />{/each}{/if}
        <g stroke="none" font-size="8" font-family="var(--sse-font-mono)"><text x="8" y="13" fill="currentColor">RANGE 41 200 KM</text><text x="132" y="62" fill={t.target}>TARGET</text><text x="8" y="112" fill={t.alert}>▲ FUEL LOW</text></g>
      </svg>
      <FilterChain {layers} within />
    </div>
  </div>
</section>

<style>
  .cols {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: flex-start;
  }
  .picks {
    flex: 1 1 260px;
    display: grid;
    gap: 10px;
    justify-items: start;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    align-items: center;
    margin: 0;
  }
  input[type="color"] {
    width: 40px;
    height: 28px;
    padding: 1px;
    vertical-align: middle;
  }
  .pairs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .pairs button {
    display: inline-flex;
    width: 44px;
    height: 32px;
    padding: 5px;
    gap: 3px;
    background: #050505;
    border: 2px solid transparent;
    border-radius: var(--sse-radius);
    outline: 1px solid var(--sse-rule);
    cursor: pointer;
  }
  .pairs button[aria-checked="true"] {
    outline: 2px solid var(--sse-accent);
  }
  .pairs i {
    flex: 2;
    background: var(--a);
  }
  .pairs b {
    flex: 1;
    background: var(--b);
  }
  .screen {
    position: relative;
    flex: 0 1 260px;
    min-width: 200px;
    overflow: hidden;
    border-radius: 10px;
  }
  .screen svg {
    display: block;
    width: 100%;
  }
</style>
