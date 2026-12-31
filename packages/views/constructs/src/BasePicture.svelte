<!--
  A base drawn small as it stands (BM1): all of it with its roads, or the rooms close to, turned with a press. The
  renderer's small picture draws it with no graphics card, so it follows every change by hand.
-->
<script lang="ts">
  import { belowTheRoof, builtModel, smallPicture, type Library, type BuildRecipe, type BuiltWay } from "../../../renderer/src/index.ts";
  import type { PartsPalette } from "../../../ui-contract/src/index.ts";

  let { pieces, ways = [], palette, space = false, afloat = false, rooms = 0, vehicles = [], library = null }: {
    pieces: readonly { recipe: BuildRecipe; east_m: number; north_m: number }[];
    ways?: readonly BuiltWay[];
    palette: PartsPalette;
    /** In orbit: no ground under it. */
    space?: boolean;
    /** Hung in a world's air: its foot down, and nothing under it. */
    afloat?: boolean;
    rooms?: number;
    /** What it drives, each parked with its nose some way; `palette` is every part they are made of. */
    vehicles?: readonly { recipe: BuildRecipe; palette: PartsPalette; east_m: number; north_m: number; faces_deg: number }[];
    /** What the vehicles are painted and made of. */
    library?: Library | null;
  } = $props();

  /** Each vehicle's shape is worked out once, however often the base is laid out again. */
  const drawn = new Map<BuildRecipe, ReturnType<typeof builtModel>>();
  let canvas: HTMLCanvasElement | undefined = $state();
  let turnBy = $state(28);
  let close = $state(false);
  const GROUND: [number, number, number] = [0.13, 0.115, 0.09];
  /** Plain haze: what the air there looks like is the way down's to draw. */
  const HAZE: [number, number, number] = [0.2, 0.19, 0.18];
  const SKY: [number, number, number] = [0.004, 0.005, 0.009];
  $effect(() => {
    const c = canvas;
    if (!c || !pieces.length) return;
    const models: Parameters<typeof smallPicture>[0]["models"] = (close ? pieces.slice(0, 1) : pieces).flatMap((p) => {
      const model = builtModel(close && afloat ? belowTheRoof(p.recipe) : p.recipe, palette);
      return model ? [{ model, east_m: p.east_m, north_m: p.north_m }] : [];
    });
    if (!space && !close) for (const v of vehicles) {
      const model = drawn.get(v.recipe) ?? builtModel(v.recipe, v.palette, {}, 16, library ? { forms: library } : {});
      drawn.set(v.recipe, model);
      if (model) models.push({ model, east_m: v.east_m, north_m: v.north_m, faces_deg: v.faces_deg });
    }
    const data = smallPicture({ models, ...(!space && !close ? { ways } : {}), space, ground: afloat ? HAZE : GROUND, sky: SKY }, c.width, c.height, turnBy, afloat ? 8 : undefined);
    c.getContext("2d")?.putImageData(new ImageData(data, c.width, c.height), 0, 0);
  });
</script>

<div class="shown">
  <canvas bind:this={canvas} width="960" height="440" aria-label="The base as it will stand" data-base-picture data-rooms={rooms} data-pieces={pieces.length} data-vehicles={vehicles.length}></canvas>
  <div class="turn">
    <button type="button" onclick={() => (turnBy -= 45)} aria-label="Turn it left">⟲</button>
    <button type="button" onclick={() => (turnBy += 45)} aria-label="Turn it right">⟳</button>
    {#if pieces.length > 1 || afloat}<button type="button" aria-pressed={close} onclick={() => (close = !close)} data-base-close>{close ? "All of it" : "Closer"}</button>{/if}
  </div>
</div>

<style>
  .shown {
    position: relative;
  }
  canvas {
    width: 100%;
    height: auto;
    display: block;
    border-radius: 6px;
  }
  .turn {
    position: absolute;
    right: 6px;
    bottom: 6px;
    display: flex;
    gap: 2px;
    background: color-mix(in srgb, var(--sse-ground) 70%, transparent);
    border-radius: 4px;
  }
  button {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 4px;
    color: var(--sse-ink-muted);
    padding: 3px 9px;
    cursor: pointer;
  }
  button:hover {
    border-color: var(--sse-ink-muted);
  }
  button[aria-pressed="true"] {
    border-color: var(--sse-accent);
  }
</style>
