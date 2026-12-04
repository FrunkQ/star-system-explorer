// Every shipped walk, played to its end on the real app by doing what each step asks (GW2), against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/walks.e2e.mjs [--screens <dir>] [walk ids...]
// A walk that cannot be finished on the build fails here, so no walk promises what the app does not do. The walk
// marks the control a step points at with data-walk-target; this test presses it, picks from it, types into it,
// drags it or right-clicks it, as the step's gesture says, then waits for the walk to move on by itself (a step with
// no done condition is moved on with Next).
import "./chart-first.mjs";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { pinClock } from "./nav.mjs";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const si = args.indexOf("--screens");
const screens = si >= 0 ? args.splice(si, 2)[1] : null;
const index = readFileSync(new URL("../../packages/shell/src/guide/walks.ts", import.meta.url), "utf8");
const all = [...index.matchAll(/documents\/walks\/([a-z0-9-]+)\.walk\.json/g)].map((m) => m[1]);
const only = args.length ? args : all;
const port = 9500 + Math.floor(Math.random() * 90);
const base = `http://localhost:${port}/`;
const server = spawn(process.execPath, ["scripts/serve.mjs", "packages/shell/dist", String(port)], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 400));

// On a phone too (GW6, after the live check of 3 Dec 2026): Playwright's click refuses a control that something covers,
// so a caption over its own target, or a control a phone keeps in More, fails here. Not yet on a phone: Build a world
// (a phone has no Undo: the stage's tools are hidden under 760 px and More has none) and Land on a world (the ruler
// covers the bodies low on the chart; thread "Fix phone chart taps and dark globes"). Add them once those land.
const PHONE = ["run-a-game", "plan-a-trip", "age-the-sun", "zoom-out", "grow-a-system", "build-a-ship", "ask-why", "send-a-postcard"];
const runs = [...only.map((id) => ({ id, phone: false })), ...only.filter((id) => PHONE.includes(id)).map((id) => ({ id, phone: true }))];

try {
  for (const { id, phone } of runs) {
    const walk = JSON.parse(readFileSync(new URL(`../../packages/shell/src/documents/walks/${id}.walk.json`, import.meta.url), "utf8"));
    const steps = walk.steps.filter((s) => !(s.needs ?? []).some((n) => n !== "sol") && (!s.size || (s.size === "phone") === phone));
    const browser = pinClock(await chromium.launch());
    const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
    const gm = await context.newPage();
    const errors = [];
    gm.on("pageerror", (e) => errors.push(e.message));
    gm.on("popup", (p) => void p.close());
    await gm.goto(`${base}?walk=${id}`);
    for (const [i, s] of steps.entries()) {
      await gm.waitForSelector(`[data-walk-step="${s.id}"]`, { timeout: 60000 }).catch(() => assert.fail(`${id}: never reached step ${s.id}`));
      if (screens) (mkdirSync(screens, { recursive: true }), await gm.waitForTimeout(600), await gm.screenshot({ path: `${screens}/${id}${phone ? "-phone" : ""}-${i + 1}.png` }));
      // Read together: a step done while it ran moves on by itself 450 ms later (data-walk-auto), so pressing Next then
      // would land on the step after it and skip that step (send-a-postcard skipped "postcard" 1 run in 3, 2 Dec 2026).
      const [phase, auto] = await gm.locator(".guide-walk").evaluate((e) => [e.getAttribute("data-walk-phase"), e.hasAttribute("data-walk-auto")]);
      if (phase !== "done" && s.target) {
        const t = gm.locator("[data-walk-target]").first();
        await t.waitFor({ timeout: 30000 }).catch(() => assert.fail(`${id}: step ${s.id} found no control on the page`));
        const tag = await t.evaluate((e) => (e.tagName === "INPUT" && !["text", "search", "number"].includes(e.type) ? "control" : e.tagName.toLowerCase()));
        const g = s.gesture ?? "press";
        if (tag === "select") {
          const n = await t.locator("option").count();
          await t.selectOption({ index: n - 1 });
          await t.click();
        } else if (tag === "textarea" || tag === "input") {
          await t.fill(tag === "textarea" ? "Why is the sky blue?" : "tarn");
          const send = gm.locator("form:has([data-walk-target]) button[type=submit]").first();
          if (await send.count()) await send.click();
        } else if (g === "drag") {
          const b = await t.boundingBox();
          const [dx, dy] = s.drag;
          await gm.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
          await gm.mouse.down();
          await gm.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 8 });
          await gm.mouse.up();
        } else await t.click({ button: g === "menu" ? "right" : "left" });
      }
      if (!s.done || (phase === "done" && !auto)) await gm.locator("[data-walk-next]").click();
    }
    await gm.waitForSelector('[data-walk-step="end"]', { timeout: 60000 }).catch(() => assert.fail(`${id}: the last step never finished`));
    if (screens) await gm.screenshot({ path: `${screens}/${id}${phone ? "-phone" : ""}-end.png` });
    await gm.locator("[data-walk-finish]").click();
    await gm.waitForSelector(".guide-walk", { state: "detached", timeout: 5000 }).catch(() => assert.fail(`${id}: Done did not end the walk`));
    assert.deepEqual(errors, [], `${id}: no page errors`);
    console.log(`walk ${id}${phone ? " (phone)" : ""}: ${steps.length} steps done`);
    await browser.close();
  }
  console.log("walks: every walk can be finished on the build");
} finally {
  server.kill();
}
