<!--
  Our galaxy on a journey (grand zoom, the galaxy level): the galaxy chart's own 3D view (Galaxy3D, the same read its
  screen makes, `galaxy_chart` for home) in True, carried by its camera port (step E, view-port.ts): every frame the
  journey's camera is put on the port with `set`, aimed at the system's own place among the stars, so the camera slides
  across the disc to it as it closes in. Says ready once the chart and the place are in and the view is drawn properly.

  The same picture is the Local stars level (GZ7): the real stars on the way in (renderer way-stars.ts) are drawn in it,
  under its own meter, so the zoom goes on from the whole galaxy to the edge of the system with nothing changing hands.
-->
<script lang="ts" module>
  import { PRESENT_S, type GalaxyChart as Chart, type ViewSession as Session } from "../../../ui-contract/src/index.ts";
  import { readPulled, type Pulled } from "./pulled.ts";
  /** The field of view a journey's width is measured by, degrees: its eye stands where the width fills this. */
  export const FOV_DEG = 45;
  import { readWayStars, wayPlace, type WayPlace, type WayStars } from "../../../renderer/src/index.ts";
  type Reads = { chart: Chart; pulled: Pulled; place: { address: string; kpc: [number, number, number] } | null; way: WayPlace | null; note: string } | string;
  // Kept by the session's node store (UR3): a second journey reads nothing again.
  async function readGalaxy(s: Session, system: string): Promise<Reads> {
    const [g, way] = await Promise.all([s.galaxyChart({ halo: "home" }), wayPlace(s, system)]);
    if (!g.ok) return `our galaxy: ${g.message}`;
    const pulled = await readPulled(s, g.chart);
    if (!way) return { chart: g.chart, pulled, place: null, way, note: "this system has no place in our galaxy, so the zoom stops at the whole galaxy" };
    // A system with no star slot (GZ13) is seen from the Sun's place everywhere in the app, its sky included (sky-store.ts),
    // so that is where the zoom goes, and it says so.
    const note = way.from === "sun" ? "this system has no star of its own in our galaxy yet, so the zoom goes to the Sun's place, where its sky is seen from" : "";
    return { chart: g.chart, pulled, place: { address: system, kpc: [way.pc[0] / 1e3, way.pc[1] / 1e3, way.pc[2] / 1e3] }, way, note };
  }
</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import Galaxy3D from "../../../views/galaxy-3d/src/Galaxy3D.svelte";
  import { type SharedSeat, type WayFrame, type WayNamed, type WayPointer } from "../../../renderer/src/index.ts";
  import { constant, journeyPose, say, type JourneyCamera, type ViewPort, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    session,
    system,
    cam,
    fov_deg = FOV_DEG,
    centre = undefined,
    toward = null,
    onready,
    onplace,
    onstars,
    onway,
    names = false,
    named = null,
    changes = 0,
    shared,
    exposure = 1,
  }: {
    session: ViewSession;
    system: string;
    cam: JourneyCamera | null;
    /** The picture's field of view, degrees: the journey's width is laid across as many pixels as it says (Journey.svelte). */
    fov_deg?: number;
    /** Where the place is in the picture, shares of its width and height. */
    centre?: readonly [number, number] | undefined;
    /** The journey's line of sight at a width, once it is the stars' turn to be read. */
    toward?: ((width_m: number) => [number, number, number]) | null;
    onready?: (r: { ok: boolean; note: string }) => void;
    /** Told once the reads are in: the system's place in the galaxy to close in on, or null. */
    onplace?: (at: WayPlace | null) => void;
    /** Told once the stars on the way in are read. */
    onstars?: (r: { ok: boolean; note: string }) => void;
    /** Told of each picture in among the stars: what sets its exposure. */
    onway?: (f: WayFrame) => void;
    /** The closest few of `named` pointed at. */
    names?: boolean;
    /** The campaign's other systems with a name that the GM is not hiding. */
    named?: (() => Promise<{ system: string; name: string }[]>) | null;
    /** The campaign's count of changes: `named` is asked again at each, so one the GM hides on the way loses its name. */
    changes?: number;
    /** The journey's one picture. */
    shared: SharedSeat;
    /** How many times longer it is exposed than for a galaxy that fills the picture. */
    exposure?: number;
  } = $props();

  /** A kiloparsec in metres (IAU 2015 B2). */
  const KPC_M = constant("pc") * 1e3;
  let chart = $state.raw<Chart | null>(null);
  let pulled = $state.raw<Pulled>(null);
  let place = $state.raw<{ address: string; kpc: [number, number, number] } | null>(null);
  let way = $state.raw<WayPlace | null>(null);
  let stars = $state.raw<WayStars | null>(null);
  let read = $state(false);
  let port = $state.raw<ViewPort | null>(null);
  let told = false;
  let pointers = $state.raw<WayPointer[]>([]);
  let wide = $state(0);
  let high = $state(0);
  function way1(f: WayFrame) {
    pointers = f.pointers;
    onway?.(f);
  }
  /** Each one's star: the one its system stands at, or the system's own (a system of the galaxy's own is its star). */
  let stood = $state.raw<WayNamed[]>([]);
  let askedNames = 0;
  $effect(() => {
    void changes;
    if (!stars || !named) return;
    const turn = ++askedNames;
    void untrack(() => named())
      .then((list) => Promise.all(list.map(async (n) => {
        const slot = await session.starSlot(n.system);
        return { address: (slot.ok && slot.slot.star) || n.system, name: n.name };
      })))
      .catch(() => [])
      .then((list) => void (turn === askedNames && (stood = list)));
  });
  /** How far a star is from the place flown to, in words. */
  const farOf = (pc: number) => say(pc * constant("pc"), "length", { class: "galaxy" }, { depth: "curious", sig: 2 }).text;
  let note = $state("");
  $effect(() => {
    void readGalaxy(session, system).then((r) => {
      if (typeof r === "string") return onready?.({ ok: false, note: r });
      chart = r.chart;
      pulled = r.pulled;
      place = r.place;
      way = r.way;
      note = r.note;
      read = true;
      onplace?.(r.way);
    });
  });
  // The stars, in their turn (the kernel answers one read at a time). Without them the way in is only dark: it goes on.
  let asked = false;
  $effect(() => {
    const [w, to, p] = [way, toward, port];
    if (!w || !to || !p || asked) return;
    asked = true;
    void readWayStars(session, system, w, to, Math.tan((FOV_DEG * Math.PI) / 360))
      .then(async (s) => {
        stars = s;
        await tick();
        await p.settled("proper");
        return { ok: true, note: "" };
      })
      .catch((e: unknown) => ({ ok: true, note: `the stars on the way in could not be read: ${e instanceof Error ? e.message : String(e)}` }))
      .then((r) => onstars?.(r));
  });
  // Ready once the view has drawn its real picture (its reads were ours, above).
  $effect(() => {
    const p = port;
    if (!p || told) return;
    void p.settled("proper").then(() => {
      if (told) return;
      told = true;
      onready?.({ ok: true, note });
    });
  });
  // The journey's camera on the port, each frame it changes.
  $effect(() => {
    const p = port;
    const c = cam;
    const at = place;
    if (!p || !c || !read || !chart) return;
    // Untracked: the port reads the view's own camera as it sets it, which must not make this effect its follower.
    const pose = at ? journeyPose(c, { about: chart.halo, target_m: [at.kpc[0] * KPC_M, at.kpc[1] * KPC_M, at.kpc[2] * KPC_M], look_at: at.address, fov_deg: FOV_DEG }) : journeyPose(c, { about: chart.halo, fov_deg: FOV_DEG });
    untrack(() => p.set(pose));
  });
