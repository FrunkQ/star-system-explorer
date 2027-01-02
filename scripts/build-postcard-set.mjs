// The base postcard set (PC6, SSE4-postcards-design.md section 7): made in the built shell exactly as a GM makes
// one (a camera on a view, Take a postcard, Send, Save file), then written beside the base
// presentation pack as one `sse.postcards/1` set. Each card travels as a clip with its origin, so it draws live where it is
// opened, and carries its stamp so a held screen can show it without drawing.
// Usage: scripts/build-shell.sh first, then node scripts/build-postcard-set.mjs [--check | --dives].
// --dives makes the cards in a world's air again and leaves the others as they are.
// --check rebuilds nothing: it reads the set and says whether every card reads and has a stamp.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
// The worlds are picked on the flat chart, so it opens in Chart, not True.
import "../tests/ui/chart-first.mjs";
import { startAt } from "../tests/ui/harness.mjs";
import { desk, go, more, view } from "../tests/ui/nav.mjs";
import { diveStart, floatStation, putShip } from "../tests/ui/dive-start.mjs";

// Beside the base presentation pack, not in it: one set document.
const FILE = "packs/base-presentation/postcards.json";
const SET = { schema: "sse.postcards/1", id: "sse.base", title: "From the base set" };

// The places, in order. Each picks a world on the system chart (a moon inside its planet's chart), turns its globe (key presses on the globe: arrows
// turn by 15 degrees, shift by 45) and gives the card its name and caption. Grow the list with the trailer thread
// (STORYBOARDS.md section H; SHOTLIST.md): views other than the globe join as their stills land (PC2).
const PLACES = [
  { world: "Earth", keys: ["Shift+ArrowRight", "Shift+ArrowRight", "ArrowDown"], name: "Earth (sample), the day side", caption: "The sample save's Earth in True colour: its oceans, ice and its own generated continents." },
  { world: "Earth", keys: ["ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp"], name: "Earth (sample), over the pole", caption: "Looking down on the north polar cap, where the kernel's own ice line puts it." },
  { world: "Moon", inside: "Earth", keys: ["Shift+ArrowLeft", "ArrowDown"], name: "Moon (sample)", caption: "The sample Moon: airless, cratered ground under a low sun." },
];

// A ship at a station it has dived to (DV1): the station floats at `bar`, holds up `docks_t` of docked ships, and the
// ship flies down to it. Opened, both are there, so the Dive control can be tried on them.
const DIVES = [
  { world: "Venus", station: "High Garden", docks_t: 550, ship: ["guillemot", "Guillemot"], name: "Alongside at High Garden, Venus", caption: "A nuclear ship at a station floating in Venus's clouds, where it is as warm as a room. The station makes its fuel from the gas outside, and it can climb back to orbit. Any ship in orbit can be sent down with Dive on its card, as deep as you dare." },
  { world: "Saturn", station: "Long Fall", purpose: "gas", bar: 1, docks_t: 550, ship: ["guillemot", "Guillemot"], name: "Filling up at Long Fall, Saturn", caption: "A nuclear ship beside a station that floats in Saturn's hydrogen and fills its tanks from it. Climbing back to orbit takes nearly all of its 450 tonnes, and few ships can do it." },
];

if (process.argv.includes("--check")) {
  let set = null;
  try {
    set = JSON.parse(readFileSync(FILE, "utf8"));
  } catch {}
  if (set?.id !== SET.id) set = null;
  const bad = !set ? ["no base set"] : set.cards.filter((c) => !/^data:image\//.test(c.stamp ?? "") || c.world?.how !== "clip" || !c.world.origin).map((c) => c.name);
  console.log(bad.length ? `base set: missing or incomplete: ${bad.join(", ")}` : `base set: ${set.cards.length} postcards, each with a stamp and its origin`);
  process.exit(bad.length ? 1 : 0);
}

const { chromium } = createRequire(import.meta.url)("playwright");
const port = 9600 + Math.floor(Math.random() * 90);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));

