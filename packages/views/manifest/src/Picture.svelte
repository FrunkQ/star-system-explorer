<script lang="ts">
  // A construct's pictures on the Ships and stations card: the shared Pictures panel (views/pictures) with a ship's
  // own drawn views, the ship from its parts (the ship builder, CM14b: a kept build, or its catalogue record opened as
  // parts), or a station's design built from its description (the renderer's StationPicture). On the Edit desk the
  // picture is the builder itself and the build is kept with the construct; on Explore and Run the look is fixed
  // (Alex, 24 Nov: play changes what is aboard, never the ship). The old style-and-remix designer is gone (Alex,
  // 28 Nov). Sites with neither take own pictures.
  import { DESIGN_FIELD, buildOf, factOf, shipRecordOf, type Json, type NavShip, type PlayerSubject, type ShipState, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { type BuildRecipe, type DesignRules, type DesignShip, type ShipStyle } from "../../../renderer/src/index.ts";
  import { ShipBuilder } from "../../ship/src/index.ts";
  import StationPicture from "../../ship/src/StationPicture.svelte";
  import { Pictures } from "../../pictures/src/index.ts";

  let {
    ctx,
    construct,
    nav,
    editing = false,
    name,
    station = null,
    design = null,
    standing = null,
  }: {
    ctx: ViewContext;
    construct: PlayerSubject;
    nav: string | NavShip | null;
    editing?: boolean;
    name: string;
    /** A station: its template's words and tags pick the shape (renderer StationPicture); its recipe is kept by the card. */
    station?: { words: string; tags: string[]; ondesign: (r: unknown) => void } | null;
    /** The kept design it is built to (`construct.design` names it): drawn from its parts; changed in the Shipyard. */
    design?: { build: BuildRecipe; states: ShipState[] } | null;
    /** The state it stands in (YD19). */
    standing?: { state: string; from?: string; k?: number } | null;
  } = $props();
  const session = $derived(ctx.session);
  const ws = $derived(ctx.workspace);
  // In orbit, True goes to see it beside its world (UR8).
  const ontrue = $derived(ctx.goBeside && ctx.ships?.()?.now.ships.some((x) => x.construct === construct.address && (x.near || x.aloft)) ? () => ctx.goBeside!(construct.address) : undefined);
  // A ship built from parts (CM14a) is drawn from its build; on the Edit desk the pictures are the builder itself.
  const build = $derived(buildOf(factOf(construct, DESIGN_FIELD)) as BuildRecipe | null);
  let note = $state<string | null>(null);

  // The base-ships pack's rules and styles, served beside the page (scripts/build-shell.sh).
  type Pack = { rules: DesignRules; styles: Record<string, ShipStyle> };
  let pack = $state<Pack | null>(null);
  const SHIPS_PACK = "packs/base-ships.json";
  $effect(() => {
    void fetch(new URL(SHIPS_PACK, document.baseURI))
      .then((r) => r.json())
      .then((p: { provides: { other: { ship_design: DesignRules; ship_styles: Record<string, ShipStyle> } } }) => (pack = { rules: p.provides.other.ship_design, styles: p.provides.other.ship_styles }))
      .catch(() => (pack = null));
  });

  // The ship's full numbers from the kernel.
  let ship = $state<DesignShip | null>(null);
  let gen = 0;
  $effect(() => {
    const n = nav;
    if (!n) return void (ship = null);
    const g = ++gen;
    void shipRecordOf(session, n).then((r) => {
      if (g !== gen) return;
      if (!r.ok) return void ((ship = null), (note = r.message));
      ship = r.ship as unknown as DesignShip;
    });
  });
  const views = $derived(station ? [{ id: "station", label: "Design" }] : design || (ship && pack) ? [{ id: "ship", label: "Ship" }] : []);

  // The build and its free docking ports in one change: each port `port.<id>.*` with where it is and which way it faces
  // (track HC, 29 Nov 2026), so a docking can aim at it. A port the last keep wrote that the build no longer has is
  // cleared (its facts set to nothing, which the kernel reads as no port).
  async function keepBuild(r: BuildRecipe, ports: Record<string, unknown>) {
    const at = construct.address;
    const was = construct.facts.filter((f) => f.field.startsWith("port.") && f.value !== null && !(f.field in ports) && portBuilt(f.field));
    const edits = [
      { address: at, field: DESIGN_FIELD, value: { build: r } as unknown as Json },
      ...Object.entries(ports).map(([field, value]) => ({ address: at, field, value: value as Json })),
      ...was.map((f) => ({ address: at, field: f.field, value: null })),
    ];
    const s = await session.send({ kind: "set_values", edits, at_yr: ws.campaign_now_yr ?? ws.now_yr });
    if (s.status === "applied") note = "Build kept with the ship, with its free ports.";
    else note = s.status === "refused" ? s.reason : "Sent to the game master.";
  }
  // Only ports a build wrote (they carry `.part`) are cleared; a port set by hand or by a template stays.
  const portBuilt = (field: string) => {
    const id = field.split(".")[1];
    return construct.facts.some((f) => f.field === `port.${id}.part` && f.value !== null);
  };
</script>

<Pictures {ctx} subject={construct} {name} {editing} {views} hint={station ? "The shape and remix are kept with it." : design ? "Built to a design: change it in the Shipyard." : views.length ? "Built from parts; the build is kept with the ship." : undefined}>
  {#snippet view(id)}
    {#if id === "station" && station}
      <StationPicture {construct} {name} sums={(a) => session.stationSums(a)} words={station.words} tags={station.tags} locked={!editing} onchange={(r) => editing && station.ondesign(r)} />
    {:else if design}
      {#key design}<ShipBuilder {ctx} saved={design.build} states={design.states} {standing} {ontrue} readonly />{/key}
    {:else if ship && pack}
      <ShipBuilder {ctx} {ship} saved={build} {ontrue} readonly={!editing} {...editing ? { onkeep: keepBuild } : {}} />
    {/if}
  {/snippet}
</Pictures>
{#if note}<p class="small muted" aria-live="polite" data-design-note>{note}</p>{/if}

<style>
  .small { font-size: 12px; margin: 0; }
  .muted { color: var(--sse-ink-muted); }
</style>
