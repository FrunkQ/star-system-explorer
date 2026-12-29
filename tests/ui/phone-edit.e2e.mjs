// Editing on a phone, in a real browser against the built shell (scripts/build-shell.sh first), as a first visit sees
// it (True). Usage: node tests/ui/phone-edit.e2e.mjs [--screens <dir>]
// From the guided walks' live check of 3 Dec 2026:
// - the ruler stays stuck to the foot of a phone's screen, so the system chart ends above it and anything scrolled
//   into view stops above it: no world sits under the ruler where a press can't reach it;
// - a phone has Undo and Redo (in More, since the tools column is hidden there);
// - on a short phone, where worlds' buttons overlap, a tap picks the world whose centre is nearest, and a tap on a
//   world's name picks that world;
// - the landing site's times of day and Land can be pressed on a phone, not under the ruler;
// - after Undo the card shows the value put back as soon as the Undo has landed, not the undone one until a later
//   read comes back (in True that read waits seconds behind the surface reads), and the change card goes;
// - the landing buttons stop a finger's margin above the ruler;
// - a tap during a walk's demonstration reaches the control.
import assert from "node:assert/strict";
import { desk, pinClock, view, openCard } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";

// The turned picture and its pins: in True where True may be drawn, in 3D in the cloud.
if (!TRUE) (await import("./chart-first.mjs")).keep3D();

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
const MARS = '[data-address$="sys:sol/body:mars"]';

