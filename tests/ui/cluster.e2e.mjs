// V9 part 2 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/cluster.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The Galaxies nearby level's Halo cells screen draws one halo cell from the
// kernel's halo_cell: haloes as dots over the web, the biggest picked with its
// ledger and the mass function. A smaller halo is picked; a neighbouring cell
// and a higher floor redraw; "Chart this galaxy" opens that very halo in the
// galaxy chart. Then the level itself in the one frame (UF2): Galaxies nearby
// round home, its reach and card in the info panel, our satellites' time on the
// frame's time bar, Chart laid in space, True, Free. Night chart and phone too.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, level, levelList, more, view } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
// What a galaxy nobody has named goes by: its number, or the name the catalogue has it under.
const called = (key) => (/^\d+$/.test(key) ? `Halo ${key}` : key.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" "));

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
    // The level's Halo cells screen: the catalogue of one halo cell (V9 part 2, GZ12).
    await go(gm, "cells");
    await gm.waitForSelector(".clu.cells [data-halo-dot]", { timeout: 30000 });
    const clu = gm.locator(".clu.cells");
    // GZ12: the map opens on home's own cell with home picked; that cell is "Milky Way neighbourhood" wherever it is.
    await clu.locator("[data-is-home]").waitFor({ timeout: 30000 });
    const ourCell = await clu.getAttribute("data-cell");
    assert.equal(await clu.locator(".ledger h3").innerText(), "Milky Way");
    await gm.waitForFunction((c) => window.__places.at(-1)?.id === `cell:${c}`, ourCell, { timeout: 30000 });
    assert.equal((await gm.evaluate(() => window.__places.at(-1))).name, "Milky Way neighbourhood");
    assert.equal(await clu.locator("[data-cell-name]").innerText(), "Milky Way neighbourhood");
    assert.equal(await clu.locator("[data-make-home]").count(), 0, "Make this home is on the Edit desk only");
    // Then to the middle cell, which is named after its own biggest galaxy unless home is there.
    for (const [axis, v] of ourCell.split(".").map((x, i) => [i, Number(x)]))
      for (let k = 0; k < Math.abs(v); k++) await clu.locator(`[data-move='${"xyz"[axis]}${v > 0 ? "-" : "+"}']`).click();
    await gm.waitForFunction(() => document.querySelector(".clu.cells")?.getAttribute("data-cell") === "0.0.0", null, { timeout: 30000 });
    await gm.waitForFunction(() => window.__places.at(-1)?.id === "cell:0.0.0", null, { timeout: 30000 });
    const n = await clu.locator("[data-halo-dot]").count();
    assert.ok(n >= 5, `haloes drawn (${n})`);
    assert.equal(await clu.locator("circle.halo.big").count(), 1, "the biggest marked");
    assert.match(await clu.locator("[data-lede]").innerText(), /megaparsecs.*haloes/);
    assert.ok((await clu.locator("[data-mass-function] rect.drawn").count()) >= 3, "mass function bars");
    const top = await clu.locator("[data-halo-ledger]").getAttribute("data-halo-ledger");
    {
      const p = await gm.evaluate(() => window.__places.at(-1));
      assert.equal(p.scale, "cluster");
      assert.equal(p.id, "cell:0.0.0");
      assert.match(p.name, ourCell === "0.0.0" ? /^Milky Way neighbourhood$/ : /^[A-Z][a-z]+ neighbourhood$/);
      assert.ok(p.children.length >= 5 && p.children.length <= 24, `galaxies below (${p.children.length})`);
      assert.match(p.children[0].id, /cell:0\.0\.0\/halo:[\w-]+$/);
      assert.equal(p.children[0].name, called(await clu.locator("circle.halo.big").getAttribute("data-halo-dot")), "the biggest first");
    }
    assert.ok(top, "a halo is picked");
    await gm.waitForFunction(() => document.querySelector(".clu.cells canvas") !== null);
    await gm.waitForTimeout(600);
    await shot(gm, "v9-cluster");

    // Another halo: its ledger.
    const other = await clu.locator("[data-halo-dot]").first().getAttribute("data-halo-dot");
    await clu.locator(`[data-halo-dot='${other}']`).dispatchEvent("click");
    await gm.waitForFunction((k) => document.querySelector(".clu.cells [data-halo-ledger]")?.getAttribute("data-halo-ledger") === k, other);
    // A neighbouring cell, then back; a higher floor shows fewer.
    await clu.locator("[data-move='x+']").click();
    await gm.waitForFunction(() => document.querySelector(".clu.cells")?.getAttribute("data-cell") === "1.0.0", null, { timeout: 30000 });
    await gm.waitForFunction(() => window.__places.at(-1)?.id === "cell:1.0.0");
    await clu.locator("[data-move='x-']").click();
    await gm.waitForFunction(() => document.querySelector(".clu.cells")?.getAttribute("data-cell") === "0.0.0", null, { timeout: 30000 });
    // Which floor first drops a halo depends on the drawn cell (all ten may be past 1e11), so raise it step by step:
    // no floor shows more, and some floor shows fewer.
    let fewer = false;
    for (const floor of ["1e11", "1e12"]) {
      await clu.locator("[data-min]").selectOption(floor);
      await gm.waitForFunction(() => document.querySelector(".clu.cells [data-halo-dot]") && !document.querySelector(".clu.cells .hint")?.textContent?.includes("drawing the haloes"), null, { timeout: 30000 });
      await gm.waitForTimeout(300);
      const k = await clu.locator("[data-halo-dot]").count();
      assert.ok(k <= n, `a higher floor never shows more (${floor}: ${k} of ${n})`);
      if (k < n) { fewer = true; break; }
    }
    assert.ok(fewer, "a higher floor shows fewer");
    await clu.locator("[data-min]").selectOption("1e11");

    // Find a home: first like the Milky Way (whatever the nearby cells hold), then a wider wish that must find some;
    // going to one moves the map to its cell and picks it.
    await clu.locator(".find summary").click();
    await clu.locator("[data-find-search]").click();
    await clu.locator("[data-find-said]").waitFor({ timeout: 120000 });
    const mw = await clu.locator("[data-find-said]").innerText();
    await clu.locator("[data-wish='neighbour']").selectOption("any");
    await clu.locator("[data-wish='quiet_gyr']").fill("0");
    await clu.locator("[data-find-search]").click();
    await gm.waitForFunction(() => Number(document.querySelector(".clu.cells [data-find-home]")?.getAttribute("data-find-home")) >= 1 && document.querySelector(".clu.cells [data-find-said]"), null, { timeout: 120000 });
    const home = await clu.locator("[data-find-go]").first().getAttribute("data-find-go");
    assert.match(await clu.locator(".fits li").first().innerText(), /a halo of .* suns/);
    await shot(gm, "v9-find-home");
    await clu.locator("[data-find-go]").first().click();
    const homeCell = /cell:(-?\d+)\.(-?\d+)\.(-?\d+)\//.exec(home).slice(1, 4).join(".");
    await gm.waitForFunction((c) => document.querySelector(".clu.cells")?.getAttribute("data-cell") === c, homeCell, { timeout: 30000 });
    await gm.waitForFunction((k) => document.querySelector(".clu.cells [data-halo-ledger]")?.getAttribute("data-halo-ledger") === k, home.split("halo:").pop(), { timeout: 30000 });
    if (homeCell !== "0.0.0") {
      for (const [axis, v] of homeCell.split(".").map((x, i) => [i, Number(x)]))
        for (let k = 0; k < Math.abs(v); k++) await clu.locator(`[data-move='${"xyz"[axis]}${v > 0 ? "-" : "+"}']`).click();
      await gm.waitForFunction(() => document.querySelector(".clu.cells")?.getAttribute("data-cell") === "0.0.0", null, { timeout: 30000 });
    }

    // Chart this galaxy: the galaxy chart opens on that very halo.
    const key = await clu.locator("[data-halo-ledger]").getAttribute("data-halo-ledger");
    await clu.locator("[data-chart-galaxy]").click();
    await gm.waitForSelector(".gal [data-ring]", { timeout: 30000 });
    await gm.waitForFunction((k) => new RegExp(`cell:0\\.0\\.0/halo:${k}$`).test(document.querySelector(".gal")?.getAttribute("data-galaxy") ?? ""), key, { timeout: 30000 });
    assert.match(await gm.locator(".gal h2").innerText(), new RegExp(/^\d+$/.test(key) ? `Halo ${key}, cell 0\\.0\\.0` : called(key)));
    await shot(gm, "v9-cluster-charted");
    // And up a level to Halo cells, which keeps the halo picked.
    await level(gm, "nearby");
    await gm.waitForFunction(() => window.__places.at(-1)?.scale === "cluster" && window.__places.at(-1)?.name === "Milky Way neighbourhood", null, { timeout: 60000 });
    await go(gm, "cells");
    await gm.waitForFunction((k) => document.querySelector(".clu.cells [data-halo-ledger]")?.getAttribute("data-halo-ledger") === k, key, { timeout: 30000 });

    // Galaxies nearby in the one frame (UF2; GZ5, GZ6): centred on our galaxy, from the kernel's sky. The picture fills
    // the frame, the reach and the galaxy's card are the info panel, the words and our satellites' time are the frame's.
    await (await levelList(gm)).locator('[data-go="cluster"]').click();
    const near = gm.locator(".clu:not(.cells)");
    await gm.waitForFunction(() => Number(document.querySelector(".clu [data-nearby]")?.getAttribute("data-nearby")) > 0, null, { timeout: 120000 });
    const inGroup = Number(await near.locator("[data-nearby]").getAttribute("data-nearby"));
    assert.equal(await near.locator("[data-home-galaxy]").count(), 1, "our galaxy is at the middle");
    // Chart laid in space (18.10): three styles, and from Above the flat page with the frame's scale bar.
    await gm.locator('[data-frame-chip="View style"]').click();
    const styles = await gm.locator('[data-chip-tray] [role="group"] button').evaluateAll((bs) => bs.map((b) => b.textContent.trim()));
    assert.equal(styles.length, 3, `three styles, no 3D (18.9): ${styles}`);
    await gm.keyboard.press("Escape");
    assert.equal(await near.getAttribute("data-cluster-style"), "chart");
    assert.equal(await near.getAttribute("data-cluster-seen"), "above");
    assert.match(await gm.locator(".scale-at").innerText(), /parsecs/);
    assert.match(await gm.locator("[data-frame-words]").innerText(), /galaxies within 1\.5 Mpc of ours/);
    await view(gm, "HUD", "Names and lines");
    await shot(gm, "gz5-nearby-group");
    // LG2: each non-satellite galaxy carries its drift against ours as an arrow, seen over the neighbourhood; none when
    // the arrows are off. In the group the one big neighbour drifts too little to draw.
    await near.locator("[data-reach='neighbourhood']").click();
    await near.locator("[data-drift-arrows]").waitFor({ state: "attached", timeout: 30000 });
    assert.ok(Number(await near.locator("[data-drift-arrows]").getAttribute("data-drift-arrows")) > 20, "the neighbourhood's galaxies carry drift arrows");
    await shot(gm, "lg2-drift");
    await near.locator("[data-drift-span]").selectOption("0");
    assert.equal(await near.locator("[data-drift-arrows]").count(), 0, "arrows off");
    await near.locator("[data-drift-span]").selectOption("5");
    await near.locator("[data-reach='group']").click();
    // GZ6: the group's edge under HUD (the zero-velocity sphere), then our own satellites on their orbits in the frame's time.
    await near.locator("[data-group-edge]").waitFor({ timeout: 30000 });
    const edgeMpc = Number(await near.locator("[data-group-edge]").getAttribute("data-group-edge"));
    assert.ok(edgeMpc > 0.5 && edgeMpc < 3, `the group's edge is about a megaparsec out (${edgeMpc} Mpc)`);
    await near.locator("[data-reach='satellites']").click();
    const time = gm.locator("[data-frame-time]");
    await time.waitFor({ timeout: 30000 });
    const streamsNow = await near.locator("[data-stream]").count();
    assert.ok(streamsNow > 0, "torn-apart satellites drawn as streams under HUD");
    const marks = (await time.locator("[data-mark-at]").evaluateAll((ms) => ms.map((m) => Number(m.getAttribute("data-mark-at"))))).sort((a, b) => a - b);
    assert.ok(marks.length >= 2, `first infall and now on the time bar (${marks.length})`);
    const [tFirst, tNow] = [marks[0], marks.at(-1)];
    assert.equal(Number(await time.getAttribute("data-at")), tNow, "the time bar opens at the campaign's date");
    await shot(gm, "gz6-satellites-now");
    // Run: satellites on their orbits from the first infall; stopped in the past.
    await time.locator(`[data-mark-at='${tFirst}']`).click();
    await time.locator("[data-run]").click();
    await gm.waitForFunction(() => document.querySelectorAll(".clu [data-ghost]").length > 0, null, { timeout: 10000 });
    await gm.waitForTimeout(1500);
    await time.locator("[data-run]").click();
    assert.ok(Number(await time.getAttribute("data-at")) < tNow, "stopped in the past");
    assert.match(await gm.locator("[data-frame-words]").innerText(), /Gyr after the Big Bang: \d+ satellites on their orbits/);
    // A typed date halfway through the history: some have fallen in, some are yet to.
    const mid = Math.round(((tFirst + tNow) / 2) * 100) / 100;
    await time.locator("[data-frame-date]").fill(String(mid));
    await time.locator("[data-frame-date]").press("Enter");
    await gm.waitForFunction((m) => Math.abs(Number(document.querySelector("[data-frame-time]")?.getAttribute("data-at")) - m) < 0.02, mid, { timeout: 5000 });
    const midGhosts = await near.locator("[data-ghost]").count();
    assert.ok(midGhosts > 0, "satellites on their orbits halfway through");
    await shot(gm, "gz6-satellites-play");
    // Now: the campaign's date again, the sky's own satellites back.
    await time.locator(`[data-mark-at='${tNow}']`).click();
    await gm.waitForFunction(() => document.querySelectorAll(".clu [data-ghost]").length === 0, null, { timeout: 5000 });
    await near.locator("[data-reach='group']").click();
    await near.locator("[data-reach='neighbourhood']").click();
    await gm.waitForFunction((n) => Number(document.querySelector(".clu [data-nearby]")?.getAttribute("data-nearby")) > n, inGroup, { timeout: 30000 });
    const inHood = Number(await near.locator("[data-nearby]").getAttribute("data-nearby"));
    assert.equal(await gm.locator("[data-frame-time]").count(), 0, "no satellites' time beyond the group");
    const morphs = await near.locator("[data-galaxy]").evaluateAll((gs) => [...new Set(gs.map((g) => g.getAttribute("data-morphology")))]);
    assert.ok(morphs.length >= 2, `several kinds of galaxy: ${morphs.join()}`);
    // Bound pairs under HUD, from the cells' own neighbours (read in the background, one cell at a time).
    await gm.waitForFunction(() => document.querySelectorAll(".clu [data-bound-pair]").length > 0, null, { timeout: 120000 });
    const pairsSeen = await near.locator("[data-bound-pair]").count();
    // GZ6 part 3: the web's threads under HUD, on our disc's plane, from a web slice through home.
    await near.locator("[data-web-threads]").waitFor({ timeout: 60000 });
    await shot(gm, "gz5-nearby-neighbourhood");
    // A galaxy a person could press: one under the card or a chip cannot be.
    const clear = await near.locator("[data-galaxy]").evaluateAll((gs) => gs.map((g, i) => { const r = g.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("[data-galaxy]") === g ? i : -1; }).filter((i) => i >= 0));
    assert.ok(clear.length > 0, "some galaxy is clear of the card and chips");
    await near.locator("[data-galaxy]").nth(clear.at(-1)).click({ force: true });
    await gm.waitForFunction(() => !!document.querySelector(".clu [data-galaxy-card]")?.getAttribute("data-galaxy-card"), null, { timeout: 10000 });
    assert.match(await near.locator("[data-galaxy-card]").innerText(), /light takes .* to reach us/);
    await view(gm, "Seen from", "Edge-on");
    await view(gm, "Scale", "Real");
    await gm.waitForFunction(() => document.querySelector(".clu [data-nearby-scale]")?.getAttribute("data-nearby-scale") === "real", null, { timeout: 10000 });
    await shot(gm, "gz5-nearby-edge-real");
    await view(gm, "Scale", "Readable");
    await view(gm, "Seen from", "Tilted");
    // The wheel goes on past a level's ends until `there` is on the page, and nothing of the last level is left over it.
    const wheel = async (way, there) => {
      const pic = await gm.locator("[data-level-page], [data-level-picture]").first().boundingBox();
      await gm.mouse.move(pic.x + pic.width * 0.35, pic.y + pic.height * 0.5);
      for (let i = 0; i < 90 && !(await gm.locator(there).count()); i++) {
        await gm.mouse.wheel(0, way === "in" ? -120 : 120);
        await gm.waitForTimeout(120);
      }
      await gm.locator(there).first().waitFor({ timeout: 60000 });
      await gm.waitForFunction(() => document.querySelector("[data-between-levels]")?.hidden, null, { timeout: 60000 });
    };
    let trueNote = "";
    if (TRUE) {
      // UR4b: True, the galaxies in 3D in the one picture behind the levels, ours among them; each marked one is where the
      // picture has it, and a press finds one that is only in the picture.
      await near.locator("[data-reach='group']").click();
      await view(gm, "View style", "True");
      await near.locator("[data-galaxies-3d]:not([data-galaxies-3d='0'])").waitFor({ timeout: 60000 });
      const inPicture = Number(await near.locator("[data-galaxies-3d]").getAttribute("data-galaxies-3d"));
      assert.ok(inPicture >= inHood, `every galaxy of the neighbourhood is in the picture (${inPicture} of ${inHood})`);
      assert.equal(await gm.locator("[data-level-picture]").count(), 1, "one picture behind the levels");
      assert.equal(await near.locator("[data-home-galaxy]").count(), 1);
      await shot(gm, "gz5-nearby-true");
      await near.locator("[data-reach='neighbourhood']").click();
      await gm.waitForTimeout(600);
      await shot(gm, "ur4b-nearby-neighbourhood-true");
      // The wheel goes on past the level's ends (Alex, 31 Dec 2026: "the mouse wheel to zoom from gaactic thread to pebble"):
      // in to our galaxy, out again through here to the web, in the one picture.
      await wheel("in", "[data-galaxy-3d]");
      await wheel("out", "[data-galaxies-3d]");
      await wheel("out", "[data-web-dist]");
      assert.equal(await gm.locator("[data-level-picture]").count(), 1, "one picture still");
      await shot(gm, "ur4b-wheel-to-the-web");
      await wheel("in", "[data-galaxies-3d]");
      await gm.waitForFunction(() => Number(document.querySelector(".clu [data-nearby]")?.getAttribute("data-nearby")) > 0, null, { timeout: 120000 });
      // Framed as Tilted again, however the web's slow turn left it.
      await view(gm, "Seen from", "Edge-on");
      await view(gm, "Seen from", "Tilted");
      trueNote = `, the wheel from there in to our galaxy, out to the web and back, True with ${inPicture} galaxies in 3D`;
    } else await view(gm, "View style", "Wireframe");
    await near.locator("[data-reach='group']").click();
    await view(gm, "Seen from", "Free");
    const map = near.locator("svg[data-nearby-turn]");
    assert.equal(await map.getAttribute("data-nearby-turn"), "0 60", "Free starts as Tilted");
    const box = await map.boundingBox();
    await gm.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
    await gm.mouse.down();
    await gm.mouse.move(box.x + box.width * 0.3 + 100, box.y + box.height / 2 + 40, { steps: 5 });
    await gm.mouse.up();
    const turned = await map.getAttribute("data-nearby-turn");
    assert.notEqual(turned, "0 60", "dragging turns it");
    await shot(gm, "gz5-nearby-true-free");
    // Chart opens on the flat page from Above (18.10); turned, it is the old 3D chart; Above lays it flat again.
    const styleSeen = () => gm.evaluate(() => { const c = document.querySelector(".clu[data-cluster-style]"); return `${c?.getAttribute("data-cluster-style")} ${c?.getAttribute("data-cluster-seen")}`; });
    await view(gm, "View style", "Chart");
    await gm.waitForFunction(() => document.querySelector(".clu[data-cluster-style]")?.getAttribute("data-cluster-style") === "chart", null, { timeout: 10000 });
    assert.equal(await styleSeen(), "chart above", "Chart opens from Above");
    await view(gm, "Seen from", "Tilted");
    await gm.waitForFunction(() => document.querySelector(".clu[data-cluster-seen]")?.getAttribute("data-cluster-seen") === "tilted", null, { timeout: 10000 });
    assert.equal(await styleSeen(), "chart tilted", "Chart turned in space");
    await view(gm, "Seen from", "Above");
    await gm.waitForFunction(() => document.querySelector(".clu[data-cluster-seen]")?.getAttribute("data-cluster-seen") === "above", null, { timeout: 10000 });
    // UR4e: the chart's wheel turns the page to the next level's: in to our galaxy, out to the whole web, and back.
    const pageOf = { galaxy: ".gal [data-level-page='galaxy']", nearby: ".clu [data-level-page='nearby']", filament: ".foam [data-level-page='filament']", web: ".foam [data-level-page='web']" };
    await wheel("in", pageOf.galaxy);
    await wheel("out", pageOf.nearby);
    await wheel("out", pageOf.filament);
    await wheel("out", pageOf.web);
    await shot(gm, "ur4e-chart-wheel-to-the-web");
    await wheel("in", pageOf.filament);
    await wheel("in", pageOf.nearby);
    assert.equal(await gm.locator("[data-level-page]").count(), 1, "one page at a time");
    assert.equal(await styleSeen(), "chart above", "still the chart, from Above");
    await gm.waitForFunction(() => Number(document.querySelector(".clu [data-nearby]")?.getAttribute("data-nearby")) > 0, null, { timeout: 120000 });
    const nearbyNote = `galaxies nearby: ${inGroup} in the group, ${inHood} in the neighbourhood (${morphs.join(", ")}), ${pairsSeen} bound pairs, the group's edge at ${edgeMpc} Mpc, ${streamsNow} streams, Run and a typed date with ${midGhosts} satellites halfway, web threads${trueNote}, Free turned to ${turned}, the chart's wheel in to our galaxy, out to the whole web and back`;

    // Make this home (GZ12 set_home), on the Edit desk only, from Halo cells: another halo becomes home, and its cell takes the name.
    await desk(gm, "Edit");
    await go(gm, "cells");
    await gm.waitForSelector(".clu.cells [data-halo-dot]", { timeout: 30000 });
    const dots = await clu.locator("[data-halo-dot]").evaluateAll((ds) => ds.map((d) => d.getAttribute("data-halo-dot")));
    const fresh = dots.find((k) => k !== null);
    await clu.locator(`[data-halo-dot='${fresh}']`).dispatchEvent("click");
    await gm.waitForFunction((k) => document.querySelector(".clu.cells [data-halo-ledger]")?.getAttribute("data-halo-ledger") === k, fresh);
    const madeHome = (await clu.locator("[data-is-home]").count()) === 0;
    if (madeHome) {
      await clu.locator("[data-make-home]").click();
      await clu.locator("[data-is-home]").waitFor({ timeout: 30000 });
      assert.match(await clu.locator("[data-is-home]").innerText(), /chosen with Make this home/);
    }
    assert.equal(await clu.locator("[data-cell-name]").innerText(), "Milky Way neighbourhood");
    await desk(gm, "Explore");

    await more(gm, "Night chart");
    await gm.waitForTimeout(400);
    await shot(gm, "v9-cluster-night");

    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
    collectErrors(phone, errors, "phone");
    await startAt(phone, base);
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(phone, "cluster");
    await phone.waitForFunction(() => Number(document.querySelector(".clu [data-nearby]")?.getAttribute("data-nearby")) > 0, null, { timeout: 120000 });
    await phone.waitForTimeout(600);
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `no sideways scroll on a phone (${over}px over)`);
    await shot(phone, "v9-cluster-phone", true);

    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`${name}: Halo cells from halo_cell: haloes over the web, biggest picked, ledger, mass function, neighbour cell, floor, find a home (${mw}), chart this galaxy, ${nearbyNote}, Make this home, night chart, phone`);
  }
} finally {
  server.kill();
}
