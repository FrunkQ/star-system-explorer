#!/usr/bin/env node
// Reference postcards: the "real pictures" set, one postcard per photograph in project files `sse4/match/<id>/`, and a
// shooter that re-takes every card from its saved parameters (no hand driving) under each lens and compares the fronts
// with the last run. The render track's test tool, and a check on the postcard system itself (sse4 memory: reference
// postcards; one lens design LN4).
//
//   make:  node scripts/trailer/reference-postcards.mjs make --match DIR --out SET.json [--only id,id] [--base URL] [--gpu --headed --channel chrome]
//          Frames each MATCH1 shot as match-shots.mjs does (match-frame.mjs), bookmarks it (a bookmark with a camera and a
//          fixed date is a postcard), saves it through the wall's Send, and fills `reference` from DIR/<id>/credit.txt.
//          The set is `sse.postcards/1`; it holds no stamp and no message (light metadata, never a save file).
//   shoot: node scripts/trailer/reference-postcards.mjs shoot --set SET.json --out DIR [--lenses own|all|eye,camera] [--against DIR] [--only id,id] [...]
//          Opens each card by its link (`#postcard=`), as anyone would, under each lens; saves `<card>/<lens>.png` and
//          report.json (a 24 by 24 grey thumbnail per front). With --against, each front is compared with that run's
//          thumbnail (mean difference; over 0.03 is reported as changed, the postcard e2e's own bar).
//          The comparison is on facts, not cloud for cloud (picture plan section 4): a coarse thumbnail averages away one
//          cloud's shape or a wisp, which may differ run to run, but not a change of cover, bands, caps, shores or colour.
// Pictures and sets go to project files, never the repo. Without --base it serves packages/shell/dist (scripts/build-shell.sh first).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { go } from "../../tests/ui/nav.mjs";
import { SHOTS, at, byDate, clockScript, GPU_ARGS, frameShot, openSol } from "./match-frame.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const mode = argv[0];
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const flag = (k) => argv.includes(k);
const only = arg("--only", "")?.split(",").filter(Boolean) ?? [];
const wanted = (id) => !only.length || only.includes(id);
if (mode !== "make" && mode !== "shoot") {
  console.error("usage: reference-postcards.mjs make|shoot ... (see the head of this file)");
  process.exit(2);
}

// A 24 by 24 grey thumbnail of a canvas, 0 to 1 (as tests/ui/postcards.e2e.mjs compares fronts).
const thumb = (c) => {
  const t = document.createElement("canvas");
  t.width = t.height = 24;
  const g = t.getContext("2d");
  g.drawImage(c, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 24).data;
  const out = [];
  for (let i = 0; i < d.length; i += 4) out.push(Math.round(((d[i] + d[i + 1] + d[i + 2]) / 765) * 1000) / 1000);
  return out;
};
const b64url = (s) => Buffer.from(s).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

let base = arg("--base", "");
let server = null;
if (!base) {
  const port = 9600 + Math.floor(Math.random() * 90);
  base = `http://localhost:${port}/`;
  server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 400));
}
const launch = { headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}) };
if (flag("--gpu")) launch.args = GPU_ARGS;

// credit.txt is "Key: value" lines (Title, Credit, Licence or License, Source or URL, Date or Taken).
function reference(dir, id) {
  const f = join(dir, id, "credit.txt");
  if (!existsSync(f)) return null;
  const t = readFileSync(f, "utf8");
  const field = (...ks) => {
    for (const k of ks) {
      const m = t.match(new RegExp(`^${k}:\\s*(.+)$`, "mi"));
      if (m) return m[1].trim();
    }
    return undefined;
  };
  return { title: field("Title") ?? id, credit: field("Credit", "Author"), licence: field("Licence", "License", "Rights"), url: field("Source", "URL", "Link"), taken_at: field("Taken", "Date") };
}

