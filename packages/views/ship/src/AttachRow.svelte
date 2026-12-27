<!--
  Joining craft on a craft's card (AT1; Alex, 27 Dec 2026: "we can attach ships and unattach"): what holds it, a press to
  let it go, or the craft round the same world it can be held by and the place on each. Which way it points is here too,
  since that is how it is turned when it is held or let go. On Explore it only says how things are; Edit and Play write
  it, on the campaign's clock. Where the hulls would touch before the doors meet it says so; it never refuses.
-->
<script lang="ts" module>
  import { CraftModels } from "../../system-chart/src/crafts-here.ts";
  // One set of builds for every card: the same craft is measured once.
  const models = new CraftModels();
</script>

<script lang="ts">
  import LineRow from "./LineRow.svelte";
  import { sayText, secondsToYears, sincePresent, type Json, type ShipNow, type StateWay, type ViewSession } from "../../../ui-contract/src/index.ts";
  import { berthOf, dockPlaces, hangingHeading, headingId, HEADINGS, usualPlace, type DockPlace, type SpaceModel } from "../../../renderer/src/index.ts";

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
  const named = (id: string) => {
    const s = ships.find((x) => x.construct === id);
    return s?.name || id.slice(id.lastIndexOf(":") + 1);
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
    return models.of(session, system, ids, c.ok ? Number(sincePresent(c.at_s)) : 0);
  };
  let to = $state("");
  let onId = $state("");
  let byId = $state("");
  let built = $state.raw<{ on: SpaceModel; own: SpaceModel; ons: DockPlace[]; owns: DockPlace[] } | null>(null);
  let unbuilt = $state<string | null>(null);
  $effect(() => {
    if (to && !near.some((s) => s.construct === to)) to = "";
  });
  $effect(() => {
    const [a, b] = [ship.construct, to];
    built = null;
    unbuilt = null;
    if (!b) return;
    let on = true;
    void builds([a, b]).then((all) => {
      if (!on) return;
      const [own, carrier] = [all.get(a), all.get(b)];
      if (!own || !carrier) return void (unbuilt = named(own ? b : a));
      const [ons, owns] = [dockPlaces(carrier), dockPlaces(own)];
      built = { on: carrier, own, ons, owns };
      onId = usualPlace(ons.filter((p) => !taken(b, p.id)).length ? ons.filter((p) => !taken(b, p.id)) : ons).id;
      byId = usualPlace(owns).id;
    });
    return () => (on = false);
  });
  const taken = (on: string, id: string) => ships.some((s) => s.held?.on === on && s.held.port === id);
  const at = $derived(built?.ons.find((p) => p.id === onId));
  const by = $derived(built?.owns.find((p) => p.id === byId));
  const fit = $derived(built && at && by ? berthOf(built.on, at, built.own, by) : null);

  let busy = $state(false);
  let note = $state<string | null>(null);
  async function write(does: (at_s: bigint) => Promise<string | null>) {
    busy = true;
    note = null;
    const c = await session.campaignNow();
    note = c.ok ? await does(c.at_s) : c.message;
    busy = false;
  }
  const attach = () =>
    write(async (now) => {
      if (!built || !at || !by || !fit) return null;
      const r = await session.attachCraft({ address: ship.construct, on: to, place: at.place, port: at.id, own_port: by.id, berth: fit.berth, heading: hangingHeading(built.on.across_m), system, at_s: Number(sincePresent(now)) });
      if (r.ok) to = "";
      return r.ok ? null : r.message;
    });
  /** How hard its springs push it off, m/s; nothing typed is the settings' own. */
  let push = $state<number | null>(null);
  let usual = $state<number | null>(null);
  $effect(() => {
    if (writes && (ship.held || carries.length)) void session.settings(["nav"]).then((r) => (usual = (r.nav as { mounts?: { push_m_s?: number } } | undefined)?.mounts?.push_m_s ?? null));
  });
  const detach = (address: string) =>
    write(async (now) => {
      const r = await session.detachCraft({ address, ...(push !== null && push >= 0 ? { push_m_s: push } : {}), system, at_s: Number(sincePresent(now)) });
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
      const r = await session.send({ kind: "set_value", address: ship.construct, field: "construct.heading", value: value as unknown as Json, at_yr: secondsToYears(now) });
      return r.status === "applied" ? null : r.status === "refused" ? r.reason : r.status === "pending" ? "Sent to the game master." : r.message;
    });
