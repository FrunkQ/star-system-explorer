// The figures being tried on Mission scenarios (MS2), kept while the page is and never in the pack or the campaign.
// The commands `scenario_set` and `scenario_reset` change them; the screen says which plan is in front and reads them.
import { askScenario, changedScenario, flownId, flyScenario, packFigure, fitFigure, packScenarios, stackPacks, type PackDoc, type Ran, type Scenario, type ViewSession, type Workspace, YOURS_PACK } from "../../../ui-contract/src/index.ts";

class Trying {
  /** The plan asked for, by pack and scenario id, kept while the page is; none asked for is the first. */
  chosen = $state("");
  /** The plan in front, by pack and scenario id. */
  key = $state("");
  /** Each plan's changed figures. */
  all = $state<Record<string, Record<string, number>>>({});
  #plan: Scenario | null = null;

  #pack = "";

  front(key: string, plan: Scenario | null, pack = "") {
    this.key = key;
    this.#plan = plan;
    this.#pack = pack;
  }

  /** Ask for a plan, by its id or `pack/id`. */
  open(session: ViewSession, scenario: string): string | undefined {
    const keys = packScenarios(session.stack().base).found.flatMap((p) => p.scenarios.map((sc) => ({ id: sc.id, key: `${p.pack}/${sc.id}` })));
    const hit = keys.find((k) => k.key === scenario) ?? keys.find((k) => k.id === scenario);
    if (!hit) return `No pack in this campaign has a plan called ${scenario}`;
    this.chosen = hit.key;
  }

  /** Put the plan in front on the map as it stands: its flights go in the campaign as a small pack, over any it had. */
  async fly(session: ViewSession, ws: Workspace): Promise<Ran> {
    const plan = this.#plan;
    const st = session.stack();
    const source = (st.base as PackDoc[]).find((p) => p.id === this.#pack);
    if (!plan || !source) return "Open Mission scenarios on a plan first";
    const changes = $state.snapshot(this.changes);
    const sc = changedScenario(plan, changes);
    try {
      const doc = flyScenario(source, sc, await askScenario(session, sc, true), changes, source.id === YOURS_PACK ? plan : undefined);
      if ("why" in doc) return String(doc.why);
      return this.#stack(session, ws, [...(st.added as PackDoc[]).filter((p) => p.id !== doc.id), doc]);
    } catch (e) {
      return (e as Error).message;
    }
  }

  /** Take the plan in front off the map; the pack's own flights come back. */
  async unfly(session: ViewSession, ws: Workspace): Promise<Ran> {
    if (!this.#plan) return "Open Mission scenarios on a plan first";
    const id = flownId(this.#pack, this.#plan.id);
    const added = session.stack().added as PackDoc[];
    if (!added.some((p) => p.id === id)) return "This plan is not on the map";
    return this.#stack(session, ws, added.filter((p) => p.id !== id));
  }

  async #stack(session: ViewSession, ws: Workspace, packs: PackDoc[]): Promise<Ran> {
    const r = await stackPacks(session, ws, packs);
    return r.status === "applied" ? undefined : "reason" in r ? r.reason : "message" in r ? r.message : "It could not be changed";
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
