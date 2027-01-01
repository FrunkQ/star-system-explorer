// Firing a preset, the same from the Switchboard and from the Big screen panel: the board turns, and what it reveals is
// told to whoever it is for.
import { fire, knownAt, revealsOf, type Dest, type Preset, type TablePort, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
import { noteFired } from "./fired.svelte.ts";

/** Returns what was told, in words, or null when the preset reveals nothing. `name` says a destination in words. */
export async function firePreset(table: TablePort, ws: Workspace | undefined, session: ViewSession | undefined, p: Preset, name: (d: Dest) => string, at?: Dest): Promise<string | null> {
  const st = table.state;
  noteFired(p.id);
  const bookmarks = ws?.bookmarks ?? [];
  table.act((b) => fire(b, p, bookmarks, st.roles.map((r) => r.id), at));
  // A Reveal step is not a send (4.2, 5.3): it tells the role's audience, at the campaign's now, and every screen of
  // that role redraws where it stands. The kernel's set_known; never on the board's undo.
  const rs = revealsOf(p);
  if (!rs.length || !session || !ws) return null;
  const dest = at ?? (p.to === "everyone" ? "everyone" : `role:${p.to}`);
  const role = dest.startsWith("role:") ? dest.slice(5) : dest.startsWith("screen:") ? (st.board.screens[dest.slice(7)]?.role ?? "") : "";
  const audience = role ? (st.roles.find((r) => r.id === role)?.audience ?? "everyone") : "everyone";
  const now = knownAt(ws);
  let said: string | null = null;
  for (const r of rs) {
    const res = await session.send({ kind: "set_known", address: r.address, audience, landmark: r.landmark, scope: "this", ...now });
    said = res.status === "applied" ? `${p.title}: told ${audience === "everyone" ? "the table" : name(dest)}.` : `${p.title}: not told (${res.status === "refused" ? res.reason : res.status === "error" ? res.message : res.status}).`;
  }
  ws.notePhysics();
  return said;
}
