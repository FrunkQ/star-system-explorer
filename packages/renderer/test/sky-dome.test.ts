// The sky's dome (Y5d): the glow and the galaxies baked into one picture behind the stars, in the same light units as
// the stars, with no light lost or counted twice, the band on the galactic plane and each galaxy where it is seen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cameraDome, domeFor, domeSample, nebulaVeil, DOME_LONG_WHITE, DOME_SKY_FLOOR, domeDir, domeGain, longDome, shareBeyond, skyDome, texelSr } from "../src/sky-dome.ts";
import { drawSky, pix2angRing, skyCamera } from "../src/sky.ts";
import { siteSkyTurn, starsOverSite } from "../src/night-sky.ts";
import { holeSky } from "../src/hole-sky.ts";
import { toeTakes } from "../src/star-light.ts";
import { paintSpaceBehind } from "../src/space-behind.ts";
import { adaptingWeights, galaxiesBehind } from "../src/stars-behind.ts";
import { EYE_FADE_MS, readGalaxies, readNebulae, readPoints, SKY_PARTS, SkyStore, type KeptSky, type SkyReader } from "../../ui-contract/src/index.ts";

const NSIDE = 8;
const NPIX = 12 * NSIDE * NSIDE;
const V_SUN = -26.72;
const ARCSEC2_SR = (180 / Math.PI) ** 2 * 3600 ** 2;

/** An invented glow: `mu(b)` mag per square arcsecond in V at galactic latitude b (radians); B 0.6 fainter. */
function glowOf(mu: (b: number) => number) {
  const v = new Float32Array(NPIX);
  for (let p = 0; p < NPIX; p++) v[p] = mu(Math.asin(pix2angRing(NSIDE, p).z));
  return { nside: NSIDE, mag_arcsec2: { V: v, B: v.map((m) => m + 0.6) }, at_ms: 0 };
}

function sky(glow: KeptSky["glow"], galaxies?: KeptSky["galaxies"]): KeptSky {
  const points = readPoints({ n: 0, address: [], dir: [], distance_pc: [], light_time_yr: [], teff_k: [], luminosity_lsun: [], double: [], pinned: [], mag: { V: [], B: [] } });
  return { key: "k", observer: "s", from: "system", xyz_pc: null, frame: null, points, sun_mag: { V: V_SUN, B: V_SUN + 0.65 }, steps: [{ limit_mag: 6.5, n: 0, at_ms: 0 }], limit_mag: 6.5, truncated: false, done: true, bytes: 0, read_ms: [], ...(glow ? { glow } : {}), ...(galaxies ? { galaxies } : {}) };
}

/** The dome's whole light, as a share of the Sun's from 1 au: Σ radiance · Ω / π, mean of the channels. */
function domeLight(d: { width: number; height: number; data: Float32Array }): number {
  let s = 0;
  for (let j = 0; j < d.height; j++) {
    const sr = texelSr(j, d.width, d.height);
    for (let i = 0; i < d.width; i++) {
      const o = (j * d.width + i) * 4;
      s += ((d.data[o]! + d.data[o + 1]! + d.data[o + 2]!) / 3) * sr;
    }
  }
  return s / Math.PI;
}

test("the texels cover the whole sky once", () => {
  let sr = 0;
  for (let j = 0; j < 64; j++) sr += texelSr(j, 128, 64) * 128;
  assert.ok(Math.abs(sr / (4 * Math.PI) - 1) < 1e-9);
});

test("the dome keeps the glow's light: its whole is the map's whole, within 2%", () => {
  const g = glowOf((b) => 21 + 3 * Math.abs(Math.sin(b)));
  const d = skyDome(sky(g), null, 256)!;
  let want = 0;
  for (let p = 0; p < NPIX; p++) want += 10 ** (-0.4 * (g.mag_arcsec2.V[p]! - V_SUN)) * ARCSEC2_SR * ((4 * Math.PI) / NPIX);
  assert.ok(Math.abs(d.glow_share / want - 1) < 0.02, `${d.glow_share} ${want}`);
  assert.ok(Math.abs(domeLight(d) / want - 1) < 0.02, `${domeLight(d)} ${want}`);
});

test("the band lies on the galactic plane", () => {
  const d = skyDome(sky(glowOf((b) => 20 + 6 * Math.abs(b))), null, 256)!;
  let best = 0;
  let at = 0;
  for (let k = 0; k < d.width * d.height; k++) if (d.data[k * 4 + 1]! > best) ((best = d.data[k * 4 + 1]!), (at = k));
  // A square frame: the drawing's frame is galactic, so b is the texel direction's z.
  const t = domeDir(((at % d.width) + 0.5) / d.width, (Math.floor(at / d.width) + 0.5) / d.height);
  assert.ok(Math.abs(t[2]) < 0.1, `brightest at z ${t[2]}`);
});

