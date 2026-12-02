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
import { CustomBlending, DataTexture, FloatType, LinearFilter, NearestFilter, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, ClampToEdgeWrapping, RGBAFormat, Vector3 } from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { acos, asin, atan, cos, float, fwidth, max, mix, normalize, positionLocal, sin, smoothstep, texture as textureNode, uniform, vec2, vec3, vec4 } from "three/tsl";
import { coverPattern, type CloudDecks } from "./cloud-cover.ts";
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

export function makeDeckMaterial(d: CloudDecks): DeckMaterial {
  const keys = [keyTextures(d), keyTextures(d)];
  const uFreq = uniform(d.freq);
  const uOff = d.offsets.map((o) => uniform(new Vector3(o[0], o[1], o[2])));
  const uSince = [uniform(0), uniform(0)];
  const uShare = uniform(0);
  const uRadius = uniform(1);
  const uRows = uniform(d.height);
  const dir: N = normalize(positionLocal);
  // Latitude and the row it falls in (row 0 at the south, as the pictures are laid out).
  const z: N = dir.z.clamp(-1, 1);
  const row: N = float(1).sub(acos(z).div(Math.PI));
  const cosLat: N = max(cos(asin(z)), float(0.02));
  const add = (r1: N, r2: N): N => r1.add(float(1).sub(r1).mul(float(1).sub(r1)).mul(r2).div(max(float(1).sub(r1.mul(r2)), float(1e-6))));
  const channel = (v: N, i: number): N => (i === 0 ? v.x : i === 1 ? v.y : v.z);
  // One key's decks, each carried from its own date by its own row's wind: over black and over the test ground.
  const stackOf = (k: KeyTextures, since: N): [N, N] => {
    let s0: N = vec3(0, 0, 0);
    let sp: N = vec3(PROBE, PROBE, PROBE);
    // The rows' winds blended between neighbouring rows by hand (float textures need not filter), so the jets shear
    // smoothly with latitude rather than in steps a row wide.
    const rf: N = row.mul(uRows).sub(0.5).clamp(0, uRows.sub(1));
    const r0: N = rf.floor();
    const u: N = mix(textureNode(k.zonal, vec2(0.5, r0.add(0.5).div(uRows))), textureNode(k.zonal, vec2(0.5, r0.add(1.5).min(uRows.sub(0.5)).div(uRows))), rf.sub(r0));
    k.layers.forEach((t, i) => {
      // Eastward: the picture is read from upstream, turned back about the pole by the angle the wind has carried it.
      const th: N = channel(u, i).div(uRadius.mul(cosLat)).mul(since);
      const c: N = cos(th);
      const s: N = sin(th);
      const x: N = dir.x.mul(c).add(dir.y.mul(s));
      const y: N = dir.y.mul(c).sub(dir.x.mul(s));
      // The pictures' longitude: pixel column u looks along (-cos 2πu, -sin 2πu) (true-look.ts `equirect`).
      const col: N = atan(y.negate(), x.negate()).div(2 * Math.PI).fract();
      const pic: N = textureNode(t, vec2(col, row));
      const q: N = vec3(x, y, dir.z).mul(uFreq).add(uOff[i]!);
      const n: N = coverPattern(TSL, [q.x, q.y, q.z]);
      const edge: N = max(fwidth(n), float(1e-4));
      const share: N = smoothstep(pic.a.sub(edge), pic.a.add(edge), n);
      const r: N = pic.rgb.mul(share);
      s0 = add(r, s0);
      sp = add(r, sp);
    });
    return [s0, sp];
  };
  const [a0, ap] = stackOf(keys[0]!, uSince[0]);
  const [b0, bp] = stackOf(keys[1]!, uSince[1]);
  const s0: N = mix(a0, b0, uShare);
  const sp: N = mix(ap, bp, uShare);
  // What each colour lets through to the ground and back; the alpha takes out what every colour loses.
  const through: N = sp.sub(s0).div(PROBE);
  const keep: N = max(max(through.x, through.y), through.z).clamp(0, 1);
  const material = new MeshStandardNodeMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false });
  material.colorNode = vec4(s0, float(1).sub(keep));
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
      uShare.value = Math.min(1, Math.max(0, t.b_share));
      uRadius.value = Math.max(1, t.radius_m);
    },
    dispose() {
      for (const k of keys) (k.layers.forEach((t) => t.dispose()), k.zonal.dispose());
      material.dispose();
    },
  };
}
