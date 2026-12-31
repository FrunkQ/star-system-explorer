// U4 part 2 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/lookahead.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Look ahead from the chart room: the main line's state hash holds while
// looking; the scrubber moves the chart through the snapshots; at the end
// Tarn has been engulfed and the star is a white dwarf, marked one plausible
// future; throwing away restores the chart; keeping and moving now changes
// the main line and the ruler's now.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { view } from "./nav.mjs";
import { TRUE } from "./true.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(gm, errors);
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await gm.waitForTimeout(800);
    const hash = () => gm.locator("[data-state-hash]").getAttribute("data-state-hash");
    const h0 = await hash();
    const tarn = () => gm.locator('.area-chart .body[aria-label^="Tarn"]').count();
    assert.ok(await tarn());

    await gm.getByRole("button", { name: "Look ahead…" }).click();
    const panel = gm.getByRole("group", { name: "Look ahead" });
    await panel.getByLabel("Target age in Gyr").fill("40");
    await panel.getByRole("button", { name: "Look ahead" }).click();
    await gm.waitForSelector(".ahead[data-ahead=open]", { timeout: 30000 });
    assert.equal(await hash(), h0, "looking does not move the main line");
    assert.equal(await gm.locator("main.stage").getAttribute("data-branch"), "ahead");
    const events = panel.getByLabel("What happens");
    assert.match(await events.innerText(), /Red giant/);
    assert.match(await events.innerText(), /Engulfed: Tarn/);
    // Scrub to the end: a white dwarf, Tarn gone, marked as one plausible future.
    const scrub = panel.getByLabel("Age shown");
    const max = await scrub.getAttribute("max");
    await scrub.fill(max);
    await gm.waitForFunction(() => !document.querySelector('.area-chart .body[aria-label^="Tarn"]'));
    assert.match(await panel.locator(".scrub").innerText(), /white dwarf/);
    assert.match(await panel.locator(".scrub").innerText(), /one plausible future/i);
    await gm.locator('.area-chart .body[aria-label^="Kestrel"]').dispatchEvent("pointerdown");
    await gm.locator(".area-card").getByText(/white dwarf/).first().waitFor({ timeout: 5000 });
    await shot(gm, "u4-lookahead-end");
    if (TRUE) {
      // True draws the star at the date shown: the white dwarf, then a cool giant, then today's star once thrown away.
      const style = (n) => view(gm, "View style", n);
      await style("True");
      const teff = async () => Number((await gm.evaluate(() => document.querySelector("[data-star-live]")?.getAttribute("data-star-teff"))) ?? 0);
      await gm.locator("[data-star-live]").waitFor({ state: "attached", timeout: 60000 });
      const dwarf = await teff();
      assert.equal(await gm.locator("[data-true-shell]").count(), 0, "billions of years on, what it threw off is long gone");
      await shot(gm, "u4-lookahead-true-dwarf");
      // The event list's own dates: the red giant.
      await panel.getByLabel("What happens").locator('li[data-kind="planetary_nebula"] button').first().click();
      // As it dies its outer layers leave as a glowing shell; one step before, they are still the giant's.
      await gm.locator("[data-true-shell]").waitFor({ state: "attached", timeout: 30000 });
      assert.match(await gm.locator("[data-true-shell]").textContent(), /outer layers are leaving as a glowing shell/);
      await shot(gm, "u4-lookahead-true-shell");
      await scrub.press("ArrowLeft");
      await gm.locator("[data-true-shell]").waitFor({ state: "detached", timeout: 30000 });
      await gm.waitForFunction((d) => {
        const e = document.querySelector("[data-star-live]");
        return e && Number(e.getAttribute("data-star-teff")) !== d;
      }, dwarf, { timeout: 60000 });
      assert.match(await panel.locator(".scrub").innerText(), /giant/);
      const giant = await teff();
      assert.ok(giant > 1500 && giant < 4500, `a giant's cool face, not ${giant} K`);
      await shot(gm, "u4-lookahead-true-giant");
      await scrub.fill("0");
      await gm.waitForFunction((d) => {
        const e = document.querySelector("[data-star-live]");
        return e && Number(e.getAttribute("data-star-teff")) > d + 300;
      }, giant, { timeout: 60000 });
      await scrub.fill(max);
      await style("Chart");
    }
    // Run shows the ages one after another at the pace picked, and stops for a hand on the slider.
    const age = async () => Number(await scrub.inputValue());
    await scrub.fill("0");
    await panel.getByLabel("Ages a second").selectOption("20");
    await panel.getByRole("button", { name: "Run", exact: true }).click();
    await gm.waitForFunction(() => Number(document.querySelector('[aria-label="Age shown"]').value) >= 5, null, { timeout: 20000 });
    await panel.getByRole("button", { name: "Pause", exact: true }).click();
    const paused = await age();
    await gm.waitForTimeout(400);
    assert.equal(await age(), paused, "Pause holds the age shown");
    await panel.getByRole("button", { name: "Run", exact: true }).click();
    await gm.waitForFunction((p) => Number(document.querySelector('[aria-label="Age shown"]').value) > p, paused, { timeout: 20000 });
    await scrub.fill("3");
    await panel.getByRole("button", { name: "Run", exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await age(), 3, "a hand on the slider stops the run");
    await scrub.fill(max);
    // Why for one event.
    await panel.getByRole("button", { name: /^Why: Red giant/ }).click();
    assert.match(await panel.locator(".why").innerText(), /red giant/i);

    // Throw away: the chart is back as it was.
    await panel.getByRole("button", { name: "Throw away" }).click();
    await gm.waitForFunction(() => !document.querySelector(".ahead[data-ahead]"));
    assert.ok(await tarn(), "Tarn is back");
    assert.equal(await hash(), h0);

    // Again to 10 Gyr, keep and move now there.
    await panel.getByLabel("Target age in Gyr").fill("10");
    await panel.getByRole("button", { name: "Look ahead" }).click();
    await gm.waitForSelector(".ahead[data-ahead=open]", { timeout: 30000 });
    await panel.getByLabel("Age shown").fill(await panel.getByLabel("Age shown").getAttribute("max"));
    const at = Number(await gm.locator(".ahead").getAttribute("data-ahead-at"));
    // On Explore a look-ahead is only looked at; keeping is a Build act (three desks design 7.1): "Keep on Edit…"
    // switches desk with the look-ahead still open, and Build offers the keeps.
    assert.equal(await panel.getByRole("button", { name: /^Keep and move now/ }).count(), 0, "no keeps on Explore");
    await panel.getByRole("button", { name: "Keep on Edit…" }).click();
    await gm.waitForFunction(() => document.querySelector('[role=group][aria-label="Desk"] button[aria-pressed="true"]')?.textContent?.trim() === "Edit");
    assert.equal(await gm.locator(".ahead").getAttribute("data-ahead"), "open", "the look-ahead is still open on Edit");
    await panel.getByRole("button", { name: /^Keep and move now/ }).click();
    await gm.waitForFunction(() => !document.querySelector(".ahead[data-ahead]"));
    await gm.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") !== h, h0);
    assert.match(await gm.locator(".whatif [role=status]").innerText(), /now is star age 10 Gyr/);
    assert.equal(at, 10000);
    await shot(gm, "u4-lookahead-kept");
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`PASS ${name}: looked ahead to 40 Gyr without moving the main line; Tarn engulfed, white dwarf marked plausible; thrown away cleanly; kept to 10 Gyr with now moved`);
  }
} finally {
  server.kill();
}
