// "What leaves this device" must stay true (OF1): every address and every way out in the app's code is held to the list
// the person reads (packages/shell/src/device/outside.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { ASKED, UNASKED } from "../../packages/shell/src/device/outside.ts";

const code = readdirSync("packages", { recursive: true, encoding: "utf8" })
  .map((p) => `packages/${p.replaceAll("\\", "/")}`)
  .filter((p) => /^packages\/[\w-]+\/src\/.*\.(ts|svelte)$/.test(p) || /^packages\/skins\/.*\/src\/.*\.(ts|svelte)$/.test(p))
  .map((path) => ({ path, text: readFileSync(path, "utf8").replace(/<!--[^]*?-->|\/\*[^]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1") }));
assert.ok(code.length > 500, "the app's code was found");

/** Written down, never asked: sources cited beside a law, names of formats, and examples in a text box. */
const CITED = ["doi.org", "ui.adsabs.harvard.edu", "www.cambridge.org", "jcgt.org", "cie.co.at", "weber.itn.liu.se", "www-evasion.imag.fr", "advances.realtimerendering.com", "www.iso.org", "seblagarde.wordpress.com", "nullprogram.com", "archive.org", "www.worldcat.org", "www.w3.org", "www.apache.org", "tabletop.example.com"];

test("every address in the app's code is on the list a person can read", () => {
  const listed = new Set([...UNASKED, ...ASKED].flatMap((o) => o.hosts));
  const unlisted = code.flatMap(({ path, text }) => [...text.matchAll(/(?:https?|wss?):\/\/([a-z0-9.-]+)/gi)].map((m) => m[1]!).filter((h) => !listed.has(h) && !CITED.includes(h)).map((h) => `${path}: ${h}`));
  assert.deepEqual(unlisted, [], "add a line to outside.ts for what asks it, or to CITED here if nothing does");
});

test("every file that can ask the network is one the list was written from", () => {
  // A new one: say in outside.ts who it asks and when, then add it here.
  const KNOWN: Record<string, string> = {
    "packages/kernel-client/src/builtin.ts": "site", "packages/kernel-client/src/worker.ts": "site", "packages/shell/src/AddHere.svelte": "site", "packages/shell/src/App.svelte": "site explorers",
    "packages/shell/src/MakeSystem.svelte": "site", "packages/shell/src/Players.svelte": "site", "packages/shell/src/acknowledgements/Acknowledgements.svelte": "site", "packages/shell/src/device/shelf.ts": "explorers",
    "packages/shell/src/postcards/sets.svelte.ts": "site", "packages/shell/src/report/ReportSheet.svelte": "reports", "packages/shell/src/rollcall/feed.ts": "site", "packages/shell/src/run/LayoutPicker.svelte": "site",
    "packages/shell/src/share.svelte.ts": "site", "packages/ui-contract/src/built-in-designs.ts": "site", "packages/ui-contract/src/p2p.ts": "players",
  };
  const asks = code.filter((c) => /\b(fetch|WebSocket|sendBeacon|XMLHttpRequest|EventSource|RTCPeerConnection|WebTransport)\(/.test(c.text)).map((c) => c.path);
  assert.deepEqual(asks.filter((p) => !KNOWN[p]), []);
  const ids = new Set([...UNASKED, ...ASKED].map((o) => o.id));
  for (const id of Object.values(KNOWN).flatMap((v) => v.split(" "))) assert.ok(ids.has(id), id);
});

test("nothing counts visits, and nothing could be added to the page that does", () => {
  for (const page of ["index.html", "players.html", "use-it.html", "acknowledgements.html"]) assert.ok(!/<script[^>]+src="(https?:)?\/\//.test(readFileSync(`packages/shell/${page}`, "utf8")), page);
  assert.deepEqual(code.filter((c) => /google-analytics|googletagmanager|plausible\.io|cloudflareinsights|sentry\.io/i.test(c.text)).map((c) => c.path), []);
});
