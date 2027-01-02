// The strands' light the sky's picture adds up on the GPU (DL4, strand-light.ts) matches the same sum in float64, on
// WebGL2 always and on WebGPU where the browser has it. The strands are made here: 40 boxes of beads strewn round the
// observer, thin and thick, some boxes part filled, one round the observer itself. That the sum is the kernel's own is
// held in Rust (crates/sse-kernel/src/glow.rs `the_strands_taken_apart_add_back_up`).
// Usage: node tests/ui/strand-light.e2e.mjs
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { chromium, serve } from "./harness.mjs";

let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const ball = () => {
  const z = 2 * rnd() - 1;
  const a = 2 * Math.PI * rnd();
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), s * Math.sin(a), z];
};
const STEPS = 96;
const steps = Array.from({ length: STEPS }, (_, k) => 0.001 * 30000 ** ((k + 0.5) / STEPS));
const boxes = [];
const beads = [];
for (let b = 0; b < 40; b++) {
  const far = b ? 0.3 * 80 ** rnd() : 0;
  const mid = ball().map((x) => x * far);
  const wide = Math.max(0.05, far * (0.02 + 0.1 * rnd()));
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  const held = b % 5 === 4 ? 3 : 8;
  for (let i = 0; i < 8; i++) {
    if (i >= held) {
      beads.push(...new Array(12).fill(0));
      continue;
    }
    // A round bead drawn out along one direction, as the kernel's are: C = w² I + g g', its inverse by one line.
    const at = mid.map((x) => x + wide * (rnd() - 0.5));
    const g = ball().map((x) => x * wide * 3 * rnd());
    const w2 = wide * wide;
    const k = 1 / (w2 * (w2 + g[0] * g[0] + g[1] * g[1] + g[2] * g[2]));
    const inv = (i, j) => (i === j ? 1 / w2 : 0) - k * g[i] * g[j];
    beads.push(...at, 10 ** (3 + 3 * rnd()), inv(0, 0), inv(1, 1), inv(2, 2), 0, inv(0, 1), inv(0, 2), inv(1, 2), 0);
    for (let j = 0; j < 3; j++) {
      const e = 4 * Math.sqrt(w2 + g[j] * g[j]);
      lo[j] = Math.min(lo[j], at[j] - e);
      hi[j] = Math.max(hi[j], at[j] + e);
    }
  }
  boxes.push(...lo, 0, ...hi, 0);
}
// A part that does not fill its picture's last row, along the axes and every way between.
const dirs = [[1, 0, 0], [0, -1, 0], [0, 0, 1], ...Array.from({ length: 90 }, ball)];
const BANDS = 2;
const light = Array.from({ length: dirs.length * STEPS * BANDS }, () => 1e-8 * rnd());
const part = { steps_kpc: steps, dirs: dirs.flat(), light, boxes, beads };

const f = Math.fround;
const want = [];
dirs.forEach((d, p) => {
  const sum = [0, 0];
  for (let o = 0; o < beads.length; o += 12) {
    const b = beads.slice(o, o + 12);
    for (let k = 0; b[3] > 0 && k < STEPS; k++) {
      const [x, y, z] = d.map((c, j) => c * steps[k] - b[j]);
      const q = b[4] * x * x + b[5] * y * y + b[6] * z * z + 2 * (b[8] * x * y + b[9] * x * z + b[10] * y * z);
      if (q <= 16) for (let c = 0; c < BANDS; c++) sum[c] += b[3] * Math.exp(-q / 2) * f(light[(p * STEPS + k) * BANDS + c]);
    }
  }
  want.push(...sum);
});
const most = Math.max(...want);

const dir = mkdtempSync(join(tmpdir(), "strand-light-"));
await build({ root: "tests/ui/strand-light", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 8000 } });
const server = await serve(dir);
let failed = false;
try {
  for (const [label, webgl, args] of [["WebGL2", true, []], ["WebGPU", false, ["--enable-unsafe-webgpu"]]]) {
    const browser = await chromium.launch({ args });
    try {
      const page = await browser.newPage();
      await page.goto(server.base);
      await page.waitForFunction(() => window.__sum);
      const sum = (most) => page.evaluate(([gl, p, most]) => window.__sum(gl, [Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Float32Array.from(v)]))], most), [webgl, part, most]);
      const got = await sum();
      if (!webgl && got.backend !== "webgpu") {
        console.log(`${label}: not available here, skipped`);
        continue;
      }
      // Against each sum itself, and the brightest for those near nothing: a bead at the very edge of its reach.
      const off = Math.max(...want.map((w, i) => Math.abs(got.out[0][i] - w) / Math.max(w, 1e-3 * most)));
      // A small card is given fewer rows a draw (at-once.ts): the same numbers, to the last digit.
      const parted = (await sum(1)).out[0].every((x, i) => x === got.out[0][i]);
      const ok = got.out[0].length === want.length && off < 2e-3 && parted;
      console.log(`${ok ? "ok" : "FAIL"} ${label}: ${dirs.length} sight lines, worst ${off.toExponential(1)} off the float64 sum; a row a draw ${parted ? "the same" : "DIFFERS"}`);
      if (!ok) failed = true;
    } finally {
      await browser.close();
    }
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
