// Getting around the GM shell in browser tests (top-level design: the place line, the instrument rail, the Workshop,
// More). `go(page, id)` opens a screen by its id from the rail, going up, down or into the Workshop as needed;
// `more(page, name)` presses an entry of the More menu.

/** Open the screen `id` (system, body, cutaway, compare, life, route, voyages, window, stories, galaxy, cluster, web, physics, packs, screens, data, symbols, styles). */
export async function go(page, id) {
  // The scales above a system are steps on the place line (U24): web, cluster (galaxies nearby), galaxy. Press the
  // step when it shows, else climb by the parent step ("‹", which is all a phone shows).
  if (["web", "cluster", "galaxy"].includes(id)) {
    for (let i = 0; i < 8; i++) {
      // The Local galaxy (the stars round home) is titled at the galaxy scale too; "galaxy" means the whole galaxy, so a
      // phone climbing by "‹" goes on past the Local galaxy instead of stopping there.
      if (await page.locator(`.place [data-place="${id}"]:not([data-local-galaxy])`).count()) return;
      const step = page.locator(`.place [data-place-step="${id}"]`).first();
      const up = page.locator(".place .step.up").first();
      const back = page.locator('.rail [data-go="back"]').first();
      if (await step.isVisible()) await step.click();
      else if (await up.isVisible()) await up.click();
      else if (await back.isVisible()) await back.click();
      else break;
    }
    throw new Error(`no way up to ${id}`);
  }
  // On the Play desk the rail is folded to one button at the head of the view controls (three desks design 3.1): open it
  // before each press. Its Workshop door is in More.
  const unfold = async () => {
    const fold = page.locator("[data-rail-fold]").first();
    if ((await fold.count()) && (await fold.isVisible()) && (await fold.getAttribute("aria-expanded")) !== "true") await fold.click();
  };
  // "system" is the system's own chart: from a world, go up by the back door first, since the world rail's In space
  // (ERISE3) is the same screen framed on the world, in True.
  if (id === "system") {
    await unfold();
    const inSpace = page.locator('.rail [data-go="system"]:visible', { hasText: "In space" }).first();
    if (await inSpace.count()) {
      const up = page.locator('.rail [data-go="back"]:visible, .place [data-go="system"]').first();
      if (await up.isVisible()) await up.click();
    }
  }
  const target = page.locator(`.rail [data-go="${id}"]:visible`).first();
  const open = async () => {
    await unfold();
    if (!(await target.isVisible())) return false;
    if ((await target.getAttribute("aria-pressed")) !== "true") await target.click();
    return true;
  };
  if (await open()) return;
  const up = page.locator('.rail [data-go="back"]:visible, .place [data-go="system"]').first();
  await unfold();
  if (await up.isVisible()) await up.click();
  if (await open()) return;
  for (const door of ['.rail [data-go="world"]', '.rail [data-go="workshop"]']) {
    await unfold();
    const d = page.locator(`${door}:visible`).first();
    if (await d.isVisible()) await d.click();
    else if (door.includes("workshop")) await more(page, "Workshop");
    else continue;
    if (await open()) return;
    await unfold();
    await up.click();
  }
  throw new Error(`no rail entry for screen ${id}`);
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

/**
 * Open one of the camera bar's boxes (CB1) and give back the box: "hud" (HUD, its elements, Field, Sky) or "sensor"
 * (the sensor panel: the spectrum and the Lens switch, with Composite's ticks). The sensor is on the full bar, so a
 * small bar is opened to More first. A box already open is left open.
 */
export async function cameraBox(page, which, scope = page.locator("[data-camera-bar]").first()) {
  const opener = which === "hud" ? scope.locator("[data-bar-hud]") : scope.locator("[data-sensor-open]");
  if (!(await opener.isVisible())) await scope.locator("[data-bar-more]").click();
  if ((await opener.getAttribute("aria-expanded")) !== "true") await opener.click();
  const box = which === "hud" ? scope.locator("[data-hud-fields]") : scope.locator("[data-sensor-box]");
  await box.waitFor({ state: "visible", timeout: 15000 });
  return box;
}

/**
 * Press one option of the view controls by its switch and name: `view(page, "Field", "On")`, `view(page, "HUD", "Off")`.
 * View style, Seen from and Scale are on the view controls; HUD, Field and Sky are in the camera bar's HUD box and the
 * Lens in its sensor panel (CB1), opened when needed.
 */
export async function view(page, group, option, scope = page.locator(".viewbar [data-view-controls], [data-view-controls]").first()) {
  let g = scope.getByRole("group", { name: group, exact: true });
  let box = null;
  // The one frame (UF1): the view controls are value chips; a chip opens its options in a tray, and a pick closes it.
  const chip = page.locator(`[data-frame-chips] [data-frame-chip="${group}"]`);
  if (!(await g.isVisible()) && (await chip.count())) {
    await chip.first().click();
    g = page.locator(`[data-chip-tray] [data-view-controls]`).getByRole("group", { name: group, exact: true });
    await g.waitFor({ state: "visible", timeout: 15000 });
    await g.getByRole("button", { name: option, exact: true }).click();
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
 * exactly the world the page draws. `workers` is the page's workers as seen by `page.on("worker")`; the newest kernel
 * worker answers (a landing link is a page load, which starts a new one). */
export async function kernelAsk(workers, req) {
  const w = [...workers].reverse().find((x) => /kernel/.test(x.url())) ?? workers.at(-1);
  if (!w) throw new Error("no kernel worker on the page");
  const text = await w.evaluate(async (r) => {
    const id = 2e9 + Math.floor(Math.random() * 1e6);
    const was = globalThis.postMessage;
    const got = new Promise((res) => {
      globalThis.postMessage = (m, ...rest) => (m && m.id === id ? res(m.response) : was.call(globalThis, m, ...rest));
    });
    globalThis.dispatchEvent(new MessageEvent("message", { data: { kind: "call", id, request: JSON.stringify(r) } }));
    try {
      return await Promise.race([got, new Promise((res) => setTimeout(() => res('{"type":"error","message":"no answer in 3 minutes"}'), 180000))]);
    } finally {
      globalThis.postMessage = was;
    }
  }, req);
  return JSON.parse(text);
}
