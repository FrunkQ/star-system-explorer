// V13 part 2 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/adopt.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Grow a system and add it to the campaign: the state hash moves, the chart
// switches to it, read back from the universe, with the same worlds as the
// preview. Add the sample V3 save too, look ahead on it and keep with "move
// now": the star read back is the one looked ahead to, once the page is at rest. Back to Kestrel Reach,
// Tarn is on the chart again. Adding the same system twice is refused.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, settled, startAt, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);

/** The page settled and the campaign's state the same for two seconds together. */
async function atRest(page) {
  const read = () => page.locator("[data-state-hash]").getAttribute("data-state-hash");
  let was = null;
  let since = Date.now();
  for (const end = since + 60000; Date.now() < end; ) {
    await settled(page);
    const h = await read();
    if (h !== was) (was = h), (since = Date.now());
    else if (Date.now() - since >= 2000) return;
    await page.waitForTimeout(100);
  }
  throw new Error("the campaign's state kept changing for a minute");
}

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(gm, errors);
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    const hash = () => gm.locator("[data-state-hash]").getAttribute("data-state-hash");
    const onChart = () => gm.getByLabel("System on the chart");
    const h0 = await hash();
    const open = async () => {
      await more(gm, "Make a system");
      return gm.getByRole("dialog", { name: "Make a system" });
    };

    // Grow and add.
    let dlg = await open();
    await dlg.getByRole("tab", { name: "Grow a new system" }).click();
    await dlg.getByLabel("Seed").fill("first light");
    await dlg.getByRole("button", { name: "Grow it" }).click();
    const result = dlg.getByLabel("Formation result");
    await result.waitFor({ timeout: 20000 });
    // The chart opens on the primary's frame: its worlds, not those a companion star holds in its own (BX6).
    const worlds = Number(await result.getAttribute("data-main-worlds"));
    assert.ok(worlds > 0);
    await shot(gm, "v13-adopt-preview");
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    await gm.waitForFunction(() => document.querySelector("[aria-label='System on the chart']")?.getAttribute("data-viewing")?.includes("sys:@first-light"), null, { timeout: 15000 });
    assert.notEqual(await hash(), h0, "adopting writes history");
    await gm.locator(".area-chart .body").first().waitFor();
    // Wait for the worlds to render (the star alone satisfies the first wait), then count them.
    await gm.waitForFunction((n) => document.querySelectorAll('.area-chart .body[aria-label^="World"]').length === n, worlds, { timeout: 15000 }).catch(() => {});
    assert.equal(await gm.locator('.area-chart .body[aria-label^="World"]').count(), worlds, "the same worlds, read back from the universe");
    // The kicker gives way whole on a narrow bar (its words stay in its title and text), so read its text, not what is painted.
    assert.match(await gm.locator("header .kicker").textContent(), /In the campaign/i);
    assert.match(await gm.locator(".ruler-side [role=status]").innerText(), /Added Seed "first light" to the campaign/);
    await shot(gm, "v13-adopted-grown");

    // The same system again is refused.
    dlg = await open();
    await dlg.getByRole("tab", { name: "Grow a new system" }).click();
    await dlg.getByLabel("Seed").fill("first light");
    await dlg.getByRole("button", { name: "Grow it" }).click();
    await dlg.getByLabel("Formation result").waitFor({ timeout: 20000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    await dlg.getByRole("alert").waitFor({ timeout: 8000 });
    assert.match(await dlg.getByRole("alert").innerText(), /already in the campaign/);

    // A system whose giants stirred its belts has an Oort cloud, drawn as a sphere round it, not a ring in its plane.
    await dlg.getByRole("textbox", { name: "Seed" }).fill("cold harbour");
    await dlg.getByRole("button", { name: "Grow it" }).click();
    await dlg.locator("[data-shape=sphere]").first().waitFor({ timeout: 20000 });
    assert.ok((await dlg.locator("text.band").allTextContents()).some((t) => /Oort cloud/i.test(t)), "the Oort cloud is named on the chart");

    // The sample V3 save.
    await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
    await dlg.getByRole("button", { name: "Try a sample save" }).click();
    await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    await gm.waitForFunction(() => document.querySelector("[aria-label='System on the chart']")?.getAttribute("data-viewing")?.endsWith("sys:@sn-sol"), null, { timeout: 15000 });
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().waitFor({ timeout: 8000 });
    await gm.waitForFunction(() => document.querySelectorAll("[aria-label='System on the chart'] option").length === 3, null, { timeout: 15000 }).catch(() => {});
    assert.equal(await onChart().locator("option").count(), 3);
    assert.equal(await gm.locator("header h1").innerText(), "Sol (sample)", "the sample save says it is a sample, not the real Sol");

    // Look ahead on Sol with the kernel's own spec; keep and move now: the Sun read back has aged.
    const sunLum = async () => {
      await gm.locator('.area-chart .body[aria-label^="Sun"]').first().dispatchEvent("pointerdown");
      const t = await gm.locator(".area-card").innerText();
      // Its own line, "LUMINOSITY · derived … 1.76 Suns", never the sentence that ends "the Sun's luminosity" (the next
      // number there is the mass). A measured Sun has no such line: it is 1 Sun.
      return Number(/LUMINOSITY\s*·[^\d]*([\d.]+)/i.exec(t)?.[1] ?? "1");
    };
    const l0 = await sunLum();
    await gm.getByRole("button", { name: "Look ahead…" }).click();
    const panel = gm.getByRole("group", { name: "Look ahead" });
    assert.match(await panel.innerText(), /as the universe holds it/);
    await panel.getByLabel("Target age in Gyr").fill("10");
    await panel.getByRole("button", { name: "Look ahead" }).click();
    await gm.waitForSelector(".ahead[data-ahead=open]", { timeout: 30000 });
    const scrub = panel.getByLabel("Age shown");
    const max = Number(await scrub.getAttribute("max"));
    await scrub.fill(String(max));
    const h1 = await hash();
    // The Sun as the look ahead shows it at that age: what it must be once kept.
    const lAhead = await sunLum();
    assert.ok(lAhead > l0 * 1.2, `the Sun looked ahead to: ${l0} -> ${lAhead}`);
    // On Explore a look-ahead is only looked at; keeping is a Build act (three desks design 7.1): "Keep on Edit…"
    // switches desk with the look-ahead still open, and Build offers the keeps.
    assert.equal(await panel.getByRole("button", { name: /^Keep and move now/ }).count(), 0, "no keeps on Explore");
    await panel.getByRole("button", { name: "Keep on Edit…" }).click();
    await gm.waitForFunction(() => document.querySelector('[role=group][aria-label="Desk"] button[aria-pressed="true"]')?.textContent?.trim() === "Edit");
    assert.equal(await gm.locator(".ahead").getAttribute("data-ahead"), "open", "the look-ahead is still open on Edit");
    await panel.getByRole("button", { name: /^Keep and move now/ }).click();
    await gm.waitForSelector(".ahead:not([data-ahead])", { timeout: 15000 });
    await gm.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") !== h, h1);
    assert.match(await gm.locator(".ruler-side [role=status]").innerText(), /written back/);
    // Read once the campaign has come to rest: the kernel is told the clock's new date a moment after the keep, and the
    // Sun read before that hid one aged twice over (a white dwarf, 27 Dec 2026).
    await atRest(gm);
    const l1 = await sunLum();
    assert.ok(Math.abs(l1 / lAhead - 1) < 0.02, `the Sun kept is the Sun looked ahead to: ${lAhead} -> ${l1} (${l0} before)`);
    const card = await gm.locator(".area-card").innerText();
    assert.match(card, /aged by a kept look-ahead/);
    assert.match(card, /LUMINOSITY\s*·\s*DERIVED/i, "a written-back value is marked derived, by the kernel's evidence");
    assert.doesNotMatch(card, /LUMINOSITY\s*·\s*SET/i);
    await shot(gm, "v13-adopted-aged");

    // Back to the campaign's own system.
    await onChart().selectOption("");
    await gm.locator('.area-chart .body[aria-label^="Tarn"]').first().waitFor({ timeout: 8000 });

    await browser.close();
    assert.deepEqual(errors, [], `${name}: page errors`);
    console.log(`adopt e2e ${name}: ok (${worlds} worlds adopted; Sun luminosity ${l0} -> ${l1})`);
  }
} finally {
  server.kill();
}
