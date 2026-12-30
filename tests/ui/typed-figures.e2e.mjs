// A figure typed on a world's card is the one that stands (29 Dec 2026, from the testers' Discord: "mass and radii undo
// themself when typing a new figure or dont update"). A real browser against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/typed-figures.e2e.mjs [folder of a built shell]
// On Mars, on a moon and on a world put down by hand: a figure typed in a strip is set by Enter, by Tab and by a press
// elsewhere, and dropped by Esc; one typed while the last is still being set is never put back by its late answer; one
// typed at an earlier date than the last edit stands; the card keeps a radius exactly as typed; and what cannot be
// taken stays in the entry with why.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go } from "./nav.mjs";
import { chromium, collectErrors, drive, serve, startAt } from "./harness.mjs";

const server = await serve(process.argv[2]);
const browser = await chromium.launch();
try {
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, server.base, "sol");
  const mars = gm.locator('.area-chart .body[aria-label^="Mars,"]').first();
  await mars.waitFor({ timeout: 30000 });
  await desk(gm, "Edit");

  const row = gm.locator('[data-handles="world"]');
  const figure = (id) => gm.locator(`[data-strip="${id}"] [data-strip-figure]`);
  const entry = (id) => gm.locator(`[data-strip="${id}"] [data-strip-entry]`);
  const card = (label) => gm.locator(".field").filter({ has: gm.locator("label", { hasText: label }) }).locator("input").first();
  // Everything read back: the chart from the latest change, and the card's own read of it.
  const settled = () =>
    gm.waitForFunction(() => {
      const a = document.querySelector(".app");
      return !!a && a.dataset.sceneRevision === a.dataset.revision && !!document.querySelector("[data-handles]") && !document.querySelector("[data-handles][data-reading]");
    }, null, { timeout: 40000 });
  const open = async (id) => {
    if (!(await gm.locator(`[data-strip="${id}"]`).count())) await row.locator(`[data-handle="${id}"]`).click();
  };
  const typeIn = async (id, text) => {
    await open(id);
    await figure(id).click();
    await entry(id).fill(text);
  };
  // It arrives, and once everything is read back it is still there: a figure that undoes itself does so a second or two later.
  const stands = async (id, words, why) => {
    const says = () => gm.evaluate((i) => [`[data-handle="${i}"] .value`, `[data-strip="${i}"] [data-strip-figure]`].map((q) => document.querySelector(q)?.textContent ?? ""), id);
    const good = (t) => t.every((x) => words.test(x));
    for (let n = 0; n < 60 && !good(await says()); n++) await gm.waitForTimeout(200);
    assert.ok(good(await says()), `${why}: set (row and strip say ${JSON.stringify(await says())})`);
    await settled();
    await gm.waitForTimeout(1500);
    await settled();
    console.log(`  ${why}: ${(await says())[0]}`);
    assert.ok(good(await says()), `${why}: kept (row and strip say ${JSON.stringify(await says())})`);
  };
  const leave = () => gm.locator("[data-strip] .name").first().click();
  const pickBody = async (address) => {
    await drive(gm, "select", { address });
    await row.waitFor({ timeout: 30000 });
    await settled();
  };

  await mars.locator(".hit").click();
  await row.waitFor({ timeout: 30000 });
  await settled();
  const marsAt = await gm.evaluate(() => globalThis.sse.where().record.selected);

  // The entry takes the keyboard by itself, its old figure selected, so typing replaces it; then each way of leaving it.
  await typeIn("mass", "0.63");
  await gm.keyboard.press("Enter");
  await stands("mass", /0\.63 Earth/, "Enter");
  const byKeys = async () => {
    await figure("mass").click();
    await gm.waitForFunction(() => document.activeElement?.matches('[data-strip="mass"] [data-strip-entry]'), null, { timeout: 5000 });
    await gm.keyboard.type("0.65");
    await gm.keyboard.press("Enter");
  };
  await typeIn("mass", "0.7");
  await gm.keyboard.press("Tab");
  await stands("mass", /0\.7 Earth/, "Tab");
  await byKeys();
  await stands("mass", /0\.65 Earth/, "typed straight away, with no press on the entry");
  await typeIn("mass", "0,8");
  await leave();
  await stands("mass", /0\.8 Earth/, "a press elsewhere, and a decimal comma");
  await typeIn("mass", "5");
  await gm.keyboard.press("Escape");
  await stands("mass", /0\.8 Earth/, "Esc drops it");
  await typeIn("orbit", "1.4");
  await gm.keyboard.press("Tab");
  await stands("orbit", /1\.4 AU/, "the orbit, by the same strip");
  await typeIn("spin", "30 h");
  await leave();
  await stands("spin", /30 h/, "the day");

  // What cannot be taken stays, with why.
  await typeIn("mass", "-2");
  await gm.keyboard.press("Tab");
  assert.match(await gm.locator('[data-strip="mass"] .problem').innerText(), /less than nothing/);
  assert.equal(await entry("mass").inputValue(), "-2", "what was typed is still there to put right");
  await entry("mass").press("Escape");

  // A late answer: the first change's is held back in the page while the next is typed. The new figure never goes back.
  await typeIn("mass", "0.5");
  await gm.keyboard.press("Enter");
  await typeIn("mass", "0.63");
  await gm.evaluate(() => {
    const seen = (globalThis.__seen = []);
    const look = () => {
      const t = document.querySelector('[data-strip="mass"] [data-strip-figure]')?.textContent;
      if (t && seen.at(-1) !== t) seen.push(t);
      globalThis.__looking = requestAnimationFrame(look);
    };
    document.querySelector('[data-strip="mass"] [data-strip-entry]').addEventListener("keydown", (e) => e.key === "Enter" && requestAnimationFrame(look), { capture: true });
  });
  await gm.keyboard.press("Enter");
  await stands("mass", /0\.63 Earth/, "typed while the last was being set");
  const seen = await gm.evaluate(() => (cancelAnimationFrame(globalThis.__looking), globalThis.__seen));
  assert.ok(seen.length && seen.every((t) => /0\.63/.test(t)), `the figure never went back: ${seen.join(" → ")}`);

  // The card's own figures, kept exactly as typed.
  await card(/^\s*radius/i).fill("5123 km");
  await card(/^\s*radius/i).press("Tab");
  await gm.waitForFunction(() => [...document.querySelectorAll(".field")].some((f) => /^\s*radius.*set/i.test(f.querySelector("label")?.textContent ?? "") && f.querySelector("input")?.value === "5,123 km"), null, { timeout: 30000 });

  // An edit made at a later date, then one made back at an earlier date: the last one typed stands, and so does Undo.
  await drive(gm, "date", { when: "4.6 Gyr" });
  await settled();
  await typeIn("mass", "0.4");
  await gm.keyboard.press("Enter");
  await stands("mass", /0\.4 Earth/, "at a later date");
  await drive(gm, "date", { when: "4.568 Gyr" });
  await settled();
  await typeIn("mass", "0.55");
  await gm.keyboard.press("Enter");
  await stands("mass", /0\.55 Earth/, "back at an earlier date");
  await gm.locator("body").press("Control+z");
  await gm.waitForFunction(() => /0\.4 Earth/.test(document.querySelector('[data-handle="mass"] .value')?.textContent ?? ""), null, { timeout: 20000 });
  await stands("mass", /0\.4 Earth/, "Undo at an earlier date");

  // A moon, and a world put down by hand.
  await pickBody(marsAt.replace(/mars$/, "earth/body:moon"));
  await typeIn("mass", "1.6");
  await gm.keyboard.press("Tab");
  await stands("mass", /1\.6 Moon/, "a moon");

  await go(gm, "system-edit");
  await gm.locator("[data-strip-add]").click();
  const more = gm.locator("[data-system-edit] button.fold", { hasText: "Something else" });
  await more.waitFor({ timeout: 30000 });
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  await gm.locator("[data-add-anything]").click();
  await gm.waitForFunction(() => [...document.querySelectorAll("[data-strip-body]")].some((e) => /New world/.test(e.textContent)), null, { timeout: 30000 });
  await go(gm, "system");
  await row.waitFor({ timeout: 30000 });
  await settled();
  await typeIn("mass", "0.63");
  await gm.keyboard.press("Tab");
  await stands("mass", /0\.63 Earth/, "a world put down by hand");

  assert.deepEqual(errors, [], errors.join("\n"));
  console.log("typed figures e2e: ok");
} finally {
  await browser.close();
  server.kill();
}
