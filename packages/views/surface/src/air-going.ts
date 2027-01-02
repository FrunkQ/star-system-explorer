// A craft going down through a world's air, or up out of it (DV1), and what is docked with a station afloat: what each is
// drawn as in the view from inside that air, and where beside the eye.
import { levelAt, pressureAt, standOff, toEast, type BellyShip, type BuiltModel, type FromHere, type Hung, type PosedShip } from "../../../renderer/src/index.ts";
import { airFilm, constant, heightOn, type AirFilm, type AirWay } from "../../../ui-contract/src/index.ts";
import type { Afloat, Lander } from "./built-here.ts";

type V3 = [number, number, number];
/** Which way a craft that flies belly down points, clockwise from north: across the picture and a little towards the eye, so its side and its nose show. */
const HEADS_DEG = 122;
/** Of a craft's own length, the gap left between it and the station it docks with. */
const GAP = 0.15;
/** How high over where it stops a belly-down craft starts to put its jets and feet down, and how long that takes it in height, m. */
const TURNS_FROM_M = 3000;
const TURNS_OVER_M = 1500;

/** What a craft is drawn as in the air: as built, standing on its tail, or the two shapes of one that flies belly down. */
export interface Flyer {
  tail: BuiltModel | null;
  belly: BellyShip | null;
}

const size = (b: readonly [V3, V3], k: 0 | 1 | 2) => b[1][k] - b[0][k];
const boundsOf = (f: Flyer): [V3, V3] => f.belly?.landed.bounds ?? f.tail!.bounds;
/** How tall it is as it flies, and how wide, m. */
const tallOf = (f: Flyer): number => size(boundsOf(f), f.belly ? 2 : 0);
const wideOf = (f: Flyer): number => size(boundsOf(f), f.belly ? 0 : 1);

const meshes = new WeakMap<PosedShip, Uint32Array>();
/** All the faces of one shape of it as one list. */
function facesOf(p: PosedShip): Uint32Array {
  let all = meshes.get(p);
  if (!all) {
    const lists = Object.values(p.faces);
    all = new Uint32Array(lists.reduce((n, l) => n + l.length, 0));
    let at = 0;
    for (const l of lists) (all.set(l, at), (at += l.length));
    meshes.set(p, all);
  }
  return all;
}

/** It, with its middle at a place from the eye: east, north and up, m. `down`: how far its jets and feet are down, 0 to 1. */
export function flown(f: Flyer, at: Readonly<V3>, down = 1): Hung {
  const b = boundsOf(f);
  const mid = [0, 1, 2].map((k) => (b[0][k]! + b[1][k]!) / 2) as V3;
  if (!f.belly) return { model: f.tail!, at: [at[0] - mid[1], at[1] - mid[2], at[2] - size(b, 0) / 2] };
  const { entry, landed } = f.belly;
  const p = down < 0.5 ? entry : landed;
  const positions = down <= 0 || down >= 1 ? p.positions : entry.positions.map((v, i) => v + down * (landed.positions[i]! - v));
  const axes = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((v) => toEast(v, HEADS_DEG)) as [V3, V3, V3];
  return { model: { positions, normals: p.normals, colours: p.colours, indices: facesOf(p), bounds: p.bounds, lamps: f.belly.lamps.map((l) => ({ ...l, aim: [1, 0, 0] as V3 })) }, at: [...at], turned: { axes, about: mid } };
}

/** Where a craft's middle is beside the station it is docked with, from the station's foot: out to the side of its lowest floor. */
export function berth(station: BuiltModel, craft: Flyer, nth = 0): V3 {
  // How far the station reaches low down, under whatever holds it up.
  const low = station.bounds[0][0] + Math.max(tallOf(craft), 0.12 * size(station.bounds, 0));
  let out = 0;
  for (let i = 0; i < station.positions.length; i += 3) if (station.positions[i]! <= low) out = Math.max(out, Math.abs(station.positions[i + 1]!));
  const wide = wideOf(craft);
  const side = nth % 2 ? -1 : 1;
  return [side * (out + wide * (0.5 + GAP) + Math.floor(nth / 2) * wide * (1 + GAP)), 0, tallOf(craft) / 2];
}

export interface Going {
  x: Afloat;
  way: AirWay;
  film: AirFilm;
}
/** One on its way as a film, from where there is air to see; null where its way never comes down to it. */
export function goingOf(x: Afloat, fh: FromHere): Going | null {
  const film = x.goes ? airFilm(x.goes.path, fh.levels[0]!.z_m) : null;
  return film ? { x, way: x.goes!, film } : null;
}

