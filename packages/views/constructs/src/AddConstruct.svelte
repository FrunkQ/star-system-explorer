<!--
  A construct put by hand (parity P5a, CP1, CP2): a stock ship, station or site from the stacked packs' templates, or
  anything built to a design the Shipyard or a pack holds, where the GM dropped the chart's ghost, stood on the ground,
  or chose on Edit the system. The kernel makes it (`create`) and one flight-log piece puts it there: a circular orbit
  round the star or above a world, or a spot on a world's ground, where it stands at a place on the world's map (one
  already there, or a new one named after it). It can lie there a wreck, and a press can scatter several. Close enough
  is the aim: its distance, height or spot can be typed here, and it flies anywhere after from Voyage. Every template,
  kind and word comes from the packs.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import BaseMaker from "./BaseMaker.svelte";
  import FormMaker from "./FormMaker.svelte";
  import WhoKnows from "./WhoKnows.svelte";
  import Afloat from "./Afloat.svelte";
  import { DOCKED_T } from "./afloat-docks.ts";
  import { plainJson } from "./put-base.ts";
  import { byKind, firstHeightKm, GROUND_KINDS, kindOfDesign, orbitSet, packDesigns, packGroups, placeWords, PLACED_IS_KNOWN, poisFromPlaces, PRESENT_S, putConstructs, readPartsFile, sayNumber, scatterSpots, SCATTER_MOST, sincePresent, spotBeside, systemOfPlace, templatesFor, type BaseSums, type ConstructPlace, type DesignGroup, keptSet, type KeptSet, type ShipDesign, type ConstructTemplate, type GroundSpot, type Json, type MadeFrom, type PointOfInterest, type ViewSession, type Workspace, type PartsPalette } from "../../../ui-contract/src/index.ts";
  import { aloftWords, comesToBases, hungUnder, settleSet, type BuildRecipe, withSizes } from "../../../renderer/src/index.ts";

  let {
    session,
    workspace,
    place: start,
    star,
    starAt = "",
    onadded,
    oncancel,
  }: {
    session: ViewSession;
    workspace: Workspace;
    /** Where it goes, as dropped: round the star at a distance, or at a world. */
    place: ConstructPlace;
    /** The star's name, for the words. */
    star: string;
    /** The star's address, for what goes right round it. */
    starAt?: string;
    /** `secret`: only the game master knows of it as yet. */
    onadded: (address: string, words: string, secret?: boolean) => void;
    oncancel?: () => void;
  } = $props();

  /** Pick something made already, or have one laid out for so many people (BM1). */
  let making = $state<false | "base" | "mega">(false);
  const megaAt = $derived(start.around === "world" ? start.world : starAt);
  let templates = $state<ConstructTemplate[] | null>(null);
  let failed = $state<string | null>(null);
  $effect(() => {
    untrack(() => session)
      .templates?.()
      .then((t) => (t.ok ? (templates = t.templates) : (failed = t.message)));
  });
  const setOf = (d: Pick<ShipDesign, "compound">) => {
    const k = keptSet(d);
    return k?.set.length ? { set: k } : {};
  };
  // The designs a thing here can be built to: the campaign's own, then its packs'.
  let palette: PartsPalette | null = null;
  let groupsKept = $state.raw<{ pack: string; group: DesignGroup }[]>([]);
  let designs = $state.raw<{ id: string; label: string; about: string; kind: string; pack: string; set?: KeptSet; build?: BuildRecipe }[]>([]);
  const buildIn = (d: Pick<ShipDesign, "made">) => {
    const build = (d.made as { build?: BuildRecipe } | undefined)?.build;
    return build?.parts?.length ? { build } : {};
  };
  $effect(() => {
    const s = untrack(() => session);
    void Promise.all([s.designs?.() ?? Promise.resolve({ ok: false as const }), readPartsFile()]).then(([r, file]) => {
      const own = r.ok ? r.designs.map((d) => ({ id: d.id, label: d.name || d.design.name || d.id, about: d.design.about ?? "", kind: kindOfDesign(d.design.class), pack: "your Shipyard", ...setOf(d.design), ...buildIn(d.design) })) : [];
      const theirs = [...packDesigns(s.stack().base), ...(file?.designs ?? []).map((design) => ({ pack: "the parts pack", design }))].map(({ pack, design: d }) => ({ id: d.id, label: d.name || d.id, about: d.about ?? "", kind: kindOfDesign(d.class), pack, ...setOf(d), ...buildIn(d) }));
      palette = file?.palette ?? null;
      groupsKept = [...packGroups(s.stack().base), ...(file?.groups ?? []).map((group) => ({ pack: "the parts pack", group }))];
      const seen = new Set<string>();
      designs = [...own, ...theirs].filter((d) => !seen.has(d.id) && seen.add(d.id));
    });
  });
  // The distance, height or spot, typed exactly or left where it was dropped.
  const world = untrack(() => (start.around === "world" ? start : null));
  let a_au = $state(untrack(() => (start.around === "star" ? start.a_au : 1)));
  let height_km = $state(untrack(() => (world ? world.height_km || firstHeightKm(world.radius_m) : 0)));
  let down = $state(!!world?.ground);
  let lat = $state(world?.ground?.lat_deg ?? 0);
  let lon = $state(world?.ground?.lon_deg ?? 0);
  // The places already marked on this world: a thing put at one joins it, some way off its middle if the GM likes.
  let marked = $state.raw<PointOfInterest[]>([]);
  let at = $state(world?.ground?.place ?? "");
  let east = $state(0);
  let north = $state(0);
  /** Which way a vehicle's nose points, degrees clockwise from north; empty, any way. */
  let faces = $state<number | null>(null);
  $effect(() => {
    const system = world ? systemOfPlace(world.world) : null;
    if (!world || !system) return;
    void untrack(() => session)
      .resolvedSystem(system)
      .then((r) => r.ok && (marked = poisFromPlaces(r.result.facts as Record<string, Record<string, Json>>, world.world)));
  });
  let wrecked = $state(false);
  let cause = $state("");
  let many = $state(1);
  let spread_km = $state(2);

  const split = $derived(templates ? templatesFor(templates, start) : { offered: [], needWorld: [] });
  const groups = $derived(byKind(split.offered));
  // A vehicle only goes on a world's ground, so round a star none is offered.
  const isVehicle = (d: { kind: string }) => d.kind === "vehicle";
  // Asked for on the ground they come first; from orbit, after the ships.
  const built = $derived.by(() => {
    const drives = { words: "Ground vehicles", list: world ? designs.filter(isVehicle) : [] };
    const others = { words: "Built to a design", list: designs.filter((d) => !isVehicle(d)) };
    return (start.around === "world" && start.ground ? [drives, others] : [others, drives]).filter((g) => g.list.length);
  });
  let choice = $state<string | null>(null);
  // Several designs in one press, all of them known here (a landing pad, the base it serves and its plant).
  const sets = $derived(groupsKept.filter(({ group: g }) => (world || g.things.every((t) => t.height_km !== undefined)) && g.things.every((t) => designs.some((d) => d.id === t.design))));
  const chosen = $derived.by((): { label: string; pack: string; ground: boolean; from: MadeFrom; set?: DesignGroup; stands?: KeptSet; vehicle?: true } | null => {
    const s = sets.find((x) => `g:${x.group.id}` === choice);
    if (s) return { label: s.group.name, pack: s.pack, ground: s.group.things.some((t) => t.height_km === undefined), from: madeOf(s.group.things[0]!.design), set: s.group };
    const t = split.offered.find((x) => `t:${x.id}` === choice);
    if (t) return { label: t.label, pack: t.pack, ground: GROUND_KINDS.includes(t.kind), from: { template: t.id } };
    const d = designs.find((x) => `d:${x.id}` === choice);
    return d ? { label: d.label, pack: d.pack, ground: !!d.set || isVehicle(d), from: { design: { id: d.id, kind: d.kind, label: d.label } }, ...(d.set ? { stands: d.set } : {}), ...(isVehicle(d) ? { vehicle: true as const } : {}) } : null;
  });
  function madeOf(id: string): MadeFrom {
    const d = designs.find((x) => x.id === id)!;
    return { design: { id: d.id, kind: d.kind, label: d.label } };
  }
  /** On the ground: asked for, or a pack's site, which has nowhere else to sit. */
  const orbiting = $derived(!!chosen?.set && !chosen.ground);
  const ground = $derived(!!world && !orbiting && (down || !!chosen?.ground));
  // ── Afloat (DV2): anything with a build, hung under an envelope as big as its own weight and its docked ships take there ──
  let floats = $state(false);
  let bar = $state(0);
  let deep_lat = $state(untrack(() => world?.ground?.lat_deg ?? 0));
  let docks_t = $state(DOCKED_T);
  let sums = $state.raw<BaseSums | null>(null);
  let sinks = $state<string | null>(null);
  const hangs = $derived.by(() => {
    const d = world && !ground && !orbiting && !chosen?.stands ? designs.find((x) => `d:${x.id}` === choice) : undefined;
    return d?.build ? { id: d.id, label: d.label, kind: d.kind, build: d.build } : null;
  });
  const afloat = $derived(floats && !!hangs);
  let weighing = 0;
  $effect(() => {
    const [h, w, b, l, t] = [afloat ? hangs : null, world, bar, Math.max(-89, Math.min(89, Number(deep_lat) || 0)), Math.max(0, Number(docks_t) || 0)];
    const n = ++weighing;
    sinks = null;
    if (!h || !w) return void (sums = null);
    void untrack(async () => {
      const own = await session.shipSums({ design: h.id });
      const r = own.ok ? await session.baseSums({ population: 0, world: w.world, aloft_bar: b, latitude_deg: l, hangs_t: own.sums.record.wet_t, docks_t: t }) : own;
      if (n !== weighing) return;
      if (r.ok && "sums" in r) sums = r.sums as BaseSums;
      else ((sums = null), (sinks = "message" in r ? r.message : "nothing says what it weighs"));
    });
  });
  const spot = $derived.by((): GroundSpot => {
    const p = marked.find((x) => x.address === at);
    const turned = chosen?.vehicle && typeof faces === "number" ? { faces_deg: ((faces % 360) + 360) % 360 } : {};
    if (!p || !world) return { lat_deg: Math.max(-90, Math.min(90, Number(lat) || 0)), lon_deg: Number(lon) || 0, ...turned };
    return { ...spotBeside({ lat_deg: p.lat_deg, lon_deg: p.lon_deg }, world.radius_m, Number(east) || 0, Number(north) || 0), place: p.address!, ...turned };
  });
  const place = $derived<ConstructPlace>(start.around === "star" ? { ...start, a_au: Number(a_au) || start.a_au } : { ...start, height_km: Math.max(0, Number(height_km) || 0), ground: ground ? spot : undefined, ...(afloat && sums?.aloft ? { aloft: { p_bar: sums.aloft.p_bar, z_m: sums.aloft.z_m, lat_deg: Math.max(-89, Math.min(89, Number(deep_lat) || 0)), lon_deg: start.ground?.lon_deg ?? ((start.angle_deg + 540) % 360) - 180, drift_deg_day: sums.aloft.drift_deg_day, envelope: { docks_kg: Math.max(0, Number(docks_t) || 0) * 1000, ...(sums.lift ? { fill: sums.lift.fill } : {}), ...(sums.lift?.radius_m ? { radius_m: sums.lift.radius_m } : {}) }, ...(sums.lift?.implausible ? { implausible: sums.lift.implausible } : {}) } } : {}) });
  let name = $state("");
  let known = $state(PLACED_IS_KNOWN);
  let busy = $state(false);
  let problem = $state<string | null>(null);
  const au = (a: number) => `${sayNumber(a, 3)} AU`;

  async function add() {
    if (!chosen || !session.createFrom || (afloat && !sums)) return;
    busy = true;
    problem = null;
    const now = await session.campaignNow();
    // Put there from the date the chart shows (the ruler's stroke), else from the campaign's now. On the flight door's
    // axis: seconds from the universe's present (TP2).
    const at_s = sincePresent(workspace.time?.view_s ?? (now.ok ? now.at_s : PRESENT_S));
    const label = name.trim() || chosen.label;
    const spots: ConstructPlace[] = !chosen.set && !chosen.stands && place.around === "world" && place.ground ? scatterSpots(place.ground, place.radius_m, Math.max(0, Number(spread_km) || 0) * 1000, Number(many) || 1, `${place.world}/${label}`).map((g) => ({ ...place, ground: g })) : [place];
    const on = place.around === "world" && place.ground ? { ...place, ground: place.ground } : null;
    // A set whose things belong by a river or among hills is taken there first (settle-set.ts); the rest stands as it says.
    const system = world ? systemOfPlace(world.world) : null;
    const settled = chosen.set && on && system ? await settleSet(session, system, on.world, on.radius_m, on.ground, chosen.set) : null;
    const moved = !!settled?.spots[0] && (settled.spots[0].lat_deg !== on!.ground.lat_deg || settled.spots[0].lon_deg !== on!.ground.lon_deg);
    const high = chosen.set ? orbitSet(chosen.set.things, place) : null;
    const set = high
      ? chosen.set!.things.map((t, i) => ({ from: madeOf(t.design), name: name.trim() ? `${label} ${t.name}` : t.name, at: high[i]! }))
      : settled && on
        ? chosen.set!.things.map((t, i) => {
            const spot = settled.spots[i];
            return { from: madeOf(t.design), name: `${label} ${t.name}`, at: i === 0 && !moved ? on : spot ? { ...on, ground: spot } : { ...on, height_km: t.height_km!, ground: undefined }, ...(t.wrecked !== undefined ? { wrecked: t.wrecked } : {}), ...(t.gm_only ? { gm_only: true } : {}) };
          })
        : chosen.stands && on ? [{ from: chosen.from, name: label, at: on }, ...chosen.stands.set.map((t) => ({ from: { design: { id: `${label}-${t.id}`, kind: "site", label: t.name, made: plainJson(withSizes({ build: t.build }, palette)) } }, name: `${label} ${t.name}`, at: { ...on, ground: spotBeside({ lat_deg: on.ground.lat_deg, lon_deg: on.ground.lon_deg }, on.radius_m, t.east_m, t.north_m) } }))] : null;
    // Whoever lives there has something to drive, and a dock where there is a shore (WC1).
    const down = !on || high ? [] : set ? set.flatMap((s) => (s.at.around === "world" && s.at.ground && !("gm_only" in s) ? [{ name: s.name, design: "design" in s.from ? s.from.design.id : "", at: s.at.ground, ...("design" in s.from && s.from.design.made ? { made: (s.from.design.made as unknown as { build: BuildRecipe }).build } : {}) }] : [])) : spots.length === 1 && "design" in chosen.from && !chosen.vehicle ? [{ name: label, design: chosen.from.design.id, at: on.ground }] : [];
    const came = down.length ? await comesToBases(session, on!, down, settled?.works.map((w) => w.shape)).catch(() => []) : [];
    const all = came.length ? [...(set ?? [{ from: chosen.from, name: label, at: on! }]), ...came] : set;
    const r = await putConstructs(session, workspace, {
      name: label,
      ...(all ? { set: all, one_place: !!chosen.stands || !set } : { from: afloat && hangs ? { design: { id: `${hangs.id}-afloat`, kind: "station", label, made: plainJson({ build: { ...hungUnder(hangs.build, sums?.lift), name: label } }) } } : chosen.from, at: spots }),
      ...(settled?.works.length && on ? { works: settled.works.map((w) => ({ ...w, world: on.world, name: `${label} ${w.name}` })) } : {}),
      since_present_s: at_s,
      players_know: known,
      ...(ground && wrecked ? { wrecked: cause.trim() } : {}),
      taken: new Set(marked.map((p) => p.id.replace(/^@/, ""))),
    });
    busy = false;
    const words = `${spots.length > 1 ? `${spots.length} of ${label}` : label} ${placeWords(high?.[0] ?? place, star, au)}${settled?.says.length ? `, ${settled.says.join("; ")}` : ""}`;
    if (!r.ok) return void (problem = r.made.length ? `${words}: not all of it was put there: ${r.message}. Undo takes back what was.` : r.message);
    // A set taken somewhere better than the spot pressed is landed at where its first thing (its pad) went.
    const first = moved && !chosen.set!.things[0]!.gm_only ? settled!.spots[0]! : null;
    if (first) workspace.landing_site = { body: on!.world, lat_deg: Math.round(first.lat_deg * 1e5) / 1e5, lon_deg: Math.round(first.lon_deg * 1e5) / 1e5, next: `${label} ${chosen.set!.things[0]!.name}` };
    onadded(r.made[0]!, words, !known);
  }
