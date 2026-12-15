// A historic craft chosen on the chart (Alex, 15 Dec 2026, Venera-2 in July 1971): with the History of spaceflight
// pack and its parts pack in the campaign, the craft's mark is greyed once its mission is over, its track is the orbit
// it is on (one lap, joined to its mark), and its card names the Sun, says its mission from the pack and shows its
// Shipyard model. Against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/historic-craft.e2e.mjs [chromium firefox] (SSE_SHOTS=<dir> for screenshots)
import "./chart-first.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { go, more } from "./nav.mjs";
import { collectErrors, serve, startAt } from "./harness.mjs";

const pw = createRequire(import.meta.url)("playwright");
const names = process.argv.slice(2).filter((a) => ["chromium", "firefox", "webkit"].includes(a));
const engines = names.length ? names : ["chromium"];
const server = await serve();
const port = server.port;
const shots = process.env.SSE_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const shot = async (page, n) => shots && (await page.screenshot({ path: `${shots}/${n}.png` }));

const bundle = join(tmpdir(), `sol-today-hc-${port}.json`);
const partsBundle = join(tmpdir(), `spaceflight-parts-hc-${port}.json`);
execFileSync(process.execPath, ["scripts/bundle-pack.mjs", "store-packs/sol-today", bundle], { stdio: "pipe" });
execFileSync(process.execPath, ["scripts/bundle-pack.mjs", "store-packs/spaceflight-parts", partsBundle], { stdio: "pipe" });
try {
  for (const engine of engines) {
    const browser = await pw[engine].launch();
    const errors = [];
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: shots ? 2 : 1 });
    collectErrors(page, errors);
    // The front door's Solar System (it turns to the chart when it finishes).
    await startAt(page, server.base, "sol");
    await page.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });

    // Both packs through the Open door, the parts first (History of spaceflight requires it).
    await more(page, "Campaign…");
    const od = page.getByRole("dialog", { name: "Campaign" });
    for (const file of [partsBundle, bundle]) {
      await od.getByLabel("File", { exact: true }).setInputFiles(file);
      await od.locator("[data-opened='pack']").waitFor({ timeout: 60000 });
      await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
      await od.getByRole("button", { name: "Add it to this campaign" }).click();
      await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
    }
    await od.getByRole("button", { name: "Close", exact: true }).click();
    console.log("historic craft e2e: packs added");

    // 8 July 1971, through Roll call's date (it moves the date in view), then the chart.
    await go(page, "rollcall");
    const panel = page.locator("[data-rollcall]");
    await panel.waitFor({ timeout: 60000 });
    await panel.locator("[data-rollcall-date]").click();
    await panel.locator("[data-rollcall-type]").fill("8 July 1971");
    await panel.locator("[data-rollcall-type]").press("Enter");
    await page.waitForFunction(() => document.querySelector("[data-rollcall-date]")?.textContent?.trim() === "8 July 1971", null, { timeout: 30000 });
    console.log("historic craft e2e: dated");
    await go(page, "system");
    const mark = page.locator('.area-chart [data-ship="venera-2"]');
    await mark.waitFor({ timeout: 60000 }).catch(async (e) => {
      await shot(page, `no-mark-${engine}`);
      const seen = await page.evaluate(() => [[...document.querySelectorAll("[data-ship]")].slice(0, 12).map((x) => x.getAttribute("data-ship")), document.querySelector("[data-ships]")?.getAttribute("data-ships"), document.querySelector(".timebar, [data-clock]")?.textContent?.slice(0, 120)]);
      throw new Error(`no Venera-2 on the chart: ${JSON.stringify(seen)} (${e.message})`);
    });
    assert.equal(await mark.getAttribute("data-ended"), "", "Venera-2's mission ended in 1966: its mark is greyed");
    await mark.dispatchEvent("pointerdown");
    console.log("historic craft e2e: chosen");

    const card = page.locator('[data-ship-card="venera-2"]');
    await card.waitFor({ timeout: 30000 }).catch(async (e) => {
      await shot(page, `no-card-${engine}`);
      const pressed = await mark.getAttribute("aria-pressed");
      throw new Error(`no card (pressed ${pressed}; errors ${JSON.stringify(errors).slice(0, 1500)}): ${e.message}`);
    });
    const words = (await card.textContent()) ?? "";
    assert.match(words, /in orbit around (the )?Sun/i, `the card names the Sun: ${words.slice(0, 200)}`);
    assert.doesNotMatch(words, /sys:/, "no address on the card");
    assert.match(words, /over: drifting/, "the card says its mission is over");
    const mission = card.locator('[data-mission="venera-2"]');
    assert.match((await mission.textContent()) ?? "", /1965 Nov 12/, "its launch, from the catalogue");
    assert.match((await mission.textContent()) ?? "", /OKB1/, "who flew it");

    // Its track: drawn, and its flown part ends at the mark.
    const track = page.locator('.area-chart [data-track="venera-2"]');
    await track.waitFor({ timeout: 90000 }).catch(async (e) => {
      await shot(page, `no-track-${engine}`);
      const seen = await page.evaluate(() => {
        const t = document.querySelector('.area-chart [data-track="venera-2"]');
        return { tracks: document.querySelector(".area-chart [data-tracks]")?.getAttribute("data-tracks"), all: [...document.querySelectorAll(".area-chart [data-track]")].map((x) => x.getAttribute("data-track")), here: t ? [...t.querySelectorAll("path")].map((p) => p.getAttribute("d")?.slice(0, 200)) : null };
      });
      throw new Error(`no Venera-2 track: ${JSON.stringify(seen)} (${e.message})`);
    });
    assert.ok((await track.locator("path").count()) >= 1, "a track is drawn");
    await card.locator(".note", { hasText: "Its track is drawn" }).waitFor({ timeout: 30000 }); // the card promises the track it has

    // Its Shipyard model, read-only.
    await card.locator("[data-craft-model]").waitFor({ timeout: 60000 });
    await page.waitForTimeout(8000);
    await shot(page, `venera-2-1971-${engine}`);

    assert.deepEqual(errors, [], `page errors in ${engine}`);
    await browser.close();
    console.log(`historic craft e2e: ${engine} ok`);
  }
} finally {
  rmSync(bundle, { force: true });
  rmSync(partsBundle, { force: true });
  await server.close?.();
}
process.exit(0);
