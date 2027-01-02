// Getting around the GM shell in browser tests (one render engine design 17: the level line, each level's list, the
// Workshop, More). `go(page, id)` opens a screen by its id from the list of the level that has it, going to that level
// first or into the Workshop as needed; `level(page, l)` goes to a level by its cell; `levelList(page)` opens the list of
// the level in view; `more(page, name)` presses an entry of the More menu.
import { throughGlass } from "../../packages/ui-contract/src/index.ts";

import { decodeExact, encodeRequest } from "../../packages/ui-contract/src/json.ts";
import { readsOnly } from "../../packages/contracts/src/index.ts";

/** The level a scale's screen id names on the level line. */
const SCALE_LEVEL = { web: "filament", cluster: "nearby", galaxy: "galaxy" };

/**
 * Go to a level of the level line ("filament", "nearby", "galaxy", "local", "system", "world", "ground") by pressing its
 * cell, and wait until it is the level in view.
 */
export async function level(page, l) {
  const here = page.locator(`nav.place .lv[data-level="${l}"][data-current]`);
  if (await here.count()) return;
  await page.locator(`nav.place [data-level-go="${l}"]`).click();
  await here.waitFor({ timeout: 30000 });
}

/** Open the list of the level in view (what is in it, the ways of looking) and give it back. */
export async function levelList(page) {
  const b = page.locator("nav.place [data-level-open]").first();
  if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
  const list = page.locator("[data-level-list]");
  await list.waitFor({ timeout: 15000 });
  return list;
}

/** Press a way of looking at the level in view by its words ("In space", "Sky from here"), from the level's list. */
export async function way(page, name) {
  await (await levelList(page)).getByRole("button", { name, exact: true }).click();
}

/**
 * Choose a world from the level line when none is chosen yet: the World cell opens the system's list, and a press on a
 * world there (by its name, or the first) chooses it. Already chosen: nothing happens.
 */
export async function chooseWorld(page, name) {
  // Only while World asks for a choice: its cell opens the system's list instead of going.
  const cell = page.locator('nav.place [data-level-go="world"][aria-expanded]');
  if (!(await cell.count())) return;
  if ((await cell.getAttribute("aria-expanded")) !== "true") await cell.click();
  const rows = page.locator("[data-level-list] [data-level-thing]:not([data-level-thing='@system'])");
  await (name ? rows.filter({ hasText: name }) : rows).first().click();
  await cell.waitFor({ state: "detached", timeout: 15000 });
}

/** Open the screen `id` (system, body, cutaway, compare, life, route, voyages, window, stories, galaxy, cluster, web, physics, packs, screens, data, symbols, styles). */
export async function go(page, id) {
  // The scales above a system are levels of their own.
  if (SCALE_LEVEL[id]) return level(page, SCALE_LEVEL[id]);
  // "system" is the system's own chart: a world's list has In space, the same screen framed on the world, in True.
  if (id === "system") await level(page, "system");
  const here = async () => {
    const list = await levelList(page);
    const b = list.locator(`[data-go="${id}"]`).first();
    if (await b.count()) {
      if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
      else await page.keyboard.press("Escape");
      return true;
    }
    await page.keyboard.press("Escape");
    await list.waitFor({ state: "detached" });
    return false;
  };
  if (await here()) return;
  // Another level's list, nearest first, with the Workshop before the levels whose pictures are heavy to draw.
  for (const l of ["system", "world", "workshop", "local", "galaxy", "ground", "filament", "nearby"]) {
    if (l === "workshop") {
      if (!(await page.locator('nav.place [data-level-open="workshop"]').count())) {
        await more(page, "Workshop");
        await page.locator('nav.place [data-level-open="workshop"]').waitFor({ timeout: 15000 });
      }
      if (await here()) return;
      continue;
    }
    const cell = page.locator(`nav.place [data-level-go="${l}"]`);
    if (!(await cell.count()) || (await cell.getAttribute("aria-disabled")) === "true" || (await cell.getAttribute("aria-expanded")) !== null) continue;
    await level(page, l);
    if (await here()) return;
  }
  // A world's screen with no world chosen: choose the first world from the system's list, as "Open a world" did.
  const world = page.locator('nav.place [data-level-go="world"][aria-expanded]');
  if (await world.count()) {
    await chooseWorld(page);
    await level(page, "world");
    if (await here()) return;
  }
  throw new Error(`no level lists the screen ${id}`);
}

