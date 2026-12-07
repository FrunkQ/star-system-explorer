<!--
  The ship builder on the Workshop (CM14b): it opens on the first catalogue ship (the default, Alex 27 Nov 11:47:
  "generally they will be working from a catalogue of premade ships"), and "Example ships" in the builder opens any
  other, or a blank build. Each catalogue ship opens as palette parts (convert on open). "Keep as a design" keeps the
  build in the store of things the user makes (made.ts kind `ships`, saved with the campaign), and kept designs open
  from the same list; a build is kept with one ship on its card's Edit desk pictures, where it then flies as built.
-->
<script lang="ts">
  import type { BuildRecipe, DesignShip } from "../../../renderer/src/index.ts";
  import { STOCK_SHIPS, onMade, readMade, shipRecordOf, writeMade, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
  import { ShipBuilder } from "../../ship/src/index.ts";

  let { ctx, scene = null }: { ctx: ViewContext; scene?: SystemScene | null } = $props();
  let pick = $state<string>(STOCK_SHIPS[0]?.id ?? "");
  let ship = $state<DesignShip | null>(null);
  let note = $state<string | null>(null);

  // Designs kept here, by id; opened from the builder's list beside the catalogue.
  type Design = { id: string; name: string; build: BuildRecipe };
  const MINE = "mine:";
  const readMine = () => readMade("ships") as unknown as Design[];
  let mine = $state<Design[]>(readMine());
  $effect(() => onMade((k) => k === "ships" && (mine = readMine())));
  const catalogue = $derived([...mine.map((d) => ({ id: `${MINE}${d.id}`, name: `${d.name} (your design)` })), ...STOCK_SHIPS]);
  const design = $derived(pick.startsWith(MINE) ? (mine.find((d) => `${MINE}${d.id}` === pick) ?? null) : null);
  function keepDesign(r: BuildRecipe) {
    const id = design?.id ?? (`${r.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ship") + `-${Date.now().toString(36)}`;
    const next = [...mine.filter((d) => d.id !== id), { id, name: r.name, build: r }];
    const why = writeMade("ships", next);
    mine = next;
    note = why ? `${r.name} is kept for this page only: ${why}.` : `${r.name} is kept as a design: it opens from the list, and travels with the campaign file.`;
    pick = `${MINE}${id}`;
  }

  let gen = 0;
  $effect(() => {
    const id = pick;
    const g = ++gen;
    if (!id || id.startsWith(MINE)) return void (ship = null);
    void shipRecordOf(ctx.session, id).then((r) => {
      if (g !== gen) return;
      if (!r.ok) return void ((ship = null), (note = r.message));
      ((note = null), (ship = r.ship as unknown as DesignShip));
    });
  });

  // The builder is a working screen: it fills the area it scrolls in, to the bottom edge, as the mock-up does.
  let el = $state<HTMLElement | null>(null);
  let fillH = $state<number | null>(null);
  $effect(() => {
    if (!el) return;
    let box: HTMLElement | null = el.parentElement;
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    const host = box ?? document.documentElement;
    const fit = () => el && (fillH = Math.max(420, host.clientHeight - (el.getBoundingClientRect().top - (box ? box.getBoundingClientRect().top : 0)) - 4));
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    fit();
    return () => ro.disconnect();
  });
</script>

<section class="screen" data-builder-screen data-opened={pick} bind:this={el} style={fillH ? `height: ${fillH}px` : ""}>
  {#if note}<p class="note">{note}</p>{/if}
  {#key pick}<ShipBuilder {ctx} {ship} {scene} saved={design?.build ?? null} {catalogue} onopen={(id) => (pick = id)} onkeep={(r) => keepDesign(r)} keepLabel="Keep as a design" />{/key}
</section>

<style>
  .screen { display: grid; grid-template-rows: auto minmax(0, 1fr); padding: 0.5em; box-sizing: border-box; min-width: 0; }
  .screen > :global(.builder) { height: 100%; min-height: 0; }
  .note { color: var(--sse-ink-muted); font-size: 0.85em; }
</style>
