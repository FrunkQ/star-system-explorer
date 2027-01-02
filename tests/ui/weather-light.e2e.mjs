// The weather's own shaders in numbers: what thin cloud does to the sky at its far edge, how much of a lamp comes
// through a thick deck, that a strike only ever adds light, and how strongly near rain shows. Builds
// packages/renderer/test/weather-light-page.ts into a scratch folder and runs it on WebGL2 (as enlarge.e2e.mjs).
// The page may come in more than one file (a part loaded only when wanted), so each is served by its own name.
import "./chart-first.mjs";
import { build } from "vite";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { basename, join } from "node:path";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { chromium } from "./harness.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "sse-weather-light-"));
await build({ logLevel: "warn", configFile: false, build: { outDir: dir, emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 4000, lib: { entry: join(root, "packages/renderer/test/weather-light-page.ts"), formats: ["es"], fileName: () => "page.js" } } });
const server = createServer((req, res) => {
  if (req.url === "/") return void res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>weather light</title>");
  try {
    res.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(join(dir, basename(req.url))));
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const b = await chromium.launch();
try {
  const p = await b.newPage();
  p.on("pageerror", (e) => console.log("  page:", e.message));
  await p.goto(`http://127.0.0.1:${server.address().port}/`);
  const r = await p.evaluate(async () => (await import("/page.js")).run());
  const edge = { darkest: Math.min(...r.edge), brightest: Math.max(...r.edge) };
  console.log(`  ${r.backend}`, JSON.stringify({ edge, lamp: r.lamp, aurora: r.aurora, far: r.far, written: r.written, air: r.air, strike: r.strike, rain: r.rain }));
  // Each row's darkest against its middle look: where shafts hang, some looks are dark and others are not.
  const { side, gray } = r.virga;
  const row = (elevation) => gray.slice(Math.round((elevation / 0.8) * side) * side, (Math.round((elevation / 0.8) * side) + 1) * side);
  if (process.env.SSE_SEE) writeFileSync(process.env.SSE_SEE, Buffer.concat([Buffer.from(`P5 ${side} ${side} 255\n`), Buffer.from(Array.from({ length: side * side }, (_, i) => Math.min(255, 255 * Math.pow(Math.max(0, gray[(side - 1 - Math.floor(i / side)) * side + (i % side)]) / 1.1, 1 / 2.2))))]));
  console.log("  virga", JSON.stringify([0.01, 0.05, 0.1, 0.2, 0.4, 0.7].map((e) => [e, Math.min(...row(e)), Math.max(...row(e))].map((x) => +x.toFixed(3)))), r.virga.landed, r.virga.flakes);
  const wrong = [];
  const ok = (yes, why) => yes || wrong.push(why);
  ok(edge.darkest > 0.85, "thin cloud at its far edge, before a sky as bright as the day, is about as bright, never a dark line");
  ok(edge.brightest < 1.35, "nor brighter than what lights it");
  ok(r.lamp.clear > 0.99 && r.lamp.under > 0.99, "a lamp in clear air is all there");
  ok(r.lamp.over < 1e-3, "a lamp under a thick deck is lost from above");
  ok(r.aurora.clear > 0.99 && r.aurora.under < 0.5, "an aurora shows whole in a clear sky and is hidden by a thick deck");
  ok(r.aurora.litAt > 0.5 && r.aurora.darkAt < 0.02 * r.aurora.litAt, "a cloud's top under an aurora is lit by it, and one far from it is not");
  for (const v of r.aurora.views) ok(v.apart < 0.1 * v.light + 0.01, `an aurora seen from ${v.h_km} km up, looking ${v.pitch} degrees, is the same drawn from space and as the sky: ${v.apart.toFixed(4)} apart of ${v.light.toFixed(4)}`);
  ok(r.far.below > 0.7, "cloud straight below is white");
  ok(Math.abs(r.far.horizon - 0.4) < 0.1, "by the horizon it goes into the haze of the air before it, no hard white line");
  ok(r.written === 1, "a surface's colour is written once in its shader, not in each branch of the choice under it (WebGL2 took 32 s to build the land's)");
  ok(r.strike.darkest > 0.995, "a strike not lit yet hides none of the sky");
  ok(r.strike.brightest > 1.0001, "and what is lit shows");
  ok(r.strike.inCloud < 1e-3, "a strike's shape is lost in thick cloud");
  ok(r.strike.inRain > 1e-3 && r.strike.inRain < 0.1, "and dimmed, not lost, through 5 km of rain");
  ok(r.air > 0.3 && r.air < 4, "the glowing air round a craft has no spark along its edge");
  ok(r.rain.share > 1e-4, "rain shows");
  ok(r.rain.share < 0.01 && r.rain.widest <= 6, "near drops are thin and faint, not broad bright spindles");
  const shafts = row(0.2); // through the shafts under the cloud, over where the last of it dries
  ok(Math.max(...shafts) - Math.min(...shafts) > 0.03, "virga hangs in shafts: some looks through it are darker than others");
  ok(r.virga.landed === 0, "nothing of it lands on an eye at the ground");
  ok(r.virga.flakes === 1, "and up in a shaft it goes by");
  assert.deepEqual(wrong, []);
  console.log("weather light e2e: ok");
} finally {
  await b.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
}

// The same night, mirrored in water.
await import("./sea-sky.mjs");