/** Press an entry of the More menu by its accessible name ("Campaign…", "Make a system", "Night chart", "Workshop"). */
export async function more(page, name) {
  const toggle = page.getByRole("button", { name: "More", exact: true });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await page.getByRole("group", { name: "More" }).getByRole("button", { name }).click();
}

/** Choose a desk: "Explore" (look), "Edit" (change) or "Play" (the table). A fresh browser opens on Explore. */
export async function desk(page, name) {
  const b = page.getByRole("group", { name: "Desk" }).getByRole("button", { name, exact: true });
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click();
}

/** Choose a depth: "Curious", "Science" or "Engine". A fresh browser opens at Curious. In the bar on a wide screen, in More otherwise. */
export async function depth(page, name) {
  if ((await page.locator(".app").getAttribute("data-depth")) === name.toLowerCase()) return;
  const bar = page.getByRole("group", { name: "Depth", exact: true });
  if (await bar.isVisible()) await bar.getByRole("button", { name, exact: true }).click();
  else {
    const toggle = page.getByRole("button", { name: "More", exact: true });
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await page.getByRole("group", { name: "Depth in More" }).getByRole("button", { name, exact: true }).click();
    await toggle.click();
  }
  await page.waitForFunction((d) => document.querySelector(".app")?.getAttribute("data-depth") === d, name.toLowerCase());
}

/** On a phone the frame's chips fold into one View button (UF5): open it, as a person must, so its choices can be pressed. */
async function unfold(page) {
  const fold = page.locator("[data-chips-fold]");
  if ((await fold.count()) && (await fold.getAttribute("aria-expanded")) !== "true") await fold.click();
}

/** Where on the screen the middle of a thing is seen: under a CRT look's curved glass that is a little aside of where its
 * box is, and a press goes to what is seen. */
export async function seenAt(locator) {
  await locator.scrollIntoViewIfNeeded();
  const { at, box, strength } = await locator.evaluate((e) => {
    const r = e.getBoundingClientRect();
    const tube = e.closest("[data-crt-glass]");
    const b = tube?.getBoundingClientRect();
    return { at: [r.x + r.width / 2, r.y + r.height / 2], box: b && [b.x, b.y, b.width, b.height], strength: Number(tube?.dataset.crtGlass ?? 0) };
  });
  if (!strength) return at;
  const want = [(at[0] - box[0]) / box[2], (at[1] - box[1]) / box[3]];
  // The glass's own sum turned round, by steps.
  let seen = want;
  for (let i = 0; i < 40; i++) {
    const got = throughGlass(...seen, strength);
    seen = [seen[0] + (want[0] - got[0]) * 0.7, seen[1] + (want[1] - got[1]) * 0.7];
  }
  return [box[0] + seen[0] * box[2], box[1] + seen[1] * box[3]];
}
/** Press a thing as a person does: where it is seen. */
export async function pressSeen(page, locator) {
  if (await locator.evaluate((e) => !e.closest("[data-crt-glass]"))) return locator.click();
  await page.mouse.click(...(await seenAt(locator)));
}

/** Open the frame's card where it is a tab (on a phone it is a sheet that waits for a press, UF5). Already open: nothing. */
export async function openCard(page, timeout = 15000) {
  const tab = page.locator("[data-panel-tab]");
  await page.locator("[data-panel-tab], [data-info-panel]").first().waitFor({ timeout });
  if (await tab.count()) await pressSeen(page, tab.first());
  await page.locator("[data-info-panel]").waitFor({ timeout: 15000 });
}

/** Open a player's screen's More (UF5): its theme, symbols, screen effects and performance readout. Already open: nothing. */
export async function seatMore(page) {
  const b = page.locator("[data-seat-more]");
  if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
  await page.locator("[data-seat-menu]").waitFor();
}

/**
 * Open one of the camera bar's boxes (CB1) and give back the box: "hud" (HUD, its elements, Field, Sky) or "sensor"
 * (the sensor panel: the spectrum and the Lens switch, with Composite's ticks). The sensor is on the full bar, so a
 * small bar is opened to More first. A box already open is left open.
 */
