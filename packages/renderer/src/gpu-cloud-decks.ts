// A world's cloud decks on the GPU (PQ-CL1): each height layer is cloud where the cover pattern (cloud-cover.ts, the
// same maths as the processor's) rises above the threshold for that cell's cover, and clear sky elsewhere, so the share
// of cloud drawn is the kernel's cover and the ground between is seen sharp. The layers stack by the adding method
// (Bohren 1987), as weather.ts and true-air.ts stack them, and leave as premultiplied light with the share they let
// through as alpha, lit and shadowed like the ground (the caller wears its shade). The edge of a cloud is one screen
// pixel wide (the pattern's own change across a pixel, `fwidth`), so it never shimmers and has no softness of its own.
//
// PQ-CL2 (Alex, 1 Dec: "cheat using shaders ... just let it roll with a few seasonal or zonal parametsr"): while the
// clock runs, each deck rolls east by its own wind along its latitude (the kernel's cells' eastward wind, averaged
// along each row: the zonal jets), from the kernel's picture for a date (key A) and toward the next (key B), the two
// blended by where the clock stands between their dates. Each key is carried from its own date, so when the clock
// reaches B the picture is B's own, and with the clock stopped it is the kernel's picture for the date, unrolled.
// Presentation only, under the flourish and snappy-first rulings: cover, depth, colour and wind are the kernel's.
//
// OB1: a deck stands in the air at its own height (the kernel's cloud tops). It is drawn after the air's shell and
// lays over itself only the air above it, and its light comes through that air alone. Drawn under the whole shell, as
// it was, a cloud eight kilometres up was dimmed and blued like one on the ground.
//
// RC3 (rocky clouds by stirring, Alex 6 Dec "Yes to all"): each key is carried by the kernel's own flow, not only slid
// along its rows: every place is folded round the kernel's storms (deck-folds.ts, the closed form the kernel carries
// its day's cloud by), then each deck on by its own row's wind. The sub-cell pattern is read at the same carried
// place, so it winds round a low and moves with the wind instead of staying put while the picture moves over it. The
// two keys are still blended by where the clock stands between them, but each is now carried toward the other by the
// same flow, so cloud moves into the next picture rather than fading into it.
import { CustomBlending, DataTexture, FloatType, LinearFilter, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, ClampToEdgeWrapping, RGBAFormat, Vector3 } from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { Vector4 } from "three";
import { acos, atan, cos, exp, float, Fn, fwidth, int, length, Loop, max, mix, normalize, output, positionLocal, property, sin, sqrt, texture as textureNode, uniform, uniformArray, vec2, vec3, vec4 } from "three/tsl";
import { cloudBody, coverOffsets, COVER_GROUPS, COVER_OCTAVES, coverAboveTable, coverDetail, coverShare, coverSpread, coverSteepness, type CloudDecks, type CoverOps } from "./cloud-cover.ts";
import { CLOUD_G } from "./weather.ts";
import { foldPlace, foldTurners, FOLD_TURNERS, type FoldOps, type TurnersOf } from "./deck-folds.ts";
import { simplexRead, TSL } from "./ladder-node.ts";
import type { CloudLight } from "./gpu-shade.ts";
import { heightInAir, type AirShape } from "./air-luts.ts";
import type { AirShell } from "./gpu-air-shell.ts";

/** A dark test ground for reading what the decks let through (true-air.ts FILTER_PROBE, the same method). */
const PROBE = 0.05;

/**
 * Render-mining item 1: how far a deck's tops rise and fall from puff to puff, as a share of the deck's thickness
 * (the kernel's base to top). A drawing of the kernel's thickness, not a fact: fudge register, "Cloud-top relief".
 * Convective tops in a field vary by about half the layer's depth (cumulus over a 1 to 2 km layer stand 0.5 to 1 km
 * proud of their neighbours), so thick decks stand up and thin ones lie nearly flat.
 */
