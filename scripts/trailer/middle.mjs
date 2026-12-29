// The show-off film's shots of the interface at work (trailer, 27 Dec 2026): each is one take in one page, stepped
// picture by picture so it is smooth whatever the machine's speed. No words are put on; the app's own stay.
// Usage (after scripts/build-shell.sh): node scripts/trailer/middle.mjs --out <dir> [--only own-system,shipyard,sandpiper,law,undock]
//   [--fps 60] [--scale 2.4] [--quality full] [--gpu]
// The window is 1600 by 900, so --scale 2.4 films at 3840 by 2160 and --scale 1 is a quick look.
// The 3D itself is drawn at 2 pixels a point at most: a shot of a view alone (FINE) has a 1920 by 1080 window, so it is
// drawn at every pixel of the film. With --gpu the quality is held at Full, or a view in motion is drawn at one pixel a
// point and enlarged; the report's `drawn` says how large the 3D was in how many pictures.
// Writes <shot>.mp4 (H.264, nearly lossless) and <shot>.json (frames, page errors, what was pressed and when).
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium, collectErrors, drive, serve, startAt } from "../../tests/ui/harness.mjs";
import * as nav from "../../tests/ui/nav.mjs";

const { values: v } = parseArgs({ options: { out: { type: "string" }, only: { type: "string", default: "" }, fps: { type: "string", default: "60" }, scale: { type: "string", default: "2.4" }, quality: { type: "string", default: "" }, gpu: { type: "boolean", default: false } } });
if (!v.out) throw new Error("--out <dir> is needed");
const fps = Number(v.fps);
const VIEW = { width: 1600, height: 900 };
const FINE = { width: 1920, height: 1080 };
/** The shots whose 3D fills the film: drawn at every pixel of it, in a wider window. */
const WIDE = ["sandpiper", "undock", "law"];
const ease = (x) => x * x * (3 - 2 * x);

