// The Hail Mary fan pack's postcards, in the order of the story: made in the built shell exactly as a GM makes one (the
// pack added as a file, its systems opened from Make a system, a camera on a view, the shutter, Send, Save file), then
// written beside the pack, where scripts/build-hail-mary-pack.py picks them up. A ship is shown in the Shipyard: a craft
// is not yet drawn standing in space by a postcard. What the story still needs and SSE4 cannot do yet is not here, and is
// listed in the pack's README; nothing is staged.
// Usage: scripts/build-shell.sh first, then node scripts/build-hail-mary-postcards.mjs [--only=<id>] [--check], then
// python3 -I scripts/build-hail-mary-pack.py.
// --check rebuilds nothing: it reads the set and says whether every card is there, in order, with a stamp and its words.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const PACK = "store-packs/hail-mary/pack.json";
const FILE = "store-packs/hail-mary/postcards.json";
const SET = { schema: "sse.postcards/1", id: "fan.hail-mary.postcards", title: "Hail Mary, in order" };
const NOT_OFFICIAL = "Fan work, not official.";
const ship = (id, name, design, caption, more = {}) => ({ id, name, design: `fan.hail-mary.${design}`, caption, ...more });
const world = (id, name, system, body, caption, more = {}) => ({ id, name, system, body, caption, ...more });

const CARDS = [
  ship("leaving", "Hail Mary, ready to leave", "hail-mary", "Forty-seven metres, three crew, and 41,500 t of Astrophage: what it takes to hold 1.5 g to Tau Ceti and stop there. The book gives her 2,000 t, enough to get there and not to stop. Nearly 4 years aboard, 13 at home.", { state: "whole", closer: 1 }),
  world("tau-ceti", "Arrival at Tau Ceti", "tau_ceti", null, "The one star nearby that is not dimming. Four of its worlds were once claimed by astronomers, and the belt of debris was pictured by ALMA; the outermost planet is ours."),
  ship("blip-a", "The Blip-A", "blip-a", "Someone else is here. Racks of xenonite rods round a dark hull, and not one light on her: her crew have no eyes."),
  ship("spinning", "Turning for weight", "hail-mary", "To work in the laboratory, the Hail Mary splits on her own cables and turns, 3.45 times a minute, for one g.", { state: "turning", closer: 1 }),
  ship("docked", "Two ships, made fast", "docked-pair", "The Hail Mary alongside the Blip-A on a short gangway: a human and an Eridian, with one problem between them.", { state: "whole", closer: 7 }),
  ship("turning-together", "Turning together", "docked-pair", "As in the film: the Hail Mary lets out her line and spins, the Blip-A matches her, and the tube between them joins again. Now both turn as one, for Earth's weight in the laboratory.", { state: "turning", closer: 4 }),
  world("adrian", "Adrian", "tau_ceti", "Adrian", "Green with Taumoeba and streaked dark red with the Astrophage it eats. The answer is in that air, where the pressure is a fiftieth of Earth's.", { weather: true }),
  ship("beetle", "A beetle", "beetle", "John, Paul, George and Ringo: four of these carry the answer home. Half a metre long and nearly all fuel.", { closer: 2 }),
  world("forty-eridani", "40 Eridani", "40_eridani", null, "Rocky's star, and the two small ones that go round it far out. Erid is the innermost world; Threeworld, the third, is where this star's Astrophage goes to breed."),
  world("erid", "Erid", "40_eridani", "Erid", "Rocky's home: twice Earth's gravity, 29 atmospheres of hot ammonia, and no light at the ground.", { weather: true }),
].map((c) => ({ ...c, caption: `${c.caption} ${NOT_OFFICIAL}` }));

const setNow = () => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { ...SET, cards: [] });
const cardId = (c) => `fan.hail-mary.card-${c.id}`;

