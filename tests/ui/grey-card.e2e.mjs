// A grey card in daylight (PQ18): a surface of reflectance 0.18 face-on to the star reads 0.18 before the tone map
// (STAR_LIGHT / pi of it, three's Lambert: 0.173), plain and textured, and the finish shows it through PBR Neutral by
// default (PQ18 b, Alex 2 Dec 2026) and through AgX with ?tone=classic. Builds tests/ui/grey-card/ with Vite into a
// temporary folder and reads the ball's centre in headless Chromium (WebGL2). Usage: node tests/ui/grey-card.e2e.mjs
import "./chart-first.mjs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { build } from "vite";
import { chromium, serve } from "./harness.mjs";

const toLinear = (b) => {
  const c = b / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toByte = (l) => 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
// Khronos PBR Neutral (three's NeutralToneMapping) for a grey below its shoulder: only the toe's offset.
const neutral = (x) => x - (x < 0.08 ? x - 6.25 * x * x : 0.04);

const dir = mkdtempSync(join(tmpdir(), "grey-card-"));
await build({ root: "tests/ui/grey-card", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 9000 } });
const server = await serve(dir);
const port = server.port;
try {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
  const shoot = async (q) => {
    await page.goto(`http://localhost:${port}/index.html${q}`);
    await page.waitForFunction(() => window.__done, null, { timeout: 90000 });
    return page.evaluate(() => window.__done);
  };
  const out = await shoot("");
  const classicOut = await shoot("?tone=classic");
  const glare = await shoot("?glare");
  await browser.close();
  if (out.error) throw new Error(out.error);
  const card = 0.1812 * (3 / Math.PI);
  for (const k of ["plain", "textured"]) {
    const got = toLinear(out[k][1]);
    console.log(`${k}: centre reads ${got.toFixed(4)} before the tone map (expected ${card.toFixed(4)})`);
    // An absolute bound: within 0.012 (one 8-bit step near 0.17 is about 0.004). Pi too bright would read 0.55.
    assert.ok(Math.abs(got - card) <= 0.012, `${k}: ${got} is not a grey card's ${card}`);
  }
  if (classicOut.error) throw new Error(classicOut.error);
  const want = toByte(neutral(card));
  console.log(`finished, default: centre shows ${out.finished[1]} (PBR Neutral gives ${want.toFixed(1)})`);
  assert.ok(Math.abs(out.finished[1] - want) <= 3, `default: ${out.finished[1]}, not PBR Neutral's ${want.toFixed(1)}`);
  // The old look on request: AgX lifts the card to about 127.
  console.log(`finished, ?tone=classic: centre shows ${classicOut.finished[1]} (AgX gives about 127)`);
  assert.ok(Math.abs(classicOut.finished[1] - 127) <= 4, `classic: ${classicOut.finished[1]}, not AgX's 127`);
  // A point's glare: the same wherever it falls between a blur's samples, and no more at the picture's edge than inside
  // it (before 26 Dec 2026 it was 163 to 301 inside, and 4,595 at the left edge: a flash one frame long).
  if (glare.error) throw new Error(glare.error);
  const say = (l) => l.map((v) => v.toFixed(0)).join(", ");
  console.log(`a point's light with its glare: inside ${say(glare.inside)}; at the edges ${say(glare.edge)}`);
  // The last is an empty picture drawn straight after a bright one, in the same page frame.
  const empty = glare.inside.pop();
  assert.ok(empty < 1, `an empty picture wears the glare of the one before: ${empty.toFixed(1)}`);
  assert.ok(Math.min(...glare.inside) > 100, "a point inside shows no glare");
  assert.ok(Math.max(...glare.inside) <= 1.2 * Math.min(...glare.inside), "a point's glare changes as it moves");
  assert.ok(Math.max(...glare.edge) <= Math.max(...glare.inside), "a point at the edge flares");
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log("grey card check passed");
