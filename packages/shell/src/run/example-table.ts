// The example table (CN1; Alex, 1 Jan 2027: "by having one example somewhere, it can really fire up people's
// imaginations"): one press sets up three players with consoles, tags, a secret and presets, on the system in view, and
// one press takes exactly that away again. It is made with the same calls the GM's own presses make, so what it shows is
// what the Switchboard does. What it added is kept with the consoles, so it can be cleared after a reload too.
import { addCard, addPage, addPreset, keepFrom, knownAt, makePlaceCard, putOn, READY_ROLES, removeCard, removePart, removeTag, SYSTEM_INSTRUMENT, takeOff, typeTag, emptyConsoles, emptyPlaybook, type Consoles, type Preset, type TableLine, type TablePort, type TagsRead, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

const ROLES = { cartographer: "Cartographer", sensors: "Sensors", aliens: "The Carsonids" } as const;
const TAGS = { ports: "Ports of call", signals: "Strange signals", home: "Carsonid worlds" } as const;

/** Why it cannot be set up here, or null when it was. */
export async function setUpExample(session: ViewSession, ws: Workspace, table: TablePort): Promise<string | null> {
  const seats = table.seats;
  const list = seats?.bodies() ?? [];
  const scope = /^.*?\/sys:[^/]+/.exec(list[0]?.address ?? "")?.[0];
  const gm = scope ? await session.scene(scope, { audience: "gm" }) : null;
  // Worlds the record holds: one only drawn (a fixture's) can't be told to anybody.
  const held = new Set(gm?.ok ? gm.scene.subjects.map((s) => s.address) : []);
  const worlds = list.slice(1).filter((w) => held.has(w.address));
  if (!seats || !scope || !gm?.ok || worlds.length < 2) return "Open a system with at least two worlds first.";
  const made: NonNullable<Consoles["example"]> = { roles: [], cards: [], pages: [], items: [], tags: [], told: [] };
  const consoles = () => ws.consoles ?? emptyConsoles();
  // Kept as it goes: stopped half way, what there is can still be cleared.
  const note = () => (ws.consoles = { ...consoles(), example: JSON.parse(JSON.stringify(made)) as typeof made });
  const at = knownAt(ws);

  const role: Record<keyof typeof ROLES, string> = { cartographer: "", sensors: "", aliens: "" };
  for (const k of Object.keys(ROLES) as (keyof typeof ROLES)[]) {
    const had = new Set(seats.plan().seats.map((s) => s.id));
    // The two of the crew are as the ready-made ones are (CN2), less the tags those fill from.
    const ready = READY_ROLES.find((r) => r.label === ROLES[k]);
    const bad = await seats.add({ label: ROLES[k], ...(ready ? { withTable: true, roles: [ready.does], screens: ready.screen ? [ready.screen] : [] } : {}) });
    if (bad) return (note(), bad);
    role[k] = seats.plan().seats.find((s) => !had.has(s.id))!.id;
    made.roles.push(role[k]);
    note();
  }

  // A secret only the Carsonids know: a moon when there is one, else the last world.
  const moon = gm.scene.subjects.find((s) => worlds.some((w) => s.address.startsWith(`${w.address}/`)) && /\/body:[^/]+$/.test(s.address));
  const secret = moon?.address ?? worlds[worlds.length - 1]!.address;
  const open = worlds.filter((w) => w.address !== secret);
  for (const audience of ["everyone", role.cartographer, role.sensors]) {
    const r = await session.send({ kind: "set_known", address: secret, audience, landmark: "gm_only", scope: "this", ...at });
    if (r.status === "applied" && r.event_id) made.told.push(r.event_id);
  }
  // Everybody has heard of the worlds themselves, so the lists have something on them and one thing waits.
  for (const audience of ["everyone", ...Object.values(role)]) {
    const list = worlds.map((w) => w.address).filter((a) => a !== secret);
    if (audience === role.aliens) list.push(secret);
    const r = await session.send({ kind: "set_known", address: list[0]!, audience, landmark: "known", scope: { list }, ...at });
    if (r.status === "applied" && r.event_id) made.told.push(r.event_id);
  }
  note();

  const tag: Record<keyof typeof TAGS, string> = { ports: "", signals: "", home: "" };
  const on: Record<keyof typeof TAGS, string[]> = { ports: open.slice(0, 3).map((w) => w.address), signals: [open[open.length - 1]!.address, secret], home: open.slice(-2).map((w) => w.address) };
  // A tag the GM already has by that name is theirs: ours takes another, so clearing never touches it.
  const before = await session.tagsIn?.();
  const taken = new Set(before?.ok ? before.tags.tags.filter((t) => !t.gone).map((t) => t.label.toLowerCase()) : []);
  const named = (k: keyof typeof TAGS) => (taken.has(TAGS[k].toLowerCase()) ? `${TAGS[k]} (example)` : TAGS[k]);
  for (const k of Object.keys(TAGS) as (keyof typeof TAGS)[])
    for (const address of on[k]) {
      const r = await session.tagsIn?.();
      if (!r?.ok) return "The campaign's tags could not be read.";
      const bad = await typeTag(session, ws, r.tags, address, named(k));
      if (bad) return bad;
      const now = await session.tagsIn?.();
      tag[k] ||= (now?.ok ? now.tags.tags.find((t) => t.label === named(k))?.id : undefined) ?? "";
      if (tag[k] && !made.tags.includes(tag[k])) made.tags.push(tag[k]);
      note();
    }

  const card = (name: string, selected: string | null) => {
    const b = { ...makePlaceCard(ws.bookmarks ?? [], { scope, instrument: SYSTEM_INSTRUMENT, scale: "system", selected }, name), name };
    ws.bookmarks = addCard(ws.bookmarks ?? [], b);
    made.cards.push(b.id);
    return b.id;
  };
  const chart = card("The system", null);
  const port = card(`${open[0]!.label}, next port`, open[0]!.address);
  const signal = card(`The signal from ${open[open.length - 1]!.label}`, open[open.length - 1]!.address);

  const put = (to: string, what: { postcard: string } | { tag: string }, except: string[] = []) => {
    const next = putOn(consoles(), to, what);
    const id = next.items[next.items.length - 1]!.id;
    made.items.push(id);
    ws.consoles = except.length ? keepFrom(next, id, except) : next;
    return id;
  };
  put("everyone", { postcard: chart }, [role.aliens]);
  const ports = put(role.cartographer, { tag: tag.ports });
  const signals = put(role.sensors, { tag: tag.signals });
  put(role.aliens, { tag: tag.home });
  const theirs = put(role.aliens, { tag: tag.signals });

  const pb = addPage(ws.playbook ?? emptyPlaybook(), (ws.playbook ?? emptyPlaybook()).chapters[0]!.id, "Example");
  made.pages.push(pb.page);
  const section = pb.pb.chapters.flatMap((c) => c.pages).find((p) => p.id === pb.page)!.sections[0]!.id;
  const preset = (title: string, lines: Record<string, TableLine>): Omit<Preset, "id"> => ({ title, to: "everyone", steps: [{ table: { lines } }] });
  let book = pb.pb;
  for (const p of [
    preset("Under way", { everyone: { bookmark: chart }, [role.cartographer]: { bookmark: port, console: ports } }),
    preset("A strange signal", { everyone: { bookmark: chart }, [role.sensors]: { bookmark: signal, console: signals }, [role.cartographer]: { bookmark: signal }, [role.aliens]: { bookmark: signal, console: theirs } }),
    preset("Everyone waits", { everyone: { hold: "plain" } }),
  ])
    book = addPreset(book, section, p).pb;
  ws.playbook = book;
  note();
  ws.notePhysics();
  return null;
}

/** Take the example away: its roles, tags, postcards, presets and its secret, and nothing the GM made. */
export async function clearExample(session: ViewSession, ws: Workspace, table: TablePort): Promise<string | null> {
  const made = ws.consoles?.example;
  if (!made) return null;
  let bad: string | null = null;
  let c: Consoles = ws.consoles!;
  // A role that goes takes whatever else was put on its console.
  for (const i of c.items) if (made.items.includes(i.id) || made.roles.includes(i.to)) c = takeOff(c, i.id);
  ws.consoles = c;
  for (const id of made.pages) ws.playbook = removePart(ws.playbook ?? emptyPlaybook(), id);
  for (const id of made.cards) ws.bookmarks = removeCard(ws.bookmarks ?? [], id);
  for (const id of made.roles) {
    table.act((b) => ({ ...b, lines: Object.fromEntries(Object.entries(b.lines).filter(([d]) => d !== `role:${id}`)) }));
    table.seats?.remove(id);
  }
  for (const tag of made.tags) {
    const r: TagsRead | null = await session.tagsIn?.().then((x) => (x.ok ? x.tags : null)) ?? null;
    if (r) bad ??= await removeTag(session, ws, r, tag);
  }
  const at = knownAt(ws);
  for (const undo of [...made.told].reverse()) {
    const r = await session.send({ kind: "undo_known", undo, ...at });
    if (r.status !== "applied") bad ??= "What the example told and hid could not be taken back.";
  }
  const { example: _gone, ...rest } = ws.consoles!;
  ws.consoles = rest;
  ws.notePhysics();
  return bad;
}