test("a galaxy's light lands where it is seen and is kept whole", () => {
  const dark = glowOf(() => 40);
  const dir = [Math.cos(0.3) * Math.cos(1), Math.cos(0.3) * Math.sin(1), Math.sin(0.3)];
  const gal = readGalaxies([{ address: "g:1", dir, half_light_arcmin: 60, axis_ratio: 0.4, position_angle_deg: 30, magnitudes: [{ band: "V", m_vega: 3 }, { band: "B", m_vega: 3.8 }] }], ["B", "V"], 0);
  const plain = skyDome(sky(dark), null, 256)!;
  const d = skyDome(sky(dark, gal), null, 256)!;
  const want = 10 ** (-0.4 * (3 - V_SUN));
  assert.ok(Math.abs((domeLight(d) - domeLight(plain)) / want - 1) < 0.01, `${domeLight(d) - domeLight(plain)} ${want}`);
  assert.equal(d.galaxy_share, want);
  let best = 0;
  let at = 0;
  for (let k = 0; k < d.width * d.height; k++) if (d.data[k * 4 + 1]! > best) ((best = d.data[k * 4 + 1]!), (at = k));
  const t = domeDir(((at % d.width) + 0.5) / d.width, (Math.floor(at / d.width) + 0.5) / d.height);
  const cos = t[0] * dir[0]! + t[1] * dir[1]! + t[2] * dir[2]!;
  assert.ok(Math.acos(Math.min(1, cos)) < (2 * Math.PI) / 256, `off by ${Math.acos(cos)}`);
  // Redder than the glow: B − V 0.8 tints red over blue.
  assert.ok(d.data[at * 4]! > d.data[at * 4 + 2]!);
});

/** A dome with one nebula: the band 21 mag/arcsec² on the plane, a region at l 30°, b 0. */
function withNebula(n: { glow_radius_deg: number; shell_radius_deg: number; shell_a_v: number; glow?: number; haze?: number; shape?: string; distance_pc?: number }) {
  const band = glowOf((b) => 21 + 6 * Math.abs(b));
  const dir = [Math.cos(0.5), Math.sin(0.5), 0];
  const neb = readNebulae(
    [
      {
        address: "n:1",
        dir,
        distance_pc: n.distance_pc ?? 0,
        ...(n.shape ? { shape: n.shape } : {}),
        glow_radius_deg: n.glow_radius_deg,
        shell_radius_deg: n.shell_radius_deg,
        shell_a_v: n.shell_a_v,
        glow: n.glow === undefined ? null : { mag: n.glow, rgb: [0.8, 1.05, 1] },
        glow_camera: n.glow === undefined ? null : { mag: n.glow, rgb: [2, 0.7, 0.8] },
        haze: n.haze === undefined ? null : { mag: n.haze, rgb: [0.7, 1, 1.6] },
        haze_camera: n.haze === undefined ? null : { mag: n.haze, rgb: [0.7, 1, 1.6] },
        seed: "00000000deadbeef",
      },
    ],
    0,
  );
  return { plain: skyDome(sky(band), null, 256)!, d: skyDome({ ...sky(band), nebulae: neb }, null, 256)!, dir };
}

test("Y5n2: a region's glow and haze are kept whole, wisps and all", () => {
  // No dust, so nothing is dimmed: the dome gains exactly the region's light.
  const { plain, d } = withNebula({ glow_radius_deg: 6, shell_radius_deg: 8, shell_a_v: 0, glow: 2, haze: 3 });
  const want = 10 ** (-0.4 * (2 - V_SUN)) + 10 ** (-0.4 * (3 - V_SUN));
  assert.ok(Math.abs((domeLight(d) - domeLight(plain)) / want - 1) < 0.01, `${domeLight(d) - domeLight(plain)} ${want}`);
  assert.ok(Math.abs(d.nebula_share / want - 1) < 1e-9);
});

test("Y5n2: the long exposure shows a region in the camera's colours, the eye in its own", () => {
  const { d, dir } = withNebula({ glow_radius_deg: 6, shell_radius_deg: 8, shell_a_v: 0, glow: -8 });
  assert.ok(d.camera, "a camera copy is baked");
  let k = 0;
  let best = -1;
  for (let q = 0; q < d.width * d.height; q++) {
    const u = domeDir(((q % d.width) + 0.5) / d.width, (Math.floor(q / d.width) + 0.5) / d.height);
    const c = u[0] * dir[0]! + u[1] * dir[1]! + u[2] * dir[2]!;
    if (c > best) ((best = c), (k = q));
  }
  const long = longDome(d);
  assert.ok(d.data[k * 4]! < d.data[k * 4 + 1]!, "eye: teal");
  assert.ok(long.data[k * 4]! > long.data[k * 4 + 1]!, "long: pink-red");
});

