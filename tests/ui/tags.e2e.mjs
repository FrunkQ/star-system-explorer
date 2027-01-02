// Tags on things (TG10), in a real browser against the built shell (scripts/build-shell.sh first).
// A tag is typed on a world's card on the Edit desk, in a group of its own, and a pack's labels stand beside it with
// why; it starts as known to the GM alone and can be told to everyone; one is held off and put back. "#" in Find offers
// the tags in use with their counts. A whole group is lit on the chart, each tag in its own colour with a key, on a
// ship as well as on worlds, and still in 3D. Your tags renames, colours, regroups and removes; an automatic tag made
// from a rule puts itself on what fits, and Undo takes it back. A pack of them can be saved.
// A tag carries a picture (TG16): added on the card, it stands on its chip, in the key and beside what is lit; a group's
// colour and picture are its tags' until one has its own; a player's screen has a tag's picture once it knows the tag.
// Usage: node tests/ui/tags.e2e.mjs [--screens DIR]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { desk, go, more, view } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 400 });
let failed = false;
let browser;
try {
  browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1, acceptDownloads: true })).newPage();
  const errors = collectErrors(page);
  await startAt(page, server.base, "sol");
  await page.waitForFunction(() => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash"), null, { timeout: 60000 });

  // A pack that labels worlds.
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles("packs/world-hooks/pack.json");
  await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Close", exact: true }).click();
  await desk(page, "Edit");

  // The real Solar System: its worlds have facts of their own for a pack's rules to read.
  await page.waitForSelector('svg .body[data-address$="body:mars"], svg .body[aria-label^="Mars"]', { timeout: 60000 });
  const bodies = await page.evaluate(() => [...document.querySelectorAll('svg .body[data-address*="body:"]')].map((b) => ({ a: b.getAttribute("data-address"), n: b.getAttribute("aria-label") })));
  const at = (n) => bodies.find((b) => b.n?.startsWith(n))?.a;
  const [w1, w2] = [at("Mars"), at("Jupiter")];
  assert.ok(w1 && w2, JSON.stringify(bodies));
  const tags = page.locator("[data-tags]");
  const put = async (words, group) => {
    if (!(await page.locator("[data-tag-new]").count())) await page.locator("[data-tag-add]").click();
    await page.locator("[data-tag-new]").fill(words);
    if (group) await page.locator("[data-tags] [data-tag-group]").fill(group);
    await page.locator("[data-tag-put]").click();
    await tags.locator(`[data-tag][data-by="gm"]`, { hasText: words }).waitFor({ timeout: 30000 });
  };

  // Typed on the card: it is on, in its own colour, and only the GM knows.
  await drive(page, "select", { address: w1 });
  await page.waitForSelector(`[data-tags="${w1}"]`, { timeout: 30000 });
  await put("Red Syndicate", "Owner");
  assert.match(await tags.locator('[data-by="gm"]').innerText(), /Red Syndicate\s*only you/);
  await shot(page, "1-card-adding");
  await page.locator("[data-tag-add]").click();
  await tags.locator('[data-by="gm"]').click();
  assert.equal(await page.locator('[data-tag-known="gm"]').getAttribute("aria-pressed"), "true");
  await page.locator('[data-tag-known="all"]').click();
  await page.waitForSelector('[data-tag-known="all"][aria-pressed="true"]', { timeout: 30000 });
  assert.doesNotMatch(await tags.locator('[data-by="gm"]').innerText(), /only you/);
  await shot(page, "2-card-who-knows");

  await drive(page, "select", { address: w2 });
  await page.waitForSelector(`[data-tags="${w2}"]`);
  await put("Blue Fleet", "Owner");

  // A flag for it, one press from its slip: it stands on the chip in place of the dot.
  const flag = async (n) => ({ name: `${n}.png`, mimeType: "image/png", buffer: Buffer.from((await page.evaluate((hue) => {
    const c = Object.assign(document.createElement("canvas"), { width: 90, height: 60 });
    const g = c.getContext("2d");
    g.fillStyle = `hsl(${hue} 65% 40%)`;
    g.fillRect(0, 0, 90, 60);
    g.strokeStyle = "#fff";
    g.lineWidth = 5;
    g.beginPath();
    g.arc(45, 30, 17, 0, 7);
    g.stroke();
    return c.toDataURL("image/png");
  }, n === "Blue" ? 215 : 8)).split(",")[1], "base64") });
  await tags.locator('[data-by="gm"]', { hasText: "Blue Fleet" }).click();
  const slip = page.locator("[data-tag-slip]");
  await slip.locator("[data-tag-image]").click();
  await slip.locator("[data-logo-file]").setInputFiles(await flag("Blue"));
  await tags.locator('[data-by="gm"] [data-tag-picture]').waitFor({ timeout: 30000 });
  await slip.locator("[data-tag-image]").click();
  await shot(page, "2c-card-with-a-flag");

  // A ship carries the same tag: put on from its own card.
  await drive(page, "add_construct", { at: at("Saturn") });
  const form = page.locator("[data-add-construct]");
  await form.locator('[data-construct-design="kittiwake"]').click({ timeout: 60000 });
  await form.locator("[data-construct-name]").fill("Lark");
  await form.locator("[data-construct-add]").click();
  await form.waitFor({ state: "hidden", timeout: 40000 });
  const ship = await page.waitForFunction(() => { const a = String(window.sse.where?.()?.record?.selected); return /construct|ship:/.test(a) && a; }, null, { timeout: 20000 }).then((h) => h.jsonValue());
  await page.waitForSelector(`[data-tags="${ship}"]`, { timeout: 30000 });
  await page.locator("[data-tag-new]").or(page.locator("[data-tag-add]")).first().waitFor();
  if (!(await page.locator("[data-tag-new]").count())) await page.locator("[data-tag-add]").click();
  await page.locator("[data-tag-offer]", { hasText: "Blue Fleet" }).click();
  await tags.locator('[data-by="gm"]', { hasText: "Blue Fleet" }).waitFor({ timeout: 30000 });
  await shot(page, "2b-ship-card");

  // A pack's label says why, is held off, and comes back.
  await drive(page, "select", { address: at("Venus") });
  await page.waitForSelector(`[data-tags="${at("Venus")}"] [data-by="rule"]`, { timeout: 30000 });
  // One stop for Tab, however many tags; the arrows go along them.
  assert.equal(await tags.locator('[role="toolbar"] button[tabindex="0"]').count(), 1);
  await tags.locator('[role="toolbar"] button').first().focus();
  await page.keyboard.press("End");
  assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-tag-add")), true);
  await page.keyboard.press("Home");
  const label = await tags.locator('[data-by="rule"]').first().getAttribute("data-tag");
  await tags.locator(`[data-tag="${label}"]`).click();
  assert.match(await page.locator("[data-tag-why]").innerText(), /World hooks.*Here, /s);
  await shot(page, "3-card-from-a-pack");
  await page.locator("[data-tag-off]").click();
  await page.locator(`[data-tag-back="${label}"]`).waitFor({ timeout: 30000 });
  assert.equal(await tags.locator(`[data-tag="${label}"]`).count(), 0);
  await page.locator(`[data-tag-back="${label}"]`).click();
  await tags.locator(`[data-tag="${label}"][data-by="rule"]`).waitFor({ timeout: 30000 });

  // Find: "#" offers what is in use with counts; a whole group is lit, each tag its own colour.
  await page.locator(".place [data-picker-chip]").click();
  await page.locator("[data-picker-find]").fill("#");
  assert.match(await page.locator('[data-picker-tag="#Owner/"]').innerText(), /Owner: all\s*3/);
  await shot(page, "4-find");
  await page.locator('[data-picker-tag="#Owner/"]').click();
  assert.equal(await page.locator("[data-picker-pop] .tree [data-pick]").count(), 3);
  await page.locator("[data-picker-light]").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const key = page.locator("[data-lit-key]");
  await key.waitFor();
  assert.match(await key.innerText(), /Owner.*Blue Fleet\s*2.*Red Syndicate\s*1/s);
  const glow = (a) => page.evaluate((x) => getComputedStyle(document.querySelector(`svg .body[data-address="${x}"]`)).filter, a);
  const [g1, g2] = [await glow(w1), await glow(w2)];
  assert.match(g1, /drop-shadow/);
  assert.match(g2, /drop-shadow/);
  assert.notEqual(g1, g2, "each owner in its own colour");
  assert.equal(await page.evaluate((x) => getComputedStyle(document.querySelector(`svg [data-ship="${x}"]`)).filter, ship), g2, "a ship is lit as its owner's worlds are");
  // Its flag is in the key and beside both things that carry it; the other owner has a dot.
  assert.equal(await key.locator("[data-tag-picture]").count(), 1);
  await page.waitForFunction(([a, b]) => [a, b].every((x) => document.querySelector(`[data-lit-flag="${x}"]`)?.style.display === ""), [w2, ship], { timeout: 30000 });
  assert.equal(await page.locator('[data-lit-flag]:not([data-lit-flag^="in:"]) [data-tag-picture]').count(), 2);
  await shot(page, "5-owners-lit");
  // The category keeps its names, then its colours, off the map, from the key; the flag stays.
  const beside = (a) => page.locator(`[data-lit-flag="${a}"]`);
  assert.match(await beside(w2).innerText(), /Blue Fleet/);
  await key.locator('[data-tag-mute="names"]').click();
  await page.waitForFunction((a) => document.querySelector(`[data-lit-flag="${a}"]`)?.textContent.trim() === "", w2, { timeout: 30000 });
  await key.locator('[data-tag-mute="colours"]').click();
  await page.waitForFunction((a) => getComputedStyle(document.querySelector(`svg .body[data-address="${a}"]`)).filter === "none", w2, { timeout: 30000 });
  assert.equal(await beside(w2).locator("[data-tag-picture]").count(), 1);
  assert.equal(await beside(w1).count(), 0, "a tag with no flag and no name says nothing");
  await shot(page, "5c-names-and-colours-muted");
  await key.locator('[data-tag-mute="colours"]').click();
  await key.locator('[data-tag-mute="names"]').click(); // at once: neither press is lost
  await page.waitForFunction((a) => getComputedStyle(document.querySelector(`svg .body[data-address="${a}"]`)).filter !== "none", w2, { timeout: 30000 });
  await page.waitForFunction((a) => /Crimson|Red/.test(document.querySelector(`[data-lit-flag="${a}"]`)?.textContent ?? ""), w1, { timeout: 30000 });
  // In 3D, on the same worlds' pins.
  await view(page, "View style", "3D");
  const pin = (a) => page.evaluate((x) => { const d = document.querySelector(`.pin[data-address="${x}"] .dot`); return d && getComputedStyle(d).boxShadow; }, a);
  await page.waitForFunction((x) => { const d = document.querySelector(`.pin[data-address="${x}"] .dot`); return d && getComputedStyle(d).boxShadow !== "none"; }, w2, { timeout: 60000 });
  assert.notEqual(await pin(w1), await pin(w2));
  await shot(page, "5b-owners-lit-3d");
  await view(page, "View style", "Chart");

  // Your tags: named, coloured, and removed from everything.
  await go(page, "tags");
  const mine = page.locator("[data-your-tags]");
  await mine.locator("[data-my-tag]").first().waitFor({ timeout: 30000 });
  assert.equal(await mine.locator("[data-my-tag]").count(), 2);
  const id = await mine.locator("[data-my-tag]").nth(1).getAttribute("data-my-tag");
  assert.match(id, /red-syndicate/);
  const row = mine.locator(`[data-my-tag="${id}"]`);
  await row.locator("[data-tag-name]").fill("Crimson Syndicate");
  await row.locator("[data-tag-name]").press("Tab");
  await page.waitForFunction(() => document.querySelector('[data-your-tags] [aria-label="Name of Crimson Syndicate"]'), null, { timeout: 30000 });
  await row.locator("[data-tag-colour]").evaluate((el) => ((el.value = "#00aa55"), el.dispatchEvent(new Event("change", { bubbles: true }))));
  await page.waitForFunction(() => document.querySelector('[data-your-tags] [aria-label="Colour of Crimson Syndicate"]')?.value === "#00aa55", null, { timeout: 30000 });

  // The whole group in white: a tag with a colour of its own keeps it, until told to use the group's.
  const change = (at, v) => at.evaluate((el, x) => ((el.value = x), el.dispatchEvent(new Event("change", { bubbles: true }))), v);
  const block = mine.locator('[data-tag-group-block="owner"]');
  const colourOf = (who, v) => page.waitForFunction(([w, x]) => document.querySelector(`[data-your-tags] [aria-label="Colour of ${w}"]`)?.value === x, [who, v], { timeout: 30000 });
  await change(block.locator('[data-tag-look="group:owner"] [data-tag-colour]'), "#ffffff");
  await colourOf("Owner", "#ffffff");
  await colourOf("Crimson Syndicate", "#00aa55");
  await row.locator("[data-tag-colour-back]").click();
  await colourOf("Crimson Syndicate", "#ffffff");
  await block.locator('[data-tag-look="group:owner"] [data-tag-image]').click();
  await block.locator("[data-logo-file]").setInputFiles(await flag("Red"));
  await row.locator("[data-tag-picture]").waitFor({ timeout: 30000 });
  await shot(page, "6a-a-group-and-its-tags");
  await block.locator('[data-tag-look="group:owner"] [data-tag-image]').click();

  // An automatic tag of the GM's own: it puts itself on what fits.
  await mine.locator("[data-rule-new]").click();
  await mine.locator("[data-rule-label]").fill("Heavy");
  await mine.locator("[data-condition-add]").click();
  await mine.locator("[data-condition-field]").fill("body.mass");
  await mine.locator("[data-condition-field]").press("Tab");
  await mine.locator("[data-condition-op]").selectOption("above");
  await mine.locator("[data-condition-value]").fill("5 Earths");
  await shot(page, "6-automatic");
  await mine.locator("[data-rule-save]").click();
  const own = mine.locator("[data-own-rule]");
  await own.waitFor({ timeout: 60000 });
  await page.waitForFunction(() => Number(document.querySelector("[data-own-rule] .n")?.textContent) > 0, null, { timeout: 60000 });
  await shot(page, "7-your-tags");
  const [file] = await Promise.all([page.waitForEvent("download"), mine.locator("[data-tags-share]").click()]);
  const pack = JSON.parse(readFileSync(await file.path(), "utf8"));
  assert.equal(pack.provides.other.tags.tags.length, 3);
  assert.equal(pack.provides.other.tag_rules.length, 1);
  await drive(page, "undo");
  await own.waitFor({ state: "detached", timeout: 60000 });
  assert.equal(await mine.locator("[data-my-tag]").count(), 2, "the tags put on by hand stay");

  await row.locator("[data-tag-remove]").click();
  await row.locator("[data-tag-remove]").click();
  await row.waitFor({ state: "detached", timeout: 30000 });

  // The mark goes when it is turned off, and what was removed is off the card.
  await go(page, "system");
  assert.match(await glow(w2), /drop-shadow/);
  assert.equal(await glow(w1), "none", "the removed tag marks nothing");
  await page.locator("[data-lit-off]").click();
  assert.equal(await glow(w2), "none");

  // A level up: the campaign's home system is lit for a world in it, on the map of systems.
  const systems = () => page.evaluate(() => (location.hash = "#chart/galaxy~systems"));
  // It shows that system from the first, never the one last looked at and then another under the hand.
  await page.evaluate(() => {
    window.__systems = new Set();
    new MutationObserver(() => document.querySelectorAll("svg [data-system]").forEach((x) => window.__systems.add(x.getAttribute("data-system")))).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  await systems();
  await page.locator("svg [data-system]").first().click({ timeout: 30000 });
  assert.deepEqual(await page.evaluate(() => [...window.__systems]), ["u:kestrel/sys:1"], "the map of systems opens on the campaign's own");
  await page.waitForSelector('svg .body[aria-label^="Tarn"]', { timeout: 30000 });
  await page.locator('svg .body[aria-label^="Tarn"] .hit').first().click();
  await page.waitForSelector("[data-tags] [data-tag-add], [data-tag-new]", { timeout: 30000 });
  if (!(await page.locator("[data-tag-new]").count())) await page.locator("[data-tag-add]").click();
  await page.locator("[data-tag-offer]", { hasText: "Blue Fleet" }).click();
  await tags.locator('[data-by="gm"]', { hasText: "Blue Fleet" }).waitFor({ timeout: 30000 });
  await drive(page, "light_tags", { group: "owner" });
  await systems();
  await page.waitForFunction(() => getComputedStyle(document.querySelector("svg [data-system] > :not(text, .stalk)") ?? document.body).filter.includes("drop-shadow"), null, { timeout: 30000 });
  await page.waitForFunction(() => [...document.querySelectorAll('[data-lit-flag^="in:"]')].some((e) => e.style.display === ""), null, { timeout: 30000 });
  await shot(page, "8-systems-lit");

  // With a role at the table, a tag can be told to that role alone; "Only you" takes every such word back.
  await go(page, "switchboard");
  await page.locator("[data-go-on-air]").click();
  await page.locator("[data-add-role]").click();
  await page.locator("[data-role-name]").fill("Navigator");
  await page.locator("[data-role-card='new'] form").evaluate((f) => f.requestSubmit());
  await page.locator("[data-role-layout-chip]", { hasText: /./ }).nth(1).waitFor({ timeout: 30000 });
  await go(page, "system");
  await desk(page, "Edit");
  await page.locator('svg .body[aria-label^="Tarn"] .hit').first().click();
  const blue = tags.locator('[data-by="gm"]', { hasText: "Blue Fleet" });
  await blue.click();
  const role = page.locator("[data-tag-role]", { hasText: "Navigator" });
  await role.waitFor({ timeout: 30000 });
  assert.equal(await role.getAttribute("aria-pressed"), "false");
  await role.click();
  await tags.locator('[data-tag-role][aria-pressed="true"]').waitFor({ timeout: 30000 });
  // The tag's own words come with the tags' read, which can land after the roles' (CI, 2 Jan 2027).
  await blue.filter({ hasText: /Blue Fleet\s*some players/ }).waitFor({ timeout: 30000 });
  assert.equal(await page.locator('[data-tag-known="gm"]').getAttribute("aria-pressed"), "false");
  await shot(page, "9-one-role");
  await page.locator('[data-tag-known="gm"]').click();
  await tags.locator('[data-tag-role][aria-pressed="false"]').waitFor({ timeout: 30000 });
  await blue.filter({ hasText: /Blue Fleet\s*only you/ }).waitFor({ timeout: 30000 });

  // A player's screen: nothing of the tag until it is told, then its name with its flag.
  await go(page, "switchboard");
  const link = await page.locator("[data-players-link]").first().getAttribute("data-players-link");
  const player = await page.context().newPage();
  await player.addInitScript(() => {
    window.__heard = [];
    const Room = BroadcastChannel.prototype.addEventListener;
    BroadcastChannel.prototype.addEventListener = function (t, f, ...o) {
      if (t === "message") Room.call(this, t, (e) => window.__heard.push(e.data?.t));
      return Room.call(this, t, f, ...o);
    };
  });
  await player.goto(link);
  await player.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  assert.ok(!(await player.evaluate(() => window.__heard)).includes("pictures"), "no picture goes before the tag is known");
  await go(page, "system");
  await page.locator('svg .body[aria-label^="Tarn"] .hit').first().click();
  if (!(await page.locator('[data-tag-known="all"]').count())) await blue.click();
  await page.locator('[data-tag-known="all"]').click();
  await player.waitForFunction(() => window.__heard.includes("pictures"), null, { timeout: 30000 });
  await player.getByRole("button", { name: /Tarn/ }).first().click().catch(() => {});
  await shot(player, "10-a-player");
  await player.locator('ul.tags li', { hasText: "Blue Fleet" }).locator("[data-tag-picture]").waitFor({ timeout: 30000 });
  // Muted names: the flag alone, there too.
  await drive(page, "light_tags", { group: "owner" });
  await page.locator('[data-lit-key] [data-tag-mute="names"]').click();
  await player.waitForFunction(() => [...document.querySelectorAll("ul.tags li")].some((l) => l.querySelector("[data-tag-picture]") && !l.textContent.trim()), null, { timeout: 30000 });
  await shot(player, "11-a-player-names-muted");
  // The group unticked for this world: it is on no card, no map and no player's screen; ticked again, it is back.
  await go(page, "tags");
  await page.locator('[data-your-tags] [data-tag-group-on="owner"]').click();
  await player.waitForFunction(() => !document.querySelector("ul.tags [data-tag-picture]"), null, { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('[data-tag-group-block="owner"]') && !document.querySelector('[data-light-group="owner"]'), null, { timeout: 30000 });
  await shot(page, "12-a-group-turned-off");
  await go(page, "system");
  assert.equal(await page.locator("[data-lit-key]").count(), 0);
  await page.locator('svg .body[aria-label^="Tarn"] .hit').first().click();
  await page.locator("[data-tags]").first().waitFor({ timeout: 30000 });
  assert.equal(await tags.locator("[data-tag]", { hasText: "Blue Fleet" }).count(), 0);
  await go(page, "tags");
  await page.locator('[data-your-tags] [data-tag-group-on="owner"]').click();
  await player.waitForFunction(() => document.querySelector("ul.tags [data-tag-picture]"), null, { timeout: 30000 });
  await player.close();
  assert.deepEqual(errors, []);
  console.log("tags e2e: a tag typed, told to everyone or to one role, and taken off; a pack's label with why, held off and put back; found by #; a group lit in each tag's colour; renamed, coloured and removed in Your tags; an automatic tag made and undone; saved as a pack");
} catch (e) {
  failed = true;
  console.error(e);
  console.error("card says:", await browser?.contexts()[0]?.pages()[0]?.locator("[data-tags], [data-tags-why]").allInnerTexts().catch(() => ""));
  const p = browser?.contexts()[0]?.pages()[0];
  if (screens && p) await p.screenshot({ path: `${screens}/failed.png` });
} finally {
  await browser?.close();
  await server.close?.();
}
process.exit(failed ? 1 : 0);
