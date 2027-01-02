// Doors craft can go through (DK1), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/doors.e2e.mjs [--screens <dir>]
// In the Shipyard a ready hangar ship opens with its doors open and shuts; a door is added to a plain part of another
// ship, sized, shut, turned into a ramp and taken off, its states with it. Then a hangar ship, a skiff and a drop ship are
// put in orbit of Jupiter: the skiff goes inside, a second finds a place of its own, and the drop ship is told it is too
// big, by how much, and is held outside.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk as chooseDesk, go, kernelAsk, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });
const step = (s) => console.log(`doors e2e: ${s}`);

try {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(page);
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(page, "system");
  await more(page, "Start sheet");
  await page.locator('[data-door="sol"]').click();
  const jupiter = page.locator('.area-chart .body[aria-label^="Jupiter"]').first();
  await jupiter.waitFor({ timeout: 30000 });
  await jupiter.locator(".hit").click({ timeout: 30000 });
  const address = `${decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:jupiter`;
  await chooseDesk(page, "Edit");

  // --- the Shipyard ---
  await go(page, "ship-builder");
  const b = page.locator("[data-builder-screen] [data-builder]");
  await b.locator("[data-totals]").waitFor({ timeout: 30000 });
  const open = async (id) => {
    await b.locator("[data-example-ships]").click();
    await page.locator(`[data-example-ship="${id}"]`).click();
  };
  const stands = (id) => page.waitForFunction((x) => (document.querySelector("[data-builder-screen] canvas[data-ship-model]")?.dataset.standing ?? "") === x, id, { timeout: 30000 });
  const pick = async (name) => {
    await b.locator('[data-tab="tree"]').click();
    await b.locator("[data-tree] button").filter({ hasText: name }).first().click();
  };
  await open("gannet");
  await stands("doors-open");
  await shot(page, "1-hangar-open");
  await b.locator('.states [data-state="doors-shut"]').click();
  await stands("doors-shut");
  await page.waitForTimeout(screens ? 5000 : 0);
  await shot(page, "2-hangar-shut");
  await open("eider");
  await stands("doors-open");
  await shot(page, "3-cargo-bay");
  await open("garage");
  await stands("doors-open");
  await shot(page, "4-garage");
  step("the three ready examples open with their doors");

  // The drop ship's stern is a ramp: it drops past level by its own slider, and a part slid back along its hull has one too.
  await b.locator("[data-example-ships]").click();
  await page.locator("[data-craft-find]").fill("Kittiwake");
  await page.locator('[data-craft="kittiwake"]').click();
  await stands("space");
  await b.locator('.states [data-state="unloading"]').click();
  await stands("unloading");
  await pick("cargo hold");
  assert.equal(await b.locator('[data-door] [data-door-opens="ramp"]').getAttribute("aria-pressed"), "true");
  assert.deepEqual(await b.locator("[data-door] [data-door-side] option").allInnerTexts().then((t) => t.length), 2, "a flat-sided hull has a door in its ends alone");
  await page.waitForTimeout(screens ? 5000 : 0);
  await shot(page, "4b-ramp-down");
  await b.locator("[data-door] [data-door-falls]").fill("20");
  assert.match(await b.locator("[data-door] [data-door-falls] + output").innerText(), /^20°$/);
  await pick("tail fins");
  await b.locator("[data-slide-back]").fill("4");
  assert.match(await b.locator("[data-slide-back] + output").innerText(), /^4(\.\d)? m$/);
  step("a stern door drops as a ramp, and the fins slide along the hull");

  // A base's garage comes with a gate, which is the same door: shut until the floor plan opens it.
  await page.locator('[data-bench="bases"]').click();
  const yard = page.locator("[data-base-yard]");
  await page.waitForFunction(() => Number(document.querySelector("[data-base-yard]")?.getAttribute("data-rooms")) > 0, undefined, { timeout: 60000 });
  await yard.locator("[data-yard-blank]").click();
  await yard.locator('[data-block="room-garage"]').click();
  const plan = yard.locator("[data-floor-svg]");
  const box = await plan.boundingBox();
  await plan.click({ position: { x: box.width * 0.5, y: box.height * 0.85 } });
  await page.waitForFunction(() => document.querySelector("[data-base-yard]")?.getAttribute("data-rooms") === "2", undefined, { timeout: 30000 });
  const gate = yard.locator("[data-gate]");
  if (!(await gate.count())) await plan.locator("[data-room]").last().click();
  assert.equal(await gate.getAttribute("data-gate"), "shut");
  await shot(page, "8-base-gate-shut");
  await gate.click();
  assert.equal(await gate.getAttribute("data-gate"), "open");
  await shot(page, "9-base-gate-open");
  step("a base's garage gate opens from the floor plan");
  await page.locator('[data-bench="ships"]').click();
  await b.locator("[data-totals]").waitFor({ timeout: 30000 });

  await open("kestrel");
  await stands("");
  await pick("propellant tank");
  await b.locator("[data-door-add]").click();
  await stands("doors-open");
  assert.deepEqual(await b.locator(".states [data-state]").allInnerTexts(), ["Doors open", "Doors shut"]);
  const door = b.locator("[data-door]");
  assert.equal(await door.locator('[data-door-stands="open"]').getAttribute("aria-pressed"), "true");
  await door.locator("[data-door-side]").selectOption("starboard");
  await door.locator('[data-door-opens="ramp"]').click();
  await door.locator("[data-door-long]").fill("2");
  assert.match(await door.locator("[data-door-long] + output").innerText(), /^2(\.0)? m$/);
  const visitors = door.locator("[data-door-visitors]");
  assert.equal(await visitors.isChecked(), true, "a door opens for a craft that comes until it is told not to");
  await visitors.uncheck();
  await shot(page, "5-door-added");
  await b.locator('.states [data-state="doors-shut"]').click();
  assert.equal(await door.locator('[data-door-stands="shut"]').getAttribute("aria-pressed"), "true");
  await door.locator("[data-door-remove]").click();
  await door.locator("[data-door-add]").waitFor();
  await stands("");
  assert.equal(await b.locator(".states [data-state]").count(), 0);
  step("a door is added to a part, set, shut and taken off");

  // --- in space ---
  await go(page, "system");
  const drive = (c, a) => page.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  const card = page.locator("[data-ship-card]");
  const row = card.locator("[data-craft-held]");
  const put = async (design, name) => {
    assert.equal((await drive("add_construct", { at: address })).status, "done");
    const form = page.locator("[data-add-construct]");
    await form.locator(`[data-construct-design$="${design}"]`).click({ timeout: 60000 });
    await form.locator("[data-construct-name]").fill(name);
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
  };
  const hold = async (name, fits, over_min = 0) => {
    await row.locator("[data-attach-to]").waitFor({ timeout: 60000 });
    await row.locator("[data-attach-to]").selectOption({ label: "Mother" });
    await row.locator("[data-attach]").waitFor({ timeout: 60000 });
    if (fits === "no") await row.locator("[data-attach-at]").selectOption({ label: await row.locator("[data-attach-at] option").first().innerText() });
    assert.match(await row.locator("[data-attach-at] option:checked").innerText(), /Inside: bay, door on top/);
    assert.equal(await row.locator("[data-attach-inside]").getAttribute("data-attach-inside"), fits);
    const said = await row.locator("[data-attach-inside]").innerText();
    if (over_min) await row.locator("[data-attach-min]").fill(String(over_min));
    await row.locator("[data-attach]").scrollIntoViewIfNeeded();
    await shot(page, `6-${name}`);
    await row.locator("[data-attach]").click();
    await row.locator("[data-detach]").waitFor({ timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));
    return said;
  };
  await put("gannet", "Mother");
  await put("dunnock", "Skiff One");
  assert.match(await hold("skiff-one", "in"), /It fits inside\./);
  assert.match(await card.locator(".prose").first().innerText(), /inside Mother/i);
  assert.doesNotMatch(await card.innerText(), /not checked/);
  await shot(page, "7-inside");
  await put("dunnock", "Skiff Two");
  // One door is shut alone from the row, in its own minute.
  // Dates are asked and read whole: a plain number is up to half a minute out, before she was put there.
  const workers = page.workers();
  const ask = (req) => kernelAsk(workers, req, { exact: true });
  const now = async () => BigInt((await ask({ op: "campaign_now" })).at_s);
  const here = (await ask({ op: "ships_at", system: address.replace(/\/body:.*/, ""), at_s: await now() })).ships;
  const mother = here.find((s) => s.name === "Mother")?.construct;
  assert.ok(mother, JSON.stringify(here.map((s) => [s.name, s.construct])));
  const after = async (s) => (await ask({ op: "doors_of", address: mother, at_s: (await now()) + BigInt(s) })).doors[0].stands.open;
  assert.equal(await after(0), true);
  await row.locator("[data-attach-to]").waitFor({ timeout: 60000 });
  await row.locator("[data-attach-to]").selectOption({ label: "Mother" });
  await row.locator('[data-attach-door="open"]').click({ timeout: 60000 });
  await row.getByText(/The door is shutting: /).waitFor({ timeout: 30000 });
  assert.equal(await after(130), false, "it shuts, alone");
  await hold("skiff-two", "in");
  assert.equal(await after(130), false, "one put inside at once does not go through it");
  // Let go, it has the door open until it is clear.
  await row.locator("[data-detach]").first().click();
  await row.locator("[data-attach-to]").waitFor({ timeout: 30000 });
  assert.equal(await after(61), true, "it opens for one that goes");
  assert.equal(await after(200000), false, "and shuts behind it");
  // It stays open for one that takes five minutes to come in, and shuts after it.
  assert.equal(await after(290), false);
  await hold("skiff-two-comes", "in", 5);
  assert.equal(await after(290), true, "it opens for one that comes");
  assert.equal(await after(500), false, "and shuts after it");
  step("a door is shut by hand, and opens and shuts by itself for craft that come and go");
  await put("kittiwake", "Drop One");
  assert.match(await hold("drop-one", "no"), /Too big for the door: it wants .* by .*, and the door is 22 m by 8 m/);
  assert.match(await card.locator(".prose").first().innerText(), /outside Mother/i);
  step("two skiffs are held inside, and a drop ship is told it is too big and held outside");

  await row.locator("[data-detach]").click();
  await row.locator("[data-attach-to]").waitFor({ timeout: 30000 });
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("doors e2e: ok");
} finally {
  server.kill();
}