test("Y5n2: a region too small for a texel still keeps its light", () => {
  const { plain, d } = withNebula({ glow_radius_deg: 0.05, shell_radius_deg: 0.1, shell_a_v: 0, glow: 4 });
  const want = 10 ** (-0.4 * (4 - V_SUN));
  assert.ok(Math.abs((domeLight(d) - domeLight(plain)) / want - 1) < 0.01);
});

test("Y5n2: a region's swept dust dims the band behind it, thick on one side and open on the other", () => {
  const { plain, d, dir } = withNebula({ glow_radius_deg: 0, shell_radius_deg: 10, shell_a_v: 1 });
  assert.ok(domeLight(d) < domeLight(plain));
  // What is left of the band between two distances from the middle, over one quarter of the way round.
  const east = [-dir[1]!, dir[0]!, 0];
  const left = (lo: number, hi: number, quarter?: number) => {
    let sum = 0;
    let n = 0;
    for (let q = 0; q < d.width * d.height; q++) {
      const u = domeDir(((q % d.width) + 0.5) / d.width, (Math.floor(q / d.width) + 0.5) / d.height);
      const a = (Math.acos(Math.min(1, u[0] * dir[0]! + u[1] * dir[1]! + u[2] * dir[2]!)) * 180) / Math.PI;
      const round = Math.atan2(u[2]!, u[0] * east[0]! + u[1] * east[1]!) + Math.PI;
      if (a >= lo && a < hi && (quarter === undefined || Math.floor((round * 4) / (2 * Math.PI)) % 4 === quarter)) ((sum += d.data[q * 4 + 1]! / plain.data[q * 4 + 1]!), n++);
    }
    return sum / n;
  };
  // Through both walls at the centre: 2 magnitudes, a sixth of the light, give or take its wisps.
  const centre = left(0, 2.5);
  assert.ok(Math.abs(centre - 10 ** -0.8) < 0.1, `${centre}`);
  const sides = [0, 1, 2, 3].map((k) => left(4, 7, k));
  assert.ok(Math.max(...sides) - Math.min(...sides) > 0.25, `a cloud, not a ball: ${sides}`);
  assert.equal(left(10.5, 15), 1, "nothing beyond the kernel's radius");
});

test("a long exposure takes the sky's level off what lies behind a nebula, never off its own light", () => {
  // A cloud whose dust hides the whole band and whose own light is fainter than the sky's level: it must still show.
  const { d, dir } = withNebula({ glow_radius_deg: 0, shell_radius_deg: 10, shell_a_v: 20, haze: 6 });
  const long = longDome(d);
  const out: [number, number, number] = [0, 0, 0];
  const own: [number, number, number] = [0, 0, 0];
  domeSample(long, dir[0]!, dir[1]!, dir[2]!, out);
  domeSample({ ...d, data: d.nebula_light! }, dir[0]!, dir[1]!, dir[2]!, own);
  assert.ok(own[1] > 0);
  assert.ok(out[1] >= own[1] * 0.999, `${out[1]} ${own[1]}`);
});

test("a cloud's dust hides only the light beyond it: the farther the cloud, the more still shows in front", () => {
  assert.equal(shareBeyond(0), 1);
  // 1.8 magnitudes a kiloparsec: beyond 1 kpc a fifth of the band's light is left to hide.
  assert.ok(Math.abs(shareBeyond(1000) - 10 ** (-0.4 * 1.8)) < 1e-12);
  const near = domeLight(withNebula({ glow_radius_deg: 0, shell_radius_deg: 10, shell_a_v: 5, distance_pc: 50 }).d);
  const far = domeLight(withNebula({ glow_radius_deg: 0, shell_radius_deg: 10, shell_a_v: 5, distance_pc: 2000 }).d);
  assert.ok(far > near, `${far} ${near}`);
});

