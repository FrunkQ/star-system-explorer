// The ground laid again: `createGroundGpu` is made for a size, so another baked ground of that size is drawn by the same
// one, which keeps its shaders (writing them out again held Chrome's page for about 2 s at each laying). Nothing of the
// ground before may stay: every texture it fills must be, to the number, what one made fresh for the new ground fills.
import { test } from "node:test";
import assert from "node:assert/strict";
import { InstancedMesh, Texture } from "three/webgpu";
import { float, vec3, vec4 } from "three/tsl";
import { seedOf } from "../src/place-noise.ts";
import { GroundClipmap, GROUND_MARCH } from "../src/ground-clipmap.ts";
import { createGroundGpu, type GroundFrame, type GroundLight } from "../src/gpu-ground.ts";
import { createFarLand } from "../src/gpu-far-land.ts";
import { createRelief } from "../src/gpu-relief.ts";
import type { GroundCharacterTile } from "../src/ground-landforms.ts";
import { siteFrame } from "../src/surface-patch.ts";
import { faceOf, type SurfaceTile } from "../../ui-contract/src/index.ts";

const R = 3_389_500;
const S = 64;
const LEVEL = 10;
const SPACING = ((Math.PI / 2) * R) / (2 ** LEVEL * S);
const SITE = { lat: 10.3, lon: 20.7 };

/** A ground whose tiles slope by `rise_m` a node, with rocks over `share_pm` thousandths of it. */
function ground(rise_m: number, share_pm: number): GroundClipmap {
  const { face, u, v } = faceOf(siteFrame(SITE.lat, SITE.lon).up);
  const [cx, cy] = [((u + 1) / 2) * 2 ** LEVEL * S, ((v + 1) / 2) * 2 ** LEVEL * S];
  const tiles: SurfaceTile[] = [];
  const N = S * S;
  for (let y = Math.floor((cy - 80) / S); y <= Math.floor((cy + 80) / S); y++)
    for (let x = Math.floor((cx - 80) / S); x <= Math.floor((cx + 80) / S); x++)
      tiles.push({ address: "b", key: { face, level: LEVEL, x, y }, samples: S, spacing_m: SPACING, epoch_myr: 0, elevation_dm: Array.from({ length: N }, (_, a) => Math.round(rise_m * 10 * (x * S + (a % S)))), material: new Array(N).fill(0), cover: new Array(N).fill(0), albedo: new Array(N).fill(150), slope_ddeg: new Array(N).fill(0), surface_age_myr: new Array(N).fill(3000), pending: [], hash: `${x}/${y}` });
  const character = tiles.map((t) => ({ key: t.key, samples: S, spacing_m: SPACING, channels: { roughness_mm: new Uint16Array(N).fill(rise_m * 100), hurst_pct: new Uint8Array(N).fill(70), rock_share_pm: new Uint16Array(N).fill(share_pm), rock_max_cm: new Uint16Array(N).fill(300) } })) as unknown as GroundCharacterTile[];
  return new GroundClipmap({ seed: seedOf("sol/mars"), tiles, character, level: LEVEL, samples: S, spacing_m: SPACING, radius_m: R, site: SITE, n: 63, levels: 6, beyond: () => ({ z: 0, cover: 0, material: 0, albedo: 0.15 }), detail: { roughness_m: 0 } });
}

const light: GroundLight = { lit: (alb) => alb, seen: (c) => c, ink: vec3(1), wireShows: () => float(1), lineAt: () => vec4(0), lineDepth: () => float(0), faces: { flat: () => vec4(1), "flat-lit": () => vec4(1) } };
const make = () => createGroundGpu(63, 6, light, { ...GROUND_MARCH.high, rocks: 300 }, 1, createRelief(1, false), createFarLand());

/** Draw `c` until nothing more is on its way. */
function settle(g: ReturnType<typeof make>, c: GroundClipmap): void {
  const f: GroundFrame = { look: "true", eye: [0, 0, 0], sun: [0.6, 0, 0.8], sun_radius: 0.0047, radius_m: R };
  for (let i = 0; i < 3000; i++) {
    const z = c.heightAt(0, 0);
    f.eye = [0, 0, (Number.isFinite(z) ? z : 0) + 2];
    const was = g.place(c, f);
    if (i > 3 && !was.busy && !was.baked) return;
  }
  assert.fail("it never settles");
}

// Every texture sent to the card, noted as it is sent (its `needsUpdate` set).
const sent = new Set<Texture>();
const own = Object.getOwnPropertyDescriptor(Texture.prototype, "needsUpdate")!;
Object.defineProperty(Texture.prototype, "needsUpdate", { ...own, set(this: Texture, v: boolean) { (v && sent.add(this), own.set!.call(this, v)); } });
/** Settle `g` on `c`: the numbers in every texture sent for it (by how many numbers it holds) and where its rocks stand. */
function drawn(g: ReturnType<typeof make>, c: GroundClipmap): { textures: Map<number, number[]>; rocks: number[][] } {
  sent.clear();
  settle(g, c);
  const textures = new Map<number, number[]>();
  for (const t of sent) {
    const data = (t.image as { data?: ArrayLike<number> } | null)?.data;
    if (data) textures.set(data.length, Array.from(data));
  }
  const rocks: number[][] = [];
  g.group.traverse((o) => void (o instanceof InstancedMesh && rocks.push([o.count, ...o.instanceMatrix.array.slice(0, o.count * 16)])));
  return { textures, rocks };
}

test("another baked ground of the same size is drawn by the same shaders, with nothing left of the ground before", () => {
  const [first, second, bare] = [ground(0.4, 0), ground(1.5, 60), ground(0.4, 0)];
  // The new grounds are baked by the time they are laid, so their counts stand where the last one's did.
  const [want, wantBare] = [drawn(make(), second), drawn(make(), bare)];
  const kept = make();
  drawn(kept, first);
  const HEIGHTS = 63 * 63 * 6;
  const LOOK = 63 * 63 * 2 * 4;
  for (const [c, w] of [[second, want], [bare, wantBare]] as const) {
    const got = drawn(kept, c);
    for (const size of [HEIGHTS, LOOK]) {
      assert.ok(w.textures.has(size), `one of ${size} numbers is filled: ${[...w.textures.keys()]}`);
      assert.deepEqual(got.textures.get(size), w.textures.get(size), `${size}`);
    }
    assert.deepEqual(got.rocks, w.rocks);
  }
  assert.notDeepEqual(want.textures.get(HEIGHTS), wantBare.textures.get(HEIGHTS), "the two grounds differ");
  assert.ok(want.rocks.some((r) => r[0]! > 0) && wantBare.rocks.every((r) => r[0] === 0), "one has rocks and one has none");
});

test("the rocks and the plants' shapes share their materials, so each shader's text is written once however many shapes there are", () => {
  const g = make();
  drawn(g, ground(1.5, 60));
  const rocks: InstancedMesh[] = [];
  g.group.traverse((o) => void (o instanceof InstancedMesh && o.geometry.getAttribute("placed") && rocks.push(o)));
  assert.ok(rocks.length >= 12, `${rocks.length} rock shapes`);
  assert.equal(new Set(rocks.map((r) => r.material)).size, 3, "one for each rock structure");
  // Three.js shares a shader between instanced meshes only while their own numbers fit beside the matrices (8 buffers in all).
  for (const r of rocks) assert.ok(Object.keys(r.geometry.attributes).length + 1 <= 8);
});
