// A pack's postcard pressed on the wall or on the pack's own page goes to its place, date and view, from a campaign
// that has never opened the pack's system (postcards/arrive.ts), against the built shell. What the card shows that the
// campaign does not hold is offered first, put there by one press, and taken away by one Undo.
// Usage: node tests/ui/postcard-press.e2e.mjs [--screens DIR] [--pack another-bug-hunt|hail-mary] [--all]
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, cli, collectErrors, serve, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const args = process.argv.slice(2);
const only = args.includes("--pack") ? args[args.indexOf("--pack") + 1] : null;
const every = args.includes("--all");
const shot = shooter(screens, { settle: 1500 });
const server = await serve();
const log = (...a) => console.log(((performance.now() / 1000) | 0) + "s", ...a);

const PACKS = {
  "another-bug-hunt": { needs: ["starship-parts", "mothership-ships"], set: "fan.another-bug-hunt.postcards", cards: ["samsa-vi", "heron-station", "greta-base"], rest: ["radio-tower-and-dam", "landing-zone", "metamorphosis", "drop-ship", "ship-in-the-hills"] },
  "hail-mary": { needs: ["starship-parts"], set: "fan.hail-mary.postcards", cards: ["tau-ceti", "blip-a", "docked"], rest: ["adrian", "leaving", "beetle", "under-way", "coming-over", "spinning", "turning-apart", "turning-together", "parting", "beetles-away", "turned", "forty-eridani", "erid"] },
  // The History of spaceflight: a set kept for the pack's own Solar System, placed here once that is open.
  "sol-today": { needs: ["spaceflight-parts"], set: "sse.sol-today.missions", bundled: true, cards: ["voyager-2", "apollo-11"], rest: null },
};

/** A pack as one file: as it is kept, or its many files bundled as the store has it. */
const dir = mkdtempSync(join(tmpdir(), "press-"));
const fileOf = (id, bundled) => {
  if (!bundled) return `store-packs/${id}/pack.json`;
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
    const names = args.includes("--cards") ? args[args.indexOf("--cards") + 1].split(",") : [...p.cards, ...(every ? (p.rest ?? cards.map((c) => c.id.split(".").at(-1)).filter((x) => !p.cards.includes(x))) : [])];
    for (const name of names) {
      const card = cards.find((c) => c.id.endsWith(`card-${name}`) || c.id.endsWith(`.${name}`));
      const b = { ...card.bookmark, ...(card.bookmark.scope === "u:sol/sys:sun" ? { scope: "u:kestrel/sys:sol" } : {}) };
      await go(page, "postcards");
      const press = page.locator(`[data-postcard-row="set:${p.set}"] [data-postcard-press="${card.id}"]`);
      await press.waitFor({ timeout: 60000 });
      await press.click();
      // It asks, or it is on its way there.
      const lacks = page.locator("[data-postcard-lacks] [data-lacks-put]");
      const there = () => page.evaluate(() => window.sse.where().record);
      let asked = false;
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
      // Its date, as the ruler says it: "Year 41, day 49, 02:25", years of 365 days or so from the campaign's first.
      const said = await page.locator("[data-clock-date]").first().innerText().catch(() => "");
      if (b.at_s !== undefined && said) {
        const [, y, d] = /Year (-?\d+), day (\d+)/.exec(said) ?? [];
        assert.ok(Math.abs((Number(y) - 1) * 365.25 + Number(d) - 1 - b.at_s / 86400) < 1.5, `${name}: its date, ${said}`);
      }
      if (screens) (await page.waitForTimeout(b.site ? 25000 : 6000), await shot(page, `${pack}-${name}`));
    }
    assert.deepEqual(errors, [], `page errors: ${errors.join("; ")}`);
    await page.close();
  }
  await browser.close();
  console.log("postcard-press.e2e: ok");
} finally {
  server.kill();
}
