// The Hail Mary fan pack's postcards, in the order of the story: made in the built shell exactly as a GM makes one (the
// pack added as a file, its systems opened from Make a system, a camera on a view, the shutter, Send, Save file), then
// written beside the pack, where scripts/build-hail-mary-pack.py picks them up. A ship is put in orbit of a world, given its
// state and heading on its card, and photographed beside it at a second when that side of the world is in daylight; the
// card carries the ship and the world, so it opens in any campaign that has the pack. What the story still needs and SSE4 cannot do yet is not here, and is
// listed in the pack's README; nothing is staged.
// The cards between the stars are flown, not placed: the voyage planner's own leg from one real star to the other goes in
// her log, with the figures the Shipyard works out for the design, and everything after follows from that leg.
// Usage: scripts/build-shell.sh first, then node scripts/build-hail-mary-postcards.mjs [--only=<id>] [--rides] [--check], then
// python3 -I scripts/build-hail-mary-pack.py.
// --check rebuilds nothing: it reads the set and says whether every card is there, in order, with a stamp and its words.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const PACK = "store-packs/hail-mary/pack.json";
const FILE = "store-packs/hail-mary/postcards.json";
const SET = { schema: "sse.postcards/1", id: "fan.hail-mary.postcards", title: "Hail Mary, in order", story: true };
const NOT_OFFICIAL = "Fan work, not official.";
/** A ship in orbit: `put` a design or a set, each given `state` and `points`; `after_s` seconds round its orbit from where it is put; the camera beside the first of them.
 * `join`: the second attached to the first over `over_min`, and with `let_go_s` let go at that
 * second, the campaign's clock moved on to it first. The camera may stand beside the second (`on: 2`). */
const ship = (id, name, put, camera, caption, more = {}) => ({ id, name, ship: `fan.hail-mary.${put}`, system: "tau_ceti", body: "Adrian", camera, caption, ...more });
/** The Blip-A stays in orbit round Tau Ceti, well outside Adrian's path, and the Hail Mary meets and leaves her there (Alex,
 * 31 Dec 2026). How far out is ours. */
const APART = { round_au: 0.8 };
const EARTH = { system: "sol", body: "Earth" };
const world = (id, name, system, body, caption, more = {}) => ({ id, name, system, body, caption, ...more });

/** A ship flown between the stars. `flight`: from one of the pack's systems (or the Sun's) toward another; `at` the moment
 * of the picture; `beside` the course the camera is set against: `eye` is how far behind, to the side and above it stands. */
const flown = (id, name, put, flight, camera, caption, more = {}) => ({ id, name, ship: `fan.hail-mary.${put}`, flight, system: flight.from, body: flight.from === "sol" ? "Earth" : "Adrian", camera, caption, ...more });
/** Her way home: her engines shut off after this long, at 0.92 of light's speed; the beetles pushed off and lit 640 s
 * later; her own braking begun 640 s after that. All multiples of 320 s: a date from the Big Bang is past what a number
 * here holds, and steps of 320 are written as they are. */
const HOME = { from: "tau_ceti", to: "sol", leaves_s: 3200, off_s: 47840000, beetles_s: 640, stops_s: 1280, then: "40_eridani" };

/** When each card past the first voyage is, whole seconds from the present, so that the set can say how long after the
 * last each one is. She stops at Tau Ceti when the leg her own card shows ends; the ships' cards there are a day or so
 * apart round one point of Adrian's year, 35 days on, and the parting one such year after, so the star's light falls on
 * them as it was framed. The days at Tau Ceti are ours. The flight home is flown from its own card's date, and she stops
 * at 40 Eridani when that ends. */
const DAY_S = 86400, ADRIAN_YEAR_S = 14073605, STOPS_AT_TAU_CETI_S = 1263595595;
const MET_S = 90 * ADRIAN_YEAR_S, PARTS_S = MET_S + ADRIAN_YEAR_S;
const HOMEWARD_S = PARTS_S + DAY_S, STOPS_AT_40_ERIDANI_S = HOMEWARD_S + 466439040;
const ON = {
  "tau-ceti": STOPS_AT_TAU_CETI_S + 3600,
  "blip-a": MET_S - 2 * DAY_S, "coming-over": MET_S - DAY_S, spinning: MET_S, docked: MET_S + DAY_S,
  "turning-apart": MET_S + 2 * DAY_S, "turning-together": MET_S + 2 * DAY_S, adrian: MET_S + 5 * DAY_S,
  sampling: MET_S + 6 * DAY_S, parting: PARTS_S, "beetles-away": HOMEWARD_S, turned: HOMEWARD_S,
  "forty-eridani": STOPS_AT_40_ERIDANI_S + 3600, erid: STOPS_AT_40_ERIDANI_S + 3 * DAY_S,
};