test("a small region is a soft round spot, never a square: its light falls off evenly all round", () => {
  const { plain, d, dir } = withNebula({ glow_radius_deg: 0.3, shell_radius_deg: 0.3, shell_a_v: 0, glow: 2 });
  const rgb: [number, number, number] = [0, 0, 0];
  const at = (deg: number, turn: number) => {
    const r = (deg * Math.PI) / 180;
    const east = [-Math.sin(0.5), Math.cos(0.5), 0];
    const v = [0, 1, 2].map((k) => dir[k]! * Math.cos(r) + (east[k]! * Math.cos(turn) + (k === 2 ? Math.sin(turn) : 0)) * Math.sin(r));
    domeSample(d, v[0]!, v[1]!, v[2]!, rgb);
    const got = rgb[1];
    domeSample(plain, v[0]!, v[1]!, v[2]!, rgb);
    return got - rgb[1];
  };
  // A texel here is 1.4 degrees: halfway down the spot, its light along eight ways round agrees within a third of the middle's.
  const round = Array.from({ length: 8 }, (_, i) => at(1.2, (i * Math.PI) / 4));
  const middle = at(0, 0);
  assert.ok(Math.min(...round) > 0, `${round}`);
  assert.ok(Math.max(...round) < middle, `${round} ${middle}`);
  assert.ok(Math.max(...round) - Math.min(...round) < middle / 3, `${round.map((x) => (x / middle).toFixed(2))}`);
});

test("Y5n3: a remnant's glow is a shell, brightest at its rim, and its light is kept whole", () => {
  const { plain, d } = withNebula({ glow_radius_deg: 10, shell_radius_deg: 10, shell_a_v: 0, glow: 2, shape: "shell" });
  const want = 10 ** (-0.4 * (2 - V_SUN));
  assert.ok(Math.abs((domeLight(d) - domeLight(plain)) / want - 1) < 0.01, `${domeLight(d) - domeLight(plain)} ${want}`);
  // Mean added light in rings round the centre: the rim ring beats the middle (wisps averaged out).
  const ring = (lo: number, hi: number) => {
    let sum = 0;
    let n = 0;
    for (let q = 0; q < d.width * d.height; q++) {
      const u = domeDir(((q % d.width) + 0.5) / d.width, (Math.floor(q / d.width) + 0.5) / d.height);
      const a = (Math.acos(Math.min(1, u[0] * Math.cos(0.5) + u[1] * Math.sin(0.5))) * 180) / Math.PI;
      if (a >= lo && a < hi) ((sum += d.data[q * 4 + 1]! - plain.data[q * 4 + 1]!), n++);
    }
    return sum / n;
  };
  assert.ok(ring(6, 7.5) > 1.5 * ring(0, 4), `${ring(6, 7.5)} ${ring(0, 4)}`);
});

test("Y5n3: a planetary nebula far smaller than a texel still keeps its light", () => {
  const { plain, d } = withNebula({ glow_radius_deg: 0.01, shell_radius_deg: 0.01, shell_a_v: 0, glow: 4, shape: "shell" });
  const want = 10 ** (-0.4 * (4 - V_SUN));
  assert.ok(Math.abs((domeLight(d) - domeLight(plain)) / want - 1) < 0.01);
});

test("the dome eases in after the stars, and settles", () => {
  const s = sky({ ...glowOf(() => 22), at_ms: 2000 });
  assert.equal(adaptingWeights(s, 2000).dome, 0);
  assert.equal(adaptingWeights(s, 2000).settled, false);
  assert.ok(Math.abs(adaptingWeights(s, 2000 + EYE_FADE_MS / 2).dome - 0.5) < 1e-9);
  assert.equal(adaptingWeights(s, 2000 + EYE_FADE_MS).settled, true);
});

/** A glow of nside 1 (12 pixels, each as bright as its number), as the kernel answers one eighth of it. */
const glowRun = (ask: Record<string, unknown>) => {
  const o = Number(ask.part);
  const all = Array.from({ length: 12 }, (_, i) => 20 + i);
  return { nside: 1, bands: [{ band: "V", mag_arcsec2: all.slice(Math.floor((12 * o) / 8), Math.floor((12 * (o + 1)) / 8)) }] };
};

test("the glow and the nebulae are read in eighths, and put together whole: pixels in order, nebulae brightest first", async () => {
  const nebulaParts: number[] = [];
  const reader: SkyReader = {
    universe: { id: "u", seed: "s" },
    async skyFromHere(ask) {
      if (ask.galaxies) return { ok: true, sky: { galaxies: [] } };
      if (ask.nebulae) {
        const o = Number(ask.part);
        nebulaParts.push(o);
        // Later parts hold the brighter ones; two in different parts are equally bright.
        return { ok: true, sky: { nebulae: o === 1 ? [{ address: "b", dir: [1, 0, 0], mag: 5 }] : o === 2 ? [{ address: "a", dir: [1, 0, 0], mag: 5 }] : o === 7 ? [{ address: "z", dir: [0, 1, 0], mag: 2 }] : [] } };
      }
      return { ok: true, sky: { observer: { xyz_pc: [1, 2, 3] }, points: { n: 0, address: [], dir: [], distance_pc: [], light_time_yr: [], teff_k: [], luminosity_lsun: [], double: [], pinned: [], mag: { V: [] } }, sun_mag: { V: V_SUN }, limit_mag: Number(ask.limit_mag) } };
    },
    async skyGlow(ask) {
      return { ok: true, glow: glowRun(ask) };
    },
  };
  const k = await new SkyStore().untilDome(reader, "sys");
  assert.deepEqual([...k.glow!.mag_arcsec2.V!], Array.from({ length: 12 }, (_, i) => 20 + i));
  assert.deepEqual(nebulaParts, Array.from({ length: SKY_PARTS }, (_, i) => i));
  assert.deepEqual(k.nebulae!.address, ["z", "a", "b"]);
});

