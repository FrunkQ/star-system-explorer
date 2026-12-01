// A world's cloud decks on the GPU (PQ-CL1): each height layer is cloud where the cover pattern (cloud-cover.ts, the
// same maths as the processor's) rises above the threshold for that cell's cover, and clear sky elsewhere, so the share
// of cloud drawn is the kernel's cover and the ground between is seen sharp. The layers stack by the adding method
// (Bohren 1987), as weather.ts and true-air.ts stack them, and leave as premultiplied light with the share they let
// through as alpha, lit and shadowed like the ground (the caller wears its shade). The edge of a cloud is one screen
// pixel wide (the pattern's own change across a pixel, `fwidth`), so it never shimmers and has no softness of its own.
// Under the flourish rule this is presentation: it reads the cover, optical depth and colour the kernel gave and
// changes none of them. One material per world; new decks (a new day) replace its pictures and offsets.
import { CustomBlending, DataTexture, LinearFilter, OneFactor, OneMinusSrcAlphaFactor, RGBAFormat, Vector3 } from "three";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { float, fwidth, max, normalize, positionLocal, smoothstep, texture as textureNode, uniform, vec3, vec4 } from "three/tsl";
import { coverPattern, type CloudDecks } from "./cloud-cover.ts";
import { TSL } from "./ladder-node.ts";

/** A dark test ground for reading what the decks let through (true-air.ts FILTER_PROBE, the same method). */
const PROBE = 0.05;

export interface DeckMaterial {
  material: MeshStandardNodeMaterial;
  /** Lay new decks on (same layer count): pictures uploaded again, offsets and size set. */
  set(d: CloudDecks): void;
  dispose(): void;
}

// TSL nodes carry their maths as methods; three's types for them are loose.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export function makeDeckMaterial(d: CloudDecks): DeckMaterial {
  const texs = d.layers.map((data) => {
    const t = new DataTexture(data.slice(), d.width, d.height, RGBAFormat);
    t.magFilter = LinearFilter;
    t.minFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  });
  const uFreq = uniform(d.freq);
  const uOff = d.offsets.map((o) => uniform(new Vector3(o[0], o[1], o[2])));
  const dir: N = normalize(positionLocal);
  // Bottom up: each layer on top of what is stacked so far, over black and over the test ground.
  const add = (r1: N, r2: N): N => r1.add(float(1).sub(r1).mul(float(1).sub(r1)).mul(r2).div(max(float(1).sub(r1.mul(r2)), float(1e-6))));
  let s0: N = vec3(0, 0, 0);
  let sp: N = vec3(PROBE, PROBE, PROBE);
  texs.forEach((t, k) => {
    const q: N = dir.mul(uFreq).add(uOff[k]!);
    const n: N = coverPattern(TSL, [q.x, q.y, q.z]);
    const pic: N = textureNode(t);
    const edge: N = max(fwidth(n), float(1e-4));
    const share: N = smoothstep(pic.a.sub(edge), pic.a.add(edge), n);
    const r: N = pic.rgb.mul(share);
    s0 = add(r, s0);
    sp = add(r, sp);
  });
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
    set(n) {
      n.layers.forEach((data, k) => {
        const t = texs[k];
        if (!t) return;
        if (t.image.width === n.width && t.image.height === n.height) (t.image.data as Uint8Array).set(data);
        else t.image = { data: data.slice(), width: n.width, height: n.height };
        t.needsUpdate = true;
      });
      uFreq.value = n.freq;
      n.offsets.forEach((o, k) => uOff[k]?.value.set(o[0], o[1], o[2]));
    },
    dispose() {
      texs.forEach((t) => t.dispose());
      material.dispose();
    },
  };
}
