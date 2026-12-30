<!--
  What the app can work out for some ships of a plan made by hand (MS5): the weights and exhaust of the design they are
  (`ship_sums`), and the push it takes to leave on their days (`solve_flight`, between worlds that go round the star).
  Each is offered in a line where it is not what the plan has; nothing is changed until it is taken.
-->
<script lang="ts">
  import { constant, designById, roundTo, sayNumber, worldHere, type Json, type MadeDoc, type PlannedFleet, type DraftStep, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";

  let { ctx, scene, doc, step, fleet, set }: { ctx: ViewContext; scene: SystemScene; doc: MadeDoc; step: Json; fleet: Json; set: (field: string, value: number) => Promise<unknown> } = $props();
  const f = $derived(fleet as unknown as PlannedFleet);
  const s = $derived(step as unknown as DraftStep);
  const differs = (a: number, b: number) => Math.abs(a - b) > 0.004 * Math.max(a, b);
  const n = (x: number) => sayNumber(x, 3);

  let ship = $state.raw<{ dry_t: number; tank_t: number; exhaust_km_s: number } | null>(null);
  const craft = $derived(f.craft?.startsWith("design:") ? f.craft.slice(7) : "");
  $effect(() => {
    const id = craft;
    ship = null;
    if (!id) return;
    let live = true;
    void (async () => {
      const d = (await designById(ctx.session, id))?.design;
      if (!d) return;
      const made = d.made as { build?: unknown; stated?: unknown; of?: string };
      const r = await ctx.session.shipSums(made.build ? { build: made.build, ...(d.year ? { year: d.year } : {}), ...(d.states?.length ? { states: d.states } : {}) } : { ship: made.stated ?? made.of });
      const rec = r.ok ? r.sums.record : null;
      if (live && rec && rec.dry_t > 0 && rec.wet_t > rec.dry_t && rec.exhaust_km_s > 0) ship = { dry_t: roundTo(rec.dry_t, 4), tank_t: roundTo(rec.wet_t - rec.dry_t, 4), exhaust_km_s: roundTo(rec.exhaust_km_s, 4) };
    })().catch(() => {});
    return () => (live = false);
  });
  const other = $derived(!!ship && (differs(ship.dry_t, f.ship.dry_t) || differs(ship.tank_t, f.ship.tank_t) || differs(ship.exhaust_km_s, f.ship.exhaust_km_s)));

  // The push for these days, from the real orbits. A moon's trip is not worked out: the kernel's courses go round the star.
  let push = $state<number | null>(null);
  const DAY = constant("day");
  const trip = $derived.by(() => {
    const here = scene.subjects.map((x) => x.address);
    const ends = [worldHere(here, String(doc.from)), worldHere(here, String(doc.to))];
    const [from, to] = s.kind === "home" ? ends.reverse() : ends;
    const start = s.plan!.starts_s;
    const [leave, land] = [start + (f.ship.leaves_day ?? 0) * DAY, start + f.lands_day * DAY];
    const round = (a: string | undefined) => scene.subjects.find((x) => x.address === a)?.kind;
    return from && to && from !== to && land > leave && !f.stays_up && round(from) !== "moon" && round(to) !== "moon" ? JSON.stringify({ system: scene.system, from, to, leave: Math.round(leave), land: Math.round(land) }) : "";
  });
  $effect(() => {
    const ask = trip;
    push = null;
    if (!ask || !ctx.session.solveFlight) return;
    const a = JSON.parse(ask) as { system: string; from: string; to: string; leave: number; land: number };
    let live = true;
    void ctx.session
      .solveFlight({ system: a.system, piece: { from_s: a.leave - 5 * DAY, to_s: a.land, state: { kind: "course", course: { kind: "planned", course: { from: a.from, to: a.to, course: "lambert", wait_days: 5, means: "course" } } }, mark: "planned" } })
      .then((r) => {
        const m = r.ok ? ((r as { marks?: { kind?: string; dv_m_s?: number }[] }).marks ?? []).find((x) => x.kind === "burn") : undefined;
        if (live && m?.dv_m_s) push = roundTo(m.dv_m_s / 1000, 3);
      })
      .catch(() => {});
    return () => (live = false);
  });
  async function take() {
    if (!ship) return;
    for (const k of ["dry_t", "tank_t", "exhaust_km_s"] as const) await set(`ship.${k}`, ship[k]);
  }
</script>

{#if ship && other}
  <p data-fleet-design>This design is {n(ship.dry_t)} t empty, holds {n(ship.tank_t)} t, and its exhaust leaves at {n(ship.exhaust_km_s)} km/s. <button type="button" onclick={take}>Use these</button></p>
{/if}
{#if push !== null && differs(push, f.ship.push_km_s)}
  <p data-fleet-push>These days take a push of {n(push)} km/s. <button type="button" onclick={() => set("ship.push_km_s", push!)}>Use it</button></p>
{/if}

<style>
  p {
    margin: 8px 0 0;
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  button {
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--sse-ink);
    text-decoration: underline;
    cursor: pointer;
  }
</style>
