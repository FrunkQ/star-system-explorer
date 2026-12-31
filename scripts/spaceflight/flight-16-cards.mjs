// The History of spaceflight pack's "Flight 16" set (LP6): three postcards that go on to one another by themselves, so the
// first one pressed is the whole flight: the launch with the booster's catch, the orbits, and the ship's catch. Nothing of
// the flight is copied into them: the launch and the way down are flown by the kernel each time from the parts pack's
// Starship V3, and the orbits are ridden from the flight's own log.
// Usage: node scripts/spaceflight/flight-16-cards.mjs [--check]
//        node scripts/spaceflight/flight-16-cards.mjs --faces  (scripts/build-shell.sh first: draws the fronts)
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { STAMP_MOST_CHARS, STAMP_SIDE, checkPostcard } from "../../packages/ui-contract/src/index.ts";

const PACK = "store-packs/sol-today";
const FILE = join(PACK, "pack.json");
const ID = "sse.sol-today.flight-16";
const HERE = "u:sol/sys:sun";
const EARTH = `${HERE}/body:earth`;
const SHIP = "starship-flight-16";

const log = JSON.parse(readFileSync(join(PACK, "logs", `${SHIP}.json`), "utf8"));
const orbits = log.pieces.filter((p) => p.state.kind === "orbit");
const down = log.pieces.find((p) => p.state.kind === "landed");
const pad = { lat_deg: down.state.lat_deg, lon_deg: down.state.lon_deg };
const up_s = log.pieces[0].from_s;
/** Its orbit's tilt to the equator, degrees (GCAT; the log's own figures are to the ecliptic). It left to the south-east, over the Gulf; the ground's own turning is left out. */
const TILT_DEG = 30.5;
const heading_deg = Math.round(10 * (180 - (Math.asin(Math.min(1, Math.cos((TILT_DEG * Math.PI) / 180) / Math.cos((pad.lat_deg * Math.PI) / 180))) * 180) / Math.PI)) / 10;

const card = (key, name, caption, bookmark) => ({
  schema: "sse.postcard/1",
  id: `${ID}.${key}`,
  name,
  caption,
  bookmark: { schema: "sse.bookmark/2", id: `flight-16-${key}`, name, scope: HERE, at_yr: 0, ...bookmark },
  world: { how: "here" },
  credit: ["SSE4"],
});
const ground = { instrument: "sse.workspace.gm.surface", scale: "world", world: EARTH, selected: EARTH, view: { style: "true", seen: "tilted", scale: "readable", lens: "eye" } };
const way = { schema: "sse.approach/1", stops: "none", hud: "at_stops", words: "captions", pace: "stately", style: "true" };

/** Once round, seconds, by the size of the orbit it settled in and the Earth's pull (IAU 2015 nominal GM). */
const ONCE_ROUND_S = Math.round(2 * Math.PI * Math.sqrt(orbits[1].state.elements.a_m ** 3 / 3.986004e14));

function cards() {
  return [
    card("launch", "Flight 16: launch and booster catch", "Starship leaves Starbase on 21 December 2026 and its booster flies back to the tower's arms. The climb and the way back are worked out here, not SpaceX's own figures. Then on to the orbits.", {
      ...ground,
      at_s: up_s,
      site: { ...pad, launch: { rocket: "design:starship-v3-stack", pad: "catch", heading_deg } },
      travel: { ...way, ends: "launch", next: { card: `${ID}.orbit` } },
    }),
    card("orbit", "Flight 16: round the Earth", "Beside the ship, once round the Earth, where its flight log puts it. It stayed up for 22 hours. Then on to its catch.", {
      instrument: "sse.workspace.gm",
      scale: "system",
      view: { style: "true", seen: "tilted", scale: "real", lens: "eye" },
      selected: SHIP,
      at_s: orbits[0].from_s,
      // From the sunny side, the Earth below and its edge above the ship as the ride begins and ends; the night side between.
      pose: { about: SHIP, eye_dir: [0.1302, -0.9864, 0.1001], eye_m: 110, up: [0.7970, 0.1642, 0.5812], fov_deg: 45, exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1], frame: "still" },
      route: { ship: SHIP, from_s: orbits[0].from_s, to_s: orbits[0].from_s + ONCE_ROUND_S },
      travel: { ...way, pace: { total_s: 30 }, along: true, next: { card: `${ID}.catch` } },
    }),
    card("catch", "Flight 16: the ship is caught", "The ship comes home on 22 December 2026: down through the air on its belly, upright at the last, and into the tower's arms. Its way down is our own estimate.", {
      ...ground,
      at_s: down.from_s,
      site: { ...pad, lander: "starship-v3" },
      travel: { ...way, ends: "landing" },
    }),
  ];
}