export async function cameraBox(page, which, scope = page.locator("[data-camera-bar]").first()) {
  // The one frame (UF1c, one render engine design 19.2.3): the HUD is its own chip on the line under the picture.
  if (which === "hud") await unfold(page);
  const sheet = page.locator('[data-chips-sheet] [data-chip-tray="hud"] [data-hud-fields]');
  if (which === "hud" && (await sheet.count())) return sheet;
  const hudChip = page.locator('[data-frame-chips] [data-frame-chip="HUD"]');
  if (which === "hud" && (await hudChip.count())) {
    if ((await hudChip.first().getAttribute("aria-expanded")) !== "true") await hudChip.first().click();
    const tray = page.locator('[data-chip-tray="hud"] [data-hud-fields]');
    await tray.waitFor({ state: "visible", timeout: 15000 });
    return tray;
  }
  const opener = which === "hud" ? scope.locator("[data-bar-hud]") : scope.locator("[data-sensor-open]");
  if (!(await opener.isVisible())) await scope.locator("[data-bar-more]").click();
  if ((await opener.getAttribute("aria-expanded")) !== "true") await opener.click();
  const box = which === "hud" ? scope.locator("[data-hud-fields]") : scope.locator("[data-sensor-box]");
  await box.waitFor({ state: "visible", timeout: 15000 });
  return box;
}

/**
 * Press one option of the view controls by its switch and name: `view(page, "Field", "On")`, `view(page, "HUD", "Off")`.
 * View style, Seen from and Scale are on the view controls; HUD, Field and Sky are in the camera bar's HUD box (in the
 * one frame, the HUD chip's tray) and the Lens in its sensor panel (CB1), opened when needed. HUD takes "Off", "Names",
 * "Names and lines", or "On" where the view draws no names or lines (UF1c).
 */
export async function view(page, group, option, scope = page.locator(".viewbar [data-view-controls], [data-view-controls]").first()) {
  // Chart is one button with two faces: "Chart" here is its flat one and "3D" its turned one, pressed until it says so.
  if (group === "View style" && (option === "Chart" || option === "3D")) {
    const at = (await page.locator("[data-frame-chips]").count()) ? page.locator("[data-frame-chips]").first() : scope;
    // The picture tips over, or up to lie flat, before or after the button says so: read once it is still.
    const still = () => page.waitForFunction(() => !document.querySelector("[data-tipping]"), null, { timeout: 15000 });
    const face = async () => (await still(), (await at.getAttribute("data-chart-face")) ?? "");
    await view(page, group, /^Chart/, scope);
    if (option === "3D" ? (await face()) === "flat" : (await face()) === "turned") await view(page, group, /^Chart/, scope);
    await still();
    return;
  }
  let g = scope.getByRole("group", { name: group, exact: true });
  let box = null;
  if (group !== "Lens" && group !== "Relief") await unfold(page);
  // On a phone the View sheet shows every chip's options at once (UF5); a tick leaves it open, so it is folded again.
  if (await page.locator("[data-chips-sheet]").count()) {
    await page.locator("[data-chips-sheet]").getByRole("group", { name: group, exact: true }).getByRole("button", { name: option, exact: true }).click();
    if (await page.locator("[data-chips-sheet]").count()) await page.locator("[data-chips-fold]").click();
    return;
  }
  // The one frame (UF1): the view controls are value chips; a chip opens its options in a tray, and a pick closes it.
  // Field and Sky are in the HUD chip's tray, after its list (one render engine design 19.2.3).
  const inHud = (group === "Field" || group === "Sky") && !(await page.locator(`[data-frame-chips] [data-frame-chip="${group}"]`).count());
  const chip = page.locator(`[data-frame-chips] [data-frame-chip="${inHud ? "HUD" : group}"]`);
  if (!(await g.isVisible()) && (await chip.count())) {
    await chip.first().click();
    g = page.locator(`[data-chip-tray]`).getByRole("group", { name: group, exact: true });
    await g.waitFor({ state: "visible", timeout: 15000 });
    await g.getByRole("button", { name: option, exact: true }).click();
    // A tick leaves the tray open; it is closed again, as a person would, so it never sits over the picture.
    if (inHud && (await page.locator("[data-chip-tray]").count())) await page.keyboard.press("Escape");
    return;
  }
  if (!(await g.isVisible())) {
    const bar = page.locator("[data-camera-bar]").first();
    box = await cameraBox(page, group === "Lens" || group === "Relief" ? "sensor" : "hud", bar);
    g = box.getByRole("group", { name: group, exact: true });
    await g.waitFor({ state: "visible", timeout: 15000 });
  }
  await g.getByRole("button", { name: option, exact: true }).click();
  // A box opened from the bar is closed again, as a person would, so it never sits over the picture.
  if (box && (await box.isVisible())) await page.keyboard.press("Escape");
}

