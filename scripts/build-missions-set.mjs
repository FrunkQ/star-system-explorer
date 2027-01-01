// The History of spaceflight pack's "Missions" set (travelogues TL6, SSE4-travelogues-design.md section 7): one
// postcard per craft whose log is worth riding, made in the built shell exactly as a GM makes one (the pack opened as a
// `?spaceflight=` folder, Roll call to a date on the flight, the craft followed on Chart 3D, the shutter, Send, Save
// file), then written into the pack's `provides.other.postcard_sets`. Each card is kept for the campaign that holds
// the pack's own world (the set's `here`, the Sun's address as the pack's flight logs write it): its world is "here",
// its route points at the craft's whole log from its first event to its last, and it arrives along the route with a
// stop at each event. Nothing of the flight is copied into the card: the log stays the one record of it.
// Usage: scripts/build-shell.sh first, then node scripts/build-missions-set.mjs [--only=ID] [--faces] [--check].
// Its picture is the flight's whole route with the craft that flew it (PC10), so once the cards are written each is
// opened on the wall of a campaign that holds the pack and its craft, and the face drawn there is kept. --faces does
// only that, to the cards already in the set, with their dates and captions read again from the logs. Needs the
// spaceflight parts pack beside it. --looks=DIR also writes each face as a picture file.
// --check rebuilds nothing: it reads the set and says whether every card reads, has a stamp, and points at a log the
// pack holds over that log's own events.
// --pack=for-all-mankind or --pack=starship-to-mars makes that pack's "Journeys" (TL8) instead: the flights listed in
// OTHERS below, each over the days given, kept in the pack's postcards.json, which its own build script puts in the pack
// (run that before and after). Their cards need no browser of their own; only their faces are drawn in one.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { STAMP_MOST_CHARS, STAMP_SIDE } from "../packages/ui-contract/src/index.ts";

