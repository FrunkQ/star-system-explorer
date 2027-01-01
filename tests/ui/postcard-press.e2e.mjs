// A pack's postcard pressed on the wall or on the pack's own page goes to its place, date and view, from a campaign
// that has never opened the pack's system (postcards/arrive.ts), against the built shell. What the card shows that the
// campaign does not hold is offered first, put there by one press, and taken away by one Undo.
// Cards that open in True (the ground, a world, beside a ship: `inTrue`) are gone to on Alex's PC only (pc-true.json).
// Online one of each pack's is pressed, from the wall and from the pack's page, seen to ask, and left; the rest are gone to.
// Usage: node tests/ui/postcard-press.e2e.mjs [--screens DIR] [--pack another-bug-hunt|hail-mary|sol-today|for-all-mankind|starship-to-mars] [--all]
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";
import { TRUE } from "./true.mjs";
keepGlobe();

const { screens } = cli();
const args = process.argv.slice(2);
const only = args.includes("--pack") ? args[args.indexOf("--pack") + 1] : null;
const every = args.includes("--all");
const shot = shooter(screens, { settle: 1500 });
const server = await serve();
const log = (...a) => console.log(((performance.now() / 1000) | 0) + "s", ...a);

const PACKS = {
  "another-bug-hunt": { needs: ["starship-parts", "mothership-ships"], set: "fan.another-bug-hunt.postcards", cards: ["heron-station", "greta-base", "samsa-vi"], inTrue: ["heron-station", "greta-base", "samsa-vi"], asks: "heron-station", rest: ["radio-tower-and-dam", "landing-zone", "landing-drop", "greta-base-close", "metamorphosis", "drop-ship", "ship-in-the-hills"] },
  "hail-mary": { needs: ["starship-parts"], set: "fan.hail-mary.postcards", cards: ["tau-ceti", "blip-a", "docked"], inTrue: ["blip-a", "docked"], asks: "docked", rest: ["adrian", "leaving", "beetle", "under-way", "coming-over", "spinning", "turning-apart", "turning-together", "parting", "beetles-away", "turned", "forty-eridani", "erid"] },
  // The History of spaceflight: a set kept for the pack's own Solar System, placed here once that is open.
  "sol-today": { needs: ["spaceflight-parts"], set: "sse.sol-today.missions", bundled: true, cards: ["voyager-2", "apollo-11"], rest: null },
  "blakes-7": { needs: [], set: "fan.blakes-7.postcards", cards: ["new-year-2027"], inTrue: ["new-year-2027"], asks: "new-year-2027", rest: ["side-by-side"] },
  // Two packs with a chosen few of their flights to ride (TL8), one of them a craft that flew twice.
  "for-all-mankind": { needs: ["spaceflight-parts", "starship-parts", "for-all-mankind-parts"], set: "fan.for-all-mankind.journeys", bundled: true, cards: ["fam-sojourner-1", "fam-sojourner-1-titan"], rest: null },
  "starship-to-mars": { needs: ["spaceflight-parts", "starship-to-mars-craft"], set: "fan.starship-to-mars.journeys", bundled: true, cards: ["stm-2028-ship-1"], rest: null },
};

/** A pack as one file: as it is kept, or its many files bundled as the store has it. */
const dir = mkdtempSync(join(tmpdir(), "press-"));
const fileOf = (id, bundled) => {
  if (!bundled || !JSON.parse(readFileSync(`store-packs/${id}/pack.json`, "utf8")).provides?.other?.files) return `store-packs/${id}/pack.json`;
  const out = join(dir, `${id}.json`);
  execFileSync(process.execPath, ["scripts/bundle-pack.mjs", `store-packs/${id}`, out]);
  return out;
};