export const RELIEF_SHARE = 0.5;
/**
 * FE3e: the most a drawn top slopes, rise over run: 1 km in 12. The relief was the same height for a narrow fold as for a
 * wide bank, so a fold squeezed thin by the flow stood as a wall, bright on one side and black on the other well into the
 * day. Chosen by eye on Ixora; gentler slopes are left as they are (gpu-shade.ts eases to it).
 */
export const STEEPEST_TOP = 0.08;
/** A deck with no heights from the kernel: its tops at the shell (gpu.ts CLOUD_LIFT) and no relief. */
const SHELL_LIFT = 0.002;

/**
 * A shell drawn over its own world's ground a hair above it (gpu.ts CLOUD_LIFT, 0.2% of a radius): pulled toward the
 * eye in the depth test so it never loses to that ground. Far off, through a long lens (Earth from the Moon at 272 mm,
 * seen on the PC 10 Dec), the depth buffer cannot tell 0.2% of a radius apart at that range, and the ground won
 * triangle by triangle: black angular shards in the cloud, a fan of them at the pole. The pull is a few depth steps
 * (slope-scaled), far less than anything that really stands in front.
 */
export function overGround(m: { polygonOffset: boolean; polygonOffsetFactor: number; polygonOffsetUnits: number }): void {
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -4;
}

/** The cover pattern's tail as a small table, one for every deck (cloud-cover.ts `coverAbove`). */
let aboveTable: DataTexture | null = null;
function aboveTex(): DataTexture {
  if (aboveTable) return aboveTable;
  const t = new DataTexture(coverAboveTable(256), 256, 1, RGBAFormat);
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.wrapS = ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.needsUpdate = true;
  return (aboveTable = t);
}

/** Where the clock stands for the decks this frame: seconds since key A's date and key B's, and the share of B. */
export interface DeckTime {
  since_a_s: number;
  since_b_s: number;
  b_share: number;
  /** The world's radius, metres (a wind's metres a second into degrees of longitude). */
  radius_m: number;
}

export interface DeckMaterial {
  material: MeshStandardNodeMaterial;
  /** The tops' light for the world's shade (gpu-shade.ts `wear`'s third argument). */
  cloud: CloudLight;
  /** Lay new keys on (same layer count): pictures uploaded again where they changed. B absent: A alone. */
  set(a: CloudDecks, b: CloudDecks | null): void;
  /** This frame's time between the keys. */
  time(t: DeckTime): void;
  dispose(): void;
}

// TSL nodes carry their maths as methods; three's types for them are loose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

interface KeyTextures {
  layers: DataTexture[];
  zonal: DataTexture;
  decks: CloudDecks | null;
}

function keyTextures(d: CloudDecks): KeyTextures {
  const layers = d.layers.map((data) => {
    const t = new DataTexture(data.slice(), d.width, d.height, RGBAFormat);
    t.magFilter = LinearFilter;
    t.minFilter = LinearFilter;
    t.wrapS = RepeatWrapping;
    t.wrapT = ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  });
  const zonal = new DataTexture(d.zonal.slice(), 1, d.height, RGBAFormat, FloatType);
  zonal.magFilter = NearestFilter;
  zonal.minFilter = NearestFilter;
  zonal.needsUpdate = true;
  return { layers, zonal, decks: d };
}

function load(k: KeyTextures, d: CloudDecks): void {
  if (k.decks === d) return;
  k.decks = d;
  d.layers.forEach((data, i) => {
    const t = k.layers[i];
    if (!t) return;
    if (t.image.width === d.width && t.image.height === d.height) (t.image.data as Uint8Array).set(data);
    else t.image = { data: data.slice(), width: d.width, height: d.height };
    t.needsUpdate = true;
  });
  if (k.zonal.image.height === d.height) (k.zonal.image.data as Float32Array).set(d.zonal);
  else k.zonal.image = { data: d.zonal.slice(), width: 1, height: d.height };
  k.zonal.needsUpdate = true;
}

