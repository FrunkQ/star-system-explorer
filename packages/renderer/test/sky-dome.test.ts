// The sky's dome (Y5d): the glow and the galaxies baked into one picture behind the stars, in the same light units as
// the stars, with no light lost or counted twice, the band on the galactic plane and each galaxy where it is seen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DOME_LONG_WHITE, DOME_SKY_FLOOR, domeDir, domeGain, longDome, skyDome, texelSr } from "../src/sky-dome.ts";
import { pix2angRing } from "../src/sky.ts";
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
function withNebula(n: { glow_radius_deg: number; shell_radius_deg: number; shell_a_v: number; glow?: number; haze?: number; shape?: string }) {
  const band = glowOf((b) => 21 + 6 * Math.abs(b));
  const dir = [Math.cos(0.5), Math.sin(0.5), 0];
  const neb = readNebulae(
    [
      {
        address: "n:1",
        dir,
        ...(n.shape ? { shape: n.shape } : {}),
        glow_radius_deg: n.glow_radius_deg,
        shell_radius_deg: n.shell_radius_deg,
        shell_a_v: n.shell_a_v,
        glow: n.glow === undefined ? null : { mag: n.glow, rgb: [0.8, 1.05, 1] },
        glow_camera: n.glow === undefined ? null : { mag: n.glow, rgb: [2, 0.7, 0.8] },
        haze: n.haze === undefined ? null : { mag: n.haze, rgb: [0.7, 1, 1.6] },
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

test("Y5n2: a dusty shell dims the band behind it, most at its rim", () => {
  const { plain, d, dir } = withNebula({ glow_radius_deg: 0, shell_radius_deg: 10, shell_a_v: 1 });
  assert.ok(domeLight(d) < domeLight(plain));
  // Texels at the centre and near the rim: both dimmed, the rim more (a longer path through the wall).
  const at = (off: number) => {
    const t = [Math.cos(0.5 + off), Math.sin(0.5 + off), 0];
    let best = -1;
    let k = 0;
    for (let q = 0; q < d.width * d.height; q++) {
      const u = domeDir(((q % d.width) + 0.5) / d.width, (Math.floor(q / d.width) + 0.5) / d.height);
      const c = u[0] * t[0]! + u[1] * t[1]! + u[2] * t[2]!;
      if (c > best) ((best = c), (k = q));
    }
    return d.data[k * 4 + 1]! / plain.data[k * 4 + 1]!;
  };
  assert.ok(dir.length === 3);
  const centre = at(0);
  const rim = at((9 * Math.PI) / 180);
  // Through both walls at the centre: 2 magnitudes, a sixth of the light.
  assert.ok(Math.abs(centre - 10 ** -0.8) < 0.03, `${centre}`);
  assert.ok(rim < centre, `${rim} ${centre}`);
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
  assert.ok(ring(8, 9.5) > 1.5 * ring(0, 4), `${ring(8, 9.5)} ${ring(0, 4)}`);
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
      asks.push(`glow ${ask.limit_mag} at ${JSON.stringify(ask.position_pc)}`);
      return { ok: true, glow: { nside: 1, bands: [{ band: "V", mag_arcsec2: Array(12).fill(22) }] } };
    },
  };
  const store = new SkyStore();
  const [a, b] = await Promise.all([store.untilDome(reader, "sys"), store.untilDome(reader, "sys")]);
  assert.equal(a, b);
  assert.deepEqual(asks, ["stars 4", "stars 6.5", "glow 6.5 at [1,2,3]", "galaxies 10 stars:false"]);
  const eighths = Array.from({ length: SKY_PARTS }, (_, i) => i);
  assert.deepEqual(parts, [...eighths, ...eighths], "each star step asked in its parts, in order");
  assert.equal(a.galaxies!.n, 1);
  assert.ok(a.bytes > 0);
  // A view that draws only the stars never asks for the dome.
  const quiet = new SkyStore();
  asks.length = 0;
  await quiet.until(reader, "other");
  assert.deepEqual(asks, ["stars 4", "stars 6.5"]);
});

test("a long exposure lifts the band's core to its share of white, never below the stars' gain", () => {
  const d = skyDome(sky(glowOf((b) => 20 + 6 * Math.abs(b))), null, 128)!;
  assert.ok(d.bright > 0);
  const g = domeGain(d, 1);
  assert.ok(Math.abs(d.bright * g - DOME_LONG_WHITE) < 1e-12);
  assert.equal(domeGain(d, 10 * g), 10 * g);
  assert.equal(domeGain({ bright: 0 }, 3), 3);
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
    async skyGlow() {
      asks.push("glow");
      return { ok: true, glow: { nside: 1, bands: [{ band: "V", mag_arcsec2: Array(12).fill(22) }] } };
    },
  };
  const store = new SkyStore();
  stop = store.read(reader, "sys", () => undefined, { dome: true });
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(asks, ["stars 4 behind:true"], "the first step, asked behind clicks; nothing after the view left");
  // A view that asks again picks up from what is kept.
  const k = await store.untilDome(reader, "sys");
  // The first step comes with the world pictures; the rest of the sky is the backdrop's (behind the pictures too).
  assert.deepEqual(asks, ["stars 4 behind:true", "stars 6.5 behind:backdrop", "glow", "galaxies 10 behind:backdrop"]);
  assert.ok(k.galaxies);
});
