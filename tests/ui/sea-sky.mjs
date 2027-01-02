// What water mirrors at night (gpu-sea-sky.ts, sea-node.ts), in numbers: the sky's picture is read back the right way
// up, a moon lays a path toward the eye and nowhere else, and an aurora overhead greens the sea. The last part of
// weather-light.e2e.mjs, so it runs wherever that does. Usage alone: node tests/ui/sea-sky.mjs [--see <dir>]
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
const see = process.argv.includes("--see") ? process.argv[process.argv.indexOf("--see") + 1] : null;
const dir = mkdtempSync(join(tmpdir(), "sse-sea-sky-"));
await build({ logLevel: "warn", configFile: false, build: { outDir: dir, emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 9000, lib: { entry: join(root, "packages/renderer/test/sea-sky-page.ts"), formats: ["es"], fileName: () => "page.js" } } });
const server = createServer((req, res) => {
  if (req.url === "/") return void res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>sea sky</title>");
  try {
    res.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(join(dir, basename(req.url))));
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const b = await chromium.launch(process.env.SSE_WEBGPU ? { args: ["--enable-unsafe-webgpu"] } : {});
try {
  const p = await b.newPage();
  const wrong = [];
  p.on("pageerror", (e) => wrong.push(e.message));
  await p.goto(`http://127.0.0.1:${server.address().port}/`);
  const turn = await p.evaluate(async () => (await import("/page.js")).facing());
  for (const s of turn.seen) {
    const [r, g] = s.rgb;
    if (Math.abs(g - s.z) > 0.06 || Math.abs(r - (s.x * 0.5 + 0.5)) > 0.06) wrong.push(`a look mirrored ${s.z} up and ${s.x.toFixed(2)} east saw the sky at ${g.toFixed(2)} and ${(r * 2 - 1).toFixed(2)}`);
  }
  console.log(`  ${turn.backend}: the sky's picture, ${turn.seen.length} looks`);
  // A software card's WebGPU gives its canvas back black.
  if (turn.backend === "webgl2") {
    const world = JSON.parse(readFileSync(join(root, "tests/fixtures/aurora/proving-worlds.json"), "utf8")).worlds["earth-handed"];
    const asks = [{ exposure: 5e5 }, { moon: { el: 15, az: 90 }, exposure: 5e5 }, { aurora: true, slopes: 0.012, exposure: 6e8 }];
    const { out } = await p.evaluate(async ([a, w, s]) => (await import("/page.js")).run(a, w, s), [asks, world, !!see]);
    if (see) out.forEach((o, i) => writeFileSync(join(see, `sea-${i}.png`), Buffer.from(o.url.split(",")[1], "base64")));
    const [W, H] = [480, 320];
    /** The mean of a colour over a box of the picture, from its middle across and the top down, as shares. */
    const mean = (o, c, x0, x1, y0, y1) => {
      let [s, n] = [0, 0];
      for (let y = Math.round(y0 * H); y < y1 * H; y++) for (let x = Math.round(x0 * W); x < x1 * W; x++) ((s += o.px[(y * W + x) * 3 + c]), n++);
      return s / n;
    };
    const [dark, moon, green] = out;
    const path = mean(moon, 1, 0.45, 0.55, 0.5, 0.8);
    const aside = mean(moon, 1, 0, 0.15, 0.5, 0.8);
    console.log("  ", JSON.stringify({ dark: mean(dark, 1, 0, 1, 0.5, 1), path, aside, green: mean(green, 1, 0, 1, 0.7, 1), red: mean(green, 0, 0, 1, 0.7, 1) }));
    if (!(mean(dark, 1, 0, 1, 0.5, 1) < 2)) wrong.push("with nothing in the sky the sea is black");
    if (!(path > 40)) wrong.push("the moon lays a path toward the eye");
    if (!(aside < path / 10)) wrong.push("and only there");
    const g = mean(green, 1, 0, 1, 0.7, 1);
    if (!(g > 10 && g > 1.3 * mean(green, 0, 0, 1, 0.7, 1))) wrong.push("an aurora overhead greens the sea");
  }
  assert.deepEqual(wrong, []);
  console.log("sea sky: ok");
} finally {
  await b.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
}