/** The film camera and the hand: every method that takes seconds films that long. */
async function rig(page, dir) {
  let n = 0;
  let at = { x: 1200, y: 960 };
  const marks = [];
  const drawn = {};
  await page.addStyleTag({ content: `#film-hand{position:fixed;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:rgba(20,24,32,.22);border:2px solid #fff;box-shadow:0 0 0 1.5px rgba(20,24,32,.7);pointer-events:none;z-index:2147483647}
    #film-hand.down{background:rgba(180,64,30,.55)} *{cursor:none!important;caret-color:transparent!important}` });
  // In whichever dialog is on top, or a modal one would cover it.
  const hand = (down = false) =>
    page.evaluate(([x, y, down]) => {
      const home = [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;
      let h = document.getElementById("film-hand");
      if (!h) ((h = document.createElement("div")), (h.id = "film-hand"));
      if (h.parentElement !== home) home.append(h);
      h.style.transform = `translate(${x}px,${y}px)`;
      h.className = down ? "down" : "";
    }, [at.x, at.y, down]);
  const shoot = async (down) => {
    await hand(down);
    // Held before the step, not by it: the hold is what tells a view to draw its first picture at full sharpness.
    await page.evaluate((ms) => {
      const t = globalThis.ssePictureTime;
      if (t && !t.held()) t.hold();
      return t?.step(ms);
    }, 1000 / fps);
    await page.screenshot({ path: join(dir, `${String(n++).padStart(5, "0")}.jpg`), type: "jpeg", quality: 95, animations: "allow", timeout: 120000 });
    const size = await page.evaluate(() => {
      const c = [...document.querySelectorAll("canvas")].filter((e) => e.checkVisibility()).sort((a, b) => b.clientWidth - a.clientWidth)[0];
      return c ? `${c.width}x${c.height}` : "none";
    });
    drawn[size] = (drawn[size] ?? 0) + 1;
  };
  const spot = async (to) => {
    if (typeof to?.boundingBox !== "function") return to;
    await to.waitFor({ state: "visible", timeout: 30000 });
    // Out of its panel's sight, or under something: brought to the panel's middle first.
    await to.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!top || !(e.contains(top) || top.contains(e) || top.id === "film-hand")) e.scrollIntoView({ block: "center" });
    });
    const b = await to.boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const cam = {
    mark: (what) => marks.push({ t: n / fps, what }),
    marks,
    drawn,
    frames: () => n,
    async hold(s) {
      for (let i = 0; i < Math.round(s * fps); i++) await shoot();
    },
    /** The panel `to` sits in rolls until all of it shows (or its top, where it is taller than the panel). */
    async scroll(to, s = 0.6) {
      const k = Math.max(1, Math.round(s * fps));
      for (let i = 1; i <= k; i++) {
        await to.evaluate((e, q) => {
          let box = e.parentElement;
          while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
          box ??= document.scrollingElement;
          const [r, b] = [e.getBoundingClientRect(), box.getBoundingClientRect()];
          if (box.filmFrom === undefined) {
            box.filmFrom = box.scrollTop;
            box.filmBy = Math.max(0, Math.min(r.top - b.top - 12, r.bottom - b.bottom + 12));
          }
          box.scrollTop = box.filmFrom + box.filmBy * q * q * (3 - 2 * q);
          if (q === 1) (delete box.filmFrom, delete box.filmBy);
        }, i / k);
        await shoot();
      }
    },
    /** The hand moves there, easing in and out; `down` keeps the button pressed (a drag). */
    async move(to, s = 0.6, down = false) {
      const from = { ...at };
      const q = await spot(to);
      const k = Math.max(1, Math.round(s * fps));
      for (let i = 1; i <= k; i++) {
        const e = ease(i / k);
        at = { x: from.x + (q.x - from.x) * e, y: from.y + (q.y - from.y) * e };
        await page.mouse.move(at.x, at.y);
        await shoot(down);
      }
    },
    async press(to, s = 0.6) {
      await cam.move(to, s);
      cam.mark("press");
      await page.mouse.down();
      for (let i = 0; i < Math.max(1, Math.round(0.08 * fps)); i++) await shoot(true);
      await page.mouse.up();
    },
    async drag(from, dx, dy, s = 2) {
      await cam.move(from, 0.5);
      await page.mouse.down();
      await cam.move({ x: at.x + dx, y: at.y + dy }, s, true);
      await page.mouse.up();
    },
    async type(text, s = 0.07) {
      for (const c of text) (await page.keyboard.type(c), await cam.hold(s));
    },
    /** Wait for the app without filming: the wait is cut out. The picture clock runs meanwhile, or nothing would draw. */
    async cut(wait) {
      await page.evaluate(() => globalThis.ssePictureTime.release());
      await wait();
      cam.mark("cut");
    },
  };
  return cam;
}

const still = (page) => page.waitForTimeout(700);
/** The app's own word for done: the kernel has answered and the picture in front is the real one. */
const settled = (page, timeout_ms = 60000) => page.evaluate((ms) => globalThis.sse.settled("proper", { timeout_ms: ms }), timeout_ms);
/** Nothing left to read in the background, then the real picture: a world's finer face, its seas and clouds come after the first one. */
const allRead = async (page, least_ms = 0) => {
  const from = Date.now();
  for (let quiet = 0, k = 0; quiet < 5 && k < 150; k++) {
    await page.waitForTimeout(2000);
    const w = await page.evaluate(() => globalThis.sse.where());
    quiet = w.asking || w.behind ? 0 : quiet + 1;
  }
  const done = await settled(page, 180000);
  console.log(`read after ${Math.round((Date.now() - from) / 1000)} s${done.settled ? "" : `, not settled: ${done.why}`}`);
  await page.waitForTimeout(Math.max(0, least_ms - (Date.now() - from)));
};
/** Hold the picture clock from here, so only the camera moves it. */
const holdClock = (page) => page.evaluate(() => globalThis.ssePictureTime?.hold());

/** The picture alone, filling the window. */
const ALONE = `body *{visibility:hidden!important} .s3d{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;z-index:9999!important} .s3d canvas{visibility:visible!important}`;

/**
 * The ship builder open on a bare capsule called Sandpiper. `clip` puts one more part on her, by the hand of `cam`.
 */