</script>

{#if chart && read}
  <!-- Where the zoom closes in: the system's address and place in kpc, or why it has none; and how many stars it passes among. -->
  <div class="g" bind:clientWidth={wide} bind:clientHeight={high} data-journey-galaxy={place ? `${place.address} ${place.kpc.map((x) => Math.round(x * 100) / 100).join(" ")}` : `none: ${note}`} data-journey-from={way?.from} data-journey-stars={stars?.n}>
  <Galaxy3D {shared} {exposure} {chart} {place} motion={pulled?.motion ?? null} tails={pulled?.tails ?? null} moment={pulled ? Number(PRESENT_S) : null} look="true" seen="free" hud={false} near_kpc={0.005} journey {stars} {fov_deg} {centre} named={stood} onway={way1} onport={(p) => (port = p)} />
  {#if names && stars}
    {#each pointers as p (p.address)}
      <!-- A named system passed: a short line to its star. -->
      <div class="star" class:flip={p.at[0] > 0} style:left="{(centre?.[0] ?? 0.5) * wide + p.at[0] * high}px" style:top="{(centre?.[1] ?? 0.5) * high - p.at[1] * high}px" data-journey-star={p.address}>
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><line x1="5" y1="19" x2="23" y2="1" /></svg>
        <p>{p.name}<span>{farOf(p.far_pc)} away</span></p>
      </div>
    {/each}
  {/if}
  </div>
{/if}

<style>
  .star {
    position: absolute;
    width: 0;
    height: 0;
    z-index: 9;
    pointer-events: none;
    color: #e8e8e8;
    animation: come 0.6s ease-out;
  }
  @keyframes come {
    from {
      opacity: 0;
    }
  }
  .star svg {
    position: absolute;
    left: 0;
    bottom: 0;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.2;
    opacity: 0.8;
    filter: drop-shadow(0 0 2px #000);
  }
  .star p {
    position: absolute;
    left: 27px;
    bottom: 12px;
    margin: 0;
    display: flex;
    flex-direction: column;
    font-size: 13px;
    line-height: 1.25;
    white-space: nowrap;
    text-shadow:
      0 0 3px #000,
      0 0 3px #000;
  }
  .star span {
    font-size: 12px;
    opacity: 0.9;
  }
  .flip svg {
    left: auto;
    right: 0;
    transform: scaleX(-1);
  }
  .flip p {
    left: auto;
    right: 27px;
    text-align: right;
  }
  .g {
    position: relative;
    width: 100%;
    height: 100%;
  }
</style>
