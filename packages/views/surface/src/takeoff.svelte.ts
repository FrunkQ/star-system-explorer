// Taking off from the ground (LP3): a rocket stood on a pad at the site, and the film of its climb. The kernel flies it
// (`plan_ascent`) from the rocket's own build; the renderer cuts the film (takeoff-film.ts) and draws it (gpu-launch.ts).
// The Surface view keeps one of these and asks it for the camera and the picture each frame; a seat's is set from what the
// game master's screen sent, and plans the same climb on its own kernel.
import { NO_SPEED, packDesigns, speedShown, pictureFrame, pictureNow, type AscentAsk, type AscentPlan, type LaunchShow, type Part, type PartsPalette, type ViewSession } from "../../../ui-contract/src/index.ts";
import { ascentAt, BIG_FLAME_K, flameBright, cutAt, cutTakeoff, filmTime, flameAt, FLAMES, heldBuilds, lampOf, launchCloud, launchScene, launchStands, PAD_LOOKS, playOn, playRate, rocketAt, stagedRocket, takeoffClock, takeoffSpan, takeoffView, TAKEOFF_FILM, withTop, type BuildRecipe, type RocketFlame, type LampLight, type LaunchScene, type PadLook, type PlacedFlame, type StagedRocket, type SurfaceGpu, type TakeoffCamera, type TakeoffCut, type TakeoffShot } from "../../../renderer/src/index.ts";
import { climbLens, climbOf } from "../../ship-display/src/index.ts";
import { packParts } from "./held-here.ts";
import { OneAsk } from "./one-ask.ts";

type V3 = [number, number, number];
type Star = Parameters<typeof flameBright>[2];
export type TakeoffChoice = "film" | "screen" | TakeoffCamera;
/** The ship's own screen (RG2) goes with it all the way to orbit. */
const SCREEN_SHOT: readonly TakeoffShot[] = [{ id: "screen", camera: "aboard", until: { on: "end" }, seconds: 90 }];

/** A rocket the campaign's packs hold: something whose engines sit on stages. */
export interface RocketChoice {
  id: string;
  name: string;
  build: () => BuildRecipe | null;
  /** Its fairing is worked out from its top stage: its launch record has none. */
  worked_out?: boolean;
}

/** Every rocket in a stack of packs, by name: built craft first, then the catalogues' stacks. */
export function rocketsIn(packs: readonly { id: string }[], palette: PartsPalette): { rockets: RocketChoice[]; palette: PartsPalette } {
  const held = heldBuilds(packs);
  const parts = new Map<string, Part>([...palette.parts, ...held.parts].map((p) => [p.id, p]));
  const whole = { ...palette, parts: [...parts.values()] };
  const burns = (b: BuildRecipe) => b.parts.some((p) => (parts.get(p.part)?.figures["propellant_t"]?.v ?? 0) > 0) && b.parts.some((p) => parts.get(p.part)?.kind === "engine");
  const built = packDesigns(packs).flatMap(({ design: d }) => ("build" in d.made && burns(d.made.build as unknown as BuildRecipe) ? [{ id: `design:${d.id}`, name: d.name ?? d.id, build: () => d.made && ("build" in d.made ? (d.made.build as unknown as BuildRecipe) : null) }] : []));
  const names = new Set(built.map((b) => b.name));
  const ids = new Set(built.map((b) => b.id));
  const stacks = held.rockets.filter((r) => !names.has(r.name) && !ids.has(`design:${r.whole}`)).map((r) => ({ id: `rocket:${r.id}`, name: r.name, build: () => withTop(r, whole).build, worked_out: withTop(r, whole).worked_out }));
  const by = (a: RocketChoice, b: RocketChoice) => a.name.localeCompare(b.name);
  return { rockets: [...built.sort(by), ...stacks.sort(by)], palette: whole };
}

/** What the view lends it each frame. */
export interface TakeoffGround {
  gpu: SurfaceGpu;
  palette: PartsPalette;
  library: Parameters<SurfaceGpu["setBuilt"]>[3];
  albedo: Record<string, readonly number[]>;
  /** The ground's height at a point, and the ground's own colour for what is banked up. */
  height: (x: number, y: number) => number;
  soil: V3 | null;
  lamp: Parameters<SurfaceGpu["setBuilt"]>[1];
  star: Star;
  lux_unit: number;
  wind: readonly [number, number];
}

