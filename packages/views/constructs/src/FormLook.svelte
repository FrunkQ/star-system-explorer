<!--
  How a megastructure's hull looks (MY5's simple form) and which of its ports have a name (MY4): a style, a few sliders and
  Roll again, all of it `form.dress`. Looks change nothing the kernel works out; a port opened here is a dock a ship can hold to.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { readShipsFile, type BuiltForm } from "../../../ui-contract/src/index.ts";
  import { checkDress, dressOf, hasHull, MAX_DOCKS, nextPort, readHullTables, type HullDress, type HullTables } from "../../../renderer/src/index.ts";
  import { sayDoor } from "./put-form.ts";

  let { form, address, dress, ondress }: {
    form: BuiltForm;
    /** The one standing: undressed, it wears what its own name gives it. */
    address?: string;
    dress: unknown;
    ondress: (d: HullDress) => void;
  } = $props();

  let tables = $state.raw<HullTables | null>(null);
  $effect(() => {
    void readShipsFile().then((o) => (tables = readHullTables(o ?? undefined).tables));
  });
  const hull = $derived(hasHull(form));
  const on = $derived<HullDress | null>(tables ? (dress !== undefined && !checkDress(dress).length ? (dress as HullDress) : dressOf(address ?? "", undefined, tables).dress) : null);
  const ball = $derived(form.parts.find((p) => p.shape === "ball"));
  const SLIDERS = [
    { id: "busy", name: "Busy", v: 0.5, what: "How much stands on the hull: left alone, or built over." },
    { id: "ports", name: "Ports", v: 0.5, what: "How many hangars and bays open in it." },
    { id: "lit", name: "Lit", v: 0.5, what: "How many of its windows and lamps are on." },
    { id: "worn", name: "Worn", v: 0.35, what: "How uneven its plates have become." },
  ] as const;
  const put = (d: Partial<HullDress>) => on && ondress({ ...on, ...d });
  // The old ports are holes in the old plan: a new roll or a new style moves them, so the ones opened close.
  const anew = (d: Partial<HullDress>) => {
    if (!on) return;
    const { docks: _, ...rest } = on;
    ondress({ ...rest, ...d });
  };
  // So do another size's.
  let sized: number | null = null;
  $effect(() => {
    const r = ball?.radius_m ?? null;
    if (sized !== null && r !== null && Math.abs(r / sized - 1) > 1e-9 && untrack(() => on?.docks?.length)) untrack(() => anew({}));
    sized = r ?? sized;
  });
  let none = $state(false);
  function open() {
    if (!tables || !on || ball?.shape !== "ball") return;
    const p = nextPort(ball.radius_m, { tables, dress: on }, on.docks ?? []);
    none = !p;
    if (p) put({ docks: [...(on.docks ?? []), p] });
  }
</script>

{#if hull && tables && on}
  <details data-form-look>
    <summary>How its hull looks</summary>
    <div class="look">
      <label><span>Style</span>
        <select value={on.style ?? tables.styles[0]!.id} onchange={(e) => anew({ style: e.currentTarget.value })} data-form-style>
          {#each tables.styles as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
        </select>
      </label>
      {#each SLIDERS as s (s.id)}
        <label title={s.what}><span>{s.name}</span>
          <input type="range" min="0" max="1" step="0.05" value={on[s.id] ?? s.v} onchange={(e) => (s.id === "ports" ? anew : put)({ [s.id]: Number(e.currentTarget.value) })} data-form-look-slider={s.id} />
        </label>
      {/each}
      <div><button type="button" onclick={() => anew({ seed: ((on.seed ?? 0) + 1) >>> 0 })} title="Lay its plates, dish and trenches out afresh" data-form-roll>Roll again</button></div>
      {#if ball}
        {#each on.docks ?? [] as d (d.id)}
          <div class="port" data-form-port={d.id}>
            <input type="text" aria-label="Port's name" value={d.name} onchange={(e) => put({ docks: on.docks!.map((o) => (o.id === d.id ? { ...o, name: e.currentTarget.value.trim() || o.name } : o)) })} />
            <span class="muted">{sayDoor(d.door_m)}</span>
            <button type="button" onclick={() => put({ docks: on.docks!.filter((o) => o.id !== d.id) })} aria-label="Close {d.name}">Close</button>
          </div>
        {/each}
        <div><button type="button" disabled={(on.docks?.length ?? 0) >= MAX_DOCKS} onclick={open} title="Name one of the ports in its hull, so ships can dock there" data-form-open-port>Open another port</button></div>
        {#if none}<p class="muted">Its hull has no more ports to open: turn Ports up.</p>{/if}
      {/if}
    </div>
  </details>
{/if}

<style>
  .look {
    display: grid;
    gap: 6px;
    padding-top: 6px;
  }
  label,
  .port {
    display: grid;
    grid-template-columns: 8em 1fr;
    gap: 8px;
    align-items: center;
  }
  .port {
    grid-template-columns: 8em 1fr max-content;
  }
  .port input {
    min-width: 0;
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  p {
    margin: 0;
  }
  summary {
    cursor: pointer;
  }
</style>
