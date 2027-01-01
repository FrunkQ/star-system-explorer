// The landing run-through end to end (Alex, 23 Nov: "landing sequence and end to end run through ... the GM plotting
// the Players experience of the events"), in a real browser against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/run-through.e2e.mjs [--screens <dir>]. Track LR, status/landing.md.
//
// One journey, GM and a joined player side by side, each step checked on both screens:
//  1. the Solar System with the Traveller pack; a far trader at Earth is made the party's ship; the GM takes Run;
//  2. the table joins and sees "Aboard Beowulf, at Earth";
//  3. Voyages flies Beowulf to Mars; the player's header follows; the GM sends Mars's own screen and the table sees
//     "Beowulf in orbit of Mars", the world turning below on its own kernel (LR4); "Land here" opens Land on Mars;
//  4. the party's ship is the lander; the GM picks a landmark and sets midday; the ship flies down on its drive (LR1);
//     nothing reaches the table until it is sent;
//  5. Send this view: the player's screen is the Landing screen, judging the same site the same way;
//  6. Land: both fly; skip to the ground; the lander (Beowulf's own model, LR6b) stands in frame, its lamps lit at night at the GM's switch (LR6),
//     the GM walks and the player follows; take off;
//  7. a whole landing (site, hour, lander) comes back from its link, as a bookmark or a Playbook preset fires it (LR5).
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk, go, pinClock, orbitsInALine } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens, { settle: 500 });
const addressOf = (page, name) => page.evaluate((n) => [...document.querySelectorAll(".insys [data-place]")].find((e) => e.getAttribute("aria-label") === n)?.getAttribute("data-place"), name);

