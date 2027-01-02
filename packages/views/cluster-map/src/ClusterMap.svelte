<!--
  Galaxies nearby in the one frame (UF2; grand zoom GZ5, GZ6): a sphere of space centred on our galaxy, every galaxy
  the kernel's sky knows within the reach at its real place, drawn by Nearby. The picture fills the frame; the reach and
  the galaxy's card are the info panel; the words, the scale and our satellites' time go to the frame. Chart is laid in
  space (one render engine design 18.10): from Above the flat page, turned the old 3D. The place in view is home's own
  cell, named after it, with its galaxies below it; the halo-by-halo catalogue of a cell is the level's Halo cells
  screen. Read only, GM only. Presentation only: the numbers are the kernel's.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import type { LevelPicture } from "../../../renderer/src/index.ts";
  import Nearby from "./Nearby.svelte";
  import { CLUSTER_CONTROLS } from "./controls.ts";
  import { DEFAULT_VIEW, announcePlace, canNameGalaxy, cellHalo, cellId, cellName, exposureScale, galaxyLabel, hudOn, nameGalaxy, partShows, viewOptions, type GalaxyNames, type HomeGalaxy, type Json, type SystemScene, type ViewContext, type ViewPort } from "../../../ui-contract/src/index.ts";

  let { ctx, params, onport }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json>; onport?: (p: ViewPort | null) => void } = $props();
  // A link naming one galaxy opens with it picked (a halo's address); otherwise the GM's pick when it is a galaxy.
  const first = untrack(() => {
    const p = String(params.place ?? "");
    if (cellHalo(p)) return p;
    const sel = ctx.workspace.selection;
    return sel && cellHalo(sel) ? sel : null;
  });
  const view = $derived(ctx.workspace.view ?? DEFAULT_VIEW);
  const shown = $derived(viewOptions(CLUSTER_CONTROLS, view).shown);
  const nearbySeen = $derived(shown.seen === "edge" ? "edge" : shown.seen === "above" ? "above" : shown.seen === "free" ? "free" : "tilted");
  const tick = (id: string) => hudOn(CLUSTER_CONTROLS, view, shown.hud, id);
  let homeAt = $state(0);
  let root = $state<HTMLDivElement | null>(null);

  // The place line: home's own cell is the place in view ("Milky Way neighbourhood"), its galaxies biggest first below it.
  let home = $state<HomeGalaxy | null>(null);
  void untrack(() => ctx.session.homeGalaxy()).then((r) => {
    if (r.ok) home = r.home;
  });
  // Given names, read again after every change (naming one, undoing it).
  let given = $state.raw<GalaxyNames>({});
  $effect(() => {
    void ctx.workspace.revision;
    void ctx.session.galaxyNames().then((n) => (given = n));
  });
  const PLACE_CHILDREN = 24;
  $effect(() => {
    const h = home;
    if (!h) return;
    void ctx.session.haloCell({ cell: [...h.cell], min_mass_msun: 1e10 }).then((r) => {
      if (!r.ok || !root) return;
      const c = r.cell;
      const nameOf = (a: string) => galaxyLabel(a, given, h.halo);
      announcePlace(root, { scale: "cluster", id: cellId(c.index), name: cellName(c.index, c.haloes[0]?.address, h.cell, given, h.halo), children: c.haloes.slice(0, PLACE_CHILDREN).map((x) => ({ id: x.address, name: nameOf(x.address) })) });
    });
  });

  $effect(() => () => {
    ctx.workspace.frame = null;
  });
  const chart = (a: string) => {
    ctx.workspace.select(a);
    root?.dispatchEvent(new CustomEvent("sse:explore", { bubbles: true, detail: { section: "galaxy" } }));
  };
</script>

<div class="clu" data-cluster-style={shown.style} data-cluster-seen={shown.seen} bind:this={root}>
  <Nearby
    session={ctx.session}
    look={shown.style === "true" ? "true" : shown.style === "wireframe" ? "wireframe" : "3d"}
    wire={shown.wire}
    seen={nearbySeen}
    scale={shown.scale === "real" ? "real" : "readable"}
    hud={shown.hud}
    names={tick("names")}
    lines={tick("scale")}
    paths={tick("orbits")}
    {first}
    {homeAt}
    {given}
    {home}
    picture={(ctx.picture as LevelPicture | undefined) ?? null}
    exposure={exposureScale(shown.camera, null)}
    grade={shown.grade}
    reframe={shown.framed}
    onturned={() => ctx.workspace.turned?.()}
    {onport}
    onname={canNameGalaxy(ctx.session, ctx.workspace) ? (a, t) => nameGalaxy(ctx.session, ctx.workspace, a, t, given, home?.halo ?? null) : undefined}
    readOnly={!!ctx.workspace.desk && !partShows("ruler", ctx.workspace.desk)}
    onframe={(f) => (ctx.workspace.frame = { ...f, home: () => homeAt++ })}
    onchart={chart}
  />
</div>

<style>
  .clu {
    position: absolute;
    inset: 0;
    color: var(--sse-ink);
    font-size: 13px;
  }
  @media (max-width: 760px) {
    .clu {
      position: static;
    }
  }
</style>
