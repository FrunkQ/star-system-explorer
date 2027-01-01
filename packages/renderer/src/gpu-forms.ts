// MG1: megastructures' plain whole shapes on the GPU, in the world layer's scene (True). The surfaces are forms.ts's;
// this keeps their materials. A ring's floor, a spun sphere's strip and a Birch planet's top wear the kernel's own plan of
// their ground (built-ground.ts), with made-up cloud over it, and a ring has its nights where the panels stand, its
// cities lit; a mirror and a shade are thin film, bright toward the star and dark behind.
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, DoubleSide, Group, Mesh, Color, Vector2, Vector3, type Scene } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { abs, atan, positionWorld, asin, clamp, dot, float, floor, fract, fwidth, max, min, mix, mx_cell_noise_float, mx_fractal_noise_float, normalize, normalLocal, positionLocal, select, smoothstep, sin, texture, uniform, vec2, uv, vec3 } from "three/tsl";
import { formMeshes, type FormDraw, type FormMesh } from "./forms.ts";
import { dotLook, type FormDress } from "./form-hull.ts";
import type { Vec3 } from "./frames.ts";
import type { GroundPicture } from "./built-ground.ts";

/** A structure in one frame of True. */
export interface GpuForm extends FormDraw {
  /** Its star from its host's middle, the drawing's units; at a ring's own middle, nothing. */
  star_at: Vec3;
  /** A ring's nights (forms.ts `nightsOf`). */
  nights?: { count: number; share: number; edge: number; zero: number } | null;
  /** How brightly its outside glows of its own heat (hot-glow.ts). */
  glow?: [number, number, number] | null;
  /** In True's other bands: a flat level instead of the star's light. */
  emit?: number;
  /** What its hull wears (form-hull.ts); absent, it is plain. */
  hull?: FormDress;
  /** The plan of the ground on it, where it has any; until it is read, bare hull. */
  floor?: GroundPicture | null;
  /** How bright its own lamps leave its ground, beside a star's light at its own distance. */
  lamps?: number;
  /** It goes round a star, not a world; else how big its world is. */
  at_star?: boolean;
  host_radius_m?: number;
  /** Parts drawn as a hull in this frame, left out here: all of one but a ring's floor. */
  instead?: readonly string[];
}

export interface FormsLayer {
  add(scene: Scene, forms: readonly GpuForm[]): void;
  dispose(): void;
}

const TAU = 2 * Math.PI;
/** A picked colour as linear light. */
const rgb = (hex: string) => {
  const c = new Color(hex);
  return vec3(c.r, c.g, c.b);
};
type Rgb = Node<"vec3">;

