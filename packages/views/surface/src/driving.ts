// Driving a vehicle about a site (GV2): what it can do here, asked of the kernel for the ground under its wheels, and
// its motion between those limits, stepped by the ground's own frames (renderer drive.ts has the sums).
import { say, type Json, type LandingBuilt } from "../../../ui-contract/src/index.ts";
import { driveFigures, driveLimits, keepPath, rangeLeft, readWheelGround, startDrive, stepDrive, underWheels, wheelRow, wheelStand, type BuiltStand, type BuiltThing, type DriveFigures, type DriveKeys, type DriveLimits, type DriveReader, type DriveState, type PlacedPart } from "../../../renderer/src/index.ts";

export interface DriveSite {
  gravity: number;
  /** Air at the ground, kg/m³; 0 where there is none. */
  air_density: number;
  /** The drawn ground's height, m. */
  heightAt(x: number, y: number): number;
  blocked(x: number, y: number, z: number, heading: number): boolean;
  /** Is this the last of the ground made here? */
  edgeAt(x: number, y: number): boolean;
  /** How deep the loose ground lies, and whether what is under it is ice. */
  looseAt(x: number, y: number): number;
  iceAt(x: number, y: number): boolean;
}

/** Where a driven vehicle is, for a player's screen to show: metres east, north and up of the site, its heading clockwise from north and the ground's rise east and north under it. */
export interface DrivePose {
  id: string;
  at: [number, number, number];
  heading: number;
  slope: [number, number];
  seat?: boolean;
}

/** How quickly its floor follows the ground's lean, per second. */
const LEAN_PER_S = 8;

const HELD: Readonly<Record<DriveState["held"], string>> = {
  "": "",
  blocked: "Something is in the way.",
  steep: "Too steep for its wheels here.",
  side: "Any further and it goes over on its side.",
  empty: "Its store of energy is spent.",
};

/** One vehicle being driven. */
export class Drive {
  readonly id: string;
  readonly thing: BuiltThing;
  readonly figures: DriveFigures;
  readonly mass_kg: number;
  state: DriveState;
  /** Seconds, and metres east and north, from where it set out. */
  readonly path: [number, number, number][] = [];
  took_s = 0;
  #slope: [number, number];
  #last = { heading: 0 };
  #site: DriveSite;
  #reader: DriveReader;
  #limits = new Map<string, DriveLimits | string | null>();
  #now: DriveLimits;

