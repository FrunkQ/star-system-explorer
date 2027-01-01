// The ship builder's working view (CM14b, to the mock-up Alex accepted: sse4/handover-screens/CM-builder-mockup/):
// the build in 3D, part by part so a part can be pressed and painted; the blueprint room behind it with the side, top
// and front drawings cast on its walls by a camera that never moves (ruling 14A.2: the blueprint does not turn with
// the model); and the glowing connection points while a part is being placed. Geometry and lookups only: the pieces
// come from ship-build.ts through the same ship-mesh.ts every ship uses, and nothing here works out a figure. A layer
// of the world stage (step D): the stage makes the canvas's renderer (clear, so the blueprint room's page shows),
// sizes it and runs the frames.
import { AdditiveBlending, AmbientLight, Box3, CylinderGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, type Object3D, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, Scene, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3 } from "three";
import type { StageDevice } from "./stage/stage.ts";
import { shipMesh, type SkinSpec, type Surface } from "./ship-mesh.ts";
import { FINISH_MATERIAL, hexToLinear, Library, type Looks } from "./materials/library.ts";
import { materialMaker, type LibMaterial } from "./materials/gpu-material.ts";
import type { Material as LookMaterial } from "./materials/material.ts";
import type { ShipLayout } from "./ship-design.ts";
import type { PlacedPart } from "./ship-build.ts";
import { swept, type ShipFrame, type ShipPose } from "./ship-states.ts";
import { dressFor, finishOf, type Coat, type Dress, wornBy } from "./dress.ts";
import { hotSide, scorchOn } from "./livery-marks.ts";
import { lampGlares } from "./lamp-glare.ts";
import { bayLight, litBays, type Bay, type BayLight } from "./bay-light.ts";
import { hullWindows, lookedInto, windowPieces } from "./hull-windows.ts";
import { partLamps, runningLights, SIMPLE_LIGHTS, type ShipLamp } from "./running-lights.ts";
import { namePaint } from "./name-paint.ts";
import type { Cover } from "./belly-lander.ts";
import { roomSizes } from "./blueprint-room.ts";
import { nameCarrier, partShapes, type Finish } from "./builder-shapes.ts";
import { sayNumber } from "../../ui-contract/src/index.ts";
import type { FacePose } from "./faces/face-look.ts";
import type { FaceWear } from "./faces/face-patch.ts";
import { hullFace, type HullFace } from "./faces/gpu-face.ts";
import { disposeWireEdges, wireMesh, type WireLook } from "./wire-look.ts";

/** A connection point on offer, coloured by its kind as the mock-up's legend. */
export interface BuilderMarker {
  at: [number, number, number];
  kind: "end" | "hull" | "outside" | "bay";
}

export interface BuilderShow {
  layout: Pick<ShipLayout, "pieces">;
  /** The build's parts where they sit: each drawn as what it is (builder-shapes.ts). Without them, the layout's pieces. */
  placed?: readonly PlacedPart[];
  /** The ship's name, lettered along its biggest crew or tank part. */
  name?: string;
  /** Cutaway: bays and habitats open on the viewer's side, so what they hold shows. */
  cut?: boolean;
  /** The part being placed, drawn as a see-through ghost where it would go. */
  ghost?: string | null;
  selected?: readonly string[];
  /** Part key to its paint for its hull and tanks: a colour (#rrggbb), which keeps the surface's textures, or a
   * library material's id (materials/library.ts). */
  paints?: Readonly<Record<string, string>>;
  /** Materials and textures the build adds to the library (a texturized finish of its own). */
  looks?: Looks;
  /** The face it wears (SF1); none: it has none. */
  face?: FaceWear | null;
  /** Its running lights, 0 (none) to 1 (as many as fit); its own light parts glow whatever this says. */
  lights?: number;
  /** How lit its rooms are, 0 (dark) to 1 (`indoorLights`); none said: as usual. */
  indoor?: number;
  /** Its crew's decks have windows where their parts draw none (`windowed`). */
  windows?: boolean;
  markers?: readonly BuilderMarker[];
  hover?: number | null;
  /** Wireframe (WF1): the build drawn through the shared Wireframe looks (wire-look.ts); `true` is Lines. */
  wire?: boolean | WireLook;
  /** Flat's fill: the stage's own colour behind the build (the blueprint's ground); dark blue when left out. */
  wireGround?: string;
  /** Reframe the camera on the build (a ship opened, or "Seen from" pressed). */
  frame?: boolean;
  /** The blueprint's inks from the theme (bench-stage-line, bench-stage-ink): white lines on blue in a light theme,
   * glowing blue on dark in a dark one. */
  ink?: { line: string; label: string };
}

export interface BuilderCamera {
  yaw_deg: number;
  pitch_deg: number;
  zoom: number;
  pan: [number, number];
}

export interface BuilderScene {
  readonly backend: "webgpu" | "webgl2";
  show(s: BuilderShow): void;
  /** Where the parts stand this frame (ship-states.ts), or null for the build as built. Kept until the next call. */
  stand(f: ShipFrame | null): void;
  /** The expression on its face from here on, where it wears one. */
  feel(p: FacePose): void;
  /** Light the lamps lit at this moment, s (null: all, steadily), and say how long until one changes, s (Infinity: never). */
  beat(t_s: number | null): number;
  /** Draw on the stage's renderer, already sized `width` by `height` (drawing pixels: only their ratio is read). */
  draw(c: BuilderCamera, width: number, height: number): void;
  /** The sphere the camera frames and how far it stands (radii at a zoom of 1), as the last draw placed it: for the
   * camera's port (stage/port.ts `ModelFrame`). */
  framing(): { radius_m: number; dist_k: number; fovY: number };
  /** What is under a point of the canvas (CSS pixels): a connection point first, then a part. */
  pick(x: number, y: number, width: number, height: number): { marker: number | null; part: string | null };
  /** Where a point of the build falls on the canvas, in CSS pixels. */
  project(p: [number, number, number], width: number, height: number): [number, number];
  dispose(): void;
}

