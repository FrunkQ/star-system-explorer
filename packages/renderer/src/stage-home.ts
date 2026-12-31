// A stage that flies back to the pad it left (Flight 16's booster and any like it): what the kernel is asked for its way
// home, from where the climb let it go, and where it is, which way it points and how it burns at any second of it. The
// kernel flies it (`plan_hop`, a start in the air and arms at the end); this file only lays its answer beside the climb's,
// in the pad's frame and on the climb's clock. Pure.
import { constant, type AscentPlan, type AscentSample, type HopAsk, type HopPlan, type HopSample, type StageHome } from "../../ui-contract/src/index.ts";
import type { LaunchPad } from "./launch-pad.ts";
import { ascentAt, bodiesAt, padWatch, placeOver, rocketAt, type BodyPose, type TakeoffCamera, type TakeoffPlace } from "./takeoff-film.ts";
import type { RocketJet, StagedRocket } from "./rocket-stages.ts";
import type { ComesHome } from "./ship-build.ts";
import type { FilmView } from "./landing-film.ts";

type V3 = [number, number, number];
const RAD = Math.PI / 180;

/** How high over the mount what the arms hold hangs, in its own widths: room under it to let it down. */
const HANGS_OVER = 2;
/** Where a pad's arms wait for a stage of this rocket, or for any craft they take by a fitting `held_m` up it, over its nozzles as it stands: as high as it hangs clear of the mount. */
export const armsWait = (r: StagedRocket, held_m = r.home[0]?.how.held_m): number | undefined => (held_m !== undefined ? held_m + HANGS_OVER * r.flown.width_m : undefined);
/** It may hang this far along the arms from their middle, metres. */
const WITHIN_M = 5;

/** The place so far along a heading from another, degrees. */
function along(lat_deg: number, lon_deg: number, heading_deg: number, far: number): { lat_deg: number; lon_deg: number } {
  const [f, h] = [lat_deg * RAD, heading_deg * RAD];
  const lat = Math.asin(Math.sin(f) * Math.cos(far) + Math.cos(f) * Math.sin(far) * Math.cos(h));
  const lon = lon_deg * RAD + Math.atan2(Math.sin(h) * Math.sin(far) * Math.cos(f), Math.cos(far) - Math.sin(f) * Math.sin(lat));
  return { lat_deg: lat / RAD, lon_deg: ((((lon / RAD + 180) % 360) + 360) % 360) - 180 };
}

/** What to ask the kernel for a stage's way home, or null where none of this rocket's comes home, or no arms wait for it. */
export function homeAsk(p: AscentPlan, r: StagedRocket, pad: LaunchPad, at: { system: string; body: string; lat_deg: number; lon_deg: number }): { stage: number; ask: HopAsk } | null {
  const h = r.home[0];
  const gone = h && p.ascent.dropped.find((d) => d.stage === h.stage)?.let_go;
  const rail = pad.moves.catch?.rail_m;
  if (!h || !gone || !rail) return null;
  const s = p.rocket.stages[h.stage]!;
  // All its engines are of one kind: how many burn is what changes.
  const { count: _all, ease: _on_the_way_up, ...one } = s.engines[0]!;
  const land = h.how.land.map((l) => ({ ...one, count: l.count, ...(l.to_m_s !== undefined ? { to_m_s: l.to_m_s } : {}) }));
  const last = land.at(-1)!;
  return {
    stage: h.stage,
    ask: {
      ...at,
      ...along(at.lat_deg, at.lon_deg, p.heading_deg, (gone.downrange_km * 1000) / p.radius_m),
      to: { lat_deg: at.lat_deg, lon_deg: at.lon_deg },
      craft: {
        name: s.name,
        mass_kg: s.dry_kg,
        area_m2: h.how.area_m2,
        cd: h.how.cd,
        nose_radius_m: h.how.nose_radius_m,
        heat_limit_w_cm2: h.how.heat_limit_w_cm2,
        g_limit: h.how.g_limit,
        touchdown_m_s: h.how.touchdown_m_s,
        engine: { thrust_n: last.count * (one.thrust_n ?? one.vacuum_thrust_n ?? 0), isp_s: one.isp_s ?? one.vacuum_isp_s ?? 0, propellant_kg: 0 },
      },
      burn: [{ ...one, count: h.how.burn }],
      land,
      least_thrust: h.how.least_thrust,
      arms: { rail_m: rail, fitting_m: h.how.held_m, within_m: WITHIN_M },
      propellant_kg: gone.propellant_kg,
      start: {
        altitude_m: gone.altitude_m,
        level_m_s: -gone.level_m_s,
        vertical_m_s: gone.vertical_m_s,
        pitch_deg: 180 - gone.pitch_deg,
        ...(h.how.wait_s !== undefined ? { wait_s: h.how.wait_s } : {}),
        ...(h.how.takes_s !== undefined ? { takes_s: h.how.takes_s } : {}),
      },
    },
  };
}

