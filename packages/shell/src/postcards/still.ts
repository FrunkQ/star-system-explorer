// The front of a postcard (PC3): a still drawn live on this device from the postcard's data, never a kept picture.
// The globe draws one through the renderer's still tier (R3, `photograph`); the system view in True through
// `photographView` (PC2 part 2); other views join as they gain stills, and until then the card says so plainly and
// shows the stamp if it has one.
import type { Globe, Postcard, ShipsAt, SystemScene, ViewContext } from "../../../ui-contract/src/index.ts";
import type { ViewChoice } from "../../../ui-contract/src/index.ts";
import { inAir, behindColour, liftCss, besideable, atAge, epochSecond, fromPresent, placedAt, sincePresent, COMPOSITE, COMPOSITE_WORD, GLOBE_INSTRUMENT, SHIP_BUILDER_INSTRUMENT, SYSTEM_INSTRUMENT, choiceBand, frontView, globeOfPose, sceneFromResolved, skyLightOf, skyStore, viewOptions, type SkyLight, VIEW_BAND_WORDS, type PostcardView } from "../../../ui-contract/src/index.ts";
import { LIBRARY, paintSpaceBehind, photograph, TRUE_RELIEF, type Photo } from "../../../renderer/src/index.ts";
import { SHIPPED_RECIPES } from "../../../renderer/src/recipes.ts";
import { loadSurface } from "../../../views/body/src/surface.ts";
import { airOver, dayWeather, wearing } from "../../../views/body/src/day-weather.ts";
import { BODY_CONTROLS } from "../../../views/body/src/controls.ts";
import { yearOf } from "../../../views/body/src/ground-season.ts";
import { layVisit } from "./visiting.ts";
import { photographAir } from "../../../views/surface/src/air-picture.ts";
import { photographHeld } from "../../../views/surface/src/held-read.ts";
import { photographRoute } from "./route-picture.ts";
import { photographView } from "../../../views/system-chart/src/index.ts";
import { DESIGN_ABOUT, photographBuild } from "../../../views/ship-builder/src/index.ts";

/** A still's size: pixels across and down, and how many are drawn for each point of the page (so a 4K picture is the wide one drawn finer, not one with smaller stars and names). */
export interface StillSize {
  width: number;
  height: number;
  ratio?: number;
}

export type Still = { ok: true; photo: Photo; lon: number; lat: number; /** What the picture lacks here, said on its front: ships whose design is not to be had. */ lacks?: string } | { ok: false; why: string };

/** What in the look itself keeps the front from being drawn (the view, the camera, the band); null when it can be. */
function lookBlocker(p: Postcard, view: PostcardView): string | null {
  const b = p.bookmark;
  if (b.instrument !== GLOBE_INSTRUMENT && b.instrument !== SYSTEM_INSTRUMENT && b.instrument !== SHIP_BUILDER_INSTRUMENT && !(b.aloft && b.pose)) return "A still of this view comes with the renderer's next step; the kept picture is shown until then.";
  if (b.aloft && b.pose) return null;
  if (!b.pose) return "It has no camera, so it cannot be drawn the same way again.";
  // The system view (PC2): drawn in True from its camera, whatever band (the view draws the bands it can and says so).
  if (b.instrument === SYSTEM_INSTRUMENT) return null;
  // A ship design (the Shipyard): drawn in 3D or Wireframe from its build camera.
  if (b.instrument === SHIP_BUILDER_INSTRUMENT) return b.pose.about.startsWith(DESIGN_ABOUT) ? null : "It shows a build that was not kept as a design, so it cannot be drawn again.";
  const band = choiceBand(view);
  if (band !== "visible" && band !== "mag") return `The globe is drawn in visible light for now, not ${band === COMPOSITE ? COMPOSITE_WORD : VIEW_BAND_WORDS[band]}.`;
  return null;
}

/** Is this a postcard from elsewhere whose world travels with it, drawn in a visiting universe (PC4 part 2)? */
// A card that brings its ships is always drawn from what it brings: another campaign's Tau Ceti has the same addresses, and
// may have a ship of the same name there, doing something else.
export const drawnInVisit = (p: Postcard, scene: SystemScene) => p.world.how === "clip" && (p.bookmark.scope !== scene.system || !!p.world.ships);

