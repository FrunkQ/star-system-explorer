// U11 in a real browser, against the built shell (scripts/build-shell.sh
// first). Usage: node tests/ui/time.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Human-scale time on the ruler: it opens at the campaign's now, on Explore in human time with "Whole life ›" beside
// it (top-level 12.1); Show "A week" zooms to days; stepping forward while at now moves the campaign
// (time passes); the track itself only looks, leaving the campaign where it
// was; Back to now returns; Make this now moves it; Play advances; the
// campaign's now survives a reload; a date typed on the readout looks there, forwards or back, and says what it
// understood as it is typed. On a phone the ruler fits its width.
// On the Play desk the clock takes the ruler's place (three desks design 7.3): it shows the same now, says what is due
// (nothing until the kernel's happenings op), its shuttle plans ahead without moving the campaign (UF5), and "Jump to a date…" says where it lands before it moves the campaign.
import "./chart-first.mjs";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { desk } from "./nav.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const DAY = 86_400 / 31_557_600;

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    for (const [vpName, viewport] of [["desk", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
      const page = await (await browser.newContext({ viewport })).newPage();
      collectErrors(page, errors);
      const shot = async (n) => {
        if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/${vpName}-${n}.png` }));
      };
      const ruler = page.locator(".area-ruler .ruler");
      const readout = () => ruler.locator(".now").innerText();
      const linked = () => ruler.getAttribute("data-linked");
      const viewing = async () => Number(await ruler.locator(".now").getAttribute("data-viewing"));
      await startAt(page, base);
      await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });

      // Opens at the campaign's now. On Explore at a system that is human time, with "Whole life ›" beside it (top-level
      // design 12.1); Whole life › shows the deep time.
      assert.equal(await linked(), "yes");
      assert.match(await ruler.innerText(), /Now\s*in the campaign/i);
      assert.equal(await readout(), "Year 1, day 1, 00:00");
      const opened = Number(await ruler.getAttribute("data-span"));
      assert.ok(Math.abs(opened - 7 * DAY) < 1e-6, `opens on a week, not ${opened} years`);
      const start = await viewing();
      await shot("1-open");
      if (vpName === "desk") {
        // At every width the bar settles on one height: its small form gives the track more room, and once flipped back
        // and forth on every frame near one width, so the buttons over it could not be pressed (31 Dec 2026).
        for (let w = 900; w <= 1440; w += 12) {
          await page.setViewportSize({ width: w, height: 620 });
          const heights = await page.evaluate(async () => {
            const frame = () => new Promise((ok) => requestAnimationFrame(ok));
            for (let i = 0; i < 4; i++) await frame();
            const seen = new Set();
            for (let i = 0; i < 6; i++) (await frame(), seen.add(Math.round(document.querySelector(".area-ruler").getBoundingClientRect().height)));
            return [...seen];
          });
          assert.equal(heights.length, 1, `${w} px wide: the time bar keeps one height, not ${heights.join(" and ")}`);
        }
        await page.setViewportSize(viewport);
      }
      await ruler.locator("[data-whole-life]").click();
      // Two clocks (28 Dec 2026): the date leads on any scale, and the star's age, named as one, says what it counts from.
      await page.waitForFunction(() => Number(document.querySelector(".area-ruler .ruler")?.getAttribute("data-span")) > 1e9);
      assert.equal(await readout(), "Year 1, day 1");
      const age = () => ruler.locator("[data-ruler-age]").innerText();
      assert.match(await age(), /^Star age 4\.61 Gyr, since .+ formed$/);
      assert.match(await ruler.locator(".sub").first().innerText(), /in the campaign, counted from the campaign's start/i);
      assert.equal(await ruler.locator("[data-whole-life]").count(), 0, "no Whole life › on the whole life");
      await shot("1b-whole-life");
      // Once more out: the universe from the Big Bang to today, with the star's years so far along it.
      await ruler.locator("[data-ruler-widen]").click();
      await page.waitForFunction(() => Number(document.querySelector(".area-ruler .ruler")?.getAttribute("data-from")) < -1e9);
      const [uFrom, uTo] = [Number(await ruler.getAttribute("data-from")), Number(await ruler.getAttribute("data-to"))];
      assert.ok(uTo - uFrom > 13.7e9, `at least the universe's 13.8 billion years, not ${uTo - uFrom}`);
      assert.match(await ruler.locator("[data-ruler-universe]").innerText(), /^universe age 13\.8 Gyr, since the Big Bang$/i);
      await page.waitForTimeout(500);
      const share = await ruler.locator("[data-lived]").evaluate((el) => el.getBoundingClientRect().width / el.parentElement.getBoundingClientRect().width);
      const [lFrom, lTo] = [Number(await ruler.getAttribute("data-from")), Number(await ruler.getAttribute("data-to"))];
      assert.ok(Math.abs(share - 4.61e9 / (lTo - lFrom)) < 0.01, `the star's years are their share of the line, not ${share}`);
      // Its death, from the kernel's life line, is on the line, with what is left to live before it.
      await page.locator(vpName === "phone" ? "[data-ruler-span]" : "[data-death]").first().waitFor();
      assert.match(await ruler.locator(vpName === "phone" ? "[data-ruler-span]" : "[data-death]").first().innerText(), /dies in [\d.,]+ (Gyr|Myr)/);
      assert.equal(await ruler.locator("[data-left]").count(), 1);
      await shot("1c-universe");
      // Nothing before the star's birth can be looked at: a press there goes to its birth. In again is the whole life.
      await page.getByLabel("System time").click({ position: { x: 5, y: 10 } });
      assert.ok((await viewing()) >= 0, "never before the star formed");
      await page.getByRole("button", { name: "Back to now" }).click();
      await ruler.getByRole("button", { name: "Zoom in" }).click();
      await page.waitForFunction(() => Number(document.querySelector(".area-ruler .ruler")?.getAttribute("data-from")) >= 0);

      // A week on screen: dates and hours.
      await page.getByLabel("Show", { exact: true }).selectOption("week");
      const span = Number(await ruler.getAttribute("data-span"));
      assert.ok(Math.abs(span - 7 * DAY) < 1e-6, `span ${span}`);
      assert.equal(await readout(), "Year 1, day 1, 00:00");

      // Stepping at now: time passes in the campaign.
      // Worlds move along their orbits as the days pass (the kernel's orbits_at): Tarn, a 151-day year, moves about 5 degrees in two days.
      const tarnAt = () => page.locator('.body[aria-label^="Tarn"] .hit').first().evaluate((c) => [Number(c.getAttribute("cx")), Number(c.getAttribute("cy"))]);
      const [x0, y0] = await tarnAt();
      await page.getByRole("button", { name: "Forward one day" }).click();
      await page.getByRole("button", { name: "Forward one day" }).click();
      await page.waitForFunction(([x, y]) => {
        const c = document.querySelector('.body[aria-label^="Tarn"] .hit');
        return c && Math.hypot(Number(c.getAttribute("cx")) - x, Number(c.getAttribute("cy")) - y) > 2;
      }, [x0, y0], { timeout: 5000 });
      assert.equal(await readout(), "Year 1, day 3, 00:00");
      assert.equal(await linked(), "yes");
      await shot("2-week");

      // Any number of the unit at a time (issue 1282): the buttons say what they will do, and go back by the same.
      const many = ruler.getByLabel("How many");
      const at3 = await viewing();
      await many.fill("6");
      await ruler.getByLabel("Step", { exact: true }).selectOption("month");
      await page.getByRole("button", { name: "Forward 6 months" }).click();
      assert.ok(Math.abs((await viewing()) - at3 - 0.5) < 1e-3, `six months is half a year, not ${(await viewing()) - at3}`);
      assert.equal(await linked(), "yes", "stepping at now moves the campaign");
      await shot("2b-six-months");
      await page.getByRole("button", { name: "Back 6 months" }).click();
      assert.ok(Math.abs((await viewing()) - at3) < 1e-6, "back by the same");
      await many.fill("");
      await many.blur();
      assert.equal(await many.inputValue(), "1", "an empty box is one");
      await ruler.getByLabel("Step", { exact: true }).selectOption("day");
      assert.equal(await readout(), "Year 1, day 3, 00:00");

      // The track only looks.
      await page.getByLabel("System time").focus();
      await page.keyboard.press("PageUp");
      assert.equal(await linked(), "no");
      assert.equal(await readout(), "Year 1, day 3, 16:48");
      assert.match(await ruler.locator("[data-campaign-now]").innerText(), /Campaign now: Year 1, day 3, 00:00/);
      await shot("3-looking");

      await page.getByRole("button", { name: "Back to now" }).click();
      assert.equal(await linked(), "yes");
      assert.equal(await readout(), "Year 1, day 3, 00:00");

      // A typed date (the `date` command, through the one door): the readout pressed is a field that says what it
      // understood; Enter looks there, forwards or back, on that day; the campaign's now stays.
      const typeDate = async (text) => {
        await ruler.locator("[data-ruler-date]").click();
        await ruler.locator("[data-ruler-date-input]").fill(text);
      };
      await typeDate("Year 1, day 40 06:30");
      assert.match(await ruler.locator("[data-ruler-date-reads]").innerText(), /Enter goes to Year 1, day 40, 06:30/);
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.querySelector(".area-ruler .ruler .now")?.textContent === "Year 1, day 40, 06:30");
      assert.equal(await linked(), "no");
      assert.match(await ruler.locator("[data-campaign-now]").innerText(), /Campaign now: Year 1, day 3, 00:00/);
      await typeDate("year 1 day 1");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.querySelector(".area-ruler .ruler .now")?.textContent === "Year 1, day 1, 00:00");
      await typeDate("the day after tomorrow");
      assert.match(await ruler.locator("[data-ruler-date-reads]").innerText(), /Could not read/);
      await page.keyboard.press("Escape");
      assert.equal(await readout(), "Year 1, day 1, 00:00");
      await page.getByRole("button", { name: "Back to now" }).click();
      await page.getByLabel("Show", { exact: true }).selectOption("week");
      assert.equal(await linked(), "yes");

      // Make this now.
      await page.getByLabel("System time").focus();
      await page.keyboard.press("PageDown");
      assert.equal(await readout(), "Year 1, day 2, 07:12");
      await page.getByRole("button", { name: "Make this now" }).click();
      assert.equal(await linked(), "yes");
      assert.equal(await readout(), "Year 1, day 2, 07:12");

      // Play: a day a second.
      await page.locator('button[aria-label="Play"]').click();
      await page.waitForTimeout(1500);
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      const played = (await viewing()) - start;
      assert.ok(played > 1.5 * DAY && played < 6 * DAY, `played ${played / DAY} days`);
      assert.equal(await linked(), "yes");
      const before = await readout();

      // The campaign's now is kept across a reload.
      await page.waitForTimeout(900);
      await page.reload();
      await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
      await page.getByLabel("Show", { exact: true }).selectOption("week");
      assert.equal(await readout(), before);
      assert.equal(await linked(), "yes");

      // Fits the screen.
      const over = await ruler.evaluate((el) => el.scrollWidth - el.clientWidth);
      assert.ok(over <= 1, `ruler overflows by ${over}px`);
      await shot("4-kept");

      // The Play desk: the clock in the ruler's place, at the same now.
      await desk(page, "Play");
      const clock = page.locator("[data-campaign-clock]");
      await clock.waitFor();
      assert.equal(await ruler.count(), 0, "no ruler on Play");
      const clockDate = () => clock.locator("[data-clock-date]").innerText();
      assert.equal(await clockDate(), before);
      // On a phone the clock is one row (three desks design section 8): the date, one step and "…" for the rest.
      const more = clock.locator("[data-clock-more]");
      assert.equal(await more.isVisible(), vpName === "phone", "… only on a phone");
      if (vpName === "phone") {
        assert.deepEqual(await clock.locator("[data-clock-step]").evaluateAll((bs) => bs.filter((b) => b.checkVisibility()).length), 1, "one step chip");
        assert.ok(!(await clock.locator("[data-clock-jump]").isVisible()), "Jump waits under …");
        const note = page.locator("[data-kept-note]");
        if (await note.isVisible()) await note.getByRole("button", { name: "OK" }).click();
        await more.click();
      }
      assert.equal(await clock.locator("[data-due-none]").innerText(), "Nothing due");
      await shot("5-run-clock");

      // Planning ahead (UF5): held forwards, the shuttle winds what is looked at and leaves the campaign where it is;
      // Back to now returns. There is no way back past now.
      const planned = clock.locator("[data-ahead-date]");
      const shuttle = await clock.locator("[data-ahead-shuttle]").boundingBox();
      const saved = await page.locator("[data-state-hash]").getAttribute("data-state-hash");
      assert.equal(await planned.count(), 0, "looking at now");
      await page.mouse.move(shuttle.x + 8, shuttle.y + shuttle.height / 2);
      await page.mouse.down();
      await page.mouse.move(shuttle.x + shuttle.width - 3, shuttle.y + shuttle.height / 2, { steps: 4 });
      await page.waitForFunction(() => /Looking at Year [2-9]/.test(document.querySelector("[data-ahead-date]")?.textContent ?? ""), null, { timeout: 20000 });
      await page.mouse.up();
      assert.equal(await clockDate(), before, "the campaign has not moved");
      assert.equal(await page.locator("[data-state-hash]").getAttribute("data-state-hash"), saved, "nothing was written");
      await shot("5b-plan-ahead");
      await clock.locator("[data-back-to-now]").click();
      await planned.waitFor({ state: "detached" });

      // Jump to a date…: Cancel moves nothing; a jump of 2 weeks lands 14 days on, at the same hour.
      // After the reload the "Reopened the campaign" note sits over the clock on a phone: put it away first.
      const kept = page.locator("[data-kept-note]");
      if (await kept.isVisible()) await kept.getByRole("button", { name: "OK" }).click();
      const dialog = page.locator("[data-jump-dialog]");
      await clock.locator("[data-clock-jump]").click();
      await dialog.waitFor({ state: "visible" });
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await clockDate(), before);
      await clock.locator("[data-clock-jump]").click();
      await dialog.locator("[data-jump-n]").fill("2");
      await dialog.locator("[data-jump-unit]").selectOption("week");
      // The day and the minute are exact: the clock counts whole seconds (TP3b; before it, years in a double rounded
      // the minute either way, time scales audit finding 3).
      const [, day, hhmm] = before.match(/day (\d+), (\d\d:\d\d)/);
      const lands = (await dialog.locator("[data-jump-lands]").innerText()).match(/^Lands on (Year 1, day (\d+), (\d\d:\d\d)), 14 days from now\. Players' screens follow\.$/);
      assert.ok(lands, "the dialog says where the jump lands");
      assert.equal(Number(lands[2]), Number(day) + 14);
      assert.equal(lands[3], hhmm, "a jump of 14 days lands on the same minute");
      const after = lands[1];
      assert.equal(await dialog.locator("[data-jump-passes]").innerText(), "Nothing is marked on the way.");
      await shot("6-jump");
      const hashBefore = await page.locator("[data-state-hash]").getAttribute("data-state-hash");
      await dialog.locator("[data-jump-go]").click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await clockDate(), after);
      // The kernel is told the campaign's new date (TP3b): a record is written once the clock is still, so the
      // universe's state moves with it and every view that asks the kernel for now reads the same date.
      await page.waitForFunction((h) => document.querySelector("[data-state-hash]")?.getAttribute("data-state-hash") !== h, hashBefore, { timeout: 15000 });
      const clockOver = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(clockOver <= 1, `the page overflows by ${clockOver}px on Play`);
      await page.context().close();
    }
    // The time in view moved from outside the ruler (the Sol door opens on today, 42.7 million years before the sample
    // system's now): the window goes with it, at its span, so the ticks read the days around today.
    {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      collectErrors(page, errors);
      const ruler = page.locator(".area-ruler .ruler");
      const at = async () => ({
        from: Number(await ruler.getAttribute("data-from")),
        to: Number(await ruler.getAttribute("data-to")),
        viewing: Number(await ruler.locator(".now").getAttribute("data-viewing")),
      });
      await startAt(page, base, "sol", { timeout: 120000 });
      await page.locator('.area-chart .body[aria-label^="Jupiter,"]').first().waitFor({ timeout: 120000 });
      // Sol's time in view is today, the Sun's age (4.5673 Gyr); the sample system's was 4.61 Gyr.
      await page.waitForFunction(() => Math.abs(Number(document.querySelector(".area-ruler .ruler .now")?.getAttribute("data-viewing")) - 4.5673e9) < 1e6, null, { timeout: 60000 });
      const w = await at();
      assert.ok(w.to - w.from < 30 * DAY, `Explore at Sol opens on human time, not ${w.to - w.from} years`);
      assert.ok(w.from <= w.viewing && w.viewing <= w.to, `the window ${w.from}..${w.to} holds the time in view ${w.viewing}`);
      assert.equal(await ruler.locator(".present").count(), 1, "the marker of the time in view is on the ruler");
      const ticks = (await ruler.locator(".tl").allTextContents()).join(" | ");
      assert.doesNotMatch(ticks, /\d{5,}/, `the ticks read the days around today, not the sample system's year: ${ticks}`);
      if (screens) (mkdirSync(screens, { recursive: true }), await page.screenshot({ path: `${screens}/desk-7-sol-door.png` }));
      // Sol's date survives a reload (TP2): it read 1 January 2000, the universe's present, once the page came back
      // (and a landing site there then fell at that date's hour: noon on 1 January 2000 is dusk in Nepal).
      const solDate = () => ruler.locator(".now").innerText();
      // Sol's calendar is a kernel read of its own: until it lands the ruler counts in plain years ("Year 1, day 1"), so
      // the date is read once it is told in Sol's calendar (red once online, 31 Dec 2026, read before it landed).
      await page.waitForFunction(() => !/^Year \d/.test(document.querySelector(".area-ruler .ruler .now")?.innerText ?? "Year 1"), null, { timeout: 30000 });
      const opened = await solDate();
      assert.doesNotMatch(opened, /January 2000/, `the Sol door opens on the device's date, not ${opened}`);
      await page.waitForTimeout(900);
      await page.reload();
      await page.locator('.area-chart .body[aria-label^="Jupiter,"]').first().waitFor({ timeout: 120000 });
      await page.waitForFunction((d) => document.querySelector(".area-ruler .ruler .now")?.innerText === d, opened, { timeout: 30000 }).catch(() => {});
      assert.equal(await solDate(), opened, "Sol's date is kept across a reload");
      await page.context().close();
    }
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`time ${name}: ok`);
  }
} finally {
  server.kill();
}