const three = (x: number) => Math.round(x * 1000) / 1000;
/** What is kept of the kernel's answer: enough for every seat to draw it. Null where it is not caught. */
export function homeFrom(p: AscentPlan, stage: number, got: HopPlan): StageHome | null {
  const from = p.ascent.dropped.find((d) => d.stage === stage);
  if (!from || got.verdict !== "caught" || !got.hop || got.distance_km === undefined) return null;
  const rail = got.hop.telemetry.at(-1)!;
  return {
    stage,
    from_s: from.t_s,
    far_m: got.distance_km * 1000,
    // Height over where it ends, held in the arms; the kernel's is over the world's own radius.
    path: got.hop.telemetry.map((s) => [three(s.t_s), three(s.height_m - rail.height_m), three(s.downrange_km), three(s.speed_m_s), three(s.vertical_m_s), three(s.pitch_deg), s.engines, three(s.thrust)]),
    events: got.hop.events.map((e) => ({ t_s: three(from.t_s + e.t_s), kind: `home-${e.kind}`, text: e.text })),
  };
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export type HomeSample = Pick<HopSample, "t_s" | "height_m" | "downrange_km" | "speed_m_s" | "vertical_m_s" | "pitch_deg" | "engines" | "thrust">;
/** Its figures at a second of the climb's clock. */
export function homeSample(h: StageHome, t_s: number): HomeSample {
  const t = t_s - h.from_s;
  const of = (q: readonly number[]): HomeSample => ({ t_s, height_m: q[1]!, downrange_km: q[2]!, speed_m_s: q[3]!, vertical_m_s: q[4]!, pitch_deg: q[5]!, engines: q[6]!, thrust: q[7]! });
  const i = h.path.findIndex((q) => q[0]! > t);
  if (i === 0) return of(h.path[0]!);
  if (i < 0) return { ...of(h.path.at(-1)!), speed_m_s: 0, vertical_m_s: 0, engines: 0, thrust: 0 };
  const [a, b] = [of(h.path[i - 1]!), of(h.path[i]!)];
  const dt = h.path[i]![0]! - h.path[i - 1]![0]!;
  const f = (t - h.path[i - 1]![0]!) / dt;
  const out = { ...a, t_s };
  for (const k of ["speed_m_s", "vertical_m_s", "pitch_deg", "thrust"] as const) out[k] = a[k] + (b[k] - a[k]) * f;
  // By its speed at each end, so it does not jerk from line to line.
  const [f2, f3] = [f * f, f * f * f];
  const curve = (p: number, q: number, u: number, v: number) => (2 * f3 - 3 * f2 + 1) * p + (f3 - 2 * f2 + f) * dt * u + (3 * f2 - 2 * f3) * q + (f3 - f2) * dt * v;
  out.height_m = curve(a.height_m, b.height_m, a.vertical_m_s, b.vertical_m_s);
  out.downrange_km = a.downrange_km + (b.downrange_km - a.downrange_km) * f;
  // More lit than a moment ago: as many as there will be.
  out.engines = Math.max(a.engines, b.engines);
  return out;
}
/** The second it is held. */
export const homeEnds = (h: StageHome): number => h.from_s + h.path.at(-1)![0]!;
const eventAt = (h: StageHome, kind: string) => h.events.find((e) => e.kind === kind)?.t_s;
const burnsBackTo = (h: StageHome) => eventAt(h, "home-cutoff") ?? h.from_s;

/** How long it takes to go from where the climb drew it to its own way home, seconds, and by when it has turned tail
 * first after burning back, as a share of the fall left: picture values (fudge register, LP5-home). */
const GOES_OVER_S = 20;
const TURNED_BY = 0.45;

/** Where a stage on its way home is: its foot's place and its nose. `foot_z`: its nozzles' height standing; `end_z`: held. */
export function homePose(p: AscentPlan, r: StagedRocket, h: StageHome, foot_z: number, end_z: number, t_s: number): BodyPose & { up: V3; on: V3; s: HomeSample } {
  const s = homeSample(h, t_s);
  // The kernel lets it end a little off the middle: the arms draw it in as they shut.
  const off_km = h.far_m / 1000 - h.path.at(-1)![2]!;
  const left_km = h.far_m / 1000 - s.downrange_km - off_km * armsShut(h, t_s);
  const w = placeOver(s.height_m, left_km, p.heading_deg, end_z, p.radius_m);
  // Toward the pad is back along the climb's heading.
  const on: V3 = [-w.on[0], -w.on[1], -w.on[2]];
  const cut = burnsBackTo(h);
  const ends = homeEnds(h);
  const level = Math.sqrt(Math.max(0, s.speed_m_s ** 2 - s.vertical_m_s ** 2));
  let deg = s.pitch_deg;
  if (t_s > cut) {
    // Coasting it turns its engines to the way it falls; the last of its way it stands on them.
    const tail = s.speed_m_s > 1 ? Math.atan2(-s.vertical_m_s, -level) / RAD : 90;
    const back = homeSample(h, cut - 0.01).pitch_deg;
    const k = smooth(cut, cut + TURNED_BY * (ends - cut), t_s);
    // The short way round, over the top.
    const to = ((tail % 360) + 360) % 360;
    deg = back + (to - back) * k;
    deg += (90 - deg) * smooth(ends - 14, ends - 4, t_s);
  }
  const a = deg * RAD;
  const nose: V3 = [0, 1, 2].map((i) => w.up[i]! * Math.sin(a) + on[i]! * Math.cos(a)) as V3;
  const b = r.bodies.find((x) => x.kind === "stage" && x.stage === h.stage)!;
  // It swings about its middle; its way is its foot's.
  let at = w.at;
  let n = nose;
  const age = t_s - h.from_s;
  if (age < GOES_OVER_S) {
    // From where the climb let it go: the two ways lie within metres of each other and are drawn together.
    const was = rocketAt(p, foot_z, h.from_s);
    const mid = (b.from_m + b.to_m) / 2;
    const off = homePoseAt0(p, h, end_z);
    const k = 1 - smooth(0, GOES_OVER_S, age);
    at = [0, 1, 2].map((i) => at[i]! + (was.at[i]! - off[i]!) * k) as V3;
    const l = age / GOES_OVER_S;
    const turned = [0, 1, 2].map((i) => was.nose[i]! * (1 - smooth(0.1, 0.6, l)) + nose[i]! * smooth(0.1, 0.6, l)) as V3;
    const len = Math.hypot(...turned) || 1;
    n = turned.map((v) => v / len) as V3;
    // Held about its middle as it turns, so its foot swings and not its whole length.
    at = [0, 1, 2].map((i) => at[i]! + mid * (was.nose[i]! - n[i]!) * k) as V3;
  }
  return { key: b.key, at, nose: n, lit: s.engines > 0 && s.thrust > 0, loose: true, up: w.up, on, s };
}
function homePoseAt0(p: AscentPlan, h: StageHome, end_z: number): V3 {
  const s = homeSample(h, h.from_s);
  return placeOver(s.height_m, h.far_m / 1000 - s.downrange_km, p.heading_deg, end_z, p.radius_m).at;
}

/** Every body at a second, the one that comes home on its own way. */
export function bodiesWithHome(p: AscentPlan, r: StagedRocket, h: StageHome | null, foot_z: number, end_z: number, t_s: number): BodyPose[] {
  const all = bodiesAt(p, r, foot_z, t_s);
  if (!h || t_s < h.from_s) return all;
  const own = homePose(p, r, h, foot_z, end_z, t_s);
  return all.map((b) => (b.key === own.key ? own : b));
}

/** The climb's own figures for a stage coming home, so its flame is drawn as the climb's is: the air and the jet's spread
 * at its height are the climb's at that height. */
export function homeBurn(p: AscentPlan, h: StageHome, t_s: number): AscentSample {
  const s = homeSample(h, t_s);
  const up = p.ascent.telemetry.filter((q) => q.stage <= h.stage && q.t_s >= 0);
  const like = up.find((q) => q.altitude_m >= s.height_m) ?? up.at(-1) ?? ascentAt(p.ascent.telemetry, 0);
  return { ...like, t_s, stage: h.stage, altitude_m: s.height_m, speed_m_s: s.speed_m_s, vertical_m_s: s.vertical_m_s, downrange_km: h.far_m / 1000 - s.downrange_km, engines: s.engines, thrust: s.thrust, air_pa: like.air_pa ?? constant("atm") };
}

/** How far the arms have closed, 0 wide open to 1 against what they hold: they close as it slows between them. */
export function armsShut(h: StageHome | null, t_s: number): number {
  return h ? armsShutBy(homeEnds(h), t_s) : 0;
}
/** The same for anything they take at a second. */
export const armsShutBy = (held_s: number, t_s: number): number => smooth(held_s - 7, held_s - 0.5, t_s);
/** Where its nozzles hang once it is held, over the pad's foot, metres. */
export const hangsAt = (r: StagedRocket, pad: LaunchPad, held_m = r.home[0]?.how.held_m ?? 0): number => (pad.moves.catch?.rail_m ?? pad.stand_m) - held_m;

/** The nozzles a stage burns when only so many are lit on its way home: from its middle out. */
export const inner = (jets: readonly RocketJet[], stage: number, lit: number): RocketJet[] =>
  jets
    .filter((j) => j.stage === stage)
    .sort((a, b) => Math.hypot(a.at[1], a.at[2]) - Math.hypot(b.at[1], b.at[2]))
    .slice(0, Math.max(0, lit));

const add = (a: Readonly<V3>, b: Readonly<V3>, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A camera on the stage that flies home. `end_z`: where its nozzles hang once held, site frame. */
export function homeView(camera: TakeoffCamera, p: TakeoffPlace & { home: StageHome; end_z: number }, t_s: number, share: number): FilmView {
  const r = homePose(p.plan, p.rocket, p.home, p.foot_z, p.end_z, t_s);
  const b = p.rocket.bodies.find((x) => x.key === r.key)!;
  const L = b.to_m - b.from_m;
  const D = p.rocket.foot_m;
  const mid = add(r.at, r.nose, (b.from_m + b.to_m) / 2);
  const h = p.plan.heading_deg * RAD;
  const onto = (from: V3, to: V3): V3 => norm([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
  const upright = (f: V3): V3 => (Math.abs(f[2]) > 0.985 ? [Math.sin(h), Math.cos(h), 0] : [0, 0, 1]);
  const stand = (x: number, y: number, up: number): V3 => {
    const g = p.ground(x, y);
    return [x, y, (Number.isFinite(g) ? g : p.ground_z) + up];
  };
  if (camera === "home" || camera === "beside" || camera === "aboard" || camera === "parting" || camera === "behind") {
    // Flying with it on the side of its way the pad's south is, a little over it, so the ground it goes back to lies behind it.
    const side = norm(cross(r.up, r.on));
    const out = 1.55 * L;
    const eye = add(add(add(mid, side, out), r.up, (0.55 - 0.3 * share) * L), r.on, (-0.55 + 0.35 * share) * L);
    const forward = onto(eye, mid);
    return { eye, forward, up: r.up, fov_deg: 52 };
  }
  if (camera === "track") {
    // A long lens from the ground, off to one side of the way it comes.
    const far = Math.max(1500, 14 * L);
    const e: V3 = [Math.sin(h), Math.cos(h), 0];
    const eye = stand(far * (-0.35 * e[0] - 0.94 * e[1]), far * (-0.35 * e[1] + 0.94 * e[0]), p.tops_m ? 1.3 * p.tops_m + 3 : 2.2);
    const d = Math.hypot(mid[0] - eye[0], mid[1] - eye[1], mid[2] - eye[2]);
    const forward = onto(eye, mid);
    return { eye, forward, up: upright(forward), fov_deg: Math.min(40, Math.max(0.5, (2 * Math.atan((1.3 * L) / d)) / RAD)) };
  }
  if (camera === "tower") {
    // Level with the arms, out past their ends, as they close on it.
    const held = p.end_z + 0.8 * L;
    const eye: V3 = [-1.15 * L, -1.0 * L, held + 0.16 * L];
    const forward = onto(eye, [0, 0.35 * D, Math.max(held - 0.12 * L, Math.min(held + 0.5 * L, mid[2]))]);
    return { eye, forward, up: [0, 0, 1], fov_deg: 50 - 5 * share };
  }
  // From across the pad: the tower's arms open in the picture, and it comes down into them.
  const far = Math.max(2.1 * p.rocket.flown.length_m, 1.7 * p.pad_m);
  const [x, y] = padWatch(p.ways);
  const eye = stand(x * far, y * far, 2.2);
  const top = p.foot_z + p.clear_m;
  const aim: V3 = [0, 0, eye[2] + 0.5 * (top - eye[2])];
  const nose = r.at[2] + L;
  // Leaned up to it while it is still over the tower.
  const z = Math.max(aim[2], Math.min(nose - 0.45 * L, aim[2] + 1.6 * L));
  const forward = onto(eye, [0, 0, z]);
  return { eye, forward, up: upright(forward), fov_deg: (2 * Math.atan((0.74 * (top - eye[2])) / far)) / RAD };
}
