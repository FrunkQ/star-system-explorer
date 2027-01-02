// Plants on the ground, drawn (VG5; which stands where is ground-plants.ts, what shape a kind has is plant-shapes.ts).
//
// Near the eye a plant is a shape: stem, limbs and sprays of leaves as real geometry, instanced, in two weights (the
// second with a third of the leaves, each bigger), casting and taking the one lighting system's shadows. Beyond, out to
// the tier's card reach, it is a card: one upright quad turned to the eye whose crown (the same outline the shape was
// built to), lumps and lighting are worked in the shader, so no picture is stored. Each plant changes from one to the
// other at its own distance, so no line of trees changes together. Past the cards the wood is the carpet on the
// ground's own mesh (gpu-ground.ts).
//
// Light: the ground's (GroundLight). A leaf is lit on whichever side faces the star, less through its back; how deep in
// the crown it sits takes the sky's light down. Colour: the lineage's own (kernel pigments, VG1), never a green.
import { corner } from "./corner.ts";
import { BufferAttribute, BufferGeometry, DataArrayTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedInterleavedBuffer, InstancedMesh, Matrix4, Vector3 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Discard, Fn, abs, attribute, clamp, dot, float, floor, fract, instancedDynamicBufferAttribute, max, min, mix, normalLocal, normalize, positionLocal, positionWorld, pow, select, sin, smoothstep, sqrt, texture, uniform, uv, varyingProperty, vec2, vec3, vec4 } from "three/tsl";
import { bounceOf, standVisOf, type GroundLight } from "./gpu-ground.ts";
import type { GroundClipmap } from "./ground-clipmap.ts";
import { crownHoldsEye, PlantField, type Plant, type PlantReach } from "./ground-plants.ts";
import { kindRgb } from "./living-look.ts";
import type { LivingLook } from "../../ui-contract/src/index.ts";
import { PICTURE_H, PICTURE_W, PICTURE_WAYS, plantPictures, type PlantPictures } from "./plant-cards.ts";
import { plantShape } from "./plant-shapes.ts";

// TSL nodes as the ground shader types them (gpu-ground.ts): swizzles and maths read untyped.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What the looks here stand on (fudge register, VG5-leaf-and-bark). */
/** A spray of leaves against the closed stand's colour: the stand is darkened by its own depth, a spray on the outside of a crown is not. */
const LEAF_OVER_STAND = 1.5;
/** The share of the star's light a leaf passes on from its far side. */
const LEAF_THROUGH = 0.6;
/** The dark bands and ribs of a great sheet (plant-strange.ts), against the lineage's colour. */
const SHEET_DARK = 0.5;
/** The height, m, up to which a plant's far picture is fine enough at the shape reach. */
const PICTURE_TALL_M = 25;
/** Wood and bark, linear reflectance: dead tissue, the same on every world until wood has a chemistry of its own. */
const BARK: readonly [number, number, number] = [0.105, 0.082, 0.062];
/** A plant at this share of the shape reach takes the lighter shape. */
const LIGHT_FROM = 0.38;
/** Shape variants of a kind, so a wood is not one tree repeated. */
const VARIANTS = { tall: 3, bush: 2, ground: 3, fungal: 2 } as const;
/** The share of the card reach at which the last cards begin to give way to the carpet (gpu-ground.ts). */
export const CARPET_FROM = 0.65;
/** Longest the tall plants' chunks may be worked for in a frame, ms. */
const CHUNK_MS = 4;
/** The sun has moved enough to light the plants again past this cosine (about a degree). */
const SUN_MOVED = 0.99985;

export interface PlantsDrawn {
  shapes: number;
  cards: number;
  low: number;
  /** How far the cards reach now, m: the tier's reach, or as far as its number of cards goes in a thick wood. The carpet takes over there. */
  far_m: number;
  busy: boolean;
}

