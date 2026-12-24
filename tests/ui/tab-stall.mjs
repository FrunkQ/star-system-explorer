// How long each press in True stops another tab from drawing, and what it built to do it. Not a check and not in any
// job: a speed is never a gate here. Run it on a machine with a graphics card, before and after a change to how True
// builds its shaders:
//   node tests/ui/tab-stall.mjs [--channel chrome] [--dist <folder>] [--only jupiter,ground] [--again]
//     [--prepared] [--missed <file.json>] [--out <file.json>] [--keep <pipelines.json>]
//
// All pages of a browser share its one graphics process, so a shader built there in line holds every tab. A second page
// counts its own frames while the first is pressed through True's levels; each step says the longest gap between frames
// in both, the pipelines built in line (they hold the graphics process) and in the background, the shaders' lines, and
// how many shaders over 250 lines had been neither prepared nor asked for before (`new_big`).
// `--again` walks the journey a second time in a fresh page, so what the browser's own store of shaders saves is seen;
// `--prepared` first waits, on the chart, until the page has prepared True ahead (renderer stage/warm.ts), as it does for
// someone who reads the chart for half a minute before pressing True;
// `--missed` writes the sources over 250 lines that were prepared, and those a step asked for that were not (a shader is
// ready only if its source is the same to the letter: compare the two to see which number or texture differs);
// `--keep` writes the twelve longest WebGPU pipelines, to be built by themselves.
import { writeFileSync } from "node:fs";
import { chromium, drive, serve } from "./harness.mjs";
import { go, level, view } from "./nav.mjs";

const argv = process.argv.slice(2);
const arg = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : null);
const only = arg("--only")?.split(",");
const server = await serve(arg("--dist") ?? undefined);

