// A ship dives into a world's air and climbs back (DV1), in a real browser against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/dive.e2e.mjs [--screens <dir>]. At Venus the game master puts a
// Kittiwake in orbit and a station afloat; the dive control on the ship's card says how deep it can go and what the air
// does to its hull, sends it to the station, and brings it back to orbit.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { diveStart, floatStation, putShip } from "./dive-start.mjs";
import { desk } from "./nav.mjs";
import { chromium, cli, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 600 });
const step = (s) => console.log(`dive e2e: ${s}`);

try {
  const browser = await chromium.launch();
  const at = await diveStart(browser, server.base, "Venus", { scale: screens ? 2 : 1 });
  const { gm, errors } = at;
  await floatStation(at, "High Garden");
  step("a station floats at Venus");

  // A design already made floats too, once it is given an envelope: this one is weighed and hung under it.
  const form = await at.put();
  const pick = form.locator("[data-construct-design]");
  await pick.first().waitFor({ timeout: 60000 });
  step((await pick.evaluateAll((all) => all.map((e) => e.getAttribute("data-construct-design")))).join(" "));
  await form.locator('[data-construct-design="kittiwake"]').click({ timeout: 60000 });
  await form.locator("[data-construct-afloat]").check();
  await form.locator("[data-construct-hangs]").waitFor({ timeout: 60000 }).catch(async () => assert.fail(await form.innerText()));
  step(await form.locator("[data-construct-hangs]").innerText());
  await shot(gm, "0-a-design-afloat");
  await form.locator("[data-construct-name]").fill("Hung Kittiwake");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
  step("a design from the list floats at Venus");

  await putShip(at, "kittiwake", "Kittiwake");

  await desk(gm, "Edit");
  const row = gm.locator("[data-ship-card] [data-dive]");
  const said = async () => assert.fail(`${(await row.count()) ? await row.innerText() : await gm.locator("[data-ship-card]").innerText().catch(() => "no card")}\n${errors.join("\n")}`);
  await row.locator("[data-dive-open]").click({ timeout: 60000 }).catch(said);
  const words = row.locator("[data-dive-words]");
  const depth = row.locator("[data-afloat-depth]");
  await words.waitFor({ timeout: 60000 }).catch(said);
  step(await row.innerText());
  await shot(gm, "1-where-it-suits");

  // Deep on Venus the hull is far past what it is made for: it creaks, and nothing is refused for that.
  await depth.evaluate((e) => ((e.value = "930"), e.dispatchEvent(new Event("input", { bubbles: true }))));
  await row.getByText(/The hull creaks/).waitFor({ timeout: 60000 }).catch(said);
  step(await row.innerText());
  await shot(gm, "2-the-hull-creaks");

  await row.locator("[data-dive-to]").selectOption({ label: "High Garden" });
  await row.getByText("Dive to it now").waitFor({ timeout: 60000 }).catch(said);
  step(await row.innerText());
  await shot(gm, "3-to-the-station");
  await row.locator("[data-dive-go]").click();
  await row.locator("[data-dive-why]").waitFor({ timeout: 4000 }).then(said, () => {});
  await shot(gm, "4-set-out");
  // The kernel answers one thing at a time: the way down is worked out before its orders are read.
  await row.getByText("Setting out").waitFor({ state: "hidden", timeout: 60000 });

  // Its standing orders can name the station too.
  await gm.locator("[data-orders-open]").click({ timeout: 30000 });
  await gm.locator("[data-stop-add]").selectOption({ label: "High Garden, afloat in its air" });
  assert.match(await gm.locator("[data-stop]").innerText(), /High Garden/);
  step(await gm.locator("[data-ship-card]").innerText());
  assert.deepEqual(errors, []);
  await browser.close();
} finally {
  server.kill();
}
