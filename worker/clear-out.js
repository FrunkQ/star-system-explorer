// What the kernel bucket could do without (28 Dec 2026). A REPORT ONLY: nothing here can delete, and nothing may until
// Alex has seen a real report and said yes to the days below (handover/packages/SZ4-bucket-clear-out.md).
//
// Every build lists what it put in the bucket before it uploads (scripts/keep-kernel.mjs):
//   builds/<channel>/<time>-<commit>.json   { channel, commit, written, files: [full bucket keys] }
// Each hour the site's own timer (wrangler.jsonc `triggers`; no request can start it) looks at /build.json, which says
// what the site really serves, and notes when each listed build was first found not served:
//   clear-out/<channel>.json                { looked, live, gone: { <list>: <time> }, no_list: <time or null> }
// A build that never went live is noted the same way, and one a rollback brings back is in use again. Once a day the
// beta writes what the rule would remove:
//   clear-out/report.json
//
// The rule: a file goes when EVERY build that lists it was found gone longer ago than its channel's days. The newest
// KEEP_BUILDS of each channel stay whatever their age. A file on no list stays UNLISTED_DAYS from its upload. No file goes
// within its shortest days of an upload (every build uploads all it needs again), nor any at all for as long after the
// site was seen serving a build whose list never arrived. Anything unknown, unreadable or incomplete stops it all.

export const DAYS = { beta: 14, release: 30 };
export const UNLISTED_DAYS = 90;
export const KEEP_BUILDS = 3;
const DAY = 86400_000;
const HOUR_OF_REPORT = 3;
/** The hourly look can come just after a build's list is written and before it goes live: a day's grace covers it. */
const GRACE = DAY;
/** One run may ask the bucket about 1,000 things. Past this many lists it says so and removes nothing. */
const MAX_LISTS = 900;
const LIST = /^builds\/(beta|release)\/[0-9TZ]+-[0-9a-f]{40}\.json$/;

/** Every object under a prefix, or a throw: half a listing must never look like a whole one. */
async function all(bucket, prefix) {
  const out = [];
  let cursor;
  for (let page = 0; page < 1000; page++) {
    const got = await bucket.list({ prefix, cursor });
    out.push(...got.objects);
    if (!got.truncated) return out;
    if (!got.cursor || got.cursor === cursor) break;
    cursor = got.cursor;
  }
  throw new Error(`the bucket would not list all of "${prefix}"`);
}

const read = async (bucket, key) => {
  const o = await bucket.get(key);
  return o ? JSON.parse(await o.text()) : null;
};

/** The lists of one build's commit (a build run twice has two). */
const ofCommit = (keys, commit) => keys.filter((k) => k.endsWith(`-${commit}.json`));

/** Note which of this site's listed builds are no longer served. Returns the site's channel. */
export async function look(env, now) {
  const res = await env.ASSETS.fetch(new Request("https://site/build.json"));
  if (!res.ok) throw new Error(`/build.json answered ${res.status}`);
  const { channel, commit } = await res.json();
  if (!(channel in DAYS) || !/^[0-9a-f]{40}$/.test(commit)) throw new Error(`not a beta or release build: ${channel} ${commit}`);
  const keys = (await all(env.KERNELS, `builds/${channel}/`)).map((o) => o.key).filter((k) => LIST.test(k));
  const live = new Set(ofCommit(keys, commit));
  const was = await read(env.KERNELS, `clear-out/${channel}.json`);
  const looked = new Date(now).toISOString();
  const gone = {};
  for (const k of keys) if (!live.has(k)) gone[k] = was?.gone?.[k] ?? looked;
  const no_list = live.size ? (was?.no_list ?? null) : looked;
  await env.KERNELS.put(`clear-out/${channel}.json`, JSON.stringify({ looked, live: commit, gone, no_list }));
  return channel;
}

/**
 * What the rule would remove. `objects` is the whole bucket ({ key, size, uploaded }), `lists` every build's list by
 * its key, `states` each channel's notes. A pure sum, so the tests can ask it anything.
 */
