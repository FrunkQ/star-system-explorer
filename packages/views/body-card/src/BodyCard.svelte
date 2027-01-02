<!--
  Body card view: the selected subject's facts, typed in place. Typed values
  become set_value intents through the session, like any other seat's;
  derived values are read-only and open the kernel's explanation.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { inAir, groupOf, groupOff } from "../../../ui-contract/src/index.ts";
  import { isCloudBody, cloudOf, constant, sayNumber, drawnInside, heldFiles, missionOf, seenSecond, sincePresent, lightDelayWords, ownRowsOf, ownValues, setValues, say, CURIOUS_FACTS, HONESTY_MARKS, PICTURE_FIELDS, knownAt, namesOnStack, asPlayers, curiousDisplay, curiousSentence, sayFact, subjectClass, hostView, nextReading, headline, cardFacts, cardFor, commitEdit, factEdit, gmStamps, hasTool, primaryOf, eyesShow, fieldLandmark, hasException, secrecyRelevant, tableOf, type IntentResult, type KnownChange, type KnownTo as KnownRead, type Json, type PlayerContext, type SceneFact, type SystemScene, type ViewContext, type Vocab } from "../../../ui-contract/src/index.ts";
  import PlayerCard from "../../player-stack/src/PlayerCard.svelte";
  import { Card, CardField, KnownTo, NameField, Stamp, ageWords, opensFrom, starsOf } from "../../../chart-grammar/src/index.ts";
  import { parseFact } from "./parse.ts";
  import Explain from "./Explain.svelte";
  import NameCard from "./NameCard.svelte";
  import FoundBy from "./FoundBy.svelte";
  import NameIt from "./NameIt.svelte";
  import PathShape from "./PathShape.svelte";
  import SmallBodies from "./SmallBodies.svelte";
  import Tags from "./Tags.svelte";
  import Resources from "./Resources.svelte";
  import Refuel from "./Refuel.svelte";
  import Orders from "./Orders.svelte";
  import { Pictures } from "../../pictures/src/index.ts";
  import { craftModel } from "../../../renderer/src/index.ts";
  // Imported, not loaded on demand: the player screens already hold it (the party ship's picture), and a dynamic
  // import here moved the bundler's shared helpers into the player-facts chunk a sealed screen must never fetch.
  import { AttachRow, DestroyRow, DiveRow, HoldRow, PartyButton, ShipBuilder, StateRow, TowRow } from "../../ship/src/index.ts";
  import type { BuildRecipe } from "../../../renderer/src/index.ts";
  import { FormCard } from "../../constructs/src/index.ts";
  import type { FormHere } from "../../../ui-contract/src/index.ts";
  import { stateWay, type PlayerSubject, type ShipState } from "../../../ui-contract/src/index.ts";
  import BodyPicture from "../../body/src/BodyPicture.svelte";
  import { onTrue, readRoughWorld, trueRough, trueSurfaces } from "../../body/src/true-store.ts";
  import { STAR_CONTROLS, starLightOf } from "../../body/src/controls.ts";
  import { DEFAULT_VIEW, viewOptions } from "../../../ui-contract/src/index.ts";
  import Handles from "../../editing/src/Handles.svelte";

  let { ctx, scene, params }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json> } = $props();

  const ws = $derived(ctx.workspace);
  // A star's disc on the card is drawn in the light the one Lens picks (Visible or X-ray), as on the Body screen.
  const starLight = $derived(starLightOf(viewOptions(STAR_CONTROLS, ws.view ?? DEFAULT_VIEW).shown.band));
  const subject = $derived(scene.subjects.find((s) => s.address === ws.selection));
  /** The belt or cloud this body came out of, where it came from one. */
  const homeCloud = $derived(subject && isCloudBody(subject.address) ? cloudOf(subject.address, scene.subjects) : undefined);
  /** The far cloud's card tells of comets and passing stars, whichever cloud a comet is from. */
  const farCloud = $derived(subject && !homeCloud && isCloudBody(subject.address) ? scene.subjects.find((s) => s.kind === "belt" && s.clouds) : undefined);
  const memberAt = $derived(!subject && ws.selection && ctx.session.seat.authority === "gm" && isCloudBody(ws.selection) ? ws.selection : null);
  const memberOf = $derived(memberAt ? cloudOf(memberAt, scene.subjects) : undefined);
  // A ship chosen on the chart (TV5): what the kernel's `ships_at` says of it at the date shown, in words. Nothing
  // here works out where it is; the figures are the kernel's, said by the units engine.
  const shipNow = $derived(subject ? null : (ctx.ships?.()?.now.ships.find((x) => x.construct === ws.selection) ?? null));
  // A megastructure chosen on the chart (MG1), as the kernel works it out at the date shown.
  let forms = $state.raw<readonly FormHere[]>([]);
  $effect(() => {
    void ws.revision;
    const system = scene.system;
    const a = ws.selection;
    if (!system || !a?.includes("/construct:") || ctx.session.seat.authority !== "gm") return void (forms = []);
    void ctx.session.builtForms(system, null, ws.time?.view_s).then((r) => (forms = r.ok ? r.forms : []));
  });
  const formNow = $derived(forms.find((f) => f.address === ws.selection) ?? null);
  const formHost = $derived(formNow ? scene.subjects.find((x) => x.address === formNow.host) : undefined);
  /** One chosen that is between the stars, with no place in this system. */
  const farShip = $derived(subject || shipNow ? null : (ctx.ships?.()?.now.elsewhere.find((x) => x.construct === ws.selection && x.near) ?? null));
  /** How fast one between the stars goes, against light; one faster than light says so in its own words. */
  const farSpeed = $derived.by(() => {
    const of = farShip?.v_km_s && farShip.kind === "between_stars" && !farShip.words.includes(",") ? (Math.hypot(...farShip.v_km_s) * 1000) / constant("c") : 0;
    return of >= 0.001 ? `, at ${sayNumber(of * 100, 3, { decimals: 1 })}% of light's speed` : "";
  });
  /** UR8: see it where it is, beside the world it circles. */
  const beside = $derived((shipNow?.near || (shipNow && inAir(ctx.ships?.()?.now.ships, shipNow.construct))) && ctx.goBeside ? () => ctx.goBeside!(shipNow!.construct) : undefined);
  // The world it is over is the next thing seen: its quick face is read while this card is open, as a world's own card
  // reads its own (BodyPicture), so going beside the ship does not arrive over a plain grey ball.
  // (A craft held by another says its carrier in `with` and the world in `near.with`; one bound for the star has no ground.)
  const under = $derived.by(() => {
    const at = beside ? (shipNow!.near?.with ?? shipNow!.with) : undefined;
    return scene.subjects.some((x) => x.address === at && x.orbit && x.kind !== "star" && x.kind !== "belt") ? at! : null;
  });
  $effect(() => {
    if (under) void readRoughWorld(untrack(() => ctx), untrack(() => scene.system), under);
  });
  let underSeen = $state(0);
  $effect(() => (under ? onTrue(`${scene.system}|${under}`, () => underSeen++) : undefined));
  const underReady = $derived.by(() => {
    void underSeen;
    const key = `${scene.system}|${under}`;
    return trueRough.has(key) || typeof (trueSurfaces.get(key) ?? "") !== "string";
  });
  const shipFacts = $derived.by(() => {
    const x = shipNow;
    if (!x) return [];
    const out: { label: string; text: string }[] = [{ label: "From the star", text: say(Math.hypot(...x.r_m), "length", { class: "planet", what: "orbit" }).text }];
    if (x.v_m_s) out.push({ label: "Speed round the star", text: say(Math.hypot(...x.v_m_s), "speed").text });
    if (typeof x.progress === "number") out.push({ label: "Of the way", text: `${Math.round(x.progress * 100)}%` });
    out.push({ label: "Log", text: x.source === "record" ? "this campaign's own" : `held from a pack (${x.source})` });
    if (x.ended) out.push({ label: "Mission", text: x.ended_guess !== undefined ? `probably over: drifting${x.ended_guess ? ` (${x.ended_guess})` : ""}` : "over: drifting" });
    return out;
  });
  // Light delay (ship flight design 9.1, Alex 1 Dec: "a general piece of information we need at the construct selection
  // level... default to its nominal home"): the kernel's straight range at the date shown over c, to the construct's home
  // or the object chosen for it here (kept per construct on this device). Players choose among what their scene shows.
  // A historic craft's mission (Alex, 15 Dec 2026): what the pack it is held from says of it. The top pack holding a
  // flight log index is read; nothing is fetched or worked out.
  const mission = $derived.by(() => {
    if (!shipNow || shipNow.source === "record") return null;
    void ws.revision;
    for (const p of [...ctx.session.stack().base].reverse()) {
      const read = heldFiles(p);
      if (!read || !read("logs/index.json")) continue;
      const m = missionOf(read, shipNow.construct);
      if (m) return m;
    }
    return null;
  });
  // What it looks like (Alex, 15 Dec 2026: every craft a Shipyard model; any picture of it is that model from one
  // angle): the model its pack names for its catalogue id, a station as it stood on the date shown. Drawn by the
  // Shipyard's own builder, read-only, loaded only when a craft with a model is chosen.
  const craftDay = $derived.by(() => {
    // The date in view, as the pack's days count it (seconds from the present, which is J2000.0 for the real Sol).
    const d = new Date(Date.UTC(2000, 0, 1, 12) + sincePresent(seenSecond(ws)) * 1000);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : undefined;
  });
  const model = $derived.by(() => {
    if (!mission?.jcat) return null;
    void ws.revision;
    return craftModel(ctx.session.stack().base, mission.jcat, craftDay);
  });
  // This campaign's own craft (YD19): its facts, for the state it is in and the design it is built to.
  let craftRead = $state.raw<PlayerSubject | null>(null);
  let craftStanding = $state.raw<{ state: string; from?: string; k?: number } | null>(null);
  let craftDesign = $state.raw<{ build: BuildRecipe; states: ShipState[] } | null>(null);
  const craftAt = $derived(shipNow?.source === "record" ? shipNow.construct : null);
  // Never the last one's facts on the next one's card: its rows were worked with until its own facts came, then closed.
  const craft = $derived(craftRead?.address === craftAt ? craftRead : null);
  $effect(() => {
    void ws.revision;
    const a = craftAt;
    if (!a) return;
    // A person chose it and its rows wait on this: ahead of the reads made in the background.
    const read = (s: typeof ctx.session) => s.scene(a.slice(0, a.lastIndexOf("/")));
    void (ctx.session.urgently ? ctx.session.urgently(read) : read(ctx.session)).then((r) => {
      if (craftAt !== a) return;
      // A read that failed says nothing of it: what is known of the same craft stays until the next one.
      if (r.ok) craftRead = r.scene.subjects.find((x) => x.address === a) ?? null;
    });
  });
  // The model is opened afresh only when it is another design, or a station on a day it changed: each opening is a
  // new drawing surface, and re-opening on every tick of the clock ran the page out of them (a blank room).
  const modelKey = $derived(model ? `${model.design ?? model.assembly}|${model.build.parts.length}` : null);
  // The note promises a track only where the chart has one to draw (a craft circling a world has none).
  const shipTrack = $derived(!!shipNow && (ctx.ships?.()?.tracks.get(shipNow.construct)?.runs.length ?? 0) > 0);
  const shipFigs = $derived(shipNow ? (ctx.ships?.()?.figures ?? null) : null);
  const light = $derived(shipFigs && shipFigs.construct === shipNow?.construct ? (shipFigs.light ?? null) : null);
  const lightChoices = $derived.by(() => {
    if (!shipNow) return [];
    const worlds = scene.subjects.filter((x) => x.kind === "star" || x.kind === "planet" || x.kind === "moon" || x.kind === "dwarf").map((x) => ({ id: x.address, name: x.label }));
    const ships = (ctx.ships?.()?.now.ships ?? []).filter((x) => x.construct !== shipNow!.construct).map((x) => ({ id: x.construct, name: x.name || x.construct }));
    return [...worlds, ...ships];
  });
  // The GM's lens (U9): which fields, in what order, how dense. A field it hides is untouched.
  const L = $derived(ws.lens);
  const rule = $derived(cardFor(L, subject?.kind ?? "*"));
  const shown = $derived(subject ? cardFacts(rule, subject.facts.filter((f) => f.field !== "name" && !PICTURE_FIELDS.includes(f.field))) : []);
  // Depth (top-level design 2.4): Curious leads with a sentence and four headline facts in words, one tap from the rest;
  // Science is every value; Engine adds addresses and who published each value. On the Edit desk the card keeps every
  // field it can edit, in the units you type, whatever the depth.
  const depth = $derived(ws.depth ?? "science");
  const curious = $derived(depth === "curious" && ws.mode !== "edit");
  let allFacts = $state(false);
  // Pictures (Alex, 24 Nov: "same as a ship"): a world's map and globe drawn from its surface, a star's disc, and the
  // GM's own pictures; the GM adds them and the one last chosen is kept on the Edit desk (views/pictures).
  const drawnViews = $derived(
    subject?.kind === "star" ? [{ id: "disc", label: "Disc" }] : subject?.kind === "planet" || subject?.kind === "moon" ? [{ id: "globe", label: "Globe" }, { id: "map", label: "Map" }] : [],
  );
  // Its name stands first on the Edit desk, at every depth and under every lens, typed over where it is (ED15).
  const nameLine = $derived(ws.mode === "edit" ? subject?.facts.find((f) => f.field === "name") : undefined);
  const picturesEditing = $derived(ws.mode === "edit" && ctx.session.seat.authority === "gm");
  // Names (NM6): when a pack on the stack carries name schemes, "Names" opens every name the body has, by layer.
  const namesInPlay = $derived.by(() => {
    void ws.revision;
    const st = ctx.session.stack();
    return namesOnStack([...st.base, ...(st.campaign ? [st.campaign] : [])]).schemes.length > 0;
  });
  let namesOpen = $state(false);
  // Known to (SV2): who knows this body, read from the kernel with the card on every desk, so a turn to Edit or Play
  // brings the eyes with it: read then, they came late and pushed every field down under the hand. The eye shows there once
  // secrecy matters here (something held back, or the campaign shared); a press reveals or hides through set_known.
  // A reread after a change keeps the eye in place (its slip carries the Undo); only another body clears it.
  let known = $state.raw<KnownRead | null>(null);
  let knownOf: string | null = null;
  $effect(() => {
    const a = subject?.address;
    void ws.revision;
    if (a !== knownOf) known = null;
    knownOf = a ?? null;
    if (!a || ctx.session.seat.authority !== "gm" || !ws.desk) return void (known = null);
    let live = true;
    void ctx.session.knownTo(a, undefined, BigInt(knownAt(ws).at_s)).then((r) => {
      if (live && r.ok) known = r.value;
    });
    return () => (live = false);
  });
  const eye = $derived(!!known && eyesShow(ws.desk, secrecyRelevant(known, !!ws.shared)));
  const inside = $derived(!!subject && scene.subjects.some((x) => x.parent === subject.address));
  const failed = (r: IntentResult) => (r.status === "refused" ? r.reason : r.status === "pending" ? "sent to the GM" : r.status === "error" ? r.message : "");
  // Who knows what is read and changed at the campaign's now (the story's date, which players' screens follow), never
  // the sky's time: a change made at a time the read does not reach would leave the eye where it was. One exact
  // second for both, since a year in floating point is only good to about half a minute.
  async function setKnown(c: KnownChange): Promise<{ ok: true; undo?: string } | { ok: false; why: string }> {
    if (!subject) return { ok: false, why: "nothing selected" };
    const within = c.scope === "children" ? drawnInside(scene.subjects, subject.address) : [];
    const r = await ctx.session.send({ kind: "set_known", address: subject.address, ...c, ...(within.length ? { scope: { inside: within } } : {}), ...knownAt(ws) });
    if (r.status === "applied") return { ok: true, ...(r.event_id ? { undo: r.event_id } : {}) };
    return { ok: false, why: failed(r) };
  }
  async function undoKnown(undo: string): Promise<string | null> {
    const r = await ctx.session.send({ kind: "undo_known", undo, ...knownAt(ws) });
    return r.status === "applied" ? null : failed(r);
  }
  // Pencil on the card (secrets design 4): the lines the table is not sent are drawn quieter, each with its own eye.
  const tableKnows = $derived(eye && known ? tableOf(known) : null);
  const tableSees = $derived(known && ws.desk !== "run" ? tableOf(known) : null);
  const pencilled = (field: string) => !!tableKnows && fieldLandmark(tableKnows, field) !== "known";
  const listed = $derived(curious && !allFacts ? headline(shown) : shown);
  const sentence = $derived(subject && depth === "curious" ? curiousSentence(subject, scene.subjects.find((x) => x.address === subject.parent)?.label) : null);
  const published = $derived(subject && depth === "engine" ? shown.filter((f) => f.publisher) : []);
  const cols = $derived(rule.density === "full" ? Number(params.columns) : 2);
  // Evidence stamps follow the lens; honesty stamps always show on the GM view.
  const stamps = $derived(subject ? (params.stamps === false ? subject.stamps.filter((k) => HONESTY_MARKS.includes(k)) : gmStamps(L, subject.stamps)) : []);
  // "As players see it": the card turns into theirs, with the GM's honesty stamps over it.
  const through = $derived(asPlayers(L) && ws.lensScene ? ws.lensScene : null);
  // CT2: what the campaign's own physics chains gave this world.
  const own = $derived(subject && !through && ctx.session.seat.authority === "gm" ? ownValues(ownRowsOf(ws, subject.address), subject.kind) : []);
  // CT3: the facts of this world one of those chains set, in place of the kernel's.
  const setBy = $derived(own.length && subject ? setValues(ownRowsOf(ws, subject.address), subject.kind) : []);
  const theirs = $derived(through && subject ? (subject === primaryOf(scene) ? through.scope : subject.address) : null);
  let vocab = $state<Vocab | null>(null);
  $effect(() => {
    if (!through || vocab) return;
    fetch(new URL(String(params.vocab ?? "documents/vocab.plain.json"), document.baseURI))
      .then((r) => r.json())
      .then((v) => (vocab = v));
  });
  const pctx = $derived<PlayerContext | null>(vocab && theirs ? { params: { density: rule.density === "full" ? "full" : "compact" }, vocab: { ...vocab, tags: { ...Object.fromEntries((ws.tags?.tags ?? []).map((t) => [t.id, t.label])), ...vocab.tags }, tag_looks: Object.fromEntries((ws.tags?.whole?.tags ?? []).flatMap((t) => (groupOff(groupOf(ws.tags!.whole!, t.id)) ? [[t.id, { off: true as const }]] : []))) }, selection: () => theirs, select: () => {} } : null);
  let why = $state<string | null>(null);
  let note = $state<string | null>(null);
  $effect(() => {
    void ws.selection;
    why = null;
    allFacts = false;
    note = null;
  });

  // Every figure through the units engine (ED1a): a number in a unit the sheet holds is said for this body's class
  // at the workspace depth; anything else keeps the scene's own text.
  const cls = $derived(subject ? subjectClass(subject) : "planet");
  // Typing over a figure (edit mode) shows it plainly, as Science does.
  // What it orbits, so a size can read as seen from there and an orbit as the host seen from here (design 3C).
  const host = $derived(subject ? hostView(scene, subject) : undefined);
  const said = (f: SceneFact) => sayFact(f, cls, { depth: curious ? "curious" : depth === "curious" ? "science" : depth, choices: ws.unit_choices, host });
  // Pressing a unit steps the figure to its next reading, for every body of this class (design 3C).
  const stepUnit = (f: SceneFact) => {
    const s = said(f);
    if (s && ws.setUnitChoice) ws.setUnitChoice(s.kind, s.about, nextReading(s.kind, s.about, s.reading));
  };
  const shownOf = (f: SceneFact) => said(f)?.text ?? (curious ? curiousDisplay(f) : f.display);

  // The figure a fact stands beside, in the unit the card shows it in.
  const besideWords = (f: SceneFact) => f.beside!.says.replace("{now}", shownOf(f)).replace("{other}", shownOf({ ...f, value: f.beside!.value, source: "derived" }));

  // The figure last set here, until the world is read back: read back with another, the card says so (ED16).
  let asked = $state.raw<{ address: string; field: string; label: string; value: number; display: string; scene: SystemScene } | null>(null);
  const unheld = $derived.by(() => {
    if (!asked || !subject || subject.address !== asked.address || scene === asked.scene) return null;
    const f = subject.facts.find((x) => x.field === asked!.field);
    // Undone or set again since: not this one's to answer for.
    const last = ws.applied[`${asked.address}#${f?.kernel?.field ?? asked.field}`];
    if (!f || typeof f.value !== "number" || last?.display !== asked.display) return null;
    return Math.abs(f.value - asked.value) > Math.abs(asked.value) * 1e-6 ? `${asked.label} was set to ${asked.display}, but this still reads ${shownOf(f)}: something else in the campaign decides it.` : null;
  });

  async function commit(f: SceneFact, text: string): Promise<string | null> {
    if (!subject) return null;
    const p = parseFact(f, text, said(f)?.unitId, host);
    if (!p.ok) return p.message;
    // A value read back from the universe goes to its kernel field, in SI; the fixture's own fields take it as typed.
    const e = factEdit(f, p.value);
    const r = await commitEdit(ctx.session, ws, { address: subject.address, field: e.field, value: e.value, display: p.display, before: { value: e.before, display: shownOf(f) } });
    switch (r.status) {
      case "applied":
        asked = typeof p.value === "number" ? { address: subject.address, field: f.field, label: f.label, value: p.value, display: p.display, scene } : null;
        note = `Inked at ${ageWords(ws.now_yr, starsOf(scene))} as event ${r.event_id.slice(0, 8)}`;
        return null;
      case "pending":
        return "Sent to the GM to approve.";
      case "refused":
        return r.reason;
      case "error":
        return `The kernel refused this: ${r.message}`;
    }
  }

  function whyText(f: SceneFact): string {
    if (f.source === "authored") return "you set it. It feeds every value derived from it.";
    if (f.source === "catalogued") return "it comes from a real catalogue, carried in with the import.";
    if (f.source === "fixture") return "it comes from the sample system's fixture data, not from physics. Set it to make it yours.";
    if (f.source === "resolved") return "the formation run put it here, from the cloud the system grew out of. Set it to make it yours.";
    // A value the kernel works out but has no flow to show here yet (a system read back from the universe).
    if (f.source === "derived" && f.field === "surface_k") return "the physics works it out from the star's light, this orbit and the world's air, so it follows when you change them. Open the world: the globe's Climate, Why? shows each step.";
    if (f.source === "derived") return "the physics works it out from this world's other values, so it follows when you change them.";
    return `its source is ${f.source}.`;
  }
