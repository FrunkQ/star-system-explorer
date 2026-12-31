// Driving a vehicle about a site (GV2): what it can do here, asked of the kernel for the ground under its wheels, and
// its motion between those limits, stepped by the ground's own frames (renderer drive.ts has the sums).
import { say, type GroundShape, type Json, type LandingBuilt } from "../../../ui-contract/src/index.ts";
import { canFly, driveFigures, flyFigures, flyLimits, flyTimeLeft, groundedWords, startFly, stepFly, driveLimits, keepPath, rangeLeft, readWheelGround, rutsShape, startDrive, stepDrive, trackShapes, underWheels, wheelRow, wheelStand, type BuiltStand, type BuiltThing, type DriveFigures, type DriveKeys, type FlyFigures, type FlyKeys, type FlyLimits, type FlyState, type DriveLimits, type DriveReader, type DriveState, type PlacedPart, type TrackPoint } from "../../../renderer/src/index.ts";

export interface DriveSite {
  gravity: number;
  /** Air at the ground, kg/m³ and Pa; 0 where there is none. */
  air_density: number;
  air_pressure: number;
  /** The drawn ground's height, m. */
  heightAt(x: number, y: number): number;
  blocked(x: number, y: number, z: number, heading: number): boolean;
  /** Whether what stands there is as high as one flying with its feet at `z`. */
  inAir(x: number, y: number, z: number, heading: number): boolean;
  /** Whether a craft could be set down there. */
  lands(x: number, y: number): boolean;
  /** Is this the last of the ground made here? */
  edgeAt(x: number, y: number): boolean;
  /** How deep the loose ground lies, and whether what is under it is ice. */
  looseAt(x: number, y: number): number;
  iceAt(x: number, y: number): boolean;
  /** A place on the drawn ground as [lat_deg, lon_deg]. */
  spotAt(x: number, y: number): [number, number];
}

/** Where a driven vehicle is, for a player's screen to show: metres east, north and up of the site, its heading clockwise from north and the ground's rise east and north under it. */
export interface DrivePose {
  id: string;
  at: [number, number, number];
  heading: number;
  slope: [number, number];
  seat?: boolean;
  /** It is in the air: its blades turn, or its wings beat. */
  aloft?: boolean;
}

/** How quickly its floor follows the ground's lean, per second. */
const LEAN_PER_S = 8;

