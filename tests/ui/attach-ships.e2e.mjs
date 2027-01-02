// Ships attached to one another and let go (AT1), against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/attach-ships.e2e.mjs [--screens <dir>]
// A drop ship and its carrier are put in orbit of Jupiter. From its card the drop ship is attached at the carrier's
// airlock by its back, reads as held, is let out on a line and turned with it (AT2), and is let go; Explore offers no press; a heading is told and kept. In True (a real
// GPU) the two are seen joined, then parting.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk as chooseDesk, go, kernelAsk, more } from "./nav.mjs";
import { TRUE } from "./true.mjs";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });
const step = (s) => console.log(`attach ships e2e: ${s}`);

try {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(page);
  const workers = [];
  page.on("worker", (w) => workers.push(w));
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(page, "system");
  await more(page, "Start sheet");
  await page.locator('[data-door="sol"]').click();
  const jupiter = page.locator('.area-chart .body[aria-label^="Jupiter"]').first();
  await jupiter.waitFor({ timeout: 30000 });
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  for (const pack of ["starship-parts", "mothership-ships"]) {
    await od.getByLabel("File", { exact: true }).setInputFiles(`store-packs/${pack}/pack.json`);
    await od.locator("[data-pack-check]").waitFor({ timeout: 60000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 60000 });
  }
  await od.getByRole("button", { name: "Close", exact: true }).click();
  await jupiter.locator(".hit").click({ timeout: 30000 });
  const address = `${decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0]}/body:jupiter`;
  const drive = (c, a) => page.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  await chooseDesk(page, "Edit");
  for (const [design, name] of [["fan.mothership-ships.metamorphosis", "Long Haul"], ["sse.starship-parts.dunlin", "Drop One"]]) {
    assert.equal((await drive("add_construct", { at: address })).status, "done");
    const form = page.locator("[data-add-construct]");
    await form.locator(`[data-construct-design$="${design}"]`).click({ timeout: 60000 });
    await form.locator("[data-construct-name]").fill(name);
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
  }
  step("a carrier and a drop ship are in orbit");

  // The one just added is chosen: its card.
  const row = page.locator("[data-ship-card] [data-craft-held]");
  await row.locator("[data-attach-to]").waitFor({ timeout: 60000 });
  await row.locator("[data-attach-to]").selectOption({ label: "Long Haul" });
  await row.locator("[data-attach]").waitFor({ timeout: 60000 });
  assert.match(await row.locator("[data-attach-at] option:checked").innerText(), /Airlock, on top/);
  assert.equal(await row.locator("[data-attach-by]").inputValue(), "dock-top-front");
  await shot(page, "1-attach");
  await row.locator("[data-attach]").click();
  await row.locator("[data-detach]").waitFor({ timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));
  assert.match(await row.innerText(), /Attached to\s+Long Haul/);
  assert.match(await page.locator("[data-ship-card] .prose").first().innerText(), /Held clear outside Long Haul\./);
  await shot(page, "2-attached");
  step("attached at the airlock");

  // AT3: propellant across, the two tanks before and after adding up to the same.
  const pump = row.locator("[data-pump]");
  await pump.locator("summary").click();
  await pump.locator("[data-pump-go]").waitFor({ timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));
  const holds = () => pump.locator("[data-pump-holds]").evaluateAll((all) => all.map((d) => [d.dataset.pumpHolds, Number(d.dataset.now)]).sort((x, y) => (x[0] < y[0] ? -1 : 1)));
  // The carrier's tanks are full, so nothing can go to it; its own to the small one's neither, until some is moved off by hand.
  const before = await holds();
  assert.ok(before.every(([, t]) => t > 0), JSON.stringify(before));
  assert.ok(await pump.locator("[data-pump-go]").isDisabled(), "two full tanks: nothing can cross");
  // Some of the small one's burnt, on the record: the rest of what it has room for can come from the carrier.
  const small = await page.locator("[data-ship-card]").getAttribute("data-ship-card");
  // A date read as a number is good to a minute at this age, so it is dated two minutes back.
  let [main, clock] = [null, null];
  for (const w of workers.filter((x) => /kernel/.test(x.url()))) {
    clock = await kernelAsk([w], { op: "campaign_now" });
    if (clock.type === "campaign_now_is") { main = [w]; break; }
  }
  assert.ok(main, JSON.stringify(clock));
  const dated = Number(clock.at_s) - 128;
  const burnt = await kernelAsk(main, { op: "set_kept", address: small, kind: "fuel.propellant", value: 5000, at_s: dated });
  assert.equal(burnt.type, "kept_set", JSON.stringify(burnt));
  await pump.locator("summary").click();
  await pump.locator("summary").click();
  await pump.locator("[data-pump-from]").selectOption("on");
  await page.waitForFunction((id) => document.querySelector(`[data-pump-holds="${id}"]`)?.dataset.now === "5", small, { timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));
  const low = await holds();
  await pump.locator("[data-pump-t]").fill("3");
  await shot(page, "2b-move-propellant");
  await pump.locator("[data-pump-go]").click();
  await pump.locator("[data-pump-note]").waitFor({ timeout: 30000 });
  assert.match(await pump.locator("[data-pump-note]").innerText(), /^3\.00 t moved to Drop One\./);
  const after = await holds();
  const of = (all, mine) => all.find(([id]) => (id === small) === mine)[1];
  assert.ok(Math.abs(of(after, true) - 8) < 1e-6 && Math.abs(of(low, false) - 3 - of(after, false)) < 1e-6, JSON.stringify([low, after]));
  await pump.locator("summary").click();
  step("three tonnes moved from the carrier's tanks to the drop ship's");

  const parts = async () => {
    const id = (await page.locator("[data-ship-card]").getAttribute("data-ship-card"));
    return { id, held: await row.getAttribute("data-craft-held") };
  };
  assert.match((await parts()).held, /ship:/);
  await chooseDesk(page, "Explore");
  await page.waitForFunction(() => !document.querySelector("[data-ship-card] [data-detach]"));
  assert.match(await row.innerText(), /Attached to\s+Long Haul/, "Explore still says so");
  await chooseDesk(page, "Edit");

  // The world below is read while the ship's card is open, before anyone goes beside it (it used to be a plain ball on arrival).
  await page.locator("[data-go-beside][data-world-read]").waitFor({ timeout: 60000 });
  if (TRUE) {
    await page.locator("[data-go-beside]").click({ timeout: 60000 });
    await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    await page.waitForTimeout(6000);
    await shot(page, "3-joined-true");
  }

  await row.locator("summary").filter({ hasText: "Push on letting go" }).click();
  assert.equal(await row.locator("[data-detach-push]").getAttribute("placeholder"), "0.5", "what the settings push at is said");
  await row.locator("[data-detach-push]").fill("0.2");

  // AT2: the line let out and the two turning on it, told as already done so the figures can be read at once.
  const line = row.locator("[data-line-now]");
  await row.locator("[data-line-out]").fill("100");
  await row.locator("[data-line-out-min]").fill("0");
  await row.locator("[data-line-go]").click();
  await line.waitFor({ timeout: 60000 }).catch(async () => assert.fail(await row.innerText()));
  assert.equal(Number(await line.getAttribute("data-line-now")), 100);
  await row.locator("[data-line-turns]").fill("1.5");
  await row.locator("[data-line-turns-min]").fill("0");
  await row.locator("[data-line-turn]").click();
  await page.waitForFunction(() => Math.abs(Number(document.querySelector("[data-ship-card] [data-line-now]")?.dataset.lineRpm) - 1.5) < 1e-6, null, { timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));
  assert.match(await line.innerText(), /100 m of line out, turning 1\.5 times a minute\. .+ is felt aboard Drop One and .+ aboard Long Haul\. The line carries .+ of what it can hold/);
  await shot(page, "5-turning");
  step("a hundred metres of line out, turning together");
  if (TRUE) {
    await page.waitForTimeout(6000);
    await shot(page, "6-turning-true");
  }
  // Letting out more slows them: nothing pushes them round but what they have.
  await row.locator("[data-line-out]").fill("200");
  await row.locator("[data-line-go]").click();
  await page.waitForFunction(() => Number(document.querySelector("[data-ship-card] [data-line-now]")?.dataset.lineNow) === 200, null, { timeout: 30000 });
  assert.ok(Number(await line.getAttribute("data-line-rpm")) < 0.75, `slower on a longer line: ${await line.innerText()}`);
  step("more line, a slower turn");

  assert.equal(await row.locator("[data-detach-push]").count(), 0, "nothing to push on with line out");
  await row.locator("[data-detach]").click();
  await row.locator("[data-attach-to]").waitFor({ timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));
  assert.equal(await row.locator("[data-heading]").inputValue(), "own", "it keeps the way it was turned");
  assert.match(await row.locator("[data-heading] option:checked").innerText(), /^Turning/, "and turning");
  await shot(page, "4-let-go");
  step("let go, still turned as it was");

  await row.locator("[data-heading]").selectOption("flight");
  await page.waitForFunction(() => document.querySelector("[data-ship-card] [data-heading]")?.value === "flight" && !document.querySelector("[data-ship-card] [data-heading]").disabled);
  await page.waitForTimeout(1500);
  assert.equal(await row.locator("[data-heading]").inputValue(), "flight", "the kernel says so too");
  step("told to point along its flight");

  // AT3: a craft set turning and stopped, then told to come in over a time instead of being there.
  await row.locator("[data-spin]").fill("2");
  await row.locator("[data-spin-min]").fill("0");
  await row.locator("[data-spin-go]").click();
  await page.waitForFunction(() => Math.abs(Number(document.querySelector("[data-ship-card] [data-spinning]")?.dataset.spinning) - 2) < 1e-6, null, { timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));
  step("set turning by itself");
  await row.locator("[data-spin]").fill("0");
  await row.locator("[data-spin-go]").click();
  await page.waitForFunction(() => !document.querySelector("[data-ship-card] [data-spinning]"), null, { timeout: 30000 });
  await row.locator("[data-attach-to]").selectOption({ label: "Long Haul" });
  await row.locator("[data-attach]").waitFor({ timeout: 60000 });
  await row.locator("[data-attach-min]").fill("10");
  assert.match(await row.locator("[data-attach-way]").innerText(), /to come, at .+ on the whole\./);
  await row.locator("[data-attach]").click();
  await row.locator("[data-coming]").waitFor({ timeout: 30000 }).catch(async () => assert.fail(await row.innerText()));
  // The date on screen is a year count, good to about a minute at this age.
  assert.ok(Math.abs(Number(await row.locator("[data-coming]").getAttribute("data-coming")) - 600) <= 64);
  assert.match(await row.innerText(), /Coming in to\s+Long Haul/);
  await shot(page, "7-coming-in");
  await row.locator("[data-detach]").click();
  await row.locator("[data-attach-to]").waitFor({ timeout: 30000 });
  step("told to come in over ten minutes, and called off");

  // AT5: a craft round a moon is at that moon, is said to be, and can be gone to like any other.
  assert.equal((await drive("add_construct", { at: address.replace(/jupiter$/, "earth/body:moon") })).status, "done");
  const form = page.locator("[data-add-construct]");
  await form.locator('[data-construct-design$="sse.starship-parts.dunlin"]').click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill("Moon Watch");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 30000 }).catch(async () => assert.fail(await form.innerText()));
  const card = page.locator("[data-ship-card]");
  await card.getByText("in orbit around the Moon").first().waitFor({ timeout: 30000 }).catch(async () => assert.fail(await card.innerText()));
  await card.locator("[data-go-beside]").waitFor({ timeout: 30000 });
  await shot(page, "8-round-the-moon");
  if (TRUE) {
    await card.locator("[data-go-beside]").click();
    await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    assert.match(await page.locator(".s3d .bar").innerText(), /Moon[\s\S]*Beside Moon Watch/);
    await page.waitForTimeout(6000);
    await shot(page, "9-beside-the-moon-true");
  }
  step("a ship round the Moon is there, and can be gone to");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "phone width fits");
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("attach ships e2e: ok");
} finally {
  server.kill();
}
