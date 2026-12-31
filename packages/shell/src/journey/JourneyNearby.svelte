<!--
  The galaxies nearby on a journey (UR4; one render engine design 18.3 and 18.6): every galaxy the kernel's sky knows
  within its reach, in 3D by quick type (cluster-map NearbyGalaxies, as the level itself draws them), drawn into the journey's one picture beside the web
  above it and our galaxy below it. Our galaxy, and its satellites once it is up, are the galaxy level's to draw: one
  thing, one drawing, by address.

  The web sets the same galaxies down a few megaparsecs from where the sky's catalogue has them. On the way in each one
  the web drew starts at its place there and goes to its place here, so a spot followed by eye is the galaxy it becomes.

  Two reads (GZ15b): the galaxies without their light, enough to draw every one by its type and mass, then with it.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import NearbyGalaxies from "../../../views/cluster-map/src/NearbyGalaxies.svelte";
  import { basis, projectPoint, type SharedSeat, type StageCamera } from "../../../renderer/src/index.ts";
  import { galaxyLabel, nearbyAt, webEye, type GalaxyNames, type HomeGalaxy, type JourneyCamera, type NearbyRead, type Vec3, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    session,
    cam,
    eye_fov,
    fov,
    centre = undefined,
    shared,
    exposure = 1,
    picture = "proper",
    handed = 0,
    webPlaces = null,
    fromWeb = 0,
    names = false,
    given = {},
    oncoarse,
    onread,
  }: {
    session: ViewSession;
    cam: JourneyCamera | null;
    /** The field of view the eye's distance is measured by, and the picture's own, radians (Journey.svelte). */
    eye_fov: number;
    fov: number;
    centre?: readonly [number, number] | undefined;
    shared: SharedSeat;
    /** How many times longer the picture is exposed than for a galaxy that fills it. */
    exposure?: number;
    picture?: "proper" | "coarse";
    /** How far our galaxy is drawn by its own level, 0 to 1: it and its satellites go from here as they come there. */
    handed?: number;
    /** Where the web has its galaxies, Mpc from home there, by address; and how far each is still there, 1 to 0. */
    webPlaces?: ReadonlyMap<string, Vec3> | null;
    fromWeb?: number;
    names?: boolean;
    given?: GalaxyNames;
    oncoarse?: (n: number) => void;
    onread?: (ok: boolean) => void;
  } = $props();

  let plain = $state.raw<NearbyRead | null>(null);
  let full = $state.raw<NearbyRead | null>(null);
  $effect(() => {
    const s = session;
    let on = true;
    void (async () => {
      const first = await s.nearby({ light: false });
      if (on && first.ok) ((plain = first.nearby), untrack(() => oncoarse)?.(first.nearby.galaxies.length));
      const lit = await s.nearby();
      if (!on) return;
      if (lit.ok) full = lit.nearby;
      untrack(() => onread)?.(lit.ok);
    })();
    return () => void (on = false);
  });
  let home = $state.raw<HomeGalaxy | null>(null);
  $effect(() => {
    void session.homeGalaxy().then((r) => void (r.ok && (home = r.home)));
  });
  const read = $derived(picture === "coarse" && plain ? plain : (full ?? plain));

  /** How many of the web's galaxies are among these. */
  let same = $state(0);
  let w = $state(0);
  let h = $state(0);
  const camera = $derived.by((): { eye: Vec3; cam: StageCamera; pixel_mpc: number } | null => {
    if (!cam) return null;
    const { eye, target, dist_mpc } = webEye(cam, [0, 0, 0], eye_fov);
    const { f, u } = basis(eye, target);
    return { eye, cam: { forward: f, up: u, fovY: fov, ...(centre ? { centre } : {}) }, pixel_mpc: (2 * dist_mpc * Math.tan(fov / 2)) / Math.max(1, h) };
  });

  /** The galaxies someone has named, the biggest first, none on another. */
  const labels = $derived.by(() => {
    if (!names || !read || !camera || !w || !Object.keys(given).length) return [];
    const kept: { address: string; name: string; x: number; y: number }[] = [];
    for (const g of read.galaxies.filter((g) => given[g.address]).sort((a, b) => b.stellar_mass_msun - a.stellar_mass_msun)) {
      const q = nearbyAt(g);
      const p = projectPoint(camera.cam, w, h, [q[0] - camera.eye[0], q[1] - camera.eye[1], q[2] - camera.eye[2]]);
      if (!p || p.x < 0 || p.x > w || p.y < 0 || p.y > h || kept.some((k) => Math.abs(k.y - p.y) < 14 && Math.abs(k.x - p.x) < 110)) continue;
      kept.push({ address: g.address, name: galaxyLabel(g.address, given, read.home), x: p.x, y: p.y });
      if (kept.length === 6) break;
    }
    return kept;
  });
</script>

<div class="near" bind:clientWidth={w} bind:clientHeight={h} data-nearby={read?.galaxies.length ?? 0} data-nearby-web={same} role="img" aria-label="The galaxies nearby">
  <NearbyGalaxies {read} {home} at={camera} seat={() => shared} {exposure} {handed} {webPlaces} {fromWeb} onsame={(n) => (same = n)} />
  {#each labels as l (l.address)}<span style:left="{l.x}px" style:top="{l.y}px" data-nearby-name={l.address}>{l.name}</span>{/each}
</div>

<style>
  .near {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  span {
    position: absolute;
    transform: translate(8px, -50%);
    white-space: nowrap;
    font-size: 12px;
    color: var(--sse-on-space);
    text-shadow: 0 0 3px #000;
  }
</style>
