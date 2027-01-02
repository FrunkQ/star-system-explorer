// The app kept on this device (OF1), from the page's side: app/sw.js does the keeping, and is registered only from here,
// when the person presses Keep the app on this device. Nothing is fetched by looking: `look` reads what
// is already here.
import { BUILD } from "../site.ts";
import { askToKeep } from "../your-data.ts";
import { APP_PREFIX as PREFIX, forgetAppFiles } from "./forget.ts";

/** What the site's list of files says (scripts/build-offline.mjs), as far as the page needs it. */
export interface BuildList {
  commit: string;
  /** About what it costs to download, in bytes. */
  size: number;
  /** We have turned keeping off for now (packages/shell/app/keeping.json). */
  off?: true;
  files: { path: string; bytes: number }[];
}

export type Keeping = "unable" | "no" | "fetching" | "yes";

const NOTES = "sse4-app-notes";
const here = (path: string) => new URL(path, document.baseURI).href;

interface Notes {
  wanted?: string;
  always?: boolean;
}

export const appCopy = $state({
  state: "no" as Keeping,
  /** This window is answered from the kept copy. */
  inUse: false,
  /** Bytes the kept copy takes here, once it is whole. */
  kept: 0,
  done: 0,
  size: 0,
  /** A newer build the site has: what it is and about what it costs; fetched only when asked. */
  offered: null as { id: string; size: number } | null,
  /** A newer build is here whole and waits to take over. */
  ready: false,
  always: false,
  why: null as string | null,
  /** The browser's own install offer, where it gives one (Chrome, Edge). */
  canInstall: false,
  installed: false,
});

const able = () => "serviceWorker" in navigator && "caches" in globalThis;

async function readNotes(): Promise<Notes> {
  const r = await (await caches.open(NOTES)).match(here("notes"));
  return r ? ((await r.json()) as Notes) : {};
}
async function writeNotes(change: Notes): Promise<void> {
  const next = { ...(await readNotes()), ...change };
  await (await caches.open(NOTES)).put(here("notes"), new Response(JSON.stringify(next)));
}

/** The newer build the keeper last heard of and did not fetch (app/sw.js writes it, and takes it away once it is in use). */
async function readOffered(): Promise<{ id: string; size: number } | null> {
  const r = await (await caches.open(NOTES)).match(here("offered"));
  return r ? ((await r.json()) as { id: string; size: number }) : null;
}

const registration = () => navigator.serviceWorker.getRegistration(here("./"));

/** Read what is kept here. Asks nobody anything. */
export async function look(): Promise<void> {
  if (!able()) return void (appCopy.state = "unable");
  try {
    const reg = await registration();
    appCopy.inUse = !!navigator.serviceWorker.controller;
    appCopy.ready = !!reg?.waiting;
    if (reg?.active) {
      appCopy.always = !!(await readNotes()).always;
      appCopy.offered = appCopy.ready ? null : await readOffered();
      for (const name of await caches.keys()) {
        if (!name.startsWith(PREFIX) || name === NOTES) continue;
        const r = await (await caches.open(name)).match(here("offline.json"));
        if (r) appCopy.kept = Math.max(appCopy.kept, ((await r.json()) as BuildList).files.reduce((n, f) => n + f.bytes, 0));
      }
      appCopy.state = reg.installing ? "fetching" : "yes";
    } else appCopy.state = reg?.installing ? "fetching" : "no";
  } catch {
    // A private window, or storage turned off: nothing can be kept.
    appCopy.state = "unable";
  }
}

/** What keeping it would cost: reads the site's list, so only on a press. Null when the site cannot be reached. */
export async function costOf(get: typeof fetch = fetch): Promise<BuildList | null> {
  try {
    const r = await get(here("offline.json"), { cache: "no-store" });
    return r.ok ? ((await r.json()) as BuildList) : null;
  } catch {
    return null;
  }
}

interface InstallOffer extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
let offer: InstallOffer | null = null;

/** The app opened in its own window, as an installed app is. */
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

let listening = false;
/** Listen for the keeper and the browser's install offer; called once as the page starts. */
export function listen(): void {
  if (listening) return;
  listening = true;
  addEventListener("beforeinstallprompt", (e) => {
    offer = e as InstallOffer;
    appCopy.canInstall = true;
    // The browser's own button in the address bar stays; only its banner is held back, so nobody is interrupted.
    e.preventDefault();
  });
  addEventListener("appinstalled", () => {
    appCopy.installed = true;
    appCopy.canInstall = false;
  });
  appCopy.installed = standalone();
  if (!able()) return void (appCopy.state = "unable");
  navigator.serviceWorker.addEventListener("message", (e: MessageEvent) => {
    const m = e.data as { sse4App?: true; kind?: string; done?: number; size?: number; why?: string; id?: string };
    if (!m?.sse4App) return;
    if (m.kind === "progress") {
      if (appCopy.state !== "yes") appCopy.state = "fetching";
      appCopy.done = m.done ?? 0;
      appCopy.size = m.size ?? 0;
      appCopy.why = null;
    } else if (m.kind === "offered") appCopy.offered = { id: m.id!, size: m.size ?? 0 };
    else if (m.kind === "stopped") {
      appCopy.why = m.why ?? "it did not arrive";
      void look();
    }
  });
  navigator.serviceWorker.startMessages?.();
  void look();
}

