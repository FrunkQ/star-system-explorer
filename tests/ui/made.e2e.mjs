// Things the user makes travel with the campaign (made.ts), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/made.e2e.mjs [chromium firefox webkit]
// A lens, a kept style, a symbology, a picture recipe and a composed screen made on this device are in the campaign's
// save (on 6 Dec 2026 none of them was). With this device's copies gone, as on another device, reopening the campaign
// puts every one back, and the lens is offered in the lens list again.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium, firefox, webkit } = createRequire(import.meta.url)("playwright");
const asked = process.argv.slice(2).filter((a) => ["chromium", "firefox", "webkit"].includes(a));
const engines = asked.length ? asked : ["chromium"];
const port = 9700 + Math.floor(Math.random() * 90);
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
const made = {
  lenses: [{ schema: "sse.lens/1", id: "mine.made-check", name: "Made check", origin: "mine" }],
  styles: [{ schema: "sse.style/1", id: "made-check-style", name: "Made check style" }],
  symbologies: [{ id: "made-check-symbology" }],
  recipes: [{ id: "made-check-recipe" }],
  screens: [{ schema: "sse.screen/1", id: "made-check-screen" }],
};
try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    const ready = () => page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
    await page.goto(`http://localhost:${port}/#chart`);
    await ready();
    // Made for this campaign (the stores keep them under sse4.made.<campaign id>.<kind>), then the page opens again.
    await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("sse4.campaign") ?? "null")?.campaign?.id, null, { timeout: 20000 });
    const id = await page.evaluate(() => JSON.parse(localStorage.getItem("sse4.campaign")).campaign.id);
    await page.evaluate(([m, c]) => { for (const [k, v] of Object.entries(m)) localStorage.setItem(`sse4.made.${c}.${k}`, JSON.stringify(v)); }, [made, id]);
    await page.reload();
    await ready();
    const savedMade = () => page.evaluate(() => JSON.parse(localStorage.getItem("sse4.campaign") ?? "null")?.workspace?.made ?? null);
    await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("sse4.campaign") ?? "null")?.workspace?.made?.screens, null, { timeout: 20000 });
    const inSave = await savedMade();
    for (const [k, docs] of Object.entries(made)) assert.deepEqual(inSave[k]?.map((d) => d.id), docs.map((d) => d.id), `${k} in the campaign's save`);
    // As on another device: this device's copies gone, the campaign kept. Reopening puts them back.
    await page.evaluate(([m, c]) => { for (const k of Object.keys(m)) localStorage.removeItem(`sse4.made.${c}.${k}`); }, [made, id]);
    await page.reload();
    await ready();
    await page.waitForFunction((c) => !!localStorage.getItem(`sse4.made.${c}.screens`), id, { timeout: 20000 });
    const back = await page.evaluate(([m, c]) => Object.fromEntries(Object.keys(m).map((k) => [k, JSON.parse(localStorage.getItem(`sse4.made.${c}.${k}`) ?? "[]").map((d) => d.id)])), [made, id]);
    for (const [k, docs] of Object.entries(made)) assert.deepEqual(back[k], docs.map((d) => d.id), `${k} back from the campaign`);
    assert.deepEqual(errors, [], `${name}: page errors`);
    console.log(`${name}: made things saved with the campaign and reopened from it`);
    await browser.close();
  }
} finally {
  server.kill();
}
