// FH13 in a real browser, against the built shell (scripts/build-shell.sh first). Usage: node tests/ui/listen.e2e.mjs
// [--screens <dir>]. Listen on the card: a place pressed on Earth, Mars, Jupiter and Mercury; a built-in clip, then the user's own
// file and microphone, taken through that place's air. No audio is made before a press, the user's sound goes nowhere,
// and where there is no air the panel says so and plays nothing.
import { keepGlobe } from "./chart-first.mjs";
import assert from "node:assert/strict";
import { go } from "./nav.mjs";
import { chromium, cli, collectErrors, startAt, serve, shooter } from "./harness.mjs";
keepGlobe();

const { screens } = cli();
const server = await serve();
const shot = shooter(screens);
const panel = "[data-listen]";

/** A second and a half of a 200 Hz buzz as a WAV file, stereo at 44,100. */
function wav() {
  const [rate, n] = [44100, 66150];
  const b = Buffer.alloc(44 + n * 4);
  b.write("RIFF", 0), b.writeUInt32LE(36 + n * 4, 4), b.write("WAVEfmt ", 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24), b.writeUInt32LE(rate * 4, 28), b.writeUInt16LE(4, 32), b.writeUInt16LE(16, 34), b.write("data", 36), b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (const c of [0, 1]) b.writeInt16LE(Math.round(6000 * (((i * 200) / rate) % 1) - 3000), 44 + i * 4 + c * 2);
  return b;
}
// Every sound the page starts, and every audio context it makes.
const COUNT = () => {
  window.__audio = 0;
  window.__played = [];
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor(...a) {
      super(...a);
      window.__audio++;
    }
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    const x = this.buffer.getChannelData(0);
    window.__played.push({ s: this.buffer.duration, top: x.reduce((m, v) => Math.max(m, Math.abs(v)), 0) });
    return start.apply(this, a);
  };
};

