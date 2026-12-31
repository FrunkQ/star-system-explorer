// A postcard of a flight shows the flight: its whole route, framed to fill the picture, with each world it calls at drawn
// where that world was on the day, named and dated, and the craft itself in the foreground. Any card with a `route` can
// have one: a pack's mission, a campaign's ship. Every place is the kernel's (`flight_track`, `ships_at`, `orbits_at`), in
// true proportion; worlds are drawn larger than they are, or none would be seen. Presentation only.
import { fromPresent, missionOf, readPartsFile, readShipsFile, heldFiles, skyStore, placedAt, epochSecond, motionsFrom, periodsFrom, MOTION_STEP_S, type Json, type SceneSubject, type SystemScene, type Track, type ViewContext, constant } from "../../../ui-contract/src/index.ts";
import { craftModel, everyPart, paintSpaceBehind, photographCraft, readLooks, spaceModel, type SkinSpec } from "../../../renderer/src/index.ts";
import { photographView } from "../../../views/system-chart/src/index.ts";
import { readTrueWorld } from "../../../views/body/src/true-store.ts";
import { heldRoll } from "../rollcall/feed.ts";
import { DAY_S } from "../../../chart-grammar/src/index.ts";
import { readNear, type LogPiece, type NearRoute } from "./route-near.ts";
import { ballSeen, frameRoute, orbitPath, roundTo, type Box, type RouteCamera, type V3 } from "./route-frame.ts";

const AU = constant("au");
const R_EARTH = constant("R_earth_mean");
/** The source the flight's log is held under while its card is drawn, and the name it is given there: the charts may be
 * holding the same craft for the date they show, and two of one name on a chart is a fault. */
const HELD_AS = "postcard";
/** Points along the route, and places asked for one by one where the kernel gives no track (round a world). */
const TRACK_POINTS = 160;
const ASKED_POINTS = 48;
/** Room round the craft in its own picture, times its reach. */
const CRAFT_ROOM = 1.45;
/** Longest to wait for the sky behind it. */
const SKY_WAIT_MS = 30000;
const BRIGHT_MAG = 5;
/** Longest to wait for its worlds' faces. */
const FACES_WAIT_MS = 180000;

export interface RouteAsk {
  ctx: ViewContext;
  scene: SystemScene;
  route: { ship: string; from_s?: number; to_s?: number };
  width: number;
  height: number;
  onProgress?: (words: string) => void;
}
export interface RoutePhoto {
  canvas: HTMLCanvasElement;
  ms: number;
  note: string;
}

interface Stop {
  body: SceneSubject;
  /** A world the flight's log names and this map has not got (Dawn's Vesta): a dot and its name. */
  unmapped?: true;
  at_s: number;
  /** What is written under its name, where the month it was there is not enough. */
  days?: string;
  /** Where the world was then, from the star. */
  at: V3;
}
interface Leg {
  from_s: number;
  to_s: number;
  points: V3[];
}

