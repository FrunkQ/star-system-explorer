// Orac's target for tweaking figures (FG1; Alex, 24 Dec 2026: "most of these people will likely just want to tweak
// figures. Increase frequencies or impacts etc."): how often, how strong, how long, how large. Any number in the packs'
// settings or in a physics block, found by the kernel (`figures`), changed by one change set of its own
// (`sse.changes/1`, checked by `try_changes` as a load would check it), adopted at once with one Undo. A change that
// moves one of the physics' own checks is not adopted from here: it opens as the draft on the Physics screen, where the
// GM confirms each check or not.
import { type ChangeItem, type FigureGroup, type FigureRow, type ViewSession, type Workspace } from "../../ui-contract/src/index.ts";
import type { Entry, LiveLookup, OracTarget } from "./orac.ts";
import { setActions, trySet, type TriedSet } from "./orac-sets.ts";

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const say = (v: number) => String(Number(v.toPrecision(6)));

/** A figure as one line of a lookup's answer. */
export function figureLine(r: FigureRow): string {
  return [
    `figure:${r.id} = ${say(r.value)}${r.unit ? ` ${r.unit}` : ""}: ${r.name}`,
    r.shipped !== undefined ? `shipped as ${say(r.shipped)}` : "",
    r.usual ? `usual ${say(r.usual[0])} to ${say(r.usual[1])}` : "",
    r.not_yet ? "CANNOT be changed yet" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

/** Figures read from the kernel as Orac asks: `figure:<id>`, `figures:<family>` and the nearest to plain words. */
export function figureLookup(session: ViewSession): LiveLookup {
  const ask = async (a: Parameters<NonNullable<ViewSession["figures"]>>[0]) => {
    const r = await session.figures?.(a);
    return r?.ok ? r.result : null;
  };
  return {
    async need(key) {
      if (key.startsWith("figure:")) {
        const r = await ask({ ids: [key.slice(7)] });
        const f = r?.rows[0];
        if (!f) return `No such figure: ${key.slice(7)}. Search with find.`;
        return [`-- ${figureLine(f)}`, f.about ?? "", f.redraws ? `Changing it redraws: ${f.redraws}` : "", f.not_yet ?? ""].filter(Boolean).join("\n");
      }
      if (key === "figures") {
        const r = await ask({});
        return r ? `-- ${r.total} figures, by family (need figures:<family> for one)\n${r.groups.map((g: FigureGroup) => `figures:${g.under} ${g.count}: ${g.about.split(". ")[0]}${g.not_yet ? " (CANNOT be changed yet)" : ""}`).join("\n")}` : null;
      }
      if (key.startsWith("figures:")) {
        const r = await ask({ under: key.slice(8) });
        if (!r?.rows.length) return `No figures under ${key.slice(8)}. Read figures for the families.`;
        const most = r.rows.slice(0, 80);
        return `-- figures under ${key.slice(8)}\n${most.map(figureLine).join("\n")}${r.rows.length > most.length ? `\n(${r.rows.length - most.length} more: give a longer start, or search with find.)` : ""}`;
      }
      return null;
    },
    async find(words) {
      const r = await ask({ find: words });
      return r?.rows.length ? `Nearest figures to "${words}":\n${r.rows.slice(0, 15).map(figureLine).join("\n")}` : null;
    },
  };
}

/** The figures the packs name (what people most often want), and how to reach the rest. */
export function figureEntries(session: ViewSession): Entry[] {
  const named = session.stack().base.flatMap((p) => {
    const f = (p.provides?.other as Record<string, unknown> | undefined)?.figures;
    return Array.isArray(f) ? (f as { id: string; name: string; unit?: string; usual?: [number, number] }[]) : [];
  });
  return [
    { key: "figures", line: "every number that can be changed, by family (need figures, then figures:<family>, or find in plain words)", full: "Ask for figures again." },
    ...named.map((f) => {
      const line = `${f.name}${f.unit ? `, ${f.unit}` : ""}${f.usual ? `; usual ${say(f.usual[0])} to ${say(f.usual[1])}` : ""}`;
      return { key: `figure:${f.id}`, line, full: line };
    }),
  ];
}

export function settingTarget(session: ViewSession, ws: Workspace): OracTarget<TriedSet> {
  const actions = setActions(session, ws, "Changed, and saved with the campaign. What it reaches is worked out again as you look at it.");
  return {
    kind: "setting",
    what: "A change to one or more figures: how often, how strong, how long, how large. This is what most requests need. Any figure in the catalogue (figure:<id>), in the packs' settings or in a physics block. It holds for every world, not one: for one world, say so and leave it. SSE warns the GM first where a change redraws what players have seen, and one Undo takes it back.",
    form: [
      '{"changes": [{"figure": "<id, without figure:>", "to": <new number, in the figure\'s own unit>} | {"figure": "<id>", "times": <factor>}]}',
      "Use times for more or less (twice as often is times 2), to for a number the GM gave. Keep inside the usual span unless the GM asks for more, and say so when you go outside it. Only the figures the request is about; both ends of a span together. Never change a number that only sets how finely a sum is worked (steps, cells, samples, iterations): it slows SSE and changes nothing a GM would see.",
    ].join("\n"),
    async check(doc, made) {
      if (!session.figures) return { problems: ["this table cannot change settings"] };
      const d = doc as { changes?: unknown };
      if (!Array.isArray(d.changes) || !d.changes.length) return { problems: ["changes must list at least one figure"] };
      const asks = (d.changes as { figure?: unknown; to?: unknown; times?: unknown }[]).map((c) => ({ ...c, id: String(c?.figure ?? "").replace(/^figure:/, "") }));
      const read = await session.figures({ ids: asks.map((c) => c.id) });
      if (!read.ok) return { problems: [read.message] };
      const problems: string[] = [];
      const items: ChangeItem[] = [];
      for (const c of asks) {
        const now = read.result.rows.find((r) => r.id === c.id);
        if (!now) problems.push(`there is no figure ${c.id || "(none given)"}: search with find, and use its id exactly`);
        else if (now.not_yet) problems.push(`${c.id} cannot be changed yet: ${now.not_yet}. Say so under missing`);
        else if (num(c.to) === num(c.times)) problems.push(`${c.id} needs to (a number) or times (a factor), one of them`);
        else {
          const value = num(c.to) ? c.to : Number((now.value * (c.times as number)).toPrecision(12));
          if (value === now.value) problems.push(`${c.id} is already ${say(now.value)}${num(c.times) && now.value === 0 ? ", so a factor does nothing: use to" : ""}`);
          else if (items.some((it) => "set" in it && it.set === c.id)) problems.push(`${c.id} is changed twice`);
          else items.push({ set: c.id, value } as ChangeItem);
        }
      }
      if (problems.length) return { problems };
      return trySet(session, ws, made.title?.trim() || (items.length > 1 ? `Changed ${items.length} settings` : `Changed ${read.result.rows[0]!.name}`), items);
    },
    summary: (v) => v.lines.join(" "),
    ...actions,
    done: (v) => actions.done!(v),
  };
}
