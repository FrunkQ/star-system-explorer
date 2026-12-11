<!-- The Sensors maker (camera bar CB3; Alex 11 Dec 2026: the built-in composite views, "but additional ones could be
     created"; the old editor "will need a rewrite minimum"). One draft blend on the one lens record: its name, its
     layers (each a whole band, a band of the master sheet, an emission line or a wavelength range, laid in a colour,
     first at the bottom), what its colours mean and why it is made. The spectrum strip above the layers is the sensor
     panel's own drawing, redrawn as the draft changes. What stops it being kept is said in words; how it will be
     drawn (one picture per band, a phone's two) is said beside it, never as a refusal. Presentation only. -->
<script lang="ts">
  import { untrack } from "svelte";
  import SpectrumStrip from "./SpectrumStrip.svelte";
  import { BANDS, LINES, SOURCE_KINDS, SOURCE_KIND_WORDS, VIEW_BANDS, VIEW_BAND_WORDS, addLayer, blendId, blendNotes, blendProblems, firstSource, moveLayer, removeLayer, setLayer, sourceKind, type LensSource, type SourceKind, type ViewLens } from "../../ui-contract/src/index.ts";

  let {
    start,
    fresh,
    taken = [],
    maxLayers,
    onsave,
    ondelete,
    oncopy,
  }: {
    /** The blend the maker opens on: a new draft (`fresh`) or one of the viewer's own. */
    start: ViewLens;
    /** A new blend, not kept yet: its id follows its name until it is saved. */
    fresh: boolean;
    /** Ids already used by the viewer's blends (a new one never takes them). */
    taken?: readonly string[];
    /** This device's layer limit (a phone: two), for the note. */
    maxLayers?: number;
    /** Keep it; `look` also puts it on the view in front. Why not, in words, or null when kept. */
    onsave: (l: ViewLens, look: boolean) => string | null;
    /** Delete this blend of the viewer's own. Left out for a new draft. */
    ondelete?: (id: string) => void;
    /** Start a copy of this blend under a new name. */
    oncopy?: (l: ViewLens) => void;
  } = $props();

  // The draft is the maker's own copy; a new start (another blend, another ask) mounts a new maker ({#key} where used).
  let draft = $state<ViewLens>(untrack(() => structuredClone($state.snapshot(start) as ViewLens)));
  let note = $state<string | null>(null);
  const kept = $derived(fresh ? { ...draft, id: blendId(draft.name, taken) } : draft);
  const problems = $derived(blendProblems(kept));
  const notes = $derived(blendNotes(kept, maxLayers));
  const NM = 1e9;
  const nm = (m: number) => Math.round(m * NM * 10) / 10;

  function change(next: ViewLens | { refused: string }) {
    if ("refused" in next) return void (note = next.refused);
    note = null;
    draft = next;
  }
  function kind(i: number, k: SourceKind) {
    change(setLayer(draft, i, { source: firstSource(k, draft.layers[i]!.source) }));
  }
  function source(i: number, s: LensSource) {
    change(setLayer(draft, i, { source: s }));
  }
  function range(i: number, end: "from_m" | "to_m", v: string) {
    const s = draft.layers[i]!.source as { from_m: number; to_m: number };
    const m = Number(v) / NM;
    if (!Number.isFinite(m)) return;
    source(i, { ...s, [end]: m });
  }
  function save(look: boolean) {
    if (problems.length) return;
    note = onsave($state.snapshot(kept) as ViewLens, look);
    if (!note) note = look ? "Kept, and on the view." : "Kept. It is in the sensor panel's blends.";
  }
</script>

<div class="maker" data-blend-maker data-blend-id={kept.id} data-blend-fresh={fresh ? "yes" : "no"}>
  <label class="name">
    <span class="k">Name</span>
    <input type="text" bind:value={draft.name} maxlength="60" data-blend-name />
  </label>

  <SpectrumStrip lens={kept} />

  <div class="k">Layers, first at the bottom</div>
  <ol class="layers" data-blend-layers>
    {#each draft.layers as layer, i (i)}
      {@const k = sourceKind(layer.source)}
      <li data-blend-layer={i}>
        <span class="order">
          <button type="button" aria-label="Move layer {i + 1} down" disabled={i === 0} onclick={() => change(moveLayer(draft, i, -1))}>↑</button>
          <button type="button" aria-label="Move layer {i + 1} up" disabled={i === draft.layers.length - 1} onclick={() => change(moveLayer(draft, i, 1))}>↓</button>
        </span>
        <select aria-label="Layer {i + 1}: kind of light" value={k} onchange={(e) => kind(i, (e.currentTarget as HTMLSelectElement).value as SourceKind)} data-blend-kind>
          {#each SOURCE_KINDS as sk (sk)}<option value={sk}>{SOURCE_KIND_WORDS[sk]}</option>{/each}
        </select>
        {#if "view" in layer.source}
          <select aria-label="Layer {i + 1}: band" value={layer.source.view} onchange={(e) => source(i, { view: (e.currentTarget as HTMLSelectElement).value as (typeof VIEW_BANDS)[number] })} data-blend-source>
            {#each VIEW_BANDS.filter((b) => b !== "mag") as b (b)}<option value={b}>{VIEW_BAND_WORDS[b]}</option>{/each}
          </select>
        {:else if "band" in layer.source}
          <select aria-label="Layer {i + 1}: sheet band" value={layer.source.band} onchange={(e) => source(i, { band: (e.currentTarget as HTMLSelectElement).value })} data-blend-source>
            {#each BANDS as b (b.id)}<option value={b.id}>{b.name}</option>{/each}
          </select>
        {:else if "line" in layer.source}
          <select aria-label="Layer {i + 1}: emission line" value={layer.source.line} onchange={(e) => source(i, { line: (e.currentTarget as HTMLSelectElement).value })} data-blend-source>
            {#each LINES as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
          </select>
        {:else if "from_m" in layer.source}
          <span class="range" data-blend-source>
            <input type="number" min="0.001" step="any" aria-label="Layer {i + 1}: from, nm" value={nm(layer.source.from_m)} onchange={(e) => range(i, "from_m", (e.currentTarget as HTMLInputElement).value)} />
            <span>to</span>
            <input type="number" min="0.001" step="any" aria-label="Layer {i + 1}: to, nm" value={nm(layer.source.to_m)} onchange={(e) => range(i, "to_m", (e.currentTarget as HTMLInputElement).value)} />
            <span>nm</span>
          </span>
        {:else}
          <span class="quiet">{k}</span>
        {/if}
        <span class="colour">
          <label title="Laid in visible light's own colours"><input type="checkbox" checked={layer.colour === "natural"} onchange={(e) => change(setLayer(draft, i, { colour: (e.currentTarget as HTMLInputElement).checked ? "natural" : "#ffffff" }))} data-blend-natural /> natural</label>
          {#if layer.colour !== "natural"}<input type="color" aria-label="Layer {i + 1}: colour" value={layer.colour} onchange={(e) => change(setLayer(draft, i, { colour: (e.currentTarget as HTMLInputElement).value.toLowerCase() }))} data-blend-colour />{/if}
        </span>
        <input type="text" class="label" aria-label="Layer {i + 1}: what it shows" value={layer.label} onchange={(e) => change(setLayer(draft, i, { label: (e.currentTarget as HTMLInputElement).value }))} data-blend-label />
        <button type="button" class="x" aria-label="Remove layer {i + 1}" onclick={() => change(removeLayer(draft, i))} data-blend-remove>×</button>
      </li>
    {/each}
  </ol>
  <div class="row">
    <button type="button" onclick={() => change(addLayer(draft))} data-blend-add>Add a layer</button>
  </div>

  <label class="text">
    <span class="k">What its colours mean</span>
    <textarea rows="2" bind:value={draft.legend} data-blend-legend></textarea>
  </label>
  <label class="text">
    <span class="k">Why it is made</span>
    <textarea rows="2" bind:value={draft.why} data-blend-why></textarea>
  </label>

  {#if problems.length}<ul class="said bad" role="status" data-blend-problems>{#each problems as p (p)}<li>{p}</li>{/each}</ul>{/if}
  {#if notes.length}<ul class="said" data-blend-notes>{#each notes as n (n)}<li>{n}</li>{/each}</ul>{/if}
  {#if note}<p class="said" role="status" data-blend-note>{note}</p>{/if}

  <div class="row act">
    <button type="button" class="main" disabled={problems.length > 0} onclick={() => save(true)} data-blend-look>Keep and look</button>
    <button type="button" disabled={problems.length > 0} onclick={() => save(false)} data-blend-save>Keep</button>
    {#if !fresh && oncopy}<button type="button" onclick={() => oncopy($state.snapshot(draft) as ViewLens)} data-blend-copy>Start a copy</button>{/if}
    {#if !fresh && ondelete}<button type="button" class="quiet-btn" onclick={() => ondelete(draft.id)} data-blend-delete>Delete</button>{/if}
  </div>
</div>

<style>
  .maker {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 720px;
    font-size: 12.5px;
    color: var(--sse-ink);
  }
  .k {
    font-size: 10px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .name,
  .text {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  input[type="text"],
  input[type="number"],
  select,
  textarea {
    font: inherit;
    font-size: 12.5px;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink-muted);
    padding: 2px 6px;
  }
  .name input {
    font-size: 14px;
    max-width: 360px;
  }
  textarea {
    resize: vertical;
  }
  .layers {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .layers li {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .order {
    display: inline-flex;
  }
  button {
    font: inherit;
    font-size: 12px;
    padding: 2px 8px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
  .order button {
    padding: 0 5px;
  }
  .range {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .range input {
    width: 86px;
  }
  .colour {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .colour label {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: var(--sse-ink-muted);
  }
  input[type="color"] {
    width: 26px;
    height: 20px;
    padding: 0;
    border: var(--sse-line) solid var(--sse-ink);
    background: none;
  }
  .label {
    flex: 1 1 140px;
    min-width: 120px;
  }
  .x {
    padding: 0 6px;
  }
  .row {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .act .main {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .quiet-btn {
    border-color: var(--sse-ink-muted);
    color: var(--sse-ink-muted);
  }
  .said {
    margin: 0;
    padding-left: 16px;
    color: var(--sse-ink-muted);
    max-width: 64ch;
    line-height: 1.4;
  }
  p.said {
    padding-left: 0;
  }
  .said.bad {
    color: var(--sse-warn, #b3261e);
  }
  .quiet {
    color: var(--sse-ink-muted);
  }
</style>