async function sandpiper(page) {
  await nav.desk(page, "Edit");
  await nav.go(page, "ship-builder");
  const b = page.locator("[data-builder-screen] [data-builder]");
  await b.locator("[data-totals]").waitFor({ timeout: 60000 });
  await b.locator("[data-example-ships]").click();
  await b.locator('[data-catalogue-ship=""]').click();
  const full = await page.addStyleTag({ content: `[data-builder]{position:fixed!important;inset:0!important;z-index:9000;height:100vh!important;max-height:none!important;border-radius:0!important}` });
  await b.locator('[data-palette-part="crew-capsule"]').click();
  await page.waitForTimeout(1500);
  await b.getByRole("textbox", { name: "Name" }).first().fill("Sandpiper");
  const model = b.locator("canvas[data-ship-model]");
  const totals = b.locator("[data-totals]");
  /** Every glowing point's place on screen and what it says: the model is asked what lies under a grid of points. */
  const points = () =>
    model.evaluate(async (c) => {
      const r = c.getBoundingClientRect();
      const spots = [];
      for (let y = r.top + 40; y < r.bottom - 10; y += 14)
        for (let x = r.left + 10; x < r.right - 10; x += 14) {
          c.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, bubbles: true, pointerType: "mouse" }));
          await new Promise((ok) => setTimeout(ok, 0));
          const say = document.querySelector("[data-builder-tip]")?.textContent.trim();
          if (!say) continue;
          const near = spots.find((s) => s.say === say && Math.hypot(s.at[0].x - x, s.at[0].y - y) < 60);
          if (near) near.at.push({ x, y });
          else spots.push({ say, at: [{ x, y }] });
        }
      // The one found nearest the middle of each, so the press is on it for certain.
      return spots.map(({ say, at }) => {
        const m = { x: at.reduce((a, q) => a + q.x, 0) / at.length, y: at.reduce((a, q) => a + q.y, 0) / at.length };
        const q = at.reduce((a, q) => (Math.hypot(q.x - m.x, q.y - m.y) < Math.hypot(a.x - m.x, a.y - m.y) ? q : a));
        return { say, ...q };
      });
    });
  // Off camera: a tank takes its fuel from the ship the list names, and the build remembers it. One is clipped on with a
  // hydrogen and oxygen ship named, then taken off, so the tank clipped on film is full and her range is not nought.
  await b.locator("[data-plan]").selectOption("chemical-transfer");
  await b.locator('[data-palette-part="tank-4m"]').click();
  await page.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.markers) > 0);
  await page.waitForTimeout(1500);
  const first = (await points()).find((q) => /behind/i.test(q.say));
  await page.mouse.click(first.x, first.y);
  await page.waitForFunction(() => document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts === "2");
  await b.locator("[data-remove]").click();
  await page.waitForFunction(() => document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.parts === "1");
  await b.locator("[data-plan]").selectOption("");
  if (Number(await model.getAttribute("data-markers")) > 0) await b.locator('[data-palette-part="tank-4m"]').click();
  await page.waitForTimeout(5000);
  const clip = async (cam, part, want) => {
    const row = b.locator(`[data-palette-part="${part}"]`);
    await row.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await cam.press(row, 0.45);
    await page.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.markers) > 0);
    let to;
    await cam.cut(async () => {
      // What each one says is read again under the real pointer.
      const all = await points();
      for (const p of all) {
        await page.mouse.move(p.x, p.y);
        await page.waitForTimeout(150);
        p.say = (await b.locator("[data-builder-tip]").textContent({ timeout: 1000 }).catch(() => "")).trim();
      }
      to = all.find((p) => want.test(p.say)) ?? all[0];
      console.log(part, "at", to?.say, "of", all.map((p) => p.say).join(" / "));
      if (!to) throw new Error(`no place to clip ${part}`);
    });
    const was = await totals.innerText();
    await cam.press(to, 0.45);
    await cam.cut(() => page.waitForFunction((t) => ![t, undefined].includes(document.querySelector("[data-builder] [data-totals]")?.innerText), was, { timeout: 15000 }));
    await cam.hold(0.35);
  };
  return { b, model, clip, full };
}

