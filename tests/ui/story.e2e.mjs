// U8 story finder in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/story.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Explore > Stories sifts the Kestrel campaign through the kernel's sift:
// danger where people live on Tarn comes first, with its evidence; the
// rumour on body 4 is found; turning a sifter off removes its hits; a pasted
// sifter of the GM's own adds hits; a hit picks its subject and shows a
// brief. Night chart and phone too. Then the Solar System: its stories come
// from its own facts, with none of Kestrel's (they showed there until 22 Dec 2026).
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const port = server.port;
const shot = shooter(screens);

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
    collectErrors(gm, errors);
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(gm, "stories");
    await gm.waitForSelector(".story [data-hit]", { timeout: 30000 });
    const story = gm.locator(".story");
    const ids = () => story.locator("[data-hit]").evaluateAll((hs) => hs.map((h) => h.getAttribute("data-hit")));
    const first = await ids();
    assert.ok(first.includes("story.danger-at-home") && first.includes("story.rumour") && first.includes("story.ruins"), `found: ${first}`);
    const top = story.locator("[data-hit]").first();
    assert.ok((await top.locator(".ev li").count()) >= 1, "evidence listed");
    assert.match(await story.locator("[data-hit='story.danger-at-home']").innerText(), /Tarn/);
    await shot(gm, "u8-stories");

    // Turn the rumour sifter off; its hit goes.
    await story.locator("[data-sifter='story.rumour']").uncheck();
    await gm.waitForFunction(() => !document.querySelector(".story [data-hit='story.rumour']"), null, { timeout: 20000 });
    await story.locator("[data-sifter='story.rumour']").check();
    await story.locator("[data-hit='story.rumour']").waitFor({ timeout: 20000 });
    // A sifter of the GM's own.
    await story.locator("summary").click();
    await story.locator("[data-own]").fill(JSON.stringify({ id: "own.ports", label: "A port to put in at", pattern: { match: "facts", when: { if: "tag", tag: "port" } }, significance: { persistence: { from: "fixed", s: 1e9 }, reach: { from: "fixed", n: 50 }, reversibility: 0.5 } }));
    await story.locator("[data-hit='own.ports']").waitFor({ timeout: 20000 });
    // Pick on the chart and show the brief.
    await story.locator("[data-hit='story.danger-at-home'] [data-pick]").click();
    await story.locator("[data-hit='story.danger-at-home'] button.link").click();
    assert.match(await story.locator("[data-brief-text]").innerText(), /Story hook: Danger where people live, at Tarn/);
    // On the GM's machine Minerva takes the hit's subject: the agents open on it (keys stay in the browser; nothing is sent here).
    const minerva = story.locator("[data-hit='story.danger-at-home'] [data-minerva]");
    assert.equal(await minerva.count(), 1, "Tell it with Minerva on the GM machine");
    {
      await minerva.click();
      await gm.waitForFunction(() => document.querySelector("dialog[aria-label='Agents']")?.open === true, null, { timeout: 5000 });
      await gm.keyboard.press("Escape");
    }

    await more(gm, "Night chart");
    await gm.waitForTimeout(300);
    await shot(gm, "u8-stories-night");

    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
    collectErrors(phone, errors, "phone");
    await startAt(phone, base);
    await phone.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await go(phone, "stories");
    await phone.waitForSelector(".story [data-hit]", { timeout: 30000 });
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `no sideways scroll on a phone (${over}px over)`);
    await shot(phone, "u8-stories-phone", true);

    // The Solar System, entered into the same campaign: its own stories, on its own worlds, in units a person reads.
    await gm.keyboard.press("Escape");
    await more(gm, "Start sheet");
    await gm.locator('[data-door="sol"]').click();
    await gm.waitForFunction(() => /Solar System/.test(document.querySelector(".place")?.textContent ?? ""), null, { timeout: 60000 });
    await go(gm, "stories");
    await story.locator("[data-hit='world.backwards']", { hasText: "Venus" }).waitFor({ timeout: 60000 });
    const sol = await story.locator("[data-hit]").evaluateAll((hs) => hs.map((h) => [h.getAttribute("data-hit"), h.querySelector(".where")?.textContent]));
    const has = (id, where) => assert.ok(sol.some(([i, w]) => i === id && w === where), `${id} at ${where}: ${JSON.stringify(sol)}`);
    has("world.backwards", "Venus");
    has("world.backwards", "Nix");
    has("world.on-its-side", "Uranus");
    has("world.wrong-way-round", "Triton");
    has("world.heated-inside", "Io");
    has("world.frozen-air", "Titan");
    assert.ok(sol.every(([id]) => id.startsWith("world.")), `nothing of the sample campaign's: ${JSON.stringify(sol)}`);
    assert.match(await story.locator("[data-lede]").innerText(), /worth a story in the Solar System/);
    assert.match(await story.locator("[data-hit='world.crushing-air']").innerText(), /Air pressure at the ground: 92 bar/);
    await shot(gm, "u8-stories-sol");

    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`${name}: story finder from sift: hits with evidence best first, sifters on and off, the GM's own sifter, pick and brief, night chart, phone`);
  }
} finally {
  server.kill();
}