/** Resolves when a worker that is being installed is in place, or has given up. */
const settled = (w: ServiceWorker | null): Promise<boolean> =>
  new Promise((done) => {
    if (!w || w.state !== "installing") return done(!!w && w.state !== "redundant");
    w.addEventListener("statechange", () => w.state !== "installing" && done(w.state !== "redundant"));
  });

async function ask<T>(w: ServiceWorker, message: object): Promise<T> {
  const ch = new MessageChannel();
  const answer = new Promise<T>((done) => (ch.port1.onmessage = (e) => done(e.data as T)));
  w.postMessage(message, [ch.port2]);
  return answer;
}

/** Keep the app on this device. True once every file is here and checked. */
export async function keep(): Promise<boolean> {
  if (!able()) return false;
  appCopy.why = null;
  appCopy.state = "fetching";
  appCopy.done = 0;
  try {
    const list = await costOf();
    if (!list || list.off) {
      appCopy.why = list ? "keeping the app is turned off for now" : "the site could not be reached";
      appCopy.state = "no";
      return false;
    }
    const reg = await navigator.serviceWorker.register(here("sw.js"), { scope: here("./"), updateViaCache: "none" });
    const ok = await settled(reg.installing ?? reg.waiting ?? reg.active);
    if (!ok) {
      appCopy.why ??= "it did not all arrive";
      appCopy.state = "no";
      return false;
    }
    const active = (await navigator.serviceWorker.ready).active!;
    await ask(active, { ask: "claim", commit: BUILD.commit });
    void askToKeep();
    await look();
    return true;
  } catch (e) {
    appCopy.why = String((e as Error)?.message ?? e);
    appCopy.state = "no";
    return false;
  }
}

/** Fetch the newer build that was offered, beside the one in use. */
export async function getNewer(): Promise<void> {
  const reg = await registration();
  if (!reg || !appCopy.offered) return;
  appCopy.why = null;
  await writeNotes({ wanted: appCopy.offered.id });
  await refresh(reg);
}

async function refresh(reg: ServiceWorkerRegistration): Promise<void> {
  try {
    await reg.update();
    const kept = reg.installing ? await settled(reg.installing) : !!reg.waiting;
    appCopy.offered = kept ? null : await readOffered();
  } catch (e) {
    appCopy.why = navigator.onLine ? String((e as Error)?.message ?? e) : "there is no connection";
  }
  appCopy.ready = !!reg.waiting;
}

/** Ask the site whether it has a newer build. It is not fetched, unless this device keeps it up to date. */
export async function checkNewer(): Promise<void> {
  const reg = await registration();
  appCopy.why = null;
  if (reg) await refresh(reg);
}

export async function keepUpToDate(on: boolean): Promise<void> {
  appCopy.always = on;
  await writeNotes({ always: on });
  if (on && appCopy.offered) await checkNewer();
}

/** Change to the newer build and reload. Answers how many other windows must be closed first, when some are open. */
export async function switchNow(save?: () => Promise<string | null>): Promise<{ others: number } | { why: string } | null> {
  const w = (await registration())?.waiting;
  if (!w) return null;
  const bad = save ? await save() : null;
  if (bad) return { why: bad };
  const changed = new Promise<void>((done) => navigator.serviceWorker.addEventListener("controllerchange", () => done(), { once: true }));
  const r = await ask<{ others: number }>(w, { ask: "switch" });
  if (r.others) return r;
  // A window the old build does not answer (a hard reload) hears no change: the worker's own word is enough then.
  if (navigator.serviceWorker.controller) await changed;
  location.reload();
  return null;
}

/**
 * A player's screen and the game master's must run the same build, and a plain reload of a kept copy only opens the kept
 * copy again. So a reload to match fetches the newest build first, when this window runs from a kept one. Null when the
 * page is reloading, else what stands in the way.
 */
export async function reloadToMatch(): Promise<string | null> {
  if (!able() || !navigator.serviceWorker.controller) return location.reload(), null;
  await look();
  if (!appCopy.ready) await checkNewer();
  if (appCopy.offered) await getNewer();
  if (!appCopy.ready) return appCopy.why ? `The newer version did not arrive: ${appCopy.why}.` : "This device has the newest version. The game master's copy is the older one: ask them to update it.";
  const r = await switchNow();
  return r && "others" in r ? "The newest version is here. Close the app's other windows on this device, then press Reload again." : null;
}

/** Ask the browser to install the app, with its own window and icon. */
export async function install(): Promise<void> {
  if (!offer) return;
  const o = offer;
  offer = null;
  appCopy.canInstall = false;
  await o.prompt();
}

/** Take the kept copy away. The campaign and the packs are not touched. */
export async function forgetApp(): Promise<void> {
  await forgetAppFiles();
  Object.assign(appCopy, { state: "no", inUse: false, kept: 0, offered: null, ready: false, always: false });
}
