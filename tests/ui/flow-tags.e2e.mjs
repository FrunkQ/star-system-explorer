// A flow's own tag block in a real browser, on the Solar System (scripts/build-shell.sh first). A GM copies a shipped
// flow, adds a block that tags worlds by one of its values, adopts it, and finds the tag on Earth's card with which flow
// put it there. The limit is then changed in the flow, as any number is, and the tag goes.
// Usage: node tests/ui/flow-tags.e2e.mjs [chromium] [--screens <dir>]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { cli, collectErrors, drive, launch, serve, shooter, startAt } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 400 });

/** Adopt the draft; `n` changes are then adopted. */
async function adopt(page, n) {
  await page.locator(".area-card").getByRole("button", { name: "Adopt", exact: true }).click({ timeout: 60000 });
  await page.waitForFunction((n) => document.querySelectorAll(".area-card [aria-label='Adopted changes'] > li").length === n, n, { timeout: 60000 });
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
    await drive(gm, "select", { address: `${root}/body:earth` });
    const earth = gm.locator("section[aria-label='Earth']");
    await earth.waitFor({ timeout: 60000 });

    // A chain of the GM's own, copied from a shipped one.
    await gm.locator("body").press("p");
    const editor = gm.locator("section[aria-label='Flow editor']");
    await editor.locator("#flow-pick").selectOption("sse.base.orbit-basics");
    await editor.locator("[data-make-own]").click();
    const form = editor.locator("form.starts-form");
    await form.locator("[data-chain-name]").fill("Long years");
    await form.locator("[data-chain-starts]").selectOption("world.resolved");
    await form.locator("[data-chain-to]").selectOption("planet");
    await form.locator("[data-chain-put]").click();
    await adopt(gm, 1);

    // Its tag block: on while the year is above 3e7 seconds.
    await editor.locator("#flow-pick").selectOption("local.long-years");
    await editor.locator("[data-tag-block]").click();
    const tag = editor.locator("form.tag-form");
    await tag.locator("[data-flow-tag-name]").fill("Long year");
    await tag.locator("[data-flow-tag-from]").selectOption({ label: "period" });
    await tag.locator("[data-flow-tag-above]").fill("3e7");
    await shot(gm, "flow-tag-form");
    await tag.locator("[data-flow-tag-put]").click();
    await adopt(gm, 2);
    const block = editor.locator("[data-flow-tag='long-year']");
    await block.waitFor({ timeout: 30000 });
    assert.match(await block.innerText(), /Add tag: Long year/);
    await block.locator("button").first().click();
    await shot(gm, "flow-tag-block");

    // On Earth's card, with the flow that put it there.
    await gm.locator("body").press("p");
    const chip = earth.locator("[data-tag='long-year']");
    await chip.waitFor({ timeout: 60000 });
    assert.equal(await chip.getAttribute("data-by"), "flow");
    await chip.click();
    const why = earth.locator("[data-tag-why]");
    assert.match((await why.innerText()).replace(/\s+/g, " "), /^Found by the flow long years, for 26 November 2026\. Here, period: (365 days|1(\.0+)? (yr|years?)).*Open the flow$/);
    await why.scrollIntoViewIfNeeded();
    await shot(gm, "flow-tag-card");

    // The limit is a number of the flow: raised above a year, the tag goes.
    await why.locator("[data-tag-flow]").click();
    const limit = editor.locator("[data-flow-tag='long-year'] .param input");
    await limit.fill("4e7");
    await limit.press("Enter");
    await adopt(gm, 3);
    await gm.locator("body").press("p");
    await chip.waitFor({ state: "detached", timeout: 60000 });
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`flow tags e2e ${name}: ok`);
  }
} finally {
  server.kill();
}
