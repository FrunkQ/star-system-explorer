// The front of a postcard (PC3): a still drawn live on this device from the postcard's data, never a kept picture.
// The globe draws one through the renderer's still tier (R3, `photograph`); the system view in True through
// `photographView` (PC2 part 2); other views join as they gain stills, and until then the card says so plainly and
// shows the stamp if it has one.
import type { Globe, Postcard, SystemScene, ViewContext } from "../../../ui-contract/src/index.ts";
import { COMPOSITE, COMPOSITE_WORD, GLOBE_INSTRUMENT, SHIP_BUILDER_INSTRUMENT, SYSTEM_INSTRUMENT, choiceBand, frontView, globeOfPose, sceneFromResolved, skyLightOf, skyStore, type SkyLight, VIEW_BAND_WORDS, type PostcardView } from "../../../ui-contract/src/index.ts";
import { LIBRARY, paintSpaceBehind, photograph, TRUE_RELIEF, type Photo } from "../../../renderer/src/index.ts";
import { SHIPPED_RECIPES } from "../../../renderer/src/recipes.ts";
import { loadSurface } from "../../../views/body/src/surface.ts";
import { airOver, dayWeather, wearing } from "../../../views/body/src/day-weather.ts";
import { yearOf } from "../../../views/body/src/ground-season.ts";
import { layVisit } from "./visiting.ts";
import { photographView } from "../../../views/system-chart/src/index.ts";
import { DESIGN_ABOUT, photographBuild } from "../../../views/ship-builder/src/index.ts";

export type Still = { ok: true; photo: Photo; lon: number; lat: number } | { ok: false; why: string };

/** What in the look itself keeps the front from being drawn (the view, the camera, the band); null when it can be. */
function lookBlocker(p: Postcard, view: PostcardView): string | null {
  const b = p.bookmark;
  if (b.instrument !== GLOBE_INSTRUMENT && b.instrument !== SYSTEM_INSTRUMENT && b.instrument !== SHIP_BUILDER_INSTRUMENT) return "A still of this view comes with the renderer's next step; the kept picture is shown until then.";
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
export const drawnInVisit = (p: Postcard, scene: SystemScene) => p.world.how === "clip" && p.bookmark.scope !== scene.system;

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
  if (!scene.subjects.some((s) => s.address === b.pose!.about)) return "The world it shows is not in this system any more.";
  return null;
}

/** Draw the front: the globe from the postcard's camera, through the still tier, at `size` pixels across. A postcard
 * from elsewhere is first laid into the visiting universe and drawn from there. `lens` draws it under another lens than
 * its own without changing the card (LN4: reference postcards compared under every lens). */
export async function drawStill(ctx: ViewContext, scene: SystemScene, p: Postcard, size: number, opts: { frames?: number; lens?: string; onProgress?: (done: number, of: number) => void } = {}): Promise<Still> {
  const why = stillBlocker(p, scene, opts.lens);
  if (why) return { ok: false, why };
  const pose = p.bookmark.pose!;
  const view = frontView(p.bookmark.view, { ...(opts.lens ? { lens: opts.lens } : {}), ev: pose.exposure.ev });
  if (p.bookmark.instrument === SHIP_BUILDER_INSTRUMENT) {
    // The same square front as the globe's, the build drawn by the ship builder off screen.
    try {
      const shot = await photographBuild({ ctx, pose, view, width: size, height: size });
      opts.onProgress?.(1, 1);
      return { ok: true, photo: { canvas: shot.canvas, tier: "still", backend: shot.backend, recipe: "ship-build", frames: 0, ms: shot.ms, note: shot.note }, lon: 0, lat: 0 };
    } catch (e) {
      return { ok: false, why: e instanceof Error ? e.message : String(e) };
    }
  }
  let where: { ctx: ViewContext; scene: SystemScene; system: string; about: string; kind: string; label: string };
  if (drawnInVisit(p, scene)) {
    const v = await layVisit(p, ctx.session.stack().base);
    if (typeof v === "string") return { ok: false, why: v };
    // The visit's own system, read back from its kernel, for a view that draws the whole system.
    const rs = p.bookmark.instrument === SYSTEM_INSTRUMENT ? await v.session.resolvedSystem(v.system) : null;
    if (rs && !rs.ok) return { ok: false, why: `Its world could not be read back: ${rs.message}` };
    where = { ctx: { ...ctx, session: v.session }, scene: rs?.ok ? sceneFromResolved(rs.result) : scene, system: v.system, about: v.about, kind: v.kind, label: v.label };
  } else {
    const sub = scene.subjects.find((s) => s.address === pose.about)!;
    where = { ctx, scene, system: scene.system, about: pose.about, kind: sub.kind, label: sub.label };
  }
  if (p.bookmark.instrument === SYSTEM_INSTRUMENT) {
    // The same square front as the globe's.
    const shot = await photographView({ ctx: where.ctx, scene: where.scene, pose: { ...pose, about: where.about }, view, width: size, height: size, ...(opts.onProgress ? { onProgress: () => opts.onProgress!(0, 1) } : {}) });
    opts.onProgress?.(1, 1);
    const photo: Photo = { canvas: shot.canvas, tier: "still", backend: shot.backend, recipe: "system-true", frames: 0, ms: shot.ms, note: shot.note };
    const { lon, lat } = globeOfPose(pose);
    return { ok: true, photo, lon, lat };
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
  const photo = await photograph({ registry: SHIPPED_RECIPES, library: LIBRARY, recipe, knobs: { relief: TRUE_RELIEF, detail: 0.5 }, globe, air: wx && typeof wx !== "string" ? airOver(wx, surf.air) : surf.air, label: where.label, lon, lat, size, frames: opts.frames ?? 16, ...(wx && typeof wx !== "string" ? { prepared: wearing(wx) } : {}), ...(opts.onProgress ? { onProgress: opts.onProgress } : {}) });
  if (typeof wx === "string") photo.note += ` Its weather could not be read again: ${wx}`;
  if (view.style === "true") await inSpace(photo, where.ctx, where.system, lon, lat, skyLightOf(view.camera), where.scene.subjects.find((b) => b.address === where.about)?.orbit?.axes ?? null, view.sky !== false);
  return { ok: true, photo, lon, lat };
}

/**
 * A true-colour globe's front in black space with the sky's stars behind it, as the Body screen draws it (Alex, 2 Dec;
 * renderer space-behind.ts), tilted by the world's own axes.
 */
async function inSpace(photo: Photo, ctx: ViewContext, system: string, lon: number, lat: number, light: SkyLight, axes: readonly [readonly [number, number, number], readonly [number, number, number]] | null, withSky = true): Promise<void> {
  const fg = photo.canvas;
  // The stars and the band behind them (the same dome as True's), waited for whole, nebulae too, since a card is kept; a
  // sky that cannot be read whole gives what was read of it, or black space, and so
  // does a card whose Sky is off (Alex, 4 Dec 2026).
  const sky = withSky ? await skyStore.untilDome(ctx.session, system).catch(() => skyStore.peek(ctx.session, system) ?? null) : null;
  const back = document.createElement("canvas");
  back.width = fg.width;
  back.height = fg.height;
  const g = back.getContext("2d");
  if (!g) return;
  const img = g.createImageData(back.width, back.height);
  paintSpaceBehind(img, sky, lon, lat, { light, axes });
  g.putImageData(img, 0, 0);
  g.drawImage(fg, 0, 0);
  photo.canvas = back;
}