async function make() {
  const matchDir = resolve(arg("--match", "match"));
  const outFile = resolve(arg("--out", "real-pictures.json"));
  const set = { schema: "sse.postcards/1", id: "sse.reference.real-pictures", title: "Real pictures (reference)", cards: [] };
  if (existsSync(outFile)) Object.assign(set, JSON.parse(readFileSync(outFile, "utf8")));
  // One browser for the run and one page per date (byDate): the Solar System opens once per date and each card is
  // framed on that page in turn, so no world's surface is read twice.
  const browser = await chromium.launch(launch);
  const t0 = Date.now();
  for (const group of byDate(SHOTS.filter((s) => wanted(s.id)))) {
   const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
   await context.addInitScript(clockScript(at(group[0].date)));
   const page = await context.newPage();
   let opened = false;
   for (const s of group) {
    const rec = { id: s.id };
    const t1 = Date.now();
    try {
      if (opened) await go(page, "system");
      else await openSol(page, base);
      opened = true;
      await frameShot(page, s, rec, { settleMs: 500, alone: false });
      // A bookmark made where a camera is kept is a postcard already (its date is fixed when made).
      await page.getByRole("button", { name: "Keep a postcard" }).first().click();
      const marks = page.locator("[data-bookmarks-list]");
      await marks.locator("[data-bookmark-add]").click();
      await marks.locator("[data-bookmark-name]").fill(s.id);
      await marks.locator("[data-bookmark-name]").press("Enter");
      await page.keyboard.press("Escape");
      await go(page, "postcards");
      const tile = page.locator('[data-postcard-row="campaign"] [data-postcard-tile]', { hasText: s.id }).first();
      await tile.click({ timeout: 30000 });
      await page.locator("[data-postcard-turn]").click({ timeout: 30000 });
      await page.locator("[data-postcard-back]").getByRole("button", { name: "Send" }).click();
      const box = page.locator("[data-postcard-sendbox]");
      // Packing the world can wait behind the kernel's other work on a page that has drawn other worlds already.
      await box.locator("[data-postcard-whatgoes]").waitFor({ timeout: 180000 });
      const [download] = await Promise.all([page.waitForEvent("download"), box.locator("[data-postcard-file]").click()]);
      await box.getByRole("button", { name: "Close" }).click().catch(() => {});
      const card = JSON.parse(readFileSync(await download.path(), "utf8"));
      delete card.message;
      delete card.stamp;
      // The photograph's face as a number (match-frame.mjs faceDir): the camera's direction, at the framed distance.
      if (rec.eyeDir && card.bookmark?.pose) {
        card.bookmark.pose.eye_dir = rec.eyeDir.map((v) => Math.round(v * 1e6) / 1e6);
        // Far enough out that the whole disc fits at the shot's fill (the chart's close-up looks past the centre, the
        // photographs do not): the world's radius as the card's own clip gives it.
        const fov = (card.bookmark.pose.fov_deg * Math.PI) / 180;
        const r = card.world?.clip?.events?.find((e) => e.node === card.world.about && e.field === "body.radius")?.value;
        if (r > 0) card.bookmark.pose.eye_m = Math.round(r / Math.sin(((s.fill ?? 0.8) * fov) / 2));
        else console.log(`  ${s.id}: no radius in the card's clip; the framed distance is kept`);
        // North up, as the photographs are: the world's pole, unless the camera looks along it.
        const pole = rec.axes?.[1];
        const along = pole ? Math.abs(pole[0] * rec.eyeDir[0] + pole[1] * rec.eyeDir[1] + pole[2] * rec.eyeDir[2]) : 1;
        card.bookmark.pose.up = along < 0.98 ? pole : Math.abs(rec.eyeDir[2]) < 0.98 ? [0, 0, 1] : [1, 0, 0];
      }
      if (rec.faceNote) console.log(`  ${s.id}: ${rec.faceNote}`);
      if (process.env.RP_DEBUG) console.log(JSON.stringify({ span: rec.span, dist: rec.dist, pose: card.bookmark.pose }));
      card.id = `sse.reference.${s.id}`;
      card.name = reference(matchDir, s.id)?.title ?? s.id;
      card.credit = ["SSE4"];
      const ref = reference(matchDir, s.id);
      if (ref) card.reference = Object.fromEntries(Object.entries(ref).filter(([, v]) => v));
      set.cards = [...set.cards.filter((c) => c.id !== card.id), card];
      console.log(`made ${s.id} in ${Math.round((Date.now() - t1) / 1000)} s (${Math.round(JSON.stringify(card).length / 1024)} KB, ${card.world?.how})`);
    } catch (e) {
      console.log(`FAIL ${s.id} ${String(e.message).split("\n")[0]}`);
      await page.screenshot({ path: outFile.replace(/\.json$/, `-${s.id}-fail.png`) }).catch(() => {});
    }
    await page.keyboard.press("Escape").catch(() => {});
   }
   await context.close();
  }
  await browser.close();
  console.log(`made in ${Math.round((Date.now() - t0) / 1000)} s`);
  set.cards.sort((a, b) => SHOTS.findIndex((s) => a.id.endsWith(`.${s.id}`)) - SHOTS.findIndex((s) => b.id.endsWith(`.${s.id}`)));
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, `${JSON.stringify(set, null, 1)}\n`);
  console.log(`wrote ${set.cards.length} postcards to ${outFile}`);
}

