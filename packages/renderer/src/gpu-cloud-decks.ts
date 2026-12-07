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
// RC3 (rocky clouds by stirring, Alex 6 Dec "Yes to all"): each key is carried by the kernel's own flow, not only slid
// along its rows: every place is folded round the kernel's storms (deck-folds.ts, the closed form the kernel carries
// its day's cloud by), then each deck on by its own row's wind. The sub-cell pattern is read at the same carried
// place, so it winds round a low and moves with the wind instead of staying put while the picture moves over it. The
// two keys are still blended by where the clock stands between them, but each is now carried toward the other by the
// same flow, so cloud moves into the next picture rather than fading into it.
import { CustomBlending, DataTexture, FloatType, LinearFilter, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, ClampToEdgeWrapping, RGBAFormat, Vector3 } from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { Vector4 } from "three";
import { acos, atan, cos, exp, float, Fn, fwidth, max, mix, normalize, positionLocal, sin, smoothstep, sqrt, texture as textureNode, uniform, vec2, vec3, vec4 } from "three/tsl";
import { coverPattern, type CloudDecks } from "./cloud-cover.ts";
import { foldPlace, foldTurners, FOLD_TURNERS, type FoldOps } from "./deck-folds.ts";
import { TSL } from "./ladder-node.ts";

/** A dark test ground for reading what the decks let through (true-air.ts FILTER_PROBE, the same method). */
const PROBE = 0.05;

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

/** One key's storms as uniforms: per slot its centre and radius (xyz, w) and its turn factor and moment (x, y). */
interface TurnerSlots {
  cr: N[];
  ks: N[];
}
const turnerSlots = (): TurnerSlots => ({
  cr: Array.from({ length: FOLD_TURNERS }, () => uniform(new Vector4(0, 0, 1, 1))),
  ks: Array.from({ length: FOLD_TURNERS }, () => uniform(new Vector4(0, 0, 0, 0))),
});

/** Lay a key's storms for carrying it by `age_s` into its slots (empty slots turn nothing). */
function laySlots(slots: TurnerSlots, d: CloudDecks | null, age_s: number): void {
  const ts = d?.flow ? foldTurners(d.flow, age_s) : [];
  for (let i = 0; i < FOLD_TURNERS; i++) {
    const t = ts[i];
    (slots.cr[i]!.value as Vector4).set(t ? t.c[0] : 0, t ? t.c[1] : 0, t ? t.c[2] : 1, t ? t.r_m : 1);
    (slots.ks[i]!.value as Vector4).set(t ? t.k : 0, t ? t.s : 0, 0, 0);
  }
}

export function makeDeckMaterial(d: CloudDecks): DeckMaterial {
  const keys = [keyTextures(d), keyTextures(d)];
  const slots = [turnerSlots(), turnerSlots()];
  const uFreq = uniform(d.freq);
  const uOff = d.offsets.map((o) => uniform(new Vector3(o[0], o[1], o[2])));
  const uSince = [uniform(0), uniform(0)];
  const uShare = uniform(0);
  const uRadius = uniform(1);
  const uRows = uniform(d.height);
  const dir: N = normalize(positionLocal);
  const add = (r1: N, r2: N): N => r1.add(float(1).sub(r1).mul(float(1).sub(r1)).mul(r2).div(max(float(1).sub(r1.mul(r2)), float(1e-6))));
  const channel = (v: N, i: number): N => (i === 0 ? v.x : i === 1 ? v.y : v.z);
  // The rows' winds at z = sin latitude, blended between neighbouring rows by hand (float textures need not filter),
  // so the jets shear smoothly with latitude rather than in steps a row wide. Row 0 at the south, as the pictures.
  const rowsAt = (k: KeyTextures, z: N): N => {
    const row: N = float(1).sub(acos(z.clamp(-1, 1)).div(Math.PI));
    const rf: N = row.mul(uRows).sub(0.5).clamp(0, uRows.sub(1));
    const r0: N = rf.floor();
    return mix(textureNode(k.zonal, vec2(0.5, r0.add(0.5).div(uRows))), textureNode(k.zonal, vec2(0.5, r0.add(1.5).min(uRows.sub(0.5)).div(uRows))), rf.sub(r0));
  };
  const cosOf = (z: N): N => max(sqrt(float(1).sub(z.mul(z)).max(0)), float(0.02));
  // One key's decks, carried from its own date by its flow: over black and over the test ground.
  const stackOf = (k: KeyTextures, since: N, sl: TurnerSlots): [N, N] => {
    let s0: N = vec3(0, 0, 0);
    let sp: N = vec3(PROBE, PROBE, PROBE);
    // Round the storms by the low deck's rows (deck-folds.ts), the same place for every deck.
    const turners = sl.cr.map((cr, i) => ({ c: [cr.x, cr.y, cr.z] as [N, N, N], r_m: cr.w, k: sl.ks[i]!.x, s: sl.ks[i]!.y }));
    const rate = (z: N): N => rowsAt(k, z).x.div(uRadius.mul(cosOf(z)));
    const f = foldPlace(FOLD_TSL, [dir.x, dir.y, dir.z], since, turners, rate, uRadius);
    const fz: N = f[2];
    const u: N = rowsAt(k, fz);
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
      const pic: N = textureNode(t, vec2(col, row));
      const q = vec3(x, y, fz).mul(uFreq).add(uOff[i]!);
      const n: N = coverPattern(TSL, [q.x, q.y, q.z]);
      const edge: N = max(fwidth(n), float(1e-4));
      const share: N = smoothstep(pic.a.sub(edge), pic.a.add(edge), n);
      const r: N = pic.rgb.mul(share);
      s0 = add(r, s0);
      sp = add(r, sp);
    });
    return [s0, sp];
  };
  // One program, its intermediate places held as variables (deck-folds.ts `hold`), so it stays small with every storm.
  const colour: N = Fn(() => {
    const [a0, ap] = stackOf(keys[0]!, uSince[0], slots[0]!);
    const [b0, bp] = stackOf(keys[1]!, uSince[1], slots[1]!);
    const s0: N = mix(a0, b0, uShare);
    const sp: N = mix(ap, bp, uShare);
    // What each colour lets through to the ground and back; the alpha takes out what every colour loses.
    const through: N = sp.sub(s0).div(PROBE);
    const keep: N = max(max(through.x, through.y), through.z).clamp(0, 1);
    return vec4(s0, float(1).sub(keep));
  })();
  const material = new MeshStandardNodeMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false });
  material.colorNode = colour;
  material.blending = CustomBlending;
  material.blendSrc = OneFactor;
  material.blendDst = OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = OneFactor;
  material.blendDstAlpha = OneMinusSrcAlphaFactor;
  return {
    material,
    set(a, b) {
      load(keys[0]!, a);
      if (b) load(keys[1]!, b);
      else uShare.value = 0;
      uFreq.value = a.freq;
      uRows.value = a.height;
      a.offsets.forEach((o, k) => uOff[k]?.value.set(o[0], o[1], o[2]));
    },
    time(t) {
      uSince[0]!.value = t.since_a_s;
      uSince[1]!.value = t.since_b_s;
      laySlots(slots[0]!, keys[0]!.decks, t.since_a_s);
      laySlots(slots[1]!, t.b_share > 0 ? keys[1]!.decks : null, t.since_b_s);
      uShare.value = Math.min(1, Math.max(0, t.b_share));
      uRadius.value = Math.max(1, t.radius_m);
    },
    dispose() {
      for (const k of keys) (k.layers.forEach((t) => t.dispose()), k.zonal.dispose());
      material.dispose();
    },
  };
}
