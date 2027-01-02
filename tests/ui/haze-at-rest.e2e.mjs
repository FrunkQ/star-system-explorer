// A picture from the ground said to be at rest has its world's own sky in it (Y5v), against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/haze-at-rest.e2e.mjs [chromium] [--screens <dir>]. The haze comes in six
// reads, one after another, and the cloud's layout after the weather: the page said "rest" between two of them, over a green
// Titan with no haze, and over a cloudy desert whose own sky was open.
import { trueOnly } from "./true.mjs";
trueOnly();
import assert from "node:assert/strict";
import { pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, settled, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
/** Seconds since the campaign's epoch (J2000, on the clock the kernel keeps). */
const at = (iso) => Math.round((Date.parse(iso) - Date.UTC(2000, 0, 1, 12)) / 1000) + 69;

try {
  const browser = pinClock(await chromium.launch());
  const errors = [];
  for (const [name, on, when, lat_deg, lon_deg] of [
    ["desert", "body:earth", "2027-01-15T17:38:00Z", 24, 10],
    ["titan", "body:saturn/body:titan", "2027-01-15T00:00:00Z", 20, 70],
    ["mars", "body:mars", "2027-01-15T00:00:00Z", 20, 70],
    ["venus", "body:venus", "2027-01-15T00:00:00Z", 20, 70],
  ]) {
    const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
    collectErrors(page, errors);
    await startAt(page, server.base, "sol", { timeout: 60000 });
    await page.waitForSelector("[data-motion]", { timeout: 60000 });
    const scope = decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)[0];
    const r = await page.evaluate((to) => window.sse.drive("go", { to }), { scope, scale: "world", instrument: "sse.workspace.gm.surface", selected: `${scope}/${on}`, at_s: at(when), view: { style: "true", seen: "free", scale: "real", hud: false }, site: { lat_deg, lon_deg, arrive: { height_m: 1.7, heading_deg: 250, pitch_deg: 4 } } });
    assert.equal(r.status, "done", JSON.stringify(r));
    await settled(page, "proper", { timeout: 300000 });
    const sky = await page.evaluate(() => ({ ...document.querySelector("[data-surface]").dataset }));
    await shot(page, `${name}-settled`);
    assert.equal(sky.skyComing, undefined, `${name}: nothing of its sky is still being read`);
    assert.ok(Number(sky.haze) > 0, `${name}: its haze is in (${sky.haze})`);
    await page.context().close();
  }
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("sky at rest: the desert, Titan, Mars and Venus each have their own sky when the page says so");
} finally {
  server.kill();
}
