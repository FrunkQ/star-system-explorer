// Turns on the PC's graphics card: one job at a time, the longest waiter first, a job that holds up a merge before the
// others. The PC keeps its copy beside its other tools (README.md says where), and lib.mjs hands out this `lock`.
//
// busy.lock is the turn itself: made by whoever gets it, in one step that only one process can do, with the same words in
// it as ever ({ pid, what, since }), so a job still running an older copy of these tools can never hold it at the same time.
// turns/ holds one ticket for each waiter. Only the first in line asks for the turn.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = process.env.SSE4_TURNS_DIR ?? dirname(fileURLToPath(import.meta.url));
const LOCK = join(HERE, "busy.lock");
const TICKETS = join(HERE, "turns");
const LAST = join(TICKETS, "last-turn");
/** How often a waiter looks, and how often it shows that it is still there, ms. */
const LOOK_MS = 500;
const SHOW_MS = 5000;
/** A waiter not seen for this long is passed over (its process id may be another program's by now); it is first again when it is back. */
const LOST_MS = 60_000;
/** A turn this short was only a test of the lock: the next ask of the same job, made soon after, keeps its place, once. */
const NO_TURN_MS = 10_000;
const SOON_MS = 15_000;

const rest = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Windows refuses a file for the instant another process has it open: asked again, for up to half a second. */
const REFUSED = ["EPERM", "EBUSY", "EACCES"];
const again = (f) => {
  for (let i = 0; ; i++) {
    try {
      return f();
    } catch (e) {
      if (i >= 25 || !REFUSED.includes(e.code)) throw e;
      rest(20);
    }
  }
};
/** The same for what a waiter can do just as well at its next look: false when still refused, never the end of the job. */
const orLater = (f) => {
  try {
    again(f);
    return true;
  } catch (e) {
    if (REFUSED.includes(e.code)) return false;
    throw e;
  }
};
const clear = (path) => again(() => rmSync(path, { force: true }));
/** What a file says, or null where there is none. One caught half written is read again. */
const read = (path) => {
  for (let i = 0; i < 4; i++) {
    try {
      return JSON.parse(again(() => readFileSync(path, "utf8")));
    } catch (e) {
      if (e.code === "ENOENT") return null;
      rest(20);
    }
  }
  return null;
};
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};
const yes = (v) => !!v && v !== "0";

/** Who has the turn, or null. A lock that is being written this instant counts as held. */
export function holder() {
  if (!existsSync(LOCK)) return null;
  return read(LOCK) ?? (existsSync(LOCK) ? { pid: 0, what: "a job whose lock cannot be read", since: null } : null);
}

/** Everyone waiting, first in line first. Tickets of processes that are gone are cleared away. */
export function waiting() {
  if (!existsSync(TICKETS)) return [];
  const all = [];
  for (const f of readdirSync(TICKETS)) {
    if (!f.endsWith(".json")) continue;
    const path = join(TICKETS, f);
    const t = read(path);
    let seen;
    try {
      seen = statSync(path).mtimeMs;
    } catch {
      continue;
    }
    if (!t) continue;
    if (!alive(t.pid)) orLater(() => rmSync(path, { force: true }));
    else if (Date.now() - seen < LOST_MS) all.push({ ...t, path });
  }
  return all.sort((a, b) => Number(!!b.merge) - Number(!!a.merge) || Date.parse(a.since) - Date.parse(b.since) || a.pid - b.pid);
}

const branchHere = () => {
  const r = spawnSync("git", ["branch", "--show-current"], { encoding: "utf8", windowsHide: true });
  return r.status === 0 && r.stdout.trim() ? r.stdout.trim() : process.cwd();
};

const says = (j) => `${j.what}${j.who ? ` (${j.who})` : ""}${j.minutes ? `, about ${j.minutes} min` : ""}`;

let mine = false;
let watched = false;
/** Gives the turn back. Only ever this process's own. */
export function unlock() {
  if (!mine) return;
  mine = false;
  delete process.env.SSE4_TURN;
  const l = read(LOCK);
  if (l?.pid !== process.pid) return;
  const held_ms = Date.now() - Date.parse(l.since);
  if (held_ms < NO_TURN_MS) writeFileSync(LAST, JSON.stringify({ what: l.what, ppid: process.ppid, since: l.asked, at: Date.now() }));
  clear(LOCK);
}

