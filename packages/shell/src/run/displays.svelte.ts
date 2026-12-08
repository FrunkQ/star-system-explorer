// The windows the GM opened on this computer's displays (PB9), for this visit only: a window is the GM's to move,
// split or close while it stays open, and is forgotten when it is closed or the page reloads. Splitting reloads the
// window on the same display with the new split; each part then joins as a screen of its own.
// Screens the GM opens are also kept on this computer (display, seat, split), so a later session reopens them all
// in their places at one press ("Open my screens"); kept per computer, never with the campaign.
import { KEPT_SCREENS, displayLink, displaysFrom, forgetScreen, keepScreen, keptScreensFrom, placeKept, type Display, type KeptScreen, type Split } from "../../../ui-contract/src/index.ts";
import { loadPref, savePref } from "../prefs.ts";

export interface OpenWindow {
  key: string;
  name: string;
  seat?: string;
  role: string;
  split: Split;
  href: string;
  win: Window | null;
}

export const opened = $state<OpenWindow[]>([]);
let n = 0;

export function openDisplay(o: { display: Display | null; role: string; name: string; href: string; split?: Split }): Window | null {
  const d = o.display;
  const where = d ? `left=${d.left},top=${d.top},width=${d.width},height=${d.height}` : "width=1280,height=720";
  const key = `sse4-display-${d ? `${d.label}@${d.left},${d.top}` : `w${++n}`}`.replace(/[^A-Za-z0-9@,_-]/g, "_");
  const win = window.open(o.href, key, `popup,${where}`);
  const had = opened.findIndex((w) => w.key === key);
  const row: OpenWindow = { key, name: o.name, role: o.role, seat: o.role, split: o.split ?? "whole", href: o.href, win };
  if (had >= 0) opened[had] = row;
  else opened.push(row);
  return win;
}

/** The screens kept on this computer. */
export const kept = $state<KeptScreen[]>(keptScreensFrom(loadPref(KEPT_SCREENS)));

function store(list: KeptScreen[]): void {
  kept.splice(0, kept.length, ...list);
  savePref(KEPT_SCREENS, JSON.stringify(list));
}

/** Keep a screen just opened: the display it is on (if known), its seat and split. */
export function keep(name: string, seat: string, split: Split, d: Display | null): void {
  store(keepScreen($state.snapshot(kept) as KeptScreen[], { name, seat, split, at: d ? { label: d.label, left: d.left, top: d.top, width: d.width, height: d.height } : null }));
}

export function forget(name: string): void {
  store(forgetScreen($state.snapshot(kept) as KeptScreen[], name));
}

/** Change a kept screen's split when its open window is split again. */
export function keepSplit(name: string, split: Split): void {
  const k = kept.find((x) => x.name === name);
  if (k) store((($state.snapshot(kept) as KeptScreen[]).map((x) => (x.name === name ? { ...x, split } : x))));
}

type ScreenDetails = { screens: { label?: string; left?: number; top?: number; availLeft?: number; availTop?: number; width: number; height: number; isPrimary?: boolean }[] };

/** The displays attached to this computer, where the browser can list them (it may ask once); else none. */
export async function findDisplays(): Promise<Display[] | null> {
  if (typeof window === "undefined" || !("getScreenDetails" in window)) return null;
  try {
    const d = (await (window as unknown as { getScreenDetails: () => Promise<ScreenDetails> }).getScreenDetails()).screens;
    return displaysFrom(d.map((s) => ({ ...s, left: s.left ?? s.availLeft, top: s.top ?? s.availTop })));
  } catch {
    return null;
  }
}

/**
 * Open every kept screen in its place. A screen whose seat this table lacks is skipped; one whose display is not
 * found opens a window to drag there. Says what happened, in a line the GM reads.
 */
export async function openKept(linkOf: (seat: string) => string | undefined, seatName: (seat: string) => string | undefined): Promise<string> {
  const list = $state.snapshot(kept) as KeptScreen[];
  const displays = (await findDisplays()) ?? [];
  let done = 0;
  let blocked = 0;
  const notes: string[] = [];
  for (const k of list) {
    const join = linkOf(k.seat);
    if (!join || !seatName(k.seat)) {
      notes.push(`${k.name}: this table has no ${k.seat} role`);
      continue;
    }
    const d = placeKept(k, displays);
    if (k.at && !d) notes.push(`${k.name}: its display was not found, so it opened to drag there`);
    const win = openDisplay({ display: d, role: k.seat, name: k.name, href: displayLink(join, k.name, k.split), split: k.split });
    if (win) done++;
    else blocked++;
  }
  if (blocked) notes.push(`the browser held back ${blocked}: allow pop-ups (and window placement) for this site, then press again`);
  return [`Opened ${done} of ${list.length}.`, ...notes].join(" ");
}

export function resplit(key: string, split: Split): void {
  const w = opened.find((x) => x.key === key);
  if (!w) return;
  w.split = split;
  w.href = displayLink(w.href, w.name, split);
  if (w.win && !w.win.closed) w.win.location.href = w.href;
  else w.win = window.open(w.href, key, "popup");
}

export function closeDisplay(key: string): void {
  const i = opened.findIndex((x) => x.key === key);
  if (i < 0) return;
  opened[i]!.win?.close();
  opened.splice(i, 1);
}
