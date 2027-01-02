<!--
  The Base yard (BM1; Alex 26 Dec 2026: "user needs a sketchpad to put stuff together and reuse", "they can handbuild like
  ships - the wizard that has people and purpose - same idea reused"): the Shipyard's other bench. Blocks and the things
  that stand by a base on the left, the floor plan in the middle, the picture and the figures on the right. "People and
  purpose" lays a whole base out to start from; after that everything is moved about by hand, and its power is sized
  again by the kernel after every change. Kept as a design it opens here again, and goes down whole on any world.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { withSizes, buildOfPlan, isSized, linkWords, linksOf, loadsOf, makeBase, planOfBuild, powerWords, shipsFuelled, storeWords, groundReach, restyled, shellOf, waresOf, withPiece, withPower, type BasePlan, type BuildRecipe, type MadeBase, type SetPiece } from "../../../renderer/src/index.ts";
  import { designIdOf, designOfSet, PLACED_IS_KNOWN, firstHeightKm, keptSet, kindOfDesign, packDesigns, readBaseSpot, readPartsFile, say, sayNumber, worldRadiusM, type BaseDesignRules, type BaseSpot, type BaseSums, type PartsFile, type RoomStyle, type ShipDesign, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { BasePicture, findBaseSite, FloorPlan, fuelled, POWER_CHOICES, movedApart, putBase, standsApart, withPlan } from "../../constructs/src/index.ts";

  let { ctx, scene = null }: { ctx: ViewContext; scene?: SystemScene | null } = $props();
  const session = untrack(() => ctx.session);

  let rules = $state.raw<BaseDesignRules | null>(null);
  let parts = $state.raw<PartsFile | null>(null);
  let failed = $state(false);
  $effect(() => {
    void Promise.all([session.settings(["base_design"]), readPartsFile()])
      .then(([s, file]) => ((rules = (s.base_design as BaseDesignRules | undefined) ?? null), (parts = file), (failed = !rules || !file)))
      .catch(() => (failed = true));
  });
  const palette = $derived(parts?.palette ?? null);

  // ── What can stand by a base: the parts pack's own things, the packs', and what this campaign has kept ──
  type Thing = { id: string; name: string; about: string; build: BuildRecipe; design: ShipDesign; mine: boolean };
  let mine = $state.raw<ShipDesign[]>([]);
  $effect(() => {
    void ctx.workspace.revision;
    void session.designs().then((r) => r.ok && (mine = r.designs.map((d) => ({ ...d.design, name: d.name || d.design.name || d.id }))));
  });
  const things = $derived.by((): Thing[] => {
    void ctx.workspace.revision;
    const seen = new Set<string>();
    return [...mine.map((d) => ({ d, own: true })), ...[...packDesigns(session.stack().base).map((d) => d.design), ...(parts?.designs ?? [])].map((d) => ({ d, own: false }))].flatMap(({ d, own }) => {
      if (seen.has(d.id) || !("build" in d.made)) return [];
      seen.add(d.id);
      return [{ id: d.id, name: d.name || d.id, about: d.about ?? "", build: d.made.build as BuildRecipe, design: d, mine: own }];
    });
  });
  /** Those with rooms on a grid open here as bases; the rest (a pad, a wreck) only stand by one. */
  const bases = $derived(palette ? things.filter((t) => kindOfDesign(t.design.class) === "site" && (planOfBuild(t.build, palette)?.rooms.length ?? 0) > (t.mine ? 0 : 1)) : []);
  const apart = $derived(things.filter((t) => !bases.includes(t)));

  // ── The world it is meant for: what its walls, cover and power answer to ──
  const worlds = $derived((scene?.subjects ?? []).filter((s) => s.kind !== "star" && s.kind !== "belt" && s.kind !== "zone" && !!s.orbit && !s.ring && !/\/(ship|station|site|construct):/.test(s.address)));
  let worldId = $state<string | null>(null);
  const world = $derived(worlds.find((w) => w.address === worldId) ?? worlds.find((w) => w.address === ctx.workspace.selection) ?? worlds[0] ?? null);
  let spot = $state.raw<BaseSpot | null>(null);
  $effect(() => {
    const at = world?.address;
    let live = true;
    void untrack(async () => {
      const got = at ? await readBaseSpot(session, at, 0, 0, ctx.workspace.time?.view_s) : { ask: {}, walkable: false, wet: false };
      if (live) ((spot = got), made ? void size() : void layOut());
    });
    return () => (live = false);
  });
  $effect(() => {
    if (rules && palette && spot && !untrack(() => made)) untrack(() => void layOut());
  });

  // ── People and purpose ──
  let people = $state(12);
  let purpose = $state("outpost");
  let look = $state("");
  let power = $state("");
  let seed = $state(1);
  let name = $state("");
  let wizard = $state(false);
  let opened = $state<string | null>(null);
  let made = $state.raw<Pick<MadeBase, "plan" | "pieces" | "style" | "digs"> | null>(null);
  let sums = $state.raw<BaseSums | null>(null);
  let note = $state<string | null>(null);
  let busy = $state(false);
  let before = $state.raw<(typeof made)[]>([]);
  const label = $derived(name.trim() || `${rules?.purposes.find((p) => p.id === purpose)?.name ?? "New"} base`);
  const crowd = () => Math.max(1, Math.min(200_000, Math.round(Number(people) || 0)));

  function remember() {
    if (made) before = [...before.slice(-39), made];
  }
  function undo() {
    const was = before.at(-1);
    if (!was) return;
    before = before.slice(0, -1);
    made = was;
    void size();
  }

  let gen = 0;
  /** Lay a whole base out for so many people, to change by hand from there. */
  async function layOut() {
    const [r, pal, at] = [rules, palette, spot];
    if (!r || !pal || !at) return;
    const g = ++gen;
    const ask = { population: crowd(), ...at.ask, power: fuelled(power) };
    const first = await session.baseSums(ask);
    if (g !== gen) return;
    if (!first.ok) return void (note = first.message);
    let last = first.sums;
    const designs = new Map(things.map((t) => [t.id, t.build] as const));
    const got = await makeBase({ name: "", people: crowd(), purpose, seed, walkable: at.walkable, wet: at.wet, ...(look ? { style: look } : {}), ...(at.temperature_k !== undefined ? { temperature_k: at.temperature_k } : {}), ...(at.gravity_m_s2 !== undefined ? { gravity_m_s2: at.gravity_m_s2 } : {}) }, r, pal, first.sums, async (drawn) => {
      const a = await session.baseSums({ ...ask, ...drawn });
      return (last = a.ok ? a.sums : last);
    }, designs);
    if (g !== gen) return;
    remember();
    made = { plan: got.plan, pieces: got.pieces, style: got.style, ...(got.digs ? { digs: got.digs } : {}) };
    sums = last;
    note = null;
  }
  /** Its power sized again for what is drawn now. */
  async function size() {
    const [now, pal, at] = [made, palette, spot];
    if (!now || !pal || !at) return;
    const g = ++gen;
    const { shell_m2 } = shellOf(now.plan, pal);
    const a = await session.baseSums({ population: crowd(), ...at.ask, power: fuelled(power), shell_m2, loads: loadsOf(now.plan, now.pieces), ships_fuelled: shipsFuelled(rules?.purposes.find((p) => p.id === purpose), now.pieces.filter((p) => p.design === "landing-pad").length), wares: rules ? waresOf(rules, rules.purposes.find((p) => p.id === purpose), true) : [], links: rules ? linksOf(rules, rules.purposes.find((p) => p.id === purpose)) : [] });
    if (g !== gen || made !== now) return;
    if (!a.ok) return void (note = a.message);
    sums = a.sums;
    made = { ...now, ...withPower(now, a.sums, pal) };
  }
  let soon: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(soon));
  function changed(next: NonNullable<typeof made>) {
    // A base still being laid out must not land on top of what was just changed or opened.
    gen++;
    made = next;
    clearTimeout(soon);
    soon = setTimeout(() => void size(), 200);
  }

  // ── By hand ──
  // A drag is one change, however many cells it crosses: what was there before it began is what Undo brings back.
  let stirred = 0;
  function handOn() {
    if (performance.now() - stirred > 600) remember();
    stirred = performance.now();
  }
  function planned(plan: BasePlan) {
    if (!made || !palette) return;
    handOn();
    changed(withPlan(made, plan, palette));
  }
  function moved(id: string, east_m: number, north_m: number) {
    if (!made) return;
    handOn();
    changed({ ...made, ...movedApart(made, id, east_m, north_m) });
  }
  function add(t: Thing) {
    if (!made || !palette) return;
    remember();
    changed({ ...made, pieces: withPiece(made, t.id, { ...t.build, name: t.name }, palette) });
  }
  function drop(id: string) {
    if (!made) return;
    remember();
    changed({ ...made, pieces: made.pieces.filter((p) => p.id !== id), ...(made.digs ? { digs: made.digs.filter((d) => d.id !== id) } : {}) });
  }
  function dress(id: string) {
    look = id;
    const to = palette?.room_styles?.find((s) => s.id === id);
    if (!made || !to || !palette) return;
    remember();
    changed({ ...withPlan(made, restyled(made.plan, made.style, to), palette), style: to });
  }
  function fromNothing() {
    if (!made || !palette) return;
    remember();
    const plan: BasePlan = { ...made.plan, rooms: made.plan.rooms.slice(0, 1), rest: [], ways: [] };
    ((opened = null), (name = ""));
    changed({ ...made, plan, pieces: [{ ...made.pieces[0]!, recipe: buildOfPlan(plan, palette) }], digs: [] });
  }

  // ── Keep it, open it again, put it down ──
  function open(t: Thing) {
    const plan = palette && planOfBuild(t.build, palette);
    if (!plan || !palette) return;
    remember();
    const kept = keptSet(t.design);
    people = kept?.people ?? plan.crew ?? people;
    power = kept?.power?.join("+") ?? "";
    name = t.name;
    opened = t.mine ? t.id : null;
    const style: RoomStyle | null = palette.room_styles?.find((s) => s.id === plan.rooms[0]?.style) ?? null;
    look = style?.id ?? "";
    const rest = (kept?.set ?? []).map((k): SetPiece => ({ id: k.id, name: k.name, ...(k.design ? { design: k.design } : {}), recipe: k.build as BuildRecipe, east_m: k.east_m, north_m: k.north_m }));
    changed({ plan, style, pieces: [{ id: "base", name: "", recipe: t.build, east_m: 0, north_m: 0 }, ...rest] });
    note = null;
  }
  const titled = (n: string) => n.trim().replace(/^./, (x) => x.toUpperCase());
  async function keep() {
    if (!made) return;
    busy = true;
    const now = $state.snapshot(made) as NonNullable<typeof made>;
    const taken = new Set(things.map((t) => t.id));
    let id = opened ?? designIdOf(label);
    for (let n = 2; !opened && taken.has(id); n++) id = `${designIdOf(label)}-${n}`;
    const [base, ...rest] = now.pieces;
    const fuel = fuelled(power);
    const { compound: _, made: __, ...words } = (mine.find((d) => d.id === id) ?? {}) as Partial<ShipDesign>;
    const next = withSizes(designOfSet(id, label, { ...base!.recipe, name: label }, { people: crowd(), ...(fuel.length ? { power: fuel } : {}), set: rest.map((p) => ({ id: p.id, ...(p.design ? { design: p.design } : {}), name: p.name.trim(), build: p.recipe, east_m: p.east_m, north_m: p.north_m })) }, words), palette);
    const r = await session.keepDesign(next);
    busy = false;
    if (!r.ok) return void (note = `${label} was not kept: ${r.message}.`);
    mine = [...mine.filter((d) => d.id !== id), next];
    ((opened = id), (name = label));
    note = `${label} is kept: open it here again, or put it on any world.`;
  }
  async function put() {
    if (!made || !world || busy) return;
    busy = true;
    const at = { address: world.address, radius_m: worldRadiusM(world), label: world.label };
    const site = await findBaseSite(session, at, rules?.purposes.find((p) => p.id === purpose)?.sites, seed);
    const r = await putBase(session, ctx.workspace, { label, pieces: made.pieces, ...(made.digs ? { digs: made.digs } : {}), world: { around: "world", world: at.address, label: at.label, radius_m: at.radius_m, height_km: firstHeightKm(at.radius_m), angle_deg: 0 }, middle: site.spot, ...(site.shore ? { shore: true } : {}), palette: palette! });
    busy = false;
    note = r.ok ? `${label} stands ${site.words}${site.by ? ` on ${at.label}` : ""}${r.afloat ? `, with ${r.afloat}` : ""}.${PLACED_IS_KNOWN ? "" : " Only you know of it."}` : r.made.length ? `Not all of it was put there: ${r.message}. Undo takes back what was.` : r.message;
  }

  const beyond = $derived(made && palette ? standsApart(made, palette) : []);
  const beds = $derived.by(() => {
    const rule = rules?.rooms.find((r) => r.id === "quarters");
    return rule ? (made?.plan.rooms.filter((r) => r.part === rule.part).length ?? 0) * rule.people_each : 0;
  });
  const watts = (w: number | undefined) => (w === undefined ? "not known" : say(w, "power").text);
</script>

{#snippet standing()}
  {#if apart.length}
    <div class="stands"><span class="lbl">Stands by it</span>
    {#each apart as t (t.id)}<button type="button" title={t.about} onclick={() => add(t)} data-yard-add={t.id}>{t.name}</button>{/each}</div>
  {/if}
{/snippet}

<section class="yard" aria-label="Base yard" data-base-yard data-rooms={made?.plan.rooms.length ?? 0} data-pieces={made?.pieces.length ?? 0} data-source={sums?.source ?? ""}>
  <header>
    <label><span class="lbl">Name</span><input bind:value={name} maxlength="40" placeholder={label} aria-label="Base name" data-yard-name /></label>
    <label><span class="lbl">For</span>
      <select value={world?.address ?? ""} onchange={(e) => (worldId = e.currentTarget.value)} disabled={!worlds.length} data-yard-world>
        {#if !worlds.length}<option value="">no world in view</option>{/if}
        {#each worlds as w (w.address)}<option value={w.address}>{w.label}</option>{/each}
      </select>
    </label>
    <span class="grow"></span>
    {#if bases.length}
      <select aria-label="Open a base" value="" onchange={(e) => { const t = bases.find((x) => x.id === e.currentTarget.value); e.currentTarget.value = ""; if (t) open(t); }} data-yard-open>
        <option value="">Open a base…</option>
        {#each bases as t (t.id)}<option value={t.id}>{t.name}{t.mine ? " (yours)" : ""}</option>{/each}
      </select>
    {/if}
    <button type="button" disabled={!before.length} onclick={undo} data-yard-undo>Undo</button>
    <button type="button" onclick={fromNothing} disabled={!made} data-yard-blank>Start from one block</button>
    <button type="button" aria-pressed={wizard} onclick={() => (wizard = !wizard)} data-yard-wizard>People and purpose</button>
    <button type="button" disabled={!made || busy} onclick={keep} data-yard-keep>Keep as a design</button>
    <button type="button" class="primary" disabled={!made || !world || busy} onclick={put} data-yard-put>{busy ? "One moment…" : world ? `Put it on ${world.label}` : "Put it on a world"}</button>
  </header>
  {#if wizard}
    <div class="wizard" role="group" aria-label="People and purpose" data-yard-ask>
      <label>For <input type="number" min="1" max="200000" step="1" bind:value={people} data-yard-people /> people</label>
      <label>as a
        <select bind:value={purpose} data-yard-purpose>{#each rules?.purposes ?? [] as p (p.id)}<option value={p.id} title={p.about}>{p.name}</option>{/each}</select>
      </label>
      <button type="button" class="primary" onclick={() => ((opened = null), void layOut())} data-yard-make>Lay it out for me</button>
      <button type="button" onclick={() => ((opened = null), seed++, void layOut())} data-yard-roll>Another one</button>
      <span class="muted">{rules?.purposes.find((p) => p.id === purpose)?.about ?? ""}. Change anything after.</span>
    </div>
  {/if}
  {#if failed}<p class="note" role="alert">The base parts did not load.</p>{/if}
  {#if note}<p class="note" role="status" data-yard-note>{note}</p>{/if}
  {#if made && palette}
    <div class="work">
      <FloorPlan plan={made.plan} {palette} style={made.style} {beyond} onchange={planned} onmove={moved} more={standing} tall />
      <aside aria-label="Picture and figures">
        <BasePicture pieces={made.pieces} ways={made.plan.ways} {palette} rooms={made.plan.rooms.length} />
        <div class="pair">
          <label><span class="lbl">Look</span>
            <select value={made.style?.id ?? ""} onchange={(e) => dress(e.currentTarget.value)} data-yard-look>
              {#if !made.style}<option value="">As it was built</option>{/if}
              {#each palette.room_styles ?? [] as s (s.id)}<option value={s.id} title={s.about}>{s.name}</option>{/each}
            </select>
          </label>
          <label><span class="lbl">Power</span>
            <select value={power} onchange={(e) => ((power = e.currentTarget.value), void size())} data-yard-power>{#each POWER_CHOICES as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
          </label>
        </div>
        {#if sums}
          <dl data-yard-figures>
            <dt>People</dt><dd><input type="number" min="1" max="200000" step="1" bind:value={people} onchange={() => void size()} aria-label="People living there" /> <span class:short={beds < crowd()}>beds for {sayNumber(beds)}</span></dd>
            <dt>Rooms</dt><dd>{made.plan.rooms.length}, {sayNumber(shellOf(made.plan, palette).volume_m3, 2)} m³</dd>
            <dt>Power it needs</dt><dd data-yard-watts>{watts(sums.power_w)}</dd>
            <dt>Of that, its rooms</dt><dd>{watts(sums.loads_w)}</dd>
            {#if sums.panels_m2}<dt>Panels</dt><dd>{sayNumber(sums.panels_m2, 2)} m²</dd>{/if}
            {#if sums.reactor_heat_w}<dt>Reactor heat</dt><dd>{watts(sums.reactor_heat_w)}</dd>{/if}
            <dt>Radiators</dt><dd>{sayNumber(sums.radiator_m2, 2)} m²</dd>
            {#if sums.cover_m}<dt>Soil over it</dt><dd>{sayNumber(sums.cover_m)} m{sums.dug_in ? ", and dug in" : ""}</dd>{/if}
            {#each sums.stores as x (x.id)}<dt>{x.id.charAt(0).toUpperCase() + x.id.slice(1)} kept</dt><dd>{say(x.mass_kg, "mass").text}{x.days !== undefined ? `, ${sayNumber(x.days)} days` : ""}</dd>{/each}
          </dl>
          <p class="muted" data-yard-why>{[...powerWords(sums), ...storeWords(sums), ...linkWords(sums)].join(" ")}</p>
        {/if}
        {#if made.pieces.length > 1}
          <span class="lbl">Standing by it</span>
          <ul>
            {#each made.pieces.slice(1) as p (p.id)}
              <li><span>{titled(p.name)}</span>{#if isSized(p.id)}<span class="muted">sized for you</span>{:else}<button type="button" onclick={() => drop(p.id)} aria-label={`Take away ${titled(p.name)}`} data-yard-drop={p.id}>×</button>{/if}</li>
            {/each}
          </ul>
        {/if}
      </aside>
    </div>
  {:else if !failed}
    <p class="note muted">Laying out a first base…</p>
  {/if}
</section>

<style>
  /* The Shipyard's bench colours, handed to the floor plan and the picture as the page's own. */
  .yard {
    --sse-ground: var(--sse-bench-ground); --sse-ink: var(--sse-bench-ink); --sse-ink-muted: var(--sse-bench-ink-muted); --sse-line: var(--sse-bench-line); --sse-accent: var(--sse-bench-accent);
    display: flex; flex-direction: column; height: 100%; min-height: 0; min-width: 0; overflow: hidden; font-size: 13px;
    background: var(--sse-bench-ground); color: var(--sse-bench-ink); border: 1px solid var(--sse-bench-line); border-radius: 8px;
  }
  header, .wizard { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 8px 14px; border-bottom: 1px solid var(--sse-bench-line); }
  .wizard { background: var(--sse-bench-raised); }
  .grow { flex: 1; }
  label { display: inline-flex; align-items: center; gap: 6px; color: var(--sse-bench-ink-muted); }
  input, select, button { font: inherit; color: var(--sse-bench-ink); background: var(--sse-bench-raised); border: 1px solid var(--sse-bench-line); border-radius: 7px; padding: 5px 9px; }
  input[type="number"] { width: 6em; }
  button { cursor: pointer; transition: border-color 0.12s; }
  button:hover:not(:disabled) { border-color: var(--sse-bench-accent); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button[aria-pressed="true"] { border-color: var(--sse-bench-accent); }
  .primary { background: var(--sse-bench-accent); color: var(--sse-bench-on-accent); border-color: var(--sse-bench-accent); font-weight: 600; }
  .lbl { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--sse-bench-ink-muted); }
  .work { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 380px); gap: 12px; padding: 10px 14px; }
  .stands { display: flex; flex-direction: column; gap: 2px; margin-top: 10px; }
  .stands .lbl { margin-left: 8px; }
  .stands button { background: transparent; border-color: transparent; text-align: left; padding: 3px 8px; }
  aside { min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 10px; }
  .pair { display: flex; flex-wrap: wrap; gap: 8px 14px; }
  .pair select { max-width: 11em; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 5px 12px; margin: 0; align-items: baseline; }
  dt { color: var(--sse-bench-ink-muted); }
  dd { margin: 0; font-variant-numeric: tabular-nums; }
  .short { color: var(--sse-bench-warn); }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  li { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  li button { padding: 0 8px; background: transparent; border-color: transparent; }
  .note { margin: 0; padding: 6px 14px; }
  .muted { color: var(--sse-bench-ink-muted); margin: 0; }
  @media (max-width: 900px) {
    .yard { overflow: auto; }
    .work { grid-template-columns: minmax(0, 1fr); }
  }
</style>