const SHOTS = {
  /** One name typed, a system grown from it, and the disc it grew from played through to its worlds. */
  "own-system": async (page, dir) => {
    await nav.more(page, "Make a system");
    const dlg = page.getByRole("dialog", { name: "Make a system" });
    await dlg.getByRole("tab", { name: "Grow a new system" }).click();
    await still(page);
    const cam = await rig(page, dir);
    await cam.hold(0.3);
    await cam.press(dlg.getByRole("textbox", { name: "Seed" }), 0.6);
    await page.keyboard.press("Control+A");
    await cam.type("Thistle");
    await cam.press(dlg.getByRole("button", { name: "Grow it" }), 0.5);
    await cam.cut(() => dlg.getByLabel("Formation result").waitFor({ timeout: 120000 }));
    await cam.hold(1);
    await cam.press(dlg.locator("[data-watch-form]"), 0.5);
    const film = page.locator("dialog.replay-dlg");
    await cam.cut(async () => {
      await film.waitFor();
      await page.waitForTimeout(6000);
    });
    await holdClock(page);
    await film.getByRole("button", { name: "Play", exact: true }).click();
    // To the end of its film, whatever that takes at this speed.
    for (let i = 0; i < 100 && (await film.getByRole("button", { name: "Pause", exact: true }).count()); i++) await cam.hold(0.5);
    await cam.hold(1);
    return cam;
  },

  /** A ship clipped together from parts, her engine swapped, then turned round. */
  shipyard: async (page, dir) => {
    const { b, model, clip } = await sandpiper(page);
    const cam = await rig(page, dir);
    await cam.hold(0.4);
    await clip(cam, "habitat-4m", /^behind/i);
    await clip(cam, "node-4", /^behind of hab/i);
    await clip(cam, "tank-4m", /^behind of dock/i);
    await clip(cam, "tech-chemical-rocket", /^behind of prop/i);
    // The swap: off with the engine, on with another.
    await cam.press(b.locator("[data-remove]"), 0.5);
    await cam.hold(0.4);
    await clip(cam, "engine-j-2", /^behind of prop/i);
    // Any part still in hand is put down (a second press on it), so the points and their words go.
    await cam.cut(async () => {
      if (Number(await model.getAttribute("data-markers")) > 0) await b.locator('[data-palette-part="engine-j-2"]').click();
      await page.waitForFunction(() => Number(document.querySelector("[data-builder] canvas[data-ship-model]")?.dataset.markers) === 0);
      // The turn drags across the clip points, whose words would stand still while the ship turns under them.
      await page.addStyleTag({ content: "[data-builder-tip]{visibility:hidden!important}" });
    });
    await cam.drag(model, 420, -40, 2);
    await cam.hold(1);
    return cam;
  },

  /** The same ship, off the drawing board: Sandpiper in orbit over Ixora, seen from beside her. No interface. */
  sandpiper: async (page, dir) => {
    await drive(page, "starter", { id: "varrow" });
    // Built in the window the build was tried in, then filmed in the full one.
    await page.setViewportSize(VIEW);
    const { b, clip, full } = await sandpiper(page);
    // The builder clips to the point last seen under the pointer, so the pointer rests there before it presses.
    const quick = { press: async (to) => (to.click ? to.click() : (await page.mouse.move(to.x, to.y), await page.waitForTimeout(500), await page.mouse.click(to.x, to.y))), cut: (f) => f(), hold: () => page.waitForTimeout(4000) };
    for (const [part, want] of [["habitat-4m", /^behind/i], ["node-4", /^behind of hab/i], ["tank-4m", /^behind of dock/i], ["engine-j-2", /^behind of prop/i]]) await clip(quick, part, want);
    await b.getByRole("button", { name: "Keep as a design" }).click();
    await full.evaluate((e) => e.remove());
    await page.setViewportSize(FINE);
    await still(page);
    const ixora = "u:kestrel/sys:varrow/body:ixora";
    await drive(page, "place", { place: { scale: "system", system: "u:kestrel/sys:varrow", screen: "system" } });
    await drive(page, "add_construct", { at: ixora });
    const form = page.locator("[data-add-construct]");
    await form.locator("[data-construct-design]").filter({ hasText: "Sandpiper" }).first().click({ timeout: 60000 });
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 60000 });
    await nav.desk(page, "Play");
    await page.locator("[data-go-beside]").click({ timeout: 60000 });
    await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    await page.waitForTimeout(v.gpu ? 8000 : 15000);
    await page.addStyleTag({ content: ALONE });
    // She starts over the night side; 28 minutes on, the day side is behind her and the light is on her hull.
    const day = 28 * 60;
    await drive(page, "plan_ahead", { seconds: day });
    await settled(page, 30000);
    await page.waitForTimeout(v.gpu ? 8000 : 15000);
    const cam = await rig(page, dir);
    await cam.cut(() => allRead(page, v.gpu ? 25000 : 10000));
    // A second of the campaign for each picture (60 a second): her world turns under her.
    for (let i = 1; i <= Math.round(4 * fps); i++) {
      await drive(page, "plan_ahead", { seconds: day + Math.round((i * 60) / fps) });
      await settled(page, 20000);
      await cam.hold(1 / fps);
    }
    return cam;
  },

  /**
   * The physics, opened and changed, on one world. Ixora close up with her card beside her, the ground's warmth on it; the
   * law that gives it; a number of our own multiplied in; and Ixora again under the new law, from the same place. The law
   * is one the kernel really runs ("Follows"), so her seas freeze and the figure on her card falls for that reason alone.
   */
  law: async (page, dir) => {
    const drawn = () => allRead(page, v.gpu ? 25000 : 45000);
    const field = page.locator("section[aria-label='Ixora'] .field").filter({ hasText: /^surface/i });
    /** Ixora filling the view, and her card rolled to the warmth of her ground. */
    const ixora = async () => {
      // Her In space: the system's view framed on her alone, the same way both times.
      await drive(page, "place", { place: { scale: "world", system: "u:kestrel/sys:varrow", world: "u:kestrel/sys:varrow/body:ixora", screen: "system" } });
      await still(page);
      await page.getByRole("button", { name: "Alone", exact: true }).click();
      await field.waitFor({ timeout: 30000 });
      await drawn();
      await field.evaluate((e) => e.scrollIntoView({ block: "center" }));
    };
    await drive(page, "starter", { id: "varrow" });
    await nav.desk(page, "Edit");
    // The camera's own hint lies across the foot of her card, over the figure this shot is about.
    // The browser's ring round the picture in use shows as two thin upright lines.
    await page.addStyleTag({ content: "[data-camera-hint]{visibility:hidden!important} canvas,.s3d,.s3d *{outline:none!important}" });
    await ixora();
    const warm = (await field.innerText()).replace(/\s+/g, " ");
    const cam = await rig(page, dir);
    await cam.hold(2.6);
    const block = page.locator("section[aria-label^='Block ']");
    // Her own figure, how it was worked out with her own numbers, and the law behind it: all one press apart.
    const why = page.getByRole("region", { name: /^Why surface/i });
    await cam.press(field.locator("button", { hasText: "why?" }), 0.6);
    await cam.cut(async () => {
      await why.locator(".flowlink").waitFor({ timeout: 30000 });
      await why.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await still(page);
      console.log("her steps:", (await why.innerText()).replace(/\s+/g, " ").slice(0, 400));
    });
    await cam.hold(2.6);
    await cam.press(why.getByRole("button", { name: "Change this", exact: true }), 0.6);
    await cam.cut(async () => {
      await block.getByRole("heading", { level: 2 }).waitFor({ timeout: 30000 });
      await block.locator(".src").first().waitFor();
      await still(page);
    });
    await cam.hold(1.6);
    await cam.press(block.getByRole("button", { name: "Add a factor" }), 0.6);
    const sheet = page.locator("[role=dialog][aria-label='Add a factor']");
    await cam.press(sheet.getByLabel("What it is"), 0.5);
    await cam.type("Colder ground", 0.05);
    await cam.press(sheet.getByLabel("Value"), 0.4);
    await page.keyboard.press("Control+A");
    // 26% ice, with her clouds. At 0.92 she is below freezing on average, and is drawn with no clouds and other coasts.
    await cam.type("0.94", 0.12);
    await cam.press(sheet.getByRole("button", { name: "Put in the draft" }), 0.5);
    await cam.cut(() => page.getByRole("button", { name: "Adopt", exact: true }).waitFor({ timeout: 60000 }));
    await cam.hold(1.8);
    // Off camera: the checks it moves are confirmed, as the app asks, then it is adopted.
    await cam.cut(async () => {
      const moved = page.locator("section[aria-label='Checks it moves'] input[type=checkbox]:not(:checked)");
      while (await moved.count()) {
        await moved.first().click();
        await still(page);
      }
      const adopt = page.getByRole("button", { name: "Adopt", exact: true });
      await adopt.click();
      await page.waitForFunction(() => document.querySelector("[data-stack-hash]")?.getAttribute("data-physics") === "campaign");
      await ixora();
    });
    console.log("her card:", warm, "then", (await field.innerText()).replace(/\s+/g, " "));
    await cam.hold(4);
    return cam;
  },

  /** The drop ship lets go of the Metamorphosis over Samsa VI (needs ships that attach and let go, AT1). No interface. */
  undock: async (page, dir) => {
    for (const pack of ["starship-parts", "mothership-ships", "another-bug-hunt"]) {
      await nav.more(page, "Campaign…");
      const od = page.getByRole("dialog", { name: "Campaign" });
      await od.getByLabel("File", { exact: true }).setInputFiles(`store-packs/${pack}/pack.json`);
      await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
      await od.getByRole("button", { name: "Add it to this campaign" }).click();
      await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
      await od.getByRole("button", { name: "Close", exact: true }).click();
    }
    await nav.go(page, "system");
    await nav.more(page, "Make a system");
    await page.getByRole("dialog", { name: "Make a system" }).locator('[data-pack-system="samsa"]').click();
    await still(page);
    // Samsa's own address, once its sixth world is on the chart (not the system shown before it).
    await page.getByText("Samsa VI", { exact: true }).first().waitFor({ timeout: 60000 });
    const place = await page.evaluate(() => document.body.outerHTML.match(/u:[^/"]+\/sys:[\w@-]+\/body:5(?=")/)?.[0]);
    console.log(place);
    await page.waitForTimeout(6000);

    await nav.desk(page, "Edit");
    for (const [design, name] of [["fan.mothership-ships.metamorphosis", "The Metamorphosis"], ["dunlin", "Drop ship"]]) {
      await drive(page, "add_construct", { at: place });
      const form = page.locator("[data-add-construct]");
      await form.locator(`[data-construct-design$="${design}"]`).click({ timeout: 60000 });
      await form.locator("[data-construct-name]").fill(name);
      await form.locator("[data-construct-add]").click();
      await form.waitFor({ state: "hidden", timeout: 60000 });
    }
    const row = page.locator("[data-ship-card] [data-craft-held]");
    await row.locator("[data-attach-to]").selectOption({ label: "The Metamorphosis" }, { timeout: 60000 });
    await row.locator("[data-attach]").click({ timeout: 60000 });
    await row.locator("[data-detach]").waitFor({ timeout: 60000 });
    // Eight minutes on, the pair is over the day side.
    await drive(page, "date", { when: "Year 1, day 1, 00:08" });
    await page.getByRole("button", { name: "Make this now" }).click({ timeout: 30000 });
    await still(page);
    // The Play desk's clock counts whole seconds, and can look ahead by any number of them.
    await nav.desk(page, "Play");
    await page.locator("[data-go-beside]").click({ timeout: 60000 });
    await page.waitForSelector(".s3d[data-visiting]", { timeout: 90000 });
    await page.waitForTimeout(v.gpu ? 8000 : 15000);
    const cam = await rig(page, dir);
    await page.addStyleTag({ content: ALONE });
    // The world's finer face is read in the background after the ship is drawn: filmed only once nothing is left to read.
    await cam.cut(async () => {
      await allRead(page);
      await page.waitForTimeout(v.gpu ? 25000 : 10000);
    });
    await cam.hold(1.5);
    // Let go gently: at the usual half metre a second she is out of the picture in under a second of film.
    await cam.cut(async () => {
      await page.evaluate((push) => {
        const post = Worker.prototype.postMessage;
        // Put into the words themselves: read as numbers, the date would lose its last seconds.
        Worker.prototype.postMessage = function (m, ...rest) {
          const said = typeof m?.request === "string" && m.request.includes('"op":"release_construct"');
          return post.call(this, said ? { ...m, request: m.request.replace('"ask":{', `"ask":{"push_m_s":${push},`) } : m, ...rest);
        };
      }, 0.06);
      await row.locator("[data-detach]").evaluate((e) => e.click());
      await page.waitForTimeout(3000);
      // The card reads a second or so behind the campaign's now, so it says so once the clock is on.
      await drive(page, "plan_ahead", { seconds: 2 });
      await row.locator("[data-attach-to]").waitFor({ state: "attached", timeout: 30000 }).catch(async () => {
        throw new Error(`it did not let go: ${(await row.allTextContents()).join(" ").replace(/\s+/g, " ").slice(0, 400)}`);
      });
      await still(page);
    });
    // A minute of campaign time a second: one whole second for each picture at 60 a second. The ships' places are asked
    // of the kernel for each second, so each picture waits until the app says that second is answered and drawn.
    const late = [];
    for (let i = 1; i <= Math.round(7 * fps); i++) {
      const seconds = Math.round((i * 60) / fps);
      await drive(page, "plan_ahead", { seconds });
      const done = await settled(page, 20000);
      if (!done.settled) late.push(`${seconds}: ${done.why}`);
      await cam.hold(1 / fps);
    }
    if (late.length) console.log("undock: not settled in time at", late.join("; "));
    return cam;
  },
};

