// The giant lab (SSE3 parity audit P4, row A7; package 8 of the next-builder list): rows that sweep one dial at a time
// (temperature, methane, depth, chemistry, age) across giants made from nothing but a gas mix and that dial. Each giant
// is made by the kernel (`lab_giants`) as the conditions the weather reads and drawn through the same True door every
// giant uses, so which decks form, how high, how thick and what colour the planet ends up are the model's own answers.
// It is a test rig as much as a gallery: if a row looks wrong, the physics is wrong. Every globe's air can be copied
// with the Air box's clip and pasted onto any world.
//
// SSE3's giant gallery is the list of what the rows show (its catalogue's `buildGiantLab`), not how: its labels were by
// input, so the model is allowed to disagree with the label, and these are too. The rows are data: add a row or a cell
// here and the sheet draws it.
import type { AirClip, MixGas } from "./air.ts";
import { sayNumber } from "./figures.ts";
import type { LabCellAsk, LabGiant } from "./session.ts";

/** A row: one dial swept, everything else held. */
export interface LabRow {
  id: string;
  title: string;
  /** What the row holds and what it shows, in a sentence or two. */
  blurb: string;
  cells: LabCellAsk[];
}

/** Hydrogen and helium in Jupiter's ratio by number round the trace gases given (sheet gas ids). */
export function hydrogenAir(trace: Record<string, number>): Record<string, number> {
  const t = Object.values(trace).reduce((s, x) => s + x, 0);
  return { h2: (1 - t) * 0.86, he: (1 - t) * 0.14, ...trace };
}

/** A Jupiter's trace chemistry by volume: methane, ammonia and hydrogen sulphide. */
const JOVIAN = { ch4: 0.003, nh3: 0.00026, h2s: 0.00008 };

/** The base giant's age the age row is measured from, Myr (the Solar System's, as the weather's Jupiter is today's). */
export const LAB_BASE_AGE_MYR = 4570;

/**
 * An ice giant's own heat, W/m²: Neptune's measured 0.433 (Pearl and Conrath 1991, J. Geophys. Res. 96, 18921,
 * doi:10.1029/91JA01087). Every giant set by its temperature carries it: Jupiter's 5.4 alone would hold a giant warmer
 * than 99 K with no starlight at all, so the cold end of every row could not be reached. The age row starts from
 * Jupiter's own instead.
 */
export const LAB_OWN_HEAT_W_M2 = 0.433;

/** A temperature-set cell: its own heat is the lab's small one. */
const at = (c: Omit<LabCellAsk, "own_heat_w_m2">): LabCellAsk => ({ ...c, own_heat_w_m2: LAB_OWN_HEAT_W_M2 });

const pc = (x: number) => `${sayNumber(x * 100, 3, { upTo: 1 })}%`;

