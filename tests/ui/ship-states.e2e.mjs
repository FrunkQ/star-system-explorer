// A ship's states on screen (YD19), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/ship-states.e2e.mjs [--screens <dir>]
// The Hail Mary fan pack is added; its ship opens in the Shipyard in Wireframe with its three states: pressing one
// changes the picture, the turning one keeps turning, and the kernel's felt gravity is said. A state is added, named
// and kept with the design. A ready-made crew wheel is clipped on an example ship, turning, set, paired, and said to hit a
// wing made too long. A ship in the system is built to the design: its card's State row sets how it stands on
// Edit, looks on Explore without writing, and begins a timed change on Play. Phone width fits.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { desk as chooseDesk, go, more, way } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, startAt } from "./harness.mjs";
import "./chart-first.mjs";

const { screens } = cli();
const server = await serve();
const bundle = "store-packs/hail-mary/pack.json"; // no files of its own, so nothing to bundle
const step = (s) => console.log(`ship states e2e: ${s}`);

try {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(page);
  const shot = async (n) => screens && (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${n}.png` }));
  await startAt(page, server.base, "chart");
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])");
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles(bundle);
  await od.locator("[data-pack-check]").waitFor({ timeout: 60000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 60000 });
  await od.getByRole("button", { name: "Close", exact: true }).click();
  step("the pack is added");

  // --- the Shipyard ---
  await chooseDesk(page, "Edit");
  await go(page, "ship-builder");
  const b = page.locator("[data-builder-screen] [data-builder]");
  await b.locator("[data-totals]").waitFor({ timeout: 30000 });
  if ((await b.locator("[data-view=wire]").getAttribute("aria-pressed")) !== "true") await b.locator("[data-view=wire]").click();
  await b.locator("[data-example-ships]").click();
  await page.locator('[data-catalogue-ship="pack:fan.hail-mary.hail-mary"]').click();
  const canvas = page.locator("[data-builder-screen] canvas[data-ship-model]");
  const stands = (id) => page.waitForFunction((x) => document.querySelector("[data-builder-screen] canvas[data-ship-model]")?.dataset.standing === x, id, { timeout: 30000 });
  await page.waitForFunction(() => Number(document.querySelector("[data-builder-screen] canvas[data-ship-model]")?.dataset.parts) === 45, null, { timeout: 30000 });
  await stands("whole");
  if ((await b.locator("[data-view=wire]").getAttribute("aria-pressed")) !== "true") await b.locator("[data-view=wire]").click();
  assert.deepEqual(await b.locator(".states [data-state]").allInnerTexts(), ["Together, under way", "Slid out on its cables", "Swung across them", "Turning for weight", "Sampler let down on its chain"]);
  /** What the canvas shows, as a rough hash of its pixels, read in the same task as a draw; "quiet" when none comes in `ms`. */
  const look = (ms) => page.evaluate((ms) => new Promise((ok) => {
    const c = document.querySelector("[data-builder-screen] canvas[data-ship-model]");
    const host = c.closest("[data-builder-stage]");
    const t = setTimeout(() => ok("quiet"), ms);
    host.addEventListener("sse-frame", () => {
      clearTimeout(t);
      const o = document.createElement("canvas");
      o.width = 96; o.height = 60;
      const g = o.getContext("2d");
      g.drawImage(c, 0, 0, 96, 60);
      let h = 0;
      for (const v of g.getImageData(0, 0, 96, 60).data) h = (h * 31 + v) | 0;
      ok(String(h));
    }, { once: true });
  }), ms);
  await page.waitForTimeout(1000);
  assert.equal(await look(1200), "quiet", "a ship standing still draws no frames");
  await shot("yard-whole");
  await b.locator('.states [data-state="let-out"]').click();
  await stands("let-out");
  assert.notEqual(await look(3500), "quiet", "the change is drawn");
  await page.waitForTimeout(4500);
  await shot("yard-let-out");
  await b.locator('.states [data-state="across"]').click();
  await stands("across");
  await page.waitForTimeout(4500);
  await shot("yard-across");
  await b.locator('.states [data-state="turning"]').click();
  await page.waitForTimeout(4500);
  const one = await look(10000);
  await page.waitForTimeout(700);
  const two = await look(10000);
  assert.ok(one !== "quiet" && two !== "quiet" && one !== two, `a turning ship keeps turning (${one}, ${two})`);
  await shot("yard-turning");
  await b.locator("[data-tab=states]").click();
  const felt = Number(await b.locator("[data-felt]").first().getAttribute("data-felt"));
  assert.ok(felt > 0.5 && felt < 1.5, `felt gravity ${felt} g`);
  step("states change, turn and say their weight");

  // A state of one's own, kept with the design.
  await b.locator("[data-state-add]").click();
  await b.locator("[data-state-name]").fill("Coasting");
  await b.locator("[data-state-spin] [data-rpm]").fill("0");
  await page.waitForFunction(() => document.querySelectorAll(".states [data-state]").length === 6);
  await b.locator('.states button', { hasText: "Coasting" }).waitFor();
  await shot("yard-states-tab");
  // One of its parts turning by itself, set by the weight wanted and then by its turns a minute.
  await b.locator("[data-tab=tree]").click();
  await b.locator("[data-tree] button", { hasText: /radiator/i }).first().click();
  await b.locator("[data-tab=states]").click();
  await b.locator("[data-spin-section]").click();
  const part = b.locator("[data-state-sections] [data-section]");
  await part.locator("[data-weight=Moon]").click();
  await page.waitForFunction(() => Math.abs(Number(document.querySelector("[data-section] [data-felt]")?.dataset.felt) - 0.166) < 1e-6, null, { timeout: 20000 });
  assert.ok(Number(await part.locator("[data-rpm]").inputValue()) > 0, "the rate follows from the weight");
  assert.ok(Number(await b.locator("[data-turning-left]").getAttribute("data-turning-left")) > 0.9, "nothing cancels it");
  assert.notEqual(await look(10000), "quiet", "it turns by itself");
  await part.locator("[data-rpm]").fill("0.5");
  await page.waitForFunction(() => Number(document.querySelector("[data-section] [data-felt-g]")?.value) !== 0.166, null, { timeout: 20000 });
  await shot("yard-section");
  await part.locator("[data-section-remove]").click();
  assert.equal(await part.count(), 0);
  step("a section turns by itself");
  await b.locator("[data-keep-build]").click();
  await page.getByText(/is kept as a design/).waitFor({ timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll(".states [data-state]").length === 6, null, { timeout: 20000 });
  step("a state is added and kept");

  // --- a ready-made crew wheel (CW1) ---
  await b.locator("[data-example-ships]").click();
  await b.locator('[data-example-ship="long-hauler"]').click();
  await page.waitForFunction(() => document.querySelectorAll(".states [data-state]").length === 0);
  const count = async () => Number(await canvas.getAttribute("data-parts"));
  const before = 13;
  await page.waitForFunction((n) => Number(document.querySelector("[data-builder-screen] canvas[data-ship-model]")?.dataset.parts) === n, before);
  await b.locator("[data-palette-wheel=crew-wheel]").click();
  await page.waitForFunction(() => Number(document.querySelector("[data-builder-screen] canvas[data-ship-model]")?.dataset.markers) > 0);
  await page.waitForTimeout(800);
  // Its glowing points are found as a hand finds them: the pointer goes over the ship's nose until the wheel is shown there.
  const box = await canvas.boundingBox();
  let on = null;
  for (let x = 0.76; x > 0.4 && !on; x -= 0.01)
    for (let y = 0.5; y < 0.7 && !on; y += 0.02) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
      await page.waitForTimeout(15);
      if (!(await b.locator("[data-builder-tip]").count())) continue;
      await page.waitForTimeout(500);
      if ((await count()) === before + 9) on = [box.x + box.width * x - 3, box.y + box.height * y];
    }
  assert.ok(on, "a point offers the wheel");
  await page.mouse.click(...on);
  await stands("turning");
  await page.waitForFunction((n) => Number(document.querySelector("[data-builder-screen] canvas[data-ship-model]")?.dataset.parts) === n, before + 9);
  const wheel = b.locator("[data-wheel-spin]");
  const feels = (g) => page.waitForFunction((g) => Math.abs(Number(document.querySelector("[data-wheel-spin] [data-felt]")?.dataset.felt) - g) < 1e-3, g, { timeout: 20000 });
  await feels(0.379);
  assert.equal(await wheel.locator("[data-too-fast]").count(), 0, "comfortable as it comes");
  assert.notEqual(await look(10000), "quiet", "it turns from the start");
  await shot("yard-wheel");
  await wheel.locator("[data-weight=Earth]").click();
  await wheel.locator("[data-too-fast]").waitFor({ timeout: 20000 });
  assert.match(await wheel.locator("[data-too-fast]").innerText(), /its floor 56 m out/);
  await shot("yard-wheel-too-fast");
  const slide = (which, v) => b.locator(`[data-${which}]`).evaluate((el, v) => ((el.value = v === "max" ? el.max : String(v)), el.dispatchEvent(new Event("input", { bubbles: true }))), v);
  await slide("wheel-floor", Math.log(60));
  await wheel.locator("[data-too-fast]").waitFor({ state: "detached", timeout: 20000 });
  await b.locator("[data-wheel-pods='6']").click();
  await b.locator("[data-wheel-pair]").check();
  await page.waitForFunction((n) => Number(document.querySelector("[data-builder-screen] canvas[data-ship-model]")?.dataset.parts) === n, before + 27);
  await feels(1);
  assert.equal(await b.locator("[data-hit]").count(), 0);
  await page.waitForTimeout(1500);
  await shot("yard-wheel-pair");
  await b.locator("[data-tab=states]").click();
  assert.ok(Number(await b.locator("[data-turning-left]").getAttribute("data-turning-left")) < 1e-6, "the pair cancels");
  // A wing made long enough to reach the wheel is said to be hit, and left to the person.
  await b.locator("[data-tab=tree]").click();
  await b.locator("[data-tree] button", { hasText: /solar/i }).first().click();
  await slide("length", "max");
  await slide("along", 1);
  await b.locator("[data-tab=states]").click();
  await b.locator("[data-state-hits] [data-hit]").first().waitFor({ timeout: 20000 });
  assert.match(await b.locator("[data-hit]").first().innerText(), /^As it turns, the .* would hit the .*solar/);
  await page.waitForTimeout(1500);
  await shot("yard-wheel-hit");
  await b.locator("[data-undo]").click();
  await b.locator("[data-undo]").click();
  await page.waitForFunction(() => !document.querySelector("[data-hit]"), null, { timeout: 20000 });
  step("a crew wheel goes on turning, is set, paired and said to hit");

  // --- a ship's card ---
  await go(page, "packs");
  const packs = page.locator("[role=region][aria-label=Packs]");
  await packs.getByRole("button", { name: "Add the Traveller pack" }).click();
  await packs.locator("[aria-label=Proposal]").getByRole("button", { name: "Accept" }).click();
  await page.waitForFunction(() => [...document.querySelectorAll("[data-pack]")].some((e) => e.dataset.pack === "sse.traveller"));
  await go(page, "system");
  await way(page, "Ships and stations");
  const desk = page.locator("[role=region][aria-label='Ships and stations']");
  await desk.locator("[data-add-here]").click();
  await desk.locator('[data-template="courier"]').click();
  await desk.locator("[data-name]").fill("Kittiwake");
  await desk.locator("[data-add]").click();
  const row = desk.locator("[data-construct]", { hasText: "Kittiwake" });
  await row.waitFor();
  const card = desk.locator("aside.card");
  if (!(await card.count())) await row.click();
  await card.locator("[data-built-to]").selectOption({ label: "Hail Mary" });
  const state = card.locator("[data-craft-state]");
  await state.waitFor({ timeout: 20000 });
  assert.equal(await state.getAttribute("data-craft-state"), "whole");
  assert.equal(await state.getAttribute("data-craft-way"), "set");
  await state.locator('[data-to-state="turning"]').click();
  await card.locator('[data-craft-state="turning"]').waitFor({ timeout: 20000 });
  assert.equal(await card.locator("[data-changing]").count(), 0, "set by hand: it is there");
  await card.locator('canvas[data-standing="turning"]').waitFor({ timeout: 20000 });
  if (screens) await page.waitForTimeout(4500); // the look plays out
  await shot("card-edit");
  step("set on Edit");

  const hash = () => page.locator("[data-state-hash]").first().getAttribute("data-state-hash");
  await chooseDesk(page, "Explore");
  await card.locator('[data-craft-way="look"]').waitFor();
  const h0 = await hash();
  await state.locator('[data-to-state="across"]').click();
  await card.locator('canvas[data-standing="across"]').waitFor();
  assert.equal(await state.getAttribute("data-craft-state"), "turning");
  assert.equal(await hash(), h0, "a look writes nothing");
  if (screens) await page.waitForTimeout(4500); // the look plays out
  await shot("card-explore");
  await state.locator("[data-state-back]").click();
  step("looked at on Explore");

  await chooseDesk(page, "Play");
  await card.locator('[data-craft-way="begin"]').waitFor();
  assert.match(await state.locator('[data-to-state="across"]').innerText(), /30 min/);
  await state.locator('[data-to-state="across"]').click();
  await card.locator('[data-craft-state="across"] [data-changing]').waitFor({ timeout: 20000 });
  await shot("card-play");
  await card.locator("[data-log-toggle]").click();
  await card.locator("[data-log]", { hasText: "State turning → across" }).waitFor({ timeout: 20000 });
  step("begun on Play, and in its log");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "phone width fits");
  await shot("card-phone");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("ship states e2e: ok");
} finally {
  server.kill();
}
