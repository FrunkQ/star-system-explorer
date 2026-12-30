// MG1: a megastructure's surfaces are where the kernel says its parts are.
import test from "node:test";
import assert from "node:assert/strict";
import { ballPlace, byItsStar, cableSwell, dockPlace, formLight, formMeshes, logHeight, nightsOf, onLogScale, sheetPlace, standsAt, SWARM, type FormDraw, type FormPart } from "../src/forms.ts";

const EARTH = 6.371e6;
const cable = { shape: "cable", id: "cable", lon_deg: 90, from_m: EARTH, to_m: 9.2e7, balance_m: 4.2164e7, width_m: 1, taper: 100 } as const;
const band = { shape: "band", id: "band", radius_m: 1.5e11, width_m: 1.6e9, wall_m: 1.6e6, thick_m: 30, turn_s: 7.8e5, gravity_m_s2: 9.8 } as const;
const panels = { shape: "panels", id: "panels", radius_m: 6e10, width_m: 2e9, count: 10, arc_deg: 21.6, turn_s: 5e5 } as const;
const draw = (parts: FormPart[], o: Partial<FormDraw> = {}): FormDraw => ({ id: "x", parts, rel: [0, 0, -50], per_m: 1 / EARTH, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], star: [1, 0, 0], t_s: 0, pixel: 1e-3, colour: "#fff", ...o });
const reach = (m: { positions: Float32Array }) => {
  let [lo, hi] = [Infinity, 0];
  for (let i = 0; i < m.positions.length; i += 3) {
    const r = Math.hypot(m.positions[i]!, m.positions[i + 1]!);
    lo = Math.min(lo, r);
    hi = Math.max(hi, r);
  }
  return [lo, hi] as const;
};

test("a cable stands on its longitude from the ground to its far end, never thinner than a pixel", () => {
  const m = formMeshes(draw([cable]))[0]!;
  const line = m.lines[0]!;
  assert.ok(Math.abs(line[0]![1] - 1) < 1e-9 && Math.abs(line[0]![0]) < 1e-9, "its foot is on the ground at 90° east");
  assert.ok(Math.abs(line.at(-1)![1] - 9.2e7 / EARTH) < 1e-6);
  const wide = Math.hypot(m.positions[0]! - m.positions[3]!, m.positions[1]! - m.positions[4]!, m.positions[2]! - m.positions[5]!);
  assert.ok(wide >= 50 * 1e-3 && wide < 50 * 1e-3 * 2, `${wide}`);
});

test("a cable is widest where it hangs still, by the root of its taper", () => {
  assert.equal(cableSwell(cable, EARTH), 1);
  assert.ok(Math.abs(cableSwell(cable, cable.balance_m) - 10) < 1e-9);
  assert.ok(cableSwell(cable, 9.2e7) < 10);
});

test("a ring's floor is at its radius all the way round and faces its star", () => {
  const m = formMeshes(draw([band], { per_m: 1 / 1.5e11 })).find((x) => x.what === "band")!;
  const [lo, hi] = reach(m);
  assert.ok(Math.abs(lo - 1) < 1e-6 && Math.abs(hi - 1) < 1e-6);
  for (let i = 0; i < m.normals.length; i += 3000) assert.ok(m.normals[i]! * m.positions[i]! + m.normals[i + 1]! * m.positions[i + 1]! < -0.99);
});

test("panels stand where they have turned to, and the nights are under them", () => {
  const at = (t_s: number) => formMeshes(draw([panels], { per_m: 1 / 6e10, t_s })).length;
  assert.equal(at(0), 10);
  const n = nightsOf([band, panels], 1.25e5, 6.957e8)!;
  assert.equal(n.count, 10);
  assert.ok(Math.abs(n.share - 0.6) < 1e-9);
  assert.ok(Math.abs(n.zero - Math.PI / 2) < 1e-9);
  assert.equal(nightsOf([band], 0, 6.957e8), null);
});

test("a mirror stands behind its world and turns the star's light onto it; a shade stands before it", () => {
  const sheet = (along_m: number, mirror: boolean) => ({ shape: "sheet", id: "s", radius_m: 1e6, along_m, side_m: 1e7, round_deg: 0, mirror }) as const;
  const m = sheetPlace(sheet(-4e7, true), [1, 0, 0]);
  assert.ok(m.at[0] < 0);
  // Light coming from the star, off the mirror, goes to the world's middle.
  const k = 2 * -m.faces[0];
  const off = [-1 - k * m.faces[0], -k * m.faces[1], -k * m.faces[2]];
  const d = Math.hypot(...m.at);
  const to = m.at.map((x) => -x / d);
  assert.ok(off.every((x, i) => Math.abs(x - to[i]!) < 1e-9), `${off} ${to}`);
  assert.ok(sheetPlace({ ...sheet(1e9, false), side_m: 0 }, [1, 0, 0]).at[0] > 0);
  const l = formLight([{ parts: [sheet(-4e7, true)], takes: 0, adds: 0.2 }, { parts: [], takes: 0.25, adds: 0 }], [1, 0, 0]);
  assert.equal(l.left, 0.75);
  assert.equal(l.mirrors[0]!.share, 0.2);
  assert.ok(l.mirrors[0]!.from[0] < 0);
});