const day = (y, m, d) => Date.UTC(y, m - 1, d) / 1000 - Date.UTC(2000, 0, 1, 12) / 1000;
// The packs whose sets are a chosen few of their flights: which flight, what it is called, what its caption says and,
// for a craft that flew more than once, the days of the one flight. `on` is what its card is framed on (a base-sol row;
// absent: the Sun) and `width_au` how much of the Solar System then shows
// (`width_m` round the Earth; absent: out past the Moon). Distances are true, so the road and the worlds keep their shape.
const OTHERS = {
  "for-all-mankind": {
    set: "fan.for-all-mankind.journeys",
    needs: ["spaceflight-parts", "starship-parts", "for-all-mankind-parts"],
    build: "python3 -I scripts/for-all-mankind/build_timeline.py",
    rides: [
      { ship: "fam-first-landing", name: "The first Moon landing", on: "earth", says: "The flight that beat Apollo 11 to the Moon, from Baikonur and home again." },
      { ship: "fam-apollo-11", name: "Apollo 11, second to the Moon", on: "earth", says: "Three weeks after the Soviet landing: Apollo 11 to the Moon and back." },
      { ship: "fam-venera-7", name: "Venera 7", width_au: 2.6, says: "Out to Venus and down through its air." },
      { ship: "fam-phoenix", name: "Phoenix races for Mars", width_au: 3.6, from: day(1994, 10, 1), to: day(1995, 2, 25), says: "The hotel turned ship, on its way to Mars in the race of 1994." },
      { ship: "fam-sojourner-1", name: "Sojourner lands on Mars", width_au: 3.6, from: day(1994, 10, 1), to: day(1995, 2, 25), says: "NASA's ship in the race of 1994, down on Mars in February 1995." },
      { ship: "fam-sojourner-1", key: "titan", name: "Sojourner-T to Titan", width_au: 22, from: day(2012, 7, 1), to: day(2013, 1, 25), says: "The same ship refitted, from Mars out to Saturn's largest moon." },
    ],
  },
  "starship-to-mars": {
    set: "fan.starship-to-mars.journeys",
    needs: ["spaceflight-parts", "starship-to-mars-craft"],
    build: "python3 -I scripts/starship-to-mars/build_timeline.py",
    rides: [
      { ship: "stm-transfer-target", name: "The first propellant transfer", on: "earth", width_m: 4e7, says: "One Starship filled by another in orbit, then home." },
      { ship: "stm-2028-ship-1", name: "The first ship to Mars", width_au: 3.6, from: day(2028, 12, 8), says: "Filled in orbit, then seven months out and down on the engines, with nobody aboard." },
      { ship: "stm-2033-crew-ship-1", name: "A crew to Mars", width_au: 3.6, from: day(2033, 4, 4), says: "Twenty-four people on the quick road to Mars." },
      { ship: "stm-2033-ship-20", name: "To Mars and back", width_au: 3.6, from: day(2033, 5, 4), says: "Our own Mars-only ship: out, fifteen months on the ground, and home on propellant made there." },
    ],
  },
};
const OF = process.argv.find((a) => a.startsWith("--pack="))?.slice(7) ?? "sol-today";
const OTHER = OTHERS[OF] ?? null;
if (!OTHER && OF !== "sol-today") throw new Error(`no set is made for ${OF}`);
const PACK = `store-packs/${OF}`;
const PACK_JSON = join(PACK, OTHER ? "postcards.json" : "pack.json");
// The pack's own name for the Sun, as its flight logs write it (logs/*.json `around`).
const HERE = "u:sol/sys:sun";
const SET = { schema: "sse.postcards/1", id: OTHER?.set ?? "sse.sol-today.missions", title: OTHER ? "Journeys" : "Missions", here: HERE };
// A log is worth riding when it is one of the pack's showcase logs (a file at the top of logs/, written in full) with
// at least this many events: launch, the burns and fly-bys, and how it ended.
const EVENTS_MOST_FEW = 3;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dateWords = (s) => {
  const d = new Date(J2000_MS + s * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const KIND = { launch: "launch", landing: "landing", entry: "entry", capture: "capture", flyby: "fly-by", burn: "burn", split: "separation", join: "docking", stop: "stop", turnover: "turnover" };

// What a card is framed on, from the places its log names and the Solar System's own sheet (packs/base-sol): a flight
// that only ever names the Earth and its Moon is framed on the Earth; any other keeps the chart's framing of the Sun's
// system. A world's address in a campaign's Sol is its row's own id in the sheet (`body:earth`).
const SOL = JSON.parse(readFileSync("packs/base-sol/pack.json", "utf8")).provides.other.systems.sol.bodies;
const byId = new Map(SOL.map((b) => [b.id, b]));
function frameOf(log) {
  const tops = new Set();
  for (const p of log.pieces) {
    const st = p.state ?? {};
    for (const a of [st.around, st.body, typeof st.course === "object" ? st.course?.to : null]) {
      for (const [, id] of typeof a === "string" ? a.matchAll(/body:([a-z0-9-]+)/g) : []) {
        let b = byId.get(id);
        while (b?.host && b.host !== "sun") b = byId.get(b.host);
        tops.add(b?.id ?? id);
      }
    }
  }
  return { on: [...tops].every((t) => t === "earth") ? "body:earth" : null };
}

/** A listed flight of another pack: its log over the days given, from its first event or change of course to its last. */
function rideOf(r) {
  const log = JSON.parse(readFileSync(join(PACK, "logs", `${r.ship}.json`), "utf8"));
  const inside = (s) => typeof s === "number" && s >= (r.from ?? -Infinity) && s <= (r.to ?? Infinity);
  const events = (log.events ?? []).filter((e) => inside(e.at_s) && e.type !== "end_of_mission").sort((a, b) => a.at_s - b.at_s);
  // A flight whose log has no events of its own (the Phoenix) goes from where its course starts to where it ends.
  const course = log.pieces.find((p) => p.state.kind === "course" && inside(p.from_s) && inside(p.to_s));
  const [from_s, to_s] = events.length ? [events[0].at_s, events.at(-1).at_s] : [course?.from_s, course?.to_s];
  if (from_s === undefined || !(to_s > from_s)) throw new Error(`${r.name}: its log has no flight in those days`);
  return { construct: r.ship, id: r.key ? `${r.ship}-${r.key}` : r.ship, name: r.name, from_s, to_s, events, on: r.on, width_au: r.width_au, width_m: r.width_m, says: r.says };
}
/** Its card, as the shutter keeps one of the chart: the camera over the Earth, or wide enough for its road. */
function cardOf(m) {
  const about = `${HERE}/${m.on ? `body:${m.on}` : "star:sun"}`;
  const AU_M = 149597870700;
  const eye_m = (m.on ? (m.width_m ?? 9e8) : m.width_au * AU_M) / 2 / Math.tan(Math.PI / 8);
  return {
    schema: "sse.postcard/1",
    id: `${SET.id}.${m.id}`,
    name: m.name,
    caption: captionOf(m),
    bookmark: {
      schema: "sse.bookmark/2", id: m.id, name: m.name, scope: HERE, at_yr: 0, instrument: "sse.workspace.gm", scale: "system",
      view: { style: "3d", seen: "tilted", scale: "real", lens: "symbols" },
      selected: m.on ? about : m.construct,
      pose: { about, eye_dir: [0.7036188506395618, -0.48137155476559973, 0.5226872289306592], eye_m, up: [-0.4313923854949214, 0.2951314097554045, 0.8525245220595056], fov_deg: 45, exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1], frame: "still" },
      route: { ship: m.construct, from_s: m.from_s, to_s: m.to_s },
      travel: TRAVEL,
    },
    world: { how: "here" },
    credit: ["SSE4"],
  };
}
/** The card of a flight: a craft with two flights in one set has two, told apart by their days. */
const cardFor = (set, m) => set.cards.find((x) => x.bookmark?.route?.ship === m.construct && (!OTHER || x.bookmark.id === m.id));

/** The logs worth riding, in launch order, with each one's route over its own events. */
function missions() {
  if (OTHER) return OTHER.rides.map(rideOf);
  const ix = JSON.parse(readFileSync(join(PACK, "logs/index.json"), "utf8"));
  const out = [];
  for (const row of ix.logs) {
    if (row.path.includes("/")) continue;
    const log = JSON.parse(readFileSync(join(PACK, "logs", row.path), "utf8"));
    // The ride is the flight: an end of mission (scripts/spaceflight/add_mission_ends.py, dated or estimated) says
    // the craft went dead and drifts on, which greys it on the chart but is no stop on its journey.
    const ev = [...(log.events ?? [])].filter((e) => e.type !== "end_of_mission").sort((a, b) => a.at_s - b.at_s);
    if (ev.length < EVENTS_MOST_FEW) continue;
    const from_s = ev[0].at_s;
    const to_s = ev.at(-1).at_s;
    out.push({ construct: log.construct, name: log.name, from_s, to_s, events: ev, mid_s: ev[Math.floor(ev.length / 2)].at_s, frame: frameOf(log) });
  }
  return out.sort((a, b) => a.from_s - b.from_s);
}

const TRAVEL = { schema: "sse.approach/1", stops: "each", hud: "at_stops", words: "captions", pace: "stately", style: "true", along: true };
const captionOf = (m) => {
  if (OTHER) return `${m.says} ${dateWords(m.from_s)} to ${dateWords(m.to_s)}.`;
  const last = m.events.at(-1);
  return `From its launch on ${dateWords(m.from_s)} to its ${last.type === "arrive" ? "arrival" : KIND[last.kind] ?? last.kind} on ${dateWords(m.to_s)}: ${m.events.length} events from its flight log, each with where the figure came from.`;
};
const writeSet = (pack, cards) => {
  if (OTHER) return writeFileSync(PACK_JSON, `${JSON.stringify({ ...SET, cards }, null, 1)}\n`);
  const other = pack.provides.other;
  other.postcard_sets = [...(other.postcard_sets ?? []).filter((s) => s.id !== SET.id), { ...SET, cards }];
  writeFileSync(PACK_JSON, `${JSON.stringify(pack, null, 2)}\n`);
};

function setNow() {
  if (OTHER) return { pack: null, set: existsSync(PACK_JSON) ? JSON.parse(readFileSync(PACK_JSON, "utf8")) : null };
  const pack = JSON.parse(readFileSync(PACK_JSON, "utf8"));
  return { pack, set: (pack.provides?.other?.postcard_sets ?? []).find((s) => s.id === SET.id) ?? null };
}

if (process.argv.includes("--check")) {
  const { set } = setNow();
  const want = missions();
  const bad = [];
  if (!set) bad.push(`no ${SET.title} set in the pack`);
  else {
    if (set.here !== HERE) bad.push(`its here is ${set.here}, not ${HERE}`);
    for (const m of want) {
      const c = cardFor(set, m);
      if (!c) bad.push(`${m.name}: no card`);
      else {
        if (!/^data:image\//.test(c.stamp ?? "")) bad.push(`${m.name}: no stamp`);
        if (c.world?.how !== "here" || c.bookmark.scope !== HERE) bad.push(`${m.name}: not kept for the pack's own Sol`);
        if (c.bookmark.route.from_s !== m.from_s || c.bookmark.route.to_s !== m.to_s) bad.push(`${m.name}: its route is not its log's events`);
        if (!c.bookmark.travel?.along || c.bookmark.travel.from) bad.push(`${m.name}: it does not arrive along its route`);
      }
    }
    const extra = set.cards.filter((c) => !want.some((m) => cardFor(set, m) === c)).map((c) => c.name);
    if (extra.length) bad.push(`cards for logs not worth riding: ${extra.join(", ")}`);
  }
  console.log(bad.length ? `${OF} set: ${bad.join("; ")}` : `${OF} set: ${set.cards.length} postcards, one per flight, each with a stamp and its route`);
  process.exit(bad.length ? 1 : 0);
}

// A listed set's cards are written straight off, each keeping the face it has: its pack must hold them to be drawn.
if (OTHER && !process.argv.includes("--faces")) {
  const had = setNow().set;
  writeSet(null, missions().map((m) => ({ ...cardOf(m), ...(had && cardFor(had, m)?.stamp ? { stamp: cardFor(had, m).stamp } : {}) })));
  execFileSync(OTHER.build, { shell: true, stdio: "inherit" });
  if (process.argv.includes("--no-faces")) process.exit(0);
}

// --no-faces stops there.
// The browser only to make the set: --check needs none.
await import("../tests/ui/chart-first.mjs");
const { go, more, pinClock, view } = await import("../tests/ui/nav.mjs");
const { chromium, serve, startAt } = await import("../tests/ui/harness.mjs");
const server = await serve();
const base = server.base;

/** Each card's face, as the wall draws it in a campaign with the pack and its craft. */
async function faces(browser, only) {
  const looks = process.argv.find((a) => a.startsWith("--looks="))?.slice(8);
  const { pack, set } = setNow();
  for (const m of missions()) {
    const c = cardFor(set, m);
    c.caption = captionOf(m);
    c.bookmark.route = { ship: m.construct, from_s: m.from_s, to_s: m.to_s };
  }
  writeSet(pack, set.cards);
  const dir = mkdtempSync(join(tmpdir(), "missions-"));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await startAt(page, base, "sol");
  await page.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 90000 });
  await more(page, "Campaign…");
  const box = page.getByRole("dialog", { name: "Campaign" });
  for (const p of OTHER ? [...OTHER.needs, OF] : ["spaceflight-parts", "sol-today"]) {
    // A pack that is one file already goes in as it is.
    const whole = !JSON.parse(readFileSync(`store-packs/${p}/pack.json`, "utf8")).provides?.other?.files;
    const file = whole ? `store-packs/${p}/pack.json` : join(dir, `${p}.json`);
    if (!whole) execFileSync(process.execPath, ["scripts/bundle-pack.mjs", `store-packs/${p}`, file]);
    await box.getByLabel("File", { exact: true }).setInputFiles(file);
    await box.locator("[data-pack-check]").waitFor({ timeout: 120000 });
    await box.getByRole("button", { name: "Add it to this campaign" }).click();
    await box.getByText(/^Added\./).waitFor({ timeout: 120000 });
  }
  await box.getByRole("button", { name: "Close", exact: true }).click();
  await go(page, "postcards");
  for (const c of set.cards) {
    if (only && c.bookmark.route.ship !== only && c.bookmark.id !== only) continue;
    await page.locator(`[data-postcard-row="set:${SET.id}"] [data-postcard-tile="${c.id}"]`).click();
    await page.locator("[data-postcard-drawn]").waitFor({ state: "attached", timeout: 180000 });
    const said = await page.locator("[data-postcard-wall]").innerText();
    if (!said.includes("'s route in true proportion")) throw new Error(`${c.name}: its face is not its route`);
    // The set's card shows its kept face when it is sent, so the new one is read off the drawing itself, as small and as
    // light as the wall keeps its own (STAMP_SIDE, STAMP_MOST_CHARS).
    const stamp = await page.evaluate(([side, most]) => {
      const from = document.querySelector("[data-postcard-drawn]");
      const c = document.createElement("canvas");
      c.width = c.height = side;
      c.getContext("2d").drawImage(from, 0, 0, side, side);
      return [0.9, 0.82, 0.74, 0.66, 0.5].map((q) => c.toDataURL("image/webp", q)).find((d) => d.length <= most) ?? null;
    }, [STAMP_SIDE, STAMP_MOST_CHARS]);
    if (!/^data:image\//.test(stamp ?? "")) throw new Error(`${c.name}: no stamp came with it`);
    c.stamp = stamp;
    if (looks) writeFileSync(join(looks, `${c.bookmark.id}.webp`), Buffer.from(stamp.split(",")[1], "base64"));
    console.log(`drew ${c.name} (${Math.round(stamp.length / 1024)} KB)`);
    await page.locator("[data-postcard-close]").first().click();
  }
  await ctx.close();
  rmSync(dir, { recursive: true });
  writeSet(pack, set.cards);
  console.log(`wrote ${set.cards.length} postcards to ${PACK_JSON}`);
}

try {
  const browser = pinClock(await chromium.launch());
  const cards = [];
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  for (const m of process.argv.includes("--faces") || OTHER ? [] : missions()) {
    if (only && only !== m.construct) continue;
    // Each card on a browser of its own: a page holds only so many drawing contexts.
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    await page.route((u) => u.pathname.startsWith("/sol-today/"), async (route) => {
      const rel = new URL(route.request().url()).pathname.slice("/sol-today/".length);
      const file = join(PACK, rel);
      if (!rel || rel.includes("..") || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      await route.fulfill({ status: 200, contentType: "application/json", body: readFileSync(file) });
    });
    await page.goto(`${base}?spaceflight=/sol-today/`);
    const panel = page.locator("[data-rollcall]");
    await panel.waitFor({ timeout: 60000 });
    await page.locator('.area-chart .body[aria-label^="Jupiter"]').first().waitFor({ timeout: 90000 });
    await go(page, "rollcall");
    await panel.waitFor({ timeout: 30000 });
    const day = dateWords(m.mid_s);
    await panel.locator("[data-rollcall-date]").click();
    await panel.locator("[data-rollcall-type]").fill(day);
    await panel.locator("[data-rollcall-type]").press("Enter");
    await page.waitForFunction((d) => document.querySelector("[data-rollcall-date]")?.textContent?.trim() === d, day, { timeout: 30000 });
    await go(page, "system");
    // The craft followed where the Sun's chart draws it apart from its world (one by the Earth sits inside the Earth's
    // mark there, and its card is framed on the Earth instead).
    // A craft not drawn apart on the Sun's chart at that date (still inside its world's mark, as at a launch or a
    // landing) is not followed: the card keeps the chart's framing, and its route still points at the log.
    if (!m.frame.on) {
      const ship = page.locator(`.area-chart [data-ship="${m.construct}"]`);
      if (await ship.waitFor({ state: "attached", timeout: 30000 }).then(() => true, () => false)) {
        await ship.dispatchEvent("pointerdown");
        await page.locator(`.area-chart [data-track="${m.construct}"] path`).first().waitFor({ state: "attached", timeout: 30000 });
      } else console.log(`${m.name}: not on the chart at ${day}; kept the chart's framing`);
    }
    await view(page, "View style", "3D");
    await page.locator("[aria-roledescription='3D chart']").waitFor({ timeout: 30000 });
    // The shutter, then Send and Save file: the card as it would travel, its stamp drawn by the wall from its camera.
    async function shoot() {
      let walled = false;
      for (let i = 0; i < 30 && !walled; i++) {
        const took = await page.evaluate(() => window.sse.drive("take_postcard", {}));
        walled = took.status === "done" && (await page.waitForSelector("[data-postcard-back]", { state: "attached", timeout: 2000 }).then(() => true, () => false));
      }
      if (!walled) throw new Error(`${m.name}: the shutter kept no postcard`);
      await page.locator("[data-postcard-drawn]").waitFor({ state: "attached", timeout: 90000 });
      await page.locator("[data-postcard-turn]").first().click();
      await page.locator("[data-postcard-back]").getByRole("button", { name: "Send" }).click();
      const box = page.locator("[data-postcard-sendbox]");
      await box.locator("[data-postcard-whatgoes]").waitFor({ timeout: 30000 });
      await box.locator("[data-postcard-message-input]").fill("");
      const [download] = await Promise.all([page.waitForEvent("download"), box.locator("[data-postcard-file]").click()]);
      const card = JSON.parse(readFileSync(await download.path(), "utf8"));
      if (!card.bookmark?.pose) throw new Error(`${m.name}: the shutter kept no camera`);
      if (!/^data:image\//.test(card.stamp ?? "")) throw new Error(`${m.name}: no stamp came with it`);
      return card;
    }
    async function drive(command, args) {
      const r = await page.evaluate(([c, a]) => window.sse.drive(c, a), [command, args]);
      if (r.status !== "done") throw new Error(`${m.name}: ${command} ${JSON.stringify(r)}`);
      await page.waitForTimeout(1500);
    }
    // A flight that stays by the Earth is framed on the Earth, as a GM frames it (the camera's Frame on the Earth);
    // any other keeps the chart's own framing of the Sun's system. This is only where a card
    // arrives: its front is drawn afterwards, framed on the route itself (faces, above).
    const sys = decodeURIComponent(await page.evaluate(() => location.hash)).match(/(u:[^/]+\/sys:[^/?&#]+)/)?.[1];
    if (!sys) throw new Error(`${m.name}: no system in the address`);
    if (m.frame.on) await drive("camera", { address: `${sys}/${m.frame.on}`, move: "frame" });
    const sent = await shoot();
    await ctx.close();
    // Kept for the pack's own Sol: its addresses are the pack's (the campaign's own Sol is put in when a campaign
    // holds the pack, `placeSet`), its date is its route's start, and it arrives along the route, a stop at each event.
    const move = (a) => (typeof a === "string" && (a === sys || a.startsWith(`${sys}/`)) ? HERE + a.slice(sys.length) : a);
    const b = sent.bookmark;
    cards.push({
      schema: sent.schema,
      id: `${SET.id}.${m.construct}`,
      name: m.name,
      caption: captionOf(m),
      bookmark: {
        ...b,
        id: m.construct,
        name: m.name,
        scope: HERE,
        at_yr: 0,
        selected: move(b.selected),
        ...(b.pose ? { pose: { ...b.pose, about: move(b.pose.about), ...(b.pose.look && "at" in b.pose.look ? { look: { at: move(b.pose.look.at) } } : {}) } } : {}),
        route: { ship: m.construct, from_s: m.from_s, to_s: m.to_s },
        travel: TRAVEL,
      },
      world: { how: "here" },
      credit: ["SSE4"],
      stamp: sent.stamp,
    });
    console.log(`made ${m.name} at ${day} (${Math.round(JSON.stringify(cards.at(-1)).length / 1024)} KB)`);
  }
  if (cards.length) {
    const { pack, set } = setNow();
    const keep = only && set ? set.cards.filter((c) => c.bookmark?.route?.ship !== only) : [];
    writeSet(pack, [...keep, ...cards].sort((a, b) => a.bookmark.route.from_s - b.bookmark.route.from_s));
  }
  await faces(browser, only);
  if (OTHER) execFileSync(OTHER.build, { shell: true, stdio: "inherit" });
  await browser.close();
} finally {
  server.kill();
}