/** The pressure where it is, `t_s` along its way, and how far over the level of that pressure it is (past the ends of the air told). */
export function stationOn(fh: FromHere, way: AirWay, t_s: number): { p_bar: number; over_m: number } {
  const z = heightOn(way.path, t_s);
  const p_bar = Math.min(pressureAt(fh, z), fh.ends_bar);
  return { p_bar, over_m: z - levelAt(fh, p_bar).z_m };
}

/** Over the last of its way down (or the first of its way up), how far it still is from its berth, m: it comes alongside from out to the side. */
const comesIn = (left_m: number): number => Math.min(400, Math.max(0, left_m) * 0.25);
/** The eye starts to draw back this far over its station, so both are in the picture when it is there, m. */
const DRAWS_BACK_M = 2500;
/** Then it stands off as for something this share of the station's height, and looks this far up it: at what hangs under an envelope, and the envelope's foot. */
const CLOSE = 0.55;
const LOOKS_AT = 0.26;
const ease = (k: number) => k * k * (3 - 2 * k);
const share = (k: number) => Math.max(0, Math.min(1, k));

/** A craft by itself with the eye beside it, where it stays on its engines. */
export function drawnThere(f: Flyer, over_m: number): Hung[] {
  const tall = Math.max(tallOf(f), wideOf(f) * 0.7);
  const [, north, foot] = standOff({ bounds: [[0, 0, 0], [tall, 0, 0]] });
  return [flown(f, [0, north, foot + tall / 2 + over_m])];
}

/** A hull pressed harder than this many times its rating is heard no louder (fudge register, DV3-creak). */
const CREAKS_MOST = 1.8;
/** What is heard of a craft in the air: how thin that air is beside the ground's, how hard her engines work to hold her, and what her hull bears. */
export function heardThere(a: { fh: FromHere; p_bar: number; ground_kg_m3: number; lander: Lander; strain: number }): { thinner: number; burn: number; load: number } {
  const { levels } = a.fh;
  const here = levelAt(a.fh, a.p_bar);
  // What the air weighs is what it presses more by, lower down: how hard the world pulls, from the column itself.
  const i = Math.max(0, Math.min(levels.length - 2, levels.findIndex((l) => l.p_bar >= a.p_bar) - 1));
  const [u, d] = [levels[i]!, levels[i + 1]!];
  const pull = ((d.p_bar - u.p_bar) * 1e5) / (Math.sqrt(u.density_kg_m3 * d.density_kg_m3) * Math.max(1, u.z_m - d.z_m));
  const engine = a.lander["engine"] as { thrust_n?: number; vacuum_thrust_n?: number } | undefined;
  const most_n = engine?.thrust_n || engine?.vacuum_thrust_n || 0;
  const g_limit = typeof a.lander["g_limit"] === "number" ? a.lander["g_limit"] : null;
  const holds = g_limit ? pull / (g_limit * constant("g0")) : 0;
  return { thinner: a.ground_kg_m3 > 0 ? here.density_kg_m3 / a.ground_kg_m3 : 0, burn: most_n > 0 ? Math.min(1, (a.lander.mass_kg * pull) / most_n) : 0, load: Math.min(CREAKS_MOST, Math.max(holds, a.strain)) };
}

/** A craft on its way with the eye beside it, and its station if that is near: what is drawn, from the eye. */
export function drawnGoing(a: { fh: FromHere; way: AirWay; t_s: number; craft: Flyer; station: { model: BuiltModel; z_m: number } | null }): Hung[] {
  const z = heightOn(a.way.path, a.t_s);
  const { over_m } = stationOn(a.fh, a.way, a.t_s);
  const lowest = a.way.path[a.way.way === "down" ? a.way.path.length - 1 : 0]![2];
  const b = a.station ? berth(a.station.model, a.craft) : null;
  const near = a.station ? ease(share(1 - (z - lowest) / DRAWS_BACK_M)) : 0;
  const own = Math.max(tallOf(a.craft), wideOf(a.craft) * 0.7);
  const high = a.station ? size(a.station.model.bounds, 0) : own;
  const tall = own + near * (Math.max(own, CLOSE * high) - own);
  const [, north, foot] = standOff({ bounds: [[0, 0, 0], [tall, 0, 0]] });
  // Beside its station the middle of the two is looked at, not the craft's own.
  const at: V3 = [near * (b ? b[0] / 2 : 0), north, foot + tall / 2 + over_m - near * (LOOKS_AT * high - (b?.[2] ?? 0))];
  const out = [flown(a.craft, at, share((lowest + TURNS_FROM_M - z) / TURNS_OVER_M))];
  // Its berth is where the craft's middle ends: the station stands off from there.
  if (a.station && b) out.push({ model: a.station.model, at: [at[0] - b[0] - comesIn(z - lowest), at[1], at[2] - b[2] - (z - lowest)] });
  return out;
}
