// The folds (stirred-folds.ts, JB6) checked against the carrying they stand in for (stirred-carry.ts, itself held to
// the kernel's) and against the design's rules (handover/design/SSE4-jet-barriers-design.md 12.8).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Carrier, latLon, unit, type CarryTable } from "../src/stirred-carry.ts";
import { Folds, timeActed, type FoldTable } from "../src/stirred-folds.ts";

const fx = JSON.parse(readFileSync(new URL("../../../tests/fixtures/weather/carry.json", import.meta.url), "utf8")) as { saturn: { table: CarryTable } };
const base = fx.saturn.table;

/** Saturn's table with no bands, poles or storms: only the eddies given, over [day − span, day]. */
function quiet(eddies: CarryTable["eddies"], span = 20, extra: Partial<FoldTable> = {}): FoldTable {
  return {
    ...base,
    day0: base.day - span - 1,
    day1: base.day + 1,
    u_m_s: base.u_m_s.map(() => 0),
    psi_north: base.psi_north.map(() => 0),
    psi_south_table: base.psi_south_table.map(() => 0),
    psi_south: 0,
    poles: base.poles.map((p) => ({ ...p, polygon_sides: 0 })),
    storms: [],
    eddies,
    eddy_holds: eddies.map(() => []),
    cores: [],
    ...extra,
  };
}

const km = (a: number, p: [number, number], q: [number, number]) => {
  const u = unit(p[0], p[1]);
  const v = unit(q[0], q[1]);
  return (Math.acos(Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])) * a) / 1000;
};

const e0 = base.eddies[0]!;
const one = (over: Partial<CarryTable["eddies"][number]> = {}) => ({ ...e0, lat_deg: -30, lon_deg: 10, drift_m_s: 0, born: base.day - 12, ends: base.day + 8, ...over });

test("sin² strength's time acted has its closed form", () => {
  // A whole life acts for half its length at full strength.
  assert.ok(Math.abs(timeActed(0, 10, -5, 20) - 5 * 86400) < 1e-6);
  assert.equal(timeActed(0, 10, 11, 20), 0);
  assert.ok(Math.abs(timeActed(0, 10, 0, 5) - 2.5 * 86400) < 1e-6);
});

test("one eddy with no shear turns cloud where the kernel's carrying does, within a pixel (12.8 check 2)", () => {
  const t = quiet([one()]);
  const c = new Carrier(t);
  const f = new Folds(t);
  const a = t.radius_m;
  const pixelKm = (2 * Math.PI * a) / 1024 / 1000;
  const r = 0.5 * e0.size_km;
  let worst = 0;
  let moved = 0;
  for (const x of [0.2, 0.5, 0.8, 1.2, 1.7, 2.3]) {
    for (const bearing of [0, 1.3, 2.9, 4.4]) {
      const dla = ((x * r * Math.cos(bearing)) / (a / 1000)) * (180 / Math.PI);
      const dlo = ((x * r * Math.sin(bearing)) / (a / 1000)) * (180 / Math.PI) / Math.cos((-30 * Math.PI) / 180);
      const p: [number, number] = [-30 + dla, 10 + dlo];
      const want = latLon(c.back(unit(p[0], p[1]), t.day, 10, 600));
      const got = f.place(p[0], p[1], 10);
      worst = Math.max(worst, km(a, want, got));
      moved = Math.max(moved, km(a, p, want));
    }
  }
  assert.ok(moved > 5 * pixelKm, `the eddy moves cloud (${moved.toFixed(0)} km)`);
  // A tenth of a pixel of a 1024-wide face (absolute): a turn rate off by a tenth misses it by several pixels.
  assert.ok(worst < 0.1 * pixelKm, `worst ${worst.toFixed(1)} km against a pixel of ${pixelKm.toFixed(0)} km`);
});

test("with no eddies a pixel reads its own row's drift only (12.8 check 1)", () => {
  const t = { ...quiet([]), u_m_s: base.u_m_s } as FoldTable;
  const f = new Folds(t);
  const got = f.place(-30, 10, 5);
  assert.equal(got[0], -30);
  const c = new Carrier({ ...t, poles: t.poles });
  const want = latLon(c.back(unit(-30, 10), t.day, 5, 600));
  assert.ok(km(t.radius_m, want, got) < 1, `${got} against ${want}`);
});

test("no cloud crosses a fully held core (12.8 check 3)", () => {
  const ed = one({ lat_deg: -30 });
  const core = { lat_deg: -30 + (0.6 * 0.5 * e0.size_km) / (base.radius_m / 1000) * (180 / Math.PI), step_s: 1, width_deg: 0.3, u_m_s: 50 };
  const t = quiet([ed], 20, { cores: [core], eddy_holds: [[{ core: 0, hold: 1 }]] });
  const free = new Folds({ ...t, eddy_holds: [[]] });
  const f = new Folds(t);
  let crossedFree = 0;
  for (let i = 0; i < 400; i++) {
    const lat = -30 - 2 + (4 * (i % 20)) / 20;
    const lon = 10 - 3 + (6 * Math.floor(i / 20)) / 20;
    const side = Math.sign(lat - core.lat_deg);
    const back = f.place(lat, lon, 10);
    assert.ok(Math.sign(back[0] - core.lat_deg) === side || side === 0, `crossed from ${lat}, ${lon} to ${back}`);
    if (Math.sign(free.place(lat, lon, 10)[0] - core.lat_deg) !== side) crossedFree++;
  }
  assert.ok(crossedFree > 0, "with no hold some cloud crosses the core's line");
});