/** The cards that ride (TL9), each along its own ship's log, a stretch told from that log so that it is never typed twice:
 * a whole leg between the stars, or the minutes round something happening. `from` and `to` read the pieces of the ship
 * the card is about. The Blip-A comes over in the time her card gives her; she and the beetles part inside a few minutes. */
const piece = (kind, last = false) => (log) => log.filter((p) => p.state.kind === kind).at(last ? -1 : 0);
const RIDES = {
  "under-way": { from: (l) => piece("between_stars")(l).from_s, to: (l) => piece("between_stars")(l).to_s },
  "coming-over": { from: (l) => piece("mounted")(l).from_s, to: (l) => piece("mounted")(l).from_s + 96 * 60 },
  parting: { from: (l) => piece("orbit")(l).from_s - 60, to: (l) => piece("orbit")(l).from_s + 600 },
  "beetles-away": { from: (l) => piece("adrift")(l).from_s - 60, to: (l) => piece("adrift")(l).from_s + HOME.beetles_s + 1 },
  turned: { from: (l) => piece("between_stars", true)(l).from_s, to: (l) => piece("between_stars", true)(l).to_s },
};
const TRAVEL = { schema: "sse.approach/1", stops: "each", hud: "at_stops", words: "captions", pace: "stately", style: "true", along: true };
/** A card as the pack keeps it: with its ride, where it has one. */
function withRide(id, card) {
  const { bookmark } = card;
  const ride = RIDES[id];
  if (!ride) return card;
  const ship = bookmark.pose?.about ?? bookmark.selected;
  const log = card.world.ships.list.find((x) => x.id === (card.world.about ?? "@ship:0")).pieces;
  return { ...card, bookmark: { ...bookmark, route: { ship, from_s: ride.from(log), to_s: ride.to(log) }, travel: TRAVEL } };
}

