// MG1: megastructures put by hand and drawn, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/megastructures.e2e.mjs [--screens <dir>]. On Edit the system a game master builds an elevator at
// the Earth, asks for a warmer Mars and builds the mirror the kernel sizes, and puts a ringworld round the Sun. A ship is
// held at a level of the elevator and let go. Each structure is then in the 3D picture, the elevator's docks marked. A battle
// station at the Earth has its hull rolled again and ports opened, which the kernel then lists as docks; in True, framing it
// goes to its hull.
import "./chart-first.mjs";
import { TRUE } from "./true.mjs";
import assert from "node:assert/strict";
import { desk, go, kernelAsk, view } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, serve, settled, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  globalThis.__page = gm;
  await startAt(gm, server.base, "sol", { timeout: 60000 });
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  // The Solar System itself, not the sample the chart holds while it is being worked out.
  await gm.locator('.area-chart .body[aria-label^="Jupiter,"]').first().waitFor({ timeout: 60000 });
  await settled(gm, "proper");
  await desk(gm, "Edit");
  await go(gm, "system-edit");
  const edit = gm.locator("[data-system-edit]");
  await edit.locator("[data-tick]").first().waitFor({ timeout: 60000 });
  const root = decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0];
  const body = (id) => `${root}/body:${id}`;

  // An elevator at the Earth: its figures are the kernel's, and follow its settings.
  await edit.locator("[data-strip-construct]").click();
  await edit.locator("[data-construct-where]").selectOption({ label: "At Earth" });
  await edit.locator("[data-construct-mega]").click();
  await edit.locator('[data-form-kind="space-elevator"]').click();
  const figures = edit.locator("[data-form-figures]");
  await figures.getByText("Hangs still at").waitFor({ timeout: 30000 });
  assert.match(await figures.innerText(), /35[.,]8|35,7/, await figures.innerText());
  await shot(gm, "1-elevator-maker");
  await edit.locator("[data-form-name]").fill("Quito Line");
  await edit.locator("[data-form-put]").click();
  await edit.locator("[data-edit-note]").getByText("Quito Line").waitFor({ timeout: 30000 });

  // A battle station: a style, another roll, and two of its ports named, each a dock of the kernel's with a door's size.
  await edit.locator("[data-strip-construct]").click();
  await edit.locator("[data-construct-where]").selectOption({ label: "At Earth" });
  await edit.locator("[data-construct-mega]").click();
  await edit.locator('[data-form-kind="battle-station"]').click();
  await edit.locator("[data-form-look] summary").click();
  await edit.locator("[data-form-roll]").click();
  await edit.locator("[data-form-open-port]").click();
  await edit.locator("[data-form-open-port]").click();
  assert.equal(await edit.locator("[data-form-port]").count(), 2);
  await edit.locator('[data-form-dock^="port:"]').nth(1).waitFor({ state: "attached", timeout: 30000 });
  assert.match(await edit.locator("[data-form-docks]").textContent(), /Bay 2.*takes a ship up to \d/);
  await shot(gm, "1b-station-maker");
  await edit.locator("[data-form-name]").fill("Bastion");
  await edit.locator("[data-form-put]").click();
  await edit.locator("[data-edit-note]").getByText("Bastion").waitFor({ timeout: 30000 });

  // A warmer Mars: the kernel sizes the mirror.
  await edit.locator(`[data-strip-body="${body("mars")}"]`).click();
  await edit.locator("[data-warm-text]").fill("0 °C");
  await edit.locator("[data-warm-ask]").click();
  const answer = edit.locator("[data-warm-answer]");
  await answer.waitFor({ timeout: 60000 });
  assert.match(await answer.innerText(), /mirror.* across, makes? it [−-]?0(\.\d+)? °C/);
  await shot(gm, "2-warm-mars");
  await edit.locator("[data-warm-build]").click();
  await edit.locator("[data-edit-note]").getByText("Mars mirror").waitFor({ timeout: 30000 });

  // A ringworld round the Sun.
  await edit.locator("[data-strip-construct]").click();
  await edit.locator("[data-construct-where]").selectOption({ index: 0 });
  await edit.locator("[data-construct-mega]").click();
  await edit.locator('[data-form-kind="ringworld"]').click();
  // Its ground: a map, what is on it and who it feeds; laid out for farms, it feeds more.
  const people = () => edit.locator("[data-form-ground-figures]").innerText();
  await edit.locator("[data-form-ground-map]").waitFor({ timeout: 30000 });
  assert.match(await edit.locator("[data-form-ground-kinds]").innerText(), /Sea 35%.*farmland/);
  const mixed = await people();
  assert.match(mixed, /Feeds\s+[\d.]+ billion billion people/);
  await edit.locator('[data-form-setting="varied"]').fill("0%");
  await edit.locator('[data-form-setting="varied"]').press("Enter");
  await gm.waitForFunction((was) => document.querySelector("[data-form-ground-figures]")?.innerText !== was, mixed, { timeout: 30000 });
  assert.match(await people(), /Feeds\s+[\d.]+ billion billion people/);
  await edit.locator('[data-form-setting="varied"]').fill("50%");
  await edit.locator('[data-form-setting="varied"]').press("Enter");
  await figures.getByText("Turns once in").waitFor({ timeout: 30000 });
  await edit.locator("[data-form-name]").fill("The Long Shore");
  await edit.locator("[data-form-put]").click();
  await edit.locator("[data-edit-note]").getByText("The Long Shore").waitFor({ timeout: 30000 });

  // A ship at the Earth holds to a level of the elevator, and is let go there.
  await go(gm, "system");
  await gm.locator("[data-chart-form]", { hasText: "The Long Shore" }).waitFor({ timeout: 30000 });
  await drive(gm, "select", { address: body("earth") });
  assert.equal((await gm.evaluate((at) => globalThis.sse.drive("add_construct", { at }), body("earth"))).status, "done");
  const add = gm.locator("[data-add-construct]");
  await add.locator("[data-construct-design]").first().click({ timeout: 60000 });
  await add.locator("[data-construct-name]").fill("Day Boat");
  await add.locator("[data-construct-add]").click();
  await add.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await add.innerText()));
  const row = gm.locator("[data-ship-card] [data-craft-held]");
  await row.locator("[data-dock-on]").selectOption({ label: "Quito Line" }, { timeout: 60000 });
  await row.locator("[data-dock-port]").selectOption("still");
  assert.match(await row.locator("[data-dock-then]").innerText(), /goes at .*stays beside it/);
  await shot(gm, "6-choose-a-dock");
  await row.locator("[data-dock-hold]").click();
  await row.locator('[data-held-dock="still"]').waitFor({ timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));
  assert.match(await row.innerText(), /Attached to\s+Quito Line/);
  assert.match(await gm.locator("[data-ship-card] .prose").first().innerText(), /of Quito Line/);
  await shot(gm, "7-held-at-a-dock");
  await row.locator("[data-detach]").click();
  await row.locator("[data-dock-on]").waitFor({ timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));

  // Each in the picture, named, in every look.
  for (const [style, n] of [["wireframe", "Wireframe"], ...(TRUE ? [["true", "True"]] : [])]) {
    await view(gm, "View style", n);
    const seen = async (who, at, file) => {
      if (at) {
        await drive(gm, "select", { address: at });
        await drive(gm, "frame", { address: at });
      } else await gm.locator(".s3d .bar button", { hasText: "Sun" }).click();
      await gm.locator(".s3d [data-form]", { hasText: who }).waitFor({ timeout: 60000 });
      await settled(gm, "proper", { timeout: 90000 }).catch((e) => console.log(e.message));
      await shot(gm, `${file}-${style}`);
    };
    await seen("Quito Line", body("earth"), "3-elevator");
    assert.ok((await gm.locator(".s3d [data-dock-pin]").count()) >= 3, "the elevator's docks are marked");
    await seen("Mars mirror", body("mars"), "4-mirror");
    await seen("The Long Shore", null, "5-ringworld");
    // Chosen, it has its own card: it is no star, though it stands by one.
    await gm.locator(".s3d [data-form]", { hasText: "The Long Shore" }).click();
    await gm.locator("[data-form-card] [data-form-change]").waitFor({ timeout: 30000 });
    if (style !== "true") continue;
    // The mirror itself: gone to by Frame, it is in the middle of the picture. (The camera once went by another star's place.)
    await seen("Mars mirror", body("mars"), "5b-mirror-from-mars");
    const mirror = gm.locator(".s3d [data-form]", { hasText: "Mars mirror" });
    const film = await mirror.getAttribute("data-form");
    for (const what of /** @type {const} */ (["select", "frame"])) await drive(gm, what, { address: film });
    await gm.locator(`[data-visiting="${film}"]`).waitFor({ timeout: 30000 });
    await settled(gm, "proper", { timeout: 90000 }).catch((e) => console.log(e.message));
    await mirror.waitFor({ timeout: 30000 });
    const [pin, scene] = [await mirror.boundingBox(), await gm.locator(".s3d").first().boundingBox()];
    assert.ok(pin && scene && Math.abs(pin.x + pin.width / 2 - (scene.x + scene.width / 2)) < scene.width / 3, JSON.stringify([pin, scene]));
    await shot(gm, "5c-mirror");
    // Its hull: gone to by Frame, and nearer by the wheel.
    await seen("Bastion", body("earth"), "6-station");
    const station = await gm.locator(".s3d [data-form]", { hasText: "Bastion" }).getAttribute("data-form");
    await drive(gm, "select", { address: station });
    await drive(gm, "frame", { address: station });
    await gm.locator(`[data-visiting="${station}"]`).waitFor({ timeout: 30000 });
    await settled(gm, "proper", { timeout: 90000 }).catch((e) => console.log(e.message));
    await shot(gm, "7-hull");
    await gm.locator(".s3d canvas").first().hover();
    for (let i = 0; i < 14; i++) await gm.mouse.wheel(0, -240);
    await settled(gm, "proper", { timeout: 90000 }).catch((e) => console.log(e.message));
    await shot(gm, "8-hull-near");
  }

  // A closed shell round the Sun: how the star looks from other systems, and another look the table is told.
  await go(gm, "system-edit");
  await edit.locator("[data-strip-construct]").click();
  await edit.locator("[data-construct-where]").selectOption({ index: 0 });
  await edit.locator("[data-construct-mega]").click();
  await edit.locator('[data-form-kind="dyson-sphere"]').click();
  await figures.getByText("Runs at").waitFor({ timeout: 30000 });
  await edit.locator("[data-form-name]").fill("Night Shell");
  await edit.locator("[data-form-put]").click();
  await edit.locator("[data-edit-note]").getByText("Night Shell").waitFor({ timeout: 30000 });
  await go(gm, "system");
  await view(gm, "View style", "Chart");
  const shell = gm.locator("[data-chart-form]", { hasText: "Night Shell" });
  await shell.waitFor({ timeout: 30000 });
  await drive(gm, "select", { address: await shell.getAttribute("data-chart-form") });
  const afar = gm.locator("[data-from-afar]");
  await afar.waitFor({ timeout: 30000 });
  assert.match(await afar.locator("[data-afar-true]").innerText(), /heat the eye can't see/);
  assert.match(await afar.locator("[data-afar-told]").innerText(), /an ordinary star, until they know of Night Shell/);
  // A player at the table, whose own machine works from the copy it was sent (their sky: afar_tests.rs).
  await desk(gm, "Play");
  await go(gm, "switchboard");
  await gm.locator("[data-go-on-air]").click();
  const link = await gm.locator("[data-switchboard] [data-players-link]").getAttribute("data-players-link");
  const player = await gm.context().newPage();
  /** @type {import("playwright").Worker[]} */
  const theirs = [];
  const LATER = 4.4e17; // past the date in play, on the one time axis from the Big Bang
  player.on("worker", (w) => theirs.push(w));
  await player.goto(link + "&name=Mira");
  await player.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  /** What the player's own copy says the Sun looks like from afar, once `is` holds of it: nothing, unless they are told a look. */
  const theirSun = async (/** @type {string} */ what, /** @type {(look: any) => boolean} */ is) => {
    let r;
    for (let i = 0; i < 40; i++) {
      r = await kernelAsk(theirs, { op: "scene", audience: "everyone", scope: root, at_s: LATER });
      const star = r.scene?.subjects.find((/** @type {any} */ x) => x.facts.some((/** @type {any} */ f) => f.field === "star.luminosity"));
      const look = star?.facts.find((/** @type {any} */ f) => f.field === "star.seen_from_afar")?.value;
      if (star && is(look)) return;
      await player.waitForTimeout(1000);
    }
    assert.fail(`${what}: ${JSON.stringify(r).slice(0, 1500)}`);
  };
  await theirSun("nothing said of a star that only the game master sees dimmed", (l) => !l);
  await desk(gm, "Edit");
  await go(gm, "system");
  await drive(gm, "select", { address: await shell.getAttribute("data-chart-form") });
  await afar.waitFor({ timeout: 30000 });
  await afar.locator("[data-afar-begin]").click();
  await afar.locator("[data-afar-light]").fill("0.02");
  await afar.locator("[data-afar-heat]").fill("3000 K");
  assert.match(await afar.locator("[data-afar-note]").innerText(), /could tell its look was changed/);
  await shot(gm, "9-appear-as");
  await afar.locator("[data-afar-tell]").click();
  await afar.locator("[data-afar-stop]").waitFor({ timeout: 30000 }).catch(async () => assert.fail(await afar.innerText()));
  assert.match(await afar.locator("[data-afar-told]").innerText(), /0\.02 times the Sun's light, glowing at .*until they know of Night Shell/);
  await shot(gm, "10-appears-as");
  await theirSun("they are told the cover", (l) => l?.temperature_k === 3000 && Math.abs(l.luminosity_w / 3.828e26 - 0.02) < 1e-4);
  assert.ok(!(await player.content()).includes("Night Shell"), "nothing on their page says why");
  await afar.locator("[data-afar-stop]").click();
  await afar.locator("[data-afar-stop]").waitFor({ state: "hidden", timeout: 30000 });
  assert.match(await afar.locator("[data-afar-told]").innerText(), /an ordinary star/);
  await theirSun("the cover taken off", (l) => !l);
  // Placed, only the game master knows of it; one press on its eye and the table sees the star as it is.
  await gm.locator('[data-form-card] [data-known="gm_only"] [data-known-eye]').click();
  await afar.locator("[data-afar-told]", { hasText: "as it really looks" }).waitFor({ timeout: 30000 }).catch(async () => assert.fail(await afar.innerText()));
  // The table is on this system: the shell is drawn on a player's own screen, and the ringworld nobody has told them of is not.
  await player.locator("[data-chart-form]", { hasText: "Night Shell" }).waitFor({ timeout: 60000 }).catch(async () => {
    await shot(player, "11-player-failed");
    assert.fail(`nothing built on the player's chart: ${(await player.locator("body").innerText()).slice(0, 1500)}`);
  });
  assert.equal(await player.locator("[data-chart-form]").count(), 1, "only what they were shown");
  assert.ok(!(await player.content()).includes("The Long Shore"), "nor a word of the other");
  await shot(player, "11-player");
  // And in the 3D picture, sent to them.
  await view(gm, "View style", "3D");
  await gm.locator("[data-send-view]").click();
  await player.locator(".s3d [data-form]", { hasText: "Night Shell" }).waitFor({ timeout: 60000 }).catch(async () => {
    await shot(player, "12-player-failed");
    assert.fail("nothing built in the player's 3D picture");
  });
  assert.equal(await player.locator(".s3d [data-form]").count(), 1, "only what they were shown, in 3D too");
  await shot(player, "12-player-3d");
  assert.deepEqual(errors, []);
  console.log("megastructures: put, worked out, held to and drawn");

} catch (e) {
  if (screens) await globalThis.__page?.screenshot({ path: `${screens}/failed.png` });
  throw e;
} finally {
  await globalThis.__page?.context().browser()?.close();
  server.kill();
}
