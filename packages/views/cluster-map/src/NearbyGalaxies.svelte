<!--
  The galaxies nearby in 3D (UR4; one render engine design 18.3 and 18.6): every galaxy the kernel's sky knows within its
  reach, at its own place and by quick type (renderer galaxies-far.ts), drawn into a picture as light. The one drawing of
  them: a journey down through them (the shell's JourneyNearby) and the Galaxies nearby level in True both use it. Our own
  galaxy is among them by quick type too, until its own level draws it. It draws; who reads them, turns them and names
  them is its owner's.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { createStage, FAR_EXPOSURE, farGalaxies, movedGalaxies, projectPoint, SPACE_CSS, SPACE_MARK_CSS, TELESCOPE, type LightCloud, type SharedSeat, type Stage, type StageCamera, type StageCameraSpec, type StageFrame, type StageScene } from "../../../renderer/src/index.ts";
  import { GALAXY_TRUE } from "../../../renderer/src/recipes.ts";
  import { catalogueEdge, nearbyAt, type Grade, type HomeGalaxy, type NearbyRead, type NearGalaxy, type Vec3 } from "../../../ui-contract/src/index.ts";

  let {
    read,
    home = null,
    at,
    seat = null,
    camera,
    exposure = 1,
    ev = 1,
    grade = null,
    size = 1,
    handed = 0,
    satellites = true,
    webPlaces = null,
    fromWeb = 0,
    onstage,
    onsame,
  }: {
    read: NearbyRead | null;
    /** Our own galaxy, as the kernel has it. */
    home?: HomeGalaxy | null;
    /** The eye, Mpc from home, and the picture's camera. */
    at: { eye: Vec3; cam: StageCamera; pixel_mpc: number } | null;
    /** Its place in a picture shared with other levels; left out, a canvas of its own. */
    seat?: ((el: HTMLElement) => SharedSeat) | null;
    /** The hand's camera, where this has one (the level; a journey carries its own). */
    camera?: StageCameraSpec;
    /** How many times longer the picture is exposed than for a galaxy that fills it. */
    exposure?: number;
    /** The camera's own brightness over auto's. */
    ev?: number;
    /** True: the camera's contrast and filter (renderer grade.ts). */
    grade?: Grade | null;
    /** How many times its own size each is drawn, as bright on its face (a readable picture from far off). */
    size?: number;
    /** How far our galaxy is drawn by its own level, 0 to 1: it and its satellites go from here as they come there. */
    handed?: number;
    /** Off: our satellites are shown some other way (on their orbits, as time plays). */
    satellites?: boolean;
    /** Where the web has its galaxies, Mpc from home there, by address; and how far each is still there, 1 to 0. */
    webPlaces?: ReadonlyMap<string, Vec3> | null;
    fromWeb?: number;
    onstage?: (s: Stage | null) => void;
    /** How many of the web's galaxies are among these. */
    onsame?: (n: number) => void;
  } = $props();

  // Our own galaxy by quick type: a disc with the stars and the size its halo's mass goes with (fudge
  // UR4-galaxies-nearby-in-3d), seen from inside, edge on, its middle where the sky has it.
  const OURS = { stars_of_halo: 0.035, sfr_per_star_yr: 4e-11, half_light_of_r200: 0.015, out_mpc: 8e-3 };
  const ours = $derived.by((): NearGalaxy | null => {
    if (!home) return null;
    const stars = OURS.stars_of_halo * home.mass_msun;
    const c = read?.centre_mpc;
    const out = c ? Math.hypot(...c) : 0;
    return { address: home.halo, morphology: "disc", halo_mass_msun: home.mass_msun, stellar_mass_msun: stars, sfr_msun_yr: OURS.sfr_per_star_yr * stars, distance_mpc: out > 0 ? out : OURS.out_mpc, dir: out > 0 ? [c![0] / out, c![1] / out, c![2] / out] : [1, 0, 0], half_light_kpc: OURS.half_light_of_r200 * (home.r200_kpc ?? 200), axis_ratio: 1, inclination_deg: 90, position_angle_deg: 90, b_v: null, abs_v: null, seen_at_gyr: null, satellite: false, orbit_words: [] };
  });

  let version = 0;
  const made = $derived.by(() => {
    if (!read) return null;
    const { reach_mpc, galaxies } = read;
    const keep = (g: NearGalaxy) => catalogueEdge(g.distance_mpc, reach_mpc);
    const of = (gs: NearGalaxy[]) => ({ far: farGalaxies(gs, { keep }), key: `far:${++version}` });
    return { field: of(galaxies.filter((g) => !g.satellite)), sats: of(galaxies.filter((g) => g.satellite)), ours: of(ours ? [ours] : []) };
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
  $effect(() => {
    const n = same;
    untrack(() => onsame)?.(n);
  });

  let host = $state<HTMLDivElement | null>(null);
  let w = $state(0);
  let h = $state(0);
  let stage = $state.raw<Stage | null>(null);
  const fov = $derived(at?.cam.fovY ?? 0.8);

  type Far = ReturnType<typeof farGalaxies>;
  /** A group's light as drawn: the web's share in its places, and each galaxy `size` times its own about its middle. */
  const drawn = new WeakMap<Far, { by: object | null; share: number; size: number; stamp: number; at: Float32Array; sigma: Float32Array; shape: Float32Array }>();
  function placed(far: Far, by: Vec3[] | null) {
    let d = drawn.get(far);
    if (!d) drawn.set(far, (d = { by: null, share: 0, size: 1, stamp: 1, at: new Float32Array(far.at), sigma: new Float32Array(far.sigma), shape: new Float32Array(far.shape) }));
    const share = by ? fromWeb : 0;
    if (d.by === by && d.share === share && d.size === size) return d;
    movedGalaxies(far, (i) => by?.[i] ?? null, share, d.at);
    for (let i = 0; i < far.sigma.length; i++) {
      const [m, step] = [far.middle[far.of[i]!]!, by?.[far.of[i]!]];
      for (let q = 0; q < 3; q++) {
        const at = m[q]! + share * (step?.[q] ?? 0);
        d.at[3 * i + q] = at + size * (d.at[3 * i + q]! - at);
      }
      if (d.size !== size) {
        d.sigma[i] = far.sigma[i]! * size;
        for (let q = 0; q < 6; q++) d.shape[6 * i + q] = far.shape[6 * i + q]! * size * size;
      }
    }
    (d.by = by), (d.share = share), (d.size = size), d.stamp++;
    return d;
  }
  function frame(f: StageFrame): { scene: StageScene; camera: StageCamera } | null {
    if (!made || !at) return null;
    const pixel_sr = (fov / Math.max(1, f.css_h)) ** 2;
    const cd = made.field.far.typical_cd || made.ours.far.typical_cd;
    const all = { origin: at.eye, pixel_sr, scale: cd > 0 ? (FAR_EXPOSURE.grey * exposure) / cd : 0 };
    const cloud = ({ far, key }: { far: Far; key: string }, by: Vec3[] | null, alpha: number): LightCloud[] => {
      const count = far.sigma.length;
      if (!count) return [];
      const d = placed(far, by);
      return [{ key, at: d.at, sigma: d.sigma, rgb: far.rgb, shape: d.shape, ...all, alpha, live: { stamp: d.stamp, count, dark: 0 } }];
    };
    const lightClouds = [...cloud(made.field, steps, 1), ...cloud(made.sats, null, satellites ? 1 - handed : 0), ...cloud(made.ours, null, 1 - handed)];
    const q = f.quality;
    return { scene: { look: "true", items: [], rings: [], lightClouds, finish: { exposure: ev, stretch: TELESCOPE.stretch, ...(grade ? { grade } : {}), ...(q ? { render_scale: q.render_scale } : {}) }, space: true, ground: SPACE_CSS }, camera: at.cam };
  }
  /** No GPU: a spot for each galaxy, as bright as its light. */
  function paint2d(g: CanvasRenderingContext2D, f: StageFrame) {
    if (!made || !at) return;
    const k = f.width / Math.max(1, f.css_w);
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = SPACE_CSS;
    g.fillRect(0, 0, f.css_w, f.css_h);
    g.fillStyle = SPACE_MARK_CSS;
    for (const { far } of [made.field, ...(satellites ? [made.sats] : []), made.ours])
      for (const [i, m] of far.middle.entries()) {
        const p = projectPoint(at.cam, f.css_w, f.css_h, [m[0] - at.eye[0], m[1] - at.eye[1], m[2] - at.eye[2]]);
        if (!p) continue;
        const v = far.galaxies[i]!.abs_v ?? -17;
        g.globalAlpha = Math.max(0.15, Math.min(1, (-v - 11) / 10)) * catalogueEdge(far.galaxies[i]!.distance_mpc, read!.reach_mpc);
        const r = Math.max(0.8, far.galaxies[i]!.half_light_kpc * size / 1e3 / at.pixel_mpc);
        g.beginPath();
        g.arc(p.x, p.y, r, 0, 2 * Math.PI);
        g.fill();
      }
    g.globalAlpha = 1;
  }

  $effect(() => {
    if (!host) return;
    const el = host;
    const st = untrack(() => createStage({ host: el, ...(seat ? { shared: seat(el) } : {}), ...(camera ? { camera, pixelRatio: "rest" as const, rest: 0, timing: true } : {}), size: () => ({ width: w, height: h }), busy: () => !made, frame, paint2d }));
    stage = st;
    untrack(() => {
      if (camera) st.setQuality({ recipe: GALAXY_TRUE, source: "render.galaxies" });
      onstage?.(st);
    });
    return () => {
      untrack(() => onstage)?.(null);
      stage = null;
      st.dispose();
    };
  });
  $effect(() => {
    void [stage, made, steps, w, h, satellites, ev, grade];
    untrack(() => stage?.invalidate());
  });
  $effect(() => {
    void [stage, at, handed, fromWeb, exposure, size];
    untrack(() => stage?.moved());
  });
</script>

<div class="sky" bind:this={host} bind:clientWidth={w} bind:clientHeight={h} data-galaxies-3d={made ? made.field.far.galaxies.length + made.sats.far.galaxies.length : 0}></div>

<style>
  .sky {
    position: absolute;
    inset: 0;
  }
</style>
