// Any ship may be asked to land anywhere (LA1), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/any-ship.e2e.mjs [--screens <dir>]
//
// The answers themselves are figures_tests.rs's; this asks that the Land screen offers every craft and says them.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { go, more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const dir = mkdtempSync(join(tmpdir(), "any-ship-"));
const server = await serve();
const shot = shooter(screens, { settle: 600 });
const S = "[data-surface]";

try {
  const browser = pinClock(await chromium.launch());
  const errors = [];
  const gm = await browser.newPage();
  await gm.setViewportSize({ width: 1440, height: 900 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, server.base, "sol");
  await gm.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });
  await more(gm, "Campaign…");
  const file = gm.getByRole("dialog", { name: "Campaign" });
  for (const p of ["spaceflight-parts", "starship-to-mars-craft"]) {
    const to = join(dir, `${p}.json`);
    execFileSync(process.execPath, ["scripts/pack.mjs", "bundle", `store-packs/${p}`, to], { stdio: "pipe" });
    await file.getByLabel("File", { exact: true }).setInputFiles(to);
    await file.locator("[data-pack-check]").waitFor({ timeout: 60000 });
    await file.getByRole("button", { name: "Add it to this campaign" }).click();
    await file.getByText(/^Added\./).waitFor({ timeout: 60000 });
  }
  await file.getByRole("button", { name: "Close", exact: true }).click();

  await gm.locator('.area-chart .body[aria-label^="Earth,"]').first().locator(".hit").click({ timeout: 30000 });
  await go(gm, "surface");
  await gm.locator(`${S} [data-site-map]`).waitFor({ timeout: 60000 });
  await gm.evaluate(() => (location.hash = `${location.hash.split("?")[0]}?site=25.9971,-97.1581`));
  const lander = gm.locator("select[data-lander]");
  const says = async (design, can, words) => {
    await lander.locator(`option[value="design:${design}"]`).waitFor({ state: "attached", timeout: 60000 });
    await lander.selectOption(`design:${design}`);
    await gm.waitForFunction(([c, w]) => { const e = document.querySelector("[data-can-land]"); return e?.getAttribute("data-can-land") === c && new RegExp(w).test(e.textContent); }, [can, words], { timeout: 60000 }).catch(async () => assert.fail(`${design}: ${await gm.locator("[data-verdict-card]").innerText()}`));
  };
  const mars = "fan.starship-to-mars-craft.";
  await says(`${mars}mars-crew`, "yes", "up to about \\d+ t of propellant");
  await shot(gm, "any-ship-1-lands");
  // How much to load (FU1): every load flown, the one to take marked, more than the least that lands. The figures are fuelling_tests.rs's.
  const fuel = gm.locator("[data-land-fuel]");
  await fuel.locator("summary").first().click();
  await fuel.locator("[data-fuel-loads='done'] [data-fuel-mark='fill']").waitFor({ state: "attached", timeout: 120000 });
  const loads = await fuel.locator("[data-fuel-loads]").evaluate((e) => ({ least: Number(e.dataset.fuelLeast), fill: Number(e.dataset.fuelFill), way: e.dataset.fuelWay }));
  assert.ok(loads.way === "down" && loads.least > 0 && loads.fill >= loads.least, JSON.stringify(loads));
  assert.match(await fuel.locator("[data-fuel-says]").innerText(), /^Load about [\d.,]+ t: it burns [\d.,]+ t to land and has [\d.,]+ (t|kg) left\./);
  await shot(gm, "any-ship-5-fuel-loads");
  await fuel.locator("summary").first().click();
  await says(`${mars}moon-lander`, "no", "it would burn");
  await shot(gm, "any-ship-2-burns");
  // A real capsule's pack gives its shape and weight only: never told it cannot, and told what is missing.
  await says("starliner", "unknown", "heat shield, parachutes");
  await says("soyuz-ms", "yes", "Its Soyuz descent module can land on Earth. The rest is left behind to burn");
  await shot(gm, "any-ship-4-not-known");
  await says(`${mars}tanker`, "no", "no legs");
  await shot(gm, "any-ship-3-no-legs");
  // A winged one glides in and rolls to a stop (LA3), where the air is thick enough.
  await says("space-shuttle-orbiter", "yes", "It can land on Earth");
  assert.match(await gm.locator("[data-verdict-card]").innerText(), /glide.*along the ground on its wheels/s);
  await shot(gm, "any-ship-5-rolls");
  await says(`${mars}tanker`, "no", "no legs");
  // Never refused: it can still be flown, danger and all.
  assert.match(await gm.locator("[data-land]").innerText(), /Land anyway/);
  // A late, hard last burn (LA8): on for a drop ship whose maker asks for it, and off and on again by the tick.
  await lander.selectOption("design:kittiwake");
  const blast = (on) => gm.waitForFunction((on) => { const e = document.querySelector("[data-last-blast]"); return e?.checked === on && e.hasAttribute("data-blast-s") === on && !!document.querySelector("[data-hazard]"); }, on, { timeout: 60000 }).catch(async () => assert.fail(`last blast ${on ? "on" : "off"}: ${await gm.locator("[data-verdict-card]").innerText()}`));
  await blast(true);
  await shot(gm, "any-ship-6-last-blast");
  await gm.locator("[data-last-blast]").uncheck();
  await blast(false);
  await gm.locator("[data-last-blast]").check();
  await blast(true);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("any-ship.e2e: ok");
} finally {
  server.kill();
}
