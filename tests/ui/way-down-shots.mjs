// DN1 look check (not in CI: Sol's surfaces read slowly on a cloud runner). Opens Sol, Mars in System True, comes
// down in steps with the zoom, and at each step waits for the stack's live levels to be laid, then screenshots.
// DN5: then keeps pressing Zoom in at the floor until the chart hands over to Land over the same spot, and shoots that.
// Usage: node tests/ui/way-down-shots.mjs <dir> [world] [steps]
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
  gm.on("crash", () => console.log("page crashed"));
  gm.on("close", () => console.log("page closed"));
  gm.on("console", (m) => m.type() === "error" && console.log("console", m.text().slice(0, 300)));
  await gm.goto(`http://localhost:${port}/`);
  await gm.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 30000 });
  await gm.locator('[data-door="sol"]').click();
  await gm.locator(`.area-chart .body[aria-label^="${world},"]`).first().waitFor({ timeout: 60000 });
  await gm.getByRole("button", { name: "Chart 2D", exact: true }).click().catch(() => {});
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
  const steps = Number(process.argv[4] ?? 9);
  for (let step = 0; step < steps; step++) {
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
  // DN5: on down from the floor into Land, at the point under the camera, the same height.
  let floorShot = false;
  for (let i = 0; i < 400 && !gm.url().includes("~surface"); i++) {
    if (!floorShot && (await v.getAttribute("data-close-ground", { timeout: 1000 }).catch(() => null)) !== null) ((floorShot = true), await gm.screenshot({ path: `${dir}/${world.toLowerCase()}-close.png` }));
    if (i % 10 === 0) console.log(`floor? dist ${await v.getAttribute("data-dist", { timeout: 2000 }).catch(() => "-")} ground-down ${await v.getAttribute("data-ground-down", { timeout: 2000 }).catch(() => "-")}`);
    await v.getByRole("button", { name: "Zoom in" }).click({ timeout: 2000 }).catch(() => {});
    await gm.waitForTimeout(300);
  }
  await gm.waitForTimeout(800);
  await gm.screenshot({ path: `${dir}/${world.toLowerCase()}-arriving.png` });
  console.log("zoom down to", new URL(gm.url()).hash);
  const land = gm.locator("[data-surface]").last();
  console.log("surfaces on page", await gm.locator("[data-surface]").count());
  const t1 = Date.now();
  await land.locator("xpath=self::*[@data-arrived='yes']").waitFor({ timeout: 180000 }).catch(() => console.log("no arrival"));
  const at = await land.evaluate((e) => ["data-site", "data-arrive", "data-hover-m", "data-phase", "data-floor-m", "data-ground-levels"].map((k) => `${k}=${e.getAttribute(k)}`).join(" ")).catch(() => "no land");
  console.log(`arrived after ${Date.now() - t1} ms: ${at}`);
  await gm.waitForTimeout(3000);
  await gm.screenshot({ path: `${dir}/${world.toLowerCase()}-down-over.png` });
  const ground = land.locator("[data-ground]");
  await ground.hover().catch(() => {});
  for (let i = 0; i < 14; i++) (await gm.mouse.wheel(0, -400), await gm.waitForTimeout(150));
  await gm.waitForTimeout(3000);
  console.log("after wheel down:", await land.getAttribute("data-hover-m"), await land.getAttribute("data-arrive"));
  await gm.screenshot({ path: `${dir}/${world.toLowerCase()}-down-low.png` });
  // And back up: past the top of the hover, the chart again with the camera where it was.
  for (let i = 0; i < 30 && gm.url().includes("~surface"); i++) (await gm.mouse.wheel(0, 400), await gm.waitForTimeout(150));
  await gm.waitForTimeout(4000);
  console.log("back up to", new URL(gm.url()).hash, "dist", await v.getAttribute("data-dist", { timeout: 20000 }).catch(() => "-"));
  await gm.screenshot({ path: `${dir}/${world.toLowerCase()}-back-up.png` });
  await browser.close();
} finally {
  server.kill();
}
