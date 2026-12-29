<!--
  The Shipyard's States tab (YD19, Shipyard design section 21, to the Shipyard mock-up's states strip): a ship's named
  states, each only what differs from the build: which parts are let go or let out on cables, how moving parts stand,
  how fast it turns, and the states it can change to with the time each change takes. Nothing here works out a figure:
  masses, push and felt gravity are the kernel's `ship_sums` of each state. It suggests and warns, never refuses.
-->
<script lang="ts">
  import { letsGo, sayNumber, spanWords, stateIdOf, stateName, turns, spinSection, type Part, type ShipSection, type ShipSpin, type ShipState, type ShipStateSums } from "../../../ui-contract/src/index.ts";
  import SpinRow from "./SpinRow.svelte";

  type Row = { key: string; part: Part | null; name: string; on?: string };
  let {
    states,
    hits = [],
    rows,
    sums,
    shown,
    selected,
    picked,
    axisOf,
    onshow,
    onchange,
    onselect,
  }: {
    states: readonly ShipState[];
    /** What would hit what in the state shown, in words. */
    hits?: readonly { words: string }[];
    /** The build's parts, in the build tree's order, named apart. */
    rows: readonly Row[];
    /** The kernel's figures for each state. */
    sums: readonly ShipStateSums[];
    /** The state the picture stands in. */
    shown: string | null;
    /** The part picked in the picture, and the copies that move with it. */
    selected: string | null;
    picked: readonly string[];
    /** The way these parts turn about when told no other. */
    axisOf: (keys: readonly string[]) => [number, number, number];
    onshow: (id: string | null) => void;
    /** The states as edited. `fresh` starts a new step for Undo (left out while a value is being dragged or typed). */
    onchange: (s: ShipState[], fresh: boolean) => void;
    onselect: (key: string) => void;
  } = $props();

  const now = $derived(states.find((s) => s.id === shown) ?? states[0] ?? null);
  const said = $derived(now ? (sums.find((s) => s.id === now.id) ?? null) : null);
  const nameOf = (key: string) => rows.find((r) => r.key === key)?.name ?? key;
  const moving = $derived(rows.filter((r) => r.part?.motion));
  const pick = $derived(rows.find((r) => r.key === selected) ?? null);

  function put(id: string, f: (s: ShipState) => ShipState, fresh = true) {
    onchange(states.map((s) => (s.id === id ? f(s) : s)), fresh);
  }
  /** A state with a mount or pose set, or taken back to as built. */
  function set<K extends "mounts" | "poses">(id: string, field: K, keys: readonly string[], v: NonNullable<ShipState[K]>[string] | null, fresh = true) {
    put(
      id,
      (s) => {
        const all = { ...(s[field] ?? {}) } as Record<string, unknown>;
        for (const k of keys) if (v === null) delete all[k];
          else all[k] = v;
        const { [field]: _, ...rest } = s;
        return (Object.keys(all).length ? { ...rest, [field]: all } : rest) as ShipState;
      },
      fresh,
    );
  }
  function add() {
    // The first state added brings the ship as built with it, so there is something to change back to.
    const first: ShipState[] = states.length ? [...states] : [{ id: "as-built", name: "As built" }];
    const from = (states.length ? now : null) ?? first[0]!;
    const n = first.length + 1;
    const name = `State ${n}`;
    const id = stateIdOf(name, first.map((s) => s.id));
    const S = 60;
    const copy: ShipState = { ...(JSON.parse(JSON.stringify(from)) as ShipState), id, name, to: [{ state: from.id, s: S }] };
    onchange([...first.map((s) => (s.id === from.id ? { ...s, to: [...(s.to ?? []), { state: id, s: S }] } : s)), copy], true);
    onshow(id);
  }
  function remove(id: string) {
    const left = states.filter((s) => s.id !== id).map((s) => ({ ...s, to: (s.to ?? []).filter((t) => t.state !== id) }));
    onchange(left, true);
    onshow(left[0]?.id ?? null);
  }
  function change(id: string, to: string, s: number | null, fresh = true) {
    put(
      id,
      (x) => {
        const rest = (x.to ?? []).filter((t) => t.state !== to);
        const next = s === null ? rest : (x.to ?? []).some((t) => t.state === to) ? x.to!.map((t) => (t.state === to ? { ...t, s } : t)) : [...rest, { state: to, s }];
        const { to: _, ...own } = x;
        return next.length ? { ...own, to: next } : own;
      },
      fresh,
    );
  }
  function spin(id: string, spin: ShipSpin, fresh: boolean) {
    put(id, ({ spin: _, ...own }) => (turns(spin) || spin.felt_g !== undefined ? { ...own, spin } : own), fresh);
  }
  /** The sections as changed; an empty list is left out of the state. */
  function sections(id: string, f: (all: ShipSection[]) => ShipSection[], fresh = true) {
    put(
      id,
      ({ sections: was, ...own }) => {
        const all = f([...(was ?? [])]).filter((x) => x.parts.length);
        return all.length ? { ...own, sections: all } : own;
      },
      fresh,
    );
  }
  const at = (i: number, f: (x: ShipSection) => ShipSection) => (all: ShipSection[]) => all.map((x, n) => (n === i ? f(x) : x));
  /** The other way round: the same line, pointed the other way. */
  const other = (x: ShipSection): ShipSection => ({ ...x, spin: { ...x.spin, axis: (x.spin.axis ?? axisOf(x.parts)).map((v) => -v + 0) as [number, number, number] } });
  /** Its parts by name, copies counted. */
  const partsWords = (keys: readonly string[]) => {
    const by = new Map<string, number>();
    for (const k of keys) {
      const n = rows.find((r) => r.key === k)?.part?.name ?? nameOf(k);
      by.set(n, (by.get(n) ?? 0) + 1);
    }
    return [...by].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(", ");
  };
  const saidOf = (x: ShipSection) => said?.sections?.find((y) => y.parts.join() === x.parts.join()) ?? null;
  const pickedIn = $derived(pick ? (now?.sections?.findIndex((x) => x.parts.includes(pick.key)) ?? -1) : -1);
  const num = (e: Event) => Math.max(0, Number((e.currentTarget as HTMLInputElement).value) || 0);
  const mountWords = (m: NonNullable<ShipState["mounts"]>[string]) => (m === "released" ? "let go" : typeof m === "object" ? `let out ${sayNumber(m.let_out_m, 3)} m` : "joined");
  const poseWords = (p: string) => p.replace(/[-_]+/g, " ");
  // Parts of the same name fold together: one line for eight radiators, with the copies counted.
  const movers = $derived.by(() => {
    const by = new Map<string, { name: string; keys: string[]; part: Part }>();
    for (const r of moving) {
      const g = by.get(r.part!.id);
      if (g) g.keys.push(r.key);
      else by.set(r.part!.id, { name: r.part!.name, keys: [r.key], part: r.part! });
    }
    return [...by.values()];
  });
  const poseOf = (keys: readonly string[]) => {
    const all = new Set(keys.map((k) => now?.poses?.[k] ?? ""));
    return all.size === 1 ? [...all][0]! : "mixed";
  };
