// The pictures on the front of the lessons' postcards: each card pressed in the app with its packs added, as a reader
// would, and photographed while it flies or once it is down.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { STAMP_MOST_CHARS, STAMP_SIDE } from "../../packages/ui-contract/src/index.ts";

const NEEDS = ["spaceflight-parts", "sol-today", "starship-to-mars-craft"];
const MINE = "store-packs/up-and-back/pack.json";

/** `cards`: `{ id, name, face }`. A face is "down", "pad", or in the air from one of the film's views once the heat passes `heat_w_cm2`. */
export async function faces(cards, looks, keep) {
  const { chromium, serve, startAt } = await import("../../tests/ui/harness.mjs");
  const { go, more } = await import("../../tests/ui/nav.mjs");
  const dir = mkdtempSync(join(tmpdir(), "up-and-back-"));
  const files = NEEDS.map((p) => {
    const f = join(dir, `${p}.json`);
    execFileSync(process.execPath, ["scripts/bundle-pack.mjs", `store-packs/${p}`, f], { stdio: "pipe" });
    return f;
  });
  const server = await serve();
  const browser = await chromium.launch();
  /** A page with every pack added, on the postcards' wall. */
  async function open() {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await startAt(page, server.base, "sol", { timeout: 60000 });
    await more(page, "Campaign…");
    const box = page.getByRole("dialog", { name: "Campaign" });
    for (const f of [...files, MINE]) {
      await box.getByLabel("File", { exact: true }).setInputFiles(f);
      await box.locator("[data-pack-check]").waitFor({ timeout: 120000 });
      await box.getByRole("button", { name: "Add it to this campaign" }).click();
      await box.getByText(/^Added\./).waitFor({ timeout: 120000 });
    }
    await box.getByRole("button", { name: "Close", exact: true }).click();
    return page;
  }
  const surface = (page, test, arg, timeout = 200000) => page.waitForFunction(([t, a]) => {
    const s = document.querySelector("[data-surface]");
    if (!s) return false;
    if (t === "phase") return s.dataset.phase === a;
    if (t === "rocket") return s.dataset.rocket === a;
    return JSON.parse(s.dataset.filmNow || "{}").heat_w_cm2 >= a;
  }, [test, arg], { timeout });
  async function shoot(page, c) {
    await go(page, "postcards");
    await page.locator(`[data-postcard-press="sse.up-and-back.${c.id}"]`).first().click({ timeout: 60000 });
    if (c.face === "pad") {
      await surface(page, "rocket", "leaving");
      await page.waitForTimeout(12000);
    } else {
      await surface(page, "phase", "flying");
      if (c.face === "down") {
        await page.evaluate(() => document.querySelector("[data-skip]").click());
        await surface(page, "phase", "down");
        await page.waitForTimeout(20000);
      } else {
        await page.evaluate((v) => document.querySelector(`[data-film-view='${v}']`).click(), c.face.view ?? "outside");
        await surface(page, "heat", c.face.heat_w_cm2);
        await page.waitForTimeout(c.face.heat_w_cm2 ? 0 : 6000);
      }
    }
    const says = await page.evaluate(() => document.querySelector("[data-surface]").dataset.verdict);
    await page.addStyleTag({ content: "*{visibility:hidden!important} canvas{visibility:visible!important}" });
    // The square in the middle of the picture itself, whatever height the panels leave it.
    const clip = await page.evaluate(() => {
      const size = (x) => x.getBoundingClientRect().width * x.getBoundingClientRect().height;
      const r = [...document.querySelectorAll("canvas")].sort((a, b) => size(b) - size(a))[0].getBoundingClientRect();
      const side = Math.min(r.height, r.width) - 8;
      return { x: r.x + (r.width - side) / 2, y: r.y + 4, width: side, height: side };
    });
    const png = (await page.screenshot({ clip, timeout: 120000 })).toString("base64");
    const stamp = await page.evaluate(async ([src, side, most]) => {
      const i = new Image();
      i.src = `data:image/png;base64,${src}`;
      await i.decode();
      const k = document.createElement("canvas");
      k.width = k.height = side;
      k.getContext("2d").drawImage(i, 0, 0, side, side);
      return [0.9, 0.82, 0.74, 0.66, 0.5].map((q) => k.toDataURL("image/webp", q)).find((d) => d.length <= most) ?? null;
    }, [png, STAMP_SIDE, STAMP_MOST_CHARS]);
    return { says, stamp };
  }
  const left = [...cards];
  const run = async () => {
    for (let c = left.shift(); c; c = left.shift()) {
      let page = null;
      try {
        page = await open();
        const { says, stamp } = await shoot(page, c);
        if (!stamp) throw new Error("too heavy a picture");
        if (looks) writeFileSync(join(looks, `${c.id}.webp`), Buffer.from(stamp.split(",")[1], "base64"));
        keep(c.id, stamp);
        console.log(`drew ${c.name} (${Math.round(stamp.length / 1024)} KB)${says ? `: ${says}` : ""}`);
      } catch (e) {
        console.log(`NOT drawn: ${c.name}: ${e.message.slice(0, 300)}`);
        process.exitCode = 1;
      }
      await page?.context().close();
    }
  };
  try {
    await Promise.all([run(), run()]);
  } finally {
    await browser.close();
    server.kill();
  }
}