/** In the page before any script: count frames, and note every shader and pipeline the page asks for. */
const watch = () => {
  const w = (globalThis.__stall = { gaps: [], built: [], kept: [], last: performance.now(), seen: {}, prepared: {}, missed: {} });
  // The preparing worker runs this too, and tells the page which sources it built.
  const inWorker = typeof document === "undefined";
  const told = new BroadcastChannel("tab-stall");
  if (!inWorker) told.onmessage = (ev) => void (w.prepared[ev.data] = w.seen[ev.data] = true);
  /** Whether a shader of over 250 lines is asked for the first time. */
  const isNew = (text) => {
    if (w.seen[text] || lines(text) <= 250) return false;
    w.seen[text] = true;
    if (inWorker) told.postMessage(text);
    else w.missed[text] = true;
    return true;
  };
  const tick = () => {
    const t = performance.now();
    if (t - w.last > 50) w.gaps.push([Math.round(w.last), Math.round(t - w.last)]);
    w.last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const lines = (s) => s.split("\n").length;
  const D = globalThis.GPUDevice?.prototype;
  if (D) {
    const code = new WeakMap();
    const module = D.createShaderModule;
    D.createShaderModule = function (d) {
      const m = module.call(this, d);
      code.set(m, d.code);
      return m;
    };
    const text = (d) => [d.vertex, d.fragment, d.compute].map((s) => (s ? (code.get(s.module) ?? "") : "")).join("\n");
    const size = (d) => [d.vertex, d.fragment, d.compute].reduce((n, s) => n + (s ? lines(code.get(s.module) ?? "") : 0), 0);
    const keep = (d, n) => {
      if (!d.vertex) return;
      const stage = (s) => s && { ...s, module: code.get(s.module) };
      w.kept.push({ lines: n, d: { ...d, layout: "auto", vertex: stage(d.vertex), fragment: stage(d.fragment) } });
      w.kept.sort((a, b) => b.lines - a.lines).splice(12);
    };
    for (const kind of ["Render", "Compute"]) {
      const now = D[`create${kind}Pipeline`];
      D[`create${kind}Pipeline`] = function (d) {
        w.built.push({ at: performance.now(), how: "in line", label: d.label ?? "", lines: size(d), fresh: isNew(text(d)) });
        keep(d, size(d));
        return now.call(this, d);
      };
      const later = D[`create${kind}PipelineAsync`];
      D[`create${kind}PipelineAsync`] = function (d) {
        const e = { at: performance.now(), how: "background", label: d.label ?? "", lines: size(d), fresh: isNew(text(d)) };
        w.built.push(e);
        keep(d, e.lines);
        const p = later.call(this, d);
        p.then(() => (e.ms = Math.round(performance.now() - e.at)), () => (e.failed = true));
        return p;
      };
    }
  }
  const G = globalThis.WebGL2RenderingContext?.prototype;
  if (G) {
    const src = new WeakMap();
    const parts = new WeakMap();
    const wrap = (name, f) => {
      const was = G[name];
      G[name] = function (...a) {
        return f.call(this, was, a);
      };
    };
    wrap("shaderSource", function (was, a) {
      src.set(a[0], a[1]);
      return was.apply(this, a);
    });
    wrap("attachShader", function (was, a) {
      parts.set(a[0], `${parts.get(a[0]) ?? ""}\n${src.get(a[1]) ?? ""}`);
      return was.apply(this, a);
    });
    const open = new WeakMap();
    wrap("linkProgram", function (was, a) {
      const e = { at: performance.now(), how: "linked", label: "", lines: lines(parts.get(a[0]) ?? ""), fresh: isNew(parts.get(a[0]) ?? "") };
      open.set(a[0], e);
      w.built.push(e);
      return was.apply(this, a);
    });
    // Asking a program how its link went waits for it, unless it is asked only whether it is done.
    wrap("getProgramParameter", function (was, a) {
      const t = performance.now();
      const r = was.apply(this, a);
      const e = open.get(a[0]);
      if (e) {
        const ms = performance.now() - t;
        if (a[1] === 0x91b1) {
          if (r && e.ms === undefined) e.ms = Math.round(t - e.at);
        } else if (e.held === undefined) e.held = Math.round(ms);
      }
      return r;
    });
  }
};

const out = [];
const browser = await chromium.launch(arg("--channel") ? { channel: arg("--channel") } : {});
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(watch);
  await context.route(/warm-worker[^/]*\.js$/, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, body: `(${watch})();\n${await res.text()}` });
  });
  const other = await context.newPage();
  await other.goto(`${server.base}players.html`).catch(() => {});
  await other.setContent("<p>another tab</p>");
  const wrong = [];
  const fresh = async () => {
    const page = await context.newPage();
    page.on("pageerror", (e) => wrong.push(e.message));
    return page;
  };
  let app = await fresh();

  const quiet = async (most = 60000) => {
    // Until nothing has been built for 4 s and frames are coming in both pages, or `most`.
    for (const t = Date.now(); Date.now() - t < most; ) {
      await app.waitForTimeout(500);
      const idle = await app.evaluate(() => {
        const b = globalThis.__stall.built;
        const last = b.length ? b[b.length - 1].at + (b[b.length - 1].ms ?? 0) : 0;
        return performance.now() - last > 4000 && !b.some((e) => e.how === "background" && e.ms === undefined && !e.failed);
      });
      if (idle && Date.now() - t > 15000) return;
    }
  };
  const step = async (name, act) => {
    for (const p of [app, other]) await p.evaluate(() => globalThis.__stall && ((globalThis.__stall.gaps = []), (globalThis.__stall.built = []))).catch(() => {});
    const t = Date.now();
    let error;
    try {
      await act();
    } catch (e) {
      error = String(e).split("\n")[0];
    }
    const pressed = Date.now() - t;
    await quiet();
    const a = await app.evaluate(() => ({ gaps: globalThis.__stall.gaps, built: globalThis.__stall.built }));
    const b = await other.evaluate(() => globalThis.__stall);
    const most = (g) => g.reduce((m, [, ms]) => Math.max(m, ms), 0);
    const sum = (g) => g.reduce((m, [, ms]) => m + (ms > 100 ? ms : 0), 0);
    const inline = a.built.filter((e) => e.how !== "background");
    const row = { step: name, pressed_ms: pressed, other_longest_ms: most(b.gaps), other_stalled_ms: sum(b.gaps), app_longest_ms: most(a.gaps), app_stalled_ms: sum(a.gaps), in_line: inline.length, in_line_lines: inline.reduce((n, e) => n + e.lines, 0), background: a.built.length - inline.length, new_big: a.built.filter((e) => e.fresh).length, ...(error ? { error } : {}) };
    out.push({ ...row, built: a.built.sort((x, y) => y.lines - x.lines).slice(0, 12), other_gaps: b.gaps.filter(([, ms]) => ms > 100) });
    console.log(JSON.stringify(row));
  };
  const choose = async (name) => {
    await level(app, "system");
    const pin = app.locator(`[aria-roledescription='3D chart'] .pin[aria-label='${name}']`);
    await pin.waitFor({ state: "attached", timeout: 30000 });
    await drive(app, "select", { address: await pin.getAttribute("data-body") });
  };
  const steps = {
    open: async () => {
      await app.goto(server.base);
      await app.locator('[data-door="sol"]').click({ timeout: 30000 });
      await app.waitForFunction(() => document.querySelector(".place h1.title")?.textContent?.trim() === "The Solar System", null, { timeout: 60000 });
    },
    ...(argv.includes("--prepared") ? { prepare: () => app.waitForFunction(() => document.documentElement.dataset.truePrepared !== undefined, null, { timeout: 120000 }).then(async () => console.log("prepared:", await app.evaluate(() => document.documentElement.dataset.truePrepared))) } : {}),
    system: () => view(app, "View style", "True"),
    jupiter: () => choose("Jupiter"),
    "jupiter-globe": () => level(app, "world"),
    saturn: () => choose("Saturn"),
    earth: () => choose("Earth"),
    "earth-globe": () => level(app, "world"),
    ground: async () => {
      await level(app, "ground");
      await app.locator("[data-landmark-row^='peak']").first().click({ timeout: 60000 });
      await app.locator("[data-land]").click({ timeout: 30000 });
      await app.locator("[data-skip]").click({ timeout: 30000 });
      await app.waitForSelector("[data-surface][data-phase='down']", { timeout: 30000 });
      await view(app, "View style", "True").catch(() => {});
    },
    galaxy: async () => {
      await go(app, "galaxy");
      await view(app, "View style", "True").catch(() => {});
    },
    nearby: () => go(app, "cluster"),
    web: async () => {
      await go(app, "web");
      await view(app, "View style", "True").catch(() => {});
    },
  };
  const journey = async (tag = "") => {
    for (const [name, act] of Object.entries(steps)) if (!only || only.includes(name) || name === "open" || name === "prepare" || name === "system") await step(name + tag, act);
    if (arg("--keep") && !tag) writeFileSync(arg("--keep"), JSON.stringify(await app.evaluate(() => globalThis.__stall.kept)));
    if (arg("--missed") && !tag) writeFileSync(arg("--missed"), JSON.stringify(await app.evaluate(() => ({ prepared: Object.keys(globalThis.__stall.prepared), missed: Object.keys(globalThis.__stall.missed) }))));
    // Closing the page: what it was still building is waited for by every other page.
    await other.evaluate(() => void (globalThis.__stall.gaps = []));
    await app.close();
    await other.waitForTimeout(8000);
    const g = await other.evaluate(() => globalThis.__stall.gaps);
    const row = { step: `close${tag}`, other_longest_ms: g.reduce((m, [, ms]) => Math.max(m, ms), 0) };
    out.push(row);
    console.log(JSON.stringify(row));
  };
  await journey();
  if (argv.includes("--again")) {
    app = await fresh();
    await journey(" again");
  }
  if (wrong.length) console.log("page errors:", wrong.slice(0, 5));
} finally {
  if (arg("--out")) writeFileSync(arg("--out"), JSON.stringify(out, null, 1));
  await browser.close();
  server.kill();
}
