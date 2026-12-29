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
import { more, pinClock } from "./nav.mjs";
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

let failed = false;
try {
  const browser = pinClock(await chromium.launch());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = collectErrors(page);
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
  console.log("pack-pages e2e: a shipped pack's introduction and a pack's own pages drawn; markup shown as words; a link leaves on the second press; a page opens a screen; three mission plans from the planner's own count");
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
