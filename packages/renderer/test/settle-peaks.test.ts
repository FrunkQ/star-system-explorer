// Crags raised round a thing to hide it: tops all round but the way in, and the ground it stands on left as it was.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GroundWorks } from "../src/ground-works.ts";
import { PEAKS_REACH, peaksRound } from "../src/settle-peaks.ts";
import { localToDir, siteFrame, type Patch } from "../src/surface-patch.ts";

const R = 6.2e6;
const at = { lat_deg: 10.8, lon_deg: -122.3 };
const want = { high_m: 300, off_m: 400 };

test("crags stand round the thing on every side but the front, and none of it lies under them", () => {
  const n = 91;
  const half_m = PEAKS_REACH * want.off_m;
  const height_m = new Float32Array(n * n).fill(2000);
  const works = peaksRound({ n, half_m, step_m: (2 * half_m) / (n - 1), height_m, cover: new Uint8Array(n * n) } as unknown as Patch, at, 90, want, R);
  assert.ok(works.every((w) => w.natural === "" && w.shape.only === "fill"), "passed off as natural");
  const laid = new GroundWorks(works.map((w) => w.shape), R);
  const f = siteFrame(at.lat_deg, at.lon_deg);
  const up = (x: number, y: number) => laid.over(localToDir(f, x, y, R), 2000) - 2000;
  // It faces east: 520 m long, 120 m wide.
  for (let x = -260; x <= 260; x += 20) for (const y of [-60, 0, 60]) assert.ok(up(x, y) < 12, `${x} ${y} ${up(x, y)}`);
  const highest = (deg: number) => Math.max(...Array.from({ length: 60 }, (_, i) => up(20 * i * Math.sin((deg * Math.PI) / 180), 20 * i * Math.cos((deg * Math.PI) / 180))));
  for (let deg = 150; deg <= 390; deg += 15) assert.ok(highest(deg) > 0.35 * want.high_m, `${deg} ${highest(deg)}`);
  assert.ok(highest(90) < 0.2 * want.high_m, `the way in ${highest(90)}`);
  assert.deepEqual(works, peaksRound({ n, half_m, step_m: (2 * half_m) / (n - 1), height_m, cover: new Uint8Array(n * n) } as unknown as Patch, at, 90, want, R), "the same every time");
});
