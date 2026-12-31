// U6 part 1 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/galaxy.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Explore > Galaxy grows the Milky-Way-like galaxy from the universe's seed
// through the kernel's galaxy_chart: 24 rings, arms, the green band, history
// curves with epochs, and the ring at the Sun's distance picked with its
// ledger (what died here, conditions, the green verdict). Another ring, a
// layer, an earlier time and the dwarf galaxy all redraw. Night chart and
// phone (no sideways scroll) too. The one frame (UF1): the disc fills the
// picture, the card is the info panel that tucks to a tab, the tool rail and
// the scale bar sit on the picture, and time is the frame's time bar (typed
// date, jog to a mark). The HUD has its own chip (UF1c).
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more, openCard } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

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
    await go(gm, "galaxy");
    await gm.waitForSelector(".gal [data-ring]", { timeout: 30000 });
    {
      const p = await gm.evaluate(() => window.__places.at(-1));
      assert.deepEqual(p, { scale: "galaxy", id: "home", name: "Milky Way" }, "the galaxy chart says where it is: our own galaxy first (GZ12)");
    }
    const gal = gm.locator(".gal");
    // GZ12: home is one of the web's own catalogued haloes, never the median stand-in.
    assert.match(await gal.getAttribute("data-galaxy"), /\/cell:-?\d+\.-?\d+\.-?\d+\/halo:[\w-]+$/);
    // The one frame (UF1): the rail's fixed group, the scale bar in kiloparsecs, the card, the words line, the time bar.
    await gm.locator("[data-framed] [data-frame-rail]").waitFor();
    assert.deepEqual(await gm.locator("[data-rail-fixed] button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")?.split(":")[0])), ["Measure", "Home", "Postcards", "Find anything in the campaign"], "the fixed group, in its order");
    assert.equal(await gm.locator("[data-scale-bar]").getAttribute("data-scale-bar"), "kpc", "the scale bar picks kiloparsecs at the galaxy");
    assert.match(await gm.locator("[data-frame-words]").innerText(), /billion years after the Big Bang: a (barred spiral|spiral disc)/);
    assert.ok((await gm.locator("[data-frame-time] [data-mark-at]").count()) >= 3, "the line of marks");
    assert.equal(await gm.locator("[data-frame-time] [data-jog='on']").isDisabled(), true, "nothing after now");
    // The card tucks to a tab and comes back; the rail tucks to a tab and stays tucked until brought back.
    await gm.getByRole("button", { name: "Close the card" }).click();
    await gm.locator("[data-panel-tab]").click();
    await gm.locator("[data-info-panel]").waitFor();
    await gm.getByRole("button", { name: "Tuck the tools away" }).click();
    await gm.locator("[data-rail-tab]").click();
    await gm.locator("[data-frame-rail]").waitFor();
    // The one HUD (UF1c, design 19): its own chip on the line, the galaxy level's elements in the one order, the
    // Sun's orbit and the disc's edge rings drawn over the face-on chart; Off takes them away, the quick choice brings them back.
    const hudChip = gm.locator('[data-frame-chips] [data-frame-chip="HUD"]');
    assert.equal(await gm.locator("[data-camera-bar] [data-bar-hud]").count(), 0, "the HUD is on its chip, not in the camera bar");
    assert.match(await hudChip.innerText(), /Names and lines/);
    await gal.locator("[data-hud-sun]").waitFor();
    assert.ok((await gal.locator("[data-hud-edge]").count()) >= 3, "the disc's edge rings");
    await hudChip.click();
    const tray = gm.locator('[data-chip-tray="hud"]');
    assert.deepEqual(await tray.locator("[data-hud-element]").evaluateAll((xs) => xs.map((x) => x.dataset.hudElement)), ["names", "scale", "orbits", "places", "unsurveyed"], "the galaxy's elements, in the one order");
    assert.equal(await tray.locator("[data-hud-element='names']").isChecked(), true, "the HUD opens with its names");
    assert.deepEqual(await gal.locator("[data-galaxy-name]").allTextContents(), ["Centre", "The Sun's distance out"]);
    await tray.locator("[data-hud-element='scale']").uncheck();
    await gal.locator("[data-hud-edge]").first().waitFor({ state: "detached" });
    await gal.locator("[data-hud-sun]").waitFor();
    assert.match(await hudChip.innerText(), /2 shown/);
    await tray.getByRole("group", { name: "HUD", exact: true }).getByRole("button", { name: "Off", exact: true }).click();
    await gal.locator("[data-hud-sun]").waitFor({ state: "detached" });
    assert.match(await hudChip.innerText(), /Off/);
    await hudChip.click();
    await tray.getByRole("group", { name: "HUD", exact: true }).getByRole("button", { name: "Names and lines", exact: true }).click();
    await gal.locator("[data-hud-edge]").first().waitFor();
    await gal.locator("[data-hud-sun]").waitFor();
    assert.equal(await gal.locator("circle.ring").count(), 24, "24 rings");
    assert.ok((await gal.locator("path.arm").count()) >= 2, "arms");
    assert.equal(await gal.locator("circle.green").count(), 1, "a green band now");
    // Kestrel's home is one of the web's catalogued haloes, so whether its disc is barred is drawn (Efstathiou, Lake
    // and Negroponte's epsilon against the 1.1 bar line, from its v_max, disc mass and scale length). The lede says
    // what the kernel answered; the Milky-Way-like galaxy below is the fixed barred case.
    const homeMorph = await gal.getAttribute("data-morphology");
    assert.ok(homeMorph === "disc" || homeMorph === "barred", `Kestrel's home galaxy is a spiral: ${homeMorph}`);
    assert.match(await gal.locator(".lede").innerText(), homeMorph === "barred" ? /^A barred spiral of / : /^A spiral disc of /);
    assert.ok((await gal.locator("path.curve").count()) === 3, "three history curves");
    assert.match(await gal.locator(".ledger h3").innerText(), /at the Sun's distance/);
    assert.match(await gal.locator(".ledger").innerText(), /Neutron-star mergers/);
    await gal.locator("[data-green]").waitFor({ timeout: 20000 });
    // GH9: the scars its history left, over the face-on disc and edge-on below it.
    assert.equal(await gal.locator("[data-scars] path.scar-edge").count(), 1, "the scarred outline");
    // GH3's read-out: what other galaxies brought, and every mark they left.
    await gal.locator("[data-assembly] [data-exsitu]").waitFor({ timeout: 30000 });
    assert.match(await gal.locator("[data-assembly] [data-exsitu]").innerText(), /M☉/, "stars not born here");
    // AM1: where its turning is, and how its disc lies to its halo.
    await gal.locator("[data-assembly] [data-turning]").waitFor({ timeout: 30000 });
    assert.match(await gal.locator("[data-turning] .v").innerText(), /^\d+% in its dark halo and hot gas, .*% in its stars and cold gas/, "the angular momentum row");
    assert.match(await gal.locator("[data-leans] .v").innerText(), /^(with|against) its halo, \d+°/, "how the disc lies");
    assert.ok((await gal.locator("[data-assembly] [data-mark]").count()) > 0, "the marks listed");
    if (screens) {
      await gal.locator("[data-mark-list] summary").click();
      await gal.locator("[data-assembly]").screenshot({ path: `${screens}/gh3-galaxy-built.png` });
      await gal.locator("[data-mark-list] summary").click();
    }
    assert.match(await gal.locator("[data-edge-on] figcaption").innerText(), /Edge-on, heights 5 times\. Scars now: .*(warped edge|ripples|thick disc)/);
    await shot(gm, "u6-galaxy");

    // Another ring: its ledger.
    const before = await gal.locator("[data-ring]").getAttribute("data-ring");
    await gal.locator("[data-ring-pick]").selectOption("3");
    await gm.waitForFunction((b) => document.querySelector(".gal [data-ring]")?.getAttribute("data-ring") !== b, before);
    // GH8: at now the line shows only if an arm is still seen; scrubbed to just after a seen one, it winds against the spin.
    const seen = (await gal.getAttribute("data-leading-seen")).split(" ").filter(Boolean).map(Number);
    if (seen.length) {
      await gm.locator("[data-frame-date]").fill(String(Math.ceil((seen.at(-1) + 0.05) * 10) / 10));
      await gm.locator("[data-frame-date]").dispatchEvent("change");
      await gal.locator("[data-leading-arm='showing']").waitFor({ timeout: 30000 });
      assert.match(await gal.locator("[data-leading-arm]").innerText(), /^A leading arm, from a backwards (pass|merger) .* ago: it still winds against the spin\./);
      if (screens) await gal.locator("[data-assembly]").screenshot({ path: `${screens}/gh8-leading-arm.png` });
    }

    const seenArmsNote = seen.length ? `leading arm at ${seen.at(-1)} Gyr, ` : "no seen leading arm, ";
    // A layer and an earlier time.
    await gal.locator("[data-layer=supernovae]").click();
    await gm.locator("[data-frame-date]").fill("6");
    await gm.locator("[data-frame-date]").dispatchEvent("change");
    await gm.waitForFunction(() => /At 6\.0 Gyr after the Big Bang/.test(document.querySelector(".gal .lede")?.textContent ?? ""), null, { timeout: 30000 });
    // Jog: on to the next mark, never a stride.
    await gm.locator("[data-frame-time] [data-jog='on']").click();
    await gm.waitForFunction(() => Number(document.querySelector("[data-frame-time]")?.getAttribute("data-at")) > 6.001, null, { timeout: 30000 });
    const jogged = Number(await gm.locator("[data-frame-time]").getAttribute("data-at"));
    const markTimes = await gm.locator("[data-frame-time] [data-mark-at]").evaluateAll((bs) => bs.map((b) => Number(b.getAttribute("data-mark-at"))));
    assert.ok(markTimes.some((t) => Math.abs(Math.round(t * 100) / 100 - jogged) < 0.011), `jog landed on a mark (${jogged})`);
    await shot(gm, "gh9-galaxy-6gyr");
    // The dwarf.
    await gal.locator("[data-halo]").selectOption("dwarf");
    await gm.waitForFunction(() => window.__places.at(-1)?.id === "dwarf");
    await gm.waitForFunction(() => /halo:dwarf$/.test(document.querySelector(".gal")?.getAttribute("data-galaxy") ?? ""), null, { timeout: 30000 });
    await gal.locator("[data-halo]").selectOption("milky-way-like");
    await gm.waitForFunction(() => /halo:milky-way-like$/.test(document.querySelector(".gal")?.getAttribute("data-galaxy") ?? ""), null, { timeout: 30000 });
    await gal.locator("[data-green]").waitFor({ timeout: 20000 });
    // The bar rule in the browser: the Milky-Way-like galaxy's disc is bar-unstable (epsilon below 1.1).
    assert.equal(await gal.getAttribute("data-morphology"), "barred", "the Milky-Way-like galaxy is barred");
    assert.match(await gal.locator(".lede").innerText(), /barred spiral/);

    // Ink history (G6): a major merger at 8 Gyr redraws the galaxy from then on, with a ghost of the past.
    assert.equal(await gal.locator("[data-inked]").count(), 0);
    await gal.locator("[data-ink-kind]").selectOption("merger");
    await gal.locator("[data-ink-t]").fill("8");
    await gal.locator("[data-ink-ratio]").selectOption({ label: "equal (1 : 1)" });
    await gal.locator("[data-ink-add]").click();
    await gal.locator("[data-inked]").waitFor({ timeout: 30000 });
    await gm.waitForFunction(() => /from 8\.\d Gyr on/.test(document.querySelector(".gal [data-compare]")?.textContent ?? ""), null, { timeout: 30000 });
    assert.ok((await gal.locator("path.ghost").count()) >= 2, "ghost curves");
    assert.equal(await gal.locator("path.mark.inked").count(), 1, "the inked merger marked");
    const own = await gal.locator("[data-merger]").count();
    if (own) {
      await gal.locator("[data-merger='0'] button").click();
      await gm.waitForSelector(".gal [data-merger='0'].out", { timeout: 30000 });
    }
    await shot(gm, "u6-galaxy-inked");
    await gal.locator("[data-ink-clear]").click();
    await gm.waitForFunction(() => !document.querySelector(".gal [data-inked]") && !document.querySelector(".gal path.ghost"), null, { timeout: 30000 });
    assert.equal(await gal.locator("[data-ink-keeps]").getAttribute("data-ink-keeps"), "preview", "a reference galaxy is only previewed");
    // On the Edit desk our own galaxy's history is one authored fact: inked into the campaign, and undone like any edit.
    await desk(gm, "Edit");
    await gal.locator("[data-halo]").selectOption("home");
    await gm.waitForFunction(() => /\/cell:[^/]+\/halo:[\w-]+$/.test(document.querySelector(".gal")?.getAttribute("data-galaxy") ?? ""), null, { timeout: 60000 });
    assert.equal(await gal.locator("[data-ink-keeps]").getAttribute("data-ink-keeps"), "campaign");
    await gal.locator("[data-ink-kind]").selectOption("starburst");
    await gal.locator("[data-ink-t]").fill("9");
    await gal.locator("[data-ink-add]").click();
    await gal.locator("[data-inked]").waitFor({ timeout: 60000 });
    await gm.keyboard.press("Control+z");
    await gm.waitForFunction(() => !document.querySelector(".gal [data-inked]"), null, { timeout: 60000 });
    await desk(gm, "Explore");

    await more(gm, "Night chart");
    await gm.waitForTimeout(300);
    await shot(gm, "u6-galaxy-night");

    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
    collectErrors(phone, errors, "phone");
    await startAt(phone, base);
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(phone, "galaxy");
    // Its card is a tab on a phone until pressed (UF5), named once the galaxy is read.
    await phone.locator("[data-panel-tab]").filter({ hasText: "Milky Way" }).waitFor({ timeout: 30000 });
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `no sideways scroll on a phone (${over}px over)`);
    // The frame on a phone (UF5): the whole screen and no page to scroll; the picture takes most of it, and the tools,
    // the card and the chips are sheets that wait for a press.
    const tall = await phone.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
    assert.ok(tall <= 1, `the framed level is the screen, not a page (${tall}px below the fold)`);
    const pic = await phone.locator(".gal").boundingBox();
    assert.ok(pic && pic.height >= 420 && pic.width >= 388, `the picture has the room (${pic?.width} by ${pic?.height})`);
    assert.equal(await phone.locator("[data-info-panel]").count(), 0, "the card waits");
    assert.equal(await phone.locator("[data-frame-chip], [data-chips-sheet]").count(), 0, "the chips are folded");
    await shot(phone, "u6-galaxy-phone", true);
    await phone.locator("[data-rail-tab]").click();
    const sheet = await phone.locator("[data-frame-rail]").boundingBox();
    assert.ok(sheet && sheet.width >= 388, "the tools are a sheet across the picture's foot");
    await phone.keyboard.press("Escape");
    await phone.locator("[data-frame-rail]").waitFor({ state: "detached" });
    assert.equal(await phone.locator(".place h1.title").innerText(), "Milky Way", "Escape closed the sheet and stayed at the level");
    await openCard(phone);
    const card = await phone.locator("[data-info-panel]").boundingBox();
    await phone.locator("[data-info-panel] [data-ring]").waitFor({ timeout: 30000 }); // the ring's ledger is in the card
    assert.ok(card && card.y > pic.y + pic.height * 0.25, "the picture still shows above its card");
    await phone.locator("[data-info-panel] .close").click();
    await phone.locator("[data-chips-fold]").click();
    assert.ok((await phone.locator("[data-chips-sheet] [data-chip-tray]").count()) >= 3, "View opens every chip's options at once");

    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`${name}: galaxy chart from galaxy_chart: rings, arms, green band, curves, ledger, ${seenArmsNote}layers, time, dwarf, inked history, night chart, phone`);
  }
} finally {
  server.kill();
}
