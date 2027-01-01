// Ground vehicles seen in True where they belong: for each below, add its packs, land, put it down, take the wheel, drive a
// little and photograph it from two sides. Says how far each got, so a vehicle that will not drive is seen at once. For
// people to look at, never a gate.
//
//   node scripts/trailer/vehicles.mjs --screens <dir> [--only badger,mole] [--style Wireframe] [--time dawn] [--at-once 2] [--driven 60] [--channel chrome] [--headed]
//
// --driven: so many km already in its log, so it has the dirt of them (renderer vehicle-dirt.ts).
//
// Needs the built shell (scripts/build-shell.sh). On AC-ProArt: --channel chrome --headed (the RTX 4070 through WebGPU).
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { go, kernelAsk, more, view } from "../../tests/ui/nav.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const arg = (name, or) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : or);
const flag = (name) => process.argv.includes(`--${name}`);
const dir = arg("screens", "/tmp/vehicles");
const only = arg("only", "").split(",").filter(Boolean);
const style = arg("style", "True");
mkdirSync(dir, { recursive: true });
const S = "[data-surface]";

const SHOOTS = [
  { id: "badger", design: "badger", world: "Moon", lat: 8, lon: 31 },
  { id: "marmot", design: "marmot", world: "Moon", lat: 8, lon: 31 },
  { id: "walrus", design: "walrus", world: "Europa", lat: 10, lon: 40 },
  { id: "tortoise", design: "tortoise", world: "Earth", lat: 23, lon: 12 },
  { id: "mole", design: "fan.starship-to-mars-craft.mole", world: "Mars", lat: 40, lon: -170, packs: ["spaceflight-parts", "starship-to-mars-craft"] },
  { id: "capybara", design: "fan.another-bug-hunt.capybara", world: "Earth", lat: -4, lon: -62, packs: ["starship-parts", "mothership-ships", "another-bug-hunt"] },
  { id: "sawtooth", design: "fan.mothership-ships.comoco-sawtooth", world: "Mars", lat: 0, lon: -20, packs: ["starship-parts", "mothership-ships"] },
  { id: "hare", design: "hare", world: "Mars", lat: 0, lon: -20 },
  { id: "ox", design: "ox", world: "Moon", lat: 8, lon: 31 },
  { id: "swallow", design: "swallow", world: "Mars", lat: 0, lon: -20 },
  { id: "vydra", design: "vydra", world: "Mars", lat: 0, lon: -20 },
  { id: "byk", design: "byk", world: "Earth", lat: -4, lon: -62 },
  ...["sojourner", "mars-exploration-rover", "perseverance", "zhurong"].map((d) => ({ id: d, design: d, world: "Mars", lat: 18, lon: 77, packs: ["spaceflight-parts"], small: true })),
  // Small craft that are flown (GV3): photographed in the air.
  { id: "heron", design: "heron", world: "Earth", lat: 28, lon: 86, flies: true },
  { id: "strekoza", design: "strekoza", world: "Earth", lat: 61, lon: 100, flies: true },
  { id: "bee", design: "bee", world: "Earth", lat: 23, lon: 12, flies: true },
  { id: "bat", design: "bat", world: "Titan", lat: 10, lon: -165, flies: true },
  { id: "flea", design: "flea", world: "Moon", lat: 8, lon: 31, flies: true, small: true },
  { id: "cranefly", design: "fan.starship-to-mars-craft.cranefly", world: "Mars", lat: 40, lon: -170, packs: ["spaceflight-parts", "starship-to-mars-craft"], flies: true },
  { id: "kingfisher", design: "fan.another-bug-hunt.kingfisher", world: "Earth", lat: -4, lon: -62, packs: ["starship-parts", "mothership-ships", "another-bug-hunt"], flies: true },
  { id: "grasshopper", design: "fan.for-all-mankind-parts.grasshopper", world: "Moon", lat: 8, lon: 31, packs: ["spaceflight-parts", "for-all-mankind-parts"], flies: true, small: true },
];

