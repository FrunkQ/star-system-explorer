// A start for the dive tests (DV1): the Sol campaign with a station afloat in the clouds of a world, and a ship put in orbit of it.
import assert from "node:assert/strict";
import { collectErrors, startAt } from "./harness.mjs";

/** A page with the world chosen; `drive` runs a command, `put` opens the form to put something there. */
export async function diveStart(browser, base, world, { scale = 1 } = {}) {
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale })).newPage();
  const errors = collectErrors(gm);
  await startAt(gm, base, "sol");
  const body = gm.locator(`.area-chart .body[aria-label^="${world}"]`).first();
  await body.waitFor({ timeout: 60000 });
  await body.locator(".hit").click({ timeout: 30000 });
  const address = `${decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:${world.toLowerCase()}`;
  const drive = (c, a) => gm.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  const put = async () => {
    await drive("select", { address });
    assert.equal((await drive("add_construct", { at: address })).status, "done");
    return gm.locator("[data-add-construct]");
  };
  return { gm, errors, address, drive, put };
}

/** A station laid out and put afloat where it suits, or at the level asked for. */
export async function floatStation({ gm, put }, name, { bar, docks_t, purpose } = {}) {
  await put();
  await gm.locator("[data-construct-make]").click();
  const maker = gm.locator("[data-base-maker]");
  await maker.locator("[data-base-afloat]").click({ timeout: 60000 });
  if (purpose) await maker.locator("[data-base-purpose]").selectOption(purpose);
  await maker.locator("[data-afloat-level]").waitFor({ timeout: 60000 });
  if (docks_t) await maker.locator("[data-afloat-docks]").fill(String(docks_t));
  if (bar) {
    const level = async () => Number(await maker.locator("[data-afloat-level]").getAttribute("data-afloat-level"));
    // The slider runs in even steps of pressure's logarithm: halve to it.
    let [lo, hi] = await maker.locator("[data-afloat-depth]").evaluate((e) => [Number(e.min), Number(e.max)]);
    for (let i = 0; i < 12 && Math.abs(Math.log((await level()) / bar)) > 0.02; i++) {
      const mid = Math.round((lo + hi) / 2);
      await maker.locator("[data-afloat-depth]").evaluate((e, v) => ((e.value = String(v)), e.dispatchEvent(new Event("input", { bubbles: true }))), mid);
      await gm.waitForTimeout(600);
      if ((await level()) < bar) lo = mid;
      else hi = mid;
    }
  }
  await maker.locator("[data-base-name]").fill(name);
  await maker.locator("[data-base-put]").click();
  await maker.waitFor({ state: "hidden", timeout: 60000 });
}

/** A design from the list, put in orbit. */
export async function putShip({ put }, design, name) {
  const form = await put();
  await form.locator(`[data-construct-design="${design}"]`).click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill(name);
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
}