try {
  const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const errors = [];
  const gm = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: screens ? 2 : 1 })).newPage();
  await gm.addInitScript(COUNT);
  collectErrors(gm, errors);
  const sent = [];
  gm.on("request", (r) => r.method() !== "GET" && sent.push(`${r.method()} ${r.url()}`));
  await startAt(gm, server.base, "sol", { timeout: 30000 });

  /** Press the middle of a world's globe and wait for its air. */
  const visit = async (world) => {
    await go(gm, "system");
    const body = gm.locator(`.area-chart .body[aria-label^="${world},"]`).first();
    await body.waitFor({ timeout: 30000 });
    await body.locator(".hit").click();
    await go(gm, "body");
    await gm.waitForSelector("[data-body] [data-tier]:not([data-tier='']):not([data-facing]) canvas", { timeout: 40000 });
    const box = await gm.locator("[data-body] [data-tier]").boundingBox();
    await gm.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.42);
    await gm.waitForSelector(panel, { timeout: 30000 });
  };
  const air = async () => (await gm.locator("[data-listen-air]").waitFor({ timeout: 30000 }), gm.locator("[data-listen-air]").innerText());
  const ready = () => gm.waitForSelector(`${panel}[data-listen-made="ready"]`, { timeout: 30000 });
  const says = () => gm.locator("[data-listen-says]").innerText();
  const played = () => gm.evaluate(() => window.__played);

  await visit("Earth");
  assert.equal(await gm.locator(panel).getAttribute("data-listen"), "closed", "closed until asked for");
  await gm.locator("[data-listen-open]").click();
  assert.match(await air(), /Sound goes 3\d\d m\/s/);
  await ready();
  assert.equal(await gm.evaluate(() => window.__audio), 0, "no audio before a press");
  await gm.locator("[data-listen-play]").click();
  await gm.waitForFunction(() => window.__played.length === 1);
  assert.equal(await gm.locator("[data-listen-play]").innerText(), "Stop");
  await gm.locator("[data-listen-play]").click();
  assert.equal(await gm.locator("[data-listen-play]").innerText(), "Play here");
  await gm.locator("[data-listen-home]").click();
  await gm.waitForFunction(() => window.__played.length === 2);
  await gm.locator("[data-listen-home]").click();
  console.log(`Earth: ${await air()} ${await says()}`);

  // The user's own file, taken from world to world.
  await gm.locator("[data-listen-input]").setInputFiles({ name: "my line.wav", mimeType: "audio/wav", buffer: wav() });
  await gm.waitForFunction(() => document.querySelector("[data-listen-clip]")?.value === "own", undefined, { timeout: 10000 });
  assert.match(await gm.locator("[data-listen-clip] option:checked").innerText(), /my line\.wav/);
  await gm.locator(panel).scrollIntoViewIfNeeded();
  await ready();
  await shot(gm, "fh13-earth");
  await visit("Mars");
  assert.equal(await gm.locator(panel).getAttribute("data-listen"), "open", "it stays open");
  assert.equal(await gm.locator("[data-listen-clip]").inputValue(), "own", "the clip comes along");
  assert.match(await air(), /Sound goes 2\d\d m\/s/);
  await ready();
  assert.match(await says(), /deeper/, "a bare voice is deeper in Mars's air");
  await gm.locator(`${panel} input[type=range]`).fill("8");
  assert.equal(await gm.locator("[data-listen-distance]").innerText(), "20 m");
  await ready();
  assert.match(await says(), /high notes/);
  await gm.locator("[data-listen-play]").click();
  await gm.waitForFunction(() => window.__played.length === 3);
  const own = (await played())[2];
  assert.ok(Math.abs(own.s - 1.5) < 0.1 && own.top > 0.05, `the file is what is played: ${JSON.stringify(own)}`);
  await gm.locator("[data-listen-play]").click();
  await gm.locator(panel).scrollIntoViewIfNeeded();
  await shot(gm, "fh13-mars");
  console.log(`Mars: ${await air()} ${await says()}`);
  await gm.getByRole("group", { name: "Heard" }).getByRole("button", { name: "In the hull" }).click();
  assert.match(await says(), /hull's wall/);

  // What cannot be read is said, and the last clip stays.
  await gm.locator("[data-listen-input]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a sound") });
  assert.match(await gm.locator("[data-listen-trouble]").innerText(), /could not read any sound/);
  assert.equal(await gm.locator("[data-listen-clip]").inputValue(), "own");

  // The microphone (the browser's stand-in for one).
  await gm.locator("[data-listen-mic]").click();
  await gm.waitForSelector('[data-listen-mic][aria-pressed="true"]');
  await gm.waitForTimeout(1500);
  await gm.locator("[data-listen-mic]").click();
  await gm.waitForFunction(() => /Your recording/.test(document.querySelector("[data-listen-clip] option:checked")?.textContent ?? ""), undefined, { timeout: 10000 });
  await ready();

  // The Ground level: a landing site's card has it too, with the clip still there.
  await go(gm, "surface");
  await gm.waitForSelector("[data-surface] [data-landmark-row^='peak']", { timeout: 40000 });
  await gm.locator("[data-landmark-row^='peak']").first().click();
  assert.match(await air(), /Sound goes 2\d\d m\/s/);
  await ready();
  await gm.locator(panel).scrollIntoViewIfNeeded();
  await shot(gm, "fh13-ground");

  // A giant: the clip is heard where its air is at one bar.
  await visit("Jupiter");
  await gm.locator("[data-listen-clip]").selectOption("flute");
  await gm.getByRole("group", { name: "Heard" }).getByRole("button", { name: "Bare ear" }).click();
  assert.match(await air(), /Sound goes [\d,]+ m\/s/);
  await ready();
  assert.match(await says(), /note is 2\.\d times higher/, "a flute in light gas");
  await gm.locator(panel).scrollIntoViewIfNeeded();
  await shot(gm, "fh13-jupiter");
  console.log(`Jupiter: ${await air()} ${await says()}`);

  await visit("Mercury");
  assert.match(await air(), /^Silence\./, "no air, no sound");
  assert.equal(await gm.locator("[data-listen-play]").isDisabled(), true);
  await gm.locator(panel).scrollIntoViewIfNeeded();
  await shot(gm, "fh13-mercury");

  assert.deepEqual(sent, [], "nothing of the user's is sent anywhere");
  assert.ok(!/own|recording|my line/.test(await gm.evaluate(() => localStorage.getItem("sse4.listen"))), "nor kept");
  assert.deepEqual(errors, [], "no page errors");
  await browser.close();
  console.log("listen: ok");
} finally {
  server.kill();
}