const pack = JSON.parse(readFileSync(FILE, "utf8"));
const sets = pack.provides.other.postcard_sets;
const had = sets.find((s) => s.id === ID);
const want = { schema: "sse.postcards/1", id: ID, title: "Flight 16, launch to catch", here: HERE, cards: cards().map((c) => ({ ...c, ...(c.stamp ? {} : { stamp: had?.cards.find((x) => x.id === c.id)?.stamp }) })) };
const write = () => {
  pack.provides.other.postcard_sets = [...sets.filter((s) => s.id !== ID), want];
  writeFileSync(FILE, `${JSON.stringify(pack, null, 2)}\n`);
};
const bad = want.cards.flatMap((c) => {
  const r = checkPostcard(c);
  return r.ok ? [] : [`${c.name}: ${r.why}`];
});

if (process.argv.includes("--check")) {
  if (JSON.stringify(had) !== JSON.stringify(want)) bad.push("the pack's set is not what this script writes");
  for (const c of want.cards) if (!/^data:image\//.test(c.stamp ?? "")) bad.push(`${c.name}: no front`);
  console.log(bad.length ? `Flight 16 set: ${bad.join("; ")}` : `Flight 16 set: ${want.cards.length} postcards, each going on to the next`);
  process.exit(bad.length ? 1 : 0);
}
if (bad.length) throw new Error(bad.join("; "));
write();
console.log(`wrote ${want.cards.length} postcards, the launch heading ${heading_deg}°`);

if (process.argv.includes("--faces")) {
  // The fronts: each card opened, at a moment that says what it is, with nothing over the picture.
  await import("../../tests/ui/chart-first.mjs");
  const { chromium, serve, startAt } = await import("../../tests/ui/harness.mjs");
  const { go, more } = await import("../../tests/ui/nav.mjs");
  const dir = mkdtempSync(join(tmpdir(), "flight-16-"));
  const browser = await chromium.launch();
  const stamp = async (i, bytes, kind) => {
    const page = await browser.newPage();
    want.cards[i].stamp = await page.evaluate(async ([src, side, most]) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = c.height = side;
      c.getContext("2d").drawImage(img, 0, 0, side, side);
      return [0.9, 0.82, 0.74, 0.66, 0.5].map((q) => c.toDataURL("image/webp", q)).find((d) => d.length <= most) ?? null;
    }, [`data:image/${kind};base64,${bytes.toString("base64")}`, STAMP_SIDE, STAMP_MOST_CHARS]);
    await page.close();
  };
  const server = await serve();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await startAt(page, server.base, "sol");
    await page.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 60000 });
    await more(page, "Campaign…");
    const box = page.getByRole("dialog", { name: "Campaign" });
    for (const p of ["spaceflight-parts", "sol-today"]) {
      const file = join(dir, `${p}.json`);
      execFileSync(process.execPath, ["scripts/bundle-pack.mjs", `store-packs/${p}`, file], { stdio: "pipe" });
      await box.getByLabel("File", { exact: true }).setInputFiles(file);
      await box.locator("[data-pack-check]").waitFor({ timeout: 120000 });
      await box.getByRole("button", { name: "Add it to this campaign" }).click();
      await box.getByText(/^Added\./).waitFor({ timeout: 120000 });
    }
    await box.getByRole("button", { name: "Close", exact: true }).click();
    const bare = await page.evaluateHandle(() => Object.assign(document.createElement("style"), { textContent: "*{visibility:hidden!important} canvas{visibility:visible!important}" }));
    const front = async (i, until) => {
      await go(page, "postcards");
      await page.locator(`[data-postcard-press="${want.cards[i].id}"]`).first().click({ timeout: 60000 });
      await until();
      await page.evaluate((el) => document.head.append(el), bare);
      await stamp(i, await page.screenshot({ clip: { x: 216, y: 84, width: 600, height: 600 }, timeout: 120000 }), "png");
      await page.evaluate((el) => el.remove(), bare);
    };
    const press = async (what) => {
      await page.waitForSelector(what, { timeout: 180000 });
      await page.evaluate((q) => document.querySelector(q).click(), what);
    };
    await front(0, async () => {
      await page.waitForSelector("[data-surface][data-rocket='leaving']", { timeout: 180000 });
      await page.waitForTimeout(12000);
    });
    await front(2, async () => {
      await page.waitForSelector("[data-surface][data-phase='flying'][data-arms]", { timeout: 180000 });
      await press("[data-skip]");
      await page.waitForSelector("[data-surface][data-phase='down'][data-arms]", { timeout: 90000 });
      await page.waitForTimeout(12000);
    });
    // Last, since its ride's line lies over the way back to the wall.
    await front(1, async () => {
      await page.waitForFunction((s) => window.sse.where().record.pose?.about === s, SHIP, { timeout: 120000 });
      // The Earth's own face takes a while longer.
      await page.waitForFunction(() => !/Reading surfaces/.test(document.body.innerText), null, { timeout: 240000 });
      await page.waitForTimeout(8000);
    });
  } finally {
    server.kill();
    await browser.close();
  }
  write();
}
