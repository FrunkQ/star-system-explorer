// Bases afloat (BM4) in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/base-afloat.e2e.mjs [--screens <dir>]. At Saturn the game master lays out a gas station held up in its
// air, takes it deeper, gives it another look, puts it there, and finds it from inside the air. Then a ship with a line to let
// down is held over a world by the form on her card, seen from her three places, and kept on a postcard (HL1). Last, the
// wheel goes from orbit down into Jupiter's clouds and back up, in Wireframe (UR7c; True is wheel-to-ground.e2e.mjs).
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { airTrip } from "./ground-trip.mjs";
import { desk, go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(gm, "system");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  const saturn = gm.locator('.area-chart .body[aria-label^="Saturn"]').first();
  await saturn.waitFor({ timeout: 30000 });
  await saturn.locator(".hit").click({ timeout: 30000 });
  const address = `${decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:saturn`;
  const drive = (c, a) => gm.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  assert.equal((await drive("add_construct", { at: address })).status, "done");
  await gm.locator("[data-construct-make]").click();
  const maker = gm.locator("[data-base-maker]");
  const picture = maker.locator("[data-base-picture]");

  // Saturn has no ground: what is laid out there floats unless it is asked into orbit.
  await maker.locator('[data-base-afloat][aria-pressed="true"]').waitFor({ timeout: 60000 });
  assert.equal(await maker.locator("[data-base-ground]").count(), 0, "no ground to stand on is offered");
  await maker.locator("[data-base-purpose]").selectOption("gas");
  const level = maker.locator("[data-afloat-level]");
  await level.waitFor({ timeout: 60000 });
  await picture.waitFor({ timeout: 60000 });
  const bar = async () => Number(await level.getAttribute("data-afloat-level"));
  assert.match(await maker.locator("[data-base-why]").innerText(), /envelope|held up/i);
  await shot(gm, "1-where-it-suits");
  await maker.locator("[data-base-close]").click();
  const suits = await bar();
  await maker.locator("[data-afloat-depth]").evaluate((e) => ((e.value = String(Number(e.value) - 150)), e.dispatchEvent(new Event("input", { bubbles: true }))));
  await gm.waitForFunction((b) => Number(document.querySelector("[data-afloat-level]")?.getAttribute("data-afloat-level")) < 0.9 * b, suits, { timeout: 30000 });
  await maker.locator("[data-base-style]").selectOption("grown");
  await gm.waitForTimeout(500);
  await shot(gm, "2-higher-and-grown");
  const at = await bar();
  await maker.locator("[data-base-name]").fill("Ring Reach");
  await maker.locator("[data-base-put]").click();
  await maker.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(await maker.innerText()));

  // From inside the air it is marked at its level, and a press goes beside it.
  await drive("select", { address });
  await go(gm, "surface");
  await gm.locator("[data-godown]").waitFor({ timeout: 90000 });
  const there = gm.locator("[data-godown-afloat]");
  await there.waitFor({ timeout: 60000 });
  assert.match(await there.innerText(), /Ring Reach/);
  await there.getByRole("button", { name: "Ring Reach" }).click();
  await gm.waitForFunction(() => !document.querySelector("[data-godown]")?.hasAttribute("data-flying"), undefined, { timeout: 60000 });
  await gm.waitForFunction(() => Number(document.querySelector("[data-godown-canvas]")?.getAttribute("data-afloat-pixels")) > 8000, undefined, { timeout: 60000 });
  const eye = Number(await gm.locator("[data-godown]").getAttribute("data-station"));
  // The air is a level of the one picture (UR7c): its canvas is in the view, and no other draws on the page.
  assert.equal(await gm.locator("[data-godown] .view canvas.gpu").count(), 1, "the one picture's canvas draws the air");
  assert.equal(await gm.locator("[data-godown] .view canvas.air").count(), 0, "and no second canvas");
  assert.ok(Math.abs(Math.log(eye / at)) < 0.05, `the eye is at ${eye} bar, it floats at ${at}`);
  await shot(gm, "3-beside-it");

  // Venus has ground, and what floats over it is seen from its air all the same: its card goes down to it there (UR8).
  await go(gm, "system");
  const venus = address.replace(/saturn$/, "venus");
  await drive("select", { address: venus });
  assert.equal((await drive("add_construct", { at: venus })).status, "done");
  await gm.locator("[data-construct-make]").click();
  // Red once online (31 Dec 2026) with the maker or its Afloat missing, cause unknown: it says what stood there instead.
  await maker.locator("[data-base-afloat]").click({ timeout: 60000 }).catch(async (e) => assert.fail(`no Afloat at Venus: ${await gm.evaluate(() => JSON.stringify({ open: /** @type {HTMLDialogElement | null} */ (document.querySelector("[data-construct-dialog]"))?.open, says: /** @type {HTMLElement | null} */ (document.querySelector("[data-add-construct]"))?.innerText.slice(0, 600), where: /** @type {any} */ (globalThis).sse.where?.() }))} (${e.message.split("\n")[0]})`));
  await level.waitFor({ timeout: 60000 });
  await maker.locator("[data-base-name]").fill("High Garden");
  await maker.locator("[data-base-put]").click();
  await maker.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(await maker.innerText()));
  await gm.locator("[data-go-beside]").click({ timeout: 60000 });
  await gm.waitForFunction(() => Number(document.querySelector("[data-godown-canvas]")?.getAttribute("data-afloat-pixels")) > 8000, undefined, { timeout: 90000 });
  assert.match(await gm.locator("[data-godown-depth]").innerText(), /above the ground/);
  assert.ok(Number(await gm.locator("[data-godown-canvas]").getAttribute("data-afloat-lamps")) >= 2, "its running lights are in sight");
  await shot(gm, "4-venus");
  await gm.locator("[data-godown-ground]").click();
  await gm.locator("[data-godown]").waitFor({ state: "detached", timeout: 60000 });

  // The Hail Mary over her own world: the sampler let down, and she is held there and shaken.
  await more(gm, "Campaign…");
  const packs = gm.getByRole("dialog", { name: "Campaign" });
  await packs.getByLabel("File", { exact: true }).setInputFiles("store-packs/hail-mary/pack.json");
  await packs.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await packs.getByRole("button", { name: "Add it to this campaign" }).click();
  await packs.getByText(/^Added\./).waitFor({ timeout: 120000 });
  await packs.getByRole("button", { name: "Close", exact: true }).click();
  await go(gm, "system");
  await more(gm, "Make a system");
  await gm.getByRole("dialog", { name: "Make a system" }).locator('[data-pack-system="tau_ceti"]').click();
  await gm.locator('.area-chart .body[aria-label^="Adrian"]').first().waitFor({ timeout: 60000 });
  // On the Edit desk a state is simply set; elsewhere the chain takes its two hours to run out.
  await desk(gm, "Edit");
  const adrian = `${decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:adrian`;
  assert.equal((await drive("add_construct", { at: adrian })).status, "done");
  const form = gm.locator("[data-add-construct]");
  await form.locator('[data-construct-design="fan.hail-mary.hail-mary"]').click({ timeout: 60000 });
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 60000 });
  await drive("select", { address: `${adrian}/ship:1` });
  assert.equal(await gm.locator("[data-hold]").count(), 0, "with nothing let down there is nothing to hold");
  // In orbit she can tow: the slack snatches, and once she stops what is behind comes on into her.
  const tow = gm.locator("[data-tow]");
  await tow.locator("summary").first().click({ timeout: 60000 });
  await tow.locator("[data-tow-mass]").fill("20000");
  await tow.locator("[data-tow-go]").click();
  await tow.locator("[data-tow-picture]").waitFor({ timeout: 60000 }).catch(async () => assert.fail(await tow.innerText()));
  assert.match(await tow.innerText(), /The line is [\d.,]+ m?m thick\. It jerks tight at[^]*and holds[^]*the pull settles toward[^]*keeps coming, and hits Hail Mary/);
  const towed = await tow.locator("[data-tow-now]").innerText();
  await gm.waitForFunction((w) => document.querySelector("[data-tow-now]")?.textContent !== w, towed, { timeout: 30000 });
  await shot(gm, "4b-tow");
  // And a whole ship, far heavier: the one lying beside her.
  assert.equal((await drive("add_construct", { at: adrian })).status, "done");
  await form.locator('[data-construct-design="fan.hail-mary.blip-a"]').click({ timeout: 60000 });
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 60000 });
  // Her card never holds the last ship's rows, not even until her own facts come: a panel opened on them folded shut.
  await gm.locator('[data-craft-rows$="/ship:2"]').waitFor({ timeout: 60000 });
  const others = await gm.evaluate(async (address) => {
    const seen = new Set();
    const look = () => document.querySelectorAll("[data-craft-rows]").forEach((r) => seen.add(r.getAttribute("data-craft-rows")));
    const watch = new MutationObserver(look);
    await globalThis.sse.drive("select", { address });
    await Promise.resolve();
    look();
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    while (!seen.has(address)) await new Promise((r) => setTimeout(r, 20));
    watch.disconnect();
    return [...seen].filter((a) => a !== address);
  }, `${adrian}/ship:1`);
  assert.deepEqual(others, [], "another ship's rows stood on her card");
  await tow.locator("summary").first().click({ timeout: 60000 });
  await tow.locator("[data-tow-to]").selectOption({ label: "Blip-A" }, { timeout: 60000 });
  await tow.locator("[data-tow-go]").click();
  await tow.locator("[data-tow-said]", { hasText: "on Blip-A" }).waitFor({ timeout: 60000 }).catch(async () => assert.fail(await tow.innerText()));
  assert.match(await tow.innerText(), /Blip-A keeps coming, and hits Hail Mary/);
  await tow.locator("[data-tow-said]").last().scrollIntoViewIfNeeded();
  await shot(gm, "4c-tow-a-ship");
  await gm.locator('[data-craft-state] [data-to-state="sampling"]').click({ timeout: 60000 });
  const hold = gm.locator("[data-hold]");
  await hold.locator("summary").click({ timeout: 60000 });
  await hold.locator("[data-hold-go]").click();
  assert.match(await gm.locator("[data-hold-note]").innerText({ timeout: 60000 }), /^Held at 0\.00\d+ bar, the line's end at 0\.03 bar/);
  // Until her card has read where she is now, the same button still says "See it in orbit", and goes there.
  await gm.locator("[data-go-beside]", { hasText: "See it in the air" }).click({ timeout: 60000 });
  const told = gm.locator("[data-held] dl");
  await told.waitFor({ timeout: 120000 });
  assert.match(await told.innerText(), /leaning 30°[^]*jolts up to 0\.\d+ g/);
  const landed = () => gm.waitForFunction(() => !document.querySelector("[data-godown]")?.hasAttribute("data-flying"), undefined, { timeout: 60000 });
  for (const seat of ["aboard", "end"]) {
    await gm.locator(`[data-held-seat="${seat}"]`).click();
    await landed();
    await gm.waitForTimeout(1000);
    await shot(gm, `5-held-${seat}`);
  }
  // Down the line, fast: from beside her, through the air between, to beside its end.
  await gm.locator("[data-held-chart] polyline").waitFor();
  const stationNow = () => gm.locator("[data-godown]").getAttribute("data-station").then(Number);
  await gm.locator("[data-held-ride]").click();
  const top = await stationNow();
  await gm.locator("[data-held-eye]").waitFor();
  await gm.waitForFunction((p) => +document.querySelector("[data-godown]").dataset.station > 1.5 * p, top, { timeout: 60000 });
  await gm.locator('[data-godown]:not([data-riding]) [data-held-seat="end"][aria-pressed="true"]').waitFor({ timeout: 90000 });
  // She rocks: what the picture leans her by changes as it runs.
  const lean = () => gm.locator("[data-godown-canvas]").getAttribute("data-held-rock");
  const was = await lean();
  await gm.waitForFunction((w) => document.querySelector("[data-godown-canvas]")?.getAttribute("data-held-rock") !== w, was, { timeout: 30000 });
  // The postcard is of that seat, and Go there comes back to it.
  assert.equal((await drive("take_postcard", {})).status, "done");
  const card = gm.locator("[data-postcard]").first();
  await card.locator("[data-postcard-drawn]").waitFor({ timeout: 120000 }).catch(async () => assert.fail(await card.innerText()));
  await card.locator("[data-postcard-go]").click({ timeout: 30000 });
  await gm.locator('[data-held-seat="end"][aria-pressed="true"]').waitFor({ timeout: 90000 });

  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await gm.close();

  const into = await browser.newPage({ viewport: { width: 560, height: 620 } });
  const its = collectErrors(into);
  await startAt(into, server.base, "sol");
  await airTrip(into, "Wireframe", "5-wheel-into-the-air", shot);
  assert.deepEqual(its, [], "no page errors on the way into the air");
  await browser.close();
  console.log("base-afloat.e2e: ok");
} finally {
  server.kill();
}
