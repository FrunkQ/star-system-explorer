// The ship builder (CM14b, to the mock-up), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/ship-builder.e2e.mjs [--screens <dir>]
// Open the Solar System on the Edit desk; the Workshop lists "Ship builder". A catalogue ship opens as parts in 3D
// over the blueprint room; a tank made longer grows the delta-v; a part armed from the list shows glowing points, and
// pressing one clips it on; the shopping list for a plan shows its bars; Chart is the model side on; "What can it do?" asks
// the kernel; Example ships opens a blank build that a part starts. Phone width fits. Nothing is written.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { desk as chooseDesk, go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve } from "./harness.mjs";
import { trueOnly } from "./true.mjs";

trueOnly();

const { screens } = cli();
const server = await serve();
const base = server.base;

try {
  for (const [vp, viewport] of [["desk", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const browser = await chromium.launch();
    const gm = await (await browser.newContext({ viewport, deviceScaleFactor: screens ? 2 : 1 })).newPage();
    const errors = collectErrors(gm);
    const shot = async (n, sel = "[data-builder-screen]") => {
      if (!screens) return;
      mkdirSync(screens, { recursive: true });
      // A clipped page shot: an element shot waits for the 3D canvas to settle, which software drawing never reports.
      const box = await gm.locator(sel).first().boundingBox();
      await gm.screenshot({ path: `${screens}/${n}-${vp}.png`, ...(box ? { clip: box } : {}) });
    };
    const phone = vp === "phone";
    await startAt(gm, base, "sol");
    // The door is through once the chart shows the Solar System (the place line names it when it finishes); going to the
    // Workshop before then is undone when it does.
    await gm.waitForFunction(() => document.querySelector(".place")?.textContent?.includes("The Solar System"), null, { timeout: 60000 });
    await gm.waitForTimeout(500);
    // The system opens in True (first visit, alpha); software drawing of True starves the page in headless Chromium,
    // so the system is put on its Chart before going to the Workshop.
    const chart = gm.getByRole("button", { name: "Chart", exact: true }).first();
    await chart.waitFor({ timeout: 20000 });
    await chart.click();
    await gm.waitForFunction(() => [...document.querySelectorAll("button")].some((x) => x.textContent?.trim() === "Chart" && x.getAttribute("aria-pressed") === "true"), null, { timeout: 20000 });
    await gm.waitForTimeout(500);
    await chooseDesk(gm, "Edit");
    await go(gm, "ship-builder");
    const b = gm.locator("[data-builder-screen] [data-builder]");
    const model = b.locator("canvas[data-ship-model]");
    await b.locator("[data-totals]").waitFor({ timeout: 30000 });
    const hash0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
    const parts = async () => Number(await model.getAttribute("data-parts"));
    const sheet = async (which) => phone && (await b.locator(".phonebar button").nth(which === "palette" ? 0 : 1).click(), await gm.waitForTimeout(300));
    const done = async () => phone && (await b.locator("aside.open .sheetclose").click(), await gm.waitForTimeout(300));

    // The first catalogue ship opens as parts, drawn in 3D over the blueprint room.
    await gm.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts) >= 3, null, { timeout: 60000 }).catch(async (e) => {
      throw new Error(`the catalogue ship did not open as parts: ${(await gm.locator("[data-builder-screen]").innerText()).slice(0, 400)} ${errors.join(" | ")} (${e.message})`);
    });
    // Its tanks hold what the kernel's sheet says (the propellant read lands a moment after the parts).
    await gm.waitForFunction(() => Number(document.querySelector("[data-builder] [data-dv]")?.textContent?.replace(/[^0-9.]/g, "")) > 0, null, { timeout: 30000 });
    await gm.waitForTimeout(1500);
    await shot("catalogue");

    // A tank made longer (from the build tree): more tank room and more delta-v.
    const dv = async () => Number((await b.locator("[data-dv]").first().innerText()).replace(/[^0-9.]/g, ""));
    const dv0 = await dv();
    await sheet("inspector");
    await b.locator("[data-tab=tree]").click();
    await b.locator("[data-tree] button", { hasText: "tank" }).first().click();
    await b.locator("[data-length]").evaluate((el) => {
      el.value = String(Number(el.value) + 0.4);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await gm.waitForFunction((was) => Number(document.querySelector("[data-builder] [data-dv]").textContent.replace(/[^0-9.]/g, "")) > was, dv0);
    await done();

    // Arm a radiator panel: glowing points appear; press one and it clips on (found by its hover tip).
    const before = await parts();
    await sheet("palette");
    await b.locator('[data-palette-part="radiator-panel"]').click();
    await gm.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.markers) > 0);
    const r = await model.boundingBox();
    let at = null;
    for (let y = r.y + 50; y < r.y + r.height - 30 && !at; y += 12)
      for (let x = r.x + 12; x < r.x + r.width - 12 && !at; x += 12) {
        await gm.mouse.move(x, y);
        if (await b.locator(".tip").count()) at = [x, y];
      }
    assert.ok(at, "a glowing point answers the pointer");
    await gm.waitForTimeout(400);
    await shot("placing");
    await gm.mouse.click(at[0], at[1]);
    await gm.waitForFunction((n) => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts) > n, before);

    // The part is then slid along the hull and stood off it with its sliders, and the words say where it is.
    await sheet("inspector");
    await b.locator("[data-tab=tree]").click();
    await b.locator("[data-tree] button", { hasText: "radiator" }).last().click();
    const slide = (which, v) => b.locator(`[data-${which}]`).evaluate((el, v) => ((el.value = String(v)), el.dispatchEvent(new Event("input", { bubbles: true }))), v);
    const row = (which) => b.locator(`.row:has([data-${which}]) output`);
    await slide("along", 0.25);
    assert.equal((await row("along").innerText()).trim(), "25%");
    await slide("stand-off", Math.log1p(3));
    assert.match(await row("stand-off").innerText(), /^3(\.\d)? m/);
    await done();

    // How worn its hull looks: a slider beside the paint, as new to battered; the drawing keeps up.
    if (!phone) {
      const list = await b.locator("[data-tab][aria-selected=true]").getAttribute("data-tab");
      await b.locator("[data-tab=paint]").click();
      const wear = b.locator("[data-hull-wear]");
      assert.ok(Math.abs(Number(await wear.inputValue()) - 0.35) < 0.051, "a hull nobody has set is a little worn");
      await wear.fill("1");
      assert.equal(await wear.inputValue(), "1");
      await shot("battered");
      await b.locator(`[data-tab=${list}]`).click();
    }

    // A shopping list for a plan: bars that count down.
    await b.locator("[data-plan]").selectOption({ value: "this" });
    await b.locator("[data-budget=tanks]").waitFor();
    await shot("plan");

    // Chart: the model itself, side on (no flat drawing: a picture of a ship is its 3D model from one angle).
    await b.locator("[data-view=chart]").click();
    await gm.waitForFunction(() => document.querySelector("[data-builder] [data-view=chart]")?.getAttribute("aria-pressed") === "true");
    assert.equal(await b.locator(".plans svg").count(), 0, "no flat plans");
    await model.waitFor();
    await b.locator("[data-view='3d']").click();
    await model.waitFor();

    // What can it do? The kernel's verdicts at Earth, Mars and Venus.
    await b.locator("[data-what-can-it-do]").click();
    await Promise.race([b.locator("[data-can-do] li").first().waitFor({ timeout: 30000 }), b.locator("[data-ask-failed]").waitFor({ timeout: 30000 }).then(async () => assert.fail(await b.locator("[data-ask-failed]").innerText()))]);
    await shot("can-do");

    // Example ships assembled from parts (the mock-up's): Kestrel opens as its parts at once; its generic parts have no
    // mass yet, so its delta-v is said to need them and "What can it do?" waits for them.
    await b.locator(".pop .close").click();
    await b.locator("[data-example-ships]").click();
    await b.locator('[data-example-ship="kestrel"]').click();
    await gm.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts) >= 8);
    await b.locator("[data-needs-mass]").first().waitFor();
    assert.ok(await b.locator("[data-what-can-it-do]").isDisabled(), "no verdicts from masses that are not known");
    await gm.waitForTimeout(1200);
    await shot("example");
    // The light theme's builder follows the theme (light panels), and its stage is a blueprint: white lines on blue
    // (Alex, 29 Nov 01:34). The Night chart keeps the dark bench.
    const lum = (css) => { const m = css.match(/\d+(\.\d+)?/g).map(Number); return (0.3 * m[0] + 0.59 * m[1] + 0.11 * m[2]) / 255; };
    const looks = () => b.evaluate((el) => { const st = el.querySelector("[data-builder-stage]"); const cs = getComputedStyle(st); return { panel: getComputedStyle(el).backgroundColor, line: cs.getPropertyValue("--sse-bench-stage-line").trim(), stage: cs.getPropertyValue("--sse-bench-stage").trim() }; });
    const day = await looks();
    assert.ok(lum(day.panel) > 0.6, `light theme panels are light (${day.panel})`);
    assert.equal(day.line.toUpperCase(), "#EAF2FF", "white blueprint lines");
    if (!phone) {
      await more(gm, /Night chart/);
      await gm.waitForFunction(() => document.documentElement.dataset.theme === "night-chart");
      await gm.waitForTimeout(1200);
      const night = await looks();
      assert.ok(lum(night.panel) < 0.2, `night theme keeps the dark bench (${night.panel})`);
      await shot("example-night");
      await more(gm, /Night chart/);
      await gm.waitForFunction(() => document.documentElement.dataset.theme === "chart-room");
    }
    // Its tank's wall is weighed by the kernel's thin-wall flow, and the part says so (CM14c part 3).
    await sheet("part");
    await b.locator('[data-tab="tree"]').click();
    await b.locator("[data-tree] button", { hasText: "propellant tank" }).first().click();
    await b.locator("[data-mass-from]", { hasText: "wall from the thin-wall pressure block" }).waitFor();
    await shot("tank-mass");
    await done();

    // Cutaway: Wayfarer's bay and habitat open on this side, and its lander shows inside the bay.
    await b.locator("[data-example-ships]").click();
    await b.locator('[data-example-ship="wayfarer"]').click();
    await b.locator("[data-cutaway]").click();
    assert.equal(await b.locator("[data-cutaway]").getAttribute("aria-pressed"), "true");
    await gm.waitForTimeout(1200);
    await shot("cutaway");
    await b.locator("[data-cutaway]").click();

    // The ship broker (CM16 part 1): the sentence and three choices draw a ship up from parts, the planner's push and the
    // rocket equation over the builder's own masses, then the physics says where she can land. Past what the year's
    // engines can do, it says why and offers ways out, never a refusal.
    await b.locator("[data-broker]").click();
    await b.locator("[data-broker-sentence]").waitFor();
    await b.locator("[data-job-cargo]").fill("20");
    await b.locator("[data-job-crew]").fill("3");
    await b.locator("[data-job-from]").selectOption({ label: "Earth" });
    await b.locator("[data-job-to]").selectOption({ label: "Mars" });
    await b.locator("[data-job-year]").fill("1975");
    await b.locator("[data-draw-up]").click();
    await Promise.race([b.locator("[data-broker-said]").waitFor({ timeout: 60000 }), b.locator("[data-broker-no]").waitFor({ timeout: 60000 }).then(async () => assert.fail(await b.locator("[data-broker-no]").innerText()))]);
    await b.locator("[data-broker-verdict] li").first().waitFor({ timeout: 30000 });
    assert.match(await b.locator("[data-broker-said]").innerText(), /RL10A-3/);
    assert.ok(Number(await model.getAttribute("data-parts")) >= 5, "she is drawn from parts");
    assert.ok(!(await b.locator("[data-what-can-it-do]").isDisabled()), "every part of hers has a mass");
    await gm.waitForTimeout(1200);
    await shot("broker");
    await b.locator("[data-job-cargo]").fill("100000");
    await b.locator("[data-draw-up]").click();
    await b.locator("[data-broker-no]").waitFor({ timeout: 60000 });
    assert.ok((await b.locator("[data-way-out]").count()) >= 2, "ways out offered");
    await shot("broker-no");
    await b.locator("[data-job-cargo]").fill("20");
    await b.locator("[data-build-myself]").click();
    await b.locator("[data-budget=tanks]").waitFor({ timeout: 60000 });
    await shot("broker-budgets");

    // Example ships: a blank build, then a part starts it.
    await b.locator("[data-example-ships]").click();
    await b.locator('[data-catalogue-ship=""]').click();
    const blank = gm.locator("[data-builder-screen] [data-builder]");
    await sheet("palette");
    await blank.locator('[data-palette-part="habitat-4m"]').click();
    await gm.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts) === 1);

    // A laser turret clipped on the can's hull, for the Fit out tab's weapons.
    if (phone && (await b.locator("aside.open").count())) await done();
    await sheet("palette");
    await blank.locator('[data-palette-part="laser-turret"]').click();
    await gm.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.markers) > 0);
    {
      const box = await model.boundingBox();
      let hit = null;
      for (let y = box.y + 50; y < box.y + box.height - 30 && !hit; y += 12)
        for (let x = box.x + 12; x < box.x + box.width - 12 && !hit; x += 12) {
          await gm.mouse.move(x, y);
          if (await b.locator(".tip").count()) hit = [x, y];
        }
      assert.ok(hit, "a point on the can's hull answers the pointer");
      await gm.mouse.click(hit[0], hit[1]);
      await gm.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts) === 2);
    }

    // Fit out (Alex 29 Nov 02:17): crew and their couches, shielding by g/cm2 weighed over the crew room's shell, the
    // sensors fitted, and the weapon's range against a ship like this one from the kernel.
    if (phone && (await b.locator("aside.open").count())) await done();
    await sheet("inspector");
    await blank.locator("[data-tab=fit]").click();
    await blank.locator("[data-fit-crew-count]").fill("3");
    await blank.locator('[data-fitting="liquid-couch"]').fill("2");
    assert.match(await blank.locator("[data-fit-short]").innerText(), /^1 of the crew has no seat/);
    await blank.locator("[data-shield]").fill("10");
    // The 4 m can's shell is 40 pi m2; 10 g/cm2 over it is 12.6 t (the kernel's ship_sums, answered after the edit).
    await blank.locator("[data-shield-said]").getByText(/^12\.6 t of shielding: 10 g\/cm2/).waitFor({ timeout: 20000 });
    await gm.waitForFunction(() => /in range out to/.test(document.querySelector("[data-builder] [data-fit-weapons] [data-weapon]")?.textContent ?? ""), null, { timeout: 30000 }).catch(async (e) => {
      throw new Error(`no range for the laser: ${await blank.locator("[data-fit-weapons]").innerText()} (${e.message})`);
    });
    await shot("fit-out");
    await blank.locator("[data-fit-weapons]").scrollIntoViewIfNeeded();
    await shot("fit-out-weapons");
    await done();

    if (phone) {
      const wide = await gm.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      assert.ok(!wide, "no sideways scroll on a phone");
    }
    assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "nothing written");

    // A postcard of a kept design (push to the store: a ship pack's picture comes from the one camera). Keep the build,
    // take a postcard from the build camera, and the wall draws its front live: the ship builder off screen.
    if (!phone) {
      await b.locator("[data-keep-build]").click();
      await gm.locator("[data-builder-screen] .note", { hasText: "is kept as a design" }).waitFor({ timeout: 30000 });
      await gm.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts) >= 1, null, { timeout: 60000 });
      await gm.waitForTimeout(1500);
      await b.locator("[data-take-postcard]:not([disabled])").click();
      const drawn = gm.locator("[data-postcard-drawn]");
      await Promise.race([drawn.waitFor({ timeout: 90000 }), gm.locator("[data-postcard-why]").waitFor({ timeout: 90000 })]);
      if (!(await drawn.count())) throw new Error(`the ship's postcard was not drawn: ${await gm.locator("[data-postcard-why]").innerText()}`);
      await shot("postcard", "[data-postcard-drawn]");
      // Something of the ship is on it: not one flat colour.
      const spread = await drawn.evaluate((c) => {
        const s = document.createElement("canvas");
        s.width = 32;
        s.height = 32;
        const x = s.getContext("2d");
        x.drawImage(c, 0, 0, 32, 32);
        const d = x.getImageData(0, 0, 32, 32).data;
        let lo = 765, hi = 0;
        for (let i = 0; i < d.length; i += 4) {
          const v = d[i] + d[i + 1] + d[i + 2];
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
        return hi - lo;
      });
      assert.ok(spread > 60, `the postcard shows the ship, not a flat colour (spread ${spread})`);
    }
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`ship builder ok (${vp})`);
  }
} finally {
  server.kill();
}