export interface PlantsGpu {
  readonly group: Group;
  /** What casts the sun's shadow: the plants drawn as shapes. A group of its own: whoever draws `group` adds this too. */
  readonly casters: Group;
  /** Changes when what casts a shadow may have (the shadow picture's key): flat cards and tufts cast none, so they never change it. */
  readonly version: number;
  place(c: GroundClipmap, eye: [number, number, number], sun: [number, number, number], visible: boolean, sun_radius: number, finest?: number): PlantsDrawn;
  dispose(): void;
}

/** One instanced shape and the numbers each plant hands it: its colour and its share of the sun. */
interface Batch {
  mesh: InstancedMesh;
  tone: InstancedBufferAttribute;
  n: number;
}

const NONE: PlantsDrawn = { shapes: 0, cards: 0, low: 0, far_m: 0, busy: false };

export function createPlantsGpu(light: GroundLight, reach: PlantReach): PlantsGpu {
  const group = new Group();
  group.frustumCulled = false;
  const casters = new Group();
  // Beside `group`, not in it: the ground gathers all its casters under one group of its own, so this one is placed itself.
  casters.frustumCulled = false;
  const uSun = uniform(new Vector3(0, 0, 1));
  const mats: MeshBasicNodeMaterial[] = [];

  /** Light on a leaf (or a cap, or bark) of reflectance `a`: `n` faces out of the plant, `open` is the sky it sees. */
  const lightOn = (a: N, n: N, p: N, sun: N, open: N, through: N): N => {
    const back = dot(n, uSun).lessThan(0);
    const facing = select(back, n.negate(), n);
    const part = select(back, a.mul(through), a);
    const sky = open.mul(mix(float(0.35), float(1), clamp(n.z.mul(0.5).add(0.5), float(0), float(1))));
    return light.lit(part, facing, p, sun, float(0)).add(light.lit(a, n, p, float(0), sky)).add(bounceOf(light, a, p, n).mul(open));
  };

  // One material for every shape there is: what differs (its form, each plant's colour) comes with the mesh. With one each,
  // the same shader's text was written some thirty times over, up to 0.8 s of a page in one go (Chrome, RTX 4070, 30 Dec 2026).
  const shapeMat = new MeshBasicNodeMaterial({ side: DoubleSide });
  // Which way the leaf faces, whichever side of it is seen: the shape's own normal, not turned to the eye.
  const vN = varyingProperty("vec3", "vPlantNormal");
  shapeMat.positionNode = Fn(() => {
    vN.assign(normalLocal);
    return positionLocal;
  })();
  shapeMat.colorNode = Fn(() => {
    const t: N = attribute("tone", "vec4");
    const l: N = corner("plant", "vec3");
    const p = positionWorld;
    const n = normalize(vN);
    // The leaves of a spray, in pairs swept forward along its stalk, cut out of the one face that carries them.
    const s: N = corner("spray", "vec3");
    const across = abs(s.y);
    const along = fract(s.x.mul(s.z).sub(across.mul(1.1)));
    const leaf = abs(along.sub(0.5)).lessThan(mix(float(0.48), float(0.24), across)).or(across.lessThan(0.07));
    Discard(s.z.greaterThan(0.5).and(leaf.not()));
    const wood = l.x.lessThan(0.5);
    const cap = l.x.greaterThan(1.5);
    // No two sprays alike: a little lighter or darker about the lineage's colour, evenly both ways.
    const own = select(l.z.lessThan(0), mix(float(0.82), float(SHEET_DARK), l.z.negate()), mix(float(0.82), float(1.18), l.z));
    // A rotter's stalk is pale and its cap spotted by its own rings.
    const a = select(wood, vec3(...BARK).mul(mix(float(0.8), float(1.2), fract(l.y.mul(7.3)))), t.xyz.mul(select(cap, mix(float(1), float(0.8), l.z), own)));
    const lit = lightOn(a, n, p, t.w.mul(standVisOf(light, p, n)), l.y, select(wood.or(cap), float(0), float(LEAF_THROUGH)));
    return vec4(light.seen(lit, p), 1);
  })();
  mats.push(shapeMat);
  const batches = new Map<string, Batch>();
  const batchOf = (key: string, geometry: () => BufferGeometry, cap: number, casts: boolean): Batch => {
    const had = batches.get(key);
    if (had) return had;
    const g = geometry();
    const tone = new InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    tone.setUsage(DynamicDrawUsage);
    g.setAttribute("tone", tone);
    const mesh = new InstancedMesh(g, shapeMat, cap);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 41;
    (casts ? casters : group).add(mesh);
    const b = { mesh, tone, n: 0 };
    batches.set(key, b);
    // A mesh made after the first draw joins the shadow's layer with its group (gpu-surface.ts puts the group on it once).
    mesh.layers.mask |= mesh.parent!.layers.mask;
    return b;
  };

  // Cards: a quad across -1..1 and 0..1 up, laid by the matrix on the way to the eye.
  const cardCap = Math.max(1, reach.cards);
  const quad = new BufferGeometry();
  quad.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1]), 3));
  quad.setAttribute("normal", new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  quad.setAttribute("uv", new BufferAttribute(new Float32Array([-1, 0, 1, 0, 1, 1, -1, 1]), 2));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const cardTone = new InstancedInterleavedBuffer(new Float32Array(cardCap * 4), 4);
  /** The crown's shape (0 spire, 1 dome, 2 flat), how high it starts, half the stem over half the crown, the plant's own number. */
  const cardForm = new InstancedInterleavedBuffer(new Float32Array(cardCap * 4), 4);
  /** The way to the eye over the ground (unit), how steeply down the eye looks (0 level, 1 straight down), and the card's height over its half-width. */
  const cardWay = new InstancedInterleavedBuffer(new Float32Array(cardCap * 4), 4);
  for (const b of [cardTone, cardForm, cardWay]) b.setUsage(DynamicDrawUsage);
  // Pictures of the kinds no crown's outline tells (plant-cards.ts); one empty layer where a world has none.
  const pictureTex = (data: Uint8Array, w: number, h: number, layers: number) => {
    const t = new DataArrayTexture(data as Uint8Array<ArrayBuffer>, w, h, layers);
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };
  let pictures: PlantPictures = { data: new Uint8Array(4), layers: 0, first: [] };
  const picTex = texture(pictureTex(new Uint8Array(4), 1, 1, 1));
  const cardMat = new MeshBasicNodeMaterial({ side: DoubleSide });
  cardMat.colorNode = Fn(() => {
    const t: N = instancedDynamicBufferAttribute(cardTone, "vec4");
    const f: N = instancedDynamicBufferAttribute(cardForm, "vec4");
    const w: N = instancedDynamicBufferAttribute(cardWay, "vec4");
    const at: N = uv();
    const p = positionWorld;
    // The crown's half-width at this height, as ground-plants.ts crownRadius works it; from above, a disc.
    const foot = f.y.mul(float(1).sub(w.z));
    const u = clamp(at.y.sub(foot).div(max(float(1).sub(foot), float(0.05))), float(0), float(1));
    const spire = min(u.mul(9), float(1)).mul(pow(max(float(1).sub(u), float(0)), float(0.85)));
    const c2 = u.mul(2).sub(1);
    const dome = sqrt(max(float(1).sub(c2.mul(c2)), float(0)));
    const flat = pow(max(u, float(1e-4)), float(0.65)).mul(sqrt(max(float(1).sub(pow(max(u, float(1e-4)), float(9))), float(0))));
    const side = select(f.x.lessThan(1), mix(spire, dome, f.x), mix(dome, flat, f.x.sub(1)));
    const R = mix(side, dome, w.z);
    // Sprays: a lattice of lumps across the crown, each keyed; their gaps break the edge and their backs are shaded.
    const hash = (v: N): N => fract(sin(dot(v, vec2(12.9898, 78.233))).mul(43758.547));
    const noise = (v: N): N => {
      const ip = floor(v);
      const fp = fract(v);
      const e = fp.mul(fp).mul(vec2(3, 3).sub(fp.mul(2)));
      return mix(mix(hash(ip), hash(ip.add(vec2(1, 0))), e.x), mix(hash(ip.add(vec2(0, 1))), hash(ip.add(vec2(1, 1))), e.x), e.y);
    };
    // As tall as wide on the plant, whatever the card's own shape.
    const cell = vec2(at.x, at.y.mul(w.w)).mul(2.6).add(f.w.mul(61.7));
    const limb = noise(cell);
    // Warped by the limbs, so the sprays lie along no grid.
    const spray = noise(vec2(cell.x.add(cell.y.mul(0.37)), cell.y.sub(cell.x.mul(0.37))).mul(5.3).add(limb.mul(4)));
    const lump = limb.mul(0.55).add(spray.mul(0.45));
    const edge = R.mul(mix(float(0.4), float(1.25), lump));
    // Sky shows through between the sprays, as it does through the shapes; none seen from above.
    const gap = spray.lessThan(mix(float(0.27), float(0), w.z)).and(abs(at.x).greaterThan(edge.mul(0.3)));
    // A picture of the shape: its layer comes in place of the crown's shape, below nought.
    const isPic = f.x.lessThan(0);
    const pic: N = picTex.sample(vec2(at.x.mul(0.5).add(0.5), at.y)).depth(max(f.x.negate().sub(1), float(0)).add(0.5).floor());
    const picLeaf = pic.z.greaterThan(0.16);
    const outlineCrown = abs(at.x).lessThan(edge).and(gap.not());
    const crown = select(isPic, pic.w.greaterThan(0.3).and(picLeaf), outlineCrown);
    const stem = select(isPic, pic.w.greaterThan(0.3).and(picLeaf.not()), abs(at.x).lessThan(f.z.mul(float(1.15).sub(at.y))).and(at.y.lessThan(foot.add(0.25))).and(w.z.lessThan(0.7)));
    Discard(crown.or(stem).not());
    // The crown as a round thing: out along the card, up by where on it, and the rest toward the eye.
    const nx = select(isPic, pic.x.mul(2).sub(1), clamp(at.x.div(max(edge, float(0.02))), float(-1), float(1)));
    const nz = select(isPic, pic.y.mul(2).sub(1), mix(u.sub(0.38).mul(1.5), float(0.75), w.z).add(lump.sub(0.5).mul(2.2)));
    const toward = sqrt(max(float(1).sub(nx.mul(nx)).sub(select(isPic, nz.mul(nz), float(0))), float(0.05)));
    const n = normalize(vec3(w.x.mul(toward).sub(w.y.mul(nx)), w.y.mul(toward).add(w.x.mul(nx)), nz));
    const open = mix(float(0.35), float(1), mix(u, float(0.8), w.z)).mul(select(isPic, float(1), mix(float(0.3), float(1.25), lump)));
    const a = select(crown, t.xyz.mul(select(isPic, mix(float(SHEET_DARK), float(1.18), clamp(pic.z.sub(0.31).div(0.69), float(0), float(1))), mix(float(0.7), float(1.3), spray))), vec3(...BARK));
    // The crown's own shade: its lower and far sides stand behind its leaves.
    const self = select(crown, mix(float(0.45), float(1), clamp(dot(n, uSun).mul(0.7).add(0.5), float(0), float(1))), float(0.4));
    const lit = lightOn(a, n, p, t.w.mul(self), open, select(crown, float(LEAF_THROUGH * 0.5), float(0)));
    return vec4(light.seen(lit, p), 1);
  })();
  mats.push(cardMat);
  const cards = new InstancedMesh(quad, cardMat, cardCap);
  cards.instanceMatrix.setUsage(DynamicDrawUsage);
  cards.count = 0;
  cards.visible = false;
  cards.frustumCulled = false;
  cards.renderOrder = 41;
  if (reach.cards > 0) group.add(cards);

  let field: PlantField | null = null;
  let fieldMap: GroundClipmap | null = null;
  const sunAt = new Map<string, number>();
  let builtAt: [number, number, number] | null = null;
  let builtVersion = -1;
  let builtLevel0 = -1;
  let lowAt: [number, number, number] | null = null;
  /** The ground the low cover was laid on (its levels' versions), and where the eye was at the last picture. */
  let lowUnder = "";
  let lastEye: [number, number, number] | null = null;
  let builtSun: [number, number, number] = [0, 0, 0];
  let low: Record<"bush" | "ground" | "fungal", Plant[]> = { bush: [], ground: [], fungal: [] };
  let version = 0;
  let cast = false;
  let far = reach.card_m;
  let drawn: PlantsDrawn = NONE;
  const M = new Matrix4();

  /** The sun's share over the drawn land's own horizon at a place, as the rocks take theirs (gpu-rocks.ts), shared by the plants of one patch. */
  const sunShare = (c: GroundClipmap, x: number, y: number, up: number, sun: [number, number, number], sunR: number, finest: number): number => {
    if (sun[2] < -0.05) return 0;
    const G = 24;
    const key = `${Math.round(x / G)}/${Math.round(y / G)}`;
    const had = sunAt.get(key);
    if (had !== undefined) return had;
    const flat = Math.hypot(sun[0], sun[1]) || 1e-6;
    const z0 = c.heightAt(x, y, finest);
    let best = -10;
    for (let s = 0, d = 20; s < 9; s++, d *= 1.9) {
      const z = c.heightAt(x + (sun[0] / flat) * d, y + (sun[1] / flat) * d, finest);
      if (Number.isFinite(z)) best = Math.max(best, (z - (d * d) / (2 * c.s.radius_m) - z0 - up) / d);
    }
    const t = Math.max(0, Math.min(1, (Math.asin(Math.max(-1, Math.min(1, sun[2]))) - Math.atan(best) + sunR) / (2 * sunR)));
    const v = t * t * (3 - 2 * t);
    sunAt.set(key, v);
    return v;
  };

  /** How a plant is turned: under a star that never moves it leans to it, and stops turning. */
  const turnOf = (p: Plant, k: { to_star: boolean }, sun: [number, number, number]): [number, number] => {
    const flat = Math.hypot(sun[0], sun[1]);
    return k.to_star && flat > 1e-3 ? [sun[0] / flat, sun[1] / flat] : [p.cos, p.sin];
  };

  const shapeGeometry = (look: LivingLook, at: number, variant: number, weight: number) => (): BufferGeometry => {
    const s = plantShape(look.kinds[at]!, variant, weight);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(s.position, 3));
    g.setAttribute("normal", new BufferAttribute(s.normal, 3));
    g.setAttribute("plant", new BufferAttribute(s.look, 3));
    g.setAttribute("spray", new BufferAttribute(s.spray, 3));
    return g;
  };

  /** Another ground, the same plants: none stands anywhere yet, but their shapes are kept. */
  const unplant = () => {
    for (const b of batches.values()) ((b.mesh.count = 0), (b.mesh.visible = false));
    cards.count = 0;
    cards.visible = false;
    sunAt.clear();
    low = { bush: [], ground: [], fungal: [] };
    builtAt = lowAt = lastEye = null;
    builtVersion = -1;
    drawn = NONE;
    far = reach.card_m;
  };
  /** The plants whose shapes are held (their whole description, as each reading of the ground brings a fresh copy). */
  let shapesOf = "";
  const clear = () => {
    unplant();
    shapesOf = "";
    for (const b of batches.values()) (b.mesh.removeFromParent(), b.mesh.geometry.dispose(), b.mesh.dispose());
    batches.clear();
  };

  /** How many of one shape of this part are drawn at most, and whether they throw a shadow. A shape's shader is written for that many, so whatever makes a batch asks here. */
  const roomOf = (part: LivingLook["kinds"][number]["part"]): [cap: number, casts: boolean] =>
    part === "tall" ? [reach.shapes, true] : part === "bush" ? [Math.ceil(reach.shapes / 2), true] : part === "fungal" ? [reach.tuft_m > 0 ? 200 : 0, true] : [reach.tufts, false];

  /** Take up these kinds' shapes and pictures, if they are not the ones in hand. */
  const takeShapes = (look: LivingLook) => {
    const shapes = JSON.stringify(look.kinds);
    if (shapes === shapesOf) return;
    clear();
    shapesOf = shapes;
    const next = plantPictures(look.kinds);
    if (next.layers > 0) {
      picTex.value.dispose();
      picTex.value = pictureTex(next.data, PICTURE_W, PICTURE_H, next.layers);
    }
    pictures = next;
  };

  /**
   * The plants to come, while the ground's own read is awaited: none stands anywhere, but a mesh of each part with
   * nothing in it, and the cards', are in the scene, so three.js has their shaders built with the land's. Asked for only
   * when the wood was planted, the first whole picture waited 6 s more for them (WebGL2, RTX 4070, 1 Jan 2027).
   */
  const standBy = (c: GroundClipmap, look: LivingLook) => {
    if (c === fieldMap) return;
    unplant();
    takeShapes(look);
    (fieldMap = c), (field = null);
    if (cast) version++;
    cast = false;
    const parts = new Set<string>();
    look.kinds.forEach((k, at) => {
      const [cap, casts] = roomOf(k.part);
      if (!cap || parts.has(k.part) || !kindRgb(look, k)) return;
      parts.add(k.part);
      batchOf(`${at}/0/0`, shapeGeometry(look, at, 0, 0), cap, casts).mesh.visible = true;
    });
    cards.visible = true;
  };

  return {
    group,
    casters,
    get version() {
      return version;
    },
    place(c, eye, sun, visible, sun_radius, finest = c.levels.length - 1) {
      const look = c.s.living;
      group.visible = casters.visible = visible;
      if (visible && !look && c.s.living_next && c.plants && reach.cards > 0) {
        standBy(c, c.s.living_next);
        return NONE;
      }
      if (!visible || !look || !c.plants || reach.cards <= 0) {
        if (!look || !c.plants) (clear(), (field = null), (fieldMap = null));
        return NONE;
      }
      if (c !== fieldMap || !field) {
        unplant();
        takeShapes(look);
        fieldMap = c;
        field = new PlantField(c, look);
      }
      const F = field!;
      const kinds = look.kinds;
      const rgb = kinds.map((k) => kindRgb(look, k) ?? [0, 0, 0]);
      uSun.value.set(sun[0], sun[1], sun[2]);
      const ground = c.heightAt(eye[0], eye[1], finest);
      const above = Number.isFinite(ground) ? Math.max(0, eye[2] - ground) : 0;
      const chunks = F.tall(eye, reach.card_m, CHUNK_MS, { finest, enough: reach.cards + reach.shapes, thin: CARPET_FROM });
      // The eye at rest over ground that is all there: everything is laid for exactly this eye, so a place looks the same
      // however it was come to. On the way it is laid again only every few steps.
      const same = (a: readonly number[] | null) => !!a && a[0] === eye[0] && a[1] === eye[1] && a[2] === eye[2];
      const whole = c.ready(finest);
      const under = whole ? c.levels.slice(0, finest + 1).map((l) => l.version).join() : "";
      const rest = same(lastEye) && whole && F.waiting === 0;
      const exact = () => same(builtAt) && same(lowAt) && lowUnder === under;
      const settle = rest && !exact();
      lastEye = [eye[0], eye[1], eye[2]];
      const sunMoved = sun[0] * builtSun[0] + sun[1] * builtSun[1] + sun[2] * builtSun[2] < SUN_MOVED;
      const level0 = c.levels[0]!.version;
      if (settle || sunMoved || level0 !== builtLevel0) sunAt.clear();
      // The low cover: again once the eye has gone an eighth of the tufts' reach. None from high up, where it is the tint.
      const lowReach = Math.max(1, reach.tuft_m / 8);
      let changed = settle || !builtAt || sunMoved || level0 !== builtLevel0;
      if (settle || !lowAt || level0 !== builtLevel0 || Math.hypot(eye[0] - lowAt[0], eye[1] - lowAt[1]) > lowReach) {
        const near = above < reach.tuft_m;
        low = {
          bush: above < reach.bush_m ? F.near("bush", eye[0], eye[1], reach.bush_m, Math.ceil(reach.shapes / 2), finest) : [],
          ground: near ? F.near("ground", eye[0], eye[1], reach.tuft_m, reach.tufts, finest) : [],
          fungal: near ? F.near("fungal", eye[0], eye[1], reach.tuft_m, 200, finest) : [],
        };
        lowAt = [eye[0], eye[1], eye[2]];
        lowUnder = under;
        changed = true;
      }
      const moved = builtAt ? Math.hypot(eye[0] - builtAt[0], eye[1] - builtAt[1], eye[2] - builtAt[2]) : Infinity;
      if (changed || F.version !== builtVersion || moved > Math.max(2, 0.03 * above)) {
        builtAt = [eye[0], eye[1], eye[2]];
        builtVersion = F.version;
        builtSun = [sun[0], sun[1], sun[2]];
        builtLevel0 = level0;
        for (const b of batches.values()) b.n = 0;
        const R = c.s.radius_m;
        const dropAt = (x: number, y: number) => (x * x + y * y) / (2 * R);
        const put = (p: Plant, weight: number): boolean => {
          const k = kinds[p.kind]!;
          const [cap, casts] = roomOf(k.part);
          const variant = Math.floor(p.own * VARIANTS[k.part]);
          const b = batchOf(`${p.kind}/${variant}/${weight}`, shapeGeometry(look, p.kind, variant, weight), cap, casts);
          if (b.n >= cap) return false;
          const i = b.n++;
          const [cos, sin] = turnOf(p, k, sun);
          M.set(cos * p.w, -sin * p.w, 0, p.x, sin * p.w, cos * p.w, 0, p.y, 0, 0, p.h, p.z - dropAt(p.x, p.y), 0, 0, 0, 1);
          b.mesh.setMatrixAt(i, M);
          const tone = LEAF_OVER_STAND * (0.85 + 0.3 * ((p.own * 7.31) % 1));
          const a = rgb[p.kind]!;
          b.tone.array.set([a[0]! * tone, a[1]! * tone, a[2]! * tone, sunShare(c, p.x, p.y, p.h / 2, sun, sun_radius, finest)], i * 4);
          return true;
        };
        // Tall plants: the nearest as shapes, the rest as cards.
        let shapes = 0;
        let nCards = 0;
        const wait: { p: Plant; dx: number; dy: number; d: number; t: number }[] = [];
        const near: { p: Plant; d: number }[] = [];
        const nearFirst = [...chunks].sort((a, b) => Math.hypot(a.x - eye[0], a.y - eye[1]) - Math.hypot(b.x - eye[0], b.y - eye[1]));
        const card = (p: Plant, dx: number, dy: number, d: number) => {
          if (nCards >= reach.cards) return;
          const i = nCards++;
          const k = kinds[p.kind]!;
          const flat = Math.hypot(dx, dy) || 1e-6;
          const [wx, wy] = [-dx / flat, -dy / flat];
          const z = p.z - dropAt(p.x, p.y);
          // From above the card leans back to face the eye, and shows the crown rather than the side.
          const down = Math.max(0, Math.min(1, (eye[2] - z - p.h) / Math.max(d, 1)));
          const level = Math.sqrt(1 - down * down);
          const hw = p.w / 2;
          const tall = p.h * level + p.w * down;
          // The card's own up: the world's up seen level, away from the eye seen from above.
          const mid = p.h * (0.5 * level + down * 0.8);
          const [ux, uy, uz] = [-wx * down * tall, -wy * down * tall, level * tall];
          M.set(-wy * hw, 0, ux, p.x - ux / 2, wx * hw, 0, uy, p.y - uy / 2, 0, 0, uz, z + mid - uz / 2, 0, 0, 0, 1);
          cards.setMatrixAt(i, M);
          const tone = LEAF_OVER_STAND * (0.85 + 0.3 * ((p.own * 7.31) % 1));
          const a = rgb[p.kind]!;
          cardTone.array.set([a[0]! * tone, a[1]! * tone, a[2]! * tone, sunShare(c, p.x, p.y, p.h / 2, sun, sun_radius, finest)], i * 4);
          let form = k.crown;
          const first = pictures.first[p.kind] ?? -1;
          if (first >= 0) {
            // The way round nearest the eye's, in the plant's own frame.
            const [c, s] = turnOf(p, k, sun);
            const way = Math.round((Math.atan2(c * wy - s * wx, c * wx + s * wy) / (2 * Math.PI)) * PICTURE_WAYS + PICTURE_WAYS) % PICTURE_WAYS;
            form = -1 - first - (down * down > 0.5 ? PICTURE_WAYS : way);
          }
          cardForm.array.set([form, Math.min(0.85, k.clear), Math.min(0.5, k.stem / Math.max(0.05, k.width)), p.own], i * 4);
          cardWay.array.set([wx, wy, down * down, tall / hw], i * 4);
        };
        for (const ch of nearFirst)
          for (const p of ch.plants) {
            const [dx, dy] = [p.x - eye[0], p.y - eye[1]];
            if (crownHoldsEye(p, p.z - dropAt(p.x, p.y), kinds[p.kind]!.clear, eye)) continue;
            // A giant drawn from its small picture is coarse at the reach of a tree, so it keeps its shape in step with its height.
            const giant = (pictures.first[p.kind] ?? -1) >= 0 ? Math.max(1, p.h / PICTURE_TALL_M) : 1;
            const d = Math.hypot(dx, dy, eye[2] - p.z - p.h / 2) / giant;
            if (d < reach.shape_m * (0.82 + 0.18 * p.own)) near.push({ p, d });
            // The last of the cards thin out one by one as the carpet rises under them, so the wood has no edge.
            else if (d * giant < reach.card_m * (CARPET_FROM + (1 - CARPET_FROM) * p.own)) wait.push({ p, dx, dy, d: d * giant, t: (d * giant) / (CARPET_FROM + (1 - CARPET_FROM) * p.own) });
          }
        near.sort((a, b) => a.d - b.d);
        for (const { p, d } of near) {
          const light2 = d > reach.shape_m * LIGHT_FROM * (0.85 + 0.3 * p.own);
          if (shapes < reach.shapes && put(p, light2 ? 1 : 0)) shapes++;
          else card(p, p.x - eye[0], p.y - eye[1], Math.hypot(p.x - eye[0], p.y - eye[1], eye[2] - p.z - p.h / 2));
        }
        // A wood too thick for the tier's cards is drawn as trees to where they last, and as carpet from there.
        const left = reach.cards - nCards;
        far = wait.length > left ? Float64Array.from(wait, (w) => w.t).sort()[left]! : reach.card_m;
        for (const w of wait) if (w.t < far) card(w.p, w.dx, w.dy, w.d);
        let nLow = 0;
        for (const p of low.bush) if (put(p, Math.hypot(p.x - eye[0], p.y - eye[1]) > reach.tuft_m ? 1 : 0)) nLow++;
        for (const p of low.fungal) if (put(p, 0)) nLow++;
        const casts = shapes + nLow > 0;
        if (casts || cast) version++;
        cast = casts;
        for (const p of low.ground) if (put(p, 0)) nLow++;
        for (const b of batches.values()) {
          b.mesh.count = b.n;
          b.mesh.visible = b.n > 0;
          b.mesh.instanceMatrix.needsUpdate = true;
          b.tone.needsUpdate = true;
        }
        cards.count = nCards;
        cards.visible = nCards > 0;
        cards.instanceMatrix.needsUpdate = true;
        for (const b of [cardTone, cardForm, cardWay]) b.needsUpdate = true;
        drawn = { shapes, cards: nCards, low: nLow, far_m: far, busy: false };
      }
      group.position.set(-eye[0], -eye[1], -eye[2]);
      casters.position.copy(group.position);
      return (drawn = { ...drawn, busy: F.waiting > 0 || !whole || !exact() });
    },
    dispose() {
      clear();
      quad.dispose();
      cards.dispose();
      picTex.value.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
