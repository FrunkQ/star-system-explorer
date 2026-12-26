<!--
  The base maker (BM1; Alex 25 Dec 2026: "let the builder just generate them for x people", "place them at an interesting
  PoI on the planet", "have it able to do orbital colonies too"). Say how many people and what for; the kernel says what
  the spot asks of its walls, cover and power, the renderer lays it out (base-maker.ts, base-orbit.ts), and it is shown
  before anything is put there. Roll it again, change its look, or open its floor plan and move the blocks about. Where
  the campaign's packs say the world calls for a port or a base (its Traveller codes), those are offered first.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { CANS_MOST, buildOfPlan, craterNear, makeBase, makeOrbital, makeRock, shipsFuelled, groundReach, restyled, stationPackData, type BasePlan, type BuildRecipe, type Bowl, type MadeBase, type MadeOrbital } from "../../../renderer/src/index.ts";
  import { baseOrders, findSite, packDesigns, placeWords, putConstructs, readBaseSpot, readPartsFile, say, sayNumber, spotBeside, systemOfPlace, type BaseDesignRules, type BaseOrderRow, type BaseSite, type BaseSpot, type ConstructPlace, type DressingCandidate, type GroundSpot, type PartsFile, type PowerKind, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
  import BasePicture from "./BasePicture.svelte";
  import FloorPlan from "./FloorPlan.svelte";
  import { plainJson, putAt, putBase } from "./put-base.ts";
  import { fuelled, POWER_CHOICES } from "./power-choice.ts";

  let { session, workspace, place: start, star, taken = [], onadded }: {
    session: ViewSession;
    workspace: Workspace;
    place: ConstructPlace;
    star: string;
    /** Where something stands on this world already. */
    taken?: readonly { lat_deg: number; lon_deg: number }[];
    onadded: (address: string, words: string) => void;
  } = $props();

  const world = untrack(() => (start.around === "world" ? start : null));
  let rules = $state.raw<BaseDesignRules | null>(null);
  let shapes = $state.raw<ReturnType<typeof stationPackData>>(null);
  let parts = $state.raw<PartsFile | null>(null);
  let failed = $state<string | null>(null);
  $effect(() => {
    void Promise.all([untrack(() => session.settings(["base_design", "station_design", "station_shapes"])), readPartsFile()])
      .then(([other, file]) => {
        rules = (other.base_design as BaseDesignRules | undefined) ?? null;
        shapes = stationPackData(other);
        parts = file;
        if (!rules || !file) failed = "The base maker's rules did not load.";
      })
      .catch(() => (failed = "The base maker's rules did not load."));
  });

  // What the world's own codes call for.
  let called = $state.raw<DressingCandidate[]>([]);
  const orders = untrack(() => baseOrders(session.stack().base));
  $effect(() => {
    if (world) void untrack(() => session.dressing?.(world.world))?.then((r) => r.ok && (called = r.candidates.filter((c) => c.world === world.world && orders.has(c.template))));
  });
  let order = $state.raw<{ row: BaseOrderRow; from: DressingCandidate } | null>(null);

  let people = $state(24);
  let purpose = $state("outpost");
  let orbit = $state(untrack(() => start.around === "star"));
  let styleId = $state("");
  let power = $state("");
  let dome = $state(false);
  let seed = $state(untrack(() => Math.max(1, Number((workspace.time?.view_s ?? 0n) % 997n) || 1)));
  /** In orbit, wrapped round a small asteroid. */
  let rock = $state(false);
  let siteSeed = $state(1);
  let name = $state("");
  const isOrbit = $derived(orbit || !world);

  const orderName = (c: DressingCandidate) => c.label.replace(/, class .*$/, "");
  const sentence = (t: string) => t.replace(/^./, (x) => x.toUpperCase());
  function answer(c: DressingCandidate) {
    const row = orders.get(c.template)!;
    order = { row, from: c };
    people = row.people;
    if (rules?.purposes.some((p) => p.id === row.purpose)) purpose = row.purpose;
    orbit = !downOnIt(c);
  }
  const label = $derived(name.trim() || (order ? orderName(order.from) : `${rules?.purposes.find((p) => p.id === purpose)?.name ?? "New"} ${isOrbit ? (rock ? "asteroid" : people > CANS_MOST ? "colony" : "station") : "base"}`));

  // The spot: the one pressed, else a good one by something worth being near.
  let site = $state.raw<BaseSite | null>(null);
  let spot = $state.raw<BaseSpot | null>(null);
  let looking = $state(false);
  let siteGen = 0;
  $effect(() => {
    const kinds = rules?.purposes.find((p) => p.id === purpose)?.sites;
    const n = siteSeed;
    if (!world || isOrbit || !rules) return;
    const g = ++siteGen;
    looking = true;
    void untrack(async () => {
      const here: BaseSite = world.ground && n === 1 ? { spot: world.ground, by: null, words: "beside the spot you chose" } : await findSite(session, { address: world.world, radius_m: world.radius_m, label: world.label }, kinds, n, taken);
      const read = await readBaseSpot(session, world.world, here.spot.lat_deg, here.spot.lon_deg, workspace.time?.view_s);
      if (g !== siteGen) return;
      site = here;
      spot = read;
      looking = false;
    }).catch(() => g === siteGen && (looking = false));
  });

  /** A base for a spot on the ground, and the crater its dome stands round, where it found one. */
  type Grounded = MadeBase & { crater?: Bowl & { at: GroundSpot } };
  let made = $state.raw<Grounded | null>(null);
  let orbital = $state.raw<MadeOrbital | null>(null);
  let problem = $state<string | null>(null);
  let gen = 0;
  const kept = $derived(new Map([...packDesigns(session.stack().base).map((d) => d.design), ...(parts?.designs ?? [])].flatMap((d) => ((d.made as { build?: BuildRecipe }).build ? [[d.id, (d.made as unknown as { build: BuildRecipe }).build] as const] : []))));
  const palette = $derived(parts?.palette ?? null);
  type Asked = { people: number; purpose: string; seed: number; style?: string; row?: BaseOrderRow; power: PowerKind[]; dome?: boolean; rock?: boolean };
  const asks = (o: Asked) => ({ name: "", people: o.people, purpose: o.purpose, seed: o.seed, ...(o.style ? { style: o.style } : {}), ...(o.dome ? { dome: true } : {}), ...(o.row?.words ? { words: o.row.words } : {}), ...(o.row?.pads !== undefined ? { pads: o.row.pads } : {}) });
  /** A station or colony laid out for this world's sky, or why it could not be. */
  async function inOrbit(o: Asked): Promise<MadeOrbital | string> {
    const n = Math.max(1, o.people);
    const job = rules!.purposes.find((p) => p.id === o.purpose);
    // No air there, a day of an hour and a half round the world, and the world's own sunlight.
    const fuel = await session.baseSums({ population: n, pressure_pa: 0, latitude_deg: 0, solar_day_s: 5400, power: o.power, ...(world ? { world: world.world } : {}), ...(o.rock ? { wares: job?.wares ?? [], ships_fuelled: shipsFuelled(job, o.row?.pads ?? job?.pads ?? 1) } : {}) });
    if (!fuel.ok) return fuel.message;
    const light = fuel.sums.insolation_w_m2;
    const sums = await session.stationSums({ population: n, living: n > CANS_MOST && !o.rock ? "home" : "post", ...(light !== undefined ? { flux_w_m2: light } : {}) });
    if (!sums.ok) return sums.message;
    if (o.rock) return makeRock(asks(o), rules!, palette!, sums.sums, fuel.sums);
    return makeOrbital({ ...asks(o), ...(o.row?.spun ? { spun: true } : {}) }, rules!, palette!, shapes?.shapes ?? {}, sums.sums, fuel.sums);
  }
  /** A base laid out for a spot on the ground, or why it could not be. */
  async function onGround(o: Asked, at: BaseSpot, near: GroundSpot): Promise<Grounded | string> {
    const ask = { population: Math.max(1, o.people), ...at.ask, power: o.power };
    const first = await session.baseSums(ask);
    if (!first.ok) return first.message;
    const lat_deg = near.lat_deg;
    const make = (dome_m?: number) => makeBase({ ...asks(o), ...(dome_m ? { dome_m } : {}), walkable: at.walkable, wet: at.wet, ...(at.temperature_k !== undefined ? { temperature_k: at.temperature_k } : {}) }, rules!, palette!, first.sums, async (drawn) => { const a = await session.baseSums({ ...ask, ...drawn }); return a.ok ? a.sums : first.sums; }, kept, lat_deg);
    const got = await make();
    // A dome stands on a crater's rim where one near is the size for it.
    const cover = got.pieces.find((p) => p.id === "dome");
    const system = world && systemOfPlace(world.world);
    if (!cover || !system) return got;
    const least = groundReach(cover.recipe, palette!);
    const crater = await craterNear(session, system, world.world, world.radius_m, near, least, DOME_WIDER * least).catch(() => null);
    return crater ? { ...(await make(crater.rim_m)), crater } : got;
  }
  /** How much wider than what it covers a dome may be, for a crater to fit it (fudge register, BM2-dome). */
  const DOME_WIDER = 3;
  $effect(() => {
    const o: Asked = { people: Math.max(0, Math.min(200_000, Math.round(Number(people) || 0))), purpose, seed, ...(styleId ? { style: styleId } : {}), ...(order ? { row: order.row } : {}), power: fuelled(power), dome, rock: rock && isOrbit };
    const [orb, sp, sm] = [isOrbit, spot, site];
    void shapes;
    if (!rules || !palette || (!orb && (!sp || !sm))) return;
    const g = ++gen;
    problem = null;
    void untrack(async () => {
      const got = orb ? await inOrbit(o) : await onGround(o, sp!, sm!.spot);
      if (g !== gen) return;
      if (typeof got === "string") return void (problem = got);
      ((made = "pieces" in got ? got : null), (orbital = "pieces" in got ? null : got));
    });
  });

  const downOnIt = (c: DressingCandidate) => c.where === "surface" || !!orders.get(c.template)?.ground;
  // ── Everything its codes call for, in one press ──
  let doing = $state<string | null>(null);
  async function putAll() {
    if (busy || !world || !rules || !palette) return;
    busy = true;
    problem = null;
    const list = called;
    const gone: { lat_deg: number; lon_deg: number }[] = [...taken];
    const stood: { address: string; label: string }[] = [];
    for (const [i, c] of list.entries()) {
      const title = orderName(c);
      doing = `${title}, ${i + 1} of ${list.length}…`;
      const row = orders.get(c.template)!;
      const o: Asked = { people: row.people, purpose: rules.purposes.some((p) => p.id === row.purpose) ? row.purpose : purpose, seed: seed + i, row, power: [] };
      let r: Awaited<ReturnType<typeof putConstructs>> | string;
      if (downOnIt(c)) {
        const here = await findSite(session, { address: world.world, radius_m: world.radius_m, label: world.label }, rules.purposes.find((p) => p.id === o.purpose)?.sites, seed + i, gone);
        const got = await onGround(o, await readBaseSpot(session, world.world, here.spot.lat_deg, here.spot.lon_deg, workspace.time?.view_s), here.spot);
        gone.push(here.spot);
        r = typeof got === "string" ? got : await putBase(session, workspace, { label: title, pieces: got.pieces, world, middle: got.crater?.at ?? here.spot, just_there: !!got.crater, palette: palette!, adopt: c.id });
      } else {
        const got = await inOrbit(o);
        // Each on its own part of the round, so two ports never share a spot.
        r = typeof got === "string" ? got : await putOrbital(got, title, { ...world, ground: undefined, angle_deg: (world.angle_deg + (360 * i) / list.length) % 360 }, c.id);
      }
      if (typeof r === "string" || !r.ok) {
        problem = `${title} was not put there: ${typeof r === "string" ? r : r.message}.${stood.length ? ` ${stood.map((x) => x.label).join(", ")} stand${stood.length === 1 ? "s" : ""}.` : ""}`;
        break;
      }
      stood.push({ address: r.made[0]!, label: title });
      called = called.filter((x) => x.id !== c.id);
    }
    ((busy = false), (doing = null));
    if (!problem && stood.length) onadded(stood[0]!.address, `${stood.map((x) => x.label).join(", ")} on and round ${world.label}`);
  }
  async function putOrbital(o: MadeOrbital, title: string, at: ConstructPlace, adopt?: string) {
    const built = plainJson(o.recipe ? { build: { ...o.recipe, name: title } } : o.station!);
    const from = adopt ? { adopt, made: built } : { design: { id: "base-colony", kind: "station", label: title, made: built } };
    return putConstructs(session, workspace, { name: title, set: [{ from, name: title, at }], since_present_s: await putAt(session, workspace) });
  }

  // ── By hand ──
  let byHand = $state(false);
  function planned(plan: BasePlan) {
    if (!made || !palette) return;
    made = { ...made, plan, pieces: made.pieces.map((p, i) => (i === 0 ? { ...p, recipe: buildOfPlan(plan, palette!) } : p)) };
  }
  function pieceMoved(id: string, east_m: number, north_m: number) {
    if (made) made = { ...made, pieces: made.pieces.map((p) => (p.id === id ? { ...p, east_m, north_m } : p)) };
  }
  /** Nothing but a command room: everything after it by hand. */
  function fromNothing() {
    if (!made) return;
    const root = made.plan.rooms[0];
    if (!root) return;
    byHand = true;
    made = { ...made, why: [], rooms: [], pieces: made.pieces.slice(0, 1) };
    planned({ ...made.plan, rooms: [root], rest: [], ways: [] });
  }
  function look(id: string) {
    const to = palette?.room_styles?.find((s) => s.id === id);
    // A plan changed by hand keeps its rooms: only its walls and paints change.
    if (byHand && made && to) {
      planned(restyled(made.plan, made.style, to));
      made = { ...made, style: to };
      return;
    }
    styleId = id;
  }
  const beyond = $derived(made && palette ? made.pieces.slice(1).map((p) => ({ id: p.id, name: p.name.trim().replace(/^./, (x) => x.toUpperCase()), east_m: p.east_m, north_m: p.north_m, r_m: groundReach(p.recipe, palette!) })) : []);
  // ── Put it there ──
  let busy = $state(false);
  async function put() {
    if (busy || (!made && !orbital)) return;
    busy = true;
    problem = null;
    let at: ConstructPlace = start;
    let r: Awaited<ReturnType<typeof putBase>>;
    if (made && world && site) {
      // Where someone stands is not where the base goes: it goes beside them, all of it to the east.
      const west = Math.max(...made.pieces.map((p) => groundReach(p.recipe, palette!) - p.east_m));
      const middle = made.crater ? made.crater.at : site.by || siteSeed > 1 ? site.spot : spotBeside(site.spot, world.radius_m, west + 15, 0);
      at = { ...world, ground: middle };
      r = await putBase(session, workspace, { label, pieces: made.pieces, world, middle, palette: palette!, ...(made.crater ? { just_there: true } : middle === site.spot ? {} : { from: { x: -west - 15, y: 0 } }), ...(order ? { adopt: order.from.id } : {}) });
    } else if (orbital) {
      at = world ? { ...world, ground: undefined } : start;
      r = await putOrbital(orbital, label, at, order?.from.id);
    } else return void (busy = false);
    busy = false;
    if (!r.ok) return void (problem = r.made.length ? `Not all of it was put there: ${r.message}. Undo takes back what was.` : r.message);
    onadded(r.made[0]!, `${label} ${made && site?.by ? `${site.words} on ${world!.label}` : placeWords(at, star, (a) => `${sayNumber(a, 3)} AU`)}${r.moved ? `, ${r.moved}` : ""}`);
  }
  const summary = $derived(made ? made.plan.rooms.length : 0);
</script>

<section class="maker" data-base-maker>
  {#if failed}
    <p class="problem" role="alert">{failed}</p>
  {:else}
    {#if called.length}
      <div class="called" data-base-called>
        <span class="muted">Its codes call for</span>
        {#each called as c (c.id)}<button type="button" aria-pressed={order?.from.id === c.id} title={sentence(c.explain)} onclick={() => answer(c)} data-called={c.template}>{orderName(c)}</button>{/each}
        {#if called.length > 1}<button type="button" class="go" disabled={busy} onclick={putAll} data-called-all>{doing ?? `Put all ${called.length} there`}</button>{/if}
        {#if order}<button type="button" class="quiet" onclick={() => (order = null)}>None of these</button>{/if}
      </div>
    {/if}
    <div class="row">
      <label>For <input type="number" min="0" max="200000" step="1" bind:value={people} data-base-people /> people</label>
      <label>Purpose
        <select bind:value={purpose} data-base-purpose>{#each rules?.purposes ?? [] as p (p.id)}<option value={p.id} title={p.about}>{p.name}</option>{/each}</select>
      </label>
      {#if world}
        <span class="seg" role="group" aria-label="Where">
          <button type="button" aria-pressed={!orbit} onclick={() => (orbit = false)} data-base-ground>On the ground</button>
          <button type="button" aria-pressed={orbit && !rock} onclick={() => ((orbit = true), (rock = false))} data-base-orbit>In orbit</button>
          <button type="button" aria-pressed={orbit && rock} title="Wrapped round a small asteroid that is brought into orbit" onclick={() => ((orbit = true), (rock = true))} data-base-rock>Round an asteroid</button>
        </span>
      {:else}
        <label title="Wrapped round a small asteroid"><input type="checkbox" bind:checked={rock} data-base-rock /> Round an asteroid</label>
      {/if}
      {#if !(orbital && !orbital.recipe)}
        <label>Look
          <select value={byHand ? (made?.style?.id ?? "") : styleId} onchange={(e) => look(e.currentTarget.value)} data-base-style>
            {#if !byHand}<option value="">{(made?.style ?? orbital?.style) && !styleId ? `Suits the place: ${(made?.style ?? orbital?.style)!.name.toLowerCase()}` : "Suits the place"}</option>{/if}
            {#each palette?.room_styles ?? [] as s (s.id)}<option value={s.id} title={s.about}>{s.name}</option>{/each}
          </select>
        </label>
      {/if}
      {#if !byHand}
        {#if !isOrbit}<label title="A clear roof over all of it, on the rim of a crater where one near is the right size"><input type="checkbox" bind:checked={dome} data-base-dome /> Clear dome</label>{/if}
        <label>Power
          <select bind:value={power} data-base-power>{#each POWER_CHOICES as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
        </label>
      {/if}
      <button type="button" onclick={() => ((byHand = false), seed++)} data-base-roll>Another one</button>
    </div>
    {#if !isOrbit}
      <p class="site" data-base-site>
        {#if looking}<span class="muted">Looking for a good spot…</span>
        {:else if site}<span>{sentence(site.words)}, {sayNumber(Math.abs(site.spot.lat_deg), 3, { decimals: 1 })}° {site.spot.lat_deg < 0 ? "south" : "north"}, {sayNumber(Math.abs(site.spot.lon_deg), 3, { decimals: 1 })}° {site.spot.lon_deg < 0 ? "west" : "east"}{spot?.outside ? `. ${sentence(spot.outside)}` : ""}{made?.crater ? `. Its dome stands on the rim of a crater ${say(2 * made.crater.rim_m, "length", undefined, { sig: 2 }).text} across` : ""}</span>{/if}
        <button type="button" class="quiet" disabled={looking} onclick={() => siteSeed++} data-base-elsewhere>Another spot</button>
      </p>
    {/if}
    {#if byHand && made && palette}
      <FloorPlan plan={made.plan} {palette} style={made.style} {beyond} onchange={planned} onmove={pieceMoved} />
    {/if}
    {#if palette && (made || orbital?.recipe)}
      <BasePicture pieces={made?.pieces ?? [{ recipe: orbital!.recipe!, east_m: 0, north_m: 0 }]} ways={made?.plan.ways ?? []} {palette} space={!made} rooms={summary} />
    {:else if orbital?.station}
      <p class="muted" data-base-town>A town in orbit, in the station builder's {orbital.station.shape.replace(/_/g, " ")} shape. Its card draws it.</p>
    {/if}
    {#if made || orbital}
      {@const rooms = (made ?? orbital)!.rooms}
      {@const why = (made ?? orbital)!.why}
      {#if rooms.length && !byHand}<p class="rooms" data-base-rooms>{rooms.map((r) => (r.count > 1 ? `${r.count} × ${r.name.toLowerCase()}` : r.name.toLowerCase())).join(", ").replace(/^./, (x) => x.toUpperCase())}</p>{/if}
      {#if why.length}<ul class="why" data-base-why>{#each why as w (w)}<li>{w}</li>{/each}</ul>{/if}
    {/if}
    <div class="row">
      <label>Name <input type="text" bind:value={name} placeholder={label} data-base-name /></label>
      {#if made && made.plan.rooms.length}
        <button type="button" aria-pressed={byHand} onclick={() => (byHand = !byHand)} data-base-by-hand>{byHand ? "Done with the plan" : "Change it by hand"}</button>
        {#if !byHand}<button type="button" class="quiet" onclick={fromNothing} data-base-from-nothing>Start from one block</button>{/if}
      {/if}
      <button type="button" class="go" disabled={busy || looking || (!made && !orbital)} onclick={put} data-base-put>{busy ? "Putting it there…" : `Put ${label} there`}</button>
    </div>
    {#if problem}<p class="problem" role="alert" data-base-problem>{problem}</p>{/if}
  {/if}
</section>

<style>
  .maker {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .row,
  .called,
  .site {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin: 0;
  }
  input[type="number"] {
    width: 6em;
  }
  button {
    background: transparent;
    border: 1px solid var(--sse-line);
    border-radius: 4px;
    color: var(--sse-ink);
    padding: 3px 9px;
    cursor: pointer;
  }
  button:hover:not(:disabled) {
    border-color: var(--sse-ink-muted);
  }
  button[aria-pressed="true"] {
    border-color: var(--sse-accent);
    background: color-mix(in srgb, var(--sse-accent) 12%, transparent);
  }
  .quiet {
    border-color: transparent;
    color: var(--sse-ink-muted);
  }
  .seg {
    display: inline-flex;
    gap: 2px;
  }
  .rooms {
    margin: 0;
  }
  .why {
    margin: 0;
    padding-left: 18px;
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
  .go {
    font-weight: 600;
    border-color: var(--sse-accent);
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .problem {
    color: var(--sse-accent);
    margin: 0;
  }
</style>
