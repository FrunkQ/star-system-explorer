<!--
  A ship's standing orders (RF3; Alex, 1 Jan 2027: "being able to replenish supplies on ships on autopilot"): the places
  it goes in turn, how long it stays, and whether it refuels and makes up its stores there. Starting them hands it to
  the kernel's `route`, which flies them as the date moves and says here, in words, when it cannot go on.
-->
<script lang="ts">
  import { childrenOf, moonsIn, ordersWords, primaryOf, sincePresent, type OrderStop, type ShipNow, type ShipOrders, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";

  let { ctx, scene, ship }: { ctx: ViewContext; scene: SystemScene; ship: ShipNow } = $props();

  const ws = $derived(ctx.workspace);
  const id = $props.id();
  let open = $state(false);
  let orders = $state.raw<ShipOrders | null>(null);
  let stops = $state<OrderStop[]>([]);
  let loop = $state(false);
  /** Top up at any stop where it can, asked or not. */
  let topUp = $state(true);
  let adding = $state("");
  let busy = $state(false);
  let note = $state<string | null>(null);

  // The flight computer goes between the worlds round the star and their moons: each world, then its moons (RF4).
  const worlds = $derived(childrenOf(scene, primaryOf(scene)?.address ?? "").map((world) => ({ world, moons: moonsIn(scene, world.address) })));
  const places = $derived(worlds.flatMap((w) => [w.world, ...w.moons]));
  /** Stations afloat in a world's air: a stop there is a dive from orbit and back (DV1). */
  let afloat = $state.raw<ShipNow[]>([]);
  const name = (a: string) => afloat.find((s) => s.construct === a)?.name ?? scene.subjects.find((s) => s.address === a)?.label ?? "a place not on this map";
  /** The world or moon it is at; none while it is under way. */
  const at = $derived.by(() => {
    if (!["orbit", "landed", "docked"].includes(ship.kind)) return null;
    let b = scene.subjects.find((s) => s.address === (ship.near?.with ?? ship.with));
    while (b && !places.some((p) => p.address === b!.address)) b = scene.subjects.find((s) => s.address === b!.parent);
    return b ?? null;
  });
  const wanted = $derived(stops.map((s): OrderStop => ({ ...s, do: s.do === "refuel" ? "refuel" : topUp ? "refuel_if_can" : undefined })).map((s) => JSON.parse(JSON.stringify(s)) as OrderStop));
  // The record keeps a stop's fields in its own order, so they are compared one by one.
  const same = (a: readonly OrderStop[], b: readonly OrderStop[]) => a.length === b.length && a.every((s, i) => s.to === b[i]!.to && s.do === b[i]!.do && (s.hold_days ?? 0) === (b[i]!.hold_days ?? 0));
  const edited = $derived(!orders || loop !== orders.loop || !same(wanted, orders.stops));

  async function read() {
    const now = ws.time?.now_s;
    if (now === undefined || !ctx.session.shipOrders) return;
    const r = await ctx.session.shipOrders(ship.construct, now);
    if (!r.ok) return void (note = r.message);
    const fresh = orders === null;
    const all = await ctx.session.shipsAt?.({ at_s: Number(sincePresent(now)), system: scene.system });
    if (all?.ok) afloat = all.ships.ships.filter((s) => s.aloft && !s.aloft.held && s.construct !== ship.construct);
    orders = r.orders;
    if (!fresh) return;
    [stops, loop] = [structuredClone(r.orders.stops), r.orders.loop];
    topUp = !stops.length || stops.some((s) => s.do === "refuel_if_can");
  }
  $effect(() => {
    void ws.revision;
    if (open) void read();
  });

  async function tell(go: boolean) {
    const now = ws.time?.now_s;
    if (now === undefined || !ctx.session.orderShip) return;
    busy = true;
    note = null;
    const r = await ctx.session.orderShip({ ship: ship.construct, stops: go ? wanted : null, loop, ...(at ? { from: at.address } : {}), at_s: now });
    if (!r.ok) note = r.message;
    await read();
    busy = false;
  }
  function add() {
    if (!adding) return;
    stops.push({ to: adding });
    adding = "";
  }
</script>

{#if ctx.session.orderShip && ctx.session.seat.authority === "gm"}
  <section aria-label="Standing orders" data-orders={ship.construct}>
    <button type="button" class="fold" aria-expanded={open} data-orders-open onclick={() => (open = !open)}>{open ? "Hide its orders" : "Standing orders ›"}</button>
    {#if open && orders}
      <p class:stuck={!!orders.stuck} role="status" data-orders-words>{ordersWords(orders, name)}</p>
      <ol>
        {#each stops as s, i (i)}
          <li data-stop={s.to}>
            <strong>{name(s.to)}</strong>
            <button type="button" class="fold" aria-label={`Remove ${name(s.to)} from its orders`} data-stop-off onclick={() => stops.splice(i, 1)}>Remove</button>
            <label><input type="checkbox" checked={s.do === "refuel"} data-stop-refuel onchange={(e) => (e.currentTarget.checked ? (s.do = "refuel") : delete s.do)} /> Refuel and resupply here before going on</label>
            <label>Stay <input type="number" min="0" step="1" value={s.hold_days ?? 0} data-stop-days onchange={(e) => (s.hold_days = Math.max(0, Number(e.currentTarget.value) || 0))} /> days</label>
          </li>
        {/each}
      </ol>
      <div class="add">
        <label for="{id}-to">Then go to</label>
        <select id="{id}-to" bind:value={adding} onchange={add} data-stop-add>
          <option value="">Choose a place</option>
          {#each worlds as w (w.world.address)}
            <option value={w.world.address}>{w.world.label}</option>
            {#each afloat.filter((s) => s.with === w.world.address) as s (s.construct)}<option value={s.construct}>{s.name || "A station"}, afloat in its air</option>{/each}
            {#if w.moons.length}<optgroup label="Moons of {w.world.label}">{#each w.moons as p (p.address)}<option value={p.address}>{p.label}</option>{/each}</optgroup>{/if}
          {/each}
        </select>
      </div>
      {#if stops.length}<label><input type="checkbox" bind:checked={topUp} data-orders-topup /> Top up at any stop where it can</label>{/if}
      {#if stops.length > 1}<label><input type="checkbox" bind:checked={loop} data-orders-loop /> Go round again after the last</label>{/if}
      <div class="do">
        {#if stops.length && (edited || !orders.running || orders.stuck)}
          <button type="button" disabled={busy || !at} data-orders-start onclick={() => tell(true)}>{orders.running && !orders.stuck ? "Start the changed orders" : "Start"}</button>
        {/if}
        {#if orders.running}<button type="button" class="fold" disabled={busy} data-orders-stop onclick={() => tell(false)}>Stop after this trip</button>{/if}
      </div>
      {#if stops.length && !at}<p class="quiet">It is under way: new orders can start once it arrives.</p>{/if}
      {#if wanted.some((s) => s.do)}<p class="quiet">Refuelling takes days, and what it uses comes out of that world. Food can't be made there.</p>{/if}
    {/if}
    {#if note}<p class="stuck" role="alert">{note}</p>{/if}
  </section>
{/if}

<style>
  section {
    margin: 8px 0;
    padding: 0 18px;
    font-size: 14px;
  }
  .fold {
    min-height: 32px;
    padding: 0;
    font: inherit;
    color: var(--sse-accent-ink);
    background: none;
    border: 0;
    cursor: pointer;
  }
  ol {
    margin: 4px 0;
    padding-left: 20px;
  }
  li {
    margin: 8px 0;
  }
  li strong {
    margin-right: 8px;
  }
  label {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
  }
  input[type="number"] {
    width: 72px;
  }
  .add,
  .do {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin: 6px 0;
  }
  p {
    margin: 4px 0;
  }
  .quiet {
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
  .stuck {
    color: var(--sse-alert);
  }
  @media (pointer: coarse) {
    .fold,
    label,
    .do button,
    select {
      min-height: 44px;
    }
  }
</style>
