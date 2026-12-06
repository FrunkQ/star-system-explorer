// KR5: a packed tile (kernel `resolved_system` with `packed: true`) unpacks to the plain tile's numbers, as typed arrays
// of the kernel's width; OT2: the same from the binary lane, where each channel arrives as the typed array itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { unpackTile } from "../src/globe.ts";

/** Little-endian bytes of values at a width, as the kernel's `packed_tile` writes them. */
function bytes(values: number[], width: 1 | 2 | 4, signed = false): Buffer {
  const b = Buffer.alloc(values.length * width);
  values.forEach((v, i) => {
    if (width === 1) b.writeUInt8(v, i);
    else if (width === 2) b.writeUInt16LE(v, i * 2);
    else if (signed) b.writeInt32LE(v, i * 4);
    else b.writeUInt32LE(v, i * 4);
  });
  return b;
}
const pack = (values: number[], width: 1 | 2 | 4, signed = false) => bytes(values, width, signed).toString("base64");
/** A channel as the lane hands it over: a typed array over a buffer of its own. */
function lane(values: number[], width: 1 | 2 | 4, signed = false) {
  const buf = new Uint8Array(bytes(values, width, signed)).buffer;
  return width === 1 ? new Uint8Array(buf) : width === 2 ? new Uint16Array(buf) : signed ? new Int32Array(buf) : new Uint32Array(buf);
}
/** A tile's typed channels as plain numbers, to compare with the plain tile. */
const plainOf = (t: object) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, ArrayBuffer.isView(v) ? Array.from(v as Uint8Array) : v]));

test("a packed tile unpacks to the plain tile's numbers", () => {
  const plain = {
    address: "u:t/sys:1/body:0/tile:0-0-0-0",
    key: { face: 0, level: 0, x: 0, y: 0 },
    samples: 2,
    spacing_m: 1,
    epoch_myr: 4500,
    elevation_dm: [-1, 0, 300_000, -2_000_000_000],
    material: [0, 3, 8, 255],
    cover: [0, 1, 2, 4],
    slope_ddeg: [0, 900, 65535, 1],
    surface_age_myr: [0, 4500, 4_000_000_000, 7],
    albedo: [0, 1000, 120, 999],
    colour: [0xffffff, 0, 0x804020, 0x010203],
    maturity: [0, 255, 128, 1],
    pending: ["biome (S11)"],
    hash: "ab",
    tags: ["crater:1"],
  };
  const packed = {
    address: plain.address,
    key: plain.key,
    samples: 2,
    spacing_m: 1,
    epoch_myr: 4500,
    pending: plain.pending,
    hash: "ab",
    tags: plain.tags,
    packed: {
      elevation_dm: pack(plain.elevation_dm, 4, true),
      material: pack(plain.material, 1),
      cover: pack(plain.cover, 1),
      slope_ddeg: pack(plain.slope_ddeg, 2),
      surface_age_myr: pack(plain.surface_age_myr, 4),
      albedo: pack(plain.albedo, 2),
      colour: pack(plain.colour, 4),
      maturity: pack(plain.maturity, 1),
    },
  };
  const got = unpackTile(packed);
  assert.deepEqual(plainOf(got), plain);
  assert.ok(got.elevation_dm instanceof Int32Array && got.material instanceof Uint8Array && got.slope_ddeg instanceof Uint16Array);
  // The binary lane: the same tile with each channel the typed array itself.
  const laned = { ...packed, packed: { elevation_dm: lane(plain.elevation_dm, 4, true), material: lane(plain.material, 1), cover: lane(plain.cover, 1), slope_ddeg: lane(plain.slope_ddeg, 2), surface_age_myr: lane(plain.surface_age_myr, 4), albedo: lane(plain.albedo, 2), colour: lane(plain.colour, 4), maturity: lane(plain.maturity, 1) } };
  assert.deepEqual(plainOf(unpackTile(laned)), plain);
  // A plain tile passes through as it is.
  assert.equal(unpackTile(plain as unknown as Record<string, unknown>), plain as unknown);
});

test("an unknown packed channel is refused, not dropped", () => {
  assert.throws(() => unpackTile({ packed: { rainbow: "AA==" } }), /rainbow/);
});

test("a lane channel of the wrong width is refused", () => {
  assert.throws(() => unpackTile({ packed: { elevation_dm: new Uint16Array(4) } }), /elevation_dm came 2 bytes wide/);
});