export class Takeoff {
  /** The rocket standing here, or leaving. */
  standing = $state.raw<LaunchShow | null>(null);
  plan = $state.raw<AscentPlan | null>(null);
  planning = $state(false);
  failed = $state<string | null>(null);
  flying = $state(false);
  gone = $state(false);
  u = $state(0);
  t_s = $state(-10);
  camera = $state<TakeoffChoice>("film");
  pace = $state(1);
  shot = $state<{ id: string; camera: TakeoffCamera }>({ id: "", camera: "pad" });
  rate = $state(1);
  /** The figure the picture's speed mark shows (speed-mark.ts). */
  speed = $state.raw(NO_SPEED);
  /** The moment `t_s` and the picture are at (`u` is where it is wanted). */
  shownU = $state(0);
  /** Drawn: the scene's key, for tests and for the picture to wait on. */
  drawn = $state("");
  scene: LaunchScene | null = null;
  private kept: { palette: PartsPalette; show: LaunchShow; rocket: StagedRocket | null } | null = null;
  private cloud: ((t_s: number) => ReturnType<ReturnType<typeof launchCloud>>) | null = null;
  private sceneKey = "";
  private flames: PlacedFlame[] = [];
  private played = 0;
  private readonly climb = new OneAsk();
  private lamps_now: LampLight[] = [];

  /** This screen's own view of it, where it holds one (RG1's `landing_view`): the ship's own screen, whatever the game master watches. */
  own = $state<string | null>(null);
  readonly climb_of = $derived(this.plan ? climbOf(this.plan) : null);
  /** The ship's own screen is what is seen. */
  readonly onScreen = $derived(!!this.standing && !!this.climb_of && (this.own === "screen" || (this.own === null && this.flying && this.camera === "screen")));
  readonly cuts = $derived<TakeoffCut[]>(!this.plan ? [] : this.camera === "screen" ? toOrbit(this.plan) : cutTakeoff(TAKEOFF_FILM, this.plan));
  readonly clock = $derived(takeoffClock(this.cuts));
  readonly now = $derived(this.plan ? ascentAt(this.plan.ascent.telemetry, this.t_s) : null);
  readonly events = $derived(this.plan ? this.plan.ascent.events.filter((e) => e.t_s <= this.t_s) : []);

  /** Its palette with the parts sent along with it. */
  private paletteFor(p: PartsPalette, s: LaunchShow): PartsPalette {
    return s.parts?.length ? { ...p, parts: [...p.parts, ...(s.parts as unknown as Part[])] } : p;
  }
  rocket(p: PartsPalette): StagedRocket | null {
    const s = this.standing;
    if (!s) return null;
    if (this.kept?.palette !== p || this.kept.show.build !== s.build) this.kept = { palette: p, show: s, rocket: stagedRocket(s.build as unknown as BuildRecipe, this.paletteFor(p, s)) };
    return this.kept.rocket;
  }

  /** Stand a rocket on a pad here. */
  async stand(c: RocketChoice, look: PadLook, packs: readonly unknown[]): Promise<boolean> {
    const build = c.build();
    if (!build) return false;
    const parts = (await packParts(packs))?.(build) ?? [];
    this.leave();
    this.standing = JSON.parse(JSON.stringify({ name: c.name, build, look, ...(parts.length ? { parts } : {}) })) as LaunchShow;
    return true;
  }
  /** Take the pad and all away. */
  leave() {
    this.climb.drop();
    this.standing = null;
    this.plan = null;
    this.failed = null;
    this.planning = this.flying = this.gone = false;
    this.u = 0;
    this.t_s = -10;
    this.sceneKey = "";
    this.scene = null;
    this.cloud = null;
    this.flames = [];
  }
  /** Fly it on paper: the kernel's climb from this pad. Somebody waits on the first, so it goes before the page's other reads. */
  async fly(session: { planAscent?: ViewSession["planAscent"]; urgently?: ViewSession["urgently"] }, p: PartsPalette, at: { system: string; body: string; lat_deg: number; lon_deg: number }) {
    const r = this.rocket(p);
    const s = this.standing;
    if (!r || !s || !session.planAscent) return void (this.failed = "Nothing here says how this one is pushed.");
    const ask: AscentAsk = { ...at, rocket: r.flown };
    if (!this.plan) this.planning = true;
    this.failed = null;
    await this.climb.ask(
      JSON.stringify(ask),
      (first) => (first && session.urgently ? session.urgently((q) => q.planAscent(ask)) : session.planAscent!(ask)),
      (got) => {
        this.planning = false;
        if (got.ok) this.plan = got.plan;
        else this.failed = got.message;
      },
    );
  }
  /** Another view of it, at the moment it is at: the ship's own screen runs on to orbit, so its clock is another one. */
  choose(c: TakeoffChoice) {
    const t = this.t_s;
    this.camera = c;
    const { t_s, u } = this.clock;
    const i = t_s.findIndex((x) => x >= t);
    if (this.flying) this.u = i < 0 ? 0.999 : i === 0 ? 0 : u[i - 1]! + (u[i]! - u[i - 1]!) * ((t - t_s[i - 1]!) / Math.max(1e-6, t_s[i]! - t_s[i - 1]!));
  }
  launch() {
    if (!this.plan) return;
    this.u = 0;
    this.played = 0;
    this.gone = false;
    this.flying = true;
  }
  /** What every seat is told of it. */
  show(): LaunchShow | null {
    const s = this.standing;
    return s ? { ...s, ...(this.flying ? { fly: { u: Math.round(this.u * 1000) / 1000, camera: this.camera, pace: this.pace } } : {}), ...(this.gone ? { gone: true } : {}) } : null;
  }
  /** A seat: follow what the game master's screen sent. */
  follow(s: LaunchShow | null) {
    if (!s) return void (this.standing && this.leave());
    if (!this.standing || this.standing.look !== s.look || JSON.stringify(this.standing.build) !== JSON.stringify(s.build)) {
      this.leave();
      this.standing = { name: s.name, build: s.build, look: s.look, ...(s.parts ? { parts: s.parts } : {}) };
    }
    this.gone = !!s.gone;
    if (!s.fly) return void (this.flying = false);
    (this.camera = s.fly.camera as TakeoffChoice), (this.pace = s.fly.pace);
    // A second or more apart: jump to where the game master is.
    if (!this.flying || Math.abs(this.u - s.fly.u) * this.clock.length_s > (this.pace > 0 ? 1.5 : 0.05)) this.u = s.fly.u;
    if (!this.flying) this.played = 0;
    this.flying = true;
  }

