<!--
  The cosmic web on a journey (grand zoom GZ8, first part): the web cube's own view (Web3D, the same reads its screen
  makes), read centred on home and aimed by the journey. Home is found in the cube as the same catalogued halo moved
  by the cube's own Zel'dovich step (journey-play.ts `homeInCube`). Says ready once the cube and its galaxies are in.
  Where the campaign keeps the place its way in starts from (V9w7), the journey flies from there along the strands first
  (GZM2): then the web is drawn as its strands, one cube of them holding the whole way and what is seen past it, so
  nothing is read or swapped on the way.
-->
<script lang="ts" module>
  import { homeInCube } from "../../../ui-contract/src/index.ts";
  import { onPhone } from "../../../chart-grammar/src/index.ts";
  import type { ViewSession as Session, WebCube as Cube, WebGalaxies as Galaxies, WebStrands as Strands, Vec3 as V3 } from "../../../ui-contract/src/index.ts";
  type HomeGalaxy = Extract<Awaited<ReturnType<Session["homeGalaxy"]>>, { ok: true }>["home"];
  type Reads = { home: HomeGalaxy; cube: Cube; galaxies: Galaxies; strands?: Strands; route?: V3[] } | string;
  // The cube's side: twice the web's stop, so its edges never show while the journey rests there.
  const EXTENT_MPC = 200;
  const CUBE_N = 48;
  /** The strands' cube: parcels a side, and how far past the way it reaches on every side, Mpc (the camera looks ahead). */
  const STRANDS_N = onPhone() ? 72 : 128;
  const PAST_MPC = 60;
  const STRANDS_LEAST_MPC = 140;
  async function readWay(s: Session, home: HomeGalaxy): Promise<Exclude<Reads, string> | null> {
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
    const g = await s.webGalaxies({ centre, extent_mpc, n: STRANDS_N, strands: true, galaxy_floor_msun: Math.min(floor, Math.max(floor / 4, home.mass_msun * 0.5)) });
    if (!c.ok || !st.ok || !g.ok) return null;
    // The way ends on the galaxy as this cube draws it (a finer or coarser one sets it down within a few Mpc).
    const drawn = homeInCube(g.web.galaxies, { ...home, position_mpc: route.at(-1)! })?.position ?? route.at(-1)!;
    return { home, cube: c.web, galaxies: g.web, strands: st.web, route: [...route.slice(0, -1), drawn] };
  }
  // Kept by the session's node store (UR3): the web's layer, its backdrop and a second journey share one set of reads.
  /** The dark matter and gas of the same web, for its lens: finer parcels in the cube the light is drawn from. */
  async function readMatter(s: Session, cube: Cube): Promise<{ strands: Strands; haloes: Galaxies | null } | null> {
    if (!s.webStrands) return null;
    const { centre, extent: extent_mpc } = cube.volume;
    const ask = { centre: [...centre] as V3, extent_mpc, n: STRANDS_N };
    const st = await s.webStrands(ask);
    if (!st.ok) return null;
    const h = await s.webGalaxies?.({ ...ask, strands: true, galaxy_floor_msun: 1e11 * (extent_mpc / 100) ** 3 });
    return { strands: st.web, haloes: h?.ok ? h.web : null };
  }
  async function readWeb(s: Session, fly: boolean): Promise<Reads> {
    const h = await s.homeGalaxy(fly);
    if (!h.ok) return `home galaxy: ${h.message}`;
    const home = h.home;
    const way = fly ? await readWay(s, home) : null;
    if (way) return way;
    const centre: [number, number, number] = [...home.position_mpc];
    const c = await s.webCube({ centre, extent_mpc: EXTENT_MPC, n: CUBE_N });
    if (!c.ok) return `web cube: ${c.message}`;
    if (!s.webGalaxies) return "this seat does not read the web's galaxies";
    // The floor the web's own screen uses for a cube this big, but never above home, so home is lit in it.
    const floor = Math.max(1e8, Math.min(1e11 * (EXTENT_MPC / 100) ** 3, home.mass_msun * 0.5));
    const g = await s.webGalaxies({ centre, extent_mpc: EXTENT_MPC, n: CUBE_N, galaxy_floor_msun: floor });
    if (!g.ok) return `web galaxies: ${g.message}`;
    return { home, cube: c.web, galaxies: g.web };
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import Web3D from "../../../views/foam-map/src/Web3D.svelte";
  import { sayNumber, webEye, WEB_CUBE_FOV, type JourneyCamera, type Vec3, type ViewSession, type WebCube, type WebGalaxies } from "../../../ui-contract/src/index.ts";

  let {
    session,
    cam,
    onready,
    inner = null,
    fly = false,
    onway,
    matter = false,
    onmatter,
  }: {
    session: ViewSession;
    cam: JourneyCamera | null;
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
  } = $props();

  let cube = $state.raw<WebCube | null>(null);
  let galaxies = $state.raw<WebGalaxies | null>(null);
  let strands = $state.raw<Strands | null>(null);
  let target = $state<Vec3 | null>(null);
  $effect(() => {
    void readWeb(session, untrack(() => fly)).then((r) => {
      if (typeof r === "string") return onready?.({ ok: false, note: r });
      cube = r.cube;
      galaxies = r.galaxies;
      if (r.strands && r.route) {
        strands = r.strands;
        target = r.route.at(-1)!;
        untrack(() => onway)?.(r.route);
        return onready?.({ ok: true, note: "flies in along the strands" });
      }
      const found = homeInCube(r.galaxies.galaxies, r.home);
      const p = r.home.position_mpc;
      target = found ? found.position : [p[0], p[1], p[2]];
      onready?.({ ok: true, note: found ? `home moved ${sayNumber(found.moved_mpc, 2)} Mpc by the cube's step` : "home is under the cube's light floor: aimed at its catalogue place" });
    });
  });
  // Read at the first press, and kept.
  let dark = $state.raw<{ strands: Strands; haloes: Galaxies | null } | null>(null);
  let asked = false;
  $effect(() => {
    const c = cube;
    if (!matter || !c || asked || strands) return;
    asked = true;
    untrack(() => onmatter)?.("reading");
    void readMatter(session, c).then((r) => ((dark = r), onmatter?.(r ? "ready" : "none")));
  });
  const drawn = $derived(strands ?? (matter ? (dark?.strands ?? null) : null));
  const aim = $derived.by(() => {
    if (!cam || !target) return null;
    const { eye, target: at } = webEye(cam, target, WEB_CUBE_FOV);
    return { eye, target: at, about: target, ...(cam.slice ? { slice: cam.slice } : {}) };
  });
</script>

{#if cube}
  <Web3D {cube} {galaxies} strands={drawn} strandHaloes={strands ? galaxies : drawn ? (dark?.haloes ?? null) : null} look="true" hud={false} {inner} aim={aim ?? { eye: [target?.[0] ?? 0, target?.[1] ?? 0, (target?.[2] ?? 0) + 300], target: target ?? [0, 0, 0] }} />
{/if}
