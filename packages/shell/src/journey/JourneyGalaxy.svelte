<!--
  Our galaxy on a journey (grand zoom, the galaxy level): the galaxy chart's own 3D view (Galaxy3D, the same read its
  screen makes, `galaxy_chart` for home) in True, carried by its camera port (step E, view-port.ts): every frame the
  journey's camera is put on the port with `set`, aimed at the star cell the system sits in (place_chain's galaxy
  rung, galactocentric kpc), so the camera slides across the disc to our place as it closes in. Says ready once the
  chart and the place are in and the view is drawn properly.
-->
<script lang="ts" module>
  import { PRESENT_S, type GalaxyChart as Chart, type GalaxyMotion, type GalaxyTails, type ViewSession as Session } from "../../../ui-contract/src/index.ts";
  import { MOTION, TAILS, tailsShow } from "../../../renderer/src/index.ts";
  /** A collision's tails, where they still show today: drawn as the galaxy's own level draws them at rest. */
  type Pulled = { motion: GalaxyMotion; tails: GalaxyTails } | null;
  async function readPulled(s: Session, chart: Chart): Promise<Pulled> {
    const [tails, motion] = await Promise.all([s.galaxyTails?.(chart, TAILS.over_msun), s.galaxyMotion?.(chart, MOTION.over_msun)]);
    return tails && motion && tailsShow(tails, Number(PRESENT_S)) ? { motion, tails } : null;
  }
  type Reads = { chart: Chart; pulled: Pulled; place: { address: string; kpc: [number, number, number] } | null; note: string } | string;
  // Kept by the session's node store (UR3): a second journey reads nothing again.
  async function readGalaxy(s: Session, system: string): Promise<Reads> {
    const [g, c] = await Promise.all([s.galaxyChart({ halo: "home" }), s.placeChain(system)]);
    if (!g.ok) return `our galaxy: ${g.message}`;
    // A system with no place in the galaxy (no star slot, GZ13): the journey stays at the galaxy's own view and says
    // so, rather than inventing a place.
    const pulled = await readPulled(s, g.chart);
    const rung = c.ok ? c.chain.rungs.find((x) => x.rung === "galaxy") : undefined;
    if (!rung || rung.position.unit !== "kpc") return { chart: g.chart, pulled, place: null, note: `this system has no place in our galaxy (${c.ok ? "the place chain gives none" : c.message}), so the zoom stops at the whole galaxy` };
    const [x, y, z] = rung.position.value;
    return { chart: g.chart, pulled, place: { address: rung.target, kpc: [x, y, z] }, note: "" };
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import Galaxy3D from "../../../views/galaxy-3d/src/Galaxy3D.svelte";
  import { constant, journeyPose, type JourneyCamera, type ViewPort, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    session,
    system,
    cam,
    onready,
    onplace,
  }: {
    session: ViewSession;
    system: string;
    cam: JourneyCamera | null;
    onready?: (r: { ok: boolean; note: string }) => void;
    /** Told once the reads are in: whether the system has a place in the galaxy to close in on. */
    onplace?: (has: boolean) => void;
  } = $props();

  /** Galaxy3D's field of view, degrees (its FOV). */
  const FOV_DEG = 45;
  /** A kiloparsec in metres (IAU 2015 B2). */
  const KPC_M = constant("pc") * 1e3;
  let chart = $state.raw<Chart | null>(null);
  let pulled = $state.raw<Pulled>(null);
  let place = $state.raw<{ address: string; kpc: [number, number, number] } | null>(null);
  let read = $state(false);
  let port = $state.raw<ViewPort | null>(null);
  let told = false;
  let note = $state("");
  $effect(() => {
    void readGalaxy(session, system).then((r) => {
      if (typeof r === "string") return onready?.({ ok: false, note: r });
      chart = r.chart;
      pulled = r.pulled;
      place = r.place;
      note = r.note;
      read = true;
      onplace?.(!!r.place);
    });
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
  <!-- Where the zoom closes in: the star cell's address and place in kpc, or why it has none. -->
  <div class="g" data-journey-galaxy={place ? `${place.address} ${place.kpc.map((x) => Math.round(x * 100) / 100).join(" ")}` : `none: ${note}`}>
  <Galaxy3D {chart} {place} motion={pulled?.motion ?? null} tails={pulled?.tails ?? null} moment={pulled ? Number(PRESENT_S) : null} look="true" seen="free" hud={false} near_kpc={0.005} journey onport={(p) => (port = p)} />
  </div>
{/if}

<style>
  .g {
    width: 100%;
    height: 100%;
  }
</style>