try {
  const browser = await chromium.launch();
  for (const [pack, p] of Object.entries(PACKS)) {
    if (only && only !== pack) continue;
    const doc = JSON.parse(readFileSync(`store-packs/${pack}/pack.json`, "utf8"));
    const cards = doc.provides.other.postcard_sets[0].cards;
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    // Ground can hold the page for minutes on a software GPU (137 s on an online runner), so each step out of it is
    // given that long, and the ground cards come before the globe: the pack's own page is not opened from the ground.
    page.setDefaultTimeout(240000);
    const errors = collectErrors(page);
    await startAt(page, server.base);
    await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
    for (const f of [...p.needs, pack]) {
      await more(page, "Campaign…");
      const od = page.getByRole("dialog", { name: "Campaign" });
      await od.getByLabel("File", { exact: true }).setInputFiles(fileOf(f, p.bundled));
      await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
      await od.getByRole("button", { name: "Add it to this campaign" }).click();
      await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
      await od.getByRole("button", { name: "Close", exact: true }).click();
    }
    log(pack, "added");
    const names = args.includes("--cards") ? args[args.indexOf("--cards") + 1].split(",") : [...p.cards, ...(every ? (p.rest ?? cards.map((c) => c.id.split(".").at(-1)).filter((x) => !p.cards.includes(x))) : [])].filter((n) => TRUE || !p.inTrue?.includes(n));
    let asked = false;
    for (const name of names) {
      const card = cards.find((c) => c.id.endsWith(`card-${name}`) || c.id.endsWith(`.${name}`));
      const b = { ...card.bookmark, ...(card.bookmark.scope === "u:sol/sys:sun" ? { scope: "u:kestrel/sys:sol" } : {}) };
      // A travelogue is riding its route: it is left before the next.
      const leave = page.locator("[data-ride]").getByRole("button", { name: "Leave" });
      if (await leave.isVisible()) await leave.click();
      await go(page, "postcards");
      const press = page.locator(`[data-postcard-row="set:${p.set}"] [data-postcard-press="${card.id}"]`);
      await press.waitFor();
      await press.click();
      // It asks, or it is on its way there.
      const lacks = page.locator("[data-postcard-lacks] [data-lacks-put]");
      const there = () => page.evaluate(() => window.sse.where().record);
      asked = false;
      let w;
      for (let i = 0; i < 240; i++) {
        if (!asked && (await lacks.isVisible())) {
          asked = true;
          log(name, "asks:", (await page.locator("[data-postcard-lacks] h2").innerText()).trim());
          if (screens) await shot(page, `${pack}-${name}-asks`);
          await lacks.click();
        }
        w = await there();
        const about = !card.world.ships || /\/ship:/.test(w.selected ?? "");
        if (w.scope === b.scope && w.instrument === b.instrument && about && !(await page.locator("[data-postcard-lacks]").isVisible())) break;
        await page.waitForTimeout(500);
      }
      log(name, Object.keys(w).join(), JSON.stringify({ scope: w.scope, instrument: w.instrument, at_s: w.at_s, now_yr: w.now_yr, at_yr: w.at_yr, selected: w.selected, about: w.pose?.about, site: w.site }), asked ? "(put there)" : "");
      assert.equal(w.scope, b.scope, `${name}: its system`);
      assert.equal(w.instrument, b.instrument, `${name}: its screen`);
      const ships = card.world.ships?.list ?? [];
      if (ships.length) assert.match(w.selected ?? "", /\/ship:/, `${name}: its ship`);
      // Its date, as the time ruler holds it: the star's age in years, which is a round one (to 100,000 years) at the
      // universe's present, plus the card's seconds from it. A double of that size is good to about a minute.
      const at_s = b.at_s ?? b.route?.from_s;
      if (at_s !== undefined && b.scale !== "workshop") {
        const off = (yr) => { const r = (yr - at_s / 31557600) / 1e5; return Math.abs(r - Math.round(r)) * 1e5 * 31557600; };
        const read = () => page.locator("[data-ruler-date]").first().getAttribute("data-viewing").then(Number);
        let yr = await read();
        for (let i = 0; i < 40 && off(yr) > 180; i++) (await page.waitForTimeout(500), (yr = await read()));
        assert.ok(off(yr) <= 180, `${name}: its date is ${off(yr)} s from the card's (${yr})`);
      }
      if (ships.length) await page.waitForFunction((s) => window.sse.where().record.pose?.about === s, w.selected, { timeout: 40000 }).catch(() => assert.fail(`${name}: its camera is not beside its ship`));
      // One of a flight between the stars rides it whole (TL9), and its end says how long it took by both clocks.
      if (b.travel?.along && card.world.ships && /under-way|turned/.test(name)) {
        await page.locator("[data-ride-go]:not([disabled])").waitFor();
        assert.match(await page.locator("[data-ride-caption]").innerText(), /light years to go/, `${name}: it says how far`);
        for (let i = 0; i < 400; i++) {
          const says = (await page.locator("[data-ride-go]").innerText()).trim();
          if (says === "Again") break;
          if (says !== "Riding…") await page.locator("[data-ride-go]").click();
          await page.waitForTimeout(300);
        }
        assert.match(await page.locator("[data-ride-caption]").innerText(), /At rest at its star: .* at home and .* aboard/, `${name}: it arrives`);
        log(name, await page.locator("[data-ride-caption]").innerText());
      }
      // One that flies its landing (TL8) goes down by itself, in its own craft, onto the pad put down here, under the
      // storm its set asks for.
      if (b.travel?.ends === "landing") {
        const ground = page.locator("[data-surface]");
        await page.waitForSelector("[data-surface][data-phase='flying']", { timeout: 240000 }).catch(async () => assert.fail(`${name}: it does not fly (${await ground.getAttribute("data-phase")}): ${(await ground.innerText()).slice(0, 600)}`));
        log(name, "is flying down");
        assert.match(await page.locator("[data-surface]").innerText(), /km/, `${name}: its height is read out`);
        const d = await page.evaluate(() => JSON.parse(document.querySelector("[data-surface]").getAttribute("data-film-now") ?? "{}"));
        log(name, JSON.stringify(d));
        if (screens) await shot(page, `${pack}-${name}-flying`);
        await page.locator("[data-skip]").click();
        await page.waitForSelector("[data-surface][data-phase='down']", { timeout: 240000 });
        await page.waitForSelector("[data-surface][data-lander-ship]", { timeout: 240000 });
        assert.notEqual((await ground.getAttribute("data-deck")) ?? "", "", `${name}: it is not down on the pad`);
      }
      if (screens) (await page.waitForTimeout(b.site ? 25000 : 6000), await shot(page, `${pack}-${name}`));
    }
    const about = () => page.evaluate((id) => window.sse.drive("about_pack", { pack: id }), doc.id);
    if (!TRUE && p.asks) {
      for (const [from, open] of [[`[data-postcard-row="set:${p.set}"]`, () => go(page, "postcards")], ["[data-about-postcards]", about]]) {
        await open();
        await page.locator(`${from} [data-postcard-press$="card-${p.asks}"]`).click();
        await page.locator("[data-lacks-put]").waitFor({ timeout: 60000 });
        log(p.asks, "asks:", (await page.locator("[data-postcard-lacks] h2").innerText()).trim());
        await page.getByRole("button", { name: "Stay here" }).click();
      }
    }
    // One Undo takes away what the last press put there, so the card asks again.
    if (asked) {
      const undone = await page.evaluate(() => window.sse.drive("undo"));
      assert.equal(undone.status, "done", JSON.stringify(undone));
      await go(page, "postcards");
      await page.locator(`[data-postcard-row="set:${p.set}"] [data-postcard-press$="card-${names.at(-1)}"]`).click();
      await page.locator("[data-lacks-go]").waitFor({ timeout: 60000 });
      await page.getByRole("button", { name: "Stay here" }).click();
      log(names.at(-1), "taken away by Undo, and asked for again");
    }
    // The pack's own page has them too.
    const first = cards.find((c) => c.world.how !== "clip" || !c.world.ships) ?? cards[0];
    if (TRUE || !p.inTrue?.some((n) => first.id.endsWith(`card-${n}`))) {
      await about();
      const strip = page.locator(`[data-about-postcards] [data-postcard-press="${first.id}"]`);
      await strip.waitFor();
      if (screens) await shot(page, `${pack}-about`);
      await strip.click();
      // A set whose every card has ships asks for them here too: they were taken away just now.
      if (first.world.ships && asked) await page.locator("[data-postcard-lacks] [data-lacks-put]").click();
      await page.waitForFunction((i) => window.sse.where().record.instrument === i, first.bookmark.instrument, { timeout: 60000 });
      log("the pack's own page goes to", first.id);
    }
    assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
    await page.close();
  }
  await browser.close();
  console.log("postcard-press.e2e: ok");
} finally {
  server.kill();
}
