// MG1: the system's megastructures in the 3D picture: which are in this frame, and at what scale. Their shapes are the
// kernel's (`built_forms`), drawn by renderer forms.ts.
import { byItsStar, dockPlace, dressOf, daylightFlux, drawnGlow, formAnchor, formLight, formMiddle, hasHull, hotGlow, logHeight, nightsOf, onLogScale, formRingAt, shellRadius, standsAt, type FormDraw, type FormMiddle, type GpuForm,  type GroundPicture, type HullTables, type Vec3, type WireShape, formMeshes } from "../../../renderer/src/index.ts";
import type { FormHere as Kept } from "../../../ui-contract/src/index.ts";

/** One that stands, and the plan of its ground once it is read (MG16). */
export type FormHere = Kept & { ground?: GroundPicture };
export { formAnchor, formMiddle, hasHull };
export type { FormMiddle };

/** As near a hull as the camera comes going round it, in its own radii; Fly goes nearer. */
export const HULL_NEAR = 1.004;
export const NO_FORMS: readonly FormHere[] = [];

/** What the picture knows of a form's host. */
export interface FormHost {
  rel: Vec3;
  radius_m: number;
  /** As drawn, the drawing's units. */
  radius: number;
  axes: FormDraw["axes"];
  /** The way to its star. */
  star: Vec3;
  is_star: boolean;
  /** At a star: how hot its face is, K. */
  star_k?: number;
  hostward?: Vec3;
}

/** How to place it: `dist` is the frame's own scale of distances, `real` whether everything is in proportion, `centre`
 * whether its host is the world in the middle, whose surroundings are drawn true round it. */
export interface FormPlace {
  host: FormHost;
  dist: (m: number) => number;
  real: boolean;
  centre: boolean;
  /** The nearest thing that goes round the world in the middle: how far it is, metres, and how far it is drawn. */
  first?: { r_m: number; drawn: number } | null;
  t_s: number;
  pixel: number;
  colour: string;
  selected: boolean;
  /** What the packs in force dress a hull in; absent, it is drawn plain. */
  tables?: HullTables | null;
}

/** Is a place, from the eye, on the far side of a ball? */
function behind(q: Vec3, ball: Vec3, r: number): boolean {
  const d = Math.hypot(...q);
  const along = (q[0] * ball[0] + q[1] * ball[1] + q[2] * ball[2]) / d;
  const off2 = ball[0] ** 2 + ball[1] ** 2 + ball[2] ** 2 - along ** 2;
  return along > 0 && off2 < (r * 0.98) ** 2 && d > along;
}

/** Its docks, from the eye: at the heights its cable is drawn at, so each lies on it. */
export function docksDrawn(f: FormHere, g: GpuForm, p: FormPlace): { id: string; name: string; at: Vec3 }[] {
  // A ring round a world keeps its true shape on every chart, so its docks do too.
  const log = !p.host.is_star && !p.real && !(p.centre && !p.first) && (f.docks ?? []).some((d) => d.way.on === "ground" || d.off_m);
  const at = log ? logHeight(p.host.radius_m, p.first && { r_m: p.first.r_m, drawn_m: p.first.drawn / g.per_m }) : undefined;
  return (f.docks ?? []).flatMap((d) => {
    if (d.off_m) {
      // A hull's ports: once they stand apart on the screen, and not through the hull.
      const m = dockPlace({ ...d, off_m: [0, 0, 0] }, g, at);
      const hull: Vec3 = [m[0] + g.rel[0], m[1] + g.rel[1], m[2] + g.rel[2]];
      const r = Math.hypot(...d.off_m) * g.per_m;
      const o = dockPlace(d, g, at);
      if (r < 40 * g.pixel * Math.hypot(...hull) || behind([o[0] + g.rel[0], o[1] + g.rel[1], o[2] + g.rel[2]], hull, r)) return [];
    }
    const q = dockPlace(d, g, at);
    const eye: Vec3 = [q[0] + g.rel[0], q[1] + g.rel[1], q[2] + g.rel[2]];
    return behind(eye, g.rel, p.host.radius) ? [] : [{ id: d.id, name: d.name, at: eye }];
  });
}

