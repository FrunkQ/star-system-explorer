<!--
  The size comparison stood up as globes (Alex, 24 Nov): the same lineup, the same places and sizes, each body a globe
  turning on its own axis, leaning by its own tilt, its own way round. 3D: shaded in its chart colour with a graticule
  to read the turn by. Wireframe: each globe or lump through the shared Wireframe looks (wire-look.ts, WF1). True: lit from the side against black space, with the world's
  own surface where the kernel can read it (GM seat, this system's worlds) and its rings. Drawn straight on, so sizes
  are the lineup's whatever the distance. The labels, the limb and the picking stay with the lineup's own drawing.
-->
<script lang="ts" module>
  import type { LiveStar, TrueTexture } from "../../../renderer/src/index.ts";
  // This system's own stars as the kernel's activity reads them (spin, cells, spots, flares), once per page.
  const keptStars = new Map<string, LiveStar | string>();
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { readTrueWorld, trueAirs, trueSurfaces } from "../../body/src/true-store.ts";
  import { bodySeconds, globeFrame, smallBodyMesh, graticule, liveFace, nearSide, onStep, starView, viewStep, readLiveStar, ringEdge, spinAt, createStage, trueLook, flowAtWidth, type AirFlow, type GpuItem, type GpuRing, type LineupView, type Stage, type StageCamera, type StageScene, type StarReader, type Vec3 } from "../../../renderer/src/index.ts";
  import { canvasScale, cycleAt, reachKm, type WireLook, type SmallShape, type CompareItem, type Placed, type ViewContext } from "../../../ui-contract/src/index.ts";

  let {
    ctx,
    system,
    placed,
    width,
    height,
    base,
    look,
    wire = "lines",
    view,
    pace,
    colour,
    own,
    given = () => ({}),
    lumps = new Map(),
    still: held = false,
    onsurfaces,
    onfail,
  }: {
    ctx: ViewContext;
    system: string;
    placed: Placed[];
    width: number;
    height: number;
    /** The baseline's height from the top, px: each globe sits on it. */
    base: number;
    look: "3d" | "true" | "wireframe";
    /** Wireframe's look (WF1, wire-look.ts): each globe through the shared looks. */
    wire?: WireLook;
    view: LineupView;
    /** "same": each globe one turn in SECONDS_PER_TURN of watching (a labelled aid for comparing). "clock": each turns at
     * its own real spin on the picture's clock (CLK1), so a stopped clock stands them still. */
    pace: "same" | "clock";
    /** The item's colour as the chart draws it (CSS). */
    colour: (i: CompareItem) => string;
    /** Whether the item is one of this system's own bodies (its surface can be read). */
    own: (i: CompareItem) => boolean;
    /** A star's temperature, mass and radius as the scene holds them, for a star the kernel has no facts for. */
    given?: (i: CompareItem) => { teff_k?: number; mass_sun?: number; radius_sun?: number };
    /** RW16a: the lumps of the small bodies in the lineup, by key (Compare reads them): each drawn as its own shape. */
    lumps?: Map<string, SmallShape>;
    /** Portraits (PQ1): the globes stand still at the "same" pace, so the grid is drawn once and kept, not every frame. */
    still?: boolean;
    /** True: how many worlds' surfaces are read so far, and the ones drawn plain (nothing to read, or the read failed). */
    onsurfaces?: (n: { read: number; plain: string[]; of: number }) => void;
    onfail: () => void;
  } = $props();

  let canvas = $state<HTMLCanvasElement | null>(null);
  // The one world stage draws the globes (renderer stage/stage.ts): its canvas, its loop on the picture clock and while
  // the "same" pace turns them, its GPU. A device with none hands back to the lineup's own drawing.
  let stage = $state.raw<Stage | null>(null);
  let ready = $state(false);
  $effect(() => {
    const c = canvas;
    if (!c?.parentElement) return;
    const st = createStage({
      host: c.parentElement,
      canvas: c,
      size: () => ({ width, height }),
      // Never past the GPU's largest picture: past it the grid is drawn a little softer instead of blank.
      pixelRatio: (w, h) => canvasScale(w, h, typeof devicePixelRatio === "number" ? devicePixelRatio : 1),
      clock: () => clock,
      animate: () => !still && !held && pace === "same",
      rest: 0,
      fallback: "none",
      onnogpu: () => onfail(),
      onstatus: (s) => (ready = s.backend === "webgpu" || s.backend === "webgl2"),
      frame,
    });
    stage = st;
    return () => {
      st.dispose();
      stage = null;
      ready = false;
    };
  });

  // Colours as the GPU takes them: any CSS colour (a token, a var() with its fallback) as the browser works it out on
  // a probe beside the canvas, then flattened to sRGB bytes through a one-pixel canvas (a computed colour may be oklch).
  const paint = new Map<string, string>();
  function rgb(css: string): string {
    const hit = paint.get(css);
    if (hit) return hit;
    const host = canvas?.parentElement;
    if (!host) return "grey";
    const probe = document.createElement("span");
    probe.style.color = css;
    host.appendChild(probe);
    const shown = getComputedStyle(probe).color;
    probe.remove();
    const g = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!g) return shown;
    g.fillStyle = shown;
    g.fillRect(0, 0, 1, 1);
    const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
    const out = `rgb(${r}, ${gr}, ${b})`;
    paint.set(css, out);
    return out;
  }
  const token = (name: string, fallback: string) => rgb(`var(${name}, var(${fallback}))`);
  // A world's spin flattening, a locked moon's three axes and a giant's winds, from the one store with its face.
  // A body added from another system of the campaign carries that system: its face and air are read and kept there.
  const sysOf = (i: CompareItem) => i.system ?? system;
  const airOf = (i: CompareItem) => trueAirs.get(`${sysOf(i)}|${i.key}`);
  // A giant carried by its winds is moved pixel by pixel each frame (true-air.ts `flowFace`), so the lineup carries a
  // copy of the store's face and its winds 256 across (box-averaged once a face), as it read its own before the store.
  // The face and its winds must match in size, or flowFace leaves the face where it is.
  const FLOW_W = 256;
  const carried = new WeakMap<TrueTexture, { face: TrueTexture; flow: AirFlow }>();
  function forFlow(t: TrueTexture, flow: AirFlow): { face: TrueTexture; flow: AirFlow } {
    if (t.width <= FLOW_W && flow.width === t.width && flow.height === t.height) return { face: t, flow };
    let had = carried.get(t);
    if (!had) carried.set(t, (had = flowAtWidth(t, flow, FLOW_W)));
    return had;
  }
  // Its face as the lineup draws it, with the winds that carry it when it has them.
  const lookOf = (i: CompareItem): { face: TrueTexture; flow?: AirFlow } | undefined => {
    const t = surfaces.get(i.key);
    const fl = airOf(i)?.flow;
    return t && fl ? forFlow(t, fl) : t ? { face: t } : undefined;
  };

  // True: each world's own surface, this system's and any added from another system of the campaign (read in its own
  // system), in the background on the GM's seat. One read per world at a
  // time across every run of this effect (a re-laid grid re-runs it, and two loops once read the same world twice); a
  // read that fails or has nothing to read is counted as plain, and the loop goes on to the next world.
  let surfaces = $state(new Map<string, TrueTexture>());
  let plain = $state<string[]>([]);
  $effect(() => {
    if (look !== "true" || ctx.session.seat.authority !== "gm") return;
    const worlds = placed.map((p) => p.item).filter((i) => (i.kind === "planet" || i.kind === "moon") && (own(i) || i.system !== undefined));
    let gone = false;
    untrack(() =>
      void (async () => {
        for (const i of worlds) {
          if (gone) return;
          const key = `${sysOf(i)}|${i.key}`;
          // The one store of True looks (views/body true-store.ts): the very faces the system view and the card wear,
          // read once for the page whichever view asks first.
          if (!trueSurfaces.has(key)) {
            await readTrueWorld(ctx, sysOf(i), i.key, i.label).catch((e: unknown) => void trueSurfaces.set(key, `failed: ${String(e)}`));
            if (gone) return;
          }
          const t = trueSurfaces.get(key);
          if (t && typeof t !== "string") {
            if (surfaces.get(i.key) !== t) surfaces = new Map(surfaces).set(i.key, t);
          } else if (!plain.includes(i.label)) plain = [...plain, i.label];
          onsurfaces?.({ read: surfaces.size, plain, of: worlds.length });
        }
      })(),
    );
    return () => (gone = true);
  });

  // True: this system's own stars live, the same star as the system's True (star-now.ts): churning cells, spots
  // drifting by latitude, the kernel's flares. No glare here: the lineup compares sizes side by side.
  let stars = $state(new Map<string, LiveStar>());
  $effect(() => {
    if (look !== "true" || ctx.session.seat.authority !== "gm") return;
    const own_stars = placed.map((p) => p.item).filter((i) => i.kind === "star" && own(i));
    untrack(() =>
      void (async () => {
        for (const i of own_stars) {
          const key = `${system}|${i.key}`;
          if (!keptStars.has(key)) keptStars.set(key, await readLiveStar(ctx.session as unknown as StarReader, system, i.key, given(i)));
          const s = keptStars.get(key);
          if (s && typeof s !== "string" && !stars.has(i.key)) stars = new Map(stars).set(i.key, s);
        }
      })(),
    );
  });

  // Two times. `t`: seconds watched since the globes appeared, the "same" pace's aid (presentation only, still under
  // reduced motion). `clockT`: the picture's clock (CLK1), seconds since the campaign's epoch, for the "clock" pace and
  // every True star's face: it runs only while the campaign's clock runs. Both are read from the stage's frame.
  let t = 0;
  let tAt: number | null = null;
  const clock = $derived(ctx.workspace.clock ?? null);
  let clockT = 0;
  // Where the clock stood when the faces were read: a giant's winds carry its face on from there.
  let readAt: number | null = null;
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Each globe's turn: on the clock its own day (hours, the sign its way round) at the clock's time; at the same pace
  // one turn in SECONDS_PER_TURN of watching.
  // A world the tides hold (locked) stands still at the same pace: every globe there turns once in 40 s whatever its day,
  // and a locked world's turn is its orbit, which the lineup does not draw.
  const turnAngle = (day_h: number | undefined, locked = false) => (pace === "clock" ? (day_h && Number.isFinite(day_h) ? Math.sign(day_h) * 2 * Math.PI * cycleAt(Math.abs(day_h) * 3600, clockT) : 0) : locked ? 0 : spinAt(day_h, t, "same", 24));
  const bodyDt = (day_h: number | undefined) => (pace === "clock" ? clockT - (readAt ?? clockT) : bodySeconds(day_h, t, "same", 24));
  const starRate = $derived(clock?.rate ?? 0);

  // Anything the globes are built from changed: the stage draws again.
  $effect(() => {
    void [stage, placed, look, wire, view, pace, width, height, base, surfaces, stars, lumps, clock, colour, held];
    untrack(() => stage?.invalidate());
  });

  /** The globes for one frame, straight on: each centre on the lineup's place, pushed back past the deepest reach. */
  function frame(fr: { now: number; clock_s: number | null; dpr: number }): { scene: StageScene; camera: StageCamera } | null {
    if (!canvas) return null;
    if (!still && !held && pace === "same") {
      if (tAt !== null) t += (fr.now - tAt) / 1000;
      tAt = fr.now;
    } else tAt = null;
    if (fr.clock_s !== null) {
      clockT = fr.clock_s;
      if (readAt === null) readAt = clockT;
    }
    // A star's face ten pictures a second.
    const starT = starRate > 0 ? Math.floor(clockT / (starRate / 10)) * (starRate / 10) : clockT;
    const dpr = fr.dpr;
    const ink = token("--sse-ink-muted", "--sse-ink");
    const mark = token("--sse-accent", "--sse-ink");
    const faint = token("--sse-ink-faint", "--sse-ink-muted");
    const items: GpuItem[] = [];
    const lines: GpuRing[] = [];
    let deepest = 10;
    for (const p of placed) {
      const i = p.item;
      const reach = (reachKm(i) / i.radius_km) * p.r;
      deepest = Math.max(deepest, reach + 10);
      const c: Vec3 = [p.x - width / 2, height / 2 - (p.cy ?? base - p.r), 0];
      const f = globeFrame(i.tilt_rad, view, turnAngle(i.day_h, i.locked === true));
      if (look === "wireframe") {
        // Wireframe (WF1): the globe or lump itself through the shared looks, turned by its own frame, in the view's ink
        // (the lineup's pale fills vanish on the chart's ground).
        const lump = lumps.get(i.key);
        items.push({ id: i.key, rel: c, radius: p.r, frame: f, colour: rgb(ink), ...(lump ? { mesh: smallBodyMesh(lump, i.key) } : {}) });
      } else {
        // True: the body's face from the one door every True view uses (true-body.ts), so each new look shows here too.
        // A world not read is the plain grey of the system's True; 3D keeps the chart's colour.
        // A live star's face on the picture's clock (CLK1): its age at the campaign's epoch plus the clock's seconds,
        // a picture every tenth of a second while the clock runs, still while it is stopped.
        const live = look === "true" && i.kind === "star" ? stars.get(i.key) : undefined;
        // Seen as the lineup sees it (star-view.ts): its pole tipped as the globes' are, not always upright.
        const seen = live ? starView(f[2], [0, 0, 1], { forward: [0, 0, -1], up: [0, 1, 0] }, globeFrame(i.tilt_rad, view, 0)[0]) : null;
        const step = viewStep(2 * p.r * dpr);
        const starFace = live && seen ? { ...liveFace(`${system}|${i.key}`, live, { t: live.age_s + starT, clock: starRate, span: starRate / 10, calm: still, px: 2 * p.r * dpr, lat_deg: onStep(seen.lat_deg, step), lon_view_deg: onStep(seen.lon_deg, step) }).face, roll: seen.roll_rad } : undefined;
        const face =
          look === "true"
            ? trueLook({ ...(starFace ? { face: starFace } : {}), key: `${sysOf(i)}|${i.key}`, star: i.kind === "star", colour: i.kind === "star" ? rgb(colour(i)) : faint, radius_m: i.radius_km * 1000, ...(lookOf(i) ? { surface: lookOf(i)!.face } : {}), ...(airOf(i)?.flatten ? { flatten: airOf(i)!.flatten! } : {}), ...(airOf(i)?.stretch ? { stretch: airOf(i)!.stretch! } : {}), ...(lookOf(i)?.flow ? { flow: { flow: lookOf(i)!.flow!, dt_s: bodyDt(i.day_h) } } : {}), ...(i.rings ? { rings: i.rings.map((r) => ({ name: "", inner_m: r.inner_km * 1000, outer_m: r.outer_km * 1000, tau: r.tau, albedo: r.albedo })) } : {}), ...(lumps.get(i.key) ? { figure: lumps.get(i.key)! } : {}), pole: f[2] })
            : { colour: rgb(colour(i)), ...(i.kind === "star" ? { shines: true } : {}) };
        // A lump seeded by its address alone, as the system's True and the Body globe seed it: the same lump everywhere.
        const lump = lumps.get(i.key);
        items.push({ id: i.key, rel: c, radius: p.r, frame: f, ...face, ...(lump ? { mesh: smallBodyMesh(lump, i.key) } : {}) });
      }
      // 3D: the graticule's near side only, drawn over the shaded globe; a lump turns by its own shape, and a sphere's
      // lines would float off it.
      if (look === "3d" && p.r >= 6 && !lumps.has(i.key))
        for (const g of graticule(f, c, p.r)) {
          const colour = g.kind === "line" ? ink : mark;
          for (const run of nearSide(g.points, c)) lines.push({ points: run, colour, over: true });
        }
      if (look !== "true") for (const r of i.rings ?? []) for (const e of [r.inner_km, r.outer_km]) lines.push({ points: ringEdge(f, c, (e / i.radius_km) * p.r), colour: faint });
    }
    // Every centre pushed back past the deepest reach, so nothing crosses the near plane; straight on, depth leaves sizes alone.
    for (const it of items) it.rel = [it.rel[0], it.rel[1], -deepest];
    for (const l of lines) l.points = l.points.map((q) => [q[0], q[1], q[2] - deepest]);
    return {
      scene: {
        look: look === "true" ? "true" : look === "3d" ? "shaded" : "lines",
        items,
        rings: lines,
        ground: token("--sse-chart-ground", "--sse-ground"),
        ...(look === "true" ? { light: { from: [-0.75, 0.45, 0.6] } } : look === "3d" ? { light: { from: [-0.6, 0.5, 0.9], ambient: 0.35, ground: true } } : {}),
        ...(look === "wireframe" ? { wire: { look: wire, line: ink, light: [-0.6, 0.5, 0.9] as Vec3 } } : {}),
        // True through the shared finish (VP1): high range, AgX and dither as every True view; no glare straight on.
        ...(look === "true" ? { finish: { glare: false } } : {}),
      },
      camera: { forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.5, ortho: { width, height, near: 1, far: 2 * deepest + 10 } },
    };
  }
</script>

<canvas bind:this={canvas} class="globes" style:width="{width}px" style:height="{height}px" data-lineup-3d={look} data-wire={look === "wireframe" ? wire : undefined} data-gpu={ready ? "ready" : "starting"} data-turning={still ? "still" : "turning"} data-surfaces={surfaces.size} data-surfaces-plain={plain.length} data-surfaces-away={[...surfaces.keys()].filter((k) => placed.some((p) => p.item.key === k && p.item.system !== undefined)).length} data-live-stars={stars.size} aria-hidden="true"></canvas>

<style>
  .globes {
    position: absolute;
    inset: 0 auto auto 0;
    display: block;
    pointer-events: none;
  }
</style>
