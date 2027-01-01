// The renderer's mixed face (mixed-face.ts) held to the kernel's (crates/sse-weather/src/mixing.rs) on the kernel's
// own profiles (tests/fixtures/weather/mixing.json, JB3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mixedFace, mixedRows, type MixingProfile } from "../src/mixed-face.ts";

interface Fixture {
  source_rows: number[];
  worlds: Record<string, { radius_m: number; mixing: MixingProfile; rows: number[] }>;
}
const fx = JSON.parse(readFileSync(new URL("../../../tests/fixtures/weather/mixing.json", import.meta.url), "utf8")) as Fixture;

test("old cloud's rows are the kernel's on Jupiter, Saturn and Neptune", () => {
  for (const [name, w] of Object.entries(fx.worlds)) {
    const got = mixedRows(w.mixing, w.radius_m, fx.source_rows);
    let worst = 0;
    got.forEach((v, i) => (worst = Math.max(worst, Math.abs(v - w.rows[i]!))));
    assert.ok(worst < 1e-9, `${name}: off by ${worst}`);
    // And the spreading did something somewhere: the profile is not idle.
    assert.ok(got.some((v, i) => Math.abs(v - fx.source_rows[i]!) > 1e-3), `${name}: no spreading`);
  }
});

/** A face whose rows are striped every `band` rows. */
function striped(w: number, h: number, band: number): Uint8Array {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = Math.floor(y / band) % 2 ? 200 : 60;
      d.set([v, v, v, 255], o);
    }
  return d;
}

test("each row of the mixed face is one colour, and a storm keeps its own face", () => {
  const j = fx.worlds["jupiter"]!;
  const w = 128;
  const h = 64;
  const data = striped(w, h, 4);
  // A storm at 20°S, 0°: paint it red so it can be found.
  const sx = Math.floor(w / 2);
  const sy = Math.floor(((-20 + 90) / 180) * h);
  data.set([255, 0, 0, 255], (sy * w + sx) * 4);
  const face = { width: w, height: h, data, mean: [128, 128, 128] as [number, number, number] };
  const plain = mixedFace(face, j.mixing, j.radius_m);
  for (let y = 0; y < h; y++) {
    const row = plain.data.slice(y * w * 4, (y + 1) * w * 4);
    if (y === sy) continue; // the red pixel tints its own row's mean
    for (let x = 1; x < w; x++) assert.equal(row[x * 4], row[0], `row ${y} is one colour`);
  }
  const kept = mixedFace(face, j.mixing, j.radius_m, [{ lat_deg: -20, lon_deg: 0, size_km: 20000, aspect: 1.5 }]);
  const o = (sy * w + sx) * 4;
  assert.deepEqual([...kept.data.slice(o, o + 3)], [255, 0, 0], "inside the storm the face is its own");
});

test("what the eddies lift or clear stays on the mixed face while its rows spread", () => {
  const j = fx.worlds["jupiter"]!;
  const [w, h] = [128, 64];
  const data = striped(w, h, 4);
  // One bright place in a dark row: a cloud an eddy holds up.
  const y = 18;
  const at = (y * w + 40) * 4;
  const was = data[at]!;
  for (let c = 0; c < 3; c++) data[at + c] = was + 60;
  const got = mixedFace({ width: w, height: h, data, mean: [128, 128, 128] }, j.mixing, j.radius_m).data;
  const rest = got[(y * w + 90) * 4]!;
  assert.ok(got[at]! > rest + 30, `the lifted cloud still shows: ${got[at]} over ${rest}`);
});

// PRESS1b (7 Dec 2026): the mixed face is made in the giant-detail worker, from a structured copy of what the page
// sends. The copy must make the very same face.
test("the worker's copy of the face and the profile makes the same mixed face", () => {
  const j = fx.worlds["jupiter"]!;
  const face = { width: 64, height: 32, data: striped(64, 32, 3), mean: [128, 128, 128] as [number, number, number] };
  const storms = [{ lat_deg: -20, lon_deg: 0, size_km: 20000, aspect: 1.5 }];
  const page = mixedFace(face, j.mixing, j.radius_m, storms);
  const sent = structuredClone({ face, p: j.mixing, storms });
  const worker = mixedFace(sent.face, sent.p, j.radius_m, sent.storms);
  assert.deepEqual([...worker.data], [...page.data]);
  assert.deepEqual(worker.mean, page.mean);
});
