<!--
  The one place picker (TV20, ship flight design 8D; Alex, question 24: one shared component). The system chart in
  pick mode above, the places of the world picked below, every place with its verdict. The same picker chooses a
  flight's destination, the next stop of an itinerary, and, for the GM, where to put any construct at once (Move,
  "teleport": not flown, and the log says so). What a press means is the caller's (`purpose`); the picker only picks.
  Presentation only.
-->
<script lang="ts">
  import type { PlaceRow, SystemScene, ViewContext } from "../../../ui-contract/src/index.ts";
  import PickMap from "./PickMap.svelte";
  import PlacePicker from "./PlacePicker.svelte";

  let {
    ctx,
    scene,
    purpose,
    world,
    worldName,
    map = true,
    placesAsk,
    sites,
    picked = null,
    course = null,
    gm = false,
    moving = null,
    onworld,
    onplace,
    onmove,
  }: {
    ctx: ViewContext;
    scene: SystemScene;
    purpose: "to" | "stop" | "move";
    /** The world picked (its places are listed). */
    world: string | null;
    worldName: string;
    /** Draw the map here (false when the caller shows its own picture, the orbits in a line). */
    map?: boolean;
    placesAsk: Parameters<NonNullable<ViewContext["session"]["placesFor"]>>[0] | null;
    sites?: import("../../../ui-contract/src/index.ts").SiteSpots;
    picked?: string | null;
    /** The course to draw on the map (the flight computer's), the kernel's track in the star's frame. */
    course?: readonly (readonly [number, number, number])[] | null;
    gm?: boolean;
    /** The construct being moved, by name, when the purpose is move. */
    moving?: string | null;
    onworld: (address: string) => void;
    onplace: (p: PlaceRow) => void;
    onmove?: (p: PlaceRow) => void;
  } = $props();
  const ASK = { to: "Pick where to go on the map, then the place there.", stop: "Pick the next stop on the map.", move: "Pick where to put it on the map, then press Move beside the place." };
</script>

<div class="chooser" data-place-chooser={purpose}>
  <p class="muted ask" data-chooser-ask>{ASK[purpose]}{world && purpose !== "stop" ? ` ${worldName} is picked.` : ""}</p>
  {#if map}<PickMap {ctx} {scene} picked={world} onpick={onworld} {course} />{/if}
  {#if purpose !== "stop" && placesAsk}
    <PlacePicker {ctx} {sites} ask={placesAsk} {picked} {gm} moving={purpose === "move" ? moving : null} onpick={onplace} {onmove} />
  {/if}
</div>

<style>
  .chooser {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }
  .ask {
    margin: 0;
    font-size: 13px;
  }
  .muted {
    color: var(--sse-ink-muted);
  }
</style>
