// The World screen shows the open what-if (30 Dec 2026): Mars given one and a half Earth oceans in a what-if is under
// ice on its globe and in its climate before "Keep it", as on the chart's card; the campaign's own Mars comes back when
// the what-if is thrown away, and a kept what-if reads the same as it did while it was tried. A real browser against
// the built shell (scripts/build-shell.sh first). Usage: node tests/ui/whatif-world.e2e.mjs [folder of a built shell]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk } from "./nav.mjs";
import { chromium, collectErrors, drive, serve, startAt } from "./harness.mjs";

const server = await serve(process.argv[2]);
const browser = await chromium.launch();
try {
  const gm = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, server.base, "sol");
  await gm.locator('.area-chart .body[aria-label^="Mars,"]').first().waitFor({ timeout: 30000 });
  await desk(gm, "Edit");
  const MARS = "u:kestrel/sys:sol/body:mars";
  const said = () => gm.evaluate(() => /Mars: [^\n]*? under (?:ice|water)/.exec(document.body.innerText)?.[0] ?? "");
  const says = async (words, why) => {
    for (let n = 0; n < 150 && !words.test(await said()); n++) await gm.waitForTimeout(200);
    assert.match(await said(), words, why);
  };
  const seas = async () => {
    await drive(gm, "system");
    await drive(gm, "select", { address: MARS });
    await gm.locator('[data-handles="world"]').waitFor({ timeout: 30000 });
    await drive(gm, "what_if", { does: "open" });
    await gm.waitForSelector("[data-branch-hash]");
    await gm.waitForTimeout(500);
    // Seas for the globe, and an orbit nearer the Sun for the climate (an ocean of ice alone leaves its warmth as it was).
    let n = 0;
    for (const [id, figure] of [["liquids", "1.5"], ["orbit", "1.3"]]) {
      await gm.locator(`[data-handle="${id}"]`).click();
      await gm.locator(`[data-strip="${id}"] [data-strip-figure]`).click();
      await gm.locator(`[data-strip="${id}"] [data-strip-entry]`).fill(figure);
      await gm.keyboard.press("Enter");
      await gm.waitForSelector(`[data-whatif-edits='${++n}']`, { timeout: 20000 });
    }
    await drive(gm, "world", { address: MARS });
  };

  // The campaign's Mars first, so its picture and climate are kept when the what-if opens.
  await drive(gm, "world", { address: MARS });
  await says(/^Mars: \d+% under ice$/, "the campaign's Mars");
  const own = await said();
  const climate = async () => {
    if (!(await gm.locator("[data-climate-why]").count())) await gm.locator("[data-climate-toggle]").click();
    await gm.locator("[data-climate-belts]").waitFor({ timeout: 30000 });
    return gm.locator("[data-climate-belts]").innerText();
  };
  const belts = await climate();

  await seas();
  await says(/^Mars: all under ice$/, "the what-if's Mars, not kept");
  // The last climate stays up until this one is in.
  for (let n = 0; n < 100 && (await climate()) === belts; n++) await gm.waitForTimeout(200);
  const tried = await climate();
  assert.notEqual(tried, belts, "its climate is the what-if's");

  // Thrown away with the World screen in front: the campaign's Mars, from what was kept of it.
  await drive(gm, "what_if", { does: "drop" });
  await says(new RegExp(`^${own}$`), "thrown away");
  for (let n = 0; n < 100 && (await climate()) !== belts; n++) await gm.waitForTimeout(200);
  assert.equal(await climate(), belts, "and its climate");

  await seas();
  await says(/^Mars: all under ice$/, "tried again");
  await drive(gm, "what_if", { does: "keep" });
  await gm.waitForFunction(() => !document.querySelector("main.stage[data-branch]"));
  await gm.waitForTimeout(3000);
  await says(/^Mars: all under ice$/, "kept");
  assert.equal(await climate(), tried, "kept, the climate is the one that was tried");

  assert.deepEqual(errors, [], errors.join("\n"));
  console.log("what-if on the World screen e2e: ok");
} finally {
  await browser.close();
  server.kill();
}
