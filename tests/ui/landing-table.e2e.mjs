// The table watches a landing (the landing run-through, 24 Nov), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/landing-table.e2e.mjs [--screens <dir>]
// The GM shares, opens the Solar System, picks Earth and a site on Land, and presses "Send this view": the players'
// screen changes to the Landing screen and judges the same site the same way, on its own kernel. The GM lands: the
// player flies too; the GM skips to the ground and walks: the player follows the GM's pose. Screens off ends it.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, more, pinClock } from "./nav.mjs";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const base = server.base;
const tmp = mkdtempSync(join(tmpdir(), "landing-"));
const shot = shooter(screens, { settle: 600 });

try {
  const browser = pinClock(await chromium.launch());
  const context = await browser.newContext();
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 900 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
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

  // The GM goes to Earth's Land screen and picks a site inland: still private.
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.waitForFunction(() => [...document.querySelectorAll(".area-chart .body")].some((b) => /^Earth\b/.test(b.getAttribute("aria-label") ?? "")), null, { timeout: 30000 });
  // An armoured carrier to drive once down (GV2), from the packs it comes in.
  await more(gm, "Campaign…");
  const packs = gm.getByRole("dialog", { name: "Campaign" });
  for (const p of ["starship-parts", "mothership-ships"]) {
    const file = join(tmp, `${p}.json`);
    execFileSync("node", ["scripts/pack.mjs", "bundle", `store-packs/${p}`, file]);
    await packs.getByLabel("File", { exact: true }).setInputFiles(file);
    await packs.locator("[data-pack-check]").waitFor({ timeout: 30000 });
    await packs.getByRole("button", { name: "Add it to this campaign" }).click();
    await packs.getByText(/^Added\./).waitFor({ timeout: 60000 });
  }
  await packs.getByRole("button", { name: "Close", exact: true }).click();
  await gm.locator('.area-chart .body[aria-label^="Earth"]').first().locator(".hit").click();
  await go(gm, "surface");
  await gm.waitForSelector("[data-surface] [data-site-map]", { timeout: 30000 });
  const map = gm.locator("[data-site-map]");
  const box = await map.boundingBox();
  await map.click({ position: { x: ((77.5 + 180) / 360) * box.width, y: ((90 - 10.9) / 180) * box.height } });
  await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 20000 });
  assert.equal(await pl.locator("[data-surface]").count(), 0, "nothing of the landing reaches the table before it is sent");

  // Sent: the players' screen is the Landing screen, judging the same site the same way.
  await gm.locator("[data-send-view]").click();
  // A send made before the Land screen's first landing is ready goes again with it a moment later.
  await gm.waitForFunction(() => /landing/.test(document.querySelector("[data-table-sees]")?.textContent ?? ""), null, { timeout: 15000 });
  await pl.waitForSelector("[data-surface][data-watching]:not([data-verdict=''])", { timeout: 60000 });
  assert.equal(await pl.locator("[data-surface]").getAttribute("data-verdict"), await gm.locator("[data-surface]").getAttribute("data-verdict"), "the same verdict on both kernels");
  // The weather where the party is (WX0): players read Now and Outside; what is coming and the year wait for the GM.
  await pl.waitForSelector("[data-weather-card] [data-outside]", { timeout: 60000 });
  const later = pl.locator("[data-weather-card] [data-weather-coming]");
  assert.equal(await later.count(), 0, "players do not see what is coming");
  assert.equal(await pl.locator("[data-weather-card] [data-weather-show]").count(), 0, "the choice is the game master's");
  await gm.locator("[data-weather-show]").check();
  await later.first().waitFor({ timeout: 30000 });
  await gm.locator("[data-weather-show]").uncheck();
  await later.first().waitFor({ state: "detached", timeout: 30000 });
  await shot(pl, "landing-player-site");

  // The GM lands: the player flies too; the GM goes down and walks: the player follows.
  await gm.locator("[data-land]").click();
  await gm.waitForSelector("[data-surface][data-phase='flying']", { timeout: 30000 });
  await pl.waitForSelector("[data-surface][data-phase='flying']", { timeout: 40000 });
  await shot(pl, "landing-player-flying");
  // The film: it cuts between views by itself; the GM stops it, moves it on, and picks a view, and the player's picture follows.
  const film = gm.locator("[data-film-bar]");
  const slide = (what, to) => film.locator(`[${what}]`).evaluate((e, v) => ((e.value = v), e.dispatchEvent(new Event("input", { bubbles: true }))), String(to));
  await slide("data-film-pace", 0);
  const seen = new Set();
  for (const at of [0.05, 0.4, 0.7, 0.97]) {
    await slide("data-film-at", at);
    await gm.waitForTimeout(600);
    seen.add(await gm.locator("[data-surface]").getAttribute("data-shot"));
  }
  assert.ok(seen.size >= 3, `the film cuts between shots: ${[...seen]}`);
  await slide("data-film-at", 0.4);
  await film.locator('[data-film-view="chase"]').click();
  assert.equal(await film.locator('[data-film-view="chase"]').getAttribute("aria-pressed"), "true");
  await pl.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-shot") === "chase", null, { timeout: 15000 });
  await shot(pl, "landing-player-chase");
  // The ship's own screen (RG1): the landing display on both screens, the way down ahead on it, and a red alert the game
  // master calls and stands down. Players see it in words too, and have nothing to press.
  const display = (p) => p.locator("[data-landing-display]");
  await film.locator('[data-film-view="screen"]').click();
  await display(gm).waitFor({ timeout: 15000 });
  await display(pl).waitFor({ timeout: 15000 });
  assert.ok(Number(await display(gm).getAttribute("data-diamonds")) >= 2, "diamonds stand on the way ahead");
  assert.equal(await display(pl).getAttribute("data-alert"), null, "nothing is wrong until something is");
  assert.equal(await pl.locator("[data-call-alert]").count(), 0, "a red alert is the game master's to call");
  await gm.locator("[data-call-alert]").click();
  await pl.waitForSelector("[data-landing-display][data-alert='red']", { timeout: 15000 });
  assert.match(await pl.locator("[data-landing-display] [data-red-alert]").textContent(), /RED ALERT/, "said in words, not by colour alone");
  await shot(pl, "landing-player-red-alert");
  // A screen may hold a view of its own (several displays, one landing): the game master looks from elsewhere and it stays,
  // red alert and all, through a reload; "As the game master" goes back with them.
  const seatView = pl.locator("[data-seat-view]");
  await seatView.selectOption("screen");
  await film.locator('[data-film-view="chase"]').click();
  await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-shot") === "chase", null, { timeout: 15000 });
  await pl.waitForTimeout(1500);
  assert.equal(await display(pl).getAttribute("data-alert"), "red", "the display stays up, still in red alert");
  await pl.reload();
  await display(pl).waitFor({ timeout: 60000 });
  assert.equal(await seatView.inputValue(), "screen", "kept for this display");
  await seatView.selectOption("");
  await pl.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-shot") === "chase", null, { timeout: 15000 });
  await film.locator('[data-film-view="screen"]').click();
  await gm.locator("[data-call-alert]").click();
  await pl.waitForSelector("[data-landing-display]:not([data-alert])", { timeout: 15000 });
  await gm.locator("[data-skip]").click();
  await pl.waitForSelector("[data-surface][data-phase='down']", { timeout: 30000 });
  const before = await pl.locator("[data-surface]").getAttribute("data-walk");
  await gm.locator("[data-ground]").focus();
  await gm.keyboard.down("ArrowUp");
  await gm.waitForTimeout(1500);
  await gm.keyboard.up("ArrowUp");
  await pl.waitForFunction((b) => document.querySelector("[data-surface]")?.getAttribute("data-walk") !== b, before, { timeout: 15000 });
  await shot(pl, "landing-player-down");

  // The GM puts an armoured carrier down and drives it (GV2): the player's screen goes with it. It gathers speed, backs
  // up, and once left it stands where it was driven to on both screens, the date moved on by the time the drive took.
  // It goes far enough to be clear of the mark the lander's engines left, which the digging below must not land on.
  const surface = (p, k) => p.locator("[data-surface]").getAttribute(k);
  const walked = async (p) => (await surface(p, "data-walk")).split(",").map(Number);
  await gm.locator("[data-put-here]").click();
  const form = gm.locator("[data-add-construct]");
  await form.locator('[data-construct-design="fan.mothership-ships.comoco-sawtooth"]').click({ timeout: 30000 });
  await form.locator("[data-construct-faces]").fill("0");
  await form.locator("[data-players-know]").check();
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 });
  await gm.locator("[data-drive]").click({ timeout: 60000 });
  await gm.locator("[data-driving='on']").waitFor({ timeout: 30000 });
  await gm.locator("[data-ground]").focus();
  await gm.keyboard.down("ArrowUp");
  await gm.waitForFunction(() => Number(/([\d.]+) m driven/.exec(document.querySelector("[data-driving='on']")?.textContent ?? "")?.[1]) > 60, null, { timeout: 60000 }).catch(async () => assert.fail(`it does not go: ${await gm.locator("[data-driving]").innerText()}`));
  await gm.keyboard.up("ArrowUp");
  await shot(gm, "driving-gm");
  await gm.locator("[data-drive-brake]").dispatchEvent("pointerdown");
  await gm.waitForFunction(() => /^0 m\/s/.test(document.querySelector("[data-driving='on']")?.textContent ?? ""), null, { timeout: 30000 });
  await gm.locator("[data-drive-brake]").dispatchEvent("pointerup");
  const [gx, gy] = await walked(gm);
  await pl.waitForFunction(([x, y]) => { const [a, b] = (document.querySelector("[data-surface]")?.getAttribute("data-walk") ?? "").split(",").map(Number); return Math.hypot(a - x, b - y) < 1; }, [gx, gy], { timeout: 30000 }).catch(async () => assert.fail(`the player's screen is at ${await surface(pl, "data-walk")}, the driver at ${gx},${gy}`));
  await shot(pl, "driving-player");
  await gm.locator("[data-drive-out]").click();
  await gm.locator("[data-drive]").waitFor({ timeout: 30000 });
  assert.equal(await gm.locator("[data-driving]").count(), 0, "a drive kept says nothing more");
  assert.equal(await surface(gm, "data-ruts"), null, "under air no track lasts");

  // The GM digs the ground and passes it off as natural (DG1): the players' ground is dug too, and a press on it by a
  // player says a natural feature, by the name the GM gave it, while the GM's own press says it is artificial.
  const pressGround = async (p) => {
    const b = await p.locator("[data-ground]").boundingBox();
    await p.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7);
  };
  const says = (p, want) => p.waitForFunction((w) => new RegExp(w).test(document.querySelector("[data-spot-title]")?.textContent ?? ""), want, { timeout: 30000 });
  await gm.locator("[data-shape-ground]").click();
  await pressGround(gm);
  await gm.locator("[data-ground-keep]").click();
  await gm.waitForFunction(() => /Press the ground/.test(document.querySelector("[data-ground-says]")?.textContent ?? ""), null, { timeout: 30000 });
  await gm.locator("[data-ground-tools-close]").click();
  await pressGround(gm);
  await says(gm, "^Artificial: dug out");
  await pressGround(pl);
  await says(pl, "^Artificial: dug out");
  assert.equal(await pl.locator("[data-ground-spot] input, [data-spot-away], [data-shape-ground]").count(), 0, "the ground is the game master's to shape");
  await gm.locator("[data-spot-natural]").check();
  await gm.locator("[data-spot-natural-name]").fill("Old Hollow");
  await gm.locator("[data-spot-natural-name]").press("Enter");
  await says(pl, "^Old Hollow$");
  assert.doesNotMatch(await pl.locator("[data-ground-spot]").innerText(), /rtificial|dug|filled/);
  await says(gm, "^Artificial: dug out");
  await shot(pl, "landing-player-natural");
  await gm.locator("[data-spot-close]").click();

  // The GM sets the world's plants to a jungle (VG7): the player's own kernel reads the ground as one, and Undo goes too.
  const both = (want) => Promise.all([gm, pl].map((p) => p.waitForFunction((w) => (document.querySelector("[data-surface]")?.getAttribute("data-growth") ?? "") === w, want, { timeout: 60000 })));
  await both("");
  await gm.locator("[data-plant-growth='jungle']").click({ timeout: 60000 });
  await both("jungle");
  assert.equal(await pl.locator("[data-plants]").count(), 0, "plants are the game master's to set");
  await desk(gm, "Edit");
  await gm.getByRole("button", { name: "Undo" }).first().click();
  await both("");

  // Hold all on the Switchboard ends it.
  await gm.locator("[data-on-air]").click();
  await gm.locator("[data-hold-all]").click();
  await pl.locator("[data-screens-off]").waitFor({ timeout: 10000 });
  assert.equal(await pl.locator("[data-surface]").count(), 0);

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("landing table e2e: ok");
} finally {
  server.kill();
}
