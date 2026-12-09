// A1 acceptance in a real browser, against the built shell
// (scripts/build-shell.sh first). Usage:
//   node tests/ui/agents.e2e.mjs [chromium firefox webkit] [--screens <dir>]
// With no key every agent says it is not linked and the chart works as ever.
// Link a provider (a local mock with a key), check it, link Support, and ask
// Tars: the answer arrives with its cost. The key travels only to that
// provider and is stored only in its own entry, never in the settings; the state hash never moves.
import "./chart-first.mjs";
import assert from "node:assert/strict";
import { go, more } from "./nav.mjs";
import { mockProvider } from "../../packages/agents/test/mock-provider.mjs";
import { chromium, firefox, webkit, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";

const { screens, engines } = cli();
const server = await serve();
const base = server.base;
const KEY = "sk-e2e-secret-4242";
// Tars answers in JSON, citing a passage he was given (A4).
const provider = await mockProvider({ key: KEY, priced: true, context: 16000, replies: () => "```json\n" + JSON.stringify({ words: "Open the Physics screen and type a new parameter on a block; the kernel checks it before you adopt it.", sources: ["physics"] }) + "\n```" });
const shot = shooter(screens);

try {
  for (const name of engines) {
    const engine = { chromium, firefox, webkit }[name];
    provider.seen.length = 0; // one mock serves every engine: count from this engine's start
    const browser = await engine.launch();
    const errors = [];
    const gm = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    collectErrors(gm, errors);
    const carried = [];
    gm.on("request", (r) => {
      const h = r.headers().authorization ?? "";
      if (h.includes(KEY) || (r.postData() ?? "").includes(KEY)) carried.push(r.url());
    });
    await startAt(gm, base);
    await gm.waitForSelector("[data-state-hash]:not([data-state-hash=''])", { timeout: 20000 });
    const h0 = await gm.locator("[data-state-hash]").getAttribute("data-state-hash");
    await gm.locator(".area-chart").getByRole("button", { name: "Tarn" }).first().click();

    await gm.getByRole("button", { name: "Ask", exact: true }).click();
    const dlg = gm.getByRole("dialog", { name: "Agents" });
    await dlg.getByRole("tab", { name: "Tars" }).click();
    // The tab's page comes in on the next render, not inside the click: wait for it (isVisible reads once, without waiting).
    await dlg.locator("[data-agent-off=tars]").waitFor({ timeout: 5000 }).catch((e) => assert.fail(`no key: Tars says he answers from SSE's own passages (${e.message})`));
    // With no key Tars still answers, from the best passage, and cites it.
    await dlg.getByLabel("Ask Tars").fill("How do I change the physics?");
    await dlg.getByRole("button", { name: "Ask" }).click();
    await dlg.locator("[data-answer][data-by=rules]").waitFor();
    assert.match(await dlg.locator("[data-sources]").innerText(), /From: Changing the physics \(Physics \(key P\)\) · Tars's own pages/);
    assert.equal(provider.seen.length, 0, "nothing sent with no key");

    await dlg.getByRole("tab", { name: "Link models" }).click();
    await dlg.getByLabel("Provider kind").selectOption("other");
    await dlg.getByLabel("Provider name").fill("Test provider");
    await dlg.getByLabel("Provider address").fill(provider.base);
    await dlg.getByLabel("Provider key").fill(KEY);
    await dlg.getByRole("button", { name: "Add and check" }).click();
    await dlg.getByRole("button", { name: "2 models" }).waitFor();
    await dlg.getByLabel("Support provider").selectOption("other");
    assert.equal(await dlg.getByLabel("Support model").inputValue(), "mock/small");
    await shot(gm, "a1-link");

    await dlg.getByRole("tab", { name: "Tars" }).click();
    await dlg.getByLabel("Ask Tars").fill("How do I change the physics?");
    assert.match(await dlg.locator("[data-estimate]").innerText(), /Before sending: about \d+ tokens in/);
    await dlg.getByRole("button", { name: "Ask" }).click();
    await dlg.locator("[data-answer][data-by=model]").waitFor();
    assert.match(await dlg.locator("[data-answer]").innerText(), /type a new parameter on a block/);
    assert.match(await dlg.locator("[data-sources]").innerText(), /From: Changing the physics/, "the answer cites its passage");
    assert.match(await dlg.getByRole("status").innerText(), /120 tokens in, 12 out, \$0\.0001/);
    // Tars was told about the selected body, and given the why? of its values.
    const sent = JSON.parse(provider.seen.find((x) => x.path.endsWith("/chat/completions")).body);
    assert.match(sent.messages[1].content, /Selected: Tarn/);
    assert.match(sent.messages[1].content, /\[physics\] Changing the physics/);
    await shot(gm, "a1-tars");

    // The key went only to the provider, is stored only in its own entry, never in the settings, and the state hash did not move.
    assert.ok(carried.length >= 2 && carried.every((u) => u.startsWith(provider.base)), `key carried only to the provider: ${carried.join(", ")}`);
    const stored = await gm.evaluate((k) => Object.keys(localStorage).filter((x) => localStorage.getItem(x).includes(k)), KEY);
    assert.deepEqual(stored, ["sse4.agents.key.other"], "the key has its own entry; the settings never hold it");
    assert.equal(await gm.locator("[data-state-hash]").getAttribute("data-state-hash"), h0);
    assert.deepEqual(errors, []);
    await browser.close();
    console.log(`PASS ${name}: no key works; Tars answered through the provider; key only to ${provider.base} and only in its own entry`);
  }
} finally {
  server.kill();
  await provider.close();
}
