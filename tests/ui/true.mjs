// True is tested on a real GPU only (Alex, 22 Dec 2026: "Only test true locally. Use other modes for online testing").
// The cloud's software GPU takes seconds a frame in True, and its tests timed out for that alone.
//
// `TRUE` says whether this run may draw True: yes on Alex's PC and by hand, no in the cloud, where ci.yml sets
// SSE_TRUE=off. A part of a test that needs True goes inside `if (TRUE) { ... }`; a test that is about True from end to
// end calls `trueOnly()` first and is not in ci.yml. Both are named in pc-true.json, the PC's list: it runs them whole
// (handover/START-HERE.md, "The PC GPU check"). pc-true.test.ts holds the three to each other.
//
// With True off, a page opens in Chart (chart-first.mjs), and a test that shows True anyway fails at its end, saying where.
import { createRequire } from "node:module";

export const TRUE = process.env.SSE_TRUE !== "off";

/** First line of a test that is about True from end to end. */
export function trueOnly() {
  if (TRUE) return;
  console.error("This test is about True: it runs on a real GPU, never in the cloud (tests/ui/pc-true.json).");
  process.exit(1);
}

if (!TRUE) {
  await import("./chart-first.mjs");
  const shown = new Set();
  // Every True view says so on itself: the view controls or the frame's chips, or a picture with a look of its own.
  const watch = () => {
    const MARKS = '[data-view-controls][data-style="true"], [data-frame-chips][data-style="true"], [data-look="true"], [data-lineup-3d="true"], [data-recipe="true-colour"]';
    let said = false;
    const look = () => {
      const e = said ? null : document.querySelector(MARKS);
      if (!e) return;
      said = true;
      void globalThis.__trueShown?.(`${location.pathname}${decodeURIComponent(location.hash)}`);
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-style", "data-look", "data-lineup-3d", "data-recipe"] });
  };
  const pw = createRequire(import.meta.url)("playwright");
  const proto = Object.getPrototypeOf(pw.chromium);
  const launch = proto.launch;
  proto.launch = async function (...a) {
    const browser = await launch.apply(this, a);
    // chart-first.mjs has pages made through newContext, so this one place sees them all.
    const newContext = browser.newContext;
    browser.newContext = async function (...b) {
      const ctx = await newContext.apply(this, b);
      await ctx.exposeBinding("__trueShown", (_source, at) => void shown.add(at));
      await ctx.addInitScript(watch);
      return ctx;
    };
    return browser;
  };
  process.on("exit", () => {
    if (!shown.size) return;
    console.error(`True was shown with SSE_TRUE=off, at ${[...shown].slice(0, 3).join(" and ")}. Put that part inside if (TRUE), or show another style (tests/ui/true.mjs).`);
    process.exitCode = 1;
  });
}