const CARDS = [
  ship("leaving", "Hail Mary, ready to leave", "hail-mary", { after_s: 5014, eye: [-0.7708, 0.1909, 0.6078], up: [-0.6026, -0.5278, -0.5985], eye_m: 88 }, "Forty-seven metres, three crew, and 41,500 t of Astrophage: what it takes to hold 1.5 g to Tau Ceti and stop there. The book gives her 2,000 t, enough to get there and not to stop. Nearly 4 years aboard, 13 at home.", EARTH),
  ship("beetle", "A beetle", "beetle", { after_s: 5014, eye: [-0.5781, -0.4923, 0.6507], up: [-0.7872, 0.1265, -0.6036], eye_m: 1.05 }, "John, Paul, George and Ringo: four of these carry the answer home. Half a metre long and nearly all fuel.", { ...EARTH, points: "flight" }),
  flown("under-way", "Between the Sun and Tau Ceti", "hail-mary", { from: "sol", to: "tau_ceti", leaves_s: 3200, at: "half" }, { eye: [-1.6, 1.7, 0.9], eye_m: 85 }, "Half way, at 99.5 per cent of light's speed. When she stops at Tau Ceti, 13.1 years will have gone by at home and 3.9 aboard."),
  world("tau-ceti", "Arrival at Tau Ceti", "tau_ceti", null, "The one star nearby that is not dimming. Four of its worlds were once claimed by astronomers, and the belt of debris was pictured by ALMA; the outermost planet is ours."),
  ship("blip-a", "The Blip-A", "blip-a", { after_s: 5389, eye: [-0.6247, 0.6247, 0.4685], up: [0.3313, -0.3313, 0.8835], eye_m: 470 }, "Someone else is here. Racks of xenonite rods round a dark hull, and not one light on her: her crew have no eyes.", { ...APART, points: "flight" }),
  ship("coming-over", "The Blip-A comes over", "meeting", { on: 2, after_s: 5389, eye: [-0.7798, 0.4679, 0.4159], up: [0.3566, -0.214, 0.9094], eye_m: 520 }, "The stranger closes the last of the gap at a walking pace, door to door, with no word yet between them.", { ...APART, points: "flight", many: 2, join: { over_min: 96 } }),
  ship("spinning", "Turning for weight", "hail-mary", { after_s: 5389, eye: [-0.6247, 0.6247, 0.4685], up: [0.3313, -0.3313, 0.8835], eye_m: 215 }, "To work in the laboratory, the Hail Mary splits on her own cables and turns, 3.45 times a minute, for one g.", { ...APART, state: "turning" }),
  ship("docked", "Two ships, made fast", "docked-pair", { after_s: 5389, eye: [-0.6281, 0.5758, -0.5234], up: [-0.3858, 0.3537, 0.8521], eye_m: 480 }, "The Hail Mary alongside the Blip-A on a short gangway: a human and an Eridian, with one problem between them.", { ...APART, points: "flight" }),
  ship("turning-apart", "Let go, and turning", "side-by-side", { after_s: 5389, eye: [-0.6247, 0.6247, 0.4685], up: [0.3313, -0.3313, 0.8835], eye_m: 400 }, "As in the film: they let go, the Hail Mary lets out her line and spins up, and the Blip-A turns beside her to match, like two wheels on one axle.", { ...APART, state: "turning" }),
  ship("turning-together", "Turning together", "side-by-side", { after_s: 5389, eye: [-0.6247, 0.6247, 0.4685], up: [0.3313, -0.3313, 0.8835], eye_m: 430 }, "Side by side at one rate, neither moves past the other, so the tube between them joins again while they turn.", { ...APART, state: "joined" }),
  world("adrian", "Adrian", "tau_ceti", "Adrian", "Green with Taumoeba and streaked dark red with the Astrophage it eats. The answer is in that air, where the pressure is a fiftieth of Earth's.", { weather: true }),
  ship("sampling", "The chain into Adrian's air", "hail-mary", null, "Ten kilometres of chain, let down to where the Taumoeba live. She leans on her engines to hold her place above it, and the rough air and the pull of the chain shake her all the while.", { state: "sampling", hold: { seat: "beside" } }),
  ship("parting", "Each for home", "meeting", { on: 2, after_s: 5389, eye: [-0.7379, -0.527, 0.4216], up: [0.3431, 0.245, 0.9068], eye_m: 620 }, "The doors are shut and the springs have pushed them off. From here one goes to 40 Eridani and one to the Sun.", { ...APART, points: "flight", many: 2, join: { over_min: 0, let_go_s: 5200 } }),
  flown("beetles-away", "The beetles go home", "beetles", { ...HOME, at: "lit" }, { eye: [3, 0.7, 0.4], eye_m: 55, band: "infrared" }, "Homeward at 92 per cent of light's speed, she shuts off her engines and lets four beetles go. Their light is infrared, so that is how this is seen, in false colour: each white point is an engine at 500 g. In a second they are gone.", { many: 5 }),
  flown("turned", "For 40 Eridani", "beetles", { ...HOME, at: "turned" }, { eye: [3, 1.5, 0.6], eye_m: 120, band: "infrared" }, "It took 554 days to stop. Now she turns from home and burns for Rocky's star, 13.3 years off by Earth's clocks and 5.2 by her own, counting the stop. In infrared, false colour.", { many: 1 }),
  world("forty-eridani", "40 Eridani", "40_eridani", null, "Rocky's star, and the two small ones that go round it far out. Erid is the innermost world; Threeworld, the third, is where this star's Astrophage goes to breed."),
  world("erid", "Erid", "40_eridani", "Erid", "Rocky's home: twice Earth's gravity, 29 atmospheres of hot ammonia, and no light at the ground.", { weather: true }),
].map((c) => ({ ...c, caption: `${c.caption} ${NOT_OFFICIAL}` }));

const setNow = () => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { ...SET, cards: [] });
const cardId = (c) => `fan.hail-mary.card-${c.id}`;

// The rides alone, on the cards as they are: no picture is taken again.
if (process.argv.includes("--rides")) {
  const set = setNow();
  writeFileSync(FILE, `${JSON.stringify({ ...SET, cards: set.cards.map((k) => withRide(k.id.replace("fan.hail-mary.card-", ""), k)) }, null, 1)}\n`);
  console.log(`hail mary postcards: ${Object.keys(RIDES).length} rides written`);
  process.exit(0);
}