async function shoot() {
  const set = JSON.parse(readFileSync(resolve(arg("--set", "real-pictures.json")), "utf8"));
  const out = resolve(arg("--out", "postcard-shots"));
  const against = arg("--against") ? JSON.parse(readFileSync(join(resolve(arg("--against")), "report.json"), "utf8")) : null;
  const lensList = JSON.parse(readFileSync("packages/ui-contract/src/view-lenses.json", "utf8")).lenses.map((l) => l.id).filter((id) => id !== "symbols" && id !== "mag");
  const pick = arg("--lenses", "own");
  const report = { base, at: new Date().toISOString(), shots: [] };
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(launch);
  const shared = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const t0 = Date.now();
  try {
    for (const card of set.cards) {
      const short = card.id.split(".").pop();
      if (!wanted(short)) continue;
      const own = card.bookmark.view?.lens ?? "eye";
      const lenses = pick === "own" ? [own] : pick === "all" ? lensList : pick.split(",");
      for (const lens of lenses) {
        // The lens is True's alone (one lens rule): the card is opened as True whatever it was kept as.
        const c = structuredClone(card);
        c.bookmark.view = { ...(c.bookmark.view ?? {}), style: "true", lens };
        // A tab per front in one window (a visit is laid into the page it opens in, so each gets a clean one).
        const page = await shared.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        const rec = { card: short, lens, ok: false };
        try {
          await page.goto(`${base}#postcard=${b64url(JSON.stringify(c))}`);
          await page.waitForSelector("[data-postcard-drawn], [data-postcard-why]", { state: "attached", timeout: 180000 });
          await page.waitForFunction(() => !document.querySelector("[data-postcard-progress]"), null, { timeout: 180000 }).catch(() => (rec.note = "still drawing"));
          const why = await page.locator("[data-postcard-why]").allInnerTexts();
          if (why.length) throw new Error(`not drawn: ${why.join(" ")}`);
          const drawn = page.locator("[data-postcard-drawn]").first();
          mkdirSync(join(out, short), { recursive: true });
          // The front alone: the card's buttons over it hidden while it is snapped.
          await page.addStyleTag({ content: "body *:not(canvas){visibility:hidden !important} [data-postcard-drawn]{visibility:visible !important}" });
          await drawn.screenshot({ path: join(out, short, `${lens}.png`) });
          rec.thumb = await drawn.evaluate(thumb);
          const was = against?.shots.find((x) => x.card === short && x.lens === lens && x.thumb);
          if (was) {
            rec.diff = Math.round((rec.thumb.reduce((t, v, i) => t + Math.abs(v - was.thumb[i]), 0) / rec.thumb.length) * 1000) / 1000;
            rec.changed = rec.diff > 0.03;
          }
          rec.ok = true;
        } catch (e) {
          rec.error = String(e.message).split("\n")[0];
          await page.screenshot({ path: join(out, `${short}-${lens}-fail.png`) }).catch(() => {});
        }
        rec.errors = errors.slice(0, 5);
        report.shots.push(rec);
        console.log(`${rec.ok ? (rec.changed ? "CHANGED" : "ok     ") : "FAIL   "} ${short} ${lens} ${rec.diff ?? ""} ${rec.error ?? ""}`);
        await page.close();
      }
    }
  } finally {
    await browser.close();
    writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 1));
  }
  const bad = report.shots.filter((x) => !x.ok).length;
  const moved = report.shots.filter((x) => x.changed).length;
  console.log(`${report.shots.length} fronts in ${Math.round((Date.now() - t0) / 1000)} s, ${bad} failed, ${moved} changed since the last run`);
}

try {
  await (mode === "make" ? make() : shoot());
} finally {
  server?.kill();
}