const ACCENT = new Color("#7FB2FF");
/** Wireframe: Flat's fill when the view names no stage colour (the blueprint's deep blue), and a selected part's ink. */
const WIRE_STAGE = "#10294d";
const WIRE_PICKED = "#ffc86b";
const MARK: Record<BuilderMarker["kind"], number> = { end: 0x7fb2ff, hull: 0x6fd39a, outside: 0xf2b35b, bay: 0xc3a6ff };
const fmt = (n: number) => sayNumber(n, 0, { decimals: n >= 100 ? 0 : n < 1 ? 2 : 1 });
/** A shape's triangles one after another, nine numbers each. */
const looseTriangles = (g: BufferGeometry): ArrayLike<number> => {
  const at = g.attributes.position!;
  const n = g.index?.count ?? at.count;
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const k = g.index ? g.index.getX(i) : i;
    out.set([at.getX(k), at.getY(k), at.getZ(k)], 3 * i);
  }
  return out;
};
const niceStep = (x: number) => {
  const p = 10 ** Math.floor(Math.log10(x));
  const n = x / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
};

function ringTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  x.strokeStyle = "#fff";
  x.lineWidth = 7;
  x.beginPath();
  x.arc(32, 32, 22, 0, 7);
  x.stroke();
  x.fillStyle = "rgba(255,255,255,.35)";
  x.beginPath();
  x.arc(32, 32, 10, 0, 7);
  x.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function textPlane(text: string, h: number, colour = "#A9CBFF", weight = 500): Mesh {
  const c = document.createElement("canvas");
  const x = c.getContext("2d")!;
  const font = `${weight} 64px "IBM Plex Mono", ui-monospace, monospace`;
  x.font = font;
  const w = Math.ceil(x.measureText(text).width) + 20;
  c.width = w;
  c.height = 90;
  x.font = font;
  x.fillStyle = colour;
  x.textBaseline = "middle";
  x.fillText(text, 10, 46);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  const g = new PlaneGeometry((h * w) / 90, h);
  g.translate((h * w) / 90 / 2, 0, 0);
  return new Mesh(g, new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.85, side: DoubleSide }));
}

/** The builder's view for a layer stage made `clear` (`stage.setLayer(builderLayer(...))`). */
export function builderLayer(skin: SkinSpec, o: { segments: number; /** The material library's pack data (library.ts readLooks). */ looks?: readonly Looks[] }): (d: StageDevice) => BuilderScene {
  return (d) => buildBuilder(d, skin, o);
}

