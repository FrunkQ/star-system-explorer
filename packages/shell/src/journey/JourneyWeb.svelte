<!--
  The cosmic web on a journey (grand zoom GZ8, first part): the web cube's own view (Web3D, the same reads its screen
  makes), read centred on home and aimed by the journey. Home is found in the cube as the same catalogued halo moved
  by the cube's own Zel'dovich step (journey-play.ts `homeInCube`). Says ready once the cube and its galaxies are in.
  It opens on its dark matter and gas (V9w8), the same lens the web's own screen opens on: coarse strands within a second or
  two, then the fine ones with their haloes. Its light, the galaxies as points, is the other lens.
  Where the campaign keeps the place its way in starts from (V9w7), the journey flies from there along the strands first
  (GZM2): then the web is drawn as its strands, one cube of them holding the whole way and what is seen past it, so
  nothing is read or swapped on the way.
-->
<script lang="ts" module>
  import { homeInCube } from "../../../ui-contract/src/index.ts";
  import { onPhone } from "../../../chart-grammar/src/index.ts";
  import type { ViewSession as Session, WebCube as Cube, WebGalaxies as Galaxies, WebStrands as Strands, Vec3 as V3 } from "../../../ui-contract/src/index.ts";
  type HomeGalaxy = Extract<Awaited<ReturnType<Session["homeGalaxy"]>>, { ok: true }>["home"];
  type Reads = { home: HomeGalaxy; cube: Cube; galaxies: Galaxies; strands?: Strands; haloes?: Galaxies | null; route?: V3[] } | string;
  // The cube's side: twice the web's stop, so its edges never show while the journey rests there.
  const EXTENT_MPC = 200;
  const CUBE_N = 48;
  /** The strands' cube: parcels a side, and how far past the way it reaches on every side, Mpc (the camera looks ahead). */
  const STRANDS_N = onPhone() ? 72 : 128;
  const PAST_MPC = 60;
  const STRANDS_LEAST_MPC = 140;
  async function readWay(s: Session, home: HomeGalaxy, first: (d: Drawable) => void): Promise<Exclude<Reads, string> | null> {
    const route = home.route;
    if (!route || route.length < 2 || !s.webStrands || !s.webGalaxies) return null;
    const lo = [0, 1, 2].map((q) => Math.min(...route.map((p) => p[q]!)));
    const hi = [0, 1, 2].map((q) => Math.max(...route.map((p) => p[q]!)));
    const extent_mpc = Math.ceil(Math.max(STRANDS_LEAST_MPC, ...lo.map((l, q) => hi[q]! - l + 2 * PAST_MPC)));
    // On whole parcels, so the matter drawn is the same as the web's own screen would draw at this fineness.
    const cell = extent_mpc / STRANDS_N;
    const centre = lo.map((l, q) => Math.round((l + hi[q]!) / 2 / cell) * cell) as V3;
    /** The web's own screen's floor for a cube this big, a little lower where home would miss it. */
    const floor = 1e11 * (extent_mpc / 100) ** 3;
    const c = await s.webCube({ centre, extent_mpc, n: CUBE_N });
    const st = await s.webStrands({ centre, extent_mpc, n: STRANDS_N });
    if (c.ok && st.ok) first({ home, cube: c.web, strands: st.web, route: [...route] as V3[] });
    const g = await s.webGalaxies({ centre, extent_mpc, n: STRANDS_N, strands: true, galaxy_floor_msun: Math.min(floor, Math.max(floor / 4, home.mass_msun * 0.5)) });
    if (!c.ok || !st.ok || !g.ok) return null;
    // The way ends on the galaxy as this cube draws it (a finer or coarser one sets it down within a few Mpc).
    const drawn = homeInCube(g.web.galaxies, { ...home, position_mpc: route.at(-1)! })?.position ?? route.at(-1)!;
    return { home, cube: c.web, galaxies: g.web, strands: st.web, route: [...route.slice(0, -1), drawn] };
  }
  /** The strands a zoom rests on: fewer than a flight along them needs, so the way down is ready sooner and goes smoothly. */
  const REST_N = onPhone() ? 72 : 96;
  /** The first strands, coarse enough to be in within a second or two: the picture until the rest is read. */
  const FIRST_N = onPhone() ? 48 : 64;
  /** What there is to draw so far. The galaxies are the slow read (10 to 20 s), so the strands never wait for them. */
  type Drawable = { home: HomeGalaxy; cube: Cube; strands: Strands | null; route?: V3[] };
  // Kept by the session's node store (UR3): the web's layer, its backdrop and a second journey share one set of reads.
  async function readWeb(s: Session, fly: boolean, first: (d: Drawable) => void): Promise<Reads> {
    const h = await s.homeGalaxy(fly);
    if (!h.ok) return `home galaxy: ${h.message}`;
    const home = h.home;
    const way = fly ? await readWay(s, home, first) : null;
    if (way) return way;
    const centre: [number, number, number] = [...home.position_mpc];
    const at = { centre, extent_mpc: EXTENT_MPC };
    const c = await s.webCube({ ...at, n: CUBE_N });
    if (!c.ok) return `web cube: ${c.message}`;
    const coarse = await s.webStrands?.({ ...at, n: FIRST_N });
    first({ home, cube: c.web, strands: coarse?.ok ? coarse.web : null });
    if (!s.webGalaxies) return "this seat does not read the web's galaxies";
    // The floor the web's own screen uses for a cube this big, but never above home, so home is lit in it.
    const galaxy_floor_msun = Math.max(1e8, Math.min(1e11 * (EXTENT_MPC / 100) ** 3, home.mass_msun * 0.5));
    const g = await s.webGalaxies({ ...at, n: CUBE_N, galaxy_floor_msun });
    if (!g.ok) return `web galaxies: ${g.message}`;
    // The same galaxies on the fine strands: the same floor and cube, so the kernel has their list already.
    const st = coarse?.ok ? await s.webStrands!({ ...at, n: REST_N }) : null;
    const on = st?.ok ? await s.webGalaxies({ ...at, n: REST_N, strands: true, galaxy_floor_msun }) : null;
    return { home, cube: c.web, galaxies: g.web, ...(st?.ok ? { strands: st.web, haloes: on?.ok ? on.web : null } : {}) };
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import Web3D from "../../../views/foam-map/src/Web3D.svelte";
  import type { SharedSeat } from "../../../renderer/src/index.ts";
  import { sayNumber, webEye, type JourneyCamera, type Vec3, type ViewSession, type WebCube, type WebGalaxies } from "../../../ui-contract/src/index.ts";

  let {
    session,
    cam,
    onready,
    inner = null,
    fly = false,
    onway,
    matter = false,
    onmatter,
    ondrawn,
    onplaces,
    eye_fov,
    fov,
    shared,
  }: {
    session: ViewSession;
    cam: JourneyCamera | null;
    /** The journey's one picture, the field of view the eye's distance is measured by and the picture's own, radians. */
    shared: SharedSeat;
    eye_fov: number;
    fov: number;
    onready?: (r: { ok: boolean; note: string }) => void;
    /** Past the seam to the galaxies nearby: their reach, and how much of the light within it is still the web's. */
    inner?: { radius_mpc: number; alpha: number } | null;
    /** The journey may fly along the strands before it zooms: told once, before `onready`, with the way where there is one. */
    fly?: boolean;
    onway?: (route: V3[]) => void;
    /** Seen through the Dark matter and gas lens, where the light is what is drawn otherwise. */
    matter?: boolean;
    /** How that lens is getting on: still reading, drawn, or not to be had here. */
    onmatter?: (is: "reading" | "ready" | "none") => void;
    /** The web's first picture is on the screen. */
    ondrawn?: () => void;
    /** Where the web has the galaxies about home, Mpc from home there, by address. */
    onplaces?: (at: ReadonlyMap<string, Vec3>) => void;
  } = $props();

  let cube = $state.raw<WebCube | null>(null);
  let galaxies = $state.raw<WebGalaxies | null>(null);
  let strands = $state.raw<Strands | null>(null);
  let haloes = $state.raw<Galaxies | null>(null);
  /** It flies in along the strands: they are what is drawn, whichever lens is asked for. */
  let flies = $state(false);
  let target = $state<Vec3 | null>(null);
  /** Past the reach of the catalogue below by the most the cube's step moves a galaxy. */
  const ABOUT_MPC = 30;
  function places(gs: Galaxies, o: Vec3) {
    const at = new Map<string, Vec3>();
    for (const g of gs.galaxies) {
      const p: Vec3 = [g.position[0] - o[0], g.position[1] - o[1], g.position[2] - o[2]];
      if (g.address && Math.hypot(...p) < ABOUT_MPC) at.set(g.address, p);
    }
    untrack(() => onplaces)?.(at);
  }
  $effect(() => {
    untrack(() => onmatter)?.("reading");
    const first = (d: Drawable) => {
      cube = d.cube;
      strands = d.strands;
      if (d.route) ((flies = true), untrack(() => onway)?.(d.route));
      target = d.route?.at(-1) ?? [...d.home.position_mpc];
    };
    void readWeb(session, untrack(() => fly), first).then((r) => {
      if (typeof r === "string") return onready?.({ ok: false, note: r });
      cube = r.cube;
      galaxies = r.galaxies;
      if (r.strands) strands = r.strands;
      untrack(() => onmatter)?.(strands ? "ready" : "none");
      if (r.strands && r.route) {
        haloes = r.galaxies;
        target = r.route.at(-1)!;
        places(r.galaxies, target);
        untrack(() => onway)?.(r.route);
        return onready?.({ ok: true, note: "flies in along the strands" });
      }
      // (The way in was started on and could not be finished: the plain web takes over.)
      flies = false;
      haloes = r.haloes ?? null;
      const found = homeInCube(r.galaxies.galaxies, r.home);
      const p = r.home.position_mpc;
      target = found ? found.position : [p[0], p[1], p[2]];
      places(r.galaxies, target);
      onready?.({ ok: true, note: found ? `home moved ${sayNumber(found.moved_mpc, 2)} Mpc by the cube's step` : "home is under the cube's light floor: aimed at its catalogue place" });
    });
  });
  const drawn = $derived(flies || matter ? strands : null);
  const aim = $derived.by(() => {
    if (!cam || !target) return null;
    const { eye, target: at } = webEye(cam, target, eye_fov);
    return { eye, target: at, about: target, ...(cam.slice ? { slice: cam.slice } : {}) };
  });
</script>

{#if cube}
  <Web3D {shared} {fov} {cube} {galaxies} strands={drawn} strandHaloes={drawn ? haloes : null} {ondrawn} look="true" hud={false} {inner} aim={aim ?? { eye: [target?.[0] ?? 0, target?.[1] ?? 0, (target?.[2] ?? 0) + 300], target: target ?? [0, 0, 0] }} />
{/if}
