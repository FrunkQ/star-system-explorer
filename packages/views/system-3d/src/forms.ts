// MG1: the system's megastructures in the 3D picture: which are in this frame, and at what scale. Their shapes are the
// kernel's (`built_forms`), drawn by renderer forms.ts.
import { byItsStar, dressOf, drawnGlow, formAnchor, formLight, formMiddle, hasHull, hotGlow, nightsOf, onLogScale, shellRadius, standsAt, type FormDraw, type FormMiddle, type GpuForm, type HullTables, type Vec3, type WireShape, formMeshes } from "../../../renderer/src/index.ts";
import type { FormHere } from "../../../ui-contract/src/index.ts";

export { formAnchor, formMiddle, hasHull };
export type { FormHere, FormMiddle, GpuForm };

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

/** One ready to draw. */
export function formDrawn(f: FormHere, p: FormPlace): GpuForm | null {
  const { host } = p;
  if (!f.parts.length || !(host.radius_m > 0)) return null;
  // Round a star: the frame's own distances at the ring itself, so it lies among the orbits where it should. Round a
  // world: true to the ball it stands on in Real; in Readable its heights go as the moons' distances do.
  const across = Math.max(0, ...f.parts.map((x) => standsAt(x)));
  const per_m = host.is_star && across > 0 ? p.dist(across) / across : p.real ? p.dist(host.radius_m) / host.radius_m : host.radius / host.radius_m;
  const parts = host.is_star ? byItsStar(f.parts, host.radius / host.radius_m / per_m) : p.real || (p.centre && !p.first) ? f.parts : onLogScale(f.parts, host.radius_m, p.first && { r_m: p.first.r_m, drawn_m: p.first.drawn / per_m });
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
    glow: glowOf(f, host),
    at_star: host.is_star,
    host_radius_m: host.radius_m,
    ...(p.tables ? { hull: dressOf(f.address, f.kept.dress, p.tables) } : {}),
    nights: host.is_star ? nightsOf(f.parts, p.t_s, host.radius_m) : null,
  };
}

/** How its outside glows, where it is hot enough to see. */
function glowOf(f: FormHere, host: FormHost): [number, number, number] | null {
  const [t, r] = [f.figures["runs_at_k"], shellRadius(f.parts)];
  if (r === null || !host.is_star) return null;
  return drawnGlow(hotGlow(t, host.star_k ? { t_k: host.star_k, r_m: host.radius_m, d_m: r } : null))?.rgb ?? null;
}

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
