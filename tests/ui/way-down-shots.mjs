// DN1 look check (not in CI: Sol's surfaces read slowly on a cloud runner). Opens Sol, Mars in System True, comes
// down in steps with the zoom, and at each step waits for the stack's live levels to be laid, then screenshots.
// Usage: node tests/ui/way-down-shots.mjs <dir> [world]
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { view } from "./nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const dir = process.argv[2] ?? "/tmp/dnshots";
const world = process.argv[3] ?? "Mars";
mkdirSync(dir, { recursive: true });
const port = 9700 + Math.floor(Math.random() * 90);
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  gm.on("pageerror", (e) => console.log("pageerror", e.message));
  await gm.goto(`http://localhost:${port}/`);
  await gm.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 30000 });
  await gm.locator('[data-door="sol"]').click();
  await gm.locator(`.area-chart .body[aria-label^="${world},"]`).first().waitFor({ timeout: 60000 });
  await gm.getByRole("button", { name: "3D", exact: true }).click().catch(() => {});
  await view(gm, "View style", "True");
  const v = gm.locator("[aria-roledescription='3D chart']");
  await v.waitFor({ timeout: 30000 });
  const b = v.locator(`[data-body]`).filter({ hasText: world }).first();
  if (await b.count()) await b.click();
  else {
    const ids = await v.locator("[data-body]").evaluateAll((x) => x.map((e) => `${e.getAttribute("data-body")} ${e.textContent}`));
    console.log(ids.join("\n"));
    const id = ids.find((s) => s.includes(world))?.split(" ")[0];
    await v.locator(`[data-body='${id}']`).click();
  }
  await gm.waitForTimeout(4000);
  const chart = gm.locator(".chart").first();
  for (let step = 0; step < 9; step++) {
    const t0 = Date.now();
    let live = null, laid = null;
    for (let i = 0; i < 240; i++) {
      live = await chart.getAttribute("data-stack-live");
      laid = await chart.getAttribute("data-stack-laid");
      if (live && laid === live) break;
      await gm.waitForTimeout(500);
    }
    const dist = await v.getAttribute("data-dist");
    console.log(`step ${step} dist ${dist} live ${live} laid ${laid} after ${Date.now() - t0} ms`);
    await gm.waitForTimeout(800);
    await gm.screenshot({ path: `${dir}/${world.toLowerCase()}-step${step}.png` });
    for (let i = 0; i < 6; i++) await v.getByRole("button", { name: "Zoom in" }).click();
    await gm.waitForTimeout(1200);
  }
  await browser.close();
} finally {
  server.kill();
}