/** Can this postcard's front be drawn here, and if not, why not (one line)? */
export function stillBlocker(p: Postcard, scene: SystemScene, lens?: string): string | null {
  const b = p.bookmark;
  const view = frontView(b.view, lens ? { lens } : {});
  // A ship design lives in its campaign (the chronicle's kept designs), not in a system: drawn wherever the campaign is open.
  if (b.instrument === SHIP_BUILDER_INSTRUMENT) return p.world.how === "here" ? lookBlocker(p, view) : "A ship design's postcard is drawn in the campaign it was taken in; the kept picture is shown until then.";
  if (drawnInVisit(p, scene)) return lookBlocker(p, view);
  if (p.world.how === "address" && b.scope !== scene.system) return "A place from another universe is drawn once visits can open one; the kept picture is shown until then.";
  if (b.scope !== scene.system) return "It is a postcard of another system in this campaign: open that system to draw it.";
  const look = lookBlocker(p, view);
  if (look) return look;
  if (b.instrument !== SYSTEM_INSTRUMENT && !b.aloft && !scene.subjects.some((s) => s.address === b.pose!.about)) return "The world it shows is not in this system any more.";
  return null;
}

/** Draw the front: the globe from the postcard's camera, through the still tier, at `size`: pixels across a square, or a wide picture (US3), which keeps the
 * square's height of view and sees more to each side. A postcard
 * from elsewhere is first laid into the visiting universe and drawn from there. `lens` draws it under another lens than
 * its own without changing the card (LN4: reference postcards compared under every lens). */
