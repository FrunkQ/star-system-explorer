// A craft caught by a tower's arms, and a booster that flies back to them (LP5), in a real browser against the built
// shell (scripts/build-shell.sh first), on the game master's screen and a player's.
// Usage: node tests/ui/catch.e2e.mjs [--screens <dir>]
//
// The ways down themselves are stage-home.test.ts's; this asks that the app offers, plays and shares them.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desk, go, more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const pack = join(mkdtempSync(join(tmpdir(), "takeoff-")), "parts.json");
execFileSync(process.execPath, ["scripts/pack.mjs", "bundle", "store-packs/spaceflight-parts", pack], { stdio: "pipe" });
const server = await serve();
const shot = shooter(screens, { settle: 600 });
const S = "[data-surface]";

try {
  const browser = pinClock(await chromium.launch());
  const context = await browser.newContext();
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 900 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, server.base, "sol");
  await gm.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });
  await more(gm, "Campaign…");
  const file = gm.getByRole("dialog", { name: "Campaign" });
  await file.getByLabel("File", { exact: true }).setInputFiles(pack);
  await file.locator("[data-pack-check]").waitFor({ timeout: 60000 });
  await file.getByRole("button", { name: "Add it to this campaign" }).click();
  await file.getByText(/^Added\./).waitFor({ timeout: 60000 });
  await file.getByRole("button", { name: "Close", exact: true }).click();
  await desk(gm, "Play");
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const link = await gm.getAttribute("[data-players-link]", "data-players-link");
  const pl = await context.newPage();
  await pl.setViewportSize({ width: 1280, height: 860 });
  collectErrors(pl, errors, "player");
  await pl.goto(link);
  await pl.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });

  // Down at Starbase, in a ship with nothing to stand on: the arms are offered, and taken unless turned off.
  await gm.locator('.area-chart .body[aria-label^="Earth,"]').first().locator(".hit").click({ timeout: 30000 });
  await go(gm, "surface");
  await gm.locator(`${S} [data-site-map]`).waitFor({ timeout: 60000 });
  await gm.evaluate(() => (location.hash = `${location.hash.split("?")[0]}?site=25.9971,-97.1581`));
  await gm.waitForSelector(`${S}:not([data-verdict=''])`, { timeout: 60000 });
  assert.equal(await gm.locator("[data-caught]").count(), 0, "a craft with feet has no tower");
  const lander = gm.locator("select[data-lander]");
  await lander.locator('option[value="design:starship-v3"]').waitFor({ state: "attached", timeout: 60000 });
  await lander.selectOption("design:starship-v3");
  await gm.locator("[data-caught]").waitFor({ timeout: 60000 });
  await gm.locator("[data-send-view]").click();
  await pl.waitForSelector(`${S}[data-watching]:not([data-verdict=''])`, { timeout: 60000 });
  await gm.waitForSelector(`${S}[data-arms]`, { state: "attached", timeout: 60000 });
  await gm.locator("[data-land]").click();
  await gm.waitForSelector(`${S}[data-phase='flying'], ${S}[data-phase='down']`, { timeout: 60000 });
  if ((await gm.locator(S).getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
  // It hangs over the mount, on both screens at the same height.
  const hangs = (p) => p.waitForFunction(() => Number(document.querySelector("[data-surface][data-phase='down']")?.getAttribute("data-arms")) > 0, null, { timeout: 90000 }).then(() => p.locator(S).getAttribute("data-arms").then(Number));
  const [a, b] = [await hangs(gm), await hangs(pl)];
  assert.ok(a > 20 && a < 60, `held ${a} m up`);
  assert.equal(a, b, "alike on the player's");
  await shot(gm, "catch-1-held");
  await shot(pl, "catch-2-player");

  // The whole rocket on the same pad: its booster comes back to the arms, and the player is told how.
  await gm.locator("[data-rockets-open]").click();
  await gm.locator("[data-rocket-pick]").waitFor({ timeout: 60000 });
  await gm.locator("[data-rocket-find]").fill("Starship V3 on");
  await gm.locator("[data-rocket-stand]").click();
  await gm.waitForSelector(`${S}[data-rocket='ready'][data-rocket-drawn]`, { timeout: 60000 });
  await gm.waitForFunction(() => /comes back to the arms \d+ seconds after/.test(document.querySelector("[data-rocket-says]")?.textContent ?? ""), null, { timeout: 60000 });
  await gm.locator("[data-rocket-launch]").click();
  await gm.waitForSelector(`${S}[data-rocket='leaving']`);
  const slide = (what, to) => gm.locator(`[${what}]`).evaluate((e, v) => ((e.value = v), e.dispatchEvent(new Event("input", { bubbles: true }))), String(to));
  await slide("data-takeoff-pace", 0);
  await slide("data-takeoff-at", 0.98);
  const held = (p) => p.waitForFunction(() => { const f = JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}"); return f.shot === "held" && f.altitude_m < 100 && f; }, null, { timeout: 30000 }).then((h) => h.jsonValue());
  for (const p of [gm, pl]) assert.equal(Math.round((await held(p)).speed_m_s), 0, "the arms have it");
  await shot(gm, "catch-3-booster");

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("catch.e2e: ok");
} finally {
  server.kill();
}
