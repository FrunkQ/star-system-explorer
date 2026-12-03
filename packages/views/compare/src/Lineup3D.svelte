<!--
  The size comparison stood up as globes (Alex, 24 Nov): the same lineup, the same places and sizes, each body a globe
  turning on its own axis, leaning by its own tilt, its own way round. 3D: shaded in its chart colour with a graticule
  to read the turn by. Wireframe: the graticule alone. True: lit from the side against black space, with the world's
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
  import { bodySeconds, globeFrame, smallBodyMesh, graticule, liveFace, nearSide, readLiveStar, ringEdge, spinAt, startGpu, trueLook, type Gpu, type GpuItem, type GpuRing, type LineupView, type StarReader, type Vec3 } from "../../../renderer/src/index.ts";
  import { canvasScale, clockAt, cycleAt, reachKm, type SmallShape, type CompareItem, type Placed, type ViewContext } from "../../../ui-contract/src/index.ts";

  let {
    ctx,
    system,
    placed,
    width,
    height,
    base,
    look,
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
  let gpu: Gpu | null = null;
  let ready = $state(false);
  $effect(() => {
    const c = canvas;
    if (!c) return;
    let gone = false;
    void startGpu(c).then((g) => {
      if (gone) return g?.dispose();
      if (!g) return onfail();
      gpu = g;
      ready = true;
    });
    return () => {
      gone = true;
      gpu?.dispose();
      gpu = null;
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
  const airOf = (k: string) => trueAirs.get(`${system}|${k}`);
  // A giant carried by its winds is moved pixel by pixel each frame (true-air.ts `flowFace`), so the lineup carries a
  // copy of the store's face 256 across (box-averaged once a face), as it read its own before the store.
  const FLOW_W = 256;
  const carried = new WeakMap<TrueTexture, TrueTexture>();
  function forFlow(t: TrueTexture): TrueTexture {
    if (t.width <= FLOW_W) return t;
    const had = carried.get(t);
    if (had) return had;
    const w = FLOW_W;
    const h = Math.max(1, Math.round((t.height * w) / t.width));
    const sx = t.width / w;
    const sy = t.height / h;
    const data = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const acc = [0, 0, 0, 0];
        let n = 0;
        for (let y = Math.floor(j * sy); y < Math.floor((j + 1) * sy); y++)
          for (let x = Math.floor(i * sx); x < Math.floor((i + 1) * sx); x++, n++) for (let c = 0; c < 4; c++) acc[c]! += t.data[(y * t.width + x) * 4 + c]!;
        for (let c = 0; c < 4; c++) data[(j * w + i) * 4 + c] = Math.round(acc[c]! / Math.max(1, n));
      }
    const out: TrueTexture = { width: w, height: h, data, mean: t.mean };
    carried.set(t, out);
    return out;
  }
  const faceOf = (k: string): TrueTexture | undefined => {
    const t = surfaces.get(k);
    return t && airOf(k)?.flow ? forFlow(t) : t;
  };

  // True: each of this system's worlds' own surface, read in the background on the GM's seat. One read per world at a
  // time across every run of this effect (a re-laid grid re-runs it, and two loops once read the same world twice); a
  // read that fails or has nothing to read is counted as plain, and the loop goes on to the next world.
  let surfaces = $state(new Map<string, TrueTexture>());
  let plain = $state<string[]>([]);
  $effect(() => {
    if (look !== "true" || ctx.session.seat.authority !== "gm") return;
    const worlds = placed.map((p) => p.item).filter((i) => (i.kind === "planet" || i.kind === "moon") && own(i));
    let gone = false;
    untrack(() =>
      void (async () => {
        for (const i of worlds) {
          if (gone) return;
          const key = `${system}|${i.key}`;
          // The one store of True looks (views/body true-store.ts): the very faces the system view and the card wear,
          // read once for the page whichever view asks first.
          if (!trueSurfaces.has(key)) {
            await readTrueWorld(ctx, system, i.key, i.label).catch((e: unknown) => void trueSurfaces.set(key, `failed: ${String(e)}`));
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
  // every True star's face: it runs only while the campaign's clock runs.
  let t = $state(0);
  const clock = $derived(ctx.workspace.clock ?? null);
  let clockT = $state(0);
  // Where the clock stood when the faces were read: a giant's winds carry its face on from there.
  let readAt: number | null = null;
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  $effect(() => {
    if (!ready || still || held || pace !== "same") return;
    let raf = 0;
    const t0 = performance.now() - untrack(() => t) * 1000;
    const tick = (now: number) => {
      t = (now - t0) / 1000;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });
  $effect(() => {
    const c = clock;
    if (!ready || !c) return;
    clockT = clockAt(c, performance.now());
    if (readAt === null) readAt = clockT;
    if (!(c.rate > 0)) return;
    let raf = 0;
    const tick = (now: number) => {
      clockT = clockAt(c, now);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });
  // Each globe's turn: on the clock its own day (hours, the sign its way round) at the clock's time; at the same pace
  // one turn in SECONDS_PER_TURN of watching.
  const turnAngle = (day_h: number | undefined) => (pace === "clock" ? (day_h && Number.isFinite(day_h) ? Math.sign(day_h) * 2 * Math.PI * cycleAt(Math.abs(day_h) * 3600, clockT) : 0) : spinAt(day_h, t, "same", 24));
  const bodyDt = (day_h: number | undefined) => (pace === "clock" ? clockT - (readAt ?? clockT) : bodySeconds(day_h, t, "same", 24));
  const starRate = $derived(clock?.rate ?? 0);
  // A star's face ten pictures a second.
  const starT = $derived(starRate > 0 ? Math.floor(clockT / (starRate / 10)) * (starRate / 10) : clockT);

  $effect(() => {
    if (!ready || !gpu || !canvas) return;
    // Never past the GPU's largest picture: past it the grid is drawn a little softer instead of blank.
    const dpr = canvasScale(width, height, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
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
      const f = globeFrame(i.tilt_rad, view, turnAngle(i.day_h));
      if (look !== "wireframe") {
        // True: the body's face from the one door every True view uses (true-body.ts), so each new look shows here too.
        // A world not read is the plain grey of the system's True; 3D keeps the chart's colour.
        // A live star's face on the picture's clock (CLK1): its age at the campaign's epoch plus the clock's seconds,
        // a picture every tenth of a second while the clock runs, still while it is stopped.
        const live = look === "true" && i.kind === "star" ? stars.get(i.key) : undefined;
        const starFace = live ? liveFace(`${system}|${i.key}`, live, { t: live.age_s + starT, clock: starRate, span: starRate / 10, calm: still, px: 2 * p.r * dpr }).face : undefined;
        const face =
          look === "true"
            ? trueLook({ ...(starFace ? { face: starFace } : {}), key: `${system}|${i.key}`, star: i.kind === "star", colour: i.kind === "star" ? rgb(colour(i)) : faint, radius_m: i.radius_km * 1000, ...(faceOf(i.key) ? { surface: faceOf(i.key)! } : {}), ...(airOf(i.key)?.flatten ? { flatten: airOf(i.key)!.flatten! } : {}), ...(airOf(i.key)?.stretch ? { stretch: airOf(i.key)!.stretch! } : {}), ...(airOf(i.key)?.flow ? { flow: { flow: airOf(i.key)!.flow!, dt_s: bodyDt(i.day_h) } } : {}), ...(i.rings ? { rings: i.rings.map((r) => ({ name: "", inner_m: r.inner_km * 1000, outer_m: r.outer_km * 1000, tau: r.tau, albedo: r.albedo })) } : {}), ...(lumps.get(i.key) ? { figure: lumps.get(i.key)! } : {}), pole: f[2] })
            : { colour: rgb(colour(i)), ...(i.kind === "star" ? { shines: true } : {}) };
        // A lump seeded by its address alone, as the system's True and the Body globe seed it: the same lump everywhere.
        const lump = lumps.get(i.key);
        items.push({ id: i.key, rel: c, radius: p.r, frame: f, ...face, ...(lump ? { mesh: smallBodyMesh(lump, i.key) } : {}) });
      }
      // Wireframe: every line, see-through. 3D: the near side only, drawn over the shaded globe; a lump turns by its own
      // shape, and a sphere's lines would float off it.
      if (look !== "true" && p.r >= 6 && !(look === "3d" && lumps.has(i.key)))
        for (const g of graticule(f, c, p.r)) {
          const colour = g.kind === "line" ? ink : mark;
          if (look === "wireframe") lines.push({ points: g.points, colour });
          else for (const run of nearSide(g.points, c)) lines.push({ points: run, colour, over: true });
        }
      if (look !== "true") for (const r of i.rings ?? []) for (const e of [r.inner_km, r.outer_km]) lines.push({ points: ringEdge(f, c, (e / i.radius_km) * p.r), colour: faint });
    }
    // Every centre pushed back past the deepest reach, so nothing crosses the near plane; straight on, depth leaves sizes alone.
    for (const it of items) it.rel = [it.rel[0], it.rel[1], -deepest];
    for (const l of lines) l.points = l.points.map((q) => [q[0], q[1], q[2] - deepest]);
    gpu.draw({
      items,
      rings: lines,
      forward: [0, 0, -1],
      up: [0, 1, 0],
      fovY: 0.5,
      width: Math.round(width * dpr),
      height: Math.round(height * dpr),
      ground: token("--sse-chart-ground", "--sse-ground"),
      ...(look === "true" ? { light: { from: [-0.75, 0.45, 0.6] } } : look === "3d" ? { light: { from: [-0.6, 0.5, 0.9], ambient: 0.35, ground: true } } : {}),
      ortho: { width, height, near: 1, far: 2 * deepest + 10 },
      // True through the shared finish (VP1): high range, AgX and dither as every True view; no glare straight on.
      ...(look === "true" ? { finish: { glare: false } } : {}),
    });
  });
</script>

<canvas bind:this={canvas} class="globes" style:width="{width}px" style:height="{height}px" data-lineup-3d={look} data-gpu={ready ? "ready" : "starting"} data-turning={still ? "still" : "turning"} data-surfaces={surfaces.size} data-surfaces-plain={plain.length} data-live-stars={stars.size} aria-hidden="true"></canvas>

<style>
  .globes {
    position: absolute;
    inset: 0 auto auto 0;
    display: block;
    pointer-events: none;
  }
</style>
