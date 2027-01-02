// The view from inside a world's air with what is there (BM4, DV1): the models of what floats, flies and is docked there,
// and the picture painted for a card (a still) from the same parts the moving view uses.
import { bellyShip, builtModel, drawGlares, drawHung, drawInside, levelAt, nameInk, readFromHere, skyTable, standOff, sunDirection, type BuildRecipe, type BuiltModel, type FromHere, type Hung, type InsideView, type NameInk } from "../../../renderer/src/index.ts";
import { dropInk, fallsPast, strokesPast } from "../../../renderer/src/from-here.ts";
import { fromPresent, readPartsFile, sayNumber, shipChoices, stackPalette, weatherDay, type AirSeat, type PartsPalette, type Pose, type ViewSession } from "../../../ui-contract/src/index.ts";
import { berth, drawnGoing, drawnThere, flown, stationOn, type Flyer } from "./air-going.ts";
import { afloatIn, type Afloat } from "./built-here.ts";
import { poseLook } from "./held-read.ts";

/** The models of what is in the air, each built once. */
export class AirCast {
  readonly #models = new Map<string, BuiltModel | null>();
  readonly #flyers = new Map<string, Flyer | null>();
  readonly #names = new Map<BuiltModel, NameInk>();
  palette: PartsPalette | null = null;