export function removable({ objects, lists, states, now, days = DAYS }) {
  const none = (stopped) => ({ stopped, files: [], unlisted: 0 });
  const kept = new Set();
  const listed = new Set();
  for (const channel of Object.keys(DAYS)) {
    const keys = Object.keys(lists).filter((k) => LIST.exec(k)?.[1] === channel).sort();
    if (!keys.length) continue;
    const state = states[channel];
    if (!state?.gone || !state.live) return none(`no notes yet on what ${channel} serves`);
    if (!(now - Date.parse(state.looked) < 2 * DAY)) return none(`the notes on ${channel} are old`);
    if (!ofCommit(keys, state.live).length) return none(`the build ${channel} serves has no list`);
    if (state.no_list && !(now - Date.parse(state.no_list) > days[channel] * DAY + GRACE)) return none(`${channel} lately served a build with no list`);
    // The time leads the name, so the last are the newest.
    const newest = new Set(keys.slice(-KEEP_BUILDS));
    for (const k of keys) {
      const files = lists[k]?.files;
      if (!Array.isArray(files) || !files.length) return none(`${k} does not read`);
      const age = now - Date.parse(state.gone[k] ?? "");
      const stays = newest.has(k) || !(age > days[channel] * DAY + GRACE);
      for (const f of files) {
        listed.add(f);
        if (stays) kept.add(f);
      }
    }
  }
  if (!listed.size) return none("no build has a list yet");
  const files = [];
  let unlisted = 0;
  const shortest = Math.min(...Object.values(days)) * DAY;
  for (const o of objects) {
    if (/^(builds|clear-out)\//.test(o.key)) continue;
    const age = now - +new Date(o.uploaded);
    if (!listed.has(o.key)) {
      unlisted++;
      if (age > UNLISTED_DAYS * DAY) files.push(o);
    } else if (!kept.has(o.key) && age > shortest) files.push(o);
  }
  return { stopped: null, files, unlisted };
}

const sum = (os) => ({ files: os.length, mb: Math.round(os.reduce((n, o) => n + o.size, 0) / 1e5) / 10 });

/** Write what the rule would remove today, and at 30 days for both, beside what is there. */
export async function report(env, now) {
  const objects = await all(env.KERNELS, "");
  const keys = objects.map((o) => o.key).filter((k) => LIST.test(k));
  const many = keys.length > MAX_LISTS;
  // One that does not read is null, and stops the removals by name.
  const lists = Object.fromEntries(await Promise.all((many ? [] : keys).map(async (k) => [k, await read(env.KERNELS, k).catch(() => null)])));
  const states = {};
  for (const c of Object.keys(DAYS)) states[c] = await read(env.KERNELS, `clear-out/${c}.json`);
  const would = (days) => {
    const r = many ? { stopped: `${keys.length} lists are too many for one run`, files: [], unlisted: 0 } : removable({ objects, lists, states, now, days });
    return { days, stopped: r.stopped, ...sum(r.files), names: r.files.slice(0, 200).map((o) => o.key), unlisted: r.unlisted };
  };
  const out = {
    about: "Report only: nothing has been deleted, and this code cannot delete.",
    at: new Date(now).toISOString(),
    bucket: sum(objects),
    builds: Object.fromEntries(Object.keys(DAYS).map((c) => [c, keys.filter((k) => LIST.exec(k)[1] === c).length])),
    would_remove: would(DAYS),
    would_remove_at_30_days: would({ beta: 30, release: 30 }),
  };
  await env.KERNELS.put("clear-out/report.json", JSON.stringify(out, null, 1), { httpMetadata: { contentType: "application/json" } });
  return out;
}

/** The hourly timer: a look, and once a day, on the beta, the report. */
export async function hourly(env, now) {
  if (!env.KERNELS) return;
  const channel = await look(env, now);
  if (channel !== "beta") return;
  if (new Date(now).getUTCHours() !== HOUR_OF_REPORT && (await env.KERNELS.head("clear-out/report.json"))) return;
  const { would_remove: w, bucket } = await report(env, now);
  console.log(`bucket report: ${w.stopped ? `nothing, ${w.stopped}` : `${w.files} files, ${w.mb} MB`} of ${bucket.files} files, ${bucket.mb} MB`);
}
