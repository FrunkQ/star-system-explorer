<!--
  Ships and stations (V3 gap 13, J7 templates): the constructs in this system,
  each with its card at the depth in force, and "Add here" from the stacked
  packs' templates. Editing a fact is one set_value; taking one out of play is
  the kernel's retire (nothing is deleted). Every template, kind and word comes
  from the packs. The card's Log (V3 gap 16) is read from the history and the
  record, so it says only what happened.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { planOfBuild, type BuildRecipe } from "../../../renderer/src/index.ts";
  import BaseBlocks from "./BaseBlocks.svelte";
  import WhoKnows from "./WhoKnows.svelte";
  import { keepGrown, mineOf, type StandsApart } from "./put-base.ts";
  import { builtRound } from "../../surface/src/built-here.ts";
  import { DOORS_FIELD, designById, PLACED_IS_KNOWN, readPartsFile, type PartsPalette, BOOKKEEPING, ageYears, fromPresent, PRESENT_S, PICTURE_FIELDS, FUEL_FIELDS, KG_PER_T, MANIFEST_WORDS, PERSON, CARGO, aboardLog, flightLines, LOG_RANK, entryFrom, type AboardEntry, type RecordRead, IN_SYSTEM_SHIPS, navShipOf, shipChoices, buildOf, designRefOf, STATE_FIELD, type ShipState, stateWay, shipDesignsHere, sumsAskOf, navFor, secondsToYears, DESIGN_FIELD, type NavShip, byKind, constructsIn, factOf, sincePresent, kindOf, placeHash, knownAt, shipLog, systemShort, templateOf, eyesShow, secrecyRelevant, tableOf, type IntentResult, type KnownChange, type KnownLandmark, type KnownTo as KnownRead, type ConstructTemplate, type Json, type ShipLogEntry, type PlayerSubject, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { KnownTo, dateWords, defaultCalendar, fromPackCalendar, opensFrom } from "../../../chart-grammar/src/index.ts";
  import { fieldWords, valueWords } from "./words.ts";
  import { Aboard, Picture } from "../../manifest/src/index.ts";
  import { AttachRow, DestroyRow, DiveRow, HoldRow, PartyButton, StateRow, TowRow } from "../../ship/src/index.ts";
  import { Power } from "../../flow/src/index.ts";

  let { ctx, scene }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json> } = $props();
  const session = untrack(() => ctx.session);
  const ws = $derived(ctx.workspace);
  const gm = session.seat.authority === "gm";
  const depth = $derived(ws.depth ?? "science");
  const editing = $derived(gm && ws.mode === "edit");

  let templates = $state<ConstructTemplate[]>([]);
  let listed = $state<PlayerSubject[]>([]);
  let note = $state<string | null>(null);
  /** What `note` says when the list could not be read. */
  let unread: string | null = null;
  let picked = $state<string | null>(null);
  const kinds = $derived([...new Set(templates.map((t) => t.kind))]);
  const groups = $derived(byKind(templates));

  async function campaignAt(): Promise<bigint> {
    const now = await session.campaignNow();
    return now.ok && now.at_s !== undefined ? now.at_s : 0n;
  }
  let listedIn = "";
  async function load() {
    const t = await session.templates?.();
    if (t?.ok) templates = t.templates;
    const s = await session.scene(scene.system);
    if (!s.ok) return void (note = unread = s.message);
    // Only its own words are taken back: what an act just said ("Kittiwake added") stays, whichever comes first.
    if (note === unread) note = null;
    unread = null;
    listed = constructsIn(s.scene, [...new Set((t?.ok ? t.templates : templates).map((x) => x.kind))]);
  }
  $effect(() => {
    void ws.revision;
    if (listedIn !== scene.system) ((listedIn = scene.system), (note = null));
    untrack(() => void load());
  });

  const names = $derived(Object.fromEntries(scene.subjects.map((s) => [s.address, s.label])));
  const nameOf = (s: PlayerSubject) => String(factOf(s, "name") ?? s.address.split("/").pop());
  const parentOf = (a: string) => a.slice(0, a.lastIndexOf("/"));
  const whereWords = (a: string) => {
    const p = parentOf(a);
    return p === scene.system ? `in ${scene.title}` : `at ${names[p] ?? p.split("/").pop()}`;
  };
  const current = $derived(listed.find((s) => s.address === picked) ?? null);
  // Where it is at the date shown, as the chart has it: what holds it, and what it can be joined to (AT1).
  const craftNow = $derived(ctx.ships?.()?.now.ships.find((x) => x.construct === picked) ?? null);
  const currentTemplate = $derived(current ? templateOf(current, templates) : undefined);
  const shownFacts = $derived.by(() => {
    if (!current) return [];
    const all = current.facts.filter((f) => f.field !== "name" && f.field !== STATE_FIELD && f.field !== DOORS_FIELD && !PICTURE_FIELDS.includes(f.field) && !(Object.values(FUEL_FIELDS) as string[]).includes(f.field) && (depth === "engine" || !BOOKKEEPING.includes(f.field)));
    return depth === "curious" ? all.filter((f) => f.field.startsWith("construct.")).slice(0, 4) : all;
  });

  // ---- Add here ----
  let adding = $state(false);
  let addBtn = $state<HTMLElement | null>(null);
  let choice = $state<string | null>(null);
  let under = $state<string>("");
  let newName = $state("");
  let newKnown = $state(PLACED_IS_KNOWN);
  let busy = $state(false);
  // Where it goes: the world in view when there is one, else the system itself.
  function openAdd() {
    adding = !adding;
    if (!adding) return;
    const sel = ws.selection && scene.subjects.some((s) => s.address === ws.selection) ? ws.selection : null;
    under = sel ?? scene.system;
    choice = null;
    newName = "";
    newKnown = PLACED_IS_KNOWN;
  }
  const chosen = $derived(templates.find((t) => t.id === choice) ?? null);
  async function add() {
    if (!chosen) return;
    busy = true;
    const r = await session.createFrom?.({ template: chosen.id, under, ...(newName.trim() ? { name: newName.trim() } : {}), ...(newKnown ? {} : { known: "gm_only" }), at_s: await campaignAt() });
    busy = false;
    if (!r) return;
    if (!r.ok) return void (note = r.message);
    note = `${newName.trim() || chosen.label} added ${whereWords(r.result.address)}.`;
    adding = false;
    picked = r.result.address;
  }

  // ---- The log (V3 gap 16) ----
  let logOpen = $state(false);
  let logBtn = $state<HTMLElement | null>(null);
  let log = $state<ShipLogEntry[]>([]);
  const calendar = $derived(ws.pack_calendar ? fromPackCalendar(ws.pack_calendar, ws.birth_s ?? null) : defaultCalendar(ws.campaign_epoch_yr ?? ws.campaign_now_yr ?? ws.now_yr));
  // A place's name as this card knows it: the system, a construct in the list, or a body of the scene.
  const placeName = (a: string) => (a === scene.system ? scene.title : listed.find((x) => x.address === a) ? nameOf(listed.find((x) => x.address === a)!) : (scene.subjects.find((x) => x.address === a)?.label ?? farName(a)));
  // A place outside this system (the party flew to another star): the star's short name, or the place's own last word.
  const farName = (a: string) => (/\/cell:[^/]+\/sys:[^/]+$/.test(a) ? systemShort(a) : (a.split("/").pop() ?? a).replace(/^[a-z]+:/, "").replace(/^./, (c) => c.toUpperCase()).replace(/[-_]/g, " ") || "elsewhere");
  async function loadLog(address: string) {
    const [h, r, aboardAll, flown] = await Promise.all([
      session.history(address, { changes: true }),
      session.record?.(address),
      aboardEntries(address),
      // Its flights, from its flight log on the record (travel track V8; read on the GM's machine).
      gm ? session.flightLog({ construct: address }).catch(() => null) : Promise.resolve(null),
    ]);
    if (picked !== address) return;
    // The log's dates on the ruler's years (the viewed star's age): record dates are universe seconds, flight dates
    // seconds from the universe's present (the flight door, TP2).
    const birth = ws.birth_s ?? PRESENT_S;
    const recordYr = (s: number) => ageYears(BigInt(Math.round(s)), birth);
    const own = shipLog(h, r?.ok ? r.record : null, recordYr, (k) => fieldWords(k, MANIFEST_WORDS).label, (k, v) => (k === FUEL_FIELDS.propellant || k === FUEL_FIELDS.jump ? v / KG_PER_T : v));
    // Who and what came aboard, left and changed state here (track MC), from the entries' own histories.
    const moves = aboardLog(address, aboardAll, recordYr, placeName);
    const flights = flown?.ok ? flightLines(flown.log, (s) => ageYears(fromPresent(s), birth), placeName) : [];
    log = [...own, ...moves, ...flights].sort((a, b) => a.at_yr - b.at_yr || LOG_RANK[a.what] - LOG_RANK[b.what]).reverse();
  }
  // Everyone and everything that is or was aboard anything: record entries at the universe root (base manifest pack).
  async function aboardEntries(address: string): Promise<AboardEntry[]> {
    if (!session.record) return [];
    const top = await session.record(address.split("/")[0]!);
    if (!top.ok) return [];
    const mine = top.record.actors.filter((a) => a.kind === PERSON || a.kind === CARGO);
    const reads = await Promise.all(mine.map((a) => session.record!(a.address)));
    return mine.map((a, i) => entryFrom(a, reads[i]!.ok ? (reads[i] as { ok: true; record: RecordRead }).record : null)).filter((e) => e.moves.some((m) => m.value === address));
  }
  $effect(() => {
    void ws.revision;
    const a = picked;
    if (a && logOpen) untrack(() => void loadLog(a));
  });

  // ---- Aboard (track MC): crew and manifest in one panel, opened from the card ----
  let aboardOpen = $state(false);
  // The picture (designed from its parts, or the GM's own) opens like Aboard and Log: the card stays short.
  let pictureOpen = $state(false);
  // How the picked craft stands and the design it is built to, for its picture (YD19).
  let craftStanding = $state.raw<{ state: string; from?: string; k?: number } | null>(null);
  let craftDesign = $state.raw<{ build: BuildRecipe; states: ShipState[] } | null>(null);
  // Its power books as a flow (RK13): every seat, the GM's with the honesty marks.
  let powerOpen = $state(false);
  const places = $derived([
    ...listed.map((s) => ({ address: s.address, label: nameOf(s) })),
    ...scene.subjects.map((s) => ({ address: s.address, label: s.address === scene.system ? `${s.label} (the system)` : s.label })),
  ]);

  // ---- Edit and retire ----
  let edits = $state<Record<string, string>>({});
  // A station's picture (renderer station-design.ts): built from its description, kept as `construct.design`; shown
  // in the same Picture panel as a ship's.
  const isStation = (c: PlayerSubject) => (templateOf(c, templates)?.kind ?? kindOf(c.address)) === "station";
  // Kept as an object (the fact table's map shape), as a ship's build is; readers also take an older JSON text.
  async function setDesign(r: unknown) {
    if (!current || !gm || ws.desk !== "build") return;
    const res = await session.send({ kind: "set_value", address: current.address, field: "construct.design", value: r as Json, at_yr: ws.campaign_now_yr ?? ws.now_yr });
    note = res.status === "applied" ? null : res.status === "refused" ? res.reason : "Sent to the game master.";
  }
  // The designs a ship here can be built to (SD1): the campaign's own, then those its packs and the app bring.
  let designs = $state.raw<{ id: string; name: string }[]>([]);
  $effect(() => {
    void ws.revision;
    if (!gm) return;
    void shipDesignsHere(session).then((all) => (designs = all));
  });
  // A base made of blocks (BM1): its floor plan opens on its card, whether the build is its own or a design's.
  let blocksOpen = $state(false);
  let palette = $state.raw<PartsPalette | null>(null);
  let blocks = $state.raw<BuildRecipe | null>(null);
  /** What came of keeping a base's blocks, said beside them. */
  let blocksSaid = $state.raw<{ of: string; words: string } | null>(null);
  $effect(() => {
    const own = current ? buildOf(factOf(current, DESIGN_FIELD)) : null;
    const ref = builtTo;
    if (!gm || !current || kindOf(current.address) === "ship" || (!own && !ref)) return void (blocks = null);
    let live = true;
    void Promise.all([readPartsFile(), own ? null : designById(session, ref!)]).then(([file, d]) => {
      if (!live) return;
      palette = file?.palette ?? null;
      const b = (own ?? (d?.design.made as { build?: unknown } | undefined)?.build ?? null) as BuildRecipe | null;
      blocks = b && palette && planOfBuild(b, palette) ? b : null;
    });
    return () => (live = false);
  });
  /** Where on a world a construct stands, and how big that world is; null where it stands on none. */
  async function groundOf(address: string, at: bigint) {
    const world = bodyAt(address);
    if (!world) return null;
    const [ships, system] = await Promise.all([session.shipsAt?.({ at_s: sincePresent(ws.time?.view_s ?? at), system: scene.system }), session.resolvedSystem(scene.system)]);
    const spot = ships?.ok ? ships.ships.ships.find((s) => s.construct === address)?.ground : undefined;
    const read = system.ok ? system.result : null;
    const surface = read?.surfaces.find((x) => x.address === world) as { reference_radius_m?: number } | undefined;
    const radius_m = Number((read?.facts as Record<string, Record<string, Json>> | undefined)?.[world]?.["body.radius"] ?? surface?.reference_radius_m ?? 0);
    return spot && radius_m ? { world, spot, radius_m } : null;
  }
  /** Its pit and its tip, for the plan its blocks are moved on. */
  let mine = $state.raw<{ of: string; is: StandsApart[] } | null>(null);
  $effect(() => {
    void ws.revision;
    const address = blocksOpen && blocks && editing ? current?.address : undefined;
    if (!address) return void (mine = null);
    let live = true;
    void campaignAt().then(async (at) => {
      const g = await groundOf(address, at);
      const is = g ? await mineOf(session, ws, { address, world: g.world, radius_m: g.radius_m, at: g.spot }) : [];
      if (live) mine = { of: address, is };
    });
    return () => (live = false);
  });
  async function keepBlocks(b: BuildRecipe): Promise<boolean> {
    if (!current || !blocks || !palette) return false;
    const [c, at] = [current, await campaignAt()];
    // Its mine is dug on as it grows, clear of whatever stands round it.
    const g = await groundOf(c.address, at);
    const round = g ? await builtRound(session, { system: scene.system, body: g.world, radius_m: g.radius_m, site: { lat: g.spot.lat_deg, lon: g.spot.lon_deg }, since_present_s: sincePresent(ws.time?.view_s ?? at), choices: [] }) : [];
    const r = await keepGrown(session, ws, { address: c.address, name: nameOf(c), world: g?.world ?? "", radius_m: g?.radius_m ?? 0, was: (factOf(c, DESIGN_FIELD) ?? null) as Json, old: blocks, build: b, palette, at_yr: secondsToYears(at), round, ...(g?.spot.place ? { place: g.spot.place } : {}) });
    // Shown as kept at once: the record is read back a moment later.
    if (r.build && current?.address === c.address) blocks = r.build;
    blocksSaid = r.message ? { of: c.address, words: r.message } : null;
    return r.ok;
  }
  const builtTo = $derived(current ? designRefOf(factOf(current, DESIGN_FIELD)) : null);
  async function buildTo(id: string) {
    if (!current || !editing || !id) return;
    const r = await session.send({ kind: "set_value", address: current.address, field: DESIGN_FIELD, value: { design: id }, at_yr: secondsToYears(await campaignAt()) });
    note = r.status === "applied" ? null : why(r);
  }
  async function setFact(field: string, raw: string, was: unknown) {
    if (!current) return;
    const value: Json = typeof was === "number" ? Number(raw) : typeof was === "boolean" ? raw === "yes" || raw === "true" : raw;
    if (typeof was === "number" && !Number.isFinite(value as number)) return void (note = `${raw} is not a number.`);
    const r = await session.send({ kind: "set_value", address: current.address, field, value, at_yr: ws.campaign_now_yr ?? ws.now_yr });
    note = r.status === "applied" ? null : r.status === "refused" ? r.reason : "Sent to the game master.";
    delete edits[field];
  }
  // Known to (SV2): each construct's eye in a narrow column on the left, sortable so "what the table does not know"
  // is one press; the eye shows on Edit and Play once secrecy matters here. A GM-made base is where it most often does.
  let known = $state.raw<Record<string, KnownRead>>({});
  // Who knows what is read and changed at one exact second of the campaign's now (the story's date), never the sky's
  // time, as on the body card: a change made where the read does not reach would leave the eye where it was.
  $effect(() => {
    const list = listed.map((x) => x.address);
    void ws.revision;
    const at = BigInt(knownAt(ws).at_s);
    if (!gm || (ws.desk !== "build" && ws.desk !== "run")) return void (known = {});
    let live = true;
    void Promise.all(list.map(async (a) => [a, await session.knownTo(a, undefined, at)] as const)).then((rs) => {
      if (live) known = Object.fromEntries(rs.flatMap(([a, r]) => (r.ok ? [[a, r.value]] : [])));
    });
    return () => (live = false);
  });
  const eyes = $derived(eyesShow(ws.desk, Object.values(known).some((k) => secrecyRelevant(k, !!ws.shared))));
  const landmarkOf = (a: string): KnownLandmark => tableOf(known[a])?.landmark ?? "known";
  let unknownFirst = $state(false);
  const RANK: Record<KnownLandmark, number> = { gm_only: 0, heard_of: 1, known: 2 };
  const rows = $derived(unknownFirst ? [...listed].sort((a, b) => RANK[landmarkOf(a.address)] - RANK[landmarkOf(b.address)]) : listed);
  const why = (r: IntentResult) => (r.status === "refused" ? r.reason : r.status === "pending" ? "sent to the GM" : r.status === "error" ? r.message : "");
  const setKnownOf = (address: string) => async (c: KnownChange): Promise<{ ok: true; undo?: string } | { ok: false; why: string }> => {
    const r = await session.send({ kind: "set_known", address, ...c, ...knownAt(ws) });
    if (r.status === "applied") return { ok: true, ...(r.event_id ? { undo: r.event_id } : {}) };
    return { ok: false, why: why(r) };
  };
  async function undoKnown(undo: string): Promise<string | null> {
    const r = await session.send({ kind: "undo_known", undo, ...knownAt(ws) });
    return r.status === "applied" ? null : why(r);
  }

  let retiring = $state(false);
  let reason = $state("");
  async function retireIt() {
    if (!current) return;
    const r = await session.retire?.(current.address, reason.trim() || undefined, await campaignAt());
    if (!r) return;
    if (!r.ok) return void (note = r.message);
    note = `${nameOf(current)} is out of play. Its history stays.`;
    retiring = false;
    reason = "";
    picked = null;
  }
  // The party's ship (landing run-through): a ship that names a nav ship can be the one the table travels in.
  const shipRows = $derived.by(() => {
    void ws.revision;
    const st = session.stack();
    return shipChoices(IN_SYSTEM_SHIPS, [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown as Parameters<typeof shipChoices>[1]);
  });
  // A construct with a build kept on its Edit desk flies as that build (SS1): its ship record is the kernel's ship_sums
  // of the build, worked out from the parts' figures by the ship blocks, so every flight number follows what was built.
  // One that points at a design the campaign keeps (SD1, `{ design: <id> }`) flies as that design with its own crew and
  // propellant aboard.
  let built = $state.raw<Record<string, NavShip>>({});
  const builtKey: Record<string, string> = {};
  $effect(() => {
    void ws.revision;
    for (const s of listed) {
      const ask = sumsAskOf(s);
      const key = ask ? JSON.stringify(ask) + ("design" in ask ? `@${ws.revision}` : "") : "";
      if (builtKey[s.address] === key) continue;
      builtKey[s.address] = key;
      if (!ask) {
        if (untrack(() => built)[s.address]) built = Object.fromEntries(Object.entries(untrack(() => built)).filter(([a]) => a !== s.address));
        continue;
      }
      const at = s.address;
      void navFor(session, s).then((nav) => {
        if (builtKey[at] === key && nav && typeof nav === "object") built = { ...untrack(() => built), [at]: nav };
      });
    }
  });
  const navOf = (s: PlayerSubject) => built[s.address] ?? navShipOf(factOf(s, "construct.nav_ship"), shipRows);
  const isParty = (s: PlayerSubject) => ws.party?.ship === s.address;
  const bodyAt = (a: string) => {
    const p = parentOf(a);
    return p !== scene.system && kindOf(p) === "body" ? p : null;
  };
</script>

<div class="desk" role="region" aria-label="Ships and stations">
  {#if !templates.length && !listed.length}
    <p class="lede">Nothing has been placed here yet. What you put here by hand or from a pack is listed here, with an eye to show it to the players; a game pack, added under Workshop, Packs, brings its own stock to choose from.</p>
  {:else}
    <div class="bar">
      <h3>Ships and stations in {scene.title}</h3>
      <span class="grow"></span>
      {#if gm && templates.length}<button type="button" class="go" bind:this={addBtn} aria-expanded={adding} onclick={openAdd} data-add-here>Add here…</button>{/if}
    </div>

    {#if adding}
      <section class="pop" aria-label="Add here" use:opensFrom={() => addBtn}>
        <div class="row">
          <label class="lbl">Where
            <select bind:value={under} data-under>
              <option value={scene.system}>{scene.title} (the system)</option>
              {#each scene.subjects.filter((s) => s.address !== scene.system) as s}<option value={s.address}>{s.label}</option>{/each}
            </select>
          </label>
          <label class="lbl">Name <input type="text" bind:value={newName} placeholder={chosen?.label ?? "its own name"} data-name /></label>
        </div>
        {#each groups as g}
          <h4>{g.words}</h4>
          <ul class="lib">
            {#each g.templates as t}
              <li>
                <button type="button" class="tpl" aria-pressed={choice === t.id} onclick={() => (choice = t.id)} data-template={t.id}>
                  <b>{t.label}</b>{#if t.explain}<span class="muted"> · {t.explain}</span>{/if}
                </button>
              </li>
            {/each}
          </ul>
        {/each}
        <div class="row">
          <button type="button" class="go" disabled={!chosen || busy} onclick={add} data-add>{chosen ? `Add ${chosen.label}` : "Pick one"}</button>
          <WhoKnows bind:known={newKnown} />
          <span class="small muted">{chosen ? `From ${chosen.pack}. Its facts start as the template gives them; edit any of them after.` : ""}</span>
        </div>
      </section>
    {/if}

    {#if note}<p class="small" aria-live="polite" data-note>{note}</p>{/if}

    <div class="body">
      <ul class="list" aria-label="Constructs" class:eyes>
        {#if eyes && listed.length > 1}<li class="eyehead"><button type="button" class="sort" aria-pressed={unknownFirst} data-known-sort onclick={() => (unknownFirst = !unknownFirst)} title="Put what the table does not know first">{unknownFirst ? "What the table does not know first" : "Sort by who knows"}</button></li>{/if}
        {#each rows as s (s.address)}
          <li class:pencil={eyes && landmarkOf(s.address) !== "known"}>
            {#if eyes && known[s.address]}<KnownTo read={known[s.address]!} label={nameOf(s)} hold={(ws.players_online ?? 0) > 0} onset={setKnownOf(s.address)} onundo={undoKnown} />{/if}
            <button type="button" class="row-btn" aria-pressed={picked === s.address} onclick={() => ((picked = picked === s.address ? null : s.address), (retiring = false))} data-construct={s.address}>
              <b>{nameOf(s)}</b>{#if isParty(s)} <span class="party" data-party title="The party's ship">party</span>{/if} <span class="muted">{templateOf(s, templates)?.label ?? kindOf(s.address)} · {whereWords(s.address)}</span>
            </button>
          </li>
        {:else}
          <li class="muted">None yet. "Add here" puts a stock ship, station or site in this system.</li>
        {/each}
      </ul>

      {#if current}
        <aside class="card" aria-label={nameOf(current)} use:opensFrom={() => document.querySelector(`[data-construct="${CSS.escape(current.address)}"]`)}>
          <h3>{nameOf(current)}</h3>
          <p class="small muted">{currentTemplate?.label ?? kindOf(current.address)} · {whereWords(current.address)}</p>
          {#if currentTemplate?.explain && depth !== "engine"}<p>{currentTemplate.explain}.</p>{/if}
          {#if depth === "engine"}<p class="mono small" data-depth="engine">{current.address}</p>{/if}
          <dl>
            {#each shownFacts as f (f.field)}
              {@const w = fieldWords(f.field)}
              <dt>{w.label}{#if f.marks?.includes("fictional")} <span class="mark" title="Fictional: a game's rule, not physics">fictional</span>{/if}</dt>
              <dd>
                {#if editing && !BOOKKEEPING.includes(f.field)}
                  <input type="text" value={edits[f.field] ?? valueWords(f.value)} oninput={(e) => (edits[f.field] = (e.currentTarget as HTMLInputElement).value)} onkeydown={(e) => e.key === "Enter" && edits[f.field] !== undefined && setFact(f.field, edits[f.field]!, f.value)} onblur={() => edits[f.field] !== undefined && setFact(f.field, edits[f.field]!, f.value)} aria-label={w.label} data-field={f.field} />
                {:else}
                  {valueWords(f.value)}
                {/if}
                {#if w.unit}<span class="muted"> {w.unit}</span>{/if}
                {#if depth === "engine"}<span class="mono muted small"> {f.field}</span>{/if}
              </dd>
            {/each}
            {#if !isStation(current) && (builtTo || (editing && designs.length))}
              <dt>Built to</dt>
              <dd>
                {#if editing}
                  <select value={builtTo ?? ""} onchange={(e) => buildTo(e.currentTarget.value)} aria-label="The design it is built to" data-built-to>
                    <option value="" disabled>{buildOf(factOf(current, DESIGN_FIELD)) ? "its own build" : "no design"}</option>
                    {#each designs as d (d.id)}<option value={d.id}>{d.name}</option>{/each}
                  </select>
                {:else}{designs.find((d) => d.id === builtTo)?.name ?? builtTo}{/if}
              </dd>
            {/if}
          </dl>
          {#key current.address}<StateRow {session} construct={current} way={stateWay(ws.desk, gm)} now_s={ws.time?.now_s} tick={ws.revision} bind:standing={craftStanding} bind:design={craftDesign} onlook={() => (pictureOpen = true)} />{/key}
          {#if craftNow}{#key current.address}<AttachRow {session} system={scene.system} ship={craftNow} ships={ctx.ships?.()?.now.ships ?? []} way={stateWay(ws.desk, gm)} />{/key}{#if ["set", "begin"].includes(stateWay(ws.desk, gm))}{#key current.address}<HoldRow {session} system={scene.system} construct={current} ship={craftNow} standing={craftStanding?.state ?? null} subjects={scene.subjects} /><TowRow {session} system={scene.system} construct={current} ship={craftNow} ships={ctx.ships?.()?.now.ships ?? []} standing={craftStanding?.state ?? null} />{#if ws.time}<DiveRow {session} system={scene.system} construct={current} ship={craftNow} ships={ctx.ships?.()?.now.ships ?? []} subjects={scene.subjects} now_s={ws.time.now_s} onwatch={ctx.goBeside && ((a) => ctx.goBeside!(a.construct, a))} />{/if}<DestroyRow {ctx} system={scene.system} ship={craftNow} ships={ctx.ships?.()?.now.ships ?? []} />{/key}{/if}{/if}
          {#if depth === "curious" && current.facts.length > shownFacts.length}<p class="small muted">More at Science depth.</p>{/if}
          <nav class="links">
            {#if bodyAt(current.address)}<a href={placeHash({ scale: "world", system: scene.system, world: bodyAt(current.address)! })}>Open the world it is at</a>{/if}
            {#key current.address}<PartyButton {session} {ws} system={scene.system} craft={current} name={nameOf(current)} onsaid={(words) => (note = words)} />{/key}
            {#if gm || isStation(current)}<button type="button" class="quiet-btn" aria-expanded={pictureOpen} onclick={() => (pictureOpen = !pictureOpen)} data-picture-toggle>Picture</button>{/if}
            {#if blocks && editing}<button type="button" class="quiet-btn" aria-expanded={blocksOpen} onclick={() => (blocksOpen = !blocksOpen)} data-blocks-toggle>Blocks</button>{/if}
            {#if navOf(current)}<button type="button" class="quiet-btn" aria-expanded={powerOpen} onclick={() => (powerOpen = !powerOpen)} data-power-toggle>Power</button>{/if}
            {#if gm}<button type="button" class="quiet-btn" aria-expanded={aboardOpen} onclick={() => (aboardOpen = !aboardOpen)} data-aboard-toggle>Aboard</button>{/if}
            {#if gm}<button type="button" class="quiet-btn" bind:this={logBtn} aria-expanded={logOpen} onclick={() => (logOpen = !logOpen)} data-log-toggle>Log</button>{/if}
            {#if gm && current.facts.some((f) => f.field === "template.id")}<button type="button" class="quiet-btn" onclick={() => (retiring = !retiring)} data-retire>Take out of play…</button>{/if}
          </nav>
          {#if pictureOpen}
            <div use:opensFrom={() => document.querySelector("[data-picture-toggle]")}>
              <Picture {ctx} construct={current} nav={navOf(current)} design={craftDesign} standing={craftStanding} {editing} name={nameOf(current)} station={isStation(current) && !buildOf(factOf(current, DESIGN_FIELD)) ? { words: currentTemplate?.explain ?? "", tags: currentTemplate?.tags ?? [], ondesign: setDesign } : null} />
            </div>
          {/if}
          {#if blocksOpen && blocks && palette && editing}
            <div use:opensFrom={() => document.querySelector("[data-blocks-toggle]")}>
              {#key current.address}<BaseBlocks build={blocks} {palette} said={blocksSaid?.of === current.address ? blocksSaid.words : null} mine={mine?.of === current.address ? mine.is : []} onkeep={keepBlocks} />{/key}
            </div>
          {/if}
          {#if aboardOpen}
            <div use:opensFrom={() => document.querySelector("[data-aboard-toggle]")}>
              <Aboard {ctx} construct={current} {places} nav={navOf(current)} />
            </div>
          {/if}
          {#if powerOpen && navOf(current)}
            <div use:opensFrom={() => document.querySelector("[data-power-toggle]")}>
              <Power {ctx} nav={navOf(current)} />
            </div>
          {/if}
          {#if logOpen}
            <section class="log" aria-label="Log" use:opensFrom={() => logBtn}>
              <h4>Log, newest first</h4>
              <ol data-log>
                {#each log as e, i (i)}
                  <li data-log-what={e.what}>
                    <span class="mono muted small">{dateWords(e.at_yr, calendar)}</span>
                    <span>{e.text}{#if e.why}<span class="muted"> · {e.why}</span>{/if}</span>
                    {#if depth !== "curious"}<span class="muted small">by {e.who}{#if depth === "engine"} · <span class="mono">{e.key}</span>{/if}</span>{/if}
                  </li>
                {:else}
                  <li class="muted">Nothing yet.</li>
                {/each}
              </ol>
              <p class="small muted">Read from the campaign's history and record: edit the ship, its kept values or its notes and the log follows.</p>
            </section>
          {/if}
          {#if retiring}
            <div class="row" use:opensFrom={() => document.querySelector("[data-retire]")}>
              <input type="text" bind:value={reason} placeholder="Why (lost with all hands, scrapped…)" aria-label="Why" />
              <button type="button" class="go" onclick={retireIt} data-retire-confirm>Take it out of play</button>
            </div>
            <p class="small muted">Nothing is deleted: it stays in the history, marked retired.</p>
          {/if}
        </aside>
      {/if}
    </div>
  {/if}
</div>

<style>
  .desk { color: var(--sse-ink); font-size: 13px; display: flex; flex-direction: column; gap: 12px; }
  .bar, .row { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
  .bar h3 { margin: 0; font-size: 15px; }
  .grow { flex: 1; }
  .lbl { font-family: var(--sse-font-mono, monospace); display: inline-flex; gap: 6px; align-items: center; }
  select, input[type="text"] { font: inherit; min-height: 34px; color: var(--sse-ink); background: var(--sse-ground); border: 1px solid var(--sse-rule); }
  dd input[type="text"] { min-height: 26px; width: 9em; }
  .party { font-size: 0.75em; padding: 0 5px; border: 1px solid currentColor; border-radius: 8px; color: var(--sse-accent, var(--sse-ink)); }
  .quiet-btn, .go, .tpl, .row-btn { font: inherit; min-height: 34px; padding: 0 10px; border: 1px solid var(--sse-rule); background: transparent; color: var(--sse-ink); cursor: pointer; text-align: left; transition: transform var(--sse-motion-quick, 120ms) var(--sse-ease, ease-out); }
  .quiet-btn:hover, .go:hover, .tpl:hover, .row-btn:hover { transform: translateY(-1px); border-color: var(--sse-ink); }
  .go { background: var(--sse-ink); color: var(--sse-ground); border-color: var(--sse-ink); }
  .tpl, .row-btn { width: 100%; border-color: transparent; border-bottom-color: var(--sse-rule); }
  .tpl[aria-pressed="true"], .row-btn[aria-pressed="true"] { border-color: var(--sse-accent); }
  button:disabled { opacity: 0.5; cursor: default; transform: none; }
  .pop { border: 1px solid var(--sse-rule); background: var(--sse-ground); padding: 12px; display: flex; flex-direction: column; gap: 8px; max-height: 60vh; overflow: auto; }
  h4 { margin: 6px 0 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--sse-ink-muted); }
  .lib, .list { list-style: none; margin: 0; padding: 0; }
  .list.eyes li { display: flex; align-items: center; gap: 2px; }
  .list.eyes .row-btn { flex: 1; min-width: 0; }
  /* Pencil: a construct the table has not been told of reads quieter, in italic, with a dotted rule. */
  .list li.pencil .row-btn { color: var(--sse-ink-muted); font-style: italic; border-bottom-style: dotted; }
  .eyehead { justify-content: flex-start; }
  .sort { font: inherit; font-size: 12px; min-height: 28px; padding: 0 6px; border: none; background: none; color: var(--sse-ink-muted); text-decoration: underline; cursor: pointer; }
  .body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .body:has(.card) { grid-template-columns: minmax(0, 2fr) minmax(260px, 3fr); }
  .card { border-left: 1px solid var(--sse-rule); padding-left: 16px; min-width: 0; }
  .card h3 { margin: 0; font-size: 15px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; margin: 8px 0; }
  dt { color: var(--sse-ink-muted); }
  dd { margin: 0; }
  .links { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .links a { color: var(--sse-accent); }
  .mark { color: var(--sse-accent); font-size: 11px; }
  .log { margin-top: 10px; }
  .log ol { list-style: none; margin: 6px 0; padding: 0; display: flex; flex-direction: column; gap: 4px; max-height: 40vh; overflow: auto; }
  .log li { display: grid; grid-template-columns: max-content 1fr; gap: 0 10px; }
  .log li > :nth-child(3) { grid-column: 2; }
  .mono { font-family: var(--sse-font-mono, monospace); }
  .lede { font-size: 14px; max-width: 46em; }
  .small { font-size: 12px; margin: 0; }
  .muted { color: var(--sse-ink-muted); }
  @media (max-width: 720px) {
    .body:has(.card) { grid-template-columns: minmax(0, 1fr); }
    .card { border-left: none; border-top: 1px solid var(--sse-rule); padding: 12px 0 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .quiet-btn, .go, .tpl, .row-btn { transition: none; }
  }
</style>
