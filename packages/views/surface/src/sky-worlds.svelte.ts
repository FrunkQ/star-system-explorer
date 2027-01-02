// The other worlds of the system over a landing site: which stand where and how bright (renderer ground-worlds.ts), the
// kernel's answer for one that stands before the star (`read_eclipse`), and the pictures of those wide enough to be more
// than a point, each the same body the system view draws. The Surface view keeps one of these and asks it each frame; a
// seat's is set from what the game master's screen sent (`told`), and asks the kernel for nothing. No frame waits for it:
// a world not read yet is a ball of its plain colour, and light is left alone until the eclipse's answer is in.
import { untrack } from "svelte";
import { ballLight, linearCss, drawWorldStill, eclipseAsk, eclipseLight, linear255, MOST_WORLDS, poleOf, readUmbras, shadeFor, starTint, STILL_LIGHT, stillSize, turned, turnedBack, umbraKey, WORLD_PICTURE_PX, worldsOverSite, type DrawnWorld, type EclipseLight, type EclipseRead, type SiteSky, type SiteTurn, type SiteWorld, type TrueTexture, type UmbraReader, type WorldStill } from "../../../renderer/src/index.ts";
import { readShape, roundTo, type GroundSky, type SceneSubject, type SmallShape, type SystemScene, type ViewContext } from "../../../ui-contract/src/index.ts";
import { onTrue, readRoughWorld, readTrueWorld, trueAirs, trueRough, trueRoughAirs, trueSurfaces } from "../../body/src/true-store.ts";
import { fromSystemScene, placedBodies, type Body3D } from "../../system-3d/src/bodies.ts";

type V3 = [number, number, number];

/** What the view lends it: the site and its star as the picture has them. */
export interface SkySite {
  world: string;
  star: string;
  /** From the system's frame to the site's (x east, y north, z up). */
  turn: SiteTurn;
  /** The way the picture lights the site. */
  sun: V3;
  radius_m: number;
  star_k: number;
  /** The star's colour as the picture lights the ground with it. */
  star_rgb: V3;
  air: { scale_height_m: number; zenith_depth: readonly number[] } | null;
}

/** A world over the site with what it sends back of the light on it. */
export interface SkyWorld extends SiteWorld {
  /** The share of the light on it that it sends back, per colour. */
  albedo: V3;
  /** Its light here per colour, over the home star's own (a companion star's is its own light). */
  light: V3;
  star: boolean;
  name: string;
}

/** A world with no reflectance on record. */
const PLAIN_ALBEDO = 0.3;
/** Worlds narrower than this, radians across half, are not told to players: what the party has not found stays so. */
const TOLD_HALF = 1e-3;
/** A picture is drawn again once its world has turned, or its light has, by this much, radians. */
const TURN_STEP = 0.02;
const SQUARE: SiteTurn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
const spinFrame = ([x, z]: [V3, V3]): [V3, V3, V3] => [x, cross(z, x), z];

export class SkyWorlds {
  #ctx: () => ViewContext | undefined;
  #scene: () => SystemScene | undefined;
  #site: () => SkySite | null;
  #told: () => GroundSky | null;
  /** The home star's colour as the picture lights the ground with it, for worlds told. */
  #starRgb: () => V3;

  constructor(o: { ctx: () => ViewContext | undefined; scene: () => SystemScene | undefined; site: () => SkySite | null; told: () => GroundSky | null; star_rgb?: () => V3 }) {
    this.#ctx = o.ctx;
    this.#scene = o.scene;
    this.#site = o.site;
    this.#told = o.told;
    this.#starRgb = o.star_rgb ?? (() => [1, 1, 1]);
  }

