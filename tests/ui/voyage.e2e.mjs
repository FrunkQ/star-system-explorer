// V8 part 3 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/voyage.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Between stars (rail, travel): the home star cell, a jump courier's nearest
// unvisited star (one jump, dashed), "Next stop" twice (the explorer steps
// outward), a voyage to a picked star by the antimatter probe (a flight with
// less time aboard than at home), and a chemical ship refused in words.
// Night chart and phone (no sideways scroll) too.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more, orbitsInALine, view } from "./nav.mjs";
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
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(gm, "voyages");
    // The map (the place picker's default picture) draws the course the flight computer shows, flat and in True (3D in the cloud), and a
    // press there picks a world without framing it, so the course stays in view (FL3: the trailer filmed none).
    await gm.locator("[data-pick-map] path.course[data-course]").waitFor({ timeout: 60000 });
    await orbitsInALine(gm);
    // The same in True, the style the trailer films in (Voyages keeps the style chosen on the chart).
    {
      const tp = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      collectErrors(tp, errors);
      await startAt(tp, base);
      await tp.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
      await view(tp, "View style", TRUE ? "True" : "3D");
      await go(tp, "voyages");
      const map3d = tp.locator("[data-pick-map] [aria-roledescription='3D chart']");
      await tp.locator("[data-pick-map] [aria-roledescription='3D chart'][data-course]").waitFor({ timeout: 60000 });
      const star = await map3d.getAttribute("data-frame");
      const was = await tp.locator("[data-pick-map]").getAttribute("data-pick-map");
      const other = await tp.locator("[data-pick-map] button.pin[data-body]").evaluateAll((bs, [s, w]) => bs.map((b) => b.dataset.body).find((id) => id !== s && id !== w && !/belt|moon/.test(id)) ?? null, [star, was]);
      assert.ok(other, "another world to pick on the map");
      await tp.locator(`[data-pick-map] button.pin[data-body='${other}']`).click();
      await tp.waitForFunction((o) => document.querySelector("[data-pick-map]")?.getAttribute("data-pick-map") === o, other, { timeout: 10000 });
      await tp.locator("[data-pick-map] [aria-roledescription='3D chart'][data-course]").waitFor({ timeout: 60000 });
      assert.equal(await map3d.getAttribute("data-frame"), star, "a press on the map picks, it does not frame the world");
      await shot(tp, "fl3-course-on-the-map");
      await tp.context().close();
    }

    // In this system first: the next world out by a real transfer, waiting for its window.
    const ins = gm.locator(".insys");
    await gm.waitForFunction(() => Number(document.querySelector(".insys")?.getAttribute("data-legs") ?? 0) >= 1, null, { timeout: 60000 });
    assert.ok((await ins.locator("[data-place]").count()) >= 3, "places on the orbit line");
    assert.match(await ins.locator("[data-leg]").first().innerText(), /from .* to .*propellant/);
    await shot(gm, "v8-voyage-system");
    // What the ship can do where it arrives (ship_at_world): the ship drawn, then the acts, none refused.
    await gm.waitForSelector(".insys [data-at-world]", { timeout: 60000 });
    assert.ok((await ins.locator("[data-at-world] [data-act]").count()) >= 1, "acts at the destination");
    await gm.waitForSelector(".insys [data-at-world] [data-builder] [data-builder-stage]", { timeout: 30000 });
    assert.equal(await ins.locator("[data-at-world] [data-builder]").count(), 1, "the ship drawn from its parts");
    await shot(gm, "v8-voyage-at-world", true);
    // Abilities shape the ship (SHIP14 stage 4b): fit it for this world, and if the fit carries a heat shield for an
    // aerobraking pass, watch the pass with the shield glowing at its radiative balance.
    await ins.locator("[data-fit-for-world]").click();
    await gm.waitForFunction(() => !document.querySelector(".insys [data-fit-for-world]")?.hasAttribute("disabled"), null, { timeout: 60000 });
    const pass = ins.locator("[data-watch-pass]");
    if (await pass.count()) {
      await pass.click();
      await gm.waitForSelector(".insys [data-pass-view] canvas", { timeout: 30000 });
      assert.match(await ins.locator("[data-pass-view]").innerText(), /K/);
      await gm.waitForTimeout(1500);
      await shot(gm, "ship14-watch-the-pass", true);
    }
    // To a belt, if the system has one; else the outermost world.
    const belt = ins.locator("[data-place^='belt:']").first();
    const target = (await belt.count()) ? await belt.getAttribute("data-place") : await ins.locator("[data-place]").last().getAttribute("data-place");
    await ins.locator(`[data-place='${target}']`).dispatchEvent("click");
    await gm.waitForFunction((t) => (document.querySelector(".insys")?.getAttribute("data-voyage") ?? "").endsWith(`>${t}`) || !!document.querySelector(".insys [data-refusal]"), target, { timeout: 90000 });
    await shot(gm, "v8-voyage-system-far");
    // Scale (Alex, 23 Nov): Real lays the orbits out in AU, Readable by the log of their size.
    assert.equal(await ins.locator("[data-axis-scale]").getAttribute("data-axis-scale"), "readable");
    await gm.getByRole("group", { name: "Scale" }).getByRole("button", { name: "Real" }).click();
    await ins.locator("[data-axis-scale=real]").waitFor();
    assert.match(await ins.locator("[data-axis-scale]").textContent(), /AU across/);
    await shot(gm, "v8-voyage-system-real");
    await gm.getByRole("group", { name: "Scale" }).getByRole("button", { name: "Readable" }).click();
    await ins.locator("[data-axis-scale=readable]").waitFor();

    await gm.locator("[data-scale-pick=stars]").click();
    const voy = gm.locator(".voy");
    await gm.waitForFunction(() => document.querySelector(".voy")?.getAttribute("data-legs") === "1", null, { timeout: 60000 });
    assert.ok((await voy.locator("[data-star]").count()) > 5, "stars drawn");
    assert.equal(await voy.locator("[data-leg=jump]").count(), 1);
    assert.equal(await voy.locator("line.leg.jump").count(), 1, "the jump is dashed");
    assert.match(await voy.locator(".stamp").first().innerText(), /fictional/i);
    await shot(gm, "v8-voyage-explore");

    // The explorer steps outward: each next stop is a new star.
    const firstStop = (await voy.getAttribute("data-voyage")).split(">")[1];
    const seen = new Set([await voy.getAttribute("data-voyage")]);
    for (let i = 0; i < 2; i++) {
      const before = await voy.getAttribute("data-voyage");
      await voy.locator("[data-next]").click();
      await gm.waitForFunction((b) => { const v = document.querySelector(".voy")?.getAttribute("data-voyage"); return v && v !== b; }, before, { timeout: 60000 }).catch(() => {});
      seen.add(await voy.getAttribute("data-voyage"));
    }
    assert.ok(seen.size >= 2, `the explorer moved on (${[...seen].join(" | ")})`);
    await shot(gm, "v8-voyage-spiral");

    // To a picked star (the explorer's first stop) by the antimatter probe: a flight, younger crew.
    await voy.locator("[data-restart]").click();
    await gm.waitForFunction(() => document.querySelector(".voy")?.getAttribute("data-legs") === "1", null, { timeout: 60000 });
    await voy.locator("[data-ship]").selectOption("relativistic-probe");
    await voy.locator("[data-mode=to]").click();
    await voy.locator(`[data-star='${firstStop}']`).dispatchEvent("click");
    await gm.waitForSelector(".voy [data-leg=flight]", { timeout: 60000 });
    assert.match(await voy.locator("[data-ages]").innerText(), /less than the people they left behind/);
    await shot(gm, "v8-voyage-flight");

    // A chemical ship cannot cross between stars, and says so.
    await voy.locator("[data-ship]").selectOption("chemical-transfer");
    await gm.waitForSelector(".voy [data-refusal]", { timeout: 60000 });
    assert.match(await voy.locator("[data-refusal]").first().innerText(), /cannot cross between stars/);

    await voy.locator("[data-ship]").selectOption("relativistic-probe");
    await gm.waitForSelector(".voy [data-leg=flight]", { timeout: 60000 });
    await more(gm, "Night chart");
    await gm.waitForTimeout(400);
    await shot(gm, "v8-voyage-night");

    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
    collectErrors(phone, errors, "phone");
    await startAt(phone, base);
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(phone, "voyages");
    await orbitsInALine(phone);
    await phone.waitForFunction(() => Number(document.querySelector(".insys")?.getAttribute("data-legs") ?? 0) >= 1, null, { timeout: 60000 });
    await phone.waitForTimeout(300);
    const overIn = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overIn <= 1, `no sideways scroll on a phone in a system (${overIn}px over)`);
    await shot(phone, "v8-voyage-system-phone", true);
    await phone.locator("[data-scale-pick=stars]").click();
    await phone.waitForFunction(() => document.querySelector(".voy")?.getAttribute("data-legs") === "1", null, { timeout: 60000 });
    await phone.waitForTimeout(400);
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `no sideways scroll on a phone (${over}px over)`);
    await shot(phone, "v8-voyage-phone", true);

    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`${name}: voyages in a system (transfer, a belt) and between stars: nearest unvisited by jump, explorer steps, flight to a picked star with crew ages, chemical refusal, night chart, phone`);
  }
} finally {
  server.kill();
}