  #key(x: Pick<Afloat, "id" | "model">): string {
    return `${x.id} ${JSON.stringify(x.model?.build ?? null)}`;
  }
  model(x: Pick<Afloat, "id" | "model">): BuiltModel | null {
    const key = this.#key(x);
    if (!this.#models.has(key)) this.#models.set(key, x.model?.build && this.palette ? builtModel(x.model.build as unknown as BuildRecipe, this.palette, {}, 48) : null);
    return this.#models.get(key)!;
  }
  /** What a craft is drawn as in the air. */
  flyer(x: Pick<Afloat, "id" | "model" | "belly">): Flyer | null {
    const key = this.#key(x);
    if (!this.#flyers.has(key)) {
      const belly = x.belly && x.model?.build && this.palette ? bellyShip(x.model.build as unknown as BuildRecipe, x.belly, this.palette, 20) : null;
      const tail = belly ? null : this.model(x);
      this.#flyers.set(key, belly || tail ? { belly, tail } : null);
    }
    return this.#flyers.get(key)!;
  }
  #name(m: BuiltModel): NameInk | null {
    const l = m.lettered;
    if (!l) return null;
    if (!this.#names.has(m)) this.#names.set(m, nameInk(l.host, l.name, l.on));
    return this.#names.get(m)!;
  }

  /** What is drawn with the eye beside `x`, at the pressure `p_bar`: itself, its station or what is docked with it. `t_s`: how far along its way it is. */
  beside(fh: FromHere, x: Afloat, list: readonly Afloat[], p_bar: number, t_s: number): Hung[] {
    const over_m = levelAt(fh, x.p_bar).z_m - levelAt(fh, p_bar).z_m;
    if (x.goes) {
      const craft = this.flyer(x);
      const to = x.goes.to ? list.find((q) => q.id === x.goes!.to) : undefined;
      const model = to && this.model(to);
      return craft ? drawnGoing({ fh, way: x.goes, t_s, craft, station: to && model ? { model, z_m: to.z_m } : null }) : [];
    }
    if (x.stays) {
      const craft = this.flyer(x);
      return craft ? drawnThere(craft, over_m) : [];
    }
    const model = this.model(x);
    if (!model) return [];
    // Its middle rides at its level: seen from over or under it while the eye is on its way.
    const [e, n, foot] = standOff(model);
    const at = [e, n, foot + over_m] as const;
    const docked = (x.docked ?? []).flatMap((d, i) => {
      const craft = this.flyer(d);
      const b = craft && berth(model, craft, i);
      return craft && b ? [flown(craft, [at[0] + b[0], at[1] + b[1], at[2] + b[2]])] : [];
    });
    return [{ model, name: this.#name(model), at }, ...docked];
  }
}

/** The steps a soft stroke is laid in, widest first, as shares of its width and length. */
const SOFT = [1.3, 1.05, 0.8, 0.55, 0.3];
/** Drops, flakes or stones going past the eye, over a picture already painted. */
export function drawFalls(g: CanvasRenderingContext2D, past: NonNullable<ReturnType<typeof fallsPast>>, ink: string, view: Pick<InsideView, "yaw" | "pitch" | "fov">, t_s: number, w: number, h: number): void {
  g.save();
  [g.strokeStyle, g.lineCap] = [ink, "round"];
  for (const s of strokesPast(past, view, t_s, w, h)) {
    // Out of focus and moving, it is thickest down its middle and thins to its sides and ends, never an even rod.
    for (const k of s.wide < 2.5 ? [1] : SOFT) {
      const [mx, my] = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
      [g.globalAlpha, g.lineWidth] = [s.wide < 2.5 ? s.shows : (1.6 * s.shows) / SOFT.length, s.wide * k];
      g.beginPath();
      g.moveTo(mx + (s.a[0] - mx) * k, my + (s.a[1] - my) * k);
      g.lineTo(mx + (s.b[0] - mx) * k, my + (s.b[1] - my) * k);
      g.stroke();
    }
  }
  g.restore();
}
export const inkOf = (rgb: readonly number[]): string => `rgb(${rgb.map(Math.round).join()})`;

/**
 * The view from inside the air as a card's camera: about what it is beside, its eye where the view stands off from it, or,
 * with nothing there, about the world itself, when the card's seat says how deep and where (`AirSeat.bar`).
 */
export function airPose(about: string, away: readonly [number, number, number] | null, yaw: number, pitch: number, long: boolean, fov: number): Pose {
  const dir: [number, number, number] = [Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const up: [number, number, number] = [-Math.sin(yaw) * Math.sin(pitch), -Math.cos(yaw) * Math.sin(pitch), Math.cos(pitch)];
  const eye = away ? away.map((v) => -v) : [0, 0, 1];
  const far = Math.hypot(...eye);
  // A camera's up may not lie along the way to its eye: with nothing there any way will do, so one square to it is taken.
  const out = away ? eye.map((v) => v / far) : dir.map((v) => -v);
  return { about, eye_dir: out as [number, number, number], eye_m: far, up, fov_deg: (fov * 180) / Math.PI, exposure: { mode: long ? "long" : "eye", ev: 0 }, keep: [0, 0, 1, 1], look: { dir }, frame: "still" };
}

/** A card's front from inside the air, drawn off screen. A string says why it cannot be. */
export async function photographAir(o: { session: ViewSession; system: string; world: string; pose: Pose; seat: AirSeat; at_s: number; width: number; height: number; ratio?: number }): Promise<{ canvas: HTMLCanvasElement; ms: number; note: string } | string> {
  const t0 = performance.now();
  const { session, system, world, pose, seat } = o;
  const st = session.stack();
  const choices = shipChoices([], [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown as Parameters<typeof shipChoices>[1]);
  const [list, file] = await Promise.all([afloatIn(session, { system, body: world, since_present_s: o.at_s, choices }), readPartsFile()]);
  const x = pose.about === world ? undefined : list.find((q) => q.id === pose.about);
  if (!x && pose.about !== world) return "What it was taken of is not in that air at the card's date.";
  const lat = Math.max(-80, Math.min(80, Math.round(seat.lat_deg ?? x?.lat_deg ?? 5)));
  const air = await session.weather({ want: "from_here", system, body: world, day: weatherDay(fromPresent(o.at_s)), lat, lon: 0 });
  if (!air.ok) return air.message;
  const fh = readFromHere(air.data);
  if (!fh) return "It could not be drawn from what the kernel gave.";
  const t_s = x?.goes?.gone_s ?? 0;
  const asked = x?.goes ? stationOn(fh, x.goes, t_s).p_bar : (seat.bar ?? x?.p_bar);
  if (asked === undefined) return "It does not say how deep it was taken.";
  const station = Math.min(Math.max(asked, fh.levels[0]!.p_bar), fh.ends_bar);
  const sun = sunDirection(lat, seat.hour_deg, 0);
  const mu0 = Math.max(0, sun[2]);
  const exposure = pose.exposure.mode === "long" ? ("long" as const) : ("as-lit" as const);
  const view = { ...poseLook(pose), fov: (pose.fov_deg * Math.PI) / 180, sun, sun_radius: 0.001, exposure };
  const canvas = document.createElement("canvas");
  const [w, h] = [Math.round(o.width * (o.ratio ?? 1)), Math.round(o.height * (o.ratio ?? 1))];
  [canvas.width, canvas.height] = [w, h];
  const g = canvas.getContext("2d")!;
  const img = g.createImageData(w, h);
  drawInside(fh, skyTable(fh, station, mu0), view, w, h, img.data);
  const cast = new AirCast();
  cast.palette = file ? stackPalette(file.palette, st.base) : null;
  const lamps = x ? drawHung(fh, station, mu0, view, cast.beside(fh, x, list, station, t_s), w, h, img.data).lamps : [];
  g.putImageData(img, 0, 0);
  const past = fallsPast(fh, station);
  if (past) drawFalls(g, past, inkOf(dropInk(fh, station, mu0, exposure)), view, seat.t_s, w, h);
  drawGlares(g, lamps, h, null);
  return { canvas, ms: performance.now() - t0, note: `${x ? `${x.name}, ` : ""}${sayNumber(station, 2)} bar down in the air.` };
}
