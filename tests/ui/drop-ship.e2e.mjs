// A drop ship brings a vehicle down, lets it go and leaves without it (GV6; Alex, 31 Dec 2026: "have a dropship drop one"),
// in a real browser against the built shell (scripts/build-shell.sh first), on the Moon, with a player's screen watching.
// Usage: node tests/ui/drop-ship.e2e.mjs [--screens <dir>]
// The lifter is offered what fits under her, and says why for the rest. It hangs under her on the way down on both
// screens; let go, it is a vehicle of the campaign's own that everyone who watched knows of; it drives out between her
// legs; she flies off, and what she left is still there. One Undo takes the vehicle back.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });
const S = "[data-surface]";
const at = (p, k) => p.locator(S).getAttribute(k);
const say = (m) => console.log(`${new Date().toISOString().slice(11, 19)} ${m}`);

const pages = [];
try {
  const browser = pinClock(await chromium.launch());
  const context = await browser.newContext();
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1280, height: 800 });
  gm.setDefaultTimeout(90000);
  pages.push(gm);
  collectErrors(gm, errors, "gm");
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await desk(gm, "Play");
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const link = await gm.getAttribute("[data-players-link]", "data-players-link");
  const pl = await context.newPage();
  await pl.setViewportSize({ width: 960, height: 640 });
  pl.setDefaultTimeout(90000);
  pages.push(pl);
  collectErrors(pl, errors, "player");
  await pl.goto(link);
  await pl.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click({ timeout: 60000 });
  await go(gm, "surface");
  await gm.waitForSelector(`${S} [data-site-map]`);
  const hash = await gm.evaluate(() => location.hash);
  await gm.evaluate((h) => (location.hash = h), `${hash.split("?")[0].replace(/body(:|%3A)earth/i, (_, c) => (c === ":" ? "body:earth/body:moon" : encodeURIComponent("body:earth/body:moon")))}?site=1.28,22.44`);
  await gm.waitForFunction(() => /Moon/.test(document.querySelector("[data-surface]")?.textContent ?? ""));
  await gm.waitForSelector(`${S}:not([data-verdict=''])`);

  // Nothing goes under any other lander; the lifter is offered what fits, and says why of what does not.
  assert.equal(await gm.locator("[data-cargo]").count(), 0);
  await gm.locator("[data-lander]").selectOption("design:fulmar");
  const cargo = gm.locator("[data-cargo]");
  await cargo.waitFor();
  const offered = await cargo.locator("option").evaluateAll((o) => o.map((x) => ({ v: x.value, off: x.disabled, t: x.textContent })));
  say(JSON.stringify(offered));
  assert.ok(offered.some((o) => o.v === "ox" && !o.off), "a small truck goes under her");
  assert.ok(offered.some((o) => o.v === "walrus" && o.off && /too tall/.test(o.t)), "a big one does not, and it says why");
  await cargo.selectOption("ox");
  await gm.locator("[data-send-view]").click();
  await pl.waitForSelector(`${S}[data-watching]:not([data-verdict=''])`);

  // It hangs under her on the way down, on both screens.
  await gm.locator("[data-land]").click();
  await gm.waitForSelector(`${S}[data-phase='flying']`);
  await pl.waitForSelector(`${S}[data-phase='flying']`);
  const film = gm.locator("[data-film-bar]");
  const slide = (what, to) => film.locator(`[${what}]`).evaluate((e, v) => ((e.value = v), e.dispatchEvent(new Event("input", { bubbles: true }))), String(to));
  await slide("data-film-pace", 0);
  await film.locator('[data-film-view="chase"]').click();
  await slide("data-film-at", 0.96);
  for (const p of [gm, pl]) await p.waitForSelector(`${S}[data-aboard='ox']`);
  await shot(gm, "drop-coming-down");
  await shot(pl, "drop-coming-down-player");
  // TV22: another take is another cut of the same landing, the same one on the player's screen, and a kind left out is not in it.
  await film.locator('[data-film-view="film"]').click();
  const shotAt = async (p) => JSON.parse(await p.locator("[data-film-now]").first().getAttribute("data-film-now"));
  const walkThrough = async () => {
    const seen = [];
    for (let u = 0.02; u < 0.999; u += 0.08) {
      await slide("data-film-at", u.toFixed(2));
      await gm.waitForFunction((v) => Math.abs(JSON.parse(document.querySelector("[data-film-now]").dataset.filmNow).u - v) < 0.002, Number(u.toFixed(2)));
      // The shot is the picture's: read it once that moment has been drawn.
      let was = "";
      for (let n = 0; n < 40; n++) {
        const { t_s, shot } = await shotAt(gm);
        const now = `${t_s} ${shot}`;
        if (n > 1 && now === was) break;
        was = now;
        await gm.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      }
      const { shot, camera } = await shotAt(gm);
      seen.push(`${shot} ${camera}`);
    }
    return seen.join("|");
  };
  // TV23: it opens as the campaign's rules cut it.
  assert.equal(await film.locator("[data-film-take]").inputValue(), "1");
  await film.locator("[data-film-take]").fill("0");
  await film.locator("[data-film-take]").blur();
  const byHand = await walkThrough();
  await film.locator("[data-film-new-take]").click();
  // TV23: cut by the campaign's rules, which say what each shot was chosen for.
  await gm.waitForSelector("[data-shot-why]");
  const other = await walkThrough();
  assert.notEqual(other, byHand, "a new take is another film");
  assert.match(other, /down ground$/);
  const mine = await shotAt(gm);
  await pl.waitForFunction((c) => { const n = JSON.parse(document.querySelector("[data-film-now]").dataset.filmNow); return n.shot === c.shot && n.camera === c.camera; }, mine);
  await film.locator('[data-film-kind="ground"]').click();
  const noGround = await walkThrough();
  assert.ok(!noGround.includes(" ground"), noGround);
  await film.locator('[data-film-kind="ground"]').click();
  await film.locator("[data-film-take]").fill("0");
  await film.locator("[data-film-take]").blur();
  assert.equal(await walkThrough(), byHand, "take 0 is the one cut by hand, and comes back as it was");
  await shot(gm, "drop-takes");
  await film.locator("[data-film-new-take]").click();
  await gm.waitForSelector("[data-shot-why]");
  await shot(gm, "drop-by-the-rules");
  await gm.locator("[data-skip]").click();
  for (const p of [gm, pl]) await p.waitForSelector(`${S}[data-phase='down']`);
  await gm.locator("[data-let-go]").waitFor();
  assert.equal(await gm.locator("[data-send-up]").count(), 0, "she does not leave with it still under her");
  await shot(gm, "drop-landed");

  // Let go: it is the campaign's own, and stands where it was let down.
  const built = Number(await at(gm, "data-built"));
  await gm.locator("[data-let-go]").click();
  for (const p of [gm, pl]) await p.waitForSelector(`${S}:not([data-aboard])`);
  assert.equal(Number(await at(gm, "data-built")), built, "one thing before, the same one after");
  assert.equal(Number(await at(pl, "data-built")), built, "whoever watched it land sees it stand there");
  assert.equal(await gm.getByText(/as something stands there/).count(), 0, "what she put down does not move her off her own spot");
  await shot(gm, "drop-let-go");
  say("let go");

  // Out from under her: straight ahead, between her legs.
  await gm.locator("[data-drive]").waitFor();
  await gm.locator("[data-drive]").click();
  await gm.waitForSelector("[data-driving='on']");
  await gm.locator("[data-ground]").focus();
  await gm.keyboard.down("ArrowUp");
  await gm.waitForTimeout(3000);
  await shot(gm, "drop-driving-out");
  await gm.waitForTimeout(6000);
  await gm.keyboard.up("ArrowUp");
  await shot(gm, "drop-driven-out");
  const words = await gm.locator("[data-driving]").textContent();
  say(words);
  const far = Number(await at(gm, "data-driven-m"));
  assert.ok(far > 12, `it drove ${far} m, out from under her`);
  await gm.locator("[data-drive-out]").click();
  await gm.waitForSelector("[data-driving='on']", { state: "detached" });

  // She leaves, and it stays.
  await gm.locator("[data-send-up]").click();
  await gm.waitForTimeout(6000);
  await shot(gm, "drop-leaving");
  await shot(pl, "drop-leaving-player");
  for (const p of [gm, pl]) await p.waitForSelector(`${S}[data-lander-gone]`);
  await shot(gm, "drop-gone");
  await shot(pl, "drop-gone-player");
  assert.equal(await gm.locator("[data-send-up]").count(), 0);
  assert.equal(Number(await at(gm, "data-built")), built, "what she brought is still there");

  // TV23: down once more, to ask why a shot was chosen: the rule behind it opens with that moment's readings in it.
  await gm.locator("[data-take-off]").click();
  await gm.locator("[data-land]").click();
  await gm.waitForSelector(`${S}[data-phase='flying']`);
  await slide("data-film-pace", 0);
  const why = gm.locator("[data-shot-why]");
  await why.waitFor();
  assert.match(await why.getAttribute("title"), /^Chosen for: /);
  await why.click();
  await gm.getByText(/your ship, .* into its landing/).waitFor();
  await shot(gm, "drop-why-this-shot");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("drop-ship e2e: ok");
} catch (e) {
  for (const [i, p] of pages.entries()) await shot(p, `drop-failed-${i}`).catch(() => {});
  throw e;
} finally {
  server.kill();
}
