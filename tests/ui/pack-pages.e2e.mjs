// A pack's pages on "About this pack" (track PP), in a real browser against the built shell (scripts/build-shell.sh
// first). Two packs are added as files through Campaign…, like any pack: Blake's 7 as it ships (its introduction is
// read as its one page), and a copy of it that carries pages of its own, with every block the screen draws, one block
// the app does not have and one that tries to bring markup. The front page's "Read more" opens the screen on the pack
// it was pressed for. The page shows the pack's words as words and nothing else: no element the pack named, no picture,
// no link that leaves before a second press that says where it goes. The foot (credits, notice, licence) is the app's.
// Last, Starship to Mars with the packs it needs: its page of mission plans shows the colony planner's own answers.
// Usage: node tests/ui/pack-pages.e2e.mjs [--screens DIR]
import "./chart-first.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { go, more, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, startAt } from "./harness.mjs";

const { screens } = cli();
if (screens) mkdirSync(screens, { recursive: true });
const shot = async (page, n) => screens && (await page.screenshot({ path: `${screens}/pack-pages-${n}.png` }));

const shipped = JSON.parse(readFileSync("store-packs/blakes-7/pack.json", "utf8"));
const own = structuredClone(shipped);
own.id = "fan.pages-check";
own.provides.other.about = { ...own.provides.other.about, label: "Pages check", title: "Pages check" };
delete own.provides.other.introduction;
const MARKUP = '<img src=x onerror="window.__packRan=1"><script>window.__packRan=1</script>';
own.provides.other.pages = [
  {
    schema: "sse.page/1",
    id: "intro",
    title: "Pages check",
    blocks: [
      { block: "lead", words: ["A pack made to check pages. ", { b: "Bold words" }, " and ", { mut: "quiet words" }, `. ${MARKUP}`] },
      { block: "figures", figures: [{ count: "designs" }, { value: "193", of: "launches to the first twelve people", mark: "our guess" }] },
      { block: "steps", title: "How to use it", steps: ["Read this page.", { words: "Then open the ship builder.", opens: { screen: "ship-builder" } }] },
      { block: "html", html: MARKUP },
      { block: "words", words: "Kept.", onclick: "window.__packRan=1" },
      { block: "open", words: "Open the ship builder", opens: { screen: "ship-builder" } },
    ],
  },
  {
    schema: "sse.page/1",
    id: "inside",
    title: "What is inside",
    blocks: [
      { block: "heading", words: "The ship" },
      { block: "table", columns: ["Name", "Kind"], rows: [["Liberator", "Deep space vehicle"]] },
      { block: "link", href: "https://example.org/rules", words: "The rules we followed" },
    ],
  },
];
const server = await serve();
const files = [join(tmpdir(), `blakes-7-${server.port}.json`), join(tmpdir(), `pages-check-${server.port}.json`)];
writeFileSync(files[0], JSON.stringify(shipped));
writeFileSync(files[1], JSON.stringify(own));
// A label pack, which writes no page: it is still in the list, with the labels it adds (a user met a blank, 30 Dec 2026).
files.push("packs/world-hooks/pack.json");
const labels = JSON.parse(readFileSync(files[2], "utf8")).provides.other;