  /** The camera at this moment, playing the film on by the time watched. Null: not leaving, or nothing drawn to leave with. */
  pose(now: number, aspect: number, height: (x: number, y: number) => number, tops_m = 0): { eye: V3; forward: V3; up: V3; fov_deg: number } | null {
    const [p, s] = [this.plan, this.scene];
    if (!this.flying || !p || !s) return null;
    if (this.played) this.u = playOn(this.clock, this.u, Math.min(2, (now - this.played) / 1000), this.clock.length_s, this.pace);
    this.played = now;
    const t = filmTime(this.clock, this.u);
    this.t_s = t;
    this.shownU = this.u;
    const cut = cutAt(this.cuts as unknown as Parameters<typeof cutAt>[0], t) as unknown as { cut: TakeoffCut; share: number } | null;
    const camera = this.camera === "film" || this.camera === "screen" ? (cut?.cut.shot.camera ?? "pad") : this.camera;
    const id = this.onScreen ? "screen" : this.camera === "film" ? (cut?.cut.shot.id ?? "") : camera;
    if (id !== this.shot.id || camera !== this.shot.camera) this.shot = { id, camera };
    const rate = playRate(this.clock, this.u, this.clock.length_s, this.pace);
    if (Math.abs(rate - this.rate) > 0.05 * this.rate || (rate === 0) !== (this.rate === 0)) this.rate = rate;
    this.speed = speedShown(this.speed, rate, now / 1000, id);
    if (this.u >= 1) (this.flying = false), (this.gone = p.verdict !== "stays-on-the-pad");
    // The ship's own screen looks out past its nose; the ground is the picture's, as every other view's.
    if (this.onScreen && this.climb_of) {
      const { fwd, ...look } = climbLens(this.climb_of, t, s.foot_z + p.rocket.length_m * 1.02);
      return { ...look, forward: fwd };
    }
    const v = takeoffView(camera, { plan: p, rocket: s.rocket, foot_z: s.foot_z, ground_z: s.ground_z, clear_m: s.pad.clear_m - s.pad.stand_m, pad_m: s.pad.radius_m, ground: height, tops_m }, t, cut?.share ?? 0);
    // Framed for a wide picture: a tall one sees as much across.
    const fov = aspect >= 1.2 ? v.fov_deg : (2 * Math.atan(Math.tan((v.fov_deg * Math.PI) / 360) * Math.min(2, 1.2 / aspect)) * 180) / Math.PI;
    return { ...v, fov_deg: fov };
  }

