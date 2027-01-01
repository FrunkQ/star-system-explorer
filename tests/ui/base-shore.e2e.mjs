// A base by the water (WC1) in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/base-shore.e2e.mjs [--screens <dir>]. A settlement is laid out on Earth and on Titan: each goes to a shore,
// to its shore, not into it. By the lake on Earth it has a dock and boats, which float, and is seen from over the water. (By Titan's
// sea the bed falls about a metre in a mile, too gently for any dock to reach a boat's depth, so there it has vehicles alone.)
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, kernelAsk, more } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 6000 });
/** How far off the dock it is looked at from, m. */
const OFF_M = 75;
const ONLY = process.env.WORLD;

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  const workers = [];
  gm.on("worker", (w) => workers.push(w));
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(gm, "system");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.locator('.area-chart .body[aria-label^="Mars"]').first().locator(".hit").click({ timeout: 30000 });
  const system = decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)[0];
  const drive = (c, a) => gm.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  const own = [workers.find((w) => /kernel/.test(w.url()))];
  const maker = gm.locator("[data-base-maker]");

  for (const [path, liquid, name] of [["body:earth", "water", "Marzen Landing"], ["body:saturn/body:titan", "methane", "Kraken Quay"]].filter((x) => !ONLY || x[0].endsWith(ONLY))) {
    const address = `${system}/${path}`;
    assert.equal((await drive("add_construct", { at: address })).status, "done");
    await gm.locator("[data-construct-make]").click();
    await maker.locator("[data-base-purpose]").selectOption("terraforming", { timeout: 60000 });
    await maker.locator("[data-base-people]").fill("90");
    await gm.waitForFunction(() => /near/i.test(document.querySelector("[data-base-site]")?.textContent ?? "") && Number(document.querySelector("[data-base-picture]")?.getAttribute("data-rooms")) > 8, undefined, { timeout: 90000 });
    await maker.locator("[data-base-name]").fill(name);
    console.log(await maker.locator("[data-base-site]").innerText());
    await maker.locator("[data-base-put]").click();
    await maker.waitFor({ state: "hidden", timeout: 120000 }).catch(async () => assert.fail(await maker.innerText()));
    const there = (await kernelAsk(own, { op: "ships_at", system, at_s: Number((await kernelAsk(own, { op: "campaign_now" })).at_s) + 128 })).ships.filter((s) => s.name.startsWith(name));
    const of = (re) => there.filter((x) => re.test(x.name)).map((x) => x.landed ?? x.ground ?? x.at);
    const [dock, boats, drives] = [of(/ dock$/), of(/ (Coot|Tern|Utka|Beaver|Bobr|Hippo|Cygnet)( \d+)?$/), of(/ (Hare|Ox|Otter|Giraffe|Rhino|Camel|Badger|Marmot|Swallow|Zayats|Byk|Vydra)( \d+)?$/)];
    if (process.env.NAMES) console.log(there.map((x) => x.name).join(", "));
    console.log(`  ${name} at ${JSON.stringify(there[0].landed ?? there[0].ground ?? there[0].at)}: ${dock.length} dock, ${boats.length} boats, ${drives.length} vehicles`);
    // Big things to bring: ninety people have three.
    assert.ok(drives.length > 0 && drives.length <= 3, there.map((x) => x.name).join());
    const site = await kernelAsk(own, { op: "plan_descent", system, body: address, ...{ lat_deg: (there[0].landed ?? there[0].ground ?? there[0].at).lat_deg, lon_deg: (there[0].landed ?? there[0].ground ?? there[0].at).lon_deg }, lander: "capsule", quick: true });
    assert.equal((site.descent ?? site.plan).site.under_liquid ?? null, null, `${name} stands in the ${liquid}`);
    if (liquid !== "water") continue;
    assert.equal(dock.length, 1);
    assert.ok(boats.length > 0 && boats.length <= 2, "a boat or two lie by it");
    assert.equal(of(/ dock stores$/).length, 1, "with its stores on the bank");
    // Every boat is out on the water, which is deeper than it sits.
    const far = (p, q) => Math.hypot((p.lat_deg - q.lat_deg) * 111_195, (p.lon_deg - q.lon_deg) * 111_195 * Math.cos((q.lat_deg * Math.PI) / 180));
    for (const b of boats) assert.ok(far(b, dock[0]) < 150, `${far(b, dock[0])} m from the dock`);
    const out = ((dock[0].faces_deg ?? 0) * Math.PI) / 180;
    const eye = [dock[0].lat_deg + (OFF_M * Math.cos(out)) / 111_195, dock[0].lon_deg + (OFF_M * Math.sin(out)) / 111_195 / Math.cos((dock[0].lat_deg * Math.PI) / 180)];
    await gm.evaluate(([y, x, a, b]) => (location.hash = `#chart/world/${encodeURIComponent(a)}/${encodeURIComponent(b)}~surface?site=${y.toFixed(5)},${x.toFixed(5)}&time=midday&over=14`), [...eye, system, address]);
    await gm.waitForFunction((n) => Number(document.querySelector("[data-surface]")?.getAttribute("data-built")) >= n, 1 + boats.length + drives.length, { timeout: 90000 }).catch(async () => (await shot(gm, "failed"), assert.fail(`built: ${await gm.locator("[data-surface]").getAttribute("data-built")}`)));
    await shot(gm, `${name.toLowerCase().replace(/ /g, "-")}-from-the-water`);
  }
  // A base drawn by hand in a pack, with no vehicles written in it (as those kept before bases had any): put down it has some, and
  // with rooms for more people it gets more, while those that stood there stay.
  if (!ONLY || ONLY === "mars") {
    assert.equal((await drive("add_construct", { at: `${system}/body:mars` })).status, "done");
    const form = gm.locator("[data-add-construct]");
    await form.locator('[data-construct-design="modular-base"]').click({ timeout: 60000 });
    await form.locator("[data-construct-ground]").check();
    await form.locator("[data-construct-name]").fill("Old Camp");
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(await form.innerText()));
    const camp = async () => (await kernelAsk(own, { op: "ships_at", system, at_s: Number((await kernelAsk(own, { op: "campaign_now" })).at_s) + 128 })).ships.filter((x) => x.name.startsWith("Old Camp ")).map((x) => `${x.name} ${JSON.stringify(x.landed ?? x.ground ?? x.at)}`).sort();
    const stood = await camp();
    console.log(`  Old Camp: ${stood.length} vehicles`);
    assert.ok(stood.length > 0 && stood.length <= 3, stood.join());
    await go(gm, "constructs");
    await gm.locator("[data-construct]", { has: gm.locator("b", { hasText: /^Old Camp$/ }) }).click();
    await desk(gm, "Edit");
    await gm.locator("[data-blocks-toggle]").click({ timeout: 30000 });
    const blocks = gm.locator("[data-base-blocks]");
    // Rooms for so many that it needs another.
    for (const [x, y] of [[0.12, 0.12], [0.5, 0.12], [0.88, 0.12], [0.12, 0.88], [0.5, 0.88], [0.88, 0.88], [0.12, 0.5], [0.88, 0.5], [0.12, 0.12], [0.88, 0.12]]) {
      await blocks.locator(`[data-block="room-hall-3x4"]`).click();
      const plan = blocks.locator("[data-floor-svg]");
      const b = await plan.boundingBox();
      await plan.click({ position: { x: b.width * x, y: b.height * y } });
    }
    await gm.locator("[data-blocks-keep]").click();
    await gm.waitForFunction(() => /more to drive/.test(document.querySelector("[data-blocks-said]")?.textContent ?? ""), undefined, { timeout: 60000 }).catch(async () => assert.fail(await blocks.innerText()));
    const now = await camp();
    console.log(`  and with more rooms ${now.length}`);
    assert.ok(now.length > stood.length && stood.every((v) => now.includes(v)), JSON.stringify([stood, now]));
    await shot(gm, "old-camp-grown");
  }
  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("base-shore.e2e: ok");
} finally {
  server.kill();
}
