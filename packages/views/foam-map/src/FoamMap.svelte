<!--
  The foam map (V9), in the one frame (UF2): the Web and Filament levels. A square slice of the cosmic web from the
  kernel's web_slice: matter drawn where the Zel'dovich approximation has moved it (dots), over the density (shade) or
  the environment each place belongs to (void, sheet, filament, knot). Turned (Chart seen from anywhere but above, True,
  Wireframe) it is a cube of the web (Web3D). The picture fills the frame; what is said about it is in the card; time is
  the frame's time bar, from the first billion years to now. The Web level is the whole slice round home
  (WHOLE_WEB_ID), the Filament level the slices below it. Presentation only: the numbers are the kernel's.
-->
<script lang="ts">
  import { tick, untrack } from "svelte";
  import { InfoPanel, onPhone } from "../../../chart-grammar/src/index.ts";
  import { announcePlace, constant, cubeShares, exposureScale, frameDate, hudOn, partShows, type CameraMetered, type FrameMark, foamCells, parseWebId, sayNumber, sci, viewOptions, webId, DARK_MATTER_LENS, DEFAULT_VIEW, FOAM_CONTROLS, WEB_SLICES_MPC, WHOLE_WEB_MPC, type Json, type SystemScene, type ViewContext, type ViewPort, type WebCube, type WebGalaxies, type WebSlice, type WebStrands, type HomeGalaxy } from "../../../ui-contract/src/index.ts";
  import { LEVEL_WIDTHS, pageHand, SPACE_CSS, SPACE_MARK_CSS, type LevelPicture } from "../../../renderer/src/index.ts";
  import Web3D from "./Web3D.svelte";

  let { ctx, params, onport }: { ctx: ViewContext; scene: SystemScene; params: Record<string, Json>; onport?: (p: ViewPort | null) => void } = $props();
  const first = untrack(() => ({ extent: String(params.extent_mpc ?? "200"), n: Number(params.samples ?? 96) }));
  const EXTENTS = WEB_SLICES_MPC.map(String).reverse();
  const STEPS = [0.6, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 13.8];
  // A link's place (U24, `web:<side>`) opens first, then the screen's own side. The whole web is the Web level.
  const linked = untrack(() => parseWebId(params.place));
  const whole = linked === String(WHOLE_WEB_MPC);
  const ok = (e: string | null): e is string => !!e && EXTENTS.includes(e);
  let extent = $state<string>(whole ? String(WHOLE_WEB_MPC) : ok(linked) ? linked : ok(first.extent) ? first.extent : "200");
  const n = Math.max(16, Math.min(160, Math.round(first.n) || 96));
  let step = $state(STEPS.length - 1);
  let show = $state<"density" | "environment">("density");
  let web = $state<WebSlice | null>(null);
  let failed = $state<string | null>(null);
  let busy = $state(false);
  let gen = 0;
  // Scale (Alex, 23 Nov): Readable draws the slice comoving, the same size at every time; Real draws it at its
  // physical size then, shrunk by the scale factor, so the young web sits small in the middle and grows as it plays.
  const view = $derived(ctx.workspace.view ?? DEFAULT_VIEW);
  const shownView = $derived(viewOptions(FOAM_CONTROLS, view).shown);
  // The one HUD (design 19): the grid and the cube's edges are Grid and scale rings; the web's lenses (Structures on,
  // Life off, until the viewer changes them) recolour True's light, Life over Structures; Structures' marks for groups
  // and clusters stay with either, and Structures shows the dark matter faintly behind True's light.
  const hudTick = (id: string) => hudOn(FOAM_CONTROLS, view, shownView.hud, id);
  const webLens = $derived(hudTick("life") ? "life" : hudTick("structure") ? "structure" : null);
  const gridOn = $derived(hudTick("scale"));
  const real = $derived(shownView.scale === "real");
  // Chart seen from Above is the flat slice; turned (the old 3D, folded into Chart: design 18.10), True and Wireframe
  // turn a cube of the web (V9w).
  const turned = $derived(shownView.style === "true" || shownView.style === "wireframe" || shownView.seen !== "above");
  // Drawn flat, the map has no camera: its port says so, so the drive door's settled does not wait for one (DR3c).
  $effect(() => {
    if (!turned) untrack(() => ((cubeDrawn = false), onport?.(null)));
  });
  const CUBE_N = 48;
  // The camera's meter on the web's light in True (Web3D): auto's shutter and the eye's over it.
  let metered = $state<CameraMetered | null>(null);
  let cube = $state<WebCube | null>(null);
  async function cubeAt(e: string, s: number): Promise<WebCube | string> {
    const r = await ctx.session.webCube({ ...(s === STEPS.length - 1 ? {} : { t_gyr: STEPS[s]! }), extent_mpc: Number(e), n: CUBE_N });
    return r.ok ? r.web : r.message;
  }
  let cgen = 0;
  let cubeBusy = $state(false);
  $effect(() => {
    if (!turned) return;
    const e = extent;
    const s = step;
    const g = ++cgen;
    cubeBusy = true;
    void cubeAt(e, s).then((r) => {
      if (g !== cgen) return;
      cubeBusy = false;
      if (typeof r === "string") return void ((failed = r), (cube = null));
      cube = r;
    });
  });
  // True lights the cube by its galaxies and the turned chart marks the big ones (V9w light from haloes), asked for
  // apart so the parcels show first. A bigger cube keeps to the brighter galaxies, as a survey of a bigger volume does:
  // the smallest halo drawn grows with the volume, so the count stays near the same.
  const galaxyFloor = (e: string) => 1e11 * Math.max(1, (Number(e) / 100) ** 3);
  let galaxies = $state<WebGalaxies | null>(null);
  async function galaxiesAt(e: string, s: number): Promise<WebGalaxies | string> {
    if (!ctx.session.webGalaxies) return "this seat does not read the web's galaxies";
    const r = await ctx.session.webGalaxies({ ...(s === STEPS.length - 1 ? {} : { t_gyr: STEPS[s]! }), extent_mpc: Number(e), n: CUBE_N, galaxy_floor_msun: galaxyFloor(e) });
    return r.ok ? r.web : r.message;
  }
  let ggen = 0;
  $effect(() => {
    // Not while time runs: each step's galaxies take seconds, so a run goes on the parcels and the galaxies come when
    // it stops.
    if (!turned || !cube || busy || matterOn) return;
    const e = extent;
    const s = step;
    const g = ++ggen;
    void galaxiesAt(e, s).then((r) => {
      if (g !== ggen) return;
      galaxies = typeof r === "string" ? null : r;
    });
  });
  // The Dark matter and gas lens (V9w6), what True opens on here: the same cube with every strand its parcels can show, and
  // the haloes moved onto them. Fewer parcels on a phone.
  const matterOn = $derived(shownView.style === "true" && viewOptions(FOAM_CONTROLS, view).lens.id === DARK_MATTER_LENS);
  // A little more of the web than the place's own side is read, so its strands run off the picture's edges.
  const STRANDS_OVER = 1.4;
  const STRANDS_N = onPhone() ? 72 : 128;
  /** The first strands of a place, in within a second or so: drawn until the fine ones are read (V9w8). */
  const FIRST_N = onPhone() ? 48 : 64;
  let strandsBusy = $state(false);
  /** The turned cube's first picture is on the screen. */
  let cubeDrawn = $state(false);
  let strands = $state.raw<WebStrands | null>(null);
  let strandHaloes = $state.raw<WebGalaxies | null>(null);
  let sgen = 0;
  // Where the strands are read round: it follows the camera as it slides, by whole parcels, so the same matter is drawn.
  let strandsAt = $state.raw<[number, number, number]>([0, 0, 0]);
  const placeStrands = (to: [number, number, number]) => {
    middle = to;
    const side = Number(extent) * STRANDS_OVER;
    if (Math.hypot(...to.map((x, i) => x - strandsAt[i]!)) < 0.08 * side && to.some((x) => x !== 0)) return;
    const cell = side / STRANDS_N;
    const at = to.map((x) => Math.round(x / cell) * cell) as [number, number, number];
    if (at.some((x, i) => x !== strandsAt[i])) strandsAt = at;
  };
  $effect(() => {
    if (!matterOn || !ctx.session.webStrands) return void (strands = null);
    const ask = { ...(step === STEPS.length - 1 ? {} : { t_gyr: STEPS[step]! }), extent_mpc: Number(extent) * STRANDS_OVER, n: STRANDS_N, centre: strandsAt };
    const running = busy;
    const g = ++sgen;
    // Slid along to another place at the same time and size: the old strands stay until the new ones have their haloes.
    const was = untrack(() => strands);
    const sliding = !!was && was.extent === ask.extent_mpc && was.centre.some((c, i) => c !== strandsAt[i]);
    const read = ctx.session.webStrands.bind(ctx.session);
    strandsBusy = true;
    void (async () => {
      if (!was || was.extent !== ask.extent_mpc) {
        const quick = await read({ ...ask, n: FIRST_N });
        if (g !== sgen) return;
        if (quick.ok) strands = quick.web;
      }
      return read(ask);
    })().then(async (r) => {
      if (g !== sgen || !r) return;
      strandsBusy = false;
      if (!r.ok) return void ((failed = r.message), (strands = null));
      if (!sliding) strands = r.web;
      if (!running && ctx.session.webGalaxies) {
        const h = await ctx.session.webGalaxies({ ...ask, strands: true, galaxy_floor_msun: galaxyFloor(extent) * STRANDS_OVER ** 3 });
        if (g !== sgen) return;
        strandHaloes = h.ok ? h.web : null;
      }
      strands = r.web;
    });
  });
  const matterHaloes = $derived(strandHaloes && strands && strandHaloes.extent === strands.extent && strandHaloes.centre.every((c, i) => c === strands!.centre[i]) && Math.abs(strandHaloes.t_gyr - strands.t_gyr) < 1e-6 ? strandHaloes : null);
  // Picking a home from the web (V9w7; Alex, 23 Dec 2026: "identify areas that will have galaxies suitable for life so those
  // can be selected to start determining the home galaxy"): press a galaxy, or one of the likeliest here, and make it home.
  let home = $state.raw<HomeGalaxy | null>(null);
  let chosen = $state<string | null>(null);
  let homeNote = $state<string | null>(null);
  // With the way there along the strands, from the place on the web the campaign keeps as its way in.
  const readHome = () => ctx.session.homeGalaxy(true).then((r) => void (r.ok && (home = r.home)));
  void untrack(readHome);
  // Where home is drawn here today: its own spot once the galaxies are read, else its place in the catalogue.
  const homeAt = $derived.by((): [number, number, number] | null => {
    const h = home;
    if (!h || step !== STEPS.length - 1) return null;
    const g = listedHere.find((x) => x.address === h.halo);
    const [x, y, z] = g?.position ?? h.position_mpc;
    return [x, y, z];
  });
  // The place in the middle of the picture now, and where this visit came in.
  let middle = $state.raw<[number, number, number]>([0, 0, 0]);
  const canMakeHome = $derived(ctx.workspace.mode === "edit" && ctx.session.seat.authority === "gm");
  const listedHere = $derived((matterOn ? matterHaloes : galaxies)?.galaxies ?? []);
  const one = $derived(listedHere.find((g) => g.address === chosen) ?? null);
  const safeStars = (g: { stars_msun: number; safe_share: number }) => g.stars_msun * g.safe_share;
  const likeliest = $derived.by(() => {
    if (!turned) return [];
    const by = [...listedHere].sort((a, b) => safeStars(b) - safeStars(a));
    return [
      { words: "Quiet, with old stars", list: by.filter((g) => g.quenched).slice(0, 3) },
      { words: "Still making stars, as the Milky Way is", list: by.filter((g) => !g.quenched).slice(0, 3) },
    ].filter((k) => k.list.length);
  });
  const pick = (address: string | null) => ((chosen = address), (homeNote = null), address && (cardOpen = true));
  async function makeHome(address: string) {
    homeNote = null;
    const r = await ctx.session.setHome(address, home?.entry_mpc ?? [0, 0, 0]);
    if (r.ok) await readHome();
    else homeNote = r.message;
  }
  async function startHere() {
    homeNote = null;
    const r = await ctx.session.setHome(home?.by === "gm" ? home.halo : null, [...middle]);
    if (r.ok) await readHome();
    else homeNote = r.message;
  }
  function openChart(address: string) {
    ctx.workspace.select(address);
    canvas?.dispatchEvent(new CustomEvent("sse:explore", { bubbles: true, detail: { section: "galaxy" } }));
  }
  const space = $derived(cube ? cubeShares(cube.volume) : null);
  // The page, zoomed and slid by the wheel and the hand (UR4e): how wide it is, Mpc, and what is in its middle. The slice
  // follows: a smaller one once it fills the page too, so the drawing never draws back; a larger once this one is lost in it.
  let pageMpc = $state(untrack(() => Number(extent)));
  let slid = $state.raw<[number, number, number]>([0, 0, 0]);
  let least = $state(untrack(() => Number(extent)));
  function zoomTo(w: number, here = true) {
    const fill = picW > 0 && picH > 0 ? w * (Math.max(picW, picH) / Math.min(picW, picH)) : w;
    const fits = [...WEB_SLICES_MPC, WHOLE_WEB_MPC].sort((a, b) => a - b).find((e) => e >= fill) ?? WHOLE_WEB_MPC;
    if (!here || fits < least || least < 0.98 * w) least = fits;
    pageMpc = w;
  }
  const sliceOf = $derived(!turned && homeAt && least < Number(extent) ? { extent: least, about: homeAt.map((x) => Math.round(x)) as [number, number, number] } : { extent: turned ? Number(extent) : least, about: null });
  function wide(e: string) {
    extent = e;
    pageMpc = least = Number(e);
    slid = [0, 0, 0];
  }
  const LEVEL = whole ? "web" : "filament";
  const JOIN = LEVEL_WIDTHS.find((l) => l.level === LEVEL)!;
  let pageEl = $state<HTMLElement | undefined>();
  $effect(() => {
    const [el, front] = [pageEl, ctx.picture as LevelPicture | undefined];
    if (turned || !el || !front) return;
    return untrack(() => {
      const p = front.page(el, {
        level: LEVEL,
        frame: () => (homeAt && !(real && step !== STEPS.length - 1) ? { home: homeAt, m_per_unit: constant("pc") * 1e6 } : null),
        look: () => slid,
        arrive: ({ eye, look }) => {
          const h = homeAt ?? [0, 0, 0];
          zoomTo(Math.hypot(eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]), false);
          slid = [look[0] + h[0], look[1] + h[1], look[2] + h[2]];
        },
        hand: pageHand({
          width: () => pageMpc,
          at: () => [slid[0], slid[1]],
          put(w, at) {
            // What is looked at comes level with home as the page closes on it.
            const by = JOIN.down!;
            const k = homeAt && w < pageMpc ? Math.max(0, Math.min(1, (w - by) / Math.max(1e-9, pageMpc - by))) : 1;
            const z = homeAt ? homeAt[2] + (slid[2] - homeAt[2]) * k : slid[2];
            zoomTo(w), (slid = [at[0], at[1], z]);
          },
          least: () => (homeAt ? JOIN.down! * 0.9 : Number(extent) / 4),
          widest: () => Math.max(Number(extent), JOIN.up && homeAt ? JOIN.up * 1.1 : 0),
          home: () => (homeAt ? { at: [homeAt[0], homeAt[1]], by: JOIN.down! } : null),
        }),
        drawn: () => pageDrawn(),
      });
      return () => p.dispose();
    });
  });
  // Coming in on home: the galaxies about it are asked for ahead of the join, so the next page is sooner there.
  const near = $derived(!turned && !!homeAt && !!web && pageMpc < 4 * JOIN.down!);
  $effect(() => {
    if (whole || !near) return;
    const ahead = ctx.session.want("nearby:ahead", 1, () => ctx.session.nearby());
    return ahead.drop;
  });
  /** The slice is on the page. */
  let waiting: (() => void)[] = [];
  const pageDrawn = () => (web ? tick() : new Promise<void>((res) => waiting.push(res)));
  $effect(() => {
    if (web || failed) for (const res of waiting.splice(0)) void tick().then(res);
  });
  /** The slice as it lies on the page: larger than read as the page closes in, and slid. */
  const lie = $derived.by(() => {
    const s = web?.slice;
    if (!s) return "";
    const per = side / pageMpc;
    return `translate(${(s.centre[0] - slid[0]) * per}px, ${(slid[1] - s.centre[1]) * per}px) scale(${s.extent / pageMpc})`;
  });
  // Slices, cubes and galaxies already grown are kept by the session's node store (UR3).
  async function slice(e: number, about: [number, number, number] | null, s: number): Promise<WebSlice | string> {
    const t = STEPS[s]!;
    const r = await ctx.session.webSlice({ ...(s === STEPS.length - 1 ? {} : { t_gyr: t }), extent_mpc: e, ...(about ? { centre: about } : {}), n });
    return r.ok ? r.web : r.message;
  }

  $effect(() => {
    const { extent: e, about } = sliceOf;
    const s = step;
    const g = ++gen;
    busy = true;
    void slice(e, about, s).then((r) => {
      if (g !== gen) return;
      busy = false;
      if (typeof r === "string") return void ((failed = r), (web = null));
      failed = null;
      web = r;
    });
  });

  // The place line: this slice of the web is the place in view (the galaxies nearby are the scale below).
  let root = $state<HTMLDivElement | null>(null);
  const sliceName = (e: string) => (Number(e) === WHOLE_WEB_MPC ? `The whole web round home, ${e} Mpc across` : `The cosmic web, ${e} Mpc across`);
  $effect(() => {
    const e = extent;
    if (root) announcePlace(root, { scale: "web", id: webId(e), name: sliceName(e) });
  });

  // Shares of space in each environment.
  const shares = $derived.by(() => {
    if (!web) return [];
    const env = web.slice.environment;
    const count = (k: string) => env.filter((x) => x === k).length / Math.max(1, env.length);
    return ENVS.map((e) => ({ ...e, share: count(e.id) }));
  });
  const ENVS = [
    { id: "void", label: "Voids", words: "nearly empty; matter has drained away" },
    { id: "sheet", label: "Sheets", words: "walls between voids" },
    { id: "filament", label: "Filaments", words: "where walls meet; galaxies stream along them" },
    { id: "knot", label: "Knots", words: "where filaments meet; galaxy clusters" },
  ];
  const contrast = $derived.by(() => {
    if (!web) return 0;
    const d = web.slice.density;
    const m = d.reduce((a, b) => a + b, 0) / Math.max(1, d.length);
    return Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, d.length));
  });

  // Drawing: one canvas, colours from the theme's tokens.
  let canvas = $state<HTMLCanvasElement | null>(null);
  let inked = $state(0);
  $effect(() => {
    const o = new MutationObserver(() => (inked += 1));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    return () => o.disconnect();
  });
  function rgb(el: Element, name: string): [number, number, number] {
    const v = getComputedStyle(el).getPropertyValue(name).trim() || "currentColor";
    const c = document.createElement("canvas").getContext("2d");
    if (!c) return [0, 0, 0];
    c.fillStyle = v;
    c.fillRect(0, 0, 1, 1);
    const d = c.getImageData(0, 0, 1, 1).data;
    return [d[0]!, d[1]!, d[2]!];
  }
  $effect(() => {
    void inked;
    const cv = canvas;
    const w = web;
    const mode = show;
    if (!cv || !w) return;
    const shrink = real ? w.slice.scale_factor : 1;
    const g = cv.getContext("2d");
    if (!g) return;
    const S = cv.width;
    const ink = rgb(cv, "--sse-ink");
    const ground = rgb(cv, "--sse-ground");
    const accent = rgb(cv, "--sse-accent");
    const s = w.slice;
    // Background: density or environment, one texel a sample, smoothed up.
    const off = document.createElement("canvas");
    off.width = s.n;
    off.height = s.n;
    const oc = off.getContext("2d");
    if (!oc) return;
    const img = oc.createImageData(s.n, s.n);
    const envShade: Record<string, number> = { void: 0, sheet: 0.18, filament: 0.42, knot: 0.7 };
    for (const c of foamCells(s)) {
      const a = mode === "density" ? c.shade * 0.75 : (envShade[c.env] ?? 0);
      const col = mode === "environment" && c.env === "knot" ? accent : ink;
      // Flip y so +y is up on the chart.
      const p = ((s.n - 1 - c.j) * s.n + c.i) * 4;
      for (let k = 0; k < 3; k++) img.data[p + k] = Math.round(ground[k]! * (1 - a) + col[k]! * a);
      img.data[p + 3] = 255;
    }
    oc.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.fillStyle = `rgb(${ground[0]},${ground[1]},${ground[2]})`;
    g.fillRect(0, 0, S, S);
    g.save();
    g.translate((S * (1 - shrink)) / 2, (S * (1 - shrink)) / 2);
    g.scale(shrink, shrink);
    g.drawImage(off, 0, 0, S, S);
    // Matter where it has moved to.
    const half = s.extent / 2;
    g.fillStyle = `rgba(${ink[0]},${ink[1]},${ink[2]},0.55)`;
    const r = Math.max(1, S / s.n / 3.2);
    for (const [x, y] of s.displaced) {
      const px = ((x - s.centre[0] + half) / s.extent) * S;
      const py = S - ((y - s.centre[1] + half) / s.extent) * S;
      if (px < 0 || py < 0 || px > S || py > S) continue;
      g.fillRect(px - r / 2, py - r / 2, r, r);
    }
    g.restore();
  });

  const tWords = (t: number) => (t < 1 ? `${Math.round(t * 1000)} million years` : `${t.toFixed(1)} Gyr`);
  const zWords = (z: number) => (z < 0.005 ? "0" : z.toFixed(2));
  // The grid on the slice (HUD Grid and scale rings): lines a round number of megaparsecs apart, about a fifth of the side.
  const gridMpc = $derived.by(() => {
    const e = Number(extent);
    return [5, 10, 20, 25, 50, 100, 200, 250].reduce((a, b) => (Math.abs(b - e / 5) < Math.abs(a - e / 5) ? b : a));
  });
  const gridLines = $derived.by(() => {
    const e = Number(extent);
    const shrink = real && web ? web.slice.scale_factor : 1;
    const out: number[] = [];
    for (let k = -Math.floor(e / 2 / gridMpc); k <= Math.floor(e / 2 / gridMpc); k++) out.push(0.5 + ((k * gridMpc) / e) * shrink);
    return { at: out, lo: 0.5 - shrink / 2, hi: 0.5 + shrink / 2 };
  });

  // The one frame (UF2): the picture fills the stage and the card lies over its right edge; the frame is handed the
  // words, the scale, the time and Home through the workspace.
  let cardOpen = $state(!onPhone());
  let picW = $state(0);
  let picH = $state(0);
  // The flat slice sits square in the picture's shorter side; its side is the slice's.
  const side = $derived(Math.max(0, Math.min(picW, picH)));
  const mPerPx = $derived(!turned && side > 0 ? (pageMpc * constant("pc") * 1e6) / side : null);
  const nowGyr = $derived(web?.now_gyr ?? STEPS.at(-1)!);
  const marks = $derived<FrameMark[]>(STEPS.map((t, i) => (i === STEPS.length - 1 ? { t: nowGyr, label: "Now", kind: "now" as const } : { t, label: t < 1 ? `${Math.round(t * 1000)} Myr` : `${t} Gyr`, kind: "era" as const })));
  const nearestStep = (t: number) => STEPS.reduce((b, x, i) => (Math.abs(x - t) < Math.abs(STEPS[b]! - t) ? i : b), 0);
  const frameWords = $derived(
    web
      ? `${web.t_gyr >= web.now_gyr - 0.05 ? "Today" : `${tWords(web.t_gyr)} after the Big Bang`} (redshift ${zWords(web.z)}): ${Number(extent) === WHOLE_WEB_MPC ? "the whole web round home" : "a slice of the cosmic web"}, ${web.slice.extent} megaparsecs across, about ${sci(web.slice.extent * 3.2616)} million light years, grown from the seed. ${turned && space ? `Of the space: ${Math.round(space.void.space * 100)}% voids, holding ${Math.round(space.void.matter * 100)}% of the matter.` : shares.length ? `By where the matter started: ${shares.map((e) => `${Math.round(e.share * 100)}% ${e.label.toLowerCase()}`).join(", ")}.` : ""}`
      : failed
        ? `The web could not be grown: ${failed}`
        : "Growing the web from the universe's seed.",
  );
  $effect(() => {
    const ws = ctx.workspace;
    ws.frame = {
      words: frameWords,
      refining: busy || (turned && (cubeBusy || !cubeDrawn || (matterOn && strandsBusy))),
      m_per_px: mPerPx,
      time: {
        at: step === STEPS.length - 1 ? nowGyr : STEPS[step]!,
        min: STEPS[0]!,
        max: nowGyr,
        unit: "gyr",
        marks,
        rates: [0.5, 2, 5],
        run: 1.5,
        busy: busy || (turned && cubeBusy),
        // Play is read only from Web to Galaxy (17.5): where the free ruler is not offered, the bar only shows where now sits.
        readOnly: !!ws.desk && !partShows("ruler", ws.desk),
        // The web is grown at its steps: a moment goes to the nearest.
        go: (t: number) => (step = t >= nowGyr - 0.05 ? STEPS.length - 1 : nearestStep(t)),
      },
      home: () => {
        step = STEPS.length - 1;
        cardOpen = !onPhone();
      },
    };
  });
  $effect(() => () => {
    ctx.workspace.frame = null;
  });
