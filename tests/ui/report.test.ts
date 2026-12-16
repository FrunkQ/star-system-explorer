// The Report sheet's sums (feedback loop FB1): the filled-in GitHub issue link, what is attached, and the away notice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { REPORT_KINDS, URL_MAX, awayNotice, browserName, contextText, issueUrl, notePress, recentPresses, titleFrom, type ReportContext } from "../../packages/shell/src/report/report.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const ctx: ReportContext = { build: "Beta build 1a2b3c4", kernel: "0.9.1", browser: "Chrome 131 on Windows", graphics: "WebGPU offered", tier: "high", desk: "explore", screen: "true", level: "world", selected: "moon", error: null, actions: ["desk", "world"] };

test("the link opens the right form with every field filled in", () => {
  const url = new URL(issueUrl({ kind: "import", title: "Rings came in as moons", what: "I imported my SSE3 file & the rings were moons.", expected: "Rings", context: contextText(ctx) }));
  assert.equal(url.origin + url.pathname, "https://github.com/FrunkQ/star-system-explorer/issues/new");
  assert.equal(url.searchParams.get("template"), "import.yml");
  assert.equal(url.searchParams.get("title"), "Rings came in as moons");
  assert.equal(url.searchParams.get("what"), "I imported my SSE3 file & the rings were moons.");
  assert.match(url.searchParams.get("context")!, /Beta build 1a2b3c4/);
});

test("a long report is shortened to fit a link, the details first", () => {
  const long = "x".repeat(20000);
  const url = issueUrl({ kind: "broken", title: "t", what: "short words", expected: "e", context: long });
  assert.ok(url.length <= URL_MAX, `${url.length}`);
  const u = new URL(url);
  assert.equal(u.searchParams.get("what"), "short words", "the person's own words are kept while the details can give way");
  assert.match(u.searchParams.get("context")!, /Shortened to fit the link/);
  const both = issueUrl({ kind: "broken", title: "t", what: "é".repeat(9000), expected: "e", context: long });
  assert.ok(both.length <= URL_MAX, `${both.length}`);
});

test("every kind names a form that exists, and each form has the fields the link fills", () => {
  const forms = readdirSync(`${root}.github/ISSUE_TEMPLATE`);
  for (const k of REPORT_KINDS) {
    assert.ok(forms.includes(k.form), k.form);
    const yml = readFileSync(`${root}.github/ISSUE_TEMPLATE/${k.form}`, "utf8");
    for (const id of ["what", "expected", "context"]) assert.match(yml, new RegExp(`\\n\\s+id: ${id}\\n`), `${k.form} has ${id}`);
  }
});

test("what is attached says where, never a name, and the error when there is one", () => {
  const t = contextText({ ...ctx, error: "Kernel panicked at ring.rs:12" });
  assert.match(t, /explore desk, true screen, world level, a moon selected/);
  assert.match(t, /Last presses: desk, world/);
  assert.match(t, /Kernel panicked at ring\.rs:12/);
  assert.doesNotMatch(contextText(ctx), /Error the app raised/);
});

test("browsers are named briefly", () => {
  assert.equal(browserName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"), "Chrome 131 on Windows");
  assert.equal(browserName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"), "Edge 131 on Windows");
  assert.equal(browserName("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"), "Safari 18 on iOS");
  assert.equal(browserName("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"), "Firefox 133 on Linux");
});

test("titles come from the first sentence", () => {
  assert.equal(titleFrom("The rings came in as moons. Then it froze."), "The rings came in as moons.");
  assert.equal(titleFrom("a".repeat(100)).length, 70);
});

test("presses are kept by id, the last eight, Help and Report left out", () => {
  for (const c of ["a", "b", "help", "c", "c", "d", "e", "f", "g", "h", "i", "report"]) notePress(c);
  assert.deepEqual(recentPresses(), ["b", "c", "d", "e", "f", "g", "h", "i"]);
});

test("the away notice is the open away issue's title, and nothing otherwise", () => {
  assert.equal(awayNotice([{ title: "Alex is away until 5 January. Simple fixes carry on; everything else waits." }]), "Alex is away until 5 January. Simple fixes carry on; everything else waits.");
  assert.equal(awayNotice([]), null);
  assert.equal(awayNotice({ message: "rate limited" }), null);
  assert.equal(awayNotice([{ title: "a pull request", pull_request: {} }]), null);
});