test("on the chart's scale heights go as a logarithm and the foot stays on the ground", () => {
  const [c] = onLogScale([cable], EARTH);
  assert.ok(c!.shape === "cable" && c.from_m === EARTH && Math.abs(c.to_m / EARTH - (1 + Math.log(9.2e7 / EARTH))) < 1e-9);
  // Short of the Moon stays short of the Moon.
  const moon = { r_m: 3.844e8, drawn_m: 5 * EARTH };
  const [d] = onLogScale([cable], EARTH, moon);
  assert.ok(d!.shape === "cable" && d.to_m < moon.drawn_m && d.to_m > 3 * EARTH);
});

const AU = 1.496e11;
const shell = { shape: "shell", id: "shell", radius_m: AU, cover: 1, made: "plates", turn_s: 0 } as const;
const area = (m: { positions: Float32Array; index: Uint32Array }) => {
  let sum = 0;
  const at = (i: number) => [0, 1, 2].map((c) => m.positions[i * 3 + c]!) as [number, number, number];
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [at(m.index[i]!), at(m.index[i + 1]!), at(m.index[i + 2]!)];
    const [u, v] = [b.map((x, k) => x - a[k]!), c.map((x, k) => x - a[k]!)];
    sum += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
  }
  return sum;
};

test("a shell's plates fill the share of the ball the kernel says is closed", () => {
  const drawn = (cover: number, made: "plates" | "swarm" | "ground") => area(formMeshes(draw([{ ...shell, cover, made }], { per_m: 1 / AU, pixel: 1e-6 }))[0]!) / (4 * Math.PI);
  assert.ok(drawn(1, "ground") > 0.985 && drawn(1, "ground") <= 1, `${drawn(1, "ground")}`);
  // The seams take a little from each plate.
  assert.ok(Math.abs(drawn(0.5, "plates") / drawn(1, "plates") - 0.5) < 0.05);
  assert.ok(Math.abs(drawn(0.1, "swarm") - 0.1) < 0.005, `${drawn(0.1, "swarm")}`);
});

test("a shell faces its star, and a swarm goes round with the time", () => {
  const m = formMeshes(draw([{ ...shell, made: "swarm", cover: 0.1, turn_s: 100 }], { per_m: 1 / AU }))[0]!;
  assert.equal(m.lines.length, SWARM);
  for (let i = 0; i < m.normals.length; i += 999) assert.ok(m.normals[i]! * m.positions[i]! + m.normals[i + 1]! * m.positions[i + 1]! + m.normals[i + 2]! * m.positions[i + 2]! < -0.9);
  const later = formMeshes(draw([{ ...shell, made: "swarm", cover: 0.1, turn_s: 100 }], { per_m: 1 / AU, t_s: 25 }))[0]!;
  assert.notDeepEqual(later.positions.slice(0, 3), m.positions.slice(0, 3));
});

test("a station is a ball where its orbit has got to, and a cap is a piece of a ball round the pole", () => {
  const ball = { shape: "ball", id: "b", radius_m: 8e4, orbit_m: 2e7, turn_s: 400 } as const;
  const [x, y] = ballPlace(ball, draw([ball], { t_s: 100 }));
  assert.ok(Math.abs(x) < 1 && Math.abs(y - 2e7) < 1);
  const cap = formMeshes(draw([{ shape: "cap", id: "c", radius_m: AU, half_deg: 30, along: [0, 0, 1] }], { per_m: 1 / AU }))[0]!;
  assert.equal(cap.what, "mirror");
  for (let i = 0; i < cap.positions.length; i += 3) {
    assert.ok(Math.abs(Math.hypot(cap.positions[i]!, cap.positions[i + 1]!, cap.positions[i + 2]!) - 1) < 1e-5);
    assert.ok(cap.positions[i + 2]! >= Math.cos(Math.PI / 6) - 1e-5);
    // Its lit side is the star's.
    assert.ok(cap.normals[i]! * cap.positions[i]! + cap.normals[i + 1]! * cap.positions[i + 1]! + cap.normals[i + 2]! * cap.positions[i + 2]! < -0.98);
  }
});

test("an engine shows its jets only while it runs, and stays off a star drawn big", () => {
  const e = { shape: "engine", id: "e", along: [0, 0, 1], at_m: 2.8e9, radius_m: 1.7e8, length_m: 7e8, lit: true } as const;
  const whats = (lit: boolean) => formMeshes(draw([{ ...e, lit }], { per_m: 1 / 7e8 })).map((m) => m.what);
  assert.deepEqual(whats(true), ["ball", "jet", "jet"]);
  assert.deepEqual(whats(false), ["ball"]);
  assert.equal(standsAt(byItsStar([e], 5)[0]!), 1.4e10);
  assert.equal(byItsStar([shell], 5)[0], shell);
});

test("a dock lies on its cable, turns with what it is on, and stands on the axis it is given", () => {
  const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [Vec3, Vec3, Vec3];
  const at = (way: Parameters<typeof dockPlace>[0]["way"], turn_s: number, t_s: number) => dockPlace({ at_m: 2, way, turn_s }, { axes, t_s, per_m: 10 });
  const near = (a: Vec3, b: Vec3) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]!) < 1e-9, `${a} is not ${b}`));
  near(at({ on: "ground", lon_deg: 90 }, 0, 7), [0, 20, 0]);
  near(at({ on: "round" }, 100, 25), [0, 20, 0]);
  near(at({ on: "axis", from_deg: 0, along: [0, 1, 0] }, 0, 0), [0, 20, 0]);
  // On a chart of logarithms a dock at the first moon's distance is drawn where that moon is.
  assert.ok(Math.abs(logHeight(1, { r_m: 60, drawn_m: 9 })(60) - 9) < 1e-9);
});
