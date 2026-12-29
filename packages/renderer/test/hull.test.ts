import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkDress, farLook, readHullTables, sharesOf, wear } from "../src/hull-dress.ts";
import { ballPlace, dockPlace } from "../src/forms.ts";
import { hullPoint, PORT, ROOF, STREET } from "../src/hull-rule.ts";
import { NUM_H } from "../src/hull-ops.ts";
import { along, dot, hullOf, meets, plus, standAt, usualFeatures, type HullShape, type V3 } from "../src/hull-sheets.ts";
import { hullsOf, nextPort, type FormDress, type OpenPort } from "../src/form-hull.ts";
import { HULL_LIMITS, HullTiles, onPlot, type HullEye } from "../src/hull-tiles.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-ships/pack.json", import.meta.url), "utf8"));
const { tables, why } = readHullTables(pack.provides.other);
const worn = wear({ seed: 4417 }, tables!);
const BALL: HullShape = { type: "ball", radius_m: 60e3 };
const SHAPES: HullShape[] = [BALL, { type: "cylinder", radius_m: 16e3, length_m: 140e3 }, { type: "torus", ring_m: 200e3, tube_m: 15e3 }, { type: "disc", radius_m: 50e3, hole_m: 5e3, thick_m: 4e3 }, { type: "band", radius_m: 1.5e11, width_m: 1.6e9, wall_m: 1.6e6, thick_m: 1e6 }, { type: "shell", radius_m: 1.5e11, thick_m: 1e6, round_deg: 200 }, { type: "shell", radius_m: 1e11, thick_m: 1e4, from_deg: 60, bare: true }, { type: "disc", radius_m: 5e6, thick_m: 20, bare: true }];
const made = (shape: HullShape) => {
  const hull = hullOf(shape, worn, usualFeatures(shape, worn));
  return { hull, tiles: new HullTiles(hull, worn.seed, worn.districts) };
};
const eyeAt = (at: V3): HullEye => ({ at, forward: plus([0, 0, 0], at, -1 / Math.hypot(...at)), half: 0.5, px_per_rad: 1500 });
const free = { ...HULL_LIMITS.webgpu, budget_ms: 1e9 };

test("the pack's tables read, and a style is one colour with no hue in its districts", () => {
  assert.deepEqual(why, []);
  for (const s of tables!.styles) assert.ok(Math.max(...s.colour) - Math.min(...s.colour) < 0.06, s.id);
  for (const d of tables!.districts) assert.ok(d.tone > 0.6 && d.tone < 1.1, `${d.id} is a shift of tone, not a patch`);
  const up = sharesOf(worn, 0, false);
  assert.ok(Math.abs(up.at(-1)! - 1) < 1e-9 && up.every((x, i) => !i || x >= up[i - 1]!));
});

test("as a speck a hull keeps its colour, and glows by its sliders", () => {
  const [plain, dark, bright] = [farLook(worn), farLook(wear({ lit: 0 }, tables!)), farLook(wear({ lit: 1 }, tables!))];
  assert.ok(plain.colour.every((c, i) => c > 0.8 * worn.style.colour[i]! && c <= 1.1 * worn.style.colour[i]!));
  assert.equal(Math.max(...dark.glow), 0);
  assert.ok(Math.abs(bright.glow[0] / plain.glow[0] - 2) < 1e-9 && plain.glow[0] < 0.05);
});

test("a dress is read strictly", () => {
  assert.deepEqual(checkDress({}), []);
  assert.deepEqual(checkDress({ format: "sse.dress/1", seed: 3, busy: 1, features: usualFeatures(BALL, worn) }), []);
  assert.equal(checkDress({ colour: "red", seed: 1.5, worn: 2 }).length, 3);
  assert.equal(checkDress({ features: [{ id: "a", kind: "mast", sheet: "hull", at: [0, 2], size_m: -1 }] }).length, 3);
});

test("every shape's sheets face out and meet edge to edge", () => {
  for (const shape of SHAPES) {
    const { hull } = made(shape);
    for (const s of hull.sheets) {
      assert.ok(Number.isFinite(s.root_m) && s.root_m > 0 && s.round >= 1, `${shape.type} ${s.face}`);
      const m = standAt(s, 0.31, 0.5);
      assert.ok(Math.abs(Math.hypot(...m.n) - 1) < 1e-9 && Math.abs(dot(m.n, m.t)) < 1e-6 * Math.hypot(...m.t) && Math.abs(dot(m.n, m.b)) < 1e-6 * Math.hypot(...m.b));
    }
  }
  const { hull } = made(BALL);
  const own = hull.sheets.filter((s) => s.part < 0);
  for (const s of own) assert.ok(dot(standAt(s, 0.4, 0.3).n, standAt(s, 0.4, 0.3).p) > 59e3);
  own.slice(1).forEach((s, i) => assert.ok(Math.abs(along(s.profile, 0).z - along(own[i]!.profile, 1).z) < 1e-3));
  const area = own.reduce((a, s) => a + Array.from({ length: 64 }, (_, i) => along(s.profile, (i + 0.5) / 64).r).reduce((x, r) => x + (2 * Math.PI * r * s.root_m) / 64, 0), 0);
  assert.ok(Math.abs(area / (4 * Math.PI * 60e3 ** 2) - 1) < 1e-3, "they cover the ball once");
});

