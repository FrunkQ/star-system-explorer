// The base maker (BM1) in a real browser, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/base-maker.e2e.mjs [--screens <dir>]. On the ground on Mars the game master lays out a base for a number of
// people, changes a block by hand, puts it down and sees it and its roads standing; opens its blocks again from its card;
// then a colony goes into orbit.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { desk, go, kernelAsk, more, view } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });
const surface = "[data-surface]";
// What a base's vehicles are called for short, from the pack that brings them: which it gets goes by the seed of its plan, and that by
// the time of day, so now and then it is one few bases have (a Vydra tanker, one seed in ninety).
const { base_vehicles, designs } = JSON.parse(readFileSync(new URL("../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other;
const vehicleNames = base_vehicles.map((v) => designs.find((d) => d.id === v.id).name.replace(/ .*$/, ""));
const isVehicle = new RegExp(`^Ares Deep (${vehicleNames.join("|")})( \\d+)?$`);

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  const workers = [];
  gm.on("worker", (w) => workers.push(w));
  await startAt(gm, server.base);
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  await go(gm, "system");
  await more(gm, "Start sheet");
  await gm.locator('[data-door="sol"]').click();
  await gm.locator('.area-chart .body[aria-label^="Mars"]').first().waitFor({ timeout: 30000 });
  await go(gm, "packs");
  const packs = gm.locator("[role=region][aria-label=Packs]");
  await packs.getByRole("button", { name: "Add the Traveller pack" }).click();
  await packs.locator("[aria-label=Proposal]").getByRole("button", { name: "Accept" }).click();
  await gm.waitForFunction(() => [...document.querySelectorAll("[data-pack]")].some((e) => e.dataset.pack === "sse.traveller"));
  await go(gm, "system");
  await gm.locator('.area-chart .body[aria-label^="Mars"]').first().locator(".hit").click({ timeout: 30000 });
  await go(gm, "surface");
  const map = gm.locator(`${surface} [data-site-map]`);
  await map.waitFor({ timeout: 60000 });
  const box = await map.boundingBox();
  await map.click({ position: { x: ((-20 + 180) / 360) * box.width, y: (90 / 180) * box.height } });
  await gm.waitForSelector(`${surface}:not([data-verdict=''])`, { timeout: 30000 });
  await gm.locator("[data-land]").click();
  await gm.waitForSelector(`${surface}[data-phase='flying'], ${surface}[data-phase='down']`, { timeout: 30000 });
  if ((await gm.locator(surface).getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click();
  await gm.waitForSelector(`${surface}[data-phase='down']`);

  // A block picked, then pressed near the plan's corner, where nothing stands: it goes to the nearest free place.
  const pressPlan = async (within, block, [x, y] = [0.12, 0.12]) => {
    await within.locator(`[data-block="${block}"]`).click();
    const plan = within.locator("[data-floor-svg]");
    const b = await plan.boundingBox();
    await plan.click({ position: { x: b.width * x, y: b.height * y } });
  };

  // A base for some dozens where the party stands: under almost no air it is one joined thing, and it says why.
  await gm.locator("[data-put-here]").click();
  await gm.locator("[data-construct-make]").click();
  const maker = gm.locator("[data-base-maker]");
  const picture = maker.locator("[data-base-picture]");
  await picture.waitFor({ timeout: 60000 });
  const rooms = async () => Number(await picture.getAttribute("data-rooms"));
  const small = await rooms();
  await maker.locator("[data-base-people]").fill("60");
  await gm.waitForFunction((n) => Number(document.querySelector("[data-base-picture]")?.getAttribute("data-rooms")) > n, small, { timeout: 30000 });
  assert.match(await maker.locator("[data-base-rooms]").innerText(), /command.*quarters/is);
  assert.match(await maker.locator("[data-base-why]").innerText(), /air|wall|soil/i);
  await shot(gm, "1-for-sixty");

  // The same people under a clear dome, on a crater's rim where one near fits; then at work in a mine, with its ore kept.
  await maker.locator("[data-base-dome]").check();
  await gm.waitForFunction(() => /clear dome/i.test(document.querySelector("[data-base-why]")?.textContent ?? ""), undefined, { timeout: 60000 });
  await shot(gm, "1b-domed");
  await maker.locator("[data-base-dome]").uncheck();
  await maker.locator("[data-base-purpose]").selectOption("mining");
  await gm.waitForFunction(() => /\bore\b/i.test(document.querySelector("[data-base-why]")?.textContent ?? ""), undefined, { timeout: 60000 });
  await shot(gm, "1c-a-mine");
  // A listening post: a few people and more dishes than anything else there, and it says what each lot is for.
  await maker.locator("[data-base-purpose]").selectOption("surveillance");
  await gm.waitForFunction(() => /\d+ dishes, each [^.]* listen for/i.test(document.querySelector("[data-base-why]")?.textContent ?? ""), undefined, { timeout: 60000 });
  assert.match(await maker.locator("[data-base-why]").innerText(), /talks? to ships and satellites overhead/);
  await shot(gm, "1e-a-listening-post");
  await maker.locator("[data-base-purpose]").selectOption("mining");
  await gm.waitForFunction(() => /\bore\b/i.test(document.querySelector("[data-base-why]")?.textContent ?? ""), undefined, { timeout: 60000 });
  // The same mine strapped round a small asteroid in orbit, then back on the ground.
  await maker.locator("[data-base-rock]").click();
  await gm.waitForFunction(() => /wrapped round a rock/i.test(document.querySelector("[data-base-why]")?.textContent ?? ""), undefined, { timeout: 60000 });
  await shot(gm, "1d-round-a-rock");
  await maker.locator("[data-base-ground]").click();
  await gm.waitForFunction(() => Number(document.querySelector("[data-base-picture]")?.getAttribute("data-rooms")) > 0, undefined, { timeout: 60000 });
  await maker.locator("[data-base-purpose]").selectOption("outpost");
  await maker.locator("[data-base-people]").fill("40");
  await gm.waitForFunction((n) => Number(document.querySelector("[data-base-picture]")?.getAttribute("data-rooms")) < n, await rooms(), { timeout: 30000 });

  // An outpost digs only when it is asked to; then its pit grows with it.
  const pitText = () => gm.evaluate(() => /out of a pit/i.test(document.querySelector("[data-base-why]")?.textContent ?? ""));
  assert.equal(await maker.locator("[data-base-mine]").isChecked(), false);
  assert.equal(await pitText(), false);
  await maker.locator("[data-base-mine]").check();
  await gm.waitForFunction(() => /out of a pit/i.test(document.querySelector("[data-base-why]")?.textContent ?? ""), undefined, { timeout: 60000 });

  // One block more, by hand.
  await maker.locator("[data-base-by-hand]").click();
  const before = await rooms();
  await maker.locator("[data-floor-svg]").waitFor();
  await pressPlan(maker, "room-comms");
  await gm.waitForFunction((n) => Number(document.querySelector("[data-base-picture]")?.getAttribute("data-rooms")) === n + 1, before, { timeout: 15000 });
  await shot(gm, "2-by-hand");
  await maker.locator("[data-base-name]").fill("Ares Deep");
  const pieces = Number(await picture.getAttribute("data-pieces"));
  // It has vehicles for its people (GV5), and says which; on the ground some may have nowhere level to stand.
  const drives = Number(await picture.getAttribute("data-vehicles"));
  assert.ok(drives === 1 || drives === 2, `${drives} vehicles for forty people with a mine`);
  assert.match(await maker.locator("[data-base-drives]").innerText(), /buggy.*dump truck/is);
  await maker.locator("[data-base-put]").click();
  await maker.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(await maker.innerText()));
  await gm.waitForFunction(([n, m]) => ((b) => b > n && b <= n + m)(Number(document.querySelector("[data-surface]")?.getAttribute("data-built"))), [pieces, drives], { timeout: 60000 }).catch(async () => (await shot(gm, "failed"), assert.fail(`${pieces} and up to ${drives} vehicles should stand here, not ${await gm.locator(surface).getAttribute("data-built")}; ${errors.join("; ")}`)));
  await shot(gm, "3-standing");
  // In the Chart turned (Chart 3D) what stands there is an outline with its name.
  const style = async (name) => {
    await gm.locator('[data-frame-chip="View style"]').click();
    await gm.locator("[data-chip-tray]").getByRole("group", { name: "View style" }).getByRole("button", { name }).first().click();
  };
  const styled = await gm.locator(surface).getAttribute("data-look");
  await view(gm, "View style", "3D");
  // The base stands on the nearest ground that fits it, so on any side of the party: turn round until it is in view.
  await gm.locator("[data-built-names]").waitFor({ state: "attached", timeout: 30000 });
  const named = async () => Number(await gm.locator("[data-built-names]").getAttribute("data-built-names"));
  // Each press is held longer than a slow frame takes, or it would turn nothing; the picture then settles before it is read.
  for (let i = 0; i < 60 && !(await named()); i++) {
    await gm.getByRole("button", { name: "Turn right" }).click({ delay: 300 });
    await gm.waitForTimeout(300);
  }
  await gm.waitForFunction(() => Number(document.querySelector("[data-built-names]")?.getAttribute("data-built-names")) > 0, undefined, { timeout: 30000 });
  await gm.waitForTimeout(1500);
  await shot(gm, "3b-chart");
  if (styled === "true" || styled === "wireframe") await style(styled === "true" ? "True" : "Wireframe");

  // Mars given a class C starport: its codes call for a downport, and one press lays one out and puts it down as theirs.
  const mars = decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[^/]+\/body:[\w@-]+/)?.[0];
  assert.ok(mars, gm.url());
  // The campaign's own kernel is the first the page starts; those after it draw in the background.
  const own = [workers.find((w) => /kernel/.test(w.url()))];
  const said = await kernelAsk(own, { op: "set_authored", edit: { address: mars, field: "society.starport", value: "C", occurred_at_s: 0 } });
  assert.equal(said.type, "authored", JSON.stringify(said));
  await gm.locator("[data-put-here]").click();
  await gm.locator("[data-construct-make]").click();
  await maker.locator('[data-called="downport"]').click({ timeout: 30000 });
  await gm.waitForFunction(() => /quarters/i.test(document.querySelector("[data-base-rooms]")?.textContent ?? "") && document.querySelector("[data-base-people]")?.value === "120", undefined, { timeout: 30000 });
  await maker.locator("[data-base-elsewhere]").click();
  await gm.waitForFunction(() => /near/i.test(document.querySelector("[data-base-site]")?.textContent ?? ""), undefined, { timeout: 60000 });
  await shot(gm, "4-its-codes");
  await maker.locator("[data-base-put]").click();
  await maker.waitFor({ state: "hidden", timeout: 60000 }).catch(async () => assert.fail(await maker.innerText()));
  const called = await kernelAsk(own, { op: "dressing", scope: mars });
  assert.ok(!called.candidates.some((c) => c.template === "downport"), "a downport put down is not asked for again");

  // What stands there under the mine's name that has wheels, and where: for the game master, or for the players.
  const now_s = Number((await kernelAsk(own, { op: "campaign_now" })).at_s) + 128;
  const driven = async (who = {}) => (await kernelAsk(own, { op: "ships_at", system: mars.replace(/\/body:.*/, ""), at_s: now_s, ...who })).ships.filter((s) => isVehicle.test(s.name)).map((s) => `${s.name} ${JSON.stringify(s.landed ?? s.ground ?? s.at)}`).sort();
  const parked = await driven();
  assert.ok(parked.length > 0 && parked.length <= drives && parked.length <= drives, JSON.stringify(parked));
  assert.deepEqual(await driven({ audience: "everyone" }), [], "nobody is told of a base's vehicles before its base");

  // Three bases more by its codes, one of them a corsair's: one press puts them all there, and the pirates hide on the ground.
  for (const b of ["C", "S", "M"]) assert.equal((await kernelAsk(own, { op: "set_authored", edit: { address: mars, field: `traveller.bases.${b}`, value: true, occurred_at_s: 0 } })).type, "authored");
  await gm.locator("[data-put-here]").click();
  await gm.locator("[data-construct-make]").click();
  await maker.locator('[data-called="corsair_base"]').click({ timeout: 30000 });
  await gm.waitForFunction(() => document.querySelector("[data-base-purpose]")?.value === "hideout" && Number(document.querySelector("[data-base-picture]")?.getAttribute("data-pieces")) > 5, undefined, { timeout: 60000 });
  await shot(gm, "5-corsairs");
  await maker.locator("[data-called-all]").click();
  await maker.waitFor({ state: "hidden", timeout: 120000 }).catch(async () => assert.fail(await maker.innerText()));
  const left = await kernelAsk(own, { op: "dressing", scope: mars });
  assert.deepEqual(left.candidates.map((c) => c.template).filter((t) => /_base$/.test(t)), [], "all of them stand");

  // A mine digs (BM3): its pit goes down in benches with the tip heaped by it, both on the world's map as made ground, and one
  // Undo takes the ground and all that stood on it back together.
  const stood = await gm.locator(surface).getAttribute("data-built");
  const dug = async () => (await kernelAsk(own, { op: "groundworks_on", world: mars })).groundworks;
  const first = await dug();
  assert.ok(first.some((g) => g.kind === "mine pit" && g.name === "Ares Deep mine pit"), JSON.stringify(first));
  await gm.locator("[data-put-here]").click();
  await gm.locator("[data-construct-make]").click();
  await maker.locator("[data-base-people]").fill("60", { timeout: 30000 });
  await maker.locator("[data-base-purpose]").selectOption("mining");
  await gm.waitForFunction(() => /out of a pit/i.test(document.querySelector("[data-base-why]")?.textContent ?? ""), undefined, { timeout: 60000 });
  await maker.locator("[data-base-name]").fill("Deep Cut");
  await maker.locator("[data-base-put]").click();
  await maker.waitFor({ state: "hidden", timeout: 120000 }).catch(async () => assert.fail(await maker.innerText()));
  const works = (await dug()).filter((g) => /^Deep Cut/.test(g.name));
  const pit = works.filter((g) => g.kind === "mine pit");
  assert.ok(pit.length > 1 && pit.every((g) => g.name === "Deep Cut mine pit" && g.shape.change.by_m < 0 && String(g.shape.line) === String(pit[0].shape.line)), JSON.stringify(works));
  assert.equal(works.filter((g) => g.kind === "spoil tip" && g.shape.change.by_m > 0).length, 1);
  // Its ground is told of when the mine is: only the game master knows of either yet.
  assert.ok(works.every((g) => /^u:/.test(g.made_for) && g.made_for === works[0].made_for), JSON.stringify(works));
  assert.deepEqual((await kernelAsk(own, { op: "groundworks_on", world: mars, audience: "everyone" })).groundworks, []);
  await gm.waitForFunction((n) => document.querySelector("[data-surface]")?.getAttribute("data-built") !== n, stood, { timeout: 60000 });
  await shot(gm, "5b-a-pit");
  await gm.locator("[data-map-open]").click();
  await gm.locator("[data-surface-map] [data-poi-row]", { hasText: "Deep Cut mine pit" }).first().waitFor({ timeout: 60000 });
  await gm.locator("[data-map-open]").click();
  await gm.keyboard.press("Control+z");
  await gm.waitForFunction((n) => document.querySelector("[data-surface]")?.getAttribute("data-built") === n, stood, { timeout: 60000 });
  assert.deepEqual(await dug(), first, "the ground is as it was");

  // Its blocks open again from its card, on the desk that edits.
  await go(gm, "constructs");
  await gm.locator("[data-construct]", { has: gm.locator("b", { hasText: /^Ares Deep$/ }) }).click();
  await desk(gm, "Edit");
  const blocks = gm.locator("[data-blocks-toggle]");
  await blocks.click({ timeout: 30000 });
  const plan = gm.locator("[data-base-blocks] [data-floor-svg]");
  const parts = await plan.locator("[data-room]").count();
  // Its pit is marked on the plan; a block held over it is warned of, and may still go there.
  const warned = gm.locator("[data-base-blocks] [data-floor-dug]");
  await gm.locator("[data-base-blocks] [data-floor-whole]").check({ timeout: 30000 });
  const marked = gm.locator('[data-base-blocks] [data-beyond="mine pit"] circle');
  assert.equal(await warned.count(), 0, "no block stands on it yet");
  await gm.locator('[data-base-blocks] [data-block="room-lab"]').click();
  await marked.hover();
  await gm.waitForFunction(() => /would stand on the mine pit/.test(document.querySelector("[data-floor-dug]")?.textContent ?? ""), undefined, { timeout: 5000 });
  await marked.click();
  await gm.waitForFunction(() => /One block stands on the mine pit/.test(document.querySelector("[data-floor-dug]")?.textContent ?? ""), undefined, { timeout: 5000 });
  await shot(gm, "6a-on-the-pit");
  await gm.locator("[data-base-blocks] button.quiet", { hasText: "Put it back" }).click();
  await gm.locator("[data-base-blocks] [data-floor-whole]").uncheck();
  // Rooms enough for half as many people again, who need a third vehicle.
  const spots = [0.12, 0.5, 0.88].flatMap((x) => [0.12, 0.88].map((y) => [x, y]));
  for (const [i, block] of ["room-lab", ...Array(11).fill("room-hall-3x4")].entries()) await pressPlan(gm.locator("[data-base-blocks]"), block, spots[i % spots.length]);
  await shot(gm, "6-blocks");
  await gm.locator("[data-blocks-keep]").click();
  await gm.waitForFunction(() => /It has grown, so its pit is dug on: [\d.,]+ m deep/.test(document.querySelector("[data-blocks-said]")?.textContent ?? ""), undefined, { timeout: 60000 });
  // It has grown, so its pit has too, still its own and as secret as it is; one Undo takes back the rooms and the digging.
  const deep = (gs) => gs.filter((g) => g.kind === "mine pit").reduce((t, g) => t - g.shape.change.by_m, 0);
  const grown = await dug();
  assert.ok(deep(grown) > deep(first), `${deep(grown)} m, was ${deep(first)}`);
  assert.ok(grown.every((g) => g.made_for === first[0].made_for && /^Ares Deep/.test(g.name)), JSON.stringify(grown));
  assert.deepEqual((await kernelAsk(own, { op: "groundworks_on", world: mars, audience: "everyone" })).groundworks, []);
  // More people have more to drive (GV5): what stood there stands where it did, and the new ones are as secret as the base.
  const larger = await driven();
  const told = await gm.locator("[data-blocks-said]").innerText();
  assert.match(told, /It has more to drive: /);
  assert.ok(larger.length > parked.length && parked.every((v) => larger.includes(v)), JSON.stringify([told, parked, larger]));
  assert.deepEqual(await driven({ audience: "everyone" }), []);
  await shot(gm, "7-dug-on");
  assert.notEqual(await plan.locator("[data-room]").count(), parts);
  await gm.keyboard.press("Control+z");
  const ground = (gs) => JSON.stringify(gs.map((g) => [g.id, g.kind, g.name, g.made_for, g.shape]));
  for (let i = 0; i < 60 && ground(await dug()) !== ground(first); i++) await gm.waitForTimeout(250);
  assert.equal(ground(await dug()), ground(first), "one Undo takes it all back");
  // The last thing done is undone first: the digging, then the vehicles, then the rooms.
  for (let i = 0; i < 60 && (await driven()).length !== parked.length; i++) await gm.waitForTimeout(250);
  assert.deepEqual(await driven(), parked, "and its new vehicles with it");
  await gm.waitForFunction((n) => document.querySelectorAll("[data-base-blocks] [data-floor-svg] [data-room]").length === n, parts, { timeout: 30000 });

  assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
  await browser.close();
  console.log("base-maker.e2e: ok");
} finally {
  server.kill();
}
