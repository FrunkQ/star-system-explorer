// Making and editing by hand (MK1) in a real browser: a sentence someone else (or an AI) wrote is opened, typed over and
// saved with the keyboard already in it; parts are added, moved and removed; what is broken stops Save and says where;
// a figure is read in its unit; nothing runs off a phone. Builds tests/ui/making/ (a made-up kind on the real maker,
// desk and command door) into a temporary folder. Usage: node tests/ui/making.e2e.mjs [chromium firefox] [--screens <dir>]
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { build } from "vite";
import { cli, collectErrors, launch, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const shot = shooter(screens, { settle: 300 });
const dir = mkdtempSync(join(tmpdir(), "making-"));
await build({ root: "tests/ui/making", base: "./", logLevel: "warn", configFile: false, plugins: [svelte({ configFile: false })], build: { outDir: dir, emptyOutDir: true, chunkSizeWarningLimit: 20000 } });
const server = await serve(dir);
try {
  for (const name of engines) {
    const browser = await launch(name);
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: screens ? 2 : 1 });
    const errors = collectErrors(page);
    await page.goto(`${server.base}index.html`);
    const drive = (c, a) => page.evaluate(([c, a]) => globalThis.bench.drive(c, a), [c, a]);
    const draft = () => page.evaluate(() => globalThis.bench.draft());
    const live = page.locator("[data-live]");
    const parts = page.locator("[data-maker] > [data-parts] > ol > li");
    const save = page.locator("[data-draft-save]");

    // The AI's sentence: one press opens it with the keyboard in it, and typing is on the live screen at once.
    assert.deepEqual(await drive("start_from", { kind: "recipe", thing: "fan.cook/soup" }), { status: "done" });
    await parts.nth(0).locator("[data-part-open]").click();
    await page.waitForFunction(() => document.activeElement?.tagName === "TEXTAREA");
    await shot(page, `${name}-1-words`);
    await page.keyboard.press("Control+A");
    await page.keyboard.type("Soup keeps.");
    assert.equal(await live.locator("p").first().innerText(), "Soup keeps.");
    assert.equal(await parts.nth(0).locator("[data-field-count]").innerText(), "11 of 120");
    // One press clears a sentence and leaves the keyboard there; that stops Save, and says so in the part.
    await parts.nth(0).locator("[data-field-clear]").click();
    assert.ok(await save.isDisabled());
    assert.equal(await parts.nth(0).locator(".fault").innerText(), "These words are empty");
    await page.keyboard.type("Soup keeps for a year.");
    assert.ok(await save.isEnabled());

    // Steps: each line shows its box at once; add, move, remove.
    await parts.nth(1).locator("[data-part-open]").click();
    const steps = parts.nth(1).locator("[data-parts] > ol > li");
    assert.equal(await steps.count(), 2);
    await parts.nth(1).locator("[data-parts] [data-part-add]").click();
    await steps.nth(2).locator("input").fill("Wash up");
    assert.equal(await parts.nth(1).locator("[data-parts] [data-part-add]").count(), 0, "Add goes at the most there may be");
    await steps.nth(2).locator("[data-part-up]").click();
    assert.deepEqual((await draft()).doc.blocks[1].steps, ["Boil the water", "Wash up", "Eat"]);
    await steps.nth(0).locator("[data-part-remove]").click();
    assert.deepEqual((await draft()).doc.blocks[1].steps, ["Wash up", "Eat"]);
    await page.locator("[data-draft-undo]").click();
    assert.equal((await draft()).doc.blocks[1].steps.length, 3);

    // What the app decides shows its mark; a figure typed in another unit is read; what cannot be read stays, with why.
    await parts.nth(2).locator("[data-part-open]").click();
    const mass = parts.nth(2).locator('[data-field="mass"]');
    assert.match(await mass.innerText(), /our guess/);
    await mass.locator("input").fill("2500 kg");
    await mass.locator("input").press("Tab");
    assert.equal((await draft()).doc.blocks[2].mass, 2.5);
    assert.match(await mass.innerText(), /yours/);
    await mass.locator("[data-field-auto]").click();
    assert.equal((await draft()).doc.blocks[2].mass, undefined);
    const when = parts.nth(2).locator('[data-field="when"]');
    await when.locator("input").fill("soonish");
    await when.locator("input").press("Tab");
    assert.equal(await when.locator(".why").innerText(), "Try 14 Aug 2031");
    assert.equal(await when.locator("input").inputValue(), "soonish");
    await when.locator("input").fill("Aug 14, 2031");
    await when.locator("input").press("Tab");
    assert.equal(await when.locator("input").inputValue(), "14 Aug 2031");
    await parts.nth(2).locator('[data-field="crewed"] input').check();
    await parts.nth(2).locator('[data-field="how"] select').selectOption("slow");
    assert.deepEqual((await draft()).doc.blocks[2], { block: "load", to: { world: "Mars" }, when: "2031-08-14", crewed: true, how: "slow" });
    await shot(page, `${name}-2-fields`);

    // Add offers the kinds; a broken part elsewhere is one line under the list, and a press opens it.
    await page.locator("[data-maker] > [data-parts] > [data-part-add]").click();
    await page.locator('[data-add-kind="load"]').click();
    assert.equal(await parts.count(), 4);
    assert.equal(await page.locator("[data-maker] > [data-parts] > [data-part-add]").count(), 0);
    await parts.nth(0).locator("[data-part-open]").click();
    assert.equal(await parts.nth(3).locator('[data-part-fault="broken"]').innerText(), "Fix");
    await shot(page, `${name}-3-broken`);
    await page.locator("[data-faults] button").click();
    await parts.nth(3).locator('[data-field="to.world"] select').selectOption("Moon");
    await save.click();
    await page.getByText("No draft open.").waitFor();
    assert.deepEqual(await page.locator("[data-yours] li").allInnerTexts(), ["Soup for long voyages"]);
    await drive("undo", {});
    assert.equal(await page.locator("[data-yours] li").count(), 0, "one Undo takes the whole save back");

    // Throwing a draft away asks once.
    await drive("make_new", { kind: "recipe" });
    await page.locator("[data-draft-drop]").click();
    assert.ok(await draft());
    await page.locator("[data-draft-drop-sure]").click();
    assert.equal(await draft(), null);

    await page.setViewportSize({ width: 390, height: 844 });
    await drive("start_from", { kind: "recipe", thing: "soup" });
    await parts.nth(1).locator("[data-part-open]").click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "something runs off a phone");
    await shot(page, `${name}-4-phone`);
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`ok making ${name}`);
  }
} finally {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
