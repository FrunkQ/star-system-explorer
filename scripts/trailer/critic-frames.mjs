// Cuts a finished film into still frames for blind critics (handover/fresh-eyes.md, "A finished film").
// Usage: node scripts/trailer/critic-frames.mjs --film draft.mp4 --parts 9.6-27.2,27.6-43.2,43.2-57.8 [--every 1] [--out <new empty folder>]
// Each part, in seconds of the film, becomes a folder one, two, three... of 01.jpg, 02.jpg... The names say nothing about
// the film. Prints the second of the film each frame was taken at, so a critic's "two/13" can be sent back as a time.
// Needs ffmpeg and ffprobe.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const NAMES = ["one", "two", "three", "four", "five", "six"];
const { values: v } = parseArgs({
  options: { film: { type: "string" }, parts: { type: "string" }, every: { type: "string", default: "1" }, out: { type: "string" } },
});
if (!v.film) throw new Error("--film <file> is needed");
const every = Number(v.every);
if (!(every > 0)) throw new Error("--every is a number of seconds above 0");
if (v.out && existsSync(v.out) && readdirSync(v.out).length) throw new Error(`${v.out} is not empty: critics must see this film's frames only`);

const length = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", v.film], { encoding: "utf8" }));
const parts = (v.parts ?? `0-${length}`).split(",").map((p) => p.split("-").map(Number));
if (parts.length > NAMES.length) throw new Error(`at most ${NAMES.length} parts`);
for (const [from, to] of parts) if (!(from >= 0 && to > from && to <= length + 0.1)) throw new Error(`part ${from}-${to} does not fit a film of ${length.toFixed(1)} s`);

const out = v.out ?? mkdtempSync(join(tmpdir(), "k"));
parts.forEach(([from, to], i) => {
  const dir = join(out, NAMES[i]);
  mkdirSync(dir, { recursive: true });
  const n = Math.max(2, Math.min(99, Math.round((to - from) / every)));
  const step = (to - from) / n;
  const times = [];
  for (let k = 0; k < n; k++) {
    const t = from + (k + 0.5) * step;
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", t.toFixed(3), "-i", v.film, "-frames:v", "1", "-vf", "scale=1280:-2", "-q:v", "3", join(dir, `${String(k + 1).padStart(2, "0")}.jpg`)]);
    times.push(`${String(k + 1).padStart(2, "0")}=${t.toFixed(1)}s`);
  }
  console.log(`${dir}: ${n} frames\n  ${times.join(" ")}`);
});
