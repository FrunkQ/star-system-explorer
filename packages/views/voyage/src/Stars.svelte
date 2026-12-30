<!--
  Between stars (V8 part 3). The crew asks the ship's computer for a voyage:
  a ship, a goal (a star picked on the map, or the nearest one not yet
  visited) and what to keep smallest. The kernel's plan_voyage charts the
  legs over the campaign's star cells. The map is seen from above (x across,
  y up, parsecs); legs are drawn star to star, refuel stops ringed, jumps
  dashed (a pack's rule, fictional) and flights solid (physics). "Next stop"
  takes the explorer there and asks again, so the path spirals outward.
  Presentation only: the kernel does every sum.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { Overlays } from "../../../chart-grammar/src/index.ts";
  import { MINIMISE_WORDS, VOYAGE_CONTROLS, DEFAULT_VIEW, overlaysFor, overlaySpecsOf, viewOptions, VOYAGE_SHIPS, shipChoices, shipToSend, agesWords, systemShort, voyageFrame, daySpanWords, powerWords, nowhereWords, withPartyChoice, partyShipNow, systemOfPlace, tanksWords, fuelGauges, PARTY_CHOICE, campaignSecond, flightClock, flightNow, stageWords, flyParty as flyThrough, partyFlying, cancelFlying, riskWord, sayNumber, speedWords, constant, voyageLegs, type Flight, type FlightNowRead, type FuelShip, type NavShip, type OwnSystem, type Json, type Minimise, type StarCell, type SystemScene, type ViewContext, type VoyagePlan } from "../../../ui-contract/src/index.ts";

  let { ctx, params }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json> } = $props();
  // The party's ship (landing run-through): picked first when the campaign has one; it flies from the system it is in.
  const party = $derived(ctx.workspace.party ?? null);
  const first = untrack(() => ({ ship: ctx.workspace.party ? PARTY_CHOICE : String(params.ship ?? "jump-courier"), minimise: String(params.minimise ?? "home_time"), gambles: params.gambles === true }));

  let ship = $state(first.ship);
  // Ships the stacked packs list (the Traveller pack's standard ships) beside the stock ones; a pack ship goes whole.
  const choices = $derived.by(() => {
    void ctx.workspace.revision;
    const st = ctx.session.stack();
    return withPartyChoice(shipChoices(VOYAGE_SHIPS, [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown as Parameters<typeof shipChoices>[1]), party);
  });
  $effect(() => {
    if (!choices.some((c) => c.id === ship)) ship = "jump-courier";
  });
  const shipInfo = $derived(choices.find((c) => c.id === ship) ?? choices.find((c) => c.id === "jump-courier") ?? choices[0]);
  const flyingParty = $derived(shipInfo?.id === PARTY_CHOICE && !!party);
  const gm = $derived(ctx.session.seat.authority === "gm");
  // The party's ship flies with what is in its tanks now (fuel gauges): read on the GM's seat, full on a player's.
  let tanksShip = $state.raw<FuelShip | null>(null);
  /** The ship whose tanks have been read: until then nothing is charted for it, as its levels are not known. */
  let tanksOf = $state<string | null>(null);
  let tanksGen = 0;
  async function readTanks() {
    const p = party;
    const g = ++tanksGen;
    if (!p || !gm || !ctx.session.record) return void (tanksShip = null);
    // At the campaign's now: a committed flight keeps each arrival's tank levels dated at that arrival.
    const now = await partyShipNow(ctx.session, p, campaignSecond(ctx.workspace));
    if (g === tanksGen) [tanksShip, tanksOf] = [now, p.ship];
  }
  $effect(() => {
    void party?.ship;
    void party?.nav;
    void party?.at;
    void party?.flight?.id;
    // Called off part way, what its burns used is off the gauge.
    void party?.flight?.ended;
    void gm;
    untrack(() => void readTanks());
  });
  const tanksRead = $derived(!flyingParty || !gm || !ctx.session.record || tanksOf === party?.ship);
  const sending = $derived(flyingParty && party ? ((tanksShip as unknown as NavShip | null) ?? party.nav) : shipInfo ? shipToSend(shipInfo) : ship);
  // The campaign's now on the flight ops' axis: the one "now" every flight screen uses (`flightClock`).
  const nowS = () => flightClock(ctx.workspace) ?? 0;
  // The party's flight on the campaign clock (FL1): a voyage between the stars takes its time like any other; the GM
  // can skip the clock to the arrival, and the ship is at the star only once the clock has carried it there.
  const flight = $derived((party?.flight ?? null) as Flight | null);
  const fnow = $derived(flight ? flightNow(flight, nowS()) : null);
  const underWay = $derived(!!fnow && (fnow.stage === "waiting" || fnow.stage === "flying" || fnow.stage === "stopped"));
  function skip() {
    if (!flight || !ctx.workspace.stepCampaign) return;
    ctx.workspace.stepCampaign(BigInt(Math.max(0, Math.ceil(flight.arrive_s - nowS()))));
  }
  // Where it is out there now and how fast it goes, from its log (`flight_now`): in flight or adrift between the stars.
  // A jump has no place between its ends, so nothing is drawn for one; what cancelling it does is still said.
  let there = $state.raw<FlightNowRead | null>(null);
  let outGen = 0;
  $effect(() => {
    const [f, t] = [flight, nowS()];
    const g = ++outGen;
    if (!f || !gm || !ctx.session.flightNow) return void (there = null);
    void ctx.session.flightNow({ construct: f.ship, at_s: t }).then((r) => {
      if (g !== outGen) return;
      const n = r.ok ? (r.now as unknown as FlightNowRead) : null;
      there = n && (n.at_pc || n.stage === "between_stars") ? n : null;
    });
  });
  const adrift = $derived(there?.stage === "adrift");
  /** The party's ship is the one asked about and it drifts: its next course leaves from there, at the speed it has. */
  const drift = $derived(flyingParty && adrift && there?.at_pc ? { at_pc: there.at_pc, v_km_s: there.v_km_s ?? ([0, 0, 0] as [number, number, number]) } : null);
  const beta = $derived(there?.v_km_s ? (Math.hypot(...there.v_km_s) * 1e3) / constant("c") : 0);
  let cancelled = $state<string | null>(null);
  /** Where the flight under way set out from, and what had been visited then: what a cancel goes back to. */
  let setOut: { from: string; visited: string[] } | null = null;
  async function cancelFlight() {
    if (!party || !ctx.workspace.setParty) return;
    const flown = flight?.legs ?? [];
    const r = await cancelFlying(ctx.session, { party: $state.snapshot(party) as typeof party, where: null, now_s: nowS(), name });
    if (r.ok) ctx.workspace.setParty(r.party);
    // The stars it never reaches are not visited, and the last one it does is where it goes on from. One that cannot be
    // stopped now (a jump) still reaches the end of the leg it is on.
    if (r.ok && setOut) {
      const going = r.party.flight && !r.party.flight.ended ? r.party.flight.legs : flown.filter((l) => l.to_s <= nowS());
      const reached = going.map((l) => l.to);
      visited = [...setOut.visited, ...reached.filter((a) => !setOut!.visited.includes(a))];
      from = reached[reached.length - 1] ?? setOut.from;
      if (arrived) arrived = from;
      setOut = null;
    }
    cancelled = r.ok ? r.words : `Not cancelled: ${r.message}`;
  }
  let minimise = $state<Minimise>((MINIMISE_WORDS.some((m) => m.id === first.minimise) ? first.minimise : "home_time") as Minimise);
  let gambles = $state(first.gambles);
  let mode = $state<"explore" | "to">("explore");
  let cell = $state<StarCell | null>(null);
  /** The campaign's own systems among the stars, wherever they are: always on the map, and offered by name. */
  let own = $state.raw<OwnSystem[]>([]);
  const ownAt = (a: string) => {
    const o = own.find((x) => x.system === a);
    return o ? { address: o.system, xyz_pc: o.xyz_pc } : undefined;
  };
  let home = $state<string>("");
  let from = $state<string>("");
  let to = $state<string>("");
  let visited = $state<string[]>([]);
  let knownFuel = $state<Record<string, string[]>>({});
  let picked = $state<string>("");
  let plan = $state<VoyagePlan | null>(null);
  let failed = $state<string | null>(null);
  let busy = $state(false);

  // The home cell: the one at the Sun's distance from the galaxy's centre.
  const session = untrack(() => ctx.session);
  session.starCell({ own: true }).then(async (now) => {
    if (!now.ok) return void (failed = now.message);
    // The cell as drawn at its frame's start (the positions plan_voyage uses).
    const r = await session.starCell({ cell: now.cell.cell, t_myr: now.cell.frame_start_myr });
    if (!r.ok) return void (failed = r.message);
    cell = r.cell;
    // Offered together with the start below: a choice made before it was set would be undone by it.
    own = now.cell.own ?? [];
    // Start from the system nearest the cell's middle, and say it has fuel (a home port).
    const mid = r.cell.systems.reduce<[number, number, number]>((a, s) => [a[0] + s.xyz_pc[0] / r.cell.systems.length, a[1] + s.xyz_pc[1] / r.cell.systems.length, a[2] + s.xyz_pc[2] / r.cell.systems.length], [0, 0, 0]);
    const d = (p: readonly number[]) => Math.hypot(p[0]! - mid[0], p[1]! - mid[1], p[2]! - mid[2]);
    // Prefer one with a neighbour within 2 pc, so a Jump-2 ship has somewhere to go.
    const near = (p: readonly number[]) => r.cell.systems.some((o) => o.xyz_pc !== p && Math.hypot(o.xyz_pc[0] - p[0]!, o.xyz_pc[1] - p[1]!, o.xyz_pc[2] - p[2]!) <= 2);
    const byMid = [...r.cell.systems].sort((a, b) => d(a.xyz_pc) - d(b.xyz_pc));
    const start = byMid.find((s) => near(s.xyz_pc)) ?? byMid[0];
    if (!start) return void (failed = "this cell holds no stars");
    // The party's ship starts where it is, when that is a star of this cell.
    const at = untrack(() => (ctx.workspace.party ? systemOfPlace(ctx.workspace.party.at) : null));
    const partyStar = at ? (r.cell.systems.find((s) => s.address === at) ?? ownAt(at)) : undefined;
    home = from = (partyStar ?? start).address;
    if (partyStar) return void ((visited = [partyStar.address]), (knownFuel = { [partyStar.address]: ["port"] }));
    visited = [start.address];
    knownFuel = { [start.address]: ["port"] };
  });

  let gen = 0;
  $effect(() => {
    const ask = { from, ship: sending, minimise, gambles, home, visited: [...visited], known_fuel: { ...knownFuel }, ...(drift ? { drift } : {}), ...(mode === "to" && to ? { to } : {}) };
    if (!ask.from || !tanksRead || (mode === "to" && !to)) return void (plan = null);
    const g = ++gen;
    busy = true;
    ctx.session.planVoyage(ask).then((r) => {
      if (g !== gen) return;
      busy = false;
      if (!r.ok) return void ((failed = r.message), (plan = null));
      failed = null;
      plan = r.plan as VoyagePlan;
    });
  });

  // A course charted from a star is not one a drifting ship can fly, so none is shown until its own is charted.
  const charted = $derived(plan && (!plan.voyage || !!drift === (plan.voyage.from === "")) ? plan : null);
  const v = $derived(charted?.voyage ?? null);
  // The ship's power books (RK9): on the GM's seat only, beside the honesty marks (gm above).
  const stars = $derived.by(() => {
    const out = new Map<string, { address: string; xyz_pc: readonly number[]; fuel: string[]; odds?: number }>();
    if (!plan) for (const s of cell?.systems ?? []) out.set(s.address, { address: s.address, xyz_pc: s.xyz_pc, fuel: knownFuel[s.address] ?? [] });
    for (const s of plan?.systems ?? []) out.set(s.address, { address: s.address, xyz_pc: s.xyz_pc, fuel: s.fuel, ...(s.fuel_odds !== undefined ? { odds: s.fuel_odds } : {}) });
    // A star the GM picked stays on the map. A plan draws only the systems within 3 pc of its route, so a star picked from
    // the cell while the computer was still charting used to vanish when the plan landed, and its "Put its first hex on"
    // and fuel buttons went with it (the sector e2e on a slow runner, 6 Dec 2026: the button was detached mid-click).
    const kept = picked && !out.has(picked) ? cell?.systems.find((s) => s.address === picked) : undefined;
    if (kept) out.set(kept.address, { address: kept.address, xyz_pc: kept.xyz_pc, fuel: knownFuel[kept.address] ?? [] });
    // The campaign's own, once each: the drawn star one stands for is that system.
    for (const o of own) {
      if (o.star && o.star !== o.system) out.delete(o.star);
      if (!out.has(o.system)) out.set(o.system, { address: o.system, xyz_pc: o.xyz_pc, fuel: knownFuel[o.system] ?? [] });
    }
    return [...out.values()];
  });
  const W = 560;
  const H = 400;
  const frame = $derived(voyageFrame(W, H, stars.map((s) => s.xyz_pc)));
  const posOf = (a: string) => stars.find((s) => s.address === a)?.xyz_pc;
  const legs = $derived(
    (v?.legs ?? []).flatMap((l) => {
      // From a drift the leg starts where the ship is, and bends where it comes to rest and turns.
      const a = l.from ? posOf(l.from) : l.from_pc;
      const b = posOf(l.to);
      if (!a || !b) return [];
      const turn = l.leaves?.stops;
      return turn ? [{ l, a: frame.at(a), b: frame.at(turn.at_pc) }, { l, a: frame.at(turn.at_pc), b: frame.at(b) }] : [{ l, a: frame.at(a), b: frame.at(b) }];
    }),
  );
  const trail = $derived(visited.map(posOf).filter((p): p is readonly number[] => !!p).map((p) => frame.at(p)));
  const pickedStar = $derived(stars.find((s) => s.address === picked) ?? null);
  const ages = $derived(v ? agesWords(v) : null);

  function pick(a: string) {
    picked = a;
    if (mode === "to" && (drift || a !== from)) to = a;
  }
  /** Start from one of the campaign's own systems. */
  function setFrom(a: string) {
    home = from = a;
    visited = [a];
    knownFuel = { ...knownFuel, [a]: ["port"] };
    if (to === a) to = "";
  }
  function goTo(a: string) {
    if (!a) return;
    mode = "to";
    picked = to = a;
  }
  // Flying the party's ship (FL1): the voyage's legs go through the one commit door (`flyParty`, kernel
  // `commit_flight`), with what each leg leaves in the tanks. Nothing moves at the press: the clock carries the ship
  // between the stars and the kernel keeps each arrival's fuel at that arrival. A further voyage charted while it is
  // on its way leaves when it gets there.
  let arrived = $state<string | null>(null);
  let logged = $state<string | null>(null);
  let drawn = $state<string | null>(null);
  async function flyParty(voyage: NonNullable<typeof v>) {
    const p = party;
    if (!p || !ctx.workspace.setParty) return;
    const now = nowS();
    const f = p.flight && !p.flight.ended ? p.flight : null;
    const leaves = Math.max(now, f ? f.arrive_s : now);
    const tanks = tanksShip ? fuelGauges(tanksShip, () => undefined).map((g) => g.tank) : [];
    const legs = voyageLegs({ voyage }, leaves, tanks);
    const r = await flyThrough(ctx.session, { party: $state.snapshot(p) as typeof p, legs, where: null, at_s: now, stops: [voyage.to] });
    if (!r.ok) return void (logged = `Not flown: ${r.message}`);
    ctx.workspace.setParty(partyFlying($state.snapshot(p) as typeof p, r.flight, now) as typeof p);
    arrived = voyage.to;
    cancelled = null;
    logged = `${r.entries} entr${r.entries === 1 ? "y" : "ies"} written to ${p.name}'s flight log: it arrives in ${daySpanWords(voyage.home_days)}.`;
    const last = r.flight.legs[r.flight.legs.length - 1];
    drawn = last?.tanks ? (tanksWords(Object.entries(last.tanks).map(([kind, value]) => ({ kind, value }))) ?? "").replace(/^Tanks now/, "Tanks on arrival") || null : null;
  }
  function nextStop() {
    if (!v) return;
    if (flyingParty) void flyParty($state.snapshot(v) as NonNullable<typeof v>);
    if (flyingParty) setOut = { from, visited: [...visited] };
    const stops = v.legs.map((l) => l.to);
    visited = [...visited, ...stops.filter((s) => !visited.includes(s))];
    // A refuel stop the plan used is now known for certain.
    from = v.to;
    if (mode === "to") to = "";
  }
  function toggleFuel(a: string) {
    const k = { ...knownFuel };
    if (k[a]) delete k[a];
    else k[a] = ["skim"];
    knownFuel = k;
  }
  function restart() {
    from = home;
    visited = [home];
    to = "";
  }
  const name = (a: string) => (a ? (own.find((o) => o.system === a)?.name ?? systemShort(a)) : "Its drift");

  // Pack overlays in the galactic plane (overlay.ts): a stacked pack's grid, placed where the GM put it, under the HUD.
  const packs = $derived.by(() => {
    void ctx.workspace.revision;
    const st = session.stack();
    return [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown[];
  });
  const overlaySpecs = $derived(overlaySpecsOf(packs).filter((o) => o.frame === "galaxy-plane-pc"));
  const hud = $derived(viewOptions(VOYAGE_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW).shown.hud);
  const bounds = $derived.by((): [number, number, number, number] => {
    const o = frame.at([0, 0]);
    return [(0 - o.x) / frame.scale, (o.y - H) / frame.scale, (W - o.x) / frame.scale, o.y / frame.scale];
  });
  const overlays = $derived(hud && overlaySpecs.length ? overlaysFor(packs, ["galaxy-plane-pc"], ctx.workspace.overlay_anchors, bounds, frame.scale) : []);
  function placeOverlay(id: string, at: readonly number[] | null) {
    ctx.workspace.setOverlayAnchor?.(id, at ? { origin: [at[0]!, at[1]!], rotation_deg: ctx.workspace.overlay_anchors?.[id]?.rotation_deg ?? 0 } : null);
  }
</script>

<div class="voy" data-voyage={v ? `${v.from}>${v.to}` : ""} data-legs={v?.legs.length ?? 0}>
  <div class="bar">
    <label class="lbl">Ship
      <select data-ship bind:value={ship}>
        {#each choices as s (s.id)}<option value={s.id} data-pack={s.pack ?? null}>{s.name}{s.pack ? " (pack)" : ""}</option>{/each}
      </select>
    </label>
    <span class="seg" role="group" aria-label="Goal">
      <button type="button" data-mode="explore" aria-pressed={mode === "explore"} onclick={() => (mode = "explore")}>Nearest unvisited</button>
      <button type="button" data-mode="to" aria-pressed={mode === "to"} onclick={() => (mode = "to")}>To a star</button>
    </span>
    {#if own.length}
      <label class="lbl">From
        <select data-from-own value={own.some((o) => o.system === from) ? from : ""} disabled={flyingParty} onchange={(e) => e.currentTarget.value && setFrom(e.currentTarget.value)}>
          {#if !own.some((o) => o.system === from)}<option value="">{from ? name(from) : "Finding stars…"}</option>{/if}
          {#each own as o (o.system)}<option value={o.system}>{name(o.system)}</option>{/each}
        </select>
      </label>
      <label class="lbl">To
        <select data-to-own value={mode === "to" && own.some((o) => o.system === to) ? to : ""} onchange={(e) => goTo(e.currentTarget.value)}>
          <option value="">{mode === "to" && to ? name(to) : "Pick on the map"}</option>
          {#each own.filter((o) => drift || o.system !== from) as o (o.system)}<option value={o.system}>{name(o.system)}</option>{/each}
        </select>
      </label>
    {/if}
    <label class="lbl">Keep smallest
      <select data-minimise bind:value={minimise}>
        {#each MINIMISE_WORDS as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
      </select>
    </label>
    <label class="tick"><input type="checkbox" data-gambles bind:checked={gambles} /> Allow informed gambles for fuel</label>
  </div>

  <div class="head">
    <h2>Between stars</h2>
    {#if shipInfo}<span class="muted">{shipInfo.name}: {shipInfo.drive}</span>{/if}
    <p class="lede">
      {#if mode === "to" && !to}Pick a star on the map to plan a voyage to it.{:else}The ship's computer charts the legs from what the crew knows. The crew asks; the computer plans.{/if}
    </p>
  </div>

  <div class="body">
    <svg class="map" viewBox="0 0 {W} {H}" role="img" aria-label="Star systems seen from above, with the voyage's legs">
      {#if overlays.length}<Overlays {overlays} at={frame.at} scale={frame.scale} />{/if}
      {#if trail.length > 1}<polyline class="trail" points={trail.map((p) => `${p.x},${p.y}`).join(" ")} />{/if}
      {#each legs as g, i (i)}
        <line class="leg" class:jump={g.l.fictional} class:gamble={g.l.gamble} x1={g.a.x} y1={g.a.y} x2={g.b.x} y2={g.b.y} />
      {/each}
      {#each stars as s (s.address)}
        {@const p = frame.at(s.xyz_pc)}
        <g class="star" class:home={s.address === home} class:here={s.address === from} class:dest={v && s.address === v.to} class:seen={visited.includes(s.address)} class:picked={s.address === picked}>
          {#if s.fuel.length}<circle class="fuel" cx={p.x} cy={p.y} r="6" />{/if}
          <circle class="dot" cx={p.x} cy={p.y} r={s.address === from || (v && s.address === v.to) ? 4 : 2.4} />
          {#if v && s.address === v.to}<circle class="goal" cx={p.x} cy={p.y} r="9" />{/if}
          <circle class="hit" role="button" tabindex="-1" aria-label={name(s.address)} data-star={s.address} cx={p.x} cy={p.y} r="8" onclick={() => pick(s.address)} onkeydown={(e) => e.key === "Enter" && pick(s.address)} />
          {#if own.some((o) => o.system === s.address)}<text class="own" data-own={s.address} x={p.x + 7} y={p.y + 4}>{name(s.address)}</text>{/if}
        </g>
      {/each}
      {#if there?.at_pc}
        {@const p = frame.at(there.at_pc)}
        <g class="ship" data-ship-between={there.stage} data-at-pc={there.at_pc.join(" ")}>
          <circle cx={p.x} cy={p.y} r="5" /><text x={p.x + 8} y={p.y - 6}>{party?.name}</text>
        </g>
      {/if}
      <g class="scale">
        <line x1="14" y1={H - 14} x2={14 + frame.scale} y2={H - 14} />
        <text x="14" y={H - 20}>1 pc</text>
      </g>
    </svg>

    <div class="ledger" data-voyage-ledger>
      {#if failed}<p class="warn" data-failed>{failed}</p>{/if}
      {#if busy && !plan}<p class="muted">Charting…</p>{/if}
      {#if arrived && arrived === from && flight && underWay}<p data-under-way>{stageWords(flight, fnow!, nowS(), name)}</p>{#if ctx.workspace.stepCampaign}<button type="button" class="go" data-skip onclick={skip}>Skip to arrival at {name(arrived)}</button>{/if}{/if}
      {#if there?.times_light}<p data-ship-speed>{party?.name} is between the stars, going {sayNumber(there.times_light, 0, { decimals: there.times_light < 10 ? 1 : 0 })} times the speed of light.</p>
      {:else if there?.at_pc}<p data-ship-speed>{party?.name} {beta === 0 ? "is at rest between the stars" : `${adrift ? "drifts" : "is"} between the stars at ${speedWords(beta)}`}.</p>{/if}
      {#if there?.cancel && !adrift}
        <p data-cancel-row><button type="button" class="quiet-btn" data-cancel onclick={cancelFlight}>Cancel flight</button> <span class="muted">Cancel now: {there.cancel.does}{there.cancel.risk === "safe" ? "" : ` (${riskWord(there.cancel.risk)})`}.</span></p>
      {/if}
      {#if cancelled}<p class="muted" data-change-note>{cancelled}</p>{/if}
      {#if arrived && arrived === from && fnow?.stage === "arrived"}<p data-arrived>{party?.name} is at {name(arrived)}.</p>{/if}
      {#if drift}<p class="muted" data-drift>This course leaves from where it drifts, at the speed it has.</p>{/if}
      {#if logged && arrived === from && !adrift}<p class="muted" data-logged>{logged}</p>{/if}
      {#if drawn && arrived === from && !adrift}<p class="muted" data-drawn>{drawn}</p>{/if}
      {#if charted && !v}
        <h3>No voyage</h3>
        {#each charted.refusals as r, i (i)}<p class="warn" data-refusal>{r}</p>{/each}
      {/if}
      {#if v}
        <h3>{name(v.from)} to {name(v.to)}</h3>
        <div class="stamps">
          {#if v.fictional}<span class="stamp" title="Faster than light follows the universe's rule, not physics">Fictional: pack rule</span>{/if}
          {#if v.gambles}<span class="stamp risk" data-risk>{v.gambles} gamble{v.gambles === 1 ? "" : "s"}, {Math.round(v.odds * 100)}% all pay off</span>{/if}
          {#if v.needs}<span class="stamp quiet">needs {v.needs}</span>{/if}
        </div>
        <dl>
          <dt>Distance</dt><dd>{v.distance_pc.toFixed(2)} pc in {v.legs.length} leg{v.legs.length === 1 ? "" : "s"}</dd>
          <dt>Time at home</dt><dd data-home-time>{daySpanWords(v.home_days)}</dd>
          <dt>Time aboard</dt><dd data-ship-time>{daySpanWords(v.ship_days)}</dd>
          {#if v.jump_fuel_t > 0}<dt>{v.legs.some((l) => l.means === "ftl") ? "Star drive fuel" : "Jump fuel"}</dt><dd>{v.jump_fuel_t.toFixed(0)} t</dd>{/if}
          {#if v.propellant_t > 0}<dt>Propellant</dt><dd>{v.propellant_t.toFixed(0)} t</dd>{/if}
          <dt>Refuel stops</dt><dd>{v.refuels}</dd>
        </dl>
        {#if gm && plan?.power}
          {@const nw = nowhereWords(plan.power)}
          <p class="power" data-power>Power: {powerWords(plan.power)}.</p>
          {#if nw}<p class="power nowhere" data-nowhere title={plan.power.balance.says ?? ""}>{nw}</p>{/if}
        {/if}
        {#if ages}<p class="ages" data-ages>{ages}</p>{/if}
        <h4>Legs</h4>
        <ol class="legs">
          {#each v.legs as l, i (i)}
            <li data-leg={l.means}>
              <span>{l.words}.</span>
              <span class="muted"> Left on arrival: {l.means === "jump" || l.means === "ftl" ? `${l.jump_fuel_left_t.toFixed(0)} t of ${l.means === "ftl" ? "star drive" : "jump"} fuel` : `${l.propellant_left_t.toFixed(0)} t of propellant`}.</span>
            </li>
          {/each}
        </ol>
        <button type="button" class="go" data-next onclick={nextStop}>{flyingParty ? `Fly ${party?.name} there` : mode === "explore" ? "Next stop: go there" : "Arrive there"}</button>
        {#if visited.length > 1}<button type="button" class="quiet-btn" data-restart onclick={restart}>Back to the start</button>{/if}
      {/if}
      {#if pickedStar}
        <h4>Picked</h4>
        <p data-picked>{name(pickedStar.address)}{#if pickedStar.odds !== undefined && !pickedStar.fuel.length}: {Math.round(pickedStar.odds * 100)}% odds of a gas giant from its star{/if}.</p>
        <button type="button" class="quiet-btn" data-fuel-toggle onclick={() => toggleFuel(pickedStar.address)}>{knownFuel[pickedStar.address] ? "Forget the fuel here" : "The crew knows of fuel here"}</button>
      {/if}
      {#if overlaySpecs.length}
        <h4>Overlays</h4>
        {#each overlaySpecs as o (o.id)}
          {@const a = ctx.workspace.overlay_anchors?.[o.id]}
          <p class="overlay-row" data-overlay-row={o.id} data-placed={a ? "yes" : "no"}>
            <span>{o.label}{a ? `, hex 0101 at ${a.origin[0].toFixed(1)}, ${a.origin[1].toFixed(1)} pc` : ": not on the map yet"}{!hud ? " (hidden with the HUD)" : ""}.</span>
            {#if pickedStar}<button type="button" class="quiet-btn" data-place-overlay={o.id} onclick={() => placeOverlay(o.id, pickedStar.xyz_pc)}>Put its first hex on {name(pickedStar.address)}</button>{:else if !a}<span class="muted"> Pick a star to put its first hex there.</span>{/if}
            {#if a}<button type="button" class="quiet-btn" data-remove-overlay={o.id} onclick={() => placeOverlay(o.id, null)}>Take it off the map</button>{/if}
          </p>
        {/each}
      {/if}
      {#if plan}<p class="muted small">Searched {plan.searched.toLocaleString("en-GB")} systems in {plan.cells} star cells. Visited so far: {visited.length}.</p>{/if}
    </div>
  </div>
</div>

<style>
  .power {
    font-size: 12px;
    margin: 4px 0;
  }
  .power.nowhere {
    color: var(--sse-alert);
  }
  .voy {
    color: var(--sse-ink);
    font-size: 13px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 1180px;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 12px;
    align-items: center;
  }
  .lbl {
    font-family: var(--sse-font-mono, monospace);
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  select {
    font: inherit;
    min-height: 34px;
    color: var(--sse-ink);
    background: var(--sse-ground);
    border: 1px solid var(--sse-rule);
  }
  .seg {
    display: inline-flex;
    flex-wrap: wrap;
  }
  .seg button,
  .go,
  .quiet-btn {
    font: inherit;
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    margin-right: -1px;
    cursor: pointer;
  }
  .seg button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .go {
    margin: 10px 8px 0 0;
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .quiet-btn {
    margin-top: 10px;
    border-color: var(--sse-rule);
  }
  .tick {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: baseline;
  }
  h2 {
    font-family: var(--sse-font-display, serif);
    font-size: 24px;
    font-weight: 600;
    margin: 0;
  }
  h3 {
    font-family: var(--sse-font-display, serif);
    font-size: 18px;
    font-weight: 600;
    margin: 0 0 4px;
  }
  h4 {
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    margin: 14px 0 4px;
    font-weight: 500;
  }
  .lede {
    margin: 0;
    flex-basis: 100%;
    font-size: 14px;
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .small {
    font-size: 12px;
    margin-top: 12px;
  }
  .warn {
    color: var(--sse-accent-ink, var(--sse-accent));
    margin: 4px 0;
  }
  .body {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }
  @media (max-width: 760px) {
    .body {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .map {
    width: 100%;
    height: auto;
    border: 1px solid var(--sse-rule);
    background: var(--sse-ground);
    animation: voy-in 0.24s ease-out;
  }
  @keyframes voy-in {
    from {
      opacity: 0;
    }
  }
  .ship circle {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 1.5;
  }
  .ship text {
    fill: var(--sse-ink);
    font-size: 11px;
  }
  .star .own {
    fill: var(--sse-ink);
    font-size: 11px;
    pointer-events: none;
  }
  .star .dot {
    fill: var(--sse-ink-muted);
    transition: r 0.18s ease-out;
  }
  .star.seen .dot {
    fill: var(--sse-ink);
  }
  .star.here .dot {
    fill: var(--sse-accent);
  }
  .star.dest .dot {
    fill: var(--sse-target);
  }
  .star .goal {
    fill: none;
    stroke: var(--sse-target);
    stroke-width: 1.5;
  }
  .star.picked .dot {
    stroke: var(--sse-accent);
    stroke-width: 1.5;
  }
  .star .fuel {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1;
  }
  .star.home .fuel {
    stroke-width: 2;
  }
  .hit {
    fill: transparent;
    cursor: pointer;
  }
  .leg {
    stroke: var(--sse-accent);
    stroke-width: 2;
  }
  .leg.jump {
    stroke-dasharray: 5 4;
  }
  .leg.gamble {
    stroke-dasharray: 2 3;
  }
  .trail {
    fill: none;
    stroke: var(--sse-ink-muted);
    stroke-width: 1;
    opacity: 0.6;
  }
  .scale line {
    stroke: var(--sse-ink);
  }
  .scale text {
    fill: var(--sse-ink-muted);
    font-size: 10px;
  }
  .stamps {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 4px 0 8px;
  }
  .stamp {
    border: 1.5px solid var(--sse-accent);
    color: var(--sse-accent-ink, var(--sse-accent));
    font-size: 10px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    padding: 2px 8px;
  }
  .stamp.quiet {
    border-color: var(--sse-rule);
    color: var(--sse-ink-muted);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px 12px;
    margin: 0;
  }
  dt {
    color: var(--sse-ink-muted);
  }
  dd {
    margin: 0;
    font-family: var(--sse-font-mono, monospace);
  }
  .ages {
    font-style: italic;
    margin: 8px 0 0;
  }
  .legs {
    margin: 0;
    padding-left: 18px;
  }
  .legs li {
    margin: 0 0 6px;
  }
</style>