</script>

{#if ship.near || ship.held}
  <section class="attach" aria-label="What it is attached to" data-craft-held={ship.held?.on ?? ""}>
    {#if ship.held}
      {@const on = ship.held.on}
      <p><span class="lbl">Attached to</span> <b>{named(on)}</b>{#if writes} <button type="button" disabled={busy} onclick={() => detach(ship.construct)} data-detach={ship.construct}>Detach</button>{/if}</p>
      <LineRow {session} {system} held={ship} on={ships.find((s) => s.construct === on)} {builds} recipeOf={(m) => models.recipeOf(m)} {writes} />
    {:else}
      {#if writes}
        <p><label><span class="lbl">Points</span>
          <select disabled={busy} value={heading} onchange={(e) => point(e.currentTarget.value)} data-heading>
            <option value="hangs">Hanging, long side to the world</option>
            {#each HEADINGS as h (h.id)}<option value={h.id}>{h.label}</option>{/each}
            {#if heading === "own"}<option value="own">{ship.heading?.turn ? "Turning, as it was let go" : "As it was let go"}</option>{/if}
          </select></label></p>
      {/if}
      {#if writes && near.length}
        <p><label><span class="lbl">Attach to</span>
          <select bind:value={to} data-attach-to>
            <option value="">Nothing</option>
            {#each near as s (s.construct)}<option value={s.construct}>{s.name || s.construct}</option>{/each}
          </select></label></p>
        {#if built}
          <p><label><span class="lbl">At its</span>
            <select bind:value={onId} data-attach-at>{#each built.ons as p (p.id)}<option value={p.id} disabled={taken(to, p.id)}>{p.label}{taken(to, p.id) ? " (in use)" : ""}</option>{/each}</select></label></p>
          <p><label><span class="lbl">By this one's</span>
            <select bind:value={byId} data-attach-by>{#each built.owns as p (p.id)}<option value={p.id}>{p.label}</option>{/each}</select></label>
            <button type="button" disabled={busy || !fit} onclick={attach} data-attach>Attach</button></p>
          {#if fit && fit.gap_m > 0.3}<p class="muted" data-attach-gap>Their hulls touch before the doors meet, so it is held {sayText(fit.gap_m, "length", { class: "ship" })} off.</p>{/if}
        {:else if unbuilt}<p class="muted">{unbuilt} has no build to measure. Give it a design first.</p>{/if}
      {/if}
    {/if}
    {#each carries as c (c.construct)}
      <p><span class="lbl">Holds</span> <b>{c.name || c.construct}</b>{#if writes} <button type="button" disabled={busy} onclick={() => detach(c.construct)} data-detach={c.construct}>Detach</button>{/if}</p>
      {#if !ship.held}<LineRow {session} {system} held={c} on={ship} {builds} recipeOf={(m) => models.recipeOf(m)} {writes} />{/if}
    {/each}
    {#if writes && [ship, ...carries].some((s) => s.held && !((s.held.line?.figures.line_m ?? 0) > 0))}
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
  select, input { font: inherit; font-size: 13px; color: inherit; background: var(--sse-paper, transparent); border: 1px solid var(--sse-rule); border-radius: 6px; padding: 4px 6px; max-width: 100%; }
  button { font: inherit; font-size: 13px; color: inherit; background: none; border: 1px solid var(--sse-rule); border-radius: 999px; padding: 5px 12px; cursor: pointer; }
  button:hover:not(:disabled) { border-color: var(--sse-accent); }
  button:disabled { opacity: 0.5; }
</style>