export async function drawStill(ctx: ViewContext, scene: SystemScene, p: Postcard, size: number | StillSize, opts: { frames?: number; lens?: string; onProgress?: (done: number, of: number) => void } = {}): Promise<Still> {
  const why = stillBlocker(p, scene, opts.lens);
  if (why) return { ok: false, why };
  const at_size = typeof size === "number" ? { width: size, height: size } : size;
  const pose = p.bookmark.pose!;
  const view = frontView(p.bookmark.view, { ...(opts.lens ? { lens: opts.lens } : {}), ev: pose.exposure.ev });
  if (p.bookmark.instrument === SHIP_BUILDER_INSTRUMENT) {
    // The same square front as the globe's, the build drawn by the ship builder off screen.
    try {
      const shot = await photographBuild({ ctx, pose, view, ...at_size });
      opts.onProgress?.(1, 1);
      return { ok: true, photo: { canvas: shot.canvas, tier: "still", backend: shot.backend, recipe: "ship-build", frames: 0, ms: shot.ms, note: shot.note }, lon: 0, lat: 0 };
    } catch (e) {
      return { ok: false, why: e instanceof Error ? e.message : String(e) };
    }
  }
  if (p.bookmark.route && !p.bookmark.picked && p.world.how === "here") {
    const shot = await photographRoute({ ctx, scene, route: p.bookmark.route, ...at_size });
    if (typeof shot === "string") return { ok: false, why: shot };
    opts.onProgress?.(1, 1);
    return { ok: true, photo: { canvas: shot.canvas, tier: "still", backend: "webgl2", recipe: "route", frames: 0, ms: shot.ms, note: shot.note }, lon: 0, lat: 0 };
  }
  // The craft there at the card's date: the card's own on a visit, the campaign's at home.
  const at_s = p.world.how === "clip" && p.world.ships ? p.world.ships.at_s : p.bookmark.at_s;
  const shipsThere = async (session: ViewContext["session"], system: string, only?: ReadonlySet<string>): Promise<ShipsAt | null> => {
    if (at_s === undefined || !session.shipsAt || (p.bookmark.instrument !== SYSTEM_INSTRUMENT && !p.bookmark.aloft)) return null;
    // A craft a pack flies is told by itself only when it is asked for, by its log's own name.
    const r = await session.shipsAt({ at_s, system, ...(pose.about.includes("/") ? {} : { follow: pose.about }) });
    return r.ok ? { ...r.ships, ships: r.ships.ships.filter((s) => !only || only.has(s.construct)), elsewhere: r.ships.elsewhere.filter((s) => !only || only.has(s.construct)) } : null;
  };
  let where: { ctx: ViewContext; scene: SystemScene; system: string; about: string; kind: string; label: string; ships: ShipsAt | null; missing?: string | null; birth_s?: bigint };
  // A card that carries its world is drawn from that too where this campaign's system of the same name has not got the world.
  const home = drawnInVisit(p, scene) ? null : { sub: scene.subjects.find((s) => s.address === pose.about), ships: await shipsThere(ctx.session, scene.system) };
  const here = !!home && (!!home.sub || !!home.ships?.ships.some((s) => s.construct === pose.about) || besideable(home.ships, pose.about));
  if (!home || (!here && p.world.how === "clip")) {
    const v = await layVisit(p, ctx.session.stack().base);
    if (typeof v === "string") return { ok: false, why: v };
    // The ship it was taken of has no design here: said, never an empty sky.
    if (v.ships.undrawn.has(v.about)) return { ok: false, why: v.ships.missing! };
    // The visit's own system, read back from its kernel, for a view that draws the whole system.
    const rs = p.bookmark.instrument === SYSTEM_INSTRUMENT ? await v.session.resolvedSystem(v.system) : null;
    if (rs && !rs.ok) return { ok: false, why: `Its world could not be read back: ${rs.message}` };
    where = { ctx: { ...ctx, session: v.session }, scene: rs?.ok ? sceneFromResolved(rs.result) : scene, system: v.system, about: v.about, kind: v.kind, label: v.label, ships: await shipsThere(v.session, v.system, v.ships.at), missing: v.ships.missing, ...(rs?.ok && rs.result.birth_s !== undefined ? { birth_s: BigInt(rs.result.birth_s) } : {}) };
  } else {
    const { sub, ships } = home;
    if (!here) return { ok: false, why: "What it shows is not in this system any more." };
    where = { ctx, scene, system: scene.system, about: pose.about, kind: sub?.kind ?? "ship", label: sub?.label ?? "", ships };
  }
  if (p.bookmark.aloft) {
    // From inside a world's air (HL1): the ground view's own picture of the craft held there.
    if (at_s === undefined) return { ok: false, why: "It does not say when it was taken, to the second." };
    const from = { session: where.ctx.session, system: where.system, pose: { ...pose, about: where.about }, seat: p.bookmark.aloft, at_s, ...at_size };
    // A craft with a line let down shakes with it, and has a picture of its own; anything else there, or the air alone, is drawn as the way down draws it.
    const it = where.ships?.ships.find((s) => s.construct === where.about);
    const world = it ? inAir(where.ships!.ships, where.about)?.with : where.about;
    if (!world) return { ok: false, why: "What it was taken of is not in that air at the card's date." };
    const shot = (it?.aloft?.held?.line.length_m ?? 0) > 0 ? await photographHeld(from) : await photographAir({ ...from, world });
    if (typeof shot === "string") return { ok: false, why: shot };
    opts.onProgress?.(1, 1);
    return { ok: true, photo: { canvas: shot.canvas, tier: "still", backend: "canvas2d", recipe: "held-in-air", frames: 0, ms: shot.ms, note: shot.note }, lon: 0, lat: 0, ...(where.missing ? { lacks: where.missing } : {}) };
  }
  if (p.bookmark.instrument === SYSTEM_INSTRUMENT) {
    // Every body where it was at the card's date, so its light falls as it fell; a card from before cards kept their
    // second is of its year, near enough for a world on a visit (at home it is left as the date in view has it).
    const yr = p.bookmark.at_yr;
    const at = at_s !== undefined ? fromPresent(at_s) : where.birth_s !== undefined && typeof yr === "number" ? atAge(where.birth_s, yr) : null;
    const placed = at === null ? where.scene : await placedAt(where.ctx.session, where.scene, at, epochSecond(ctx.workspace));
    // The same square front as the globe's.
    const shot = await photographView({ ctx: where.ctx, scene: placed, ...(at === null ? {} : { at_s: sincePresent(at) }), pose: { ...pose, about: where.about }, view, ...at_size, ...(where.ships ? { ships: where.ships } : {}), ...(where.birth_s !== undefined ? { birth_s: where.birth_s } : {}), ...(opts.onProgress ? { onProgress: () => opts.onProgress!(0, 1) } : {}) });
    opts.onProgress?.(1, 1);
    const photo: Photo = { canvas: shot.canvas, tier: "still", backend: shot.backend, recipe: "system-true", frames: 0, ms: shot.ms, note: shot.note };
    const { lon, lat } = globeOfPose(pose);
    return { ok: true, photo, lon, lat, ...(where.missing ? { lacks: where.missing } : {}) };
  }
  if (where.kind === "star") return { ok: false, why: "A star's still comes with the renderer's next step." };
  const surf = await loadSurface(where.ctx, where.system, where.about, yearOf(where.scene.subjects, where.about));
  if (typeof surf === "string") return { ok: false, why: surf };
  const globe: Globe = [0, 1, 2, 3, 4, 5].map((f) => surf.tiles.find((t) => t.key.face === f && t.key.level === 0));
  if (!globe.some((t) => t)) return { ok: false, why: "The kernel gave no surface for this world." };
  const { lon, lat } = globeOfPose(pose);
  const recipe = view.style === "true" ? "true-colour" : "survey-relief";
  // The weather it was taken with, read again for its date; a world that no longer gives it is drawn bare, and says so.
  const wx = view.weather ? await dayWeather(where.ctx.session, where.system, where.about, view.weather) : null;
  const photo = await photograph({ registry: SHIPPED_RECIPES, library: LIBRARY, recipe, knobs: { relief: TRUE_RELIEF, detail: 0.5 }, grade: viewOptions(BODY_CONTROLS, view as ViewChoice).shown.grade, globe, air: wx && typeof wx !== "string" ? airOver(wx, surf.air) : surf.air, label: where.label, lon, lat, size: Math.min(at_size.width, at_size.height), frames: opts.frames ?? 16, ...(wx && typeof wx !== "string" ? { prepared: wearing(wx) } : {}), ...(opts.onProgress ? { onProgress: opts.onProgress } : {}) });
  if (typeof wx === "string") photo.note += ` Its weather could not be read again: ${wx}`;
  if (view.style === "true") await inSpace(photo, where.ctx, where.system, lon, lat, skyLightOf(view.camera), where.scene.subjects.find((b) => b.address === where.about)?.orbit?.axes ?? null, { size: at_size, withSky: view.sky !== false, behind: view.sky === false ? behindColour(view.behind) : null, lift: liftCss(viewOptions(BODY_CONTROLS, view as ViewChoice).shown.grade) });
  else if (at_size.width !== at_size.height) onto(photo, at_size);
  return { ok: true, photo, lon, lat };
}

