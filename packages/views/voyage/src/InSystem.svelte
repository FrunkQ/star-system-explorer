<!--
  Voyages in this system (V8 part 3b). The same finder as between the stars:
  places are the system's bodies and belts, legs are NAV's transfers with
  their launch windows (or torch flights), fuel is carried and refilled
  where a giant can be skimmed, ice cracked or fuel bought. The orbits lie
  along one line by size (log scale, so the Kuiper belt fits beside Mercury);
  each leg arcs above it. "Next stop" goes there and asks again.
  Presentation only: the kernel does every sum.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { constant, campaignSecond, flightClock, tonnesWords, flightNow, nextStopLeg, flyParty, partyFlying, cancelFlying, tanksLeft, voyageLegs, voyageEnd_s, spanWords, daySpanWords, stageWords, tanksWords, type Flight, type PartyShip } from "../../../ui-contract/src/index.ts";
  import { IN_SYSTEM_SHIPS, labelLanes, placeHash, voyageStart, withPartyChoice, partyShipNow, fuelGauges, type FuelShip, type FuelTank, type NavShip, shipChoices, shipToSend, MINIMISE_WORDS, navFromScene, moonsIn, orbitAxis, viewOptions, DEFAULT_VIEW, VOYAGE_CONTROLS, powerWords, nowhereWords, type Json, type Minimise, type ShipAtWorldAsk, type SystemScene, type SystemVoyagePlan, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { legOfCourse, poisFromPlaces, type PointOfInterest, mayFly, moveState, riskWord, type Course, type CourseRow, type FlightAim, type FlightDials, type FlightNowRead, type PlaceRow, type RouteAsk, type RoutePlan } from "../../../ui-contract/src/index.ts";
  import AtWorld from "./AtWorld.svelte";
  import HopPanel from "./HopPanel.svelte";
  import FlightComputer from "./FlightComputer.svelte";
  import PlaceChooser from "./PlaceChooser.svelte";

  let { ctx, scene, params }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json> } = $props();
  // The party's ship (landing run-through): picked first when the campaign has one; it flies from where it is.
  const party = $derived(ctx.workspace.party ?? null);
  const PARTY = "party";
  const first = untrack(() => ({ ship: ctx.workspace.party ? PARTY : String(params.ship ?? "fusion-torch"), minimise: String(params.minimise ?? "home_time") }));
  let ship = $state(first.ship);
  // Ships the stacked packs list (the Traveller pack's standard ships) beside the stock ones; a pack ship goes whole.
  const choices = $derived.by(() => {
    void ctx.workspace.revision;
    const st = ctx.session.stack();
    const rows = shipChoices(IN_SYSTEM_SHIPS, [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown as Parameters<typeof shipChoices>[1]);
    return withPartyChoice(rows, party);
  });
  // A new party ship is picked at once.
  $effect(() => {
    if (party?.ship) untrack(() => (ship = PARTY));
  });
  $effect(() => {
    if (!choices.some((c) => c.id === ship)) ship = "fusion-torch";
  });
  const shipInfo = $derived(choices.find((c) => c.id === ship) ?? choices.find((c) => c.id === "fusion-torch") ?? choices[0]);
  // The party's ship flies with what is in its tanks now (fuel gauges, MC4): its own numbers from the kernel, the tanks
  // at the levels kept on its record (full when never set). The GM's seat reads them; a player's seat plans on full tanks.
  const gm = $derived(ctx.session.seat.authority === "gm");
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
  /** The tanks the ship has (its fuel gauges): what a committed flight keeps on each arrival. */
  const gaugeTanks = $derived<FuelTank[]>(tanksShip ? fuelGauges(tanksShip, () => undefined).map((g) => g.tank) : []);
  const sending = $derived(shipInfo?.id === PARTY && party ? ((tanksShip as unknown as NavShip | null) ?? party.nav) : shipInfo ? shipToSend(shipInfo) : ship);
  const flyingParty = $derived(shipInfo?.id === PARTY && !!party);
  const tanksRead = $derived(!flyingParty || !gm || !ctx.session.record || tanksOf === party?.ship);
  let minimise = $state<Minimise>((MINIMISE_WORDS.some((m) => m.id === first.minimise) ? first.minimise : "home_time") as Minimise);
  let mode = $state<"explore" | "to">("to");
  const fromScene = $derived(navFromScene(scene));
  // Where the kernel reads the system from, for every flight question on this screen (the itinerary finder, the
  // flight computer, the place list, committing and changing a flight): the system itself on the GM's seat, else the
  // chart's own numbers. One system, so the two planners on this screen can never read two.
  const where = $derived(!scene.fixture && gm ? { system: scene.system } : fromScene.nav ? { nav: fromScene.nav } : null);
  /** Where a voyage may start or end: the worlds, and their moons where the kernel reads the system itself (RF4). */
  const reach = $derived(fromScene.bodies.flatMap((b) => [b.address, ...(where && "system" in where ? moonsIn(scene, b.address).map((m) => m.address) : [])]));
  /** Its world's place in the list, from the star out: a moon's planet, or the world itself. */
  const worldAt = (a: string) => fromScene.bodies.findIndex((b) => b.address === a || b.address === scene.subjects.find((s) => s.address === a)?.parent);
  let home = $state("");
  let from = $state("");
  let to = $state("");
  let visited = $state<string[]>([]);
  let plan = $state<SystemVoyagePlan | null>(null);
  let failed = $state<string | null>(null);
  let busy = $state(false);

  // Start at the first world with a port, else the first world; head for the next one out.
  $effect(() => {
    const bs = fromScene.bodies;
    const nav = fromScene.nav;
    if (!bs.length || !nav) return;
    untrack(() => {
      if (reach.includes(from)) return;
      // A port if there is one, else the first world in the temperate zone (where people often live), else the first.
      const port = nav.bodies.find((b) => (b as { port?: boolean }).port)?.address;
      const zone = scene.subjects.find((x) => x.kind === "zone" && x.band_au);
      const inZone = zone ? nav.bodies.find((b) => b.a_au >= zone.band_au![0] && b.a_au <= zone.band_au![1])?.address : undefined;
      from = home = voyageStart(reach, ctx.workspace.party, ctx.workspace.selection, port ?? inZone ?? bs[0]!.address);
      visited = [from];
      const i = worldAt(from);
      to = bs[i + 1 < bs.length ? i + 1 : Math.max(0, i - 1)]!.address;
    });
  });

  /** The party's ship drifts with no place under it (a flight cancelled under way): it is charted from where it is and how it moves. */
  const adrift = $derived(flyingParty && !!party?.flight && !!where && flightNow(party.flight, flightClock(ctx.workspace) ?? 0).stage === "drifting");
  // Picking a world on the chart, or the party's ship moving, sets where the voyage starts (gap 9).
  $effect(() => {
    void party?.at;
    void ctx.workspace.selection;
    const bs = fromScene.bodies;
    untrack(() => {
      if (!bs.length || !from) return;
      const places = reach;
      const s = voyageStart(places, party, ctx.workspace.selection, from);
      // With the party's ship here, a world picked on the chart is where to go ("Voyage to here"), not where to start.
      const picked = party && places.includes(party.at) ? voyageStart(places, null, ctx.workspace.selection, "") : "";
      if (picked && picked !== s && mode === "to") to = picked;
      if (s === from) return;
      from = home = s;
      visited = [s];
      if (to === s || !to) {
        const i = worldAt(s);
        to = bs[i + 1 < bs.length ? i + 1 : Math.max(0, i - 1)]!.address;
      }
    });
  });

  // The goal is never the start: going "to" where the ship already is picks the next world out instead.
  $effect(() => {
    const bs = fromScene.bodies;
    if (adrift || mode !== "to" || !from || to !== from || bs.length < 2) return;
    const i = worldAt(from);
    to = bs[i + 1 < bs.length ? i + 1 : Math.max(0, i - 1)]!.address;
  });

  // The campaign's now on the flight ops' axis (the one "now" every flight screen uses, `flightClock`), and the
  // second a delayed departure is charted from.
  const nowS = $derived(flightClock(ctx.workspace) ?? 0);
  const clocked = $derived(flightClock(ctx.workspace) !== null);
  let leaveFrom_s = $state<number | null>(null);
  // The itinerary (TV10): stops after the first goal, each charted from where and when the one before arrives.
  let stops = $state<string[]>([]);
  let addingStop = $state(false);
  let later = $state<SystemVoyagePlan[]>([]);
  let laterNote = $state<string | null>(null);
  /** The stops `later` was charted for, so a plan for other stops is never flown. */
  let laterFor = $state("");

  let gen = 0;
  $effect(() => {
    const w = where;
    const lf = leaveFrom_s;
    const now = nowS;
    const depart = lf !== null ? { depart_s: lf } : clocked ? { depart_s: now } : {};
    const ask = { ...w, from, ship: sending, minimise, visited: [...visited], ...depart, ...(mode === "to" && to ? { to } : {}) };
    // The itinerary finder leaves from a place; a drifting ship is charted by the flight computer.
    if (!w || !from || !tanksRead || adrift || (mode === "to" && (!to || to === from))) return void (plan = null);
    const g = ++gen;
    busy = true;
    ctx.session.planVoyage(ask).then((r) => {
      if (g !== gen) return;
      busy = false;
      if (!r.ok) return void ((failed = r.message), (plan = null));
      failed = null;
      plan = r.plan as SystemVoyagePlan;
    });
  });

  // Each further stop is charted from the stop before, leaving when that leg arrives, with the fuel it left.
  let laterGen = 0;
  $effect(() => {
    const first = plan;
    const want = [...stops];
    const w = where;
    const g = ++laterGen;
    if (!first?.voyage || !want.length || !w || mode !== "to") return void ((later = []), (laterNote = null), (laterFor = ""));
    untrack(() => void chainStops(g, first, want, w));
  });
  async function chainStops(g: number, first: SystemVoyagePlan, want: string[], w: Record<string, unknown>) {
    const out: SystemVoyagePlan[] = [];
    let prev = first;
    let note: string | null = null;
    for (const stop of want) {
      const pv = prev.voyage!;
      const last = pv.legs[pv.legs.length - 1]!;
      const depart_s = voyageEnd_s(prev);
      // The tanks as the last leg left them, when the ship is carried as numbers; a stock ship is charted full.
      const ship = typeof sending === "object" && sending ? { ...(sending as unknown as Record<string, unknown>), propellant_t: last.propellant_left_t } : sending;
      if (typeof sending !== "object") note = "Later stops are charted on full tanks: this stock ship carries no tank levels.";
      const r = await ctx.session.planVoyage({ ...w, from: pv.to, to: stop, ship, minimise, visited: [...visited, ...out.map((p) => p.voyage?.to ?? "")], depart_s });
      if (g !== laterGen) return;
      if (!r.ok || !(r.plan as SystemVoyagePlan).voyage) {
        note = `No way on to ${nameOf(stop)}: ${r.ok ? ((r.plan as SystemVoyagePlan).refusals[0] ?? "no voyage found") : r.message}`;
        break;
      }
      out.push(r.plan as SystemVoyagePlan);
      prev = r.plan as SystemVoyagePlan;
    }
    later = out;
    laterNote = note;
    laterFor = want.join();
  }
  const v = $derived(plan?.voyage ?? null);
  // The chart keeps the last plan drawn while the next is worked out. That one must not be flown when it leaves from
  // another place, makes for another world, or its later stops are not the ones asked for (28 Dec 2026: a Fly pressed
  // just after "Put back" flew the plan from where the ship had been).
  const current = $derived(
    !!v && v.from === from && (mode !== "to" || v.to === to) && laterFor === stops.join(),
  );
  // The ship's power books (RK9): on the GM's seat only, beside the honesty marks.
  const places = $derived(plan?.places ?? []);
  const W = 640;
  const H = 232;
  const AXIS_Y = 160;
  const real = $derived(viewOptions(VOYAGE_CONTROLS, ctx.workspace.view ?? DEFAULT_VIEW).shown.scale === "real");
  const axis = $derived(orbitAxis(W, places, 28, real));
  /** A moon stands just past its planet, whose way round the star it shares. */
  const px = (p: { address: string; a_au: number }) => axis(p.a_au) + (fromScene.bodies.some((b) => b.address === p.address) || p.address.startsWith("belt:") ? 0 : 14);
  // Names in up to four rows under the axis, none overlapping; the start and the goal always get theirs.
  const LANES = 4;
  const lanes = $derived(labelLanes(places.map((p) => ({ x: px(p), width: p.name.length * 6.6, first: p.address === from || p.address === v?.to || p.address === to })), LANES));
  const farAu = $derived(Math.max(1, ...places.map((p) => p.a_au)));
  const at = (a: string) => places.find((p) => p.address === a);
  const arcs = $derived(
    (v?.legs ?? []).flatMap((l, i) => {
      const a = at(l.from);
      const b = at(l.to);
      if (!a || !b) return [];
      const [x1, x2] = [px(a), px(b)];
      const lift = Math.min(120, 24 + Math.abs(x2 - x1) * 0.35);
      return [{ i, l, d: `M ${x1} ${AXIS_Y} Q ${(x1 + x2) / 2} ${AXIS_Y - lift * 2} ${x2} ${AXIS_Y}` }];
    }),
  );
  // A place's name from the plan's places, else from the chart: a name never waits on a plan (the plan is asked again
  // after a change to the flight and is gone a moment meanwhile, so "Put back" said the body's address, 8 Dec 2026).
  // A flight that leaves a drift names no place it leaves (its `from` is empty).
  const nameOf = (a: string) => !a ? "its drift" : at(a)?.name ?? scene.subjects.find((x) => x.address === a)?.label ?? a;
  // What the ship can do where the voyage ends: an adopted system's own record on the GM's seat (its air), else the chart's system.
  const atAsk = $derived.by((): ShipAtWorldAsk | null => {
    const dest = v?.to;
    if (!dest || dest.startsWith("belt:")) return null;
    // The last leg's own speed over escape at the world (a torch course arrives braked, 0); a leg without one
    // (a belt hop) leaves the kernel's default, a Hohmann transfer from the next body in.
    const last = v?.legs.at(-1);
    const speed = last?.arrive_v_inf_m_s !== undefined ? { v_inf_m_s: last.arrive_v_inf_m_s } : last?.course === "torch" ? { v_inf_m_s: 0 } : {};
    if (!scene.fixture && ctx.session.seat.authority === "gm") return { system: scene.system, ship: sending, worlds: [dest], ...speed };
    return fromScene.nav ? { nav: fromScene.nav, ship: sending, worlds: [dest], ...speed } : null;
  });
  const arriving = $derived.by(() => {
    const l = v?.legs.at(-1);
    if (l?.arrive_v_inf_m_s === undefined) return undefined;
    return l.course === "lambert" ? "arriving on this voyage's transfer arc" : l.course === "hohmann" ? "arriving on this voyage's Hohmann transfer" : "arriving on this voyage's last leg";
  });
  const waited = $derived(v ? v.legs.reduce((t, l) => t + (l.wait_days ?? 0), 0) : 0);

  function pick(a: string) {
    if (mode !== "to" || a === from) return;
    if (addingStop) {
      const last = stops.length ? stops[stops.length - 1] : to;
      if (a !== last) stops = [...stops, a];
      addingStop = false;
      return;
    }
    if (a !== to) place = null;
    to = a;
  }
  /** A press on the map in pick mode: a world of this system is a destination; anything else is not (yet). */
  function pickOnMap(a: string) {
    if (reach.includes(a)) pick(a);
  }
  function dropStop(i: number) {
    stops = stops.filter((_, j) => j !== i);
  }
  // What the last commit said, for the panel (V8 flight log): entries written, anything the kernel could not solve.
  let logged = $state<string | null>(null);
  // Fly (TV10, FL1): the itinerary's legs are committed in one call through the one door (`flyParty`, kernel
  // `commit_flight`). Nothing moves at the press: the clock carries the ship, and each arrival's fuel is kept by the
  // kernel dated at that arrival. Without the party's ship, the console steps on as before.
  let flying = $state(false);
  async function fly() {
    if (!v || !current || !party || !ctx.workspace.setParty || flying) return;
    flying = true;
    changeNote = null;
    const plans = [$state.snapshot(plan) as SystemVoyagePlan, ...($state.snapshot(later) as SystemVoyagePlan[])];
    const legs = plans.flatMap((p) => voyageLegs(p, nowS, gaugeTanks));
    const r = await flyParty(ctx.session, { party: plain<PartyShip>(party), legs, where, at_s: nowS, stops: plans.map((p) => p.voyage?.to ?? "").filter(Boolean) });
    flying = false;
    if (!r.ok) return void (logged = r.code === "not_gm" ? "Asked the GM to fly this: flights are committed on the GM's machine." : `Not flown: ${r.message}`);
    ctx.workspace.setParty(partyFlying(plain<PartyShip>(party), r.flight, nowS) as typeof party);
    logged = loggedWords(r.entries, r.notes);
    stops = [];
    leaveFrom_s = null;
  }
  const loggedWords = (n: number, notes: readonly string[]) => `${n} entr${n === 1 ? "y" : "ies"} written to ${party?.name ?? "the ship"}'s flight log${notes.length ? `; not drawn on the chart: ${notes.join("; ")}` : ""}.`;
  function nextStop() {
    if (!v) return;
    if (flyingParty && party && ctx.workspace.setParty) return void fly();
    visited = [...visited, ...v.legs.map((l) => l.to).filter((s) => !visited.includes(s))];
    from = v.to;
    // The goal becomes the next world on (the guard above picks it), so the chart stays drawn.
    if (mode === "to") to = from;
  }

  // The flight under way, read on the campaign clock.
  const flight = $derived((party?.flight ?? null) as Flight | null);
  const fnow = $derived(flight ? flightNow(flight, nowS) : null);
  const live = $derived(!!fnow && (fnow.stage === "waiting" || fnow.stage === "flying" || fnow.stage === "stopped"));
  /** Skip to the next arrival: a clock jump (Catch will stop it for anything due once marks are published, TP6). */
  const stopLeg = $derived(flight && fnow ? nextStopLeg(flight, fnow) : null);
  function skip() {
    if (!stopLeg || !ctx.workspace.stepCampaign) return;
    ctx.workspace.stepCampaign(BigInt(Math.max(0, Math.ceil(stopLeg.to_s - nowS))));
  }
  let changeNote = $state<string | null>(null);
  /** A change to the flight under way, through the kernel's `change_flight` (it also gives back fuel never burned). */
  async function change(f: Flight, kind: "cancel" | "put_back"): Promise<{ ok: true; does?: string; risk?: string } | { ok: false; message: string }> {
    if (!ctx.session.changeFlight) return { ok: false, message: "this table cannot change a flight" };
    const r = await ctx.session.changeFlight({ construct: f.ship, change: kind, when_s: nowS, at_s: nowS, ...(where ?? {}) });
    if (!r.ok) return { ok: false, message: r.message };
    const res = r.result as { does?: string; risk?: string };
    return { ok: true, ...res };
  }
  async function cancelFlight() {
    if (!flight || !party || !ctx.workspace.setParty) return;
    const r = await cancelFlying(ctx.session, { party: plain<PartyShip>(party), where, now_s: nowS, name: nameOf });
    if (!r.ok) return void (changeNote = `Not cancelled: ${r.message}`);
    ctx.workspace.setParty(r.party as typeof party);
    changeNote = r.words;
  }
  /** GM only: the flight undone, as if it had not left; the kernel restores the fuel and the log keeps a line saying the GM did it. */
  async function putBack() {
    const f = flight ? plain<Flight>(flight) : null;
    if (!f || !party || !ctx.workspace.setParty || !gm) return;
    const r = await change(f, "put_back");
    if (!r.ok) return void (changeNote = `Not put back: ${r.message}`);
    ctx.workspace.setParty({ ...plain<PartyShip>(party), at: f.from, flight: { ...f, ended: { at_s: nowS, how: "put_back", words: `Put back: ${party.name} is at ${nameOf(f.from)}, as if it had not left.`, at: f.from } } } as typeof party);
    changeNote = `Put back: ${party.name} is at ${nameOf(f.from)} with the fuel it had.`;
    await readTanks();
  }
  /** Before the leaving burn: the flight is cancelled (it stays parked) and the computer charts it again from the later date. */
  let delayDays = $state(30);
  let delaying = $state(false);
  async function delayLeaving() {
    const f = flight ? plain<Flight>(flight) : null;
    if (!f || !party || !ctx.workspace.setParty || fnow?.stage !== "waiting") return;
    const r = await change(f, "cancel");
    if (!r.ok) return void (changeNote = `Not delayed: ${r.message}`);
    const leave = f.legs[0]!.leave_s;
    ctx.workspace.setParty({ ...plain<PartyShip>(party), at: f.from, flight: { ...f, ended: { at_s: nowS, how: "delayed", words: `Leaving delayed: ${party.name} waits at ${nameOf(f.from)}.`, at: f.from } } } as typeof party);
    to = f.stops[0]!;
    stops = f.stops.slice(1);
    leaveFrom_s = Math.max(nowS, leave) + Math.round(delayDays * DAY_S);
    delaying = false;
    changeNote = `Charted again for leaving after ${spanWords(leaveFrom_s - nowS)} from now. Press Fly to commit.`;
  }
  /** At a stop or before leaving: the rest of the trip is dropped and the computer charts again from where the ship is. */
  async function changeCourse() {
    const f = flight ? plain<Flight>(flight) : null;
    if (!f || !fnow || !party || !ctx.workspace.setParty || (fnow.stage !== "waiting" && fnow.stage !== "stopped")) return;
    const r = await change(f, "cancel");
    if (!r.ok) return void (changeNote = `Not changed: ${r.message}`);
    const at = fnow.at;
    ctx.workspace.setParty({ ...plain<PartyShip>(party), at, flight: { ...f, ended: { at_s: nowS, how: "cancelled", words: `${party.name} is at ${nameOf(at)}, choosing a new course.`, at } } } as typeof party);
    from = home = at;
    visited = [at];
    leaveFrom_s = null;
    changeNote = `Choose where ${party.name} goes from ${nameOf(at)}.`;
  }
  // The flight computer and the place picker (TV15, TV20): where the kernel reads the system from, the courses to
  // the destination with its aim and dials, and the places of that world with a verdict on each.
  let picture = $state<"map" | "line">("map");
  let aim = $state<FlightAim>("hold");
  let place = $state.raw<PlaceRow | null>(null);
  const placeKey = $derived(place ? `${place.kind}:${place.target.l_point ?? place.target.id ?? place.name}` : null);
  const seatMayFly = $derived(mayFly(ctx.session.seat, party));
  const computerOn = $derived(mode === "to" && !!where && !!to && (adrift || to !== from) && !to.startsWith("belt:") && !stops.length);
  const departAsk = $derived(leaveFrom_s !== null ? { depart_s: leaveFrom_s } : clocked ? { depart_s: nowS } : {});
  /** Where the ship is on its drift now and how it moves, read from its log (`flight_now`): what a course from there leaves. */
  let driftNow = $state.raw<Exclude<RouteAsk["from"], string> | null>(null);
  let driftGen = 0;
  $effect(() => {
    const [on, t, ship, w] = [adrift, nowS, party?.ship, where];
    const g = ++driftGen;
    if (!on || !ship || !ctx.session.flightNow) return void (driftNow = null);
    void ctx.session.flightNow({ construct: ship, at_s: t, ...(w ?? {}) }).then((r) => {
      const n = r.ok ? (r.now as unknown as FlightNowRead) : null;
      if (g === driftGen) driftNow = n?.r_m && n.v_m_s ? { r_m: n.r_m, v_m_s: n.v_m_s } : null;
    });
  });
  const leaves = $derived<RouteAsk["from"] | null>(adrift ? driftNow : from);
  const computerAsk = $derived.by((): RouteAsk | null => (computerOn && leaves && tanksRead ? ({ ...where, ship: sending as RouteAsk["ship"], from: leaves, to, ...departAsk } as RouteAsk) : null));
  // Things this seat knows of at the destination (stations and ships the scene shows round it).
  const known = $derived(
    scene.subjects
      .filter((x) => x.parent === to && (x.kind === "station" || x.kind === "construct" || x.kind === "ship"))
      .map((x) => ({ kind: "construct" as const, id: x.address, name: x.label, ...(x.orbit?.r_m ? { r_m: Math.hypot(...x.orbit.r_m) } : {}) })),
  );
  // The places marked by hand on the two worlds in question (CP1): a pad, a base, a wreck, each a place to fly to.
  let sitesOf = $state.raw<PointOfInterest[]>([]);
  $effect(() => {
    void ctx.workspace.revision;
    const worlds = [to, moving ? moveWorld : null].filter((w): w is string => !!w && !w.startsWith("belt:"));
    const system = scene.system;
    if (!gm || !worlds.length || !(computerOn || moving)) return void (sitesOf = []);
    let live = true;
    void ctx.session.resolvedSystem(system).then((r) => {
      if (live) sitesOf = r.ok ? [...new Set(worlds)].flatMap((w) => poisFromPlaces(r.result.facts as Record<string, Record<string, Json>>, w)) : [];
    });
    return () => (live = false);
  });
  const siteSpots = $derived(new Map(sitesOf.map((p) => [p.address!, { lat_deg: p.lat_deg, lon_deg: p.lon_deg }])));
  const sitesKnown = (world: string) => sitesOf.filter((p) => p.address!.startsWith(`${world}/`)).map((p) => ({ kind: "site" as const, id: p.address!, name: p.name ?? p.kind }));
  // The place list words each place from the course the computer recommends for the same wishes (the dials below it).
  let dials = $state.raw<FlightDials>({ fuel_share: 0.5, risk: "some" });
  const placesAsk = $derived(computerOn && !adrift && ctx.session.placesFor ? { ...where, ship: sending as unknown, from, body: to, known: [...known, ...sitesKnown(to)], dials, ...departAsk } : null);
  function pickPlace(p: PlaceRow) {
    place = p;
    aim = p.default_aim;
  }
  let flyNote = $state<string | null>(null);
  // The course the flight computer shows (recommended, or opened in full), drawn on the map (FL3).
  let shownCourse = $state.raw<Course | null>(null);
  let committing = $state(false);
  /** Fly this (TV15): the chosen course committed through the one door (`flyParty`, kernel `commit_flight`). */
  async function flyCourse(row: CourseRow, cand: Course | undefined, _rp: RoutePlan) {
    if (!party || !ctx.workspace.setParty || committing || !leaves) return;
    if (!where) return void (flyNote = "This table cannot commit a flight from here: the chart has no system to fly in.");
    committing = true;
    flyNote = null;
    changeNote = null;
    const gauges = tanksShip ? fuelGauges(tanksShip, () => undefined) : [];
    const propNow = gauges.find((g) => g.tank === "propellant")?.now_t ?? (typeof sending === "object" && sending ? Number((sending as { propellant_t?: number }).propellant_t ?? 0) : 0);
    const left = Math.max(0, propNow - (cand?.propellant_t ?? 0));
    const leg = legOfCourse(row, cand, leaves, to, nowS, left, tanksLeft({ propellant_left_t: left }, gaugeTanks));
    const r = await flyParty(ctx.session, { party: plain<PartyShip>(party), legs: [leg], where, at_s: nowS, stops: [to], course: row.family });
    committing = false;
    if (!r.ok) return void (flyNote = r.code === "not_gm" ? `Asked the GM to fly ${row.plain.toLowerCase()}: flights are committed on the GM's machine.` : `Not flown: ${r.message}`);
    ctx.workspace.setParty(partyFlying(plain<PartyShip>(party), r.flight, nowS) as typeof party);
    logged = loggedWords(r.entries, r.notes);
    if (place?.kind === "dock") flyNote = `It arrives in an orbit by ${place.name}. Once there, hold it at the dock from its card.`;
    leaveFrom_s = null;
  }
  // The GM's Move ("teleport", Alex on question 24): any construct put anywhere at once, through the same picker.
  let moving = $state(false);
  let moveWho = $state("");
  let moveWorld = $state<string | null>(null);
  const moveChoices = $derived.by(() => {
    const out: { construct: string; name: string }[] = party ? [{ construct: party.ship, name: party.name }] : [];
    for (const sh of ctx.ships?.()?.now.ships ?? []) if (sh.source === "record" && !out.some((o) => o.construct === sh.construct)) out.push({ construct: sh.construct, name: sh.name });
    for (const sh of ctx.ships?.()?.now.elsewhere ?? []) if (!out.some((o) => o.construct === sh.construct)) out.push({ construct: sh.construct, name: sh.name });
    return out;
  });
  const moveName = $derived(moveChoices.find((c) => c.construct === moveWho)?.name ?? party?.name ?? "the ship");
  function startMoving() {
    moving = !moving;
    if (!moving) return;
    addingStop = false;
    moveWho = moveWho || moveChoices[0]?.construct || "";
    moveWorld = moveWorld ?? (to || from || null);
  }
  const moveAsk = $derived(moving && moveWorld && where && ctx.session.placesFor ? { ...where, ship: sending as unknown, from, body: moveWorld, known: sitesKnown(moveWorld), ...departAsk } : null);
  const purpose = $derived<"to" | "stop" | "move">(moving ? "move" : addingStop ? "stop" : "to");
  /** GM only: Move (TV10): put a construct at a place at once, not flown; the log says so. */
  async function moveShip(p: PlaceRow) {
    const state = moveState(p, nowS, siteSpots);
    const who = moving && moveWho ? moveWho : party?.ship;
    if (!who || !gm || !state || !ctx.session.changeFlight) return;
    // At a structure's dock (MG1) it is held there; anywhere else its log is told where it is.
    const dock = state as { kind: string; to: string; port: string };
    const r = dock.kind === "mounted"
      ? await ctx.session.attachCraft({ address: who, on: dock.to, place: "outside", port: dock.port, system: scene.system, at_s: nowS })
      : await ctx.session.changeFlight({ construct: who, change: "move", when_s: nowS, to: state, at_s: nowS, ...(where ?? {}) });
    if (!r.ok) return void (changeNote = `Not moved: ${r.message}`);
    const name = moveChoices.find((c) => c.construct === who)?.name ?? party?.name ?? "The ship";
    const words = `Moved by the GM (not flown): ${name} is at ${p.name}, ${nameOf(p.target.body)}.`;
    if (party && who === party.ship && ctx.workspace.setParty) {
      const f = flight ? plain<Flight>(flight) : null;
      ctx.workspace.setParty({ ...plain<PartyShip>(party), at: p.target.body, ...(f && !f.ended ? { flight: { ...f, ended: { at_s: nowS, how: "cancelled", words, at: p.target.body } } } : {}) } as typeof party);
    }
    changeNote = words;
    moving = false;
  }
  /** The kernel's own read of the flight under way (`flight_now`): what Cancel does now, and its risk. */
  const kernelFlight = $derived(!!flight && !!where);
  let kernelNow = $state.raw<FlightNowRead | null>(null);
  let nowGen = 0;
  $effect(() => {
    const t = nowS;
    const on = kernelFlight && live;
    const g = ++nowGen;
    if (!on || !party || !ctx.session.flightNow) return void (kernelNow = null);
    const ship = party.ship;
    untrack(() => {
      void ctx.session.flightNow!({ construct: ship, at_s: t, ...(where ?? {}) }).then((r) => {
        if (g === nowGen) kernelNow = r.ok ? (r.now as unknown as FlightNowRead) : null;
      });
    });
  });
  const cancelShown = $derived(kernelNow?.cancel ? { does: kernelNow.cancel.does, risk: kernelNow.cancel.risk } : null);
  let arrived = $state<string | null>(null);
  let arrivedName = $state("");
  // Arrived (the flight's own read on the clock, or a stock ship stepped on): Land is offered there.
  $effect(() => {
    if (fnow?.stage !== "arrived" || !fnow.at) return;
    const a = fnow.at;
    untrack(() => {
      if (arrived === a) return;
      arrived = a;
      arrivedName = nameOf(a);
    });
  });
  // What the last arrival left in the tanks, as the kernel kept it.
  const drawn = $derived.by(() => {
    const l = flight && fnow?.stage === "arrived" ? flight.legs[flight.legs.length - 1] : null;
    return l?.tanks ? tanksWords(Object.entries(l.tanks).map(([kind, value]) => ({ kind, value }))) : null;
  });
  const landHref = $derived(arrived && !arrived.startsWith("belt:") ? placeHash({ scale: "world", system: scene.system, world: arrived, screen: "surface" }) : null);
  function restart() {
    from = home;
    visited = [home];
  }
  const DAY_S = constant("day");
  /** A plain copy of kept state (the flight and the party are saved as JSON). */
  function plain<T>(x: unknown): T {
    return JSON.parse(JSON.stringify(x)) as T;
  }
  // The flight's legs drawn over the axis, and where the ship is along the one it is flying.
  const flightArcs = $derived(
    flight && live
      ? flight.legs.flatMap((l, i) => {
          const a = at(l.from);
          const b = at(l.to);
          if (!a || !b) return [];
          const [x1, x2] = [px(a), px(b)];
          const lift = Math.min(120, 24 + Math.abs(x2 - x1) * 0.35);
          const cy = AXIS_Y - lift * 2;
          const t = fnow?.leg === i && fnow.stage === "flying" ? fnow.share : null;
          const ship = t === null ? null : { x: (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * ((x1 + x2) / 2) + t * t * x2, y: (1 - t) * (1 - t) * AXIS_Y + 2 * (1 - t) * t * cy + t * t * AXIS_Y };
          return [{ i, d: `M ${x1} ${AXIS_Y} Q ${(x1 + x2) / 2} ${cy} ${x2} ${AXIS_Y}`, flown: fnow ? i < fnow.leg || (i === fnow.leg && fnow.stage === "flying") : false, ship }];
        })
      : [],
  );
</script>

<div class="insys" data-voyage={v ? `${v.from}>${v.to}` : ""} data-legs={v?.legs.length ?? 0} data-flight-stage={fnow?.stage ?? ""}>
  <div class="bar">
    <label class="lbl">Ship
      <select data-ship bind:value={ship}>
        {#each choices as s (s.id)}<option value={s.id} data-pack={s.pack ?? null}>{s.name}{s.pack ? " (pack)" : ""}</option>{/each}
      </select>
    </label>
    <span class="seg" role="group" aria-label="Goal">
      <button type="button" data-mode="to" aria-pressed={mode === "to"} onclick={() => (mode = "to")}>To a place</button>
      <button type="button" data-mode="explore" aria-pressed={mode === "explore"} onclick={() => (mode = "explore")}>Nearest unvisited</button>
    </span>
    <label class="lbl">Keep smallest
      <select data-minimise bind:value={minimise}>
        {#each MINIMISE_WORDS as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
      </select>
    </label>
  </div>

  <div class="head">
    <h2>Voyages in {scene.title || "this system"}</h2>
    {#if shipInfo}<span class="muted">{shipInfo.name}: {shipInfo.drive}</span>{/if}
    <p class="lede">Transfers wait for their windows; the computer refuels where a world holds what the ship burns and it has the gear to take it, or at a port that stocks its fuel. Pick a world, one of its moons, or a belt to go there.</p>
  </div>

  {#if fromScene.notes.length && !fromScene.nav}<p class="warn">{fromScene.notes[0]}</p>{/if}

  {#if mode === "to" && where}
    <div class="pic-bar">
      <span class="seg" role="group" aria-label="Picture">
        <button type="button" data-picture="map" aria-pressed={picture === "map"} onclick={() => (picture = "map")}>Map</button>
        <button type="button" data-picture="line" aria-pressed={picture === "line"} onclick={() => (picture = "line")}>Orbits in a line</button>
      </span>
      {#if gm && ctx.session.changeFlight && moveChoices.length}
        <button type="button" class="quiet-btn" data-move-mode aria-pressed={moving} onclick={startMoving} title="GM only: put any construct anywhere at once, not flown">{moving ? "Stop moving" : "Move a construct…"}</button>
        {#if moving}
          <label class="lbl">Move
            <select bind:value={moveWho} data-move-who>{#each moveChoices as c (c.construct)}<option value={c.construct}>{c.name}</option>{/each}</select>
          </label>
        {/if}
      {/if}
    </div>
  {/if}
  {#if !(mode === "to" && where && picture === "map")}
  <svg class="axis" viewBox="0 0 {W} {H}" role="img" aria-label="The system's orbits by size, with the voyage's legs arcing between them">
    <line class="base" x1="16" y1={AXIS_Y} x2={W - 16} y2={AXIS_Y} />
    <text class="scale-note" x={W - 16} y="14" text-anchor="end" data-axis-scale={real ? "real" : "readable"}>{real ? `to scale: ${farAu < 10 ? farAu.toFixed(1) : Math.round(farAu)} AU across` : "by the log of each orbit's size"}</text>
    {#each places.filter((p) => p.belt) as p (p.address)}
      <rect class="belt" x={axis(p.a_au) - 10} y={AXIS_Y - 6} width="20" height="12" rx="6" />
    {/each}
    {#if flightArcs.length}
      {#each flightArcs as a (a.i)}<path class="arc" class:pencil={!a.flown} d={a.d} />{/each}
      {#each flightArcs as a (a.i)}{#if a.ship}<g class="ship-mark" data-flight-ship transform="translate({a.ship.x} {a.ship.y})"><circle r="5" /><title>{party?.name}</title></g>{/if}{/each}
    {:else}
      {#each arcs as a (a.i)}<path class="arc" d={a.d} />{/each}
      {#each later as p, k (k)}
        {#each p.voyage?.legs ?? [] as l, j (j)}
          {@const a = at(l.from)}
          {@const b = at(l.to)}
          {#if a && b}
            {@const x1 = px(a)}
            {@const x2 = px(b)}
            {@const lift = Math.min(120, 24 + Math.abs(x2 - x1) * 0.35)}
            <path class="arc later" d="M {x1} {AXIS_Y} Q {(x1 + x2) / 2} {AXIS_Y - lift * 2} {x2} {AXIS_Y}" />
          {/if}
        {/each}
      {/each}
    {/if}
    {#each places as p, i (p.address)}
      {@const cx = px(p)}
      <g class="place" class:here={p.address === from} class:dest={v && p.address === v.to} class:seen={visited.includes(p.address)}>
        {#if p.fuel.length}<circle class="fuel" cx={cx} cy={AXIS_Y} r="8" />{/if}
        <circle class="dot" cx={cx} cy={AXIS_Y} r={p.address === from || (v && p.address === v.to) ? 5 : 3} />
        {#if v && p.address === v.to}<circle class="goal" cx={cx} cy={AXIS_Y} r="11" />{/if}
        {#if lanes[i] !== null && lanes[i] !== undefined}<text x={cx} y={AXIS_Y + 22 + lanes[i]! * 14} text-anchor="middle" data-label-lane={lanes[i]}>{p.name}</text>{/if}
        <title>{p.name}</title>
        <circle class="hit" role="button" tabindex="-1" aria-label={p.name} data-place={p.address} cx={cx} cy={AXIS_Y} r="12" onclick={() => pick(p.address)} onkeydown={(e) => e.key === "Enter" && pick(p.address)} />
      </g>
    {/each}
  </svg>
  {/if}
  {#if mode === "to" && where}
    <!-- The one place picker (TV20): the destination, the next stop, or where the GM puts a construct. -->
    <PlaceChooser
      {ctx}
      {scene}
      {purpose}
      map={picture === "map"}
      world={purpose === "move" ? moveWorld : to || null}
      worldName={nameOf((purpose === "move" ? moveWorld : to) ?? "")}
      sites={siteSpots}
      placesAsk={purpose === "move" ? moveAsk : !live && computerOn ? placesAsk : null}
      picked={purpose === "move" ? null : placeKey}
      course={purpose !== "move" && computerOn && !live ? (shownCourse?.track ?? null) : null}
      {gm}
      moving={moveName}
      onworld={(a) => (purpose === "move" ? reach.includes(a) && (moveWorld = a) : pickOnMap(a))}
      onplace={pickPlace}
      onmove={moveShip}
    />
  {/if}

  <div class="ledger" data-voyage-ledger>
    {#if flight && fnow && live}
      <!-- The flight under way (TV10): the clock carries the ship; changes by stage, Cancel with what it does now. -->
      <section class="flight" data-flight={flight.id} aria-label="The flight under way">
        <h3>{party?.name}: {flight.course === "hop" ? `hopping on ${nameOf(flight.from)}` : `${nameOf(flight.from)} to ${flight.stops.map(nameOf).join(", then ")}`}</h3>
        <p data-flight-words>{stageWords(flight, fnow, nowS, nameOf)}</p>
        <ol class="strip" aria-label="The flight along time">
          {#each flight.legs as l, i (i)}
            {@const span = Math.max(1, flight.arrive_s - flight.depart_s)}
            <li style:flex-grow={(l.to_s - l.from_s) / span} class:done={nowS >= l.to_s} title="{nameOf(l.from)} to {nameOf(l.to)}: {spanWords(l.to_s - l.leave_s)}">
              <span class="s-wait" style:flex-grow={Math.max(0, l.leave_s - l.from_s)}></span><span class="s-go" style:flex-grow={Math.max(1, l.to_s - l.leave_s)}></span>
              <span class="lab">{nameOf(l.to)}</span>
            </li>
          {/each}
          <span class="now" style:left="{Math.min(100, Math.max(0, ((nowS - flight.depart_s) / Math.max(1, flight.arrive_s - flight.depart_s)) * 100))}%"></span>
        </ol>
        <div class="acts">
          {#if fnow.next && stopLeg}<button type="button" class="go" data-skip onclick={skip}>Skip to arrival at {nameOf(stopLeg.to)}</button>{/if}
          {#if fnow.stage === "waiting"}<button type="button" class="quiet-btn" data-delay aria-expanded={delaying} onclick={() => (delaying = !delaying)}>Delay leaving</button>{/if}
          {#if fnow.stage === "waiting" || fnow.stage === "stopped"}<button type="button" class="quiet-btn" data-change onclick={changeCourse}>Change course</button>{/if}
          {#if gm}<button type="button" class="quiet-btn" data-put-back onclick={putBack} title="GM only: undo the flight, as if it had not left">Cancel and put back</button>{/if}
        </div>
        {#if delaying}
          <p class="delay" data-delay-row>
            <label>Leave <input type="number" min="1" step="1" bind:value={delayDays} data-delay-days /> days later</label>
            <button type="button" class="quiet-btn" data-delay-go onclick={delayLeaving}>Chart again</button>
          </p>
        {/if}
        {#if cancelShown}
          {@const cancel = cancelShown}
          <p class="cancel" data-cancel-row>
            <button type="button" class="quiet-btn" data-cancel onclick={cancelFlight}>Cancel flight</button>
            <span class="risk" data-risk={cancel.risk}>{cancel.risk === "safe" ? "Safe" : cancel.risk === "some" ? "Some risk" : cancel.risk === "high" ? "High risk" : "Deadly"}</span>
            <span class="muted" data-cancel-does>Cancel now: {cancel.does}</span>
          </p>
        {/if}
        {#if !gm}<p class="muted">Changes to the flight go to the GM, under the table's approval rules.</p>{/if}
      </section>
    {/if}
    {#if changeNote}<p class="muted" data-change-note>{changeNote}</p>{/if}
    {#if failed}<p class="warn" data-failed>{failed}</p>{/if}
    {#if busy && !plan}<p class="muted">Charting…</p>{/if}
    {#if landHref && arrived === from && !live}<p data-arrived>{party?.name} is at {arrivedName}. <a href={landHref} data-land-here>Land here</a></p>{/if}
    {#if logged && (arrived === from || live)}<p class="muted" data-logged>{logged}</p>{/if}
    {#if drawn && arrived === from && !live}<p class="muted" data-drawn>{drawn}</p>{/if}
    {#if gm && !live && party && flyingParty && ctx.session.planHop}
      <HopPanel {ctx} {scene} {party} {where} {nowS} gauges={tanksShip ? fuelGauges(tanksShip, () => undefined) : []} onflown={(f, n, notes) => ((logged = loggedWords(n, notes)), ctx.workspace.setParty?.(partyFlying(plain<PartyShip>(party), f, nowS) as typeof party), void readTanks())} />
    {/if}
    {#if !live && computerOn}
      <!-- The place picker and the flight computer (TV20, TV15): a place at the world, then a course to it. -->
      {#if flyNote}<p class="warn" data-fly-note>{flyNote}</p>{/if}
      {#if adrift}<p class="muted" data-adrift>{party?.name} is adrift. These courses to {nameOf(to)} leave from where it is now, at the speed it has.</p>{/if}
      <FlightComputer {ctx} ask={computerAsk} nav={fromScene.nav} {nameOf} starName={scene.subjects.find((x) => x.kind === "star" && !x.orbit)?.label} toName={place && place.kind !== "low_orbit" ? `${place.name}, ${nameOf(to)}` : nameOf(to)} bind:aim mayPick={seatMayFly && !!party && flyingParty} flyingFamily={live ? (flight?.course ?? null) : null} busy={committing} {gm} controls={!!party?.flight_controls} oncontrols={party && ctx.workspace.setParty ? (on) => ctx.workspace.setParty!({ ...plain<PartyShip>(party), flight_controls: on } as typeof party) : undefined} onfly={flyCourse} ondials={(d) => JSON.stringify(d) !== JSON.stringify(dials) && (dials = d)} oncourse={(c) => (shownCourse = c)} />
      {#if !adrift}<h4 class="finder-head">Or plan an itinerary with stops and refuelling</h4>{/if}
    {/if}
    {#if !live}
      {#if plan && !v}
        <h3>No voyage</h3>
        {#each plan.refusals as r, i (i)}<p class="warn" data-refusal>{r}</p>{/each}
      {/if}
      {#if v}
        <h3>{nameOf(v.from)} to {nameOf(v.to)}{#each later as p, k (k)}{#if p.voyage}, then {nameOf(p.voyage.to)}{/if}{/each}</h3>
        {#if leaveFrom_s !== null && leaveFrom_s > nowS}<p class="muted" data-leaves-later>Leaving after {spanWords(leaveFrom_s - nowS)} from now.</p>{/if}
        <dl>
          <dt>Arrives after</dt><dd data-home-time>{daySpanWords(v.home_days)}</dd>
          {#if waited >= 1}<dt>Waiting for windows</dt><dd data-waited>{daySpanWords(waited)}</dd>{/if}
          <dt>Propellant</dt><dd>{v.propellant_t.toFixed(1)} t</dd>
          <dt>Legs</dt><dd>{v.legs.length}, refuelling {v.refuels} time{v.refuels === 1 ? "" : "s"}</dd>
        </dl>
        {#if gm && plan?.power}
          {@const nw = nowhereWords(plan.power)}
          <p class="power" data-power>Power: {powerWords(plan.power)}.</p>
          {#if nw}<p class="power nowhere" data-nowhere title={plan.power.balance.says ?? ""}>{nw}</p>{/if}
        {/if}
        <h4>Legs</h4>
        <ol class="legs">
          {#each v.legs as l, i (i)}
            <li data-leg={l.course ?? l.means}>{l.words}. <span class="muted">Left on arrival: {l.propellant_left_t.toFixed(1)} t.</span></li>
          {/each}
          {#each later as p, k (k)}
            {#each p.voyage?.legs ?? [] as l, i (i)}
              <li data-leg={l.course ?? l.means} data-later-leg={k}>{l.words}. <span class="muted">Left on arrival: {tonnesWords(l.propellant_left_t)}.</span></li>
            {/each}
          {/each}
        </ol>
        {#if mode === "to"}
          <!-- The itinerary (TV10): A to B to C, each stop charted from the one before. -->
          <div class="stops" data-stops={stops.length}>
            {#each stops as st, i (i)}<span class="stop" data-stop={st}>then {nameOf(st)} <button type="button" class="x" aria-label="Drop {nameOf(st)}" onclick={() => dropStop(i)}>×</button></span>{/each}
            <button type="button" class="quiet-btn" data-add-stop aria-pressed={addingStop} onclick={() => ((addingStop = !addingStop), (moving = false))}>{addingStop ? "Pick the next stop on the map" : "Then on to…"}</button>
          </div>
          {#if laterNote}<p class="warn" data-later-note>{laterNote}</p>{/if}
        {/if}
        <button type="button" class="go" data-next disabled={flying || !current} onclick={nextStop}>{flyingParty ? `Fly ${party?.name} there` : mode === "explore" ? "Next stop: go there" : "Arrive there"}</button>
        {#if visited.length > 1}<button type="button" class="quiet-btn" data-restart onclick={restart}>Back to the start</button>{/if}
        {#if flyingParty}<p class="muted">Fly commits the plan: {party?.name} leaves at its window and the campaign's clock carries it there, watched or not.</p>{/if}
        <AtWorld {ctx} ask={atAsk} arriving={arriving} name={v ? nameOf(v.to) : undefined} arrives_t={v?.legs.at(-1)?.propellant_left_t} />
      {/if}
    {/if}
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
  .scale-note {
    font-size: 11px;
    fill: var(--sse-ink-muted);
  }
  .insys {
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
  .seg button[aria-pressed="true"],
  .go {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .go {
    margin: 10px 8px 0 0;
  }
  .quiet-btn {
    margin-top: 10px;
    border-color: var(--sse-rule);
  }
  .pic-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
  }
  .pic-bar .quiet-btn {
    margin: 0;
  }
  .finder-head {
    margin-top: 18px;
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
  .warn {
    color: var(--sse-accent-ink, var(--sse-accent));
    margin: 4px 0;
  }
  .axis {
    width: 100%;
    height: auto;
    border: 1px solid var(--sse-rule);
    background: var(--sse-ground);
    animation: ins-in 0.24s ease-out;
  }
  @keyframes ins-in {
    from {
      opacity: 0;
    }
  }
  .base {
    stroke: var(--sse-rule);
  }
  .belt {
    fill: var(--sse-rule);
    opacity: 0.7;
  }
  .arc {
    fill: none;
    stroke: var(--sse-accent);
    stroke-width: 2;
  }
  .arc.pencil,
  .arc.later {
    stroke-dasharray: 6 4;
  }
  .ship-mark circle {
    fill: var(--sse-ink);
    stroke: var(--sse-ground);
    stroke-width: 2;
  }
  .flight {
    border: 1px solid var(--sse-rule);
    padding: 10px 12px;
    margin-bottom: 10px;
    animation: ins-in 0.24s ease-out;
  }
  .flight p {
    margin: 4px 0;
  }
  .strip {
    position: relative;
    display: flex;
    list-style: none;
    margin: 10px 0 18px;
    padding: 0;
    height: 10px;
  }
  .strip li {
    display: flex;
    position: relative;
    min-width: 8px;
  }
  .strip .s-wait {
    background: repeating-linear-gradient(90deg, var(--sse-rule) 0 3px, transparent 3px 6px);
    height: 2px;
    align-self: center;
  }
  .strip .s-go {
    height: 2px;
    align-self: center;
    background: var(--sse-ink-muted);
  }
  .strip li.done .s-go {
    background: var(--sse-accent);
  }
  .strip .lab {
    position: absolute;
    right: 0;
    top: 10px;
    font-size: 10px;
    color: var(--sse-ink-muted);
    white-space: nowrap;
  }
  .strip .now {
    position: absolute;
    top: -3px;
    width: 2px;
    height: 16px;
    background: var(--sse-accent);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .acts .go,
  .acts .quiet-btn {
    margin: 0;
  }
  .cancel,
  .delay {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .cancel .quiet-btn,
  .delay .quiet-btn {
    margin: 0;
  }
  .delay input {
    font: inherit;
    width: 5em;
    min-height: 30px;
  }
  .risk {
    font-family: var(--sse-font-mono, monospace);
    font-size: 11px;
    padding: 1px 8px;
    border: 1px solid currentColor;
    border-radius: 10px;
  }
  .risk[data-risk="high"],
  .risk[data-risk="deadly"] {
    color: var(--sse-alert);
  }
  .stops {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin-top: 8px;
  }
  .stops .quiet-btn {
    margin: 0;
  }
  .stop {
    font-family: var(--sse-font-mono, monospace);
  }
  .x {
    font: inherit;
    border: 0;
    background: none;
    color: var(--sse-ink-muted);
    cursor: pointer;
    min-width: 24px;
    min-height: 24px;
  }
  .place .dot {
    fill: var(--sse-ink-muted);
  }
  .place.seen .dot {
    fill: var(--sse-ink);
  }
  .place.here .dot {
    fill: var(--sse-accent);
  }
  .place.dest .dot {
    fill: var(--sse-target);
  }
  .place .goal {
    fill: none;
    stroke: var(--sse-target);
    stroke-width: 1.5;
  }
  .place .fuel {
    fill: none;
    stroke: var(--sse-ink);
  }
  .place text {
    fill: var(--sse-ink-muted);
    font-size: 10px;
  }
  .hit {
    fill: transparent;
    cursor: pointer;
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
  .legs {
    margin: 0;
    padding-left: 18px;
  }
  .legs li {
    margin: 0 0 6px;
  }
</style>
