// What the table is shown (the landing run-through, 23 Nov), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/table.e2e.mjs [--screens <dir>]
// The GM shares from Kestrel: the players' screen shows Kestrel. The GM opens the Solar System privately: the players
// still see Kestrel, and the GM's bar says so and offers "Send this view". Sent, the players' screen follows to the
// Solar System, as far as the table knows it. Hold all on the Switchboard puts a holding card up until a view is sent again.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens, { settle: 600 });

try {
  const browser = pinClock(await chromium.launch());
  const context = await browser.newContext();
  const errors = [];
  const gm = await context.newPage();
  await gm.setViewportSize({ width: 1440, height: 900 });
  collectErrors(gm, errors, "gm");
  await startAt(gm, base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])");
  await desk(gm, "Play");

  // Share from Kestrel: the table is shown the place in view.
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const link = await gm.getAttribute("[data-players-link]", "data-players-link");
  const sees = gm.locator("[data-table-sees]");
  assert.match(await sees.innerText(), /Kestrel/);
  assert.equal(await gm.locator("[data-send-view]").count(), 0, "nothing to send: the table already sees this");
  const pl = await context.newPage();
  await pl.setViewportSize({ width: 1280, height: 860 });
  collectErrors(pl, errors, "player");
  await pl.goto(link);
  await pl.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  const title = () => pl.locator("header h1, header .title").first().innerText();
  await pl.waitForFunction(() => /Kestrel/.test(document.querySelector("header.bar")?.textContent ?? ""), null, { timeout: 20000 });

  // The GM opens the Solar System: private until sent.
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.waitForFunction(() => [...document.querySelectorAll(".area-chart .body")].some((b) => /^Earth\b/.test(b.getAttribute("aria-label") ?? "")), null, { timeout: 30000 });
  await gm.locator("[data-send-view]").waitFor();
  assert.match(await sees.innerText(), /Kestrel/);
  await pl.waitForTimeout(1500);
  assert.match(await pl.locator("header.bar").innerText(), /Kestrel/, "the players still see Kestrel");
  await shot(gm, "table-gm-private");

  // Sent: the players follow.
  await gm.locator("[data-send-view]").click();
  assert.match(await sees.innerText(), /The Solar System/);
  assert.equal(await gm.locator("[data-send-view]").count(), 0);
  await pl.waitForFunction(() => !/Kestrel/.test(document.querySelector("header.bar")?.textContent ?? "") && /Sun/.test(document.body.textContent ?? ""), null, { timeout: 20000 });
  await shot(pl, "table-player-sol");

  // Hold all on the Switchboard (the on-air chip opens it): the table gets a holding card, then a view sent again.
  await gm.locator("[data-on-air]").click();
  await gm.locator("[data-switchboard]").waitFor();
  await gm.locator("[data-hold-all]").click();
  await pl.locator("[data-screens-off][data-held]").waitFor({ timeout: 10000 });
  assert.match(await sees.innerText(), /held/);
  await shot(pl, "table-player-off");
  await gm.locator("[data-send-view]").click();
  await pl.locator("[data-screens-off]").waitFor({ state: "detached", timeout: 10000 });
  await pl.waitForFunction(() => /Sun/.test(document.body.textContent ?? ""), null, { timeout: 20000 });
  void title;

  // A role of its own (PB7: the role card on the Switchboard replaced the Seats dialog): it can be held, or sent its
  // own view, while the table carries on.
  await gm.locator("[data-add-role]").click();
  const card = gm.locator("[data-role-card='new']");
  await card.locator("[data-role-name]").fill("Sensors");
  await card.locator("[data-role-knows]").selectOption("own");
  await card.locator("[data-role-add]").click();
  await card.waitFor({ state: "detached" });
  const head = gm.locator("[data-role-id^='sensors-'] .rhead");
  await head.waitFor();
  assert.match(await head.locator("[data-dest-shows]").innerText(), /with Everyone/);
  await gm.locator("[data-role-open^='sensors-']").click();
  const sc = gm.locator("[data-role-card^='sensors-']");
  assert.match(await sc.locator("[data-role-knows]").innerText(), /its own knowledge/);
  const sp = await context.newPage();
  collectErrors(sp, errors, "sensors");
  await sp.goto(await sc.locator("[data-seat-link]").first().getAttribute("href"));
  await sp.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await sp.waitForFunction(() => /Sun/.test(document.body.textContent ?? ""), null, { timeout: 20000 });
  // The interface it wears (AT14): a kit, then one of the kit's palettes; the kit's first is its default, or the campaign's
  // old screens (TB1) where that first is one.
  await sc.locator("[data-role-kit]").selectOption("sse.kit.hauler");
  await sc.locator("[data-role-palettes] [data-role-palette]").first().waitFor();
  assert.equal(await sc.locator('[data-role-palette][aria-checked="true"]').getAttribute("data-role-palette"), "old-screens");
  await sc.locator('[data-role-palette="phosphor-amber"]').click();
  await sc.locator('[data-role-palette="phosphor-amber"][aria-checked="true"]').waitFor();
  await sc.locator("[data-role-kit]").selectOption("sse.kit.corporate");
  assert.equal(await sc.locator('[data-role-palette][aria-checked="true"]').getAttribute("data-role-palette"), "glass-blue", "another kit starts at its own default");
  await shot(gm, "table-role-card");
  await gm.locator("[data-role-card-close]").click();
  await gm.locator("[data-hold^='role:sensors-']").click();
  await sp.locator("[data-screens-off]").waitFor({ timeout: 10000 });
  await pl.waitForTimeout(1000);
  assert.equal(await pl.locator("main[data-screens-off]").count(), 0, "the table carries on");
  await gm.locator("[data-hold^='role:sensors-']").click();
  await sp.locator("[data-screens-off]").waitFor({ state: "detached", timeout: 10000 });
  // A send for everyone puts every role back with the table.
  await gm.locator("[data-hold^='role:sensors-']").click();
  await sp.locator("[data-screens-off]").waitFor({ timeout: 10000 });
  await gm.locator("[data-hold-all]").click();
  await gm.locator("[data-send-view]").click();
  await sp.locator("[data-screens-off]").waitFor({ state: "detached", timeout: 10000 });

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("table e2e: ok");
} finally {
  server.kill();
}
