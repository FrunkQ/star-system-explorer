// GP6: jets, a thick disc's wind and a giver's heated face, drawn from the kernel's feed (pair-look.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { boostAt, CHANNEL_M, jetBeams, jetKey, jetLights, pairFrame, planckOver, rocheMesh, windGlow, JET_SEGMENTS, type JetRead, type PairFlowRead, type RocheShapeRead, type StreamRead } from "../src/pair-look.ts";

const AU = 1.495978707e11;
const jet: JetRead = { launch_m: 1e5, speed_m_s: 1.7e8, lorentz: 1.22, power_w: 1e29, opening_rad: 0.1, length_m: 5e17, bubble_m: 1.7e18, age_s: 1e14, beam_bands: [{ band: "radio", power_w: 4e23 }, { band: "visible", power_w: 0 }], head_bands: [], boost: [[-1, 0.2], [0, 0.9], [1, 6]] };
const stream = (j?: JetRead, thick = false): StreamRead => ({ donor: "rd", fed: "hole", rate_msun_yr: 1e-9, points_au: [[0.01, 0], [0, 0]], disc: { inner_au: 1e-6, outer_au: 0.004, hottest_k: 1e7, rim_k: 4000, ...(j ? { jet: j } : {}), ...(thick ? { thick: { spherisation_m: 3e8, wind_kg_s: 5e19, wind_m_s: 3e6, photosphere_m: 5e10, photosphere_k: 28000, luminosity_w: 1e33 } } : {}) } });

test("a pair's jets are one body on the whole-body scale, as wide as the two beams' area", () => {
  const flows: PairFlowRead[] = [{ a: "hole", b: "rd", separation_au: 0.012, fill: [0, 1], stream: stream(jet) }, { a: "x", b: "y", separation_au: 1, fill: [0, 0] }];
  const { reads, radii } = jetLights(flows);
  assert.equal(reads.length, 1);
  assert.equal(reads[0]!.address, jetKey("hole"));
  const r = radii.get(jetKey("hole"))!;
  assert.ok(Math.abs(Math.PI * r * r - jet.length_m ** 2 * Math.tan(0.05) * 2) / (Math.PI * r * r) < 1e-9);
});

test("jets run along the pole to their real reach, the one toward the eye brighter, none at level 0", () => {
  const f = pairFrame([0, 0, 0], [1, 0, 0], [0, 0, 1]);
  const toEye: [number, number, number] = [0, 0, 1];
  const beams = jetBeams(jet, f, 0.012, 0.5, toEye, 8);
  assert.equal(beams.length, 2 * JET_SEGMENTS);
  const up = beams.slice(0, JET_SEGMENTS), down = beams.slice(JET_SEGMENTS);
  const far = up[up.length - 1]!.points[1]!;
  // Its end lies at its length along +z, in display units of the separation.
  assert.ok(Math.abs(far[2] - jet.length_m / (0.012 * AU)) / far[2] < 1e-9, `${far}`);
  assert.ok(up[0]!.colour[0] > down[0]!.colour[0]);
  assert.equal(jetBeams(jet, f, 0.012, 0, toEye, 8).length, 0);
  assert.ok(Math.abs(boostAt(jet, 0.5) - 3.45) < 1e-9);
});

test("a disc past its limit shows its wind's photosphere; below it, none", () => {
  const f = pairFrame([0, 0, 0], [1, 0, 0], [0, 0, 1]);
  const w = windGlow(stream(undefined, true), f, 0.068, 30000)!;
  assert.ok(w);
  assert.ok(Math.abs(w.radius - (2 * 5e10) / (0.068 * AU)) < 1e-9);
  assert.equal(windGlow(stream(), f, 0.068, 30000), null);
});

test("a giver's face lit by the feed is brighter where it is heated", () => {
  const lat = 4, lon = 8, n = (lat + 1) * lon;
  const s: RocheShapeRead = { lat, lon, radii: Array(n).fill(0.1), equivalent: 0.1, fill: 1, gravity: Array(n).fill(1), heated_k: Array.from({ length: n }, (_, k) => (k === 2 * lon ? 2 * 3800 : 3800)) };
  const m = rocheMesh(s, 3800);
  // Twice as hot there: brighter in every colour, and more in blue than in red (it whitens), each as Planck says.
  const at = 3 * 2 * lon;
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(m.bright[at + c]! / planckOver(7600, 3800, CHANNEL_M[c]!) - 1) < 1e-6);
  assert.ok(m.bright[at + 2]! > m.bright[at + 1]! && m.bright[at + 1]! > m.bright[at]! && m.bright[at]! > 1);
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(m.bright[c]! - 1) < 1e-6);
});