test("the glow's strands are added up off the kernel where they can be, and left to it where they cannot", async () => {
  const strands = { steps_kpc: new Float32Array(1), dirs: new Float32Array(3), light: new Float32Array(1) };
  const read = async (add: () => Promise<Float32Array>) => {
    const asked: boolean[] = [];
    const reader: SkyReader = {
      universe: { id: "u", seed: "s" },
      async skyFromHere(ask) {
        return { ok: true, sky: { observer: { xyz_pc: [1, 2, 3] }, galaxies: [], nebulae: [], points: { n: 0, address: [], dir: [], distance_pc: [], light_time_yr: [], teff_k: [], luminosity_lsun: [], double: [], pinned: [], mag: { V: [] } }, sun_mag: { V: V_SUN }, limit_mag: Number(ask.limit_mag) } };
      },
      async skyGlow(ask) {
        asked.push(!!ask.strands_apart);
        return { ok: true, glow: { ...glowRun(ask), ...(ask.strands_apart ? { strands } : {}) } };
      },
    };
    let done = 0;
    const store = new SkyStore();
    store.strandLight = async () => ({ add, done: () => void done++ });
    const k = await store.untilDome(reader, "sys", (x) => !!x.glow);
    assert.equal(done, 1, "the device is let go");
    return { mu: [...k.glow!.mag_arcsec2.V!], asked };
  };
  // Strands as bright as the rest of a pixel: twice the light, 0.753 magnitudes.
  const added = await read(async () => new Float32Array(2).fill(1));
  added.mu.forEach((m, i) => assert.ok(Math.abs(m - (20 + i - 2.5 * Math.log10(2))) < 1e-5));
  assert.deepEqual(added.asked, Array(SKY_PARTS).fill(true));
  // A device that drops the draw: the kernel's own whole glow, asked for afresh.
  const dropped = await read(async () => Promise.reject(new Error("the device dropped the draw")));
  assert.deepEqual(dropped.mu, Array.from({ length: 12 }, (_, i) => 20 + i));
  assert.deepEqual(dropped.asked, [true, ...Array(SKY_PARTS).fill(false)]);
});

test("the store reads the dome once, after the stars: the glow at the same place and limit, then the galaxies", async () => {
  const asks: string[] = [];
  const parts: number[] = [];
  const reader: SkyReader = {
    universe: { id: "u", seed: "s" },
    async skyFromHere(ask) {
      if (ask.galaxies) {
        asks.push(`galaxies ${ask.limit_mag} stars:${ask.stars}`);
        return { ok: true, sky: { galaxies: [{ address: "g", dir: [1, 0, 0], half_light_arcmin: 5, axis_ratio: 1, position_angle_deg: 0, magnitudes: [{ band: "V", m_vega: 8 }] }] } };
      }
      // A star step comes in SKY_PARTS parts (sky-store `inParts`); each step is listed once, at its first part.
      parts.push(Number(ask.part));
      if (ask.part === 0) asks.push(`stars ${ask.limit_mag}`);
      const lim = Number(ask.limit_mag);
      return { ok: true, sky: { observer: { xyz_pc: [1, 2, 3] }, points: { n: 0, address: [], dir: [], distance_pc: [], light_time_yr: [], teff_k: [], luminosity_lsun: [], double: [], pinned: [], mag: { V: [] } }, sun_mag: { V: V_SUN }, limit_mag: lim } };
    },
    async skyGlow(ask) {
      if (ask.part === 0) asks.push(`glow ${ask.limit_mag} at ${JSON.stringify(ask.position_pc)}`);
      return { ok: true, glow: glowRun(ask) };
    },
  };
  const store = new SkyStore();
  const [a, b] = await Promise.all([0, 1].map(() => store.untilDome(reader, "sys", (k) => !!k.galaxies)));
  assert.ok(a);
  assert.equal(a, b);
  assert.deepEqual(asks, ["stars 4", "stars 5.5", "stars 6.5", "glow 6.5 at [1,2,3]", "galaxies 10 stars:false"]);
  const eighths = Array.from({ length: SKY_PARTS }, (_, i) => i);
  assert.deepEqual(parts, [...eighths, ...eighths, ...eighths], "each star step asked in its parts, in order");
  assert.equal(a.galaxies!.n, 1);
  assert.ok(a.bytes > 0);
  // A view that draws only the stars never asks for the dome.
  const quiet = new SkyStore();
  asks.length = 0;
  await quiet.until(reader, "other");
  assert.deepEqual(asks, ["stars 4", "stars 5.5", "stars 6.5"]);
});