  private constructor(o: { thing: BuiltThing; figures: DriveFigures; mass_kg: number; site: DriveSite; reader: DriveReader; faces_deg: number; first: [string, DriveLimits] }) {
    [this.id, this.thing, this.figures, this.mass_kg, this.#site, this.#reader] = [o.thing.id, o.thing, o.figures, o.mass_kg, o.site, o.reader];
    this.#limits.set(...o.first);
    this.#now = o.first[1];
    const [x, y] = o.thing.at_m;
    const u = underWheels(o.site, o.figures, x, y, (o.faces_deg * Math.PI) / 180);
    this.state = startDrive(x, y, u.z, o.faces_deg);
    this.#slope = slopeOf(u, this.state.heading);
    keepPath(this.path, this.state, 0, this.#last);
  }

  /** Take the wheel: its own design's figures and the kernel's answer for the ground it stands on; a sentence where it cannot be driven. */
  static async start(reader: DriveReader, o: { thing: BuiltThing; placed: readonly PlacedPart[]; mass_kg: number; site: DriveSite; faces_deg: number }): Promise<Drive | string> {
    const figures = driveFigures(o.placed);
    if (typeof figures === "string") return figures;
    const mass_kg = o.mass_kg + figures.load_kg;
    const row = rowAt(o.site, ...o.thing.at_m);
    const limits = await limitsOn(reader, figures, mass_kg, o.site, row, o.thing.id);
    if (typeof limits === "string") return limits;
    return new Drive({ ...o, reader, figures, mass_kg, first: [row, limits] });
  }

  /** What it can do on the ground it is on now. */
  get limits(): DriveLimits {
    return this.#now;
  }

  get moving(): boolean {
    const s = this.state;
    return Math.abs(s.speed) > 1e-3 || Math.abs(s.up) > 1e-3 || Math.abs(s.load - 1) > 1e-3 || Math.abs(s.steer) > 1e-3;
  }

  step(keys: DriveKeys, dt: number): void {
    const row = rowAt(this.#site, this.state.x, this.state.y);
    const known = this.#limits.get(row);
    if (known === undefined) {
      // Asked once for each kind of ground; the last answer holds until this one comes.
      this.#limits.set(row, null);
      void limitsOn(this.#reader, this.figures, this.mass_kg, this.#site, row, this.id).then((l) => this.#limits.set(row, l));
    } else if (known && typeof known === "object") this.#now = known;
    this.state = stepDrive(this.state, keys, this.figures, this.#now, this.mass_kg, this.#site, this.#site, dt);
    if (this.path.length > 1 || this.state.gone_m > 0) this.took_s += dt;
    if (keepPath(this.path, this.state, this.took_s, this.#last) && this.path.length > PATH_MOST) thin(this.path);
    const to = slopeOf(underWheels(this.#site, this.figures, this.state.x, this.state.y, this.state.heading), this.state.heading);
    // Its floor takes the ground's lean through its springs, and keeps its own in the air.
    const k = 1 - Math.exp(-LEAN_PER_S * Math.min(1, this.state.load) * dt);
    this.#slope = [this.#slope[0] + (to[0] - this.#slope[0]) * k, this.#slope[1] + (to[1] - this.#slope[1]) * k];
  }

  get pose(): DrivePose {
    const { x, y, z, heading } = this.state;
    return { id: this.id, at: [x, y, z], heading, slope: this.#slope };
  }

  /** The whole way it went, ended where it stands now. */
  end(): [number, number, number][] {
    const p = this.path.at(-1)!;
    if (Math.hypot(this.state.x - p[1], this.state.y - p[2]) > 0.05) this.path.push([Math.max(this.took_s, p[0] + 0.1), this.state.x, this.state.y]);
    return this.path;
  }

  /** Its speed, how far it has gone and how far it could still go, and what holds it. */
  words(): string {
    const { state: s, figures: f } = this;
    const m = (v: number) => say(v, "length", { class: "site" }, { sig: 2 }).text;
    const pace = say(Math.abs(s.speed), "speed", { class: "site" }, { sig: 2 }).text;
    const left = Number.isFinite(f.store_j) ? `, enough aboard for about ${m(rangeLeft(s, f, this.#now))} more` : "";
    return [`${pace}. ${s.gone_m >= 1 ? `${m(s.gone_m)} driven` : "Ready to go"}${left}.`, s.load === 0 ? "Off the ground." : s.held === "blocked" && this.#site.edgeAt(s.x, s.y) ? "The ground made here ends: get out and take off to go further." : HELD[s.held]].filter(Boolean).join(" ");
  }
}

/** Where a pose stands it. */
export const standOf = (t: BuiltThing, p: DrivePose): BuiltStand => wheelStand(t.model.wheels!, p.at, p.heading, p.slope);

/** Between two poses, for a screen that hears of them a few times a second. */
export function between(a: DrivePose, b: DrivePose, u: number): DrivePose {
  const k = Math.max(0, Math.min(1, u));
  const mix = (x: number, y: number) => x + (y - x) * k;
  const turn = ((b.heading - a.heading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return { ...b, at: [mix(a.at[0], b.at[0]), mix(a.at[1], b.at[1]), mix(a.at[2], b.at[2])], heading: a.heading + turn * k, slope: [mix(a.slope[0], b.slope[0]), mix(a.slope[1], b.slope[1])] };
}

/** The camera that goes with it: a few lengths behind and looking over it, or from its seat. `yaw` is anticlockwise from east. */
export function driveEye(t: BuiltThing, p: DrivePose, yaw: number, pitch: number, seat: boolean, heightAt: (x: number, y: number) => number): [number, number, number] {
  const [lo, hi] = t.model.bounds;
  const long = Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  if (seat) return [p.at[0], p.at[1], p.at[2] + Math.max(1.4, t.model.mesh.hull_bounds[1][2] - lo[2] + 0.3)];
  const back = 2 * long + 2;
  const [x, y] = [p.at[0] - Math.cos(yaw) * Math.cos(pitch) * back, p.at[1] - Math.sin(yaw) * Math.cos(pitch) * back];
  const z = p.at[2] + 0.6 * (hi[2] - lo[2]) - Math.sin(pitch) * back;
  return [x, y, Math.max(z, heightAt(x, y) + 0.5)];
}

/** Most points a drive keeps (the record's own cap is 1,024). */
const PATH_MOST = 1000;
/** Every second point let go, the ends kept: a very long drive keeps its shape, more coarsely. */
function thin(path: [number, number, number][]): void {
  const keep = path.filter((_, i) => i % 2 === 0 || i === path.length - 1);
  path.splice(0, path.length, ...keep);
}

const rowAt = (s: DriveSite, x: number, y: number): string => wheelRow({ loose_m: s.looseAt(x, y), airless: !(s.air_density > 0), ice: s.iceAt(x, y) });

function slopeOf(u: { along: number; across: number }, heading: number): [number, number] {
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  return [u.along * s + u.across * c, u.along * c - u.across * s];
}

async function limitsOn(k: DriveReader, f: DriveFigures, mass_kg: number, s: DriveSite, row: string, thing: string): Promise<DriveLimits | string> {
  const ground = await readWheelGround(k, row);
  return ground ? driveLimits(k, f, mass_kg, s, ground, thing) : "The data sheet does not say how wheels fare on this ground.";
}

/** The flight log piece a drive leaves: where it stands now, the way it went, and what that took. */
export function drovePiece(a: { from_s: number; body: string; way: readonly (readonly [number, number, number])[]; faces_deg: number; used_j: number; latLon(x: number, y: number): [number, number] }): Json {
  const round = (v: number, k: number) => Math.round(v * k) / k;
  const drove = a.way.map(([t, x, y]) => {
    const [la, lo] = a.latLon(x, y);
    return [round(t, 10), round(la, 1e7), round(lo, 1e7)];
  });
  const [, lat_deg, lon_deg] = drove.at(-1)!;
  return { from_s: a.from_s, mark: "authored", why: "driven there by hand", state: { kind: "landed", body: a.body, lat_deg, lon_deg, faces_deg: round(((a.faces_deg % 360) + 360) % 360, 10), drove, drove_mj: round(a.used_j / 1e6, 1e4) } } as Json;
}

