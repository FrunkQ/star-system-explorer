// The site's content security policy (scripts/site-csp.mjs; security review 7 Dec 2026, item 3.9). Its script rules
// stay strict, the live site and the test server both send it, and no page carries inline script it would block.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CSP } from "../../scripts/site-csp.mjs";

const dir = (name: string) => CSP.split("; ").find((d: string) => d.startsWith(`${name} `)) ?? "";

test("scripts come only from the site's own files, with wasm allowed and nothing else", () => {
  assert.equal(dir("script-src"), "script-src 'self' 'wasm-unsafe-eval'");
  assert.equal(dir("object-src"), "object-src 'none'");
  assert.equal(dir("base-uri"), "base-uri 'self'");
  assert.equal(dir("worker-src"), "worker-src 'self'");
  assert.ok(!/'unsafe-eval'|script-src[^;]*'unsafe-inline'|\*(?!:)/.test(CSP.replace(/:\*/g, "")), CSP);
});

test("the live site and the test server both send the policy", () => {
  assert.match(readFileSync("scripts/build-site.sh", "utf8"), /node scripts\/site-csp\.mjs >> dist\/_headers/);
  assert.match(readFileSync("scripts/serve.mjs", "utf8"), /"content-security-policy": policy/);
});

test("the pages carry no inline script the policy would block", () => {
  for (const page of ["packages/shell/index.html", "packages/shell/players.html", "tests/harness/index.html"]) {
    const html = readFileSync(page, "utf8");
    for (const tag of html.match(/<script\b[^>]*>/g) ?? []) assert.match(tag, /\bsrc=/, `${page}: inline script ${tag}`);
    assert.ok(!/\son[a-z]+=/i.test(html), `${page}: an inline event handler`);
  }
});