// TSL nodes for the fold (deck-folds.ts `foldPlace`): the noise's arithmetic and the three more it needs.
const FOLD_TSL: FoldOps<N> = { ...TSL, div: (a, b) => a.div(b), exp: (a) => exp(a), acos: (a) => acos(a), hold: (a) => a.toVar() };

/**
 * One key's storms as uniforms: each one's centre and radius (xyz, w) and its turn factor and moment (x, y), and how many
 * there are. The program loops over them, so it holds one storm's sum and a pixel works out only the storms there are.
 */
interface TurnerSlots {
  cr: N;
  ks: N;
  count: N;
}
const turnerSlots = (): TurnerSlots => ({
  cr: uniformArray(Array.from({ length: FOLD_TURNERS }, () => new Vector4(0, 0, 1, 1)), "vec4"),
  ks: uniformArray(Array.from({ length: FOLD_TURNERS }, () => new Vector4(0, 0, 0, 0)), "vec4"),
  count: uniform(0, "int"),
});

/** Lay a key's storms for carrying it by `age_s` into its slots. */
function laySlots(slots: TurnerSlots, d: CloudDecks | null, age_s: number): void {
  const ts = d?.flow ? foldTurners(d.flow, age_s) : [];
  slots.count.value = ts.length;
  ts.forEach((t, i) => {
    (slots.cr.array[i] as Vector4).set(t.c[0], t.c[1], t.c[2], t.r_m);
    (slots.ks.array[i] as Vector4).set(t.k, t.s, 0, 0);
  });
}

/** The storms of `sl` as a loop of the shader's. */
const turnersOf = (sl: TurnerSlots): TurnersOf<N> => (start, body) => {
  const q: N = vec3(...start).toVar();
  Loop({ start: int(0), end: sl.count, type: "int", condition: "<" }, ({ i }: { i: N }) => {
    const [cr, ks]: N[] = [sl.cr.element(i).toVar(), sl.ks.element(i).toVar()];
    q.assign(vec3(...body([q.x, q.y, q.z], { c: [cr.x, cr.y, cr.z], r_m: cr.w, k: ks.x, s: ks.y })));
  });
  return [q.x, q.y, q.z];
};

/** A picture with one size only, read as such: read the usual way it takes a screen derivative, which a loop must not. */
const still = (t: DataTexture, at: N): N => textureNode(t, at).level(float(0));

/** Where the octaves end, a uniform: Direct3D's builder writes out a short loop whose end it knows. */
const uOctaves = uniform(COVER_GROUPS + COVER_OCTAVES, "int");

/** The cover pattern's operations on the GPU: the noise from its table, the small octaves in a loop. */
const COVER_TSL: CoverOps<N> = {
  ...FOLD_TSL,
  noise: (p) => {
    const n: N = simplexRead(vec3(...p)).toVar();
    return { value: n.w, grad: [n.x, n.y, n.z] };
  },
  octaves: (from, _to, sums, body) => {
    const held = sums.map((x) => x.toVar());
    // Each octave of a cell and smaller is half the size and half the weight of the last (cloud-cover.ts).
    const f: N = float(1).toVar();
    Loop({ start: int(from), end: uOctaves, type: "int", condition: "<" }, ({ i }: { i: N }) => {
      body(float(i), f, float(1).div(f), held).forEach((x, k) => held[k].assign(x));
      f.mulAssign(2);
    });
    return held;
  },
};

