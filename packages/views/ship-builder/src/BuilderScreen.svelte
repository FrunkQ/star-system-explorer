<!--
  The ship builder on the Workshop (CM14b): it opens on the first catalogue ship (the default, Alex 27 Nov 11:47:
  "generally they will be working from a catalogue of premade ships"), and "Example ships" in the builder opens any
  other, or a blank build. Each catalogue ship opens as palette parts (convert on open). "Keep as a design" keeps the
  build as one of the campaign's ship designs (SD1, kernel `keep_design`), and kept designs open from the same list; a build is kept with one ship on its card's Edit desk pictures, where it then flies as built.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { dressed, everyPart, withSizes, type BuildRecipe, type DesignShip } from "../../../renderer/src/index.ts";
  import { SHIP_DESIGN_FORMAT, STOCK_SHIPS, designIdOf, kindOfDesign, packDesigns, readPartsFile, shipRecordOf, type ShipDesign, type ShipState, type SystemScene, type ViewContext, type ViewPort } from "../../../ui-contract/src/index.ts";
  import { ShipBuilder } from "../../ship/src/index.ts";
  import BaseYard from "./BaseYard.svelte";
  import { DESIGN_ABOUT } from "./photograph-build.ts";

  let { ctx, scene = null, onport }: { ctx: ViewContext; scene?: SystemScene | null; onport?: (p: ViewPort | null) => void } = $props();
  // Opens in the look the GM's view is in (Wireframe or 3D), so a postcard taken here keeps it.
  const look = untrack(() => (ctx.workspace.view?.style === "wireframe" ? "wire" : "3d"));
  // Two benches, one place (BM1; Alex 26 Dec 2026: "a separate tab maybe, a different name, but same area in UI").
  let bench = $state<"ships" | "bases">("ships");
  // What stands on the ground opens on the bases' bench, not among the ships.
  const afloat = (d: ShipDesign) => kindOfDesign(d.class ?? "ship") !== "site";
  let pick = $state<string>(STOCK_SHIPS[0]?.id ?? "");
  let ship = $state<DesignShip | null>(null);
  let note = $state<string | null>(null);

  // The campaign's own designs (SD1): kept through the one logged door (`keep_design`), so they travel with the
  // campaign and reach the players; opened from the builder's list beside the catalogue. Only designs made from a build
  // open here (one made from a ship record or a pack ship opens as that catalogue ship).
  type Mine = { id: string; name: string; build: BuildRecipe; states: ShipState[]; was: ShipDesign };
  const MINE = "mine:";
  let mine = $state<Mine[]>([]);
  // A design changed from outside this screen (Orac's Accept or Undo) is drawn afresh, even where it was already open.
  let fresh = $state(0);
  $effect(() => {
    void ctx.workspace.revision;
    void ctx.workspace.yardAsk;
    void ctx.session.designs().then((r) => {
      if (!r.ok) return;
      mine = r.designs.flatMap((d) => ("build" in d.design.made && afloat(d.design) ? [{ id: d.id, name: d.name || d.id, build: dressed(d.design.made.build as BuildRecipe, d.design.look), states: d.design.states ?? [], was: d.design }] : []));
      const ask = ctx.workspace.yardAsk;
      if (ask && mine.some((d) => d.id === ask.design)) {
        ctx.workspace.yardAsk = null;
        bench = "ships";
        note = null;
        pick = `${MINE}${ask.design}`;
        fresh++;
      } else if (ask && theirs.some((d) => d.id === ask.design)) {
        // A pack's own ship opens as the pack has it (a postcard of one names it).
        ctx.workspace.yardAsk = null;
        bench = "ships";
        note = null;
        pick = `${PACK}${ask.design}`;
      } else if (pick.startsWith(MINE) && !mine.some((d) => `${MINE}${d.id}` === pick)) pick = STOCK_SHIPS[0]?.id ?? "";
    });
  });
  // A postcard's camera (ws.aim), taken once the ship it names is on the stage: its parts are read first, so the port is
  // asked again until it can, or until the camera is wanted elsewhere.
  let port = $state.raw<ViewPort | null>(null);
  function onyard(p: ViewPort | null) {
    port = p;
    onport?.(p);
  }
  $effect(() => {
    const [a, p, d] = [ctx.workspace.aim, port, design ?? fromPack];
    if (!a || !p || !d || a.about.split("#")[0] !== `${DESIGN_ABOUT}${d.id}`) return;
    let live = true;
    // Asked outside the effect: a port reads the builder's own state, which moves as the camera is placed.
    const ask = async () => {
      for (let i = 0; i < 100 && live; i++) {
        const r = await p.aim(a);
        if (!live) return;
        if (r.ok) return void (ctx.workspace.aim === a && (ctx.workspace.aim = null));
        await new Promise((next) => setTimeout(next, 200));
      }
    };
    untrack(() => void ask());
    return () => void (live = false);
  });
  // OS1: Orac is told which design is open, where it is one he can read; the GM finishes the sentence.
  function askOrac() {
    const d = design ?? fromPack;
    ctx.askOrac?.(d ? `${design ? "Change my design" : "Start from the design"} "${d.name}" (design:${d.id}): ` : "Design a ship: ");
  }
  // A pack's ships and stations open as they are, after the catalogue's; keeping one keeps a copy as the campaign's own.
  const PACK = "pack:";
  const theirs = $derived.by(() => {
    void ctx.workspace.revision;
    return packDesigns(ctx.session.stack().base).flatMap(({ design: d }) => (["ship", "vehicle", "station"].includes(d.class ?? "") && "build" in d.made && afloat(d) ? [{ id: d.id, name: d.name || d.id, build: dressed(d.made.build as BuildRecipe, d.look), states: d.states ?? [], was: d }] : []));
  });
  const fromPack = $derived(pick.startsWith(PACK) ? (theirs.find((d) => `${PACK}${d.id}` === pick) ?? null) : null);
  const catalogue = $derived([...mine.map((d) => ({ id: `${MINE}${d.id}`, name: `${d.name} (your design)` })), ...STOCK_SHIPS, ...theirs.map((d) => ({ id: `${PACK}${d.id}`, name: d.name, ...(d.was.class === "vehicle" ? { vehicle: true } : {}), drive: d.was.class === "station" ? "a station from a pack" : "from a pack" }))]);
  const design = $derived(pick.startsWith(MINE) ? (mine.find((d) => `${MINE}${d.id}` === pick) ?? null) : null);
  async function keepDesign(r: BuildRecipe, states: ShipState[]) {
    const taken = new Set(mine.map((d) => d.id));
    let id = design?.id ?? designIdOf(r.name);
    for (let n = 2; !design && taken.has(id); n++) id = `${designIdOf(r.name)}-${n}`;
    // What the builder does not edit (the words about it, the year its parts are read at) stays with the design.
    const { states: _, ...was } = $state.snapshot((design ?? fromPack)?.was ?? null) ?? ({} as Partial<ShipDesign>);
    const file = await readPartsFile();
    const next: ShipDesign = withSizes({ class: "ship", ...was, format: SHIP_DESIGN_FORMAT, id, name: r.name, made: { build: r }, ...(states.length ? { states } : {}) }, file && everyPart(file.palette, ctx.session.stack().base));
    const kept = await ctx.session.keepDesign(next);
    if (!kept.ok) return void (note = `${r.name} was not kept: ${kept.message}.`);
    mine = [...mine.filter((d) => d.id !== id), { id, name: r.name, build: r, states, was: next }];
    note = `${r.name} is kept as a design: it opens from the list, travels with the campaign, and a ship can be built to it.`;
    pick = `${MINE}${id}`;
  }

  let gen = 0;
  $effect(() => {
    const id = pick;
    const g = ++gen;
    if (!id || id.startsWith(MINE) || id.startsWith(PACK)) return void (ship = null);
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
    // Never past the window: on a phone the area grows with what is in it, so its own height would feed back and the
    // screen would grow for ever.
    const fit = () => {
      if (!el) return;
      const top = box ? box.getBoundingClientRect().top : 0;
      const seen = window.innerHeight - (box ? top + document.documentElement.scrollTop : 0);
      fillH = Math.max(420, Math.min(host.clientHeight, seen) - (el.getBoundingClientRect().top - top) - 4);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(host);
    fit();
    return () => ro.disconnect();
  });
</script>

<section class="screen" data-builder-screen data-opened={pick} bind:this={el} style={fillH ? `height: ${fillH}px` : ""}>
  <div class="benches" role="tablist" aria-label="Shipyard">
    <button type="button" role="tab" aria-selected={bench === "ships"} onclick={() => (bench = "ships")} data-bench="ships">Ships</button>
    <button type="button" role="tab" aria-selected={bench === "bases"} onclick={() => (bench = "bases")} data-bench="bases">Base yard</button>
    <span class="grow"></span>
    {#if ctx.openHelp}<button type="button" onclick={() => ctx.openHelp?.("ships")} data-yard-help>How to build a ship</button>{/if}
    {#if ctx.askOrac && bench === "ships"}<button type="button" onclick={askOrac} title="Say what the ship is for in plain words, and Orac drafts her" data-ask-orac>Ask Orac</button>{/if}
  </div>
  {#if bench === "bases"}<BaseYard {ctx} {scene} />{:else}
  {#if note || (ctx.publish && (design || mine.length > 1))}<div class="top">
    {#if note}<p class="note">{note}</p>{/if}
    {#if ctx.publish && design}
      <button type="button" class="link" data-builder-publish={design.id} onclick={() => ctx.publish?.([`designs/${design!.id}`])}>Publish {design.name} to Explorers…</button>
    {/if}
    {#if ctx.publish && mine.length > 1}
      <button type="button" class="link" data-builder-publish-all onclick={() => ctx.publish?.(mine.map((d) => `designs/${d.id}`))}>Publish all {mine.length} of your designs…</button>
    {/if}
  </div>{/if}
  {#key `${pick} ${fresh}`}<ShipBuilder {ctx} {ship} {scene} saved={(design ?? fromPack)?.build ?? null} states={(design ?? fromPack)?.states ?? []} {catalogue} onopen={(id) => (pick = id)} onkeep={(r, _ports, states) => keepDesign(r, states)} keepLabel="Keep as a design" onport={onyard} {look} about={design || fromPack ? `design:${(design ?? fromPack)!.id}` : undefined} />{/key}
  {/if}
</section>

<style>
  .screen { display: flex; flex-direction: column; gap: 4px; padding: 0.5em; box-sizing: border-box; min-width: 0; }
  .screen > :global(.builder), .screen > :global(.yard) { flex: 1; height: auto; min-height: 0; }
  .benches { display: flex; flex-wrap: wrap; gap: 2px; }
  .grow { flex: 1; }
  .benches button { background: none; border: 0; border-bottom: 2px solid transparent; padding: 3px 10px; color: var(--sse-ink-muted); font: inherit; cursor: pointer; }
  .benches button[aria-selected="true"] { color: var(--sse-ink); border-bottom-color: var(--sse-accent); }
  .note { color: var(--sse-ink-muted); font-size: 0.85em; margin: 0; }
  .top { display: flex; flex-wrap: wrap; gap: 0.4em 1em; align-items: baseline; }
  .link { background: none; border: 0; padding: 0; color: var(--sse-accent, inherit); text-decoration: underline; cursor: pointer; font: inherit; font-size: 0.85em; }
</style>