function buildBuilder({ renderer, backend }: StageDevice, skin: SkinSpec, o: Parameters<typeof builderLayer>[1]): BuilderScene {
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);

  const ring = ringTexture();

  const scene = new Scene();
  // A studio's lights (the mock-up's look): a bright sky over a dark floor, a key from above the viewer's shoulder, a
  // softer fill from the far side, so white blankets read white and bare metal still shows its form.
  scene.add(new HemisphereLight(0xe4ecff, 0x2a2e36, 1.5));
  const sun = new DirectionalLight(0xfff6ea, 2.4);
  sun.position.set(0.4, -0.8, 0.7);
  const fill = new DirectionalLight(0xcfdcff, 0.9);
  fill.position.set(-0.6, 0.7, 0.2);
  scene.add(sun, fill, new AmbientLight(0xffffff, 0.25));
  const bg = new Scene();
  const marks = new Scene();
  const cam = new PerspectiveCamera(35, 1, 0.05, 1e6);
  const bgCam = new PerspectiveCamera(35, 1, 0.05, 1e6);

  const lamps = lampGlares();
  scene.add(lamps.group);
  const still = new Matrix4();
  /** The lights of a build as last worked out: a build shown again with only its selection changed keeps them. */
  const lit = new WeakMap<readonly PlacedPart[], { setting: number; run: ShipLamp[] }>();

  const ghostMat = new MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.38, depthWrite: false });
  // The blueprint's inks (the theme's, through show): the room's lines, its drawings' fill and its lettering.
  let ink = { line: new Color("#7FB2FF"), label: "#A9CBFF", key: "" };
  const shadowFill = new MeshBasicMaterial({ color: ink.line, transparent: true, opacity: 0.06, depthWrite: false, side: DoubleSide });
  const lineMat = (opacity: number) => new LineBasicMaterial({ color: ink.line, transparent: true, opacity, depthWrite: false });

  // Every surface from the material library (YD9): the skin's surfaces, painted with a colour or a library finish,
  // and the few finishes that are not a skin surface (solar cells, lit windows, dark openings). The studio's key light
  // gives a white surface 2.4/π back: glow is measured on it. A build's own looks join the library when shown.
  const packLooks = o.looks ?? [];
  let maker = materialMaker(new Library(...packLooks), { backend, white: 2.4 / Math.PI });
  let looksKey = "";
  /** The rooms behind its doors, and their light (bay-light.ts). */
  let bays: BayLight | null = null;
  let inRooms: { b: Bay; lit: number }[] = [];
  let face: HullFace | null = null;
  let feels: FacePose | null = null;
  const finishMaterial = (f: Finish, paint: string | undefined) => finishOf(maker, skin, f, paint);
  // Selected parts get a material of their own (lit with the accent); let them go at the next show.
  let mine: LibMaterial[] = [];

  let ship = new Group();
  let room = new Group();
  let markers: Sprite[] = [];
  let parts: { key: string; mesh: Mesh }[] = [];
  // Everything drawn of each part (its mesh, its wire twin, its lettering), so a state moves them together.
  let drawn: { key: string; o: Object3D; hidden: boolean }[] = [];
  let standing: ShipFrame | null = null;
  // Cables between a part let out and what let it out: one thin rod, stretched per cable.
  const rod = new CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0);
  let cables: Mesh[] = [];
  let cableMat: MeshBasicMaterial | null = null;
  const owned: { dispose(): void }[] = [];
  const disposeAll = () => {
    for (const d of owned.splice(0)) d.dispose();
  };
  let centre = new Vector3();
  let radius = 10;
  let box = { lo: new Vector3(-5, -3, -3), hi: new Vector3(5, 3, 3) };
  let size = { w: 1, h: 1 };
  let roomFor = "";
  /** What the room's drawings depend on besides the build's size: looks, inks, name. */
  let roomLook = "";
  let title = "";

  const geometryOf = (b: NonNullable<ReturnType<typeof shipMesh>["surfaces"][Surface]>) => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(b.positions, 3));
    g.setAttribute("normal", new BufferAttribute(b.normals, 3));
    g.setAttribute("uv", new BufferAttribute(b.uvs, 2));
    g.setIndex(new BufferAttribute(b.indices, 1));
    owned.push(g);
    return g;
  };

  function buildRoom(): void {
    bg.remove(room);
    room = new Group();
    bg.add(room);
    // The build's frame: x along the ship (nose to the viewer's right), y away from the viewer, z up.
    const lo = box.lo;
    const hi = box.hi;
    const len = hi.x - lo.x;
    const hy = hi.y - lo.y;
    const hz = hi.z - lo.z;
    const cx = (lo.x + hi.x) / 2;
    const { pad, half: R, letter: th, off: stand } = roomSizes(len, hy, hz);
    const X0 = lo.x - pad;
    const X1 = hi.x + pad;
    const Y1 = R;
    const Y0 = -R;
    const Z0 = -R;
    const step = niceStep(Math.max(len, hy, hz) / 14);
    // On a light blueprint (white lines on blue) the lines carry more; on the dark bench they glow faint.
    const paper = ink.line.r * 0.3 + ink.line.g * 0.59 + ink.line.b * 0.11 > 0.75;
    const op = (o: number) => Math.min(1, paper ? o * 2.2 : o);
    const lines = (pts: number[], o: number) => {
      const bgeo = new BufferGeometry();
      bgeo.setAttribute("position", new Float32BufferAttribute(pts, 3));
      const m = lineMat(op(o));
      owned.push(bgeo, m);
      return new LineSegments(bgeo, m);
    };
    // A grid on a wall: (u, v) in [u0, u1] x [v0, v1] mapped into the room, every fifth line stronger, with its frame.
    const grid = (u0: number, u1: number, v0: number, v1: number, at: (u: number, v: number) => number[]) => {
      const minor: number[] = [];
      const major: number[] = [];
      for (let u = Math.ceil(u0 / step) * step; u <= u1; u += step) (Math.round(u / step) % 5 ? minor : major).push(...at(u, v0), ...at(u, v1));
      for (let v = Math.ceil(v0 / step) * step; v <= v1; v += step) (Math.round(v / step) % 5 ? minor : major).push(...at(u0, v), ...at(u1, v));
      const frame = [...at(u0, v0), ...at(u1, v0), ...at(u1, v0), ...at(u1, v1), ...at(u1, v1), ...at(u0, v1), ...at(u0, v1), ...at(u0, v0)];
      const g = new Group();
      g.add(lines(minor, 0.07), lines(major, 0.17), lines(frame, 0.3));
      return g;
    };
    // The build flattened onto a wall: its own parts, drawn as a faint fill.
    const flat = () => {
      const g = new Group();
      for (const p of parts) {
        const at = standing?.pose.moved.get(p.key);
        if (standing?.pose.gone.has(p.key)) continue;
        const m = new Mesh(p.mesh.geometry, shadowFill);
        if (at) (m.matrixAutoUpdate = false), m.matrix.copy(at);
        g.add(m);
      }
      return g;
    };
    // A label lying on a wall, facing `face`, its letters' up along `up`; centred on `at` when asked.
    const label = (t: string, at: Vector3, face: Vector3, up: Vector3, o: { h?: number; centre?: boolean; bold?: boolean; fade?: number } = {}) => {
      const m = textPlane(t, o.h ?? th, ink.label, o.bold ? 700 : 500);
      const mat = m.material as MeshBasicMaterial;
      mat.opacity = Math.min(1, (o.fade ?? 0.85) * (paper ? 1.1 : 1));
      owned.push(m.geometry, mat, mat.map!);
      const along = new Vector3().crossVectors(up, face).normalize();
      m.geometry.computeBoundingBox();
      const w = m.geometry.boundingBox!.max.x;
      m.position.copy(at).addScaledVector(along, o.centre ? -w / 2 : 0);
      m.up.copy(up);
      m.lookAt(m.position.clone().add(face));
      return m;
    };
    const Z = new Vector3(0, 0, 1);
    const Y = new Vector3(0, 1, 0);
    const X = new Vector3(1, 0, 0);
    // Drawing clutter, as a draughtsman leaves it: dimension lines with arrows and figures, dash-dot centre lines,
    // construction circles, a ruler along the sheet's edge, a title block and notes. All from the build's own sizes.
    const dash = (a: number[], b: number[], dashDot: boolean) => {
      const pts: number[] = [];
      const d = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
      const L = Math.hypot(d[0]!, d[1]!, d[2]!);
      const at = (t: number) => [a[0]! + (d[0]! * t) / L, a[1]! + (d[1]! * t) / L, a[2]! + (d[2]! * t) / L];
      const long = step * 0.8;
      const gap = step * 0.18;
      for (let t = 0; t < L; t += long + gap * (dashDot ? 3 : 1)) {
        pts.push(...at(t), ...at(Math.min(L, t + long)));
        if (dashDot && t + long + gap * 1.5 < L) pts.push(...at(t + long + gap), ...at(t + long + gap * 1.6));
      }
      return pts;
    };
    // A dimension between a and b (wall coordinates), set off by `off`, with arrowheads and its figure.
    const dimension = (at: (u: number, v: number) => number[], a: [number, number], b: [number, number], off: [number, number], text: string, face: Vector3, up: Vector3, along: Vector3) => {
      const ext = 1.15;
      const pa: [number, number] = [a[0] + off[0], a[1] + off[1]];
      const pb: [number, number] = [b[0] + off[0], b[1] + off[1]];
      const pts = [...at(a[0] + off[0] * 0.15, a[1] + off[1] * 0.15), ...at(a[0] + off[0] * ext, a[1] + off[1] * ext), ...at(b[0] + off[0] * 0.15, b[1] + off[1] * 0.15), ...at(b[0] + off[0] * ext, b[1] + off[1] * ext), ...at(...pa), ...at(...pb)];
      const du = pb[0] - pa[0];
      const dv = pb[1] - pa[1];
      const L = Math.hypot(du, dv) || 1;
      const [ux, uy] = [du / L, dv / L];
      const ah = Math.min(th * 0.7, L * 0.12);
      for (const [p, sgn] of [[pa, 1], [pb, -1]] as [[number, number], number][]) {
        for (const k of [0.35, -0.35]) pts.push(...at(...p), ...at(p[0] + sgn * ah * (ux - k * uy), p[1] + sgn * ah * (uy + k * ux)));
      }
      const mid = at((pa[0] + pb[0]) / 2 + off[0] * 0.35, (pa[1] + pb[1]) / 2 + off[1] * 0.35);
      const g = new Group();
      g.add(lines(pts, 0.45), label(text, new Vector3(...mid), face, up, { h: th * 1.1, centre: along.lengthSq() > 0, fade: 0.9 }));
      return g;
    };
    const clutter = new Group();
    const ys = Y1 - 0.04 * stand;
    const sideAt = (u: number, v: number) => [u, ys, v];
    const floorAt = (u: number, v: number) => [u, v, Z0 + 0.04 * stand];
    const endAt = (u: number, v: number) => [X0 + 0.04 * stand, u, v];
    const gap = Math.max(th * 1.6, step * 1.2);
    const cz = (lo.z + hi.z) / 2;
    const cy = (lo.y + hi.y) / 2;
    const toWall = new Vector3(0, -1, 0);
    // Side wall: overall length below the drawing, height beyond its nose, the centre line through it.
    clutter.add(dimension(sideAt, [lo.x, lo.z], [hi.x, lo.z], [0, -gap], `${fmt(len)}`, toWall, Z, X));
    clutter.add(dimension(sideAt, [hi.x, lo.z], [hi.x, hi.z], [gap, 0], `${fmt(hz)}`, toWall, Z, new Vector3()));
    clutter.add(lines(dash(sideAt(lo.x - pad * 0.6, cz), sideAt(hi.x + pad * 0.6, cz), true), 0.35));
    // Floor: the width across, the centre line along.
    clutter.add(dimension(floorAt, [hi.x, lo.y], [hi.x, hi.y], [gap, 0], `${fmt(hy)}`, Z, Y, new Vector3()));
    clutter.add(lines(dash(floorAt(lo.x - pad * 0.6, cy), floorAt(hi.x + pad * 0.6, cy), true), 0.3));
    // End wall: cross hairs on the axis and a construction circle round each part's section, dashed.
    clutter.add(lines([...dash(endAt(cy - (hy / 2 + gap), cz), endAt(cy + hy / 2 + gap, cz), true), ...dash(endAt(cy, cz - (hz / 2 + gap)), endAt(cy, cz + hz / 2 + gap), true)], 0.35));
    const circles: number[] = [];
    for (const p of parts.slice(0, 40)) {
      const b = p.mesh.geometry.boundingBox;
      if (!b) continue;
      const r = Math.max(b.max.y - b.min.y, b.max.z - b.min.z) / 2;
      const c0 = [(b.max.y + b.min.y) / 2, (b.max.z + b.min.z) / 2];
      if (!(r > step * 0.2)) continue;
      const n = 48;
      for (let i = 0; i < n; i += 2) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        circles.push(...endAt(c0[0]! + r * Math.cos(a0), c0[1]! + r * Math.sin(a0)), ...endAt(c0[0]! + r * Math.cos(a1), c0[1]! + r * Math.sin(a1)));
      }
    }
    if (circles.length) clutter.add(lines(circles, 0.22));
    // A ruler along the side wall's foot: a tick each step, a figure each fifth, from the build's stern.
    const ruler: number[] = [];
    const rv = Z0 + th * 0.4;
    for (let u = lo.x, i = 0; u <= X1 - th; u += step, i++) {
      ruler.push(...sideAt(u, Z0), ...sideAt(u, Z0 + (i % 5 ? th * 0.25 : th * 0.5)));
      if (i % 5 === 0 && i) clutter.add(label(fmt(i * step), new Vector3(...sideAt(u, rv + th * 0.35)), toWall, Z, { h: th * 0.75, centre: true, fade: 0.75 }));
    }
    clutter.add(lines(ruler, 0.4));
    // The title block in the side wall's far corner, and notes on the floor.
    const W = Math.min((X1 - X0) * 0.4, th * 24);
    const rowH = th * 1.6;
    const tu0 = X1 - W - th * 0.4;
    const tu1 = X1 - th * 0.4;
    const tv0 = Z0 + th * 1.4;
    const rows = 4;
    const tv1 = tv0 + rowH * rows;
    const tb = [...sideAt(tu0, tv0), ...sideAt(tu1, tv0), ...sideAt(tu1, tv0), ...sideAt(tu1, tv1), ...sideAt(tu1, tv1), ...sideAt(tu0, tv1), ...sideAt(tu0, tv1), ...sideAt(tu0, tv0)];
    for (let i = 1; i < rows; i++) tb.push(...sideAt(tu0, tv0 + rowH * i), ...sideAt(tu1, tv0 + rowH * i));
    tb.push(...sideAt(tu0 + W * 0.5, tv0), ...sideAt(tu0 + W * 0.5, tv0 + rowH * 2));
    clutter.add(lines(tb, 0.55));
    const code = [...(title || "build")].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 9000, 7) + 1000;
    const cell = (t: string, u: number, row: number, o: { bold?: boolean; h?: number } = {}) => clutter.add(label(t, new Vector3(...sideAt(u + th * 0.3, tv0 + rowH * (row + 0.5))), toWall, Z, { h: o.h ?? th * 0.85, bold: o.bold, fade: 0.95 }));
    cell((title || "UNTITLED BUILD").toUpperCase().slice(0, 28), tu0, 3, { bold: true, h: th * 1.1 });
    cell(`${parts.length} PARTS · ${fmt(len)} M OVERALL`, tu0, 2);
    cell("SCALE  NTS", tu0, 1);
    cell(`DWG  SSE-${code}`, tu0 + W * 0.5, 1);
    cell("UNITS  METRES", tu0, 0);
    cell("SHEET  1 OF 1", tu0 + W * 0.5, 0);
    const nu = X0 + th;
    const nv = Y0 + th * 1.2;
    ["NOTES", "1. ALL DIMENSIONS IN METRES.", "2. DO NOT SCALE FROM THIS DRAWING.", "3. PARTS CLIP AT MARKED POINTS ONLY."].forEach((t, i) => clutter.add(label(t, new Vector3(...floorAt(nu, nv + th * 1.2 * (3 - i))), Z, Y, { h: th * 0.8, bold: i === 0, fade: 0.8 })));
    // The far wall: the side drawing (y flattened).
    const side = flat();
    side.scale.y = 0.0005;
    side.position.y = Y1 - 0.05 * stand;
    const sg = grid(X0, X1, Z0, R, (u, v) => [u, Y1, v]);
    const sl = label(`SIDE · ${fmt(len)} m long · ${fmt(hz)} m high`, new Vector3(X0 + th, Y1 - 0.1 * stand, R - th * 1.2), toWall, Z);
    // The floor: the top drawing (z flattened).
    const top = flat();
    top.scale.z = 0.0005;
    top.position.z = Z0 + 0.05 * stand;
    const tg = grid(X0, X1, Y0, Y1, (u, v) => [u, v, Z0]);
    const tl = label(`TOP · ${fmt(len)} m long · ${fmt(hy)} m across`, new Vector3(X0 + th, Y1 - th * 1.6, Z0 + 0.1 * stand), Z, Y);
    // The end wall: the front drawing (x flattened), at the far end from the viewer.
    const end = flat();
    end.scale.x = 0.0005;
    end.position.x = X0 + 0.05 * stand;
    const eg = grid(Y0, Y1, Z0, R, (u, v) => [X0, u, v]);
    const el = label(`FRONT · ${fmt(Math.max(hy, hz))} m across`, new Vector3(X0 + 0.1 * stand, Y0 + th, R - th * 1.2), X, Z);
    room.add(side, sg, sl, top, tg, tl, end, eg, el, clutter);
    // The fixed three-quarter camera that frames the room's corner from the viewer's side (the -y side, past the nose).
    const c = new Vector3(cx, 0, 0);
    const rr = 0.5 * Math.hypot(X1 - X0, 2 * R, 2 * R);
    bgCam.aspect = Math.max(0.3, size.w / Math.max(1, size.h));
    bgCam.near = rr * 0.01;
    bgCam.far = rr * 10;
    bgCam.up.copy(Z);
    const half = (bgCam.fov * Math.PI) / 360;
    const fit = Math.min(half, Math.atan(Math.tan(half) * bgCam.aspect));
    const D = (rr / Math.sin(fit)) * 0.92;
    bgCam.position.copy(c).addScaledVector(new Vector3(0.62, -0.69, 0.38).normalize(), D);
    bgCam.lookAt(c);
    bgCam.updateProjectionMatrix();
  }

  /** The box round the build as a pose has it: what is let go, or on its way out, is left out. */
  function boxOf(pose: ShipPose | null): { lo: Vector3; hi: Vector3 } {
    const lo = new Vector3(Infinity, Infinity, Infinity);
    const hi = new Vector3(-Infinity, -Infinity, -Infinity);
    const b = new Box3();
    for (const p of parts) {
      if (pose && (pose.gone.has(p.key) || pose.leaving.has(p.key))) continue;
      const g = p.mesh.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      b.copy(g.boundingBox!);
      const at = pose?.moved.get(p.key);
      if (at) b.applyMatrix4(at);
      const all = pose ? swept(b, pose, p.key) : b;
      lo.min(all.min);
      hi.max(all.max);
    }
    if (!Number.isFinite(lo.x)) lo.set(-5, -3, -3), hi.set(5, 3, 3);
    return { lo, hi };
  }
  // A pose's own number: the room is drawn again for another pose even when the build's size is the same.
  const poseIds = new WeakMap<ShipPose, number>();
  let poseCount = 0;
  const poseId = (p: ShipPose) => {
    let id = poseIds.get(p);
    if (!id) poseIds.set(p, (id = ++poseCount));
    return id;
  };
  let spheres = new WeakMap<ShipPose, { c: Vector3; r: number }>();
  /** The sphere the camera frames for a pose: round its box, or for a turning ship round the point it turns about. */
  function sphereOf(pose: ShipPose): { c: Vector3; r: number } {
    let s = spheres.get(pose);
    if (s) return s;
    const { lo, hi } = boxOf(pose);
    if (pose.spin) {
      const c = new Vector3(...pose.spin.centre);
      s = { c, r: Math.hypot(Math.max(hi.x - c.x, c.x - lo.x), Math.max(hi.y - c.y, c.y - lo.y), Math.max(hi.z - c.z, c.z - lo.z)) };
    } else s = { c: lo.clone().add(hi).multiplyScalar(0.5), r: 0.5 * hi.distanceTo(lo) };
    spheres.set(pose, s);
    return s;
  }
  /** The light behind each open door, where its part is now. */
  function lightRooms(): void {
    inRooms.forEach(({ b, lit: k }, i) => bays?.set(i, standing ? standing.at(b.key).multiply(b.to) : b.to, k, 2.4 / Math.PI));
  }
  /** Put every part where the pose has it, string the cables, frame the camera, and redraw the room once settled. */
  function place(): void {
    const f = standing;
    const m = new Matrix4();
    for (const d of drawn) {
      d.o.matrixAutoUpdate = false;
      if (f) f.at(d.key, d.o.matrix);
      else d.o.matrix.identity();
      d.o.matrixWorldNeedsUpdate = true;
      d.o.visible = !d.hidden && !f?.pose.gone.has(d.key);
    }
    lightRooms();
    const strung = f?.pose.cables ?? [];
    while (cables.length > strung.length) ship.remove(cables.pop()!);
    strung.forEach((c, i) => {
      cableMat ??= new MeshBasicMaterial();
      cableMat.color.copy(ink.line).lerp(new Color("#ffffff"), 0.35);
      let o = cables[i];
      if (!o) {
        cables.push((o = new Mesh(rod, cableMat)));
        o.matrixAutoUpdate = false;
      }
      if (o.parent !== ship) ship.add(o);
      const from = new Vector3(...c.from);
      const along = new Vector3(...c.to).sub(from);
      const L = Math.max(1e-6, along.length());
      const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.divideScalar(L));
      m.compose(from, q, new Vector3(c.radius_m, L, c.radius_m));
      o.matrix.multiplyMatrices(f!.turn, m);
      o.matrixWorldNeedsUpdate = true;
    });
    ship.updateMatrixWorld(true);
    if (!f) return;
    const [a, b, k] = f.fit;
    const [sa, sb] = [sphereOf(a), sphereOf(b)];
    centre = sa.c.clone().lerp(sb.c, k);
    radius = sa.r + (sb.r - sa.r) * k;
    if (f.changing) return;
    box = boxOf(f.pose);
    drawRoom();
  }
  /** Draw the room again when the build's size or look has changed. */
  function drawRoom(): boolean {
    const shape = `${[...box.lo.toArray(), ...box.hi.toArray()].map((v) => Math.round(v * 100))}|${roomLook}|${standing ? poseId(standing.pose) : 0}`;
    if (roomFor === shape) return false;
    roomFor = shape;
    buildRoom();
    return true;
  }

  return {
    backend,
    stand(f) {
      if (!f && !standing) return;
      const was = standing;
      standing = f;
      place();
      if (!f && was) {
        box = boxOf(null);
        centre = box.lo.clone().add(box.hi).multiplyScalar(0.5);
        radius = 0.5 * box.hi.distanceTo(box.lo);
        drawRoom();
      }
    },
    show(s) {
      scene.remove(ship);
      disposeAll();
      for (const m of mine.splice(0)) maker.release(m);
      // A build's own looks (a texturized finish) join the library; a new set of them makes a new maker.
      const isGhost = (key: string) => !!s.ghost && (key === s.ghost || key.startsWith(`${s.ghost}-`));
      const indoor = s.indoor ?? SIMPLE_LIGHTS;
      const rooms = indoor > 0 && !s.wire && s.placed ? litBays(s.placed.filter((q) => !isGhost(q.key))) : [];
      const key = JSON.stringify([s.looks ?? null, rooms.map((b) => b.room)]);
      if (key !== looksKey) {
        maker.dispose();
        bays = rooms.length ? bayLight(rooms.map((b) => b.room)) : null;
        maker = materialMaker(new Library(...packLooks, s.looks), { backend, white: 2.4 / Math.PI, ...(bays ? { extraLight: bays.falls } : {}) });
        looksKey = key;
      }
      maker.setLights(indoor);
      inRooms = rooms.map((b) => ({ b, lit: indoor }));
      lightRooms();
      ship = new Group();
      scene.add(ship);
      parts = [];
      drawn = [];
      spheres = new WeakMap();
      const sel = new Set(s.selected ?? []);
      const wireLook: WireLook | null = s.wire === true ? "lines" : s.wire ? s.wire : null;
      const livery = s.looks?.livery;
      const worn: Dress | null = s.placed?.length ? dressFor(maker, { name: s.name ?? "", placed: s.placed.filter((q) => !isGhost(q.key)), livery }) : null;
      if (worn) owned.push(worn);
      const coats = new Map<string, LibMaterial>();
      const addMesh = (key: string, g: BufferGeometry, look: { m: LookMaterial; side: "front" | "double" }, coat: Coat | null = null, letter: ReturnType<typeof namePaint> | null = null) => {
        const ghost = isGhost(key);
        owned.push(g);
        let mat: LibMaterial["material"] | null = null;
        if (!ghost && coat && worn) {
          // One material for each cover (and one more for the picked parts): the colours are in the geometry.
          const id = `${coat.cover}|${sel.has(key)}|${!!letter}`;
          let lm = coats.get(id);
          if (!lm) {
            coats.set(id, (lm = maker.make(coat.m, { side: "double", own: true, ...worn.painted(coat.cover, letter?.over) })));
            if (sel.has(key)) lm.addGlow([ACCENT.r, ACCENT.g, ACCENT.b], 0.35);
            mine.push(lm);
          }
          mat = lm.material;
        } else if (!ghost) {
          if (sel.has(key) || letter) {
            const lm = maker.make(look.m, { side: look.side, own: true, paint: letter?.over });
            if (sel.has(key)) lm.addGlow([ACCENT.r, ACCENT.g, ACCENT.b], 0.35);
            mine.push(lm);
            mat = lm.material;
          } else mat = maker.make(look.m, { side: look.side }).material;
        }
        const mesh = new Mesh(g, ghost || !mat ? ghostMat : mat);
        mesh.userData.key = ghost ? null : key;
        ship.add(mesh);
        if (!ghost) parts.push({ key, mesh }), drawn.push({ key, o: mesh, hidden: !!wireLook });
        if (wireLook && !ghost) {
          // Wireframe (WF1): the part through the shared looks, in the blueprint's ink (the accent when selected); the
          // solid part stays for picking, unseen.
          mesh.visible = false;
          const w = wireMesh(g, wireLook, sel.has(key) ? WIRE_PICKED : `#${ink.line.getHexString()}`, s.wireGround ?? WIRE_STAGE);
          owned.push({ dispose: () => disposeWireEdges(g) });
          ship.add(w);
          drawn.push({ key, o: w, hidden: false });
        }
      };
      if (s.placed?.length) {
        // The ship's name is paint on its part, not a sheet in front of it: it follows the hull and wears with it.
        const host = s.name && !s.wire ? nameCarrier(s.placed.filter((q) => !isGhost(q.key))) : null;
        let letter: ReturnType<typeof namePaint> | null = null;
        if (host && s.name && !(s.cut && host.part.kind !== "tank")) {
          // The ink stands off the colour of what it is on (its paint or finish, through the library).
          letter = namePaint(host, s.name, maker.library.resolve(finishMaterial(host.part.kind === "habitat" ? "hull" : "tanks", s.paints?.[host.key]).m).colour);
          owned.push(letter);
        }
        // Not on a hull cut open or drawn in lines, nor on a part only being tried.
        const panes = s.windows && !s.cut && !wireLook ? windowPieces(hullWindows(s.ghost ? s.placed.filter((q) => !isGhost(q.key)) : s.placed)) : null;
        for (const q of s.placed) {
          const own = partShapes(q, o.segments, { cut: s.cut === true });
          const lit = indoor > 0 && !s.cut && !wireLook && !q.built.unlit;
          for (const p of [...(lit ? lookedInto(own) : own), ...(panes?.get(q.key) ?? [])])
            addMesh(q.key, p.geometry, wornBy(maker, skin, p, s.paints?.[q.key]), (p.material ? null : worn?.coat(p.geometry, p.finish, s.paints?.[q.key])) ?? null, q === host && !p.material && (p.finish === "hull" || p.finish === "tanks") ? letter : null);
        }
      } else {
        const keys = [...new Set(s.layout.pieces.map((p) => p.member ?? ""))];
        for (const key of keys) {
          const pieces = s.layout.pieces.filter((p) => (p.member ?? "") === key);
          if (!pieces.length) continue;
          const m = shipMesh({ ...s.layout, pieces }, { segments: o.segments, panel_m: 1 });
          for (const [name, b] of Object.entries(m.surfaces) as [Surface, NonNullable<(typeof m.surfaces)[Surface]>][]) {
            const paint = s.paints?.[key];
            addMesh(key, geometryOf(b), finishMaterial(name, paint));
          }
        }
      }
      const aboard = (s.placed ?? []).filter((q) => !isGhost(q.key));
      face = s.face && !wireLook && aboard.length ? hullFace(aboard, s.face, parts.map((p) => looseTriangles(p.mesh.geometry)), 2.4 / Math.PI) : null;
      if (face) {
        owned.push(face);
        if (feels) face.set(feels);
        for (const { key: on, mesh } of face.sheets) ship.add(mesh), drawn.push({ key: on, o: mesh, hidden: false });
      }
      let run: ShipLamp[] = [];
      if (s.placed && s.lights && !s.wire) {
        const had = lit.get(s.placed);
        run = had?.setting === s.lights ? had.run : runningLights(aboard, s.lights);
        lit.set(s.placed, { setting: s.lights, run });
      }
      lamps.set(s.wire ? [] : [...partLamps(aboard), ...run]);
      ship.updateMatrixWorld(true);
      // Frame on the build without its ghost, so the camera holds still while a part is tried at each point.
      box = boxOf(null);
      const { lo, hi } = box;
      if (s.ink && `${s.ink.line}|${s.ink.label}` !== ink.key) {
        ink = { line: new Color(s.ink.line), label: s.ink.label, key: `${s.ink.line}|${s.ink.label}` };
        shadowFill.color.copy(ink.line);
      }
      if ((s.name ?? "") !== title) title = s.name ?? "";
      roomLook = `${parts.length}|${s.wire}|${s.cut}|${ink.key}|${title}`;
      if (standing) place();
      else if (drawRoom() || s.frame) {
        centre = lo.clone().add(hi).multiplyScalar(0.5);
        radius = 0.5 * hi.distanceTo(lo);
      }
      // The connection points: rings that always face the camera and draw over the build.
      for (const m of markers) marks.remove(m);
      markers = [];
      const ringSize = Math.max(0.5, (hi.x - lo.x) * 0.03);
      (s.markers ?? []).forEach((mk, i) => {
        const sm = new SpriteMaterial({ map: ring, color: MARK[mk.kind], depthTest: false, transparent: true, blending: i === s.hover ? AdditiveBlending : undefined });
        owned.push(sm);
        const sp = new Sprite(sm);
        const k = i === s.hover ? 1.5 : 1;
        sp.scale.set(ringSize * k, ringSize * k, 1);
        sp.position.set(...mk.at);
        sp.userData.index = i;
        marks.add(sp);
        markers.push(sp);
      });
    },
    framing() {
      const half = (cam.fov * Math.PI) / 360;
      const fit = Math.min(half, Math.atan(Math.tan(half) * cam.aspect));
      return { radius_m: radius, dist_k: 1.15 / Math.sin(fit), fovY: (cam.fov * Math.PI) / 180 };
    },
    feel(p) {
      feels = p;
      face?.set(p);
    },
    beat: (t_s) => lamps.beat(t_s),
    draw(c, width, height) {
      size = { w: width, h: height };
      cam.aspect = width / Math.max(1, height);
      if (Math.abs(bgCam.aspect - Math.max(0.3, cam.aspect)) > 0.01) buildRoom();
      const half = (cam.fov * Math.PI) / 360;
      const fit = Math.min(half, Math.atan(Math.tan(half) * cam.aspect));
      const dist = (radius / Math.sin(fit)) * 1.15 / c.zoom;
      const yaw = (c.yaw_deg * Math.PI) / 180;
      const pitch = (c.pitch_deg * Math.PI) / 180;
      // z up, as every ship view: yaw about z from +x, pitch above the x-y plane.
      const dir = new Vector3(Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch));
      const right = new Vector3(-Math.sin(yaw), Math.cos(yaw), 0);
      const up = new Vector3().crossVectors(dir, right).normalize();
      const at = centre.clone().addScaledVector(right, (c.pan[0] * radius) / c.zoom).addScaledVector(up, (c.pan[1] * radius) / c.zoom);
      cam.position.copy(at).addScaledVector(dir, dist);
      cam.near = Math.max(dist - radius * 4, radius * 1e-3);
      cam.far = dist + radius * 8;
      cam.up.copy(up);
      cam.lookAt(at);
      cam.updateProjectionMatrix();
      const m = new Matrix4();
      lamps.place(cam, (key) => {
        if (!standing) return still;
        if (standing.pose.gone.has(key)) return null;
        return standing.at(key, m);
      });
      renderer.clear();
      renderer.render(bg, bgCam);
      renderer.clearDepth();
      renderer.render(scene, cam);
      renderer.clearDepth();
      renderer.render(marks, cam);
    },
    pick(x, y, width, height) {
      const ray = new Raycaster();
      ray.setFromCamera(new Vector2((x / width) * 2 - 1, -(y / height) * 2 + 1), cam);
      const hit = ray.intersectObjects(markers as Object3D[], false)[0];
      if (hit) return { marker: hit.object.userData.index as number, part: null };
      const ph = ray.intersectObjects(parts.filter((p) => !standing?.pose.gone.has(p.key)).map((p) => p.mesh), false)[0];
      return { marker: null, part: (ph?.object.userData.key as string | undefined) ?? null };
    },
    project(p, width, height) {
      const v = new Vector3(...p).project(cam);
      return [((v.x + 1) / 2) * width, ((1 - v.y) / 2) * height];
    },
    dispose() {
      disposeAll();
      lamps.dispose();
      for (const m of [ghostMat, shadowFill]) m.dispose();
      for (const m of mine.splice(0)) maker.release(m);
      maker.dispose();
      ring.dispose();
      rod.dispose();
      cableMat?.dispose();
    },
  };
}
