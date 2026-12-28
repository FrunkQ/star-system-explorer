// The Hail Mary fan pack's postcards, in the order of the story: made in the built shell exactly as a GM makes one (the
// pack added as a file, its systems opened from Make a system, a camera on a view, the shutter, Send, Save file), then
// written beside the pack, where scripts/build-hail-mary-pack.py picks them up. A ship is put in orbit of a world, given its
// state and heading on its card, and photographed beside it at a second when that side of the world is in daylight; the
// card carries the ship and the world, so it opens in any campaign that has the pack. What the story still needs and SSE4 cannot do yet is not here, and is
// listed in the pack's README; nothing is staged.
// Usage: scripts/build-shell.sh first, then node scripts/build-hail-mary-postcards.mjs [--only=<id>] [--check], then
// python3 -I scripts/build-hail-mary-pack.py.
// --check rebuilds nothing: it reads the set and says whether every card is there, in order, with a stamp and its words.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const PACK = "store-packs/hail-mary/pack.json";
const FILE = "store-packs/hail-mary/postcards.json";
const SET = { schema: "sse.postcards/1", id: "fan.hail-mary.postcards", title: "Hail Mary, in order" };
const NOT_OFFICIAL = "Fan work, not official.";
/** A ship in orbit: `put` a design or a set, each given `state` and `points`; `after_s` seconds round its orbit from where it is put; the camera beside the first of them. */
const ship = (id, name, put, camera, caption, more = {}) => ({ id, name, ship: `fan.hail-mary.${put}`, system: "tau_ceti", body: "Adrian", camera, caption, ...more });
const EARTH = { system: "sol", body: "Earth" };
const world = (id, name, system, body, caption, more = {}) => ({ id, name, system, body, caption, ...more });

