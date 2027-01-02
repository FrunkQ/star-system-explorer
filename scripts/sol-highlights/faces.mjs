// The pictures on the front of the highlights' postcards, each drawn by the app itself at the card's own place and date.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { STAMP_MOST_CHARS, STAMP_SIDE } from "../../packages/ui-contract/src/index.ts";

/** Draw each card's front and hand it to `keep`. Two pages at once: a card takes a minute on a machine with no GPU. */
export async function faces(cards, looks, keep) {
  const { chromium, serve, settled, startAt } = await import("../../tests/ui/harness.mjs");
  const { pinClock } = await import("../../tests/ui/nav.mjs");
  const server = await serve();
  const browser = pinClock(await chromium.launch());
  const left = [...cards];
  /** The view itself once it has settled. (The wall's own drawing takes a world's first rough face, before its detail.) */
  async function there(page, c) {
    await startAt(page, server.base, "sol", { timeout: 60000 });
    await page.waitForSelector("[data-motion]", { timeout: 120000 });
    const scope = decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)[0];
    const b = JSON.parse(JSON.stringify(c.bookmark).replaceAll(c.bookmark.scope, scope));
    const r = await page.evaluate((to) => window.sse.drive("go", { to }), b);
    if (r.status !== "done") throw new Error(JSON.stringify(r));
    // A second world behind the first gets its detail later, and the view counts itself settled before then.
    await page.waitForTimeout(c.bookmark.pose?.look ? 30000 : 4000);
    // Rain never lets a view come to rest: after its time it is photographed as it is.
    await settled(page, "rest", { timeout: c.bookmark.site ? 90000 : 150000 }).catch((e) => {
      if (!c.bookmark.site) throw e;
      console.log(`${c.name}: still moving, drawn as it is`);
    });
    // A fresh page comes to rest before its stars are all in.
    await page.waitForFunction(() => document.querySelector("[data-true-sky]")?.getAttribute("data-true-sky") !== "filling", null, { timeout: 120000 }).catch(() => console.log(`${c.name}: the stars are not all in`));
    // The picture alone, over the whole square: no panels and no inset globe.
    const box = await page.evaluate((onGround) => {
      const area = (x) => x.getBoundingClientRect().width * x.getBoundingClientRect().height;
      const canvas = [...document.querySelectorAll("canvas")].sort((p, q) => area(q) - area(p))[0];
      canvas.setAttribute("data-face", "");
      const big = canvas.getBoundingClientRect();
      // From space the view centres its world in the part its side card leaves clear: 56 to 968 at this width.
      const mid = onGround ? big.x + big.width / 2 : (56 + 968) / 2;
      const side = Math.min(big.height, 2 * Math.min(mid - big.x, big.right - mid));
      return { x: mid - side / 2, y: big.y + (big.height - side) / 2, width: side, height: side };
    }, !!c.bookmark.site);
    await page.addStyleTag({ content: "body *{visibility:hidden !important} canvas[data-face]{visibility:visible !important}" });
    await page.waitForTimeout(300);
    const shot = (await page.screenshot({ clip: box })).toString("base64");
    return page.evaluate(async ([png, side, most]) => {
      const i = new Image();
      i.src = `data:image/png;base64,${png}`;
      await i.decode();
      const k = document.createElement("canvas");
      k.width = k.height = side;
      k.getContext("2d").drawImage(i, 0, 0, side, side);
      return [0.9, 0.82, 0.74, 0.66, 0.5].map((q) => k.toDataURL("image/webp", q)).find((d) => d.length <= most) ?? null;
    }, [shot, STAMP_SIDE, STAMP_MOST_CHARS]);
  }
  const open = async () => (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  async function one(c) {
    const page = await open();
    try {
      const stamp = await there(page, c);
      if (!stamp) throw new Error("too heavy a picture");
      if (looks) writeFileSync(join(looks, `${c.bookmark.id}.webp`), Buffer.from(stamp.split(",")[1], "base64"));
      keep(c.bookmark.id, stamp);
      console.log(`drew ${c.name} (${Math.round(stamp.length / 1024)} KB)`);
    } catch (e) {
      console.log(`NOT drawn: ${c.name}: ${e.message.slice(0, 300)}`);
      process.exitCode = 1;
    } finally {
      await page.context().close();
    }
  }
  const run = async () => {
    for (let c = left.shift(); c; c = left.shift()) await one(c);
  };
  await Promise.all([run(), run()]);
  await browser.close();
  server.kill();
}
