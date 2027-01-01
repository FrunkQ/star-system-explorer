// U0 and U1 acceptance in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage:
//   node tests/ui/shell.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Checks: keyboard-only selection and editing; U3: open a flow from a why,
// change a parameter, an invalid value never reaches Adopt, diff and effect,
// adopt, badge on the card; the edit inked through the GM
// seat equals the same intent from an auto-approved player seat (event id and
// state hash); ruler keyboard steps; mode and theme keys; phone layout has no
// sideways scroll; screenshots at desktop and phone widths in both modes.
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { desk, go, more } from "./nav.mjs";
import { Session } from "../../packages/ui-contract/src/session.ts";
import { gmSeat, tableSeat } from "../../packages/ui-contract/src/seat.ts";
import { nodeKernel } from "../../packages/ui-contract/test/node-kernel.ts";
import { enterFacts } from "../../packages/ui-contract/src/data-views.ts";
import { readFileSync } from "node:fs";
import { chromium, firefox, webkit, cli, collectErrors, serve } from "./harness.mjs";
import { everyWorkerAnswers } from "./workers.mjs";
/** Wait until the Draft card's Adopt can be pressed; if it never can, fail with what the card says. */
const adoptable = (page) =>
  page.waitForFunction(() => { const b = [...document.querySelectorAll(".area-card button")].find((x) => x.textContent.trim() === "Adopt"); return b && !b.disabled; }, null, { timeout: 15000 }).catch(async (e) => {
    throw new Error(`Adopt never opened: ${(await page.locator(".area-card").innerText()).replace(/\s+/g, " ").slice(0, 1500)}`, { cause: e });
  });
/**
 * Tick "That is what I mean" on every check the draft moves. No box may move while the kernel answers a tick: a row that
 * left the list used to pull the next box out from under a press (27 Dec 2026).
 */
async function confirmMoved(page) {
  const boxes = ".area-card section[aria-label='Checks it moves'] input[type=checkbox]";
  const places = () => page.evaluate((q) => [...document.querySelectorAll(q)].map((x) => Math.round(x.getBoundingClientRect().top)), boxes);
  const answered = () => page.locator(".area-card section[aria-label='Checks it moves'][aria-busy=false]").waitFor();
  await answered();
  const next = page.locator(`${boxes}:not(:checked)`).first();
  for (let left = await page.locator(`${boxes}:not(:checked)`).count(); left > 0; left--) {
    await next.scrollIntoViewIfNeeded();
    const before = await places();
    await next.click();
    await page.waitForFunction(([q, k]) => document.querySelectorAll(`${q}:not(:checked)`).length === k, [boxes, left - 1]);
    await answered();
    assert.deepEqual(await places(), before, "ticking a check leaves every box where it was");
  }
}
const doc = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));

// Playwright is installed outside the lockfile (CI: npm install --no-save), as for the harness.
const { screens, engines } = cli();
const server = await serve();
const port = server.port;
const url = `http://localhost:${port}/`;
const TARN = "u:kestrel/sys:1/body:3";
const NOW = 4_610_000_000;


async function playerEvent() {
  const k = nodeKernel();
  const seat = { ...tableSeat(), id: "helm", label: "Helm", may_send: ["set_value"], auto_approve: [{ intent: "set_value", scope: ["u:kestrel/sys:1"] }] };
  const packs = [doc("packs/base-physics/pack.json"), doc("packages/shell/src/documents/kestrel.player-data.pack.json")];
  // The campaign opens with the GM's recorded player-facing facts, as the shell does (GM work: they include disclosure grants).
  const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "kestrel reach campaign" }, packs);
  assert.equal(await enterFacts(s, doc("packages/shell/src/documents/kestrel.player-facts.json")), null);
  // The helm's intent is inside its auto-approve scope, so the GM's session applies it without asking (V10: the GM is the single writer).
  const intent = { kind: "set_value", address: TARN, field: "mass_earth", value: 0.9, at_yr: NOW };
  assert.deepEqual(await s.judge(intent, seat), { action: "apply" });
  const r = await s.send(intent);
  await k.close();
  assert.equal(r.status, "applied");
  return r;
}

