// The campaign file holds the whole campaign (launch review 3.6; Alex, 7 Dec 2026: "yes to your recs"), in a real
// browser against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/campaign-file.e2e.mjs [chromium]
// Before: the seat plan was saved nowhere, photographs lived only in the browser, everything made on the device went
// into every campaign's file, a downloaded file named its packs instead of carrying them, and the set-aside campaign's
// "Download it" wrote a file with none of its events. Here a campaign gets an id; a role, a photograph, a made lens and a
// free pack all go into its downloaded file (packs whole); another browser opens it with all of them; another campaign's
// lens stays out; and the rescue file of a set-aside campaign carries its events and packs.
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { desk, go, more } from "./nav.mjs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const port = 9900 + Math.floor(Math.random() * 90);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));
const paper = readFileSync("packages/ui-contract/test/fixtures/paper.pack.json");
const paperId = JSON.parse(paper.toString("utf8")).id;
const mine = { schema: "sse.lens/1", id: "mine.file-check", name: "File check", origin: "mine" };
const theirs = { schema: "sse.lens/1", id: "mine.other-campaign", name: "Other campaign's", origin: "mine" };
const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("sse4.campaign") ?? "null"));
const ready = (page) => page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
const hashOf = (page) => page.locator("[data-state-hash]").getAttribute("data-state-hash");
const photosIn = (page, campaign) =>
  page.evaluate(
    (c) =>
      new Promise((resolve) => {
        const r = indexedDB.open("sse-media", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("photographs", { keyPath: "id" });
        r.onsuccess = () => {
          const q = r.result.transaction("photographs", "readonly").objectStore("photographs").getAll();
          q.onsuccess = () => resolve(q.result.filter((a) => (a.kind ?? "photo") === "photo" && a.campaign === c).length);
          q.onerror = () => resolve(-1);
        };
        r.onerror = () => resolve(-1);
      }),
    campaign,
  );
async function openSwitchboard(page) {
  await desk(page, "Play");
  const popup = page.context().waitForEvent("page", { timeout: 3000 }).catch(() => null);
  const share = page.getByRole("button", { name: "Share with players" });
  await share.or(page.locator("[data-on-air]")).first().waitFor({ timeout: 20000 });
  if (await share.count()) await share.click();
  (await popup)?.close();
  await page.locator("[data-on-air]").first().click({ timeout: 20000 }).catch(async (e) => { await page.screenshot({ path: "/tmp/cf-fail.png" }); throw e; });
  await page.locator("[data-switchboard]").waitFor();
}

try {
  const browser = await chromium.launch();
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const gm = await ctx.newPage();
  gm.on("pageerror", (e) => errors.push(`gm: ${e.message}`));
  await gm.goto(`${base}#chart`);
  await ready(gm);

  // The campaign has an id of its own, kept in its save.
  await gm.waitForFunction(() => !!JSON.parse(localStorage.getItem("sse4.campaign") ?? "null")?.state_hash, null, { timeout: 20000 });
  const id = (await kept(gm))?.campaign?.id;
  assert.match(String(id), /^c-[0-9a-f-]{36}$/, `the campaign has a random id: ${id}`);

  // A lens made in this campaign, and one kept for another campaign on the same device.
  await gm.evaluate(([c, a, b]) => {
    localStorage.setItem(`sse4.made.${c}.lenses`, JSON.stringify([a]));
    localStorage.setItem("sse4.made.c-00000000-0000-0000-0000-000000000000.lenses", JSON.stringify([b]));
  }, [id, mine, theirs]);
  await gm.reload();
  await ready(gm);
  await gm.waitForFunction(() => !!JSON.parse(localStorage.getItem("sse4.campaign") ?? "null")?.workspace?.made?.lenses, null, { timeout: 20000 });
  assert.deepEqual((await kept(gm)).workspace.made.lenses.map((l) => l.id), [mine.id], "only this campaign's lens is in its save");

  // A free pack.
  await more(gm, "Campaign…");
  const pd = gm.getByRole("dialog", { name: "Campaign" });
  await pd.getByLabel("File", { exact: true }).setInputFiles({ name: "paper.json", mimeType: "application/json", buffer: paper });
  await pd.getByRole("button", { name: "Add it to this campaign" }).click({ timeout: 30000 });
  await pd.getByText(/^Added\./).waitFor({ timeout: 30000 });
  await pd.getByRole("button", { name: "Close" }).first().click().catch(() => {});

  // A photograph of a world (the sample V3 system's Earth).
  await more(gm, "Make a system");
  const make = gm.getByRole("dialog", { name: "Make a system" });
  await make.getByRole("tab", { name: "Import a V3 save" }).click();
  await make.getByRole("button", { name: "Try a sample save" }).click();
  await make.getByLabel("Import report").waitFor({ timeout: 8000 });
  await make.getByRole("button", { name: "Add this system to the campaign" }).click();
  const earth = gm.locator('.area-chart .body[aria-label^="Earth"]').first();
  await earth.waitFor({ timeout: 15000 });
  await earth.locator(".hit").click();
  await go(gm, "body");
  await gm.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-frames='0'])", { timeout: 30000 });
  await gm.locator("[data-take-photo]").evaluate((b) => b.click());
  await gm.locator("[data-photo-note]").waitFor({ timeout: 90000 });
  assert.equal(await photosIn(gm, id), 1, "the photograph belongs to this campaign");

  // A role at the table: saved, and back after a reload.
  await openSwitchboard(gm);
  await gm.locator("[data-add-role]").click();
  const card = gm.locator("[data-role-card='new']");
  await card.locator("[data-role-name]").fill("Bridge crew");
  await card.locator("[data-role-knows]").selectOption("everyone");
  await card.locator("[data-role-add]").click();
  await card.waitFor({ state: "detached" });
  await gm.waitForFunction(() => JSON.parse(localStorage.getItem("sse4.campaign") ?? "null")?.seats?.seats?.some((s) => s.label === "Bridge crew"), null, { timeout: 20000 });
  const seatId = (await kept(gm)).seats.seats.find((s) => s.label === "Bridge crew").id;
  assert.match(seatId, /^bridge-crew-[0-9a-f]{6}$/, "a role's id is minted, not its name");
  await gm.reload();
  await ready(gm);
  await openSwitchboard(gm);
  await gm.locator(`[data-role-open='${seatId}']`).waitFor({ timeout: 20000 });

  await desk(gm, "Explore");
  const cd = gm.getByRole("dialog", { name: "Campaign" });
  // The downloaded file carries all of it: free pack whole, photograph inline, the role, this campaign's lens only.
  await gm.waitForTimeout(1500);
  const h1 = await hashOf(gm);
  await more(gm, "Campaign…");
  const [dl] = await Promise.all([gm.waitForEvent("download"), cd.getByRole("button", { name: "Save campaign" }).click()]);
  const path = join(tmpdir(), `campaign-file-${port}.json.gz`);
  await dl.saveAs(path);
  const bytes = readFileSync(path);
  const file = JSON.parse(gunzipSync(bytes).toString("utf8"));
  assert.equal(file.schema, "sse.campaign-save/2");
  assert.equal(file.campaign.id, id);
  assert.equal(file.stack.added.find((p) => p.id === paperId)?.format, "sse.pack/1", "a free pack is carried whole");
  assert.ok(file.seats.seats.some((s) => s.id === seatId), "the role is in the file");
  assert.ok(file.seats.seats.every((s) => !("live" in s) && !("shown" in s)), "never the live switches or sends");
  const photo = file.assets?.items?.find((a) => a.kind === "photo");
  assert.ok(photo?.base64 && photo.sha256 && photo.subject, "the photograph is in the file, with its fingerprint and world");
  assert.deepEqual(file.workspace.made.lenses.map((l) => l.id), [mine.id], "another campaign's lens stays out of the file");
  assert.equal(file.state_hash, h1);
  assert.equal(file.record_public, undefined, "GM notes are not marked for publishing unless chosen");
  // "Include GM notes" marks the file so Explorers keeps the record when it is published (Alex 8 Dec 2026).
  await cd.locator("[data-notes-travel]").check();
  const [dl2] = await Promise.all([gm.waitForEvent("download"), cd.getByRole("button", { name: "Save campaign" }).click()]);
  const npath = join(tmpdir(), `campaign-notes-${port}.json.gz`);
  await dl2.saveAs(npath);
  const noted = JSON.parse(gunzipSync(readFileSync(npath)).toString("utf8"));
  assert.equal(noted.record_public, true, "the chosen download is marked");
  assert.equal(noted.state_hash, h1);
  assert.equal((await kept(gm)).record_public, undefined, "the browser's own copy is never marked");

  // Another browser opens it whole: same state, same campaign id, the role and the photograph back.
  const other = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  other.on("pageerror", (e) => errors.push(`other: ${e.message}`));
  await other.goto(`${base}#chart`);
  await ready(other);
  await more(other, "Campaign…");
  const od = other.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles(path);
  await od.locator("[data-offered]").waitFor();
  await Promise.all([other.waitForEvent("load"), od.getByRole("button", { name: "Open it" }).click()]);
  await ready(other);
  await other.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") === h, h1, { timeout: 30000 });
  assert.equal((await kept(other)).campaign.id, id, "the campaign keeps its id");
  assert.equal(await photosIn(other, id), 1, "the photograph came with the file");
  assert.equal((await kept(other)).assets, undefined, "the browser's copy carries no picture bytes");
  await openSwitchboard(other);
  await other.locator(`[data-role-open='${seatId}']`).waitFor({ timeout: 20000 });

  // The set-aside campaign's rescue file carries its events and packs, not stubs pointing into this browser.
  await gm.evaluate(() => {
    localStorage.setItem("sse4.campaign.set-aside", localStorage.getItem("sse4.campaign"));
    localStorage.removeItem("sse4.campaign");
  });
  await gm.reload();
  await ready(gm);
  assert.notEqual((await kept(gm))?.campaign?.id ?? "fresh", id, "a fresh campaign gets a new id");
  await more(gm, "Campaign…");
  const [rescue] = await Promise.all([gm.waitForEvent("download"), cd.locator("[data-set-aside] [data-rescue]").click()]);
  const rpath = join(tmpdir(), `campaign-rescue-${port}.json.gz`);
  await rescue.saveAs(rpath);
  const r = JSON.parse(gunzipSync(readFileSync(rpath)).toString("utf8"));
  assert.equal(r.export.events.format, "sse.events.packed/1", "the rescue file holds the events themselves");
  assert.equal(r.stack.added.find((p) => p.id === paperId)?.format, "sse.pack/1", "and its packs whole");
  assert.ok(r.assets?.items?.some((a) => a.kind === "photo"), "and its photograph");
  await cd.locator("[data-rescued]").getByText("with everything it holds").waitFor();
  assert.deepEqual((await kept(gm))?.workspace?.made?.lenses ?? [], [], "the fresh campaign has none of the other's lenses");

  assert.deepEqual(errors, []);
  console.log(`chromium: campaign file holds its id, role, photograph, lens and free pack (${bytes.length} bytes gzipped); opened elsewhere whole; another campaign's lens kept out; rescue file complete`);
  await browser.close();
} finally {
  server.kill();
}
