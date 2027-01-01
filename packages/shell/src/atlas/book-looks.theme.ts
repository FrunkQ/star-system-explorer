// The looks of two Atlas editions (AT17): "Journal" for Scientific and "Brochure" for Real estate. Both are paper, so
// they start from the Paper look and turn their pages as it does; they live with the Atlas, as the Guide's gadget does.
import type { ThemeDoc } from "../../../skins/chart-room/src/index.ts";

const SERIF = "'STIX Two Text', 'Libertinus Serif', Georgia, 'Times New Roman', serif";
const MONO = "ui-monospace, Menlo, Consolas, monospace";

export const JOURNAL: ThemeDoc = {
  schema: "sse.theme/1",
  id: "journal",
  name: "Journal",
  description: "A scientific journal's data sheet: book type on white, fine rules, one deep blue.",
  extends: "paper",
  mode: "light",
  supports: { colours: 1, patterns: true, shapes: true },
  vocab: "plain",
  tokens: {
    ink: "#16181D",
    "ink-muted": "#4D5562",
    "ink-faint": "#6A7280",
    rule: "#D5D9E0",
    line: "#8D97A6",
    accent: "#1B3F7A",
    "accent-ink": "#1B3F7A",
    focus: "#1F5FA8",
    "font-display": SERIF,
    "font-body": SERIF,
    "font-mono": SERIF,
    radius: "0",
  },
};

export const BROCHURE: ThemeDoc = {
  schema: "sse.theme/1",
  id: "brochure",
  name: "Brochure",
  description: "An estate agent's glossy sheet: a deep green banner, cream paper, and plenty of white space.",
  extends: "paper",
  mode: "light",
  supports: { colours: "full", patterns: true, shapes: true },
  vocab: "plain",
  tokens: {
    ground: "#F3EEE2",
    "ground-raised": "#FFFDF7",
    ink: "#23302B",
    "ink-muted": "#55635C",
    "ink-faint": "#6B7770",
    rule: "#E3DCCB",
    line: "#C9BFA8",
    accent: "#B5502B",
    "accent-ink": "#9A4020",
    focus: "#1F5FA8",
    "font-display": "'Cormorant Garamond', Garamond, 'Palatino Linotype', Palatino, Georgia, serif",
    "font-body": "'Avenir Next', Avenir, 'Gill Sans', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    "font-mono": "'Avenir Next', Avenir, 'Gill Sans', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
    radius: "4px",
  },
};

/** What each adds for the Atlas alone (see guide-gadget.theme.ts): the title's style, the banner, columns of figures. */
export const BOOK_LOOK_EXTRAS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  journal: {
    "font-art": MONO,
    "title-style": "normal",
    "title-weight": "600",
    "title-size": "34px",
    "label-ink": "#1B3F7A",
  },
  brochure: {
    "font-art": MONO,
    "title-style": "normal",
    "title-ink": "#FFFDF7",
    "title-size": "54px",
    "label-ink": "#2C5A48",
    "head-ground": "linear-gradient(135deg, #1F4A3A, #2F6B54)",
    "head-ink": "#FFFDF7",
    "head-pad": "26px 28px 20px",
    "head-gap": "22px",
    "facts-columns": "2",
  },
};