  /** Set the scene for this frame and light it. */
  draw(g: TakeoffGround) {
    const s = this.standing;
    if (!s) {
      if (this.drawn) g.gpu.setLaunch(null), (this.drawn = "");
      this.lamps_now = [];
      return;
    }
    const rocket = this.rocket(g.palette);
    if (!rocket) return;
    const look = (PAD_LOOKS as readonly string[]).includes(s.look) ? (s.look as PadLook) : "apollo";
    // Laid once on the ground as it is first drawn there, and again only where that ground has come out higher.
    const over = () => {
      const R = Math.max(9, 2.6 * rocket.foot_m, 0.55 * rocket.flown.length_m);
      let [hi, lo] = [-Infinity, Infinity];
      for (const k of [0, 0.35, 0.7, 1])
        for (let i = 0; i < 12; i++) {
          const z = g.height(R * k * Math.cos((i * Math.PI) / 6), R * k * Math.sin((i * Math.PI) / 6));
          if (Number.isFinite(z)) (hi = Math.max(hi, z)), (lo = Math.min(lo, z));
        }
      return { hi, lo };
    };
    const ground = this.flying && this.scene ? null : over();
    if (ground && !Number.isFinite(ground.hi)) return;
    const key = `${look}|${s.name}|${ground ? Math.round(ground.hi * 2) : ""}`;
    const lit = `${g.lamp.lit}|${g.lamp.rgb.map((v) => Math.round(200 * Math.log(Math.max(1e-9, v))))}|${g.library ? 1 : 0}`;
    if (!this.scene || (ground && key !== this.sceneKey)) {
      this.scene = launchScene(rocket, s.build as unknown as BuildRecipe, look, this.paletteFor(g.palette, s), g.albedo, ground ?? over(), g.library ?? undefined);
      this.sceneKey = key;
      this.drawn = "";
      this.cloud = null;
    }
    const scene = this.scene;
    if (!scene) return;
    const p = this.plan;
    const t = this.flying || this.gone ? this.t_s : -1e4;
    const stands = p ? launchStands(scene, p, t) : launchStands(scene, STILL, -1e4);
    if (this.drawn !== lit) {
      g.gpu.setLaunch(scene.things.map((thing, i) => ({ thing, stand: stands[i]! })), g.lamp, g.soil, g.library);
      this.drawn = lit;
    }
    this.flames = [];
    this.lamps_now = [];
    if (p) {
      this.cloud ??= launchCloud(scene, p, g.wind, `${s.name}/${look}`);
      const now = ascentAt(p.ascent.telemetry, t);
      const flame = t > -1e3 ? flameAt(p, scene.rocket.jets, now) : null;
      if (flame) this.burn(flame, scene, p, t, g);
    }
    g.gpu.launchFrame({ stands, flames: this.flames, puffs: this.cloud && t > -1e3 ? this.cloud(t) : [], ground_z: scene.ground_z, t_s: t });
  }