try {
  const browser = await chromium.launch();
  // Each place on a browser of its own, the sample save imported afresh: a page holds only so many drawing contexts.
  async function freshPage(sample = true) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    await startAt(page, base);
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
    if (!sample) return { ctx, page };
    await go(page, "system");
    await more(page, "Make a system");
    const dlg = page.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Import a V3 save" }).click();
    await dlg.getByRole("button", { name: "Try a sample save" }).click();
    await dlg.getByLabel("Import report").waitFor({ timeout: 8000 });
    await dlg.getByRole("button", { name: "Add this system to the campaign" }).click();
    return { ctx, page };
  }


  /** The card that is open, sent to a file and named. */
  async function sent(page, place, i) {
    await page.locator("[data-postcard-turn]").click();
    await page.locator("[data-postcard-back]").getByRole("button", { name: "Send" }).click();
    const box = page.locator("[data-postcard-sendbox]");
    // A station made a minute ago is known to the game master alone, and this card is of it: it goes as they see it.
    await box.getByLabel("Leave out what players do not know of").uncheck({ timeout: 3000 }).catch(() => {});
    await box.locator("[data-postcard-whatgoes]").waitFor({ timeout: 60000 }).catch(async (e) => {
      throw new Error(`${place.name}: ${await box.innerText()}`, { cause: e });
    });
    await box.locator("[data-postcard-message-input]").fill("");
    const [download] = await Promise.all([page.waitForEvent("download"), box.locator("[data-postcard-file]").click()]);
    const card = JSON.parse(readFileSync(await download.path(), "utf8"));
    delete card.message;
    card.id = `sse.base.${i + 1}`;
    card.name = place.name;
    card.caption = place.caption;
    card.credit = ["SSE4"];
    if (!/^data:image\//.test(card.stamp ?? "")) throw new Error(`${place.name}: no stamp came with it`);
    if (!card.world?.origin) throw new Error(`${place.name}: no origin came with it`);
    return card;
  }

  const again = process.argv.includes("--dives");
  const cards = again ? JSON.parse(readFileSync(FILE, "utf8")).cards.slice(0, PLACES.length) : [];
  for (const [i, place] of again ? [] : PLACES.entries()) {
    const { ctx, page } = await freshPage(place.sample !== false);
    await go(page, "system");
    // A moon is on its planet's own chart: open that first.
    if (place.inside) {
      const host = page.locator(`.area-chart .body[aria-label^="${place.inside}"]`).first();
      await host.waitFor({ timeout: 15000 });
      await host.dispatchEvent("dblclick");
    }
    const body = page.locator(`.area-chart .body[aria-label^="${place.world}"]`).first();
    await body.waitFor({ timeout: 15000 });
    // The chart redraws as it settles after a load, so the world is picked by its own pointer event, not a click.
    await body.dispatchEvent("pointerdown", { pointerType: "mouse", isPrimary: true, button: 0 });
    await go(page, "body");
    console.log(`place ${i + 1}: ${place.name}`);
    await page.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-frames='0'])", { state: "attached", timeout: 60000 }).catch(async (e) => {
      if (process.env.SET_DEBUG) await page.screenshot({ path: process.env.SET_DEBUG });
      throw e;
    });
    // In True: a postcard is the world as it looks, not the chart.
    await view(page, "View style", "True");
    await page.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-frames='0'])", { state: "attached", timeout: 60000 });
    const globe = page.locator("[data-body] [data-lon]").first();
    await globe.focus();
    for (const k of place.keys) {
      await page.keyboard.press(k);
      await page.waitForTimeout(150);
    }
    // The command the camera's menu gives: the card is kept, and the wall opens on it.
    const took = await page.evaluate(() => window.sse.drive("take_postcard", {}));
    if (took.status !== "done") throw new Error(`${place.name}: ${JSON.stringify(took)}`);
    await page.locator("[data-postcard-drawn]").waitFor({ state: "attached", timeout: 120000 });
    const card = await sent(page, place, i);
    cards.push(card);
    await ctx.close();
    console.log(`made ${card.name} (${Math.round(JSON.stringify(card).length / 1024)} KB)`);
  }
  cards.push(...(await Promise.all(DIVES.map(async (d, i) => {
    const at = await diveStart(browser, base, d.world);
    const { gm, drive } = at;
    await floatStation(at, d.station, d);
    await putShip(at, ...d.ship);
    await desk(gm, "Edit");
    const row = gm.locator("[data-ship-card] [data-dive]");
    await row.locator("[data-dive-open]").click({ timeout: 60000 });
    await row.locator("[data-dive-to]").selectOption({ label: d.station });
    await row.locator("[data-dive-go]:enabled").waitFor({ timeout: 90000 }).catch(() => {});
    const said = (await row.innerText()).replace(/\s+/g, " ");
    if (!/\bcan (climb|dive)/.test(said)) throw new Error(`${d.name}: an example that can't get back: ${said}`);
    await row.locator("[data-dive-go]").click({ timeout: 60000 }).catch(async (e) => {
      throw new Error(`${d.name}: ${await row.innerText()}`, { cause: e });
    });
    await drive("date", { when: "26 Nov 2026 21:00" });
    await gm.locator("[data-go-beside]", { hasText: "See it in the air" }).click({ timeout: 60000 });
    await gm.waitForFunction(() => Number(document.querySelector("[data-godown-canvas]")?.getAttribute("data-afloat-pixels")) > 500 && !document.querySelector("[data-godown]").hasAttribute("data-flying"), null, { timeout: 90000 });
    await gm.waitForTimeout(1000);
    if (process.env.SET_DEBUG) await gm.screenshot({ path: `${process.env.SET_DEBUG}/${d.world}.png` });
    const took = await drive("take_postcard", {});
    if (took.status !== "done") throw new Error(`${d.name}: ${JSON.stringify(took)}`);
    await gm.locator("[data-postcard-drawn]").waitFor({ state: "attached", timeout: 120000 });
    const card = await sent(gm, d, PLACES.length + i);
    if (card.world.ships?.list.length !== 2) throw new Error(`${d.name}: it came without its ship and station: ${JSON.stringify(card.world.ships ?? null).slice(0, 2500)} ${card.bookmark.at_s}`);
    console.log(`made ${card.name} (${Math.round(JSON.stringify(card).length / 1024)} KB)`);
    return card;
  }))));
  await browser.close();
  writeFileSync(FILE, `${JSON.stringify({ ...SET, cards }, null, 1)}\n`);
  console.log(`wrote ${cards.length} postcards to ${FILE}`);
} finally {
  server.kill();
}