function groundTexture(p: GroundPicture | null): DataTexture {
  const t = p ? new DataTexture(p.rgba, p.long, p.wide) : new DataTexture(new Uint8Array([70, 72, 76, 0]), 1, 1);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
/** Street light on a night side, beside the day's. */
const STREETS = 0.05;
/** Plots of works and collectors up a spun sphere's sides, to half its strip's width. */
const PLOTS = 5;
/** The widest made-up country seen from close over a ring's floor, metres. */
const NEAR_M = 2.5e6;

/** One structure's own materials and what drives them, and its surfaces while nothing about them changes. */
function kit() {
  const n = { count: uniform(0), share: uniform(0), edge: uniform(0.01), zero: uniform(0), star: uniform(new Vector3(0, 0, 1)), emit: uniform(-1), eye: uniform(new Vector3()), glow: uniform(new Vector3()), paint: uniform(new Vector3()), lamps: uniform(new Vector3()), dressed: uniform(0), floor: uniform(0), stretches: uniform(1), half: uniform(0), lit: uniform(0), lamplight: uniform(0), round: uniform(60), long: uniform(1), wide: uniform(1), clouds: uniform(0), toward: uniform(new Vector2(1, 0)), phase: uniform(0), plots: uniform(1), plot0: uniform(0), plotPart: uniform(0), along: uniform(0), ahead: uniform(new Vector3()), pole: uniform(new Vector3()), from: uniform(new Vector2()), near_m: uniform(1) };
  // How squarely the star falls on it, from the side it is on.
  const inside = dot(normalLocal, n.eye.sub(positionLocal)).greaterThan(0);
  const face = normalLocal.mul(select(inside, float(1), float(-1)));
  const falls = clamp(dot(normalize(face), normalize(n.star.sub(positionLocal))), 0, 1);
  const out = (lit: Rgb) => select(n.emit.greaterThanEqual(0), vec3(n.emit), lit);

  const mat = (node: Rgb) => {
    const m = new MeshBasicNodeMaterial({ side: DoubleSide });
    m.colorNode = out(node);
    return m;
  };
  const jet = () => {
    // Fusion exhaust: far hotter than any star's face, thinning as it goes.
    const m = mat(rgb("#a9c4ff").mul(3));
    m.transparent = true;
    m.depthWrite = false;
    m.opacityNode = float(1).sub(uv().x).pow(1.6).mul(0.8);
    return m;
  };
  const u = uv().x;
  const v = uv().y;
  // The plan of the ground, laid end to end round it; over it thin cloud, noise on the drum itself, so there is no seam.
  // As much of it along the floor as across, a stretch being so many times its width.
  const LONG = n.round;
  const plan = groundTexture(null);
  // A cell of the plan is far bigger than a cove, so from near its edges are broken up: every place asks for a spot a
  // little off its own (by noise at `world`, in cells), and crosses from one cell to the next quickly.
  const breakUp = (world: Node<"vec3">, octaves = 5) => {
    const push = (at: number) => vec2(mx_fractal_noise_float(world.mul(0.23).add(at), octaves, 2.1, 0.6).mul(2.2), mx_fractal_noise_float(world.mul(0.04).add(at), 2, 2.1, 0.6).mul(6));
    const [x, y] = [push(3.1), push(41.7)];
    return { fine: vec2(x.x, y.x), broad: vec2(x.y, y.y) };
  };
  const on = (along: Node<"float">, across: Node<"float">, push: { fine: Node<"vec2">; broad: Node<"vec2"> }) => {
    const cell = vec2(along.mul(n.long), across.mul(n.wide));
    const px = max(fwidth(cell.x), fwidth(cell.y));
    const far = clamp(px.mul(1.5), 0, 1).oneMinus();
    // The wide bends outlast the small ones: along a strip looked down the length of, they are all that is left of a coast.
    const c = cell.add(push.fine.mul(far)).add(push.broad.mul(clamp(px.mul(0.15), 0, 1).oneMinus())).sub(0.5);
    const part = fract(c);
    // An edge is a few pixels wide, however near the eye.
    const soft = clamp(px.mul(1.5), 0.04, 0.3);
    const at = floor(c).add(mix(part, smoothstep(float(0.5).sub(soft), soft.add(0.5), part), far)).add(0.5);
    return texture(plan, vec2(at.x.div(n.long), clamp(at.y, 0.5, n.wide.sub(0.5)).div(n.wide)));
  };
  const round = vec3(sin(u.mul(TAU).add(Math.PI / 2)).mul(LONG), sin(u.mul(TAU)).mul(LONG), v.mul(2.4));
  const around = on(u.mul(n.stretches), v, breakUp(round.mul(n.wide.div(2.4))));
  // From close over a ring's floor a cell of its plan is wider than the picture. What is in it is made up from noise, read
  // by how far each place is from the eye: from the ring's middle a graphics card counts in steps of ten kilometres.
  const by = vec2(dot(positionWorld, n.ahead), dot(positionWorld, n.pole)).div(n.near_m);
  const fine = max(fwidth(by.x), fwidth(by.y));
  const spot = vec3(by.add(n.from), 9);
  const lie = mx_fractal_noise_float(spot, 4, 2.1, 0.55).mul(smoothstep(0.03, 0.2, fine).oneMinus());
  const lay = mx_fractal_noise_float(spot.mul(19), 4, 2.1, 0.6).mul(smoothstep(0.0015, 0.01, fine).oneMinus());
  const country = vec3(around.xyz).mul(lie.mul(0.5).add(lay.mul(0.35)).add(1));
  const lakes = smoothstep(0.42, 0.46, lie.add(lay.mul(0.22))).mul(0.9);
  const ringFloor = mix(country, rgb("#0c2f4e"), lakes);
  const cloudy = (at: Node<"vec3">) => smoothstep(0.05, 0.45, mx_fractal_noise_float(at, 7, 2.2, 0.55)).mul(0.8).mul(n.clouds);
  const white = rgb("#f2f4f6");
  const cloud = cloudy(round.mul(vec3(1.3, 1.3, 1.9)).add(77));
  // On a sphere the same plan is found by the way out from its middle.
  const way = normalize(positionLocal);
  // How far round from the eye: a strip is thousands of stretches long, too many to count from a fixed place in the
  // numbers a graphics card keeps. `phase` is how far into its stretch the eye's own place is.
  const off = atan(way.y.mul(n.toward.x).sub(way.x.mul(n.toward.y)), way.x.mul(n.toward.x).add(way.y.mul(n.toward.y))).div(TAU);
  const lat = asin(clamp(way.z, -1, 1));
  // A place on the strip in half its widths: along it and across.
  const here = vec3(off.mul(TAU).div(n.half.max(1e-9)).add(n.along), lat.div(n.half.max(1e-9)), 0);
  const strip = on(off.mul(n.stretches).add(n.phase), lat.div(n.half.max(1e-9)).mul(0.5).add(0.5), breakUp(here.mul(n.wide.div(2))));
  const inside_m = lat.div(n.half.max(1e-9));
  const stripCloud = cloudy(here.mul(vec3(1.3, 1.9, 1)).add(77));
  // All over a ball the plan is laid in six pieces, one to a side of a cube, so it is squeezed together nowhere. Each
  // piece ends along a ragged line, as land does. A quarter of the way round is half the plan's own width.
  const ragged = (at: number) => mx_fractal_noise_float(way.mul(3).add(at), 6, 2.1, 0.6).mul(0.16);
  const side = vec3(abs(way.x).add(ragged(5)), abs(way.y).add(ragged(23)), abs(way.z).add(ragged(61)));
  const share = n.wide.div(n.long);
  const broken = breakUp(way.mul(n.wide.div(Math.PI)), 8);
  const piece = (out: Node<"float">, a: Node<"float">, b: Node<"float">, k: number) =>
    on(atan(a, abs(out)).div(Math.PI).mul(share).add(select(out.greaterThan(0), float(k / 6), float((k + 3) / 6))).add(1), atan(b, abs(out)).div(Math.PI).add(0.5), broken);
  const [px, py, pz] = [piece(way.x, way.y, way.z, 0), piece(way.y, way.z, way.x, 1), piece(way.z, way.x, way.y, 2)];
  const first = select(side.x.greaterThan(max(side.y, side.z)), float(1), float(0));
  const ball = mix(mix(vec3(pz.xyz), vec3(py.xyz), select(side.y.greaterThan(side.z), float(1), float(0))), vec3(px.xyz), first);
  const inStrip = select(abs(lat).lessThan(n.half), float(1), float(0)).mul(n.lit);
  const streets = rgb("#ffb765").mul(STREETS);
  const turn = fract(u.sub(n.zero.div(TAU)).mul(n.count).add(0.5)).sub(0.5);
  const night = select(n.count.greaterThan(0.5), smoothstep(n.share.div(2).sub(n.edge.div(2)), n.share.div(2).add(n.edge.div(2)), abs(turn)), float(1));
  const hull = rgb("#565b62");
  // Beside the strip, up its sides: works by the strip, fewer the farther up, among fields of collectors with roads between.
  const block = vec2(off.mul(n.plots).add(n.plotPart), inside_m.mul(PLOTS));
  const near = clamp(max(fwidth(block.x), fwidth(block.y)).mul(1.5), 0, 1).oneMinus().mul(n.lit);
  const any = (fine: number, k: number) => mx_cell_noise_float(vec3(floor(block.x.mul(fine)).add(n.plot0.mul(fine)), floor(block.y.mul(fine)), k).add(0.5));
  const plot = fract(block);
  const road = smoothstep(0.0, 0.035, min(min(plot.x, plot.x.oneMinus()), min(plot.y, plot.y.oneMinus())));
  const works = select(any(1, 1).lessThan(smoothstep(1, 6, abs(inside_m)).oneMinus().mul(0.75)), float(1), float(0));
  const shed = any(6, 2).mul(0.5).add(0.5);
  const collectors = mix(rgb("#16233f"), rgb("#39486a"), u.mul(u));
  const walls = mix(collectors, mix(rgb("#4a4a4c"), mix(collectors.mul(any(1, 3).mul(0.5).add(0.75)), rgb("#77746e").mul(shed), works), road), near);
  // Stretched film is never quite flat: each panel leans its own way and sags, so it catches the star here and there.
  const sheen = (cell: Node<"float">) => {
    const turn = cell.mul(TAU);
    const sag = vec2(fract(uv().x.mul(6)).sub(0.5), cell.sub(0.5)).mul(0.25);
    const lean = normalize(normalize(face).add(vec3(sin(turn), sin(turn.add(2)), sin(turn.add(4))).mul(0.12)).add(vec3(sag.x, sag.y, sag.x.negate())));
    const to = normalize(n.star.sub(positionLocal));
    const half = normalize(to.add(normalize(n.eye.sub(positionLocal))));
    const hit = clamp(dot(lean, half), 0, 1);
    return hit.pow(24).mul(0.35).add(hit.pow(220).mul(0.9)).mul(select(falls.greaterThan(0), float(1), float(0)));
  };
  const mats: Record<FormMesh["what"], MeshBasicNodeMaterial> = {
    // Its floor faces the star; the outside of it is bare hull that no star lights.
    band: mat(select(inside, mix(ringFloor, white, cloud).mul(falls).mul(night).add(streets.mul(around.w).mul(float(1).sub(night)).mul(cloud.oneMinus())), vec3(hull).mul(0.02))),
    wall: mat(rgb("#9aa0a6").mul(night).mul(0.35)),
    panel: mat(rgb("#20242b").mul(falls.mul(0.9).add(0.01))),
    // Collectors: dark blue glass toward the star, bare metal behind that no star lights, but for the heat it gives back.
    plate: mat(select(inside, mix(walls, mix(vec3(strip.xyz), white, stripCloud), inStrip).mul(falls), vec3(hull).mul(0.012).add(vec3(n.glow)))),
    // Ground under its own lamps, and what its heat adds. What stands higher is a little cooler.
    ground: mat(vec3(n.glow).mul(mx_fractal_noise_float(way.mul(5), 6, 2.1, 0.55).mul(0.45).add(0.85)).add(mix(ball, white, cloudy(way.mul(vec3(4, 4, 7)).add(77))).mul(n.lamplight)).add(vec3(hull).mul(0.004))),
    // Plating in bands and blocks with a trench at its middle: a stand-in until its hull is designed.
    ball: mat(select(n.dressed.greaterThan(0.5), vec3(n.paint).mul(falls).add(vec3(n.lamps)), (() => {
      const block = fract(sin(floor(u.mul(36)).mul(12.99).add(floor(v.mul(72)).mul(78.2))).mul(43758.5));
      const trench = smoothstep(0.006, 0.01, abs(u.sub(0.5)));
      return rgb("#8d939b").mul(block.mul(0.28).add(0.72)).mul(mix(float(0.25), float(1), trench)).mul(falls.add(0.004));
    })())),
    jet: jet(),
    cable: mat(rgb("#c9d2dc").mul(0.6)),
    mirror: mat((() => {
      // Film on a frame: rings and ribs, a few hundredths of the light scattered to the side.
      const ribs = smoothstep(0.46, 0.49, abs(fract(v.mul(24)).sub(0.5))).max(smoothstep(0.44, 0.48, abs(fract(u.mul(6)).sub(0.5))));
      const cell = fract(sin(floor(u.mul(6)).mul(12.99).add(floor(v.mul(24)).mul(78.2))).mul(43758.5));
      return rgb("#dfe7ee").mul(mix(cell.mul(0.18).add(0.42), float(0.2), ribs).mul(falls).add(sheen(cell).mul(ribs.oneMinus())));
    })()),
    shade: mat((() => {
      const ribs = smoothstep(0.46, 0.49, abs(fract(v.mul(12)).sub(0.5))).max(smoothstep(0.44, 0.48, abs(fract(u.mul(6)).sub(0.5))));
      const cell = fract(sin(floor(u.mul(6)).mul(12.99).add(floor(v.mul(12)).mul(78.2))).mul(43758.5));
      return rgb("#c8b27a").mul(mix(cell.mul(0.12).add(0.55), float(0.3), ribs).mul(falls).add(sheen(cell).mul(0.6).mul(ribs.oneMinus())));
    })()),
  };
  // Its outside is a hull of its own, a hand's breadth off.
  mats.band.maskNode = inside.or(n.floor.lessThan(0.5));
  const floors = [around, strip, px, py, pz];
  let worn: DataTexture = plan;
  let floorKey = "";
  /** The plan it wears from here on. */
  const wear = (p: GroundPicture | null) => {
    if ((p?.key ?? "") === floorKey) return;
    floorKey = p?.key ?? "";
    worn.dispose();
    worn = groundTexture(p);
    for (const t of floors) t.value = worn;
  };
  return { n, mats, wear, drop: () => worn.dispose(), built: "", surfaces: [] as { what: FormMesh["what"]; geometry: BufferGeometry }[] };
}
type Kit = ReturnType<typeof kit>;

const free = (k: Kit) => {
  for (const x of k.surfaces) x.geometry.dispose();
  k.surfaces = [];
};

/** What its surfaces are made from: the same again, and they are kept. A cable faces the eye, so it follows it. */
const madeOf = (f: GpuForm) => JSON.stringify([f.instead ?? 0, f.parts, f.per_m, f.axes, f.star, f.hostward ?? 0, f.pixel, f.parts.some((p) => p.shape === "panels" || p.shape === "ball" || (p.shape === "shell" && p.turn_s > 0)) ? f.t_s : 0, f.rel]);

export function createForms(): FormsLayer {
  const kits = new Map<string, Kit>();
  return {
    add(scene, forms) {
      for (const [id, k] of kits)
        if (!forms.some((f) => f.id === id)) {
          free(k);
          k.drop();
          for (const m of Object.values(k.mats)) m.dispose();
          kits.delete(id);
        }
      for (const f of forms) {
        let k = kits.get(f.id);
        if (!k) kits.set(f.id, (k = kit()));
        k.n.star.value.set(...f.star_at);
        k.n.emit.value = f.emit ?? -1;
        k.n.eye.value.set(-f.rel[0], -f.rel[1], -f.rel[2]);
        k.n.glow.value.set(...(f.glow ?? [0, 0, 0]));
        k.n.count.value = f.nights?.count ?? 0;
        k.n.share.value = f.nights?.share ?? 0;
        k.n.edge.value = f.nights?.edge ?? 0.01;
        k.n.zero.value = f.nights?.zero ?? 0;
        k.wear(f.floor ?? null);
        k.n.lit.value = f.floor ? 1 : 0;
        k.n.clouds.value = f.floor?.clouds ?? 0;
        k.n.long.value = f.floor?.long ?? 1;
        k.n.wide.value = f.floor?.wide ?? 1;
        k.n.stretches.value = f.floor?.stretches ?? 1;
        k.n.round.value = f.floor ? (2.4 * f.floor.stretches * f.floor.long) / f.floor.wide / TAU : 60;
        const shellAt = f.parts.find((p) => p.shape === "shell")?.radius_m;
        k.n.half.value = f.floor && shellAt ? Math.min(Math.PI / 2, f.floor.wide_m / 2 / shellAt) : 0;
        const round = Math.atan2(-f.rel[1], -f.rel[0]);
        k.n.toward.value.set(Math.cos(round), Math.sin(round));
        k.n.phase.value = ((round / TAU + 0.5) * (f.floor?.stretches ?? 1)) % 1;
        k.n.plots.value = Math.round((TAU * PLOTS) / Math.max(k.n.half.value, 1e-6));
        // As far round as the eye is, in half widths of the strip, over and over: noise is read by it, and needs small numbers.
        k.n.along.value = (((round / TAU + 0.5) * TAU) / Math.max(k.n.half.value, 1e-6)) % 1024;
        const wide = f.parts.find((p) => p.shape === "band");
        if (wide?.shape === "band") {
          const [x, y, z] = f.axes;
          const on = (v: Vec3) => -(f.rel[0] * v[0] + f.rel[1] * v[1] + f.rel[2] * v[2]);
          const at = Math.atan2(on(y), on(x));
          k.n.ahead.value.set(...([0, 1, 2].map((i) => y[i]! * Math.cos(at) - x[i]! * Math.sin(at)) as Vec3));
          k.n.pole.value.set(...z);
          k.n.near_m.value = NEAR_M * f.per_m;
          k.n.from.value.set((((at / TAU + 0.5) * TAU * wide.radius_m) / NEAR_M) % 1024, (on(z) / f.per_m / NEAR_M) % 1024);
        }
        const plot = (round / TAU + 0.5) * k.n.plots.value;
        k.n.plot0.value = Math.floor(plot);
        k.n.plotPart.value = plot - Math.floor(plot);
        k.n.lamplight.value = f.floor?.lie === "ball" ? (f.lamps ?? 0) : 0;
        const look = f.hull && dotLook(f.hull);
        k.n.dressed.value = look ? 1 : 0;
        if (look) (k.n.paint.value.set(...look.colour), k.n.lamps.value.set(...look.glow));
        const off = new Set(f.instead);
        k.n.floor.value = f.parts.some((p) => p.shape === "band" && off.has(p.id)) ? 1 : 0;
        const made = madeOf(f);
        if (k.built !== made) {
          free(k);
          k.built = made;
          k.surfaces = formMeshes(off.size ? { ...f, parts: f.parts.filter((p) => p.shape === "band" || !off.has(p.id)) } : f).filter((m) => m.what !== "wall" || !k!.n.floor.value).map((m) => {
            const geometry = new BufferGeometry();
            geometry.setAttribute("position", new BufferAttribute(m.positions, 3));
            geometry.setAttribute("normal", new BufferAttribute(m.normals, 3));
            geometry.setAttribute("uv", new BufferAttribute(m.uv, 2));
            geometry.setIndex(new BufferAttribute(m.index, 1));
            return { what: m.what, geometry };
          });
        }
        const group = new Group();
        group.position.set(...f.rel);
        for (const x of k.surfaces) {
          const mesh = new Mesh(x.geometry, k.mats[x.what]);
          mesh.frustumCulled = false;
          group.add(mesh);
        }
        scene.add(group);
      }
    },
    dispose() {
      for (const k of kits.values()) {
        free(k);
        k.drop();
        for (const m of Object.values(k.mats)) m.dispose();
      }
      kits.clear();
    },
  };
}
