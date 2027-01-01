// The Atlas (track AT, AT2), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/atlas.e2e.mjs [--screens <dir>]
// "Atlas" on the rail opens the system as a book: contents down the left, the page, and step by the buttons, the
// arrow keys alone, or a link on the page. Seen by builds the book from that audience's own scene, so the table's
// book has no more pages than the GM's and its figures are its own. Reading the Atlas never changes the state hash.
// On a phone the contents fold into a button and nothing runs off the side. Both chart modes.
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter } from "./harness.mjs";

const { screens, args } = cli();
const pdfs = args.indexOf("--pdfs") >= 0 ? args.splice(args.indexOf("--pdfs"), 2)[1] : screens;
const server = await serve();
const root = server.base;
const shot = shooter(screens, { settle: 300 });
const ready = (page) => page.waitForFunction(() => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash"), null, { timeout: 30000 });
const hashOf = (page) => page.locator("[data-state-hash]").first().getAttribute("data-state-hash");
const title = (page) => page.locator("[data-atlas-page] h1").innerText();

try {
  const browser = await chromium.launch();
  const errors = [];
  const gmContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1, acceptDownloads: true });
  await gmContext.grantPermissions(["clipboard-read", "clipboard-write"]);
  const gm = await gmContext.newPage();
  collectErrors(gm, errors);
  await gm.goto(root + "#chart");
  await ready(gm);
  const hash0 = await hashOf(gm);

  await go(gm, "atlas");
  const atlas = gm.getByRole("region", { name: "Atlas" });
  await atlas.locator("[data-atlas-page]").waitFor({ timeout: 15000 });
  assert.equal(await title(gm), "Kestrel", "the system opens on its own page");
  const contents = atlas.getByRole("navigation", { name: "Contents" });
  const gmPages = await contents.locator("li").count();
  assert.ok(gmPages >= 4, `the GM's book has the system, its worlds and moons (${gmPages} pages)`);
  // Each block is a direct child of the page marked for the look transitions (AT15a seam).
  assert.ok((await gm.locator("[data-atlas-page] > [data-deliver-item]").count()) >= 2);
  await shot(gm, "atlas-system-desk");
  // The plate names every world, and no name is drawn over another (report 1566).
  const over = await gm.locator("[data-atlas-page] [data-plate]").first().evaluate((svg) => {
    const b = [...svg.querySelectorAll("text")].map((t) => ({ name: t.textContent, r: t.getBoundingClientRect() }));
    return { names: b.length, over: b.flatMap((a, i) => b.slice(i + 1).filter((c) => a.r.right > c.r.left && c.r.right > a.r.left && a.r.bottom > c.r.top && c.r.bottom > a.r.top).map((c) => `${a.name} over ${c.name}`)) };
  });
  assert.ok(over.names > 0 && !over.over.length, `the plate's names stand clear of each other: ${JSON.stringify(over)}`);

  // A link on the page goes to that page; the arrow keys step the book.
  await atlas.locator("[data-atlas-page] table .link", { hasText: "Tarn" }).first().click();
  await gm.waitForFunction(() => document.querySelector("[data-atlas-page] h1")?.textContent === "Tarn");
  assert.equal(await contents.locator('[aria-current="page"]').innerText().then((t) => t.split("\n")[0]), "Tarn");
  assert.match(await atlas.locator("[data-atlas-page]").innerText(), /\d AU/, "an orbit is said with its unit");
  await shot(gm, "atlas-tarn-gm-desk");
  // The Survey atlas is paper: a step curls the page (AT15a, 14A note 5). The old page peels over the new one as an
  // inert copy, and the copy goes when the turn ends.
  const live = "[data-atlas-page]:not([inert]):not([inert] *)";
  const settled = () => gm.waitForFunction(() => !document.querySelector("[data-atlas-page][inert], [inert] [data-atlas-page]"), null, { timeout: 5000 });
  assert.equal(await gm.locator(".sheet[data-turn]").getAttribute("data-turn"), "curl", "a paper edition turns by curling");
  await gm.keyboard.press("ArrowRight");
  await gm.waitForFunction(() => document.querySelector("[data-atlas-page][inert], [inert] [data-atlas-page]"), null, { timeout: 2000 });
  await shot(gm, "atlas-page-curl-desk");
  await settled();
  assert.notEqual(await gm.locator(`${live} h1`).innerText(), "Tarn");
  await gm.keyboard.press("ArrowLeft");
  await settled();
  assert.equal(await gm.locator(`${live} h1`).innerText(), "Tarn");
  assert.equal(await gm.evaluate(() => document.activeElement?.closest("[data-atlas-page]") !== null), true, "focus follows the page");

  // The Edition switch (the GM's own, for browsing) re-dresses the same page in place: words and look change, figures do not.
  // A figure's own words, without its note mark (AT8: the Survey atlas marks figures, the Guide and Company do not).
  const figText = (loc) => loc.evaluateAll((els) => els.map((e) => { const c = e.cloneNode(true); c.querySelectorAll("sup").forEach((x) => x.remove()); return c.textContent.trim(); }));
  const figures = () => figText(gm.locator(`${live} .fig`));
  const surveyFigs = await figures();
  assert.ok(!surveyFigs.some((f) => /^about /.test(f)), "a book does not say about (Alex, 1 Jan 2027)");

  // AT8: every number keeps its Why. The Survey atlas marks each figure and ends the page with "How we know", a note
  // for every mark; pressing a figure opens its Why, starting with how it is known.
  const marks = await gm.locator(`${live} sup.mark`).count();
  assert.ok(marks > 0, "the Survey atlas marks its figures");
  assert.equal(await gm.locator(`${live} [data-atlas-sources] li`).count(), marks, "every marked figure has a note");
  assert.match(await gm.locator(`${live} [data-atlas-sources]`).innerText(), /How we know/i);
  await gm.locator(`${live} .figbtn`).first().click();
  const why = gm.locator(`${live} [data-atlas-why]`);
  await why.waitFor({ timeout: 5000 });
  assert.match(await why.innerText(), /How we know (Worked out from the physics|Set by the GM|Resolved for this universe|From a catalogue|From a sample)\./, "the GM's Why says where the value came from");
  await shot(gm, "atlas-why-desk");
  await gm.locator(`${live} .figbtn`).first().click();
  assert.equal(await why.count(), 0, "a second press closes it");

  // AT10: the GM's own copy. What the table has not been told is in pencil (dotted, quieter), with one line saying so.
  await gm.locator(`${live} [data-pencil]`).first().waitFor({ timeout: 10000 });
  assert.ok((await gm.locator(`${live} .row[data-pencil]`).count()) > 0, "the GM's copy pencils what the table has not been told");
  assert.ok((await gm.locator(`${live} .row:not([data-pencil]) .fig`).count()) > 0, "and keeps in ink what the table knows");
  assert.match(await gm.locator(`${live} .pencilnote`).innerText(), /In pencil/);
  const pencilStyle = await gm.locator(`${live} .row[data-pencil] dd`).first().evaluate((e) => getComputedStyle(e).textDecorationStyle);
  assert.equal(pencilStyle, "dotted", "pencil is a dotted underline");
  const edition = atlas.getByRole("group", { name: "Edition" });
  await edition.getByRole("button", { name: "The Guide" }).click();
  await gm.waitForFunction(() => document.querySelector("[data-atlas-edition]")?.getAttribute("data-atlas-edition") === "sse.edition.guide");
  // AT7: the Guide is a gadget. Opening it shows the cover every time; one press goes past it.
  const cover = gm.locator("[data-atlas-cover]");
  await cover.waitFor();
  assert.match(await cover.innerText(), /DON'T PANIC/);
  assert.match(await cover.innerText(), /The Guide to the Kestrel system/);
  assert.match(await cover.innerText(), /Megadodo Publications/i, "the Guide's own publisher (Alex, 25 Nov)");
  assert.equal(await gm.evaluate(() => document.activeElement?.hasAttribute("data-atlas-cover")), true, "the cover takes focus, so Enter opens it");
  // One-liners at the top and bottom of the gadget's screen (Alex, 25 Nov): on the cover, waiting lines.
  const banner = (at) => gm.locator(`[data-atlas-banner="${at}"]`).innerText();
  const coverLines = [await banner("top"), await banner("bottom")];
  assert.notEqual(coverLines[0], coverLines[1], "two different lines");
  await shot(gm, "atlas-guide-cover-desk");
  await gm.keyboard.press("Enter");
  await gm.locator("[data-atlas-page]").waitFor();
  assert.equal(await title(gm), "Tarn", "the same page");
  const pageLines = [await banner("top"), await banner("bottom")];
  assert.notDeepEqual(pageLines, coverLines, "a world's lines, not the waiting screen's");
  // Margin notes: at most two, signed, the same ones each time, and the line saying they are opinions.
  const notes = gm.locator("[data-margin-note]");
  const noteIds = await notes.evaluateAll((ns) => ns.map((n) => n.getAttribute("data-margin-note")));
  assert.ok(noteIds.length >= 1 && noteIds.length <= 2, `one or two margin notes (${noteIds})`);
  assert.match(await notes.first().innerText(), /The Guide says/i);
  assert.match(await atlas.locator("[data-atlas-page]").innerText(), /opinions and are not facts/);
  // The verdict stamp is read off facts and opens to say which.
  const verdict = gm.locator("[data-verdict]");
  assert.match(await verdict.locator("summary").innerText(), /VERDICT: MOSTLY SURVIVABLE/i);
  await verdict.locator("summary").click();
  assert.match(await verdict.innerText(), /1\.3 bar/);
  // The keys: Next steps the book with a stepped wipe; the cover key brings the cover back; Back returns.
  const keys = atlas.getByRole("group", { name: "Keys" });
  await keys.getByRole("button", { name: "Next ›" }).click();
  await gm.waitForFunction(() => document.querySelector("[data-atlas-page] h1")?.textContent !== "Tarn");
  await keys.getByRole("button", { name: "‹ Back" }).click();
  await gm.waitForFunction(() => document.querySelector("[data-atlas-page] h1")?.textContent === "Tarn");
  assert.deepEqual(await notes.evaluateAll((ns) => ns.map((n) => n.getAttribute("data-margin-note"))), noteIds, "the same notes on the same page");
  await keys.getByRole("button", { name: "DON'T PANIC" }).click();
  await cover.waitFor();
  await cover.click();
  await gm.locator("[data-atlas-page]").waitFor();
  assert.match(await atlas.locator("[data-atlas-page]").innerText(), /Heft/i, "the Guide's own words");
  assert.deepEqual(await figures(), surveyFigs, "switching edition changes no figure");
  await shot(gm, "atlas-guide-desk");
  assert.equal(await gm.locator("[data-letterhead]").count(), 0, "the Guide has no letterhead");
  await edition.getByRole("button", { name: "Company" }).click();
  await gm.waitForFunction(() => document.querySelector("[data-atlas-edition]")?.getAttribute("data-atlas-edition") === "sse.edition.company");
  assert.deepEqual(await figures(), surveyFigs);
  // AT6: the Company's paper. With no brand, the placeholder logo drawn in text; a built-in logo replaces it.
  const lh = gm.locator("[data-letterhead]");
  await lh.waitFor();
  const art = await lh.locator("pre").innerText();
  assert.match(art, /IIIII\s+SSSS\s+OOO/, "the fallback name's initials, drawn with themselves");
  assert.match(await lh.innerText(), /COMPANY CONFIDENTIAL/);
  assert.match(await lh.innerText(), /CLEARANCE: GM EYES ONLY/);
  await shot(gm, "atlas-company-desk");
  const paperPick = atlas.getByRole("combobox", { name: "Letterhead" });
  await paperPick.selectOption("kelido");
  await lh.getByRole("img", { name: "Kelido" }).waitFor();
  assert.equal(await lh.locator("pre").count(), 0, "a logo replaces the drawn one");
  assert.match(await lh.innerText(), /KEL-KES-02\/TARN/);
  await shot(gm, "atlas-company-logo-desk");
  // AT17: the GM's own logo. Uploaded here, it is kept with the universe, named, and offered in the list.
  const big = await gm.evaluate(async () => { const c = document.createElement("canvas"); c.width = 1200; c.height = 600; const g = c.getContext("2d"); g.fillStyle = "#a3281f"; g.fillRect(100, 100, 1000, 400); return c.toDataURL("image/png").split(",")[1]; });
  await atlas.locator("[data-logo-file]").setInputFiles({ name: "red-star_freight.png", mimeType: "image/png", buffer: Buffer.from(big, "base64") });
  const mine = lh.getByRole("img", { name: "Red star freight" });
  await mine.waitFor();
  assert.deepEqual(await mine.evaluate(async (i) => (await i.decode(), [i.naturalWidth, i.naturalHeight])), [400, 200], "drawn down to fit a brand");
  await atlas.locator("[data-logo-name]").fill("Red Star Freight Co");
  await atlas.locator("[data-logo-name]").press("Enter");
  await lh.getByRole("img", { name: "Red Star Freight Co" }).waitFor();
  await shot(gm, "atlas-company-own-logo-desk");
  await atlas.locator("[data-logo-file]").setInputFiles({ name: "not-a-picture.png", mimeType: "image/png", buffer: Buffer.from("hello") });
  await atlas.getByRole("alert").filter({ hasText: "could not be used as a logo" }).waitFor();
  await paperPick.selectOption("sse");
  await paperPick.selectOption({ label: "Red Star Freight Co" });
  await lh.getByRole("img", { name: "Red Star Freight Co" }).waitFor();
  assert.match(await gm.evaluate(() => new Promise((ok) => { const r = indexedDB.open("sse-media"); r.onsuccess = () => { const q = r.result.transaction("photographs").objectStore("photographs").getAll(); q.onsuccess = () => (r.result.close(), ok(q.result.filter((a) => a.kind === "logo").map((a) => a.name).join())); }; })), /^Red Star Freight Co$/, "kept in the universe's own store");
  await atlas.getByRole("button", { name: /^Remove Red Star/ }).click();
  await lh.locator("pre").waitFor();
  await paperPick.selectOption("kelido");
  await paperPick.selectOption("");
  assert.equal(await lh.locator("pre").innerText(), art, "the same name draws the same art again");

  // Print under the view (AT4). The browser's print is stood in for: it keeps what would print (the print-only pages
  // and the sheet size) and says printing began. Each edition prints in its own words; Save ink prints a dark look light.
  await gm.evaluate(() => {
    window.__prints = [];
    window.print = () => {
      const node = document.querySelector(".atlas-print:not([data-kept-print])");
      const size = document.querySelector("style[data-atlas-page-size]:not([data-kept-print])");
      window.__prints.push({ pages: Number(node?.getAttribute("data-atlas-print") ?? 0), size: size?.textContent ?? "" });
      document.querySelectorAll("[data-kept-print]").forEach((n) => n.remove());
      for (const n of [node, size]) if (n) document.body.appendChild(Object.assign(n.cloneNode(true), {})).setAttribute("data-kept-print", "");
      window.dispatchEvent(new Event("beforeprint"));
    };
  });
  const prints = () => gm.evaluate(() => window.__prints);
  const pdf = async (n) => {
    if (!pdfs) return;
    mkdirSync(pdfs, { recursive: true });
    await gm.evaluate(() => {
      const kept = [...document.querySelectorAll("[data-kept-print]")];
      for (const k of kept) if (k.tagName === "STYLE") document.head.appendChild(k);
    });
    await gm.emulateMedia({ media: "print" });
    await gm.pdf({ path: `${pdfs}/${n}.pdf`, preferCSSPageSize: true, printBackground: true });
    await gm.emulateMedia({ media: "screen" });
  };
  for (const [name, id] of [["Survey atlas", "survey"], ["The Guide", "guide"], ["Company", "company"], ["Scientific", "scientific"], ["Real estate", "estate"]]) {
    await edition.getByRole("button", { name }).click();
    await gm.waitForFunction((x) => document.querySelector("[data-atlas-edition]")?.getAttribute("data-atlas-edition") === x, `sse.edition.${id}`);
    if (await gm.locator("[data-atlas-cover]").count()) await gm.locator("[data-atlas-cover]").click();
    // AT17: Scientific adds lines and Real estate leaves gaps out, so each is held to its own page on screen; that no
    // edition changes a figure is held line by line in ui-contract/test/atlas-reports.test.ts.
    const own = id === "scientific" || id === "estate" ? await figText(atlas.locator(`${live} .fig`)) : surveyFigs;
    assert.ok(own.length > 0, `${name}: the page has figures`);
    if (own !== surveyFigs) await shot(gm, `atlas-${id}-desk`);
    const n = (await prints()).length + 1;
    await atlas.getByRole("button", { name: "Print this page" }).click();
    await gm.waitForFunction((x) => window.__prints.length === x, n);
    const kept = await gm.locator(".atlas-print[data-kept-print] [data-atlas-page] h1").allInnerTexts();
    assert.deepEqual(kept, ["Tarn"], `${name}: this page prints, and only it`);
    const keptFigs = await figText(gm.locator(".atlas-print[data-kept-print] [data-atlas-page] .fig"));
    if (id === "survey") assert.ok((await gm.locator(".atlas-print[data-kept-print] [data-atlas-sources] li").count()) > 0, "the printed Survey page carries How we know");
    assert.ok((await gm.locator(".atlas-print[data-kept-print] [data-pencil]").count()) > 0, `${name}: the GM's printed copy keeps its pencil`);
    if (id === "company") assert.ok((await gm.locator(".atlas-print[data-kept-print] [data-atlas-source]").count()) > 0, "the printed Company page has its Source lines");
    assert.deepEqual(keptFigs, own, `${name}: the printed figures are the page's own`);
    await pdf(`atlas-tarn-${id}`);
  }
  await edition.getByRole("button", { name: "Company" }).click();
  await gm.waitForFunction(() => document.querySelector("[data-atlas-edition]")?.getAttribute("data-atlas-edition") === "sse.edition.company");
  assert.equal(await gm.locator(".atlas-print:not([data-kept-print])").count(), 0, "the print pages go once printing is over");
  // Print… (14A note 7): the print view shows every page as a small sheet with a tick box, all ticked; quick picks,
  // a running count, Ink and Paper. The whole atlas on Letter, then black and white, then one chapter.
  await atlas.getByRole("button", { name: "Print…" }).click();
  const view = gm.getByRole("dialog", { name: "Print" });
  await view.waitFor();
  const ticks = view.getByRole("checkbox");
  assert.equal(await ticks.count(), gmPages, "the print view shows every page of the book");
  const count = view.locator("[data-print-count]");
  assert.match(await count.innerText(), new RegExp(`^${gmPages} of ${gmPages} pages, \\d+ sheets?$`), "the count says pages and sheets");
  await view.getByRole("group", { name: "Paper" }).getByRole("button", { name: "Letter" }).click();
  await shot(gm, "atlas-print-view-desk");
  await view.getByRole("button", { name: "Print", exact: true }).click();
  await gm.waitForFunction(() => window.__prints.length === 6);
  const whole = (await prints())[5];
  assert.equal(whole.pages, gmPages, "the whole atlas prints every page in the book");
  assert.match(whole.size, /size: letter/);
  await pdf("atlas-whole-company");
  // None, then two pages by hand; black and white redraws the sheets and prints in one ink.
  await atlas.getByRole("button", { name: "Print…" }).click();
  await view.getByRole("button", { name: "None" }).click();
  assert.match(await count.innerText(), new RegExp(`^0 of ${gmPages} pages, 0 sheets$`));
  assert.ok(await view.getByRole("button", { name: "Print", exact: true }).isDisabled(), "nothing ticked, nothing to print");
  await ticks.nth(0).check();
  await ticks.nth(1).check();
  assert.match(await count.innerText(), new RegExp(`^2 of ${gmPages} pages, \\d+ sheets?$`));
  await view.getByRole("group", { name: "Ink" }).getByRole("button", { name: "Black and white" }).click();
  assert.ok((await view.locator(".ink-bw").count()) === gmPages, "the thumbnails redraw in black and white");
  await shot(gm, "atlas-print-view-bw-desk");
  await view.getByRole("button", { name: "Print", exact: true }).click();
  await gm.waitForFunction(() => window.__prints.length === 7);
  assert.equal((await prints())[6].pages, 2, "only the ticked pages print");
  assert.equal(await gm.locator(".atlas-print[data-kept-print]").getAttribute("data-atlas-ink"), "bw", "black and white prints in one ink");
  await pdf("atlas-two-company-bw");
  // Only the page I was on.
  await atlas.getByRole("button", { name: "Print…" }).click();
  await view.getByRole("button", { name: "Only the page I was on" }).click();
  assert.match(await count.innerText(), new RegExp(`^1 of ${gmPages} pages, \\d+ sheets?$`));
  await view.getByRole("group", { name: "Ink" }).getByRole("button", { name: "As shown" }).click();
  await view.getByRole("button", { name: "Close" }).click();
  await view.waitFor({ state: "detached" });
  // When printing cannot start, the Atlas says so in a sentence.
  await gm.evaluate(() => (window.print = () => {}));
  await atlas.getByRole("button", { name: "Print this page" }).click();
  await atlas.getByRole("status").filter({ hasText: "Printing did not start" }).waitFor();
  // Copy as text and Save as a web page carry the same words and figures.
  await atlas.getByRole("button", { name: "Print…" }).click();
  await view.getByRole("button", { name: "Only the page I was on" }).click();
  await view.getByRole("button", { name: "Copy as Markdown" }).click();
  await atlas.getByRole("status").filter({ hasText: "Copied as Markdown" }).waitFor();
  const md = await gm.evaluate(() => navigator.clipboard.readText());
  assert.match(md, /^# Tarn$/m);
  assert.match(md, /COMPANY CONFIDENTIAL/, "the copy carries the letterhead");
  for (const f of surveyFigs) assert.ok(md.includes(f), `the copy says ${f}`);
  await atlas.getByRole("button", { name: "Print…" }).click();
  await view.getByRole("button", { name: "Only the page I was on" }).click();
  const [download] = await Promise.all([gm.waitForEvent("download"), view.getByRole("button", { name: "Save as a web page" }).click()]);
  assert.match(download.suggestedFilename(), /^Company - Tarn\.html$/);
  if (pdfs) await download.saveAs(`${pdfs}/atlas-tarn-company.html`);
  await gm.evaluate(() => document.querySelectorAll("[data-kept-print]").forEach((n) => n.remove()));

  // Seen by the table: their own book, never larger than the GM's, with gaps said in plain words.
  await atlas.getByRole("group", { name: "Seen by" }).getByRole("button", { name: "Everyone" }).click();
  await gm.waitForFunction(() => document.querySelector("[data-atlas-audience]")?.getAttribute("data-atlas-audience") === "everyone", null, { timeout: 10000 });
  assert.equal(await gm.locator("[data-atlas-page] [data-pencil], [data-atlas-page] .pencilnote").count(), 0, "pencil is never on the table's copy");
  const tablePages = await contents.locator("li").count();
  assert.ok(tablePages <= gmPages, "the table's book has no page the GM's lacks");
  assert.ok((await gm.locator("[data-atlas-page] .bar").count()) > 0, "the Company edition bars what the table has not learnt");
  // AT8: where the table knows a figure, its Source line says how the table knows; it never says how the GM does.
  const tableFigs = await gm.locator(`${live} .figbtn`).count();
  assert.equal(await gm.locator(`${live} [data-atlas-source]`).count() > 0, tableFigs > 0, "a Source line exactly where the table has figures");
  for (const t of await gm.locator(`${live} [data-atlas-source]`).allInnerTexts()) assert.match(t, /^Source: .*given to the table/i, "the table's Source line says how the table knows");
  await shot(gm, "atlas-table-company-desk");
  await edition.getByRole("button", { name: "Survey atlas" }).click();
  await shot(gm, "atlas-table-desk");

  await more(gm, /Night chart/);
  await shot(gm, "atlas-night-desk");
  assert.equal(await hashOf(gm), hash0, "reading the Atlas never changes the universe's state");

  // Phone: the contents fold into a button; the page and the step fit the width.
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: screens ? 3 : 1, hasTouch: true, isMobile: true })).newPage();
  collectErrors(phone, errors);
  await phone.goto(root + "#chart");
  await ready(phone);
  await go(phone, "atlas");
  const pa = phone.getByRole("region", { name: "Atlas" });
  await pa.locator("[data-atlas-page]").waitFor({ timeout: 15000 });
  assert.equal(await pa.getByRole("navigation", { name: "Contents" }).isVisible(), false, "the contents are folded");
  const fold = pa.getByRole("button", { name: "Contents" });
  await fold.click();
  assert.equal(await pa.getByRole("navigation", { name: "Contents" }).isVisible(), true);
  await shot(phone, "atlas-contents-phone");
  await pa.getByRole("navigation", { name: "Contents" }).locator("li button").nth(1).click();
  assert.equal(await pa.getByRole("navigation", { name: "Contents" }).isVisible(), false, "choosing a page folds them again");
  const wide = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(wide <= 1, `nothing runs off the side (${wide}px)`);
  await shot(phone, "atlas-page-phone");
  // The Guide on a phone: the cover, then the page with its keys, nothing off the side.
  await pa.getByRole("group", { name: "Edition" }).getByRole("button", { name: "The Guide" }).click();
  await phone.locator("[data-atlas-cover]").waitFor();
  await shot(phone, "atlas-guide-cover-phone");
  await phone.locator("[data-atlas-cover]").click();
  await phone.locator("[data-atlas-page]").waitFor();
  const wideGuide = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(wideGuide <= 1, `the Guide fits the phone (${wideGuide}px)`);
  await shot(phone, "atlas-guide-phone");
  // AT17: the Scientific and Real estate books fit a phone too.
  for (const [name, id] of [["Scientific", "scientific"], ["Real estate", "estate"]]) {
    await pa.getByRole("group", { name: "Edition" }).getByRole("button", { name }).click();
    await phone.waitForFunction((x) => document.querySelector("[data-atlas-edition]")?.getAttribute("data-atlas-edition") === x, `sse.edition.${id}`);
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 1, `${name} fits the phone (${over}px)`);
    const bar = await pa.getByRole("group", { name: "Edition" }).evaluate((e) => Math.ceil(e.getBoundingClientRect().right) - window.innerWidth);
    assert.ok(bar <= 0, `all five editions are on the phone's screen (${bar}px)`);
    await shot(phone, `atlas-${id}-phone`);
  }

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("atlas e2e: ok");
} finally {
  server.kill();
}
