// V6 acceptance in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage:
//   node tests/ui/system3d.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// The GM's chart switches to 3D and draws on the GPU path; choosing Vault and
// opening its moons hands the camera to Vault's frame; zooming out hands back.
// A players' 3D screen draws too. With WebGL turned off, the same views fall
// back to Canvas 2D. (The pixel-stability proof is packages/renderer/test.)
import { keepGlobe } from "./chart-first.mjs";
import { view as pick } from "./nav.mjs";
import assert from "node:assert/strict";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
import { TRUE } from "./true.mjs";
keepGlobe();

const { screens, args, engines } = cli();
const server = await serve();
const base = server.base;
const shot = shooter(screens);
const VAULT = "u:kestrel/sys:1/body:4";

try {
  for (const name of engines) {
    const engine = { chromium, firefox, webkit }[name];
    for (const mode of ["gpu", "canvas"]) {
      // Canvas mode: the browser has no WebGL or WebGPU at all.
      const browser = await engine.launch(mode === "canvas" && name === "chromium" ? { args: ["--disable-webgl", "--disable-webgl2", "--disable-3d-apis", "--disable-gpu"] } : {});
      if (mode === "canvas" && name !== "chromium") {
        await browser.close();
        continue;
      }
      const errors = [];
      const gm = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      collectErrors(gm, errors, "gm");
      await startAt(gm, base);
      await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
      // CF1: the chart tips over from straight above into 3D, and up again before its page is back.
      await gm.evaluate(() => {
        window.tips = [];
        new MutationObserver((all) => all.forEach((m) => m.target.hasAttribute("data-tipping") && window.tips.push(1))).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-tipping"] });
      });
      await pick(gm, "View style", "3D");
      if (mode !== "canvas") {
        await gm.waitForFunction(() => window.tips.length > 0, null, { timeout: 15000 });
        await gm.evaluate(() => void (window.tips = []));
        await pick(gm, "View style", "Chart");
        await gm.locator("[aria-roledescription='3D chart']").waitFor({ state: "detached" });
        assert.ok(await gm.evaluate(() => window.tips.length > 0), "laid flat by the same camera");
        await pick(gm, "View style", "3D");
      }
      const view = gm.locator("[aria-roledescription='3D chart']");
      await view.waitFor();
      await gm.waitForFunction(() => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-tier"), null, { timeout: 20000 });
      const tier = await view.getAttribute("data-tier");
      if (mode === "canvas") assert.equal(tier, "canvas", "no GPU: Canvas 2D");
      // The picture's notes (how it is drawn) fold behind one "About this picture" press on every width (7 Dec 2026:
      // laid over the picture they buried System True on a desk); the press opens them as a panel and closes them.
      assert.equal(await view.locator(".note").evaluate((n) => getComputedStyle(n).display), "none", "desk: the notes start folded");
      const about = view.locator("[data-chart-notes-open]");
      await about.click();
      await view.locator(".note.open").waitFor();
      const note = await view.locator(".note").innerText();
      assert.match(note, /Drawn with/);
      // "Keep open on every picture" is this device's choice, kept with the other conveniences.
      await view.locator("[data-picture-notes-keep]").check();
      assert.equal(await gm.evaluate(() => localStorage.getItem("sse4.picture.notes")), "always");
      await view.locator("[data-picture-notes-keep]").uncheck();
      await about.click();
      assert.equal(await view.locator(".note.open").count(), 0, "desk: About this picture closes them again");
      // Every planet of the star's frame has a pin; moons do not.
      const pins = () => view.locator("[data-body]").evaluateAll((b) => b.map((x) => x.getAttribute("data-body")));
      assert.ok(!(await pins()).some((a) => a.split("/").length > 3), "no moons in the star's frame");
      assert.equal((await pins()).length, 6, "the star and five planets");
      await shot(gm, `v6-gm-3d-${mode}`);
      // A click on Vault flies in to its close-up: the camera rushes at it and hands over to its frame, with its moons.
      await view.locator(`[data-body='${VAULT}']`).click();
      await gm.waitForFunction((v) => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-frame") === v, VAULT);
      await gm.waitForTimeout(900); // the camera eases back out to show the moons
      assert.deepEqual((await pins()).sort(), [VAULT, `${VAULT}/body:0`, `${VAULT}/body:1`, `${VAULT}/body:2`]);
      await shot(gm, `v6-gm-3d-vault-${mode}`);
      // FC1: the framing steps for Vault on the place line, the one in view marked; Alone comes closer, With Kestrel's
      // star goes back to the star's frame looking at Vault; pressing Vault itself steps the same ladder.
      const strip = gm.locator("[data-frame-steps]");
      await strip.waitFor();
      assert.deepEqual(await strip.locator("[data-frame-step]").evaluateAll((b) => b.map((x) => x.getAttribute("data-frame-step"))), ["moons", "alone", "parent"]);
      assert.equal(await strip.locator("[aria-pressed='true']").getAttribute("data-frame-step"), "moons");
      const d26 = Number(await view.getAttribute("data-dist"));
      await strip.locator("[data-frame-step='alone']").click();
      await gm.waitForFunction(() => document.querySelector("[data-frame-steps] [aria-pressed='true']")?.getAttribute("data-frame-step") === "alone");
      await gm.waitForFunction(() => !document.querySelector("[aria-roledescription='3D chart']")?.hasAttribute("data-flying"));
      assert.ok(Number(await view.getAttribute("data-dist")) < d26, "alone is closer than with moons");
      await view.locator(`[data-body='${VAULT}']`).click();
      await gm.waitForFunction(() => document.querySelector("[data-frame-steps] [aria-pressed='true']")?.getAttribute("data-frame-step") === "parent");
      await gm.waitForFunction((v) => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-frame") !== v, VAULT);
      await gm.waitForFunction(() => !document.querySelector("[aria-roledescription='3D chart']")?.hasAttribute("data-flying"));
      await view.locator(`[data-body='${VAULT}']`).click();
      await gm.waitForFunction((v) => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-frame") === v, VAULT);
      await gm.waitForFunction(() => !document.querySelector("[aria-roledescription='3D chart']")?.hasAttribute("data-flying"));
      // Zooming out past the frame's reach hands back to the star's frame.
      for (let i = 0; i < 12 && (await view.getAttribute("data-frame")) === VAULT; i++) await view.getByRole("button", { name: "Zoom out" }).click();
      assert.notEqual(await view.getAttribute("data-frame"), VAULT, "zoom out hands back");
      // UR6: the wheel over a world goes on into its own frame, the world under the hand, and back out to the star's.
      if (mode === "gpu") {
        const on = async () => { const b = await view.locator(`[data-body='${VAULT}']`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
        await gm.waitForFunction(() => !document.querySelector("[aria-roledescription='3D chart']")?.hasAttribute("data-flying"));
        await gm.mouse.move(...(await on()));
        for (let i = 0; i < 60 && (await view.getAttribute("data-frame")) !== VAULT; i++) (await gm.mouse.wheel(0, -120), await gm.waitForTimeout(60));
        assert.equal(await view.getAttribute("data-frame"), VAULT, "the wheel goes on to the world under the hand");
        assert.ok((await pins()).includes(`${VAULT}/body:0`), "with its moons round it");
        await shot(gm, "ur6-wheel-in-to-vault");
        for (let i = 0; i < 60 && (await view.getAttribute("data-frame")) === VAULT; i++) (await gm.mouse.wheel(0, 120), await gm.waitForTimeout(60));
        assert.notEqual(await view.getAttribute("data-frame"), VAULT, "and back out to the star's frame");
      }
      // Keyboard: arrows turn the camera, so a pin moves.
      const before = await view.locator(`[data-body='${VAULT}']`).getAttribute("data-x");
      await view.focus();
      await gm.keyboard.press("ArrowLeft");
      await gm.waitForFunction((b) => document.querySelector(`[aria-roledescription='3D chart'] [data-body='${"u:kestrel/sys:1/body:4"}']`)?.getAttribute("data-x") !== b, before);
      // With nothing focused (the page just opened, or focus left with a press on the bar) the arrows still turn it
      // (real-GPU shoot, 1 Dec: they did nothing until the picture was clicked).
      await gm.evaluate(() => document.activeElement?.blur?.());
      const unfocused = await view.locator(`[data-body='${VAULT}']`).getAttribute("data-x");
      await gm.keyboard.press("ArrowLeft");
      await gm.waitForFunction((b) => document.querySelector(`[aria-roledescription='3D chart'] [data-body='${"u:kestrel/sys:1/body:4"}']`)?.getAttribute("data-x") !== b, unfocused);
      if (TRUE) {
        // True (V10a), one press from the chart: the same frame against space with the star in its own colour. The test
        // drive's worlds have no surface atlas, so they are drawn plain and the note says why; the canvas tier says True
        // needs a GPU.
        await pick(gm, "View style", "True");
        // True's notes (the star, the clock, the bands) are read where they live: behind About this picture.
        await about.click();
        await view.locator(".note.open").waitFor();
        await gm.waitForFunction(() => /no surface|needs a GPU/.test(document.querySelector("[aria-roledescription='3D chart'] [data-true-note]")?.textContent ?? ""), null, { timeout: 60000 });
        assert.equal(await view.getAttribute("data-look"), tier === "gpu" ? "true" : "plain", "True draws on the GPU tier; a device without one keeps the plain look");
        // The living star (V10c): on the GPU tier the star is the kernel's, turning on its own clock.
        if (tier === "gpu") {
          // VP4 part 2b: True is placed and governed by the system-true recipe (tier|level|rest|frames on the canvas).
          await gm.waitForFunction(() => /^(gpu-high|gpu-basic|gpu-ultra)\|\d+\|/.test(document.querySelector("[aria-roledescription='3D chart'] canvas.gpu")?.getAttribute("data-quality") ?? ""), null, { timeout: 30000 });
          const live = view.locator("[data-star-live]");
          await live.waitFor({ timeout: 30000 });
          // CLK1: everything moves on the campaign's clock. Stopped, the star stands still and the note says so; played
          // (a day a second), it turns on its own spin, and stopped again it holds.
          const turn0 = await live.getAttribute("data-star-turn");
          assert.match(await view.locator("[data-clock-rate]").innerText(), /clock is stopped, so the picture is still/);
          await gm.waitForTimeout(600);
          assert.equal(await live.getAttribute("data-star-turn"), turn0, "a stopped clock is a still picture");
          await gm.locator('button[aria-label="Play"]').click();
          await gm.waitForFunction((t) => document.querySelector("[data-star-live]")?.getAttribute("data-star-turn") !== t, turn0, { timeout: 10000 });
          assert.match(await view.locator("[data-clock-rate]").innerText(), /on the campaign's clock, a day a second/);
          // CLK4: the picture time held stands the playing picture still; each step moves it on by exactly that much, and
          // a step of nothing draws the same moment again (frame-exact capture for the Grand Zoom and films).
          const turnAt = () => live.getAttribute("data-star-turn");
          await gm.evaluate(() => globalThis.ssePictureTime.hold());
          await gm.evaluate(() => globalThis.ssePictureTime.step(0));
          const held0 = await turnAt();
          await gm.waitForTimeout(600);
          assert.equal(await turnAt(), held0, "held, a playing picture stands still");
          await gm.evaluate(() => globalThis.ssePictureTime.step(1000));
          await gm.waitForFunction((t) => document.querySelector("[data-star-live]")?.getAttribute("data-star-turn") !== t, held0, { timeout: 10000 });
          const held1 = await turnAt();
          await gm.evaluate(() => globalThis.ssePictureTime.step(0));
          await gm.waitForTimeout(300);
          assert.equal(await turnAt(), held1, "a step of nothing draws the same moment");
          await gm.evaluate(() => globalThis.ssePictureTime.release());
          await gm.waitForFunction((t) => document.querySelector("[data-star-live]")?.getAttribute("data-star-turn") !== t, held1, { timeout: 10000 });
          await gm.getByRole("button", { name: "Pause", exact: true }).click();
          // SG1 to SG3: the star's glow is the eye's glare, said beside the view, and its flares and ejections are named.
          assert.match(await live.innerText(), /glare/, "the glow says what it is");
          assert.match(await live.innerText(), /flare/, "the flares are named");
          await shot(gm, `sg-true-star-${mode}`);
          // Bands through True (rule 12, one set of controls): X-ray draws the corona, Infrared each body's own heat, and
          // Radio each body as one brightness from its own light there (LN2's whole-body floor), the line saying so.
          for (const [b, id] of [["X-ray", "xray"], ["Infrared", "infrared"], ["Radio", "whole"]]) {
            await pick(gm, "Lens", b);
            await gm.waitForFunction((x) => document.querySelector("[aria-roledescription='3D chart'] [data-true-band]")?.getAttribute("data-true-band") === x, id, { timeout: 20000 });
          }
          assert.equal(await gm.locator("[data-frame-chips]").first().getAttribute("data-lens-step"), "whole-body", "the controls say Radio is drawn whole-body");
          await shot(gm, `ln2-gm-true-radio-${mode}`);
          await shot(gm, `v10d-gm-true-infrared-${mode}`);
          // The camera (9 Dec 2026): compensation a stop up and back, True's alone like the Lens; auto's shutter from the meter.
          // The camera bar's click-stop dials (CB1): turned a stop at a time with the arrow keys, as a hand would.
          const dial = async (hook, i) => {
            const bar = gm.locator("[data-camera-bar]").first();
            if (!(await bar.locator(`[data-dial="${hook}"]`).count())) await bar.locator("[data-bar-more]").click();
            const d = bar.locator(`[data-dial="${hook}"]`);
            const at = Number(await d.getAttribute("data-dial-at"));
            await d.locator("[role=slider]").focus();
            for (let k = 0; k < Math.abs(i - at); k++) await gm.keyboard.press(i > at ? "ArrowRight" : "ArrowLeft");
          };
          await dial("comp", 21);
          await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-ev") === "1");
          assert.equal(await gm.locator("[data-frame-chips]").first().getAttribute("data-camera"), "auto");
          await dial("comp", 18);
          await gm.waitForFunction(() => document.querySelector("[data-frame-chips]")?.getAttribute("data-ev") === "0");
          await pick(gm, "Lens", "Visible");
          await gm.waitForFunction(() => !document.querySelector("[aria-roledescription='3D chart'] [data-true-band]"));
        }
        await shot(gm, `v10a-gm-true-${mode}`);
      }
      // Scale and HUD (Alex, 23 Nov): Real puts distances and sizes in proportion; the HUD opens on in True with the
      // names alone (Alex, 22 Dec 2026), and Names and lines brings the orbit lines.
      assert.equal(await view.getAttribute("data-hud"), "on");
      if (!TRUE) await about.click();
      await pick(gm, "Scale", "Real");
      await gm.waitForFunction(() => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-scale") === "real");
      assert.match(await view.locator(".note").innerText(), /Real scale/);
      await about.click();
      assert.equal(await view.locator(".note.open").count(), 0);
      await pick(gm, "HUD", "Names and lines");
      await gm.waitForFunction(() => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-hud") === "on");
      await shot(gm, `v10b-gm-real-hud-${mode}`);
      // Every body takes a click (Alex, 24 Nov: only two did): the pointer picks the nearest body, so pins that overlap
      // at Real scale no longer hide the worlds beneath them. Checked on each pin clear of its neighbours by 6 px.
      // A click also flies in to the body's close-up (Alex, 24 Nov); "‹ Sun" comes back out before the next one.
      // The fly-in has finished (the chart says data-flying while it is under way) and the camera's distance then holds
      // still for a few polls. A loaded runner can go longer than 600 ms between frames, so the camera holding still
      // alone once passed mid-flight and the next click landed on pins that were still moving.
      const settled = () => gm.waitForFunction(() => {
        const v = document.querySelector("[aria-roledescription='3D chart']");
        const w0 = /** @type {any} */ (window);
        if (v?.hasAttribute("data-flying")) return (w0.__distWas = null), false;
        const d = v?.getAttribute("data-dist");
        const w = /** @type {any} */ (window);
        if (w.__distWas !== d) { w.__distWas = d; w.__distSame = 0; return false; }
        return ++w.__distSame >= 6;
      }, null, { timeout: 20000, polling: 100 });
      await settled();
      const pinsNow = () => view.locator(".pin").evaluateAll((ps) => ps.flatMap((e) => { const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return document.elementFromPoint(x, y)?.closest("[data-camera-bar]") ? [] : [{ id: e.dataset.body, x, y }]; /* a pin under the camera bar cannot be pressed by anyone */ }));
      const ids = (await pinsNow()).map((q) => q.id);
      let clicked = 0;
      for (const id of ids) {
        const pinsAt = await pinsNow();
        const q = pinsAt.find((x) => x.id === id);
        if (!q || pinsAt.some((o) => o.id !== q.id && Math.hypot(o.x - q.x, o.y - q.y) < 6)) continue;
        await gm.mouse.click(q.x, q.y);
        await gm.waitForFunction((id) => document.querySelector("[aria-roledescription='3D chart'] .pin.sel")?.getAttribute("data-body") === id, q.id, { timeout: 15000 });
        await settled(); // the fly-in to its close-up
        clicked++;
        // FC1: the star leads with its own close-up (the framing ladder); a second press steps out to the whole system.
        if (clicked === 1 && (await view.getAttribute("data-frame")) === id && !(await view.locator(".bar button").filter({ hasText: /^‹ / }).count())) {
          await gm.mouse.click(q.x, q.y);
          await settled();
        }
        const back = view.locator(".crumb button, button").filter({ hasText: /^‹ / }).first();
        if (await back.isVisible().catch(() => false)) {
          if (clicked === 1) await shot(gm, `close-up-${mode}`);
          await back.click();
          await settled();
        }
      }
      assert.ok(clicked >= 3, `bodies clicked: ${clicked}`);
      await pick(gm, "Scale", "Readable");
      // Close-up (Alex, 25 Nov): in True the camera comes down to a grazing orbit over a world (Readable draws it 0.55
      // across), and the HUD's switch leaves the camera where it is.
      if (TRUE && tier === "gpu") {
        await view.locator(`[data-body='${VAULT}']`).click();
        await gm.waitForFunction((v) => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-frame") === v, VAULT);
        await gm.waitForTimeout(1100);
        const d0 = await view.getAttribute("data-dist");
        await pick(gm, "HUD", "Off");
        await gm.waitForFunction(() => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-hud") === "off");
        assert.equal(await view.getAttribute("data-dist"), d0, "HUD off keeps the camera");
        for (let i = 0; i < 45; i++) await view.getByRole("button", { name: "Zoom in" }).click();
        const low = Number(await view.getAttribute("data-dist"));
        assert.ok(low > 0.55 && low < 0.552, `down to a grazing orbit: ${low}`);
        await shot(gm, `close-up-graze-${mode}`);
        // PC2: the close-up's camera goes on a bookmark, and the bookmark brings the same camera back.
        const keptAt = Number(await view.getAttribute("data-dist"));
        await gm.getByRole("button", { name: "Keep a postcard" }).click();
        const marks = gm.locator("[data-bookmarks-list]");
        await marks.locator("[data-bookmark-add]").click();
        await marks.locator("[data-bookmark-name]").press("Enter");
        await gm.keyboard.press("Escape");
        await pick(gm, "HUD", "Names and lines");
        await view.locator(".crumb button, button").filter({ hasText: /^‹ / }).first().click();
        await settled();
        assert.ok(Number(await view.getAttribute("data-dist")) > 1, "out of the close-up");
        await gm.getByRole("button", { name: "Keep a postcard" }).click();
        await marks.locator("[data-bookmark-go]").last().click();
        await gm.waitForFunction((d) => Math.abs(Number(document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-dist")) - d) < 1e-3, keptAt, { timeout: 15000 });
        await shot(gm, `pc2-bookmark-camera-${mode}`);
        await gm.keyboard.press("Escape");
        await pick(gm, "HUD", "Names and lines"); // the bookmark brought back its view too, made with the HUD off
        await view.locator(".crumb button, button").filter({ hasText: /^‹ / }).first().click();
      }
      await pick(gm, "View style", "3D");
      await pick(gm, "View style", "Chart");
      // HUD on the flat chart too (one set of controls, Alex 23 Nov): off leaves the bodies and belts without the
      // scale rings, orbit lines and names; on brings them back.
      const flat = gm.locator("svg[aria-label^='System chart of']");
      await flat.locator("[data-scale-rings]").waitFor();
      const named = await flat.locator("text.name").count();
      assert.ok(named > 0);
      await pick(gm, "HUD", "Off");
      await flat.locator("[data-scale-rings]").waitFor({ state: "detached" });
      assert.equal(await flat.locator("text.name").count(), 0, "HUD off: no names");
      assert.ok((await flat.locator("[data-address]").count()) > 0, "the bodies stay");
      if (mode === "gpu") await shot(gm, `hud-off-chart-${name}`);
      await pick(gm, "HUD", "Names and lines");
      await flat.locator("[data-scale-rings]").waitFor();
      assert.equal(await flat.locator("text.name").count(), named);

      // On a phone the chart's notes never cover a world (3 Dec 2026: in True they ran to most of the chart and a tap
      // meant for Mars hit them): folded behind one Notes button, they open as a panel and close again, and every
      // world's pin takes its own tap.
      if (mode === "gpu") {
        const ph = await browser.newPage({ viewport: { width: 390, height: 844 } });
        collectErrors(ph, errors, "phone");
        await startAt(ph, base);
        await ph.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
        await pick(ph, "View style", "3D");
        const pv3 = ph.locator("[aria-roledescription='3D chart']");
        await pv3.locator("[data-body]").first().waitFor({ timeout: 20000 });
        const pe = await pv3.locator(".note").evaluate((n) => [getComputedStyle(n).display, getComputedStyle(n).pointerEvents]);
        assert.deepEqual(pe, ["none", "none"], "phone: the notes are folded and take no taps");
        const covered = await pv3.locator("[data-body]").evaluateAll((pins) =>
          pins.filter((p) => {
            const r = p.getBoundingClientRect();
            const x = r.left + r.width / 2, y = r.top + r.height / 2;
            if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
            return !p.contains(document.elementFromPoint(x, y));
          }).map((p) => p.getAttribute("data-body")));
        assert.deepEqual(covered, [], "phone: every pin on screen takes its own tap");
        const notesBtn = pv3.locator("[data-chart-notes-open]");
        await notesBtn.click();
        await pv3.locator(".note.open").waitFor();
        assert.match(await pv3.locator(".note").innerText(), /log scale/);
        await shot(ph, `v6-phone-notes-${name}`);
        await notesBtn.click();
        assert.equal(await pv3.locator(".note.open").count(), 0, "phone: Notes closes again");
        await ph.close();
      }

      // A players' 3D screen.
      const pl = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      collectErrors(pl, errors, "players");
      await pl.goto(`${base}players.html?screen=players.bridge-3d.screen.json`);
      const pv = pl.locator("[aria-roledescription='3D chart']");
      await pv.waitFor({ timeout: 20000 });
      await pl.waitForFunction(() => document.querySelector("[aria-roledescription='3D chart']")?.getAttribute("data-tier"), null, { timeout: 20000 });
      const ptier = await pv.getAttribute("data-tier");
      await pv.locator("[data-chart-notes-open]").click();
      await pv.locator(".note.open").waitFor();
      const pnote = await pv.locator(".note").innerText();
      assert.match(pnote, /spread for display/);
      await shot(pl, `v6-players-3d-${mode}`);
      // PC2 part 2: a postcard of the system view draws its front live, in True from its camera (off screen, the
      // same view), and says how it was made on its back.
      if (TRUE && mode === "gpu" && name === "chromium") {
        const card = { schema: "sse.postcard/1", id: "pc-vault", name: "Vault up close",
          bookmark: { schema: "sse.bookmark/2", id: "b-vault", name: "Vault up close", scope: "u:kestrel/sys:1", at_yr: 4.6e9, instrument: "sse.workspace.gm", view: { style: "true", seen: "free" }, selected: VAULT,
            pose: { about: VAULT, eye_dir: [0.6, -0.5, 0.62], eye_m: 2.4e8, up: [0, 0, 1], fov_deg: 45, exposure: { mode: "long", ev: 0 }, keep: [0, 0, 1, 1] } },
          world: { how: "address", root: "u:kestrel", packs: [], made_with: "0.1.0" }, credit: ["Test"] };
        const b64 = Buffer.from(JSON.stringify(card)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        const pc = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        collectErrors(pc, errors, "postcard");
        await pc.goto(`${base}#postcard=${b64}`);
        await pc.locator("[data-postcard-drawn]").waitFor({ timeout: 90000 });
        const lit = await pc.locator("[data-postcard-drawn]").evaluate((c) => {
          const g = c.getContext("2d");
          return [...g.getImageData(c.width / 2, c.height / 2, 1, 1).data];
        });
        assert.ok(lit[0] + lit[1] + lit[2] > 60, `Vault fills the middle of the front: ${lit}`);
        await shot(pc, "pc2-postcard-front");
        await pc.locator("[data-postcard-turn]").first().click();
        assert.match(await pc.locator("[data-postcard-back]").innerText(), /The system view in True from the postcard's camera/);
        await pc.close();
      }
      assert.deepEqual(errors, []);
      console.log(`V6 ${name} ${mode}: GM tier ${tier} (${note.replace(/\s+/g, " ").match(/Drawn with [^.]*/)?.[0]}); players tier ${ptier}; Vault frame handover and back`);
      await browser.close();
    }
  }
  console.log("PASS");
} finally {
  server.kill();
}