/**
 * A true-colour globe's front in black space with the sky's stars behind it, as the Body screen draws it (Alex, 2 Dec;
 * renderer space-behind.ts), tilted by the world's own axes.
 */
async function inSpace(photo: Photo, ctx: ViewContext, system: string, lon: number, lat: number, light: SkyLight, axes: readonly [readonly [number, number, number], readonly [number, number, number]] | null, { size, withSky, behind, lift }: { size: StillSize; withSky: boolean; behind: string | null; /** A filter's own black (ui-contract liftCss). */ lift: string | null }): Promise<void> {
  // The stars and the band behind them (the same dome as True's), waited for whole, nebulae too, since a card is kept; a
  // sky that cannot be read whole gives what was read of it, or black space, and so
  // does a card whose Sky is off (Alex, 4 Dec 2026).
  const sky = withSky ? await skyStore.untilDome(ctx.session, system).catch(() => skyStore.peek(ctx.session, system) ?? null) : null;
  onto(photo, size, (g) => {
    if (behind) {
      g.fillStyle = behind;
      g.fillRect(0, 0, size.width, size.height);
    } else {
      const img = g.createImageData(size.width, size.height);
      paintSpaceBehind(img, sky, lon, lat, { light, axes });
      g.putImageData(img, 0, 0);
    }
    if (!lift) return;
    g.globalCompositeOperation = "screen";
    g.fillStyle = lift;
    g.fillRect(0, 0, size.width, size.height);
    g.globalCompositeOperation = "source-over";
  });
}

/** Lay the globe's square picture in the middle of one of `size`, over what `under` paints first. */
function onto(photo: Photo, size: StillSize, under?: (g: CanvasRenderingContext2D) => void): void {
  const back = document.createElement("canvas");
  back.width = size.width;
  back.height = size.height;
  const g = back.getContext("2d");
  if (!g) return;
  under?.(g);
  g.drawImage(photo.canvas, Math.round((size.width - photo.canvas.width) / 2), Math.round((size.height - photo.canvas.height) / 2));
  photo.canvas = back;
}
