<!--
  Joining craft on a craft's card (AT1; Alex, 27 Dec 2026: "we can attach ships and unattach"): what holds it, a press to
  let it go, or the craft round the same world it can be held by and the place on each. Which way it points is here too,
  since that is how it is turned when it is held or let go. On Explore it only says how things are; Edit and Play write
  it, on the campaign's clock. It is there at once, or comes in over a time (AT3), matching a carrier that turns, and the
  two then turn as one. A carrier with a door (doors.ts) holds it inside, where its own size fits. Where the hulls would touch before the doors meet it says so; it never refuses.
-->
<script lang="ts" module>
  import { CraftModels } from "../../system-chart/src/crafts-here.ts";
  // One set of builds for every card: the same craft is measured once.
  const models = new CraftModels();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import DockRow from "./DockRow.svelte";
  import LineRow from "./LineRow.svelte";
  import PumpRow from "./PumpRow.svelte";
  import { sayNumber, sayText, spanWords, type FormHere, type ShipNow, type StateWay, type ViewSession } from "../../../ui-contract/src/index.ts";
  import { berthOf, dockPlaces, doorOfPort, doorPlaces, wayClear, IN_WAYS, insideOf, insidePort, type DoorPlace, type InWay, type Within, hangingHeading, headingId, HEADINGS, spotsAlong, steadiestWay, usualPlace, WAYS_ROUND, type DockPlace, type SpaceModel, meetingWay } from "../../../renderer/src/index.ts";
  import { comes, endsOf, secondsNow, spinHeading, turnsAlone, usualLine } from "./join.ts";

  let {
    session,
    system,
    ship,
    ships,
    way,
  }: {
    session: ViewSession;
    system: string;
    /** The craft, as `ships_at` has it at the date shown. */
    ship: ShipNow;
    /** Every craft here, to be held by. */
    ships: readonly ShipNow[];
    /** What a press does: on `look` and `ask` nothing is written, so nothing is offered. */
    way: StateWay;
  } = $props();

  const writes = $derived(way === "set" || way === "begin");
  const world = (s: ShipNow) => s.near?.with ?? s.with;
  /** The structures here with docks to hold to (MG1); only the game master's seat is told of them. */
  let forms = $state.raw<readonly FormHere[]>([]);
  $effect(() => {
    const [s, on] = [system, ship.held?.on];
    if (session.seat.authority !== "gm" || (on && ships.some((x) => x.construct === on))) return void (forms = []);
    let live = true;
    void session.builtForms(s).then((r) => live && (forms = r.ok ? r.forms.filter((f) => f.docks?.length) : []));
    return () => (live = false);
  });
  const starDocks = $derived(ship.with === "star" && ship.kind === "orbit" && forms.length > 0);
  const dock = $derived(forms.find((f) => f.address === ship.held?.on));
  const named = (id: string) => {
    const s = ships.find((x) => x.construct === id);
    return s?.name || forms.find((f) => f.address === id)?.label || id.slice(id.lastIndexOf(":") + 1);
  };
  const carries = $derived(ships.filter((s) => s.held?.on === ship.construct));
  /** Is `s` held by this one, however far down? */
  const under = (s: ShipNow): boolean => {
    let at: ShipNow | undefined = s;
    for (let i = 0; at?.held && i < 32; i++) {
      const up: string = at.held.on;
      if (up === ship.construct) return true;
      at = ships.find((x) => x.construct === up);
    }
    return false;
  };
  const near = $derived(!ship.near || ship.held ? [] : ships.filter((s) => s.construct !== ship.construct && s.source === "record" && s.near && world(s) === world(ship) && !under(s)));

  /** What each is built as, in the state it stands in now. */
  const builds = async (ids: string[]) => {
    const c = await session.campaignNow();
    return models.of(session, system, ids, c.ok ? secondsNow(c.at_s) : 0);
  };
  let to = $state("");
  let onId = $state("");
  let byId = $state("");
  let built = $state.raw<{ on: SpaceModel; own: SpaceModel; rooms: DoorPlace[]; within: (Within & { port: string })[]; ons: DockPlace[]; owns: DockPlace[] } | null>(null);
  let unbuilt = $state<string | null>(null);
  $effect(() => {
    if (to && !near.some((s) => s.construct === to)) to = "";
  });
  $effect(() => {
    const [a, b] = [ship.construct, to];
    void moved;
    const chosen = untrack(() => onId);
    built = null;
    unbuilt = null;
    round = null;
    inWay = null;
    if (!b) return;
    let on = true;
    // What is held by it already takes up room behind its doors.
    const there = untrack(() => ships.filter((s) => s.held?.on === b && s.held.berth && s.held.port));
    void builds([a, b, ...there.map((s) => s.construct)]).then((all) => {
      if (!on) return;
      const [own, carrier] = [all.get(a), all.get(b)];
      if (!own || !carrier) return void (unbuilt = named(own ? b : a));
      const [ons, owns] = [dockPlaces(carrier), dockPlaces(own)];
      const rooms = doorPlaces(carrier);
      const within = there.flatMap((s) => ((model) => (model ? [{ model, berth: s.held!.berth!, port: s.held!.port! }] : []))(all.get(s.construct)));
      built = { on: carrier, own, rooms, within, ons, owns };
      byId = usualPlace(owns).id;
      // A free door, else the first free side, else the first free spot along one.
      const free = [...ons, ...spotsAlong(carrier, own, usualPlace(owns))].filter((p) => !taken(b, p.id));
      // An open door it fits right through, or one that opens for it, comes before both.
      const room = rooms.find((p) => p.id === chosen) ?? [...rooms].sort((p, q) => Number(p.shut) - Number(q.shut)).find((p) => (!p.shut || p.visitors) && ((f) => f.fits === "in" && !f.full)(insideOf(carrier, p, own, inRoom(within, p))));
      onId = (room ?? free.find((p) => p.door_m) ?? free.find((p) => p.place === "outside") ?? free[0] ?? usualPlace(ons)).id;
    });
    return () => (on = false);
  });
  /** Those of what a carrier holds that stand behind one of its doors. */
  const inRoom = (all: readonly (Within & { port: string })[], p: DoorPlace) => all.filter((w) => w.port.startsWith(`${p.id}-`));
  const taken = (on: string, id: string) => ships.some((s) => s.held?.on === on && s.held.port === id);
  const by = $derived(built?.owns.find((p) => p.id === byId));
  const ons = $derived(built && by ? [...built.rooms, ...built.ons, ...spotsAlong(built.on, built.own, by)] : (built?.ons ?? []));
  const at = $derived(ons.find((p) => p.id === onId));
  const ROUND: Record<number, string> = { 0: "As it comes", 90: "A quarter round", 180: "Half round", 270: "Three quarters round" };
  /** Which way round it is held, once chosen: until then, beside a carrier that turns, the way that puts both on one axle. */
  let round = $state<number | null>(null);
  const axle = $derived.by(() => {
    const s = ships.find((x) => x.construct === to);
    return built && s && turnsAlone(s, built.on, ships) ? (s.heading?.turn?.axis ?? built.on.pose?.spin?.axis) : undefined;
  });
  const wayRound = $derived(round ?? (!built || !at || !by ? 0 : axle ? steadiestWay(built.on, at, built.own, by, axle as [number, number, number]) : meetingWay(built.on, at, built.own, by)));
  /** The way round it stands behind a door, once chosen: until then, the one that fits best. */
  let inWay = $state<InWay | null>(null);
  const room = $derived(built?.rooms.find((p) => p.id === onId) ?? null);
  const inside = $derived(built && room ? insideOf(built.on, room, built.own, inRoom(built.within, room), inWay) : null);
  /** Behind the door, unless it does not go through or no room is left: then it is held outside, up against it. */
  const goesIn = $derived(!!inside && inside.fits !== "no" && !inside.full);
  const fit = $derived(built && at && by ? (inside && goesIn ? { berth: inside.berth, gap_m: 0 } : berthOf(built.on, at, built.own, by, wayRound)) : null);
  const metres = (m: number) => sayText(m, "length", { class: "ship" });

  let busy = $state(false);
  let note = $state<string | null>(null);
  async function write(does: (at_s: bigint) => Promise<string | null>) {
    busy = true;
    note = null;
    const c = await session.campaignNow();
    note = c.ok ? await does(c.at_s) : c.message;
    busy = false;
  }
  /** How long it takes to come in, minutes; nothing: it is there. On Play it is flown in, on Edit it is put there, until told. */
  let come_min = $state<number | null>(null);
  const comeMin = $derived(come_min ?? (way === "begin" ? 10 : 0));
  const carrier = $derived(ships.find((s) => s.construct === to));
  const far_m = $derived(ship.near && carrier?.near && fit ? Math.hypot(...ship.near.r_m.map((x, i) => x - carrier.near!.r_m[i]!)) : 0);
  /** Counts the doors asked for here, so that the builds are read again. */
  let moved = $state(0);
  /** Just the door it goes in by: the rest of the carrier stays as it is. */
  const moveDoor = (open: boolean) =>
    write(async (now) => {
      if (!room || !session.askDoor) return null;
      const at_s = secondsNow(now);
      const r = await session.askDoor({ address: to, door: room.key, open, at_s });
      if (!r.ok) return r.message;
      if (!r.granted) return r.why ?? null;
      moved++;
      return r.there_s !== undefined && r.there_s > at_s ? `The door is ${open ? "opening" : "shutting"}: ${spanWords(r.there_s - at_s)}.` : null;
    });
  const attach = () =>
    write(async (now) => {
      if (!built || !at || !by || !fit) return null;
      const at_s = secondsNow(now);
      const { on, own } = built;
      const here = await session.shipsAt?.({ at_s, system });
      const holder = (here?.ok ? here.ships.ships.find((s) => s.construct === to) : null) ?? carrier;
      const turns = !!holder && turnsAlone(holder, on, here?.ok ? here.ships.ships : ships);
      const over_s = Math.max(0, comeMin) * 60;
      const [ends, made] = turns ? await Promise.all([endsOf(session, on, own, (m) => models.recipeOf(m), { on: at.id, held: by.id }), usualLine(session)]) : [null, null];
      const steady = hangingHeading(on.across_m);
      const come = over_s > 0 && here?.ok ? comes(here.ships, ship.construct, to, { ship: own, on }, fit.berth, over_s) : null;
      const port = room ? insidePort(room, (id) => taken(to, id) || taken(to, `outside-${id}`)) : at.id;
      const r = await session.attachCraft({
        address: ship.construct, on: to, place: room && !goesIn ? "outside" : at.place, port: room && !goesIn ? `outside-${port}` : port, own_port: by.id, system, at_s,
        berth: come ? { ...fit.berth, come } : fit.berth,
        heading: (turns && holder && spinHeading(holder, on, at_s)) || { of: steady.of, x: steady.x, y: steady.y },
        ...(ends && made ? { ends, made } : {}),
      });
      // A door that opens for visitors does so as it comes, and shuts once it is in. One that stands part out keeps it
      // open, and one that is put inside at once does not go through it.
      if (r.ok && room && goesIn && room.visitors && (over_s > 0 || inside?.fits === "part")) await session.askDoor?.({ address: to, door: room.key, open: true, visitor: ship.construct, ...(inside?.fits === "in" ? { through_s: at_s + over_s } : {}), at_s });
      if (r.ok) to = "";
      return r.ok ? null : r.message;
    });
  /** How hard its springs push it off, m/s; nothing typed is the settings' own. */
  let push = $state<number | null>(null);
  let usual = $state<number | null>(null);
  $effect(() => {
    if (writes && (ship.held || carries.length)) void session.settings(["nav"]).then((r) => (usual = (r.nav as { mounts?: { push_m_s?: number } } | undefined)?.mounts?.push_m_s ?? null));
  });
  /** The door it stands behind opens for it to go, and shuts once it is clear. On Play it waits for the door; on Edit it is out at once. */
  async function openToGo(address: string, at_s: number): Promise<{ at_s: number; waits: string | null }> {
    const held = (address === ship.construct ? ship : ships.find((s) => s.construct === address))?.held;
    const now = { at_s, waits: null };
    if (!held?.port || !held.berth || !session.askDoor) return now;
    const all = await builds([held.on, address]);
    const [on, own] = [all.get(held.on), all.get(address)];
    const door = on && doorOfPort(doorPlaces(on), held.port);
    if (!on || !own || !door?.visitors) return now;
    const ask = { address: held.on, door: door.key, open: true, visitor: address, at_s };
    const opens = await session.askDoor(ask);
    if (!opens.ok || !opens.granted) return now;
    const open_s = opens.there_s ?? at_s;
    const goes_s = way === "begin" ? open_s : at_s;
    const fast = push !== null && push >= 0 ? push : (usual ?? 0);
    // One that is not pushed off stays in the way, and so does the door.
    if (fast > 0) await session.askDoor({ ...ask, through_s: open_s + wayClear(on, door, own, held.berth) / fast });
    return { at_s: goes_s, waits: goes_s > at_s ? `The door is opening. It is let go in ${spanWords(goes_s - at_s)}.` : null };
  }
  const detach = (address: string) =>
    write(async (now) => {
      const goes = await openToGo(address, secondsNow(now));
      const r = await session.detachCraft({ address, ...(push !== null && push >= 0 ? { push_m_s: push } : {}), system, at_s: goes.at_s });
      return r.ok ? goes.waits : r.message;
    });

  /** Set turning by its own thrusters, or stopped, about the line that is its orbit's pole as it stands: a spin keeps that way by itself. */
  let rpm = $state(1);
  let rpm_min = $state(0);
  const spin = () =>
    write(async (now) => {
      const at_s = secondsNow(now);
      const here = await session.shipsAt?.({ at_s, system });
      const s = (here?.ok ? here.ships.ships.find((x) => x.construct === ship.construct) : null) ?? ship;
      const m = (await builds([ship.construct])).get(ship.construct);
      const h = m ? spinHeading(s, m, at_s) : null;
      const still = h ?? (s.heading ? null : hangingHeading(m?.across_m ?? [3, 2, 1]));
      const r = await session.pointCraft({
        address: ship.construct, rpm, over_s: Math.max(0, rpm_min) * 60, at_s,
        ...(still ? { heading: { of: still.of, x: still.x, y: still.y } } : {}),
        ...(h?.turn ? { from_rpm: h.turn.hz * 60, axis: h.turn.axis } : {}),
      });
      return r.ok ? null : r.message;
    });

  const heading = $derived(ship.heading ? (headingId(ship.heading) ?? "own") : "hangs");
  const point = (id: string) =>
    write(async (now) => {
      let value = HEADINGS.find((h) => h.id === id)?.heading;
      if (id === "hangs") {
        const m = (await builds([ship.construct])).get(ship.construct);
        value = hangingHeading(m?.across_m ?? [3, 2, 1]);
      }
      if (!value) return null;
      const r = await session.pointCraft({ address: ship.construct, heading: { of: value.of, x: value.x, y: value.y }, at_s: secondsNow(now) });
      return r.ok ? null : r.message;
    });