const CARDS = [
  ship("leaving", "Hail Mary, ready to leave", "hail-mary", { after_s: 5014, eye: [-0.7708, 0.1909, 0.6078], up: [-0.6026, -0.5278, -0.5985], eye_m: 88 }, "Forty-seven metres, three crew, and 41,500 t of Astrophage: what it takes to hold 1.5 g to Tau Ceti and stop there. The book gives her 2,000 t, enough to get there and not to stop. Nearly 4 years aboard, 13 at home.", EARTH),
  world("tau-ceti", "Arrival at Tau Ceti", "tau_ceti", null, "The one star nearby that is not dimming. Four of its worlds were once claimed by astronomers, and the belt of debris was pictured by ALMA; the outermost planet is ours."),
  ship("blip-a", "The Blip-A", "blip-a", { after_s: 8225, eye: [-0.1399, -0.7065, -0.6938], up: [0.5433, -0.6405, 0.5427], eye_m: 470 }, "Someone else is here. Racks of xenonite rods round a dark hull, and not one light on her: her crew have no eyes.", { points: "flight" }),
  ship("spinning", "Turning for weight", "hail-mary", { after_s: 5389, eye: [-0.6283, -0.4512, 0.6338], up: [-0.7627, 0.1966, -0.6162], eye_m: 215 }, "To work in the laboratory, the Hail Mary splits on her own cables and turns, 3.45 times a minute, for one g.", { state: "turning" }),
  ship("docked", "Two ships, made fast", "docked-pair", { after_s: 5389, eye: [-0.611, -0.4398, -0.6583], up: [-0.7762, 0.1695, 0.6072], eye_m: 330 }, "The Hail Mary alongside the Blip-A on a short gangway: a human and an Eridian, with one problem between them.", { points: "flight" }),
  ship("turning-apart", "Let go, and turning", "side-by-side", { after_s: 5389, eye: [-0.8109, 0.5847, -0.0265], up: [-0.5852, -0.8105, 0.0258], eye_m: 400 }, "As in the film: they let go, the Hail Mary lets out her line and spins up, and the Blip-A turns beside her to match, like two wheels on one axle.", { state: "turning" }),
  ship("turning-together", "Turning together", "side-by-side", { after_s: 5389, eye: [-0.6203, -0.4964, -0.6073], up: [-0.7705, 0.2406, 0.5904], eye_m: 430 }, "Side by side at one rate, neither moves past the other, so the tube between them joins again while they turn.", { state: "joined" }),
  world("adrian", "Adrian", "tau_ceti", "Adrian", "Green with Taumoeba and streaked dark red with the Astrophage it eats. The answer is in that air, where the pressure is a fiftieth of Earth's.", { weather: true }),
  ship("beetle", "A beetle", "beetle", { after_s: 5014, eye: [-0.5781, -0.4923, 0.6507], up: [-0.7872, 0.1265, -0.6036], eye_m: 1.05 }, "John, Paul, George and Ringo: four of these carry the answer home. Half a metre long and nearly all fuel.", { ...EARTH, points: "flight" }),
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
      ...(k.world?.how !== "clip" ? [`${c.name}: its world is ${k.world?.how}`] : []),
      ...((k.world?.ships?.list ?? []).length === (c.ship ? (c.many ?? 1) : 0) ? [] : [`${c.name}: it carries ${(k.world?.ships?.list ?? []).length} ships`]),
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

/** The campaign's now on each system's clock, seconds from the present, on the date the browser is pinned to (nav.mjs SKY_DATE_MS). */
const NOW_S = { sol: 848966478, tau_ceti: 0 };
const openSystem = async (page, id) => {
  if (id === "sol") {
    await more(page, "Start sheet");
    return page.locator('[data-door="sol"]').click();
  }
  await more(page, "Make a system");
  await page.getByRole("dialog", { name: "Make a system" }).locator(`[data-pack-system="${id}"]`).click();
};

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
  if (c.ship) {
    await go(page, "system");
    await openSystem(page, c.system);
    await desk(page, "Edit");
    const mark = page.locator(`.area-chart .body[aria-label^="${c.body}"]`).first();
    await mark.waitFor({ timeout: 60000 });
    await mark.locator(".hit").click();
    await page.waitForTimeout(500);
    const drive = async (command, args) => {
      const r = await page.evaluate(([x, y]) => window.sse.drive(x, y), [command, args]);
      if (r.status !== "done") throw new Error(`${c.name}: ${command}: ${JSON.stringify(r)}`);
    };
    await drive("add_construct", {});
    const form = page.locator("[data-add-construct]");
    await form.locator(`[data-construct-${c.many ? "group" : "design"}="${c.ship}"]`).click({ timeout: 60000 });
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 60000 });
    const scope = decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)[0];
    const one = (n) => `${scope}/body:${c.body.toLowerCase()}/ship:${n}`;
    // Each in its state, the first last, so the view goes beside her.
    for (let n = c.many ?? 1; n >= 1; n--) {
      await drive("select", { address: one(n) });
      await page.locator("[data-heading]").waitFor({ timeout: 60000 });
      if (c.state) await page.locator(`[data-craft-state] [data-to-state="${c.state}"]`).click({ timeout: 30000 });
      await page.waitForTimeout(1000);
      if (c.points) await page.locator("[data-heading]").selectOption(c.points);
      await page.waitForTimeout(1000);
    }
    await page.locator("[data-go-beside]").click({ timeout: 60000 });
    await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    const { after_s, eye, up, eye_m } = c.camera;
    const pose = { about: one(1), eye_dir: eye, eye_m, up, fov_deg: 45, exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1], frame: "still" };
    await drive("go", { to: { scope, scale: "system", instrument: "sse.workspace.gm", selected: one(1), view: { style: "true", seen: "free", hud: false }, pose, at_s: NOW_S[c.system] + after_s } });
    await page.waitForTimeout(1500);
    await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    await settled(page, "rest", { timeout: 60000 }).catch((e) => console.log(`${c.name}: ${e.message}`));
  } else {
    await go(page, "system");
    await openSystem(page, c.system);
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
  const took = await page.evaluate(() => window.sse.drive("take_postcard", {}));
  if (took.status !== "done") throw new Error(`${c.name}: ${JSON.stringify(took)}`);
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
  return { ...card, id: cardId(c), name: c.name, caption: c.caption, bookmark: { ...card.bookmark, id: c.id, name: c.name } };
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
