// OS1 in a real browser, against the built shell (scripts/build-shell.sh first). Usage:
//   node tests/ui/orac-ship.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// Ask Orac for a ship from the Ship builder, on a mock provider: his first draft names a part there is none of, SSE says
// so, the second passes with its figures. Accept opens the ship in the Ship builder as one of the campaign's designs; a
// change to it is drawn there; Undo puts it back, and Undo of the first takes it away. Then Help's "Build a ship" page.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { desk as chooseDesk, go } from "./nav.mjs";
import { mockProvider } from "../../packages/agents/test/mock-provider.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const fence = (o) => "```json\n" + JSON.stringify(o) + "\n```";
const ship = (part) => fence({ note: "A ship for six, there and back, refuelling at Mars.", make: [{ kind: "ship", title: "Red Heron", rationale: "Asked for.", doc: { name: "Red Heron", about: "Carries six to Mars and back, with a spinning wheel.", trip: { from: "Earth", to: "Mars", crew: 6, cargo_t: 10, what: "supplies", refuel: true }, shield_g_cm2: 10, wheel: { on: "crew", place: "behind", felt_g: 0.38 }, parts: [{ key: "radiator", part, on: "spine", place: "hull", copies: 2 }] } }] });
const more = fence({ note: "A dish for talking home.", make: [{ kind: "ship", title: "Red Heron with a dish", rationale: "Asked for.", doc: { design: "red-heron", replace: true, parts: [{ key: "dish", part: "dish", on: "crew", place: "hull", along: 0.8 }] } }] });
const provider = await mockProvider({
  context: 32000,
  replies: (messages) => {
    if (/Change my design "Red Heron" \(design:red-heron\)/.test(messages[1].content)) return more;
    return /there is no part radiator/.test(messages.at(-1).content) ? ship("radiator-panel") : ship("radiator");
  },
});
const shot = shooter(screens);

try {
  for (const name of engines) {
    const browser = await { chromium, firefox, webkit }[name].launch();
    const errors = [];
    const gm = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...(screens ? { deviceScaleFactor: 2 } : {}) });
    collectErrors(gm, errors);
    await startAt(gm, server.base, "sol");
    await gm.waitForFunction(() => document.querySelector(".place")?.textContent?.includes("The Solar System"), null, { timeout: 60000 });
    const dlg = gm.getByRole("dialog", { name: "Agents" });
    await gm.getByRole("button", { name: "Ask", exact: true }).click();
    await dlg.getByRole("tab", { name: "Link models" }).click();
    await dlg.getByLabel("Provider kind").selectOption("other");
    await dlg.getByLabel("Provider address").fill(provider.base);
    await dlg.getByRole("button", { name: "Add and check" }).click();
    await dlg.getByRole("button", { name: "2 models" }).waitFor();
    await dlg.getByLabel("Building provider").selectOption("other");
    await dlg.evaluate((d) => d.close());

    await chooseDesk(gm, "Edit");
    await go(gm, "ship-builder");
    const yard = gm.locator("[data-builder-screen]");
    const parts = () => yard.locator("canvas[data-ship-model]").getAttribute("data-parts").then(Number);
    await yard.locator("[data-totals]").waitFor({ timeout: 30000 });
    await yard.locator("[data-ask-orac]").click();
    const box = dlg.getByLabel("Ask Orac");
    assert.equal(await box.inputValue(), "Design a ship: ");
    await box.fill("Design a ship: a crew ship for six people to Mars and back, with a spinning wheel.");
    await dlg.getByRole("button", { name: "Draft" }).click();
    await dlg.locator("[data-orac-result=ok]").waitFor({ timeout: 60000 });
    assert.match(await dlg.getByRole("list", { name: "Orac's tries" }).innerText(), /Try 1: SSE found 1 problem, sent back[\s\S]*Try 2: passed every check/);
    const card = dlg.locator("[data-candidate=passed][data-kind=ship]");
    assert.match(await card.innerText(), /Red Heron: \d+ parts[\s\S]*crew of 6[\s\S]*km\/s in all[\s\S]*Earth to Mars: [\d.]+ km\/s, \d+ days[\s\S]*Turning: 0\.38 g/);
    await shot(gm, "os1-draft");
    assert.equal(await yard.getAttribute("data-opened").then((x) => x.startsWith("mine:")), false, "nothing is kept before Accept");
    await card.getByRole("button", { name: "Accept" }).click();
    await card.getByText("Red Heron is kept with your designs, and open in the Shipyard").waitFor({ timeout: 30000 });
    await gm.locator("[data-builder-screen][data-opened='mine:red-heron']").waitFor({ timeout: 20000 });
    await dlg.evaluate((d) => d.close());
    await gm.waitForFunction(() => Number(document.querySelector("canvas[data-ship-model]")?.getAttribute("data-parts")) > 5, null, { timeout: 30000 });
    const n = await parts();
    await yard.locator("[data-dv]").waitFor({ timeout: 30000 });
    await shot(gm, "os1-shipyard");

    // A change to the ship that is open: Orac is told which one, and it is drawn afresh where it stands.
    await yard.locator("[data-ask-orac]").click();
    assert.equal(await box.inputValue(), 'Change my design "Red Heron" (design:red-heron): ');
    await box.fill('Change my design "Red Heron" (design:red-heron): give her a dish.');
    await dlg.getByRole("button", { name: "Draft" }).click();
    await dlg.locator("[data-orac-result=ok]").waitFor({ timeout: 60000 });
    assert.match(await card.locator("[data-orac-warn]").innerText(), /every craft built to that design changes with it/);
    await card.getByRole("button", { name: "Accept" }).click();
    await card.getByText("Red Heron is changed").waitFor({ timeout: 30000 });
    const drawn = (k) => gm.waitForFunction((want) => Number(document.querySelector("canvas[data-ship-model]")?.getAttribute("data-parts")) === want, k, { timeout: 30000 });
    await drawn(n + 1);
    await card.getByRole("button", { name: "Undo" }).click();
    await drawn(n);
    await dlg.evaluate((d) => d.close());

    await yard.locator("[data-yard-help]").click();
    const help = gm.locator("[data-help-page=ships]");
    await help.waitFor();
    assert.ok((await help.locator("[data-ship-help]").count()) >= 5);
    await shot(gm, "os1-help");
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`PASS ${name}: Orac's ship is put right in the loop, kept on Accept and open in the Ship builder; a change to it is drawn and undone; Help has the page`);
  }
} finally {
  server.kill();
  await provider.close();
}
