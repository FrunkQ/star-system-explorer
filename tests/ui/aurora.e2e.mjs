// Aurorae on the Body globe (VP-AU5 part 1), in a real browser against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/aurora.e2e.mjs [--screens <dir>]
// Open the Solar System, pick Earth, open its Body screen in True: the aurora pass is in the plan, the kernel's oval
// is named in the badge's words with oxygen's two lines at their heights, the stand-in line shows under the globe,
// and the HUD line says the aurora is at its true brightness (True opens on the camera, so how much shows is up to its shutter). Seen from
// above and edge-on, both drawn. Mars (no field facts in the fixture, thin CO2 air) draws none and says why. From the ground on Earth near the oval at night (desk), the Land screen names the same oval and
// lines and its true brightness. Nothing is written.
import { keepGlobe } from "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { go, openCard, view, pinClock } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve } from "./harness.mjs";
import { trueOnly } from "./true.mjs";
keepGlobe();

trueOnly();

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = async (page, n) => {
  await page.waitForTimeout(1200);
  if (screens) (mkdirSync(screens, { recursive: true }), await page.locator(".globe").first().screenshot({ path: `${screens}/${n}.png` }));
};

/** How much of a strip of the ground's lower half is the bare page: 1 with nothing drawn there. */
const bare = async (page) => {
  const box = await page.locator("[data-ground]").boundingBox();
  const png = await page.screenshot({ clip: { x: box.x + box.width * 0.1, y: box.y + box.height * 0.55, width: box.width * 0.85, height: box.height * 0.15 }, animations: "disabled" });
  return page.evaluate(async (b64) => {
    let on = document.querySelector("[data-ground]");
    while (on && /^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(on).backgroundColor)) on = on.parentElement;
    const page = getComputedStyle(on ?? document.body).backgroundColor.match(/[\d.]+/g).slice(0, 3).map(Number);
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    let same = 0;
    for (let i = 0; i < d.length; i += 4) if (page.every((v, k) => Math.abs(v - d[i + k]) <= 4)) same++;
    return same / (d.length / 4);
  }, png.toString("base64"));
};

