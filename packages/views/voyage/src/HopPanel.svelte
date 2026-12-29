<!--
  A hop to another place on the same world (HP1, kernel plan_hop): the party's ship standing on the ground goes up,
  over and down on its own engines. Pick where, add cargo for each way, see the trip drawn with its burns and its fuel,
  whether it gets back, and what to put in, and fly it on the campaign's clock. Every figure is the kernel's; nothing is refused but what cannot land. Presentation only.
-->
<script lang="ts">
  import { backWords, fillWords, flyParty, hopDangers, hopFuel, hopLeg, hopWords, HOP_VERDICT_WORDS, KG_PER_T, partyLander, poisFromPlaces, hopReachWords, systemOfPlace, setsOutAgain, standsThere, tanksLeft, tonnesWords, type Flight, type fuelGauges, type HopAsk, type HopPlan, type HopReach, type Json, type PartyShip, type PointOfInterest, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import HopPicture from "./HopPicture.svelte";

  let {
    ctx,
    scene,
    party,
    where,
    nowS,
    gauges,
    onflown,
  }: {
    ctx: ViewContext;
    scene: SystemScene;
    party: PartyShip;
    /** Where the kernel reads the system from, for the commit. */
    where: Record<string, unknown> | null;
    nowS: number;
    /** The ship's tanks as they are now. */
    gauges: ReturnType<typeof fuelGauges>;
    onflown: (flight: Flight, entries: number, notes: string[]) => void;
  } = $props();

  // Where it stands: the kernel's own read of the ship's flight log.
  const stands = $derived.by(() => {
    const s = ctx.ships?.()?.now.ships.find((x) => x.construct === party.ship);
    return s?.kind === "landed" && s.ground && !s.ground.wrecked && s.with ? { ...s.ground, body: s.with } : null;
  });
  const body = $derived(stands?.body ?? null);
  const at = $derived(stands ? `${stands.lat_deg},${stands.lon_deg}` : "");
  const world = $derived(body ? (scene.subjects.find((x) => x.address === body)?.label ?? "this world") : "");
  const full_kg = $derived((gauges.find((g) => g.tank === "propellant")?.full_t ?? 0) * KG_PER_T);
  const aboard_kg = $derived((gauges.find((g) => g.tank === "propellant")?.now_t ?? 0) * KG_PER_T);

  let places = $state.raw<PointOfInterest[]>([]);
  let to = $state("");
  let lat = $state(0);
  let lon = $state(0);
  let cargo_t = $state(0);
  let cargoBack_t = $state(0);
  let stay_h = $state(24);
  $effect(() => {
    void ctx.workspace.revision;
    const b = body;
    const here = stands?.place;
    const system = b ? systemOfPlace(b) : null;
    if (!b || !system) return void (places = []);
    let live = true;
    void ctx.session.resolvedSystem(system).then((r) => {
      if (live) places = r.ok ? poisFromPlaces(r.result.facts as Record<string, Record<string, Json>>, b).filter((p) => p.address !== here) : [];
    });
    return () => (live = false);
  });
  const SPOT = "spot";
  const chosen = $derived(places.find((p) => p.address === to) ?? null);
  const goal = $derived(chosen ? { lat_deg: chosen.lat_deg, lon_deg: chosen.lon_deg } : to === SPOT ? { lat_deg: lat, lon_deg: lon } : null);

  const ask = $derived.by((): HopAsk | null => {
    const system = body ? systemOfPlace(body) : null;
    if (!stands || !body || !system || !gauges.length) return null;
    return { system, body, craft: partyLander(party) as Record<string, unknown>, lat_deg: stands.lat_deg, lon_deg: stands.lon_deg, propellant_kg: aboard_kg, ...(cargo_t > 0 ? { cargo_kg: cargo_t * KG_PER_T } : {}) };
  });
  const back_kg = $derived(Math.max(0, cargoBack_t || 0) * KG_PER_T);
  let reach = $state.raw<HopReach | null>(null);
  let reachBack = $state.raw<HopReach | null>(null);
  let plan = $state.raw<HopPlan | null>(null);
  let failed = $state<string | null>(null);
  let busy = $state(false);
  // The way back takes about twice as long to work out: the way there is shown while it comes.
  let backBusy = $state(false);
  let gen = 0;
  // The numbers are typed: one ask when they settle, not one a key.
  const SETTLE_MS = 350;
  let last = "";
  $effect(() => {
    const a = ask;
    const g = goal;
    // The clock's tick makes these afresh with the same figures: asked again only when a figure changed.
    const home = back_kg;
    const key = JSON.stringify([a, g, home]);
    if (key === last) return;
    last = key;
    const n = ++gen;
    plan = null;
    failed = null;
    reachBack = null;
    backBusy = false;
    if (!a || !ctx.session.planHop) return void ((reach = null), (busy = false));
    busy = true;
    setTimeout(async () => {
      if (n !== gen) return;
      const what = g ? { ...a, to: g } : a;
      const r = await ctx.session.planHop!(what);
      if (n !== gen) return;
      busy = false;
      if (!r.ok) return void (failed = r.message);
      if (g) plan = r.plan;
      else reach = r.plan.reach ?? null;
      backBusy = true;
      const b = await ctx.session.planHop!({ ...what, back_cargo_kg: home });
      if (n !== gen) return;
      backBusy = false;
      if (!b.ok) return void (failed = b.message);
      if (g) plan = { ...b.plan, fill: r.plan.fill };
      else reachBack = b.plan.reach_back ?? null;
    }, SETTLE_MS);
  });

  let flying = $state(false);
  /** Out, or out and back after a stay. */
  async function fly(home: boolean) {
    const p = plan;
    if (!p?.hop || flying) return;
    const tanks = (left_kg: number) => tanksLeft({ propellant_left_t: left_kg / KG_PER_T }, gauges.map((g) => g.tank));
    const [here, there] = [stands?.place, chosen?.address];
    const out = hopLeg(p, nowS, tanks(p.hop.outcome.propellant_left_kg), { ...(here ? { from: here } : {}), ...(there ? { to: there } : {}) });
    if (!out) return;
    const legs = [out];
    if (home && p.back && p.leg) {
      const again = setsOutAgain(Math.round(nowS) + p.leg.duration_s, stay_h);
      const back = hopLeg(p.back, again, tanks(p.back.hop.outcome.propellant_left_kg), { ...(there ? { from: there } : {}), ...(here ? { to: here } : {}) });
      if (!back) return;
      legs.push(back);
    }
    flying = true;
    const who = JSON.parse(JSON.stringify(party)) as PartyShip;
    const r = await flyParty(ctx.session, { party: who, legs, where, at_s: nowS, stops: legs.map(() => body!), course: "hop" });
    flying = false;
    if (!r.ok) return void (failed = `Not flown: ${r.message}`);
    to = "";
    onflown(r.flight, r.entries, r.notes);
  }
  const fuel = $derived(plan ? hopFuel(plan, aboard_kg, full_kg) : []);
</script>

{#if stands}
  <section class="hop" data-hop={body} aria-label="Hop to another place on {world}">
    <h4>Hop to another place on {world}</h4>
    <div class="row">
      <label>To
        <select bind:value={to} data-hop-to>
          <option value="">Choose…</option>
          {#each places as p (p.address)}<option value={p.address}>{p.name ?? p.kind}</option>{/each}
          <option value={SPOT}>Anywhere, by latitude and longitude</option>
        </select>
      </label>
      {#if to === SPOT}
        <label>Latitude <input type="number" min="-90" max="90" step="0.1" bind:value={lat} data-hop-lat />°</label>
        <label>Longitude <input type="number" min="-180" max="360" step="0.1" bind:value={lon} data-hop-lon />°</label>
      {/if}
      <label>Cargo going <input type="number" min="0" step="0.5" bind:value={cargo_t} data-hop-cargo /> t</label>
      <label>Cargo coming back <input type="number" min="0" step="0.5" bind:value={cargoBack_t} data-hop-cargo-back /> t</label>
    </div>
    {#if failed}<p class="warn" data-hop-failed>{failed}</p>{/if}
    {#if busy}<p class="muted">Flying it through…</p>{/if}
    {#if !goal && reach}<p data-hop-reach data-hop-reach-back={reachBack ? "" : undefined}>{hopReachWords(reach, reachBack ?? undefined)}</p>{/if}
    {#if goal && plan && standsThere(plan)}
      <p data-hop-here>It stands there already.</p>
    {:else if goal && plan}
      <p data-hop-verdict={plan.verdict}><b>{HOP_VERDICT_WORDS[plan.verdict ?? ""] ?? plan.verdict}.</b> {hopWords(plan)}</p>
      {#each hopDangers(plan) as h, i (i)}<p class="danger" data-level={h.level}>{h.why[0]!.toUpperCase() + h.why.slice(1)}.</p>{/each}
      {#if fillWords(plan, aboard_kg)}<p data-hop-fill>{fillWords(plan, aboard_kg)}</p>{/if}
      {#if backBusy}<p class="muted">Working out the way back…</p>
      {:else if backWords(plan, aboard_kg)}
        <p data-hop-back={plan.back?.verdict ?? "none"}><b>{backWords(plan, aboard_kg)}</b></p>
        {#if plan.back}{#each hopDangers(plan.back).filter((h) => h.kind !== "propellant") as h, i (i)}<p class="danger" data-level={h.level}>Coming back: {h.why}.</p>{/each}{/if}
      {/if}
      <div class="pictures">
        {#if plan.hop?.telemetry.length}<HopPicture hop={plan.hop} title="Going" />{/if}
        {#if plan.back?.hop.telemetry.length}<HopPicture hop={plan.back.hop} title="Coming back" flip />{/if}
      </div>
      {#if fuel.length}
        <div class="fuel" data-hop-fuel>
          <div class="bar" aria-hidden="true">{#each fuel as f (f.kind)}<span class={f.kind} style:flex-grow={f.share}></span>{/each}</div>
          <ul>{#each fuel as f (f.kind)}<li><span class="key {f.kind}"></span>{f.label}: {tonnesWords(f.kg / KG_PER_T)}</li>{/each}</ul>
        </div>
      {/if}
      {#if plan.leg}
        <div class="row">
          <button type="button" class="go" data-hop-fly disabled={flying} onclick={() => fly(false)}>Hop there now</button>
          {#if plan.back?.leg}
            <button type="button" class="go" data-hop-fly-back disabled={flying} onclick={() => fly(true)}>Go and come back</button>
            <label>after <input type="number" min="0" step="1" bind:value={stay_h} data-hop-stay /> hours there</label>
          {/if}
        </div>
      {/if}
    {/if}
  </section>
{/if}

<style>
  .hop {
    border-top: 1px solid var(--sse-rule);
    padding: 8px 0 12px;
  }
  h4 {
    margin: 0 0 6px;
    font-size: 14px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 14px;
    align-items: center;
  }
  label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  select,
  input {
    font: inherit;
    min-height: 34px;
    color: var(--sse-ink);
    background: var(--sse-ground);
    border: 1px solid var(--sse-rule);
  }
  input {
    width: 6em;
  }
  p {
    margin: 6px 0 0;
  }
  .go {
    font: inherit;
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-ground);
    cursor: pointer;
  }
  .go:disabled {
    opacity: 0.5;
  }
  .pictures {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
    gap: 12px 24px;
    margin: 12px 0;
  }
  .bar {
    display: flex;
    gap: 2px;
    height: 14px;
  }
  .bar span {
    flex-basis: 0;
    min-width: 2px;
  }
  .out {
    background: var(--sse-accent);
  }
  .back {
    background: color-mix(in srgb, var(--sse-accent) 50%, var(--sse-ground));
  }
  .left {
    background: var(--sse-ink-muted);
  }
  .room {
    box-shadow: inset 0 0 0 1px var(--sse-rule);
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    margin: 6px 0 12px;
    padding: 0;
    list-style: none;
    font-size: 13px;
  }
  .key {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: 6px;
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .warn,
  .danger[data-level="danger"] {
    color: var(--sse-alert, var(--sse-accent));
  }
</style>