const port = 9800 + Math.floor(Math.random() * 90);
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 500));
const base = `http://localhost:${port}/`;
const tmp = mkdtempSync(join(tmpdir(), "vehicles-"));
const files = new Map();
const packFile = (p) => {
  if (!files.has(p)) {
    files.set(p, join(tmp, `${p}.json`));
    execFileSync("node", ["scripts/pack.mjs", "bundle", `store-packs/${p}`, files.get(p)]);
  }
  return files.get(p);
};

async function shoot(browser, s) {
  const t0 = Date.now();
  const say = (w) => console.log(`${s.id} ${Math.round((Date.now() - t0) / 1000)} s: ${w}`);
  const gm = await (await browser.newContext({ viewport: { width: Number(arg("wide", "1440")), height: Math.round((Number(arg("wide", "1440")) * 9) / 16) } })).newPage();
  const workers = [];
  gm.on("worker", (w) => workers.push(w));
  gm.on("pageerror", (e) => say(`page error: ${e.message}`));
  const snap = async (n) => {
    await gm.waitForSelector(`${S}[data-ground-still]`, { timeout: 90000 }).catch(() => say("the ground is still being drawn"));
    await gm.waitForTimeout(1500);
    await gm.screenshot({ timeout: 120000, path: `${dir}/${s.id}-${n}.png` });
  };
  gm.setDefaultTimeout(120000);
  try {
    await gm.goto(base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
    if (await gm.locator('[data-door="sol"]').count()) await gm.locator('[data-door="sol"]').click();
    else (await go(gm, "system"), await more(gm, "Start sheet"), await gm.locator('[data-door="sol"]').click());
    if (s.packs) {
      await more(gm, "Campaign…");
      const packs = gm.getByRole("dialog", { name: "Campaign" });
      for (const p of s.packs) {
        await packs.getByLabel("File", { exact: true }).setInputFiles(packFile(p));
        await packs.locator("[data-pack-check]").waitFor({ timeout: 60000 });
        await packs.getByRole("button", { name: "Add it to this campaign" }).click();
        await packs.getByText(/^Added\./).waitFor({ timeout: 90000 });
      }
      await packs.getByRole("button", { name: "Close", exact: true }).click();
      say("packs added");
    }
    await view(gm, "View style", "Chart").catch(() => {});
    await gm.locator(`.area-chart .body[aria-label^="Earth"]`).first().locator(".hit").click({ timeout: 60000 });
    await go(gm, "surface");
    await gm.waitForSelector(`${S} [data-site-map]`, { timeout: 90000 });
    const at = await gm.evaluate(() => location.hash);
    const of = { Moon: "body:earth/body:moon", Europa: "body:jupiter/body:europa", Titan: "body:saturn/body:titan" }[s.world] ?? `body:${s.world.toLowerCase()}`;
    await gm.evaluate((h) => (location.hash = h), `${at.split("?")[0].replace(/body(:|%3A)earth/i, (_, c) => (c === ":" ? of : encodeURIComponent(of)))}?site=${s.lat},${s.lon}`);
    await gm.waitForSelector(`${S}:not([data-verdict=''])`, { timeout: 90000 });
    await gm.getByRole("button", { name: "Edit", exact: true }).first().click();
    await gm.evaluate((t) => document.querySelector(`[data-time="${t}"]`)?.click(), arg("time", "midday"));
    await gm.waitForTimeout(500);
    await gm.locator("[data-land]").click();
    await gm.waitForSelector(`${S}[data-phase='flying'], ${S}[data-phase='down']`, { timeout: 60000 });
    if ((await gm.locator(S).getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
    await gm.waitForSelector(`${S}[data-phase='down']`, { timeout: 60000 });
    say("landed");
    await gm.locator("[data-put-here]").click();
    const form = gm.locator("[data-add-construct]");
    const row = form.locator(`[data-construct-design="${s.design}"]`);
    await row.waitFor({ timeout: 30000 }).catch(() => {});
    if (!(await row.count())) throw new Error(`not offered: ${(await form.locator("[data-construct-design]").evaluateAll((x) => x.map((e) => e.dataset.constructDesign))).slice(0, 12)}`);
    await row.click();
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 60000 });
    if (Number(arg("driven", "0"))) {
      const own = [workers.find((w) => /kernel/.test(w.url()))];
      const world = decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[^/]+(?:\/body:[\w@-]+)+/)[0];
      const at_s = Number((await kernelAsk(own, { op: "campaign_now" })).at_s);
      const { ships } = await kernelAsk(own, { op: "ships_at", system: world.split("/").slice(0, 2).join("/"), at_s: at_s + 128 });
      const v = ships.find((x) => x.ground && x.with === world);
      const g = v.ground;
      // Out and back, so it stands where it was put.
      const off = (Number(arg("driven", "0")) / 2 / { Mars: 3390, Moon: 1737, Europa: 1561, Earth: 6371 }[s.world]) * (180 / Math.PI);
      const r = await kernelAsk(own, { op: "log_flight", construct: v.construct, at_s: at_s + 64, piece: { from_s: at_s + 64, mark: "authored", why: "driven there and back", state: { kind: "landed", body: world, lat_deg: g.lat_deg, lon_deg: g.lon_deg, faces_deg: g.faces_deg ?? 0, drove: [[0, g.lat_deg, g.lon_deg], [9e3, g.lat_deg + off, g.lon_deg], [18e3, g.lat_deg, g.lon_deg]], drove_mj: 100 } } });
      say(`${arg("driven")} km in its log: ${r.type}${r.message ? ` ${r.message}` : ""}`);
    }
    await gm.locator("[data-drive]").click({ timeout: 90000 });
    await gm.locator("[data-driving]").waitFor({ timeout: 60000 });
    say(`at the wheel: ${await gm.locator("[data-driving]").innerText()}`);
    if (await gm.locator("[data-driving='off']").count()) return;
    const ground = gm.locator("[data-ground]");
    await ground.focus();
    if (s.flies) {
      await gm.keyboard.down("Space");
      await gm.waitForFunction(() => /^(\d{2,}|[6-9]) m up/.test(document.querySelector("[data-driving]")?.textContent ?? ""), null, { timeout: 40000 }).catch(() => {});
      await gm.keyboard.up("Space");
      say(`up: ${await gm.locator("[data-driving]").innerText()}`);
    }
    await gm.keyboard.down("ArrowUp");
    await gm.waitForTimeout(s.flies ? 6000 : s.small ? 14000 : 9000);
    await gm.keyboard.up("ArrowUp");
    say(`driven: ${await gm.locator("[data-driving]").innerText()}`);
    if (!s.flies) {
      await gm.keyboard.down("Space");
      await gm.waitForTimeout(3000);
      await gm.keyboard.up("Space");
    }
    await view(gm, "View style", style);
    const b = await ground.boundingBox();
    const drag = async (dx, dy) => {
      await gm.mouse.move(b.x + b.width / 2, b.y + b.height / 3);
      await gm.mouse.down();
      await gm.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 3 + dy, { steps: 6 });
      await gm.mouse.up();
    };
    await drag(340, 20);
    await snap("1");
    await drag(300, 0);
    await snap("2");
    say("done");
  } catch (e) {
    say(`FAILED: ${String(e.message).split("\n")[0]}`);
    await gm.screenshot({ path: `${dir}/${s.id}-failed.png` }).catch(() => {});
  } finally {
    await gm.context().close();
  }
}

const channel = arg("channel", null);
const browser = await chromium.launch({ headless: !flag("headed"), ...(channel ? { channel, args: ["--force_high_performance_gpu"] } : {}) });
const todo = SHOOTS.filter((s) => !only.length || only.includes(s.id));
await Promise.all(Array.from({ length: Number(arg("at-once", "1")) }, async () => {
  for (let s; (s = todo.shift()); ) await shoot(browser, s);
}));
await browser.close();
server.kill();