  #bodies = $derived.by<Body3D[]>(() => {
    const scene = this.#scene();
    const ctx = this.#ctx();
    return scene && ctx ? fromSystemScene(scene, ctx.mark) : [];
  });
  #placed = $derived(placedBodies(this.#bodies));
  /** Told again when a world's look lands in the store (true-store.ts), which is no state of its own. */
  #looks = $state(0);

  /** Every body over the site, in the site's frame. */
  sky = $derived.by<SiteSky | null>(() => {
    const s = this.#site();
    return s ? worldsOverSite({ placed: this.#placed, world: s.world, star: s.star, turn: s.turn, sun: s.sun }) : null;
  });

  worlds = $derived.by<SkyWorld[]>(() => {
    const told = this.#told();
    if (told) {
      const rgb = this.#starRgb();
      return told.worlds.map((w, i) => {
        const { lit, ball } = ballLight(Math.acos(Math.max(-1, Math.min(1, -dot(w.to_star, w.dir)))), w.half, w.sunlit);
        return { id: `told${i}`, at_m: w.dir, dir: w.dir, radius_m: 1, half: w.half, to_star: w.to_star, sunlit: w.sunlit, lit, ball, near_star: false, albedo: w.albedo, light: w.albedo.map((a, c) => a * ball * rgb[c]!) as V3, star: false, name: "" };
      });
    }
    const scene = this.#scene();
    const site = this.#site();
    const sky = this.sky;
    if (!sky || !site || !scene) return [];
    void this.#looks;
    const host = this.#bodies.find((b) => b.id === site.star);
    const far = Math.hypot(...sky.star_m);
    return sky.worlds.flatMap((w): SkyWorld[] => {
      const b = this.#bodies.find((x) => x.id === w.id)!;
      if (b.star) {
        // Another star of the system shines by its own light.
        if (!b.luminosity_w || !host?.luminosity_w) return [];
        const share = (b.luminosity_w / host.luminosity_w) * (far / Math.hypot(...w.at_m)) ** 2;
        return [{ ...w, lit: 1, albedo: [0, 0, 0] as V3, light: starTint(b.t_k ?? site.star_k).map((c) => c * share) as V3, star: true, name: b.name }];
      }
      const mean = this.#face(scene.system, w.id)?.mean;
      const grey = b.bond_albedo ?? PLAIN_ALBEDO;
      // Its picture gives its colour, and its record how much it sends back; with none there, the picture gives both.
      const seen: V3 | null = mean ? [linear255(mean[0]), linear255(mean[1]), linear255(mean[2])] : null;
      const lum = seen ? 0.2126 * seen[0] + 0.7152 * seen[1] + 0.0722 * seen[2] : 0;
      const k = seen && lum > 0 && b.bond_albedo ? b.bond_albedo / lum : 1;
      const albedo: V3 = seen && lum > 0 ? [seen[0] * k, seen[1] * k, seen[2] * k] : [grey, grey, grey];
      return [{ ...w, albedo, light: albedo.map((a, c) => a * w.ball * site.star_rgb[c]!) as V3, star: false, name: b.name }];
    });
  });

  #face(system: string, id: string): TrueTexture | undefined {
    const key = `${system}|${id}`;
    const t = trueSurfaces.get(key);
    return t && typeof t !== "string" ? t : trueRough.get(key);
  }

  // The eclipse: asked as the worlds move, the latest place only, and the last answer kept until the next is in.
  #read = $state.raw<EclipseLight | null>(null);
  #why = $state.raw<string[]>([]);
  #asking = false;
  #asked = "";
  eclipse = $derived.by<EclipseLight | null>(() => {
    const told = this.#told();
    return told ? told.eclipse : this.#read;
  });
  /** What stands in for what is not known of it, in words. */
  why = $derived(this.#read ? this.#why : []);
  /** The umbras of the site's world and the worlds over it on each other (the light a world's air bends into its shadow). */
  #umbras = $state.raw<ReadonlyMap<string, V3>>(new Map());

  #ask = $derived.by(() => {
    const s = this.#site();
    const sky = this.sky;
    // Well below the horizon its light reaches neither the ground nor the air over it.
    if (!s || !sky || s.sun[2] < -0.3) return null;
    return eclipseAsk("site", sky, { world_radius_m: s.radius_m, air: s.air ? { scale_height_m: s.air.scale_height_m, tau: s.air.zenith_depth } : null, umbra: (id) => this.#umbras.get(umbraKey(id, s.world)) });
  });

  /** Worlds the eye sees as more than a point, widest first. `px`: pixels to a radian. */
  #wide(px: number): SkyWorld[] {
    return this.worlds
      .filter((w) => !w.star && 2 * w.half * px >= WORLD_PICTURE_PX && w.dir[2] > -w.half)
      .sort((a, b) => b.half - a.half)
      .slice(0, MOST_WORLDS);
  }

  #px = $state(0);
  #stills = $state.raw<ReadonlyMap<string, WorldStill>>(new Map());
  #drawing = false;
  #shapes = $state.raw<ReadonlyMap<string, SmallShape>>(new Map());
  #reading = new Set<string>();

  #gone = false;

  /** Call while the view is being set up: what it reads and draws runs on from there. */
  start(on: () => boolean): void {
    $effect(() => () => void (this.#gone = true));
    $effect(() => {
      const ask = this.#ask;
      const ctx = this.#ctx();
      if (!ask || !ctx || !on()) return void untrack(() => ((this.#asked = ""), (this.#read = null)));
      untrack(() => void this.#answer(ctx));
    });
    $effect(() => {
      const ctx = this.#ctx();
      const s = this.#site();
      const scene = this.#scene();
      if (!ctx || !s || !scene || !on()) return;
      const near = this.worlds.filter((w) => !w.star && w.half >= TOLD_HALF);
      const me = this.#placed.get(s.world);
      const star = this.#bodies.find((b) => b.id === s.star);
      if (!near.length || !me || !star?.radius_m) return;
      // Three figures: a moon's distance drifting along its orbit does not ask again.
      const pairs = near.flatMap((w) => {
        const d = roundTo(Math.hypot(...w.at_m), 3);
        return [{ caster: w.id, receiver: s.world, distance_m: d }, { caster: s.world, receiver: w.id, distance_m: d }];
      });
      const key = `${scene.system}|${JSON.stringify(pairs)}`;
      if (this.#reading.has(key)) return;
      this.#reading.add(key);
      const host = this.#placed.get(s.star);
      const from = (id: string) => {
        const p = this.#placed.get(id);
        return p && host ? Math.hypot(p.at_m[0] - host.at_m[0], p.at_m[1] - host.at_m[1], p.at_m[2] - host.at_m[2]) : null;
      };
      void readUmbras(ctx.session as unknown as UmbraReader, scene.system, pairs, { teff_k: s.star_k, radius_m: star.radius_m, distance_m: from }).then((m) => {
        if (m.size) this.#umbras = new Map([...this.#umbras, ...m]);
      });
    });
    // Each wide world's look, read once into the page's one store, coarse first.
    const wide = $derived(this.#wide(this.#px).map((w) => w.id).sort().join("\n"));
    $effect(() => {
      const ids = wide.split("\n").filter(Boolean);
      const ctx = this.#ctx();
      if (this.#told() || !ids.length || !ctx || !on()) return;
      return untrack(() => {
        const scene = this.#scene();
        if (!scene) return;
        const off = ids.map((id) => onTrue(`${scene.system}|${id}`, () => void this.#looks++));
        let over = false;
        void (async () => {
          for (const step of [readRoughWorld, (c: ViewContext, sys: string, id: string) => readTrueWorld(c, sys, id, scene.subjects.find((x) => x.address === id)?.label ?? id)])
            for (const id of ids) {
              if (over) return;
              const sub = scene.subjects.find((x) => x.address === id);
              if (sub && !this.#shapes.has(id)) {
                const f = await readShape(ctx.session, scene.system, sub as SceneSubject).catch(() => null);
                if (f) this.#shapes = new Map([...this.#shapes, [id, f]]);
              }
              await step(ctx, scene.system, id).catch(() => {});
            }
        })();
        return () => ((over = true), off.forEach((f) => f()));
      });
    });
    $effect(() => {
      if (!on()) return;
      const next = this.#nextStill;
      if (next) untrack(() => void this.#drawOne());
    });
  }

  async #answer(ctx: ViewContext): Promise<void> {
    if (this.#asking) return;
    this.#asking = true;
    try {
      for (let ask = this.#ask; ask; ask = this.#ask) {
        // The view may be closed while the kernel answers.
        const key = JSON.stringify(ask);
        if (key === this.#asked) return;
        this.#asked = key;
        const r = await ctx.session.readEclipse([ask as never]);
        if (this.#gone) return;
        if (!this.#ask) break;
        const got = r.ok ? (r.items[0] as unknown as EclipseRead | undefined) : undefined;
        // Nothing of the star is hidden from here, or from the air in sight.
        const whole = got && got.covered === 0 && (got.sky?.share ?? []).every((v) => v.every((x) => x > 0.999));
        this.#read = got && !whole ? eclipseLight(got) : null;
        this.#why = got?.why ?? [];
      }
      this.#read = null;
    } finally {
      this.#asking = false;
    }
  }

  /** What a wide world's picture is of, as text: a new one is drawn when it changes. */
  #keyOf(w: SkyWorld, px: number): { key: string; frame?: [V3, V3, V3]; shade: ReturnType<typeof shadeFor>; dir: V3; to_star: V3 } {
    const s = this.#site();
    const turn = s?.turn ?? SQUARE;
    const b = this.#bodies.find((x) => x.id === w.id);
    const dir = turnedBack(turn, w.dir);
    const to_star = turnedBack(turn, w.to_star);
    const frame = b?.axes ? spinFrame(b.axes) : undefined;
    const me = this.#placed.get(w.id);
    const star = s && this.#placed.get(s.star);
    const shade = me && star ? shadeFor(me, [...this.#placed.values()].filter((p) => p.id !== w.id && p.id !== star.id).map((p) => {
      const u = this.#umbras.get(umbraKey(p.id, w.id));
      return u ? { ...p, umbra: u } : p;
    }), star, to_star) : null;
    const step = (v: readonly number[]) => v.map((x) => Math.round(x / TURN_STEP)).join(",");
    // The light and its own turn as the eye sees them: about the line of sight, which the sky's turn carries.
    const see = (v: readonly number[]) => step([dot(v, dir), dot(v, unit(cross(dir, [0, 0, 1])))]);
    const sys = this.#scene()?.system ?? "";
    const face = this.#face(sys, w.id);
    const air = trueAirs.get(`${sys}|${w.id}`) ?? trueRoughAirs.get(`${sys}|${w.id}`);
    const key = [w.id, stillSize(2 * w.half * px, 1), see(to_star), frame ? see(frame[0]) + ";" + see(frame[2]) : "", shade ? JSON.stringify(shade, (_, x) => (typeof x === "number" ? roundTo(x, 2) : x)) : "", numbered(face), numbered(air), this.#shapes.has(w.id) ? "f" : "", w.albedo.map((x) => Math.round(x * 100)).join()].join("|");
    return { key, ...(frame ? { frame } : {}), shade, dir, to_star };
  }

  #nextStill = $derived.by(() => {
    const px = this.#px;
    if (!(px > 0)) return null;
    for (const w of this.#wide(px)) {
      const k = this.#keyOf(w, px);
      if (this.#stills.get(w.id)?.key !== k.key) return { w, px, ...k };
    }
    return null;
  });

  /** One picture at a time, the widest first; the next is asked for when it has landed. */
  async #drawOne(): Promise<void> {
    if (this.#drawing) return;
    this.#drawing = true;
    try {
      for (let n = this.#nextStill; n; n = this.#nextStill) {
        const { w } = n;
        const sys = this.#scene()?.system ?? "";
        const b = this.#bodies.find((x) => x.id === w.id);
        const tex = this.#face(sys, w.id);
        const a = trueAirs.get(`${sys}|${w.id}`) ?? trueRoughAirs.get(`${sys}|${w.id}`);
        const f = this.#shapes.get(w.id);
        const host = b?.parent ? this.#placed.get(b.parent) : undefined;
        const me = this.#placed.get(w.id);
        const still = await drawWorldStill({
          key: n.key,
          dir: n.dir,
          half: w.half,
          to_star: n.to_star,
          disc_px: 2 * w.half * n.px,
          ...(n.frame ? { frame: n.frame } : {}),
          shade: n.shade,
          body: {
            key: `sky:${w.id}`,
            star: false,
            colour: linearCss(w.albedo),
            pole: b?.axes ? b.axes[1] : poleOf(b?.tilt_rad),
            ...(b?.radius_m ? { radius_m: b.radius_m } : {}),
            ...(a?.ground && a.clouds ? { surface: a.ground, clouds: a.clouds, cloudsNext: null } : tex ? { surface: tex } : {}),
            ...(a?.air ? { air: a.air } : {}),
            ...(a?.flatten ? { flatten: a.flatten } : {}),
            ...(a?.stretch && host && me ? { stretch: a.stretch, toward: [host.at_m[0] - me.at_m[0], host.at_m[1] - me.at_m[1], host.at_m[2] - me.at_m[2]] as V3 } : {}),
            ...(b?.rings ? { rings: b.rings } : {}),
            ...(f ? { figure: f } : {}),
          },
        }).catch((e: unknown) => (console.warn("a world in the sky was not drawn:", e), null));
        if (this.#gone) return;
        // None can be drawn here (no GPU for True), or this one cannot: not asked again until it changes.
        this.#stills = new Map([...this.#stills, [w.id, still ?? { key: n.key, width: 0, data: new Uint8ClampedArray(0), tan: 0, right: [1, 0, 0], up: [0, 1, 0] }]]);
      }
    } finally {
      this.#drawing = false;
    }
  }

  /** The wide worlds as the picture wears them this frame, `px` pixels to a radian. */
  drawn(px: number, sunRgb: V3): (DrawnWorld & { half: number })[] {
    const near = Math.round(px / 50) * 50;
    if (near !== untrack(() => this.#px)) queueMicrotask(() => (this.#px = near));
    const turn = this.#site()?.turn ?? SQUARE;
    return this.#wide(near).flatMap((w) => {
      const still = this.#stills.get(w.id);
      if (!still?.width) return [];
      const r0 = turned(turn, still.right);
      const k = dot(r0, w.dir);
      const right = unit([r0[0] - k * w.dir[0], r0[1] - k * w.dir[1], r0[2] - k * w.dir[2]]);
      const on = STILL_LIGHT * w.sunlit;
      return [{ id: w.id, still, dir: w.dir, right, up: cross(right, w.dir), light: [on * sunRgb[0], on * sunRgb[1], on * sunRgb[2]] as V3, half: w.half }];
    });
  }

  /** Those drawn as points of light: every body over the horizon that is not worn as a picture. */
  points = $derived.by<SkyWorld[]>(() => {
    const worn = new Set(this.#wide(this.#px).filter((w) => this.#stills.get(w.id)?.width).map((w) => w.id));
    return this.worlds.filter((w) => w.dir[2] > -w.half && !worn.has(w.id) && (w.light[0] > 0 || w.light[1] > 0));
  });

  /** The pictures worn now: a new map when one lands. */
  get stills(): ReadonlyMap<string, WorldStill> {
    return this.#stills;
  }

  /** Each that shines on the site as a light of its own, for water to mirror. */
  lights = $derived(this.worlds.filter((w) => w.dir[2] > 0 && (w.light[0] > 0 || w.light[1] > 0)).map(({ dir, light, half }) => ({ dir, light, half })));

  /** What they shed on level ground with no air, per colour, over the home star's light; `through` is the air's share at a height's sine. */
  onGround(through: (z: number, c: number) => number): V3 {
    const out: V3 = [0, 0, 0];
    for (const w of this.worlds) if (w.dir[2] > 0) for (let c = 0; c < 3; c++) out[c] = out[c]! + w.light[c]! * w.dir[2] * through(w.dir[2], c);
    return out;
  }

  /** `face`: how bright it is where its star stands overhead. What the camera's meter reads of the wide ones in view (`fovY` of `aspect`): each its own light over its own share of the frame. */
  looks(fwd: readonly number[], fovY: number, aspect: number, through: (z: number) => number): { L: number; share: number; half: number; face: number }[] {
    const frame = 4 * Math.tan(fovY / 2) ** 2 * aspect;
    const edge = Math.atan(Math.tan(fovY / 2) * Math.hypot(1, aspect));
    return this.worlds.flatMap((w) => {
      const sr = Math.PI * Math.sin(w.half) ** 2;
      if (w.star || w.half < TOLD_HALF || !(w.light[1] > 0) || w.dir[2] < 0 || Math.acos(Math.max(-1, Math.min(1, dot(fwd, w.dir)))) > edge + w.half) return [];
      // Its lit part alone, which is what shows.
      const lit = Math.max(0.02, w.lit);
      return [{ L: (w.light[1] / (sr * lit)) * through(w.dir[2]), share: Math.min(1, (sr * lit) / frame), half: w.half, face: ((w.albedo[1] * w.sunlit) / Math.PI) * through(w.dir[2]) }];
    });
  }

  /** For the players' screens: the light, and the worlds nobody standing there could miss, unnamed. */
  forPlayers(): GroundSky | null {
    const worlds = this.worlds.filter((w) => !w.star && w.half >= TOLD_HALF && w.dir[2] > -0.1).sort((a, b) => b.half - a.half).slice(0, MOST_WORLDS);
    const e = this.#read;
    if (!worlds.length && !e) return null;
    const n = (v: number) => roundTo(v, 5);
    const v3 = (v: readonly number[]) => v.map(n) as V3;
    return {
      worlds: worlds.map((w) => ({ dir: v3(w.dir), half: n(w.half), to_star: v3(w.to_star), sunlit: n(w.sunlit), albedo: v3(w.albedo) })),
      eclipse: e ? { light: v3(e.light), ground: v3(e.ground), total: e.total, up: e.up.map(n), mean: e.mean.map(v3), east: e.east.map(v3), north: e.north.map(v3), corona: e.corona.map(([r, b]) => [n(r), n(b)] as [number, number]) } : null,
    };
  }
}

/** A number for each picture, so a key can name it. */
const numbers = new WeakMap<object, number>();
let count = 0;
function numbered(o: object | undefined): string {
  if (!o) return "";
  let n = numbers.get(o);
  if (n === undefined) numbers.set(o, (n = ++count));
  return String(n);
}