test("a sky wanted now does not wait for one that waits for a quiet moment, and what is kept never grows less", async () => {
  const held: (() => void)[] = [];
  const reader: SkyReader = {
    universe: { id: "u", seed: "s" },
    async skyFromHere(ask) {
      if (ask.behind) await new Promise<void>((go) => held.push(go));
      return { ok: true, sky: { observer: { xyz_pc: [1, 2, 3] }, points: { n: 0, address: [], dir: [], distance_pc: [], light_time_yr: [], teff_k: [], luminosity_lsun: [], double: [], pinned: [], mag: { V: [] } }, sun_mag: { V: V_SUN }, limit_mag: Number(ask.limit_mag) } };
    },
  };
  const store = new SkyStore();
  let last = 0;
  const stop = store.read(reader, "sys", (k) => void (last = k.limit_mag), { upTo: 4 });
  assert.equal((await store.until(reader, "sys", 6.5, true)).limit_mag, 6.5);
  // The quiet moment comes at last, and the first few stars it brings change nothing.
  while (held.length) (held.shift()!(), await new Promise((ok) => setTimeout(ok, 0)));
  assert.equal(last, 6.5);
  assert.equal(store.peek(reader, "sys")!.limit_mag, 6.5);
  stop();
});

test("a long exposure lifts the band's core to its share of white, the same whatever the stars' gain", () => {
  const d = skyDome(sky(glowOf((b) => 20 + 6 * Math.abs(b))), null, 128)!;
  assert.ok(d.bright > 0);
  const g = domeGain(d, 1);
  assert.ok(Math.abs(d.bright * g - DOME_LONG_WHITE) < 1e-12);
  // The stars' gain grows as a picture shrinks: a small globe's sky is no brighter than the same sky filling the screen.
  assert.equal(domeGain(d, 10 * g), g);
  assert.equal(domeGain({ bright: 0 }, 3), 3);
});

test("the lifted band reaches the screen in its own faint colour, not as a brown fill (behind Saturn, 1 Jan 2027)", () => {
  // PBR Neutral below its shoulder, written out as Khronos gives it (the finish draws it through three.js).
  const neutral = (c: number[]) => {
    const x = Math.min(...c);
    const off = x < 0.08 ? x - 6.25 * x * x : 0.04;
    return c.map((v) => v - off);
  };
  const level = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  // The glow behind Saturn in 2017 as the dome held it, lifted so that its mean is the band's core.
  const glow = [0.0489, 0.0342, 0.0209].map((v) => (v * DOME_LONG_WHITE) / ((0.0489 + 0.0342 + 0.0209) / 3));
  const shown = neutral(glow.map((v) => v + toeTakes(Math.min(...glow))));
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(shown[c]! - glow[c]!) < 1e-9, "shown as it was asked for");
  // On the screen: dark, and a warm grey. It was 49, 34, 9 of 255.
  const px = shown.map(level);
  assert.ok(Math.max(...px) < 40, `faint (${px.map(Math.round)})`);
  assert.ok(Math.max(...px) < 2 * Math.min(...px), `its own colour, not brown (${px.map(Math.round)})`);
  assert.ok(Math.min(...px) > 10, "and still there");
  for (const m of [0, 1e-4, 0.01, 0.039, 0.04, 0.3]) assert.ok(Math.abs(neutral([m + toeTakes(m), 0.5, 0.5])[0]! - m) < 1e-9, `any level (${m})`);
  const d = skyDome(sky(glowOf((b) => 20 + 6 * Math.abs(b))), null, 128)!;
  assert.equal(domeFor(d, "lifted", 1).dome_shown, true);
  assert.equal(domeFor(d, "eye", 1).dome_shown, undefined, "the eye's own sky is left as it is");
});

