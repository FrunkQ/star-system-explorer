// A craft held in a world's air (HL1), read from the kernel and measured from its build: for the view beside her, and for
// the front of a card taken there, which is drawn from the same reads.
import type { Arrive } from "../../../ui-contract/src/index.ts";
import { sayNumber, fromPresent, readPartsFile, shipChoices, stackPalette, weatherDay, type AirSeat, type LineHangs, type PartsPalette, type Pose, type ViewSession } from "../../../ui-contract/src/index.ts";
import { HeldMotion, partsLetDown, readFromHere, skyTable, sunDirection, type BuildRecipe } from "../../../renderer/src/index.ts";
import { afloatIn, type Afloat } from "./built-here.ts";
import { heldEye, paintHeld, type HeldThing } from "./held-view.ts";

type V3 = [number, number, number];

/** Seconds of her shaking worked out: it goes round from its end to its start. */
const RUN_S = 44;
/** The view's field up and down, radians: the ground view's own. */
export const AIR_FOV = 1.15;

/** How she flies there and what shakes her, with the star `sun_deg` over the horizon. */
export async function readHeld(session: ViewSession, body: string, x: Afloat, sun_deg: number, palette: PartsPalette | null): Promise<{ hangs: LineHangs; thing: HeldThing | null } | string> {
  const h = x.held!;
  const r = await session.hangLine({ world: body, lat: x.lat_deg, sun_height_deg: sun_deg, end_bar: h.end_bar, design: h.design, ...(h.state ? { state: h.state } : {}), ...(h.propellant_t !== undefined ? { aboard: { propellant_t: h.propellant_t } } : {}), hull: h.hull, line: h.line, lean_deg: h.lean_deg, run_s: RUN_S });
  if (!r.ok) return r.message;
  const parts = palette && x.model?.build ? partsLetDown(x.model.build as unknown as BuildRecipe, palette, h.stands) : null;
  return { hangs: r.hang, thing: parts ? { ...parts, heading_deg: h.heading_deg ?? 0, line: h.line, speed_m_s: r.hang.ship.speed_m_s, motion: new HeldMotion(r.hang) } : null };
}

/** How high the star stands, to the degree: what stirs the air goes with it. */
export const sunHeight = (sun: Readonly<V3>): number => Math.round((Math.asin(Math.max(-1, Math.min(1, sun[2]))) * 180) / Math.PI);

/** The view as a card's camera: about her, from where her line is made fast (the line's end, watched from there). */
export function heldPose(id: string, thing: HeldThing, seat: AirSeat["seat"], yaw: number, pitch: number, long: boolean): Pose {
  const { eye } = heldEye(thing, seat);
  const far = Math.hypot(...eye);
  const dir: V3 = [Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const up: V3 = [-Math.sin(yaw) * Math.sin(pitch), -Math.cos(yaw) * Math.sin(pitch), Math.cos(pitch)];
  // A camera is told by the way to its eye, which its up may not lie along: leaned off it where it does.
  const e = eye.map((v) => v / far) as V3;
  return { about: id, eye_dir: e, eye_m: far, up, fov_deg: (AIR_FOV * 180) / Math.PI, exposure: { mode: long ? "long" : "eye", ev: 0 }, keep: [0, 0, 1, 1], look: { dir }, frame: "still" };
}
/** Which way a card's camera looks: clockwise from north, and up. */
export function poseLook(p: Pose): { yaw: number; pitch: number } {
  const d = p.look && "dir" in p.look ? p.look.dir : (p.eye_dir.map((v) => -v) as V3);
  return { yaw: Math.atan2(d[0], d[1]), pitch: Math.asin(Math.max(-1, Math.min(1, d[2]))) };
}

/** A card's front: the same picture, drawn off screen. A string says why it cannot be. */
export async function photographHeld(o: { session: ViewSession; system: string; pose: Pose; seat: AirSeat; at_s: number; width: number; height: number; ratio?: number }): Promise<{ canvas: HTMLCanvasElement; ms: number; note: string } | string> {
  const t0 = performance.now();
  const { session, system, pose, seat } = o;
  const now = session.shipsAt ? await session.shipsAt({ at_s: o.at_s, system }) : null;
  const body = now?.ok ? now.ships.ships.find((s) => s.construct === pose.about && s.aloft?.held)?.with : undefined;
  if (!body) return "The craft it was taken of is not held there at the card's date.";
  const st = session.stack();
  const choices = shipChoices([], [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown as Parameters<typeof shipChoices>[1]);
  const [list, file] = await Promise.all([afloatIn(session, { system, body, since_present_s: o.at_s, choices }), readPartsFile()]);
  const x = list.find((q) => q.id === pose.about);
  if (!x?.held) return "The design of the craft it was taken of is not here.";
  const lat = Math.max(-80, Math.min(80, Math.round(x.lat_deg)));
  const sun = sunDirection(lat, seat.hour_deg, 0);
  const [air, held] = await Promise.all([session.weather({ want: "from_here", system, body, day: weatherDay(fromPresent(o.at_s)), lat, lon: 0 }), readHeld(session, body, x, sunHeight(sun), file ? stackPalette(file.palette, st.base) : null)]);
  if (!air.ok) return air.message;
  if (typeof held === "string") return held;
  const fh = readFromHere(air.data);
  if (!fh || !held.thing) return "It could not be drawn from what the kernel gave.";
  const station = Math.min(Math.max(seat.seat === "end" ? x.held.end_bar : x.p_bar, fh.levels[0]!.p_bar), fh.ends_bar);
  const mu0 = Math.max(0, sun[2]);
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [Math.round(o.width * (o.ratio ?? 1)), Math.round(o.height * (o.ratio ?? 1))];
  const view = { ...poseLook(pose), fov: (pose.fov_deg * Math.PI) / 180, sun, sun_radius: 0.001, exposure: pose.exposure.mode === "long" ? ("long" as const) : ("as-lit" as const) };
  const { openInsidePicture } = await import("../../../renderer/src/inside-picture.ts");
  const card = await openInsidePicture(canvas.width * canvas.height).catch(() => null);
  const g = canvas.getContext("2d")!;
  const paint = (clear: boolean) => paintHeld(g, { fh, table: skyTable(fh, station, mu0), mu0, view, station, x: held.thing!, seat: seat.seat, now: held.thing!.motion.at(seat.t_s), air: null, t_s: seat.t_s, layer: document.createElement("canvas"), clear }, canvas.width, canvas.height);
  // The card's air goes under what hangs in it, for the view as the hull leans; with none the processor draws it all.
  const sky = card && (await card.draw({ fh, p_bar: station, mu0, view: paint(true).seen, width: canvas.width, height: canvas.height }).catch(() => null));
  card?.dispose();
  if (sky) {
    g.globalCompositeOperation = "destination-over";
    g.drawImage(sky, 0, 0);
  } else paint(false);
  return { canvas, ms: performance.now() - t0, note: `${x.name}, held on her engines at ${sayNumber(x.p_bar, 2)} bar.` };
}

/** An arrival over a place on a world with no ground (UR7c): where the wheel came down to its air, and from where. */
export interface InTheAir extends Arrive {
  lat_deg: number;
  lon_deg: number;
}
