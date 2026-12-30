// Apollo 9's lunar module Spider over the Earth, 7 March 1969, in the built app in True, set up as NASA's photograph
// AS09-21-3183 (David Scott, from Gumdrop, shortly after the two undocked at 12:39 UTC). Build the shell first and run it
// from the repository's own folder. Height and tilt are the flight's (NASA SP-4029: 131.0 by 125.9 nautical miles, about
// 238 km; 32.6 degrees to the equator). The way the picture faces, the sun's place in it and the distance are read off
// the photograph. Where over the Earth it was taken is not recorded in what we found: the spot is a guess.
//   node scripts/trailer/apollo-9-spider.mjs --out DIR [--set '{"lat":18}'] [--sets FILE.json] [--size 1600x1200] [--dpr 1] [--gpu]
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const add=(...v)=>v.reduce((s,x)=>[s[0]+x[0],s[1]+x[1],s[2]+x[2]]), mul=(a,k)=>a.map(x=>x*k), unit=a=>mul(a,1/Math.hypot(...a));
const D=Math.PI/180;
function plan(o={}) {
  const {lat=18,lon=-62,sunLon=346.75,subLon=-10.5,sunPic=[-.5,-.35,-.79],off=56,edge=[.65,-.76],pitch=36,yaw=4,lean=0,dist=34,shift=[.01,-.45],fov=38,inc=32.6,h=238,asc=false,front=1}=o;
  const e=23.44*D, toEcl=v=>[v[0],v[1]*Math.cos(e)+v[2]*Math.sin(e),-v[1]*Math.sin(e)+v[2]*Math.cos(e)];
  const sun=[Math.cos(sunLon*D),Math.sin(sunLon*D),0];
  const sunRA=Math.atan2(sun[1]*Math.cos(e),sun[0])/D;
  const ra=(sunRA+(lon-subLon))*D;
  const rq=[Math.cos(lat*D)*Math.cos(ra),Math.cos(lat*D)*Math.sin(ra),Math.sin(lat*D)];
  // orbit through that place at inc to the equator
  const az=Math.asin(Math.min(1,Math.cos(inc*D)/Math.cos(lat*D)))*(1); // from north, eastward
  const east=[-Math.sin(ra),Math.cos(ra),0], north=cross(rq,east);
  const vq=add(mul(east,Math.sin(az)),mul(north,(asc?1:-1)*Math.cos(az)));
  const r=toEcl(rq), v=toEcl(vq), hh=unit(cross(r,v));
  const i=Math.acos(hh[2]), node=Math.atan2(hh[0],-hh[1]);
  const n=[Math.cos(node),Math.sin(node),0], u=Math.atan2(dot(cross(n,r),hh),dot(n,r));
  // picture axes (right, up, view): down g is known in picture axes; the sun as near as can be
  const el=Math.hypot(...edge), g=[-Math.sin(off*D)*edge[0]/el,-Math.sin(off*D)*edge[1]/el,Math.cos(off*D)];
  const tri=(a,b)=>{const x=unit(a),z=unit(cross(a,b));return [x,cross(z,x),z]};
  const rh=q=>[q[0],q[1],-q[2]]; // right, up and back make the right-handed set
  const P=tri(rh(mul(g,-1)),rh(sunPic)), W=tri(r,sun);
  const toW=p=>add(mul(W[0],dot(P[0],rh(p))),mul(W[1],dot(P[1],rh(p))),mul(W[2],dot(P[2],rh(p))));
  const R=toW([1,0,0]),U=toW([0,1,0]),V=toW([0,0,1]);
  // the lander: its roof up the picture, leaned to the camera by pitch, its front to the camera
  let up=add(mul(U,Math.cos(pitch*D)),mul(V,-Math.sin(pitch*D))), fr=add(mul(V,-Math.cos(pitch*D)),mul(U,-Math.sin(pitch*D)));
  const side=cross(up,fr); fr=add(mul(fr,Math.cos(yaw*D)),mul(side,Math.sin(yaw*D)));
  const wantAng=Math.acos(dot(unit(mul(g,-1)),unit(sunPic)))/D, gotAng=Math.acos(dot(r,sun))/D;
  return {elements:{a_m:6371000+h*1000,e:0,i_deg:i/D,node_deg:node/D,peri_deg:0,m0_deg:u/D},R,U,V,up,fr,sunInPic:[dot(sun,R),dot(sun,U),dot(sun,V)],wantAng,gotAng,eye:mul(V,-1),dist,shift,fov};
}
const at = (p) => pathToFileURL(join(process.cwd(), p)).href;
const { chromium, collectErrors, serve, startAt } = await import(at("tests/ui/harness.mjs"));
const { desk, go, more } = await import(at("tests/ui/nav.mjs"));
const arg = (n, or) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : or);
const gpu = process.argv.includes("--gpu"), out = arg("out");
const [width, height] = arg("size", "1600x1200").split("x").map(Number);
const sets = arg("sets") ? JSON.parse(readFileSync(arg("sets"), "utf8")) : { one: JSON.parse(arg("set", "{}")) };
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "spider-"));
const server = await serve();
const browser = await chromium.launch(gpu ? { channel: "chrome", headless: false, args: ["--force_high_performance_gpu", "--use-webgpu-power-preference=default-high-performance", "--enable-unsafe-webgpu"] } : {});
try {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(arg("dpr", "1")) })).newPage();
  const errors = collectErrors(page);
  // The app's own orders for the orbit and the heading, given the real tilt and the photograph's attitude on the way to the kernel.
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...rest) {
      const want = globalThis.__spider;
      if (want && m && typeof m.request === "string") {
        if (/"put there by hand"/.test(m.request) && /"elements"/.test(m.request) && !/"op":"(?:query|get)/.test(m.request)) {
          m.request = m.request.replace(/"elements":\{[^}]*?"epoch_s":(-?\d+)\}/g, (_, t) => (globalThis.__did = (globalThis.__did ?? "") + "orbit ", `"elements":${JSON.stringify({ ...want.elements, epoch_s: Number(t) })}`));
        }
        if (/"heading":\{"of":"orbit"/.test(m.request)) {
          m.request = m.request.replace(/"heading":\{"of":"orbit","x":\[[^\]]*\],"y":\[[^\]]*\]\}/g, () => (globalThis.__did = (globalThis.__did ?? "") + "heading ", `"heading":${JSON.stringify(want.heading)}`));
        }
        if (globalThis.__log && /"op":"(add|log_flight|point|put|edit)/.test(m.request)) globalThis.__log.push(m.request.slice(0, 900));
      }
      return post.call(this, m, ...rest);
    };
  });
  await startAt(page, server.base);
  await page.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  await go(page, "system");
  await more(page, "Start sheet");
  await page.locator('[data-door="sol"]').click();
  await page.waitForFunction(() => /sys:/.test(decodeURIComponent(location.href)), null, { timeout: 60000 });
  await more(page, "Campaign…");
  const od = page.getByRole("dialog", { name: "Campaign" });
  const file = join(tmp, "p.json");
  execFileSync("node", ["scripts/pack.mjs", "bundle", "store-packs/spaceflight-parts", file]);
  await od.getByLabel("File", { exact: true }).setInputFiles(file);
  await od.locator("[data-pack-check]").waitFor({ timeout: 60000 });
  await od.getByRole("button", { name: "Add it to this campaign" }).click();
  await od.getByText(/^Added\./).waitFor({ timeout: 60000 });
  await od.getByRole("button", { name: "Close", exact: true }).click();
  const drive = (c, a) => page.evaluate(([x, y]) => globalThis.sse.drive(x, y), [c, a]);
  console.log(JSON.stringify(await drive("date", { when: arg("date", "7 Mar 1969 12:50") })));
  await page.getByText("Make this now", { exact: true }).first().click();
  await page.waitForTimeout(3000);
  await desk(page, "Edit");
  const sys = decodeURIComponent(page.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0];
  const earth = `${sys}/body:earth`;
  let k = 0;
  for (const [name, o] of Object.entries(sets)) {
    const p = plan(o), called = `Spider${k ? ` ${k}` : ""}`; k++;
    await page.evaluate((w) => { globalThis.__spider = w; globalThis.__log = []; globalThis.__did = ""; }, { elements: p.elements, heading: { of: "sky", x: p.up, y: unit(cross(p.fr, p.up)) } });
    const put = await drive("add_construct", { at: earth });
    if (put.status !== "done") throw new Error(JSON.stringify(put));
    const form = page.locator("[data-add-construct]");
    await form.locator('[data-construct-design="apollo-lm"]').click({ timeout: 60000 });
    await form.locator("[data-construct-name]").fill(called);
    if (await form.locator("[data-construct-ground]").isChecked()) await form.locator("[data-construct-ground]").uncheck();
    await form.locator("[data-construct-height]").fill("238");
    await form.locator("[data-construct-add]").click();
    await form.waitFor({ state: "hidden", timeout: 60000 });
    await page.locator("[data-heading]").first().selectOption("world", { timeout: 90000 });
    await page.waitForTimeout(3000);
    for (let i = 0; ; i++) {
      await page.locator("[data-go-beside]").first().click({ timeout: 90000 });
      if (await page.waitForSelector(".s3d[data-visiting]", { timeout: 25000 }).catch(() => null)) break;
      if (i === 5) throw new Error("never went beside it");
    }
    await page.waitForTimeout(gpu ? 4000 : 8000);
    console.log(name, JSON.stringify(await page.evaluate(() => ({ did: globalThis.__did, log: globalThis.__log, where: globalThis.sse.where() }))));
    console.log("visiting", await page.locator(".s3d").first().getAttribute("data-visiting"));
    const id = await page.evaluate(() => globalThis.sse.where()?.selected ?? globalThis.sse.where()?.record?.selected);
    const rec = await page.evaluate(() => globalThis.sse.where()?.record);
    const [sx, sy] = p.shift.map((x) => x * Math.tan((p.fov / 2) * Math.PI / 180));
    // The craft stands off the middle of the frame as in the photograph; the eye is so far back along its own line of sight.
    const c = unit(add(p.V, mul(p.R, sx), mul(p.U, sy)));
    const pose = { about: id, eye_dir: mul(c, -1), eye_m: p.dist, up: p.U, fov_deg: p.fov, exposure: { mode: "long", ev: 0 }, keep: [0, 0, 1, 1], look: { dir: p.V }, frame: "still" };
    console.log("go", JSON.stringify(await drive("go", { to: { ...(rec ?? { scope: sys, scale: "system" }), view: { ...(rec?.view ?? {}), style: "true", camera: "auto", ev: o.ev ?? 1 }, selected: id, pose } })));
    await page.waitForTimeout(gpu ? 8000 : 25000);
    const canvas = page.locator(".s3d canvas").first(), box = await canvas.boundingBox();
    console.log("pose", JSON.stringify((await page.evaluate(() => globalThis.sse.where())).record.pose), "want", JSON.stringify(pose));
    console.log("box", JSON.stringify(box), JSON.stringify(await page.locator(".s3d .cam").first().evaluate((e) => ({ ...e.dataset })).catch(() => null)));
    if (arg("ui")) await page.screenshot({ path: join(out, `${name}-ui.png`) });
    const bare = await page.addStyleTag({ content: "body * { visibility: hidden !important } .s3d canvas { visibility: visible !important }" });
    await page.screenshot({ path: join(out, `${name}.png`), clip: box, timeout: 120000 });
    await bare.evaluate((e) => e.remove());
    await page.locator(".s3d .bar button").first().click();
    await page.waitForTimeout(1500);
  }
  if (errors.length) console.log(`page errors: ${errors.join("; ")}`);
} finally {
  await browser.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