let failed = false;
try {
  const browser = pinClock(await chromium.launch());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = collectErrors(page);
  // The kernel's answers to `ship_sums` can be held back (the Shipyard check below), as a slow machine would.
  await page.addInitScript(() => {
    const held = [];
    const ships = [];
    window.__letShipSums = () => ((window.__holdShipSums = false), ships.splice(0).forEach((f) => f()), held.splice(0).forEach((f) => f()));
    // The catalogue ship itself is a kernel answer too (`ship_at_world`), and can be late in the same way.
    window.__letShip = () => ships.splice(0).forEach((f) => f());
    window.__shipsHeld = () => ships.length;
    const W = window.Worker;
    window.Worker = class extends W {
      #asked = new Set();
      #ship = new Set();
      postMessage(m, ...rest) {
        if (JSON.stringify(m ?? null).includes('"ship_sums"') && m?.id !== undefined) this.#asked.add(m.id);
        if (JSON.stringify(m ?? null).includes("ship_at_world") && m?.id !== undefined) this.#ship.add(m.id);
        return super.postMessage(m, ...rest);
      }
      addEventListener(type, f, ...rest) {
        if (type !== "message") return super.addEventListener(type, f, ...rest);
        return super.addEventListener(type, (e) => (window.__holdShipSums && this.#asked.has(e.data?.id) ? held.push(() => f(e)) : window.__holdShip && this.#ship.has(e.data?.id) ? ships.push(() => f(e)) : f(e)), ...rest);
      }
    };
  });
  await page.goto(server.base);
  const sheet = page.locator("[data-start]");
  await sheet.waitFor({ timeout: 60000 });
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await sheet.locator('[data-door="chart"]').click();
  for (const file of files) {
    await more(page, "Campaign…");
    const od = page.getByRole("dialog", { name: "Campaign" });
    await od.getByLabel("File", { exact: true }).setInputFiles(file);
    await od.locator("[data-opened='pack']").waitFor({ timeout: 60000 });
    await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Add it to this campaign" }).click();
    await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
    await od.getByRole("button", { name: "Close", exact: true }).click();
  }

  // The front page: "Read more" on the shipped pack's card opens its page.
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.locator("[data-more-start]").click();
  const card = page.locator('[data-pack-intro="fan.blakes-7"]');
  await card.waitFor({ timeout: 30000 });
  await shot(page, "front-page");
  await card.locator("[data-pack-about]").click();
  const about = page.locator("[data-about-pack]");
  await about.waitFor({ timeout: 30000 });
  assert.equal(await about.getAttribute("data-about-pack"), "fan.blakes-7", "opened on the pack it was pressed for");
  const intro = shipped.provides.other.introduction;
  let text = await about.innerText();
  assert.ok(text.includes(intro.what), "what it is");
  for (const l of intro.how) assert.ok(text.includes(l), `how: ${l}`);
  assert.ok(text.includes(shipped.provides.other.notice.text), "the notice is always shown");
  assert.equal(await about.locator("[data-about-licence]").innerText(), shipped.licence);
  assert.equal(await about.locator("[data-about-faults]").count(), 0);
  await shot(page, "shipped-pack");

  // The way out (30 Dec 2026: Alex was stuck here, the browser's Back did nothing): the button, Escape and the browser's
  // Back each lead to the front page it was opened from; Forward opens it again. On a phone the button is in sight.
  const readMore = async () => {
    await card.locator("[data-pack-about]").click();
    await about.waitFor({ timeout: 30000 });
    assert.equal(await sheet.count(), 0, "the front page is put away");
  };
  const outAtFront = async (how) => {
    await sheet.waitFor({ timeout: 10000 });
    await about.waitFor({ state: "detached", timeout: 10000 });
    assert.ok(await card.isVisible(), `${how}: the front page, with the pack's card`);
  };
  const wayOut = page.locator("[data-about-back]");
  assert.equal(await wayOut.innerText(), "‹ Back to the start sheet");
  await wayOut.click();
  await outAtFront("the button");
  await readMore();
  await page.keyboard.press("Escape");
  await outAtFront("Escape");
  await readMore();
  await page.goBack();
  await outAtFront("the browser's Back");
  await page.goForward();
  await about.waitFor({ timeout: 10000 });
  await wayOut.click();
  await outAtFront("the button, after Forward");
  await page.setViewportSize({ width: 390, height: 844 });
  await readMore();
  await page.waitForTimeout(300);
  assert.ok(await wayOut.evaluate((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), "the way back is in sight on a phone");
  await shot(page, "phone");
  await wayOut.click();
  await outAtFront("the button on a phone");
  // Read to the end on a short window, it is still in sight.
  await page.setViewportSize({ width: 1440, height: 600 });
  await readMore();
  await about.locator("[data-about-licence]").scrollIntoViewIfNeeded();
  assert.ok(await wayOut.evaluate((b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), "the way back is in sight at the foot of the page");
  await wayOut.click();
  await outAtFront("the button at the foot of the page");
  await page.setViewportSize({ width: 1440, height: 900 });

  // Opened from the chart, it leads back to the chart; left by a level instead, the browser's Back comes to it again.
  await page.keyboard.press("Escape");
  await go(page, "about-pack");
  await about.waitFor({ timeout: 30000 });
  await page.keyboard.press("Escape");
  await about.waitFor({ state: "detached", timeout: 10000 });
  assert.equal(await sheet.count(), 0, "back at the chart, not the front page");
  await page.locator('nav.place .lv[data-level="system"][data-current]').waitFor({ timeout: 10000 });
  await go(page, "about-pack");
  await about.waitFor({ timeout: 30000 });
  await page.locator('nav.place [data-level-go="system"]').click();
  await about.waitFor({ state: "detached", timeout: 10000 });
  await page.goBack();
  await about.waitFor({ timeout: 10000 });

  // The pack that wrote no page: what it is, and every label it adds with what the label says.
  await about.locator('[data-about-pick="sse.world-hooks"]').click();
  await page.waitForSelector('[data-about-pack="sse.world-hooks"] [data-page="intro"]');
  text = await about.innerText();
  assert.ok(text.includes(labels.about.text ?? labels.about.summary), "what the label pack is");
  assert.equal(await about.locator('[data-block="table"] tbody tr').count(), labels.tags.tags.length, "every label is listed");
  assert.ok(text.includes(labels.tags.tags[0].about), "with what it says");
  await shot(page, "label-pack");

  // The pack with pages of its own.
  await about.locator('[data-about-pick="fan.pages-check"]').click();
  await page.waitForSelector('[data-about-pack="fan.pages-check"] [data-page="intro"]');
  text = await about.innerText();
  assert.ok(text.includes(MARKUP), "markup in a pack's words is shown as the words it is");
  assert.equal(await page.evaluate(() => window.__packRan), undefined, "nothing a pack wrote ran");
  assert.equal(await about.locator(".page img, .page script, .page iframe, .page [onclick]").count(), 0, "no element of the pack's making");
  assert.equal(await about.locator(".page b").first().innerText(), "Bold words");
  assert.deepEqual(await about.locator("[data-block]").evaluateAll((els) => els.map((e) => e.getAttribute("data-block"))), ["lead", "figures", "steps", "open"], "the two faulty blocks are left out, the rest is shown");
  assert.match(await about.locator("[data-about-faults]").innerText(), /2 parts of this pack's pages could not be shown/);
  const figures = await about.locator('[data-block="figures"]').innerText();
  assert.match(figures, new RegExp(`${Object.keys(own.provides.other.designs).length}\\s+designs?\\s*counted`, "i"), "a counted figure is the app's count");
  assert.match(figures, /193\s+launches to the first twelve people\s*our guess/i, "a typed figure says where it comes from");
  await shot(page, "own-pages");

  // The second page: a table, and a link that leaves only after a second press that says where it goes.
  await about.locator('[data-about-page="inside"]').click();
  await page.waitForSelector('[data-page="inside"]');
  assert.equal(await about.locator("table td").first().innerText(), "Liberator");
  assert.equal(await about.locator(".page a").count(), 0, "no link until it is asked for");
  await about.locator("[data-leave-ask]").click();
  const leave = about.locator("[data-leave-go]");
  assert.equal(await leave.getAttribute("href"), "https://example.org/rules");
  assert.match(await leave.getAttribute("rel"), /noopener/);
  assert.match(await about.locator(".leave").innerText(), /example\.org outside SSE4/);
  await shot(page, "leave");
  await about.getByRole("button", { name: "Stay" }).click();
  assert.equal(await about.locator(".page a").count(), 0);

  // A page acts through the app's own door: the button opens the ship builder.
  await about.locator('[data-about-page="intro"]').click();
  await about.locator("[data-page-opens]").click();
  await page.waitForSelector("[data-builder-screen]", { timeout: 30000 }).catch(() => assert.fail("the page's button did not open the ship builder"));

  // A pack's craft pressed in the Shipyard's first moments opens (before 30 Dec 2026 the catalogue ship's late
  // answer replaced it, and the press looked dead). The answer is held back here, so the press always comes first.
  await page.evaluate(() => (window.__holdShipSums = true));
  await go(page, "about-pack");
  await go(page, "ship-builder");
  const yard = page.locator("[data-builder-screen] [data-builder]");
  await yard.locator("[data-example-ships]").waitFor({ timeout: 30000 });
  await yard.locator("[data-example-ships]").click();
  await page.locator("[data-craft]").filter({ hasText: "Liberator" }).first().click();
  await page.waitForFunction(() => document.querySelector("[data-builder] [data-name]")?.value === "Liberator", null, { timeout: 30000 });
  await page.evaluate(() => window.__letShipSums());
  await page.waitForTimeout(2500);
  assert.equal(await yard.locator("[data-name]").inputValue(), "Liberator", "the craft pressed early is still the one open after the catalogue ship's answer came");
  // The same on a machine slow enough that the catalogue ship itself has not arrived when the craft is pressed
  // (seen on a cloud machine, 30 Dec 2026): the ship comes, then its sums, and the craft is still the one open.
  await page.evaluate(() => ((window.__holdShipSums = true), (window.__holdShip = true)));
  await go(page, "about-pack");
  await go(page, "ship-builder");
  await yard.locator("[data-example-ships]").waitFor({ timeout: 30000 });
  await yard.locator("[data-example-ships]").click();
  await page.locator("[data-craft]").filter({ hasText: "Liberator" }).first().click();
  await page.waitForFunction(() => document.querySelector("[data-builder] [data-name]")?.value === "Liberator", null, { timeout: 30000 });
  assert.ok((await page.evaluate(() => window.__shipsHeld())) > 0, "the catalogue ship's answer was held back until after the press");
  await page.evaluate(() => ((window.__holdShip = false), window.__letShip()));
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.__letShipSums());
  await page.waitForTimeout(2500);
  assert.equal(await yard.locator("[data-name]").inputValue(), "Liberator", "the craft pressed before the catalogue ship arrived is still the one open");
  // A pack's station opens in the Shipyard too, turning as it was made to (until 31 Dec 2026 only its ships were listed).
  await yard.locator("[data-example-ships]").click();
  await page.locator('[data-catalogue-ship="pack:fan.blakes-7.space-command"]').click();
  await page.waitForFunction(() => document.querySelector("[data-builder] [data-name]")?.value === "Federation Space Command", null, { timeout: 30000 });

  // Pages of your own (PP2), on the Edit desk. Off it there is only the way there.
  await go(page, "about-pack");
  assert.equal(await about.locator("[data-page-new]").count(), 0, "nothing is made off the Edit desk");
  await about.locator("[data-page-to-edit]").click();
  await about.locator("[data-page-new]").waitFor({ timeout: 10000 });

  // Your own copy of a pack's page: what you do not hold yourself is said, kept out of the page, and stops Save.
  await about.locator('[data-about-pick="fan.pages-check"]').click();
  await about.locator("[data-page-copy]").click();
  const editor = about.locator("[data-page-editor]");
  const live = about.locator("[data-page-live]");
  await editor.waitFor({ timeout: 10000 });
  assert.deepEqual(await live.locator("[data-block]").evaluateAll((els) => els.map((e) => e.getAttribute("data-block"))), ["lead", "steps", "open"], "the copy shows what a page of yours can");
  assert.match(await live.locator("[data-page-left]").innerText(), /^3 parts are not shown/);
  assert.ok(await editor.locator("[data-draft-save]").isDisabled(), "Save waits for what is broken");
  await editor.locator("[data-draft-drop]").click();
  await editor.locator("[data-draft-drop-sure]").click();
  await editor.waitFor({ state: "detached" });

  // A new page: a title, words with a little emphasis, a table, a step that opens a screen. The page beside it is
  // drawn by the same blocks, and what is typed is only ever words.
  await about.locator("[data-page-new]").click();
  await editor.waitFor({ timeout: 10000 });
  const rows = editor.locator("[data-maker] > [data-parts] > ol > li");
  const addPart = async (kind) => {
    await editor.locator("[data-maker] > [data-parts] > [data-part-add]").click();
    await page.locator(`[data-add-kind="${kind}"]`).click();
  };
  assert.ok(await editor.locator("[data-draft-save]").isDisabled(), "a blank page cannot be saved");
  await editor.locator('[data-maker] .own [data-field="title"] input').fill("House rules");
  await rows.nth(0).locator("[data-part-open]").click();
  await rows.nth(0).locator("textarea").fill(`We play **hard** science. ${MARKUP}`);
  await live.locator("h1").filter({ hasText: "House rules" }).waitFor({ timeout: 5000 });
  assert.equal(await live.locator('[data-block="words"] b').innerText(), "hard");
  assert.ok((await live.locator('[data-block="words"]').innerText()).includes(MARKUP), "typed markup is shown as the words it is");
  assert.equal(await about.locator(".page img, .page script, .page iframe, .page [onclick]").count(), 0);
  assert.equal(await page.evaluate(() => window.__packRan), undefined, "nothing typed ran");
  await addPart("table");
  const cells = editor.locator("[data-table-cells] input");
  await cells.nth(3).waitFor({ timeout: 5000 });
  for (const [i, t] of ["Ship", "Crew", "Liberator", "Seven"].entries()) await cells.nth(i).fill(t);
  await editor.locator('[data-field="#rows"] input').fill("2");
  await editor.locator('[data-field="#rows"] input').press("Tab");
  await cells.nth(5).fill("None");
  await live.locator("td").filter({ hasText: "None" }).waitFor({ timeout: 5000 });
  assert.deepEqual(await live.locator("th, td").allInnerTexts(), ["Ship", "Crew", "Liberator", "Seven", "", "None"]);
  await addPart("steps");
  const step = rows.nth(2).locator("[data-parts] > ol > li").nth(0);
  await step.locator("textarea").waitFor({ timeout: 5000 });
  assert.ok(await editor.locator("[data-draft-save]").isDisabled(), "an empty step stops Save");
  await step.locator("textarea").fill("Open the Shipyard.");
  await step.locator('[data-field="opens"] select').selectOption("screen:ship-builder");
  await live.locator("[data-step-opens]").waitFor({ timeout: 5000 });
  await shot(page, "editing");

  // Saved, it is a page of the campaign's own pack, shown like any pack's; and it can be changed and taken out.
  await editor.locator("[data-draft-save]").click();
  await editor.waitFor({ state: "detached", timeout: 30000 });
  const mine = page.locator('[data-about-pack="campaign.yours"]');
  await mine.locator('[data-page="page-1"]').waitFor({ timeout: 30000 });
  assert.equal(await mine.locator(".page h1").innerText(), "House rules");
  assert.deepEqual(await mine.locator("[data-block]").evaluateAll((els) => els.map((e) => e.getAttribute("data-block"))), ["words", "table", "steps"]);
  assert.equal(await mine.locator("[data-about-faults]").count(), 0, "a page of yours owes no introduction");
  await shot(page, "yours");
  await mine.locator("[data-page-change]").click();
  await editor.waitFor({ timeout: 10000 });
  await editor.locator('[data-maker] .own [data-field="title"] input').fill("Table rules");
  await editor.locator("[data-draft-save]").click();
  await editor.waitFor({ state: "detached", timeout: 30000 });
  await mine.locator(".page h1").filter({ hasText: "Table rules" }).waitFor({ timeout: 30000 });
  await mine.locator("[data-step-opens]").click();
  await page.waitForSelector("[data-builder-screen]", { timeout: 30000 }).catch(() => assert.fail("a step of your page did not open the ship builder"));
  await go(page, "about-pack");
  await mine.locator("[data-page-remove]").click();
  await page.waitForFunction(() => !document.querySelector('[data-about-pick="campaign.yours"]') && document.querySelector("[data-about-pack]")?.getAttribute("data-about-pack") !== "campaign.yours", null, { timeout: 30000 });

  assert.deepEqual(errors, [], "no page errors");

  // Mission plans on a page (the `scenario` block): Starship to Mars keeps its introduction and adds a page of its
  // three plans. Each shows the colony planner's own answer and figures, and "Open the plan" is the planner's command.
  const dir = mkdtempSync(join(tmpdir(), "pack-pages-plans-"));
  const mars = ["spaceflight-parts", "starship-to-mars-craft", "starship-to-mars"];
  for (const p of mars) execFileSync(process.execPath, ["scripts/pack.mjs", "bundle", `store-packs/${p}`, join(dir, `${p}.json`)], { stdio: "pipe" });
  const page2 = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors2 = collectErrors(page2);
  await startAt(page2, server.base, "sol");
  await page2.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });
  await more(page2, "Campaign…");
  const od2 = page2.getByRole("dialog", { name: "Campaign" });
  for (const p of mars) {
    await od2.getByLabel("File", { exact: true }).setInputFiles(join(dir, `${p}.json`));
    await od2.locator("[data-opened='pack']").waitFor({ timeout: 60000 });
    await od2.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await od2.getByRole("button", { name: "Add it to this campaign" }).click();
    await od2.getByText(/^Added\./).waitFor({ timeout: 120000 });
  }
  await od2.getByRole("button", { name: "Close", exact: true }).click();
  await more(page2, "Start sheet");
  await page2.locator('[data-pack-about="fan.starship-to-mars"]').click();
  const about2 = page2.locator('[data-about-pack="fan.starship-to-mars"]');
  await about2.waitFor({ timeout: 30000 });
  assert.deepEqual(await about2.locator("[data-about-page]").evaluateAll((els) => els.map((e) => e.getAttribute("data-about-page"))), ["intro", "plans"], "its introduction, then its own page");
  await about2.locator('[data-about-page="plans"]').click();
  const plans = about2.locator('[data-block="scenario"]');
  await about2.locator("[data-plan-answer]").nth(2).waitFor({ timeout: 120000 });
  assert.equal(await plans.count(), 3);
  const first = about2.locator('[data-scenario="fan.first-people-on-mars"]');
  assert.equal(await first.locator("[data-plan-answer]").innerText(), "193 launches to put the first 12 people on Mars", "the planner's own answer");
  assert.equal(await first.locator("[data-plan-figure]").count(), 6);
  await about2.locator('[data-scenario="fan.first-base-on-the-moon"]').scrollIntoViewIfNeeded();
  if (screens) await page2.screenshot({ path: `${screens}/pack-pages-plans.png` });
  await about2.locator('[data-scenario="fan.growing-mars-base"] [data-plan-open]').click();
  await page2.locator("[data-scenario-answer]").waitFor({ timeout: 60000 });
  assert.match(await page2.locator("[data-scenario-answer]").innerText(), /^334 launches/, "Open the plan opens Mission scenarios on that plan");
  assert.deepEqual(errors2, [], "no page errors with the plans");
  await browser.close();
  console.log("pack-pages e2e: a shipped pack's introduction and a pack's own pages drawn; markup shown as words; a link leaves on the second press; a page opens a screen; a craft pressed early in the Shipyard stays open; a page of your own made by hand, saved, changed and taken out; three mission plans from the planner's own count");
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