test("a trench's walls look into it, a mouth's into the mouth, and a ringworld's walls over its floor", () => {
  for (const shape of SHAPES) {
    const { hull } = made(shape);
    for (const s of hull.sheets.filter((s) => s.face === "trench" || s.face === "mouth" || (s.face === "inside" && shape.type === "band"))) {
      const m = standAt(s, 0.5, 0.5);
      const h = hull.carved[s.part];
      // A step out from it must bring the middle of the open space nearer.
      let to: V3;
      if (!h) {
        const r = Math.hypot(m.p[0], m.p[1]);
        to = [(m.p[0] / r) * (shape as { radius_m: number }).radius_m * 0.5, (m.p[1] / r) * (shape as { radius_m: number }).radius_m * 0.5, 0];
      } else if (h.kind === "round") to = h.c;
      else {
        const d = plus(m.p, h.c, -1);
        const flat = plus(d, h.n, -dot(d, h.n));
        to = plus(h.c, flat, h.lip / Math.hypot(...flat));
        if (Math.abs(dot(m.n, h.n)) < 0.1 && dot(m.n, flat) < 0.1 * Math.hypot(...flat)) to = plus(h.c, h.mid, h.lip);
      }
      assert.ok(dot(m.n, plus(to, m.p, -1)) > 0, `${shape.type} ${s.face} ${s.id}`);
    }
  }
});

test("a part of a shell has two faces and an edge all round, each looking out of the plate", () => {
  const { hull } = made({ type: "shell", radius_m: 1e9, thick_m: 1e6, from_deg: -20, to_deg: 50, round_deg: 200 });
  const within = (p: V3) => {
    const [r, up] = [Math.hypot(...p), (Math.asin(p[2] / Math.hypot(...p)) * 180) / Math.PI];
    const round = ((Math.atan2(p[1], p[0]) * 180) / Math.PI + 360) % 360;
    return r < 1e9 && r > 1e9 - 1e6 && up > -20 && up < 50 && round < 200;
  };
  assert.deepEqual(new Set(hull.sheets.map((s) => s.face)), new Set(["hull", "inside", "rim"]));
  assert.equal(hull.sheets.filter((s) => s.face === "rim").length >= 4, true);
  for (const s of hull.sheets) {
    const m = standAt(s, 0.4, 0.5);
    assert.ok(within(plus(m.p, m.n, -1e3)) && !within(plus(m.p, m.n, 1e3)), `${s.face} ${s.id}`);
  }
});

test("the dish is sunk: its bowl lies under the hull's own curve and looks out", () => {
  const { hull } = made(BALL);
  const dish = hull.carved.find((h) => h.kind === "round" && Math.abs(h.n[2]) < 0.9)!;
  assert.ok(dish && dish.n[2] < 0, "below the middle");
  for (const s of hull.sheets.filter((s) => s.face === "dish"))
    for (const v of [0, 0.5, 1]) {
      const m = standAt(s, 0.2, v);
      assert.ok(Math.hypot(...m.p) < 60e3 + 1 && dot(m.n, dish.n) > 0.5);
    }
  assert.ok(!hull.refused.length, hull.refused.join());
});

test("no two of the usual carved things meet, whatever the seed", () => {
  for (let seed = 0; seed < 60; seed++) {
    const w = wear({ seed }, tables!);
    const features = usualFeatures(BALL, w);
    assert.ok(features.some((f) => f.kind === "dish") && features.some((f) => f.kind === "trench"), `seed ${seed}`);
    const { carved } = hullOf(BALL, w, features);
    for (const [i, h] of carved.entries()) {
      if (h.kind !== "slot") continue;
      const y: V3 = [h.n[1] * h.mid[2] - h.n[2] * h.mid[1], h.n[2] * h.mid[0] - h.n[0] * h.mid[2], h.n[0] * h.mid[1] - h.n[1] * h.mid[0]];
      for (let t = -1; t <= 1; t += 0.05) {
        const a = Math.acos(h.cos) * t;
        assert.ok(!meets(carved.slice(0, i), plus([h.mid[0] * Math.cos(a) * 60e3, h.mid[1] * Math.cos(a) * 60e3, h.mid[2] * Math.cos(a) * 60e3], y, Math.sin(a) * 60e3), h.half), `seed ${seed}`);
      }
    }
  }
});

