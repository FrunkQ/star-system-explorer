<!--
  The Switchboard (track PB2, handover/design/SSE4-playbook-and-switchboard-design.md section 3): everything the GM
  can show is a source on the left, everything that can show it a destination on the right, and a line joins them.
  Press Send to send the live view to Everyone; drag a source's dot onto a role, a screen or Everyone (or press the
  dot, then the destination); click a line, or a destination's hold switch, to hold it with a card and again to let it
  go; Hold all and Release all; Lift takes the top Everyone layer off; Undo and Redo step through tonight's board.
  Screens are dragged onto a role to move them, onto another screen to swap. The board itself (ui-contract board.ts)
  decides what each screen shows; this file only draws it and turns presses into board changes.
-->
<script lang="ts">
  import RoleCard from "./RoleCard.svelte";
  import LayoutPicker from "./LayoutPicker.svelte";
  import OnThisComputer from "./OnThisComputer.svelte";
  import { kept, openKept } from "./displays.svelte.ts";
  import GroundPick from "./GroundPick.svelte";
  import { SHIPPED_LAYOUTS, SYSTEM_INSTRUMENT, cardLabel, outputLink, addCard, addPreset, makeCard, back, drive, setFreedom, freedomOf, FREEDOMS, FREEDOM_WORDS, FREEDOM_GIVES, type Freedom, emptyPlaybook, findPage, findPreset, hold, holdAll, lift, moveScreen, presetsInView, rejoin, release, releaseAll, resolve, send, swapScreens, type Board, type Dest, type HoldCard, type HoldKind, holdKind, holdText, withWords, type Playbook as PlaybookDoc, type Preset, type Shown, type TablePort, AXIS, type SendFix, type ViewSession, type Workspace, knownAt, readyWords, emptyConsoles, putOn, takeOff, keepFrom, audiencesOf, itemTitle, keepTable, updatePreset, showOf, wholeTable, EVERY_ROLE, type ConsoleItem, type Waiting } from "../../../ui-contract/src/index.ts";
  import Playbook from "./Playbook.svelte";
  import PresetMonitor from "./PresetMonitor.svelte";
  import ConsoleRow from "./ConsoleRow.svelte";
  import { clearExample, setUpExample } from "./example-table.ts";
  import { firePreset as fireAt } from "./fire.ts";
  import { justSent, noteSent, type JustSent } from "./fired.svelte.ts";

  let { table, ws, session, onopenseats }: { table: TablePort; ws?: Workspace; session?: ViewSession; onopenseats?: () => void } = $props();

  const st = $derived(table.state);
  const board = $derived(st.board);
  const live = $derived(table.live());
  const goes = $derived(table.goes?.() ?? "");
  // The GM's own view as a photograph (PV2): held from players until the GM lets it go, warned here first.
  const own = $derived(table.own?.state() ?? "none");
  const words = (s: Shown) => ("off" in s ? (s.card ? s.card : "screens dark") : (s.title ?? "the opening place"));
  const cardWords = cardLabel;
  // What a destination shows now, in words, and whether it is held.
  function showing(b: Board, role: string, screen?: string): { text: string; held: boolean } {
    const r = resolve(b, role, screen);
    return r.held ? { text: `held: ${cardWords(r.held)}`, held: true } : { text: words(r.shown), held: false };
  }
  const roles = $derived(st.roles.map((r) => ({ ...r, screens: Object.entries(board.screens).filter(([, s]) => s.role === r.id) })));
  const evText = $derived(showing(board, "").text);
  const heldCount = $derived(Object.values(board.lines).filter((l) => l?.held).length + (board.all ? 1 : 0));
  // The card a click holds with: the kind used last (6.2), plain to begin with.
  let lastCard = $state<HoldCard>("plain");
  // Screens on this computer (PB9): the displays panel, opened from the Screens heading.
  let otc = $state(false);
  let myScreens = $state<string | null>(null);

  // The Playbook (PB3): kept with the campaign in the workspace; the open page and folded sections are this device's.
  const pb = $derived(ws?.playbook ?? emptyPlaybook());
  const bookmarks = $derived(ws?.bookmarks ?? []);
  const loadPref = (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  const savePref = (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private window: the choice lasts this visit */
    }
  };
  let pageId = $state<string | null>(loadPref("sse4.playbook.page"));
  let folded = $state<Set<string>>(new Set(JSON.parse(loadPref("sse4.playbook.folded") ?? "[]") as string[]));
  $effect(() => savePref("sse4.playbook.page", pageId ?? ""));
  $effect(() => savePref("sse4.playbook.folded", JSON.stringify([...folded])));
  let selected = $state<string | null>(null);
  let editing = $state(false);
  function setPlaybook(next: PlaybookDoc, select?: string) {
    if (ws) ws.playbook = next;
    if (select) ((selected = select), (editing = true));
    if (selected && !findPreset(next, selected)) ((selected = null), (editing = false));
  }
  const FIX_WORDS = { share: "Share what everyone knows", tell: "Tell them", orbits: "Tell them the orbits" } as const;
  const FIX_SAYS = { share: "This role will also know whatever everyone has been shown, now and later. Its card turns it off again.", tell: "They now know of the place and the thing in this send", orbits: "They now know where the worlds they have heard of are" } as const;
  let revealNote = $state<string | null>(null);
  function firePreset(p: Preset, at?: Dest) {
    void fireAt(table, ws, session, p, destName, at).then((said) => said && (revealNote = said));
  }
  // Consoles (CN1): what each role keeps on its screen. Kept with the campaign; putting a thing there tells nobody of it.
  const consoles = $derived(ws?.consoles ?? emptyConsoles());
  const waits = $derived(table.waits?.() ?? {});
  function putConsole(of: string, what: { here: true } | { postcard: string } | { tag: string }): string | null {
    if (!ws) return null;
    let it: { postcard: string } | { tag: string };
    if ("here" in what) {
      if (!ws.markHere) return null;
      const b = ws.markHere();
      ws.bookmarks = addCard(bookmarks, b);
      it = { postcard: b.id };
    } else it = what;
    const next = putOn(consoles, of, it);
    ws.consoles = next;
    return next.items.find((i) => i.to === of && ("tag" in it ? i.tag === it.tag : i.postcard === it.postcard))?.id ?? null;
  }
  /** Tell whoever the entry is for about what waits on it: the same words the eye says, at the campaign's now. */
  async function tellWaiting(item: ConsoleItem, list: readonly Waiting[]) {
    if (!session || !ws) return;
    const now = knownAt(ws);
    const who = audiencesOf(item, st.roles.map((r) => ({ id: r.id, audience: r.audience ?? "everyone" })));
    let bad: string | null = null;
    for (const audience of who)
      for (const w of list) {
        const res = await session.send({ kind: "set_known", address: w.address, audience, landmark: "known", scope: "this", ...now });
        if (res.status !== "applied") bad ??= res.status === "refused" ? res.reason : res.status === "error" ? res.message : res.status;
      }
    const what = list.length === 1 ? list[0]!.name : `${list.length} things`;
    revealNote = bad ? `${what}: not told (${bad}).` : `Told ${item.to === "everyone" ? "the table" : destName(`role:${item.to}`)} of ${what}.`;
    ws.notePhysics();
  }
  /** The press beside "they do not know…": what they lack, put right for that line's role (players-see.ts `sendFix`). */
  const roleOf = (d: Dest) => (d === "everyone" ? "table" : d.startsWith("role:") ? d.slice(5) : (board.screens[d.slice(7)]?.role ?? "table"));
  const canFix = (d: Dest) => {
    const f = st.fixes?.[d];
    // A screen of a role whose own line already has the press needs no second one.
    if (d.startsWith("screen:") && st.fixes?.[`role:${roleOf(d)}`]) return null;
    return f && session && ws && (f.do !== "share" || table.seats) ? f : null;
  };
  async function putRight(dest: Dest, f: SendFix) {
    if (!session || !ws) return;
    const role = roleOf(dest);
    if (f.do === "share") return void table.seats?.update(role, { withTable: true });
    const audience = dest === "everyone" ? "everyone" : (st.roles.find((r) => r.id === role)?.audience ?? "everyone");
    const res = await session.send({ kind: "set_known", address: f.things[0]!, audience, landmark: "known", ...(f.do === "orbits" ? { field: AXIS } : {}), scope: { list: [...f.things] }, ...knownAt(ws) });
    const bad = res.status === "applied" ? null : res.status === "refused" ? res.reason : res.status === "error" ? res.message : res.status;
    revealNote = bad ? `Not told (${bad}).` : `Told ${audience === "everyone" ? "the table" : destName(`role:${role}`)}${f.do === "orbits" ? " the orbits" : ""}.`;
    ws.notePhysics();
  }
  function showItem(item: ConsoleItem) {
    const dest: Dest = item.to === "everyone" ? "everyone" : `role:${item.to}`;
    const title = itemTitle(item, { bookmarks, tags: ws?.tags ?? null });
    let s: Shown | null;
    if (item.postcard) s = showOf({ id: "", title, to: item.to, steps: [] }, { show: { bookmark: item.postcard } }, bookmarks);
    else {
      // A tag's list opens over whatever that screen shows now.
      const now = resolve(board, item.to === "everyone" ? "" : item.to).shown;
      s = { ...("scope" in now ? now : table.live()), title, console: item.id } as Shown;
    }
    if (!s) return;
    noteSent(s, dest);
    act((b) => send(b, dest, s, "live"));
  }
  // The example table: offered only on a board with nothing of the GM's own on it, and cleared at a press.
  let exampleBusy = $state(false);
  let exampleSaid = $state<string | null>(null);
  const bare = $derived(st.roles.length <= 1 && !consoles.items.length && pb.chapters.every((c) => c.pages.every((p) => p.sections.every((s) => !s.presets.length))));
  async function example(f: typeof setUpExample) {
    if (!session || !ws || exampleBusy) return;
    exampleBusy = true;
    exampleSaid = await f(session, ws, table).catch((e: unknown) => String((e as Error).message ?? e));
    if (ws.consoles?.example) pageId = ws.consoles.example.pages[0] ?? pageId;
    exampleBusy = false;
  }
  /** One preset that sets every screen as it is now (CN1), on the open page, named ready to change. */
  function keepSetup(into?: string) {
    if (!ws) return;
    const k = keepTable(board, st.roles.map((r) => r.id), bookmarks);
    if (!k) return;
    ws.bookmarks = k.bookmarks;
    if (into) return setPlaybook(updatePreset(pb, into, { steps: [k.step] }));
    const page = findPage(pb, pageId)?.page;
    const section = page?.sections.find((x) => !folded.has(x.id)) ?? page?.sections[0];
    const r = addPreset(pb, section?.id ?? "", { title: "Every screen", to: "everyone", steps: [k.step] });
    setPlaybook(r.pb, r.id);
  }
  // Keep on Live (4.4): bookmark where the GM is and put it on the open page as a preset for Everyone, named ready to change.
  function keepLive() {
    if (!ws?.markHere) return;
    const b = ws.markHere();
    ws.bookmarks = addCard(bookmarks, b);
    const page = findPage(pb, pageId)?.page;
    const section = page?.sections.find((x) => !folded.has(x.id)) ?? page?.sections[0];
    const r = addPreset(pb, section?.id ?? "", { title: b.name, to: "everyone", steps: [{ show: { bookmark: b.id } }] });
    setPlaybook(r.pb, r.id);
  }
  // The dial (PV1, what players see design 4.2): Watch, Look, Adjust or Roam per role or screen; one at Watch can be driven from the chart.
  const destName = (d: Dest) => (d === "everyone" ? "Everyone" : d.startsWith("role:") ? (st.roles.find((r) => `role:${r.id}` === d)?.label ?? d.slice(5)) : (board.screens[d.slice(7)]?.name ?? "a screen"));
  function startDriving(d: Dest) {
    act((b) => drive(b, d));
    // The GM's stage opens; as they fly, the screen follows.
    if (ws) ws.screen = "system";
  }
  // Keep on the "just now" strip: the send becomes a bookmark (its place and thing) and a preset on the open page.
  function keepSent(j: JustSent) {
    if (!ws || "off" in j.shown) return;
    const list = ws.bookmarks ?? [];
    // The send was a postcard (PV1): its whole record becomes the bookmark.
    const sh = j.shown;
    const b = makeCard(list, { scope: sh.scope, now_yr: sh.at_yr ?? ws.now_yr, instrument: sh.instrument ?? SYSTEM_INSTRUMENT, ...(sh.scale ? { scale: sh.scale } : {}), ...(sh.above ? { above: sh.above } : {}), ...(sh.site ? { site: sh.site } : {}), ...(sh.view ? { view: sh.view } : {}), selected: sh.selected ?? null, ...(sh.pose ? { pose: sh.pose } : {}) }, sh.title ?? "Sent", "");
    ws.bookmarks = addCard(list, b);
    const page = findPage(pb, pageId)?.page;
    const section = page?.sections.find((x) => !folded.has(x.id)) ?? page?.sections[0];
    const to = j.dest === "everyone" ? "everyone" : j.dest.startsWith("role:") ? j.dest.slice(5) : (board.screens[j.dest.slice(7)]?.role ?? "everyone");
    const r = addPreset(pb, section?.id ?? "", { title: b.name, to, steps: [{ show: { bookmark: b.id } }] });
    setPlaybook(r.pb, r.id);
  }
  function dragPreset(e: PointerEvent, id: string) {
    startDrag(e, { kind: "source", id });
  }

  const act = (f: (b: Board) => Board) => table.act(f);
  function sendLive(dest: Dest) {
    const live = table.live();
    noteSent(live, dest);
    act((b) => send(b, dest, live, "live"));
  }
  function toggleHold(dest: Dest, role: string, screen?: string) {
    const line = board.lines[dest];
    if (line?.held) act((b) => release(b, dest));
    else
      act((b) =>
        hold(
          b,
          dest,
          lastCard,
          st.roles.map((r) => r.id),
        ),
      );
    void role;
    void screen;
  }
  function chooseCard(dest: Dest, c: HoldCard) {
    // A click holds with the kind used last (6.2); a particular card or typed words are for this moment only.
    if (holdText(c) === null) lastCard = c;
    act((b) => hold(b, dest, c));
  }
  // The role card (PB7): undefined closed, null adding a role, else the role open.
  let card = $state<string | null | undefined>(undefined);
  // A game for one (CN2): the table's own screen plays every role there is.
  const solo = $derived(table.seats?.plan().seats.find((s) => s.id === "table")?.plays === EVERY_ROLE);
  const labelOf = (id: string) => st.roles.find((r) => r.id === id)?.label ?? id;
  const playedOn = (id: string) => st.roles.find((r) => r.also?.includes(id) && Object.values(board.screens).some((s) => s.role === r.id))?.label;
  // A role's layout (PB13): its name on the heading opens the list and the editor.
  let layoutOf = $state<string | null>(null);
  const layoutWords = (role: string) => {
    const sc = table.seats?.plan().seats.find((x) => x.id === role)?.screens?.[0] ?? "";
    return SHIPPED_LAYOUTS.find((l) => l.file === sc)?.label.replace(/ \(.*\)$/, "") ?? ws?.layouts?.find((d) => d.id === sc)?.label ?? sc;
  };
  const asks = (role: string) => table.seats?.requests().filter((q) => q.seat === role).length ?? 0;
  // The clean output link (PB8, design 9): copied, never opened here.
  let copiedOut = $state<string | null>(null);
  function copyOut(key: string, href: string) {
    navigator.clipboard?.writeText(href).catch(() => {});
    copiedOut = key;
    setTimeout(() => (copiedOut = copiedOut === key ? null : copiedOut), 1500);
  }
  // The line card's choices (PB5): a kind, a particular card from the stack's list, or words typed now.
  const cards = $derived(st.cards ?? []);
  let ownWords = $state<Dest | null>(null);
  function cardValue(c: HoldCard): string {
    const text = holdText(c);
    if (text === null) return holdKind(c)!;
    const i = cards.findIndex((x) => x.words === text);
    return i >= 0 ? `card:${i}` : "own";
  }
  // A new kind or words keep the card's ground (PC5): the Ground row changes only the ground.
  function pickCard(dest: Dest, held: HoldCard, v: string) {
    if (v === "own") return void (ownWords = dest);
    ownWords = null;
    if (v.startsWith("card:")) {
      const c = cards[Number(v.slice(5))];
      if (c) chooseCard(dest, withWords(held, { text: c.words }));
    } else chooseCard(dest, withWords(held, v as HoldKind));
  }

  // Dragging: a source's dot onto a destination; a screen onto a role (move) or another screen (swap). Every drag has
  // a press-then-press twin: press the dot (or a screen's grip), then press where it goes.
  let armed = $state<{ kind: "source"; id: string } | { kind: "screen"; id: string } | null>(null);
  let dragging = $state(false);
  function destAt(x: number, y: number): HTMLElement | null {
    return (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-dest], [data-console]") ?? null;
  }
  function drop(el: HTMLElement | null) {
    const a = armed;
    armed = null;
    if (!a || !el) return;
    // Onto a console: kept there. A preset's postcards go; the rest of it is not a thing to keep.
    if (el.dataset.console) {
      if (a.kind !== "source") return;
      if (a.id === "live") return void putConsole(el.dataset.console, { here: true });
      for (const x of findPreset(pb, a.id)?.preset.steps ?? []) if ("show" in x) putConsole(el.dataset.console, { postcard: x.show.bookmark });
      return;
    }
    const dest = el.dataset.dest as Dest;
    if (a.kind === "source") {
      if (a.id === "live") return sendLive(dest);
      const p = findPreset(pb, a.id)?.preset;
      return void (p && firePreset(p, dest));
    }
    if (dest.startsWith("role:")) act((b) => moveScreen(b, a.id, dest.slice(5)));
    else if (dest.startsWith("screen:") && dest.slice(7) !== a.id) act((b) => swapScreens(b, a.id, dest.slice(7)));
  }
  function pressDest(e: MouseEvent | KeyboardEvent) {
    if (!armed) return;
    e.stopPropagation();
    drop(e.currentTarget as HTMLElement);
  }
  function startDrag(e: PointerEvent, what: NonNullable<typeof armed>) {
    if (e.button !== 0) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let moved = false;
    const move = (m: PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) > 6) ((moved = true), (dragging = true), (armed = what));
      if (moved) pointer = { x: m.clientX, y: m.clientY };
    };
    const up = (u: PointerEvent) => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      dragging = false;
      pointer = null;
      if (moved) drop(destAt(u.clientX, u.clientY));
      else armed = armed && armed.kind === what.kind && armed.id === what.id ? null : what;
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  }
  let pointer = $state<{ x: number; y: number } | null>(null);

  // The lines, drawn over the board from each source's dot to what it reaches. Measured after layout.
  let root: HTMLElement | undefined = $state();
  let paths = $state<{ driving?: boolean; key: string; d: string; held: boolean; faint: boolean; mid: { x: number; y: number }; dest: Dest; role: string; screen?: string }[]>([]);
  let drag = $state<string | null>(null);
  function measure() {
    if (!root) return;
    const box = root.getBoundingClientRect();
    const dotAt = (id: string) => {
      const r = (root!.querySelector<HTMLElement>(`[data-source-dot="${CSS.escape(id)}"]`) ?? root!.querySelector<HTMLElement>('[data-source-dot="live"]'))?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top } : null;
    };
    const liveDot = dotAt("live");
    if (!liveDot) return;
    const out: typeof paths = [];
    const layered = board.over.length > 0;
    for (const el of root.querySelectorAll<HTMLElement>("[data-dest]")) {
      const dest = el.dataset.dest as Dest;
      const line = board.lines[dest];
      const isLayer = dest === "everyone" && layered;
      if (!line && !isLayer) continue;
      const r = el.getBoundingClientRect();
      const x1 = r.left - box.left - 4;
      const y1 = r.top + Math.min(r.height / 2, 20) - box.top;
      // From the preset that sent it, when its row is in view; else from Live.
      const from = isLayer ? (board.over_from ?? [])[board.over.length - 1] : line?.from;
      const { x: sx, y: sy } = (from && from !== "live" ? dotAt(from) : null) ?? liveDot;
      const cx = (sx + x1) / 2;
      const role = el.dataset.role ?? "";
      const screen = el.dataset.screen;
      out.push({ driving: board.driving === dest, key: dest, d: `M${sx},${sy} C${cx},${sy} ${cx},${y1} ${x1},${y1}`, held: !!board.all || (!!line?.held && !isLayer), faint: layered && !isLayer, mid: { x: cx, y: (sy + y1) / 2 }, dest, role, ...(screen ? { screen } : {}) });
    }
    paths = out;
    const ad = armed?.kind === "source" ? (dotAt(armed.id) ?? liveDot) : liveDot;
    drag = pointer && armed ? `M${ad.x},${ad.y} L${pointer.x - box.left},${pointer.y - box.top}` : null;
  }
  $effect(() => {
    void board;
    void st.roles;
    void pointer;
    void pb;
    void pageId;
    void folded;
    void selected;
    void editing;
    requestAnimationFrame(measure);
  });
  $effect(() => {
    if (!root) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(root);
    addEventListener("scroll", measure, true);
    return () => (ro.disconnect(), removeEventListener("scroll", measure, true));
  });

  function key(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, select, [contenteditable]")) return;
    if (e.key === "Escape" && armed) return void (armed = null);
    if ((e.key === "h" || e.key === "H") && !e.ctrlKey && !e.metaKey && !e.altKey) return void (e.preventDefault(), act((b) => (b.all ? releaseAll(b) : holdAll(b, lastCard === "joke" ? "plain" : lastCard))));
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") return void (e.preventDefault(), e.stopPropagation(), e.shiftKey ? table.redo() : table.undo());
    // Keys 1 to 9 fire the presets in view on the open page, in order (4.5).
    if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const page = findPage(pb, pageId)?.page;
      const p = page ? presetsInView(page, folded)[Number(e.key) - 1] : undefined;
      if (p) (e.preventDefault(), firePreset(p));
    }
  }
  let copied = $state(false);
