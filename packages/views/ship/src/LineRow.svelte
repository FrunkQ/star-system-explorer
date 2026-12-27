<!--
  The line between two joined craft (AT2; Alex, 27 Dec 2026, on the Hail Mary and the Blip-A: "extending teh tether and
  rotating together"): so much of it out, and the two turning so fast, each over a time. What it does to them is the
  kernel's: where they turn about, what is felt aboard each, and what the line holds against what it can. A line that
  would part is said, never refused. With both at nothing it is the plain mount it was.
-->
<script lang="ts">
  import { sayNumber, sayText, sincePresent, type ShipNow, type ViewSession } from "../../../ui-contract/src/index.ts";
  import { dockPlaces, lineEnd, usualPlace, type BuildRecipe, type SpaceModel } from "../../../renderer/src/index.ts";

  let {
    session,
    system,
    held,
    on,
    builds,
    recipeOf,
    writes,
  }: {
    session: ViewSession;
    system: string;
    held: ShipNow;
    /** What carries it; without it nothing can be measured. */
    on: ShipNow | undefined;
    builds: (ids: string[]) => Promise<Map<string, SpaceModel | null>>;
    recipeOf: (m: SpaceModel) => BuildRecipe | null;
    /** False: say how it is, offer nothing. */
    writes: boolean;
  } = $props();

  const line = $derived(held.held?.line);
  const f = $derived(line?.figures);
  const id = $props.id();
  /** What a line can be made of: the tech ladder's materials that say their strength for their weight, J/kg. */
  interface Advance { id: string; name: string; mark?: string; sets?: Record<string, number> }
  let cables = $state.raw<{ id: string; name: string; strength_j_kg: number; mark: string }[]>([]);
  $effect(() => {
    if (!writes) return;
    void session.settings(["tech"]).then((r) => (cables = ((r.tech as { advances?: Advance[] } | undefined)?.advances ?? []).flatMap((a) => (a.sets?.strength_for_weight ? [{ id: a.id, name: a.name, strength_j_kg: a.sets.strength_for_weight, mark: a.mark === "built" ? "" : a.mark === "not yet built" ? " (not yet made)" : ` (${a.mark ?? "unsourced"})` }] : []))));
  });
  let out_m = $state(100);
  let out_min = $state(10);
  let rpm = $state(1);
  let rpm_min = $state(10);
  let made = $state("aramid");
  let kg_m = $state(20);
  let busy = $state(false);
  let note = $state<string | null>(null);
  // What it is made of already is where the choice starts.
  $effect(() => {
    const m = line?.made;
    if (!m) return;
    kg_m = m.kg_m;
    made = cables.find((c) => c.name === m.name)?.id ?? made;
  });

  /** Both as the sums take them: each one's weight, where it is, and the door it is held by. */
  async function ends() {
    if (!on) return null;
    const all = await builds([held.construct, on.construct]);
    const one = async (s: ShipNow, door: string | null | undefined) => {
      const m = all.get(s.construct);
      const build = m ? recipeOf(m) : null;
      if (!m || !build) return null;
      const r = await session.shipSums({ build });
      const places = dockPlaces(m);
      const at = places.find((p) => p.id === door) ?? usualPlace(places);
      return r.ok && r.sums.totals ? lineEnd(m, r.sums.totals, at.at, at.facing) : null;
    };
    const [a, b] = await Promise.all([one(on, held.held?.port), one(held, held.held?.own_port)]);
    return a && b ? { on: a, held: b } : null;
  }
  async function tell(what: { let_out_m?: number; rpm?: number }, minutes: number) {
    busy = true;
    note = null;
    const [c, e] = await Promise.all([session.campaignNow(), line ? null : ends()]);
    const cable = cables.find((x) => x.id === made);
    if (!c.ok) note = c.message;
    else if (!line && !e) note = "One of the two has no build to weigh. Give it a design first.";
    else {
      const r = await session.lineCraft({ address: held.construct, ...what, over_s: Math.max(0, minutes) * 60, ...(e ? { ends: e } : {}), ...(cable ? { made: { name: cable.name, strength_j_kg: cable.strength_j_kg, kg_m } } : {}), system, at_s: Number(sincePresent(c.at_s)) });
      if (!r.ok) note = r.message;
      else if (r.figures.pull_n > r.figures.strength_n) note = `At that rate the line would part: it is asked to hold ${sayNumber(r.figures.pull_n / r.figures.strength_n, 2)} times what it can.`;
    }
    busy = false;
  }
  const share = $derived(f && f.strength_n > 0 ? f.pull_n / f.strength_n : 0);
</script>

{#if f && (f.line_m > 0 || f.rpm > 0 || (line?.to.left_s ?? 0) > 0)}
  <p data-line-now={f.line_m} data-line-rpm={f.rpm} data-line-share={share}>
    {sayText(f.line_m, "length", { class: "construct" })} of line out{#if f.rpm > 0}, turning {sayNumber(f.rpm, 3)} times a minute. {sayText(f.held_m_s2, "gravity")} is felt aboard {held.name} and {sayText(f.on_m_s2, "gravity")} aboard {on?.name ?? "its carrier"}. The line carries {sayText(share, "share", { class: "construct", what: "load" })} of what it can hold{/if}.
    {#if (line?.to.left_s ?? 0) > 0}<span class="muted">Changing for another {sayText(line!.to.left_s, "time")}.</span>{/if}
  </p>
{/if}
{#if writes && on && !on.held}
  <p>
    <label for="{id}-out" class="lbl">Line out</label><input id="{id}-out" type="number" min="0" step="any" bind:value={out_m} data-line-out /> m
    <span><label for="{id}-out-min" class="lbl">over</label> <input id="{id}-out-min" type="number" min="0" step="any" bind:value={out_min} data-line-out-min /> min</span>
    <button type="button" disabled={busy || !(out_m >= 0)} onclick={() => tell({ let_out_m: out_m }, out_min)} data-line-go>{f && out_m < f.line_m ? "Take in" : "Let out"}</button>
  </p>
  <p>
    <label for="{id}-rpm" class="lbl">Turns a minute</label><input id="{id}-rpm" type="number" min="0" step="any" bind:value={rpm} data-line-turns />
    <span><label for="{id}-rpm-min" class="lbl">over</label> <input id="{id}-rpm-min" type="number" min="0" step="any" bind:value={rpm_min} data-line-turns-min /> min</span>
    <button type="button" disabled={busy || !(rpm >= 0)} onclick={() => tell({ rpm }, rpm_min)} data-line-turn>{rpm === 0 ? "Stop the turn" : "Turn together"}</button>
  </p>
  <p>
    <label for="{id}-made" class="lbl">Line of</label>
    <select id="{id}-made" bind:value={made} data-line-made>{#each cables as c (c.id)}<option value={c.id}>{c.name}{c.mark}</option>{/each}</select>
    <span><input type="number" min="0.001" step="any" bind:value={kg_m} aria-label="Weight of a metre of line, kg" data-line-kg /> kg a metre</span>
  </p>
{/if}
{#if note}<p class="muted" aria-live="polite" data-line-note>{note}</p>{/if}

<style>
  p { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  p[data-line-now] { display: block; }
  p span { white-space: nowrap; }
  p[data-line-now] span { white-space: normal; }
  .lbl { color: var(--sse-ink-muted); }
  .muted { color: var(--sse-ink-muted); font-size: 12px; }
  input, select { font: inherit; font-size: 13px; color: inherit; background: var(--sse-paper, transparent); border: 1px solid var(--sse-rule); border-radius: 6px; padding: 4px 6px; max-width: 100%; }
  input { width: 64px; }
  button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--sse-accent); }
  button:disabled { opacity: 0.5; }
</style>