async function tabTo(page, test, max = 60) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(test)) return i + 1;
  }
  throw new Error("could not reach the target with Tab");
}

const results = [];
let u2 = null;
let u3 = null;
let planet = null;
const expected = await playerEvent();
try {
  for (const name of engines) {
    const engine = { chromium, firefox, webkit }[name];
    const browser = await engine.launch();
    const errors = [];

    // Desktop, keyboard only.
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    collectErrors(page, errors);
    await page.goto(url + "#chart");
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    await everyWorkerAnswers(page);
    await desk(page, "Edit");
    // The campaign opens with its recorded player-facing facts, inked at year 0; count edits after them.
    await page.waitForFunction(() => document.querySelectorAll("[data-event-id]").length > 0);
    const opening = await page.locator("[data-event-id]").count();
    const tabsToTarn = await tabTo(page, () => document.activeElement?.getAttribute("aria-label")?.startsWith("Tarn"));
    await page.keyboard.press("Enter");
    await page.waitForSelector("section[aria-label='Tarn']");
    // From Tarn the way to Mass passes the Edit tool bar (Undo, Redo, Copy, Keyboard) and the card's fields before it,
    // each field with its "Known to" eye and popup button once the kernel answers known_to (SV1).
    const tabsToMass = await tabTo(page, () => document.activeElement?.id && document.querySelector(`label[for='${document.activeElement.id}']`)?.textContent?.startsWith("Mass"), 36);
    await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
    await page.keyboard.type("0.9");
    await page.keyboard.press("Enter");
    const inked = await page.waitForSelector(`[data-event-id='${expected.event_id}']`, { timeout: 10000 });
    const eventId = await inked.getAttribute("data-event-id");
    await page.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") === h, expected.state_hash, { timeout: 5000 });
    assert.equal(eventId, expected.event_id, "GM edit and auto-approved player intent give the same event");
    assert.match(await page.locator("section[aria-label='Tarn']").innerText(), /MASS\s*·\s*SET[\s\S]*0\.9/i);

    // U2: derived values follow edits; drag an orbit; undo and redo; why?
    const card = page.locator("section[aria-label='Tarn']");
    // A field's shown value, whether typed (input) or read-only (output).
    const fieldStartsWith = (prefix) =>
      page.evaluate((p) => {
        const f = [...document.querySelectorAll("section[aria-label='Tarn'] .field")].find((x) => x.querySelector("label")?.textContent.trim().toLowerCase().startsWith(p.toLowerCase()));
        const v = f?.querySelector("input, output");
        return v ? (v.value ?? v.textContent).trim() : "";
      }, prefix);
    // A shown figure as a number: a surface reads in °C (ED1a), so it can be below zero, written with a true minus.
    const num = (t) => parseFloat((t.replace(/−/g, "-").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/) ?? ["NaN"])[0]);
    // The kernel works gravity out again after the state hash is on the page, so wait for the figure itself: a "0.9"
    // anywhere in the card is no sign of it ("10.9 km/s" is one). If it never comes, say what the card held.
    const settles = Date.now() + 10000;
    while ((await fieldStartsWith("Gravity")) === "0.908 g" && Date.now() < settles) await page.waitForTimeout(50);
    const gravityAfterMass = await fieldStartsWith("Gravity");
    assert.match(gravityAfterMass, /^0\.99\d g$/, `gravity re-derived after the mass edit; the card: ${(await card.innerText()).replace(/\s+/g, " ")}`);
    const surface0 = num(await fieldStartsWith("Surface"));
    const tarn = page.locator("[role=button][aria-label^='Tarn'] circle.hit");
    const star = page.locator("[role=button][aria-label^='Kestrel'] circle.hit");
    const tb = await tarn.boundingBox();
    const sb = await star.boundingBox();
    const [tx, ty, sx, sy] = [tb.x + tb.width / 2, tb.y + tb.height / 2, sb.x + sb.width / 2, sb.y + sb.height / 2];
    await page.mouse.move(tx, ty);
    await page.mouse.down();
    for (let k = 1; k <= 10; k++) await page.mouse.move(tx + ((tx - sx) * 0.35 * k) / 10, ty + ((ty - sy) * 0.35 * k) / 10);
    await page.mouse.up();
    await page.waitForFunction((n) => document.querySelectorAll("[data-event-id]").length >= n + 2, opening, { timeout: 5000 });
    await page.waitForFunction((s0) => {
      const f = [...document.querySelectorAll("section[aria-label='Tarn'] .field")].find((x) => /^surface/i.test(x.textContent.trim()));
      const t = (f?.querySelector("input, output")?.value ?? f?.querySelector("output")?.textContent ?? "").replace(/−/g, "-").replace(/,/g, "");
      return f && parseFloat((t.match(/-?\d+(?:\.\d+)?/) ?? ["NaN"])[0]) < s0;
    }, surface0, { timeout: 5000 });
    const orbitDragged = num(await fieldStartsWith("Orbit"));
    assert.ok(orbitDragged > 0.52, `dragged orbit ${orbitDragged} AU`);
    const surface1 = num(await fieldStartsWith("Surface"));
    await page.keyboard.press("Control+z");
    const orbitIs = (want) => page.waitForFunction((w) => [...document.querySelectorAll("section[aria-label='Tarn'] input")].some((i) => i.value === w), want, { timeout: 5000 });
    await orbitIs("0.52 AU");
    await page.keyboard.press("Control+Shift+z");
    await orbitIs(`${orbitDragged} AU`);
    // The card shows the redone value at once; the ruler inks it when its history read lands, after the screens'
    // revision moves (at most a quarter second after a write since KR2c), so wait for the ink rather than count at once.
    await page.waitForFunction((n) => document.querySelectorAll("[data-event-id]").length >= n + 4, opening, { timeout: 5000 }).catch(() => {});
    const events = await page.locator("[data-event-id]").count();
    assert.equal(events - opening, 4, "mass edit, drag, undo and redo are four inked events");
    await card.locator(".field").filter({ hasText: /^surface/i }).getByRole("button", { name: /why/i }).click();
    const why = page.locator("[role=region][aria-label^='Why']");
    await why.locator(".formula").waitFor();
    const formula = await why.locator(".formula").innerText();
    await why.getByRole("tab", { name: "Science" }).click();
    const science = await why.locator("[role=tabpanel]").innerText();
    await why.getByRole("button", { name: "why?" }).first().click();
    await page.waitForFunction(() => document.querySelectorAll("[aria-label='Explanation trail'] button").length === 2);
    const trail = await why.locator("[aria-label='Explanation trail']").innerText();
    u2 = { gravityAfterMass, orbitDragged, surface: [surface0, surface1], formula, science: science.slice(0, 60), trail: trail.replace(/\s+/g, " ") };

    // U3: open the flow from the why, change a parameter, see the diff, adopt, see the badge.
    const hashBeforePhysics = await page.getAttribute("[data-state-hash]", "data-state-hash");
    await why.getByRole("button", { name: "Open the flow" }).click();
    const editor = page.locator("section[aria-label='Flow editor']");
    await editor.waitFor();
    assert.equal(await editor.getByRole("button", { name: /^Node teq/ }).getAttribute("aria-pressed"), "true", "opened at the node that published the value");
    const surfChip = editor.locator("[data-kind='planet.surface_temperature'] .val");
    await page.waitForFunction(() => /\d/.test(document.querySelector("[data-kind='planet.surface_temperature'] .val")?.textContent ?? ""));
    const chipBefore = (await surfChip.innerText()).trim();
    await editor.locator("[aria-label^='Explain node']").getByRole("tab", { name: "Engine" }).click();
    const engineLens = await editor.locator("[aria-label^='Explain node'] [role=tabpanel]").innerText();
    assert.match(engineLens, /redistribution=2\.5e-1/, "engine lens names the parameter in force");
    const param = editor.locator("#p-teq-redistribution");
    // The change is an item of the one draft set (track BE): the Draft card says what stops it, and Adopt waits.
    const draftCard = page.locator(".area-card");
    const adoptBtn = draftCard.getByRole("button", { name: "Adopt", exact: true });
    await param.fill("7");
    await param.press("Enter");
    await draftCard.locator("[role=alert]").first().waitFor();
    assert.ok(await adoptBtn.isDisabled(), "an invalid change never reaches Adopt");
    await param.fill("0.5");
    await param.press("Enter");
    const lines = draftCard.locator("section[aria-label='What you have changed'] li");
    await page.waitForFunction(() => /redistribution to 0\.5/.test(document.querySelector(".area-card section[aria-label='What you have changed']")?.textContent ?? ""));
    const diff = (await lines.first().innerText()).replace(/\s+/g, " ").replace(/×$/, "").trim();
    const effect = (await draftCard.locator("section[aria-label='Before and with it'] li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    assert.ok(effect.some((t) => t.startsWith("surface temperature")), `effect rows: ${effect}`);
    // The flow's own checks against the real references move: shown, never re-based; each confirmed by the GM.
    const moved = draftCard.locator("section[aria-label='Checks it moves'] input[type=checkbox]:not(:checked)");
    await moved.first().waitFor();
    assert.ok((await moved.count()) > 0, "the climate flow's reference checks move");
    assert.ok(await adoptBtn.isDisabled(), "a moved check is never adopted unconfirmed");
    await confirmMoved(page);
    await adoptable(page);
    await adoptBtn.click();
    await page.waitForFunction(() => document.querySelector("[data-stack-hash]")?.getAttribute("data-physics") === "campaign");
    await page.waitForFunction((b) => (document.querySelector("[data-kind='planet.surface_temperature'] .val")?.textContent ?? "").trim() !== b, chipBefore);
    const chipAfter = (await surfChip.innerText()).trim();
    // Adopting physics is chronicled (a stack.adopt event), so the state hash moves.
    await page.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") !== h, hashBeforePhysics);
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.press("p");
    await page.locator("[role=button][aria-label^='Tarn']").click();
    const tarnCard = page.locator("section[aria-label='Tarn']");
    await tarnCard.locator(".stamp", { hasText: "Changed physics" }).waitFor();
    const surfaceLabel = await tarnCard.locator(".field").filter({ hasText: /^surface/i }).locator("label").innerText();
    assert.match(surfaceLabel, /changed physics/i);
    u3 = { chipBefore, chipAfter, diff, effect, badge: surfaceLabel.replace(/\s+/g, " ") };

    // BE2: change a block by hand. "Change this" on the surface's why? opens the block its value comes from; a factor is
    // added (a Number made on its own, multiplied in), the draft shows it in words with its effect, its moved checks are
    // confirmed, and it is adopted as a second set; withdrawn, the first set stays.
    await tarnCard.locator(".field").filter({ hasText: /^surface/i }).getByRole("button", { name: /why/i }).click();
    await why.getByRole("button", { name: "Change this" }).click();
    const blockPage = page.locator("section[aria-label^='Block ']");
    await blockPage.getByRole("heading", { level: 2 }).waitFor({ timeout: 15000 });
    const blockName = await blockPage.getByRole("heading", { level: 2 }).innerText();
    await blockPage.locator(".src").first().waitFor();
    assert.ok((await blockPage.locator(".src").count()) >= 2, `a card for each letter's line: ${await blockPage.innerText()}`);
    await blockPage.getByRole("button", { name: "Add a factor" }).click();
    const sheet = page.locator("[role=dialog][aria-label='Add a factor']");
    await sheet.getByLabel("What it is").fill("Extra warmth scale");
    await sheet.getByLabel("Value").fill("1.05");
    await sheet.getByRole("button", { name: "Put in the draft" }).click();
    await blockPage.locator(".src.yours", { hasText: "Extra warmth scale" }).waitFor();
    assert.match(await blockPage.locator(".src.yours", { hasText: "Extra warmth scale" }).innerText(), /No source given\. Listed as assumed\./);
    await page.waitForFunction(() => /c = 1\.05|warmth/i.test(document.querySelector(".area-card section[aria-label='What you have changed']")?.textContent ?? ""), null, { timeout: 15000 }).catch(async (e) => {
      throw new Error(`the draft does not say the factor: ${(await draftCard.innerText()).replace(/\s+/g, " ").slice(0, 1500)}`, { cause: e });
    });
    const blockLines = (await lines.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").replace(/×$/, "").trim());
    await draftCard.locator("section[aria-label='Before and with it'] .badge").first().waitFor();
    const badges = await draftCard.locator("section[aria-label='Before and with it'] .badge").allInnerTexts();
    await confirmMoved(page);
    await adoptable(page);
    await adoptBtn.click();
    const inForce = draftCard.getByRole("list", { name: "Adopted changes" }).locator("li");
    await page.waitForFunction(() => document.querySelectorAll(".area-card [aria-label='Adopted changes'] > li").length === 2, null, { timeout: 15000 }).catch(async (e) => {
      throw new Error(`the block's set was not adopted: ${(await draftCard.innerText()).replace(/\s+/g, " ").slice(-700)}`, { cause: e });
    });
    await blockPage.locator(".k", { hasText: /as shipped|yours/ }).first().waitFor();
    await inForce.nth(1).getByRole("button", { name: "Withdraw" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".area-card [aria-label='Adopted changes'] > li").length === 1, null, { timeout: 15000 }).catch(async (e) => {
      throw new Error(`the block's set was not withdrawn: ${(await draftCard.innerText()).replace(/\s+/g, " ").slice(-700)}`, { cause: e });
    });
    assert.equal(await page.getAttribute("[data-stack-hash]", "data-physics"), "campaign", "the first set stays in force");
    u3.block = { blockName, blockLines, badges };
    await blockPage.getByRole("button", { name: "← The flow" }).click();
    await editor.waitFor();
    // RB4: a block kept in Rust wears a padlock in its corner, says why, and opens to be read; a formula block has none.
    const flowPick = page.locator("#flow-pick");
    const flowWas = await flowPick.inputValue();
    await flowPick.selectOption("sse.base.star-main-sequence");
    await editor.locator(".node .padlock").first().waitFor({ timeout: 15000 });
    assert.equal(await editor.locator(".node", { hasText: "effective temperature" }).locator(".padlock").count(), 0, "a formula block is not locked");
    await editor.getByRole("button", { name: "Node lum, ms luminosity, locked" }).click();
    assert.match(await editor.locator(".locknote").innerText(), /hard Rust code, kept that way for performance/);
    await editor.getByRole("button", { name: "What this block does" }).click();
    assert.match(await page.locator("article[aria-label^='Code block']").innerText(), /bolometric luminosity of a star/);
    await blockPage.getByRole("button", { name: "← The flow" }).click();
    // RB7: the climate's own flow, every block padlocked, given a world of this system and read as numbers.
    await flowPick.selectOption("sse.base.world-climate");
    await page.waitForFunction(() => /\d K/.test(document.querySelector(".chip.pub[data-kind='climate.world_mean_temperature'] .val")?.textContent ?? ""), null, { timeout: 30000 });
    // The values and the padlocks are two answers, and either can land first.
    await editor.locator(".node .padlock").first().waitFor({ timeout: 15000 });
    assert.equal(await editor.locator(".node").count(), await editor.locator(".node .padlock").count(), "every climate block is locked");
    assert.match(await editor.locator(".chip.input").first().innerText(), /from the world/);
    // CT1: the header says what starts a chain, and "Run now" runs it here. CT2: one of the GM's own, made from a block,
    // starts when a page is built and says what it gave on the world's card; withdrawn, it is gone from there.
    await flowPick.selectOption("sse.base.planet-bulk");
    await editor.locator(".starts", { hasText: "Each time a system's page is built" }).waitFor({ timeout: 15000 });
    await flowPick.selectOption("sse.base.star-main-sequence");
    await editor.locator("[data-make-own]").click();
    const startsForm = editor.locator("form.starts-form");
    assert.deepEqual(await startsForm.locator("[data-chain-starts] option").evaluateAll((o) => o.map((x) => x.value)), ["system.formed", "world.resolved", "light.asked", "page.built", "picture.drawn"]);
    await startsForm.locator("[data-chain-name]").fill("My sunshine");
    await startsForm.locator("[data-chain-to]").selectOption("star");
    if (screens) await page.screenshot({ path: `${screens}/starts-form.png` });
    await startsForm.locator("[data-chain-put]").click();
    await page.waitForFunction(() => /my-sunshine starts: each time a system's page is built, for every star/.test(document.querySelector(".area-card section[aria-label='What you have changed']")?.textContent ?? ""), null, { timeout: 15000 });
    await adoptable(page);
    await adoptBtn.click();
    await page.waitForFunction(() => document.querySelectorAll(".area-card [aria-label='Adopted changes'] > li").length === 2, null, { timeout: 15000 });
    await page.keyboard.press("p");
    await page.locator("[role=button][aria-label^='Kestrel']").first().click();
    const mine = page.locator("section[aria-label='From your physics']");
    await mine.waitFor({ timeout: 15000 });
    assert.match(await mine.innerText(), /From your physics[\s\S]*Luminosity[\s\S]*L☉/i);
    if (screens) await mine.scrollIntoViewIfNeeded().then(() => page.screenshot({ path: `${screens}/own-chain-card.png` }));
    u3.own = (await mine.innerText()).replace(/\s+/g, " ");
    await page.keyboard.press("p");
    await inForce.nth(1).getByRole("button", { name: "Withdraw" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".area-card [aria-label='Adopted changes'] > li").length === 1, null, { timeout: 15000 });
    await flowPick.selectOption(flowWas);
    await page.keyboard.press("p");

    // Planet frame: a planet's moons orbit it, not the star (handover/rendering-rules.md).
    const chartSvg = page.locator(".area-chart svg");
    assert.equal(await chartSvg.locator("[role=button][aria-label^='Hasp']").count(), 0, "moons are not drawn in the star's frame");
    assert.equal(await page.getAttribute("[role=button][aria-label^='Vault']", "data-moons"), "3", "Vault shows it has three moons");
    await page.locator("[role=button][aria-label^='Vault']").click();
    await page.getByRole("button", { name: "Moons of Vault ›" }).click();
    await page.waitForFunction(() => document.querySelector(".area-chart svg")?.getAttribute("aria-label") === "Chart of Vault and its moons");
    const moonNames = await chartSvg.locator(".body").evaluateAll((g) => g.map((x) => x.getAttribute("aria-label").split(",")[0]));
    assert.deepEqual(moonNames, ["Vault", "Hasp", "Rivet", "Latch"], "the planet at the centre and its moons about it");
    assert.match(await page.locator(".area-chart").innerText(), /in kilometres/);
    await chartSvg.locator("[role=button][aria-label^='Hasp']").click();
    const haspCard = page.locator("section[aria-label='Hasp']");
    await haspCard.waitFor();
    const haspOrbit = () => haspCard.locator(".field").filter({ hasText: /^orbit/i }).locator("input").inputValue();
    assert.equal(await haspOrbit(), "412 thousand km", "a moon's orbit said by the units engine (ED1a)");
    // The chart settles after the card opens (the frame's grow and any re-layout): measure only once the marks are still.
    const still = async (sel) => {
      let last = null;
      for (let k = 0; k < 40; k++) {
        const b = await chartSvg.locator(sel).boundingBox();
        if (b && last && Math.abs(b.x - last.x) < 0.5 && Math.abs(b.y - last.y) < 0.5) return b;
        last = b;
        await page.waitForTimeout(100);
      }
      return last;
    };
    const vb = await still("[role=button][aria-label^='Vault'] circle.hit");
    const hb = await still("[role=button][aria-label^='Hasp'] circle.hit");
    const hashBeforeDrag = await page.locator("[data-state-hash]").first().getAttribute("data-state-hash");
    const [hx, hy, vx, vy] = [hb.x + hb.width / 2, hb.y + hb.height / 2, vb.x + vb.width / 2, vb.y + vb.height / 2];
    await page.mouse.move(hx, hy);
    await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(hx + ((hx - vx) * 0.2 * k) / 8, hy + ((hy - vy) * 0.2 * k) / 8);
    await page.mouse.up();
    // Letting go is one change: wait for the kernel to take it (the state hash moves), then for the card to say it.
    await page.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") !== h, hashBeforeDrag, { timeout: 20000 });
    await haspCard.locator(".field").filter({ hasText: /^orbit/i }).locator("input").waitFor();
    await page.waitForFunction(() => {
      const i = [...document.querySelectorAll("section[aria-label='Hasp'] .field")].find((x) => /^orbit/i.test(x.textContent.trim()))?.querySelector("input");
      const km = i && /km$/.test(i.value) ? parseFloat(i.value.replace(/,/g, "")) * (/thousand/.test(i.value) ? 1e3 : /million/.test(i.value) ? 1e6 : 1) : 0;
      return km > 412000;
    }, null, { timeout: 20000 });
    const haspDragged = await haspOrbit();
    const orbitInput = haspCard.locator(".field").filter({ hasText: /^orbit/i }).locator("input");
    await orbitInput.fill("500,000 km");
    await orbitInput.press("Enter");
    await page.waitForFunction(() => [...document.querySelectorAll("section[aria-label='Hasp'] input")].some((i) => i.value === "500 thousand km"), null, { timeout: 5000 });
    await page.getByRole("button", { name: "‹ Kestrel" }).click();
    await page.waitForFunction(() => document.querySelector(".area-chart svg")?.getAttribute("aria-label")?.startsWith("System chart"));
    await page.locator("section[aria-label='Vault']").waitFor();
    planet = { moonNames, haspDragged };

    // Ruler by keyboard.
    await page.keyboard.press("Escape");
    await page.locator("body").click({ position: { x: 5, y: 5 } }).catch(() => {});
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.press("t");
    const before = Number(await page.getAttribute("[role=slider]", "aria-valuenow"));
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("PageDown");
    const after = Number(await page.getAttribute("[role=slider]", "aria-valuenow"));
    assert.equal(after, before + 100_000_000 - 1_000_000_000);

    // Modes and theme from the keyboard.
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.press("v");
    await page.locator("[role=button][aria-label^='Tarn']").focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".area-card input").count(), 0, "view mode has no inputs");
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.press("n");
    assert.equal(await page.getAttribute("html", "data-theme"), "night-chart");
    await page.keyboard.press("?");
    assert.ok(await page.locator("dialog[open]").isVisible());
    assert.equal(await page.locator("dialog[open] [data-help-page]").getAttribute("data-help-page"), "keys", "? opens Help on the keyboard page");
    await page.keyboard.press("Escape");
    // The Help door (V3 gap 31): More shows a dot until What's new has been opened on this device.
    await page.getByRole("button", { name: /^More/ }).click();
    assert.ok(await page.locator("[data-more-help] .news-dot").isVisible(), "More's Help shows unseen news");
    await page.locator("[data-more-help]").click();
    await page.locator("dialog[open] [data-help-page='new'] [data-news]").first().waitFor();
    await page.getByRole("dialog").getByRole("button", { name: "Getting started" }).click();
    await page.locator("dialog[open] [data-help-sol]").waitFor();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog[open]") && !document.querySelector(".news-dot"), null, { timeout: 5000 });
    await page.close();

    // Screens and phone layout, both modes.
    const phone = {};
    for (const theme of ["chart-room", "night-chart"]) {
      for (const [form, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
        const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
        await ctx.addInitScript((t) => localStorage.setItem("sse4.theme", t), theme);
        const p = await ctx.newPage();
        collectErrors(p, errors);
        await p.goto(url + "#chart");
        await p.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
        await desk(p, "Edit");
        // Where the card's fields stand, frame by frame from the moment it opens: they never move under a press as the
        // picture above them settles. The "why?" press below failed in Firefox (4, 7 and 22 Dec 2026) when "Drawing Tarn"
        // gave way to one line 250 ms after the card opened and the fields jumped up 205 px between aim and press.
        await p.evaluate(() => {
          const at = (globalThis.__fieldAt = []);
          const look = () => {
            const card = document.querySelector("section[aria-label='Tarn']");
            const field = [...(card?.querySelectorAll(".field") ?? [])].find((f) => /^surface/i.test(f.textContent.trim()));
            if (field) {
              // While the card opens (its part grows in) both are placed from that part, so the offsets are exact; once it is
              // still they are placed from the page, where two rounded offsets can differ by a pixel from one: then the
              // distance is measured, and rounded once.
              let opening = false;
              for (let e = card; e; e = e.parentElement) opening ||= e.getAnimations().length > 0;
              const y = opening ? field.offsetTop - card.offsetTop : Math.round(field.getBoundingClientRect().top - card.getBoundingClientRect().top);
              if (at.at(-1) !== y) at.push(y);
            }
            requestAnimationFrame(look);
          };
          look();
        });
        await p.locator("[role=button][aria-label^='Tarn']").click();
        await p.waitForSelector("section[aria-label='Tarn']");
        await p.locator("section[aria-label='Tarn'] [data-no-surface]").waitFor();
        const stood = await p.evaluate(() => globalThis.__fieldAt);
        assert.equal(stood.length, 1, `${name} ${theme} ${form}: the card's surface field moved after the card opened (${stood.join(" → ")} px down it)`);
        if (form === "phone") {
          const w = await p.evaluate(() => document.scrollingElement.scrollWidth);
          phone[theme] = w;
          assert.ok(w <= 390, `phone layout scrolls sideways (${w}px)`);
          assert.ok(await p.locator("[role=slider]").isVisible(), "ruler visible on phone");
        }
        if (form === "desktop") {
          await p.locator("section[aria-label='Tarn'] .field").filter({ hasText: /^surface/i }).getByRole("button", { name: /why/i }).click();
          // When the formula never shows, say what the card holds (no explanation open, one still asking the kernel, or a
          // refusal), so a red names its cause.
          await p.locator("[role=region][aria-label^='Why'] .formula").waitFor().catch(async (e) => {
            const seen = await p.evaluate(() => ({
              card: [...document.querySelectorAll(".area-card section[aria-label]")].map((s) => s.getAttribute("aria-label")).join(", ") || "none",
              pressed: document.querySelector(".area-chart [aria-pressed='true']")?.getAttribute("aria-label")?.split(",")[0] ?? "none",
              regions: [...document.querySelectorAll("[role=region][aria-label^='Why']")].map((r) => `${r.getAttribute("aria-label")}: ${r.textContent.trim().slice(0, 120)}`),
              notes: [...document.querySelectorAll(".area-card p.why")].map((n) => n.textContent.trim().slice(0, 120)),
            }));
            throw new Error(`${name} ${theme}: the surface Why shows no formula: ${JSON.stringify(seen)}`, { cause: e });
          });
        }
        if (screens && name === "chromium") {
          mkdirSync(screens, { recursive: true });
          await p.waitForTimeout(300);
          await p.screenshot({ path: `${screens}/${theme}-${form}.png`, fullPage: form === "phone" });
        }
        // The physics screen with a draft change, at both widths.
        await go(p, "physics");
        const ed = p.locator("section[aria-label='Flow editor']");
        await ed.waitFor();
        await ed.getByRole("button", { name: /^Node teq/ }).click();
        await ed.locator("#p-teq-redistribution").fill("0.5");
        await ed.locator("#p-teq-redistribution").press("Enter");
        await p.locator(".area-card section[aria-label='Checks it moves']").waitFor();
        if (form === "phone") {
          const w = await p.evaluate(() => document.scrollingElement.scrollWidth);
          assert.ok(w <= 390, `physics screen scrolls sideways on a phone (${w}px)`);
        }
        if (screens && name === "chromium") {
          await p.waitForTimeout(300);
          await p.screenshot({ path: `${screens}/${theme}-physics-${form}.png`, fullPage: form === "phone" });
        }
        await ctx.close();
      }
    }
    await browser.close();
    assert.deepEqual(errors, [], "no page errors");
    results.push({ engine: name, tabsToTarn, tabsToMass, eventId, phoneWidth: phone, u2, u3 });
    console.log(`U2 ${name}: ${JSON.stringify(u2)}`);
    console.log(`U3 ${name}: ${JSON.stringify(u3)}`);
    console.log(`Planet frame ${name}: ${JSON.stringify(planet)}`);
    console.log(`PASS ${name}: Tarn reached in ${tabsToTarn} tabs, Mass in ${tabsToMass}; event ${eventId.slice(0, 12)} matches the player seat; phone width ${JSON.stringify(phone)}`);
  }
} finally {
  server.kill();
}
