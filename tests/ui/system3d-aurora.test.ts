// Aurorae in system True (render audit item 2): every world's plan read in one pass (renderer true-aurora.ts) and
// handed through the shared True door (true-body.ts) to the shells gpu-aurora.ts draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSystemAurorae, type AuroraSystemReader } from "../../packages/renderer/src/true-aurora.ts";
import { exposeAurora, trueLook } from "../../packages/renderer/src/index.ts";

const oval = { driver: "wind", magnetic_latitude_deg: 66, width_deg: 6, emissions: [{ line: "o-557.7", wavelength_m: 557.7e-9, power_w: 1e10, peak_height_m: 110e3, thickness_m: 20e3 }] };
const read = (extra: Record<string, unknown>) => ({ aurora: { diffuse: false, ovals: [oval], footprints: [] }, ...extra });

function reader(sol: boolean, asks: string[]): AuroraSystemReader {
  return {
    async readField(a) {
      asks.push(a.fixture ? `field:${a.fixture}` : `field:${a.system}`);
      return { ok: true, bodies: sol ? [read({ name: "Earth" }), { name: "Mars", aurora: null }] : [read({ address: "s/body:1" }), { address: "s/body:2", aurora: { diffuse: false, ovals: [], footprints: [] } }] };
    },
    async resolvedSystem() {
      asks.push("resolved");
      return { ok: true, result: { facts: { "s/body:1": { "field.tilt": Math.PI / 6, "field.tilt_longitude": -Math.PI / 2 } }, surfaces: [] } };
    },
    async readAirOptics() {
      asks.push("optics");
      return { ok: false, code: "x", message: "no air" };
    },
  };
}

test("the Solar System's worlds are matched by name in the measured fixture; a world with no aurora is left out", async () => {
  const asks: string[] = [];
  const { map: m } = await loadSystemAurorae(reader(true, asks), "u:k/sys:sol", [{ address: "u:k/sys:sol/body:2", label: "Earth", radius_m: 6.371e6 }, { address: "u:k/sys:sol/body:3", label: "Mars", radius_m: 3.39e6 }]);
  assert.deepEqual([...m.keys()], ["u:k/sys:sol/body:2"]);
  assert.equal(asks.filter((a) => a.startsWith("field")).length, 1, "the field is read once for the system");
  assert.match(m.get("u:k/sys:sol/body:2")!.plan.note, /oval at 66° magnetic latitude/);
});

test("another system's worlds are matched by address and take their field tilt, toward the longitude their record gives", async () => {
  const { map: m } = await loadSystemAurorae(reader(false, []), "s", [{ address: "s/body:1", label: "A", radius_m: 6e6 }, { address: "s/body:2", label: "B", radius_m: 6e6 }]);
  assert.deepEqual([...m.keys()], ["s/body:1"]);
  const axis = m.get("s/body:1")!.plan.axis;
  assert.ok(Math.abs(Math.acos(axis[2]) * (180 / Math.PI) - 30) < 1e-9, `axis ${axis}`);
  assert.ok(Math.abs(axis[0]) < 1e-12 && axis[1] < -0.49, `toward 90° west: ${axis}`);
});

