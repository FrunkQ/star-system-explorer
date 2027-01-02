// SL1 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/surface.e2e.mjs
// [chromium firefox webkit] [--screens <dir>]. Add the sample Sol, pick Earth, open Land: the world's map shows
// its landmarks; pressing one plans a descent with its verdict and dangers; Land plays the flown descent with the
// kernel's log beside it; Skip puts the camera on the ground; walking moves it; Chart, True and Wireframe all draw
// (Chart draws the ground as a shaded diagram); Take off returns to choosing. The Moon is offered a craft that lands there on its engines.
// The Ground level in the one frame (UF4): the map and the ground fill the picture, the site's card is the info panel, the
// words and scale bar are the frame's, and the HUD's elements are ticked one by one from the HUD chip.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more, view } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";
keepGlobe();

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
// The one frame (UF4): the Style chip opens its three styles in a tray (no 3D: Chart is laid in space, 18.10).
const style = async (page, label) => {
  await page.locator('[data-frame-chip="View style"]').click();
  await page.locator("[data-chip-tray]").getByRole("group", { name: "View style" }).getByRole("button", { name: label }).first().click();
  // Closed by the chip again, as a person would: Escape on the page would also let the world go.
  if (await page.locator("[data-chip-tray]").count()) await page.locator('[data-frame-chip="View style"]').click();
};

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    collectErrors(gm, errors);
    // A line drawn with no number in it (the flight display at the start of a second landing, 1 Jan 2027) is only a console message.
    gm.on("console", (m) => /attribute d:.*NaN/.test(m.text()) && errors.push(m.text().slice(0, 120)));
    if (process.env.SL_DEBUG) gm.on("console", (m) => m.type() !== "log" && console.log("console", m.type(), m.text().slice(0, 400)));
    // The most textures any one fragment shader reads. A device need offer only 16, and WebGPU draws nothing past that.
    await gm.addInitScript(() => {
      globalThis.__textures = 0;
      const gl = globalThis.WebGL2RenderingContext?.prototype;
      if (!gl) return;
      const was = gl.shaderSource;
      gl.shaderSource = function (shader, source) {
        if (this.getShaderParameter(shader, this.SHADER_TYPE) === this.FRAGMENT_SHADER) globalThis.__textures = Math.max(globalThis.__textures, (source.match(/^\s*uniform\s[^;]*sampler[^;]*;/gm) ?? []).length);
        return was.call(this, shader, source);
      };
    });
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(gm, "system");
    await more(gm, "Make a system");
    const dlg = gm.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
    await dlg.getByRole("button", { name: "Try a sample save" }).click();
    await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().waitFor({ timeout: 15000 });
    await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click();
    await go(gm, "surface");

    // The map and its landmarks.
    await gm.waitForSelector("[data-surface] [data-landmark-row]", { timeout: 30000 });
    const rows = await gm.locator("[data-landmark-row]").count();
    assert.ok(rows >= 3, `landmarks listed: ${rows}`);
    assert.ok((await gm.locator("[data-landmark]").count()) >= 3, "landmarks pinned on the map");
    await shot(gm, "sl1-map");
    // UF4: the map fills the picture beside the card (the info panel), the words say where, the scale bar is in km.
    assert.match(await gm.locator("[data-info-panel]").innerText(), /Pick a landmark/);
    assert.match(await gm.locator("[data-frame-words]").innerText(), /Where to land on Earth/);
    assert.equal(await gm.locator("[data-scale-bar]").getAttribute("data-scale-bar"), "km", "the map's scale bar is in kilometres");
    {
      const m = await gm.locator("[data-site-map]").boundingBox();
      assert.ok(m.width > 700, `the map is drawn large in the picture: ${Math.round(m.width)} px`);
      assert.equal(await gm.locator(".area-card [data-landmark-row]").count(), 0, "no card area beside the frame");
    }

    // Find a place: the kinds of land this world has, and a press goes to one; a second press of it goes to another.
    await gm.locator("[data-find-place]").click();
    await gm.locator("[data-land-kinds]").waitFor({ timeout: 60000 });
    const kinds = await gm.locator("[data-land-kind]").evaluateAll((b) => b.map((x) => x.getAttribute("data-land-kind")));
    assert.ok(kinds.includes("landform:flat") && kinds.filter((k) => k.startsWith("climate:")).length > 1, `the kinds of land on Earth: ${kinds.join(", ")}`);
    const climate = gm.locator("[data-land-kind^='climate:']").first();
    const siteNow = () => gm.locator("[data-surface]").getAttribute("data-site");
    await climate.click();
    await gm.locator("[data-found-place]").waitFor({ timeout: 30000 });
    const firstPlace = await siteNow();
    assert.ok(firstPlace, "a site is chosen");
    await climate.click();
    await gm.waitForFunction((was) => document.querySelector("[data-surface]")?.getAttribute("data-site") !== was, firstPlace, { timeout: 30000 });
    await shot(gm, "sl1-kinds");
    await gm.locator("[data-find-place]").click();
    await gm.locator("[data-land-kinds]").waitFor({ state: "detached", timeout: 5000 });

    // A landmark on land: the highest peak.
    const land = gm.locator("[data-landmark-row^='peak']").first();
    await land.click();
    await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 15000 });
    const verdict = await gm.locator("[data-surface]").getAttribute("data-verdict");
    assert.ok(verdict, "a verdict");
    for (const k of ["slope", "roughness", "touchdown"]) assert.equal(await gm.locator(`[data-hazard='${k}']`).count(), 1, `${k} judged`);
    await shot(gm, "sl1-site");

    // Press anywhere: a spot inland on the largest continent. Where that is depends on the drawn world, so the press
    // goes where the kernel's own "largest continent" landmark is pinned (a press on the map there, not on the pin).
    const map = gm.locator("[data-site-map]");
    const big = await gm.locator("[data-landmark-row]", { hasText: "largest continent" }).first().getAttribute("data-landmark-row");
    const pinAt = await gm.locator(`[data-landmark='${big}']`).evaluate((b) => [parseFloat(b.style.left), parseFloat(b.style.top)]);
    const siteBefore = await gm.locator("[data-surface]").getAttribute("data-site");
    await map.evaluate((m, [px, py]) => {
      const r = m.getBoundingClientRect();
      m.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + (px / 100) * r.width, clientY: r.top + (py / 100) * r.height }));
    }, pinAt);
    const pressed = [90 - (180 * pinAt[1]) / 100, -180 + (360 * pinAt[0]) / 100];
    await gm.waitForFunction((b) => { const s = document.querySelector("[data-surface]")?.getAttribute("data-site"); return s && s !== b; }, siteBefore, { timeout: 15000 });
    {
      const [la, lo] = (await gm.locator("[data-surface]").getAttribute("data-site")).split(",").map(Number);
      assert.ok(Math.abs(la - pressed[0]) < 1 && Math.abs(lo - pressed[1]) < 1, `the press lands where pressed: ${la},${lo} vs ${pressed}`);
    }
    await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 15000 });

    // Land: the flown descent with the kernel's log, then skip to the ground.
    await gm.locator("[data-land]").click();
    await gm.waitForSelector("[data-surface][data-phase='flying']", { timeout: 30000 });
    await gm.waitForSelector("[data-surface]:not([data-tier=''])", { timeout: 20000 });
    await gm.waitForSelector("[data-descent-log]");
    await gm.waitForTimeout(3000);
    await shot(gm, "sl1-flying");
    await gm.waitForTimeout(6000);
    await shot(gm, "sl1-flying-low");
    await gm.locator("[data-skip]").click();
    await gm.waitForSelector("[data-surface][data-phase='down']");
    const floor = Number(await gm.locator("[data-surface]").getAttribute("data-floor-m"));
    assert.ok(floor > 50 && floor < 120, `the ground at the kernel's fact floor: ${floor} m`);
    // The 3D diagram is the kernel's ground alone; finer ground is drawn in True (GU2).
    assert.match(await gm.locator("[data-ground-note]").innerText(), /kernel's ground alone/);
    // UF4: on the ground the note is in the info panel, the words line says where, and the scale bar is where the middle
    // of the picture meets the ground (in metres while looking down a little).
    assert.equal(await gm.locator("[data-info-panel] [data-ground-note]").count(), 1, "the ground's note is in the card");
    assert.match(await gm.locator("[data-frame-words]").innerText(), /On Earth.* at .*the ground is the kernel's to \d+ m/);
    await gm.waitForTimeout(800);
    await shot(gm, "sl1-ground-chart");

    // Walk: forward moves the eye.
    const before = await gm.locator("[data-surface]").getAttribute("data-walk");
    await gm.locator("[data-ground]").focus();
    await gm.keyboard.down("ArrowUp");
    await gm.waitForTimeout(1200);
    await gm.keyboard.up("ArrowUp");
    const after = await gm.locator("[data-surface]").getAttribute("data-walk");
    assert.notEqual(after, before, `walking moves: ${before} -> ${after}`);
    // STG5b: a drag turns the head as a walker's does, through the one camera controller: dragging right looks right
    // (the compass heading grows by about 0.004 rad a pixel, 100 px about 23 degrees), and a drag never walks.
    const heading = async () => Number((await gm.locator("[data-surface-hud] span").first().innerText()).match(/(\d+)°/)[1]);
    const h0 = await heading();
    const gbox = await gm.locator("[data-ground]").boundingBox();
    await gm.mouse.move(gbox.x + gbox.width / 2, gbox.y + gbox.height / 2);
    await gm.mouse.down();
    await gm.mouse.move(gbox.x + gbox.width / 2 + 50, gbox.y + gbox.height / 2, { steps: 4 });
    await gm.mouse.move(gbox.x + gbox.width / 2 + 100, gbox.y + gbox.height / 2, { steps: 4 });
    await gm.mouse.up();
    await gm.waitForFunction((h) => { const t = document.querySelector("[data-surface-hud] span")?.textContent ?? ""; const m = t.match(/(\d+)°/); return m && Number(m[1]) !== h; }, h0, { timeout: 5000 });
    const turned = ((await heading()) - h0 + 360) % 360;
    assert.ok(turned > 18 && turned < 28, `a drag right of 100 px turns the walker right about 23 degrees: ${turned}`);
    assert.equal(await gm.locator("[data-surface]").getAttribute("data-walk"), after, "a drag never walks");

    // Every look draws.
    if (TRUE) {
      await style(gm, "True");
      await gm.waitForSelector("[data-surface][data-look='true']");
      // VP4 part 2b: True is placed on the land-true recipe (tier|level|rest|frames). It rains at this site, so the
      // view never rests here (sharpening at rest is checked on the finish itself, enlarge.e2e).
      await gm.waitForSelector("[data-surface] canvas[data-quality^='gpu-']", { timeout: 30000 });
      // The baked ground (GU2): levels below the fact floor round the eye, down to centimetres, named in the note.
      await gm.waitForFunction(() => Number(document.querySelector("[data-surface]")?.getAttribute("data-ground-levels")) >= 8, null, { timeout: 30000 });
      assert.match(await gm.locator("[data-ground-note]").innerText(), /down to \d+ cm round the eye/);
      const textures = await gm.evaluate(() => globalThis.__textures);
      assert.ok(textures > 4 && textures <= 16, `the ground reads no more textures than every device has: ${textures}`);
      // Then the kernel's ground character and landforms arrive (GU3's read) and the baked ground is made from them.
      await gm.waitForFunction(() => document.querySelector("[data-surface]")?.hasAttribute("data-ground-landforms"), null, { timeout: 30000 });
      assert.match(await gm.locator("[data-ground-note]").innerText(), /kernel's ground character sample by sample/);
      // FE3: the cloud over the site is the one the world is drawn with from orbit.
      await gm.waitForSelector("[data-surface][data-cloud-from='orbit']", { timeout: 60000 });
      await gm.waitForTimeout(800);
      await shot(gm, "sl1-ground-true");
      // The one HUD over True (19.2): the same elements as over Chart, each with its own tick in the HUD chip's list.
      await view(gm, "HUD", "Names and lines");
      await gm.waitForSelector("[data-surface-hud]");
      for (const id of ["scale", "depth", "outside"]) assert.equal(await gm.locator(`[data-surface-hud] [data-hud-el="${id}"]`).count(), 1, `${id} drawn over True`);
      const tick = async (id, on) => {
        const box = gm.locator(`[data-chip-tray] [data-hud-element="${id}"]`);
        if (!(await box.count())) await gm.locator('[data-frame-chips] [data-frame-chip="HUD"]').click();
        await box.waitFor({ timeout: 5000 });
        if ((await box.isChecked()) !== on) await box.click();
        await gm.waitForFunction(([i, v]) => document.querySelector(`[data-chip-tray] [data-hud-element="${i}"]`)?.checked === v, [id, on], { timeout: 5000 });
        await gm.locator('[data-frame-chips] [data-frame-chip="HUD"]').click();
        await gm.locator("[data-chip-tray]").waitFor({ state: "detached", timeout: 5000 });
      };
      await tick("outside", false);
      await gm.waitForFunction(() => !document.querySelector('[data-surface-hud] [data-hud-el="outside"]'), null, { timeout: 5000 });
      assert.equal(await gm.locator('[data-surface-hud] [data-hud-el="scale"]').count(), 1, "the other elements stay");
      await tick("outside", true);
      await gm.waitForSelector('[data-surface-hud] [data-hud-el="outside"]', { timeout: 5000 });
      await gm.waitForTimeout(400);
      await shot(gm, "sl1-ground-true-hud");
      await view(gm, "HUD", "Off");
      await gm.waitForSelector("[data-surface-hud]", { state: "detached", timeout: 5000 });
      await gm.locator("[data-hour]").fill("-5.5");
      await gm.waitForTimeout(500);
      await shot(gm, "sl1-ground-true-morning");
      // Night: the stars come out over the site and the eye opens up to see them (SL-night).
      await gm.waitForSelector("[data-surface]:not([data-stars='0'])", { timeout: 20000 }).catch(async (e) => { console.log(await gm.locator("[data-surface]").evaluateAll((l) => l.map((x) => x.outerHTML.slice(0, 600)))); throw e; });
      let darkest = { at: 0, exposure: 0 };
      for (let h = -12; h <= 12; h += 2) {
        // The slider is in the world's local hours (LR2).
        await gm.locator("[data-hour]").fill(String(h));
        await gm.waitForTimeout(150);
        const e = Number(await gm.locator("[data-surface]").getAttribute("data-exposure"));
        if (e > darkest.exposure) darkest = { at: h, exposure: e };
      }
      assert.ok(darkest.exposure > 600, `the eye opens up at night: exposure ${darkest.exposure}`);
      await gm.locator("[data-hour]").fill(String(darkest.at));
      await gm.waitForTimeout(600);
      // The sky arrives in steps, its faint stars last: 242 at first, 5064 some 15 s later on a fast machine (15 Dec 2026).
      await gm.waitForFunction(() => Number(document.querySelector("[data-surface]")?.getAttribute("data-stars")) > 500, null, { timeout: 60000 }).catch(() => {});
      const stars = Number(await gm.locator("[data-surface]").getAttribute("data-stars"));
      assert.ok(stars > 500, `stars over the site: ${stars}`);
      await shot(gm, "sl1-ground-true-night");
      // The band, the galaxies and the nebulae come after the stars, behind everything else (Alex, 22 Dec 2026: nebulae always).
      await gm.waitForSelector("[data-surface][data-nebulae]", { timeout: 240000 });
      await gm.waitForTimeout(600);
      await shot(gm, "y5q-ground-night-nebulae");
      // One light system (LT1): the walker's own lamp lights the ground at night; the eye settles on what it lights, so
      // the exposure falls from the starlit night's, and the lamp is drawn.
      // One press each way, toggled in the page: the picture runs on (the sea moves) and software GL on the CI runners takes
      // seconds a frame, which Playwright's check() waits on many times over.
      const carry = (on) => gm.locator("[data-carry-lamp]").evaluate((el, v) => { if (el.checked !== v) el.click(); }, on);
      await carry(true);
      // Software GL on the CI runners draws a True frame in seconds, so wait for the frame that takes up the lamp.
      await gm.waitForSelector("[data-surface][data-lamps-drawn='1']", { timeout: 60000 }).catch(async (e) => { console.log(await gm.locator("[data-surface]").evaluateAll((l) => l.map((x) => x.outerHTML.slice(0, 600)))); throw e; });
      await gm.waitForTimeout(600);
      const lit = Number(await gm.locator("[data-surface]").getAttribute("data-exposure"));
      assert.ok(lit < darkest.exposure, `the eye settles on the lamp-lit ground: exposure ${lit} after ${darkest.exposure}`);
      await shot(gm, "lt1-ground-true-night-lamp");
      await carry(false);
      await gm.locator("[data-hour]").fill("-5.25");
      await gm.locator("[data-drone]").check();
      await gm.waitForTimeout(500);
      await shot(gm, "sl1-ground-true-drone");
    }
    await style(gm, "Wireframe");
    await gm.waitForSelector("[data-surface][data-look='wireframe']");
    await gm.waitForTimeout(500);
    await shot(gm, "sl1-ground-wireframe");
    // How many cells it draws is a slider beside the looks, there only while Wireframe is; the tray stays open under it,
    // and the choice is kept.
    {
      await gm.locator('[data-frame-chip="View style"]').click();
      const slider = gm.locator("[data-chip-tray] [data-wire-detail]");
      assert.equal(await slider.getAttribute("aria-valuetext"), "Some");
      await slider.fill("0");
      assert.equal(await slider.getAttribute("aria-valuetext"), "Very few");
      assert.equal(await gm.evaluate(() => localStorage.getItem("sse4.wire-detail")), "0");
      await slider.fill("2");
      await gm.locator('[data-frame-chip="View style"]').click();
    }
    // WF1 (megastructures design 13): each press on Wireframe while it is shown moves to the next look (Lines, Vector,
    // Flat, Flat lit), round to the first; the button and the ground say which.
    {
      await gm.locator('[data-frame-chip="View style"]').click();
      const offered = await gm.locator('[data-chip-tray] [role="group"] button').evaluateAll((bs) => bs.map((b) => b.textContent.trim()));
      assert.equal(offered.length, 3, `three styles on the ground, no 3D (18.9): ${offered}`);
      await gm.locator('[data-frame-chip="View style"]').click();
      const wf = { click: () => style(gm, "Wireframe"), innerText: () => gm.locator('[data-frame-chip="View style"]').innerText() };
      const order = ["lines", "vector", "flat", "flat-lit"];
      const first = await gm.locator("[data-surface]").getAttribute("data-wire");
      assert.ok(order.includes(first), `a look is named: ${first}`);
      let at = first;
      for (let i = 0; i < 4; i++) {
        await wf.click();
        at = order[(order.indexOf(at) + 1) % 4];
        await gm.waitForSelector(`[data-surface][data-wire='${at}']`, { timeout: 5000 });
        assert.match(await wf.innerText(), /Wireframe \u00b7 (Lines|Vector|Flat|Flat lit)/);
        await gm.waitForTimeout(400);
        await shot(gm, `wf-ground-${at}`);
      }
      assert.equal(at, first, "four presses come round to the look it started on");
    }
    await style(gm, "Chart");
    await gm.waitForSelector("[data-surface][data-look='3d']");
    await gm.locator("[data-take-off]").click();
    await gm.waitForSelector("[data-surface][data-phase='choose']");

    // A site link with Land open (found by the photoreal shoot): on the same world it is taken (the address bar,
    // written from the last landing between popstate and hashchange, used to send Land back there), and from another
    // world the new world draws (the drawing stayed bound to the old world's canvas, and the ground showed blank).
    const here = decodeURIComponent(await gm.evaluate(() => location.hash));
    const sys = here.match(/u:[^/~?]+\/sys:[^/~?]+/)[0];
    const earth = here.match(/u:[^/~?]+\/sys:[^/~?]+\/body:[^/~?]+/)[0];
    const link = (w, site) => `#chart/world/${encodeURIComponent(sys)}/${encodeURIComponent(w)}~surface?site=${site}`;
    const landHere = async () => {
      await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 30000 });
      await gm.locator("[data-land]").click();
      await gm.waitForSelector("[data-surface][data-phase='flying'], [data-surface][data-phase='down']", { timeout: 30000 });
      if (await gm.locator("[data-skip]").count()) await gm.locator("[data-skip]").click();
      await gm.waitForSelector("[data-surface][data-phase='down']", { timeout: 30000 });
    };
    await gm.evaluate((h) => (location.hash = h), link(earth, "12.5,77"));
    await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-site") === "12.50,77.00", null, { timeout: 30000 });
    await landHere();
    // Away to the world's Body screen and back by a link with a new site, as the shoot does.
    await gm.evaluate((h) => (location.hash = h), `#chart/world/${encodeURIComponent(sys)}/${encodeURIComponent(earth)}~body`);
    await gm.waitForTimeout(1500);
    await gm.evaluate((h) => (location.hash = h), link(earth, "-20.25,30.5"));
    await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-site") === "-20.25,30.50", null, { timeout: 30000 });
    // The sample's Moon, by its own id in the save. (By number until 26 Dec 2026: ids changed, and this went back to Earth unseen.)
    const other = earth.replace(/body:@earth$/, "body:@moon");
    assert.notEqual(other, earth, `the Moon's address, from ${earth}`);
    await gm.evaluate((h) => (location.hash = h), link(other, "5,40"));
    await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-site") === "5.00,40.00", null, { timeout: 60000 });
    // Nothing grows there, so nothing that grows is offered.
    await gm.locator("[data-find-place]:not([disabled])").click({ timeout: 60000 });
    await gm.locator("[data-land-kinds]").waitFor({ timeout: 60000 });
    assert.equal(await gm.locator("[data-land-kind='landform:flat']").count(), 1, "flat ground on the Moon");
    assert.equal(await gm.locator("[data-land-kind^='living:']").count(), 0, "no woods on the Moon");
    await shot(gm, "sl1-kinds-moon");
    await landHere();

    assert.deepEqual(errors, [], `no page errors: ${errors.join("; ")}`);
    console.log(`${name}: surface ok (verdict ${verdict}, floor ${floor} m, walked ${before} -> ${after})`);
    await browser.close();
  }
} finally {
  server.kill();
}