const HELD: Readonly<Record<DriveState["held"], string>> = {
  "": "",
  blocked: "Something is in the way.",
  steep: "Too steep for its wheels here.",
  side: "Any further and it goes over on its side.",
  empty: "Its store of energy is spent.",
  thin: "It cannot leave the ground here.",
  wet: "It cannot stand down there: find firm, level ground.",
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
  /** The way its wheels went, closer kept than the log's, with how deep they sank on each run. */
  readonly track: TrackPoint[] = [];
  #trackHeading = 0;
  /** Where it left the ground, while it is off it. */
  #left: { x: number; y: number; row: string } | null = null;
  /** The ruts it has left so far, for the ground to show behind it. */
  ruts: readonly GroundShape[] = [];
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
    this.track.push({ x, y, rut_m: 0 });
    this.#trackHeading = this.state.heading;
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
    this.#leave(row);
    const to = slopeOf(underWheels(this.#site, this.figures, this.state.x, this.state.y, this.state.heading), this.state.heading);
    // Its floor takes the ground's lean through its springs, and keeps its own in the air.
    const k = 1 - Math.exp(-LEAN_PER_S * Math.min(1, this.state.load) * dt);
    this.#slope = [this.#slope[0] + (to[0] - this.#slope[0]) * k, this.#slope[1] + (to[1] - this.#slope[1]) * k];
  }

  /**
   * The ruts it leaves. They last only where nothing would wear them: loose ground under no air (an airless world has no
   * liquid either). On rock, under air or off the ground it leaves none.
   */
  #leave(row: string, end = false): void {
    const s = this.state;
    const up = this.#left;
    if (s.load === 0 && !end) return void (this.#left ??= { x: s.x, y: s.y, row });
    if (up) {
      // Off its wheels for less than one goes across, its ruts run on; for more, they stop where it left the ground.
      this.#left = null;
      if (Math.hypot(s.x - up.x, s.y - up.y) > this.figures.wheel_width) (this.#lay(up, up.row), this.track.push({ x: s.x, y: s.y, rut_m: 0 }));
    }
    const p = this.track.at(-1)!;
    const gone = Math.hypot(s.x - p.x, s.y - p.y);
    if (gone < (end ? 0.05 : TRACK_LEAST_M) || (!end && gone < TRACK_MOST_M && Math.abs(s.heading - this.#trackHeading) < TRACK_TURN)) return;
    this.#lay(s, row);
    this.#trackHeading = s.heading;
  }

  /** One more straight run of them, from the last point to here. */
  #lay(s: { x: number; y: number }, row: string): void {
    const p = this.track.at(-1)!;
    const rut_m = row === AIRLESS_LOOSE ? this.#now.sinkage : 0;
    this.track.push({ x: s.x, y: s.y, rut_m });
    const one = rutsShape([this.#site.spotAt(p.x, p.y), this.#site.spotAt(s.x, s.y)], this.figures, rut_m);
    if (one) this.ruts = [...this.ruts, one];
    if (this.track.length > TRACK_POINTS) thin(this.track);
  }

  /** Every rut of the drive as the groundworks to keep, few and long. */
  leaves(): GroundShape[] {
    this.#leave(rowAt(this.#site, this.state.x, this.state.y), true);
    return trackShapes(this.track, this.figures, (x, y) => this.#site.spotAt(x, y));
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
    return [`${pace}. ${s.gone_m >= 0.1 ? `${m(s.gone_m)} driven` : "Ready to go"}${left}.`, s.load === 0 ? "Off the ground." : s.held === "blocked" && this.#site.edgeAt(s.x, s.y) ? "The ground ahead is still being made." : HELD[s.held]].filter(Boolean).join(" ");
  }
}

/** How long it can still fly, as one says it. */
export const spanWords = (s: number): string => (s < 90 ? `${Math.round(s / 5) * 5} seconds` : s < 7200 ? `${Math.round(s / 60)} minutes` : s < 172800 ? `${Math.round(s / 3600)} hours` : `${Math.round(s / 86400)} days`);

/** What a screen needs of whatever is driven or flown. */
export type Ride = Drive | Flight;

/** Metres round it that a flight's camera keeps, whatever its size. */
const FLIGHT_POINTS_M = 15;

/** One small craft being flown (GV3): the same hand, the same log, and a height as well. */
export class Flight {
  readonly id: string;
  readonly thing: BuiltThing;
  readonly figures: FlyFigures;
  readonly mass_kg: number;
  readonly limits: FlyLimits;
  state: FlyState;
  readonly path: [number, number, number][] = [];
  /** Its height over the ground at each point of its path, m. */
  readonly ups: number[] = [];
  took_s = 0;
  /** A craft in the air leaves no ruts. */
  readonly ruts: readonly GroundShape[] = [];
  readonly track: TrackPoint[] = [];
  readonly why: string;
  /** It is asked to come down where it is, by whoever wants to get out. */
  settling = false;
  #slope: [number, number] = [0, 0];
  #last = 0;
  #site: DriveSite;

  private constructor(o: { thing: BuiltThing; figures: FlyFigures; mass_kg: number; site: DriveSite; limits: FlyLimits; faces_deg: number }) {
    [this.id, this.thing, this.figures, this.mass_kg, this.#site, this.limits] = [o.thing.id, o.thing, o.figures, o.mass_kg, o.site, o.limits];
    const [x, y] = o.thing.at_m;
    this.state = startFly(x, y, o.site.heightAt(x, y), o.faces_deg);
    this.why = groundedWords(o.figures, o.limits, o.site);
    this.#keep(true);
    this.#lie(1);
  }

  static async start(reader: DriveReader, o: { thing: BuiltThing; figures: FlyFigures; mass_kg: number; site: DriveSite; faces_deg: number }): Promise<Flight | string> {
    const mass_kg = o.mass_kg + o.figures.load_kg + o.figures.fuel_kg;
    const { gravity, air_density, air_pressure } = o.site;
    const limits = await flyLimits(reader, o.figures, mass_kg, { gravity, air_density, air_pressure }, o.thing.id);
    return typeof limits === "string" ? limits : new Flight({ ...o, mass_kg, limits });
  }

  get moving(): boolean {
    return this.state.aloft;
  }

  step(keys: DriveKeys & { rise?: number }, dt: number): void {
    const asked: FlyKeys = this.settling ? { go: 0, turn: 0, brake: true, rise: -1 } : { ...keys, rise: keys.rise ?? 0 };
    const s = this.#site;
    this.state = stepFly(this.state, asked, this.figures, this.limits, this.mass_kg, s, { heightAt: (x, y) => s.heightAt(x, y), blocked: (x, y, z, h) => s.inAir(x, y, z, h), lands: (x, y) => s.lands(x, y) }, dt);
    if (this.path.length > 1 || this.state.aloft) this.took_s += dt;
    this.#keep(false);
    this.#lie(dt);
  }

  get #up(): number {
    return Math.max(0, this.state.z - this.#site.heightAt(this.state.x, this.state.y));
  }

  #keep(always: boolean): void {
    const [s, p, up] = [this.state, this.path.at(-1), this.#up];
    if (p && !always) {
      const gone = Math.hypot(s.x - p[1], s.y - p[2]);
      const rose = Math.abs(up - this.ups.at(-1)!);
      if (this.took_s - p[0] < 0.2 || (gone < 1 && rose < 1)) return;
      if (gone < FLIGHT_POINTS_M && rose < 3 && Math.abs(s.heading - this.#last) < 0.12) return;
    }
    this.path.push([this.took_s, s.x, s.y]);
    this.ups.push(up);
    this.#last = s.heading;
    if (this.path.length > PATH_MOST) (thin(this.path), thin(this.ups));
  }

  /** On the ground it lies as the ground does; in the air as it leans. */
  #lie(dt: number): void {
    const { x, y, heading, aloft, lean } = this.state;
    let u = { along: lean.along, across: lean.across };
    if (!aloft) {
      const r = 1;
      const [s, c] = [Math.sin(heading), Math.cos(heading)];
      const at = (a: number, b: number) => this.#site.heightAt(x + a * s + b * c, y + a * c - b * s);
      u = { along: (at(r, 0) - at(-r, 0)) / (2 * r), across: (at(0, r) - at(0, -r)) / (2 * r) };
    }
    const to = slopeOf(u, heading);
    const k = aloft ? 1 : 1 - Math.exp(-LEAN_PER_S * dt);
    this.#slope = [this.#slope[0] + (to[0] - this.#slope[0]) * k, this.#slope[1] + (to[1] - this.#slope[1]) * k];
  }

  leaves(): GroundShape[] {
    return [];
  }

  get pose(): DrivePose {
    const { x, y, z, heading, aloft } = this.state;
    return { id: this.id, at: [x, y, z], heading, slope: this.#slope, ...(aloft ? { aloft: true } : {}) };
  }

  end(): [number, number, number][] {
    const p = this.path.at(-1)!;
    if (Math.hypot(this.state.x - p[1], this.state.y - p[2]) > 0.05 || this.ups.at(-1)! > 0) {
      this.path.push([Math.max(this.took_s, p[0] + 0.1), this.state.x, this.state.y]);
      this.ups.push(0);
    }
    return this.path;
  }

  words(): string {
    const { state: s, figures: f, limits: l } = this;
    const m = (v: number) => say(v, "length", { class: "site" }, { sig: 2 }).text;
    if (!canFly(l)) return this.why;
    const left = flyTimeLeft(s, f, l);
    const time = Number.isFinite(left) ? ` Enough left for about ${spanWords(left)}.` : "";
    if (!s.aloft) return `Ready to fly: hold Up to leave the ground.${time}`;
    const pace = say(Math.abs(s.speed), "speed", { class: "site" }, { sig: 2 }).text;
    const why = s.held === "blocked" && this.#site.edgeAt(s.x, s.y) ? "The ground ahead is still being made." : s.held === "empty" ? "Its store is almost spent: it is coming down." : HELD[s.held];
    return [`${m(this.#up)} up, ${pace}, ${m(s.gone_m)} flown.${time}`, why].filter(Boolean).join(" ");
  }
}

/** Take a thing's controls, whichever way it goes; a sentence where it goes nowhere. */
export async function takeControls(reader: DriveReader, o: { thing: BuiltThing; placed: readonly PlacedPart[]; mass_kg: number; site: DriveSite; faces_deg: number }): Promise<Ride | string> {
  const figures = flyFigures(o.placed);
  return figures ? Flight.start(reader, { ...o, figures }) : Drive.start(reader, o);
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

/** The row the wheels run on where ruts last (`wheelRow`): loose ground no air has ever moved. */
const AIRLESS_LOOSE = wheelRow({ loose_m: Infinity, airless: true, ice: false });
/** A track is laid after it has gone this far, at once where it has turned this much since, radians. */
const TRACK_LEAST_M = 1;
const TRACK_MOST_M = 3;
const TRACK_TURN = 0.03;
/** Most points of a track kept: about 12 km of it. */
const TRACK_POINTS = 4000;
/** Most points a drive keeps (the record's own cap is 1,024). */
const PATH_MOST = 1000;
/** Every second point let go, the ends kept: a very long drive keeps its shape, more coarsely. */
function thin<P>(path: P[]): void {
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

/** A thing players are not shown is given away by tracks that go by this near it, m. */
const SECRET_NEAR_M = 250;
/** The drive as players' screens are told of it: a vehicle only the game master knows of is never named to them. */
export const toldDrive = (at: DrivePose | null, standing: readonly { id: string; gm_only?: boolean }[]): { drive?: DrivePose } => (at && !standing.find((b) => b.id === at.id)?.gm_only ? { drive: at } : {});

/** What the tracks of a drive are made for, so that players have them once they know of it: the vehicle, or the hidden thing the way goes nearest to. */
export function tracksFor(vehicle: string, way: readonly { x: number; y: number }[], here: readonly { id: string; at_m: readonly [number, number]; hidden: boolean }[]): string {
  if (here.some((t) => t.id === vehicle && t.hidden)) return vehicle;
  const by = here
    .filter((t) => t.hidden)
    .map((t) => ({ id: t.id, off: Math.min(...way.map((p) => Math.hypot(p.x - t.at_m[0], p.y - t.at_m[1]))) }))
    .filter((t) => t.off < SECRET_NEAR_M)
    .sort((a, b) => a.off - b.off)[0];
  return by?.id ?? vehicle;
}

/** The flight log piece a drive leaves: where it stands now, the way it went, and what that took. */
export function drovePiece(a: { from_s: number; body: string; way: readonly (readonly [number, number, number])[]; up_m?: readonly number[]; faces_deg: number; used_j: number; latLon(x: number, y: number): [number, number] }): Json {
  const round = (v: number, k: number) => Math.round(v * k) / k;
  const drove = a.way.map(([t, x, y]) => {
    const [la, lo] = a.latLon(x, y);
    return [round(t, 10), round(la, 1e7), round(lo, 1e7)];
  });
  const [, lat_deg, lon_deg] = drove.at(-1)!;
  return { from_s: a.from_s, mark: "authored", why: a.up_m ? "flown there by hand" : "driven there by hand", state: { kind: "landed", body: a.body, lat_deg, lon_deg, faces_deg: round(((a.faces_deg % 360) + 360) % 360, 10), drove, ...(a.up_m ? { flew_m: a.up_m.map((v) => round(Math.max(0, v), 10)) } : {}), drove_mj: round(a.used_j / 1e6, 1e4) } } as Json;
}