test("a star's ejection brightens the world it meets, only while it blows past, and says when to ask again", async () => {
  const DAY = 86400;
  const AGE = 1e17;
  const asks: { storms?: { world: string; arrived_s: number }[] }[] = [];
  const k: AuroraSystemReader = {
    ...reader(false, []),
    async readField(a) {
      asks.push(a);
      const hit = a.storms?.find((s) => s.arrived_s < 0.5 * DAY);
      return { ok: true, bodies: [read({ address: "s2/body:1", ...(hit ? { storm: { arrived_s: hit.arrived_s, lasts_s: 0.5 * DAY, wind: { speed_m_s: 1.2e6 } } } : {}) })] };
    },
    async resolvedSystem() {
      return { ok: true, result: { facts: { s2: { "system.age": AGE }, "s2/star:1": { "star.effective_temperature": 5772, "body.mass": 2e30, "body.radius": 7e8 }, "s2/body:1": { "orbit.host": "s2/star:1", "orbit.semi_major_axis": 1.5e11 } }, surfaces: [] } };
    },
    async readActivity() {
      return { ok: true, stars: [{ flares: { flares: [{ at_s: AGE + 2 * DAY, rise_s: 1, decay_s: 1, peak_w: 1, energy_j: 1e25, ejection: { speed_m_s: 1.2e6, mass_kg: 1e13, half_width_rad: 0.5, direction: [1, 0, 0], hits: [{ target: "s2/body:1", arrives_s: AGE + 4 * DAY, warning_s: 2 * DAY }] } }] } }] };
    },
  };
  const on = (day: number) => loadSystemAurorae(k, "s2", [{ address: "s2/body:1", label: "A", radius_m: 6e6 }], () => true, day);
  const before = await on(3);
  assert.equal(before.map.get("s2/body:1")!.plan.storm, undefined);
  assert.ok(Math.abs(before.holds[1] - 4) < 1e-3, `asked again when it strikes: ${before.holds}`);
  const during = await on(4.2);
  const storm = during.map.get("s2/body:1")!.plan.storm!;
  assert.ok(Math.abs(storm.from_day - 4) < 1e-3 && Math.abs(storm.to_day - 4.5) < 1e-3, JSON.stringify(storm));
  assert.ok(Math.abs(during.holds[1] - 4.5) < 1e-3, `and again when it has passed: ${during.holds}`);
  assert.match(during.map.get("s2/body:1")!.plan.note, /^A storm from the star is blowing past at 1,200 km\/s/);
  const after = await on(5);
  assert.equal(after.map.get("s2/body:1")!.plan.storm, undefined);
});

test("the True door hands the exposed shells to the GPU with the world's pole, and a star or a quiet world gets none", async () => {
  const { map: m } = await loadSystemAurorae(reader(true, []), "u:k/sys:sol", [{ address: "e", label: "Earth", radius_m: 6.371e6 }]);
  const d = exposeAurora(m.get("e")!.plan, 6.371e6, "long", 3, 1361)!;
  const look = trueLook({ key: "e", star: false, colour: "#888", pole: [0, 0.3, 0.95], aurora: d });
  assert.equal(look.aurora?.key, "e|aurora");
  assert.deepEqual(look.aurora?.pole, [0, 0.3, 0.95]);
  assert.ok(look.aurora!.draw.layers[0]!.radius > 1, "the shell is above the ground");
  assert.equal(trueLook({ key: "s", star: true, colour: "#fff", pole: [0, 0, 1], aurora: d }).aurora, undefined);
  assert.equal(trueLook({ key: "q", star: false, colour: "#888", pole: [0, 0, 1], aurora: null }).aurora, undefined);
});

test("the aurora is weighed against the world's daylight from the renderer's one copy of the light door's sum", async () => {
  const { daylightFlux, daylightDilution } = await import("../../packages/renderer/src/index.ts");
  // The Sun (5772 K, 695,700 km) at 1 AU: the solar constant, about 1361 W/m² (absolute, not a ratio).
  const earth = daylightFlux({ t_k: 5772, r_m: 6.957e8, d_m: 1.495978707e11 });
  assert.ok(Math.abs(earth - 1361) < 2, `Earth's daylight ${earth}`);
  // Jupiter at 5.2 AU gets 1/27 of it; the hot glow's dilution is the same number.
  const jup = { t_k: 5772, r_m: 6.957e8, d_m: 5.2 * 1.495978707e11 };
  assert.ok(Math.abs(daylightFlux(jup) * 5.2 ** 2 - earth) < 1e-6 * earth);
  assert.equal(daylightDilution(jup), (6.957e8 / (5.2 * 1.495978707e11)) ** 2);
});