test("a long exposure takes the sky's even level off, so the darkest tenth is black and the band stands on it", () => {
  const d = skyDome(sky(glowOf((b) => 22.6 + 1.8 * Math.abs(Math.sin(b)))), null, 128)!;
  const l = longDome(d);
  assert.equal(longDome(d), l, "worked once per dome");
  assert.notEqual(l.key, d.key);
  assert.equal(d.data.length, l.data.length);
  // The flat glow sits on a floor (the pole, 1.8 mag below the plane, is a fifth of it); the long dome's floor is black.
  let black = 0;
  let all = 0;
  let below = true;
  for (let j = 0; j < l.height; j++) {
    const sr = texelSr(j, l.width, l.height);
    for (let i = 0; i < l.width; i++) {
      const o = (j * l.width + i) * 4;
      all += sr;
      if (l.data[o]! === 0 && l.data[o + 1]! === 0 && l.data[o + 2]! === 0) black += sr;
      for (let c = 0; c < 3; c++) below &&= l.data[o + c]! <= d.data[o + c]! && l.data[o + c]! >= 0;
    }
  }
  assert.ok(below, "only light taken off, never added");
  assert.ok(black / all >= DOME_SKY_FLOOR - 0.02, `the darkest tenth is black (${black / all})`);
  assert.ok(l.bright > 0 && l.bright < d.bright, "the band's core still shows, lower");
  // Its gain puts the band's core at DOME_LONG_WHITE as before.
  assert.ok(Math.abs(l.bright * domeGain(l, 1) - DOME_LONG_WHITE) < 1e-12);
});

test("a press finds galaxies turned as the stars are, with their half-light size", () => {
  const gal = readGalaxies([{ address: "g", dir: [0, 1, 0], half_light_arcmin: 60, magnitudes: [{ band: "V", m_vega: 5 }] }], ["V"], 0);
  const s = { ...sky(glowOf(() => 22), gal), frame: { to_galactic: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]] as [[number, number, number], [number, number, number], [number, number, number]] } };
  const g = galaxiesBehind(s);
  assert.deepEqual([...g.dirs].map((x) => Math.round(x) + 0), [-1, 0, 0]);
  assert.ok(Math.abs(g.radius_rad[0]! - Math.PI / 180) < 1e-7);
});

test("a place nobody listens for any more reads no further step and no dome (a closed screen stops its sky)", async () => {
  const asks: string[] = [];
  let stop: () => void = () => undefined;
  const reader: SkyReader = {
    universe: { id: "u", seed: "s" },
    async skyFromHere(ask) {
      if (ask.galaxies || ask.part === 0) asks.push(`${ask.galaxies ? "galaxies" : "stars"} ${ask.limit_mag} behind:${ask.behind}`);
      if (!ask.galaxies) await Promise.resolve().then(() => stop());
      return { ok: true, sky: { observer: { xyz_pc: [1, 2, 3] }, points: { n: 0, address: [], dir: [], distance_pc: [], light_time_yr: [], teff_k: [], luminosity_lsun: [], double: [], pinned: [], mag: { V: [] } }, sun_mag: { V: V_SUN }, limit_mag: Number(ask.limit_mag) } };
    },
    async skyGlow(ask) {
      if (ask.part === 0) asks.push("glow");
      return { ok: true, glow: glowRun(ask) };
    },
  };
  const store = new SkyStore();
  stop = store.read(reader, "sys", () => undefined, { dome: true });
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(asks, ["stars 4 behind:true"], "the first step, asked behind clicks; nothing after the view left");
  // A view that asks again picks up from what is kept.
  const k = await store.untilDome(reader, "sys", (k) => !!k.galaxies);
  assert.deepEqual(asks, ["stars 4 behind:true", "stars 5.5 behind:true", "stars 6.5 behind:true", "glow", "galaxies 10 behind:true"]);
  assert.ok(k.galaxies);
});

/** A dark sky with one round nebula of eye magnitude −5, 6 degrees in radius, toward l 30, b 0; no dust. */
function oneNebula(shell_a_v = 0) {
  const dir = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 0];
  const seen = { mag: -5, rgb: [1, 1, 1] };
  const nebulae = readNebulae([{ address: "n:1", dir, glow_radius_deg: 6, shell_radius_deg: 8, shell_a_v, glow: seen, glow_camera: { mag: -5, rgb: [3, 0.5, 0.5] }, seed: "1" }], 0);
  return { dir: dir as [number, number, number], kept: { ...sky(glowOf((b) => 23 + Math.abs(Math.sin(b)))), nebulae } as KeptSky };
}

