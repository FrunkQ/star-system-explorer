import { test } from "node:test";
import assert from "node:assert/strict";
import { discEdge, discFrame, fallWords, fedWords, spinWords, type GalaxySpin, leadingArmWords, cellName, placeholderGalaxyName, type GalaxyMark } from "../src/galaxy.ts";

test("GH8: the leading arm in words, the latest made by the chart's time", () => {
  const fade = (m: { strength: number; began_gyr: number; fades_gyr: number | null }, t: number) => (t < m.began_gyr ? 0 : m.fades_gyr ? m.strength * Math.exp(-(t - m.began_gyr) / m.fades_gyr) : m.strength);
  const arm = (began_gyr: number, shape: Record<string, number>) => ({ kind: "leading_arm", caused_by: "u/halo:1/prog:3", began_gyr, strength: 0.5, fades_gyr: 0.9, shape });
  const marks: GalaxyMark[] = [arm(3, { prograde: -1 }), arm(13.5, { r_kpc: 21.6, prograde: -0.8, speed_kms: 300 }), { ...arm(1, {}), kind: "warp" }];
  assert.equal(leadingArmWords([marks[2]!], 13.8, fade), null, "no leading arm, no line");
  const now = leadingArmWords(marks, 13.8, fade)!;
  assert.equal(now.made, 2);
  assert.ok(now.live);
  assert.equal(now.line, "A leading arm, from a backwards pass 22 kpc out 300 Myr ago: it still winds against the spin.");
  const early = leadingArmWords(marks, 4.2, fade)!;
  assert.equal(early.made, 1, "one not yet made is not counted");
  assert.ok(!early.live);
  assert.match(early.line, /^A leading arm, from a backwards merger 1\.2 Gyr ago: the rotation has wound it back/);
  assert.equal(leadingArmWords(marks, 10, fade), null, "long wound back: only the history list keeps it");
  assert.equal(leadingArmWords([{ ...marks[1]!, strength: 0.1 }], 13.8, fade), null, "too weak ever to be seen");
});

test("a cell is named after its most important galaxy: ours at home, a keyed stand-in elsewhere", () => {
  assert.equal(cellName([0, 0, 0], "u/web/cell:0.0.0/halo:7"), "Milky Way neighbourhood");
  const a = "u/web/cell:1.0.0/halo:3";
  const n = cellName([1, 0, 0], a);
  assert.match(n, /^[A-Z][a-z]+ neighbourhood$/);
  assert.equal(n, cellName([1, 0, 0], a), "same galaxy, same name");
  assert.equal(placeholderGalaxyName(a), n.replace(" neighbourhood", ""));
  const names = new Set(Array.from({ length: 50 }, (_, i) => placeholderGalaxyName(`u/web/cell:${i}.0.0/halo:0`)));
  assert.ok(names.size >= 45, `stand-in names rarely repeat (${names.size} of 50)`);
  assert.equal(cellName([2, 0, 0], null), "Cell 2 · 0 · 0", "no halo drawn, keeps its number");
  // GZ12: home is wherever the kernel's home galaxy is; the middle cell is then named after its own biggest.
  assert.equal(cellName([0, 2, -2], "u/web/cell:0.2.-2/halo:4", [0, 2, -2]), "Milky Way neighbourhood");
  assert.match(cellName([0, 0, 0], "u/web/cell:0.0.0/halo:7", [0, 2, -2]), /^[A-Z][a-z]+ neighbourhood$/);
});

test("GW1: a galaxy's card says until when the web fed it", () => {
  const s = (gyr: number) => Math.round(gyr * 1e9 * 31_557_600);
  assert.equal(fedWords(s(6.63), 13.8), "until 6.6 Gyr after the Big Bang");
  assert.equal(fedWords(s(0.62), 13.8), "until 0.62 Gyr after the Big Bang");
  assert.equal(fedWords(s(21), 13.8), "still, until about 21.0 Gyr");
  assert.equal(fedWords(null, 13.8), "always will be");
});

test("what becomes of a galaxy its neighbour catches", () => {
  const s = (gyr: number) => gyr * 1e9 * 31557600;
  assert.equal(fallWords({ t_s: s(17.7), merged_s: s(19) }, "Vela", 13.8), "falls into Vela in about 3.9 Gyr, one with it in about 5.2 Gyr");
  assert.equal(fallWords({ t_s: s(9.8), merged_s: s(14.8) }, "Vela", 13.8), "fell into Vela 4.0 Gyr ago, one with it in about 1.0 Gyr");
  assert.equal(fallWords({ t_s: s(3.8), merged_s: s(6) }, "Vela", 13.8), "fell into Vela 10.0 Gyr ago, now part of it");
});

test("a galaxy's turning is told by where it sits and how the disc leans", () => {
  const turning = { halo: 900, hot: 80, gas: 2, disc: 3, bulge: 0, remains: 0, out: 0, orbits: 15 };
  const row = { at_s: 10, halo_spin: 0.04, halo_axis: [0, 0, 1], disc_axis: [1, 0, 0], turning } as GalaxySpin["history"][number];
  const spin: GalaxySpin = { address: "x", history: [{ ...row, at_s: 5, disc_axis: [0, 0, -1] }, row], companions: [] };
  const now = spinWords(spin, 10)!;
  assert.equal(now.where, "98% in its dark halo and hot gas, 0.5% in its stars and cold gas, 2% in galaxies still circling it");
  assert.equal(now.leans, "with its halo, 90° apart");
  assert.equal(spinWords(spin, 7)!.leans, "against its halo, 0° from straight against");
  assert.equal(spinWords({ ...spin, history: [] }, 7), null);
});

test("a picture of a galaxy goes out to the edge of its stars, not of its thinnest gas", () => {
  const rings = [5e9, 2e9, 1e8, 6e6, 1e5].map((stars, i) => ({ stars, outer_kpc: 4 * (i + 1) }));
  assert.equal(discEdge(rings), 12);
  assert.equal(discEdge(rings.slice(0, 2)), 8, "nothing to leave out");
  assert.equal(discEdge([{ stars: 0, outer_kpc: 3 }]), 3);
  assert.equal(discEdge([]), undefined);
  assert.equal(discFrame(232, 232, { rings } as never).k, 100 / 12);
});
