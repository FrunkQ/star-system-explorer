// V6 part 4 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/globe.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Add the sample V3 save (Sol) to the campaign, pick Earth, open the Body
// screen: the globe is drawn from the kernel's six surface tiles and says
// Earth is mostly under water; arrow keys turn it. Tarn (a mock-up picture the
// kernel does not resolve) says it has no surface and no cutaway yet, and why.
// On a phone the screen menu
// reaches the Body screen.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more, view, chooseWorld } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";
keepGlobe();

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
/** Pixels of an element as the user sees them (works for 2D and GPU canvases alike). */
const pixelsOf = async (page, loc) => {
  const b64 = (await loc.screenshot()).toString("base64");
  return page.evaluate(async (b) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const at = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data).slice(0, 3);
    // The mean of the middle third (the disc's own colour, robust to bands and a storm).
    const s = Math.round(img.width / 6);
    const d = g.getImageData((img.width >> 1) - s, (img.height >> 1) - s, 2 * s, 2 * s).data;
    const m = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k];
    const middle = m.map((v) => Math.round(v / (d.length / 4)));
    return { centre: at(img.width >> 1, img.height >> 1), corner: at(1, 1), middle };
  }, b64);
};
const shot = shooter(screens);

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(gm, errors);
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });

    // Tarn first: the mock-up's picture of a world has neither surface tiles nor a world stack.
    await gm.locator('.area-chart .body[aria-label^="Tarn"]').first().click();
    await go(gm, "body");
    await gm.waitForSelector('[data-body="no-surface"]', { timeout: 15000 });
    assert.match(await gm.locator("[data-body]").innerText(), /No surface for Tarn yet/);
    // The World level is framed (UF3): the frame's words say why too. The Cutaway is a way of looking in its list.
    assert.match(await gm.locator("[data-frame-words]").innerText(), /No surface for Tarn yet/);
    await go(gm, "cutaway");
    await gm.waitForSelector('[data-cutaway="none"]');
    assert.match(await gm.locator("[data-cutaway]").innerText(), /not a world the kernel resolves/);

    // Add the sample Sol, pick Earth, open the Body screen.
    await go(gm, "system");
    await more(gm, "Make a system");
    const dlg = gm.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
    await dlg.getByRole("button", { name: "Try a sample save" }).click();
    await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().waitFor({ timeout: 15000 });
    assert.equal(await gm.locator(".area-chart [data-authored-import]").count(), 1, "an imported V3 system says its names and values are authored, not modelled");
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click();
    await go(gm, "body");
    const t0 = Date.now();
    await gm.waitForSelector("[data-body] [data-tier]:not([data-tier='']) canvas", { timeout: 30000 });
    const built = Date.now() - t0;
    const covers = await gm.locator("[data-covers]").innerText();
    const water = Number(/(\d+)% under water/.exec(covers)?.[1] ?? "0");
    assert.ok(water > 40, `Earth is mostly under water: ${covers}`);
    assert.ok((await gm.locator("[data-regime]").innerText()).length > 0, "the regime is named");
    const globe = gm.locator("[data-body] [data-tier]");
    assert.match(await globe.getAttribute("aria-label"), /Globe of Earth \(sample\)\. Earth \(sample\): \d+% under water/);
    // The disk is drawn (whatever the tier): its centre is not the page's ground.
    await gm.waitForTimeout(300);
    const px = await pixelsOf(gm, globe);
    assert.notDeepEqual(px.centre, px.corner, "the globe is drawn");
    // The middle third's mean, not one pixel: one pixel can fall on open sea at both longitudes (one flat colour).
    const before = px.middle.join(",");
    // It may open facing its largest storm (Body.svelte), so the turn is read from where it started.
    await gm.waitForSelector("[data-body] [data-tier]:not([data-facing])", { timeout: 30000 });
    const lon0 = Number(await globe.getAttribute("data-lon"));
    await globe.focus();
    await gm.keyboard.press("Shift+ArrowRight");
    await gm.keyboard.press("Shift+ArrowRight");
    assert.equal(Number(await globe.getAttribute("data-lon")), (Math.round(lon0) + 90) % 360);
    await gm.waitForTimeout(300);
    const after = (await pixelsOf(gm, globe)).middle.join(",");
    assert.notEqual(after, before, "turning the globe redraws it");
    // The one frame (UF3): the globe fills the picture (no longer a 320 px disc at the top of a page), the world's card
    // is the info panel, the words line says what the picture is and the scale bar is in kilometres. The time stays the
    // campaign's own clock, so the ruler is still the time ruler.
    assert.ok(Number(await gm.locator("[data-body] .centre > .globe").evaluate((e) => e.getBoundingClientRect().width)) > 500, "the globe fills the picture");
    assert.match(await gm.locator("[data-info-panel]").innerText(), /Earth \(sample\)[\s\S]*The globe/);
    assert.match(await gm.locator("[data-frame-words]").innerText(), /Earth \(sample\): \d+% under water/);
    assert.equal(await gm.locator("[data-scale-bar]").getAttribute("data-scale-bar"), "km", "the scale bar picks kilometres at a world");
    assert.equal(await gm.locator("[data-body] [data-cutaway]").count(), 0, "the Cutaway is a way of looking, not a section under the globe");
    await shot(gm, `globe-${name}`);

    // "Why?" for the climate: asked for, read from the kernel's one climate (W7a).
    const hashBefore = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
    await gm.locator("[data-climate-toggle]").click();
    const why = gm.locator("[data-climate-why]");
    await why.waitFor({ timeout: 20000 });
    assert.equal(await why.getAttribute("data-climate-why"), "earth-like");
    assert.equal(await gm.locator("[data-climate-label]").innerText(), "Earth-like winds");
    assert.equal(await why.locator("[data-climate-belts] tbody tr").count(), 6, "six 30° belts");
    assert.match(await why.locator("[data-climate-belts]").innerText(), /Equator to 30° N\s+\d+ °C/);
    assert.ok((await why.locator("[data-climate-lines] li").count()) > 0, "the kernel's why lines");
    assert.ok((await why.locator("[data-climate-assumed] li").count()) > 0, "what it assumed");
    await why.scrollIntoViewIfNeeded();
    await shot(gm, `globe-climate-why-${name}`);
    await why.getByRole("button", { name: "Close the climate explanation" }).click();
    assert.equal(await why.count(), 0);

    // The World's Chart (CZ1; CF1): flat it is the planet map, turned it is the globe, with points of interest, climate
    // zones, currents and storms on both by the same switches; the climate's extremes are places, each saying why.
    const pm = gm.locator("[data-planet-map='flat']");
    const over = gm.locator("[data-planet-map='globe']");
    await over.locator('[data-poi^="climate@"]').first().waitFor({ state: "attached", timeout: 30000 });
    assert.ok((await over.locator("[data-zone-key] li").count()) > 1, "the globe has the key of Earth's zones");
    assert.ok((await over.locator("[data-current]").count()) > 0, "the globe has its currents");
    await shot(gm, `globe-marks-${name}`);
    await view(gm, "View style", "Chart");
    await pm.waitFor({ timeout: 30000 });
    assert.equal(await over.count(), 0);
    for (const o of ["places", "zones"]) assert.equal(await pm.locator(`[data-overlay="${o}"]`).getAttribute("aria-pressed"), "true", o);
    assert.ok((await pm.locator("[data-zone-key] li").count()) > 1, "a key of Earth's zones");
    assert.ok((await pm.locator('[data-poi^="climate@"]').count()) >= 2, "the climate's extremes are on the map");
    await pm.locator('[data-poi="climate@hottest"] .hit').click();
    assert.match(await pm.locator("[data-poi-said]").innerText(), /warmest of any land/);
    await pm.scrollIntoViewIfNeeded();
    await shot(gm, `planet-map-${name}`);
    await pm.locator('[data-overlay="zones"]').click();
    assert.ok(!(await pm.getAttribute("data-overlays")).split(" ").includes("zones"), "a switch takes its overlay off");
    assert.equal(await pm.locator("[data-zone-key]").count(), 0);
    // Turned, the globe keeps the map's switches: no zones until they are switched on, and then they colour its land.
    await view(gm, "View style", "3D");
    await over.waitFor({ state: "attached", timeout: 10000 });
    assert.equal(await pm.count(), 0, "the globe comes back in the map's place");
    assert.equal(await over.locator("[data-zone-key]").count(), 0);
    await gm.waitForTimeout(600);
    const plain = (await pixelsOf(gm, globe)).middle.join(",");
    await over.locator('[data-overlay="zones"]').click();
    // The zones are laid on at the globe's next frame, which on a loaded runner can come later than any fixed pause
    // (a 600 ms sleep here was red on main now and then from 17 Dec 2026), so look until they show, with a deadline.
    let zoned = plain;
    for (const t = Date.now(); Date.now() - t < 15000 && zoned === plain; ) {
      await gm.waitForTimeout(250);
      zoned = (await pixelsOf(gm, globe)).middle.join(",");
    }
    assert.notEqual(zoned, plain, "the zones colour the globe's land");
    // The card's own words lay it flat, and Back to the globe turns it.
    await gm.locator("[data-map-toggle]").click();
    await pm.waitFor({ timeout: 10000 });
    await gm.locator("[data-map-close]").click();
    assert.equal(await pm.count(), 0);
    // From another style, Back goes back to that style.
    await view(gm, "View style", "Wireframe");
    await gm.locator("[data-map-toggle]").click();
    await pm.waitFor({ timeout: 10000 });
    await gm.locator("[data-map-close]").click();
    await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-style") === "wireframe", null, { timeout: 10000 });
    await view(gm, "View style", "3D");
    assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hashBefore, "reading the climate never changes the state hash");

    // The giants in True wear their colour seen from above (the kernel's seen_rgb, laid on as a face over the grey cloud
    // deck the tiles hold): Jupiter warm, Neptune blue, never the tiles' grey. Step C's world layer baked True's picture
    // from the tiles and drew all four giants grey (7 Dec 2026). The face arrives after the tiles, so it is waited for.
    if (TRUE) {
      const sol = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      collectErrors(sol, errors);
      await startAt(sol, base, "sol", { timeout: 30000 });
      await sol.waitForFunction(() => document.querySelector(".place h1.title")?.textContent?.trim() === "The Solar System", null, { timeout: 30000 });
      const disc = sol.locator("[data-body] [data-tier]");
      // Hue as a share of the brighter channel, so a dimmer tier (Firefox draws Jupiter about 89,87,79 on CI) reads the
      // same tint as a brighter one (Chromium about 127,125,109). The tiles' grey alone reads Jupiter 0.03, Neptune below 0; with the store's air over it Chromium reads Jupiter 0.10.
      const hue = { Jupiter: (c) => (c[0] - c[2]) / Math.max(1, c[0]), Neptune: (c) => (c[2] - c[0]) / Math.max(1, c[2]) };
      const enough = { Jupiter: 0.06, Neptune: 0.15 };
      for (const world of ["Jupiter", "Neptune"]) {
        await sol.locator(".place [data-picker-chip]").click();
        await sol.locator("[data-picker-pop]").waitFor();
        await sol.locator("[data-picker-find]").fill(world.toLowerCase());
        await sol.locator("[data-picker-pop] .tree li").filter({ has: sol.locator(".name", { hasText: new RegExp(`^${world}$`) }) }).first().locator(".name").click();
        await sol.waitForFunction((w) => [...document.querySelectorAll(".place [data-crumb], .place h1.title")].some((c) => c.textContent?.trim() === w), world, { timeout: 20000 });
        await go(sol, "body");
        if (world === "Jupiter") await view(sol, "View style", "True");
        await sol.waitForSelector("[data-body] [data-tier][data-recipe='true-colour']:not([data-tier='']):not([data-frames='0'])", { timeout: 60000 });
        let c = [0, 0, 0];
        for (let t = Date.now(); Date.now() - t < 90000; await sol.waitForTimeout(1500)) {
          c = (await pixelsOf(sol, disc)).middle;
          if (hue[world](c) > enough[world]) break;
        }
        assert.ok(hue[world](c) > enough[world], `${world} in True wears its seen colour (${world === "Jupiter" ? "warm" : "blue"}), not its tiles' grey: ${c}`);
        console.log(`  ${name}: ${world} in True ${c} (tier ${await disc.getAttribute("data-tier")})`);
        await shot(sol, `globe-true-${world.toLowerCase()}-${name}`);
      }
      await sol.context().close();
    }

    // A press on a world in System True selects it (Alex, 7 Dec 2026: "I click - you can see the area react but it is
    // never selected"). The Solar System's worlds read their faces after the view opens, so the first press lands while
    // "Reading surfaces" is still under way; each press is made where the world is drawn now (the camera flies in on a
    // press and back out on "‹ Sun"), and the next waits for the camera to rest. The speed of the answer is not
    // checked here (CI draws in software, and speed targets are never a gate); that it comes, on the right world, is.
    if (TRUE) {
      const sol = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      sol.on("pageerror", (e) => errors.push(e.message));
      await sol.goto(base);
      await sol.locator('[data-door="sol"]').click();
      await sol.waitForFunction(() => document.querySelector(".place h1.title")?.textContent?.trim() === "The Solar System", null, { timeout: 30000 });
      await view(sol, "View style", "True");
      const s3d = sol.locator("[aria-roledescription='3D chart']");
      const pinOf = async (w) => (await s3d.locator(".pin").evaluateAll((ps) => ps.map((e) => { const r = e.getBoundingClientRect(); return { name: e.getAttribute("aria-label"), id: e.getAttribute("data-body"), x: r.x + r.width / 2, y: r.y + r.height / 2, r: parseFloat(e.style.getPropertyValue("--r")) || 7 }; }))).find((q) => q.name === w);
      // What is selected, read from the chart itself by id: not from a visible pin (a pin off the picture, or under a
      // close-up of the Sun, is not drawn) and not through a locator with a short timeout (a slow runner let it lapse
      // and read null after the press had selected; PR 1078's main runs, Sun and Jupiter).
      const chosenId = () => sol.evaluate(() => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-selection") ?? null);
      const selects = (id) => sol.waitForFunction((i) => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-selection") === i, id, { timeout: 20000 }).catch(() => {});
      const rest = () => sol.waitForFunction(() => {
        const v = document.querySelector("[aria-roledescription='3D chart']");
        const w = /** @type {any} */ (window);
        if (!v || v.hasAttribute("data-flying")) return (w.__restDist = null), false;
        const d = v.getAttribute("data-dist");
        if (w.__restDist !== d) return (w.__restDist = d), (w.__restN = 0), false;
        // Still for 1.2 s, not a count of polls: on a slow runner one frame can outlast several polls, so the camera
        // looked still while it was still easing back, and the press read a pin that then moved (PR 1065's CI, Saturn).
        return ++w.__restN >= 8;
      }, null, { timeout: 30000, polling: 150 });
      // Where a world's pin is, once two reads a frame or more apart agree.
      const steadyPin = async (w) => {
        let a = await pinOf(w);
        for (let i = 0; i < 20; i++) {
          await sol.waitForTimeout(250);
          const b = await pinOf(w);
          if (a && b && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1) return b;
          a = b;
        }
        return a;
      };
      await sol.waitForFunction(() => !!document.querySelector("[aria-roledescription='3D chart'] .pin[aria-label='Earth']"), null, { timeout: 60000 });
      const reading = /Reading surfaces/.test(await s3d.innerText());
      for (const world of ["Jupiter", "Mars", "Saturn", "Venus"]) {
        await rest();
        const p = await steadyPin(world);
        assert.ok(p, `${world} has a place to press in System True`);
        // What lies under the press, said if it fails: the picture, a pin, or something over them.
        const under = await sol.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName.toLowerCase()}.${[...e.classList].join(".")} ${e.closest("[aria-label]")?.getAttribute("aria-label") ?? ""}` : "nothing"; }, p);
        assert.notEqual(await chosenId(), p.id, `${world} is not already selected before its press`);
        await sol.mouse.click(p.x, p.y);
        await selects(p.id);
        const now = await pinOf(world);
        assert.equal(await chosenId(), p.id, `a press on ${world} in System True selects it (pressed ${Math.round(p.x)},${Math.round(p.y)} on ${under}; its pin is now at ${now ? `${Math.round(now.x)},${Math.round(now.y)}` : "none"})`);
        await rest();
        const back = s3d.getByRole("button", { name: /^‹ / });
        if (await back.count()) await back.first().click();
      }
      // With a world's card open, the outer worlds are still there to press (Alex's laptop, 7 Dec 2026: the card sat
      // over Uranus and Neptune at 1440 by 900). The camera puts its line of sight through the middle of what the card
      // leaves clear, so every planet is drawn beside the card and a press on it reaches the picture, not the card.
      for (const world of ["Uranus", "Neptune"]) {
        await rest();
        // The picture's centre follows the card as it is measured (a moment after a selection changes), so the pin is
        // read once it has stopped moving, as for the presses above.
        const p = await steadyPin(world);
        assert.ok(p, `${world} has a place to press with a card open`);
        const hit = await sol.evaluate(({ x, y }) => {
          const e = document.elementFromPoint(x, y);
          return { card: !!e?.closest(".area-card"), chart: !!e?.closest("[aria-roledescription='3D chart']") };
        }, p);
        assert.ok(!hit.card && hit.chart, `${world} is drawn beside the open card, not under it (${JSON.stringify(hit)}, at ${Math.round(p.x)},${Math.round(p.y)})`);
        assert.notEqual(await chosenId(), p.id, `${world} is not already selected before its press`);
        await sol.mouse.click(p.x, p.y);
        await selects(p.id);
        const now = await pinOf(world);
        const sight = await s3d.getAttribute("data-sight");
        assert.equal(await chosenId(), p.id, `a press on ${world} with a card open selects it (pressed ${Math.round(p.x)},${Math.round(p.y)}; its pin is now at ${now ? `${Math.round(now.x)},${Math.round(now.y)}` : "none"}; line of sight ${sight})`);
        await rest();
        const back = s3d.getByRole("button", { name: /^‹ / });
        if (await back.count()) await back.first().click();
      }
      // A press on the Sun's drawn disc away from the middle of it (the pin is a small button at its centre) is the
      // Sun's too: the view picks by the drawn disc, not only the button.
      await rest();
      const sun = await steadyPin("Sun");
      assert.ok(sun, "the Sun has a place to press");
      const off = Math.max(16, sun.r * 0.6);
      // What the press met, said if it fails: the element under it, the camera's state, and what the card shows.
      const state = () => sol.evaluate(({ x, y }) => {
        const e = document.elementFromPoint(x, y);
        const v = document.querySelector("[aria-roledescription='3D chart']");
        return `under ${e ? `${e.tagName.toLowerCase()}.${[...e.classList].join(".")} "${e.closest("[aria-label]")?.getAttribute("aria-label") ?? ""}"` : "nothing"}; dist ${v?.getAttribute("data-dist")}${v?.hasAttribute("data-flying") ? " flying" : ""}; frame ${v?.getAttribute("data-frame")}; card "${document.querySelector(".area-card h2, .area-card h1")?.textContent?.trim() ?? ""}"`;
      }, { x: sun.x + off, y: sun.y });
      const before = await state();
      assert.notEqual(await chosenId(), sun.id, "the Sun is not already selected before its press");
      await sol.mouse.click(sun.x + off, sun.y);
      await selects(sun.id);
      assert.equal(await chosenId(), sun.id, `a press on the Sun's disc ${Math.round(off)} px from its middle selects it (Sun r ${Math.round(sun.r)} px; before: ${before}; after: ${await state()})`);
      console.log(`  ${name}: presses in System True select, the outer worlds beside the open card (first while surfaces were ${reading ? "still reading" : "already read"})`);
      await shot(sol, `true-press-${name}`);
      await sol.context().close();
    }

    // Phone: the screen menu reaches the Body screen.
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
    collectErrors(phone, errors);
    await startAt(phone, base);
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    assert.ok(await phone.locator("nav.place").isVisible(), "the level line, with each level's ways of looking, shows on a phone");
    // No world is chosen yet: the World cell opens the system's list to choose one, then its list has the Globe.
    await chooseWorld(phone);
    await go(phone, "body");
    await phone.waitForSelector("[data-body]");
    await go(phone, "symbols");
    await phone.waitForSelector('.stage[data-screen="symbols"]');
    const wide = await phone.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(wide <= 390, `no sideways scroll on a phone: ${wide}`);
    await shot(phone, `globe-phone-${name}`);

    await browser.close();
    assert.deepEqual(errors, [], `${name}: page errors`);
    console.log(`globe e2e ${name}: ok (Earth ${water}% under water; tiles in ${built} ms)`);
  }
} finally {
  server.kill();
}