try {
  const browser = pinClock(await chromium.launch());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  const gm = await context.newPage();
  collectErrors(gm, errors, "gm");

  // 1. The Solar System, the Traveller pack, a far trader at Earth as the party's ship.
  await startAt(gm, base, "sol");
  const earthDot = gm.locator('.area-chart .body[aria-label^="Earth,"]').first();
  await earthDot.waitFor({ timeout: 20000 });
  await go(gm, "packs");
  const packs = gm.locator("[role=region][aria-label=Packs]");
  await packs.getByRole("button", { name: "Add the Traveller pack" }).click();
  await packs.locator("[aria-label=Proposal]").getByRole("button", { name: "Accept" }).click();
  await gm.waitForFunction(() => [...document.querySelectorAll("[data-pack]")].some((e) => e.dataset.pack === "sse.traveller"));
  await go(gm, "system");
  await earthDot.waitFor({ timeout: 20000 });
  await earthDot.locator(".hit").click();
  await go(gm, "voyages");
  await orbitsInALine(gm);
  await gm.waitForFunction(() => [...document.querySelectorAll(".insys [data-place]")].some((e) => e.getAttribute("aria-label") === "Mars"), null, { timeout: 60000 });
  const earth = await addressOf(gm, "Earth");
  const mars = await addressOf(gm, "Mars");
  assert.ok(earth && mars, "Earth and Mars on the orbit line");
  await go(gm, "constructs");
  const yard = gm.locator("[role=region][aria-label='Ships and stations']");
  await yard.locator("[data-add-here]").click();
  await yard.locator("[data-under]").selectOption(earth);
  await yard.locator("[data-template='far_trader']").click();
  await yard.locator("[data-name]").fill("Beowulf");
  await yard.locator("[data-add]").click();
  const row = yard.locator("[data-construct]", { hasText: "Beowulf" });
  await row.waitFor({ timeout: 15000 });
  if ((await row.getAttribute("aria-pressed")) !== "true") await row.click();
  await yard.locator("[data-party-ship]").click();
  await yard.locator("[data-party]").first().waitFor();
  await desk(gm, "Play");

  // 2. The table joins.
  const popup = context.waitForEvent("page", { timeout: 3000 }).catch(() => null);
  await gm.getByRole("button", { name: "Share with players" }).click();
  (await popup)?.close();
  const pl = await context.newPage();
  collectErrors(pl, errors, "player");
  await pl.goto(await gm.getAttribute("[data-players-link]", "data-players-link"));
  await pl.waitForSelector("footer[data-link='live'][data-state-hash]:not([data-state-hash=''])", { timeout: 30000 });
  const aboard = pl.locator("header [data-party-ship]");
  await aboard.waitFor({ timeout: 15000 });
  // The place's name arrives with the player's copy of the scene; until then the header shows its address.
  await pl.waitForFunction(() => !/Body:/.test(document.querySelector("header [data-party-ship]")?.textContent ?? ""), null, { timeout: 15000 }).catch(() => {});
  assert.match(await aboard.innerText(), /Aboard Beowulf, at Earth/);
  await shot(pl, "rt-1-player-at-earth");

  // 3. Voyages flies Beowulf to Mars.
  await go(gm, "voyages");
  await orbitsInALine(gm);
  const ins = gm.locator(".insys");
  await gm.waitForFunction(() => (document.querySelector(".insys [data-ship]")?.value ?? "") === "party", null, { timeout: 15000 });
  await ins.locator(`[data-place='${mars}']`).dispatchEvent("click");
  await gm.waitForFunction((m) => document.querySelector(".insys")?.getAttribute("data-voyage")?.endsWith(`>${m}`), mars, { timeout: 60000 });
  assert.ok((await ins.getAttribute("data-voyage")).startsWith(`${earth}>`), "the voyage starts where the party's ship is");
  // Fly commits the flight (TV10); Skip to arrival carries the ship there on the campaign's clock.
  await ins.locator("[data-next]").click();
  await ins.locator("[data-skip]").waitFor({ timeout: 30000 });
  await ins.locator("[data-skip]").click();
  await ins.locator("[data-land-here]").waitFor({ timeout: 30000 });
  await pl.waitForFunction((m) => document.querySelector("header [data-party-ship]")?.getAttribute("data-party-at") === m, mars, { timeout: 15000 });
  assert.match(await aboard.innerText(), /Aboard Beowulf, at Mars/);
  await shot(gm, "rt-2-gm-arrived");
  const landHref = await ins.locator("[data-land-here]").getAttribute("href");
  assert.match(landHref, /~surface$/, `Land here opens Land: ${landHref}`);

  // 3b. In orbit (LR4): the GM opens Mars's own screen and sends it; the table sees Mars turning below on its own kernel.
  await gm.evaluate((h) => (location.hash = h), landHref.replace(/~surface$/, ""));
  await gm.waitForFunction(() => document.querySelector(".place h1.title")?.getAttribute("data-place") === "world", null, { timeout: 20000 });
  await gm.locator("[data-send-view]").click();
  await gm.waitForFunction(() => /Beowulf in orbit of Mars/.test(document.querySelector("[data-table-sees]")?.textContent ?? ""), null, { timeout: 15000 });
  await pl.waitForSelector(`[data-orbit="${mars}"][data-orbit-drawn]`, { timeout: 60000 });
  assert.match(await pl.locator("[data-frame-words]").innerText(), /Mars, turning below/);
  // LR4b: Mars's air, read on the GM's kernel, comes with the send and is drawn on the player's globe.
  await pl.waitForSelector(`[data-orbit="${mars}"][data-orbit-air]`, { timeout: 30000 });
  // LR4c: the party's ship goes round on the table's globe, named.
  await pl.waitForSelector(`[data-orbit="${mars}"] [data-orbit-ship="Beowulf"]`, { timeout: 15000 });
  assert.match(await pl.locator("[data-frame-words]").innerText(), /Beowulf in orbit/);
  await shot(pl, "rt-2b-player-orbit");
  await gm.evaluate((h) => (location.hash = h), landHref);

  // 4. Land on Mars with the party's ship; the GM picks a landmark, still private.
  await gm.waitForSelector("[data-surface] [data-landmark-row]", { timeout: 40000 });
  // The first plains landmark the kernel judges Beowulf can land on. Mars's terrain is generated from its physics,
  // so which plain that is moves when the physics does (PR 417's measured core share turned the sixth landmark rough).
  const plains = await gm.locator("[data-landmark-row]", { hasText: /plains/ }).evaluateAll((rs) => rs.map((r) => r.getAttribute("data-landmark-row")));
  assert.ok(plains.length > 0, "Mars offers plains landmarks");
  for (const id of plains) {
    await gm.locator(`[data-landmark-row="${id}"]`).click();
    await gm.waitForFunction((i) => document.querySelector(`[data-landmark-row="${i}"]`)?.classList.contains("on") && document.querySelector("[data-surface]")?.getAttribute("data-verdict"), id, { timeout: 40000 });
    if ((await gm.locator("[data-surface]").getAttribute("data-verdict")) === "landed") break;
  }
  assert.equal(await gm.locator("[data-lander]").inputValue(), "party", "the party's ship is offered first as the lander");
  const verdict = await gm.locator("[data-surface]").getAttribute("data-verdict");
  // LR1: a far trader can hold itself up at Mars, so it flies down on its drive from orbit and lands.
  assert.equal(verdict, "landed", "Beowulf flies down from orbit on its drive");
  assert.match(await gm.locator("[data-verdict-card] .says").innerText(), /engines from orbit/);
  assert.equal(await pl.locator("[data-view='sse.view.surface']").count(), 0, "nothing of the landing reaches the table before it is sent");
  // LR2: the GM sets the landing at midday on Mars's own clock with one press.
  await gm.locator('[data-times] [data-time="midday"]').click();
  assert.match(await gm.locator("[data-times] [data-local-time]").innerText(), /^1[12]:/);
  assert.equal(await gm.locator('[data-times] [data-time="midday"]').getAttribute("aria-pressed"), "true");
  // LR5b: the address bar carries the whole landing, and the table's title names it.
  await gm.waitForFunction(() => /~surface\?site=[-\d.]+,[-\d.]+&time=midday&lander=party$/.test(location.hash), null, { timeout: 10000 });
  await shot(gm, "rt-3-gm-site");

  // 5. Sent: the players watch the same landing, judged the same way on their own kernel.
  await gm.locator("[data-send-view]").click();
  await gm.waitForFunction(() => /landing/.test(document.querySelector("[data-table-sees]")?.textContent ?? ""), null, { timeout: 15000 }).catch(async () => {
    // A send pressed before the Land screen's first landing is ready (fixed in RD1) goes again.
    if (await gm.locator("[data-send-view]").count()) await gm.locator("[data-send-view]").click();
  });
  await pl.waitForSelector("[data-surface][data-watching]:not([data-verdict=''])", { timeout: 60000 });
  assert.equal(await pl.locator("[data-surface]").getAttribute("data-verdict"), verdict, "the same verdict on both kernels");
  assert.equal(await pl.locator("[data-surface]").getAttribute("data-site"), await gm.locator("[data-surface]").getAttribute("data-site"));
  assert.match(await pl.locator("[data-lander-shown]").innerText(), /the party's ship/);
  assert.match(await gm.locator("[data-table-sees]").innerText(), /Mars, landing at .+, midday/);
  await shot(pl, "rt-4-player-site");

  // 6. Land, skip to the ground, walk; the player follows; take off.
  await gm.locator("[data-land]").click();
  await gm.waitForSelector("[data-surface][data-phase='flying']", { timeout: 30000 });
  await pl.waitForSelector("[data-surface][data-phase='flying']", { timeout: 40000 });
  await shot(pl, "rt-5-player-flying");
  // The flight lasts 24 s; a player slow to join it can find the GM already down, with no Skip left to press.
  if ((await gm.locator("[data-surface]").getAttribute("data-phase")) === "flying") await gm.locator("[data-skip]").click().catch(() => {});
  await pl.waitForSelector("[data-surface][data-phase='down']", { timeout: 30000 });
  const before = await pl.locator("[data-surface]").getAttribute("data-walk");
  await gm.locator("[data-ground]").focus();
  await gm.keyboard.down("ArrowUp");
  await gm.waitForTimeout(1500);
  await gm.keyboard.up("ArrowUp");
  await pl.waitForFunction((b) => document.querySelector("[data-surface]")?.getAttribute("data-walk") !== b, before, { timeout: 15000 });
  assert.match(await pl.locator("[data-ground-note]").innerText(), /local time 1[12]:/, "the table lands at the GM's hour");
  await shot(pl, "rt-6-player-down");
  // LR6: the lander stands where it touched down, in frame from where the walk starts; at night its lamps are lit.
  // Red once online (PR 1353) and never here: say what the screen was doing.
  await gm.waitForSelector("[data-surface][data-lander-drawn='dark']", { timeout: 15000 }).catch(async (e) => {
    const was = await gm.locator("[data-surface]").evaluate((el) => [...el.attributes].map((x) => `${x.name}=${x.value.slice(0, 60)}`).join(" ")).catch(() => "no surface");
    throw new Error(`the lander is not drawn: ${was}; page errors: ${JSON.stringify(errors)}`, { cause: e });
  });
  await pl.waitForSelector("[data-surface][data-lander-drawn]", { timeout: 15000 });
  // LR6b: it is Beowulf's own model, designed from its numbers, the same length on both screens.
  await gm.waitForSelector("[data-surface][data-lander-ship]", { timeout: 15000 });
  await pl.waitForSelector("[data-surface][data-lander-ship]", { timeout: 15000 });
  const shipLen = Number(await gm.locator("[data-surface]").getAttribute("data-lander-ship"));
  assert.ok(shipLen > 5 && shipLen < 2000, `Beowulf stands at its own length (${shipLen} m)`);
  assert.equal(Number(await pl.locator("[data-surface]").getAttribute("data-lander-ship")), shipLen, "the table draws the same ship");
  // LR7: it rests on the drawn ground where it set down, tilted to it, on both screens.
  for (const pg of [gm, pl]) {
    await pg.waitForSelector("[data-surface][data-lander-rest]", { timeout: 15000 });
    const tilt = Number((await pg.locator("[data-surface]").getAttribute("data-lander-rest")).split("|")[0]);
    assert.ok(Number.isFinite(tilt) && tilt >= 0 && tilt < 90, `Beowulf stands settled on the ground (tilt ${tilt}°)`);
  }
  if (TRUE) {
    // The first True frame on the landed surface links its shaders on the page's thread: on CI's software GPU that held
    // the page 25 s on the old draws and 32 to 35 s with a lava-tube rille by the site (its cave pieces add programs).
    // Owner's word (Alex, 13 Dec 2026, cmsg_01GfHXPYo5jriztTyorb19BHQNaaKoJXrmLoj6d7a3eoSC): this one press waits 60 s;
    // the freeze itself is a known fault (handover/status/across-tracks.md). On an RTX 4070 the press takes 3.4 to 4.6 s.
    // The ground is in the one frame (UF4): True is pressed in the Style chip's tray, with the same wait on each press.
    await gm.locator('[data-frame-chip="View style"]').click({ timeout: 60000 });
    await gm.locator("[data-chip-tray]").getByRole("group", { name: "View style" }).getByRole("button", { name: "True", exact: true }).click({ timeout: 60000 });
    await gm.waitForSelector("[data-surface][data-look='true']", { timeout: 60000 });
  }
  await gm.locator('[data-info-panel] [data-times] [data-time="night"]').click();
  await gm.waitForTimeout(400);
  assert.equal(await gm.locator("[data-surface]").getAttribute("data-lander-drawn"), "dark", "the lamps wait for the GM's switch");
  // Clicked in the page: Playwright's check() waits on many frames after the click, and a lit frame on software GL is slow.
  await gm.locator("[data-walk-pad] [data-lamps]").evaluate((el) => { if (!el.checked) el.click(); });
  // The lit frame takes 4 to 20 s on a software GPU (SwiftShader on CI; both pages' frames share it), against well under
  // a second on a real one: the lamps get 60 s there and keep 15 s on a real GPU (Alex, 15 Dec 2026).
  const softwareGpu = await gm.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return /swiftshader|llvmpipe|lavapipe|software/i.test(gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : "");
  });
  const lampsWait = softwareGpu ? 60000 : 15000;
  await gm.waitForSelector("[data-surface][data-lander-drawn='lit']", { timeout: lampsWait });
  // The table hears the switch with the GM's pose; if it stays dark, say what each screen holds (7 Dec 2026: a pose
  // change whose one frame fell inside the 250 ms between sends was never sent).
  await pl.waitForSelector("[data-surface][data-lander-drawn='lit']", { timeout: lampsWait }).catch(async (e) => {
    const marks = (p) => p.locator("[data-surface]").evaluate((s) => ({ drawn: s.dataset.landerDrawn, verdict: s.dataset.verdict, tier: s.dataset.tier, phase: s.dataset.phase, walk: s.dataset.walk }));
    throw new Error(`${e.message}\nGM screen: ${JSON.stringify(await marks(gm))}; table: ${JSON.stringify(await marks(pl))}`);
  });
  await gm.waitForTimeout(800);
  await shot(gm, "rt-6b-gm-lander-night");
  // Clicked in the page, as the lamps' switch is: a lit night frame on CI's software GL can hold Playwright's click
  // past its 30 s wait (8 Dec 2026, PR 1109: the button was resolved, visible and stable, the click never returned).
  await gm.locator('[data-info-panel] [data-times] [data-time="midday"]').evaluate((el) => el.click());
  await gm.waitForSelector("[data-surface][data-lander-drawn='dark']", { timeout: 15000 });
  await shot(gm, "rt-6c-gm-lander-day");
  await gm.locator("[data-take-off]").click();
  await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-phase") !== "down", null, { timeout: 15000 });

  // LR5: a whole landing comes back from its link (a bookmark or a Playbook preset): site, hour and lander.
  const land = (await gm.evaluate(() => location.hash)).split("?")[0];
  assert.match(land, /~surface$/, `on the Land screen: ${land}`);
  await gm.evaluate((h) => (location.hash = h), `${land}?site=-14.5,175.4&time=dusk&lander=turnstone`);
  await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-site") === "-14.50,175.40", null, { timeout: 30000 });
  await gm.waitForSelector("[data-times] [data-local-time]", { timeout: 30000 });
  await gm.waitForFunction(() => /^1[78]:/.test(document.querySelector("[data-times] [data-local-time]")?.textContent ?? ""), null, { timeout: 15000 });
  assert.equal(await gm.locator("[data-lander]").inputValue(), "design:turnstone");
  // A link made when the plain landers were offered still opens, on the craft suggested here.
  await gm.evaluate((h) => (location.hash = h), `${land}?site=-14.5,174.4&time=dusk&lander=capsule`);
  await gm.waitForFunction(() => document.querySelector("[data-surface]")?.getAttribute("data-site") === "-14.50,174.40", null, { timeout: 30000 });
  await gm.waitForFunction(() => document.querySelector("[data-lander]")?.value === "design:kittiwake", null, { timeout: 30000 });

  assert.deepEqual(errors, []);
  await browser.close();
  console.log("run-through e2e: ok");
} finally {
  server.kill();
}
