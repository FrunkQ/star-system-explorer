// A rocket launched from the sea (FL4), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/afloat.e2e.mjs [--screens <dir>]
// The game master stands Sea Dragon in the open sea with no pad: it floats on its own hull with its engine far under,
// rides the waves, and leaves. Then Apollo's command module comes down on the Pacific, and a lander on a barge. How it floats and climbs is the kernel's (afloat_tests.rs), the riding float-ride.test.ts's.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const pack = join(mkdtempSync(join(tmpdir(), "afloat-")), "parts.json");
execFileSync(process.execPath, ["scripts/pack.mjs", "bundle", "store-packs/spaceflight-parts", pack], { stdio: "pipe" });
const server = await serve();
const shot = shooter(screens, { settle: 1500 });
const S = "[data-surface]";

try {
  const browser = pinClock(await chromium.launch());
  const errors = [];
  const gm = await (await browser.newContext()).newPage();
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

  // Down on the open Atlantic, east of the Cape.
  const world = (await gm.locator("[data-address]").evaluateAll((e) => e.map((x) => x.getAttribute("data-address")))).find((a) => a.endsWith("sys:sol/body:earth"));
  const system = world.slice(0, world.indexOf("/body:"));
  await drive(gm, "place", { place: { scale: "world", system, world, screen: "surface", site: { lat_deg: 28, lon_deg: -72, time: "morning", arrive: { height_m: 12, heading_deg: 60, pitch_deg: 0 } } } }, { timeout: 60000 });
  await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 120000 });

  await gm.locator("[data-rockets-open]").click();
  await gm.locator("[data-rocket-pick]").waitFor({ timeout: 60000 });
  await gm.locator("[data-rocket-find]").fill("Sea Dragon");
  await gm.locator("[data-pad-pick]").selectOption("afloat");
  await gm.locator("[data-rocket-stand]").click();
  await gm.waitForSelector(`${S}[data-rocket='ready'][data-rocket-drawn]`, { timeout: 90000 }).catch(async () => assert.fail(`not afloat after 90 s: ${await gm.locator("[data-rocket-says]").innerText()}`));
  assert.match(await gm.locator("[data-rocket-says]").innerText(), /^It reaches orbit/);
  await shot(gm, "afloat-1-stands");

  await gm.locator("[data-rocket-launch]").click();
  await gm.waitForSelector(`${S}[data-rocket='leaving']`);
  const slide = (what, to) => gm.locator(`[${what}]`).evaluate((e, v) => ((e.value = v), e.dispatchEvent(new Event("input", { bubbles: true }))), String(to));
  const now = () => gm.locator(S).evaluate((e) => JSON.parse(e.getAttribute("data-film-now") ?? "null"));
  await slide("data-takeoff-pace", 0);
  const seen = [];
  for (const u of [0.05, 0.12, 0.2, 0.3, 0.5]) {
    await slide("data-takeoff-at", u);
    await gm.waitForFunction((v) => Math.abs((JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}").u ?? -1) - v) < 0.002, u, { timeout: 30000 });
    seen.push(await now());
    await shot(gm, `afloat-2-at-${u}`);
  }
  assert.ok(seen[0].altitude_m < -40, `its engine starts far under: ${seen[0].altitude_m} m`);
  assert.ok(seen.at(-1).altitude_m > 100, `and it is well clear at the end: ${seen.map((s) => `${s.t_s.toFixed(1)} s ${Math.round(s.altitude_m)} m`)}`);

  // Apollo's command module, picked by name alone: its own parts say how it meets the sea.
  await slide("data-takeoff-at", 0.999);
  await drive(gm, "place", { place: { scale: "world", system, world, screen: "surface", site: { lat_deg: 10, lon_deg: -150, time: "morning", lander: "apollo-cm" } } }, { timeout: 60000 });
  await gm.waitForSelector(`${S}[data-phase='choose'][data-verdict='splashed-down']`, { timeout: 90000 });
  assert.match(await gm.locator(S).innerText(), /Comes down on the liquid here and floats/);
  await gm.locator("[data-land]").click();
  await gm.waitForSelector(`${S}[data-phase='flying'], ${S}[data-phase='down']`, { timeout: 60000 });
  if ((await gm.locator(S).getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 60000 });
  await gm.waitForTimeout(4000);
  await shot(gm, "afloat-3-splashed-down");

  // A barge put down on the open sea is a deck to land on, though nothing says so but its parts (FL5). It says what the
  // waves and the craft's weight do to it, and both ride the sea together once it is down.
  await drive(gm, "place", { place: { scale: "world", system, world, screen: "surface", site: { lat_deg: 28, lon_deg: -72, time: "morning", lander: "mars-lander" } } }, { timeout: 60000 });
  await gm.waitForSelector(`${S}[data-phase='choose']`, { timeout: 90000 });
  await gm.locator("[data-put-at-site]").click({ timeout: 60000 });
  const form = gm.locator("[data-add-construct]");
  await form.locator('[data-construct-design$="landing-barge"]').click({ timeout: 60000 });
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(`the barge did not go down: ${await form.innerText()}`));
  await gm.waitForSelector(`${S}[data-deck]:not([data-deck=''])`, { timeout: 60000 });
  await gm.waitForFunction(() => /deeper with the craft on it/.test(document.querySelector("[data-surface]").innerText), undefined, { timeout: 60000 }).catch(async () => assert.fail(await gm.locator(S).innerText()));
  await gm.locator("[data-land]").click();
  await gm.waitForSelector(`${S}[data-phase='flying'], ${S}[data-phase='down']`, { timeout: 60000 });
  if ((await gm.locator(S).getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 60000 });
  await gm.waitForTimeout(4000);
  await shot(gm, "afloat-4-on-the-barge");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("afloat: ok");
} finally {
  server.close?.();
}
process.exit(0);
