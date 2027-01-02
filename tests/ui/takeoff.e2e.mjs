// A takeoff (LP3), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/takeoff.e2e.mjs [--screens <dir>]
// The game master adds the spaceflight parts, lands at Cape Canaveral, stands a Saturn V on a pad, reads what it will do
// and launches it. The film cuts between views by itself; stopped and moved, it clears its tower, and the
// players' screen shows the same rocket at the same moment from the same view.
// Staging, the widening jet and a rocket too heavy to leave are takeoff-film.test.ts's and the kernel's.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desk, go, more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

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

  // Down at the Cape, seen by the table.
  await gm.locator('.area-chart .body[aria-label^="Earth,"]').first().locator(".hit").click({ timeout: 30000 });
  await go(gm, "surface");
  const map = gm.locator(`${S} [data-site-map]`);
  await map.waitFor({ timeout: 60000 });
  const box = await map.boundingBox();
  await map.click({ position: { x: ((-81.2 + 180) / 360) * box.width, y: ((90 - 28.6) / 180) * box.height } });
  await gm.waitForSelector(`${S}:not([data-verdict=''])`, { timeout: 30000 });
  await gm.locator("[data-send-view]").click();
  await pl.waitForSelector(`${S}[data-watching]:not([data-verdict=''])`, { timeout: 60000 });
  await gm.locator("[data-land]").click();
  await gm.waitForSelector(`${S}[data-phase='flying'], ${S}[data-phase='down']`, { timeout: 60000 });
  if ((await gm.locator(S).getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector(`${S}[data-phase='down']`);

  // On its pad: what it will do is said before it goes.
  await gm.locator("[data-rockets-open]").click();
  await gm.locator("[data-rocket-pick]").waitFor({ timeout: 60000 });
  // A rocket whose record lists no fairing is given one, and the panel says so.
  await gm.locator("[data-rocket-find]").fill("Falcon 9 (FT5)");
  await gm.locator("[data-rocket-worked-out]").waitFor();
  await gm.locator("[data-rocket-find]").fill("Saturn V");
  assert.ok(!(await gm.locator("[data-rocket-pick] option").allInnerTexts()).includes("Saturn V"), "the bare Saturn V gives way to the whole one");
  await gm.locator("[data-rocket-find]").fill("Saturn V with");
  assert.equal(await gm.locator("[data-rocket-worked-out]").count(), 0, "Apollo's top is recorded");
  await gm.locator("[data-rocket-stand]").click();
  // Too long says which was late: the kernel's climb (data-rocket is still "standing") or the picture (not drawn).
  await gm.waitForSelector(`${S}[data-rocket='ready'][data-rocket-drawn]`, { timeout: 60000 }).catch(async () => assert.fail(`not on its pad after 60 s: ${JSON.stringify(await gm.locator(S).evaluate((e) => ({ rocket: e.getAttribute("data-rocket"), drawn: e.getAttribute("data-rocket-drawn"), says: e.querySelector("[data-rocket-says]")?.textContent ?? null })))}`));
  assert.match(await gm.locator("[data-rocket-says]").innerText(), /^It reaches orbit: it pushes 1\.[12]\d* times its own weight/);
  await shot(gm, "takeoff-1-stands");
  await pl.waitForSelector(`${S}[data-rocket][data-rocket-drawn]`, { timeout: 60000 });
  // How much to fuel it (FU1): the first loads are flown and drawn; the whole range is fuelling_tests.rs's, and closing it stops the rest.
  await gm.locator("[data-rocket-fuel]").click();
  await gm.locator("[data-fuel-way='up'] [data-fuel-mark='aboard']").waitFor({ state: "attached", timeout: 120000 });
  await gm.locator("[data-rocket-fuel]").click();
  assert.equal(await gm.locator("[data-fuel-loads]").count(), 0);

  // The film, stopped and moved along: the shots in their order, higher each time.
  await gm.locator("[data-rocket-launch]").click();
  await gm.waitForSelector(`${S}[data-rocket='leaving']`);
  const slide = (what, to) => gm.locator(`[${what}]`).evaluate((e, v) => ((e.value = v), e.dispatchEvent(new Event("input", { bubbles: true }))), String(to));
  const now = (p) => p.locator(S).evaluate((e) => JSON.parse(e.getAttribute("data-film-now") ?? "null"));
  // The page takes new copies of the world as it goes, and must not fall silent over them (31 Dec 2026: nine seconds of it).
  const gaps = await gm.evaluate(async () => { let n = 0; for (let k = 0; k < 40; k++) { await new Promise((r) => setTimeout(r, 200)); if (!globalThis.sseHeard()?.now.flight) n++; } return n; });
  assert.equal(gaps, 0, "heard without a break while it leaves");
  await slide("data-takeoff-pace", 0);
  // Heard with nothing asked for (FS2), from where the camera is.
  assert.equal(await gm.locator(".sound").first().getAttribute("data-started"), "true", "sound is on by default");
  const heard = (p) => p.evaluate(() => { const h = globalThis.sseHeard(); return h && { from: h.now.flight?.heard, burns: (h.now.flight?.burn ?? []).some((b) => b > 0), rate: h.now.rate, engines: h.place.craft?.engines.length, air: h.place.air.density_kg_m3 }; });
  const seen = [];
  for (const u of [0.05, 0.126, 0.265]) {
    await slide("data-takeoff-at", u);
    await gm.waitForFunction((v) => Math.abs((JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}").u ?? -1) - v) < 0.002, u, { timeout: 15000 });
    seen.push(await now(gm));
    await shot(gm, `takeoff-2-at-${u}`);
  }
  assert.ok(new Set(seen.map((s) => s.shot)).size >= 3, `the film cuts between shots: ${seen.map((s) => s.shot)}`);
  assert.equal(Math.round(seen[0].altitude_m), 0, "held while its engines light");
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i].altitude_m > seen[i - 1].altitude_m, `higher at each: ${seen.map((s) => `${s.u.toFixed(2)} ${s.t_s.toFixed(1)} s ${Math.round(s.altitude_m)} m`)}`);
  assert.ok(seen.at(-1).altitude_m > 200, "over its tower");
  const loud = await heard(gm);
  assert.ok(loud.burns && loud.from === "ground" && loud.engines >= 3 && loud.air > 1, `its engines are heard from the ground: ${JSON.stringify(loud)}`);
  assert.equal(loud.rate, 0, "stopped, it is silent");

  // The players' screen: the same moment, from the view the game master picks.
  await slide("data-takeoff-at", 0.265);
  await gm.locator('[data-takeoff-view="beside"]').click();
  await pl.waitForFunction(() => { const f = JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}"); return f.camera === "beside" && Math.abs(f.u - 0.265) < 0.01; }, null, { timeout: 20000 }).catch(async () => assert.fail(`the player is at ${JSON.stringify(await now(pl))} (${await pl.locator(S).evaluate((e) => ['data-rocket', 'data-phase', 'data-rocket-drawn'].map((k) => e.getAttribute(k)).join(' '))}), the game master at ${JSON.stringify(await now(gm))}`));
  assert.equal(Math.round((await now(pl)).altitude_m / 50), Math.round((await now(gm)).altitude_m / 50), "worked out alike on both kernels");
  await shot(pl, "takeoff-3-player");
  for (const p of [gm, pl]) assert.equal((await heard(p)).from, "alongside", "the camera flies beside it, and both screens hear it from there");

  // Run on faster than life, the picture says so in its corner on both screens, unless the game master turns that off.
  const speedMarks = async (on) => {
    await more(gm, "Campaign…");
    await file.locator("[data-speed-marks]").setChecked(on);
    await file.getByRole("button", { name: "Close", exact: true }).click();
  };
  const marks = (p) => p.locator(`${S} [data-speed-mark]`);
  assert.equal(await marks(gm).count(), 0, "nothing said of a film that is stopped");
  await speedMarks(false);
  await gm.locator('[data-takeoff-view="film"]').click();
  await slide("data-takeoff-at", 0.228);
  await slide("data-takeoff-pace", 1);
  await gm.waitForFunction(() => (JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}").u ?? 0) > 0.237, null, { timeout: 20000 });
  assert.equal(await marks(gm).count(), 0, "turned off, it stays off while the film runs");
  await speedMarks(true);
  await slide("data-takeoff-at", 0.228);
  for (const p of [gm, pl]) await marks(p).waitFor({ timeout: 20000 });
  assert.match(await marks(gm).getAttribute("data-speed-mark"), /^×[2-8]$/);
  await shot(gm, "takeoff-6-speed-mark");
  await shot(pl, "takeoff-7-speed-mark-player");
  await slide("data-takeoff-pace", 0);

  // The ship's own screen (RG2): the green ground with the way up drawn over it, for as long as it takes to reach orbit.
  await gm.locator('[data-takeoff-view="screen"]').click();
  for (const p of [gm, pl]) await p.waitForSelector(`${S} .ship-tube svg`, { timeout: 20000 });
  const reads = (p) => p.locator(`${S} .ship-tube`).evaluate((e) => e.textContent.replace(/\s+/g, " "));
  assert.match(await reads(pl), /ORBIT IN \d+:\d\d/);
  assert.match(await reads(gm), /STILL NEEDS/);
  assert.equal(await pl.locator(`${S} [data-surface-hud], ${S} [data-falling]`).count(), 0, "the ground's own readouts are off the ship's screen");
  await shot(pl, "takeoff-4-screen-low");
  assert.equal((await heard(pl)).from, "aboard", "its own screen is on board");
  await slide("data-takeoff-at", 0.7);
  await gm.waitForFunction(() => Math.abs((JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}").u ?? -1) - 0.7) < 0.002, null, { timeout: 15000 });
  assert.ok((await now(gm)).altitude_m > 80000, `it goes on past the film's end: ${JSON.stringify(await now(gm))}`);
  await shot(gm, "takeoff-5-screen-high");
  await gm.locator("[data-takeoff-skip]").click();
  await gm.waitForSelector(`${S}[data-rocket='gone']`, { timeout: 15000 });
  await gm.locator("[data-rocket-away]").click();
  await gm.waitForSelector(`${S}:not([data-rocket])`);
  await pl.waitForSelector(`${S}:not([data-rocket])`, { timeout: 15000 });

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("takeoff.e2e: ok");
} finally {
  server.kill();
}
