// What a base may be asked to run on (BM1; Alex 26 Dec 2026: "auto generate power reqs (fusion or solar or both"). The
// kernel sizes whichever it is, and says so where the place has no sun to use.
import type { PowerKind } from "../../../ui-contract/src/index.ts";

export const POWER_CHOICES: readonly { id: string; name: string }[] = [
  { id: "", name: "Suits the place" },
  { id: "solar", name: "Solar" },
  { id: "fission", name: "Fission reactor" },
  { id: "fusion", name: "Fusion reactor" },
  { id: "solar+fission", name: "Solar and fission" },
  { id: "solar+fusion", name: "Solar and fusion" },
];

export const fuelled = (choice: string): PowerKind[] => (choice ? (choice.split("+") as PowerKind[]) : []);
