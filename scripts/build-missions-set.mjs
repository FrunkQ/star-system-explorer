// The History of spaceflight pack's "Missions" set (travelogues TL6, SSE4-travelogues-design.md section 7): one
// postcard per craft whose log is worth riding, made in the built shell exactly as a GM makes one (the pack opened as a
// `?spaceflight=` folder, Roll call to a date on the flight, the craft followed on Chart 3D, the shutter, Send, Save
// file), then written into the pack's `provides.other.postcard_sets`. Each card is kept for the campaign that holds
// the pack's own world (the set's `here`, the Sun's address as the pack's flight logs write it): its world is "here",
// its route points at the craft's whole log from its first event to its last, and it arrives along the route with a
// stop at each event. Nothing of the flight is copied into the card: the log stays the one record of it.
// Usage: scripts/build-shell.sh first, then node scripts/build-missions-set.mjs [--check].
// --check rebuilds nothing: it reads the set and says whether every card reads, has a stamp, and points at a log the
// pack holds over that log's own events.
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PACK = "store-packs/sol-today";
const PACK_JSON = join(PACK, "pack.json");
// The pack's own name for the Sun, as its flight logs write it (logs/*.json `around`).
const HERE = "u:sol/sys:sun";
const SET = { schema: "sse.postcards/1", id: "sse.sol-today.missions", title: "Missions", here: HERE };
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
// system. A planet's address in a campaign's Sol is the sheet's worlds round the Sun in sheet order (body:2 the Earth).
const SOL = JSON.parse(readFileSync("packs/base-sol/pack.json", "utf8")).provides.other.systems.sol.bodies;
const byId = new Map(SOL.map((b) => [b.id, b]));
const planets = SOL.filter((b) => b.host === "sun").map((b) => b.id);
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
  return { on: [...tops].every((t) => t === "earth") ? `body:${planets.indexOf("earth")}` : null };
}

/** The logs worth riding, in launch order, with each one's route over its own events. */
function missions() {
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

function setNow() {
  const pack = JSON.parse(readFileSync(PACK_JSON, "utf8"));
  return { pack, set: (pack.provides?.other?.postcard_sets ?? []).find((s) => s.id === SET.id) ?? null };
}

if (process.argv.includes("--check")) {
  const { set } = setNow();
  const want = missions();
  const bad = [];
  if (!set) bad.push("no Missions set in the pack");
  else {
    if (set.here !== HERE) bad.push(`its here is ${set.here}, not ${HERE}`);
    for (const m of want) {
      const c = set.cards.find((x) => x.bookmark?.route?.ship === m.construct);
      if (!c) bad.push(`${m.name}: no card`);
      else {
        if (!/^data:image\//.test(c.stamp ?? "")) bad.push(`${m.name}: no stamp`);
        if (c.world?.how !== "here" || c.bookmark.scope !== HERE) bad.push(`${m.name}: not kept for the pack's own Sol`);
        if (c.bookmark.route.from_s !== m.from_s || c.bookmark.route.to_s !== m.to_s) bad.push(`${m.name}: its route is not its log's events`);
        if (!c.bookmark.travel?.along || c.bookmark.travel.from) bad.push(`${m.name}: it does not arrive along its route`);
      }
    }
    const extra = set.cards.filter((c) => !want.some((m) => m.construct === c.bookmark?.route?.ship)).map((c) => c.name);
    if (extra.length) bad.push(`cards for logs not worth riding: ${extra.join(", ")}`);
  }
  console.log(bad.length ? `missions set: ${bad.join("; ")}` : `missions set: ${set.cards.length} postcards, one per log worth riding, each with a stamp and its route`);
  process.exit(bad.length ? 1 : 0);
}

// The browser only to make the set: --check needs none.
await import("../tests/ui/chart-first.mjs");
const { go, pinClock } = await import("../tests/ui/nav.mjs");
const { chromium, serve } = await import("../tests/ui/harness.mjs");
const server = await serve();
const base = server.base;

try {
  const browser = pinClock(await chromium.launch());
  const cards = [];
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  for (const m of missions()) {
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
    await page.getByRole("button", { name: "3D", exact: true }).first().click();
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
    // any other keeps the chart's own framing of the Sun's system. Fudge TL6-F1: the front draws the system, not the
    // craft's track (the still tier draws no ships yet), so it is not yet framed on the route itself.
    const sys = decodeURIComponent(await page.evaluate(() => location.hash)).match(/(u:[^/]+\/sys:[^/?&#]+)/)?.[1];
    if (!sys) throw new Error(`${m.name}: no system in the address`);
    if (m.frame.on) await drive("camera", { address: `${sys}/${m.frame.on}`, move: "frame" });
    const sent = await shoot();
    await ctx.close();
    // Kept for the pack's own Sol: its addresses are the pack's (the campaign's own Sol is put in when a campaign
    // holds the pack, `placeSet`), its date is its route's start, and it arrives along the route, a stop at each event.
    const move = (a) => (typeof a === "string" && (a === sys || a.startsWith(`${sys}/`)) ? HERE + a.slice(sys.length) : a);
    const b = sent.bookmark;
    const last = m.events.at(-1);
    cards.push({
      schema: sent.schema,
      id: `${SET.id}.${m.construct}`,
      name: m.name,
      caption: `From its launch on ${dateWords(m.from_s)} to its ${KIND[last.kind] ?? last.kind} on ${dateWords(m.to_s)}: ${m.events.length} events from its flight log, each with where the figure came from.`,
      bookmark: {
        ...b,
        id: m.construct,
        name: m.name,
        scope: HERE,
        at_yr: 0,
        selected: move(b.selected),
        ...(b.pose ? { pose: { ...b.pose, about: move(b.pose.about), ...(b.pose.look && "at" in b.pose.look ? { look: { at: move(b.pose.look.at) } } : {}) } } : {}),
        route: { ship: m.construct, from_s: m.from_s, to_s: m.to_s },
        travel: { schema: "sse.approach/1", stops: "each", hud: "at_stops", words: "captions", pace: "stately", style: "true", along: true },
      },
      world: { how: "here" },
      credit: ["SSE4"],
      stamp: sent.stamp,
    });
    console.log(`made ${m.name} at ${day} (${Math.round(JSON.stringify(cards.at(-1)).length / 1024)} KB)`);
  }
  await browser.close();
  const { pack, set } = setNow();
  const keep = only && set ? set.cards.filter((c) => c.bookmark?.route?.ship !== only) : [];
  const all = [...keep, ...cards].sort((a, b) => a.bookmark.route.from_s - b.bookmark.route.from_s);
  const other = pack.provides.other;
  other.postcard_sets = [...(other.postcard_sets ?? []).filter((s) => s.id !== SET.id), { ...SET, cards: all }];
  writeFileSync(PACK_JSON, `${JSON.stringify(pack, null, 2)}\n`);
  console.log(`wrote ${all.length} postcards to ${PACK_JSON}`);
} finally {
  server.kill();
}
