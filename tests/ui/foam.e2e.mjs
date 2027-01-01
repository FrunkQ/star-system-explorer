// V9 foam map in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/foam.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The Filament level grows a slice of the web from the universe's seed
// through the kernel's web_slice: drawn on a canvas in the one frame (UF2),
// all four environments present, with a ledger in the card. Chart turned is
// the old 3D cube; True glows; the HUD's grid and lenses. An early time on the
// frame's time bar has less contrast than today; Run goes on to today; the
// environment shading and another slice size redraw. The Web level is the
// whole web round home. Night chart changes the canvas ground. Phone (no
// sideways scroll) too.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { cameraBox, go, level, more, view } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
    collectErrors(gm, errors);
    // The place line hears where the view is (sse:place).
    await gm.addInitScript(() => {
      window.__places = [];
      document.addEventListener("sse:place", (e) => window.__places.push(e.detail));
    });
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(gm, "web");
    await gm.waitForSelector(".foam[data-web^='200:']", { timeout: 60000 });
    assert.deepEqual(await gm.evaluate(() => window.__places.at(-1)), { scale: "web", id: "web:200", name: "The cosmic web, 200 Mpc across" }, "the web map says where it is");
    const foam = gm.locator(".foam");
    assert.match(await foam.locator("[data-lede]").innerText(), /^Today/);
    const share = async (k) => Number((await foam.locator(`[data-env=${k}] dd`).innerText()).replace("%", ""));
    const all = [await share("void"), await share("sheet"), await share("filament"), await share("knot")];
    assert.ok(Math.abs(all.reduce((a, b) => a + b, 0) - 100) <= 3 && all.every((x) => x > 0), `every environment present (${all})`);
    const corner = () => gm.evaluate(() => { const c = document.querySelector("[data-foam]"); const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i]; return { first: [d[0], d[1], d[2]], mean: sum / (d.length / 4) }; });
    const light = await corner();
    assert.ok(light.mean > 0 && light.mean < 255, "something drawn");
    const today = Number(await foam.locator("[data-contrast]").innerText());
    await shot(gm, "v9-foam");

    // The one frame (UF2): the slice fills the picture, the words line says what it is, the scale bar is in megaparsecs,
    // and Chart has three styles, no 3D.
    assert.match(await gm.locator("[data-frame-words]").innerText(), /^Today \(redshift 0\): a slice of the cosmic web, 200 megaparsecs across/);
    assert.match(await gm.locator(".scale-at").innerText(), /megaparsecs/);
    await gm.locator('[data-frame-chip="View style"]').click();
    const styles = await gm.locator('[data-chip-tray] [role="group"] button').evaluateAll((bs) => bs.map((b) => b.textContent.trim()));
    assert.equal(styles.length, 3, `three styles, the same at every level (18.9): ${styles}`);
    assert.deepEqual(styles.slice(0, 2), ["Chart 2D", "True"]);
    assert.match(styles[2], /^Wireframe/);
    await gm.keyboard.press("Escape");
    // HUD Grid and scale rings: the grid on the slice.
    await view(gm, "HUD", "Names and lines");
    await foam.locator("[data-hud-grid]").waitFor({ timeout: 10000 });
    await view(gm, "HUD", "Off");
    await foam.locator("[data-hud-grid]").waitFor({ state: "detached" });

    // V9w: turned, Chart is the cube of the web (the old 3D, folded into Chart: 18.10); True glows. Voids fill most of
    // the space and hold much less of the matter.
    await foam.locator("[data-extent='100']").click();
    await gm.waitForSelector(".foam[data-web^='100:']", { timeout: 60000 });
    await view(gm, "Seen from", "Tilted");
    await gm.waitForSelector("[data-web-3d][data-tier='gpu'], [data-web-3d][data-tier='canvas']", { timeout: 90000 });
    assert.equal(await gm.locator("[data-frame-chips]").getAttribute("data-style"), "chart", "the turned cube is Chart");
    const cubeShare = (k, w) => foam.locator(`[data-env=${k}]`).getAttribute(`data-${w}`).then(Number);
    const vs = await cubeShare("void", "space");
    const vm = await cubeShare("void", "matter");
    assert.ok(vs > 0.6 && vs < 0.95, `voids fill most of the cube (${vs})`);
    assert.ok(vm < vs - 0.1, `voids hold less of the matter than of the space (${vm} < ${vs})`);
    assert.ok(Number(await gm.locator("[data-web-3d]").getAttribute("data-parcels")) > 20000, "the cube's parcels are drawn");
    await gm.locator("[data-web-3d] [data-spin]").click();
    // V9w3: the turned chart marks the big galaxies, groups and clusters once the cube's galaxies are read.
    await gm.waitForFunction(() => Number(document.querySelector("[data-web-3d]")?.getAttribute("data-marks") ?? 0) > 50, null, { timeout: 90000 });
    await gm.waitForTimeout(500);
    await shot(gm, "v9w-web-3d");
    if (TRUE) {
      await view(gm, "View style", "True");
      await gm.waitForSelector("[data-web-3d][data-look='true']");
      // V9w6: True opens on dark matter and gas, with far finer strands, haloes on them; Visible gives the web's light.
      if ((await gm.locator("[data-web-3d]").getAttribute("data-tier")) === "gpu") {
        await gm.waitForSelector("[data-web-3d][data-lens='dark-matter']", { timeout: 60000 });
        // V9w8: coarse strands are drawn first, and the fine ones take their place once they are read.
        await gm.waitForFunction(() => Number(document.querySelector("[data-web-3d]")?.getAttribute("data-strands") ?? 0) > 500000, null, { timeout: 90000 });
        await gm.waitForFunction(() => Number(document.querySelector("[data-web-3d]")?.getAttribute("data-strand-haloes") ?? 0) > 1000, null, { timeout: 90000 });
        await gm.locator("[data-web-3d] [data-chart-notes-open]").click();
        assert.match(await gm.locator("[data-web-3d] .note.open").innerText(), /neither gives light a camera could take/);
        await gm.locator("[data-web-3d] [data-chart-notes-open]").click();
        await gm.waitForTimeout(500);
        await shot(gm, "v9w6-dark-matter-and-gas");
        // Slide along the web (Shift and drag): the strands and haloes there are read, and one press goes back.
        const box = await gm.locator("[data-web-3d]").boundingBox();
        const [mx, my] = [box.x + box.width * 0.45, box.y + box.height * 0.5];
        const centre = (home) => gm.waitForFunction((h) => (document.querySelector("[data-web-3d]")?.getAttribute("data-strand-centre") === "0,0,0") === h, home, { timeout: 90000 });
        await centre(true);
        await gm.keyboard.down("Shift");
        await gm.mouse.move(mx, my);
        await gm.mouse.down();
        await gm.mouse.move(mx - 300, my, { steps: 4 });
        await gm.mouse.up();
        await gm.keyboard.up("Shift");
        await centre(false);
        assert.ok(Number(await gm.locator("[data-web-3d]").getAttribute("data-strand-haloes")) > 1000, "the haloes there are drawn with its strands");
        await gm.waitForTimeout(500);
        await shot(gm, "v9w6-slid-along");
        await gm.locator("[data-web-home]").click();
        await centre(true);
        // V9w7: Life marks where planets are likelier to last; one of the likeliest is picked and made home, and the
        // way to it from where the visit came in is drawn along the strands.
        await view(gm, "HUD", "Names and lines");
        await (await cameraBox(gm, "hud")).locator("[data-hud-element='life']").check();
        await gm.keyboard.press("Escape");
        await gm.waitForSelector("[data-web-3d][data-web-life='yes']", { timeout: 30000 });
        assert.equal(await gm.locator("[data-web-3d]").getAttribute("data-lens"), "dark-matter", "Life is marked on the strands, not in their place");
        await foam.locator("[data-web-likeliest] button").first().click();
        const safe = parseFloat(await foam.locator("[data-web-galaxy] [data-safe-share]").innerText()) / 100;
        assert.ok(safe > 0.5 && safe <= 1, `a likely galaxy's planets are mostly safe (${safe})`);
        await gm.waitForSelector("[data-web-ring='chosen']");
        assert.equal(await foam.locator("[data-make-home]").count(), 0, "a home is chosen on the Edit desk only");
        await gm.getByRole("button", { name: "Edit", exact: true }).click();
        await foam.locator("[data-make-home]").click();
        await foam.locator("[data-is-home]").waitFor({ timeout: 30000 });
        await gm.waitForSelector("[data-web-ring='home']", { timeout: 30000 });
        if ((await foam.locator("[data-web-way]").getAttribute("data-web-way")) === "yes") {
          const points = Number(await gm.locator("[data-web-route]").getAttribute("data-web-route"));
          assert.ok(points >= 8 && points <= 40, `the way home has ${points} points`);
        } else assert.match(await foam.locator("[data-web-way]").innerText(), /too near/);
        await gm.waitForTimeout(500);
        await shot(gm, "v9w7-home-and-the-way");
        // GZM2: the Grand Zoom from here flies along that way to home before it zooms: the way still to go runs out.
        if ((await foam.locator("[data-web-way]").getAttribute("data-web-way")) === "yes") {
          await more(gm, "Grand Zoom");
          await gm.waitForFunction(() => document.querySelector("[data-journey-go]")?.textContent.trim() === "Zoom in", null, { timeout: 180000 });
          assert.match(await gm.locator("[data-journey-caption]").innerText(), /fly along the strands to/);
          assert.match(await gm.locator("[data-journey-mark]").innerText(), /light years to go/);
          await gm.keyboard.press("Space");
          await gm.waitForFunction(() => document.querySelector("[data-journey-rung='web']") && !/to go/.test(document.querySelector("[data-journey-mark]")?.textContent ?? "to go"), null, { timeout: 120000 });
          await gm.locator("[data-journey-leave]").click();
          await gm.locator("[data-journey-player]").waitFor({ state: "detached" });
        }
        await gm.getByRole("button", { name: "Explore", exact: true }).click();
        await (await cameraBox(gm, "hud")).locator("[data-hud-element='life']").uncheck();
        await gm.keyboard.press("Escape");
        await gm.waitForSelector("[data-web-3d][data-web-life='yes']", { state: "detached", timeout: 30000 });
        await view(gm, "HUD", "Off");
      }
      await view(gm, "Lens", "Visible");
      await gm.waitForSelector("[data-web-3d]:not([data-lens='dark-matter'])", { timeout: 30000 });
      // Light from haloes: True shines by the cube's galaxies once they are read.
      await gm.waitForFunction(() => Number(document.querySelector("[data-web-3d]")?.getAttribute("data-galaxies") ?? 0) > 1000, null, { timeout: 90000 });
      await gm.locator("[data-web-3d] [data-chart-notes-open]").click();
      assert.match(await gm.locator("[data-web-3d] .note.open").innerText(), /galaxies, the haloes above/);
      // V9w4: on the GPU the web glows by its own light in real units, and the camera meters it: absurdly dim (the
      // darkest night sky on Earth is about 1.7e-4 cd/m²), so the note gives the shutter it would take.
      if ((await gm.locator("[data-web-3d]").getAttribute("data-tier")) === "gpu") {
        await gm.waitForFunction(() => Number(document.querySelector("[data-web-3d]")?.getAttribute("data-meter-cd") ?? 0) > 0, null, { timeout: 30000 });
        const cd = Number(await gm.locator("[data-web-3d]").getAttribute("data-meter-cd"));
        assert.ok(cd > 1e-13 && cd < 1e-6, `the web's light is far under the night sky (${cd} cd/m²)`);
        assert.match(await gm.locator("[data-web-3d] .note.open").innerText(), /would need a shutter of [\d.,]+ (years|million years|days)/);
      }
      await gm.locator("[data-web-3d] [data-chart-notes-open]").click();
      await gm.waitForTimeout(500);
      await shot(gm, "v9w-web-true");
      await view(gm, "HUD", "Names and lines");
      await gm.waitForTimeout(300);
      await shot(gm, "v9w-web-true-hud");
      // V9w5: the web's lenses, HUD elements on the light (renderer web-lenses.ts). With the HUD on, Structures (ticked
      // from the start) colours the light by where its matter is and marks the groups and clusters; Life, once ticked,
      // brightens where planets could host life.
      if ((await gm.locator("[data-web-3d]").getAttribute("data-tier")) === "gpu") {
        await gm.waitForSelector("[data-web-3d][data-lens='structure']", { timeout: 30000 });
        assert.ok(Number(await gm.locator("[data-web-3d]").getAttribute("data-lens-marks")) > 0, "groups and clusters are marked");
        const box = await cameraBox(gm, "hud");
        await box.locator("[data-hud-element='life']").check();
        await gm.keyboard.press("Escape");
        await gm.waitForSelector("[data-web-3d][data-lens='life']", { timeout: 30000 });
        await gm.waitForTimeout(500);
        await shot(gm, "v9w-web-true-life");
        await (await cameraBox(gm, "hud")).locator("[data-hud-element='life']").uncheck();
        await gm.keyboard.press("Escape");
        await gm.waitForSelector("[data-web-3d][data-lens='structure']", { timeout: 30000 });
      }
      await view(gm, "HUD", "Off");
      await gm.waitForSelector("[data-web-3d]:not([data-lens])");
      await view(gm, "View style", "Chart");
    }
    await view(gm, "Seen from", "Above");
    await gm.waitForSelector("[data-web-3d]", { state: "detached" });
    await foam.locator("[data-extent='200']").click();
    await gm.waitForSelector(".foam[data-web^='200:']", { timeout: 60000 });

    // Early, on the frame's time bar: less contrast.
    await gm.locator("[data-frame-date]").fill("1");
    await gm.locator("[data-frame-date]").press("Enter");
    await gm.waitForFunction(() => /after the Big Bang/.test(document.querySelector(".foam [data-lede]")?.textContent ?? ""), null, { timeout: 60000 });
    const early = Number(await foam.locator("[data-contrast]").innerText());
    assert.ok(early < today, `the foam sharpens with time (${early} then, ${today} now)`);
    // Jog lands on the next of the web's steps.
    await gm.locator('[data-jog="on"]').click();
    await gm.waitForFunction(() => document.querySelector("[data-frame-time]")?.getAttribute("data-at") === "1.5", null, { timeout: 60000 });
    // Scale (Alex, 23 Nov): Real draws the young web at its physical size then, shrunk by the scale factor.
    await view(gm, "Scale", "Real");
    await foam.locator("[data-scale-bar=real]").waitFor();
    await shot(gm, "v9-foam-real-early");
    await view(gm, "Scale", "Readable");
    await foam.locator("[data-scale-bar=readable]").waitFor();
    // Run on to today.
    await gm.locator("[data-run]").click();
    await gm.waitForFunction(() => /^Today/.test(document.querySelector(".foam [data-lede]")?.textContent?.trim() ?? ""), null, { timeout: 120000 });
    // Environment shading and another size.
    await foam.locator("[data-show=environment]").click();
    await foam.locator("[data-extent='100']").click();
    await gm.waitForSelector(".foam[data-web^='100:']", { timeout: 60000 });
    assert.equal(await gm.evaluate(() => window.__places.at(-1).id), "web:100");
    await shot(gm, "v9-foam-environment");

    await more(gm, "Night chart");
    await gm.waitForTimeout(400);
    const dark = await corner();
    assert.ok(dark.mean < light.mean, `night chart redraws the ground darker (${dark.mean} < ${light.mean})`);
    await foam.locator("[data-show=density]").click();
    await gm.waitForTimeout(300);
    await shot(gm, "v9-foam-night");

    // The Web level (UF2): the whole web round home, the same slice and cube reads at the coarsest detail.
    await level(gm, "web");
    await gm.waitForSelector(".foam[data-web-level='web'][data-web^='500:']", { timeout: 90000 });
    assert.equal(await gm.evaluate(() => window.__places.at(-1).id), "web:500");
    assert.equal((await gm.locator("nav.place h1").innerText()).trim(), "All strands");
    assert.equal(await foam.locator("[data-extent]").count(), 0, "the whole web has one size");
    await gm.locator('[data-level-open]').click();
    const slices = gm.locator('[data-level-list="web"] [data-level-thing^="slice:"]');
    assert.equal(await slices.count(), 3, "its list holds the Filament level's slices");
    await gm.keyboard.press("Escape");
    await shot(gm, "uf2-web-level");

    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
    collectErrors(phone, errors, "phone");
    await startAt(phone, base);
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(phone, "web");
    await phone.waitForSelector(".foam[data-web^='200:']", { timeout: 60000 });
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `no sideways scroll on a phone (${over}px over)`);
    await shot(phone, "v9-foam-phone", true);

    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`${name}: foam map from web_slice in the one frame: drawn, four environments, three styles, the grid under HUD, Chart turned and True cube with voids most of the space and less of the matter, True lit by its galaxies, the turned chart inked by density with the big galaxies marked, sharpens with time on the time bar, jogs and runs, environments, sizes, night chart, the Web level, phone`);
  }
} finally {
  server.kill();
}