const len = (v: V3) => Math.hypot(v[0], v[1], v[2]);
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v: V3): V3 => {
  const l = len(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const num = (s: SceneSubject, field: string) => {
  const v = s.facts.find((f) => f.field === field)?.value;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};
const radiusOf = (s: SceneSubject) => (num(s, "radius_earth") ?? 0) * R_EARTH;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const dayWords = (at_s: number) => {
  const d = new Date(J2000_MS + at_s * 1000);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
/** The days a short flight was somewhere: "16 Jul 1969", "19 to 22 Jul 1969". */
const daysWords = (from_s: number, to_s: number) => {
  const [a, b] = [from_s, to_s].map((t) => new Date(J2000_MS + t * 1000)) as [Date, Date];
  const [day, month] = [(d: Date) => d.getUTCDate(), (d: Date) => MONTHS[d.getUTCMonth()]!];
  if (a.toDateString() === b.toDateString()) return `${day(b)} ${month(b)} ${b.getUTCFullYear()}`;
  return `${day(a)}${month(a) === month(b) ? "" : ` ${month(a)}`} to ${day(b)} ${month(b)} ${b.getUTCFullYear()}`;
};

/** The flight's log from a pack of this campaign, when it is a pack's craft; the campaign's own the kernel has already. */
async function packLog(ctx: ViewContext, ship: string): Promise<Json | null> {
  const roll = heldRoll(ctx.session.stack().base);
  const rows = ((await roll?.read("logs/index.json")) as { logs?: { construct: string; path: string }[] } | null)?.logs;
  const row = rows?.find((r) => r.construct === ship);
  return row && roll ? await roll.read(`logs/${row.path}`) : null;
}

async function readTrack(o: RouteAsk): Promise<Track | string> {
  const { scene, route } = o;
  const s = o.ctx.session;
  if (!s.flightTrack || !s.shipsAt) return "This seat cannot read a flight's route.";
  const [from_s, to_s] = [route.from_s, route.to_s];
  const t = await s.flightTrack({ construct: route.ship, at_s: to_s ?? 0, ...(from_s !== undefined ? { from_s } : {}), ...(to_s !== undefined ? { to_s } : {}), all: true, points: TRACK_POINTS, system: scene.system });
  return t.ok ? t.track : `Its route could not be read: ${t.message}`;
}

/** The route's legs and the worlds it calls at, all from the kernel. */
async function readRoute(o: RouteAsk, track: Track, pieces: readonly LogPiece[] | undefined): Promise<{ legs: Leg[]; stops: Stop[] } | string> {
  const { ctx, scene, route } = o;
  const s = ctx.session;
  const [from_s, to_s] = [route.from_s, route.to_s];
  const [a, b] = [from_s ?? track.from_s, to_s ?? track.to_s];
  const legs: Leg[] = track.runs.filter((r) => r.recorded && r.points.length > 1).map((r) => ({ from_s: r.from_s, to_s: r.to_s, points: r.points.map((p) => p.r_m) }));
  // Where the kernel draws no track (round a world), its places are asked one by one.
  const free: [number, number][] = [];
  let upTo = a;
  for (const l of [...legs].sort((x, y) => x.from_s - y.from_s)) {
    if (l.from_s - upTo > (b - a) / 50) free.push([upTo, l.from_s]);
    upTo = Math.max(upTo, l.to_s);
  }
  if (b - upTo > (b - a) / 50) free.push([upTo, b]);
  for (const [x, y] of free) {
    const n = Math.max(4, Math.round((ASKED_POINTS * (y - x)) / (b - a)));
    const got: { t: number; r: V3 }[] = [];
    for (let i = 0; i <= n; i++) {
      const t = Math.round(x + ((y - x) * i) / n);
      const r = await s.shipsAt!({ at_s: t, system: scene.system });
      const me = r.ok ? r.ships.ships.find((q) => q.construct === route.ship) : undefined;
      if (me) got.push({ t, r: me.r_m });
    }
    if (got.length > 1) legs.push({ from_s: got[0]!.t, to_s: got.at(-1)!.t, points: got.map((q) => q.r) });
  }
  if (!legs.length) return "The kernel has no path for this flight.";
  legs.sort((x, y) => x.from_s - y.from_s);
  // The worlds it calls at: those it is beside where a leg starts or ends.
  const star = scene.subjects.find((q) => !q.orbit && q.kind === "star")?.address;
  const worlds = scene.subjects.filter((q) => q.orbit && (!q.parent || q.parent === star) && radiusOf(q) > 0);
  const stops: Stop[] = [];
  // A leg read place by place starts and ends between places: its date is the log's own event nearest to that end.
  const dated = (at_s: number, slack: number) => track.marks.filter((m) => Math.abs(m.at_s - at_s) <= slack).sort((x, y) => Math.abs(x.at_s - at_s) - Math.abs(y.at_s - at_s))[0]?.at_s ?? at_s;
  // Where the log only takes a new reading of the same way round the star, a world that happens to be near is not
  // called at (Dawn a year behind Ceres), unless something is logged there.
  const roundStar = (p: LogPiece | undefined) => p?.state.kind === "orbit" && !/\/body:/.test(p.state.around ?? "");
  const readingOnly = (at_s: number, slack: number) => {
    const next = pieces?.findIndex((p) => Math.abs(p.from_s - at_s) <= Math.max(60, slack)) ?? -1;
    return next > 0 && roundStar(pieces![next]) && roundStar(pieces![next - 1]) && !track.marks.some((m) => Math.abs(m.at_s - at_s) <= Math.max(DAY_S, slack));
  };
  const beside = async (end_s: number, slack: number, r: V3) => {
    if (readingOnly(end_s, slack)) return;
    const at_s = dated(end_s, slack);
    const got = await s.orbitsAt(scene.system, [fromPresent(end_s), fromPresent(at_s)]);
    if (!got.ok) return;
    let best: { d: number; stop: Stop } | null = null;
    for (const w of worlds) {
      const [then, at] = got.bodies.find((q) => q.address === w.address)?.at?.map((x) => x.r_m) ?? [];
      if (!then || !at) continue;
      const d = len(sub(then, r)) / len(then);
      if (d < 0.05 && (!best || d < best.d)) best = { d, stop: { body: w, at_s, at } };
    }
    const last = stops.at(-1);
    if (best && !(last && last.body === best.stop.body && Math.abs(last.at_s - at_s) < 30 * DAY_S)) stops.push(best.stop);
  };
  for (const l of legs) {
    const slack = (l.to_s - l.from_s) / (l.points.length - 1);
    await beside(l.from_s, slack, l.points[0]!);
    await beside(l.to_s, slack, l.points.at(-1)!);
  }
  // A stay at a world this map has not got has no place of its own: it went round the star with that world from where
  // it came to where it left, so the way between is drawn at a steady turn, and the world named where it came.
  const joins: Leg[] = [];
  for (const [i, l] of legs.entries()) {
    const next = legs[i + 1];
    if (!next || next.from_s - l.to_s < DAY_S) continue;
    const stay = pieces?.find((p) => p.state.around && p.from_s < next.from_s && (p.to_s ?? Infinity) > l.to_s)?.state.around;
    const id = stay && /\/body:([^/]+)$/.exec(stay)?.[1];
    if (!id || worlds.some((w) => w.address.endsWith(`/body:${id}`))) continue;
    joins.push({ from_s: l.to_s, to_s: next.from_s, points: roundTo(l.points.at(-1)!, next.points[0]!) });
    stops.push({ body: { address: stay, label: id[0]!.toUpperCase() + id.slice(1), kind: "body", facts: [] } as unknown as SceneSubject, unmapped: true, at_s: l.to_s, at: l.points.at(-1)! });
  }
  legs.push(...joins);
  legs.sort((x, y) => x.from_s - y.from_s);
  stops.sort((x, y) => x.at_s - y.at_s);
  return { legs, stops };
}

/** Each world's own face, read before it is drawn, or a slow device draws its plain stand-in. */
async function readFaces(o: RouteAsk, stops: readonly Stop[]): Promise<void> {
  const all = Promise.all([...new Set(stops.filter((q) => !q.unmapped).map((q) => q.body))].map((b) => readTrueWorld(o.ctx, o.scene.system, b.address, b.label).catch(() => undefined)));
  await Promise.race([all, new Promise((r) => setTimeout(r, FACES_WAIT_MS))]);
}

/** One world as True draws it, cut out: from the map's own side, turned towards its star where that side is dark. */
async function worldCut(o: RouteAsk, stop: Stop, back: V3, px: number, near?: { eye_m: number; sine: number }): Promise<{ canvas: HTMLCanvasElement; /** The world's own radius over half the cut's side. */ share: number }> {
  const { ctx, scene } = o;
  const R = radiusOf(stop.body);
  const ring = Math.max(0, ...scene.subjects.filter((q) => q.ring && q.parent === stop.body.address && (q.ring.tau ?? 0) > 0.05).map((q) => q.ring!.outer_m));
  const reach = Math.max(R, ring);
  const sun = unit([-stop.at[0], -stop.at[1], -stop.at[2]]);
  let eye = back;
  for (let i = 0; i < 12 && !near && dot(eye, sun) < 0.45; i++) eye = unit([eye[0] + sun[0] * 0.25, eye[1] + sun[1] * 0.25, eye[2] + sun[2] * 0.25]);
  // One the route goes round is seen from the map's own eye, its horizon where the map has it.
  const fov = near ? (Math.atan(Math.tan(Math.asin(near.sine)) / 0.92) * 360) / Math.PI : 20;
  const share = near ? 0.92 : (0.92 * R) / reach;
  const eye_m = near ? near.eye_m : reach / 0.92 / Math.tan((fov * Math.PI) / 360);
  const up: V3 = Math.abs(eye[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1];
  const shot = await photographView({ ctx, scene, ships: { at_s: stop.at_s, ships: [], elsewhere: [], gathered: [], held_elsewhere: 0, notes: [] }, at_s: stop.at_s, pose: { about: stop.body.address, eye_dir: eye, eye_m, up, fov_deg: fov, exposure: { mode: "long", ev: 0 }, keep: [0, 0, 1, 1] }, view: { style: "true", hud: false, sky: false } as never, width: px, height: px, budget_ms: 20000, quiet_ms: near ? 2500 : 700, frames: 3, faces_as_read: !near });
  const g = shot.canvas.getContext("2d")!;
  const img = g.getImageData(0, 0, px, px);
  const d = img.data;
  // Black space goes clear; the world's own disc stays whole, its night side too.
  for (let y = 0; y < px; y++)
    for (let x = 0; x < px; x++) {
      const i = (y * px + x) * 4;
      const r = Math.hypot(x + 0.5 - px / 2, y + 0.5 - px / 2) / (px / 2);
      const lum = Math.max(d[i]!, d[i + 1]!, d[i + 2]!);
      const disc = Math.max(0, Math.min(1, ((share - r) * px) / 2));
      // Its moons and neighbours are left out: past its rings there is only space.
      d[i + 3] = r > 0.95 ? 0 : 255 * Math.max(disc, Math.min(1, lum / 60));
    }
  g.putImageData(img, 0, 0);
  return { canvas: shot.canvas, share };
}

/** The craft's own model on a clear canvas, when a pack has one for it. */
async function craftCut(o: RouteAsk, px: number, sun: V3): Promise<HTMLCanvasElement | null> {
  const packs = o.ctx.session.stack().base;
  let jcat: string | undefined;
  for (const p of packs) {
    const held = heldFiles(p);
    jcat = (held && missionOf((f) => held(f) as Json | null, o.route.ship)?.jcat) || jcat;
  }
  // What the flight itself is drawn as, or its craft in the catalogue.
  const made = craftModel(packs, o.route.ship) ?? (jcat ? craftModel(packs, jcat) : null);
  const [ships, file] = await Promise.all([readShipsFile(), readPartsFile()]);
  const styles = (ships?.ship_styles ?? {}) as Record<string, { skin: SkinSpec }>;
  const style = styles.spine ?? Object.values(styles)[0];
  if (!made || !style || !file) return null;
  const model = spaceModel(made.build, everyPart(file.palette, packs), style.skin, [readLooks(ships ?? {})]);
  const shot = model ? await photographCraft({ model, width: px, height: px, from: [0.75, -0.6, 0.35], up: [0, 0, 1], sun, room: CRAFT_ROOM }) : null;
  if (!shot) return null;
  // Booms and wires far longer than the craft fade away before the picture's edge would cut them.
  const g = shot.getContext("2d")!;
  g.globalCompositeOperation = "destination-in";
  const f = g.createRadialGradient(px / 2, px / 2, (px / 2) * (1.02 / CRAFT_ROOM), px / 2, px / 2, px / 2);
  f.addColorStop(0, "#000");
  f.addColorStop(1, "transparent");
  g.fillStyle = f;
  g.fillRect(0, 0, px, px);
  return shot;
}

const INK = "#ffd27a";

/** Draw the flight. */
export async function photographRoute(o: RouteAsk): Promise<RoutePhoto | string> {
  const t0 = performance.now();
  const { ctx, scene, width: w, height: h } = o;
  const s = ctx.session;
  const log = await packLog(ctx, o.route.ship);
  const route = log ? { ...o.route, ship: `${o.route.ship}~${HELD_AS}` } : o.route;
  if (log) await s.holdFlights?.({ source: HELD_AS, system: scene.system, logs: [{ ...(log as Record<string, Json>), construct: route.ship }], count_from: "present" });
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const g = out.getContext("2d")!;
  try {
    o.onProgress?.("Reading the route…");
    const track = await readTrack({ ...o, route });
    if (typeof track === "string") return track;
    const done = (note: string) => {
      const ms = performance.now() - t0;
      return { canvas: out, ms, note: `${track.name}'s route ${note}, ${w} by ${h} px (${Math.round(ms / 100) / 10} s).` };
    };
    const pieces = (log as { pieces?: LogPiece[] } | null)?.pieces;
    const near = pieces ? await readNear(s, scene, pieces, route.ship, track, route.from_s ?? track.from_s, route.to_s ?? track.to_s) : null;
    if (near) {
      const events = ((log as { events?: { at_s: number; kind: string }[] }).events ?? []).filter((e) => e.at_s >= (route.from_s ?? -Infinity) && e.at_s <= (route.to_s ?? Infinity));
      await paintNear(o, near, events, g);
      return done("in true proportion");
    }
    const read = await readRoute({ ...o, route }, track, pieces);
    if (typeof read === "string") return read;
    const { legs, stops } = read;
    await readFaces(o, stops);
    const u = Math.min(w, h);
    const path = legs.flatMap((l) => l.points);
    const { camera, craft } = frameRoute(path.filter((_, i) => i % 3 === 0), stops.map((q) => q.at), { width: w, height: h });
    // Everything the kernel is asked comes before its long read of the sky.
    const orbits = await readOrbits(o, stops);
    const scenes = new Map<Stop, SystemScene>();
    for (const q of stops) scenes.set(q, await placedAt(s, scene, fromPresent(q.at_s), epochSecond(ctx.workspace)));
    await paintSky(g, ctx, scene.system, camera, w, h);
    const sun = camera.put([0, 0, 0]);
    paintSun(g, sun, u);
    g.strokeStyle = "rgba(150,180,220,.4)";
    g.lineWidth = u * 0.0018;
    for (const ring of orbits) {
      line(g, ring, camera);
      g.stroke();
    }
    paintRoute(g, legs, camera, u);
    o.onProgress?.("Drawing the worlds…");
    // A world is as large as the room round it lets it be.
    const at = stops.map((q) => camera.put(q.at));
    const sizes = at.map((p, i) => Math.max(u * 0.012, Math.min(u * 0.05, ...[sun, ...at.filter((_, j) => j !== i)].map((q) => Math.hypot(p.x - q.x, p.y - q.y) * 0.4))));
    const cuts = new Map<SceneSubject, Awaited<ReturnType<typeof worldCut>>>();
    for (const [i, stop] of stops.entries()) {
      const r = sizes[i]!;
      if (stop.unmapped || r < u * 0.014) paintDot(g, at[i]!, u * 0.009);
      else {
        // A world met twice is drawn once.
        const cut = cuts.get(stop.body) ?? (await worldCut({ ...o, scene: scenes.get(stop)! }, stop, camera.back, 384));
        cuts.set(stop.body, cut);
        const half = r / cut.share;
        g.drawImage(cut.canvas, at[i]!.x - half, at[i]!.y - half, half * 2, half * 2);
      }
    }
    await paintCraft(o, g, craft, sun, u);
    paintNames(g, stops, at, sizes, craft, path.map((p) => camera.put(p)), u, w, h);
    return done("in true proportion, its worlds drawn larger than they are");
  } finally {
    if (log) await s.holdFlights?.({ source: HELD_AS, system: scene.system, logs: [] });
  }
}

/** The part of a cut that is plainly drawn on: a boom faded away beyond it doesn't count. */
function inkOf(c: HTMLCanvasElement): Box {
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let [x0, x1, y0, y1] = [c.width, 0, c.height, 0];
  for (let y = 0; y < c.height; y += 2)
    for (let x = 0; x < c.width; x += 2)
      if (d[(y * c.width + x) * 4 + 3]! > 110) [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: c.width, h: c.height };
}

/** The craft in the corner kept for it, lit from where the sun is on the map. */
async function paintCraft(o: RouteAsk, g: CanvasRenderingContext2D, craft: Box, sun: { x: number; y: number } | V3, u: number) {
  o.onProgress?.("Drawing the craft…");
  const [cx, cy] = [craft.x + craft.w / 2, craft.y + craft.h / 2];
  let from: V3;
  if (Array.isArray(sun)) from = sun;
  else {
    const away = Math.hypot(sun.x - cx, sun.y - cy);
    const k = Math.min(1, (u * 1.2) / (away || 1));
    from = [(sun.x - cx) * k, (cy - sun.y) * k, u * 0.55];
  }
  const cut = await craftCut(o, Math.round(craft.w * 2.2), unit(from));
  if (!cut) return;
  g.save();
  g.shadowColor = "rgba(0,0,0,.75)";
  g.shadowBlur = u * 0.03;
  // As large as its corner lets it be, and never over the picture's edge.
  const seen = inkOf(cut);
  const k_in = Math.min((craft.w * CRAFT_ROOM * 1.7) / cut.width, craft.w / Math.max(seen.w, seen.h));
  const side = cut.width * k_in;
  const keep = (at: number, from: number, size: number, whole: number) => Math.min(Math.max(at, u * 0.02 - from), whole - u * 0.02 - size - from);
  g.drawImage(cut, keep(cx - side / 2, seen.x * k_in, seen.w * k_in, o.width), keep(cy - side / 2, seen.y * k_in, seen.h * k_in, o.height), side, side);
  g.restore();
}

/** What an event of the log is called on the picture. */
const SAID: Record<string, string> = { launch: "Launched", landing: "Landed", join: "Docked" };
/** A world this much of the picture across is the ground of it: seen as it is, with the route before and behind it. */
const LARGE = 0.1;

/** Legs that carry on where the one before left off, as one line. */
function joined(legs: readonly Leg[], within: number): Leg[] {
  const out: Leg[] = [];
  for (const l of legs) {
    const before = out.at(-1);
    const [a, b] = [before?.points.at(-1), l.points[0]!];
    if (before && a && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < within) out[out.length - 1] = { ...before, to_s: l.to_s, points: [...before.points, ...l.points] };
    else out.push(l);
  }
  return out;
}

/** A flight round one world: to its moon and back, or round and round it. */
async function paintNear(o: RouteAsk, flown: NearRoute, events: readonly { at_s: number; kind: string }[], g: CanvasRenderingContext2D) {
  const { ctx, scene, width: w, height: h } = o;
  const u = Math.min(w, h);
  const s = ctx.session;
  const R = radiusOf(flown.home);
  const near = { ...flown, legs: joined(flown.legs, Math.max(...flown.legs.flatMap((l) => l.points.map(len))) * 0.01) };
  const sunward = unit([-near.home_at[0], -near.home_at[1], -near.home_at[2]]);
  const path = near.legs.flatMap((l) => l.points);
  const reach = Math.max(...path.map(len));
  const large = R / reach > LARGE;
  const { camera, craft } = frameRoute([...path, ...near.rings.flat()].filter((_, i) => i % 3 === 0), near.stops.map((q) => q.at), { width: w, height: h }, { radius: R, sun: sunward });
  const homeStop: Stop = { body: near.home, at_s: near.day_s, at: near.home_at };
  await readFaces(o, [homeStop, ...near.stops.map((q) => ({ body: q.body!, at_s: q.from_s, at: near.home_at }))]);
  const at_day = await placedAt(s, scene, fromPresent(near.day_s), epochSecond(ctx.workspace));
  await paintSky(g, ctx, scene.system, camera, w, h);
  const ball = ballSeen(camera.eye, [0, 0, 0], R);
  const middle = camera.put([0, 0, 0]);
  const eye_m = len(camera.eye);
  // The ball's edge is where the eye's lines touch it, a little wider than the ball.
  const edge = (camera.per_m * R) / Math.sqrt(1 - ball.sine * ball.sine) / middle.far;
  g.strokeStyle = "rgba(150,180,220,.4)";
  g.lineWidth = u * 0.0018;
  for (const m of near.stops) {
    const ring = await moonPath(o, m);
    if (ring) (line(g, ring, camera), g.stroke());
  }
  // The craft is lit from the same side as the world behind it, and never from behind.
  const sun: V3 = [dot(camera.right, sunward) * 0.8, dot(camera.up, sunward) * 0.8, Math.max(0.75, dot(camera.back, sunward))];
  o.onProgress?.("Drawing the worlds…");
  if (large) {
    g.strokeStyle = "rgba(255,210,122,.4)";
    for (const ring of near.rings) (line(g, ring, camera), g.stroke());
    // Round and round it: thinner, so each turn is seen.
    const thick = near.legs.length > 3 ? 0.6 : 1;
    paintRoute(g, near.legs, camera, u, thick);
    const cut = await worldCut({ ...o, scene: at_day }, homeStop, camera.back, Math.min(1024, Math.ceil((2 * edge) / 0.92)), { eye_m, sine: ball.sine });
    const half = edge / cut.share;
    g.drawImage(cut.canvas, middle.x - half, middle.y - half, half * 2, half * 2);
    // What is on this side of it is drawn again over it.
    const front = near.legs.flatMap((l) => inSight(l, ball.hides));
    paintRoute(g, front, camera, u, thick);
    await paintCraft(o, g, craft, sun, u);
    const marks = events.flatMap((e) => (SAID[e.kind] ? [{ name: e.kind === "launch" && events.some((q) => q.kind === "landing" && q.at_s < e.at_s) ? "Took off" : SAID[e.kind]!, at_s: e.at_s, ends: e.kind !== "launch" }] : []));
    if (marks.length === 1) marks.push({ name: "In orbit", at_s: near.legs.at(-1)!.to_s, ends: true });
    const named: { stop: Stop; p: { x: number; y: number } }[] = [];
    for (const m of marks) {
      const l = [...near.legs].sort((a, b) => Math.abs((m.ends ? a.to_s : a.from_s) - m.at_s) - Math.abs((m.ends ? b.to_s : b.from_s) - m.at_s))[0]!;
      const seen = (m.ends ? [...l.points].reverse() : l.points).find((p) => !ball.hides(p));
      if (seen) named.push({ stop: { body: { ...near.home, label: m.name }, at_s: m.at_s, at: seen, days: daysWords(m.at_s, m.at_s) }, p: camera.put(seen) });
    }
    for (const q of named) paintDot(g, q.p, u * 0.008);
    paintNames(g, named.map((q) => q.stop), named.map((q) => q.p), named.map(() => u * 0.008), craft, path.map((p) => camera.put(p)), u, w, h);
    return;
  }
  paintRoute(g, near.legs, camera, u);
  const last = near.legs.at(-1)!.to_s;
  const stops: Stop[] = [{ ...homeStop, at: [0, 0, 0], days: daysWords(near.day_s, len(near.legs.at(-1)!.points.at(-1)!) < reach / 4 ? last : near.day_s) }, ...near.stops.map((q) => ({ body: q.body!, at_s: q.from_s, at: q.at, days: q.to_s > q.from_s ? daysWords(q.from_s, q.to_s) : "" }))];
  const at = stops.map((q) => camera.put(q.at));
  const sizes = stops.map((q) => Math.max(u * 0.02, radiusOf(q.body) * camera.per_m, u * 0.055 * Math.sqrt(Math.min(1, radiusOf(q.body) / R))));
  for (const [i, q] of stops.entries()) {
    // Its place about the star is the home world's, near enough for which side of it is lit.
    const then = i ? await placedAt(s, scene, fromPresent(q.at_s), epochSecond(ctx.workspace)) : at_day;
    const cut = await worldCut({ ...o, scene: then }, { ...q, at: near.home_at }, camera.back, 384);
    const half = sizes[i]! / cut.share;
    g.drawImage(cut.canvas, at[i]!.x - half, at[i]!.y - half, half * 2, half * 2);
  }
  await paintCraft(o, g, craft, sun, u);
  // A route that ends away from every world has come to where it was going.
  const end = path.at(-1)!;
  if (stops.every((q) => Math.hypot(end[0] - q.at[0], end[1] - q.at[1], end[2] - q.at[2]) > reach * 0.15)) {
    stops.push({ body: { ...near.home, label: "Arrived" }, at_s: last, at: end, days: daysWords(last, last) });
    at.push(camera.put(end));
    sizes.push(u * 0.008);
    paintDot(g, at.at(-1)!, u * 0.008);
  }
  paintNames(g, stops, at, sizes, craft, path.map((p) => camera.put(p)), u, w, h);
}

/** The parts of a leg that nothing stands before. */
function inSight(l: Leg, hidden: (p: V3) => boolean): Leg[] {
  const out: Leg[] = [];
  let now: V3[] = [];
  const cut = () => (now.length > 1 && out.push({ ...l, points: now }), (now = []));
  for (let i = 1; i < l.points.length; i++) {
    const [a, b] = [l.points[i - 1]!, l.points[i]!];
    for (let k = i === 1 ? 0 : 1; k <= 8; k++) {
      const p = [0, 1, 2].map((j) => a[j]! + ((b[j]! - a[j]!) * k) / 8) as V3;
      if (hidden(p)) cut();
      else now.push(p);
    }
  }
  cut();
  return out;
}

/** The path a moon goes round its planet on, about the day it is shown. */
async function moonPath(o: RouteAsk, q: NearRoute["stops"][number]): Promise<V3[] | null> {
  const at = fromPresent(q.from_s);
  const r = await o.ctx.session.orbitsAt(o.scene.system, [at, at - BigInt(MOTION_STEP_S)]);
  if (!r.ok || !q.body) return null;
  const v = motionsFrom(r.bodies).get(q.body.address);
  const lap = periodsFrom(r.bodies).get(q.body.address);
  return v && lap ? orbitPath(q.at, v, lap) : null;
}

async function paintSky(g: CanvasRenderingContext2D, ctx: ViewContext, system: string, c: RouteCamera, w: number, h: number) {
  // The naked eye's stars first, then the rest and the band of the Milky Way for as long as it is worth waiting: a slow
  // device draws with what it has by then.
  const bright = await skyStore.until(ctx.session, system, BRIGHT_MAG, true).catch(() => null);
  const whole = skyStore.untilDome(ctx.session, system, (k) => !!k.galaxies, true).catch(() => null);
  const sky = (await Promise.race([whole, new Promise<null>((r) => setTimeout(() => r(null), SKY_WAIT_MS))])) ?? skyStore.peek(ctx.session, system) ?? bright;
  const img = g.createImageData(w, h);
  const lon = (Math.atan2(c.back[1], c.back[0]) * 180) / Math.PI;
  const lat = (Math.asin(c.back[2]) * 180) / Math.PI;
  paintSpaceBehind(img, sky, lon, lat, { light: "lifted", axes: [[1, 0, 0], [0, 0, 1]] });
  g.putImageData(img, 0, 0);
  // The sky stands back from the route.
  g.fillStyle = "rgba(3,5,12,.45)";
  g.fillRect(0, 0, w, h);
}

function paintSun(g: CanvasRenderingContext2D, p: { x: number; y: number }, u: number) {
  g.save();
  g.globalCompositeOperation = "lighter";
  for (const [r, a] of [[0.16, 0.28], [0.06, 0.6], [0.018, 1]] as const) {
    const f = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, u * r);
    f.addColorStop(0, `rgba(255,244,214,${a})`);
    f.addColorStop(0.35, `rgba(255,214,140,${a * 0.35})`);
    f.addColorStop(1, "rgba(255,190,90,0)");
    g.fillStyle = f;
    g.beginPath();
    g.arc(p.x, p.y, u * r, 0, 2 * Math.PI);
    g.fill();
  }
  g.restore();
}

/** The path each world of the route goes round: the ellipse its place and speed on that date lie on. */
async function readOrbits(o: RouteAsk, stops: readonly Stop[]): Promise<V3[][]> {
  const out: V3[][] = [];
  for (const q of stops.filter((x, i) => stops.findIndex((y) => y.body === x.body) === i)) {
    const at = fromPresent(q.at_s);
    const r = await o.ctx.session.orbitsAt(o.scene.system, [at, at - BigInt(MOTION_STEP_S)]);
    if (!r.ok) continue;
    const v = motionsFrom(r.bodies).get(q.body.address);
    const lap = periodsFrom(r.bodies).get(q.body.address);
    const ring = v && lap ? orbitPath(q.at, v, lap) : null;
    if (ring) out.push(ring);
  }
  return out;
}

function line(g: CanvasRenderingContext2D, points: readonly V3[], c: RouteCamera) {
  g.beginPath();
  points.forEach((p, i) => {
    const q = c.put(p);
    if (i) g.lineTo(q.x, q.y);
    else g.moveTo(q.x, q.y);
  });
}

function paintRoute(g: CanvasRenderingContext2D, legs: readonly Leg[], c: RouteCamera, u: number, thick = 1) {
  g.save();
  g.lineJoin = g.lineCap = "round";
  for (const [wide, ink] of [[0.016, "rgba(255,180,70,.16)"], [0.008, "rgba(255,190,90,.35)"], [0.0038, INK]] as const)
    for (const l of legs) {
      line(g, l.points, c);
      g.strokeStyle = ink;
      g.lineWidth = u * wide * thick;
      g.stroke();
    }
  // Which way it went: an arrowhead in the middle of each long leg.
  g.fillStyle = INK;
  for (const l of legs) {
    const at = l.points.map((p) => c.put(p));
    const far = [0];
    for (let i = 1; i < at.length; i++) far.push(far[i - 1]! + Math.hypot(at[i]!.x - at[i - 1]!.x, at[i]!.y - at[i - 1]!.y));
    const whole = far.at(-1)!;
    if (whole < u * 0.12) continue;
    const i = Math.max(1, far.findIndex((d) => d > whole * 0.55));
    const [p, q] = [at[i - 1]!, at[i]!];
    const a = Math.atan2(q.y - p.y, q.x - p.x);
    const k = u * 0.016;
    g.beginPath();
    for (const [f, t] of [[1, 0], [0.8, 2.6], [0.8, -2.6]] as const) g.lineTo(q.x + Math.cos(a + t) * k * f, q.y + Math.sin(a + t) * k * f);
    g.fill();
  }
  g.restore();
}

function paintDot(g: CanvasRenderingContext2D, p: { x: number; y: number }, r: number) {
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(p.x, p.y, r, 0, 2 * Math.PI);
  g.fill();
}

/** Each stop's name and month, beside it, clear of the others and of the craft; one line leads to any set further off. */
function paintNames(g: CanvasRenderingContext2D, stops: readonly Stop[], at: readonly { x: number; y: number }[], sizes: readonly number[], craft: Box, route: readonly { x: number; y: number }[], u: number, w: number, h: number) {
  const [big, small] = [u * 0.034, u * 0.025];
  const taken: Box[] = at.map((p, i) => ({ x: p.x - sizes[i]!, y: p.y - sizes[i]!, w: sizes[i]! * 2, h: sizes[i]! * 2 }));
  taken.push({ x: craft.x + craft.w * 0.15, y: craft.y + craft.h * 0.15, w: craft.w * 0.7, h: craft.h * 0.7 });
  const over = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  g.save();
  g.textBaseline = "top";
  g.shadowColor = "rgba(0,0,0,.95)";
  g.shadowBlur = u * 0.008;
  for (const [i, q] of stops.entries()) {
    g.font = `600 ${big}px system-ui, sans-serif`;
    const name = q.body.label;
    const day = q.days ?? dayWords(q.at_s);
    const wide = Math.max(g.measureText(name).width, (g.font = `400 ${small}px system-ui, sans-serif`, g.measureText(day).width));
    const tall = big * 1.1 + small * 1.15;
    const p = at[i]!;
    let best: { cost: number; box: Box; off: number } | null = null;
    for (const off of [0.012, 0.05, 0.09, 0.14])
      for (let a = 0; a < 12; a++) {
        const [dx, dy] = [Math.cos((a * Math.PI) / 6), Math.sin((a * Math.PI) / 6)];
        const k = sizes[i]! + u * off;
        const box: Box = { x: p.x + dx * (k + wide / 2) - wide / 2, y: p.y + dy * (k + tall / 2) - tall / 2, w: wide, h: tall };
        const edge = Math.max(0, u * 0.02 - box.x) + Math.max(0, u * 0.02 - box.y) + Math.max(0, box.x + wide - w + u * 0.02) + Math.max(0, box.y + tall - h + u * 0.02);
        const cost = taken.reduce((t, b) => t + over(box, b), 0) / (wide * tall) * 4 + route.filter((r) => r.x > box.x - u * 0.008 && r.x < box.x + wide + u * 0.008 && r.y > box.y && r.y < box.y + tall).length * 0.04 + (edge / u) * 20 + off * 3 + (dy < -0.4 ? 0.02 : 0);
        if (!best || cost < best.cost) best = { cost, box, off };
      }
    const { box, off } = best!;
    taken.push(box);
    if (off > 0.02) {
      g.strokeStyle = "rgba(255,255,255,.55)";
      g.lineWidth = u * 0.0016;
      const [ex, ey] = [Math.max(box.x, Math.min(box.x + wide, p.x)), Math.max(box.y, Math.min(box.y + tall, p.y))];
      const from = Math.min(1, sizes[i]! / (Math.hypot(ex - p.x, ey - p.y) || 1));
      g.beginPath();
      g.moveTo(p.x + (ex - p.x) * from, p.y + (ey - p.y) * from);
      g.lineTo(ex, ey);
      g.stroke();
    }
    g.fillStyle = "#fff";
    g.font = `600 ${big}px system-ui, sans-serif`;
    g.fillText(name, box.x, box.y);
    g.fillStyle = "rgba(225,232,245,.92)";
    g.font = `400 ${small}px system-ui, sans-serif`;
    g.fillText(day, box.x, box.y + big * 1.1);
  }
  g.restore();
}
