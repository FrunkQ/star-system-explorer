// Orac's target for a whole job (ND5, new-physics demo design): the blocks a paper needs, the steps they take in the
// flows that ship, and the rows of data they read, as one change set. The kernel checks every part together
// (`try_changes`), so a set with one bad part never reaches Accept; Accept takes all of it, one Undo gives the
// shipped physics back.
import type { ChangeItem, ViewSession, Workspace } from "../../ui-contract/src/index.ts";
import type { OracTarget } from "./orac.ts";
import { setActions, trySet, type TriedSet } from "./orac-sets.ts";

/** The parts a job may have: the item's own first field, and what it must hold beside it. */
const PARTS: Record<string, { holds: string; ok: (p: Record<string, unknown>) => boolean }> = {
  make: { holds: "a block's form, a box's doc, a number or a table", ok: (p) => ["form", "doc", "number", "table"].some((k) => !!p[k] && typeof p[k] === "object") },
  flow: { holds: "edits, a list of steps", ok: (p) => Array.isArray(p.edits) && p.edits.length > 0 },
  rows: { holds: "put, a list of rows", ok: (p) => Array.isArray(p.put) && p.put.length > 0 },
  fill: { holds: "with, the box that takes the block's place", ok: (p) => !!p.with },
  set: { holds: "value, a number", ok: (p) => typeof p.value === "number" },
};

export function jobTarget(session: ViewSession, ws: Workspace): OracTarget<TriedSet> {
  const actions = setActions(session, ws, "Accepted as one change, and saved with the campaign. What it reaches is worked out again as you look at it.");
  return {
    kind: "job",
    what: "Several parts that only make sense together, as one change: new blocks, the steps they take in a flow that ships, and the rows of data they read. This is how a paper's physics goes in. SSE checks every part together, the GM accepts all of it or none, and one Undo gives the shipped physics back. Read the flow first (need flow:<id>) and every block you wire (need atom:<id>). For one figure use kind setting, for a block nothing uses yet kind box.",
    form: [
      '{"parts": [<part>, ...]}, in the order they build on each other. The parts:',
      '{"make": "block", "form": {"id": "local.<name>", "name": "<what happens, in words>", "formula": "<out> = <expression>", "letters": {"<letter>": {"name": "<in words>", "kind": "<quantity kind>", "unit": "<unit>", "from": {"is": "input"} | {"is": "lookup", "what": "constants/<id>", "property": ""} | {"is": "model", "value": <n>, "grade": "derived" | "measured" | "fitted" | "assumed", "range": [<lo>, <hi>], "source": {"text": "<paper>", "doi": "<doi>", "where": "<table 2>"}}}}, "outputs": {"<letter>": {"kind": "<quantity kind>", "unit": "<unit>"}}, "source": {"text": "<paper>", "doi": "<doi>", "where": "<eq. 3>"}, "curious": "<one plain sentence>", "science": "<the law>", "examples": [{"<letter>": <n>, "<out>": <n from the paper>, "tolerance": <relative>}]}}: a relation from the paper. Formulas follow the rules of an Equation node (kind box).',
      '{"make": "box", "doc": <a box, as kind box writes it, with id "local.<name>">}: several blocks used as one.',
      '{"flow": "<flow id>", "edits": [{"do": "add_node", "id": "<node>", "atom": "<block id>"} | {"do": "add_node", "id": "<node>", "box": "<box id>@^1"} | {"do": "wire", "from": "in.<input>" | "<node>.<port>", "to": "<node>.<port>"} | {"do": "unwire", "to": "<node>.<port>"} | {"do": "remove_node", "id": "<node>"} | {"do": "publish", "kind": "<quantity kind>", "from": "<node>.<port>"}]}: steps in a flow. To put a step between two others, add it, wire what it reads, then wire what it gives to the port that comes next; a new wire to a port takes the old one\'s place.',
      '{"rows": "substances" | "elements" | "isotopes" | "mixtures" | "bands" | "constants" | "sources", "put": [{"id": "<row>", ...}]}: rows of the data sheet (need guide:data-sheet). A row that is there already keeps what you leave out, but a list, such as a gas\'s optical.absorption, is replaced whole, so repeat the entries to keep. A value put in place of one that is there says so with "replaces". Every src must be a source row: add the paper to sources first.',
      '{"set": "<figure id>", "value": <n>}: a figure the job needs changed with it. {"fill": "<block id>", "with": {"box": "local.<name>"}}: a new working for a block, with the same inputs and outputs.',
      "Leave nothing half joined: a block nobody wires and a row nobody reads change nothing. Never set a colour, a look or an answer by hand: change what it follows from.",
    ].join("\n"),
    async check(doc, made) {
      const parts = (doc as { parts?: unknown }).parts;
      if (!Array.isArray(parts) || !parts.length) return { problems: ["parts must list at least one part"] };
      const problems = (parts as unknown[]).flatMap((p, i) => {
        const at = `part ${i + 1}`;
        if (!p || typeof p !== "object") return [`${at} is not an object`];
        const kind = Object.keys(PARTS).find((k) => typeof (p as Record<string, unknown>)[k] === "string");
        if (!kind) return [`${at} is none of ${Object.keys(PARTS).join(", ")}`];
        return PARTS[kind]!.ok(p as Record<string, unknown>) ? [] : [`${at} (${kind}) needs ${PARTS[kind]!.holds}`];
      });
      if (problems.length) return { problems };
      return trySet(session, ws, made.title?.trim() || "A change in several parts", parts as ChangeItem[]);
    },
    summary: (v) => `One change in ${v.set.items.length} ${v.set.items.length === 1 ? "part" : "parts"}, accepted together or not at all. ${v.lines.join(" ")}`,
    ...actions,
    done: (v) => actions.done!(v),
  };
}
