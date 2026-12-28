// MG1: megastructures put by hand and drawn, against the built shell (scripts/build-shell.sh first).
// Usage: node tests/ui/megastructures.e2e.mjs [--screens <dir>]. On Edit the system a game master builds an elevator at
// the Earth, asks for a warmer Mars and builds the mirror the kernel sizes, and puts a ringworld round the Sun; each is
// then in the 3D picture, and the panel says what warmed Mars. A battle station at the Earth has its hull rolled again and
// ports opened, which the kernel then lists as docks; in True, framing it goes to its hull.
import "./chart-first.mjs";
import { TRUE } from "./true.mjs";
import assert from "node:assert/strict";
import { desk, go, view } from "./nav.mjs";
import { chromium, cli, collectErrors, drive, serve, settled, shooter, startAt } from "./harness.mjs";

const { screens } = cli();
const server = await serve();
const shot = shooter(screens, { settle: 1500 });

try {
  const browser = await chromium.launch();
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  const errors = collectErrors(gm);
  globalThis.__page = gm;
  await startAt(gm, server.base, "sol", { timeout: 60000 });
  await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 60000 });
  // The Solar System itself, not the sample the chart holds while it is being worked out.
  await gm.locator('.area-chart .body[aria-label^="Jupiter,"]').first().waitFor({ timeout: 60000 });
  await settled(gm, "proper");
  await desk(gm, "Edit");
  await go(gm, "system-edit");
  const edit = gm.locator("[data-system-edit]");
  await edit.locator("[data-tick]").first().waitFor({ timeout: 60000 });
  const root = decodeURIComponent(gm.url()).match(/u:[^/]+\/sys:[\w@-]+/)?.[0];
  const body = (id) => `${root}/body:${id}`;

  // An elevator at the Earth: its figures are the kernel's, and follow its settings.
  await edit.locator("[data-strip-construct]").click();
  await edit.locator("[data-construct-where]").selectOption({ label: "At Earth" });
  await edit.locator("[data-construct-mega]").click();
  await edit.locator('[data-form-kind="space-elevator"]').click();
  const figures = edit.locator("[data-form-figures]");
  await figures.getByText("Hangs still at").waitFor({ timeout: 30000 });
  assert.match(await figures.innerText(), /35[.,]8|35,7/, await figures.innerText());
  await shot(gm, "1-elevator-maker");
  await edit.locator("[data-form-name]").fill("Quito Line");
  await edit.locator("[data-form-put]").click();
  await edit.locator("[data-edit-note]").getByText("Quito Line").waitFor({ timeout: 30000 });

  // A battle station: a style, another roll, and two of its ports named, each a dock of the kernel's with a door's size.
  await edit.locator("[data-strip-construct]").click();
  await edit.locator("[data-construct-where]").selectOption({ label: "At Earth" });
  await edit.locator("[data-construct-mega]").click();
  await edit.locator('[data-form-kind="battle-station"]').click();
  await edit.locator("[data-form-look] summary").click();
  await edit.locator("[data-form-roll]").click();
  await edit.locator("[data-form-open-port]").click();
  await edit.locator("[data-form-open-port]").click();
  assert.equal(await edit.locator("[data-form-port]").count(), 2);
  await edit.locator('[data-form-dock^="port:"]').nth(1).waitFor({ state: "attached", timeout: 30000 });
  assert.match(await edit.locator("[data-form-docks]").textContent(), /Bay 2.*takes a ship up to \d/);
  await shot(gm, "1b-station-maker");
  await edit.locator("[data-form-name]").fill("Bastion");
  await edit.locator("[data-form-put]").click();
  await edit.locator("[data-edit-note]").getByText("Bastion").waitFor({ timeout: 30000 });

  // A warmer Mars: the kernel sizes the mirror.
  await edit.locator(`[data-strip-body="${body("mars")}"]`).click();
  await edit.locator("[data-warm-text]").fill("0 °C");
  await edit.locator("[data-warm-ask]").click();
  const answer = edit.locator("[data-warm-answer]");
  await answer.waitFor({ timeout: 60000 });
  assert.match(await answer.innerText(), /mirror.* across, makes? it [−-]?0(\.\d+)? °C/);
  await shot(gm, "2-warm-mars");
  await edit.locator("[data-warm-build]").click();
  await edit.locator("[data-edit-note]").getByText("Mars mirror").waitFor({ timeout: 30000 });

  // A ringworld round the Sun.
  await edit.locator("[data-strip-construct]").click();
  await edit.locator("[data-construct-where]").selectOption({ index: 0 });
  await edit.locator("[data-construct-mega]").click();
  await edit.locator('[data-form-kind="ringworld"]').click();
  await figures.getByText("Turns once in").waitFor({ timeout: 30000 });
  await edit.locator("[data-form-name]").fill("The Long Shore");
  await edit.locator("[data-form-put]").click();
  await edit.locator("[data-edit-note]").getByText("The Long Shore").waitFor({ timeout: 30000 });

  // Each in the picture, named, in every look.
  await go(gm, "system");
  for (const [style, n] of [["wireframe", "Wireframe"], ...(TRUE ? [["true", "True"]] : [])]) {
    await view(gm, "View style", n);
    const seen = async (who, at, file) => {
      if (at) {
        await drive(gm, "select", { address: at });
        await drive(gm, "frame", { address: at });
      } else await gm.locator(".s3d .bar button", { hasText: "Sun" }).click();
      await gm.locator(".s3d [data-form]", { hasText: who }).waitFor({ timeout: 60000 });
      await settled(gm, "proper", { timeout: 90000 }).catch((e) => console.log(e.message));
      await shot(gm, `${file}-${style}`);
    };
    await seen("Quito Line", body("earth"), "3-elevator");
    await seen("Mars mirror", body("mars"), "4-mirror");
    await seen("The Long Shore", null, "5-ringworld");
    if (style !== "true") continue;
    // Its hull: gone to by Frame, and nearer by the wheel.
    await seen("Bastion", body("earth"), "6-station");
    const station = await gm.locator(".s3d [data-form]", { hasText: "Bastion" }).getAttribute("data-form");
    await drive(gm, "select", { address: station });
    await drive(gm, "frame", { address: station });
    await gm.locator(`[data-visiting="${station}"]`).waitFor({ timeout: 30000 });
    await settled(gm, "proper", { timeout: 90000 }).catch((e) => console.log(e.message));
    await shot(gm, "7-hull");
    await gm.locator(".s3d canvas").first().hover();
    for (let i = 0; i < 14; i++) await gm.mouse.wheel(0, -240);
    await settled(gm, "proper", { timeout: 90000 }).catch((e) => console.log(e.message));
    await shot(gm, "8-hull-near");
  }
  assert.deepEqual(errors, []);
  console.log("megastructures: put, worked out and drawn");

} catch (e) {
  if (screens) await globalThis.__page?.screenshot({ path: `${screens}/failed.png` });
  throw e;
} finally {
  await globalThis.__page?.context().browser()?.close();
  server.kill();
}
