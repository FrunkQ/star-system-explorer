// A double world on the Chart at true scale (issue 1236: "binary planets should show at proper scale and separately"):
// Pluto and Charon's page draws each at its true radius, their true distance apart, round the marked shared centre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pairPage, scenePair } from "../../packages/views/system-chart/src/pair-page.ts";
import type { SceneSubject, SystemScene } from "../../packages/ui-contract/src/index.ts";

const AU_KM = 149_597_870.7;
const R_EARTH_KM = 6371.0088;
const M_EARTH = 5.9722e24;
const fact = (field: string, value: number) => ({ field, label: field, value, display: "", editable: false, source: "authored" });
const body = (address: string, kind: string, parent: string | undefined, a_km: number, r_km: number, m_kg: number, phase = 0): SceneSubject => ({
  address,
  kind,
  label: address,
  ...(parent ? { parent, orbit: { a_au: a_km / AU_KM, phase_deg: phase } } : {}),
  facts: kind === "star" ? [fact("mass_sun", 1), fact("radius_sun", 1)] : [fact("mass_earth", m_kg / M_EARTH), fact("radius_earth", r_km / R_EARTH_KM)],
  stamps: [],
  tags: [],
}) as SceneSubject;
const scene = (subjects: SceneSubject[]) => ({ schema: "sse.scene.system/0", fixture: false, universe: { id: "u", seed: "s" }, system: "sol", title: "Sol", subtitle: "", now_yr: 0, subjects }) as unknown as SystemScene;

const sol = scene([
  body("sun", "star", undefined, 0, 0, 0),
  body("earth", "planet", "sun", AU_KM, 6371, 5.97e24),
  body("moon", "moon", "earth", 384_400, 1737, 7.35e22),
  body("pluto", "planet", "sun", 39.5 * AU_KM, 1188, 1.303e22),
  body("charon", "moon", "pluto", 19_596, 606, 1.586e21, 90),
  body("nix", "moon", "pluto", 48_694, 25, 4.5e16),
]);

test("Pluto and Charon are a pair, from either side; the Earth and the Moon and a star's planet are not", () => {
  const p = scenePair(sol, "charon");
  assert.equal(p?.primary, "pluto");
  assert.equal(p?.secondary, "charon");
  assert.equal(scenePair(sol, "pluto")?.secondary, "charon");
  // The Earth-Moon centre lies 4,670 km out, inside the Earth.
  assert.equal(scenePair(sol, "moon"), null);
  assert.equal(scenePair(sol, "earth"), null);
  assert.equal(scenePair(sol, "nix"), null);
});

test("the pair's page is at one true scale: radii and the distance apart in proportion, round the shared centre", () => {
  const p = pairPage(sol, scenePair(sol, "pluto")!, 800, 600)!;
  const dist = Math.hypot(p.secondary.x - p.primary.x, p.secondary.y - p.primary.y);
  // Absolute: Pluto is 1,188 km, Charon 606 km, 19,596 km apart; the centre 2,130 km from Pluto's.
  assert.ok(Math.abs(dist / p.primary.r - 19_596 / 1188) < 0.01, `apart over Pluto's radius: ${(dist / p.primary.r).toFixed(3)}`);
  assert.ok(Math.abs(p.secondary.r / p.primary.r - 606 / 1188) < 1e-3);
  assert.ok(Math.abs(p.pair.centre_m / 1000 - 2130) < 5, `centre ${p.pair.centre_m / 1000} km from Pluto's`);
  // The centre sits on the line between them, outside Pluto and short of Charon, and both are on the page.
  const toP = Math.hypot(p.primary.x - p.centre.x, p.primary.y - p.centre.y);
  assert.ok(Math.abs(toP - p.pair.centre_m * p.k) < 1e-6 && toP > p.primary.r, "centre outside Pluto");
  assert.ok(p.centre_between);
  for (const m of [p.primary, p.secondary]) assert.ok(m.x - m.r >= 0 && m.x + m.r <= 800 && m.y - m.r >= 0 && m.y + m.r <= 600, m.label);
  // Charon at its phase (90°: straight up the page), Pluto opposite.
  assert.ok(p.secondary.y < p.centre.y && p.primary.y > p.centre.y && Math.abs(p.secondary.x - p.centre.x) < 1e-9);
});
