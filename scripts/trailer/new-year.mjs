// New Year still: Earth at 2027-01-01 00:00 UTC in SSE4's True, with the Liberator in a real orbit. Not part of the repo.
//   node new-year.mjs --repo DIR --out DIR --shots SHOTS.json [--only a,b] [--size 1920x1080] [--dpr 1] [--gpu] [--wait 60]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
const arg = (n, or) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : or);
const gpu = process.argv.includes("--gpu");
const repo = resolve(arg("repo", ".")), out = resolve(arg("out")), shotsFile = resolve(arg("shots")), only = arg("only")?.split(",");
const [W, H] = arg("size", "1920x1080").split("x").map(Number), dpr = Number(arg("dpr", "1")), wait = Number(arg("wait", gpu ? "60" : "120")) * 1000;
const pack = resolve(arg("pack", "store-packs/blakes-7/pack.json"));
process.chdir(repo);
const T = (p) => import(pathToFileURL(join(repo, p)).href);
const { chromium, serve, settled, startAt, collectErrors } = await T("tests/ui/harness.mjs");
const { desk, go, more, pinClock, kernelAsk } = await T("tests/ui/nav.mjs");
mkdirSync(out, { recursive: true });
const shots = Object.entries(JSON.parse(readFileSync(shotsFile, "utf8"))).filter(([n]) => !only || only.includes(n));

