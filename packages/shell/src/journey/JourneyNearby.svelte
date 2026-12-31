<!--
  The galaxies nearby on a journey (UR4; one render engine design 18.3 and 18.6): every galaxy the kernel's sky knows
  within its reach, in 3D by quick type (renderer galaxies-far.ts), drawn into the journey's one picture beside the web
  above it and our galaxy below it. Our galaxy, and its satellites once it is up, are the galaxy level's to draw: one
  thing, one drawing, by address.

  The web sets the same galaxies down a few megaparsecs from where the sky's catalogue has them. On the way in each one
  the web drew starts at its place there and goes to its place here, so a spot followed by eye is the galaxy it becomes.

  Two reads (GZ15b): the galaxies without their light, enough to draw every one by its type and mass, then with it.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { basis, createStage, FAR_EXPOSURE, farGalaxies, movedGalaxies, projectPoint, TELESCOPE, type LightCloud, type SharedSeat, type Stage, type StageCamera, type StageFrame, type StageScene } from "../../../renderer/src/index.ts";
  import { catalogueEdge, galaxyLabel, nearbyAt, webEye, type GalaxyNames, type JourneyCamera, type NearbyRead, type NearGalaxy, type Vec3, type ViewSession } from "../../../ui-contract/src/index.ts";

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
  // Our own galaxy by quick type, until its own level has it: a disc with the stars and the size its halo's mass goes with
  // (fudge UR4-galaxies-nearby-in-3d), seen from inside, edge on, its middle along x.
  const OURS = { stars_of_halo: 0.035, sfr_per_star_yr: 4e-11, half_light_of_r200: 0.015, out_mpc: 8e-3 };
  let home = $state.raw<NearGalaxy | null>(null);
  $effect(() => {
    void session.homeGalaxy().then((r) => {
      if (!r.ok) return;
      const stars = OURS.stars_of_halo * r.home.mass_msun;
      home = { address: r.home.halo, morphology: "disc", halo_mass_msun: r.home.mass_msun, stellar_mass_msun: stars, sfr_msun_yr: OURS.sfr_per_star_yr * stars, distance_mpc: OURS.out_mpc, dir: [1, 0, 0], half_light_kpc: OURS.half_light_of_r200 * (r.home.r200_kpc ?? 200), axis_ratio: 1, inclination_deg: 90, position_angle_deg: 90, b_v: null, abs_v: null, seen_at_gyr: null, satellite: false, orbit_words: [] };
    });
  });
  const read = $derived(picture === "coarse" && plain ? plain : (full ?? plain));

  let version = 0;
  const made = $derived.by(() => {
    if (!read) return null;
    const { reach_mpc, galaxies } = read;
    const keep = (g: NearGalaxy) => catalogueEdge(g.distance_mpc, reach_mpc);
    const of = (gs: NearGalaxy[]) => ({ far: farGalaxies(gs, { keep }), key: `far:${++version}` });
    return { field: of(galaxies.filter((g) => !g.satellite)), ours: of([...galaxies.filter((g) => g.satellite), ...(home ? [home] : [])]) };
  });
  /** Each galaxy's step from its place here to the web's, Mpc, and how many the web has. One too small for the web goes with
   * those of its neighbours it does have. */
  const { steps, same } = $derived.by(() => {
    if (!made || !webPlaces?.size) return { steps: null, same: 0 };
    const gs = made.field.far.galaxies.map((g) => ({ at: nearbyAt(g), web: webPlaces.get(g.address) }));
    const had = gs.flatMap(({ at, web }) => (web ? [{ at, by: [web[0] - at[0], web[1] - at[1], web[2] - at[2]] as Vec3 }] : []));
    if (!had.length) return { steps: null, same: 0 };
    const steps = gs.map(({ at }): Vec3 => {
      const by: Vec3 = [0, 0, 0];
      let all = 0;
      for (const n of had) {
        const near = 1 / ((n.at[0] - at[0]) ** 2 + (n.at[1] - at[1]) ** 2 + (n.at[2] - at[2]) ** 2 + 1e-9) ** 2;
        all += near;
        for (let q = 0; q < 3; q++) by[q]! += near * n.by[q]!;
      }
      return [by[0] / all, by[1] / all, by[2] / all];
    });
    return { steps, same: had.length };
  });

  let host = $state<HTMLDivElement | null>(null);
  let w = $state(0);
  let h = $state(0);
  let stage = $state.raw<Stage | null>(null);
  const camera = $derived.by((): { eye: Vec3; cam: StageCamera; pixel_mpc: number } | null => {
    if (!cam) return null;
    const { eye, target, dist_mpc } = webEye(cam, [0, 0, 0], eye_fov);
    const { f, u } = basis(eye, target);
    return { eye, cam: { forward: f, up: u, fovY: fov, ...(centre ? { centre } : {}) }, pixel_mpc: (2 * dist_mpc * Math.tan(fov / 2)) / Math.max(1, h) };
  });

  let moved: { of: object; by: object | null; share: number; at: Float32Array; stamp: number } | null = null;
  /** The field's places with the web's share in them. */
  function placed(): { at: Float32Array; stamp: number } {
    const { far } = made!.field;
    if (moved?.of !== far || moved.by !== steps) moved = { of: far, by: steps, share: 0, at: new Float32Array(far.at), stamp: (moved?.stamp ?? 0) + 1 };
    if (moved.share !== fromWeb) (movedGalaxies(far, (i) => steps?.[i] ?? null, fromWeb, moved.at), (moved.share = fromWeb), moved.stamp++);
    return moved;
  }
  function frame(f: StageFrame): { scene: StageScene; camera: StageCamera } | null {
    if (!made || !camera) return null;
    const pixel_sr = (fov / Math.max(1, f.css_h)) ** 2;
    const cd = made.field.far.typical_cd || made.ours.far.typical_cd;
    const all = { origin: camera.eye, pixel_sr, scale: cd > 0 ? (FAR_EXPOSURE.grey * exposure) / cd : 0 };
    const cloud = ({ far, key }: { far: ReturnType<typeof farGalaxies>; key: string }, more: Partial<LightCloud>): LightCloud[] => (far.sigma.length ? [{ key, at: far.at, sigma: far.sigma, rgb: far.rgb, shape: far.shape, ...all, ...more }] : []);
    const { at, stamp } = placed();
    const lightClouds = [...cloud(made.field, { at, live: { stamp, count: made.field.far.sigma.length, dark: 0 } }), ...cloud(made.ours, { alpha: 1 - handed })];
    return { scene: { look: "true", items: [], rings: [], lightClouds, finish: { stretch: TELESCOPE.stretch }, space: true, ground: "#000" }, camera: camera.cam };
  }
  /** No GPU: a spot for each galaxy, as bright as its light. */
  function paint2d(g: CanvasRenderingContext2D, f: StageFrame) {
    if (!made || !camera) return;
    const k = f.width / Math.max(1, f.css_w);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = "#e8e4da";
    for (const { far } of [made.field, made.ours])
      for (const [i, m] of far.middle.entries()) {
        const p = projectPoint(camera.cam, f.css_w, f.css_h, [m[0] - camera.eye[0], m[1] - camera.eye[1], m[2] - camera.eye[2]]);
        if (!p) continue;
        const v = far.galaxies[i]!.abs_v ?? -17;
        g.globalAlpha = Math.max(0.15, Math.min(1, (-v - 11) / 10)) * catalogueEdge(far.galaxies[i]!.distance_mpc, read!.reach_mpc);
        const r = Math.max(0.8, far.galaxies[i]!.half_light_kpc / 1e3 / camera.pixel_mpc);
        g.beginPath();
        g.arc(p.x, p.y, r, 0, 2 * Math.PI);
        g.fill();
      }
    g.globalAlpha = 1;
  }

  $effect(() => {
    if (!host) return;
    const st = createStage({ host, shared: untrack(() => shared), size: () => ({ width: w, height: h }), frame, paint2d });
    stage = st;
    return () => ((stage = null), st.dispose());
  });
  $effect(() => {
    void [stage, made, steps, w, h];
    untrack(() => stage?.invalidate());
  });
  $effect(() => {
    void [stage, camera, handed, fromWeb, exposure];
    untrack(() => stage?.moved());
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

<div class="near" bind:this={host} bind:clientWidth={w} bind:clientHeight={h} data-nearby={read?.galaxies.length ?? 0} data-nearby-web={same} role="img" aria-label="The galaxies nearby">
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
