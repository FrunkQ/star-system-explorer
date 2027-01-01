// The grand zoom, first part (GZ8): a journey from the cosmic web to the galaxies nearby, against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/journey.e2e.mjs [chromium] [--screens <dir>]
// A link whose way in starts at the web opens the player; it rests at the web until the web is read, then Zoom in
// travels down: the place line is the progress bar, the width line counts down, the seam draws both levels (the
// web kept behind past the catalogue's reach), and it ends on the galaxies nearby. Back up returns to the start;
// Escape leaves. More > "Grand Zoom" opens it too.
// Warming up (FL5): the levels read one at a time, the web first; Go says "Getting ready…" with the time left until
// every level is in; a press before that goes early, and a level still being read comes up in the picture once it is
// in; a journey for film (film=1) holds before the seam instead, and never shows a coarse picture.
// The Grand Zoom (More, on the Solar System): our galaxy on its camera port, closing in on the system's star cell when
// it has one, then a fade onto the chart room behind, which was on the system all along.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { kernelAsk, more } from "./nav.mjs";
import { chromium, cli, collectErrors, serve, shooter } from "./harness.mjs";
import { trueOnly } from "./true.mjs";
keepGlobe();

trueOnly();

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);

try {
  const browser = await chromium.launch();
  const errors = [];
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  collectErrors(page, errors);
  await page.goto(base + "#chart/cluster?from=web");
  const player = page.locator("[data-journey-player]");
  await player.waitFor({ timeout: 30000 });
  // Resting at the web: the place line says where, and what lies below that nothing draws yet.
  assert.equal(await page.locator("[data-journey-step=web]").getAttribute("data-state"), "current");
  assert.equal(await page.locator("[data-journey-step=cluster]").getAttribute("data-state"), "coming");
  assert.equal(await page.locator("[data-journey-step=system]").getAttribute("data-state"), "off");
  // The web reads first, alone: the galaxies nearby wait their turn so they do not delay the start.
  assert.equal(await player.getAttribute("data-journey-opened"), "0", "only the web is reading at first");
  assert.match(await page.locator("[data-journey-go]").innerText(), /Getting ready/);
  assert.match(await page.locator("[data-journey-wait]").innerText(), /^Getting the way down ready: about \d+ seconds, 0 of 2 levels\.$/);
  // V9w8: the box is never left empty. Words stand where the strands are coming, nothing is ringed there yet, and the
  // strands are drawn before the galaxies on them are read (the slow part, 10 to 20 s).
  assert.match(await page.locator("[data-journey-drawing]").innerText(), /strands of the cosmic web/);
  assert.equal(await page.locator("[data-journey-mark]").count(), 0, "no ring round an empty place");
  await page.waitForSelector("[data-journey-layer=web]:not([data-ready]) [data-web-3d][data-galaxies='0'][data-lens=dark-matter], [data-journey-layer=web]:not([data-ready]) [data-web-3d][data-galaxies='0'][data-tier=canvas]", { timeout: 60000 });
  await page.locator("[data-journey-drawing]").waitFor({ state: "detached", timeout: 60000 });
  await page.locator("[data-journey-mark]").waitFor({ state: "attached", timeout: 10000 });
  await page.waitForSelector("[data-journey-layer=web][data-ready]", { timeout: 120000 });
  await page.waitForFunction(() => document.querySelector("[data-journey-player]")?.getAttribute("data-journey-opened") === "0 1");
  assert.equal(await page.locator("[data-journey-step=web]").getAttribute("data-ready"), "", "the place line inks in the web");
  await shot(page, "0-getting-ready");
  await page.waitForSelector("[data-journey-layer=cluster][data-ready]", { timeout: 120000, state: "attached" });
  assert.equal(await player.getAttribute("data-journey-t"), "0.00", "held at the start until Zoom in");
  assert.match(await page.locator("[data-journey-go]").innerText(), /Zoom in/);
  assert.equal(await page.locator("[data-journey-wait]").count(), 0, "no wait line once the way down is ready");
  assert.ok(await page.locator("[data-journey-caption]").isVisible());
  assert.ok(await page.locator("[data-web-3d][data-journey]").isVisible(), "the web cube's own view, aimed by the journey");
  await shot(page, "1-web");
  // The web's stop opens on the matter that shaped it (V9w8), and offers its light.
  const webLens = page.locator("[data-journey-web-lens]");
  assert.equal(await webLens.getAttribute("data-journey-web-lens"), "ready");
  const gpu = (await page.locator("[data-journey-layer=web] [data-web-3d]").getAttribute("data-tier")) === "gpu";
  if (gpu) assert.ok(Number(await page.locator("[data-journey-layer=web] [data-lens=dark-matter]").getAttribute("data-strand-haloes")) > 1000, "the haloes are on the strands");
  await webLens.getByText("Light", { exact: true }).click();
  await page.waitForSelector("[data-journey-layer=web] [data-web-3d]:not([data-lens])");
  await shot(page, "1-web-light");
  await webLens.getByText("Dark matter").click();
  if (gpu) await page.waitForSelector("[data-journey-layer=web] [data-lens=dark-matter]");

  await page.keyboard.press("Space");
  assert.equal(await player.getAttribute("data-journey-early"), null, "waited for the warm-up: not early");
  // While moving: the width line counts down in light years and powers of ten.
  await page.waitForFunction(() => Number(document.querySelector("[data-journey-player]")?.getAttribute("data-journey-t")) > 0.3);
  assert.match(await page.locator("[data-journey-width]").innerText(), /light years across · [\d.]+ × 10/);
  if (gpu) assert.equal(await page.locator("[data-journey-layer=web] [data-web-3d]").getAttribute("data-lens"), "dark-matter", "it travels on by the strands it rested on");
  // The seam blends (it is not a cut): at some moment the galaxies nearby are partly faded in over the web.
  await page.waitForFunction(() => {
    const o = Number(document.querySelector("[data-journey-layer=cluster]")?.style.opacity ?? 0);
    return o > 0.05 && o < 0.95;
  }, null, { timeout: 60000, polling: "raf" });
  // The seam: past it the web is kept behind, with only the light within the catalogue's reach fading.
  await page.waitForFunction(() => document.querySelector("[data-journey-player]")?.getAttribute("data-journey-rung") === "cluster", null, { timeout: 60000 });
  await shot(page, "2-seam");
  await page.waitForSelector("[data-journey-done]", { timeout: 60000 });
  assert.equal(await page.locator("[data-journey-step=web]").getAttribute("data-state"), "passed");
  assert.equal(await page.locator("[data-journey-step=cluster]").getAttribute("data-state"), "current");
  assert.ok(await page.locator("[data-journey-layer=cluster]").isVisible());
  assert.ok(await page.locator("[data-journey-layer=web]").isVisible(), "the web kept behind the galaxies nearby");
  const inner = Number(await page.locator("[data-web-3d]").getAttribute("data-journey-inner"));
  const near = Number(await page.locator("[data-nearby]").getAttribute("data-nearby"));
  assert.ok(inner > 0 && near > 0, `both levels hold galaxies near home (web ${inner}, catalogue ${near})`);
  assert.match(await page.locator("[data-journey-go]").innerText(), /Again/);
  await shot(page, "3-nearby");

  // Back up: to the stop before (the start).
  await page.locator("[data-journey-back]").click();
  assert.equal(await player.getAttribute("data-journey-t"), "0.00");
  assert.equal(await page.locator("[data-journey-step=web]").getAttribute("data-state"), "current");
  // Escape leaves; More opens it again.
  await page.keyboard.press("Escape");
  await player.waitFor({ state: "detached" });
  await more(page, "Grand Zoom");
  await player.waitFor();
  // Opened again in the same visit: the levels are in memory. The web is ready at once; the galaxies nearby answer
  // from memory too, once the kernel has finished what the chart room behind asked of it on closing.
  await page.waitForSelector("[data-journey-layer=web][data-ready]", { timeout: 5000, state: "attached" });
  await page.waitForSelector("[data-journey-layer=cluster][data-ready]", { timeout: 60000, state: "attached" });
  assert.match(await page.locator("[data-journey-go]").innerText(), /Zoom in/);

  // This one's part is done: left open it would go on drawing the web beside the pages below.
  await page.close();

  // Gone early, on a fresh visit: the web is in, the galaxies nearby are not. No picture waits for the kernel (UR4a, 31 Dec
  // 2026): the journey goes on past the seam with the web in front and a line saying what is still being read, the
  // galaxies nearby come up in it as soon as their coarse picture is in (the same galaxies without their light, GZ15b),
  // and settle onto the lit picture. For film it holds before the seam instead, and never shows the coarse picture.
  for (const film of [false, true]) {
    const p2 = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    collectErrors(p2, errors);
    // The galaxies nearby are made late on purpose: from the page's start, the kernel's answers to their two reads (the
    // coarse one, without their light, then the lit one) each wait until this test lets that one go; every other
    // answer, the web's own included, goes through as it comes. Nothing is left to the clock: held only from the
    // moment the web was seen to be in, a quick coarse answer slipped through first and nothing was late; and
    // with both let go together, the lit picture could be in before a slow page drew its next frame, so the journey
    // rightly travelled on the lit one and never showed the coarse one (red on main 22 Dec 2026).
    await p2.addInitScript(() => {
      const w = window;
      const late = new WeakMap(); // each worker's own calls: two workers may use the same id
      w.__late = { held: [] };
      w.__release = (read) => {
        const { held } = w.__late;
        const i = held.findIndex((h) => h.read === read);
        if (i < 0) throw new Error(`no ${read} answer is held`);
        held.splice(i, 1)[0].go();
      };
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (m, t) {
        if (m?.kind === "call") {
          try {
            const r = JSON.parse(m.request);
            if (r.op === "sky_from_here" && r.galaxies === true && r.stars === false) {
              const read = r.galaxy_light === false ? "coarse" : r.satellite_paths === true ? "lit" : null;
              if (read) late.set(this, (late.get(this) ?? new Map()).set(m.id, read));
            }
          } catch {}
        }
        return post.call(this, m, t);
      };
      const add = Worker.prototype.addEventListener;
      Worker.prototype.addEventListener = function (type, cb, opts) {
        if (type !== "message" || typeof cb !== "function") return add.call(this, type, cb, opts);
        return add.call(this, type, function (e) {
          const read = e.data?.kind === "response" ? late.get(this)?.get(e.data.id) : undefined;
          if (read) w.__late.held.push({ read, go: () => cb.call(this, e) });
          else cb.call(this, e);
        }, opts);
      };
    });
    await p2.goto(base + `#chart/cluster?from=web${film ? "&film=1" : ""}`);
    await p2.waitForSelector("[data-journey-layer=web][data-ready]", { timeout: 120000, state: "attached" });
    assert.equal(await p2.locator("[data-journey-layer=cluster][data-ready]").count(), 0, "the galaxies nearby still reading");
    // Every picture any layer shows from here on, as it changes.
    await p2.evaluate(() => {
      const seen = (window.__pictures = []);
      const note = () => document.querySelectorAll("[data-journey-layer=cluster][data-picture]").forEach((el) => seen.push(el.getAttribute("data-picture")));
      new MutationObserver(note).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-picture"], childList: true });
    });
    await p2.keyboard.press("Space");
    const pl = p2.locator("[data-journey-player]");
    assert.equal(await pl.getAttribute("data-journey-early"), film ? null : "", film ? "film never goes early" : "went early");
    const held = (read) => p2.waitForFunction((r) => window.__late.held.some((h) => h.read === r), read, { timeout: 120000 });
    await held("coarse");
    if (film) await p2.waitForFunction(() => document.querySelector("[data-journey-player]")?.getAttribute("data-journey-waiting") === "1", null, { timeout: 60000 });
    else {
      await p2.waitForFunction(() => document.querySelector("[data-journey-player]")?.getAttribute("data-journey-rung") === "cluster", null, { timeout: 60000 });
      assert.notEqual(await pl.getAttribute("data-journey-waiting"), "1", "the journey goes on past a level still being read");
      assert.match(await p2.locator("[data-journey-reading]").innerText(), /galaxies nearby/i, "and says what is still being read");
      const web = p2.locator("[data-journey-layer=web]");
      assert.ok((await web.isVisible()) && Number(await web.evaluate((e) => e.style.opacity)) > 0.99, "with the web in the picture, whole");
    }
    assert.equal(await p2.locator("[data-journey-layer=cluster][data-picture]").count(), 0, "the galaxies nearby not shown before they are read");
    await p2.evaluate(() => window.__release("coarse"));
    if (film) {
      // The coarse picture is in (the lit read is only asked for after it): the film still holds before the seam.
      await held("lit");
      assert.equal(await pl.getAttribute("data-journey-waiting"), "1", "film holds with only the coarse picture in");
      await p2.evaluate(() => window.__release("lit"));
      await p2.waitForSelector("[data-journey-done]", { timeout: 180000 });
    } else {
      // Only the coarse picture is in: the journey travels on it and arrives on it, then settles once the lit one comes.
      await p2.waitForSelector("[data-journey-done]", { timeout: 180000 });
      await p2.waitForSelector("[data-journey-layer=cluster][data-picture]", { timeout: 120000, state: "attached" });
      assert.equal(await p2.locator("[data-journey-layer=cluster]").getAttribute("data-picture"), "coarse", "arrived on the coarse picture");
      assert.ok(Number(await p2.locator("[data-nearby]").getAttribute("data-nearby")) > 0, "the coarse picture holds the galaxies");
      await shot(p2, "4-coarse");
      await held("lit");
      await p2.evaluate(() => window.__release("lit"));
      await p2.waitForSelector("[data-journey-layer=cluster][data-picture=proper]", { timeout: 120000, state: "attached" });
      await shot(p2, "5-settled");
    }
    const pics = await p2.evaluate(() => window.__pictures);
    if (film) assert.ok(!pics.includes("coarse"), "film never shows the coarse picture");
    else assert.ok(pics.includes("coarse"), "gone early, it travelled on the coarse picture");
    assert.equal(await p2.locator("[data-journey-layer=cluster]").getAttribute("data-picture"), "proper");
    await p2.context().close();
  }

  // The Grand Zoom down to a place (More > Grand Zoom on the Solar System): the web, the galaxies nearby, then our
  // galaxy on its camera port, closing in on the system's own place when it has a star slot (GZ13), else on the Sun's, where
  // its sky is seen from. Then (GZ7) on among the real stars about it, in the same picture, down to the system's edge, where
  // it hands over to the chart room's own System screen, which the journey carries on down to the view that
  // was in front, and ends there.
  for (const slotted of [false, true]) {
    const p3 = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    p3.on("pageerror", (e) => errors.push(e.message));
    // Once in True, where the system's names lie over its picture.
    if (slotted) await p3.addInitScript(() => { try { localStorage.setItem("sse4.view", JSON.stringify({ style: "true", seen: "tilted", scale: "readable" })); } catch { /* no storage here */ } });
    const workers = [];
    p3.on("worker", (w) => workers.push(w));
    await p3.goto(base);
    await p3.waitForSelector('[data-door="sol"]:not([disabled])', { timeout: 60000 });
    await p3.locator('[data-door="sol"]').click();
    await p3.waitForSelector("[data-motion]", { timeout: 120000 });
    const sys = decodeURIComponent((await p3.evaluate(() => location.hash)).split("/")[2] ?? "");
    if (slotted) assert.equal((await kernelAsk(workers, { op: "set_star_slot", system: sys })).type, "star_slot_set");
    // The campaign's other system put at the brightest star 10 to 19 pc away, hidden from the table the first time and known the
    // second: only then is it pointed at by name, though its star is drawn both times (Alex, 27 Dec 2026).
    const other = "u:kestrel/sys:1";
    const mine = slotted ? (await kernelAsk(workers, { op: "star_slot", system: sys })).slot.star : null;
    const about = (await kernelAsk(workers, { op: "local_stars", radius_pc: 19, limit: 5000, ...(mine ? { centre: mine } : {}) })).local.stars;
    const beside = about.filter((x) => x.distance_pc > 10 && !x.system).sort((a, b) => b.luminosity_lsun - a.luminosity_lsun)[0].address;
    assert.equal((await kernelAsk(workers, { op: "set_star_slot", system: other, star: beside })).type, "star_slot_set");
    const now = (await kernelAsk(workers, { op: "known_to", address: other }, { exact: true })).value.at_s;
    assert.equal((await kernelAsk(workers, { op: "set_known", address: other, audience: "everyone", landmark: slotted ? "known" : "gm_only", at_s: now })).type, "known_set");
    await more(p3, "Grand Zoom");
    const pl = p3.locator("[data-journey-player]");
    await pl.waitFor();
    assert.equal(await p3.locator("[data-journey-step=galaxy]").getAttribute("data-state"), "coming", "our galaxy is on the way down");
    await p3.waitForSelector("[data-journey-layer=galaxy][data-ready]", { timeout: 240000, state: "attached" });
    const where = await p3.locator("[data-journey-galaxy]").getAttribute("data-journey-galaxy");
    assert.match(where, /^\S+ -?[\d.]+ -?[\d.]+ -?[\d.]+$/, "closes in on a place in the galaxy");
    assert.ok(where.startsWith(`${sys} `), `and on the system itself, not its star cell: ${where}`);
    assert.equal(await p3.locator("[data-journey-galaxy]").getAttribute("data-journey-from"), "system", "its own place: its star's, or the Sun's for the Solar System before it has one");
    await p3.waitForFunction(() => /Zoom in/.test(document.querySelector("[data-journey-go]")?.textContent ?? ""), null, { timeout: 240000 });
    // Every frame the player draws, recorded in the page (a poll from here misses a frame on a slow page): the width
    // shown, how close the galaxy came drawn alone before the level below took over, and whether the chart room's
    // own screen showed. (The chart room's screen is behind the player, not a layer: while it shows, the player is
    // marked roomy.)
    await p3.evaluate(() => {
      const seen = (window.__zoom = { least: Infinity, galaxyLeast: Infinity, starsLeast: Infinity, starsMost: -Infinity, stars: 0, goals: [], galaxyWhole: -Infinity, roomSeen: false, square: 0, soft: 0, names: 0, shown: 0, without: 0, light: [], pointed: [], late: 0, piled: [] });
      const note = () => {
        const p = document.querySelector("[data-journey-player]");
        if (!p) return;
        const w = Number(p.querySelector("[data-journey-width]")?.getAttribute("data-journey-width") ?? NaN);
        if (Number.isFinite(w)) seen.least = Math.min(seen.least, w);
        const alone = p.classList.contains("roomy") ? "room" : [...p.querySelectorAll("[data-journey-layer]:not(.hidden)")].map((l) => l.getAttribute("data-journey-layer")).join(" ");
        if (Number.isFinite(w) && alone === "galaxy") seen.galaxyLeast = Math.min(seen.galaxyLeast, w);
        // Among the stars, no other level drawn: from how wide to how close (GZ7), and how many of them.
        if (Number.isFinite(w) && alone === "stars") (seen.starsLeast = Math.min(seen.starsLeast, w)), (seen.starsMost = Math.max(seen.starsMost, w));
        seen.stars = Math.max(seen.stars, Number(p.querySelector("[data-journey-stars]")?.getAttribute("data-journey-stars") ?? 0));
        // What it says sets the exposure, in order (Alex, 26 Dec 2026: "say so ... in a few words"), and the stars pointed at.
        const light = p.querySelector("[data-journey-light]")?.getAttribute("data-journey-light");
        if (light && seen.light.at(-1) !== light) seen.light.push(light);
        for (const q of p.querySelectorAll("[data-journey-star]")) if (!seen.pointed.includes(q.textContent)) seen.pointed.push(q.textContent);
        const goal = p.querySelector("[data-journey-mark]")?.getAttribute("data-journey-mark");
        if (goal && seen.goals.at(-1) !== goal) seen.goals.push(goal);
        // Our galaxy wholly drawn as itself among its neighbours: how wide the picture then was (Alex, 26 Dec 2026).
        const ours = p.querySelector("[data-journey-layer=galaxy]:not(.hidden)");
        if (Number.isFinite(w) && ours && Number(ours.style.opacity) > 0.99 && alone.includes("cluster")) seen.galaxyWhole = Math.max(seen.galaxyWhole, w);
        if (w === 22 && alone.includes("cluster") && !(ours && Number(ours.style.opacity) > 0.99)) seen.late++;
        if (p.getAttribute("data-journey-room") === "card") seen.roomSeen = true;
        // A level part faded over the room's wider screen: with its edges softened or filling the page's room to its edges, or a
        // hard square (22 Dec 2026).
        const whole = (l) => l.style.clipPath === "inset(0px)" && l.offsetWidth === l.offsetParent?.clientWidth;
        for (const l of p.classList.contains("roomy") ? p.querySelectorAll("[data-journey-layer]:not(.hidden)") : [])
          if (Number(l.style.opacity) < 0.9 && Number(l.style.opacity) > 0) getComputedStyle(l).maskImage.includes("gradient") && parseFloat(l.style.getPropertyValue("--soft")) > 3 || whole(l) ? seen.soft++ : seen.square++;
        // No name on the system's screen lies on another, or on the mark's (27 Dec 2026).
        if (p.classList.contains("roomy") && !seen.piled.length) {
          const said = [...document.querySelectorAll("[data-body] .name, [data-journey-mark] p")].filter((n) => getComputedStyle(n).visibility === "visible").map((n) => [n.textContent.trim(), n.getBoundingClientRect()]);
          for (const [i, [a, r]] of said.entries()) for (const [b, q] of said.slice(i + 1)) if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 4) seen.piled.push(`${a} on ${b}`);
        }
        // The room's own names wait while a level fades over it, or they lie bunched up over the galaxy.
        if (p.classList.contains("roomy") && [...p.querySelectorAll("[data-journey-layer]:not(.hidden)")].some((l) => Number(l.style.opacity) > 0.1))
          for (const n of document.querySelectorAll("[data-body] .name")) (seen.names++, getComputedStyle(n).visibility === "visible" && seen.shown++);
      };
      // How many names would be in sight without the rule, read once: the check below must have something to catch.
      const bare = () => {
        const p = document.querySelector("[data-journey-player]");
        if (!p || seen.without) return;
        if (p.classList.contains("through")) {
          p.classList.remove("through");
          seen.without = [...document.querySelectorAll("[data-body] .name")].filter((n) => getComputedStyle(n).visibility === "visible").length;
          p.classList.add("through");
        }
        requestAnimationFrame(bare);
      };
      bare();
      new MutationObserver(note).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    });
    await p3.keyboard.press("Space");
    while (await pl.count()) {
      if (/Go on/.test(await p3.locator("[data-journey-go]").innerText().catch(() => ""))) await p3.keyboard.press("Space");
      await p3.waitForTimeout(200);
    }
    const { least, galaxyLeast, galaxyWhole, starsLeast, starsMost, stars, goals, roomSeen, square, names, shown, without, light, pointed, late, piled } = await p3.evaluate(() => window.__zoom);
    // The galaxy closes in until its stars take over, between its stop (about 2e21 m) and theirs (6e17 m), and they go on from
    // there down to the system's edge with nothing else drawn (GZ7): no width between is without a picture.
    assert.ok(galaxyLeast <= 20 && galaxyLeast >= 18, `closed in to 1e${galaxyLeast} m`);
    assert.ok(stars > 1000, `${stars} real stars on the way`);
    assert.ok(starsMost - starsLeast >= 3, `among the stars from 1e${starsMost} to 1e${starsLeast} m`);
    // The gas sets the exposure until the star flown to is the brighter, once; and no star is pointed at but a named system.
    assert.deepEqual(light, ["gas", "stars"]);
    if (slotted) assert.ok(pointed.length === 1 && /^\s*Kestrel.* away$/.test(pointed[0]), `pointed at: ${pointed.join(", ")}`);
    else assert.deepEqual(pointed, [], "a hidden system is not named");
    // The mark is on the galaxy, then on the system (Alex, 26 Dec 2026).
    assert.equal(goals.length, 2, `the mark's names: ${goals.join(", ")}`);
    // It was there among its neighbours while still a point of light, on a picture over ten million light years across (1e23 m),
    // not faded in already large where its own level begins (about 1e22 m).
    // Every picture under that width is asked, as a slow machine draws none in the last fifth of a decade above it.
    assert.equal(late, 0, `${late} pictures under 1e23 m across with our galaxy not yet whole`);
    assert.ok(galaxyWhole >= 22, `our galaxy drawn whole from 1e${galaxyWhole} m across`);
    // Then on down through the chart room's System screen to the view in front (a planetary system, under 1e14 m).
    assert.ok(roomSeen, "carried on down through the chart room's own screen");
    assert.deepEqual(piled, [], "names lie on each other");
    assert.equal(square, 0, "no level is a hard square over the chart room as it fades");
    if (slotted) assert.ok(names > 0 && without > 0, `names under the galaxy to hide: ${names}, ${without} in sight without the rule`);
    assert.equal(shown, 0, "the system's names wait until the galaxy has faded");
    assert.ok(least <= 14, `ended on the system (1e${least} m)`);
    // A realistic dive ends at Real scale, though the view it began from was Readable (Alex, 26 Dec 2026), framed there.
    assert.equal(await p3.locator("[data-motion][data-scale], [data-scale][data-hud]").first().getAttribute("data-scale"), "real");
    // Arrived: the player is gone and the chart room is on the system it was opened on.
    assert.ok(decodeURIComponent(await p3.evaluate(() => location.hash)).includes(sys), "the chart room is on the system");
    assert.ok(await p3.locator("[data-motion]").first().isVisible(), "the system's own screen, already drawn behind");
    await shot(p3, slotted ? "7-grand-zoom-handed-over" : "6-grand-zoom-no-slot");
    await p3.context().close();
  }
  assert.deepEqual(errors, []);
  await browser.close();
  console.log("journey e2e: ok");
} finally {
  server.kill();
}
