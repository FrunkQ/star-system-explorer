// A dive is seen (DV1), in a real browser against the built shell (scripts/build-shell.sh first). Usage:
// node tests/ui/dive-seen.e2e.mjs [--screens <dir>]. At Venus the game master watches a Kittiwake go down through the
// cloud to a station afloat before it is flown, sped up and saying by how much; flown, it is seen docked there.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { diveStart, floatStation, putShip } from "./dive-start.mjs";
import { desk } from "./nav.mjs";
import { chromium, cli, serve, shooter } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 0 });
const step = (s) => console.log(`dive seen e2e: ${s}`);

try {
  const browser = await chromium.launch();
  const at = await diveStart(browser, server.base, "Venus");
  const { gm, errors } = at;
  await floatStation(at, "High Garden");
  await putShip(at, "kittiwake", "Kittiwake");
  await desk(gm, "Edit");
  const row = gm.locator("[data-ship-card] [data-dive]");
  await row.locator("[data-dive-open]").click({ timeout: 60000 });
  await row.locator("[data-dive-to]").selectOption({ label: "High Garden" });
  await row.locator("[data-dive-watch]").click({ timeout: 60000 });
  const canvas = gm.locator("[data-godown-canvas]");
  const goes = gm.locator("[data-godown-goes]");
  const why = async () => assert.fail(`${await gm.locator("[data-godown]").innerText().catch(() => "no way down")}\n${errors.join("\n")}`);
  await goes.waitFor({ timeout: 60000 }).catch(why);
  assert.match(await goes.innerText(), /Kittiwake going down · ×/);
  const bars = [];
  for (let i = 0; i < 40; i++) {
    const [bar, words, pixels] = [Number(await gm.locator("[data-godown]").getAttribute("data-station")), await goes.innerText(), Number(await canvas.getAttribute("data-afloat-pixels"))];
    bars.push(bar);
    if (i % 6 === 0) (step(`${bar.toPrecision(3)} bar, ${words}, ${pixels} pixels of it`), await shot(gm, `going-${String(i).padStart(2, "0")}`));
    if (/is there/.test(words)) break;
    await gm.waitForTimeout(1000);
  }
  await gm.getByText("Kittiwake is there").waitFor({ timeout: 30000 }).catch(why);
  assert.ok(bars.every((b, i) => !i || b >= bars[i - 1] * 0.999), `it only ever goes deeper: ${bars}`);
  assert.ok(Number(await canvas.getAttribute("data-afloat-pixels")) > 500, "the ship and the station are in the picture");
  await gm.waitForTimeout(1500);
  await shot(gm, "there");
  step("down, and alongside");
  assert.deepEqual(errors, []);
  await browser.close();
} finally {
  server.kill();
}