</script>

{#if !ship.broken && (ship.near || ship.held || starDocks)}
  <section class="attach" aria-label="What it is attached to" data-craft-held={ship.held?.on ?? ""}>
    {#if ship.held}
      {@const on = ship.held.on}
      {@const left = ship.held.come?.left_s ?? 0}
      <p><span class="lbl">{left > 0 ? "Coming in to" : "Attached to"}</span> <b>{named(on)}</b>{#if dock}<span data-held-dock={ship.held.port}>{dock.docks?.find((d) => d.id === ship.held?.port)?.name}</span>{/if}{#if left > 0}<span class="muted" data-coming={left}>{sayText(left, "time")} to go</span>{/if}{#if writes} <button type="button" disabled={busy} onclick={() => detach(ship.construct)} data-detach={ship.construct}>{left > 0 ? "Call it off" : "Detach"}</button>{/if}</p>
      {#if !(left > 0) && !dock}<LineRow {session} {system} held={ship} on={ships.find((s) => s.construct === on)} {builds} recipeOf={(m) => models.recipeOf(m)} {writes} />{/if}
      {@const carrier = ships.find((s) => s.construct === on)}
      {#if writes && carrier && !(left > 0)}<PumpRow {session} {system} held={ship} on={carrier} />{/if}
    {:else}
      {#if writes}
        <p><label><span class="lbl">Points</span>
          <select disabled={busy} value={heading} onchange={(e) => point(e.currentTarget.value)} data-heading>
            <option value="hangs">Hanging, long side to the world</option>
            {#each HEADINGS as h (h.id)}<option value={h.id}>{h.label}</option>{/each}
            {#if heading === "own"}<option value="own">{ship.heading?.turn ? "Turning, as it was let go" : "As it was let go"}</option>{/if}
          </select></label></p>
        <p>
          <label><span class="lbl">Turns a minute</span> <input type="number" min="0" step="any" bind:value={rpm} data-spin /></label>
          <label><span class="lbl">over</span> <input type="number" min="0" step="any" bind:value={rpm_min} data-spin-min /> min</label>
          <button type="button" disabled={busy || !(rpm >= 0)} onclick={spin} data-spin-go>{rpm === 0 ? "Stop the turn" : "Turn"}</button>
          {#if ship.heading?.turn}<span class="muted" data-spinning={ship.heading.turn.hz * 60}>Now {sayNumber((ship.heading.turn.over_s ? (ship.heading.turn.from_hz ?? 0) : ship.heading.turn.hz) * 60, 3)}</span>{/if}
        </p>
      {/if}
      {#if writes && near.length}
        <p><label><span class="lbl">Attach to</span>
          <select bind:value={to} data-attach-to>
            <option value="">Nothing</option>
            {#each near as s (s.construct)}<option value={s.construct}>{s.name || s.construct}</option>{/each}
          </select></label></p>
        {#if built}
          <p><label><span class="lbl">At its</span>
            <select bind:value={onId} data-attach-at>{#each ons as p (p.id)}<option value={p.id} disabled={taken(to, p.id)}>{p.label}{taken(to, p.id) ? " (in use)" : ""}</option>{/each}</select></label></p>
          <p><label><span class="lbl">By this one's</span>
            <select bind:value={byId} data-attach-by>{#each built.owns as p (p.id)}<option value={p.id}>{p.label}</option>{/each}</select></label>
            {#if room && goesIn}<label><span class="lbl">Stands</span>
              <select value={inside?.way} onchange={(e) => (inWay = e.currentTarget.value as InWay)} data-attach-in-way>{#each Object.entries(IN_WAYS) as [w, name] (w)}<option value={w}>{name}</option>{/each}</select></label>
            {:else}<label><span class="lbl">Turned</span>
              <select value={wayRound} onchange={(e) => (round = Number(e.currentTarget.value))} data-attach-round>{#each WAYS_ROUND as w (w)}<option value={w}>{ROUND[w]}</option>{/each}</select></label>{/if}
            <label><span class="lbl">over</span> <input type="number" min="0" step="any" value={comeMin} oninput={(e) => (come_min = Math.max(0, e.currentTarget.valueAsNumber || 0))} data-attach-min /> min</label>
            <button type="button" disabled={busy || !fit} onclick={attach} data-attach>Attach</button></p>
          {#if comeMin > 0 && far_m > 0}<p class="muted" data-attach-way>It has {sayText(far_m, "length", { class: "ship" })} to come, at {sayText(far_m / (comeMin * 60), "speed", { class: "ship" })} on the whole.</p>{/if}
          {#if room && inside}<p class="muted" data-attach-inside={inside.full && inside.fits !== "no" ? "full" : inside.fits}>
            {#if inside.fits === "no"}Too big for the door: it wants {metres(inside.wants_m[0])} by {metres(inside.wants_m[1])}, and the door is {metres(room.clear_m[0])} by {metres(room.clear_m[1])}. It would be held outside, against it.
            {:else if inside.full}No room is left inside. It would be held outside, against the door.
            {:else if inside.fits === "part"}It goes through the door and stands {metres(inside.out_m)} out of it, so the door cannot shut.
            {:else}It fits inside. It wants {metres(inside.wants_m[0])} by {metres(inside.wants_m[1])}, and the door is {metres(room.clear_m[0])} by {metres(room.clear_m[1])}.{/if}
            {#if goesIn}{#if room.shut}The door is shut now{!room.visitors ? " and is kept shut" : inside.fits === "part" ? " and opens for it" : comeMin > 0 ? ", opens as it comes and shuts after it" : ""}.{/if}
            {#if session.askDoor && !(inside.fits === "part" && !room.shut && inRoom(built?.within ?? [], room).length)}<button type="button" disabled={busy} onclick={() => moveDoor(room.shut)} data-attach-door={room.shut ? "shut" : "open"}>{room.shut ? "Open it now" : "Shut it"}</button>{/if}{/if}</p>{/if}
          {#if fit && fit.gap_m > 0.3}<p class="muted" data-attach-gap>Their hulls touch before the doors meet, so it is held {sayText(fit.gap_m, "length", { class: "ship" })} off.</p>{/if}
        {:else if unbuilt}<p class="muted">{unbuilt} has no build to measure. Give it a design first.</p>{/if}
      {/if}
      {#if writes && ship.kind !== "course"}<DockRow {forms} world={world(ship)} puts={way === "set"} {busy} onhold={(on, port) => write(async (now) => {
        const r = await session.attachCraft({ address: ship.construct, on, place: "outside", port, system, at_s: secondsNow(now) });
        return r.ok ? null : r.message;
      })} />{/if}
    {/if}
    {#each carries as c (c.construct)}
      <p><span class="lbl">Holds</span> <b>{c.name || c.construct}</b>{#if (c.held?.come?.left_s ?? 0) > 0}<span class="muted">coming in, {sayText(c.held!.come!.left_s, "time")} to go</span>{/if}{#if writes} <button type="button" disabled={busy} onclick={() => detach(c.construct)} data-detach={c.construct}>Detach</button>{/if}</p>
      {#snippet line()}<LineRow {session} {system} held={c} on={ship} {builds} recipeOf={(m) => models.recipeOf(m)} {writes} />{/snippet}
      {#if !ship.held && !((c.held?.come?.left_s ?? 0) > 0)}
        <!-- With several held, each one's line is a press away, unless it has one out. -->
        {#if carries.length > 1 && !c.held?.line}{#if writes}<details><summary>Let it out on a line</summary>{@render line()}</details>{/if}{:else}{@render line()}{/if}
      {/if}
      {#if writes && !((c.held?.come?.left_s ?? 0) > 0)}<PumpRow {session} {system} held={c} on={ship} />{/if}
    {/each}
    {#if writes && [ship, ...carries].some((s) => s.held && !s.held.come && !((s.held.line?.figures.line_m ?? 0) > 0))}
      <details><summary>Push on letting go</summary>
        <p><label><input type="number" min="0" step="any" bind:value={push} placeholder={usual === null ? "" : String(usual)} aria-label="Push on letting go, metres a second" data-detach-push /> metres a second</label></p>
      </details>
    {/if}
    {#if note}<p class="muted" aria-live="polite" data-attach-note>{note}</p>{/if}
  </section>
{/if}

<style>
  .attach { display: grid; gap: 6px; margin: 8px 0; }
  p { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  label { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
  .lbl { color: var(--sse-ink-muted); }
  .muted { color: var(--sse-ink-muted); font-size: 12px; }
  summary { color: var(--sse-ink-muted); font-size: 12px; cursor: pointer; }
  input { width: 64px; }
  select, input { font: inherit; font-size: 13px; color: inherit; background: transparent; border: 1px solid var(--sse-rule); border-radius: 6px; padding: 4px 6px; max-width: 100%; }
  button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--sse-accent); }
  button:disabled { opacity: 0.5; }
</style>
