// The stepper on the Play desk (TM7, three desks design 3.2), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/stepper.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The level line draws every level on every desk; a level with nothing chosen reads "none chosen". On Play, Out and In
// sit at its end, with Page Up and Page Down: In goes onto the body selected, Out up a level, and a world the trail
// remembers stays named. On Explore the line has no Out and In.
// Fill the screen (F) on Play: the picture alone, the bar back at the top edge, Esc brings everything back.
// The phone's Run frame: the level line as its own row with Out and In at its ends, the clock one row, the card a sheet
// on a press.
// See as on Play: Game master, the table and each role only.
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { desk } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(page, errors);
    const shot = async (n) => {
      if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${name}-${n}.png` }));
    };
    await startAt(page, base);
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    const nav = page.locator("nav.place");
    const scale = () => nav.getAttribute("data-scale");
    const atScale = (s) => page.waitForFunction((s) => document.querySelector("nav.place")?.getAttribute("data-scale") === s, s, { timeout: 15000 });

    // See as (design 3.1): Explore offers every lens and Make your own; Run three kinds only, Game master first.
    const lensSel = page.locator("select[aria-label='Lens']");
    const lensOpts = () => lensSel.locator("option").evaluateAll((os) => os.map((o) => o.value));
    await desk(page, "Explore");
    const exploreOpts = await lensOpts();
    assert.ok(exploreOpts.includes("basic") && exploreOpts.includes("building") && exploreOpts.includes("__make"), `Explore: every lens (${exploreOpts})`);
    await desk(page, "Play");
    const runOpts = await lensOpts();
    assert.equal(runOpts[0], "running");
    assert.ok(runOpts.slice(1).every((v) => v === "players" || v.startsWith("players.")), `Run: Game master, the table, each role (${runOpts})`);
    assert.match(await lensSel.locator("option").first().innerText(), /^Game master/);
    await lensSel.selectOption("players");
    await page.waitForFunction(() => document.querySelector("main.stage")?.getAttribute("data-lens") === "players");
    await lensSel.selectOption("running");
    await page.waitForFunction(() => document.querySelector("main.stage")?.getAttribute("data-lens") === "running");

    // Explore: the level line, without Out and In.
    await desk(page, "Explore");
    assert.equal(await nav.getAttribute("data-stepper"), null);
    assert.equal(await page.locator("[data-step-in]").count(), 0);

    // Run: every level drawn, no world chosen yet; In waits for something to go into.
    await desk(page, "Play");
    await page.waitForSelector("nav.place[data-stepper]");
    assert.equal(await scale(), "system");
    const levels = await nav.locator(".lv").evaluateAll((ls) => ls.map((e) => e.getAttribute("data-level")));
    assert.deepEqual(levels, ["web", "filament", "nearby", "galaxy", "local", "system", "world", "ground"]);
    assert.equal(await nav.locator('[data-level-go="world"]').getAttribute("data-unvisited"), "");
    assert.ok(await page.locator("[data-step-in]").isDisabled(), "nothing selected: nothing to go into");
    await shot("1-run");

    // Select Tarn; Page Down goes into it, Page Up comes back, and the line keeps Tarn below, named.
    await page.locator('.area-chart .body[aria-label^="Tarn,"]').first().click();
    await page.waitForFunction(() => !document.querySelector("[data-step-in]")?.hasAttribute("disabled"));
    await page.locator("body").press("PageDown");
    await atScale("world");
    await shot("2-world");
    await page.locator("body").press("PageUp");
    await atScale("system");
    const below = nav.locator('[data-level-go="world"]');
    assert.equal(await below.getAttribute("data-unvisited"), null, "the trail's world is named");
    assert.match(await below.innerText(), /Tarn/);

    // Out goes up a level; In comes back down to the system.
    await page.locator("[data-step-out]").click();
    await atScale("galaxy");
    await shot("3-galaxy");
    await page.locator("[data-step-in]").click();
    await atScale("system");

    // Fill the screen (TM9a, design question 11): F on Play leaves the picture alone; the bar comes back at the top edge;
    // Esc brings everything back. On Explore F does nothing.
    const app = page.locator(".app");
    await page.locator("body").press("f");
    await page.waitForSelector(".app[data-filled]");
    // Our logo opens it (US1): there at first, gone by itself after ten seconds and a fade, never in the way of a press.
    const logo = page.locator("[data-opening-logo]");
    assert.ok(await logo.isVisible(), "our logo opens the filled screen");
    assert.equal(await logo.evaluate((e) => getComputedStyle(e).pointerEvents), "none");
    await shot("4-logo");
    assert.ok(!(await page.locator("[data-campaign-clock]").isVisible()), "no clock");
    assert.ok(!(await page.locator("[data-frame-chips]").isVisible()), "no view controls");
    await page.mouse.move(700, 400);
    await page.waitForFunction(() => (document.querySelector("header.bar")?.getBoundingClientRect().bottom ?? 1) <= 1);
    // The picture takes the whole window (the stage must not slide into the bar's empty grid row).
    // Firefox honours the full-screen request and the window becomes the screen, so compare with the window as it is.
    const pic = await page.locator(".area-chart").boundingBox();
    const winH = await page.evaluate(() => window.innerHeight);
    assert.ok(pic && pic.y <= 1 && pic.height >= winH - 10, `the picture fills the window (${winH} px): ${JSON.stringify(pic)}`);
    await logo.waitFor({ state: "detached", timeout: 20000 });
    await shot("4-filled");
    await page.mouse.move(700, 2);
    await page.waitForSelector(".app[data-peek]");
    await page.waitForFunction(() => (document.querySelector("header.bar")?.getBoundingClientRect().top ?? -1) >= 0);
    await shot("5-peek");
    // What the page saw of the pointer, for the message if the bar does not go (Firefox, once on CI, 7 Dec 2026).
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.__ptr = [];
      for (const t of ["pointermove", "pointerenter", "pointerleave", "pointerover", "pointerout"])
        window.addEventListener(t, (e) => w.__ptr.push(`${t} ${Math.round(e.clientX)},${Math.round(e.clientY)} on ${e.target instanceof Element ? e.target.tagName.toLowerCase() + (e.target.getAttribute("class") ? "." + (e.target.getAttribute("class") ?? "").split(" ")[0] : "") : "?"}`), true);
    });
    await page.mouse.move(700, 400);
    await page.waitForSelector(".app:not([data-peek])").catch(async (e) => {
      const said = await page.evaluate(() => {
        const bar = document.querySelector("header.bar")?.getBoundingClientRect();
        const at = document.elementFromPoint(700, 400);
        return { peek: document.querySelector(".app")?.hasAttribute("data-peek"), bar: bar && { top: bar.top, bottom: bar.bottom }, under: at ? at.tagName.toLowerCase() + "." + (at.getAttribute("class") ?? "").split(" ")[0] : null, pointer: /** @type {any} */ (window).__ptr.slice(-8) };
      });
      throw new Error(`${e.message}\npeek did not end: ${JSON.stringify(said)}`);
    });
    await page.locator("body").press("Escape");
    await page.waitForSelector(".app:not([data-filled])");
    // Pressed twice at once, before the browser has filled the screen, it is not left filled.
    await page.waitForFunction(() => !document.fullscreenElement);
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.__full = 0;
      document.addEventListener("fullscreenchange", () => (w.__full += document.fullscreenElement ? 1 : 0));
      for (let i = 0; i < 2; i++) document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "f", bubbles: true }));
    });
    // A browser may refuse the page the whole screen with no real press; Chromium does not.
    await page.waitForFunction((full) => /** @type {any} */ (window).__full >= full && !document.fullscreenElement, name === "chromium" ? 1 : 0, { timeout: 5000 }).catch(() => assert.fail("F twice at once leaves the browser full"));
    assert.ok(await page.locator("[data-campaign-clock]").isVisible(), "the clock is back");
    await desk(page, "Explore");
    await page.locator("body").press("f");
    await page.waitForTimeout(300);
    assert.equal(await app.getAttribute("data-filled"), null, "F does nothing on Explore");

    // The phone's Run frame (TM9b, design section 8): the level line is its own row with thumb-sized Out and In at its
    // ends; the clock is one row; the card is a sheet only on a press.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
    collectErrors(phone, errors);
    const pshot = async (n) => {
      if (screens) await phone.screenshot({ path: `${screens}/${name}-phone-${n}.png` });
    };
    await startAt(phone, base);
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    assert.ok(await phone.locator("nav.place").isVisible(), "Explore has the level line");
    await desk(phone, "Play");
    await phone.waitForSelector("nav.place[data-stepper]");
    const box = (sel) => phone.locator(sel).first().boundingBox();
    const [placeBox, deskBox, outBox, inBox] = [await box("nav.place"), await box(".bar .seg"), await box("[data-step-out]"), await box("[data-step-in]")];
    assert.ok(placeBox.y >= deskBox.y + deskBox.height - 1, "the stepper is a row of its own under the bar");
    assert.ok(outBox.x < placeBox.x + 4 && inBox.x + inBox.width > placeBox.x + placeBox.width - 4, "Out and In at the row's two ends");
    assert.ok(outBox.height >= 44 && inBox.height >= 44, "Out and In are thumb-sized");
    assert.ok(await phone.locator("nav.place [data-level-open]").isVisible(), "the level in view is in sight, its list a press away");
    const pclock = phone.locator("[data-campaign-clock]");
    assert.equal(await pclock.locator("[data-clock-step]").evaluateAll((bs) => bs.filter((b) => b.checkVisibility()).length), 1, "the clock: one step");
    assert.ok(await pclock.locator("[data-clock-more]").isVisible(), "the rest under …");
    assert.ok(!(await phone.locator(".area-card").isVisible()), "no card until a press");
    await pshot("1-run");
    await phone.locator('.area-chart .body[aria-label^="Tarn,"]').first().click();
    const sheet = phone.locator(".area-card[data-picked]");
    await sheet.waitFor({ state: "visible" });
    const sheetBox = await sheet.boundingBox();
    const picBox = await phone.locator(".framed > .picture").boundingBox();
    assert.ok(Math.abs(sheetBox.y + sheetBox.height - picBox.y - picBox.height) <= 1, `the card is a sheet at the foot of the picture: ${JSON.stringify(sheetBox)}`);
    assert.ok(sheetBox.y > picBox.y + picBox.height * 0.3, "and the top of the picture stays in sight");
    await pshot("2-sheet");
    await phone.getByRole("button", { name: "Close the card" }).click();
    await sheet.waitFor({ state: "hidden" });
    assert.ok(!(await phone.locator(".area-card").isVisible()), "Close puts the sheet away");
    const pover = await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(pover <= 1, `the phone page overflows by ${pover}px`);

    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`stepper ${name}: ok`);
  }
} finally {
  server.kill();
}