test("the blocks placed as shapes are the ones the skin works out at a point", () => {
  const { hull, tiles } = made(BALL);
  const s = hull.sheets.find((s) => s.part < 0 && !s.smooth && s.profile.arc && s.profile.f0 > 0.2)!;
  let [plots, stood, streets, ports] = [0, 0, 0, 0];
  for (let i = 0; i < 12; i++) {
    const plot = tiles.plot(s, i * 3, i % 2 ** s.plot_level);
    const mid = onPlot(plot, s.plot_m / 2, s.plot_m / 2);
    if (meets(hull.carved, mid.p, s.plot_m)) continue;
    plots++;
    const eye = plus(mid.p, mid.n, 4000);
    const drawn = tiles.draw({ at: eye, forward: [-mid.n[0], -mid.n[1], -mid.n[2]], half: 1.4, px_per_rad: 9e3 }, { ...free, blocks: 1e6 });
    const mine: number[][] = [];
    for (let k = 0; k < drawn.block_count; k++) {
      const r = [...drawn.blocks.subarray(k * 28, k * 28 + 28)];
      if (r[16]! * 65536 + r[17]! === plot.key) mine.push(r);
    }
    const rule = tiles.districts[plot.district]!;
    for (let n = 0; n < 250; n++) {
      const [x, y] = [((n * 0.754877) % 1) * s.plot_m, ((n * 0.569840) % 1) * s.plot_m];
      // Only as fine as the shapes go from up there.
      const q = hullPoint(NUM_H, plot.key, x, y, s.plot_m, plot.ranks, rule, 12);
      const roofs = mine.filter((r) => Math.abs(x - r[12]!) < r[7]! && Math.abs(y - r[13]!) < r[11]! && 2 * Math.max(r[7]!, r[11]!) >= 12).map((r) => r[15]!);
      const top = Math.max(0, ...roofs);
      if (Math.abs(top - q.z.get()) < 0.02) stood++;
      streets += +(q.kind.get() === STREET);
      ports += +(q.kind.get() === PORT);
      assert.ok([ROOF, STREET, PORT].includes(q.kind.get()));
    }
  }
  assert.ok(plots > 6 && stood > 0.97 * 250 * plots, `${stood} of ${250 * plots} agree`);
  assert.ok(streets > 100 && ports > 5, `${streets} ${ports}`);
});

test("ports are keyed: the same from any walk, big enough for a ship, facing out", () => {
  const { hull, tiles } = made(BALL);
  const again = made(BALL).tiles;
  let n = 0;
  for (const s of hull.sheets.filter((s) => !s.smooth).slice(0, 12)) {
    const plot = tiles.plot(s, 1, 0);
    const ports = tiles.ports(plot);
    assert.deepEqual(ports, again.ports(again.plot(again.hull.sheets[s.id]!, 1, 0)));
    assert.equal(new Set(ports.map((p) => p.id)).size, ports.length);
    for (const p of ports) assert.ok(p.high_m > 15 && p.wide_m < 700 && Math.abs(Math.hypot(...p.out) - 1) < 1e-9 && Math.abs(dot(p.out, p.along)) < 1e-6), n++;
  }
  assert.ok(n > 20, `${n} ports`);
});

