// The game master's ships in the players' own 3D view (P3D1), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/players-ships.e2e.mjs [--screens <dir>]
// One game master and two players at one table, a desk and a phone, who know of Earth and a ship called the Ferry but not
// of the Lurker (two roles who know different things are held apart in packages/ui-contract/test/players-ships.test.ts).
// The Ferry is drawn in 3D on both screens; docked at the Lurker it is, to them, a ship on its own with no word of what
// holds it; and once the Lurker is revealed both see the two held together. Let go, the Ferry is made the party's ship and
// flown to Mars with the flight computer, all by the app's own buttons, and both see it go. In True (a real GPU) the desk
// goes beside it and sees its engines light.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, view, way } from "./nav.mjs";
import { TRUE } from "./true.mjs";
import { beatsOf, chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1200 });
const t0 = Date.now();
const step = (s) => console.log(`players ships e2e: ${((Date.now() - t0) / 1000).toFixed(0)} s: ${s}`);

try {
  const browser = await chromium.launch();
  const context = await browser.newContext({ deviceScaleFactor: screens ? 2 : 1 });
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 900 });
  gm.setDefaultTimeout(15000);
  collectErrors(gm, errors, "gm");
  const inStep = await beatsOf(gm);
  await startAt(gm, server.base, "sol");
  const earth = gm.locator('.area-chart .body[aria-label^="Earth,"]').first();
  await earth.waitFor({ timeout: 30000 });
  // The list of ships and stations, where who knows of each is set, comes with a game pack's stock.
  await go(gm, "packs");
  const packs = gm.locator("[role=region][aria-label=Packs]");
  await packs.getByRole("button", { name: "Add the Traveller pack" }).click();
  await packs.locator("[aria-label=Proposal]").getByRole("button", { name: "Accept" }).click();
  await gm.waitForFunction(() => [...document.querySelectorAll("[data-pack]")].some((e) => e.dataset.pack === "sse.traveller"));
  await go(gm, "system");
  await earth.locator(".hit").click();
  const EARTH = `${decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:earth`;
  await desk(gm, "Edit");
  const drive = (c, a) => gm.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  for (const name of ["Lurker", "Ferry"]) {
    const r = await drive("add_construct", { at: EARTH });
    assert.equal(r.status, "done", JSON.stringify(r));
    const form = gm.locator("[data-add-construct]");
    await form.locator('[data-construct-design="kittiwake"]').click({ timeout: 60000 });
    await form.locator("[data-construct-name]").fill(name);
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
  }
  const ferry = await gm.locator("[data-ship-card]").getAttribute("data-ship-card");
  step("two ships in orbit of Earth");

  // Two players at the table, one of them on a phone.
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const link = await gm.locator("[data-players-link]").first().getAttribute("data-players-link");
  // What the table knows, from the list of the campaign's own things: the Ferry and Earth, never the Lurker.
  const known = async (eyes, step) => {
    await eyes.locator("[data-known-open]").first().click();
    const pop = gm.locator("[data-known-pop]");
    await pop.locator(`[data-known-audience="everyone"] [data-known-step="${step}"]`).click();
    await gm.keyboard.press("Escape");
    await pop.waitFor({ state: "detached", timeout: 5000 });
  };
  assert.equal((await drive("select", { address: EARTH })).status, "done");
  await known(gm.locator(".area-card span.known[data-known]:not([data-known-field])"), "known");
  await go(gm, "system");
  await way(gm, "Ships and stations");
  const row = (name) => gm.locator('ul[aria-label="Constructs"] li', { hasText: name });
  await known(row("Lurker"), "gm_only");
  await known(row("Ferry"), "known");
  const join = async (label, viewport) => {
    const p = await context.newPage();
    p.setDefaultTimeout(20000);
    await p.setViewportSize(viewport);
    collectErrors(p, errors, label);
    await p.goto(link);
    await p.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
    return p;
  };
  const crew = await join("desk", { width: 1280, height: 860 });
  const phone = await join("phone", { width: 390, height: 844 });
  step("both have joined");

  // The game master's 3D view, sent: each screen draws it from its own kernel.
  await go(gm, "system");
  await view(gm, "View style", "3D");
  await gm.locator("[data-send-view]").click();
  for (const p of [crew, phone]) await p.locator("[data-view='sse.view.system-3d'] .s3d").waitFor({ timeout: 30000 });
  const pins = (p) => p.locator(".s3d .ship-pin").evaluateAll((x) => x.map((e) => e.getAttribute("aria-label")).sort());
  const sees = async (p, want, what) => {
    let now;
    for (let i = 0; i < 80; i++) {
      now = await pins(p);
      if (JSON.stringify(now) === JSON.stringify(want)) return;
      await p.waitForTimeout(250);
    }
    assert.deepEqual(now, want, what);
  };
  for (const p of [crew, phone]) await sees(p, ["Ferry, in orbit around Earth"], "the ship the table knows, and only that");
  assert.doesNotMatch(await crew.locator("body").innerText(), /Lurker/);
  // Find on a player's screen (FA1) lists what the table knows and nothing else, from the rail and from the bar.
  await crew.locator("[data-rail-fixed]").getByRole("button", { name: "Find anything you know of here" }).click();
  const finds = crew.locator("[data-picker-pop]");
  assert.equal((await finds.locator('[data-picker-kind="Ships and stations"] .n').innerText()).trim(), "1", "one ship is known, and one is counted");
  await finds.locator("[data-picker-find]").fill("e");
  assert.match(await finds.innerText(), /Ferry/);
  await finds.locator("[data-picker-find]").fill("lurk");
  assert.match(await finds.innerText(), /Nothing here by that name/, "a ship the table has not been told of cannot be found");
  await finds.locator("[data-picker-find]").fill("ferr");
  await shot(crew, "1-desk-find");
  await finds.locator("[data-pick]").first().click();
  await finds.waitFor({ state: "detached" });
  await crew.locator(`.s3d .ship-pin[aria-pressed="true"][data-ship="${ferry}"]`).waitFor({ timeout: 5000 });
  assert.match(await crew.locator("[data-view='sse.view.card']").innerText(), /Ferry/);
  await phone.locator("[data-picker-chip]").click();
  await phone.locator("[data-picker-pop] [data-pick]").first().waitFor();
  await shot(phone, "1-phone-find");
  await phone.keyboard.press("Escape");
  await shot(gm, "1-gm");
  await shot(crew, "1-desk");
  await shot(phone, "1-phone");
  step("each player's 3D has the Ferry, and no Lurker");

  // The game master docks the Ferry at the Lurker while the players watch: to them it is where it was, held by nothing.
  assert.equal((await drive("select", { address: ferry })).status, "done");
  const held = gm.locator("[data-ship-card] [data-craft-held]");
  await held.locator("[data-attach-to]").selectOption({ label: "Lurker" });
  await held.locator("[data-attach]").click();
  await held.locator("[data-detach]").waitFor();
  await inStep(crew, phone);
  await sees(gm, ["Ferry, held clear outside Lurker", "Lurker, in orbit around Earth"], "the game master sees it held");
  for (const p of [crew, phone]) await sees(p, ["Ferry, in orbit around Earth"], "no word of what holds it");
  assert.doesNotMatch(await crew.locator("body").innerText(), /Lurker|docked|held/i);
  // The flight computer's line on the chart calls it by its name too.
  await view(gm, "View style", "Chart");
  await gm.locator("[data-flight-hud] .doing", { hasText: "held clear outside Lurker" }).waitFor();
  step("docked at what the table does not know of");

  // Whichever way the game master looks, the line at the foot stays clear: another view can always be sent.
  for (const style of [...(TRUE ? ["True"] : []), "Wireframe", "3D"]) {
    await view(gm, "View style", style);
    const foot = await gm.waitForFunction(() => {
      const [send, ruler, status] = ["[data-send-view], [data-players-link]", ".area-ruler", ".status"].map((q) => document.querySelector(q)?.getBoundingClientRect());
      if (!send || !ruler || !status) return null;
      const top = document.elementFromPoint(send.x + send.width / 2, send.y + send.height / 2);
      return { over: ruler.bottom - status.top, foot: status.bottom - innerHeight, hit: !!top?.closest("[data-send-view], [data-players-link]") };
    });
    const at = await foot.jsonValue();
    assert.ok(at.over < 1 && at.foot < 1 && at.hit, `${style}: the time tools cover the line below: ${JSON.stringify(at)}`);
  }

  // The game master reveals the Lurker: both screens now have it, and what holds the Ferry, without asking again.
  await go(gm, "system");
  await way(gm, "Ships and stations");
  await known(row("Lurker"), "known");
  const both = ["Ferry, held clear outside Lurker", "Lurker, in orbit around Earth"];
  for (const p of [crew, phone]) await sees(p, both, "revealed, it is there and holds the Ferry");
  step("revealed: each player sees the two held together");

  if (TRUE) {
    // The desk's player looks in True, of their own accord, and goes beside the two: both hulls are there.
    await view(crew, "View style", "True");
    await crew.locator('.s3d .ship-pin[aria-label^="Ferry,"]').click();
    await crew.locator("[data-go-beside]").click();
    await crew.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    await shot(crew, "2-true-beside");
    step("the desk goes beside the Ferry in True");
  }

  // Let go, and off to Mars, from the app's own buttons: the Ferry is made the party's ship on its card, the flight
  // computer charts it, and "Fly this" commits it. Both players see it leave.
  await go(gm, "system");
  assert.equal((await drive("select", { address: ferry })).status, "done");
  await held.locator("[data-detach]").click();
  await held.locator("[data-attach-to]").waitFor();
  const card = gm.locator("[data-ship-card]");
  // Its engines fire astern in this state.
  await card.locator("[data-craft-state] [data-to-state]").first().click();
  await card.locator("[data-party-ship]").click();
  await card.locator('[data-party-ship][aria-pressed="true"]').waitFor();
  await view(gm, "View style", "Chart");
  await go(gm, "voyages");
  const ins = gm.locator(".insys");
  await gm.waitForFunction(() => document.querySelector(".insys [data-ship]")?.value === "party");
  await ins.locator('[data-pick-map] .body[aria-label^="Mars"]').first().dispatchEvent("pointerdown");
  await ins.locator("[data-flight-computer] [data-fly-this]").first().click({ timeout: 90000 });
  await ins.locator("[data-flight]").waitFor({ timeout: 60000 });
  assert.match(await ins.locator("[data-flight-words]").innerText(), /^Leaving Earth now for Mars/);
  await shot(gm, "3-gm-flies");
  // (Which part of leaving Earth it is on is the kernel's to say: only where it is bound is asked here.)
  const leaves = (p) => p.locator('.s3d .ship-pin[aria-label^="Ferry,"][aria-label$="on its way to Mars"]').waitFor();
  await leaves(phone);
  step("made the party's ship, and off to Mars by the flight computer");

  // Put down and taken up again, it is on the same flight.
  await go(gm, "system");
  assert.equal((await drive("select", { address: ferry })).status, "done");
  await card.locator("[data-party-ship]").click();
  await card.locator('[data-party-ship][aria-pressed="false"]').click();
  await card.locator('[data-party-ship][aria-pressed="true"]').waitFor();
  await go(gm, "voyages");
  assert.match(await ins.locator("[data-flight-words]").innerText(), /for Mars|to Mars/);

  if (!TRUE) await leaves(crew);
  else {
    await crew.waitForSelector(".s3d[data-visiting-burn]", { timeout: 60000 });
    // Its engines are behind it: to its other side, as a fresh press takes it.
    await crew.locator("[data-go-beside]").click();
    await crew.waitForTimeout(4000);
    await shot(crew, "3-true-burning");
    // The same instant beside it on the game master's screen, to lay the two side by side.
    await go(gm, "system");
    assert.equal((await drive("select", { address: ferry })).status, "done");
    await view(gm, "View style", "True");
    await gm.locator("[data-go-beside]").click();
    await gm.waitForSelector(".s3d[data-visiting-burn]", { timeout: 90000 });
    await shot(gm, "3-true-burning-gm");
    step("the desk sees the Ferry's engines burn, as the game master does");
  }

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("players-ships.e2e: ok");
} finally {
  server.kill();
}
