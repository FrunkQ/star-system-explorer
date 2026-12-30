<!--
  The system edit screen (world histories design 2E and 2G). Down one side the system stood on end: the star at the
  top, then each world outward in order of distance, drawn with the chart's own marks, the star's lines as ticks among
  them and the spine coloured through the melting zone, the liquid-water zone and past the frost line. Under it a
  compact key that follows the distance in hand: that distance, the zone when in one, and the line either side. Each
  entry opens its page beside the strip. Exact placing stays with the chart and the card; this hands over to them.
-->
<script lang="ts" module>
  // The base climate pack's liquid-water zone fits, fetched once (undefined where the site does not carry the pack).
  let shippedZone: Promise<unknown> | null = null;
  function baseWaterZone(): Promise<unknown> {
    return (shippedZone ??= fetch("packs/base-climate.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => (p as { provides?: { other?: { water_zone?: unknown } } } | null)?.provides?.other?.water_zone)
      .catch(() => undefined));
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { Mark, NameField } from "../../../chart-grammar/src/index.ts";
  import { STRETCH_WORDS, auWords, linesAround, nameFact, primaryOf, stretchAt, stripRows, zoneTicks, type Json, type SceneSubject, type StarZones, type Stretch, type StripBody, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import NewWorld from "./NewWorld.svelte";
  import StarPage from "./StarPage.svelte";
  import { AddConstruct, WarmTo } from "../../constructs/src/index.ts";
  import { firstHeightKm, worldRadiusM, type ConstructPlace } from "../../../ui-contract/src/index.ts";

  let { ctx, scene }: { ctx: ViewContext; scene: SystemScene } = $props();
  const ws = $derived(ctx.workspace);

  type Page = "world" | "add" | "star" | "construct";
  const star = $derived(primaryOf(scene));
  // Worlds and belts round the primary, by distance (moons stay with their worlds: this is the system's level).
  const bodies = $derived<StripBody[]>(
    scene.subjects
      .filter((s) => (s.kind === "planet" || s.kind === "belt") && (!s.parent || s.parent === star?.address))
      .map((s) => ({ address: s.address, label: s.label, kind: s.kind, au: s.orbit?.a_au ?? (s.band_au ? (s.band_au[0] + s.band_au[1]) / 2 : 0) }))
      .filter((b) => b.au > 0),
  );
  const selected = $derived(scene.subjects.find((s) => s.address === ws.selection));
  let page = $state<Page>(untrack(() => (selected?.kind === "star" ? "star" : selected && bodies.some((b) => b.address === selected.address) ? "world" : bodies.length ? "world" : "add")));
  const world = $derived(page === "world" ? (bodies.find((b) => b.address === ws.selection) ?? null) : null);
  let note = $state<string | null>(null);

  // The star's own facts (the kernel's resolve), for its light now; the system's for its age.
  let facts = $state.raw<Record<string, Record<string, Json>>>({});
  $effect(() => {
    const system = scene.system;
    void ws.revision;
    const branch = ws.branch?.id;
    untrack(() => {
      if (!system) return;
      void ctx.session.resolvedSystem(system, undefined, branch).then((r) => {
        if (r.ok && system === scene.system) facts = r.result.facts as Record<string, Record<string, Json>>;
      });
    });
  });
  const starFacts = $derived(star ? (facts[star.address] ?? {}) : {});
  const num = (f: Record<string, Json>, k: string) => (typeof f[k] === "number" ? (f[k] as number) : null);
  const lum = $derived(num(starFacts, "star.luminosity"));
  const teff = $derived(num(starFacts, "star.effective_temperature"));

  // The lines round the star, from its light now (kernel star_zones). Every distance on the strip is the kernel's. The
  // liquid-water zone's fits come from the stack; while no pack on it gives them, the base climate pack's are offered,
  // as the base atlas is for classes (a stacked pack's always win, in the kernel).
  let zones = $state.raw<StarZones | null>(null);
  let zonesWhy = $state<string | null>(null);
  $effect(() => {
    const [l, t] = [lum, teff];
    untrack(() => {
      if (!(l && t)) return void ((zones = null), (zonesWhy = "The star has no light or temperature yet, so its lines are not drawn."));
      const ask = ctx.session.starZones?.bind(ctx.session);
      if (!ask) return void ((zones = null), (zonesWhy = "This seat cannot work out the star's lines."));
      void baseWaterZone().then((offered) => ask(l, t, offered)).then((r) => {
        zones = r.ok ? r.zones : null;
        zonesWhy = r.ok ? null : r.message;
      });
    });
  });
  const ticks = $derived(zoneTicks(zones));

  // The distance in hand: the slider's while adding, the selected world's otherwise; none on the star's own page.
  let addAu = $state(1);
  const here = $derived(page === "add" ? addAu : (world?.au ?? null));
  const around = $derived(here === null ? null : linesAround(ticks, here));
  const zoneHere = $derived(here === null ? null : stretchAt(zones, here));
  const rows = $derived(stripRows(bodies, ticks, page === "add" ? addAu : null));
  const subjectOf = (a: string): SceneSubject | undefined => scene.subjects.find((s) => s.address === a);

  // A construct (parity P5a): round the star at a distance, or at a world or moon. The chart's ghost does the same by
  // pointer; this is the typed way, from the strip.
  const hosts = $derived(scene.subjects.filter((s) => s.kind !== "star" && s.kind !== "belt" && s.kind !== "zone" && !!s.orbit));
  let constructWhere = $state("");
  const constructPlace = $derived.by<ConstructPlace>(() => {
    const h = hosts.find((s) => s.address === constructWhere);
    return h ? { around: "world", world: h.address, label: h.label, radius_m: worldRadiusM(h), height_km: firstHeightKm(worldRadiusM(h)), angle_deg: 0 } : { around: "star", system: scene.system ?? "", a_au: addAu, angle_deg: 0 };
  });
  function constructAdded(address: string, words: string, secret = false) {
    note = `Put ${words}.${secret ? " Only you know of it." : ""} Ships and stations lists it; fly it from Voyage.`;
    ws.select(address);
  }
  function open(p: Page, address: string | null = null) {
    note = null;
    if (p === "construct") constructWhere = hosts.some((s) => s.address === ws.selection) ? ws.selection! : "";
    page = p;
    if (address) ws.select(address);
  }
  function added(address: string, words: string) {
    note = `Added ${words}. Undo takes it back; drag it along its orbit on the chart, or type exact figures on its card.`;
    page = "world";
    ws.select(address);
  }
  function toChart(address: string) {
    ws.select(address);
    ws.screen = "system";
  }
  const stretchOf = (au: number): Stretch | null => stretchAt(zones, au);

  // The screen fills the area it is mounted in (the area scrolls, and its inner wrapper can be taller than it), so the
  // strip's list and the page scroll on their own and the key stays in sight under the list.
  let fitH = $state(0);
  function fitArea(el: HTMLElement) {
    // The nearest ancestor that scrolls is the area's own box; a wrapper that grows with its content would feed back.
    let area = el.parentElement;
    while (area && !/(auto|scroll|hidden)/.test(getComputedStyle(area).overflowY)) area = area.parentElement;
    if (!area) return;
    // Never taller than the window: on a phone the whole page scrolls and the screen flows instead (see the phone rules).
    const ro = new ResizeObserver(() => (fitH = Math.min(area.clientHeight, window.innerHeight)));
    ro.observe(area);
    return { destroy: () => ro.disconnect() };
  }
</script>

<div class="edit" data-system-edit use:fitArea style:--fit-h={fitH ? `${fitH}px` : undefined}>
  <aside class="strip" aria-label="The system, from the star outward">
    {#if scene.system}<div class="its-name"><NameField session={ctx.session} workspace={ws} address={scene.system} fact={nameFact(facts[scene.system], scene.title ?? "This system")} label="System" /></div>{/if}
    <div class="list">
    {#if star}
      {@const m = ctx.mark(star)}
      <button type="button" class="row star" class:on={page === "star"} onclick={() => open("star", star.address)} data-strip-star style:--z="var(--sse-field-out)">
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><Mark mark={{ ...m, size: Math.min(13, Math.max(9, m.size)) }} cx={20} cy={20} prefix="se" /></svg>
        <span>{star.label}<small>{star.subtitle ?? "the star"}</small></span>
      </button>
    {/if}
    {#each rows as r, i (r.type === "body" ? r.body.address : r.type === "tick" ? `t:${r.tick.key}` : `ghost:${i}`)}
      {@const z = stretchOf(r.type === "body" ? r.body.au : r.type === "tick" ? r.tick.au * 1.0001 : r.au)}
      {#if r.type === "tick"}
        {@const near = around?.inside?.key === r.tick.key || around?.beyond?.key === r.tick.key}
        <div class="tick" class:near title="{r.tick.label}, {auWords(r.tick.au)}" data-z={z ?? ""} data-tick={r.tick.key}><i></i>{#if near}<span>{r.tick.label}</span>{/if}</div>
      {:else if r.type === "ghost"}
        <div class="row ghost" data-z={z ?? ""} data-strip-ghost><span class="plus" aria-hidden="true">+</span><span>New<small>{auWords(r.au)}{z ? ` · ${STRETCH_WORDS[z]}` : ""}</small></span></div>
      {:else}
        {@const s = subjectOf(r.body.address)}
        {@const m = s ? ctx.mark(s) : null}
        <button type="button" class="row" class:on={page === "world" && ws.selection === r.body.address} data-z={z ?? ""} onclick={() => open("world", r.body.address)} data-strip-body={r.body.address}>
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">{#if m}<Mark mark={{ ...m, size: Math.min(11, Math.max(5, m.size)) }} cx={20} cy={20} prefix="se" />{/if}</svg>
          <span>{r.body.label}<small>{auWords(r.body.au)}</small></span>
        </button>
      {/if}
    {/each}
    </div>
    <div class="foot">
    {#if page !== "add"}<button type="button" class="row add" onclick={() => open("add")} data-strip-add><span class="plus" aria-hidden="true">+</span><span>Add a world</span></button>{/if}
    <button type="button" class="row add" class:on={page === "construct"} onclick={() => open("construct")} data-strip-construct><span class="plus sq" aria-hidden="true">+</span><span>Add a construct</span></button>
    {#if here !== null}
      <div class="key" data-strip-key>
        <p class="at"><b>{auWords(here)}</b>{#if zoneHere}<span class="tag" data-z={zoneHere}>{STRETCH_WORDS[zoneHere]}</span>{/if}</p>
        {#if around?.inside}<p><span aria-hidden="true">↑</span> <b>{around.inside.label}</b> {auWords(around.inside.au)}<br /><span class="muted">so here {around.inside.outward}</span></p>{/if}
        {#if around?.beyond}<p><span aria-hidden="true">↓</span> <b>{around.beyond.label}</b> {auWords(around.beyond.au)}<br /><span class="muted">beyond it {around.beyond.outward}</span></p>{/if}
      </div>
    {/if}
    {#if zonesWhy}<p class="muted small" data-zones-why>{zonesWhy}</p>{/if}
    </div>
  </aside>

  <section class="page" aria-live="polite">
    {#if note}<p class="note" role="status" data-edit-note>{note}</p>{/if}
    {#if (page === "star" && star) || world}
      {@const it = subjectOf(world?.address ?? star!.address)}
      {@const line = it?.facts.find((f) => f.field === "name")}
      {#if it && line}<div class="its-name"><NameField session={ctx.session} workspace={ws} address={it.address} fact={line} /></div>{/if}
    {/if}
    {#if page === "star" && star}
      <StarPage {ctx} {star} {starFacts} systemFacts={facts[scene.system ?? ""] ?? {}} system={scene.system ?? ""} onadd={() => open("add")} />
    {:else if page === "construct" && star}
      <label class="where">Where
        <select bind:value={constructWhere} data-construct-where>
          <option value="">Round {star.label}</option>
          {#each hosts as h (h.address)}<option value={h.address}>At {h.label}</option>{/each}
        </select>
      </label>
      {#key constructWhere}<AddConstruct session={ctx.session} workspace={ws} place={constructPlace} star={star.label} starAt={star.address} onadded={constructAdded} />{/key}
      <p class="muted small">Stock ships, stations and sites from the packs in the stack. An elevator, a mirror, a sunshade or a ringworld is under Build a megastructure; a ship of your own is made in the Ship builder.</p>
    {:else if page === "add" && star}
      <NewWorld {ctx} {scene} {star} bind:au={addAu} onadded={added} />
    {:else if world}
      {@const s = subjectOf(world.address)}
      <h2 data-world-title>{world.label}</h2>
      <p class="lede">{s?.subtitle ? `${s.subtitle}, ` : ""}{auWords(world.au)} from {star?.label ?? "its star"}{#if zoneHere}<span class="tag" data-z={zoneHere}>{STRETCH_WORDS[zoneHere]}</span>{/if}</p>
      <div class="ways">
        <button type="button" class="primary" onclick={() => toChart(world.address)} data-to-chart>Place it on the chart</button>
        <button type="button" disabled title="Waits on the kernel's requirement profiles (K11, K14) and the air that ages (AG1 to AG3): the goal and its routes are worked out by the physics, never made up here">Change its history</button>
        <button type="button" disabled title="Waits on the same, and on the megastructures' components that change a world">Terraform it</button>
      </div>
      {#if s?.kind === "planet"}{#key world.address}<WarmTo session={ctx.session} workspace={ws} world={world.address} label={world.label} onadded={(_a, words) => (note = `Built ${words}.`)} />{/key}{/if}
      <p class="muted small">On the chart, drag it along its orbit, or open its card and type its figures: that is where it is set exactly.</p>
    {:else}
      <h2>{scene.title ?? "This system"}</h2>
      <p class="muted">Press the star to change it, a world to open it, or Add a world.</p>
    {/if}
  </section>
</div>

<style>
  .edit {
    display: grid;
    grid-template-columns: minmax(150px, 210px) minmax(0, 1fr);
    gap: 24px;
    height: var(--fit-h, 100%);
    overflow: hidden;
    padding: 12px 16px 0;
    box-sizing: border-box;
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
  }
  .strip {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .its-name {
    max-width: 320px;
    margin-bottom: 10px;
  }
  .list {
    display: grid;
    align-content: start;
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }
  .foot {
    display: grid;
    flex: none;
    padding-bottom: 12px;
  }
  .row,
  .tick {
    --z: var(--sse-rule);
    position: relative;
    display: grid;
    grid-template-columns: 40px 1fr;
    gap: 8px;
    align-items: center;
  }
  /* The spine: a line down the middle of the marks' column, coloured by the stretch each entry sits in. */
  .row::before,
  .tick::before {
    content: "";
    position: absolute;
    left: 19px;
    top: 0;
    bottom: 0;
    width: 3px;
    background: var(--z);
  }
  .row.add::before {
    bottom: 50%;
    background: var(--sse-rule);
  }
  .row {
    min-height: 44px;
    padding: 2px 4px 2px 0;
    border: var(--sse-line) solid transparent;
    background: none;
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
    border-radius: 8px;
    transition: transform var(--sse-motion-quick, 120ms) var(--sse-ease, ease-out);
  }
  .row:hover {
    border-color: var(--sse-rule);
  }
  .row:active {
    transform: translateY(1px);
  }
  .row.on {
    border-color: var(--sse-accent);
    background: var(--sse-ground-raised);
  }
  .row svg,
  .row .plus {
    position: relative;
    z-index: 1;
    justify-self: center;
  }
  .row small {
    display: block;
    font-weight: 400;
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .ghost {
    border: var(--sse-line) dashed var(--sse-accent);
    cursor: default;
  }
  .plus {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    border: 2px dashed var(--sse-ink-muted);
    background: var(--sse-ground);
    color: var(--sse-ink-muted);
  }
  .plus.sq {
    border-radius: 6px;
  }
  .tick {
    min-height: 8px;
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .tick i {
    position: relative;
    z-index: 1;
    justify-self: center;
    width: 12px;
    height: 3px;
    border-radius: 2px;
    background: var(--z);
    opacity: 0.8;
  }
  .tick.near {
    min-height: 20px;
    line-height: 20px;
  }
  .tick.near i {
    width: 20px;
    opacity: 1;
  }
  .key {
    margin-top: 10px;
    padding-top: 8px;
    border-top: var(--sse-line) solid var(--sse-rule);
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .key p {
    margin: 0 0 6px;
  }
  .key b {
    color: var(--sse-ink);
  }
  .key .at {
    font-size: 13px;
  }
  .tag {
    --z: var(--sse-ink-muted);
    display: inline-block;
    margin-left: 6px;
    padding: 0 8px;
    border-radius: 999px;
    border: var(--sse-line) solid var(--z);
    color: var(--z);
    font-size: 11px;
    font-weight: 600;
  }
  .page {
    max-width: 760px;
    min-height: 0;
    overflow: auto;
    padding-bottom: 24px;
  }
  h2 {
    margin: 0 0 6px;
    font-family: var(--sse-font-display);
  }
  .lede {
    margin: 0 0 12px;
  }
  .ways {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 8px 0;
  }
  .ways button {
    height: 36px;
    padding: 0 14px;
    border: var(--sse-line) solid var(--sse-rule);
    background: var(--sse-ground-raised);
    color: inherit;
    font: inherit;
    border-radius: 6px;
    cursor: pointer;
  }
  .ways button.primary {
    border-color: var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .ways button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .note {
    margin: 0 0 12px;
    padding: 8px 10px;
    border-left: 3px solid var(--sse-accent);
    background: var(--sse-ground-raised);
  }
  .muted {
    color: var(--sse-ink-muted);
  }
  .small {
    font-size: 13px;
  }
  /* The three stretches, last so they win over a row's or a tag's plain line. */
  [data-z="melting"] {
    --z: var(--sse-field-out);
  }
  [data-z="water"] {
    --z: var(--sse-zone-ink);
  }
  [data-z="frost"] {
    --z: var(--sse-field-in);
  }
  @media (max-width: 640px) {
    .edit {
      grid-template-columns: 64px minmax(0, 1fr);
      gap: 12px;
      padding: 8px 8px 0;
      height: auto;
      overflow: visible;
    }
    .list,
    .page {
      overflow: visible;
    }
    .row,
    .tick {
      grid-template-columns: 1fr;
      justify-items: center;
      text-align: center;
      font-size: 11px;
    }
    .row::before,
    .tick::before {
      left: calc(50% - 1.5px);
    }
    .row > span:last-child,
    .tick span {
      position: relative;
      z-index: 1;
      background: var(--sse-ground);
    }
    .key {
      display: none;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .row {
      transition: none;
    }
  }
</style>