</script>

{#snippet cardCtl(dest: Dest, label: string, held: HoldCard)}
  {@const v = ownWords === dest ? "own" : cardValue(held)}
  <select aria-label="Holding card for {label}" data-card={dest} onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.stopPropagation()} onchange={(e) => pickCard(dest, held, (e.currentTarget as HTMLSelectElement).value)} value={v}>
    <option value="plain">Plain ({cards.filter((c) => c.kind === "plain").length})</option>
    <option value="joke">A joke ({cards.filter((c) => c.kind === "joke").length})</option>
    <option value="quote">A quote ({cards.filter((c) => c.kind === "quote").length})</option>
    <option value="blank">Dark</option>
    <option value="own">My own words…</option>
    {#each [["plain", "Plain cards"], ["joke", "Jokes"], ["quote", "Quotes"]] as [kind, head] (kind)}
      <optgroup label={head}>
        {#each cards as c, i (i)}{#if c.kind === kind}<option value={`card:${i}`}>{c.words}</option>{/if}{/each}
      </optgroup>
    {/each}
  </select>
  {#if v === "own"}
    <!-- svelte-ignore a11y_autofocus -->
    <input class="own" aria-label="Words for {label}'s screens" data-card-words={dest} placeholder="Stand by" value={holdText(held) ?? ""} autofocus onclick={(e) => e.stopPropagation()} onkeydown={(e) => (e.stopPropagation(), e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur())} onchange={(e) => { const t = (e.currentTarget as HTMLInputElement).value.trim(); if (t) chooseCard(dest, withWords(held, { text: t })); }} />
  {/if}
  <GroundPick card={held} {bookmarks} {label} onpick={(c) => chooseCard(dest, c)} />
{/snippet}

{#snippet consoleOf(of: string, label: string)}
  {#if ws}
    <ConsoleRow {of} {label} items={consoles.items.filter((i) => i.to === of)} {waits} {bookmarks} tags={ws.tags ?? null} roles={st.roles} armed={armed?.kind === "source"} ondrop={drop} onput={(w) => putConsole(of, w)} ontake={(id) => ws && (ws.consoles = takeOff(consoles, id))} ontell={tellWaiting} onshow={showItem} onexcept={(id, roles) => ws && (ws.consoles = keepFrom(consoles, id, roles))} />
  {/if}
{/snippet}

<!-- A send that shows its screens little or nothing says so beside its name. -->
{#snippet less(dest: Dest)}{#if st.gets?.[dest]}{@const fix = canFix(dest)}<span class="less" data-dest-gets={dest}>: {st.gets[dest]}</span>{#if fix}&nbsp;<button type="button" class="quiet" data-dest-fix={fix.do} title={FIX_SAYS[fix.do]} onclick={(e) => (e.stopPropagation(), void putRight(dest, fix))} onkeydown={(e) => e.stopPropagation()}>{FIX_WORDS[fix.do]}</button>{/if}{/if}{/snippet}

{#snippet dialCtl(dest: Dest, stop: Freedom, label: string)}
  <select class="quiet dial" class:watch={stop === "watch"} aria-label="How much of {label} is theirs" data-freedom={dest} value={stop} title={FREEDOM_GIVES[stop]} onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.stopPropagation()} onchange={(e) => act((b) => setFreedom(b, dest, (e.currentTarget as HTMLSelectElement).value as Freedom))}>
    {#each FREEDOMS as f (f)}<option value={f} title={FREEDOM_GIVES[f]}>{FREEDOM_WORDS[f]}</option>{/each}
  </select>
  {#if stop === "watch"}
    {#if board.driving === dest}<button type="button" class="pri" data-let-go={dest} onclick={(e) => (e.stopPropagation(), act((b) => drive(b, null)))}>Let go</button>
    {:else}<button type="button" class="quiet" data-drive={dest} onclick={(e) => (e.stopPropagation(), startDriving(dest))} title="Drive it: your chart becomes its picture, drawn as its role knows it">Drive</button>{/if}
  {/if}
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class="sb" bind:this={root} aria-label="Switchboard" onkeydown={key} data-switchboard data-armed={armed ? `${armed.kind}:${armed.id}` : undefined}>
  <header class="top">
    <h2>Switchboard</h2>
    {#if st.link}
      <span class="onair" data-on-air>On air · {st.players} {st.players === 1 ? "screen" : "screens"}{heldCount ? ` · ${heldCount} held` : ""}</span>
    {:else}
      <button type="button" class="pri" data-go-on-air onclick={() => table.start()}>Go on air</button>
    {/if}
    {#if board.driving}<span class="driving" data-driving={board.driving}>You are driving {destName(board.driving)} <button type="button" class="quiet" data-let-go onclick={() => act((b) => drive(b, null))}>Let go</button></span>{/if}
    <span class="grow"></span>
    <button type="button" data-board-undo disabled={!st.can_undo} onclick={() => table.undo()} title="Take back the last change to what screens show (Ctrl Z)">Undo</button>
    <button type="button" data-board-redo disabled={!st.can_redo} onclick={() => table.redo()} title="Ctrl Shift Z">Redo</button>
    <button type="button" class="strong" data-hold-all aria-pressed={!!board.all} onclick={() => act((b) => (b.all ? releaseAll(b) : holdAll(b, "plain")))} title="Hold every screen (H). Release all puts back each line as it was.">{board.all ? "Release all" : "Hold all"}</button>
  </header>
  {#if st.problem}<p class="problem" role="alert" data-room-problem>{st.problem}</p>{/if}
  {#if st.travel && table.play}
    <!-- A travelogue on air (TL5, travelogues design 6.3): a light per screen, and one Play starts them together. -->
    <section class="travel" data-travel-ready aria-label="Travelogue on air">
      <strong>▶ {st.travel.title}</strong>
      <span class="lights">
        {#each st.travel.lights as l (l.id)}<span class="light {l.state}" data-ready-light={l.id} data-state={l.state} title="{l.name}: {l.state === 'ready' ? 'ready' : l.state === 'getting' ? 'getting ready' : l.state === 'failed' ? 'cannot draw the zoom, will fade in' : 'no word yet'}">●</span>{/each}
      </span>
      <span class="sub">{readyWords(st.travel.lights)}</span>
      <button type="button" class="pri" data-travel-play onclick={() => table.play?.()}>Play</button>
    </section>
  {/if}
  <p class="hint">{armed ? (armed.kind === "source" ? "Now press where it goes: Everyone, a role or a screen. Escape to stop." : "Now press a role to move it there, or another screen to swap.") : "Send puts your view on every screen. Drag a dot to a role or a screen, or press it and then the place. Click a line to hold it."}</p>

  <div class="cols">
    <div class="sources">
      {#if selected && findPreset(pb, selected)}
        <PresetMonitor
          {pb}
          id={selected}
          {board}
          {bookmarks}
          roles={st.roles}
          layouts={[...SHIPPED_LAYOUTS.filter((l) => l.file).map((l) => ({ id: l.file, label: l.label })), ...(ws?.layouts ?? []).map((d) => ({ id: d.id, label: d.label }))]}
          bind:editing
          markHere={ws?.markHere}
          onchange={(next) => setPlaybook(next)}
          onbookmarks={(next) => ws && (ws.bookmarks = next)}
          onfire={firePreset}
          onretable={keepSetup}
          onclose={() => ((selected = null), (editing = false))}
        />
        <!-- Live stays a source while a preset is in the monitor: its dot is still here to drag. -->
        <p class="sub livebar">Live · {words(live)} <button type="button" class="dot" class:on={armed?.kind === "source" && armed.id === "live"} data-source-dot="live" aria-label="Send Live somewhere: press, then press where it goes" onpointerdown={(e) => startDrag(e, { kind: "source", id: "live" })}></button></p>
      {:else}
      <article class="live" data-source="live">
        <header>
          <span><b>Live</b> · <span data-live-title>{words(live)}</span></span>
          <span class="acts">
            {#if ws?.markHere}<button type="button" data-keep-live onclick={keepLive} title="Keep a postcard of where you are, on this page as a preset">Keep</button>{/if}
            <button type="button" class="pri" data-send-live onclick={() => sendLive("everyone")} title="Send your view to every screen">Send</button>
          </span>
        </header>
        <p class="sub">Your view, as each screen's role knows it. Only you see it until you send.</p>
        {#if goes}<p class="sub" data-live-goes>{goes}</p>{/if}
        {#if own !== "none"}<p class="sub warn" data-own-view-warning><label><input type="checkbox" data-own-view checked={own === "shown"} onchange={(e) => table.own?.set(e.currentTarget.checked)} /> Let players see my own view.</label> It may show what only you know: secrets, unscanned worlds, GM notes. Tick, then send.</p>{/if}
        <footer>
          <span class="sub">drag</span>
          <button type="button" class="dot" class:on={armed?.kind === "source"} data-source-dot="live" aria-label="Send Live somewhere: press, then press where it goes" aria-pressed={armed?.kind === "source"} onpointerdown={(e) => startDrag(e, { kind: "source", id: "live" })} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), (armed = armed ? null : { kind: "source", id: "live" }))}></button>
        </footer>
      </article>
      {/if}
      <Playbook {pb} {board} {bookmarks} roles={st.roles} bind:pageId bind:folded {selected} armed={armed?.kind === "source" && armed.id !== "live" ? armed.id : null} onchange={setPlaybook} onselect={(id) => ((selected = id), (editing = false))} onfire={firePreset} ondrag={dragPreset} />
      {#if revealNote}<p class="sub" role="status" data-reveal-note>{revealNote}</p>{/if}
      {#if justSent().length}
        <section class="just" aria-label="Just now" data-just-now>
          <h4>Just now</h4>
          <ol>
            {#each justSent() as j (j.id)}
              <li data-just={j.id}>
                <span class="jt">{"off" in j.shown ? "" : (j.shown.title ?? "the opening place")} <span class="sub">to {destName(j.dest)} · {j.at}</span></span>
                {#if ws}<button type="button" class="quiet" data-just-keep={j.id} onclick={() => keepSent(j)} title="Keep it as a preset on this page">Keep</button>{/if}
                <button type="button" class="quiet" data-just-again={j.id} onclick={() => (noteSent(j.shown, j.dest), act((b) => send(b, j.dest, j.shown, "live")))} title="Send it again">Again</button>
              </li>
            {/each}
          </ol>
        </section>
      {/if}
    </div>

    <div class="dests">
      <header class="dhead">
        <h3>Screens</h3>
        {#if st.link}
          <button type="button" data-copy-link onclick={() => (navigator.clipboard?.writeText(st.link!).catch(() => {}), (copied = true), setTimeout(() => (copied = false), 1500))}>{copied ? "Link copied" : "Copy the players' link"}</button>
          <a href={st.link} target="_blank" rel="noopener" data-players-link={st.link}>Open a screen here</a>
          <button type="button" data-otc-toggle aria-expanded={otc} onclick={() => (otc = !otc)}>On this computer…</button>
          {#if kept.length && !otc}<button type="button" data-open-my-screens title={kept.map((k) => k.name).join(", ")} onclick={async () => (myScreens = await openKept((r) => table.links(r)[0]?.href, (id) => st.roles.find((r) => r.id === id)?.label))}>Open my screens ({kept.length})</button>{/if}
        {/if}
        {#if ws && st.roles.length > 1}<button type="button" data-keep-setup onclick={() => keepSetup()} title="One preset that puts every screen back as it is now">Keep this set-up</button>{/if}
        {#if table.seats}<button type="button" data-add-role aria-expanded={card === null} onclick={() => (card = card === null ? undefined : null)}>+ Add a role</button>{#if solo || st.roles.some((r) => r.id !== "table" && !r.sealed)}<button type="button" data-solo aria-pressed={solo} title="A game for one: the players' own link gets a tab for each role, and knows what any of them knows" onclick={() => table.seats?.update("table", { plays: solo ? null : EVERY_ROLE })}>One player, every role</button>{/if}{:else if onopenseats}<button type="button" data-open-seats onclick={onopenseats}>Roles…</button>{/if}
      </header>
      {#if myScreens && !otc}<p class="sub" data-my-screens-said>{myScreens}</p>{/if}
      {#if otc && st.link}<OnThisComputer roles={st.roles} linkOf={(r) => table.links(r)[0]?.href} onclose={() => (otc = false)} />{/if}
      {#if card === null && table.seats}<RoleCard {table} {ws} seats={table.seats} role={null} onclose={() => (card = undefined)} />{/if}

      <div class="everyone" class:layer={board.over.length > 0} data-dest="everyone" data-role="" role="button" tabindex="0" onclick={pressDest} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && pressDest(e)}>
        <span><b>Everyone</b> · <span data-dest-shows>{board.over.length ? `${words(board.over[board.over.length - 1]!)}, over the set-up` : evText}{@render less("everyone")}</span></span>
        <span class="acts">
          {#if board.over.length}<button type="button" data-lift onclick={(e) => (e.stopPropagation(), act(lift))} title="Take this off; every screen goes back to what it had">Lift</button>{/if}
          {@render dialCtl("everyone", freedomOf(board, ""), "Everyone")}
          <button type="button" class="quiet" data-hold="everyone" aria-pressed={!!board.lines.everyone?.held} onclick={(e) => (e.stopPropagation(), toggleHold("everyone", ""))}>{board.lines.everyone?.held ? "Release" : "Hold"}</button>
          {#if board.lines.everyone?.held}{@render cardCtl("everyone", "Everyone", board.lines.everyone.held)}{/if}
        </span>
      </div>
      {@render consoleOf("everyone", "Everyone")}

      {#each roles as r (r.id)}
        {@const own = board.lines[`role:${r.id}`]}
        {@const sh = showing(board, r.id)}
        <section class="role" data-role-id={r.id}>
          <div class="rhead" class:held={sh.held} data-dest={`role:${r.id}`} data-role={r.id} role="button" tabindex="0" onclick={pressDest} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && pressDest(e)}>
            <span
              >{#if table.seats}<button type="button" class="rname" data-role-open={r.id} aria-expanded={card === r.id} title="The role card: name, what it knows, layout, links and more" onclick={(e) => armed || (e.stopPropagation(), (card = card === r.id ? undefined : r.id))}><b>{r.label}</b></button>{:else}<b>{r.label}</b>{/if}{#if r.sealed}<span class="sub"> · sealed</span>{/if}{#if r.also?.length}<span class="sub" data-also-plays>&nbsp;· also plays {r.id === "table" && solo ? "every role" : r.also.map(labelOf).join(", ")}</span>{/if}{#if board.redirects[r.id]}<span class="sub" data-redirected> · to {roles.find((x) => x.id === board.redirects[r.id])?.label ?? board.redirects[r.id]}'s screens</span>{/if}{#if asks(r.id)}<span class="asks" data-role-asks={r.id} title="Requests waiting: open the role card">{asks(r.id)} asking</span>{/if}{#if table.seats && !r.sealed}<button type="button" class="lchip" data-role-layout-chip={r.id} aria-expanded={layoutOf === r.id} title="The layout this role's screens open" onclick={(e) => armed || (e.stopPropagation(), (layoutOf = layoutOf === r.id ? null : r.id))}>{layoutWords(r.id)} ▾</button>{/if}</span
            >
            <span class="sub" data-dest-shows>{own ? sh.text : sh.held ? sh.text : `with Everyone`}{#if own}{@render less(`role:${r.id}`)}{/if}</span>
            <span class="acts">
              {#if own && !own.held && own.before !== undefined}<button type="button" class="quiet" data-back={`role:${r.id}`} onclick={(e) => (e.stopPropagation(), act((b) => back(b, `role:${r.id}`)))} title="What it had before this send">Back</button>{/if}
              {#if own && !own.for_hold}<button type="button" class="quiet" data-rejoin={`role:${r.id}`} onclick={(e) => (e.stopPropagation(), act((b) => rejoin(b, `role:${r.id}`)))}>With Everyone</button>{/if}
              {@render dialCtl(`role:${r.id}`, freedomOf(board, r.id), r.label)}
              <button type="button" class="quiet" data-hold={`role:${r.id}`} aria-pressed={!!own?.held} onclick={(e) => (e.stopPropagation(), toggleHold(`role:${r.id}`, r.id))}>{own?.held ? "Release" : "Hold"}</button>
              {#if own?.held}{@render cardCtl(`role:${r.id}`, r.label, own.held)}{/if}
            </span>
          </div>
          <!-- One role alone has Everyone's; a sealed role's players are sent nothing by name. -->
          {#if roles.length > 1 && !r.sealed}{@render consoleOf(r.id, r.label)}{/if}
          {#if card === r.id && table.seats}<RoleCard {table} {ws} seats={table.seats} role={r.id} onclose={() => (card = undefined)} />{/if}
          {#if layoutOf === r.id && table.seats}<LayoutPicker seats={table.seats} role={r.id} {ws} {session} {live} onclose={() => (layoutOf = null)} />{/if}
          {#each r.screens as [id, s] (id)}
            {@const mineLine = board.lines[`screen:${id}`]}
            {@const ss = showing(board, r.id, id)}
            <div class="screen" class:held={ss.held} class:armed={armed?.kind === "screen" && armed.id === id} data-dest={`screen:${id}`} data-role={r.id} data-screen={id} role="button" tabindex="0" onclick={pressDest} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && pressDest(e)}>
              <button type="button" class="grip" aria-label="Move {s.name}: press, then press a role, or another screen to swap" aria-pressed={armed?.kind === "screen" && armed.id === id} onpointerdown={(e) => (e.stopPropagation(), startDrag(e, { kind: "screen", id }))} onclick={(e) => e.stopPropagation()} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), e.stopPropagation(), (armed = armed ? null : { kind: "screen", id }))}>⠿</button>
              <span class="sname"><b>{s.name}</b>{#if s.local}<span class="sub"> · this computer</span>{/if}{#if s.output}<span class="tag" data-output-screen> Output</span>{/if}</span>
              <span class="sub" data-dest-shows>{st.gets?.[`screen:${id}`] ? "Sent" : "Showing"} {ss.text}{@render less(`screen:${id}`)}</span>
              <span class="acts">
                {#if mineLine && !mineLine.for_hold}<button type="button" class="quiet" data-rejoin={`screen:${id}`} onclick={(e) => (e.stopPropagation(), act((b) => rejoin(b, `screen:${id}`)))}>Back with {r.label}</button>{/if}
                {@render dialCtl(`screen:${id}`, freedomOf(board, r.id, id), s.name)}
                <button type="button" class="quiet" data-hold={`screen:${id}`} aria-pressed={!!mineLine?.held} onclick={(e) => (e.stopPropagation(), toggleHold(`screen:${id}`, r.id, id))}>{mineLine?.held ? "Release" : "Hold"}</button>
                {#if mineLine?.held}{@render cardCtl(`screen:${id}`, s.name, mineLine.held)}{/if}
              </span>
            </div>
          {:else}
            <p class="sub none">{#if playedOn(r.id)}<span data-played-on>On {playedOn(r.id)}'s screen.&nbsp;</span>{:else}No screen tonight.&nbsp;{/if}{#if st.link} {#each table.links(r.id).slice(0, 1) as l (l.href)}<a href={l.href} target="_blank" rel="noopener" data-role-link={r.id}>Open one</a>{/each}{/if}</p>
          {/each}
          {#if st.link}
            {@const join = table.links(r.id)[0]?.href}
            {#if join}
              <p class="sub out">
                Stream {r.label}:
                <button type="button" class="linkish" data-output-link={r.id} title="A screen with no controls at 16:9, for an OBS browser source; viewers see only what {r.label} knows" onclick={() => copyOut(r.id, outputLink(join))}>{copiedOut === r.id ? "copied" : "output link"}</button>
                ·
                <button type="button" class="linkish" data-output-clear={r.id} title="The same with no background, so the picture floats over your own scene" onclick={() => copyOut(`${r.id}:clear`, outputLink(join, true))}>{copiedOut === `${r.id}:clear` ? "copied" : "clear ground"}</button>
              </p>
            {/if}
          {/if}
        </section>
      {/each}
      {#if ws && session && table.seats && (bare || consoles.example || exampleBusy)}
        <p class="sub example" data-example-table>
          {#if exampleBusy}Setting the table…
          {:else if consoles.example}This is the example table. Press 1, 2 and 3, and open a tab. For a game for one, press One player, every role. <button type="button" data-example-clear onclick={() => example(clearExample)}>Clear the example</button>
          {:else}See what a full table can do: three players, each with their own. <button type="button" data-example-set onclick={() => example(setUpExample)}>Show me an example</button>{/if}
          {#if exampleSaid}<span role="status">{exampleSaid}</span>{/if}
        </p>
      {/if}
    </div>
  </div>

  <svg class="lines" aria-hidden="true">
    {#each paths as p (p.key)}
      <path d={p.d} class:held={p.held} class:faint={p.faint} class:driving={p.driving} data-line={p.key} />
    {/each}
    {#if drag}<path d={drag} class="dragline" />{/if}
  </svg>
  {#each paths as p (p.key)}
    {#if !p.faint}
      <button type="button" class="lozenge" class:held={p.held} style:left="{p.mid.x}px" style:top="{p.mid.y}px" data-line-hold={p.key} aria-label="{p.held ? 'Release' : 'Hold'} the line to {p.dest}" onclick={() => (p.dest === "everyone" && board.over.length ? act(lift) : toggleHold(p.dest, p.role, p.screen))}></button>
    {/if}
  {/each}
</section>

<style>
  .example {
    margin-top: 18px;
  }
  .less {
    color: var(--sse-accent);
  }
  .sb {
    position: relative;
    padding: 16px 24px 32px;
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
  }
  .top {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
    border-bottom: var(--sse-line) solid var(--sse-ink);
    padding-bottom: 10px;
  }
  h2 {
    font-family: var(--sse-font-display);
    font-size: 26px;
    margin: 0;
  }
  h3 {
    font-family: var(--sse-font-display);
    font-size: 19px;
    margin: 0;
  }
  .grow {
    flex: 1;
  }
  .onair {
    border: var(--sse-line) solid var(--sse-ink);
    padding: 2px 8px;
    font-size: 13px;
  }
  .onair::before {
    content: "●";
    color: var(--sse-accent);
    margin-right: 6px;
  }
  button,
  select {
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    padding: 3px 10px;
    cursor: pointer;
    transition: background var(--sse-motion-quick) var(--sse-ease);
  }
  .out {
    margin: 2px 0 6px 16px;
  }
  .linkish {
    border: 0;
    background: transparent;
    padding: 0;
    font-size: 12px;
    color: var(--sse-ink-muted);
    text-decoration: underline;
  }
  .linkish:hover:not(:disabled) {
    background: transparent;
    color: var(--sse-accent);
  }
  .tag {
    font-size: 11px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--sse-accent);
  }
  select[data-card] {
    max-width: 13em;
    padding: 3px 6px;
  }
  input.own {
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    padding: 3px 8px;
    width: 12em;
  }
  button:hover:not(:disabled) {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  button.pri {
    background: var(--sse-accent);
    border-color: var(--sse-accent);
    color: var(--sse-on-ink);
  }
  button.strong {
    font-weight: 600;
  }
  button.quiet {
    border-color: var(--sse-rule);
    color: var(--sse-ink-muted);
  }
  button[aria-pressed="true"] {
    background: var(--sse-ink);
    color: var(--sse-on-ink);
  }
  .travel {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }
  .travel .light {
    color: var(--sse-rule);
  }
  .travel .light.getting {
    color: var(--sse-ink-muted);
  }
  .travel .light.ready {
    color: var(--sse-ink);
  }
  .travel .light.failed {
    color: var(--sse-alert);
  }
  .problem {
    color: var(--sse-alert);
    font-size: 13px;
  }
  .hint,
  .sub {
    color: var(--sse-ink-muted);
    font-size: 13px;
  }
  .sub.warn {
    color: var(--sse-alert);
  }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 360px) minmax(80px, 1fr) minmax(0, 520px);
    gap: 0;
    align-items: start;
  }
  .sources {
    grid-column: 1;
  }
  .dests {
    grid-column: 3;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .live {
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    box-shadow: var(--sse-card-shadow);
  }
  .live header,
  .live footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
  }
  .live footer {
    border-top: var(--sse-line) solid var(--sse-rule);
    justify-content: flex-end;
  }
  .live .acts {
    display: inline-flex;
    gap: 4px;
  }
  .livebar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 6px 12px;
    margin: 0;
  }
  .live > .sub {
    padding: 0 12px;
  }
  .dot {
    width: 18px;
    height: 18px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid var(--sse-ink);
    background: var(--sse-ground-raised);
    touch-action: none;
    margin-right: -22px;
  }
  .dot.on {
    background: var(--sse-accent);
    border-color: var(--sse-accent);
  }
  .dhead {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .dhead h3 {
    flex: 1;
  }
  .dhead a,
  .none a {
    color: var(--sse-accent);
    font-size: 13px;
  }
  .everyone,
  .lchip {
    margin-left: 8px;
    font: inherit;
    font-size: 12px;
    padding: 0 6px;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    background: transparent;
    color: var(--sse-ink-muted);
  }
  .rname {
    border: 0;
    background: transparent;
    padding: 0;
    font: inherit;
    color: inherit;
    text-decoration: underline dotted var(--sse-rule);
    text-underline-offset: 3px;
  }
  .rname:hover:not(:disabled) {
    background: transparent;
    color: var(--sse-accent);
  }
  .asks {
    margin-left: 8px;
    font-size: 12px;
    padding: 0 6px;
    border: var(--sse-line) solid var(--sse-accent);
    border-radius: var(--sse-radius);
    color: var(--sse-accent);
  }
  .rhead,
  .screen {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    padding: 8px 12px;
    cursor: default;
  }
  [data-switchboard][data-armed] [data-dest] {
    cursor: copy;
    outline: 1px dashed var(--sse-accent);
    outline-offset: 2px;
  }
  .everyone {
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
    justify-content: space-between;
  }
  .everyone.layer {
    box-shadow: var(--sse-card-shadow);
  }
  .role {
    border-bottom: var(--sse-line) solid var(--sse-ink);
  }
  .rhead b {
    font-family: var(--sse-font-display);
    font-size: 18px;
  }
  .rhead > .sub {
    flex: 1;
    text-align: right;
  }
  .acts {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .screen {
    margin: 0 0 8px 14px;
    border: var(--sse-line) solid var(--sse-rule);
    background: var(--sse-ground-raised);
  }
  .screen .sname {
    min-width: 8em;
  }
  .screen > .sub {
    flex: 1;
  }
  .screen.armed {
    border-color: var(--sse-accent);
  }
  .held [data-dest-shows] {
    font-style: italic;
  }
  .grip {
    border: 0;
    background: none;
    padding: 0 4px;
    cursor: grab;
    touch-action: none;
    color: var(--sse-ink-muted);
  }
  .none {
    margin: 0 0 8px 14px;
  }
  .lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    overflow: visible;
  }
  .lines path {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 1.5;
    transition: opacity var(--sse-motion) var(--sse-ease);
  }
  .lines path.held {
    stroke-dasharray: 10 8;
  }
  .lines path.faint {
    opacity: 0.35;
    stroke-dasharray: 2 4;
  }
  .lines path.dragline {
    stroke: var(--sse-accent);
    stroke-dasharray: 4 4;
  }
  .lozenge {
    position: absolute;
    width: 14px;
    height: 14px;
    margin: -7px 0 0 -7px;
    padding: 0;
    border-radius: 50%;
    border: 1.5px solid var(--sse-ink);
    background: var(--sse-ground-raised);
  }
  .lozenge.held {
    border-radius: 2px;
    transform: rotate(45deg);
    background: var(--sse-accent);
    border-color: var(--sse-accent);
  }
  .just {
    margin-top: 14px;
    border-top: var(--sse-line) solid var(--sse-rule);
    padding-top: 6px;
  }
  .just h4 {
    margin: 0 0 4px;
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--sse-ink-muted);
    font-weight: normal;
  }
  .just ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .just li {
    display: flex;
    gap: 4px;
    align-items: center;
    font-size: 13px;
  }
  .jt {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lines path.driving {
    stroke: var(--sse-accent);
    stroke-width: 2.5;
  }
  .driving {
    font-size: 13px;
    color: var(--sse-accent-ink, var(--sse-accent));
  }
  .dial.watch {
    border-color: var(--sse-ink);
    color: var(--sse-ink);
  }
  .lozenge::after {
    content: "";
    position: absolute;
    inset: -8px;
  }
  @media (max-width: 760px) {
    .sb {
      padding: 12px;
    }
    .cols {
      grid-template-columns: minmax(0, 1fr);
      gap: 16px;
    }
    .sources,
    .dests {
      grid-column: 1;
    }
    .lines,
    .lozenge {
      display: none;
    }
    .dot {
      margin-right: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    button,
    .lines path {
      transition: none;
    }
  }
</style>
