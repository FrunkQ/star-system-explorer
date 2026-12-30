// Which source files a browser test really uses, for picking tests by area (Alex, 30 Dec 2026, step 2 of the localised
// checks). Loaded in front of a test, whose own file is not touched:
//   SSE_USED=<dir> NODE_OPTIONS="--import ./tests/ui/used.mjs" node tests/ui/walk.e2e.mjs chromium
// It asks Chromium which functions ran in every page the test opens, and writes the places they start in the built files
// to <dir>/<test>.json. `used-map.mjs` turns those into source files. Workers are not seen, nor other browsers.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const dir = process.env.SSE_USED;
const test = basename(process.argv[1] ?? "", ".e2e.mjs");
if (dir && process.argv[1]?.endsWith(".e2e.mjs")) {
  const { chromium } = createRequire(import.meta.url)("playwright");
  /** @type {Map<string, Map<number, number>>} built file -> where a function that ran starts -> where it ends */
  const ran = new Map();
  /** @type {Map<object, { take: () => Promise<void>, timer: NodeJS.Timeout }>} */
  const watched = new Map();

  // The profiler by itself, asking only whether each function ran. Playwright's own coverage also turns the debugger on
  // and counts blocks, and under it the app did not finish starting inside the tests' waits.
  const watch = async (page) => {
    if (watched.has(page)) return;
    const own = { take: async () => {}, timer: undefined };
    watched.set(page, own);
    try {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.startPreciseCoverage", { callCount: false, detailed: false });
      own.take = async () => {
        const { result } = await cdp.send("Profiler.takePreciseCoverage").catch(() => ({ result: [] }));
        for (const { url, functions } of result) {
          const file = /\/(assets\/[^/?#]+\.js)/.exec(url)?.[1];
          if (!file) continue;
          const at = ran.get(file) ?? ran.set(file, new Map()).get(file);
          // The entry from 0 is the file itself, which runs whenever it is loaded and says nothing.
          for (const { ranges: [r] } of functions) if (r.startOffset > 0 && r.count > 0) at.set(r.startOffset, r.endOffset);
        }
      };
      // As it goes, since a page that loads again forgets what ran before.
      own.timer = setInterval(() => void own.take(), 3000).unref();
    } catch {
      watched.delete(page); // already closed
    }
  };
  const read = async (page) => {
    const own = watched.get(page);
    if (!own) return;
    watched.delete(page);
    clearInterval(own.timer);
    await own.take();
  };
  const before = (object, name, first) => {
    const own = object[name].bind(object);
    object[name] = async (...args) => (await first(), own(...args));
  };
  const watchContext = (context) => {
    const newPage = context.newPage.bind(context);
    context.newPage = async (...args) => {
      const page = await newPage(...args);
      await watch(page);
      before(page, "close", () => read(page));
      return page;
    };
    context.on("page", (page) => void watch(page)); // a page another page opened
    before(context, "close", () => Promise.all(context.pages().map(read)));
    return context;
  };
  // On the prototypes, once, as chart-first.mjs does after this: its wrappers then sit round these and both hold.
  const type = Object.getPrototypeOf(chromium);
  const launch = type.launch;
  type.launch = async function (...args) {
    const browser = await launch.apply(this, args);
    const proto = Object.getPrototypeOf(browser);
    if (this === chromium && !proto.__used) {
      proto.__used = true;
      const { newContext, close } = proto;
      proto.newContext = async function (...a) {
        return watchContext(await newContext.apply(this, a));
      };
      // browser.newPage makes its own context, out of reach of the line above.
      proto.newPage = async function (...a) {
        const context = await this.newContext(...a);
        const page = await context.newPage();
        page.close = ((own) => async (...c) => (await own(...c), context.close()))(page.close);
        return page;
      };
      proto.close = async function (...a) {
        await Promise.all(this.contexts().flatMap((c) => c.pages()).map(read));
        return close.apply(this, a);
      };
    }
    return browser;
  };
  process.on("exit", (code) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${test}.json`), JSON.stringify({ test, passed: code === 0, ran: Object.fromEntries([...ran].map(([f, at]) => [f, [...at]])) }));
  });
}