const PRESENT = 435494880000000000n, MIDNIGHT = 852033669; // 1 Jan 2027 00:00:00 UTC, TT seconds from J2000
const RE = 6371e3, D = Math.PI / 180, EPS = 23.4366 * D;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), mul = (a, k) => a.map((x) => x * k), add = (a, b) => a.map((x, i) => x + b[i]);
const unit = (a) => mul(a, 1 / len(a)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// Equatorial to ecliptic: y' = y cos e + z sin e, z' = -y sin e + z cos e.
const ecl = ([x, y, z]) => [x, y * Math.cos(EPS) + z * Math.sin(EPS), -y * Math.sin(EPS) + z * Math.cos(EPS)];
const NORTH = ecl([0, 0, 1]);
const GMST = 100.42; // degrees at 1 Jan 2027 00:00 UTC
const over = (lat, lon) => ecl([Math.cos(lat * D) * Math.cos((lon + GMST) * D), Math.cos(lat * D) * Math.sin((lon + GMST) * D), Math.sin(lat * D)]);
const toward = (from, to, deg) => { const u = unit(from), s = unit(add(to, mul(u, -dot(to, u)))); return add(mul(u, Math.cos(deg * D)), mul(s, Math.sin(deg * D))); };

const server = await serve();
const browser = pinClock(await chromium.launch(gpu ? { channel: "chrome", headless: false, args: ["--force_high_performance_gpu", "--use-webgpu-power-preference=default-high-performance", "--enable-unsafe-webgpu", `--window-size=${W + 40},${H + 160}`] } : {}), Date.UTC(2026, 11, 31, 22, 0, 0));
try {
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr })).newPage();
  const workers = [];
  page.on("worker", (w) => workers.push(w));
  const errors = collectErrors(page);
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...rest) {
      if (typeof m?.request === "string" && m.request.includes('"ships_at"')) globalThis.shipsAsked = m.request;
      // The orbit the Add form writes for a craft put there by hand, given its tilt and place on it (the form asks only its height).
      if (typeof m?.request === "string" && m.request.includes("put there by hand") && globalThis.orbits?.length) {
        // Each craft's own address (ship:1, station:1), numbered in the order they are added; the message goes to two workers.
        const key = m.request.match(/\/((?:ship|station|craft|construct|\w+):\d+)"/)?.[1] ?? "?", seen = (globalThis.orbitKeys ??= []);
        if (!seen.includes(key)) seen.push(key);
        const o = globalThis.orbits[seen.indexOf(key)];
        const was = m.request;
        m = { ...m, request: was.replace(/"elements":\s*\{[^}]*\}/, (e) => {
          const epoch = BigInt(e.match(/"epoch_s":\s*(-?\d+)/)[1]);
          const mid = BigInt(o.midnight), dt = Number((epoch > 10n ** 15n ? mid : mid - 435494880000000000n) - epoch);
          return `"elements":{"a_m":${o.a_m},"e":0,"i_deg":${o.i},"node_deg":${o.node},"peri_deg":0,"m0_deg":${o.u},"epoch_s":${epoch + BigInt(dt)}}`;
        }) };
        globalThis.orbitSent = m.request;
      }
      return send.call(this, m, ...rest);
    };
  });
  await startAt(page, server.base, "sol", { timeout: 60000 });
  await page.waitForFunction(() => /sys:/.test(decodeURIComponent(location.href)), null, { timeout: 60000 });
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await go(page, "system");
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  await od.getByLabel("File", { exact: true }).setInputFiles(pack);
  await od.locator("[data-pack-check]").waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 120000 });
  await od.getByRole("button", { name: "Close", exact: true }).click();
  console.log("pack added");
  const drive = async (command, args) => {
    const r = await page.evaluate(([x, y]) => window.sse.drive(x, y), [command, args]);
    if (r.status !== "done") throw new Error(`${command}: ${JSON.stringify(r)}`);
    return r;
  };
  await desk(page, "Edit");
  const scope = decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)[0], earth = `${scope}/body:earth`;
  await drive("credit", { on: false }).catch((e) => console.log(String(e)));
  const SUN = [Math.cos(279.948 * D), Math.sin(279.948 * D), 0], orbits = [];
  const plans = [];
  for (const [name, s] of shots) {
    const d = s.d_re * RE;
    // Either over a place, or by how far the Sun stands clear of Earth's edge (gap_deg) on a bearing from the midnight point.
    const mid = mul(SUN, -1), mE = unit(cross(NORTH, mid)), mN = unit(cross(mid, mE)), b = (s.bearing_deg ?? 90) * D, away = (Math.asin(1 / s.d_re) / D + (s.gap_deg ?? 0)) * D;
    const C = mul(s.over ? over(...s.over) : add(mul(mid, Math.cos(away)), mul(add(mul(mN, Math.cos(b)), mul(mE, Math.sin(b))), Math.sin(away))), d), down = unit(mul(C, -1));
    const sunFromCentre = Math.acos(dot(down, SUN)) / D, rim = Math.asin(1 / s.d_re) / D;
    const fwd = toward(down, SUN, s.aim_deg ?? rim); // degrees from Earth's centre toward the Sun
    const side = s.aim_side_deg ? add(mul(fwd, Math.cos(s.aim_side_deg * D)), mul(unit(cross(fwd, SUN)), Math.sin(s.aim_side_deg * D))) : fwd;
    const f = unit(side), base = s.up === "sun" ? SUN : s.up === "limb" ? mul(down, -1) : NORTH;
    let right = unit(cross(f, base)), up = cross(right, f);
    if (s.roll_deg) { const c = Math.cos(s.roll_deg * D), q = Math.sin(s.roll_deg * D); [right, up] = [add(mul(right, c), mul(up, q)), add(mul(up, c), mul(right, -q))]; }
    const tan = Math.tan((s.fov_deg / 2) * D), list = s.no_ship ? [] : (s.ships ?? [s.ship ?? { x: 0.4, y: 0.3, km: 5 }]);
    // Directions said from the camera: right, up, ahead.
    const cam = ([r, u, a]) => unit(add(add(mul(right, r), mul(up, u)), mul(f, a)));
    console.log(`${name}: Sun ${sunFromCentre.toFixed(2)} deg from Earth's centre, rim at ${rim.toFixed(2)}, camera over ${(Math.asin(dot(unit(C), NORTH)) / D).toFixed(1)} N, ${((Math.atan2(dot(C, ecl([0, 1, 0])), dot(C, [1, 0, 0])) / D - GMST + 540) % 360 - 180).toFixed(1)} E`);
    const placed = list.map((put) => {
      const P = add(C, mul(unit(add(f, add(mul(right, put.x * tan * (W / H)), mul(up, put.y * tan)))), put.km * 1000));
      const e = unit(cross(NORTH, P)), n = unit(cross(P, e)), h = (put.course_deg ?? 70) * D;
      // A wheel that turns keeps its axle on its orbit's pole, so `pole` picks the orbit whose pole leans nearest that way.
      const v = put.pole ? unit(cross(cam(put.pole), P)) : add(mul(e, Math.sin(h)), mul(n, Math.cos(h))), k = unit(cross(P, v));
      const i = Math.acos(k[2]), node = Math.atan2(k[0], -k[1]), nv = [Math.cos(node), Math.sin(node), 0];
      const u = Math.atan2(dot(P, cross(k, nv)), dot(P, nv));
      orbits.push({ a_m: len(P), i: i / D, node: ((node / D) + 360) % 360, u: ((u / D) + 360) % 360, midnight: String(PRESENT + BigInt(MIDNIGHT)) });
      let heading = null;
      if (put.nose) { const x = cam(put.nose), t = cam(put.top ?? [0, 1, 0]); heading = { of: "sky", x, y: unit(cross(t, x)) }; }
      return { put, P, heading };
    });
    plans.push({ name, s, placed, C, d, f, up, sunFromCentre, rim });
  }
  await page.evaluate((o) => (globalThis.orbits = o), orbits);
  const flown = plans.flatMap((p) => p.placed);
  for (const [i, { put }] of flown.entries()) {
    await drive("add_construct", { at: earth });
    const form = page.locator("[data-add-construct]");
    await form.locator(`[data-construct-design="${put.design ?? "fan.blakes-7.liberator"}"]`).click({ timeout: 90000 });
    await form.locator("[data-construct-name]").fill(put.name ?? "Liberator");
    if (await form.locator("[data-construct-ground]").isChecked()) await form.locator("[data-construct-ground]").uncheck();
    await form.locator("[data-construct-height]").fill(String(6000 + 500 * i));
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 45000 }).catch(async (e) => { console.log("form says:", (await form.innerText()).slice(-1800)); await page.screenshot({ path: join(out, "form.png") }); throw e; });
  }
  await page.waitForFunction((s) => globalThis.shipsAsked?.includes(`"${s}"`), scope, { timeout: 90000 });
  await page.waitForTimeout(2500);
  console.log("orbits given to", await page.evaluate(() => globalThis.orbitKeys?.join()));
  const nowT = BigInt((await page.evaluate(() => globalThis.shipsAsked)).match(/"at_s":\s*(\d+)/)[1]);
  console.log("campaign now, s before midnight", Number(PRESENT + BigInt(MIDNIGHT) - nowT));
  let own, ships;
  for (const w of workers.filter((x) => /kernel/.test(x.url()))) {
    ships = await kernelAsk([w], { op: "ships_at", system: scope, at_s: nowT });
    if (ships.ships?.length) { own = [w]; break; }
  }
  const keys = await page.evaluate(() => globalThis.orbitKeys ?? []), crafts = ships.ships.map((x) => x.construct).sort((a, b) => keys.indexOf(a.split('/').pop()) - keys.indexOf(b.split('/').pop())), midnight = PRESENT + BigInt(MIDNIGHT);
  const at = async (t, ship) => (await kernelAsk(own, { op: "ships_at", system: scope, at_s: t })).ships.find((s) => s.construct === ship);
  const s0 = await at(midnight, crafts[0]);
  console.log("ships", crafts.join(), JSON.stringify(s0).slice(0, 700));
  const earthAt = add(s0.r_m, mul(s0.near.r_m, -1)), sunIs = unit(mul(earthAt, -1));
  const sunLon = (Math.atan2(sunIs[1], sunIs[0]) / D + 360) % 360;
  console.log("Sun seen from Earth, ecliptic longitude", sunLon.toFixed(3), "latitude", (Math.asin(sunIs[2]) / D).toFixed(3), "distance AU", (len(earthAt) / 1.495978707e11).toFixed(5));
  const facts = { sun_lon_deg: sunLon, scope, crafts };
  for (const one of flown) {
    one.ship = crafts.shift();
    const a = await at(midnight, one.ship);
    console.log(`${one.put.name ?? "Liberator"}: ${one.ship.split("/").pop()} off by ${len(add(a.near.r_m, mul(one.P, -1))).toFixed(0)} m, ${(len(a.near.r_m) / 1000 - 6371).toFixed(0)} km up`);
    if (one.heading) {
      const r = await kernelAsk(own, { op: "set_authored_batch", occurred_at_s: nowT, edits: [{ address: one.ship, field: "construct.heading", value: one.heading }] });
      if (r.type === "error") throw new Error(JSON.stringify(r).slice(0, 400));
    }
  }
  // The campaign's own now becomes midnight; then the Play desk, where the picture can fill the screen.
  await drive("go", { to: { scope, scale: "system", instrument: "sse.workspace.gm", selected: earth, at_s: MIDNIGHT, view: { style: "true", seen: "free", hud: false } } });
  await page.getByText("Make this now").click({ timeout: 60000 });
  await page.getByText("Make this now").waitFor({ state: "detached", timeout: 60000 });
  await desk(page, "Play");
  await page.waitForTimeout(1500);
  // The view kept as a postcard file, as a GM saves one: shutter, Send, Save file.
  async function postcard(name, s) {
    await drive("take_postcard", {});
    await page.locator("[data-postcard-drawn]").waitFor({ state: "attached", timeout: 240000 });
    await page.locator("[data-postcard-turn]").first().click();
    await page.locator("[data-postcard-back]").getByRole("button", { name: "Send" }).click();
    const box = page.locator("[data-postcard-sendbox]");
    await box.locator("[data-postcard-whatgoes], [data-postcard-refused]").first().waitFor({ timeout: 60000 });
    if (await box.locator("[data-postcard-leave]").count()) await box.locator("[data-postcard-leave]").uncheck();
    await box.locator("[data-postcard-whatgoes]").waitFor({ timeout: 30000 });
    await box.locator("[data-postcard-message-input]").fill(s.message ?? "");
    const [download] = await Promise.all([page.waitForEvent("download"), box.locator("[data-postcard-file]").click()]);
    const card = JSON.parse(readFileSync(await download.path(), "utf8"));
    writeFileSync(join(out, `${name}.postcard.json`), JSON.stringify(card));
    console.log(`  postcard saved as ${download.suggestedFilename()}: ${JSON.stringify(card).length} bytes, ships ${(card.world?.ships?.list ?? []).map((x) => x.name).join(", ")}`);
  }
  for (const { name, s, C, d, f, up, sunFromCentre, rim } of plans) {
    const view = { style: "true", seen: "free", hud: false, ...(s.view ?? {}) };
    const to = { scope, scale: "system", instrument: "sse.workspace.gm", selected: earth, view };
    await drive("go", { to });
    await page.waitForTimeout(3000);
    await drive("go", { to: { ...to, pose: { about: earth, eye_dir: unit(C), eye_m: d, up, fov_deg: s.fov_deg, exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1], look: { dir: f }, frame: "still" } } });
    const t0 = Date.now();
    await page.waitForTimeout(3000);
    await drive("fill", { on: true }).catch((e) => console.log(String(e)));
    await page.waitForSelector(".s3d[data-sky-stars]:not([data-sky-stars='0'])", { timeout: wait }).catch(() => console.log("  no stars drawn"));
    await settled(page, "rest", { timeout: wait }).catch((e) => console.log("  ", e.message));
    await page.waitForTimeout(gpu ? (s.hold_s ?? 12) * 1000 : 3000);
    const st = await page.addStyleTag({ content: "body * { visibility: hidden !important } .s3d canvas { visibility: visible !important }" });
    const canvas = page.locator(".s3d canvas").first(), box = await canvas.boundingBox();
    await page.screenshot({ path: join(out, `${name}.png`), clip: box, timeout: 180000 });
    await st.evaluate((e) => e.remove());
    const attrs = await page.locator(".s3d").first().evaluate((e) => Object.fromEntries([...e.attributes].filter((a) => a.name.startsWith("data-")).map((a) => [a.name, a.value.slice(0, 300)])));
    const px = await canvas.evaluate((c) => [c.width, c.height]);
    facts[name] = { ...s, sunFromCentre, rim, box, px, attrs, date: await page.evaluate(() => document.querySelector("[data-date], .date")?.textContent) };
    await page.screenshot({ path: join(out, `${name}-page.jpg`), type: "jpeg", quality: 60, scale: "css" });
    console.log(`${name} drawn in ${Math.round((Date.now() - t0) / 1000)} s, canvas ${px}, box ${JSON.stringify(box)}`);
    await drive("fill", { on: false }).catch(() => {});
    if (s.postcard) await postcard(name, s).catch((e) => console.log(`  postcard failed: ${e.message.slice(0, 600)}`));
    writeFileSync(join(out, "facts.json"), JSON.stringify(facts, (k, v) => (typeof v === "bigint" ? String(v) : v), 1));
  }
  if (errors.length) console.log(`page errors: ${errors.slice(0, 5).join("; ")}`);
} finally {
  await browser.close();
  server.kill();
}
