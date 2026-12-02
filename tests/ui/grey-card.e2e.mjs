// A grey card in daylight (PQ18): a surface of reflectance 0.18 face-on to the star reads 0.18 before the tone map
// (STAR_LIGHT / pi of it, three's Lambert: 0.173), plain and textured, and the finish shows it through AgX by default
// and through PBR Neutral with ?tone=neutral (PQ18 b, held for Alex). Builds tests/ui/grey-card/ with Vite into a
// temporary folder and reads the ball's centre in headless Chromium (WebGL2). Usage: node tests/ui/grey-card.e2e.mjs
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { build } from "vite";

const { chromium } = createRequire(import.meta.url)("playwright");
const toLinear = (b) => {
  const c = b / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toByte = (l) => 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
// Khronos PBR Neutral (three's NeutralToneMapping) for a grey below its shoulder: only the toe's offset.
const neutral = (x) => x - (x < 0.08 ? x - 6.25 * x * x : 0.04);

const dir = mkdtempSync(join(tmpdir(), "grey-card-"));
await build({ root: "tests/ui/grey-card", base: "./", logLevel: "warn", build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 9000 } });
const port = 9700 + Math.floor(Math.random() * 90);
const server = spawn(process.execPath, ["scripts/serve.mjs", dir, String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
try {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
  const shoot = async (q) => {
    await page.goto(`http://localhost:${port}/index.html${q}`);
    await page.waitForFunction(() => window.__done, null, { timeout: 90000 });
    return page.evaluate(() => window.__done);
  };
  const out = await shoot("");
  const neutralOut = await shoot("?tone=neutral");
  await browser.close();
  if (out.error) throw new Error(out.error);
  const card = 0.1812 * (3 / Math.PI);
  for (const k of ["plain", "textured"]) {
    const got = toLinear(out[k][1]);
    console.log(`${k}: centre reads ${got.toFixed(4)} before the tone map (expected ${card.toFixed(4)})`);
    // An absolute bound: within 0.012 (one 8-bit step near 0.17 is about 0.004). Pi too bright would read 0.55.
    assert.ok(Math.abs(got - card) <= 0.012, `${k}: ${got} is not a grey card's ${card}`);
  }
  if (neutralOut.error) throw new Error(neutralOut.error);
  // The default is still AgX (held for Alex's before and after): it lifts the card to about 127.
  console.log(`finished, classic: centre shows ${out.finished[1]} (AgX gives about 127)`);
  assert.ok(Math.abs(out.finished[1] - 127) <= 4, `classic: ${out.finished[1]}, not AgX's 127`);
  const want = toByte(neutral(card));
  console.log(`finished, ?tone=neutral: centre shows ${neutralOut.finished[1]} (PBR Neutral gives ${want.toFixed(1)})`);
  assert.ok(Math.abs(neutralOut.finished[1] - want) <= 3, `neutral: ${neutralOut.finished[1]}, not PBR Neutral's ${want.toFixed(1)}`);
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
console.log("grey card check passed");
