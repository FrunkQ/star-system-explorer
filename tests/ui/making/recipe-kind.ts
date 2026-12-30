// A made-up kind of thing for the tests of making by hand (track MK): steps with a nested list, a figure, a date, a
// pick, a choice, a tick and something the app decides. No shipped kind is tied to these tests.
import { getAt, type Json, type MakeKind, type MakeFault } from "../../../packages/ui-contract/src/index.ts";

const say = (x: Json | undefined) => (typeof x === "string" ? x : "");
export const RECIPE: MakeKind = {
  id: "recipe",
  word: "recipe",
  key: "recipes",
  name_at: "title",
  screen: "none",
  blank: () => ({ title: "", blocks: [] }),
  sheet: [{ at: "title", word: "Title", kind: "words", most: 40 }],
  parts: {
    at: "blocks",
    word: "Blocks",
    most: 4,
    kind_at: "block",
    kinds: [
      { kind: "words", word: "Words", blank: () => ({ block: "words", words: "" }), sheet: [{ at: "words", word: "Words", kind: "words", most: 120, long: true }], summary: (p) => say(getAt(p, "words")) },
      {
        kind: "steps",
        word: "Steps",
        blank: () => ({ block: "steps", steps: [""] }),
        sheet: [{ at: "title", word: "Heading", kind: "words", optional: true }],
        summary: (p) => `${(getAt(p, "steps") as Json[]).length} steps`,
        items: { at: "steps", word: "step", most: 3, blank: () => "", sheet: [{ at: "", word: "Step", kind: "words", most: 60 }], summary: (x) => say(x) },
      },
      {
        kind: "load",
        word: "Load",
        blank: () => ({ block: "load" }),
        sheet: [
          { at: "mass", word: "Mass", kind: "figure", figure: "mass", unit: "t", least: 0, decides: () => ({ value: 100, mark: "our guess" }) },
          { at: "count", word: "How many", kind: "figure", least: 1, most: 40, optional: true },
          { at: "when", word: "Date", kind: "date", optional: true },
          { at: "to.world", word: "To", kind: "pick", options: (_d, holds) => (holds as string[]).map((value) => ({ value, word: value })) },
          { at: "how", word: "How", kind: "choice", choices: [{ value: "fast", word: "Fast" }, { value: "slow", word: "Slow" }], optional: true },
          { at: "crewed", word: "Crewed", kind: "tick", optional: true },
        ],
        summary: (p) => `To ${say(getAt(p, "to.world")) || "nowhere yet"}`,
      },
      { kind: "table", word: "Table", blank: () => ({ block: "table", rows: [["", ""]] }), sheet: [], summary: () => "A table" },
    ],
  },
  holds: (packs) => packs.flatMap((p) => ((p.provides as { other?: { worlds?: string[] } } | undefined)?.other?.worlds ?? [])),
  check(doc, holds) {
    const f: MakeFault[] = [];
    if (!say(doc.title).trim()) f.push({ level: "broken", words: "It needs a title", field: "title" });
    ((doc.blocks ?? []) as Json[]).forEach((b, i) => {
      if (getAt(b, "block") === "words" && !say(getAt(b, "words")).trim()) f.push({ level: "broken", words: "These words are empty", at: [i], field: "words" });
      if (getAt(b, "block") === "steps") (getAt(b, "steps") as Json[]).forEach((x, n) => say(x).trim() || f.push({ level: "warned", words: `Step ${n + 1} is empty`, at: [i, n], field: "" }));
      if (getAt(b, "block") === "load" && !(holds as string[]).includes(say(getAt(b, "to.world")))) f.push({ level: "broken", words: "Pick a world this campaign has", at: [i], field: "to.world" });
    });
    return f;
  },
};