try {
  for (const [vp, viewport] of [["desk", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const browser = pinClock(await chromium.launch());
    const gm = await (await browser.newContext({ viewport, deviceScaleFactor: screens ? 2 : 1 })).newPage();
    const errors = collectErrors(gm);
    await startAt(gm, base, "sol");
    const pick = async (name) => {
      const b = gm.locator(`.area-chart .body[aria-label^="${name},"]`).first();
      await b.waitFor({ timeout: 20000 });
      await b.locator(".hit").click();
    };
    await pick("Earth");
    await go(gm, "body");
    const hash0 = await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash");
    await view(gm, "View style", "True");
    // Earth's air has the kernel's own lines now (MF9 part 2b), so no stand-in is borrowed.
    await openCard(gm, 30000); // on a phone the card waits behind its name (UF5)
    await gm.waitForSelector("[data-badge]", { timeout: 30000 });
    await gm.locator("[data-badge]").click();
    await gm.waitForFunction(() => /^Aurora:/.test(document.querySelector("[data-aurora-note]")?.textContent ?? ""), null, { timeout: 30000 });
    const note = await gm.locator("[data-aurora-note]").innerText();
    if (process.env.AU_DEBUG) console.log(note);
    assert.equal(await gm.locator("[data-aurora-stand-in]").count(), 0, "Earth draws the kernel's lines, not the stand-in");
    assert.doesNotMatch(note, /Stand-in/, note);
    assert.match(note, /wind-driven oval at 6\d° magnetic latitude/, note);
    assert.match(note, /O( I\])? 557\.7 nm at about 1\d\d km/, note);
    assert.match(note, /N2\+? 391\.4 nm/, note);
    assert.match(note, /630\.0 nm at about 2\d\d km/, note);
    assert.match(note, /True brightness, in the colour a camera records; how much shows is up to the shutter/, note);
    await gm.locator("[data-badge]").click();
    await view(gm, "Seen from", "Above");
    await shot(gm, `earth-above-${vp}`);
    await view(gm, "Seen from", "Edge-on");
    await shot(gm, `earth-edge-${vp}`);

    // Where it stays off: Mars has no field facts in the fixture and its air holds no oxygen to borrow.
    await view(gm, "View style", "Chart");
    await go(gm, "system");
    await pick("Mars");
    await go(gm, "body");
    await view(gm, "View style", "True");
    await openCard(gm, 30000);
    await gm.waitForSelector("[data-badge]", { timeout: 30000 });
    await gm.waitForTimeout(1500);
    assert.equal(await gm.locator("[data-aurora-stand-in]").count(), 0, "Mars borrows no oxygen colours");
    await gm.locator("[data-badge]").click();
    const mars = await gm.locator("[data-aurora-note]").innerText();
    assert.match(mars, /No aurora/, mars);
    await gm.locator("[data-badge]").click();
    await shot(gm, `mars-off-${vp}`);

    assert.equal(await gm.locator("[data-state-hash]").first().getAttribute("data-state-hash"), hash0, "nothing written");
    // From the ground (VP-AU7), desk only: land on Earth near the oval, at night, in True.
    if (vp === "desk") {
      await view(gm, "View style", "Chart");
      await go(gm, "system");
      await pick("Earth");
      await go(gm, "surface");
      const map = gm.locator("[data-site-map]");
      await map.waitFor({ timeout: 30000 });
      const box = await map.boundingBox();
      await map.click({ position: { x: ((10 + 180) / 360) * box.width, y: ((90 - 64) / 180) * box.height } });
      await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-site")?.startsWith("6"), null, { timeout: 15000 });
      await gm.waitForSelector("[data-surface]:not([data-verdict=''])", { timeout: 15000 });
      // Land: the ground may still be loading for the site, so press again until the descent (or the ground) starts.
      const off = () => gm.evaluate(() => ["flying", "down"].includes(document.querySelector("[data-surface]")?.getAttribute("data-phase") ?? ""));
      for (let i = 0; i < 6 && !(await off()); i++) {
        if (await gm.locator("[data-land]:not([disabled])").count()) await gm.locator("[data-land]").click();
        await gm.waitForFunction(() => ["flying", "down"].includes(document.querySelector("[data-surface]")?.getAttribute("data-phase") ?? ""), null, { timeout: 10000 }).catch(() => {});
      }
      if ((await gm.locator("[data-surface]").getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
      await gm.waitForSelector("[data-surface][data-phase='down']", { timeout: 30000 });
      await view(gm, "View style", "True");
      await gm.waitForSelector("[data-surface][data-look='true']");
      // The ground is there while True's shaders are built, and not only the words about it: it was an empty page for 19 s
      // in WebGL2, and this test passed (RTX 4070, 30 Dec 2026).
      let empty = 1;
      for (const until = Date.now() + 5000; (empty = await bare(gm)) > 0.5 && Date.now() < until; ) await gm.waitForTimeout(250);
      assert.ok(empty <= 0.5, `the ground is drawn within 5 s of asking for True: ${Math.round(100 * empty)}% of it is the bare page`);
      let darkest = { at: 0, exposure: 0 };
      for (let h = -12; h <= 12; h += 2) {
        await gm.locator("[data-hour]").fill(String(h));
        await gm.waitForTimeout(150);
        const e = Number(await gm.locator("[data-surface]").getAttribute("data-exposure"));
        if (e > darkest.exposure) darkest = { at: h, exposure: e };
      }
      await gm.locator("[data-hour]").fill(String(darkest.at));
      await gm.waitForSelector("[data-aurora-sky]", { timeout: 20000 });
      const sky = await gm.locator("[data-aurora-sky]").innerText();
      assert.match(sky, /wind-driven oval .* 557\.7 nm .* True brightness, in the colour a camera records/, sky);
      // Look about: four headings, a quarter turn apart.
      await gm.locator("[data-ground]").focus();
      for (const k of [0, 1, 2, 3]) {
        // A page screenshot clipped to the ground: the ground view redraws every frame, so a locator screenshot
        // can wait forever for it to hold still.
        if (screens) {
          mkdirSync(screens, { recursive: true });
          await gm.waitForTimeout(800);
          const box = await gm.locator("[data-ground]").boundingBox();
          await gm.screenshot({ path: `${screens}/ground-night-${k}.png`, clip: box ?? undefined, animations: "disabled" });
        }
        await gm.keyboard.down("ArrowLeft");
        await gm.waitForTimeout(1120);
        await gm.keyboard.up("ArrowLeft");
        const left = await bare(gm);
        assert.ok(left <= 0.5, `the ground is drawn at each heading: ${Math.round(100 * left)}% of it is the bare page at ${k}`);
      }
      // Its woods stood once, where the kernel puts them: never others first, swapped for them seconds later.
      await gm.waitForSelector("[data-surface][data-ground-plants]", { timeout: 60000 });
      assert.equal(await gm.locator("[data-surface]").getAttribute("data-ground-plants"), "yes", "no plants before the ground's own read");
    }

    if (vp === "phone") {
      const over = await gm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(over <= 0, `phone overflows by ${over} px`);
    }
    assert.deepEqual(errors, []);
    await browser.close();
  }
  console.log("aurora e2e: ok");
} finally {
  server.kill();
}
