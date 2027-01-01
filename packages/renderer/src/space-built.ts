// A built thing in the same picture as its world (UR8, render engine design 16.2): a station or a ship from the
// Shipyard or the Base yard, in orbit, at its true size and place. Pure numbers here; gpu-space-built.ts draws them.
//
// Three things are worked out: how it hangs in its orbit, what lights it, and where it is drawn. A station is a hundred
// metres across beside a world of tens of thousands of kilometres, which no depth buffer holds both ends of, so it is
// drawn nearer than it is and smaller in the same share: from the eye that is the same picture exactly.
import { Box3, Vector3 } from "three";
import type { DriveJet, PartSkin, PartsPalette, ShipState } from "../../ui-contract/src/index.ts";
import type { Livery } from "./belly-lander.ts";
import type { FaceWear } from "./faces/face-patch.ts";
import type { Looks } from "./materials/library.ts";
import { luminance } from "./drive-light.ts";
import { lampRgb } from "./lights.ts";
import { windowed } from "./hull-windows.ts";
import { indoorLights, lightsSetting, partLamps, runningLights, type ShipLamp } from "./running-lights.ts";
import { buildPieces, placeBuild, type BuildRecipe, type PlacedPart } from "./ship-build.ts";
import { shipMesh, type SkinSpec } from "./ship-mesh.ts";
import { MAX_DRAWN_RPM, shipPose, swept, type ShipPose, type StateTurns } from "./ship-states.ts";
import { cross, dot, unit, type Heading, type V3 } from "./space-stand.ts";