/** Takes the turn if nobody has it: true when it is this process's. */
function take(words) {
  const l = holder();
  let left = false;
  if (l?.pid === process.pid) return true;
  if (l) {
    if (l.pid === 0 || alive(l.pid)) return false;
    // Left by a process that is gone. Looked at again just before it is cleared, for another may have done so.
    if (read(LOCK)?.pid !== l.pid) return false;
    clear(LOCK);
    left = true;
  }
  try {
    writeFileSync(LOCK, JSON.stringify(words), { flag: "wx" });
  } catch (e) {
    if (e.code === "EEXIST" || e.code === "EPERM" || e.code === "EBUSY") return false;
    throw e;
  }
  // Two that found the same dead lock can each clear it, the later one clearing the other's new one: the turn is the
  // one's whose words are still there a second on.
  if (left) rest(1000);
  return read(LOCK)?.pid === process.pid;
}

/**
 * Waits for this process's turn, then holds it until it ends (or `unlock()`). Null once it has it. Who asks, how long the
 * turn should take and whether it holds up a merge can be given here or as SSE4_WHO, SSE4_MINUTES and SSE4_HOLDS_MERGE.
 * With `wait: false` (or SSE4_NO_WAIT), or after `wait_min` (SSE4_WAIT_MIN), it gives up and returns who is in the way.
 * A job started by the one that has the turn is part of it.
 */
export function lock(what, opts = {}) {
  const env = process.env;
  const now = holder();
  if (mine || (env.SSE4_TURN && now && String(now.pid) === env.SSE4_TURN && alive(now.pid))) return null;
  mkdirSync(TICKETS, { recursive: true });
  const last = read(LAST);
  const kept = last && Date.now() - last.at < SOON_MS && (last.what === what || last.ppid === process.ppid) && last.since;
  if (kept) clear(LAST);
  const minutes = Number(opts.minutes ?? env.SSE4_MINUTES) || null;
  const ticket = { pid: process.pid, what, who: opts.who ?? env.SSE4_WHO ?? branchHere(), since: kept || new Date().toISOString(), minutes, merge: yes(opts.merge ?? env.SSE4_HOLDS_MERGE) };
  const path = join(TICKETS, `${process.pid}.json`);
  const put = () => {
    writeFileSync(`${path}.new`, JSON.stringify(ticket));
    again(() => renameSync(`${path}.new`, path));
  };
  put();
  if (!watched) {
    watched = true;
    process.on("exit", () => {
      clear(path);
      unlock();
    });
  }
  const wait = opts.wait ?? !yes(env.SSE4_NO_WAIT);
  const until = Date.now() + (Number(opts.wait_min ?? env.SSE4_WAIT_MIN) || Infinity) * 60_000;
  let shown = Date.now();
  let told = "";
  for (;;) {
    const line = waiting();
    const at = line.findIndex((t) => t.pid === process.pid);
    // Put first from outside, it stays first when its ticket has to be written again.
    const first = (at < 0 ? read(path) : line[at])?.merge;
    if (first !== undefined) ticket.merge = first;
    if (at < 0) orLater(put);
    if (at === 0 && take({ pid: process.pid, what, since: new Date().toISOString(), who: ticket.who, minutes, asked: ticket.since })) {
      clear(path);
      mine = true;
      env.SSE4_TURN = String(process.pid);
      return null;
    }
    const front = holder() ?? (at > 0 ? line[0] : null);
    if (!wait || Date.now() > until) {
      clear(path);
      return front ?? { pid: 0, what: "another job", since: null };
    }
    const words = front ? `waiting for the PC, ${at < 0 ? 1 : at + 1} of ${Math.max(1, line.length)} in line: now ${says(front)}` : "";
    if (words && words !== told) console.error((told = words));
    if (Date.now() - shown > SHOW_MS) {
      // Refused, it is shown at the next look instead; a ticket that has gone is written again above, with its old place.
      try {
        if (orLater(() => utimesSync(path, new Date(), new Date()))) shown = Date.now();
      } catch {
        orLater(put);
      }
    }
    rest(LOOK_MS);
  }
}

/** Marks a waiter as holding up a merge (or not), by its process id: true when it was waiting. */
export function putFirst(pid, merge = true) {
  const t = waiting().find((w) => w.pid === pid);
  if (!t) return false;
  const { path, ...rest } = t;
  writeFileSync(`${path}.first`, JSON.stringify({ ...rest, merge }));
  again(() => renameSync(`${path}.first`, path));
  return true;
}

// node turns.mjs             who has the turn, and who waits for it
// node turns.mjs first PID   that waiter holds up a merge: it goes before the others
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [ask, pid] = process.argv.slice(2);
  if (ask === "first") console.log(putFirst(Number(pid)) ? `${pid} goes first` : `${pid} is not waiting`);
  const h = holder();
  console.log(h ? `now: ${says(h)}, since ${h.since}, process ${h.pid}${h.pid && !alive(h.pid) ? " (gone)" : ""}` : "now: nobody");
  waiting().forEach((t, i) => console.log(`${i + 1}. ${says(t)}${t.merge ? ", holds up a merge" : ""}, since ${t.since}, process ${t.pid}`));
}
