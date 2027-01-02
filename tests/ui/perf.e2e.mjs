// The performance readout (PF1, design/SSE4-performance-and-minimum-spec.md), in a real browser against the built
// shell (scripts/build-shell.sh first). Usage: node tests/ui/perf.e2e.mjs [--screens <dir>]
// Off by default: no card, and the page takes no timings. More › Performance readout switches it on: the card opens,
// fills with chunks as screens open (Working out a system, Drawing), a chunk row opens to its ops, the report copies
// as an sse.perf-report/1 with the device and no universe in it, and the choice is remembered across a reload (which
// then also times the start-up calls). × switches it off. On a phone it is a sheet along the foot, with no sideways
// scroll; in the Night chart it draws with the night tokens. The players' page has the same switch (PF1b).
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more, seatMore } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens, { settle: 500 });
const card = (p) => p.locator("[data-perf]");

try {
  const browser = await chromium.launch();
  for (const [vp, viewport] of [["desk", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, permissions: ["clipboard-read", "clipboard-write"] });
    const gm = await context.newPage();
    const errors = collectErrors(gm);
    await startAt(gm, base);
    await gm.locator("[data-engine-ready], .stage").first().waitFor();
    await gm.waitForFunction(() => !!document.querySelector(".stage[data-screen]"), null, { timeout: 30000 });
    assert.equal(await card(gm).count(), 0, "off by default");

    await more(gm, /Performance readout/);
    await card(gm).waitFor();
    assert.match(await card(gm).innerText(), /Performance/);
    // Open a screen or two so there is something to time.
    await go(gm, "body");
    await go(gm, "system");
    await gm.waitForSelector('[data-perf] [data-chunk="drawing"]', { timeout: 20000 });
    await gm.waitForSelector('[data-perf] [data-chunk="resolve"]', { timeout: 20000 });
    const row = card(gm).locator('[data-chunk="resolve"] .row');
    await row.click();
    const ops = await card(gm).locator('[data-chunk="resolve"] td.op').allInnerTexts();
    assert.ok(ops.length > 0, "a chunk opens to its ops");
    assert.ok(["within", "near", "over"].includes(await card(gm).locator('[data-chunk="resolve"]').getAttribute("data-verdict")));
    await shot(gm, `perf-${vp}`);

    // VP4: drawing quality. Auto by default, a choice is kept, and "Measure again" times the graphics afresh.
    const drawing = card(gm).locator("[data-perf-drawing]");
    assert.match(await drawing.innerText(), /Quality/);
    assert.equal(await drawing.locator("select").inputValue(), "auto");
    await drawing.locator("select").selectOption("light");
    assert.equal(await gm.evaluate(() => localStorage.getItem("sse4.render.quality")), "light");
    await drawing.locator("select").selectOption("auto");
    await drawing.locator("[data-perf-measure]").click();
    await gm.waitForFunction(() => /Graphics measured on (WebGPU|WebGL2)|not measured yet/.test(document.querySelector("[data-perf-drawing]")?.textContent ?? ""), null, { timeout: 90000 });
    const kept = await gm.evaluate(() => JSON.parse(localStorage.getItem("sse4.render.probe") ?? "null"));
    if (kept) assert.equal(kept.schema, "sse.render-probe/1");

    // How much runs at once: by the device unless the person says, and what they say is kept.
    const once = card(gm).locator("[data-perf-at-once]");
    assert.match(await once.innerText(), /Auto \(\d\)[^]*This device: \d+ cores/);
    await once.locator("[data-perf-kernels]").selectOption("1");
    assert.equal(await gm.evaluate(() => localStorage.getItem("sse4.perf.kernels")), "1");
    await once.locator("[data-perf-threads]").selectOption("256");
    await once.getByText("Up to 1 background picture ").waitFor();
    await once.locator("[data-perf-vram]").selectOption("2");
    assert.deepEqual(await gm.evaluate(() => JSON.parse(localStorage.getItem("sse4.render.card"))), { threads: 256, memory_gb: 2 });
    await shot(gm, `perf-at-once-${vp}`);
    for (const s of ["threads", "vram", "kernels"]) await once.locator(`[data-perf-${s}]`).selectOption("0");
    assert.equal(await gm.evaluate(() => localStorage.getItem("sse4.perf.kernels") + localStorage.getItem("sse4.render.card")), "{}");

    // The report: copied, never sent.
    await card(gm).getByLabel("This device").fill(`test ${vp}`);
    await card(gm).locator("[data-perf-copy]").click();
    await gm.waitForFunction(() => /Copied|would not copy/.test(document.querySelector("[data-perf]")?.textContent ?? ""));
    const text = await gm.evaluate(() => navigator.clipboard.readText());
    const rep = JSON.parse(text);
    assert.equal(rep.schema, "sse.perf-report/1");
    assert.equal(rep.label, `test ${vp}`);
    assert.ok(rep.device.user_agent && rep.device.tier, "the device and its measured tier");
    assert.ok(rep.chunks.some((c) => c.id === "resolve"));
    assert.ok(!/kestrel|"seed"/i.test(text), "no universe in a report");

    if (vp === "phone") {
      const over = await gm.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(over <= 0, `phone overflows by ${over} px`);
      const box = await card(gm).boundingBox();
      assert.ok(box && box.x <= 1 && box.width >= viewport.width - 2, "a sheet along the foot on a phone");
    }

    // Remembered: a reload opens with it on, and the start-up calls are timed too.
    await gm.reload();
    await card(gm).waitFor();
    await gm.waitForSelector('[data-perf] [data-chunk="startup"]', { timeout: 30000 });
    // The start-up row shows as soon as the first start-up call is stamped; the first chart is stamped a few calls
    // later (App.svelte), so wait for it rather than reading the card the moment the row appears.
    await gm.waitForFunction(() => /Start-up: .*first chart/.test(document.querySelector("[data-perf]")?.textContent ?? ""), null, { timeout: 30000 }).catch(() => {});
    assert.match(await card(gm).innerText(), /Start-up: .*first chart/);

    if (vp === "desk") {
      await more(gm, /Night chart/);
      await gm.waitForFunction(() => document.documentElement.dataset.theme === "night-chart");
      const bg = await card(gm).evaluate((el) => getComputedStyle(el).backgroundColor);
      const raised = await gm.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--sse-ground-raised").trim());
      assert.ok(raised, "night tokens present");
      await shot(gm, "perf-night-desk");
      assert.notEqual(bg, "rgba(0, 0, 0, 0)", "the card has a ground");
    }

    // × switches it off, and it stays off.
    await card(gm).getByTitle("Switch the readout off").click();
    assert.equal(await card(gm).count(), 0);
    await gm.reload();
    await gm.waitForFunction(() => !!document.querySelector(".stage[data-screen]"), null, { timeout: 30000 });
    assert.equal(await card(gm).count(), 0, "off is remembered");
    assert.deepEqual(errors, []);
    await context.close();
  }
  // PF1b: players get the same switch, beside the theme, for their own devices.
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await context.newPage();
    const errors = collectErrors(p);
    await p.goto(base + "players.html");
    await p.locator("main.grid .area").first().waitFor({ timeout: 30000 });
    assert.equal(await card(p).count(), 0, "players: off by default");
    await seatMore(p);
    await p.locator("[data-perf-switch]").check();
    await card(p).waitFor();
    await p.waitForSelector('[data-perf] [data-chunk="drawing"]', { timeout: 20000 });
    await shot(p, "perf-players-phone");
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 0, `players phone overflows by ${over} px`);
    await card(p).getByTitle("Switch the readout off").click();
    await seatMore(p);
    assert.equal(await p.locator("[data-perf-switch]").isChecked(), false, "× and the switch agree");
    assert.deepEqual(errors, []);
    await context.close();
  }
  await browser.close();
  console.log("perf readout: off by default, chunks, ops, report, remembered, phone sheet, night chart, players: ok");
} finally {
  server.kill();
}