const scaled = (a: Readonly<V3>, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

/** A build ready to be drawn in space: its parts where its state has them, their paint, and its size. */
export interface SpaceModel {
  /** The craft's name as its build gives it: whose panels it wears. */
  name: string;
  livery?: Livery;
  /** The face it wears; none: it has none. */
  face?: FaceWear | undefined;
  /** The build's own words and its state's: the same of both is drawn from the same geometry. */
  key: string;
  placed: readonly PlacedPart[];
  paints: Readonly<Record<string, string>>;
  skin: SkinSpec;
  looks: readonly Looks[];
  lamps: readonly ShipLamp[];
  /** How lit it is inside, 0 to 1 (running-lights.ts); absent: dark. */
  indoor?: number;
  /** Its crew's decks have windows where their parts draw none (hull-windows.ts). */
  windows?: boolean;
  /** Where its state has each part, and the cables between them; null: as built. */
  pose: ShipPose | null;
  /** Its middle in the build's frame (for one that turns, the point it turns about), and the ball round it, metres. */
  centre_m: V3;
  radius_m: number;
  /** Its size along the build's x, y and z, metres. */
  across_m: V3;
  /** The box round each part where it stands, metres. */
  boxes: readonly Box3[];
  /** What its engines throw out when they burn, by part, from the kernel (`ship_sums` `jets`). */
  jets?: readonly DriveJet[];
  /** Its parts that keep their own heat or cold, from the kernel (`ship_sums` `skins`). */
  skins?: readonly PartSkin[];
}

/** `stand` is the state it is in, with what the kernel's sums say of its turns; none is the build as it was put together. */
export function spaceModel(recipe: BuildRecipe, palette: PartsPalette, skin: SkinSpec, looks: readonly Looks[] = [], stand: { state: ShipState; turns?: StateTurns | undefined } | null = null): SpaceModel | null {
  const { placed: all } = placeBuild(recipe, palette);
  const pose = stand ? shipPose(all, stand.state, stand.state, 1, { [stand.state.id]: stand.turns }) : null;
  const placed = pose ? all.filter((q) => !pose.gone.has(q.key)) : all;
  if (!placed.length) return null;
  // Each part's box where it stands, and the box round them all.
  const pieces = new Map<string, ReturnType<typeof buildPieces>>();
  for (const p of buildPieces(placed)) pieces.set(p.part ?? "", [...(pieces.get(p.part ?? "") ?? []), p]);
  const boxes = [...pieces].map(([key, ps]) => {
    const [a, b] = shipMesh({ pieces: ps }, { segments: 8, panel_m: 1 }).bounds;
    const box = new Box3(new Vector3(...a), new Vector3(...b));
    const m = pose?.moved.get(key);
    if (m) box.applyMatrix4(m);
    return pose ? swept(box, pose, key) : box;
  });
  const { min: lo, max: hi } = boxes.reduce((a, b) => a.union(b), new Box3());
  const across_m: V3 = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z];
  const about = pose?.spin?.centre;
  const reach = (c: V3) => Math.max(...boxes.map((b) => Math.hypot(Math.max(b.max.x - c[0], c[0] - b.min.x), Math.max(b.max.y - c[1], c[1] - b.min.y), Math.max(b.max.z - c[2], c[2] - b.min.z))));
  return {
    name: recipe.name,
    ...(recipe.looks?.livery ? { livery: recipe.looks.livery } : {}),
    ...(recipe.looks?.face ? { face: recipe.looks.face } : {}),
    key: JSON.stringify([recipe.name, recipe.parts, recipe.looks ?? null, stand?.state ?? null, stand?.turns ?? null]),
    placed,
    paints: Object.fromEntries(placed.flatMap((q) => (q.built.paint ? [[q.key, q.built.paint]] : []))),
    skin,
    looks: [...looks, ...(recipe.looks ? [recipe.looks] : [])],
    lamps: [...partLamps(placed), ...runningLights(placed, lightsSetting(recipe, placed))],
    indoor: indoorLights(recipe),
    windows: windowed(recipe),
    pose,
    centre_m: about ?? [(lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2],
    radius_m: about ? reach(about) : Math.hypot(...across_m) / 2,
    across_m,
    boxes,
  };
}

/**
 * How it hangs: the build's x, y and z as directions in the world's frame. A thing left alone in orbit settles with its
 * longest side up and down and its thinnest side to the poles of its orbit, pulled so by the world being stronger on
 * its near end (the gravity gradient: least inertia along the radius, most along the orbit's axis; Hughes 1986,
 * Spacecraft Attitude Dynamics, ch. 9). The size of each side stands for the inertia about it.
 */
export function hangs(across_m: Readonly<V3>, r: Readonly<V3>, v: Readonly<V3>): [V3, V3, V3] {
  const up = unit(r);
  let axis = cross(r, v);
  if (!(Math.hypot(...axis) > 0)) axis = Math.abs(up[2]) < 0.9 ? cross(up, [0, 0, 1]) : cross(up, [1, 0, 0]);
  const pole = unit(axis);
  const order = [0, 1, 2].sort((a, b) => across_m[b]! - across_m[a]! || a - b);
  const out: V3[] = [];
  out[order[0]!] = up;
  out[order[2]!] = pole;
  // The third completes a right-handed set, whichever sides the first two took.
  const m = order[1]!;
  out[m] = cross(out[(m + 1) % 3]!, out[(m + 2) % 3]!);
  return out as [V3, V3, V3];
}

/** The same as a heading it can be told to hold, so nothing turns when it is. */
export function hangingHeading(across_m: Readonly<V3>): Heading {
  const [x, y] = hangs(across_m, [1, 0, 0], [0, 1, 0]);
  return { of: "orbit", x, y };
}

/**
 * How one that turns is held: the line it turns about stays at the pole of its orbit, the one way a spin keeps in a
 * round orbit without being pushed (Hughes 1986, ch. 10), and the rest goes round it at its own rate, `t_s` seconds on.
 */
export function turning(spin: NonNullable<ShipPose["spin"]>, r: Readonly<V3>, v: Readonly<V3>, t_s: number): [V3, V3, V3] {
  const [, , pole] = hangs([3, 2, 1], r, v);
  const up = unit(r);
  const on = cross(pole, up);
  const a = (Math.min(MAX_DRAWN_RPM, spin.rpm) / 60) * t_s * 2 * Math.PI;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [u, w]: [V3, V3] = [
    [up[0] * c + on[0] * s, up[1] * c + on[1] * s, up[2] * c + on[2] * s],
    [on[0] * c - up[0] * s, on[1] * c - up[1] * s, on[2] * c - up[2] * s],
  ];
  // The build's own directions square to its line, sent to the two that go round.
  const k = unit(spin.axis);
  const i = unit(cross(k, Math.abs(k[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const j = cross(k, i);
  return [0, 1, 2].map((n) => [0, 1, 2].map((m) => i[n]! * u[m]! + j[n]! * w[m]! + k[n]! * pole[m]!) as V3) as [V3, V3, V3];
}

/** What falls on it: the share of its star it sees (0 in its world's shadow), and the light its world throws back. */
export interface SpaceLight {
  star: number;
  /** Light on a face turned to the world, as a share of the star's on a face turned to the star, by colour. */
  world: V3;
}

/**
 * `r` is where it is about its world, metres; `sun` the way to the star; `star_rad` the star's angular radius there;
 * `albedo` the world's own colour (linear). Near its world the light is the ground's below it; far off it is a ball's,
 * by Lambert's phase law (Seager 2010, Exoplanet Atmospheres, 3.4), and between the two they are mixed by how much of
 * the sky the world fills.
 */
export function spaceLight(r: Readonly<V3>, radius_m: number, sun: Readonly<V3>, star_rad: number, albedo: Readonly<V3>): SpaceLight {
  const d = Math.hypot(...r);
  const s = unit(sun);
  const along = dot(r, s);
  let star = 1;
  if (along < 0) {
    // How far it stands from the shadow's middle line, over the penumbra's width there.
    const off = Math.sqrt(Math.max(0, d * d - along * along)) - radius_m;
    const half = Math.max(1, -along * Math.tan(star_rad));
    const x = Math.min(1, Math.max(0, (off + half) / (2 * half)));
    star = x * x * (3 - 2 * x);
  }
  const mu = along / (d || 1);
  const fills = Math.min(1, (radius_m / d) ** 2);
  const a = Math.acos(Math.max(-1, Math.min(1, mu)));
  const ball = (2 / 3) * ((Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI);
  const lit = fills * (fills * Math.max(0, mu) + (1 - fills) * ball);
  return { star, world: [albedo[0] * lit, albedo[1] * lit, albedo[2] * lit] };
}

/** What a craft's lamps give all told, lux on a face turned to them `away_m` off, taken as going all ways alike. */
const lampsAt = (m: Pick<SpaceModel, "lamps">, away_m: number): number => m.lamps.reduce((all, x) => all + x.flux_lm, 0) / (4 * Math.PI * away_m ** 2);

/**
 * How much light there is on a craft between the stars, lux, for a camera set by it: the starlight, or its own lamps
 * half way out from its middle, where most of what one lights is, or those of the others by it, whichever is most.
 */
export function darkLux(c: DarkCraft, by: readonly DarkCraft[], stars_lux: number): number {
  const own = c.model.radius_m > 0 ? lampsAt(c.model, c.model.radius_m / 2) : 0;
  return Math.max(stars_lux, own, ...by.map((o) => lampsAt(o.model, apartOf(c, o))));
}

export interface DarkCraft {
  model: Pick<SpaceModel, "lamps" | "radius_m">;
  r_m: Readonly<V3>;
}
/** Never nearer than its hull, where lamps are: held against each other, their middles are no measure. */
const apartOf = (a: DarkCraft, b: DarkCraft): number => Math.max(b.model.radius_m, 1, Math.hypot(...a.r_m.map((x, k) => x - b.r_m[k]!)));

/**
 * The light on a craft between the stars, as shares of `set_lux`, what the picture is set for: the starlight (`stars`,
 * as `starlight` gives it, `stars_lux` strong), and from the side it is on, the lamps of whichever craft by it gives it
 * the most, where that is more than the stars do. `down`: the way the second comes from.
 */
export function darkLight(c: DarkCraft, by: readonly DarkCraft[], stars: { light: SpaceLight; sun: V3 } | null, stars_lux: number, set_lux: number): { light: SpaceLight; sun: V3; down: V3 } {
  const sun: V3 = stars?.sun ?? [0, 0, 1];
  const k = set_lux > 0 ? stars_lux / set_lux : 0;
  const light: SpaceLight = { star: (stars?.light.star ?? 0) * k, world: (stars?.light.world ?? [0, 0, 0]).map((x) => x * k) as V3 };
  let [most, down]: [number, V3] = [stars_lux, [-sun[0], -sun[1], -sun[2]]];
  for (const o of by) {
    const lux = lampsAt(o.model, apartOf(c, o));
    const way = o.r_m.map((x, i) => x - c.r_m[i]!) as V3;
    if (!(lux > most) || !(set_lux > 0) || !(Math.hypot(...way) > 0)) continue;
    [most, down] = [lux, unit(way)];
    const lm = o.model.lamps.reduce((all, x) => all + x.flux_lm, 0);
    light.world = [0, 0, 0];
    for (const x of o.model.lamps) lampRgb(x.colour_k, x.colour_nm).forEach((v, i) => (light.world[i]! += (((v * x.flux_lm) / lm) * lux) / set_lux));
  }
  return { light, sun, down };
}

/**
 * Between the stars: the light of all the stars in the sky (`dirs`, one long; `share`, each one's light per colour as a
 * share of the Sun's from 1 au) on a craft there. What comes evenly from all round lights every side alike, and what
 * the brighter side gives over that comes from its middle (`sun`). Told, as ever, as shares of the light the picture is
 * set for, which is that on the face turned to the brighter side: `of_sun`, a share of the Sun's from 1 au.
 */
export function starlight(dirs: ArrayLike<number>, share: ArrayLike<number>): { light: SpaceLight; sun: V3; of_sun: number } | null {
  const all: V3 = [0, 0, 0];
  const net: V3 = [0, 0, 0];
  for (let i = 0; i < share.length; i += 3) {
    const lum = luminance([share[i]!, share[i + 1]!, share[i + 2]!]);
    for (let k = 0; k < 3; k++) (all[k]! += share[i + k]!), (net[k]! += lum * dirs[i + k]!);
  }
  const whole = luminance(all);
  if (!(whole > 0)) return null;
  const side = Math.hypot(...net) / whole;
  // Light from all round falls on any face as a quarter of what a face turned to one source would have of it.
  const even = (1 - side) / 4;
  const on = side + even;
  return { light: { star: side / on, world: all.map((x) => (x / whole) * (even / on)) as V3 }, sun: side > 0 ? unit(net) : [0, 0, 1], of_sun: whole * on };
}

/** The most a place is carried on from the moment it was read, in radians round its world: past it the next reading is waited for. */
const CARRY_RAD = 0.5;

/** A craft's place and speed `dt_s` on from when they were read, on the circle it is on: what fills the time between readings while the clock runs. */
export function carriedOn(r: V3, v: V3, dt_s: number): { r_m: V3; v_m_s: V3 } {
  const [d, speed] = [Math.hypot(...r), Math.hypot(...v)];
  const a = d > 0 ? (speed / d) * dt_s : 0;
  if (!(speed > 0) || a === 0 || Math.abs(a) > CARRY_RAD) return { r_m: r, v_m_s: v };
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const turned = (p: V3, q: V3, k: number): V3 => [p[0] * c + q[0] * k * s, p[1] * c + q[1] * k * s, p[2] * c + q[2] * k * s];
  return { r_m: turned(r, v, d / speed), v_m_s: turned(v, r, -speed / d) };
}

/** How many near planes away the ball round it is drawn: clear of the near plane at the closest the camera comes. */
const NEARS = 8;

/** The near plane's share of the way to the nearest air: at `NEARS` planes out a craft then ends short of it, however close the camera stands. */
const AIR_SHARE = 0.05;
/** Never nearer than this, in worlds' radii: depths far off need some room too. */
const LEAST_NEAR = 1e-5;

/**
 * The near plane for a picture with craft in it. They are drawn a few near planes away, not where they are, so the air of
 * the world below must start farther off than that or it is laid over their far side. `gaps`: from the eye straight to the
 * top of each world's air; at or under 0 the eye is inside it, and its shell isn't seen.
 */
export function nearUnderAir(near: number, gaps: readonly number[]): number {
  const gap = Math.min(Infinity, ...gaps.filter((g) => g > 0));
  return Math.min(near, Math.max(LEAST_NEAR, AIR_SHARE * gap));
}

/**
 * The share of its true distance and size it is drawn at, or null where it is not seen: `rel` from the eye to its
 * middle and `radius`, the ball round it, in the drawing's units; `world`, the centred world from the eye, which hides
 * what is behind it.
 */
export function drawnShare(rel: Readonly<V3>, radius: number, near: number, world?: { rel: Readonly<V3>; radius: number } | null): number | null {
  const d = Math.hypot(...rel);
  if (!(d > 0)) return null;
  if (world) {
    const to = scaled(rel, 1 / d);
    const t = dot(world.rel, to);
    const miss2 = dot(world.rel, world.rel) - t * t;
    const half2 = world.radius * world.radius - miss2;
    if (t > 0 && half2 > 0 && t - Math.sqrt(half2) < d - radius) return null;
  }
  return (NEARS * near) / d;
}

/**
 * The shares for several at once. Two whose balls meet (one held by the other, or just let go) are drawn at one share, so
 * each hides just what it should of the other, and so are two on one line (`tie` alike); the rest go behind one another in the order the eye meets them.
 */
export function drawnShares(things: readonly { rel: Readonly<V3>; radius: number; tie?: string | undefined }[], near: number, world?: { rel: Readonly<V3>; radius: number } | null): (number | null)[] {
  const out = things.map((t) => drawnShare(t.rel, t.radius, near, world));
  const group = things.map((_, i) => i);
  const top = (i: number): number => (group[i] === i ? i : top(group[i]!));
  for (let i = 0; i < things.length; i++)
    for (let j = 0; j < i; j++) {
      const [a, b] = [things[i]!, things[j]!];
      const tied = a.tie !== undefined && a.tie === b.tie;
      if (out[i] !== null && out[j] !== null && (tied || Math.hypot(a.rel[0] - b.rel[0], a.rel[1] - b.rel[1], a.rel[2] - b.rel[2]) < a.radius + b.radius)) group[top(i)] = top(j);
    }
  const sets = new Map<number, number[]>();
  things.forEach((_, i) => out[i] !== null && sets.set(top(i), [...(sets.get(top(i)) ?? []), i]));
  // Balls that do not meet hide each other in the order of the tangent from the eye to each.
  const reach = (i: number) => Math.hypot(...things[i]!.rel);
  const tangent = (s: readonly number[]) => Math.min(...s.map((i) => reach(i) ** 2 - things[i]!.radius ** 2));
  let behind = 0;
  for (const s of [...sets.values()].sort((a, b) => tangent(a) - tangent(b))) {
    const front = Math.min(...s.map((i) => reach(i) - things[i]!.radius));
    const k = Math.max(...s.map((i) => out[i]!), front > 0 ? behind / front : 0);
    for (const i of s) out[i] = k;
    behind = Math.max(behind, k * Math.max(...s.map((i) => reach(i) + things[i]!.radius)));
  }
  return out;
}

/** Where the camera stands to show it against its world's edge: the way out from it (turn and tilt), `fovY` the view's
 * height, `lit` a little round toward the star so its lit side shows. */
export function firstLook(r: Readonly<V3>, radius_m: number, fovY: number, sun: Readonly<V3>): { yaw: number; pitch: number } {
  const d = Math.hypot(...r);
  // The world's edge stands this far from straight down; the sight goes a little inside it.
  const edge = Math.asin(Math.min(1, radius_m / d));
  const tilt = Math.max(0, edge - 0.12 * fovY);
  const out = Math.atan2(r[1], r[0]);
  const flat = Math.asin(Math.max(-1, Math.min(1, r[2] / d)));
  const side = Math.sin(Math.atan2(sun[1], sun[0]) - out) >= 0 ? 1 : -1;
  return { yaw: out + side * 0.45, pitch: Math.max(-1.45, Math.min(1.45, flat - tilt)) };
}
