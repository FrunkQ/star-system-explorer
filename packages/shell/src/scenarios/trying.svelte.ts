// The figures being tried on Mission scenarios (MS2), kept while the page is and never in the pack or the campaign.
// The commands `scenario_set` and `scenario_reset` change them; the screen says which plan is in front and reads them.
import { packFigure, fitFigure, type Ran, type Scenario } from "../../../ui-contract/src/index.ts";

class Trying {
  /** The plan in front, by pack and scenario id. */
  key = $state("");
  /** Each plan's changed figures. */
  all = $state<Record<string, Record<string, number>>>({});
  #plan: Scenario | null = null;

  front(key: string, plan: Scenario | null) {
    this.key = key;
    this.#plan = plan;
  }

  get changes(): Record<string, number> {
    return this.all[this.key] ?? {};
  }

  set(figure: string, value: number): Ran {
    if (!this.#plan) return "Open Mission scenarios on a plan first";
    const f = this.#plan.figures?.find((x) => x.id === figure);
    if (!f) return `This plan has no figure called ${figure}`;
    if (!Number.isFinite(value)) return `${f.name} is a number`;
    const [own, v] = [packFigure(this.#plan, f), fitFigure(f, value)];
    // Within half a nudge of the pack's own is the pack's own, which need not sit on a nudge.
    if (Math.abs(v - own) < f.by / 2 + 1e-9) return this.reset(figure);
    this.all[this.key] = { ...this.changes, [figure]: v };
  }

  reset(figure?: string): Ran {
    if (!this.#plan) return "Open Mission scenarios on a plan first";
    const { [figure ?? ""]: _, ...rest } = this.changes;
    this.all[this.key] = figure ? rest : {};
  }
}

export const trying = new Trying();