/**
 * The date a test's pages read off the device's clock (RW17 part 2: the Solar System's door opens on the device's
 * present). Pinned so the Solar System lies the same way on every run; time still flows from it. Call once on a
 * launched browser: every context and page it opens afterwards starts its clock here.
 */
export const SKY_DATE_MS = Date.UTC(2026, 10, 26, 12, 0, 0);
export function pinClock(browser, at = SKY_DATE_MS) {
  const script = `(() => { const R = Date; const off = ${at} - R.now(); class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } } globalThis.Date = D; })();`;
  // Marked, so the harness's Solar System start leaves a test's own date alone (tests/ui/harness.mjs, startAt).
  browser.__pinnedAt = at;
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    const c = await newContext(o);
    await c.addInitScript(script);
    return c;
  };
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (o) => {
    const p = await newPage(o);
    await p.addInitScript(script);
    return p;
  };
  return browser;
}

/** Voyages draws the orbits in a line rather than the system chart in pick mode (TV20), for tests that press its places. */
export async function orbitsInALine(page) {
  await page.waitForSelector(".insys [data-picture='line'], .insys svg.axis", { timeout: 60000 });
  const b = page.locator(".insys [data-picture='line']");
  if ((await b.count()) && (await b.getAttribute("aria-pressed")) !== "true") await b.click();
  await page.waitForSelector(".insys svg.axis", { timeout: 10000 });
}

// Shared by the trailer scripts (grand-zoom.mjs, ladder.mjs): asking the page's kernel, and knowing when a view's
// picture is drawn. Kept here, beside the other drivers, so when one door drives the app these two become its ask and
// its "settled" with no other change.

const now = () => performance.now();
/** Words a view shows while it is still working something out: the old list, plus any "Doing something…" line (the
 * views' own house style for a wait: "Growing the web…", "Reading the sky…", "Lighting the galaxies…"). */
export const BUSY_WORDS = /Reading the galaxies|Reading surfaces|Focussing on|is being read|Drawing the|Working out|Loading|Baking|\b[A-Z][a-z]+ing\b[^.!?\n]{0,60}…/;

/** The view's own picture: the biggest visible canvas, or, where a view draws in the page (galaxies nearby and the
 * local star map draw SVG), the biggest picture-sized SVG. Inside the window only. */
export async function mainPictureBox(page) {
  return page.evaluate(() => {
    let best = null;
    let area = 0;
    const W = innerWidth;
    const H = innerHeight;
    document.querySelectorAll("canvas, svg").forEach((c) => {
      if (c.tagName.toLowerCase() === "svg" && c.closest("svg") !== c) return;
      const q = c.getBoundingClientRect();
      const x = Math.max(0, q.x);
      const y = Math.max(0, q.y);
      const r = { x, y, width: Math.min(W, q.x + q.width) - x, height: Math.min(H, q.y + q.height) - y };
      const s = getComputedStyle(c);
      const a = r.width * r.height;
      const min = c.tagName.toLowerCase() === "svg" ? 150 : 50;
      if (a > area && s.visibility !== "hidden" && s.display !== "none" && r.width > min && r.height > min) ((area = a), (best = r));
    });
    return best;
  });
}

/** The view's canvas region, read from a screenshot (so WebGPU canvases read too): a 32 by 32 grey thumbnail `v` for
 * change, and `ink`, the share of full-size pixels that stand out from the picture's middle grey by over 0.08. A
 * thumbnail alone averages a sparse sky (a few galaxies, dots of stars) into flat black; `ink` still sees them. */
export async function pictureThumb(page) {
  const box = await mainPictureBox(page);
  if (!box) return null;
  const png = await page.screenshot({ clip: box, timeout: 15000 }).catch(() => null);
  if (!png) return null;
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const big = document.createElement("canvas");
    big.width = img.width;
    big.height = img.height;
    const G = big.getContext("2d");
    G.drawImage(img, 0, 0);
    const all = G.getImageData(0, 0, img.width, img.height).data;
    const grey = [];
    for (let i = 0; i < all.length; i += 8) grey.push((all[i] + all[i + 1] + all[i + 2]) / 765);
    const mid = [...grey].sort((x, y) => x - y)[grey.length >> 1] ?? 0;
    const ink = grey.filter((x) => Math.abs(x - mid) > 0.08).length / Math.max(1, grey.length);
    const t = document.createElement("canvas");
    t.width = t.height = 32;
    const g = t.getContext("2d");
    g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data;
    const v = [];
    for (let i = 0; i < d.length; i += 4) v.push((d[i] + d[i + 1] + d[i + 2]) / 765);
    return { v, ink };
  }, png.toString("base64"));
}
export const pictureDiff = (a, b) => {
  const x = a?.v ?? a;
  const y = b?.v ?? b;
  return x && y ? x.reduce((s, q, i) => s + Math.abs(q - y[i]), 0) / x.length : 1;
};