</script>

<div class="sect" data-states={states.length}>
  {#if states.length}
    <div class="chips" role="group" aria-label="The ship's states">
      {#each states as s (s.id)}<button type="button" class="chip" aria-pressed={now?.id === s.id} onclick={() => onshow(s.id)} data-state-pick={s.id}>{stateName(s)}</button>{/each}
    </div>
  {:else}
    <p class="note">A state is a shape the ship can take: radiators stowed for a burn, a lander dropped, two halves let out on a cable and turning for weight.</p>
  {/if}
  <button type="button" class="btn small" onclick={add} data-state-add>{states.length ? `Add a state like ${stateName(now!)}` : "Add a state"}</button>
</div>

{#if now}
  {@const s = now}
  <div class="sect">
    <label class="lbl" for="st-name">Name</label>
    <input id="st-name" class="inp" value={s.name ?? ""} placeholder={stateName({ id: s.id })} maxlength="60" onfocus={() => onchange([...states], true)} oninput={(e) => put(s.id, (x) => ({ ...x, name: e.currentTarget.value }), false)} data-state-name />
    {#if said}<p class="note" data-state-figures>{sayNumber(said.wet_t, 3)} t full, {sayNumber(said.dry_t, 3)} t empty{said.accel_g > 0 ? ` · pushes at ${sayNumber(said.accel_g, 2)} g` : ""}</p>{/if}
  </div>

  {#if hits.length}<div class="sect" data-state-hits>{#each [...new Set(hits.map((h) => h.words))] as said (said)}<p class="note warn" data-hit>{said}</p>{/each}</div>{/if}

  <div class="sect" data-state-mounts>
    <span class="lbl">Let go or let out</span>
    {#each Object.entries(s.mounts ?? {}).filter(([, m]) => m !== "joined") as [k, m] (k)}
      <div class="line"><button type="button" class="link" onclick={() => onselect(k)}>{nameOf(k)}</button><span>{mountWords(m)}</span><button type="button" class="x" aria-label="Join {nameOf(k)} again" onclick={() => set(s.id, "mounts", [k], null)}>×</button></div>
    {/each}
    {#if pick?.on}
      {@const m = s.mounts?.[pick.key]}
      {@const out = typeof m === "object" ? m.let_out_m : 0}
      <div class="seg" role="group" aria-label="{pick.name} in this state">
        <button type="button" aria-pressed={m === undefined || m === "joined"} onclick={() => set(s.id, "mounts", picked, null)} data-mount="joined">Joined</button>
        <button type="button" aria-pressed={m === "released"} onclick={() => set(s.id, "mounts", picked, "released")} data-mount="released">Let go</button>
        <button type="button" aria-pressed={typeof m === "object"} onclick={() => set(s.id, "mounts", picked, { let_out_m: out || 50 })} data-mount="out">Let out</button>
      </div>
      <p class="note">{pick.name}, with everything clipped to it.</p>
      {#if typeof m === "object"}
        <div class="row"><label for="st-out">Cable</label><input id="st-out" type="number" class="inp num" min="0" step="any" value={out} onfocus={() => onchange([...states], true)} oninput={(e) => set(s.id, "mounts", picked, { let_out_m: num(e) }, false)} data-let-out /><span class="unit">m</span></div>
      {/if}
    {:else}
      <p class="note">{pick ? `${pick.name} is what the rest is clipped to, so it stays.` : "Press a part of the ship to let it go or let it out on a cable."}</p>
    {/if}
  </div>

  {#if movers.length}
    <div class="sect" data-state-poses>
      <span class="lbl">Moving parts</span>
      {#each movers as g (g.part.id)}
        {@const is = poseOf(g.keys)}
        <div class="row"><label for="st-pose-{g.part.id}">{g.name}{g.keys.length > 1 ? ` ×${g.keys.length}` : ""}</label>
          <select id="st-pose-{g.part.id}" class="inp" value={is} onchange={(e) => set(s.id, "poses", g.keys, e.currentTarget.value || null)} data-pose={g.part.id}>
            <option value="">as built</option>
            {#each Object.keys(g.part.motion!.poses) as p (p)}<option value={p}>{poseWords(p)}</option>{/each}
            {#if is === "mixed"}<option value="mixed" disabled>not all alike</option>{/if}
          </select>
        </div>
      {/each}
    </div>
  {/if}

  <div class="sect" data-state-sections>
    <span class="lbl">Spinning sections</span>
    {#each s.sections ?? [] as x, i (i)}
      <div class="part" data-section={x.parts.join(" ")}>
        <div class="line"><button type="button" class="link" onclick={() => onselect(x.parts[0]!)}>{partsWords(x.parts)}</button><button type="button" class="chip" onclick={() => sections(s.id, at(i, other))} data-other-way>Turn the other way</button><button type="button" class="x" aria-label="Stop {partsWords(x.parts)} turning" onclick={() => sections(s.id, (all) => all.filter((_, n) => n !== i))} data-section-remove>×</button></div>
        <SpinRow id="s{i}" spin={x.spin} said={saidOf(x)} onfocus={() => onchange([...states], true)} onset={(spin, fresh) => sections(s.id, at(i, (y) => ({ ...y, spin })), fresh)} />
      </div>
    {/each}
    {#if pick && pickedIn < 0}
      <button type="button" class="btn small" onclick={() => put(s.id, (x) => spinSection(x, picked))} data-spin-section>Spin {partsWords(picked)}</button>
      {#each s.sections ?? [] as x, i (i)}<button type="button" class="btn small" onclick={() => sections(s.id, at(i, (y) => ({ ...y, parts: [...y.parts, ...picked] })))} data-spin-with={i}>Turn {partsWords(picked)} with {partsWords(x.parts)}</button>{/each}
    {:else if !pick}
      <p class="note">Press a ring, a drum or an arm of the ship to spin it while the rest stays still.</p>
    {/if}
    {#if s.sections?.length && said?.turning_left !== null && said?.turning_left !== undefined}
      <p class="note" data-turning-left={said.turning_left}>{said.turning_left < 0.01 ? "They turn against each other and cancel, so the ship stays still as they start." : `As they start, the ship is pushed round the other way unless something holds it${said.turning_left < 0.99 ? `: ${sayNumber(100 * said.turning_left, 2)}% of the turning is not cancelled` : ". A second section turning the other way would cancel it"}.`}</p>
    {/if}
  </div>

  <div class="sect" data-state-spin>
    <span class="lbl">The whole ship turning</span>
    <SpinRow id="all" spin={s.spin ?? null} said={said?.spin ?? null} onfocus={() => onchange([...states], true)} onset={(x, fresh) => spin(s.id, x, fresh)} />
  </div>

  {#if states.length > 1}
    <div class="sect" data-state-changes>
      <span class="lbl">Can change to</span>
      {#each states.filter((x) => x.id !== s.id) as t (t.id)}
        {@const c = s.to?.find((x) => x.state === t.id)}
        <div class="row change"><label><input type="checkbox" checked={!!c} onchange={(e) => change(s.id, t.id, e.currentTarget.checked ? 60 : null)} data-change={t.id} /> {stateName(t)}</label>
          {#if c}<input type="number" class="inp num" min="0" max="1000000" step="any" value={c.s} aria-label="Seconds to change to {stateName(t)}" onfocus={() => onchange([...states], true)} oninput={(e) => change(s.id, t.id, Math.min(1e6, num(e)), false)} data-change-s={t.id} /><span class="unit">s{c.s >= 90 ? `, ${spanWords(c.s)}` : ""}</span>{/if}
        </div>
        {#if c && letsGo(s, t).length}<p class="note warn">One way: {letsGo(s, t).map(nameOf).join(", ")} is let go.</p>{/if}
      {/each}
    </div>
  {/if}
  <div class="sect"><button type="button" class="btn small" onclick={() => remove(s.id)} data-state-remove>Remove {stateName(s)}</button></div>
{/if}

<style>
  /* The bench's own look, its colours handed down by the builder round it. */
  button, input, select { font: inherit; color: inherit; }
  button { cursor: pointer; }
  .sect { padding: 10px 14px; border-bottom: 1px solid var(--b-line); display: grid; gap: 6px; }
  .lbl { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--b-faint); }
  .note { margin: 0; color: var(--b-muted); font-size: 12px; line-height: 1.4; }
  .warn { color: var(--b-warn); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { background: transparent; border: 1px solid var(--b-line); border-radius: 999px; padding: 4px 10px; font-size: 12px; color: var(--b-muted); }
  .chip[aria-pressed="true"] { color: var(--b-accent); border-color: var(--b-accent); }
  .btn { background: var(--b-raised); border: 1px solid var(--b-line); border-radius: 7px; padding: 4px 10px; font-size: 12px; justify-self: start; }
  .inp { background: var(--b-raised); border: 1px solid var(--b-line); border-radius: 6px; padding: 4px 7px; min-width: 0; }
  .num { width: 6.5em; font-family: var(--b-mono); }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .row label { flex: 1; min-width: 0; }
  .row select { max-width: 9em; }
  .unit { color: var(--b-muted); font-size: 12px; }
  .change .unit { min-width: 1em; }
  .line { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 8px; align-items: baseline; font-size: 12.5px; }
  .part { display: grid; gap: 6px; padding-bottom: 8px; border-bottom: 1px dashed var(--b-line); }
  .link { background: none; border: 0; padding: 0; text-align: left; color: var(--b-accent-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .x { background: none; border: 0; color: var(--b-muted); padding: 0 4px; }
  .seg { display: inline-flex; border: 1px solid var(--b-line); border-radius: 7px; overflow: hidden; justify-self: start; }
  .seg button { background: transparent; border: 0; padding: 4px 9px; font-size: 12px; color: var(--b-muted); border-right: 1px solid var(--b-line); }
  .seg button:last-child { border-right: 0; }
  .seg button[aria-pressed="true"] { background: color-mix(in srgb, var(--b-accent) 18%, transparent); color: var(--b-ink); }
</style>