</script>

<div class="foam" data-web={web ? `${web.slice.extent}:${web.t_gyr.toFixed(2)}` : ""} data-web-level={whole ? "web" : "filament"} data-web-drawn={(turned ? cubeDrawn && !(matterOn && !strands && strandsBusy) : !!web) ? "" : undefined} bind:this={root}>
  <!-- The picture (the one frame): the slice or the cube fills the stage; everything said about it is in the card. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex (the page takes + and − here) -->
  <div class="picture" class:page={!turned} tabindex={turned ? undefined : 0} bind:this={pageEl} bind:clientWidth={picW} bind:clientHeight={picH}>
    {#if turned}
      {#if cube}
        <div class="frame3d">
          <Web3D picture={(ctx.picture as LevelPicture | undefined) ?? null} level={whole ? "web" : "filament"} {homeAt} through={matterOn} reading={shownView.style === "true" && !failed && (matterOn ? !strands || strandsBusy : !galaxies)} {cube} {chosen} home={home?.halo ?? null} route={matterOn && !busy && step === STEPS.length - 1 ? (home?.route ?? null) : null} onpick={pick} ondrawn={() => (cubeDrawn = true)} onplace={placeStrands} galaxies={matterOn ? matterHaloes : galaxies && galaxies.extent === cube.volume.extent && Math.abs(galaxies.t_gyr - cube.t_gyr) < 1e-6 ? galaxies : null} look={shownView.style === "true" ? "true" : "3d"} wire={shownView.style === "wireframe" ? shownView.wire : null} seen={shownView.seen} hud={hudTick("structure")} edges={gridOn} reframe={shownView.framed} shrink={real ? cube.volume.scale_factor : 1} onturned={() => ctx.workspace.turned?.()} {onport} exposure={shownView.style === "true" ? exposureScale(shownView.camera, metered?.auto_s, metered?.eye_scale) : 1} onmetered={(m) => ((metered = m), (ctx.workspace.metered = m))} lens={webLens} marks={hudTick("structure")} strands={matterOn && strands && Math.abs(strands.extent / STRANDS_OVER - cube.volume.extent) < 1e-6 ? strands : null} strandHaloes={matterHaloes} />
        </div>
      {/if}
      {#if !cubeDrawn}<p class="note" style:background={shownView.style === "true" ? SPACE_CSS : undefined} style:color={shownView.style === "true" ? SPACE_MARK_CSS : undefined} role="status" data-web-drawing>{failed ? `The web could not be grown: ${failed}` : "Drawing the strands of the cosmic web here…"}</p>{/if}
    {/if}
    <div class="flat" class:off={turned} style:transform={lie} style:width="{side}px" style:height="{side}px">
      <canvas bind:this={canvas} width="640" height="640" data-foam aria-label="Slice of the cosmic web"></canvas>
      {#if gridOn && !turned}
        <svg class="grid" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true" data-hud-grid={gridMpc}>
          {#each gridLines.at as g, i (i)}
            <line x1={g} y1={gridLines.lo} x2={g} y2={gridLines.hi} />
            <line x1={gridLines.lo} y1={g} x2={gridLines.hi} y2={g} />
          {/each}
        </svg>
      {/if}
    </div>
  </div>

  <div class="card-at">
    <InfoPanel kind={whole ? "The whole web" : "Cosmic web"} name={`${turned ? extent : least} Mpc across`} open={cardOpen} onopen={(o) => (cardOpen = o)}>
      {#if !whole}
        <div class="seg" role="group" aria-label="Slice size">
          {#each EXTENTS as e (e)}
            <button type="button" class:on={(turned ? extent : String(least)) === e} data-extent={e} onclick={() => wide(e)}>{e} Mpc</button>
          {/each}
        </div>
      {/if}
      {#if !turned}
        <div class="seg" role="group" aria-label="Shade by">
          <button type="button" class:on={show === "density"} data-show="density" onclick={() => (show = "density")}>Density</button>
          <button type="button" class:on={show === "environment"} data-show="environment" onclick={() => (show = "environment")}>Voids, sheets, filaments, knots</button>
        </div>
      {/if}
      <p class="lede" data-lede>
        {#if web}{web.t_gyr >= web.now_gyr - 0.05 ? "Today" : `${tWords(web.t_gyr)} after the Big Bang`} (redshift {zWords(web.z)}): {whole ? "every strand round home" : "a slice"} {web.slice.extent} megaparsecs across, about {sci(web.slice.extent * 3.2616)} million light years.{:else if failed}<span data-failed>{failed}</span>{:else}Growing the web…{/if}
      </p>
      {#if one}
        <h4>This galaxy</h4>
        <dl data-web-galaxy={one.address}>
          <div><dt>Planets safe from supernovae<small>of those that could host life</small></dt><dd data-safe-share>{Math.round(one.safe_share * 100)}%</dd></div>
          <div><dt>Stars<small>Suns</small></dt><dd>{sci(one.stars_msun)}</dd></div>
          <div><dt>New stars<small>Suns a year</small></dt><dd>{one.sfr_msun_yr < 0.01 ? "almost none" : sayNumber(one.sfr_msun_yr, 2)}</dd></div>
          <div><dt>Dark matter and gas round it<small>Suns</small></dt><dd>{sci(one.halo_msun)}</dd></div>
        </dl>
        {#if home && one.address === home.halo}
          <p class="hint" data-is-home>This is home.</p>
        {:else if canMakeHome}
          <button type="button" class="act" onclick={() => makeHome(one!.address)} data-make-home>Make this home</button>
          <p class="hint">The sky, Galaxies nearby and the charts are then read from here.</p>
        {:else if ctx.session.seat.authority === "gm"}
          <p class="hint">To make it home, turn to the Edit desk.</p>
        {/if}
        {#if homeNote}<p class="hint" role="alert">{homeNote}</p>{/if}
        <button type="button" class="act" onclick={() => openChart(one!.address)} data-chart-galaxy>Chart this galaxy</button>
      {/if}
      {#if home && matterOn}
        <h4>The way home</h4>
        <p class="hint" data-web-way={home.route ? "yes" : "no"}>{home.route ? "The dotted line follows the strands from where you came in to home." : home.entry_mpc ? "Home is too near the way in for a journey along the strands." : "No way in is kept yet: choosing a home keeps one."}</p>
        {#if canMakeHome}<button type="button" class="act" onclick={startHere} data-web-start-here>Start the way home from the middle of this view</button>{/if}
      {/if}
      {#if likeliest.length}
        <h4>Likeliest for life here</h4>
        <div class="likely" data-web-likeliest>
          {#each likeliest as k}
            <p class="hint">{k.words}</p>
            {#each k.list as g (g.address)}
              <button type="button" class="act" class:on={g.address === chosen} aria-pressed={g.address === chosen} onclick={() => pick(g.address)}>{sci(g.stars_msun)} Suns · {Math.round(g.safe_share * 100)}% of planets safe</button>
            {/each}
          {/each}
        </div>
        <p class="hint">Many stars and few supernovae. Tick Life in the HUD to see where they gather.</p>
      {/if}
      <span class="hint" data-scale-bar={real ? "real" : "readable"}>{real ? "Real: drawn at its size then" : "Readable: comoving, drawn at today's size"}</span>
      <dl>
        {#if turned && space}
          <div><dt>In the cube<small>share of space · share of matter</small></dt><dd></dd></div>
          {#each ENVS as e (e.id)}
            {@const v = space[e.id as keyof typeof space]}
            <div data-env={e.id} data-space={v.space.toFixed(3)} data-matter={v.matter.toFixed(3)}><dt>{e.label}<small>{e.words}</small></dt><dd>{Math.round(v.space * 100)}% · {Math.round(v.matter * 100)}%</dd></div>
          {/each}
        {:else}
          <div><dt>In the slice<small>share of the matter, by where it started</small></dt><dd></dd></div>
          {#each shares as e (e.id)}
            <div data-env={e.id}><dt>{e.label}<small>{e.words}</small></dt><dd>{Math.round(e.share * 100)}%</dd></div>
          {/each}
        {/if}
        {#if web}
          <div><dt>Spread of density<small>grows as the foam sharpens</small></dt><dd data-contrast>{contrast.toFixed(2)}</dd></div>
          <div><dt>Growth since the start<small>linear growth factor</small></dt><dd>{web.slice.growth.toFixed(3)}</dd></div>
          <div><dt>Size of the universe<small>scale factor, today = 1</small></dt><dd>{web.slice.scale_factor.toFixed(3)}</dd></div>
        {/if}
      </dl>
      <h4>Reading the map</h4>
      {#if turned}
        <p>A cube of the web {cube?.volume.extent ?? extent} Mpc across, turned: each dot is a parcel of matter, all the same mass, where gravity has moved it since the start. Voids spread out and fill most of the space but hold much less of the matter; sheets, filaments and knots gather the rest into the web. Drag to turn it, wheel to zoom.</p>
      {:else}
        <p>Dots are matter where gravity has moved it since the start; the shade is {show === "density" ? "the density (darker is denser, log)" : "the environment: blank voids, light sheets, darker filaments and knots in red"}. {real ? "Scale is Real: the slice is drawn at its size then (today's size times the scale factor), so the young web is small and the whole foam swells as time runs." : "Scale is Readable: distances are comoving, the slice drawn at today's size, so the foam grows in contrast, not in size."}{gridOn ? ` The grid lines are ${gridMpc} Mpc apart.` : ""}</p>
      {/if}
      {#if web}
        <h4>The model's limits</h4>
        <ul>
          {#each web.model as m}<li>{m}</li>{/each}
          <li>Linear growth: knots are drawn where matter crowds, but their inner structure (clusters, haloes) is not simulated here.</li>
        </ul>
      {/if}
    </InfoPanel>
  </div>
</div>

<style>
  /* The one frame (UF2): the picture fills the stage and the card lies over its right edge. */
  .foam {
    position: absolute;
    inset: 0;
    color: var(--sse-ink);
    font-size: 13px;
  }
  .picture {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--sse-ground);
  }
  .picture > .note {
    position: absolute;
    inset: 0;
    margin: 0;
    display: grid;
    place-items: center;
    padding: 24px 24px 24px 80px;
    pointer-events: none;
  }
  .frame3d {
    position: absolute;
    inset: 0;
  }
  .frame3d :global(.w3d .stage) {
    aspect-ratio: auto;
    min-height: 0;
    border: 0;
  }
  .frame3d :global(.w3d .zoom) {
    right: auto;
    left: 50%;
    transform: translateX(-50%);
  }
  .flat {
    position: relative;
  }
  .picture.page {
    overflow: hidden;
    touch-action: none;
    cursor: grab;
    outline-offset: -2px;
  }
  .flat.off {
    display: none;
  }
  canvas {
    width: 100%;
    height: 100%;
    display: block;
  }
  .grid {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .grid line {
    stroke: var(--sse-ink-muted);
    stroke-width: 1px;
    vector-effect: non-scaling-stroke;
    stroke-opacity: 0.45;
  }
  .seg {
    display: flex;
    flex-wrap: wrap;
    margin-bottom: 8px;
  }
  .act {
    font: inherit;
    display: block;
    width: 100%;
    min-height: 34px;
    margin: 0 0 4px;
    padding: 4px 10px;
    text-align: left;
    border: 1px solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    cursor: pointer;
  }
  .act.on {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .seg button {
    font: inherit;
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    margin-right: -1px;
    cursor: pointer;
  }
  .seg button.on {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  h4 {
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    margin: 12px 0 4px;
    font-weight: 500;
  }
  .lede {
    margin: 0 0 4px;
    font-size: 14px;
  }
  .hint {
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  dl {
    margin: 6px 0 0;
  }
  dl div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 0;
    border-bottom: 1px dotted var(--sse-rule);
  }
  dt small {
    display: block;
    color: var(--sse-ink-muted);
    font-size: 11px;
  }
  dd {
    margin: 0;
    font-family: var(--sse-font-mono, monospace);
  }
  ul {
    margin: 0;
    padding-left: 18px;
  }
  p {
    margin: 0;
  }
</style>
