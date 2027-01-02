#!/usr/bin/env node
// Films postcards that play, picture by picture on held picture time (CLK4): each card of a pack's set is pressed as a
// person presses it, and its launch, ride or landing is filmed with the cuts, speeds and sound the app gives it. Several
// cards make one film, joined in their order. A record for people, never a test gate. Films go to project files.
//
//   node scripts/trailer/postcard-film.mjs --out DIR [--set sse.sol-today.flight-16] [--cards launch,orbit,catch]
//        [--packs spaceflight-parts,sol-today] [--days-later 0] [--stills 0.1,0.5] [--fps 60] [--every 1] [--from-u 0] [--to-u 1] [--ride-cut 9-22]
//        [--width 1920] [--height 1080] [--scale 2] [--quality full] [--gpu --channel chrome] [--no-encode] [--ffmpeg PATH]
//
// `--days-later N` moves the set's launches and landings on by whole days, for another sky than that day's: say so of the film.
// `--ride-cut A-B` leaves out a ride between those seconds of its own, such as a night with nothing to see.
// `--stills U,U` takes one picture at each share of every card and no film. `--every N` takes one picture in N.
// Writes DIR/<card>/00000.jpg..., DIR/<card>.json (what the app said at each picture), <card>.wav with its sound, <card>.mp4,
// film.mp4 when there are several, and report.json. One page a card, closed at its end.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { serve, startAt } from "../../tests/ui/harness.mjs";
import { go, more } from "../../tests/ui/nav.mjs";
import { FilmSound } from "./film-sound.mjs";
import { GPU_ARGS } from "./match-frame.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const arg = (k, d) => (flag(k) ? argv[argv.indexOf(k) + 1] : d);
const n = (k, d) => Number(arg(k, d));
const list = (k, d) => arg(k, d).split(",").filter(Boolean);
const out = resolve(arg("--out", join(tmpdir(), "postcard-film")));
const [set, cards, packs, stills] = [arg("--set", "sse.sol-today.flight-16"), list("--cards", "launch,orbit,catch"), list("--packs", "spaceflight-parts,sol-today"), list("--stills", "")];
const [fps, every, width, height, scale, fromU, toU, later] = [n("--fps", 60), n("--every", 1), n("--width", 1920), n("--height", 1080), n("--scale", 2), n("--from-u", 0), n("--to-u", 1), n("--days-later", 0)];
mkdirSync(out, { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(5), ...a);
const report = { at: new Date().toISOString(), set, fps: fps / every, width, height, scale, days_later: later, cards: {}, drawn: {}, quality: {}, unsettled: [], errors: [] };
const S = "[data-surface]";

const tmp = mkdtempSync(join(tmpdir(), "postcard-film-"));
/** The set's cards on the ground, in a copy of the pack, so many days on. */
function moveOn(o) {
  if (Array.isArray(o)) return o.forEach(moveOn);
  if (!o || typeof o !== "object") return;
  if (o.id === set && o.cards) for (const c of o.cards) if (c.bookmark?.site) c.bookmark.at_s += later * 86400;
  Object.values(o).forEach(moveOn);
}
const files = packs.map((p) => {
  const dir = join(tmp, p);
  cpSync(`store-packs/${p}`, dir, { recursive: true });
  if (later) {
    const doc = JSON.parse(readFileSync(join(dir, "pack.json"), "utf8"));
    moveOn(doc);
    writeFileSync(join(dir, "pack.json"), JSON.stringify(doc));
  }
  const file = join(tmp, `${p}.json`);
  execFileSync(process.execPath, ["scripts/bundle-pack.mjs", dir, file], { stdio: "pipe" });
  return file;
});
const server = await serve();
const browser = await chromium.launch({ headless: !flag("--headed"), ...(arg("--channel") ? { channel: arg("--channel") } : {}), args: flag("--gpu") ? GPU_ARGS : [] });

async function film(card) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale })).newPage();
  page.on("pageerror", (e) => report.errors.push(`${card}: ${e.message.split("\n")[0]}`));
  if (flag("--gpu") || arg("--quality")) await page.addInitScript((v) => localStorage.setItem("sse4.render.quality", v), arg("--quality", "full"));
  // The page opens on the flat chart, so the card is what turns it to True.
  await page.addInitScript(() => localStorage.getItem("sse4.view") === null && localStorage.setItem("sse4.view", JSON.stringify({ style: "chart", seen: "tilted", scale: "readable" })));
  const click = (q) => page.evaluate((s) => document.querySelector(s).click(), q);
  const put = (q, v) => page.evaluate(([s, x]) => { const e = document.querySelector(s); e.value = x; e.dispatchEvent(new Event("input", { bubbles: true })); }, [q, String(v)]);
  const step = (ms) => page.evaluate((by) => globalThis.ssePictureTime.step(by), ms);
  const settled = async (ms = 60000) => page.evaluate((timeout_ms) => globalThis.sse.settled("proper", { timeout_ms }), ms).catch((e) => ({ settled: false, why: e.message.split("\n")[0] }));
  try {
    await startAt(page, server.base, "sol");
    await page.locator('.area-chart .body[aria-label^="Earth,"]').first().waitFor({ timeout: 120000 });
    await more(page, "Campaign…");
    const box = page.getByRole("dialog", { name: "Campaign" });
    for (const file of files) {
      await box.getByLabel("File", { exact: true }).setInputFiles(file);
      await box.locator("[data-pack-check]").waitFor({ timeout: 120000 });
      await box.getByRole("button", { name: "Add it to this campaign" }).click();
      await box.getByText(/^Added\./).waitFor({ timeout: 120000 });
    }
    await box.getByRole("button", { name: "Close", exact: true }).click();
    await go(page, "postcards");
    await page.locator(`[data-postcard-row="set:${set}"] [data-postcard-press="${set}.${card}"]`).click({ timeout: 60000 });
    const LEAVES = `${S}[data-rocket='leaving']`;
    const LANDS = `${S}[data-phase='flying']`;
    await page.waitForSelector(`${LEAVES}, ${LANDS}, [data-ride][data-ride-stops]:not([data-ride-stops=''])`, { state: "attached", timeout: 300000 });
    const kind = (await page.locator(LEAVES).count()) ? "launch" : (await page.locator(LANDS).count()) ? "landing" : "ride";
    const ride = kind === "ride";
    const [pace, at] = kind === "launch" ? ["[data-takeoff-pace]", "[data-takeoff-at]"] : ["[data-film-pace]", "[data-film-at]"];
    // Held at its start while the ground, the sky or the world beside the ship is read.
    if (ride) {
      await page.evaluate(() => globalThis.ssePictureTime.hold());
      await page.evaluate(() => globalThis.ssePictureTime.release());
      await page.waitForSelector(".s3d[data-visiting]", { state: "attached", timeout: 120000 });
    } else {
      await put(pace, 0);
      await page.waitForTimeout(1500);
      await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("data-cloud-from") !== "laying", S, { timeout: 180000 });
      await click("[data-info-panel] button.close").catch(() => {});
    }
    const pic = ride ? ".s3d" : `${S} .picture`;
    await page.evaluate((q) => {
      for (let e = document.querySelector(q)?.parentElement; e; e = e.parentElement)
        for (const [k, v] of [["contain", "none"], ["container-type", "normal"], ["transform", "none"], ["filter", "none"], ["backdrop-filter", "none"], ["will-change", "auto"], ["overflow", "visible"]]) e.style.setProperty(k, v, "important");
    }, pic);
    // The picture and how fast it runs, and nothing else.
    await page.addStyleTag({
      content: `html,body{background:#000!important} body *{visibility:hidden!important}
        ${pic}{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;z-index:9999!important}
        [data-speed-mark]{right:calc(var(--h) * 0.035)!important}
        .ride{z-index:10000!important;height:100vh!important} .ride .line{position:static!important;background:none!important;border:0!important}
        .ride [data-speed-mark]{position:fixed!important;right:3.5vh!important;top:3.5vh!important;font-size:3.2vh!important;color:#fff!important}
        ${pic} canvas,[data-speed-mark],[data-speed-mark] *{visibility:visible!important}`,
    });
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(1000);
    log(card, kind, "settled:", JSON.stringify(await settled()));
    const now = () => page.evaluate(([q, s, is_ride]) => {
      const c = [...document.querySelectorAll(`${q} canvas`)].filter((e) => e.checkVisibility({ visibilityProperty: true })).sort((a, b) => b.width - a.width)[0];
      const r = document.querySelector("[data-ride]");
      const e = document.querySelector(s);
      const said = is_ride ? { t: Number(r?.getAttribute("data-ride-t")), at_s: Number(r?.getAttribute("data-ride-at")), over: !r || r.hasAttribute("data-ride-done") } : { ...JSON.parse(e?.getAttribute("data-film-now") ?? "{}"), over: !e?.matches("[data-rocket='leaving'], [data-phase='flying']") };
      return { ...said, mark: document.querySelector("[data-speed-mark]")?.getAttribute("data-speed-mark") ?? "", canvas: c ? `${c.width}x${c.height}` : "none", quality: document.querySelector("canvas[data-quality]")?.getAttribute("data-quality") ?? "" };
    }, [pic, S, ride]);
    const asked = `${width * scale}x${height * scale}`;
    const picture = async (path) => {
      await page.screenshot({ path, type: "jpeg", quality: 95, timeout: 180000 });
      const s = await now();
      report.drawn[s.canvas] = (report.drawn[s.canvas] ?? 0) + 1;
      report.quality[s.quality] = (report.quality[s.quality] ?? 0) + 1;
      if (flag("--gpu") && s.canvas !== asked) throw new Error(`the picture is ${s.canvas}, not ${asked} (quality ${s.quality})`);
      return s;
    };
    const hold = async () => {
      await page.evaluate(() => globalThis.ssePictureTime.hold());
      for (let i = 0; i < 2; i++) await step(0);
    };
    /** The ride's ship stands where the kernel says for each date, so each picture waits for its own. */
    const drawn = async (k) => {
      if (!ride) return;
      const s = await settled(20000);
      if (!s?.settled) report.unsettled.push(`${card} ${k}: ${s?.why}`);
      await step(0);
    };
    const total = ride ? Number(arg("--ride-s", "30")) : 1;
    if (stills.length) {
      for (const u of stills) {
        if (ride) {
          await hold();
          const s = await now();
          if (s.t === 0) await click("[data-ride-go]");
          // The ride goes on by no more than a tenth of a second at a step.
          for (let t = s.t; t < Number(u) * total; t += 0.1) await step(100);
          await drawn(u);
        } else {
          await page.evaluate(() => globalThis.ssePictureTime.release());
          await put(at, u);
          await page.waitForTimeout(500);
          await settled();
          await hold();
        }
        log(card, "still", u, JSON.stringify(await picture(join(out, `${card}-${u}.jpg`))));
      }
      return;
    }
    const dir = join(out, card);
    mkdirSync(dir, { recursive: true });
    if (!ride) {
      await put(at, fromU);
      await page.waitForTimeout(500);
      await settled();
    }
    await hold();
    if (ride) await click("[data-ride-go]");
    else await put(pace, 1);
    await step(0);
    // A ride round a world goes through its night, and there is nothing to see in it: cut from dusk to dawn.
    const [cutFrom, cutTo] = ride ? arg("--ride-cut", "0-0").split("-").map(Number) : [0, 0];
    const records = [];
    const sound = new FilmSound(page);
    for (let k = 0; k < (300 * fps) / every; k++) {
      if (k) for (let left = (1000 / fps) * every; left > 1e-6; left -= 100) await step(Math.min(100, left));
      if (ride) {
        const { t, over } = await now();
        if (!over && t >= cutFrom && t < cutTo) continue;
      }
      await drawn(k);
      const s = await now();
      if (s.over || s.u >= toU) break;
      await step(0);
      const file = `${String(records.length).padStart(5, "0")}.jpg`;
      records.push({ file, ...(await picture(join(dir, file))) });
      await sound.take(((records.length - 1) * every) / fps);
      if (k % 100 === 0) log(card, k, s.shot ?? "", ride ? `t ${s.t}` : `u ${s.u?.toFixed(3)} ${Math.round(s.altitude_m ?? -1)} m`, s.mark, s.canvas, s.quality);
    }
    writeFileSync(join(out, `${card}.json`), JSON.stringify(records));
    const length_s = (records.length * every) / fps;
    report.cards[card] = { kind, pictures: records.length, length_s };
    log(card, records.length, "pictures,", length_s.toFixed(1), "s");
    const mp4 = join(out, `${card}.mp4`);
    if (!flag("--no-encode")) execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-framerate", String(fps / every), "-i", join(dir, "%05d.jpg"), "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
    sound.save(join(out, card), length_s, ...(flag("--no-encode") ? [] : [mp4, ffmpeg]));
  } catch (e) {
    report.errors.push(`${card}: ${e.message.split("\n").slice(0, 3).join(" ")}`);
    await page.screenshot({ path: join(out, `${card}-failed.jpg`), type: "jpeg" }).catch(() => {});
  } finally {
    await page.context().close();
  }
}

const ffmpeg = arg("--ffmpeg", "ffmpeg");
try {
  for (const card of cards) await film(card);
  const made = cards.filter((c) => report.cards[c]);
  if (made.length > 1 && made.length === cards.length && !flag("--no-encode")) {
    const input = made.flatMap((c) => ["-i", join(out, `${c}.mp4`)]);
    const joined = made.map((_, i) => `[${i}:v][${i}:a]`).join("");
    execFileSync(ffmpeg, ["-y", "-loglevel", "error", ...input, "-filter_complex", `${joined}concat=n=${made.length}:v=1:a=1[v][a]`, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "320k", "-movflags", "+faststart", join(out, "film.mp4")]);
  }
} catch (e) {
  report.errors.push(`script: ${e.message.split("\n").slice(0, 3).join(" ")}`);
} finally {
  await browser.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
report.seconds = Math.round((Date.now() - t0) / 1000);
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
log(JSON.stringify(report));
process.exit(report.errors.length ? 1 : 0);