/** `air`: the world's own air and its shell, where the decks stand in it (`AirShape.above`); absent, no air is laid over them here. */
export function makeDeckMaterial(d: CloudDecks, air?: { shape: AirShape; shell: AirShell } | null): DeckMaterial {
  const keys = [keyTextures(d), keyTextures(d)];
  const slots = [turnerSlots(), turnerSlots()];
  const uFreq = uniform(d.freq);
  const uOff = d.offsets.map((o) => uniform(new Vector3(o[0], o[1], o[2])));
  const uSince = [uniform(0), uniform(0)];
  const uShare = uniform(0);
  const uRadius = uniform(1);
  const uRows = uniform(d.height);
  // Each deck's top above the ground and its relief, metres (0 relief: no heights read).
  const uTop = d.layers.map(() => uniform(0));
  const uRelief = d.layers.map(() => uniform(0));
  // OB1: where each deck's top stands in the air's shell, radii.
  const uAir = d.layers.map(() => uniform(0));
  const table = aboveTex();
  const above = (x: N): N => still(table, vec2(x.clamp(0, 1).mul(255 / 256).add(0.5 / 256), 0.5)).x;
  // What the colour hands to the lighting (gpu-shade.ts CloudLight), per pixel.
  const pSlope: N = property("vec2", "cloudSlope");
  const pAir: N = property("float", "cloudAir");
  const pLift: N = property("float", "cloudLift");
  const pTau: N = property("float", "cloudTau");
  const pRough: N = property("float", "cloudRough");
  const dir: N = normalize(positionLocal);
  const add = (r1: N, r2: N): N => r1.add(float(1).sub(r1).mul(float(1).sub(r1)).mul(r2).div(max(float(1).sub(r1.mul(r2)), float(1e-6))));
  const channel = (v: N, i: number): N => (i === 0 ? v.x : i === 1 ? v.y : v.z);
  // The rows' winds at z = sin latitude, blended between neighbouring rows by hand (float textures need not filter),
  // so the jets shear smoothly with latitude rather than in steps a row wide. Row 0 at the south, as the pictures.
  const rowsAt = (k: KeyTextures, z: N): N => {
    const row: N = float(1).sub(acos(z.clamp(-1, 1)).div(Math.PI));
    const rf: N = row.mul(uRows).sub(0.5).clamp(0, uRows.sub(1));
    const r0: N = rf.floor();
    return mix(still(k.zonal, vec2(0.5, r0.add(0.5).div(uRows))), still(k.zonal, vec2(0.5, r0.add(1.5).min(uRows.sub(0.5)).div(uRows))), rf.sub(r0));
  };
  const cosOf = (z: N): N => max(sqrt(float(1).sub(z.mul(z)).max(0)), float(0.02));
  // One key's decks, carried from its own date by its flow: over black and over the test ground.
  const stackOf = (k: KeyTextures, since: N, sl: TurnerSlots): [N, N, N, N, N, N, N] => {
    let rough2: N = float(0);
    let s0: N = vec3(0, 0, 0);
    let sp: N = vec3(PROBE, PROBE, PROBE);
    let slope: N = vec2(0, 0);
    // The height the light seen comes from: each deck's own by the light it sends up past the decks over it.
    let air_h: N = float(0);
    let air_w: N = float(0);
    let lift: N = float(0);
    let tau: N = float(0);
    // Round the storms by the low deck's rows (deck-folds.ts), the same place for every deck.
    const rate = (z: N): N => rowsAt(k, z).x.div(uRadius.mul(cosOf(z)));
    const f = foldPlace(FOLD_TSL, [dir.x, dir.y, dir.z], since, turnersOf(sl), rate, uRadius);
    const fz: N = f[2];
    const u: N = rowsAt(k, fz).toVar();
    k.layers.forEach((t, i) => {
      // Each deck on along its row by how much faster its wind is than the low deck's.
      const th: N = channel(u, i).sub(u.x).div(uRadius.mul(cosOf(fz))).mul(since);
      const c: N = cos(th);
      const s: N = sin(th);
      const x: N = f[0].mul(c).add(f[1].mul(s));
      const y: N = f[1].mul(c).sub(f[0].mul(s));
      // The pictures' longitude: pixel column u looks along (-cos 2πu, -sin 2πu) (true-look.ts `equirect`).
      const col: N = atan(y.negate(), x.negate()).div(2 * Math.PI).fract();
      const row: N = float(1).sub(acos(fz.clamp(-1, 1)).div(Math.PI));
      const pic: N = still(t, vec2(col, row)).toVar();
      const q = vec3(x, y, fz).mul(uFreq).add(uOff[i]!).toVar();
      // Render-mining item 2: the pattern no finer than a pixel. Pixels across one lattice cell, from how far the
      // pattern's place moves across the pixel; octaves under about two pixels give way to their spread.
      // The larger of the two screen directions' steps, so a pattern squeezed toward the limb fades by its finer way.
      const pxPerCell = (at: N): N => float(1).div(max(max(length(at.dFdx()), length(at.dFdy())), float(1e-6)));
      const across = (at: [N, N, N]): readonly [[N, N, N], [N, N, N]] => {
        const v = vec3(...at);
        const [dx, dy]: N[] = [v.dFdx().toVar(), v.dFdy().toVar()];
        return [[dx.x, dx.y, dx.z], [dy.x, dy.y, dy.z]];
      };
      const dt = coverDetail({ ...COVER_TSL, pixels: (at) => pxPerCell(vec3(...at)), across }, [q.x, q.y, q.z], pxPerCell(q).toVar());
      const dn: N = vec2(dt.slope[0], dt.slope[1]).toVar();
      const n: N = dt.value.toVar();
      const edge: N = max(fwidth(n), float(1e-4));
      const share: N = coverShare(FOLD_TSL, n, dt.spread, pic.a, edge, above).toVar();
      // FE2: thin at its edge and thick in its core about the kernel's mean, not a flat cut-out (cloud-cover.ts).
      const rCell: N = max(max(pic.r, pic.g), pic.b);
      const inCloud: N = pic.rgb.mul(cloudBody(FOLD_TSL, rCell, n, dt.spread, pic.a, above)).min(1).toVar();
      const r: N = inCloud.mul(share);
      s0 = add(r, s0);
      sp = add(r, sp);
      // Item 1: the tops rise from the cloud's edge to their full height one spread of the pattern inside it.
      // Its slope is the smooth step's own, 6 t (1 - t), times how the pattern and its threshold change over the pixel.
      const t1: N = n.sub(pic.a).div(coverSpread()).clamp(0, 1);
      const rise: N = t1.mul(float(1).sub(t1)).mul(6 / coverSpread());
      slope = slope.add(dn.sub(vec2(pic.a.dFdx(), pic.a.dFdy())).mul(rise).mul(uRelief[i]!).div(uRadius));
      const rBright: N = max(max(r.x, r.y), r.z);
      const past: N = float(1).sub(rBright);
      air_h = air_h.mul(past).mul(past).add(rBright.mul(uAir[i]!));
      air_w = air_w.mul(past).mul(past).add(rBright);
      lift = max(lift, share.mul(uTop[i]!).div(uRadius));
      // The slope of tops too fine to draw: the relief over the pattern's steepness at full detail, the share of that
      // steepness the pixel lost, where the pixel holds cloud edges (tops are flat deep inside a cloud, as the dome).
      const steep: N = uRelief[i]!.div(uRadius).mul(uFreq).mul(coverSteepness() / coverSpread()).mul(dt.steepLost);
      const r2: N = steep.mul(share.min(float(1).sub(share)).mul(2));
      rough2 = rough2.add(r2.mul(r2));
      // The deck's optical depth from its in-cloud reflectance (two-stream, weather.ts slabReflectance inverted).
      const rIn: N = max(max(inCloud.r, inCloud.g), inCloud.b).clamp(0, 0.98);
      tau = tau.add(share.mul(rIn.mul(2).div(float(1).sub(rIn).mul(1 - CLOUD_G))));
    });
    return [s0, sp, slope, lift, tau, sqrt(rough2), air_h.div(max(air_w, float(1e-6)))];
  };
  // One program, its intermediate places held as variables (deck-folds.ts `hold`), so it stays small with every storm.
  const colour: N = Fn(() => {
    const [a0, ap, ah, al, at, ar, aa] = stackOf(keys[0]!, uSince[0], slots[0]!);
    const [b0, bp, bh, bl, bt, br, ba] = stackOf(keys[1]!, uSince[1], slots[1]!);
    pRough.assign(mix(ar, br, uShare));
    const s0: N = mix(a0, b0, uShare);
    const sp: N = mix(ap, bp, uShare);
    pSlope.assign(mix(ah, bh, uShare));
    pAir.assign(mix(aa, ba, uShare));
    pLift.assign(max(mix(al, bl, uShare), float(SHELL_LIFT)));
    pTau.assign(mix(at, bt, uShare));
    // What each colour lets through to the ground and back; the alpha takes out what every colour loses.
    const through: N = sp.sub(s0).div(PROBE);
    const keep: N = max(max(through.x, through.y), through.z).clamp(0, 1);
    return vec4(s0, float(1).sub(keep));
  })();
  const material = new MeshStandardNodeMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false });
  material.colorNode = colour;
  // The cloud through the air over it, and that air's own light over the share of the pixel the cloud hides; the ground
  // seen through the rest already wears the whole air, as the shell was drawn before.
  if (air)
    material.outputNode = Fn(() => {
      const { light, through } = air.shell.over(pAir);
      return vec4(output.rgb.mul(through).add(light.mul(output.a)), output.a);
    })();
  overGround(material);
  material.blending = CustomBlending;
  material.blendSrc = OneFactor;
  material.blendDst = OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = OneFactor;
  material.blendDstAlpha = OneMinusSrcAlphaFactor;
  // The heights are metres, read against the world's radius; with no radius known (time() given radius 1, as gpu.ts
  // does with the clock stopped) they are left out, never taken as thousands of radii (RM1's first cut lit the whole
  // night side white that way on the PC's GPU).
  let heldDecks: CloudDecks = d;
  let radiusKnown = false;
  const setHeights = (a: CloudDecks) => {
    heldDecks = a;
    a.layers.forEach((_, i) => {
      const h = radiusKnown ? a.heights?.[i] : undefined;
      uAir[i]!.value = air ? heightInAir(air.shape, a.heights?.[i]?.top_m ?? 0) : 0;
      uTop[i]!.value = h ? Math.max(0, h.top_m) : 0;
      uRelief[i]!.value = h ? RELIEF_SHARE * Math.max(0, h.top_m - h.base_m) : 0;
    });
  };
  setHeights(d);
  // FE3i: both keys read the pattern where it stands now, `since_s` on from key A's date, so the banks move on with the
  // clock and the two keys agree on where they are.
  const placeBanks = (since_s: number) => {
    const b = heldDecks.banks;
    const at = b && since_s ? coverOffsets(b.seed, b.at_s, since_s) : heldDecks.offsets;
    uOff.forEach((u, k) => at[k] && u.value.set(...at[k]!));
  };
  return {
    material,
    cloud: { slope: pSlope, lift: pLift, tau: pTau, rough: pRough, steepest: STEEPEST_TOP, g: CLOUD_G, ...(air ? { star: (mu: N) => air.shell.starAt(pAir, mu) } : {}) },
    set(a, b) {
      setHeights(a);
      load(keys[0]!, a);
      if (b) load(keys[1]!, b);
      else uShare.value = 0;
      uFreq.value = a.freq;
      uRows.value = a.height;
      placeBanks(0);
    },
    time(t) {
      uSince[0]!.value = t.since_a_s;
      uSince[1]!.value = t.since_b_s;
      placeBanks(t.since_a_s);
      laySlots(slots[0]!, keys[0]!.decks, t.since_a_s);
      laySlots(slots[1]!, t.b_share > 0 ? keys[1]!.decks : null, t.since_b_s);
      uShare.value = Math.min(1, Math.max(0, t.b_share));
      uRadius.value = Math.max(1, t.radius_m);
      // A world is far more than a kilometre across; anything less is "not given".
      const known = t.radius_m > 1000;
      if (known !== radiusKnown) ((radiusKnown = known), setHeights(heldDecks));
    },
    dispose() {
      for (const k of keys) (k.layers.forEach((t) => t.dispose()), k.zonal.dispose());
      material.dispose();
    },
  };
}