const wanted = v.only ? v.only.split(",") : Object.keys(SHOTS);
mkdirSync(v.out, { recursive: true });
const server = await serve();
const browser = await chromium.launch(v.gpu ? { channel: "chrome", args: ["--force_high_performance_gpu", "--use-webgpu-power-preference=default-high-performance"] } : {});
/** The graphics chip each way of drawing is given: a laptop has two, and a take should say which one drew it. */
const chip = await (async () => {
  const page = await browser.newPage();
  await page.goto(server.base);
  const says = await page.evaluate(async () => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    const a = (await navigator.gpu?.requestAdapter().catch(() => null))?.info;
    return { webgl2: gl ? gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : null, webgpu: a ? [a.vendor, a.architecture, a.description].filter(Boolean).join(" ") : null };
  });
  await page.close();
  return says;
})();
console.log("chip:", JSON.stringify(chip));
try {
  for (const id of wanted) {
    const dir = join(v.out, `.${id}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const context = await browser.newContext(WIDE.includes(id) ? { viewport: FINE, deviceScaleFactor: (Number(v.scale) * VIEW.width) / FINE.width } : { viewport: VIEW, deviceScaleFactor: Number(v.scale) });
    const page = await context.newPage();
    const quality = v.quality || (v.gpu ? "full" : "");
    if (quality) await page.addInitScript((q) => localStorage.setItem("sse4.render.quality", q), quality);
    // The app's dark theme: the film is dark on both sides of these shots.
    await page.addInitScript(() => localStorage.setItem("sse4.theme", "night-chart"));
    const errors = collectErrors(page);
    const t0 = Date.now();
    let failed = null;
    let cam = null;
    try {
      await startAt(page, server.base);
      await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
      cam = await SHOTS[id](page, dir);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", join(dir, "%05d.jpg"), "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-vf", "scale=in_range=full:out_range=tv:out_color_matrix=bt709", "-pix_fmt", "yuv420p", "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", join(v.out, `${id}.mp4`)]);
      rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      failed = e.message.split("\n").slice(0, 6).join(" | ");
      await page.screenshot({ path: join(v.out, `${id}-failed.png`) }).catch(() => {});
      process.exitCode = 1;
    }
    const report = { id, chip, ok: !failed, failed, frames: cam?.frames() ?? 0, fps, wall_s: Math.round((Date.now() - t0) / 1000), quality: quality || "auto", drawn: cam?.drawn ?? {}, errors, marks: cam?.marks ?? [] };
    writeFileSync(join(v.out, `${id}.json`), JSON.stringify(report, null, 1));
    console.log(id, failed ?? "ok", report.frames, "pictures,", report.wall_s, "s", errors.length ? errors : "");
    await context.close();
  }
} finally {
  await browser.close();
  server.kill();
}
