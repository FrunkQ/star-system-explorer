// Ways down that only one craft uses: airbags and a sky crane on Mars (LA6), blades on Titan and braking rockets on Earth (LA7), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/mars-landers.e2e.mjs [--screens <dir>]
//
// The speeds are any_ship_tests.rs's; this asks that the Land screen says yes and the film shows each craft as it then is.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { go, more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const pack = join(mkdtempSync(join(tmpdir(), "mars-landers-")), "pack.json");
execFileSync(process.execPath, ["scripts/pack.mjs", "bundle", "store-packs/spaceflight-parts", pack], { stdio: "pipe" });
const server = await serve();
const shot = shooter(screens, { settle: 900 });
const S = "[data-surface]";

try {
  const browser = pinClock(await chromium.launch());
  const errors = [];
  const gm = await browser.newPage();
  await gm.setViewportSize({ width: 1280, height: 800 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, server.base, "sol");
  await gm.locator('.area-chart .body[aria-label^="Mars,"]').first().waitFor({ timeout: 60000 });
  await more(gm, "Campaign…");
  const file = gm.getByRole("dialog", { name: "Campaign" });
  await file.getByLabel("File", { exact: true }).setInputFiles(pack);
  await file.locator("[data-pack-check]").waitFor({ timeout: 60000 });
  await file.getByRole("button", { name: "Add it to this campaign" }).click();
  await file.getByText(/^Added\./).waitFor({ timeout: 60000 });
  await file.getByRole("button", { name: "Close", exact: true }).click();

  const now = () => gm.evaluate(() => JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}"));
  const slide = (what, to) => gm.locator(`[${what}]`).evaluate((e, v) => ((e.value = v), e.dispatchEvent(new Event("input", { bubbles: true }))), String(to));
  /** Stop the film where the craft is this high, falling. */
  const at = async (m) => {
    let [lo, hi] = [0, 0.999];
    for (let i = 0; i < 11; i++) {
      const u = (lo + hi) / 2;
      await slide("data-film-at", u);
      await gm.waitForTimeout(250);
      if ((await now()).altitude_m > m) lo = u;
      else hi = u;
    }
  };
  const fly = async (id, name, stops, site = "19.3,-33.5") => {
    await gm.evaluate((s) => (location.hash = `${location.hash.split("?")[0]}?site=${s}`), site);
    const lander = gm.locator("select[data-lander]");
    await lander.locator(`option[value="design:${id}"]`).waitFor({ state: "attached", timeout: 60000 });
    await lander.selectOption(`design:${id}`);
    await gm.waitForFunction(() => document.querySelector("[data-can-land]")?.getAttribute("data-can-land") === "yes", null, { timeout: 60000 }).catch(async () => assert.fail(`${id}: ${await gm.locator(S).innerText()}`));
    await shot(gm, `${name}-0-says`);
    await gm.locator("[data-land]").click();
    await gm.waitForSelector(`${S}[data-phase='flying']`, { timeout: 90000 });
    await slide("data-film-pace", 0);
    await gm.locator("[data-film-view='outside']").click();
    for (const [m, left] of stops) {
      await at(m);
      await gm.waitForFunction((l) => document.querySelector("[data-surface]")?.getAttribute("data-left") === l, left, { timeout: 20000 }).catch(async () => assert.fail(`${id} at ${m} m: ${await gm.locator(S).getAttribute("data-left")}, ${JSON.stringify(await now())}`));
      await shot(gm, `${name}-${m}m`);
    }
    await gm.locator("[data-skip]").click();
    await gm.waitForSelector(`${S}[data-phase='down'][data-left='down']`, { timeout: 90000 });
    await shot(gm, `${name}-down`);
  };
  const here = (path) => gm.evaluate((p) => (location.hash = location.hash.split("?")[0].replace(/body%3A.*?~/, `${encodeURIComponent(p)}~`)), path);
  const visit = async (label, path) => {
    await here(path);
    await gm.reload();
    await gm.locator(`${S} [data-site-map]`).waitFor({ timeout: 60000 }).catch(async () => assert.fail(`${label}: ${gm.url()}`));
    assert.ok(decodeURIComponent(gm.url()).includes(`${path}~surface`), gm.url());
  };
  const only = process.env.ONLY;
  const WAYS = [
    ["mars-pathfinder-entry", "pathfinder", "body:mars", [[3000, "whole"], [60, "braking"], [12, "let-go"]]],
    ["curiosity-entry", "curiosity", "body:mars", [[3000, "whole"], [60, "braking"]]],
    ["dragonfly-entry", "dragonfly", "body:saturn/body:titan", [[2000, "whole"], [100, "braking"]], "-7,161"],
    ["soyuz-ms", "soyuz", "body:earth", [[300, "whole"], [0.5, "whole"]], "47.3,69.6"],
  ];
  await gm.locator('.area-chart .body[aria-label^="Mars,"]').first().locator(".hit").click({ timeout: 30000 });
  await go(gm, "surface");
  await gm.locator(`${S} [data-site-map]`).waitFor({ timeout: 60000 });
  for (const [id, name, where, stops, site] of WAYS.filter((w) => !only || only.split(",").includes(w[1]))) {
    await visit(name, where);
    await fly(id, name, stops, site);
  }
  // What does not come down, and what does not survive it, does not stand there when the film is over (LA11).
  const ends = [
    ["moon", "body:earth/body:moon", "0.7,23.5", "still-descending", "up", /did not come down/],
    ["hellas", "body:mars", "-42.4,70.5", "crash", "lost", /Nothing whole/],
  ];
  for (const [name, where, site, verdict, end, words] of ends.filter((e) => !only || only.split(",").includes(e[0]))) {
    await visit(name, where);
    await gm.evaluate((s) => (location.hash = `${location.hash.split("?")[0]}?site=${s}`), site);
    const lander = gm.locator("select[data-lander]");
    await lander.locator('option[value="design:apollo-cm"]').waitFor({ state: "attached", timeout: 60000 });
    await lander.selectOption("design:apollo-cm");
    await gm.waitForFunction((v) => document.querySelector("[data-surface]")?.getAttribute("data-verdict") === v, verdict, { timeout: 60000 }).catch(async () => assert.fail(`${name}: ${await gm.locator(S).innerText()}`));
    await gm.locator("[data-land]").click();
    await gm.waitForSelector(`${S}[data-phase='flying']`, { timeout: 90000 });
    await slide("data-film-pace", 0);
    await gm.locator("[data-film-view='outside']").click();
    for (const u of [0.5, 0.998]) {
      await slide("data-film-at", u);
      await gm.waitForTimeout(600);
      await shot(gm, `${name}-outside-${u}`);
    }
    const last = await now();
    if (end === "up") assert.ok(last.altitude_m > 5000, `still up there: ${JSON.stringify(last)}`);
    // Played out, not skipped.
    await slide("data-film-pace", 1);
    await gm.waitForSelector(`${S}[data-phase='down'][data-lander-gone]`, { timeout: 90000 });
    assert.match(await gm.locator(`[data-landing-end='${end}']`).innerText(), words);
    assert.equal(await gm.locator(S).getAttribute("data-lander-drawn"), null, "nothing stands there");
    await shot(gm, `${name}-after`);
  }
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("mars-landers.e2e: ok");
} finally {
  server.kill();
}
