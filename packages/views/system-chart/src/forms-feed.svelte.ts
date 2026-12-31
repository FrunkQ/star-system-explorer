// The megastructures of the system on screen (MG1), as this screen's own kernel works them out, for the pictures that
// draw them: the game master's chart and a player's screen. A player's is given only what its audience has been shown
// (the kernel's `built_forms` for that audience), so nothing here has to keep a secret.
import { untrack } from "svelte";
import { canHaveGround, groundPicture, type GroundPicture } from "../../../renderer/src/index.ts";
import type { ViewContext } from "../../../ui-contract/src/index.ts";
import { formReach, type FormHere } from "../../system-3d/src/forms.ts";

const groundKey = (f: FormHere) => `${f.address} ${JSON.stringify(f.settings)}`;

/** What is on screen: null while there is no kernel to ask. `ground` where the picture shows the ground on them (True). */
export type FormsAsk = { ctx: ViewContext; system: string; ground: boolean } | null;

/** Made while a component is being set up: it reads again when anything is changed, and when the date passes one that starts or stops. */
export class FormsFeed {
  #forms = $state.raw<readonly FormHere[]>([]);
  // MG16: the plan of the ground on each that has any, read once for each way it is set.
  #grounds = $state.raw<Readonly<Record<string, GroundPicture>>>({});
  #of = "";

  /** Each with its ground, where that has been read. */
  readonly laid = $derived(this.#forms.map((f) => (this.#grounds[f.address]?.key === groundKey(f) ? { ...f, ground: this.#grounds[f.address]! } : f)));

  constructor(asked: () => FormsAsk) {
    const system = $derived(asked()?.system ?? "");
    const ground = $derived(asked()?.ground ?? false);
    const ctx = $derived(asked()?.ctx);
    const turnsOn = $derived.by(() => {
      const t = ctx?.workspace.time?.view_s;
      return t === undefined ? "" : this.#forms.flatMap((f) => [f.kept.runs?.from_s, f.kept.runs?.to_s]).map((s) => (s !== undefined && t >= BigInt(s) ? 1 : 0)).join("");
    });
    $effect(() => {
      void ctx?.workspace.revision;
      void turnsOn;
      if (system !== this.#of) ((this.#of = system), (this.#forms = []));
      if (!ctx || !system) return;
      let on = true;
      void ctx.session.builtForms(system, null, untrack(() => ctx.workspace.time?.view_s)).then((r) => on && (r.ok ? (this.#forms = r.forms) : 0));
      return () => (on = false);
    });
    $effect(() => {
      if (!ground || !ctx) return;
      const had = untrack(() => this.#grounds);
      const s = ctx.session;
      const at = untrack(() => ctx.workspace.time?.view_s);
      let on = true;
      for (const f of this.#forms) {
        const key = groundKey(f);
        if (!canHaveGround(f.settings) || had[f.address]?.key === key) continue;
        void s.builtGround(system, { address: f.address }, at).then((r) => {
          if (on && r.ok && r.of) this.#grounds = { ...this.#grounds, [f.address]: groundPicture(r.of.ground, r.of.map, key) };
        });
      }
      return () => (on = false);
    });
  }

  /** Those right round `host`, as circles on a flat chart: each at how far out it stands, m. */
  round(host: string | undefined): { f: FormHere; far_m: number }[] {
    return this.#forms.filter((f) => f.host === host).flatMap((f) => {
      const far_m = formReach(f);
      return far_m === null ? [] : [{ f, far_m }];
    });
  }
}
