<!--
  How fast something aboard turns: the whole ship, or some of its parts. It is set by the weight wanted at the floor or
  by its turns a minute, whichever was typed last, and the other is the kernel's answer. It suggests, never refuses.
-->
<script lang="ts">
  import { GRAVITIES, sayNumber, turns, type ShipSpin, type ShipSpinSums } from "../../../ui-contract/src/index.ts";

  let { id, spin, said, onfocus, onset }: {
    id: string;
    spin: ShipSpin | null;
    /** The kernel's figures for it. */
    said: ShipSpinSums | null;
    onfocus: () => void;
    /** `fresh` starts a new step for Undo. */
    onset: (s: ShipSpin, fresh: boolean) => void;
  } = $props();

  const num = (e: Event) => Math.max(0, Number((e.currentTarget as HTMLInputElement).value) || 0);
  const figure = (v: number | null | undefined) => (v === null || v === undefined ? "" : Number(v.toPrecision(3)));
  const felt = $derived(said?.decks.length ? Math.max(...said.decks.map((d) => d.felt_g)) : null);
  const rate = $derived(spin?.felt_g !== undefined ? (said?.rpm ?? null) : (spin?.rpm ?? 0));
  function set(by: { rpm: number } | { felt_g: number }, fresh: boolean) {
    const { rpm: _r, felt_g: _g, ...rest } = spin ?? {};
    onset({ ...rest, ...by }, fresh);
  }
  // Rooms at the same distance feel the same, so they are said once.
  const floors = $derived.by(() => {
    const by = new Map<string, { names: Set<string>; n: number; felt_g: number; radius_m: number }>();
    for (const d of [...(said?.decks ?? [])].sort((a, b) => b.radius_m - a.radius_m)) {
      const k = sayNumber(d.radius_m, 3);
      const f = by.get(k) ?? { names: new Set<string>(), n: 0, felt_g: d.felt_g, radius_m: d.radius_m };
      f.names.add(d.name), f.n++;
      by.set(k, f);
    }
    return [...by.values()];
  });
</script>

<div class="row"><label for="sp-g-{id}">Weight at the floor</label><input id="sp-g-{id}" type="number" class="inp num" min="0" step="any" value={spin?.felt_g ?? figure(felt)} {onfocus} oninput={(e) => set({ felt_g: num(e) }, false)} data-felt-g /><span class="unit">g</span></div>
<div class="chips" role="group" aria-label="Weight at the floor">
  {#each GRAVITIES as w (w.name)}<button type="button" class="chip" aria-pressed={spin?.felt_g === w.g} onclick={() => set({ felt_g: w.g }, true)} data-weight={w.name}>{w.name}</button>{/each}
</div>
<div class="row"><label for="sp-rpm-{id}">Turns a minute</label><input id="sp-rpm-{id}" type="number" class="inp num" min="0" step="any" value={spin?.felt_g === undefined ? (spin?.rpm ?? 0) : figure(rate)} {onfocus} oninput={(e) => set({ rpm: num(e) }, false)} data-rpm /></div>
{#if turns(spin) && said}
  {#each floors.slice(0, 4) as f (f.radius_m)}<p class="note" data-felt={f.felt_g}>{[...f.names].join(", ").replace(/^./, (c) => c.toUpperCase())}{f.n > 1 ? ` ×${f.n}` : ""}: {sayNumber(f.felt_g, 2)} g, {sayNumber(f.radius_m, 3)} m from the centre</p>{/each}
  {#if said.why}<p class="note">Felt weight: {said.why}.</p>{/if}
  {#if said.comfortable === false}<p class="note warn" data-too-fast>Faster than most people get used to ({sayNumber(said.comfort_rpm ?? 0, 2)} turns a minute). A floor further out needs fewer.</p>{/if}
{/if}

<style>
  button, input { font: inherit; color: inherit; }
  button { cursor: pointer; }
  .note { margin: 0; color: var(--b-muted); font-size: 12px; line-height: 1.4; }
  .warn { color: var(--b-warn); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { background: transparent; border: 1px solid var(--b-line); border-radius: 999px; padding: 3px 9px; font-size: 12px; color: var(--b-muted); }
  .chip[aria-pressed="true"] { color: var(--b-accent); border-color: var(--b-accent); }
  .inp { background: var(--b-raised); border: 1px solid var(--b-line); border-radius: 6px; padding: 4px 7px; min-width: 0; }
  .num { width: 6.5em; font-family: var(--b-mono); }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .row label { flex: 1; min-width: 0; }
  .unit { color: var(--b-muted); font-size: 12px; }
</style>