test("a view that draws the glow itself (the Window) shows the nebula where it is, and its dust dims the glow", () => {
  const { kept } = oneNebula(2);
  const veil = nebulaVeil(kept)!;
  assert.equal(nebulaVeil(kept), veil, "baked once a kept sky");
  assert.equal(nebulaVeil(sky(glowOf(() => 24))), null, "none until they are read");
  const flat = (mu: number) => ({ nside: NSIDE, bands: ["B", "V"].map((band) => ({ band, mag_arcsec2: new Float32Array(NPIX).fill(mu), flux: new Float32Array(NPIX).fill(10 ** (-0.4 * mu)), whole_sky_mag: -5 })) });
  const draw = (l: number, on: boolean, band = "V") => {
    const out = { width: 32, height: 32, data: new Uint8ClampedArray(32 * 32 * 4) };
    drawSky(out, { band: "V", limit_mag: 6, stars: [], truncated: false, counts: [], glow: flat(21), nebulae: on ? { veil, v_sun: V_SUN } : null }, skyCamera(l, 0, 4, 32), { band });
    return out.data[(16 * 32 + 16) * 4 + 1]!;
  };
  assert.ok(draw(30, true) > draw(30, false) + 40, `the nebula shows (${draw(30, true)} against ${draw(30, false)})`);
  assert.equal(draw(210, true), draw(210, false), "and nowhere else");
  assert.equal(draw(30, true, "Ks"), draw(30, false, "Ks"), "no reading of it in the infrared, so none is drawn");
  const t: [number, number, number] = [0, 0, 0];
  domeSample({ ...veil, data: veil.through }, Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 0, t);
  assert.ok(t[1] > 0.005 && t[1] < 0.2, `4 magnitudes of dust lets a few hundredths through (${t[1]})`);
});

test("over a landing site the dome sits where its stars sit, by day, tilt, place and backward spin", () => {
  for (const retrograde of [false, true])
    for (const [tilt_deg, orbit_phase_deg, sun_hour_deg, lat_deg] of [[23, 70, 130, 51], [0, 0, 0, 0], [98, 200, -40, -30]] as const) {
      const o = { tilt_deg, orbit_phase_deg, sun_hour_deg, lat_deg, retrograde };
      const turn = siteSkyTurn(o);
      const d: [number, number, number] = [0.48, -0.6, 0.64];
      const [star] = starsOverSite({ ...o, stars: [{ dir: d, share: [1, 1, 1] }], frame: { to_galactic: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }, host_lsun: 1, orbit_m: 1.5e11 });
      turn.forEach((row, k) => assert.ok(Math.abs(row[0]! * d[0] + row[1]! * d[1] + row[2]! * d[2] - star!.dir[k]!) < 1e-9, `${JSON.stringify(o)} axis ${k}`));
    }
});

test("behind a black hole the nebula lies in both pictures of the sky, toward where it is", () => {
  const { kept, dir } = oneNebula();
  const dome = skyDome(kept, null)!;
  const { sky: hs } = holeSky("t", dir, [], [], { size: 32, half: 0.2, wholeW: 64, dome, light: "eye" });
  const at = (a: Float32Array, w: number, x: number, y: number) => a[(y * w + x) * 4 + 1]!;
  const want: [number, number, number] = [0, 0, 0];
  domeSample(dome, ...dir, want);
  assert.ok(Math.abs(at(hs.patch.data, 32, 16, 16) / want[1] - 1) < 0.2, "the patch's middle is the nebula");
  assert.ok(at(hs.patch.data, 32, 16, 16) > 20 * at(hs.patch.data, 32, 0, 0), "and its corner, 15 degrees off, is not");
  assert.ok(at(hs.whole.data, 64, 32, 16) > 20 * at(hs.whole.data, 64, 0, 16), "the whole sky has it ahead, not behind");
});

test("one rule for the sky's light: the eye's colours, a camera's, or lifted; black space behind a world follows it", () => {
  const { kept } = oneNebula();
  const d = skyDome(kept, null)!;
  assert.equal(domeFor(d, "eye", 1).dome, d);
  assert.equal(domeFor(d, "camera", 1).dome.data, d.camera);
  assert.equal(cameraDome(d), cameraDome(d), "made once");
  const up = domeFor(d, "lifted", 1);
  assert.ok(up.dome_gain > 1000, `lifted far over its real brightness (${up.dome_gain})`);
  // A star is needed for the picture to be painted at all.
  const points = readPoints({ n: 1, address: ["s"], dir: [0, 0, 1], distance_pc: [10], light_time_yr: [33], teff_k: [6000], luminosity_lsun: [1], double: [false], pinned: [false], mag: { V: [1], B: [1.6] } });
  const lit = (opts: Parameters<typeof paintSpaceBehind>[4]) => {
    let best = 0;
    for (let lon = 0; lon < 360; lon += 30) {
      const out = { width: 40, height: 40, data: new Uint8ClampedArray(6400) };
      paintSpaceBehind(out, { ...kept, points }, lon, 0, opts);
      for (let i = 0; i < out.data.length; i += 4) best = Math.max(best, out.data[i]!);
    }
    return best;
  };
  assert.ok(lit({}) > 30, "Auto: the nebula shows behind the world");
  assert.equal(lit({ light: "eye" }), 0, "Human eye: too faint beside a sunlit world");
  assert.ok(lit({ light: "camera", exposure: 1e8 }) > 30, "Manual: a long enough shutter brings it out for real");
});
