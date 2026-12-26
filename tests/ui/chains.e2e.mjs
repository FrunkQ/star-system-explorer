// CT3 and CT4 in a real browser, on the Solar System (scripts/build-shell.sh first): a chain of the GM's own that
// starts only above a mass and below an oxygen level, and sets a fact of the world. It is made in the flow editor with
// the condition typed as a person would, says how many worlds it would start for, marks Earth's card with why, and
// taken away gives the kernel's value back. Then a shipped flow's start is changed and given back, and a world is redone.
// Usage: node tests/ui/chains.e2e.mjs [chromium] [--screens <dir>]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { cli, collectErrors, drive, launch, serve, settled, shooter, startAt } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 400 });

/** Adopt the draft, confirming the checks it moves, as a GM would. */
async function adopt(page) {
  const card = page.locator(".area-card");
  const button = card.getByRole("button", { name: "Adopt", exact: true });
  const moved = card.locator("section[aria-label='Checks it moves'] input[type=checkbox]:not(:checked)");
  const ready = () => page.waitForFunction(() => {
    const b = [...document.querySelectorAll(".area-card button")].find((x) => x.textContent.trim() === "Adopt");
    return b && (!b.disabled || document.querySelector(".area-card section[aria-label='Checks it moves'] input[type=checkbox]:not(:checked)"));
  }, null, { timeout: 60000 }).catch(async (e) => {
    throw new Error(`Adopt never opened: ${(await card.innerText()).replace(/\s+/g, " ").slice(0, 1500)}`, { cause: e });
  });
  await ready();
  while (await button.isDisabled()) {
    await moved.first().click();
    await ready();
  }
  await button.click();
  await page.waitForFunction(() => document.querySelector(".area-card [aria-label='Adopted changes'] > li"), null, { timeout: 60000 });
}

try {
  for (const name of engines) {
    const browser = await launch(name, { clock: true });
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
    const errors = collectErrors(gm);
    await startAt(gm, server.base, "sol");
    await gm.waitForFunction(() => document.querySelector(".place h1.title")?.textContent?.trim() === "The Solar System", null, { timeout: 60000 });
    await drive(gm, "desk", { desk: "build" });
    const root = (await gm.evaluate(() => JSON.stringify(globalThis.sse.where()))).match(/u:[^"/]+\/sys:sol/)[0];
    const EARTH = `${root}/body:earth`;
    await drive(gm, "select", { address: EARTH });
    const earth = gm.locator("section[aria-label='Earth']");
    await earth.waitFor({ timeout: 60000 });

    // Any flow runs for a real world, on what the kernel knows of it: Earth's year, not the sample's.
    await gm.locator("body").press("p");
    const editor = gm.locator("section[aria-label='Flow editor']");
    const pick = editor.locator("#flow-pick");
    await pick.selectOption("sse.base.orbit-basics");
    await editor.getByRole("button", { name: "Run now for this world" }).click();
    const chip = (kind) => editor.locator(`.chip.pub[data-kind='${kind}'] .val`);
    await gm.waitForFunction(() => /\d/.test(document.querySelector(".chip.pub[data-kind='orbit.period'] .val")?.textContent ?? ""), null, { timeout: 60000 });
    assert.match(await chip("orbit.period").innerText(), /^3\.156e\+7 s/);
    await shot(gm, "chains-run-now");

    // A chain of the GM's own that turns a world once a year, where it is heavy and its air is short of oxygen.
    await editor.locator("[data-make-own]").click();
    const form = editor.locator("form.starts-form");
    await form.locator("[data-chain-name]").fill("Stop the spin");
    await form.locator("[data-chain-starts]").selectOption("world.resolved");
    await form.locator("[data-chain-to]").selectOption("planet");
    const row = async (n, field, op, value) => {
      await form.locator("[data-condition-add]").click();
      const r = form.locator(`[data-condition-row='${n}']`);
      await r.locator("[data-condition-field]").fill(field);
      await r.locator("[data-condition-field]").blur();
      await r.locator("[data-condition-op]").selectOption({ label: op });
      await r.locator("[data-condition-value]").fill(value);
    };
    await row(0, "body.mass", "is above", "1e24");
    await row(1, "atmosphere.composition.o2", "is below", "25%");
    await form.locator("[data-chain-sets='period']").fill("body.rotation_period");
    const says = form.locator("[data-starts-preview]");
    await says.waitFor({ timeout: 60000 });
    assert.equal(await says.innerText(), "Starts for 1 of 8 here; sets sidereal rotation period on 1.");
    await shot(gm, "chains-condition");
    await form.locator("[data-chain-put]").click();
    await adopt(gm);
    await gm.locator("body").press("p");
    const mark = earth.locator("[data-set-by]");
    await mark.waitFor({ timeout: 60000 });
    assert.equal((await mark.innerText()).replace(/\s+/g, " "), "Sidereal rotation period: 365 d. Set by your chain stop the spin, because mass above 1e24 kg and share of oxygen in the air below 0.25. Without it, 23.9 h.");
    await mark.scrollIntoViewIfNeeded();
    await shot(gm, "chains-set-by");

    // Taken away, the mark goes with it.
    await gm.locator("body").press("p");
    await gm.locator(".area-card [aria-label='Adopted changes'] > li").last().getByRole("button", { name: "Withdraw" }).click();
    await gm.waitForFunction(() => !document.querySelector(".area-card [aria-label='Adopted changes'] > li"), null, { timeout: 60000 });
    await gm.locator("body").press("p");
    await mark.waitFor({ state: "detached", timeout: 60000 });

    // A shipped flow's start is changed, says so with what it shipped with, and is given back.
    await gm.locator("body").press("p");
    await pick.selectOption("sse.base.planet-heat");
    // It last ran at the campaign's date (the harness pins the page to 26 November 2026). A read that asked at the star's age once put it billions of years earlier.
    await gm.waitForFunction(() => /\d/.test(document.querySelector(".last")?.textContent ?? ""), null, { timeout: 60000 });
    assert.match(await editor.locator(".last").innerText(), /26 November 2026/);
    await editor.locator("[data-change-start]").click();
    const change = editor.locator("form.starts-form");
    await change.locator("[data-starts-preview]").waitFor({ timeout: 60000 });
    await shot(gm, "chains-shipped-start");
    await change.locator("[data-condition-add]").first().click();
    const last = change.locator("[data-condition-row]").last();
    await last.locator("[data-condition-field]").fill("body.mass");
    await last.locator("[data-condition-field]").blur();
    await last.locator("[data-condition-op]").selectOption({ label: "is above" });
    await last.locator("[data-condition-value]").fill("1e24");
    await change.locator("[data-chain-put]").click();
    await adopt(gm);
    const changed = editor.locator("[data-starts-changed]");
    await changed.waitFor({ timeout: 30000 });
    assert.match(await changed.innerText(), /Changed\. Shipped was/);
    await gm.locator(".area-card [aria-label='Adopted changes'] > li").last().getByRole("button", { name: "Withdraw" }).click();
    await changed.waitFor({ state: "detached", timeout: 60000 });

    // Redo this world: asked once more, then worked out from the start. The same facts give the same world.
    const hash = () => gm.getAttribute("[data-state-hash]", "data-state-hash");
    const h = await hash();
    await editor.locator("[data-redo]").click();
    await shot(gm, "chains-redo");
    await editor.locator("[data-redo-yes]").click();
    await settled(gm);
    assert.equal(await hash(), h, "nothing of the campaign changes");
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`chains e2e ${name}: ok`);
  }
} finally {
  server.kill();
}
