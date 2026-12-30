// A mission plan made by hand (MS5) on Mission scenarios, in a real browser against the built shell. No pack is needed:
// on the Edit desk the screen offers a new plan, which is worked out beside the editor as it is typed, saved, and flown
// on the map. Then a copy of a pack's plan is made and its words changed: the pack's stays as it was.
// Usage: node tests/ui/plan-maker.e2e.mjs [--screens <dir>]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const shot = shooter(screens, { settle: 1000 });
const dir = mkdtempSync(join(tmpdir(), "plan-maker-"));
const packs = ["spaceflight-parts", "starship-to-mars-craft", "starship-to-mars"];
for (const p of packs) execFileSync(process.execPath, ["scripts/pack.mjs", "bundle", `store-packs/${p}`, join(dir, `${p}.json`)], { stdio: "pipe" });
const server = await serve();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: screens ? 2 : 1 });
const errors = collectErrors(page);
const drive = (c, a) => page.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
const done = async (c, a) => assert.deepEqual(await drive(c, a), { status: "done" }, c);
const editor = page.locator("[data-plan-editor]");
const live = page.locator("[data-plan-live]");
const answer = page.locator("[data-scenario-answer]");
const field = (at, on = editor) => on.locator(`[data-field="${at}"]`).first();
const type = async (at, text, on) => {
  const box = field(at, on).locator("input, textarea");
  await box.fill(text);
  await box.press("Tab");
};
const says = (what, l = answer) => l.filter({ hasText: what }).waitFor({ timeout: 30000 });
const save = async () => {
  await editor.locator("[data-draft-save]").click();
  await editor.waitFor({ state: "detached", timeout: 60000 });
};
try {
  await startAt(page, server.base, "sol");
  await page.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });

  // With no pack to count, the Edit desk still has the way in, and Explore does not.
  await done("desk", { desk: "build" });
  await go(page, "scenarios");
  await page.locator("[data-scenarios-none]").waitFor({ timeout: 30000 });
  await page.locator("[data-plan-new]").click();
  await editor.waitFor();
  assert.ok(await editor.locator("[data-draft-save]").isDisabled(), "a plan with no name is not saved");
  await says(/launch/);
  await type("name", "Our own Mars run");
  await type("answer", "{launches} launches to put {people} people on Mars");
  for (const [at, name] of [["from", "Earth"], ["to", "Mars"]]) await field(at).locator("select").selectOption({ label: name });
  await editor.locator("[data-part-open]").first().click();
  const step = editor.locator("[data-part-kind='step']").first();
  await type("stores", "1", step);
  const ships = step.locator(".items [data-part]").first();
  await type("people", "6", ships);
  await type("leaves", "8 Dec 2028", ships);
  await type("lands", "16 Jul 2029", ships);
  await says(/launches to put 6 people on Mars/);
  // The kernel's own push for those days is offered, and taken in one press.
  const push = ships.locator("[data-fleet-push]");
  await push.waitFor({ timeout: 30000 });
  assert.match(await push.innerText(), /These days take a push of 3\.[3-9]\d? km\/s/);
  await shot(page, "1-new-plan");
  await push.getByRole("button").click();
  await push.waitFor({ state: "detached" });
  const of = async () => Number((await answer.innerText()).split(" ")[0]);
  const before = await of();
  await type("ship.count", "3", ships);
  await says(/launches to put 18 people on Mars/);
  assert.ok((await of()) > before, "more ships take more launches");
  await editor.locator("[data-draft-undo]").click();
  await says(/to put 6 people/);
  await save();
  await says(/launches to put 6 people on Mars/);
  await page.locator("[data-plan-change]").waitFor();
  assert.ok((await page.locator("[data-figure]").count()) > 5, "its own numbers are sliders");
  await shot(page, "2-saved");

  // Flown, its ships are on the map; changed since, the screen says so.
  const flown = (as) => page.locator(`[data-scenario-flown="${as}"]`).waitFor({ timeout: 90000 });
  await page.locator("[data-scenario-fly]").click();
  await flown("yes");
  await page.locator("[data-scenario-see]").click();
  await page.locator("[data-ship]").first().waitFor({ timeout: 60000 });
  await shot(page, "2b-on-the-map");
  await go(page, "scenarios");
  await flown("yes");
  await page.locator("[data-plan-change]").click();
  await type("name", "Our own Mars run, again");
  await save();
  await flown("other");
  await page.locator("[data-plan-remove]").click();
  await page.locator("[data-scenarios-none]").waitFor({ timeout: 60000 });
  await go(page, "system");
  await page.locator("[data-ship]").first().waitFor({ state: "detached", timeout: 60000 });
  await go(page, "scenarios");

  // A pack's plan, made yours: the words are changed and nothing else, and the pack's is as it was.
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  for (const p of packs) {
    await od.getByLabel("File", { exact: true }).setInputFiles(join(dir, `${p}.json`));
    await od.locator("[data-opened='pack']").waitFor({ timeout: 60000 });
    await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
  }
  await od.getByRole("button", { name: "Close", exact: true }).click();
  await done("scenario_open", { scenario: "fan.first-people-on-mars" });
  await says("193 launches to put the first 12 people on Mars");
  await page.locator("[data-plan-copy]").click();
  await says("193 launches to put the first 12 people on Mars", live.locator("[data-scenario-answer]"));
  for (const [at, name] of [["from", "Earth"], ["to", "Mars"]]) assert.equal(await field(at).locator("select").evaluate((e) => e.selectedOptions[0].textContent.trim()), name, "the pack's worlds are the open system's");
  await type("answer", "{launches} launches, {people} people, one base");
  await says("193 launches, 12 people, one base");
  await editor.locator("[data-part-open]").first().click();
  await editor.locator("[data-fleet-design], [data-fleet-push]").first().waitFor({ timeout: 30000 });
  await shot(page, "3-copy");
  await save();
  await says("193 launches, 12 people, one base");
  await done("scenario_open", { scenario: "fan.first-people-on-mars" });
  await says("193 launches to put the first 12 people on Mars");

  // Explore reads them and sends the making to the Edit desk.
  await done("desk", { desk: "explore" });
  await page.locator("[data-plan-to-edit]").waitFor({ timeout: 30000 });
  assert.equal(await page.locator("[data-plan-new]").count(), 0);

  // On a phone the editor stands over the plan and nothing runs off the side.
  await done("desk", { desk: "build" });
  await page.locator("[data-plan-new]").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await editor.locator("[data-part-open]").first().click();
  await editor.locator("[data-field='leaves']").waitFor();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(over <= 1, `the page runs ${over} px off the side`);
  await shot(page, "4-phone");
  assert.deepEqual(errors, []);
  console.log("plan maker e2e: ok");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
  await shot(page, "failed").catch(() => {});
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
  server.kill();
}
process.exit();