  private burn(flame: RocketFlame, scene: LaunchScene, p: AscentPlan, t: number, g: TakeoffGround) {
    const r = rocketAt(p, scene.foot_z, t);
    const body = scene.rocket.bodies.find((b) => b.kind === "stage" && b.stage === r.s.stage);
    const x0 = Math.min(...scene.rocket.jets.filter((j) => j.stage === r.s.stage).map((j) => j.at[0]), body?.to_m ?? 0);
    const at = add(r.at, r.nose, x0);
    const along: V3 = [-r.nose[0], -r.nose[1], -r.nose[2]];
    // As the rocket's own parts are turned (launch-scene.ts).
    const i = scene.things.findIndex((q) => q.id === `rocket/${body?.key}`);
    const axes = launchStands(scene, p, t)[i]?.axes ?? [r.nose, [1, 0, 0], [0, 1, 0]];
    const bright = flameBright(flame.exhaust, flame.thrust, g.star);
    // Down the trench it is turned aside: what goes on past the deck is led out of the trench's ends.
    const over = at[2] - scene.ground_z;
    const straight = r.nose[2] > 0.9;
    const cut = straight ? Math.max(1, over / Math.max(0.1, r.nose[2])) : undefined;
    this.flames.push({ flame, at, along, east: axes[1], north: axes[2], bright, ...(cut !== undefined ? { cut_m: cut } : {}) });
    const width = Math.max(...flame.jets.map((j) => Math.hypot(j[0], j[1]) + j[2]));
    const left = straight ? Math.max(0, 1 - over / flame.length_m) : 0;
    if (left > 0.05)
      for (const w of scene.pad.flame) {
        const h = Math.max(1.5, 0.45 * Math.min(scene.pad.stand_m, 1.6 * width));
        this.flames.push({
          flame: { ...flame, jets: [[0, 0, h]], open: 0.12, wide_m: 2.2 * h, length_m: left * 5 * width + h, thick: flame.thick * 0.8 },
          at: [w[0] * width, w[1] * width, scene.ground_z + 0.6 + h * 0.9],
          along: [w[0], w[1], 0],
          east: [w[1], -w[0], 0],
          north: [0, 0, 1],
          bright: 0.7 * bright,
        });
      }
    // The flame is a lamp to everything round it: its lit skin as seen, all round.
    const shown = Math.min(flame.length_m, cut ?? Infinity);
    const seen = 1 - Math.exp(-flame.thick);
    const lm = Math.PI * bright * 0.3 * seen * g.lux_unit * 2 * Math.PI * width * shown;
    const mid = add(at, along, 0.35 * shown);
    const colour_k = flame.exhaust === "sooty" ? BIG_FLAME_K : FLAMES.hydrogen.lamp_k;
    if (lm > 0) this.lamps_now.push(lampOf("rocket/flame", { flux_lm: lm, beam_deg: 180, colour_k }, [mid[0], mid[1], Math.max(mid[2], scene.ground_z + 2)], undefined, true, Math.max(2, 0.3 * shown)));
    for (const [k, f] of this.flames.slice(1).entries()) {
      const m = add(f.at, f.along, 0.4 * f.flame.length_m);
      this.lamps_now.push(lampOf(`rocket/trench-${k}`, { flux_lm: Math.PI * bright * 0.15 * seen * g.lux_unit * 2 * Math.PI * f.flame.jets[0]![2] * f.flame.length_m, beam_deg: 180, colour_k }, m, undefined, true, 0.3 * f.flame.length_m));
    }
  }
  /** A lamp of the pad's own, in the site's frame. */
  lampAt(at: readonly number[]): V3 {
    return [at[1]!, at[2]!, (this.scene?.ground_z ?? 0) + at[0]!];
  }
  lampWay(aim: readonly number[]): V3 {
    return [aim[1]!, aim[2]!, aim[0]!];
  }
  /** The flame's own light on what is round it. */
  lamps(): LampLight[] {
    return this.lamps_now;
  }
  /** How far off and how high the film takes the eye, metres: how much of the world's ground it can see. */
  readonly reach = $derived.by<{ far_m: number; up_m: number } | null>(() => {
    const end = this.cuts[this.cuts.length - 1];
    if (!this.plan || !end) return null;
    const s = ascentAt(this.plan.ascent.telemetry, end.to_s);
    return { far_m: s.downrange_km * 1000, up_m: s.altitude_m };
  });
  /** Where to stand to see it whole: metres from the pad's middle, and how high to look. */
  view(): { back: number; up: number } | null {
    const s = this.scene;
    return s ? { back: Math.max(2.3 * s.pad.clear_m, 1.6 * s.pad.radius_m), up: 0.42 * s.pad.clear_m } : null;
  }
}
/** The whole climb as one shot, to a few seconds after it is in orbit (or its end, for one that never is). */
function toOrbit(p: AscentPlan): TakeoffCut[] {
  const [from, film_end] = takeoffSpan(p);
  const orbit = p.ascent.events.find((e) => e.kind === "orbit")?.t_s;
  const last = p.ascent.telemetry[p.ascent.telemetry.length - 1]?.t_s ?? film_end;
  return [{ shot: SCREEN_SHOT[0]!, from_s: from, to_s: orbit !== undefined ? orbit + 6 : Math.max(film_end, last) }];
}
/** How many seconds of the climb go by in each second watched, once the film has left it. */
const RUNS_ON_AT = 8;
/** Runs a screen on by itself for so many seconds of the climb, on the one picture time (a held picture is stepped). Gives its stop. */
export function runOn(left_s: number, at: (gone_s: number) => void): () => void {
  const from = pictureNow();
  let stop = () => {};
  const step = () => {
    const gone = Math.min(Math.max(0, left_s), ((pictureNow() - from) / 1000) * RUNS_ON_AT);
    at(gone);
    if (gone < left_s) stop = pictureFrame(step);
  };
  step();
  return () => stop();
}
const add = (a: Readonly<V3>, b: Readonly<V3>, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
/** A rocket nobody has flown yet stands where it is. */
const STILL = { heading_deg: 90, radius_m: 1e7, verdict: "stays-on-the-pad", ascent: { events: [], dropped: [], telemetry: [{ t_s: 0, altitude_m: 0, speed_m_s: 0, vertical_m_s: 0, downrange_km: 0, orbit_speed_m_s: 0, accel_g: 0, pitch_deg: 90, mass_kg: 0, q_pa: 0, mach: 0, air_pa: 0, stage: 0, engines: 0, thrust: 0, jet_m: 0, jet_deg: 0, phase: "held" }] } } as unknown as AscentPlan;
