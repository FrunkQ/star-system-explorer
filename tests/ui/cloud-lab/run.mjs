// The cloud lab (CD1): the landing's cloud deck drawn alone over a stand-in ground and air, without the kernel, to look
// at it and to time it on a card. A tool, not a gate.
//   node tests/ui/cloud-lab/run.mjs VIEWS.json OUT_DIR [names,comma]
// LAUNCH: Playwright launch options as JSON. Views are looks.json and giant.json (pictures), the time files (milliseconds).
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build } from "vite";
const { chromium } = createRequire(import.meta.url)("playwright");

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const [list, out, names] = process.argv.slice(2);
const dist = join(tmpdir(), "sse-cloud-lab");
mkdirSync(out, { recursive: true });
await build({ root, logLevel: "error", configFile: false, resolve: { alias: { "@r": join(root, "packages/renderer/src") } }, build: { outDir: dist, emptyOutDir: true, target: "es2022", lib: { entry: join(here, "page.ts"), formats: ["es"], fileName: () => "page.js" } } });
const server = createServer((q, a) => {
  if (q.url === "/") return void a.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><link rel=icon href=data:,><title>cloud lab</title><body>");
  try {
    const file = readFileSync(join(dist, basename(q.url)));
    a.writeHead(200, { "content-type": "text/javascript" }).end(file);
  } catch {
    a.writeHead(404).end();
  }
}).listen(0);
const browser = await chromium.launch(process.env.LAUNCH ? JSON.parse(process.env.LAUNCH) : {});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("ERROR", e.message));
page.on("console", (m) => m.type() === "error" && console.log("ERROR", m.text()));
await page.goto(`http://127.0.0.1:${server.address().port}/`);
for (const [name, view] of Object.entries(JSON.parse(readFileSync(list)))) {
  if (names && !names.split(",").includes(name)) continue;

  if (typeof view.inside === "string") view.inside = JSON.parse(readFileSync(view.inside, "utf8"));
  else if (view.inside) view.inside = JSON.parse(readFileSync(join(root, "tests/golden/areas/from-here.jsonl"), "utf8").split("\n").find((l) => l.includes('"weather_read"'))).data;
  const r = await page.evaluate(async (v) => (await import("/page.js")).shot(v), view).catch((e) => ({ err: e.message }));
  if (r.data) writeFileSync(join(out, `${name}.png`), Buffer.from(r.data.split(",")[1], "base64"));
  console.log(name, r.backend ?? "", r.frame_ms ? `${r.frame_ms.toFixed(2)} ms a picture` : "", r.info ?? "", r.err ?? "");
}
await browser.close();
server.close();