/** Mean and spread of a thumbnail: a blank view (one flat colour, or nothing yet) has almost no spread. */
const statsOf = (t) => {
  const a = t?.v;
  if (!a) return { m: 0, sd: 0 };
  const m = a.reduce((s, x) => s + x, 0) / a.length;
  return { m, sd: Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length) };
};

/** Wait until the level is drawn: no busy words, and the view's canvas holds a picture (not one flat colour: some contrast, or
 * a sprinkle of bright points on black) that has stopped changing. A view that keeps moving on its own (the web's slow turn, a playing clock) never stands still, so
 * "stopped changing" also passes when its overall brightness and contrast hold steady across half a second, which a
 * turning picture keeps and a picture still filling in does not. `drawn_s` is when the first of those two samples
 * was taken. */
export async function drawn(page, limitMs, busy = BUSY_WORDS) {
  const t0 = now();
  const seen = { busy_s: null, drawn_s: null, contrast: 0, timed_out: false, moving: false };
  await page.waitForFunction((src) => !new RegExp(src).test(document.body?.innerText ?? ""), busy.source, { timeout: limitMs, polling: 200 }).catch(() => (seen.timed_out = true));
  seen.busy_s = Math.round(((now() - t0) / 1000) * 10) / 10;
  let prev = await pictureThumb(page);
  let prevAt = now();
  while (now() - t0 < limitMs) {
    await page.waitForTimeout(500);
    const cur = await pictureThumb(page);
    const a = statsOf(prev);
    const b = statsOf(cur);
    const still = pictureDiff(cur, prev) < 0.02;
    const steady = Math.abs(a.m - b.m) < 0.006 && Math.abs(a.sd - b.sd) < 0.006;
    if (cur && (b.sd > 0.012 || cur.ink > 0.0004) && (still || steady)) {
      seen.contrast = Math.round(b.sd * 1000) / 1000;
      seen.ink = Math.round(cur.ink * 10000) / 10000;
      seen.moving = !still;
      seen.drawn_s = Math.round(((prevAt - t0) / 1000) * 10) / 10;
      return seen;
    }
    prev = cur;
    prevAt = now();
  }
  seen.timed_out = true;
  seen.contrast = Math.round(statsOf(prev).sd * 1000) / 1000;
  seen.drawn_s = Math.round(((now() - t0) / 1000) * 10) / 10;
  return seen;
}

/** One kernel request, asked inside the page's own kernel worker (as the shell's session asks it), so a script reads
 * exactly the world the page draws. `workers` is the page's workers as seen by `page.on("worker")`; the first one
 * still running answers (a page load closes the last page's). A write goes to every kernel, as the session sends it: a
 * second one draws the worlds. A date may be sent as a bigint; `exact` gives the answer's dates back as bigints, since a
 * plain number is up to half a minute out at the universe's present. */
export async function kernelAsk(workers, req, { exact = false } = {}) {
  const texts = [];
  for (const w of workers.filter((x) => /kernel/.test(x.url()))) {
    const text = await askOne(w, encodeRequest(req)).catch(() => null);
    if (text !== null) texts.push(text);
    if (texts.length && readsOnly(req.op)) break;
  }
  if (!texts.length) throw new Error("no kernel worker on the page");
  return exact ? decodeExact(texts[0]) : JSON.parse(texts[0]);
}

/** One request, as text, put to one kernel worker: its answer's text. */
const askOne = (w, request) =>
  w.evaluate(async (r) => {
    const id = 2e9 + Math.floor(Math.random() * 1e6);
    const was = globalThis.postMessage;
    const got = new Promise((res) => {
      globalThis.postMessage = (m, ...rest) => (m && m.id === id ? res(m.response) : was.call(globalThis, m, ...rest));
    });
    globalThis.dispatchEvent(new MessageEvent("message", { data: { kind: "call", id, request: r } }));
    try {
      return await Promise.race([got, new Promise((res) => setTimeout(() => res('{"type":"error","message":"no answer in 3 minutes"}'), 180000))]);
    } finally {
      globalThis.postMessage = was;
    }
  }, request);