if (process.argv.includes("--check")) {
  const set = setNow();
  const bad = CARDS.flatMap((c, i) => {
    const k = set.cards[i];
    if (k?.id !== cardId(c)) return [`${c.name}: not card ${i + 1}`];
    return [
      ...(k.caption === c.caption && k.name === c.name ? [] : [`${c.name}: its words are old`]),
      ...(/^data:image\//.test(k.stamp ?? "") ? [] : [`${c.name}: no stamp`]),
      ...(c.design && k.bookmark.pose?.about !== `design:${c.design}${c.state ? `#${c.state}` : ""}` ? [`${c.name}: shows ${k.bookmark.pose?.about}`] : []),
      ...(k.world?.how !== (c.design ? "here" : "clip") ? [`${c.name}: its world is ${k.world?.how}`] : []),
    ];
  });
  if (set.cards.length > CARDS.length) bad.push("cards that are not in the list");
  console.log(bad.length ? `hail mary postcards: ${bad.join("; ")}` : `hail mary postcards: ${CARDS.length}, in order, each with a stamp`);
  process.exit(bad.length ? 1 : 0);
}

await import("../tests/ui/chart-first.mjs");
const { desk, go, more, pinClock, view } = await import("../tests/ui/nav.mjs");
const { chromium, serve, settled, startAt } = await import("../tests/ui/harness.mjs");
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const looks = process.argv.find((a) => a.startsWith("--looks="))?.slice(8);
const server = await serve();

async function make(browser, c) {
  // Each card on a browser of its own: a page holds only so many drawing contexts.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles(PACK);
  await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Close", exact: true }).click();
  if (c.design) {
    await desk(page, "Edit");
    await go(page, "ship-builder");
    const builder = page.locator("[data-builder-screen]");
    await builder.locator("[data-builder]").waitFor({ timeout: 30000 });
    await builder.locator("[data-example-ships]").click();
    await builder.locator(`[data-catalogue-ship="pack:${c.design}"]`).click();
    await page.waitForSelector(`[data-builder-screen][data-opened="pack:${c.design}"] canvas[data-ship-model]`, { timeout: 30000 });
    if (c.state) await page.locator(`[data-state="${c.state}"]`).first().click();
    // Closer, by so many turns of the wheel.
    const model = await page.locator("[data-builder] canvas[data-ship-model]").boundingBox();
    await page.mouse.move(model.x + model.width / 2, model.y + model.height / 2);
    for (let i = 0; i < (c.closer ?? 0); i++) {
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(3000);
  } else {
    await go(page, "system");
    await more(page, "Make a system");
    await page.getByRole("dialog", { name: "Make a system" }).locator(`[data-pack-system="${c.system}"]`).click();
    const first = c.body ?? (c.system === "tau_ceti" ? "Adrian" : "Erid");
    const mark = page.locator(`.area-chart .body[aria-label^="${first}"]`).first();
    await mark.waitFor({ timeout: 60000 });
    if (c.body) {
      await mark.locator(".hit").click();
      await go(page, "body");
      await page.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-facing]) canvas", { timeout: 60000 });
      await view(page, "View style", "True");
      if (c.weather) {
        const on = page.locator("[data-weather-controls] button", { hasText: "Today's weather" }).first();
        await on.scrollIntoViewIfNeeded();
        await on.click();
        await page.waitForSelector('[data-weather-controls][data-weather="on"]', { timeout: 60000 });
      }
    } else {
      await view(page, "View style", "3D");
      await page.locator("[aria-roledescription='3D chart']").waitFor({ timeout: 30000 });
    }
    await settled(page, "rest", { timeout: 90000 }).catch((e) => console.log(`${c.name}: ${e.message}`));
  }
  if (looks) await page.screenshot({ path: `${looks}/${c.id}-view.png` });
  if (c.weather) {
    // The world's own "Take a postcard": it keeps the day's weather on the card, which the shutter leaves off.
    await page.locator("[data-take-photo]").evaluate((b) => b.click());
    await page.locator("[data-kept-postcard]").waitFor({ timeout: 90000 });
    await go(page, "postcards");
    await page.locator('[data-postcard-row="campaign"] [data-postcard-tile]').first().click();
  } else {
    const took = await page.evaluate(() => window.sse.drive("take_postcard", {}));
    if (took.status !== "done") throw new Error(`${c.name}: ${JSON.stringify(took)}`);
  }
  await page.locator("[data-postcard-drawn]").waitFor({ state: "attached", timeout: 120000 });
  await page.locator("[data-postcard-turn]").first().click();
  await page.locator("[data-postcard-back]").getByRole("button", { name: "Send" }).click();
  const box = page.locator("[data-postcard-sendbox]");
  await box.locator("[data-postcard-whatgoes]").waitFor({ timeout: 30000 });
  await box.locator("[data-postcard-message-input]").fill("");
  const [download] = await Promise.all([page.waitForEvent("download"), box.locator("[data-postcard-file]").click()]);
  const card = JSON.parse(readFileSync(await download.path(), "utf8"));
  if (!card.bookmark?.pose) throw new Error(`${c.name}: the shutter kept no camera`);
  if (!/^data:image\//.test(card.stamp ?? "")) throw new Error(`${c.name}: no stamp came with it`);
  if (looks) writeFileSync(`${looks}/${c.id}.webp`, Buffer.from(card.stamp.split(",")[1], "base64"));
  if (c.weather && !card.bookmark.view?.weather) throw new Error(`${c.name}: the weather is not on it`);
  await ctx.close();
  // A ship is drawn from the pack's own design, in whichever campaign holds the pack, so its card carries no world.
  return { ...card, ...(c.design ? { world: { how: "here" } } : {}), id: cardId(c), name: c.name, caption: c.caption, bookmark: { ...card.bookmark, id: c.id, name: c.name } };
}

try {
  const browser = pinClock(await chromium.launch());
  const left = CARDS.filter((c) => !only || only.includes(c.id));
  // Two at a time; each is written as it is made, in the list's order, so a run that stops half way keeps what it has.
  const hand = async () => {
    for (let c = left.shift(); c; c = left.shift()) {
      const card = await make(browser, c);
      const order = CARDS.map(cardId);
      const cards = [...setNow().cards.filter((k) => k.id !== card.id), card].filter((k) => order.includes(k.id)).sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id));
      writeFileSync(FILE, `${JSON.stringify({ ...SET, cards }, null, 1)}\n`);
      console.log(`made ${c.name} (${Math.round(JSON.stringify(card).length / 1024)} KB)`);
    }
  };
  await Promise.all([hand(), hand()]);
  await browser.close();
} finally {
  server.kill();
}
