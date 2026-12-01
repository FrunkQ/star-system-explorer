<!--
  The Air box (ED8 part 1, editing design section 11A), under the Air handle's amount strip: what the air is made of.
  One mix bar, the whole air by volume; gases under 1% sit below it as trace chips in ppm. Pressing a gas opens its own
  strip, its share on a log scale across eight decades: setting it trades it against the rest, which keep their
  proportions, so the mix always sums to one. The change is every moved share of `atmosphere.composition.<gas>` as one
  set of fields (`commitFields`), one Undo. The kernel's climate reads this mix (SOL5). Names come from the data sheet's
  substances; a gas it does not name is written as its formula.
  Copy air and Paste air (parity audit P4, row A8): the air as a clip (mix and pressure, with the source's temperatures),
  kept in the browser so it crosses worlds and universes, and pasted through the same one change. After a paste the
  world says, from the kernel's phase reading, whether the gases that make the source's clouds condense here, and by how
  many kelvin it is too warm or too cold (`airNeeds`, air.ts).
  Colour from its trace gases (TC1): the hazes and chromophores the kernel says this air makes in starlight, how thick,
  and why the others do not form. Each has a factor (`atmosphere.colourant.<id>`, times what the air makes; 1 is
  nature, and for one nature does not make it is times the reference world's amount), one change, carried by Copy air.
-->
<script lang="ts">
  import { airClip, COLOURANT_FIELD, colourantFactors, type ColourantMade, type ColourantNot, airKindEdits, emissionK, airKinds, airMix, airNeeds, formulaOf, gasesToAdd, gasNames, MIX_FIELD, needWords, pasteEdits, keepAirClip, keptAirClip, retrade, say, sayNumber, substanceNames, TRACE, type AirClip, type Depth, type Handle, type Json, type MixGas, type SolSheet, type ViewContext } from "../../../ui-contract/src/index.ts";
  import Strip from "./Strip.svelte";

  let {
    ctx,
    handle,
    facts,
    cls,
    depth,
    editable,
    sol = null,
    commitMix,
    label = "",
    tK = null,
    system = null,
    address = null,
    deck = false,
  }: {
    ctx: ViewContext;
    /** The Air handle (its strip is the amount; this box is the mix). */
    handle: Handle;
    /** The body's own facts. */
    facts: Record<string, Json>;
    cls: string;
    depth: Depth;
    editable: boolean;
    /** The catalogued Solar System, for Kinds for air. */
    sol?: SolSheet | null;
    /** One change of several shares; resolves to null when applied, or the reason it was not. */
    commitMix: (edits: { field: string; value: number; before: Json }[], display: string, before_display: string) => Promise<string | null>;
    /** The world's name, for the clip. */
    label?: string;
    /** Its temperature at the ground (or 1 bar level) now, K, from the kernel's surface read. */
    tK?: number | null;
    /** The system and the world, for the kernel climate's emission temperature. */
    system?: string | null;
    address?: string | null;
    /** It has no ground (its outermost layer is a cloud deck): it keeps no surface pressure. */
    deck?: boolean;
  } = $props();

  const mix = $derived(airMix(facts).filter((g) => g.share > 0));
  const bands = $derived(mix.filter((g) => g.share >= TRACE));
  const traces = $derived(mix.filter((g) => g.share < TRACE));

  // Names from the data sheet on the stack, or the sheet the shell ships when none is stacked.
  const stackedRef = $derived(substanceNames(ctx.session.stack().base).size ? ctx.session.stack().base : null);
  let shippedRef = $state.raw<unknown[] | null>(null);
  $effect(() => {
    if (stackedRef || shippedRef) return;
    void fetch("packs/base-reference.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => p && (shippedRef = [p]))
      .catch(() => {});
  });
  const refPacks = $derived(stackedRef ?? shippedRef ?? []);
  const names = $derived(substanceNames(refPacks));
  const nameOf = (gas: string) => names.get(gas) ?? formulaOf(gas);
  const share = (x: number) => say(x, "share", { class: cls }, { depth }).text;

  let open = $state<string | null>(null);
  const gasHandle = (gas: string): Handle => ({
    ...handle,
    id: `air.${gas}`,
    names: { curious: `${nameOf(gas)} in the air`, science: `${formulaOf(gas)}, share of the air` },
    part: { field: MIX_FIELD + gas, kind: "share", scale: "log", range: [1e-8, 1] },
    refs: [],
    box: undefined,
  });
  const wordsOf = (m: readonly MixGas[]) =>
    m
      .filter((g) => g.share >= TRACE)
      .slice(0, 3)
      .map((g) => `${formulaOf(g.gas)} ${share(g.share)}`)
      .join(", ");
  // Kinds for air (design 11A): a catalogued world's own pressure and mix, set as one change; from there you move it.
  const kinds = $derived(airKinds(sol));
  let said = $state<string | null>(null);
  async function useKind(id: string) {
    const k = kinds.find((x) => x.id === id);
    if (!k) return;
    const edits = airKindEdits(facts, k);
    if (!edits.length) return void (said = `It already has ${k.label.toLowerCase().replace(/^like /, "")}'s air.`);
    const p = say(k.pressure_pa, "pressure", { class: cls }, { depth }).text;
    said = await commitMix(edits, `${k.label}: ${p}, ${wordsOf(k.mix)}`, wordsOf(airMix(facts)));
  }
  // Add a gas: the data sheet's substances not in the air yet; it joins at 1,000 ppm and its strip opens.
  const toAdd = $derived(gasesToAdd(gasNames(refPacks, kinds.flatMap((k) => k.mix.map((g) => g.gas))), mix));
  async function addGas(gas: string) {
    if (!gas) return;
    said = await setShare(gas, 1e-3);
    if (!said) open = gas;
  }
  // Copy air, Paste air. The clip is kept in the browser (and offered to the system clipboard as text), so it crosses
  // worlds, systems and universes; nothing is written to the universe by copying.
  let clip = $state.raw<AirClip | null>(keptAirClip());
  // The world's emission temperature from the kernel's climate (sets how cold the top of its weather gets), read again
  // when the world's temperature moves (after a change).
  let teffK = $state<number | null>(null);
  // What colours it beyond its gases and clouds (a banded giant's climate answer carries them), read again on a change.
  let tints = $state.raw<ColourantMade[]>([]);
  let tintsNot = $state.raw<ColourantNot[]>([]);
  $effect(() => {
    void tK;
    void colourantFactors(facts);
    void mix;
    if (!system || !address) return;
    let live = true;
    void ctx.session.weather({ want: "climate", system, body: address }).then((r) => {
      if (!live) return;
      const d = r.ok ? (r.data as { core?: unknown; colourants?: ColourantMade[]; colour_why_not?: ColourantNot[] } | null) : null;
      teffK = d ? emissionK(d.core ?? null) : null;
      tints = d?.colourants ?? [];
      tintsNot = d?.colour_why_not ?? [];
    });
    return () => (live = false);
  });
  // The factors offered: none, less, nature, more. One press is one change, one Undo.
  const FACTORS: readonly [number, string][] = [[0, "none"], [0.25, "÷4"], [0.5, "÷2"], [1, "as made"], [2, "×2"], [4, "×4"], [10, "×10"]];
  const depthWords = (t: ColourantMade) => `optical depth ${sayNumber(t.optical_depth, 2)} at ${Math.round(t.at_nm)} nm`;
  async function setTint(id: string, name: string, v: number, add = false) {
    const field = COLOURANT_FIELD + id;
    const before = facts[field] ?? null;
    if (before === v || (before === null && v === 1 && !add)) return;
    const was = typeof before === "number" ? `${name} ×${sayNumber(before, 2)}` : `${name} as made`;
    said = await commitMix([{ field, value: v, before }], add ? `${name} added by hand` : v === 1 ? `${name} as made` : `${name} ×${sayNumber(v, 2)}`, was);
  }
  const same = (a: readonly MixGas[], b: readonly MixGas[]) => a.length === b.length && a.every((g) => Math.abs((b.find((x) => x.gas === g.gas)?.share ?? -1) - g.share) < 1e-9);
  const isMine = $derived(!!clip && same(clip.mix, mix));
  function copyAir() {
    const c = airClip(facts, label || "this world", tK, teffK);
    if (!c) return;
    clip = c;
    keepAirClip(c);
    said = `Copied ${c.from}'s air: ${wordsOf(c.mix)}${c.pressure_pa ? `, ${say(c.pressure_pa, "pressure", { class: cls }, { depth }).text}` : ""}. Open another world's Air to paste it.`;
  }
  // The clip last pasted here, while the mix is still its (an Undo puts the old mix back and the words go).
  let pasted = $state.raw<AirClip | null>(null);
  let needs = $state.raw<string[]>([]);
  async function pasteAir() {
    const c = clip;
    if (!c) return;
    const { edits, pressure } = pasteEdits(facts, c, deck);
    if (!edits.length) return void (said = `It already has ${c.from}'s air.`);
    const p = c.pressure_pa ? `, ${say(c.pressure_pa, "pressure", { class: cls }, { depth }).text}` : "";
    const r = await commitMix(edits, `Pasted from ${c.from}${p}: ${wordsOf(c.mix)}`, wordsOf(airMix(facts)));
    if (r) return void (said = r);
    pasted = c;
    said =
      pressure === "one-bar"
        ? `${c.from} has no ground, so its air comes at its 1 bar level.`
        : pressure === "own"
          ? `${c.from} has no ground, so this world keeps its own pressure.`
          : pressure === "none"
            ? `This world has no ground: the mix is its air at every height.`
            : null;
  }
  const kelvin = (k: number) => `${sayNumber(k, 2)} K`;
  $effect(() => {
    const c = pasted;
    const t = tK;
    const p = facts["atmosphere.surface_pressure"];
    if (!c || !same(c.mix, mix) || !t) return void (needs = []);
    let live = true;
    const phase = async (gas: string, p_pa: number, t_k: number) => {
      const r = await ctx.session.phaseAt({ substance: gas, p_pa, t_k });
      return r.ok ? r.phase : null;
    };
    void airNeeds(c, { p_pa: deck ? null : typeof p === "number" && p > 0 ? p : null, t_k: t, teff_k: teffK }, phase).then((n) => {
      if (live) needs = needWords(n, c.from, nameOf, kelvin);
    });
    return () => (live = false);
  });
  async function setShare(gas: string, x: number): Promise<string | null> {
    const all = airMix(facts);
    const next = retrade(all, gas, x);
    const was = new Map(all.map((g) => [g.gas, g.share]));
    const edits = next.filter((g) => was.get(g.gas) !== g.share).map((g) => ({ field: MIX_FIELD + g.gas, value: g.share, before: was.get(g.gas) ?? 0 }));
    if (!edits.length) return null;
    return commitMix(edits, `${nameOf(gas)} ${share(x)} (${wordsOf(next)})`, wordsOf(all));
  }
</script>

<div class="air" data-air-box>
  {#if mix.length}
    <p class="head">What it is made of, by volume</p>
    <div class="bar" role="group" aria-label="The air's mix" data-mix-bar>
      {#each bands as g (g.gas)}
        <button type="button" class="band" class:open={open === g.gas} style:flex-grow={g.share} title={`${nameOf(g.gas)}: ${share(g.share)}`} aria-pressed={open === g.gas} data-gas={g.gas} onclick={() => (open = open === g.gas ? null : g.gas)}>
          {#if g.share >= 0.08}<span>{formulaOf(g.gas)} {share(g.share)}</span>{/if}
        </button>
      {/each}
    </div>
    {#if traces.length}
      <div class="traces" role="group" aria-label="Traces">
        {#each traces as g (g.gas)}
          <button type="button" class="chip" class:open={open === g.gas} aria-pressed={open === g.gas} data-gas={g.gas} title={nameOf(g.gas)} onclick={() => (open = open === g.gas ? null : g.gas)}>{formulaOf(g.gas)} {share(g.share)}</button>
        {/each}
      </div>
    {/if}
    <!-- The climate reads the mix (SOL5: the surface survey's gases), and so does True's air. -->
    <p class="head note" data-air-note>The climate and the picture in True read this mix.</p>
    {#if open}
      {@const g = mix.find((x) => x.gas === open)}
      <Strip handle={gasHandle(open)} value={g?.share ?? null} dots={[]} {cls} {depth} {editable} oncommit={(si) => setShare(open!, si)} onclose={() => (open = null)} />
    {/if}
  {:else}
    <p class="head">No mix is set for this air: the climate assumes one.</p>
  {/if}
  {#if mix.length || (editable && clip)}
    <div class="more" role="group" aria-label="Copy and paste air">
      {#if mix.length}<button type="button" class="chip" data-air-copy title="Keep this air's mix and pressure, to paste onto another world" onclick={copyAir}>Copy air</button>{/if}
      {#if editable && clip && !isMine}<button type="button" class="chip" data-air-paste title={`Give this world ${clip.from}'s mix${clip.pressure_pa ? " and pressure" : ""}: ${wordsOf(clip.mix)}`} onclick={pasteAir}>Paste air from {clip.from}</button>{/if}
    </div>
  {/if}
  {#if needs.length}
    <ul class="needs" data-air-needs aria-label={`What it needs to look like ${pasted?.from ?? "the source"}`}>
      {#each needs as n, i (i)}<li>{n}</li>{/each}
    </ul>
  {/if}
  {#if tints.length || tintsNot.length}
    <p class="head note">Colour from its trace gases</p>
    <ul class="tints" data-air-colourants>
      {#each tints as t (t.id)}
        <li data-colourant={t.id}>
          <span class="tint-name">{t.name}</span> <span class="tint-depth">{depthWords(t)}</span>
          <span class="tint-why">{t.why}</span>
          {#if editable}
            <span class="factors" role="group" aria-label={`How much ${t.name}`}>
              {#each FACTORS as [v, w] (v)}<button type="button" class="chip" class:open={(t.set_by_hand ?? 1) === v} aria-pressed={(t.set_by_hand ?? 1) === v} data-factor={v} onclick={() => setTint(t.id, t.name, v)}>{w}</button>{/each}
            </span>
          {/if}
        </li>
      {/each}
      {#each tintsNot as n (n.id)}
        <li class="not" data-colourant-not={n.id}>
          <span class="tint-name">{n.id === "metal_poor" ? "Little heavy material" : `No ${n.name}`}</span>: {n.why}
          {#if editable && n.id !== "metal_poor"}<button type="button" class="chip" data-colourant-add={n.id} title={`Give it ${n.name} anyway, as much as the reference world has`} onclick={() => setTint(n.id, n.name, 1, true)}>add by hand</button>{/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if said}<p class="head note" role="status" data-air-said>{said}</p>{/if}
  {#if editable && (kinds.length || toAdd.length)}
    <div class="more" role="group" aria-label="Start from, or add">
      {#if kinds.length}<span class="lead">Start from</span>{/if}
      {#each kinds as k (k.id)}<button type="button" class="chip" data-air-kind={k.id} title={`${k.label}, as measured (${k.src})`} onclick={() => useKind(k.id)}>{k.label}</button>{/each}
      {#if toAdd.length}
        <select aria-label="Add a gas" data-add-gas onchange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; (e.currentTarget as HTMLSelectElement).value = ""; void addGas(v); }}>
          <option value="">Add a gas…</option>
          {#each toAdd as g (g.gas)}<option value={g.gas}>{g.name} ({formulaOf(g.gas)})</option>{/each}
        </select>
      {/if}
    </div>
  {/if}
</div>

<style>
  .air {
    padding: 6px 18px 10px;
    border-bottom: var(--sse-line) solid var(--sse-rule);
    background: var(--sse-ground);
  }
  .head {
    margin: 0 0 6px;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .more {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
    font-size: 12px;
  }
  .needs {
    margin: 6px 0 0;
    padding-left: 18px;
    font-size: 12px;
    color: var(--sse-ink);
  }
  .lead {
    color: var(--sse-ink-muted);
  }
  .tints {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    font-size: 12px;
  }
  .tints li {
    margin: 0 0 6px;
  }
  .tint-name {
    color: var(--sse-ink);
  }
  .tint-depth,
  .tint-why,
  .not {
    color: var(--sse-ink-muted);
  }
  .tint-why {
    display: block;
  }
  .factors {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 3px;
  }
  select {
    min-height: 26px;
    border: var(--sse-line) solid var(--sse-ink-muted);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font: inherit;
    font-size: 12px;
  }
  .note {
    margin: 6px 0 0;
  }
  .bar {
    display: flex;
    min-width: 0;
    height: 30px;
    border: var(--sse-line) solid var(--sse-ink-muted);
  }
  .band {
    flex-basis: 0;
    min-width: 3px;
    padding: 0 4px;
    border: 0;
    border-right: var(--sse-line) solid var(--sse-ground);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font: inherit;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    cursor: pointer;
  }
  .band:nth-child(2n) {
    background: var(--sse-rule);
  }
  .band.open,
  .chip.open {
    outline: 2px solid var(--sse-accent);
    outline-offset: -2px;
  }
  .traces {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
  }
  .chip {
    min-height: 26px;
    padding: 2px 8px;
    border: var(--sse-line) solid var(--sse-ink-muted);
    border-radius: 13px;
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font: inherit;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    cursor: pointer;
  }
  .air :global([data-strip]) {
    margin: 6px -18px 0;
  }
</style>