if (process.argv.includes("--check")) {
  const set = setNow();
  const bad = CARDS.flatMap((c, i) => {
    const k = set.cards[i];
    if (k?.id !== cardId(c)) return [`${c.name}: not card ${i + 1}`];
    return [
      ...(k.caption === c.caption && k.name === c.name ? [] : [`${c.name}: its words are old`]),
      ...(/^data:image\//.test(k.stamp ?? "") ? [] : [`${c.name}: no stamp`]),
      ...(JSON.stringify(withRide(c.id, k)) === JSON.stringify(k) ? [] : [`${c.name}: its ride is old (--rides)`]),
      ...(k.world?.how !== "clip" ? [`${c.name}: its world is ${k.world?.how}`] : []),
      ...((k.world?.ships?.list ?? []).length === (c.ship ? (c.many ?? 1) : 0) ? [] : [`${c.name}: it carries ${(k.world?.ships?.list ?? []).length} ships`]),
    ];
  });
  if (!set.story) bad.push("the set does not say it is a story");
  const dated = set.cards.map((k) => k.bookmark.at_s);
  if (dated.some((t, i) => t === undefined || (i && t < dated[i - 1]))) bad.push("its dates do not run in the story's order");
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

/** The campaign's clock moved on to the card's own date, if it has one. */
async function setClock(page, c) {
  if (ON[c.id] === undefined) return;
  const r = await page.evaluate((to) => window.sse.drive("go", { to }), { scope: scopeOf(page), scale: "system", instrument: "sse.workspace.gm", at_s: ON[c.id] });
  if (r.status !== "done") throw new Error(`${c.name}: its date: ${JSON.stringify(r)}`);
  await page.getByText("Make this now").click({ timeout: 60000 });
  await page.getByText("Make this now").waitFor({ state: "detached", timeout: 60000 });
  await page.waitForTimeout(2000);
}
const scopeOf = (page) => decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0];
/** Every star of the flight entered in the campaign, so that each is where it is measured to be: its address by the pack's name. */
async function enterStars(page, c) {
  const at = {};
  for (const id of ["sol", ...["40_eridani", "tau_ceti"].filter((x) => [c.flight.from, c.flight.to, c.flight.then].includes(x))]) {
    const was = scopeOf(page);
    if (id !== "sol") {
      await openSystem(page, id);
      await page.waitForFunction((w) => !decodeURIComponent(location.href).includes(`${w}/`) && !decodeURIComponent(location.href).endsWith(w), was, { timeout: 60000 }).catch(() => {});
      for (let i = 0; i < 100 && scopeOf(page) === was; i++) await page.waitForTimeout(200);
    }
    at[id] = scopeOf(page);
  }
  return at;
}

/** Fly her, and stand the camera by her at the card's moment. Dates are exact whole seconds, so they are bigints here. */
async function fly(page, workers, c, systems, scope, drive) {
  const f = c.flight;
  const { kernelAsk } = await import("../tests/ui/nav.mjs");
  await page.waitForFunction((s) => globalThis.shipsAsked?.includes(`"${s}"`), scope, { timeout: 60000 });
  await page.waitForTimeout(2500);
  const t = BigInt((await page.evaluate(() => globalThis.shipsAsked)).match(/"at_s":\s*(\d+)/)[1]);
  let own, ships;
  for (const w of workers.filter((x) => /kernel/.test(x.url()))) {
    ships = await kernelAsk([w], { op: "ships_at", system: scope, at_s: t });
    if (ships.ships?.length) { own = [w]; break; }
  }
  const ask = async (q, kind) => {
    const r = await kernelAsk(own, q);
    if (r.type !== kind) throw new Error(`${c.name}: ${q.op}: ${JSON.stringify(r).slice(0, 600)}`);
    return r;
  };
  const here = (q, kind) => ask({ system: scope, ...q }, kind);
  const id = (n) => ships.ships.find((s) => s.name === n)?.construct;
  const beetles = ["John", "Paul", "George", "Ringo"].map(id).filter(Boolean);
  const mary = ships.ships.find((s) => !beetles.includes(s.construct) && s.source === "record").construct;
  // The Shipyard's own figures for the design, but with nothing kept back: these spend all they carry.
  const figures = async (design) => {
    const { record } = (await ask({ op: "ship_sums", design: `fan.hail-mary.${design}` }, "ship_sums_are")).sums;
    return { ...record, reserve: 0 };
  };
  const plan = async (ship, to, drift) => {
    const r = await ask({ op: "plan_voyage", from: systems[f.from], to: systems[to], home: systems.sol, ship, ...(drift ? { drift: { at_pc: drift.at_pc, v_km_s: drift.v_km_s } } : {}) }, "voyage_planned");
    const leg = r.voyage.voyage?.legs?.[0];
    if (!leg) throw new Error(`${c.name}: no way there: ${JSON.stringify(r.voyage.refusals)}`);
    console.log(`${c.name}: ${leg.words}`);
    return leg;
  };
  const steps = (days) => Math.ceil((days * 86400) / 320) * 320;
  const commit = (who, leg, from) => here({ op: "commit_flight", construct: who, at_s: t + BigInt(from), legs: [{ from_s: t + BigInt(from), to_s: t + BigInt(from + steps(leg.home_days)), mark: "planned", state: { kind: "between_stars", leg } }] }, "flight_committed");
  const now = async (who, s) => (await here({ op: "flight_now", construct: who, at_s: t + BigInt(s) }, "flight_now_is")).now;

  const hers = await figures("hail-mary");
  // Carried in a ring round her hull, her nose along her flight, as the screen's own Attach leaves a carrier pointed.
  for (const [i, b] of beetles.entries()) {
    const a = (i * Math.PI) / 2 + 0.5, out = [0, Math.cos(a), Math.sin(a)];
    await here({ op: "mount_construct", address: b, on: mary, place: "outside", authored: true, at_s: t, berth: { at_m: [-6, 4.6 * out[1], 4.6 * out[2]], x: [1, 0, 0], y: [0, 1, 0], out }, heading: { of: "orbit", x: [0, 1, 0], y: [0, 0, 1] } }, "construct_mounted");
  }
  const first = await plan(hers, f.to);
  await commit(mary, first, f.leaves_s);
  let [at, way] = [f.leaves_s + Math.round((first.home_days * 43200) / 320) * 320, first.to_pc.map((x, k) => x - first.from_pc[k])];
  if (f.at !== "half") {
    const off = f.leaves_s + f.off_s, lit = off + f.beetles_s, stops = off + f.stops_s;
    await here({ op: "change_flight", construct: mary, change: "cancel", when_s: t + BigInt(off), at_s: t + BigInt(off) }, "flight_changed");
    for (const b of beetles) await here({ op: "release_construct", address: b, push_m_s: 0.03, at_s: t + BigInt(off) }, "construct_released");
    const theirs = await figures("beetle");
    for (const b of beetles) await commit(b, await plan(theirs, f.to, await now(b, lit)), lit);
    const on = await plan(hers, f.then, await now(mary, stops));
    await commit(mary, on, stops);
    if (f.at === "lit") at = lit;
    else [at, way] = [stops + steps(on.leaves.stops.home_days) + 320, on.to_pc.map((x, k) => x - on.leaves.stops.at_pc[k])];
  }
  const unit = (v) => v.map((x) => x / Math.hypot(...v)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const u = unit(way), side = unit(cross(u, [0, 0, 1])), up = cross(side, u), [back, right, high] = c.camera.eye;
  const eye = unit(u.map((x, k) => right * side[k] + high * up[k] - back * x));
  const PRESENT = 435494880000000000n;
  const to = { scope, scale: "system", instrument: "sse.workspace.gm", selected: mary, at_s: Number(t - PRESENT) + at, view: { style: "true", seen: "free", hud: false, ...(c.camera.band ? { band: c.camera.band } : {}) } };
  await drive("go", { to });
  await page.waitForTimeout(3000);
  await page.locator("[data-go-beside]").click({ timeout: 60000 });
  await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
  await drive("go", { to: { ...to, pose: { about: mary, eye_dir: eye, eye_m: c.camera.eye_m, up, fov_deg: 45, exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1], frame: "still" } } });
  await page.waitForTimeout(3000);
  if (!c.camera.band) await page.waitForSelector(".s3d[data-sky-stars]:not([data-sky-stars='0'])", { timeout: 120000 });
  await settled(page, "rest", { timeout: 60000 }).catch((e) => console.log(`${c.name}: ${e.message}`));
}

async function setSampler(page, c) {
  const hold = page.locator("[data-hold]");
  await hold.waitFor({ timeout: 60000 });
  await hold.locator("summary").click();
  await hold.locator("[data-hold-go]").click();
  await page.locator("[data-hold-note]").waitFor({ timeout: 90000 });
  console.log(`${c.name}: ${await page.locator("[data-hold-note]").innerText()}`);
  await page.locator("[data-go-beside]").click({ timeout: 60000 });
  await page.locator("[data-held] dl").waitFor({ timeout: 120000 });
  const seat = page.locator(`[data-held-seat="${c.hold.seat}"]`);
  await seat.click();
  await page.waitForFunction(() => !document.querySelector("[data-godown]")?.hasAttribute("data-flying"), undefined, { timeout: 60000 });
  await page.waitForTimeout(2500);
}

async function make(browser, c) {
  // Each card on a browser of its own: a page holds only so many drawing contexts.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const workers = [];
  page.on("worker", (w) => workers.push(w));
  if (c.flight) {
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (m, ...rest) {
        if (typeof m?.request === "string" && m.request.includes('"ships_at"')) globalThis.shipsAsked = m.request;
        return send.call(this, m, ...rest);
      };
    });
  }
  await startAt(page, server.base, ...(c.flight ? ["sol"] : []));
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
    const systems = c.flight ? await enterStars(page, c) : null;
    await openSystem(page, c.system);
    await desk(page, "Edit");
    const mark = page.locator(`.area-chart .body[aria-label^="${c.body}"]`).first();
    await mark.waitFor({ timeout: 60000 });
    await setClock(page, c);
    if (!c.round_au) await mark.locator(".hit").click();
    await page.waitForTimeout(500);
    const drive = async (command, args) => {
      const r = await page.evaluate(([x, y]) => window.sse.drive(x, y), [command, args]);
      if (r.status !== "done") throw new Error(`${c.name}: ${command}: ${JSON.stringify(r)}`);
    };
    await drive("add_construct", {});
    if (c.round_au) await drive("type_add", {});
    const form = page.locator("[data-add-construct]");
    if (c.round_au) await form.locator("[data-construct-au]").fill(String(c.round_au), { timeout: 60000 });
    await form.locator(`[data-construct-${c.many || c.ship.endsWith(".beetles") ? "group" : "design"}="${c.ship}"]`).click({ timeout: 60000 });
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 60000 });
    const scope = decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)[0];
    const one = (n) => `${scope}${c.round_au ? "" : `/body:${c.body.toLowerCase()}`}/ship:${n}`;
    if (c.flight) await fly(page, workers, c, systems, scope, drive);
    // Each in its state, the first last, so the view goes beside her.
    for (let n = c.flight ? 0 : (c.many ?? 1); n >= 1; n--) {
      await drive("select", { address: one(n) });
      await page.locator("[data-heading]").waitFor({ timeout: 60000 });
      if (c.state) await page.locator(`[data-craft-state] [data-to-state="${c.state}"]`).click({ timeout: 30000 });
      await page.waitForTimeout(1000);
      if (c.points) await page.locator("[data-heading]").selectOption(c.points);
      await page.waitForTimeout(1000);
    }
    if (c.join) {
      await drive("select", { address: one(2) });
      const row = page.locator("[data-ship-card] [data-craft-held]");
      // The choice is dropped when the list of ships is read again under it, so it is made until it holds.
      for (let i = 0; i < 6 && !(await row.locator("[data-attach-at]").count()); i++) {
        await row.locator("[data-attach-to]").selectOption(one(1), { timeout: 60000 });
        await row.locator("[data-attach-at]").waitFor({ timeout: 15000 }).catch(() => {});
      }
      await row.locator("[data-attach-min]").fill(String(c.join.over_min));
      await row.locator("[data-attach]").click();
      await row.getByText(/Coming in to|Attached to/).waitFor({ timeout: 60000 });
      if (c.join.let_go_s) {
        await drive("go", { to: { scope, scale: "system", instrument: "sse.workspace.gm", selected: one(2), at_s: (ON[c.id] ?? NOW_S[c.system]) + c.join.let_go_s } });
        await page.getByText("Make this now").click();
        await page.getByText("Make this now").waitFor({ state: "detached", timeout: 60000 });
        await page.waitForTimeout(3000);
        await row.locator("[data-detach]").click();
        await row.locator("[data-attach-to]").waitFor({ timeout: 60000 });
      }
    }
    if (c.hold) {
      // Held over the world with her line let down, by the form on her own card; then the view beside her.
      await setSampler(page, c);
    } else if (!c.flight) {
    const beside = one(c.camera.on ?? 1);
    await drive("select", { address: beside });
    await page.waitForTimeout(1000);
    await page.locator("[data-go-beside]").click({ timeout: 60000 });
    await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    const { after_s, eye, up, eye_m } = c.camera;
    const pose = { about: beside, eye_dir: eye, eye_m, up, fov_deg: 45, exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1], frame: "still" };
    await drive("go", { to: { scope, scale: "system", instrument: "sse.workspace.gm", selected: beside, view: { style: "true", seen: "free", hud: false }, pose, at_s: (ON[c.id] ?? NOW_S[c.system]) + after_s } });
    await page.waitForTimeout(1500);
    await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    await settled(page, "rest", { timeout: 60000 }).catch((e) => console.log(`${c.name}: ${e.message}`));
    }
  } else {
    await go(page, "system");
    await openSystem(page, c.system);
    const first = c.body ?? (c.system === "tau_ceti" ? "Adrian" : "Erid");
    const mark = page.locator(`.area-chart .body[aria-label^="${first}"]`).first();
    await mark.waitFor({ timeout: 60000 });
    await setClock(page, c);
    if (c.body) {
      await mark.locator(".hit").click();
      await go(page, "body");
      await page.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-facing]) canvas", { timeout: 60000 });
      await view(page, "View style", "True");
      if (c.weather) {
        const on = page.locator("[data-weather-controls] button", { hasText: "Today's weather" }).first();
        await on.scrollIntoViewIfNeeded();
        const globe = page.locator("[data-body] canvas").first();
        await settled(page, "rest", { timeout: 90000 }).catch((e) => console.log(`${c.name}: ${e.message}`));
        const bare = await globe.screenshot();
        await on.click();
        await page.waitForSelector('[data-weather-controls][data-weather="on"]', { timeout: 60000 });
        // The day has been read; the globe draws it seconds later, and a picture asked for before that can run out of time.
        for (let i = 0; i < 60 && bare.equals(await globe.screenshot()); i++) await page.waitForTimeout(1000);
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
  await page.locator("[data-postcard-drawn]").waitFor({ state: "attached", timeout: 240000 }).catch(async (e) => {
    throw new Error(`${c.name}: its picture did not come (${e.name}): ${(await page.locator("[data-postcard]").first().innerText().catch(() => "no card")).slice(0, 500)}`);
  });
  await page.locator("[data-postcard-turn]").first().click();
  await page.locator("[data-postcard-back]").getByRole("button", { name: "Send" }).click();
  const box = page.locator("[data-postcard-sendbox]");
  // What a GM places is theirs until shown, so Send leaves it out until told: a card of a ship is told.
  await box.locator("[data-postcard-whatgoes], [data-postcard-refused]").first().waitFor({ timeout: 60000 });
  if (await box.locator("[data-postcard-leave]").count()) await box.locator("[data-postcard-leave]").uncheck();
  await box.locator("[data-postcard-whatgoes]").waitFor({ timeout: 30000 });
  await box.locator("[data-postcard-message-input]").fill("");
  const [download] = await Promise.all([page.waitForEvent("download"), box.locator("[data-postcard-file]").click()]);
  const card = JSON.parse(readFileSync(await download.path(), "utf8"));
  if (!card.bookmark?.pose && !card.bookmark?.aloft && !card.bookmark?.view?.aloft) throw new Error(`${c.name}: the shutter kept no camera`);
  if (!/^data:image\//.test(card.stamp ?? "")) throw new Error(`${c.name}: no stamp came with it`);
  if (looks) writeFileSync(`${looks}/${c.id}.webp`, Buffer.from(card.stamp.split(",")[1], "base64"));
  if (c.weather && !card.bookmark.view?.weather) throw new Error(`${c.name}: the weather is not on it`);
  await ctx.close();
  return withRide(c.id, { ...card, id: cardId(c), name: c.name, caption: c.caption, bookmark: { ...card.bookmark, id: c.id, name: c.name } });
}

try {
  const browser = pinClock(await chromium.launch());
  const left = CARDS.filter((c) => !only || only.includes(c.id));
  // Two at a time; each is written as it is made, in the list's order, so a run that stops half way keeps what it has.
  const hand = async () => {
    for (let c = left.shift(); c; c = left.shift()) {
      const card = await make(browser, c).catch(async (e) => {
        // What was on the screen when it stopped, for whoever has to find out why.
        if (looks) for (const [i, p] of browser.contexts().flatMap((x) => x.pages()).entries()) await p.screenshot({ path: `${looks}/stopped-${i}.png` }).catch(() => {});
        throw e;
      });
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
