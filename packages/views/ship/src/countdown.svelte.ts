// The count to a craft's end (DS1; Alex, 27 Dec 2026: "the GM can countdown"). It is kept here and not in the card, so
// it goes on while the game master looks at something else; what it is set to do is written when it reaches nothing.
// Time is the campaign's own: while the clock runs it counts with it, and with the clock stopped it runs the clock
// itself in real time, stops on the very second, and plays what follows, its first moment slowed down to be seen.
import type { ShipNow, Workspace } from "../../../ui-contract/src/index.ts";

/** How slowly the first moment is played, for how long at the table, and how long the whole is played for, seconds. */
const SLOW = 0.04;
const SLOW_S = 5;
const AFTER_S = 20;
const TICK_MS = 200;

interface Count {
  id: string;
  name: string;
  /** The second it happens, on the clock's axis. */
  at_s: bigint;
  /** Writes it, dated that second: what went wrong, or nothing. */
  does: (at_s: bigint) => Promise<string | null>;
}

export const counting = $state<{ now: Count | null; left_s: number; busy: boolean; note: { id: string; text: string } | null }>({ now: null, left_s: 0, busy: false, note: null });

let timer: ReturnType<typeof setTimeout> | undefined;
let run = 0;
const wait = (ms: number) => new Promise<void>((r) => (timer = setTimeout(r, ms)));

/** Stopped before it reaches nothing: it never happens, and nothing was written. */
export function stopCount(ws: Workspace) {
  if (counting.busy) return;
  run++;
  clearTimeout(timer);
  if (driving) ws.setRate?.(0);
  driving = false;
  counting.now = null;
}
let driving = false;

/** Starts the count, `from_s` seconds long. One at a time: a second one takes the first one's place. */
export async function startCount(ws: Workspace, of: Omit<Count, "at_s">, from_s: number, ships: () => readonly ShipNow[]): Promise<void> {
  stopCount(ws);
  if (!ws.time || counting.busy) return;
  const mine = ++run;
  const start_s = ws.time.now_s;
  const at_s = start_s + BigInt(Math.max(0, Math.round(from_s)));
  counting.now = { ...of, at_s };
  counting.note = null;
  counting.left_s = Number(at_s - start_s);
  driving = (ws.time.rate || ws.clock?.rate || 0) === 0;
  if (driving && at_s > start_s) {
    ws.setRate?.(1);
    const t0 = performance.now();
    while (driving && ws.time.now_s < at_s) {
      await wait(TICK_MS);
      if (mine !== run) return;
      // Someone else has taken the clock (Run, a jump): count with it from here.
      if (ws.time.rate !== 1) driving = false;
      const to = start_s + BigInt(Math.floor((performance.now() - t0) / 1000));
      if (driving && to > ws.time.now_s) ws.stepCampaign?.((to < at_s ? to : at_s) - ws.time.now_s);
      counting.left_s = Math.max(0, Number(at_s - ws.time.now_s));
    }
    if (driving) ws.setRate?.(0);
  }
  while (ws.time.now_s < at_s) {
    await wait(TICK_MS);
    if (mine !== run) return;
    counting.left_s = Math.max(0, Number(at_s - ws.time.now_s));
  }
  counting.busy = true;
  const bad = await of.does(at_s).catch((e: unknown) => String(e));
  if (bad) counting.note = { id: of.id, text: bad };
  // Looked at on its second, stopped, until the picture has it.
  for (let i = 0; !bad && driving && i < 40 && !ships().some((s) => s.construct === of.id && s.broken); i++) await wait(100);
  counting.busy = false;
  counting.now = null;
  if (bad || !driving || mine !== run) return void (driving = false);
  await wait(500);
  for (const [rate, s] of [[SLOW, SLOW_S], [1, AFTER_S]] as const) {
    if (mine !== run || (ws.time as { rate: number }).rate !== 0) break;
    ws.setRate?.(rate);
    const [t0, from] = [performance.now(), ws.time.now_s];
    while (performance.now() - t0 < s * 1000) {
      await wait(TICK_MS);
      if (mine !== run) return;
      if (ws.time.rate !== rate) return void (driving = false);
      const to = from + BigInt(Math.floor(((performance.now() - t0) / 1000) * rate + (rate === 1 ? SLOW * SLOW_S : 0)));
      if (to > ws.time.now_s) ws.stepCampaign?.(to - ws.time.now_s);
    }
    ws.setRate?.(0);
  }
  driving = false;
}