export const LAB_ROWS: LabRow[] = [
  {
    id: "cooled",
    title: "One Jovian air, cooled",
    blurb: "The same trace gases throughout; only the temperature at 1 bar changes. Every deck is the model's answer, not a label.",
    cells: [220, 190, 165, 134, 110, 80].map((t) => at({ label: `${t} K`, t_k: t, gases: hydrogenAir(JOVIAN) })),
  },
  {
    id: "methane-on",
    title: "Where methane switches on",
    blurb: "2.3% methane throughout, cooled. Saturn sits above the point where methane condenses and has no methane deck; Uranus sits below it and has one.",
    cells: [140, 110, 90, 76, 60].map((t) => at({ label: `${t} K, 2.3% CH₄`, t_k: t, gases: hydrogenAir({ ch4: 0.023 }) })),
  },
  {
    id: "methane-amount",
    title: "Ice giants by how much methane they hold",
    blurb: "Identical worlds at 76 K, differing only in methane. Uranus and Neptune are two points on the same rule, not two chosen blues.",
    cells: [0.005, 0.015, 0.023, 0.04, 0.08].map((x) => at({ label: `${pc(x)} CH₄, 76 K`, t_k: 76, gases: hydrogenAir({ ch4: x }) })),
  },
  {
    id: "depth",
    title: "The same air at different depths",
    blurb: "One Jovian air at 150 K, that temperature quoted from 0.1 to 20 bar down. Quoted deeper, the air at 1 bar is colder, so it condenses more.",
    cells: [0.1, 0.5, 1, 5, 20].map((p) => at({ label: `150 K at ${p} bar`, t_k: 150, at_bar: p, gases: hydrogenAir(JOVIAN) })),
  },
  {
    id: "chemistry",
    title: "Other chemistries",
    blurb: "Sulphur, steam, ammonia and nitrogen skies, and a hot giant's sodium and potassium. Which of them makes a cloud at each temperature is worked out from the data sheet, not assigned.",
    cells: [
      at({ label: "Sulphurous, 240 K", t_k: 240, gases: hydrogenAir({ so2: 0.004, h2s: 0.002 }) }),
      at({ label: "Steam giant, 320 K", t_k: 320, gases: hydrogenAir({ h2o: 0.02, ch4: 0.001 }) }),
      at({ label: "Ammonia-rich, 150 K", t_k: 150, gases: hydrogenAir({ nh3: 0.004, h2s: 0.0008 }) }),
      at({ label: "Acid and water, 290 K", t_k: 290, gases: hydrogenAir({ so2: 0.003, h2o: 0.004 }) }),
      at({ label: "Nitrogen and methane, 100 K", t_k: 100, gases: hydrogenAir({ n2: 0.1, ch4: 0.02 }) }),
      at({ label: "Sodium and potassium, 1100 K", t_k: 1100, gases: hydrogenAir({ na: 0.002, k: 0.0015 }) }),
    ],
  },
  {
    id: "age",
    title: "The same giant, growing old",
    blurb: "One Jupiter, one orbit, one air; only its age changes. A giant makes its own heat from the energy of forming and spends its life losing it, which is why a young giant is warm and its distance from the star has little to do with it.",
    cells: [
      ["10 Myr", 10],
      ["50 Myr", 50],
      ["100 Myr", 100],
      ["500 Myr", 500],
      ["1 Gyr", 1000],
      ["4.6 Gyr", LAB_BASE_AGE_MYR],
    ].map(([label, age]) => ({ label: `${label} old`, age_myr: age as number, gases: hydrogenAir(JOVIAN) })),
  },
  {
    id: "star-metals",
    title: "Born round metal-poor and metal-rich stars",
    blurb: "One Jupiter at 165 K, its air grown from its star's metals ([Fe/H]) and its mass, as formation does for a generated giant. A metal-poor star's giant has little to make haze and colour from and says so; a metal-rich one's air has more.",
    cells: [-1.5, -1, -0.5, 0, 0.3, 0.5].map((feh) => at({ label: `[Fe/H] ${feh > 0 ? "+" : feh < 0 ? "−" : ""}${sayNumber(Math.abs(feh), 2)}`, t_k: 165, star_feh: feh, gases: {} })),
  },
  {
    id: "by-chance",
    title: "The same air, different chances",
    blurb: "Five identical Jovian airs at 165 K. What the air can make is set by its gases and light; inside that, how much colourant each one holds is a draw from a cited range, so generated giants vary. The Air box can set any of them by hand.",
    cells: ["A", "B", "C", "D", "E"].map((n) => at({ label: `Jovian ${n}`, t_k: 165, gases: hydrogenAir(JOVIAN) })),
  },
];

/** Every cell of every row, in order, with the row it belongs to (one `lab_giants` call makes them all). */
export function labCells(rows: readonly LabRow[] = LAB_ROWS): { row: string; ask: LabCellAsk }[] {
  return rows.flatMap((r) => r.cells.map((ask) => ({ row: r.id, ask })));
}

/** A lab giant's key: its row and label (a cache of drawn faces is keyed by it). */
export const labKey = (row: string, label: string) => `lab|${row}|${label}`;

/** A lab giant's air as the Air box's clip: its mix at the 1 bar level (no ground, so no pressure) and its temperatures. */
export function labClip(g: Pick<LabGiant, "label" | "t_k" | "teff_k" | "conditions">): AirClip | null {
  const gases = ((g.conditions as { gases?: Record<string, number> } | null)?.gases ?? {}) as Record<string, number>;
  const mix: MixGas[] = Object.entries(gases)
    .filter(([, x]) => typeof x === "number" && x > 0)
    .map(([gas, share]) => ({ gas, share }))
    .sort((a, b) => b.share - a.share || (a.gas < b.gas ? -1 : a.gas > b.gas ? 1 : 0));
  if (!mix.length) return null;
  const c: AirClip = { kind: "sse.air/1", from: `the lab's ${g.label} giant`, pressure_pa: null, mix, t_k: g.t_k > 0 ? g.t_k : null, teff_k: g.teff_k > 0 ? g.teff_k : null };
  const tints = (g.conditions as { colourants?: Record<string, number> } | null)?.colourants;
  if (tints && Object.keys(tints).length) c.colourants = { ...tints };
  return c;
}