</script>

<section class="addc" aria-label="Add a ship, station, site or vehicle" data-add-construct>
  <h3>Put a ship, station{world ? ", site or vehicle" : " or site"} {place.around === "world" ? `at ${place.label}` : `round ${star}`}</h3>
  <div class="row" role="group" aria-label="How">
    <button type="button" class="how" aria-pressed={!making} onclick={() => (making = false)} data-construct-pick>Pick one</button>
    <button type="button" class="how" aria-pressed={making === "base"} onclick={() => (making = "base")} data-construct-make>{world ? "Lay out a base or station" : "Lay out a station"}</button>
    {#if megaAt}<button type="button" class="how" aria-pressed={making === "mega"} onclick={() => (making = "mega")} data-construct-mega>Build a megastructure</button>{/if}
  </div>
  {#if making === "mega"}
    <FormMaker {session} {workspace} at={megaAt} label={world?.label ?? star} on={world ? "world" : "star"} {onadded} />
  {:else if making}
    <BaseMaker {session} {workspace} {place} {star} taken={marked} bind:known {onadded} />
  {:else if failed}
    <p class="problem" role="alert">{failed}</p>
  {:else if !templates}
    <p class="muted">Reading the packs' ships and stations…</p>
  {:else if !templates.length && !designs.length}
    <p class="muted" data-no-templates>No pack in the stack gives ship or station templates, and no design is kept. Build one in the Shipyard, or add a game pack under Workshop, Packs, and its stock ships, stations and sites can be put here.</p>
  {:else}
    <div class="row">
      {#if place.around === "star"}
        <label>Distance <input type="number" step="0.01" min="0.001" bind:value={a_au} data-construct-au /> AU from {star}</label>
      {:else}
        <label><input type="checkbox" checked={ground} disabled={chosen?.ground || orbiting} onchange={(e) => (down = e.currentTarget.checked)} data-construct-ground /> On the ground</label>
      {/if}
      {#if hangs}<label><input type="checkbox" bind:checked={floats} data-construct-afloat /> Afloat in its air</label>{/if}
      {#if world && !ground && !orbiting && !afloat}
        <label>Height <input type="number" step="10" min="0" bind:value={height_km} data-construct-height /> km above {world.label}</label>
      {/if}
      <label>Name <input type="text" bind:value={name} placeholder={chosen?.label ?? "its own name"} data-construct-name /></label>
    </div>
    {#if afloat}
      <Afloat air={sums?.aloft ?? null} bind:bar bind:lat={deep_lat} bind:docks_t suits={false} />
      {#if sums}<p class="muted small" data-construct-hangs>{aloftWords(sums).join(" ")}</p>{/if}
      {#if sinks}<p class="problem" role="alert" data-construct-sinks>It can't be hung there: {sinks}.</p>{/if}
    {/if}
    {#if world && ground}
      <div class="row" data-construct-spot>
        <label>At
          <select bind:value={at} data-construct-place>
            <option value="">a new place, named after it</option>
            {#each marked as p (p.address)}<option value={p.address}>{p.name ?? p.kind}</option>{/each}
          </select>
        </label>
        {#if at}
          <label><input type="number" step="10" bind:value={east} data-construct-east /> m east,</label>
          <label><input type="number" step="10" bind:value={north} data-construct-north /> m north of it</label>
        {:else}
          <label>Latitude <input type="number" step="0.01" min="-90" max="90" bind:value={lat} data-construct-lat /></label>
          <label>Longitude <input type="number" step="0.01" min="-180" max="180" bind:value={lon} data-construct-lon /></label>
        {/if}
      </div>
      <div class="row">
        {#if chosen?.vehicle}<label>Facing <input type="number" step="15" bind:value={faces} placeholder="any way" data-construct-faces /> ° from north, clockwise</label>{/if}
        <label><input type="checkbox" bind:checked={wrecked} data-construct-wrecked /> Wrecked</label>
        {#if wrecked}<label>by <input type="text" bind:value={cause} placeholder="what brought it down" data-construct-cause /></label>{/if}
        {#if !at && !chosen?.set && !chosen?.stands}
          <label>How many <input type="number" step="1" min="1" max={SCATTER_MOST} bind:value={many} data-construct-many /></label>
          {#if many > 1}<label>scattered over <input type="number" step="0.5" min="0" bind:value={spread_km} data-construct-spread /> km</label>{/if}
        {/if}
      </div>
    {/if}
    {#if sets.length}
      <h4>Several together</h4>
      <ul class="lib">
        {#each sets as { group: g } (g.id)}
          <li>
            <button type="button" class="tpl" aria-pressed={choice === `g:${g.id}`} onclick={() => (choice = `g:${g.id}`)} data-construct-group={g.id}>
              <b>{g.name}</b>{#if g.about}{" "}<span class="muted">· {g.about}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#each built as g}
      <h4>{g.words}</h4>
      <ul class="lib">
        {#each g.list as d (d.id)}
          <li>
            <button type="button" class="tpl" aria-pressed={choice === `d:${d.id}`} onclick={() => (choice = `d:${d.id}`)} data-construct-design={d.id}>
              <b>{d.label}</b>{#if d.about}{" "}<span class="muted">· {d.about}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/each}
    {#each groups as g (g.kind)}
      <h4>{g.words}</h4>
      <ul class="lib">
        {#each g.templates as t (t.id)}
          <li>
            <button type="button" class="tpl" aria-pressed={choice === `t:${t.id}`} onclick={() => (choice = `t:${t.id}`)} data-construct-template={t.id}>
              <b>{t.label}</b>{#if t.explain}{" "}<span class="muted">· {t.explain}</span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {/each}
    {#if split.needWorld.length}<p class="muted small" data-construct-need-world>{split.needWorld.length} {split.needWorld.length === 1 ? "site goes" : "sites go"} on a world's ground: drop the ghost on a world to put one there.</p>{/if}
    <div class="row">
      <button type="button" class="go" disabled={!chosen || busy || (afloat && !sums)} onclick={add} data-construct-add>{busy ? "Adding…" : chosen ? `Add ${chosen.label}` : "Pick one"}</button>
      <WhoKnows bind:known />
      {#if oncancel}<button type="button" class="quiet" onclick={oncancel}>Cancel</button>{/if}
      <span class="small muted">{chosen ? `From ${chosen.pack}. Change any of its facts after, and fly it from Voyage.` : ""}</span>
    </div>
  {/if}
  {#if problem}<p class="problem" role="alert" data-construct-problem>{problem}</p>{/if}
</section>

<style>
  .addc {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  h3,
  h4 {
    margin: 4px 0 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  .row input[type="number"] {
    width: 7em;
  }
  .lib {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .tpl {
    width: 100%;
    text-align: left;
    background: transparent;
    border: 1px solid var(--sse-rule);
    border-radius: 4px;
    padding: 4px 8px;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .tpl[aria-pressed="true"] {
    border-color: var(--sse-accent);
    background: color-mix(in srgb, var(--sse-accent) 12%, transparent);
  }
  .how {
    background: transparent;
    border: 1px solid var(--sse-line);
    border-radius: 4px;
    color: var(--sse-ink);
    padding: 3px 9px;
    cursor: pointer;
  }
  .how[aria-pressed="true"] {
    border-color: var(--sse-accent);
    background: color-mix(in srgb, var(--sse-accent) 12%, transparent);
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .small {
    font-size: 12px;
  }
  .problem {
    color: var(--sse-accent);
    margin: 0;
  }
  .go {
    font-weight: 600;
  }
</style>