/** One ready to draw. */
export function formDrawn(f: FormHere, p: FormPlace): GpuForm | null {
  const { host } = p;
  if (!f.parts.length || !(host.radius_m > 0)) return null;
  // Round a star: the frame's own distances at the ring itself, so it lies among the orbits where it should. Round a
  // world: true to the ball it stands on in Real; in Readable its heights go as the moons' distances do.
  const across = Math.max(0, ...f.parts.map((x) => standsAt(x)));
  const per_m = host.is_star && across > 0 ? p.dist(across) / across : p.real ? p.dist(host.radius_m) / host.radius_m : host.radius / host.radius_m;
  const parts = host.is_star ? byItsStar(f.parts, host.radius / host.radius_m / per_m) : p.real || (p.centre && !p.first) ? f.parts : onLogScale(f.parts, host.radius_m, p.first && { r_m: p.first.r_m, drawn_m: p.first.drawn / per_m });
  const own = ownLight(f, host);
  return {
    id: f.address,
    parts,
    rel: host.rel,
    per_m,
    axes: host.is_star ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : host.axes,
    star: host.star,
    star_at: host.is_star ? [0, 0, 0] : [host.star[0] * 1e6, host.star[1] * 1e6, host.star[2] * 1e6],
    ...(f.figures["faces_host"] !== undefined && host.hostward ? { hostward: host.hostward } : {}),
    t_s: p.t_s,
    pixel: p.pixel,
    colour: p.colour,
    selected: p.selected,
    glow: own.glow,
    at_star: host.is_star,
    host_radius_m: host.radius_m,
    ...(p.tables ? { hull: dressOf(f.address, f.kept.dress, p.tables) } : {}),
    ...(f.ground ? { floor: f.ground, lamps: own.lamps } : {}),
    nights: host.is_star ? nightsOf(f.parts, p.t_s, host.radius_m) : null,
  };
}

/** How its outside glows, where it is hot enough to see, and how bright its lamps leave ground on it. No star lights that
 * ground, so the eye is set to the brighter of the two; elsewhere the glow is seen beside the star's light. */
export function ownLight(f: Pick<FormHere, "parts" | "figures" | "settings" | "ground">, host: Pick<FormHost, "is_star" | "star_k" | "radius_m">): { glow: Vec3 | null; lamps: number } {
  const lit = f.settings["lamps_w_m2"] ?? 0;
  const [t, r] = [f.figures["runs_at_k"], shellRadius(f.parts)];
  if (r === null || !host.is_star) return { glow: null, lamps: Math.min(1, lit / EARTH_W_M2) };
  const star = host.star_k ? { t_k: host.star_k, r_m: host.radius_m, d_m: r } : null;
  const glow = hotGlow(t, star)?.rgb ?? null;
  if (f.ground?.lie !== "ball" || !glow) return { glow: drawnGlow(hotGlow(t, star))?.rgb ?? null, lamps: Math.min(1, lit / EARTH_W_M2) };
  const lamps = star ? Math.min(1, lit / daylightFlux(star)) : 0;
  const most = Math.max(...glow, lamps);
  return { glow: glow.map((x) => x / most) as Vec3, lamps: lamps / most };
}
/** Sunlight on level ground on Earth, over a day and a night: what lamps are measured by. */
const EARTH_W_M2 = 340;

/** For Wireframe: its faces and its own lines. */
export function formShapes(f: GpuForm): WireShape[] {
  // Rebuilt as the eye moves, since a cable is kept wide enough to see: its place is its version.
  const version = [f.per_m, ...f.rel, f.t_s, f.colour].join();
  return formMeshes(f).map((m) => ({ key: m.key, version, at: f.rel, positions: m.positions, index: m.index, lines: m.lines, colour: f.colour }));
}

/** Its lines alone, from the eye: the plain 3D chart and the 2D picture. */
export function formLines(f: GpuForm): Vec3[][] {
  return formMeshes(f).flatMap((m) => m.lines.map((l) => l.map((q): Vec3 => [q[0] + f.rel[0], q[1] + f.rel[1], q[2] + f.rel[2]])));
}

/** What they all do to the light that reaches a world: those at it, and those round its star. */
export const lightAfter = (forms: readonly FormHere[], world: string, star: Vec3) =>
  formLight(forms.flatMap((f) => (f.worlds ?? []).filter((w) => w.address === world).map((w) => ({ parts: f.host === world ? f.parts : [], takes: w.takes, adds: w.adds }))), star);

/** How far out one stands from its host's middle, metres, where it goes right round it; none for a cable or a sheet. */
export function formReach(f: FormHere): number | null {
  return formRingAt(f.parts);
}