test("a hull of any size is a few hundred tiles, whole or near", () => {
  for (const shape of SHAPES) {
    const { hull, tiles } = made(shape);
    const R = hull.radius_m;
    for (const k of [40, 3, 1.2]) {
      const d = tiles.draw(eyeAt([R * k, 0, R * k * 0.3]), free);
      assert.ok(d.tile_count > 0 && d.tile_count < 2500, `${shape.type} from ${k} radii: ${d.tile_count}`);
    }
  }
  const { tiles } = made(BALL);
  const near = tiles.draw({ ...eyeAt([60.22e3 * Math.cos(0.3), 0, 60.22e3 * Math.sin(0.3)]), forward: [-0.6, 0.8, 0] }, free);
  assert.ok(near.tile_count < 1500 && near.block_count > 500 && near.block_count <= free.blocks, `${near.tile_count} tiles, ${near.block_count} blocks`);
  const all = near.block_count;
  const eye = { ...eyeAt([60.22e3 * Math.cos(0.3), 0, 60.22e3 * Math.sin(0.3)]), forward: [-0.6, 0.8, 0] as [number, number, number] };
  const wide = (d: { blocks: Float32Array; block_count: number }) => {
    let least = Infinity;
    for (let k = 0; k < d.block_count; k++) {
      const [x, y, z] = d.blocks.subarray(k * 28, k * 28 + 3);
      least = Math.min(least, (2 * Math.max(d.blocks[k * 28 + 7]!, d.blocks[k * 28 + 11]!) * eye.px_per_rad) / Math.hypot(x!, y!, z!));
    }
    return least;
  };
  const few = tiles.draw(eye, { ...free, blocks: 200 });
  assert.ok(few.block_count < 200 && few.block_count > 60 && !few.short && wide(few) > free.block_px * 1.5, `with room for 200 the smallest are left out: ${few.block_count}, the least ${wide(few)} px`);
  let again = tiles.draw(eye, free);
  for (let n = 0; again.short && n < 40; n++) again = tiles.draw(eye, free);
  assert.ok(!again.short && again.block_count === all, `and come back when there is room: ${again.block_count} of ${all}`);
  assert.ok(again.tiles.subarray(0, again.tile_count * 40).every(Number.isFinite) && again.blocks.subarray(0, again.block_count * 28).every(Number.isFinite));
});

test("a dress's docks are ports of its hull, each once, near its skin, and the dress they are kept in reads", () => {
  const d: FormDress = { tables: tables!, dress: { seed: 5 } };
  const open: OpenPort[] = [];
  for (let i = 0; i < 12; i++) open.push(nextPort(80_000, d, open)!);
  assert.equal(new Set(open.map((o) => o.id)).size, 12);
  assert.equal(new Set(open.map((o) => o.name)).size, 12);
  for (const o of open) {
    const r = Math.hypot(...o.off_m);
    assert.ok(r > 75_000 && r < 83_000, `${o.id} stands at ${r} m`);
    assert.ok(o.door_m[0] > 5 && o.door_m[1] > 5, `${o.door_m}`);
  }
  assert.deepEqual(checkDress({ ...d.dress, docks: open }), []);
  assert.ok(checkDress({ docks: [{ id: "a" }] }).length);
});

test("a form's ball, band and lived-on shell are hulls when near, dots when far, and plain in other bands", () => {
  const at = (rel: V3, parts: unknown[], more = {}) =>
    hullsOf({ id: "s", parts, rel, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], per_m: 1e-6, t_s: 0, pixel: 1e-3, colour: [1, 1, 1], star: [0, 1, 0], star_at: [0, 1, 0], nights: 0, glow: [0, 0, 0], at_star: false, host_radius_m: 6.4e6, hull: { tables, dress: {} }, ...more } as unknown as Parameters<typeof hullsOf>[0]);
  const ball = { id: "b", shape: "ball", radius_m: 8e4, orbit_m: 4e8, turn_s: 0 };
  const near = at([-400.5, 0, 0], [ball]);
  assert.deepEqual(near.instead, ["b"]);
  const h = near.hulls[0]!;
  // Its x is away from the world it goes round, and its three ways are square and right-handed.
  const [x, y, z] = h.axes;
  assert.ok(Math.hypot(x[0] - 1, x[1], x[2]) < 1e-9);
  assert.ok(Math.abs(x[1] * y[2] - x[2] * y[1] - z[0]) < 1e-9 && Math.abs(x[0] * y[1] - x[1] * y[0] - z[2]) < 1e-9);
  assert.equal(at([-4000, 0, 0], [ball]).hulls.length, 0);
  assert.equal(at([-400.5, 0, 0], [ball], { emit: 0.02 }).hulls.length, 0);
  assert.equal(at([-400.5, 0, 0], [{ id: "c", shape: "cable", radius_m: 1 }]).hulls.length, 0);
});

test("a port's dock is drawn where the hull has it", () => {
  const axes: [V3, V3, V3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const f = { id: "s", axes, t_s: 5e4, per_m: 1e-6, rel: [0, 0, 0] as V3 };
  const ball = { id: "b", shape: "ball" as const, radius_m: 8e4, orbit_m: 4e8, turn_s: 2.4e6 };
  const at = (off_m: V3) => dockPlace({ at_m: 4e8, way: { on: "round" }, turn_s: 2.4e6, off_m }, f);
  const mid = ballPlace(ball, f).map((x) => x * 1e-6) as V3;
  const out = mid.map((x) => x / Math.hypot(...mid)) as V3;
  const p = at([8e4, 0, 3e4]);
  assert.ok(Math.hypot(...p.map((x, i) => x - (mid[i]! + out[i]! * 0.08 + (i === 2 ? 0.03 : 0)))) < 1e-9);
});
