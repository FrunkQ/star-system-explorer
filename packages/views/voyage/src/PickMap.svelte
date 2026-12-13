<!--
  The place picker's map (TV20, ship flight design 8D): the system chart the app already has, in pick mode. It is the
  same chart (any view style its controls offer, the same zoom and framing), but a press picks the destination instead
  of the selection, and the destination is what it shows chosen. A press only picks, so the course the flight computer
  shows stays drawn in the star's frame (FL3); a double press or "Moons of" frames a world to pick one of its moons.
  Presentation only.
-->
<script lang="ts">
  import type { Json, SystemScene, ViewContext, Workspace } from "../../../ui-contract/src/index.ts";
  import SystemChart from "../../system-chart/src/SystemChart.svelte";

  let {
    ctx,
    scene,
    picked,
    onpick,
    course = null,
  }: {
    ctx: ViewContext;
    scene: SystemScene;
    picked: string | null;
    onpick: (address: string) => void;
    /** The course the flight computer recommends (or the one opened), the kernel's track in the star's frame: drawn on the map. */
    course?: readonly (readonly [number, number, number])[] | null;
  } = $props();
  const PARAMS: Record<string, Json> = { zoom: 1, centre_x: 0.5, grid_step: 160, grid_labels: false, labels: "all", unsurveyed_hatch: false };
  // The workspace as the chart sees it: everything shared, except that the selection is the destination and a press picks it.
  const pickCtx = $derived.by((): ViewContext => {
    const ws = ctx.workspace;
    const view = new Proxy(ws, {
      get(t, k) {
        if (k === "selection") return picked;
        if (k === "select") return (a: string | null) => a && onpick(a);
        // Picking never edits: no dragging a world's orbit while choosing where to go.
        if (k === "mode") return "view";
        const v = Reflect.get(t, k, t);
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      },
      set(t, k, v) {
        return Reflect.set(t, k, v, t);
      },
    }) as Workspace;
    return { ...ctx, workspace: view, params: PARAMS };
  });
</script>

<div class="pickmap" data-pick-map={picked ?? ""}>
  <SystemChart ctx={pickCtx} {scene} params={PARAMS} {course} pressFrames={false} />
</div>

<style>
  .pickmap {
    position: relative;
    height: clamp(280px, 46vh, 520px);
    border: 1px solid var(--sse-rule);
    overflow: hidden;
  }
</style>