test("the map keeps area within one per cent at a thousand places (12.8 check 4)", () => {
  const eds = base.eddies.slice(0, 40).map((e, i) => ({ ...e, born: base.day - 15 + (i % 10), ends: base.day + 5 + (i % 7) }));
  const t = { ...quiet(eds), u_m_s: base.u_m_s } as FoldTable;
  const f = new Folds(t);
  // Central differences, fine enough for the equator's rows, whose shear stretches a place a thousandfold in 8 days.
  const h = 1e-7;
  let worst = 0;
  for (let i = 0; i < 1000; i++) {
    const lat = -60 + 120 * ((i * 0.618034) % 1);
    const lon = -180 + 360 * ((i * 0.414214) % 1);
    const d = (q: [number, number], r: [number, number]) => {
      let dl = q[1] - r[1];
      dl -= 360 * Math.round(dl / 360);
      const mid = (0.5 * (q[0] + r[0]) * Math.PI) / 180;
      return [dl * Math.cos(mid), q[0] - r[0]];
    };
    const [ex, ey] = d(f.place(lat, lon + h, 8), f.place(lat, lon - h, 8));
    const [nx, ny] = d(f.place(lat + h, lon, 8), f.place(lat - h, lon, 8));
    const det = (ex! * ny! - ey! * nx!) / (4 * h * h * Math.cos((lat * Math.PI) / 180));
    worst = Math.max(worst, Math.abs(det - 1));
  }
  assert.ok(worst < 0.01, `area off by ${worst}`);
});

test("the same date gives the same place, and a curl turns the way its eddy's sense says (12.8 check 6)", () => {
  const t = quiet([one()]);
  const f = new Folds(t);
  assert.deepEqual(f.place(-29.5, 10.3, 7), new Folds(t).place(-29.5, 10.3, 7));
  const g = new Folds(quiet([one({ sense: -e0.sense })]));
  const p = f.place(-29.5, 10, 7);
  const q = g.place(-29.5, 10, 7);
  assert.ok(Math.sign(p[1] - 10) === -Math.sign(q[1] - 10), `opposite senses turn opposite ways: ${p} and ${q}`);
});

test("two frames apart at the rolling rate, fewer pixels change than when the picture slides one pixel (12.8 check 7)", () => {
  const eds = base.eddies.slice(0, 60).map((e, i) => ({ ...e, born: base.day - 18 + (i % 13), ends: base.day + 2 + (i % 9) }));
  const t = { ...quiet(eds, 30), u_m_s: base.u_m_s, roll_days_per_second: 2 } as FoldTable;
  const dt = t.roll_days_per_second! / 60;
  // A face with structure every way: bands, and spots along them.
  const W = 256;
  const H = 128;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = 60 + 70 * (Math.floor(y / 6) % 2) + 60 * (Math.floor(x / 5) % 2 && Math.floor(y / 3) % 2 ? 1 : 0);
      data.set([v, v, v, 255], (y * W + x) * 4);
    }
  const face = { width: W, height: H, data, mean: [128, 128, 128] as [number, number, number] };
  const a0 = new Folds(t).draw(face, null, W, H).data;
  const a1 = new Folds({ ...t, day: t.day + dt }).draw(face, null, W, H).data;
  // A pixel changes visibly when it moves by more than 40 of 255 (a sixth of the face's contrast).
  let frame = 0;
  let slide = 0;
  for (let o = 0; o < a0.length; o += 4) {
    const x = (o / 4) % W;
    const o2 = o + 4 * (((x + 1) % W) - x);
    if (Math.abs(a1[o]! - a0[o]!) > 40) frame++;
    if (Math.abs(a0[o2]! - a0[o]!) > 40) slide++;
  }
  assert.ok(slide > 100, "the picture has detail to lose");
  assert.ok(frame < slide, `${frame} pixels changed in a frame, ${slide} when it slides one pixel`);
});

test("a storm is carried whole: cloud inside it is read inside it on the table's date, whatever its row's wind", () => {
  // One storm drifting slower than the jets around it: inside, each place reads from within the storm where the face
  // draws it today; with its row's wind it would read band cloud many storm widths away (Jupiter's oval lost, 4 Dec).
  const st = { lat_deg: -20, lon_deg: 40, size_km: 10000, aspect: 1.5, strength: 1, sense: 1, born: base.day - 400, ends: base.day + 400, day_ref: base.day, drift_deg_d: -2 };
  const t = { ...quiet([], 12, { storms: [st] }), u_m_s: base.u_m_s } as FoldTable;
  const f = new Folds(t);
  const r = 0.5 * st.size_km;
  let worst = 0;
  for (const [dx, dy] of [[0, 0], [0.3, 0], [-0.4, 0.2], [0.1, -0.5], [0.5, 0.3]] as const) {
    const lat = st.lat_deg + ((dy * r) / (t.radius_m / 1000)) * (180 / Math.PI);
    const lon = st.lon_deg + ((dx * r * 1.2) / (t.radius_m / 1000)) * (180 / Math.PI) / Math.cos((lat * Math.PI) / 180);
    for (const age of [2, 6, 10]) worst = Math.max(worst, km(t.radius_m, [st.lat_deg, st.lon_deg], f.place(lat, lon, age)));
  }
  // Absolute: inside its outline (5,000 km by 7,500 km here).
  assert.ok(worst < 1.2 * r * 1.5, `read ${worst.toFixed(0)} km from the storm's centre`);
});
