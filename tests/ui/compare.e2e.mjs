// V14 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/compare.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The Sizes screen starts with Kestrel Reach's own bodies on one true scale;
// reference objects come in and go out; Readable (a log scale) says it is not to scale;
// after adding the sample Sol to the campaign its Earth can be pulled in
// from the campaign. On the chart, Measure gives the distance between two
// bodies. On a phone the screen menu reaches Sizes with no sideways scroll.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more, view } from "./nav.mjs";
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
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(gm, errors);
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    const h0 = await gm.locator("[data-state-hash]").getAttribute("data-state-hash");

    // Measure on the chart first: the star to Tarn is Tarn's orbit.
    await gm.getByRole("button", { name: "Measure" }).click();
    const measure = gm.getByRole("status", { name: "Measurement" });
    assert.match(await measure.innerText(), /pick two bodies/);
    await gm.locator('.area-chart .body[aria-label^="Kestrel"]').first().click();
    await gm.locator('.area-chart .body[aria-label^="Tarn"]').first().click();
    assert.match(await measure.innerText(), /Kestrel to Tarn\s+Now 0\.52 AU \(77\.8 million km\), 4\.3 light minutes\./);
    await gm.locator('.area-chart .body[aria-label^="Vault"]').first().click();
    assert.match(await measure.innerText(), /Now pick a second body/);
    await gm.locator('.area-chart .body[aria-label^="Tarn"]').first().click();
    assert.match(await measure.innerText(), /Vault to Tarn\s+Now .* AU .*Closest .* farthest/s);
    assert.equal(await gm.locator(".mline").count(), 1);
    await shot(gm, `measure-${name}`);
    await gm.getByRole("button", { name: "Measure" }).click();
    assert.equal(await gm.locator(".mline").count(), 0);

    // Sizes: Kestrel Reach's own bodies with a radius.
    await go(gm, "compare");
    const cmp = gm.getByRole("region", { name: "Size comparison" });
    await cmp.waitFor();
    const start = Number(await cmp.getAttribute("data-compare"));
    assert.ok(start >= 5, `starts with the system's bodies: ${start}`);

    // The giant lab (parity P4, row A7; TC1 added star metals and chance): eight sweep rows, every giant made by the kernel from a mix and one dial; a giant
    // pressed says what formed; Copy air keeps its air for the Air box. The lab closed, the lineup is back.
    await cmp.locator("[data-giant-lab-button]").click();
    await gm.waitForFunction(() => Number(document.querySelector("[data-giant-lab]")?.getAttribute("data-giant-lab")) >= 30, null, { timeout: 30000 });
    assert.equal(await cmp.locator("[data-lab-row]").count(), 8);
    await cmp.locator('[data-lab-cell="lab|methane-on|60 K, 2.3% CH₄"]').click();
    const labCard = cmp.locator("[data-lab-card]");
    assert.match(await labCard.innerText(), /60 K at 1 bar.*Decks, deepest first: .*methane/s);
    await labCard.locator("[data-lab-copy]").click();
    const kept = await gm.evaluate(() => JSON.parse(localStorage.getItem("sse4.air-clip") ?? "null"));
    assert.equal(kept?.kind, "sse.air/1");
    assert.ok(kept.mix.some((g) => g.gas === "ch4" && Math.abs(g.share - 0.023) < 1e-9), JSON.stringify(kept));
    await shot(gm, `giant-lab-${name}`);
    await cmp.locator("[data-giant-lab-button]").click();
    await cmp.getByRole("table", { name: "Sizes in the lineup" }).waitFor();
    const rows = cmp.getByRole("table", { name: "Sizes in the lineup" }).locator("tbody tr");
    assert.equal(await rows.count(), start);
    assert.match(await cmp.locator('tr[data-row$="body:3"]').innerText(), /Tarn\s+III · temperate ocean world\s+Kestrel\s+6,052 km\s+0\.95 × Earth\s+fixture/);

    // Reference objects in and out.
    await cmp.getByRole("button", { name: "Reference objects" }).click();
    const refs = cmp.getByRole("group", { name: "Add a reference object" });
    await refs.getByRole("button", { name: "Jupiter", exact: true }).click();
    await refs.getByRole("button", { name: "Typical neutron star", exact: true }).click();
    assert.equal(Number(await cmp.getAttribute("data-compare")), start + 2);
    assert.equal(await refs.getByRole("button", { name: "Jupiter", exact: true }).isDisabled(), true, "already in the lineup");
    assert.match(await cmp.locator('tr[data-row="ref:jupiter"]').innerText(), /Jupiter\s+gas giant\s+Reference\s+69,911 km\s+1\.00 × Jupiter\s+measured/);
    assert.equal(await cmp.locator('[data-item="ref:neutron-star"]').getAttribute("data-tiny"), "true", "a neutron star is under a pixel beside Jupiter");
    await shot(gm, `compare-${name}`);
    // Scale is the one view controls' (Alex, 23 Nov): the comparison opens at Real (true scale); Readable is a log scale.
    const scaleBar = gm.getByRole("group", { name: "Scale" });
    assert.equal(await scaleBar.getByRole("button", { name: "Real", exact: true }).getAttribute("aria-pressed"), "true");
    await scaleBar.getByRole("button", { name: "Readable", exact: true }).click();
    await gm.waitForSelector('[data-mode="log"]');
    assert.equal(await cmp.getAttribute("data-mode"), "log");
    assert.match(await cmp.locator("svg").getAttribute("aria-label"), /not to scale \(log\)/);
    assert.equal(await cmp.locator("[data-tiny]").count(), 0);
    await scaleBar.getByRole("button", { name: "Real", exact: true }).click();
    await gm.waitForSelector('[data-mode="true"]');
    await cmp.getByRole("button", { name: "Remove Typical neutron star" }).click();
    assert.equal(Number(await cmp.getAttribute("data-compare")), start + 1);

    // Clicking one of this system's bodies selects it for the card; sizes then read as multiples of it.
    await cmp.getByRole("button", { name: /^Tarn, / }).click();
    assert.match(await gm.locator(".area-card").innerText(), /Tarn/);
    assert.match(await cmp.locator('tr[data-row="ref:jupiter"]').innerText(), /\d+ × Tarn/);

    // The lineup survives a trip to another screen.
    await go(gm, "system");
    // Leaving gives the viewer's own scale back (Readable here); the comparison opens at Real again next time.
    assert.equal(await gm.locator("[data-frame-chips]").getAttribute("data-scale"), "readable");
    await go(gm, "compare");
    assert.equal(await gm.locator("[data-view-controls]").getAttribute("data-scale"), "real");
    assert.equal(Number(await gm.getByRole("region", { name: "Size comparison" }).getAttribute("data-compare")), start + 1);

    // Add the sample Sol, come back to Kestrel Reach, and pull in Sol's Earth from the campaign.
    await go(gm, "system");
    await more(gm, "Make a system");
    const dlg = gm.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
    await dlg.getByRole("button", { name: "Try a sample save" }).click();
    await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().waitFor({ timeout: 15000 });
    await gm.getByLabel("System on the chart").selectOption("");
    await gm.locator('.area-chart .body[aria-label^="Tarn"]').first().waitFor({ timeout: 8000 });
    await go(gm, "compare");
    const cmp2 = gm.getByRole("region", { name: "Size comparison" });
    await cmp2.getByRole("button", { name: "From the campaign" }).click();
    const camp = cmp2.getByRole("group", { name: "Add from the campaign" });
    await camp.getByRole("heading", { name: "Sol" }).waitFor({ timeout: 15000 });
    await camp.getByRole("button", { name: "Earth (sample)", exact: true }).click();
    assert.match(await cmp2.locator("tbody").innerText(), /Earth \(sample\)\n[^\n]*\n\s*Sol \(sample\)\s+6,371 km/);
    await cmp2.getByRole("button", { name: "Surprise me" }).click();
    assert.equal(Number(await cmp2.getAttribute("data-compare")), start + 3);
    assert.equal(await gm.locator("[data-state-hash]").getAttribute("data-state-hash") !== h0, true, "adding Sol wrote history");

    // Globes (Alex, 24 Nov): 3D, True and Wireframe stand the lineup up, each body turning on its own axis.
    const styleBar = gm.getByRole("group", { name: "View style" });
    await cmp2.getByRole("button", { name: "Reference objects" }).click();
    await cmp2.getByRole("group", { name: "Add a reference object" }).getByRole("button", { name: "Saturn", exact: true }).click().catch(() => {});
    for (const look of TRUE ? ["3d", "true", "wireframe"] : ["3d", "wireframe"]) {
      await view(gm, "View style", { "3d": "3D", true: "True", wireframe: "Wireframe" }[look]);
      // A browser with no GPU path (Firefox headless in CI) keeps the flat lineup and says so. The canvas is put up
      // before its GPU starts, and a failed start swaps it for the flat lineup a moment later, so the wait is on the
      // settled answer: a canvas whose GPU is ready, or the flat lineup's note.
      await cmp2.locator(`canvas[data-lineup-3d="${look}"][data-gpu="ready"], [data-no-globes]`).first().waitFor({ timeout: 10000 });
      if (await cmp2.locator("[data-no-globes]").count()) {
        assert.equal(await cmp2.locator("canvas[data-lineup-3d]").count(), 0);
        continue;
      }
      assert.match(await cmp2.locator("[data-pace]").innerText(), /turns once every 40 seconds, its own way round/);
      // True (issue 1223): Sol's Earth, added from another system of the campaign, wears its own surface read in Sol, not plain grey.
      if (look === "true") await gm.waitForFunction(() => Number(document.querySelector('canvas[data-lineup-3d="true"]')?.getAttribute("data-surfaces-away")) > 0, null, { timeout: 30000 });
      await gm.waitForTimeout(look === "true" ? 4000 : 800);
      await shot(gm, `globes-${look}-${name}`);
    }
    if (!(await cmp2.locator("[data-no-globes]").count())) {
      // On the clock (CLK1): each globe at its own real spin on the campaign's clock, still while the clock is stopped.
      await cmp2.getByRole("button", { name: "On the clock" }).click();
      assert.match(await cmp2.locator("[data-pace]").innerText(), /On the campaign's clock, stopped: each body turns at its own real speed, so with the clock stopped they stand still/);
      await gm.getByRole("group", { name: "Seen from" }).getByRole("button", { name: "Above", exact: true }).click();
      await gm.waitForTimeout(500);
      await shot(gm, `globes-above-${name}`);
    }
    await view(gm, "View style", "Chart");
    assert.equal(await cmp2.locator("canvas[data-lineup-3d]").count(), 0, "Chart is the flat lineup again");

    if (TRUE) {
      // True at Readable: the system's own star stands as a globe, and it is the living star of the system's True (SG4b).
      await styleBar.getByRole("button", { name: "True", exact: true }).click();
      await scaleBar.getByRole("button", { name: "Readable", exact: true }).click();
      await cmp2.locator('canvas[data-lineup-3d="true"][data-gpu="ready"], [data-no-globes]').first().waitFor({ timeout: 10000 });
      if (!(await cmp2.locator("[data-no-globes]").count())) {
        await gm.waitForFunction(() => Number(document.querySelector("canvas[data-lineup-3d]")?.getAttribute("data-live-stars")) > 0, null, { timeout: 20000 });
        await gm.waitForTimeout(1500);
        await shot(gm, `globes-live-star-${name}`);
        // Portraits (PQ1): every body of the system, moons too, at one disc size in a grid that needs no sideways scroll.
        await scaleBar.getByRole("button", { name: "Real", exact: true }).click();
        await cmp2.getByRole("button", { name: "Portraits", exact: true }).click();
        const grid = cmp2.locator("[data-portraits]");
        await grid.waitFor();
        const shown = Number(await grid.getAttribute("data-portraits"));
        assert.ok(shown >= Number(await cmp2.getAttribute("data-compare")), `every body and the lineup: ${shown}`);
        const radii = await grid.locator(".face").evaluateAll((cs) => cs.map((c) => Number(c.getAttribute("r"))));
        assert.ok(radii.length === shown && radii.every((r) => r === 90), `one disc size, 180 px across: ${radii}`);
        assert.match(await cmp2.locator('[data-hint="portraits"]').innerText(), /not a scale/);
        // The count reads as its own sentence once a world is read (the spaces were once trimmed: "its card.Surfaces").
        await cmp2.locator("[data-surfaces-read]").waitFor({ timeout: 30000 });
        assert.doesNotMatch(await cmp2.locator('[data-hint="portraits"]').innerText(), /\.(Surfaces|Drawn)/);
        assert.ok((await gm.evaluate(() => document.documentElement.scrollWidth)) <= 1440, "no sideways scroll");
        await gm.waitForTimeout(4000);
        await shot(gm, `portraits-true-${name}`);
        await cmp2.getByRole("button", { name: "Portraits", exact: true }).click();
        assert.equal(await cmp2.locator("[data-portraits]").count(), 0);
      }
      await scaleBar.getByRole("button", { name: "Real", exact: true }).click();
      await view(gm, "View style", "Chart");
    }

    // Bodies too small to be round are drawn in their own outline, flat (issue 1564): Mars's moons on the chart round
    // it and in Sizes, where Earth stays a circle.
    const sol = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(sol, errors);
    await startAt(sol, base, "sol", { timeout: 60000 });
    const mars = sol.locator('.area-chart .body[aria-label^="Mars"]').first();
    await mars.waitFor({ timeout: 30000 });
    await mars.dblclick();
    for (const moon of ["Phobos", "Deimos"]) await sol.locator(`.area-chart .body[aria-label^="${moon}"] [data-form="own"]`).first().waitFor({ state: "attached", timeout: 20000 });
    assert.equal(await sol.locator('.area-chart .body[aria-label^="Mars"] [data-form="own"]').count(), 0, "Mars is round");
    await shot(sol, `compare-lumps-chart-${name}`);
    await go(sol, "compare");
    await sol.getByRole("button", { name: "Clear", exact: true }).click();
    await sol.getByRole("button", { name: /^From The/ }).click();
    for (const b of ["Phobos", "Prometheus", "Earth"]) await sol.locator("ul.picks").getByRole("button", { name: b, exact: true }).click();
    await sol.waitForFunction(() => document.querySelectorAll('.compare [data-item] [data-form="own"]').length === 2, null, { timeout: 20000 });
    await shot(sol, `compare-lumps-sizes-${name}`);
    await sol.close();

    // Phone.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
    collectErrors(phone, errors);
    await startAt(phone, base);
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(phone, "compare");
    await phone.getByRole("region", { name: "Size comparison" }).waitFor();
    const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(wide <= 390, `no sideways scroll on a phone: ${wide}`);
    await shot(phone, `compare-phone-${name}`);

    await browser.close();
    assert.deepEqual(errors, [], `${name}: page errors`);
    console.log(`compare e2e ${name}: ok (${start} bodies to start)`);
  }
} finally {
  server.kill();
}