</script>

{#snippet knownLead()}
  {#if known && subject}<KnownTo read={known} label={subject.label} hold={(ws.players_online ?? 0) > 0} children={inside} onset={setKnown} onundo={undoKnown} />{/if}
{/snippet}

<!-- The card's facts: under the handles where they are shown, and above what the world could be. -->
{#snippet facts()}
  {#if subject}
    {#if depth === "engine"}<p class="address" data-depth="engine" title="This body's address in the universe">{subject.address}</p>{/if}
    <div class="grid" class:line={rule.density === "line"} style="--cols: {cols}">
      {#each listed as f (f.field)}
        {#snippet lineEye()}
          {#if known && subject}<KnownTo read={known} label={subject.label} field={f.field} fieldLabel={f.label} size={11} hold={(ws.players_online ?? 0) > 0} onset={setKnown} onundo={undoKnown} />{/if}
        {/snippet}
        <CardField
          label={f.label}
          display={shownOf(f)}
          unit={said(f)?.unit || undefined}
          onunit={ws.setUnitChoice ? () => stepUnit(f) : undefined}
          set={f.source === "authored"}
          derived={f.source === "derived"}
          flagged={f.validity !== undefined && f.validity !== "in-range"}
          changed={f.changed}
          fictional={f.fictional}
          editable={f.editable && ws.mode === "edit"}
          oncommit={(t) => commit(f, t)}
          onwhy={() => (why = why === f.field ? null : f.field)}
          pencil={pencilled(f.field)}
          known={tableKnows ? lineEye : undefined}
          keepKnown={hasException(tableKnows, f.field)}
        />
        {#if f.beside}<p class="why" role="note" data-beside={f.field}>{besideWords(f)}</p>{/if}
        {#if why === f.field}
          {#if f.why}
            <Explain session={ctx.session} {depth} why={f.why} label={f.label} reads={shownOf(f)} onclose={() => (why = null)} onopenflow={ws.mode === "edit" && hasTool(L, "flows") && ctx.session.seat.authority === "gm" ? (node, change) => ws.openFlow(f.why!.flow, { node, ref: { flow: f.why!.flow, inputs: f.why!.inputs, ...(f.why!.world ? { world: f.why!.world } : {}) }, label: `${subject.label} · ${f.label.toLowerCase()}`, thing: subject.address, ...(change ? { block: ctx.session.flowDoc(f.why!.flow)?.doc.nodes.find((n) => n.id === node)?.atom } : {}) }) : undefined} />
          {:else}
            <p class="why" role="note">Why {f.label.toLowerCase()} is {shownOf(f)}: {whyText(f)}</p>
          {/if}
        {/if}
      {/each}
    </div>
    {#if curious && shown.length > CURIOUS_FACTS}
      <button type="button" class="all" aria-expanded={allFacts} onclick={() => (allFacts = !allFacts)}>{allFacts ? "Fewer facts" : `All ${shown.length} facts ›`}</button>
    {/if}
  {/if}
{/snippet}

<div class="wrap">
  <!-- A new subject's card opens from its body on the chart (dynamic minimalism); edits to the same subject do not. -->
  {#key subject?.address}
  <div use:opensFrom={() => (subject ? document.querySelector(`[data-address="${CSS.escape(subject.address)}"]`) : null)}>
  {#if subject}
    <Card title={subject.label} subtitle={subject.subtitle} lead={eye && known ? knownLead : undefined}>
      {#if stamps.length}
        <div class="stamps">{#each stamps as k (k)}<Stamp kind={k} />{/each}</div>
      {/if}
      {#if through}
        <p class="as" data-through={L?.id}>{L?.label}{through.subjects.some((x) => x.address === theirs) ? "" : ": not known to them"}</p>
        {#if pctx && through.subjects.some((x) => x.address === theirs)}<div class="theirs"><PlayerCard ctx={pctx} scene={through} /></div>{/if}
      {:else}
      {#if subject.not_kept}
        <div class="not-kept" data-not-kept={subject.address}>
          <p>Nobody has named this comet. Name it and it is real: it stays, and you can go to it, land on it and mine it.</p>
          {#key subject.address}<NameIt session={ctx.session} workspace={ws} address={subject.address} open /><FoundBy session={ctx.session} workspace={ws} address={subject.address} at="gm_only" kept={false} />{/key}
        </div>
      {:else if nameLine && subject}<div class="its-name"><NameField session={ctx.session} workspace={ws} address={subject.address} fact={nameLine} /></div>{/if}
      {#if !subject.not_kept && tableSees && isCloudBody(subject.address)}{#key subject.address}<div class="its-path"><FoundBy session={ctx.session} workspace={ws} address={subject.address} at={tableSees.landmark} /></div>{/key}{/if}
      {#if homeCloud}<button type="button" class="names-open" data-home-cloud={homeCloud.address} onclick={() => ws.select(homeCloud.address)}>Out of the {homeCloud.label} ›</button>{:else if farCloud}<button type="button" class="names-open" data-home-cloud={farCloud.address} onclick={() => ws.select(farCloud.address)}>Comets and passing stars ›</button>{/if}
      {#if namesInPlay}
        <button type="button" class="names-open" aria-expanded={namesOpen} data-names-open onclick={() => (namesOpen = !namesOpen)}>{namesOpen ? "Hide names" : "Names ›"}</button>
        {#if namesOpen}<NameCard session={ctx.session} workspace={ws} address={subject.address} label={subject.label} {depth} onclose={() => (namesOpen = false)} />{/if}
      {/if}
      {#if ctx.describe}<button type="button" class="names-open" data-describe onclick={() => ctx.describe?.(subject.address)} title="Minerva writes a description from what one audience knows of it">Describe ›</button>{/if}
      {#if sentence}<p class="sentence" data-depth="curious">{sentence}</p>{/if}
      {#if subject.small}<div class="its-path"><PathShape {subject} others={scene.subjects} /></div>{/if}
      <Pictures {ctx} subject={subject} name={subject.label} editing={picturesEditing} views={drawnViews}>
        {#snippet view(id)}
          <!-- The snippet can outlive the selection by a tick as the card closes: draw nothing then. -->
          {#if subject}<BodyPicture {ctx} {scene} address={subject?.address ?? ""} label={subject?.label ?? ""} kind={subject?.kind ?? "planet"} show={id === "disc" ? (starLight === "xray" ? "x-ray" : "disc") : id === "map" ? id : "globe"} />{/if}
        {/snippet}
      </Pictures>
      {#key subject.address}<Tags {ctx} address={subject.address} label={subject.label} {cls} />{/key}
      {#if subject.kind !== "star"}<Resources {ctx} system={scene.system} address={subject.address} label={subject.label} />{/if}
      <!-- The handles (track ED): what you can set, one row; Build moves them, Explore shows them; Run has none. -->
      {#if ws.desk !== "run" && ctx.session.seat.authority === "gm"}<Handles {ctx} {scene} {subject} below={facts} />{:else}{@render facts()}{/if}
      {#if subject.kind === "belt" && subject.address.includes("/cloud:") && ctx.session.seat.authority === "gm" && ws.desk !== "run"}{#key subject.address}<SmallBodies {ctx} system={scene.system} clouds={subject.clouds ?? [subject.address]} shell={!!subject.clouds} labels={scene.subjects} />{/key}{/if}
      {#if own.length}
        <section class="own" aria-label="From your physics">
          <h3>From your physics</h3>
          <dl>{#each own as v (`${v.flow} ${v.kind}`)}<dt>{v.label}</dt><dd><button type="button" onclick={() => ws.openFlow(v.flow)} title="Open the chain {v.flow}">{v.text}</button></dd>{/each}</dl>
          {#each setBy as s (s.fact)}<p class="set" data-set-by={s.flow}>{s.label}. <button type="button" onclick={() => ws.openFlow(s.flow)}>{s.says}</button></p>{/each}
        </section>
      {/if}
      {#if published.length}
        <ul class="published" data-depth="engine" aria-label="Who published each value">
          {#each published as f (f.field)}<li><span>{f.label}</span> <code>{f.publisher}</code></li>{/each}
        </ul>
      {/if}
      {/if}
      {#if params.prose && depth !== "curious" && rule.density === "full" && subject.prose && !through}<p class="prose">{subject.prose}</p>{/if}
      {#if note}<p class="note" aria-live="polite">{note}</p>{/if}
      {#if unheld}<p class="note" role="alert" data-unheld>{unheld}</p>{/if}
    </Card>
  {:else if memberAt && memberOf}
    <!-- A body of a belt pressed in the picture: one of the cloud's, nobody having named it. -->
    <Card title="A body of the {memberOf.label.toLowerCase()}" subtitle="Nobody has named it">
      <div class="not-kept" data-not-kept={memberAt}>
        <p>Name it and it is real: it stays, and you can go to it, land on it and mine it. Until then it is one of the {memberOf.label.toLowerCase()}'s many.</p>
        {#key memberAt}<NameIt session={ctx.session} workspace={ws} address={memberAt} open /><FoundBy session={ctx.session} workspace={ws} address={memberAt} at="gm_only" kept={false} />{/key}
      </div>
    </Card>
  {:else if formNow}
    <Card title={formNow.label} subtitle="{formNow.name} {formHost?.kind === "star" ? "round" : "at"} {formHost?.label ?? "its world"}">
      {#key formNow.address}<FormCard session={ctx.session} workspace={ws} form={formNow} host={formHost?.label ?? "its world"} on={formHost?.kind === "star" ? "star" : "world"} />{/key}
      {#key formNow.address}<Tags {ctx} address={formNow.address} label={formNow.label} />{/key}
    </Card>
  {:else if farShip}
    <Card title={farShip.name || farShip.construct}>
      <div data-ship-card={farShip.construct}>
        <p class="prose">{farShip.words[0]?.toUpperCase()}{farShip.words.slice(1)}{farSpeed}.</p>
        {#if ctx.goBeside}<p><button type="button" class="names-open" onclick={() => ctx.goBeside!(farShip.construct)} data-go-beside>See it out there ›</button></p>{/if}
      </div>
    </Card>
  {:else if shipNow}
    <Card title={shipNow.name || shipNow.construct}>
      <div data-ship-card={shipNow.construct}>
        <p class="prose">{shipNow.words[0]?.toUpperCase()}{shipNow.words.slice(1)}.</p>
        <dl class="ship-facts">
          {#each shipFacts as f}<dt>{f.label}</dt><dd>{f.text}</dd>{/each}
          {#if light}
            <dt><label for="light-to-{shipNow.construct}">Light delay to</label></dt>
            <dd data-light-delay={light.delay_s} title={light.why}>
              <select id="light-to-{shipNow.construct}" data-light-to value={light.home ? "" : light.to} onchange={(e) => ctx.ships?.()?.lightTo?.(shipNow!.construct, (e.currentTarget as HTMLSelectElement).value || null)}>
                <option value="">Home ({light.home ? light.name : "where its log begins"})</option>
                {#each lightChoices as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
                {#if !light.home && !lightChoices.some((c) => c.id === light.to)}<option value={light.to}>{light.name}</option>{/if}
              </select>
              {lightDelayWords(light.delay_s)}
            </dd>
          {/if}
        </dl>
        {#if beside}<p><button type="button" class="names-open" onclick={beside} data-go-beside data-world-read={underReady ? "" : undefined}>{shipNow && inAir(ctx.ships?.()?.now.ships, shipNow.construct) ? "See it in the air" : "See it in orbit"} ›</button></p>{/if}
        {#if shipNow.source === "record"}{#key shipNow.construct}<Tags {ctx} address={shipNow.construct} label={shipNow.name || shipNow.construct} />{/key}{/if}
        {#if craft}
          {#key craft.address}<Refuel {ctx} {scene} ship={shipNow} {craft} name={shipNow.name || "This ship"} /><Orders {ctx} {scene} ship={shipNow} />{/key}
          <div class="craft-rows" data-craft-rows={craft.address}>
          {#key craft.address}<StateRow session={ctx.session} construct={craft} way={stateWay(ws.desk, ctx.session.seat.authority === "gm")} now_s={ws.time?.now_s} tick={ws.revision} bind:standing={craftStanding} bind:design={craftDesign} />{/key}
          {#if shipNow}{#key craft.address}<AttachRow session={ctx.session} system={scene.system} ship={shipNow} ships={ctx.ships?.()?.now.ships ?? []} way={stateWay(ws.desk, ctx.session.seat.authority === "gm")} />{/key}{#if ["set", "begin"].includes(stateWay(ws.desk, ctx.session.seat.authority === "gm"))}{#key craft.address}<HoldRow session={ctx.session} system={scene.system} construct={craft} ship={shipNow} standing={craftStanding?.state ?? null} subjects={scene.subjects} /><TowRow session={ctx.session} system={scene.system} construct={craft} ship={shipNow} ships={ctx.ships?.()?.now.ships ?? []} standing={craftStanding?.state ?? null} />{#if ws.time}<DiveRow session={ctx.session} system={scene.system} construct={craft} ship={shipNow} ships={ctx.ships?.()?.now.ships ?? []} subjects={scene.subjects} now_s={ws.time.now_s} onwatch={ctx.goBeside && ((a) => ctx.goBeside!(a.construct, a))} />{/if}<DestroyRow {ctx} system={scene.system} ship={shipNow} ships={ctx.ships?.()?.now.ships ?? []} />{/key}{/if}{/if}
          {#key craft.address}<PartyButton session={ctx.session} {ws} system={scene.system} {craft} name={shipNow?.name || craft.address} />{/key}
          </div>
          {#if craftDesign}{#key craftDesign}<div class="craft-model" data-craft-model={craft.address}><ShipBuilder {ctx} saved={craftDesign.build} states={craftDesign.states} standing={craftStanding} ontrue={beside} readonly /></div>{/key}{/if}
        {/if}
        {#if model}
          {#key modelKey}<div class="craft-model" data-craft-model={model.design ?? model.assembly}><ShipBuilder {ctx} saved={model.build} readonly /></div>{/key}
        {/if}
        {#if mission}
          <section class="mission" data-mission={shipNow.construct} aria-label="Its mission">
            {#if mission.about}<p class="prose">{mission.about}</p>{/if}
            <dl class="ship-facts">{#each mission.facts as f}<dt>{f.label}</dt><dd>{f.text}</dd>{/each}</dl>
            {#if mission.link}<p class="note"><a href={mission.link.href} target="_blank" rel="noopener noreferrer">{mission.link.label}</a></p>{/if}
            {#if mission.credit}<p class="note credit">{mission.credit}</p>{/if}
          </section>
        {/if}
        {#if shipTrack}<p class="note">Its track is drawn on the chart while it is chosen: the flown part solid, the plan ahead dashed.</p>{/if}
      </div>
    </Card>
  {:else}
    <Card title="Nothing selected">
      <p class="prose">Pick a body on the chart, or press Tab to reach the chart and Enter to choose. The card shows its facts here; in edit mode you type new values where they are shown, and drag a body to move its orbit.</p>
    </Card>
  {/if}
  </div>
  {/key}
</div>

<style>
  .craft-rows { padding: 0 18px; }
  .not-kept { padding: 10px 18px; font-size: 13px; line-height: 1.45; }
  .not-kept p { margin: 0 0 8px; }
  .its-path { padding: 0 18px; }
  .its-name {
    margin: 0 18px;
  }
  .names-open {
    display: block;
    height: auto;
    margin: 6px 18px 0;
    padding: 0;
    border: none;
    background: none;
    color: var(--sse-accent-ink);
    font: inherit;
    font-size: 13px;
    text-decoration: underline;
    cursor: pointer;
  }
  .stamps {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 18px 2px;
  }
  .as {
    margin: 0;
    padding: 8px 18px 0;
    font-size: 12px;
    color: var(--sse-accent-ink);
    letter-spacing: 0.04em;
  }
  .theirs {
    padding: 4px 6px 8px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  }
  .grid.line > :global(.field) {
    padding-top: 2px;
    padding-bottom: 2px;
  }
  .grid > :global(.field) {
    border-bottom: var(--sse-line) solid var(--sse-rule);
  }
  .sentence {
    margin: 0;
    padding: 12px 18px 10px;
    font-family: var(--sse-font-display);
    font-size: 16px;
    line-height: 1.45;
    border-bottom: var(--sse-line) solid var(--sse-rule);
  }
  .address {
    margin: 0;
    padding: 8px 18px;
    font-family: var(--sse-font-mono);
    font-size: 11px;
    color: var(--sse-ink-muted);
    border-bottom: var(--sse-line) solid var(--sse-rule);
    overflow-wrap: anywhere;
  }
  .all {
    display: block;
    width: 100%;
    min-height: 40px;
    padding: 8px 18px;
    border: 0;
    background: transparent;
    text-align: left;
    font-family: var(--sse-font-body);
    font-size: 13px;
    color: var(--sse-accent-ink);
    cursor: pointer;
  }
  .all:hover {
    text-decoration: underline;
  }
  .own {
    padding: 8px 18px 10px;
    border-bottom: var(--sse-line) solid var(--sse-rule);
  }
  .own h3 {
    margin: 0 0 4px;
    font-size: 11px;
    font-weight: 400;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
  }
  .own dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 12px;
    margin: 0;
    font-size: 13px;
  }
  .own dd {
    margin: 0;
  }
  .own .set {
    margin: 6px 0 0;
    font-size: 13px;
  }
  .own .set button {
    font-family: inherit;
    text-align: left;
  }
  .own button {
    padding: 0;
    border: 0;
    background: none;
    color: var(--sse-accent-ink);
    font: inherit;
    font-family: var(--sse-font-mono);
    cursor: pointer;
  }
  .own button:hover {
    text-decoration: underline;
  }
  .published {
    list-style: none;
    margin: 0;
    padding: 8px 18px 10px;
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .published code {
    font-family: var(--sse-font-mono);
    overflow-wrap: anywhere;
  }
  .why {
    grid-column: 1 / -1;
    margin: 0;
    padding: 10px 18px;
    background: var(--sse-ground);
    border-bottom: var(--sse-line) solid var(--sse-rule);
    font-size: 13px;
    line-height: 1.5;
  }
  .ship-facts {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 12px;
    margin: 0;
    padding: 0 18px 10px;
    font-size: 14px;
  }
  .ship-facts dt {
    color: var(--sse-ink-muted);
  }
  .ship-facts dd {
    margin: 0;
  }
  .prose {
    margin: 0;
    padding: 12px 18px 14px;
    font-family: var(--sse-font-display);
    font-size: 15px;
    line-height: 1.5;
  }
  .note {
    margin: 0;
    padding: 10px 18px;
    border-top: var(--sse-line) solid var(--sse-ink);
    font-family: var(--sse-font-mono);
    font-size: 12px;
    color: var(--sse-accent-ink);
  }
  @media (max-width: 420px) {
    .grid {
      grid-template-columns: repeat(min(var(--cols), 2), minmax(0, 1fr));
    }
  }
</style>