try {
  // The Solar System opens on the device's date; pin it, so the worlds sit where this script expects (on some real
  // days Ceres's pin lies over Mars's on a phone-sized chart).
  const browser = pinClock(await chromium.launch());
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const gm = await ctx.newPage();
  const errors = collectErrors(gm);
  await startAt(gm, base, "sol", { timeout: 30000 });
  await gm.waitForSelector(MARS, { timeout: 90000 });

  // The chart ends above the stuck ruler; what is scrolled to stops above it. The chart's height follows the ruler's and
  // its own place by script (Stage.svelte), a moment after either changes: read once the two have met, or as they stand.
  const laid = () => gm.evaluate(() => [
    document.querySelector(".area-chart").getBoundingClientRect().bottom,
    document.querySelector('footer[aria-label="Time"]').getBoundingClientRect().top,
    getComputedStyle(document.documentElement).scrollPaddingBottom,
  ]);
  let [chart, ruler, pad] = await laid();
  for (const until = Date.now() + 5000; chart > ruler + 2 && Date.now() < until; [chart, ruler, pad] = await laid()) await gm.waitForTimeout(50);
  assert.ok(chart <= ruler + 2, `the chart (to ${chart}) ends above the ruler (from ${ruler})`);
  assert.ok(parseFloat(pad) > 100, `scrolling stops above the ruler (scroll-padding-bottom ${pad})`);
  await shot(gm, "phone-chart-above-ruler");

  // An edit on the Edit desk, then Undo from More.
  await desk(gm, "Edit");
  // Tapped where a finger would, at Mars's own centre: the chart picks the world whose centre is nearest (checked below
  // with crowded pins). Not Playwright's tap() on the button: that refuses whenever another pin's button lies over
  // Mars's centre, and where Ceres stands is a draw, not a measurement (base-sol has no dated phase for it), so it moves
  // whenever the universe's present is re-based (11 Dec 2026, PR 1027 put its button over Mars on this phone).
  {
    await gm.waitForTimeout(1500);
    const host = await gm.locator("[aria-roledescription='3D chart']").boundingBox();
    const [x, y] = await gm.locator(`.pin${MARS}`).evaluate((e) => [Number(e.dataset.x), Number(e.dataset.y)]);
    await gm.touchscreen.tap(host.x + x, host.y + y);
    await gm.waitForFunction(() => document.querySelector(".pin[aria-pressed='true']"), null, { timeout: 20000 });
    assert.equal(await gm.locator(".pin[aria-pressed='true']").first().getAttribute("aria-label"), "Mars", "a tap at Mars's centre picks Mars");
  }
  const value = () => gm.locator('[data-handle="orbit"] .value').textContent();
  await gm.waitForFunction(() => /1\.52 AU/.test(document.querySelector('[data-handle="orbit"] .value')?.textContent ?? ""), null, { timeout: 60000 });
  await gm.locator('[data-handle="orbit"]').click();
  const strip = gm.locator('[data-strip="orbit"]');
  await strip.locator("[data-strip-figure]").click();
  const entry = strip.locator("[data-strip-entry]");
  await entry.fill("0.5 AU");
  await entry.press("Enter");
  await gm.waitForFunction(() => /0\.5 AU/.test(document.querySelector('[data-handle="orbit"] .value')?.textContent ?? ""), null, { timeout: 60000 });
  const more = gm.getByRole("button", { name: "More", exact: false }).first();
  assert.match(await gm.locator("[data-followed]").textContent(), /0\.5\d* AU/, "the change card says the change");
  await more.click();
  const undo = gm.locator("[data-more-undo]");
  await undo.waitFor({ state: "visible" });
  assert.equal(await gm.locator("[data-more-redo]").isDisabled(), true, "nothing to redo yet");
  await shot(gm, "phone-more-undo");
  await undo.click();
  // As soon as the Undo has landed (Redo comes alive), the card says the value it put back.
  await more.click();
  await gm.waitForFunction(() => document.querySelector("[data-more-redo]")?.disabled === false, null, { timeout: 60000 });
  const now = await value();
  assert.match(now, /1\.52 AU/, `the card shows the value Undo put back at once (it said "${now}")`);
  // And the change card no longer says the change stands ("about 1.52 AU → about 0.502 AU. Undo takes it back.").
  assert.equal(await gm.locator("[data-followed]").count(), 0, `the change card goes once its change is undone: "${await gm.locator("[data-followed]").first().textContent().catch(() => "")}"`);
  await gm.locator("[data-more-redo]").click();
  await gm.waitForFunction(() => /0\.5 AU/.test(document.querySelector('[data-handle="orbit"] .value')?.textContent ?? ""), null, { timeout: 60000 });
  // Crowded pins on a short phone (390 x 720, Readable): Mars's button overlaps Jupiter's. A tap at a world's
  // own centre picks that world, whichever button is on top; a tap on a world's name picks the world named.
  for (const [n, name] of [["mars", "Mars"], ["jupiter", "Jupiter"], ["venus", "Venus"]]) {
    const small = await browser.newContext({ viewport: { width: 390, height: 720 }, hasTouch: true, isMobile: true });
    const sp = await small.newPage();
    collectErrors(sp, errors);
    await startAt(sp, base, "sol", { timeout: 30000 });
    await sp.waitForSelector(MARS, { timeout: 90000 });
    await sp.waitForTimeout(3000);
    const host = await sp.locator("[aria-roledescription='3D chart']").boundingBox();
    const pin = sp.locator(`.pin[data-address$="sys:sol/body:${n}"]`);
    const [x, y] = await pin.evaluate((e) => [Number(e.dataset.x), Number(e.dataset.y)]);
    await sp.touchscreen.tap(host.x + x, host.y + y);
    await sp.waitForFunction(() => document.querySelector(".pin[aria-pressed='true']"), null, { timeout: 20000 });
    assert.equal(await sp.locator(".pin[aria-pressed='true']").first().getAttribute("aria-label"), name, `a tap at ${name}'s centre picks ${name}`);
    await small.close();
  }
  {
    const small = await browser.newContext({ viewport: { width: 390, height: 720 }, hasTouch: true, isMobile: true });
    const sp = await small.newPage();
    await startAt(sp, base, "sol", { timeout: 30000 });
    await sp.waitForSelector(MARS, { timeout: 90000 });
    await sp.waitForTimeout(3000);
    await view(sp, "HUD", "Names and lines");
    const names = await sp.locator(".pin .name").evaluateAll((ns) => ns.map((e) => { const r = e.getBoundingClientRect(); return { name: e.closest(".pin").getAttribute("aria-label"), x: r.left + r.width / 2, y: r.top + r.height / 2, top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".name") === e }; }));
    const named = names.find((m) => m.top && ["Mars", "Earth", "Venus", "Mercury"].includes(m.name));
    assert.ok(named, `an inner world's name can be pressed: ${JSON.stringify(names)}`);
    await sp.touchscreen.tap(named.x, named.y);
    await sp.waitForFunction(() => document.querySelector(".pin[aria-pressed='true']"), null, { timeout: 20000 });
    assert.equal(await sp.locator(".pin[aria-pressed='true']").first().getAttribute("aria-label"), named.name, `a tap on ${named.name}'s name picks ${named.name}: ${JSON.stringify(named)}`);
    await small.close();
  }
  // The landing site on a phone (UF5): the site's card is a sheet over the foot of the map, opened by its tab. Scrolled
  // to inside it, the times of day and Land are above the ruler, where a press reaches them.
  {
    const lc = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const lp = await lc.newPage();
    collectErrors(lp, errors);
    await startAt(lp, base, "sol", { timeout: 30000 });
    await lp.waitForSelector(MARS, { timeout: 90000 });
    await lp.waitForTimeout(2000);
    await lp.locator(MARS).first().click({ button: "right", force: true });
    await lp.locator('[data-action="land"]').first().click();
    await openCard(lp, 90000);
    await lp.waitForSelector("[data-landmark-row]", { timeout: 90000 });
    await lp.locator("[data-landmark-row]").first().click();
    await lp.waitForSelector("[data-land]", { timeout: 60000 });
    for (const sel of ['[data-time="dusk"]', "[data-land]"]) {
      const el = lp.locator(sel).first();
      // Scrolled to as a walk scrolls to its control: from the top, only as far as needed.
      const [free, gap] = await el.evaluate((e) => {
        scrollTo(0, 0);
        e.scrollIntoView({ block: "nearest", inline: "nearest" });
        const b = e.getBoundingClientRect();
        const ruler = document.querySelector('footer[aria-label="Time"]').getBoundingClientRect().top;
        return [e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)), ruler - b.bottom];
      });
      assert.ok(free, `${sel} can be pressed on a phone, not under the ruler`);
      // And with a finger's margin above the ruler, not flush on it (4 Dec 2026: 1 px).
      assert.ok(gap >= 12, `${sel} stops ${gap.toFixed(0)} px above the ruler; a finger needs a margin`);
    }
    await shot(lp, "phone-land-above-ruler");
    await lc.close();
  }
  // A walk on a phone: a tap on the step's control while the walk is still demonstrating it reaches the control. The
  // walk once changed its caption on the pointerup and the caption moved over the control before the tap's click went
  // anywhere (4 Dec 2026: Age the Sun's +20 Gyr and Throw away tapped about a second in did nothing).
  {
    const wc = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const wp = await wc.newPage();
    collectErrors(wp, errors);
    // Every place Look ahead has stood in its row since it was first drawn. What lands late beside it ("As measured", the
    // catalogue's note) once slid it 42 px along the row, now and then between a tap's touch and its click, and the tap
    // did nothing (27 Dec 2026, CI).
    await wp.addInitScript(() => {
      const at = (window.lookAheadStood = new Set());
      const look = () => {
        const b = document.querySelector(".ahead > button");
        if (b) at.add(Math.round(b.getBoundingClientRect().x));
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await wp.goto(base + "?walk=age-the-sun");
    await wp.waitForSelector('.ahead > button[data-walk-target]', { timeout: 120000 });
    const tapCentre = async (sel) => {
      const b = await wp.locator(sel).first().boundingBox();
      await wp.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    await wp.waitForTimeout(1600);
    await tapCentre(".ahead > button");
    await wp.waitForSelector('.guide-walk[data-walk-step="far"][data-walk-phase="show"]', { timeout: 10000 });
    // The control is reachable from the moment its step begins: the caption sheet once slid up over it for 200 ms on
    // its way above it, and a tap in that time went to the caption (4 Dec 2026, CI).
    const free = await wp.evaluate(() => {
      const c = [...document.querySelectorAll(".ahead .chip")].find((e) => e.textContent.includes("+20"));
      const b = c.getBoundingClientRect();
      return c.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
    });
    assert.ok(free, "+20 Gyr is not under the walk's caption as its step begins");
    const box = wp.getByLabel("Target age in Gyr");
    const before = Number(await box.inputValue());
    await tapCentre('.ahead .chip:has-text("+20")');
    await wp.waitForSelector('.guide-walk[data-walk-step="run"]', { timeout: 5000 });
    const after = Number(await box.inputValue());
    assert.ok(after > before + 10, `+20 Gyr tapped during the demonstration sets the age (${before} → ${after})`);
    await wp.waitForSelector(".motion-say", { timeout: 60000 });
    const stood = await wp.evaluate(() => [...window.lookAheadStood]);
    assert.equal(stood.length, 1, `Look ahead stays where it was first drawn, not moved along its row (stood at ${stood.join(", ")} px)`);
    await shot(wp, "phone-walk-tap-in-demo");
    await wc.close();
  }
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("phone edit e2e: ok");
} finally {
  server.kill();
}
