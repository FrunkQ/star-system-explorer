// The director on the landing screen (TV23): asks the campaign's own rules how much each camera has to show at every moment
// of a way down, and keeps the film they cut (renderer film-director.ts) until the flight or the rules change. The Surface
// view keeps one for what lands, and a launch (takeoff.svelte.ts) one for the stage that flies back to its tower. Take 0 is
// the film cut by hand, which is also what shows while the rules are being asked and where a campaign has none. A seat
// holds no rules: it is sent the cuts.
import { shotFlows, shotRulesHere, shotsSay, whyShot, type FlowDoc, type MoodReader, type DescentSample, type ShotCamera, type ShotReadings, type ShotRules } from "../../../ui-contract/src/index.ts";
import { armsShutBy, directFilm, filmMoments, shotReadings, showsOf, type FilmClock, type FilmCut, type FilmedCraft, type FilmKind, type FilmMoments } from "../../../renderer/src/index.ts";
import { OneAsk } from "./one-ask.ts";

export type Rules = { k: MoodReader; rules: ShotRules; flows: FlowDoc[] };
/** The rules in force in a campaign, or null where no pack brings any. */
export function rulesIn(k: MoodReader | null | undefined, packs: readonly unknown[]): Rules | null {
  const rules = k ? shotRulesHere(packs) : null;
  const flows = rules ? shotFlows(k!) : [];
  return rules && flows.length ? { k: k!, rules, flows } : null;
}

/** A landing as the rules are asked about it. `caught`: a tower's arms take it. */
export function filmedHere(tel: readonly DescentSample[], clock: FilmClock, craft: FilmedCraft, caught: boolean): { at: FilmMoments; told: ShotReadings[] } {
  const at = filmMoments(clock);
  const end_s = tel[tel.length - 1]!.t_s;
  return { at, told: shotReadings(tel, at.t_s, caught ? { ...craft, reach: (t) => armsShutBy(end_s, t) } : craft) };
}

export class Directing {
  /** What the rules made of each moment, and the moments they were asked about. */
  private said = $state.raw<{ by: Rules; at: FilmMoments; told: ShotReadings[]; says: Record<string, number>[] } | null>(null);
  private readonly asking = new OneAsk();
  private key = "";
  private readonly film: ShotCamera["film"];
  constructor(film?: ShotCamera["film"]) {
    this.film = film;
  }
  /** The rules have answered for what is shown now. */
  get ready(): boolean {
    return !!this.said;
  }

  /** Ask about a way down: null for none, or for one that no rules are to cut. The same question twice is asked once. */
  async about(by: Rules | null, way: { at: FilmMoments; told: ShotReadings[] } | null) {
    if (!by || !way) return this.drop();
    const key = JSON.stringify([by.flows, way.at.edges_s, way.told]);
    if (key === this.key) {
      // The same rules from a pack list read again: how long each camera bears the screen may have changed.
      if (this.said && JSON.stringify(this.said.by.rules) !== JSON.stringify(by.rules)) this.said = { ...this.said, by };
      return;
    }
    this.key = key;
    await this.asking.ask(
      key,
      () => shotsSay(by.k, by.flows, way.told).catch(() => null),
      (says) => void (this.said = says ? { by, ...way, says } : null),
    );
  }
  drop() {
    this.asking.drop();
    this.key = "";
    this.said = null;
  }
  /** The film of a take, 1 or more; null while nothing is known, or where the rules leave nothing to show. */
  cut(take: number, without: readonly FilmKind[] = []): FilmCut[] | null {
    const s = this.said;
    return s && take > 0 ? directFilm(s.at, s.says, s.by.rules, s.by.flows, take, without, this.film) : null;
  }
  /** What a shot is called by what it was chosen for. */
  words(id: string): string {
    return this.said?.by.rules.moments[`moment.${id}`] ?? "A quiet stretch";
  }
  /** The rule behind a camera, with the readings of a moment. */
  why(camera: string, screen: boolean, t_s: number): ReturnType<typeof whyShot> {
    const s = this.said;
    const shows = s && showsOf(s.by.rules, camera, screen, this.film);
    if (!s || !shows) return null;
    const i = s.at.t_s.reduce((a, t, j) => (Math.abs(t - t_s) < Math.abs(s.at.t_s[a]! - t_s) ? j : a), 0);
    return whyShot(s.by.k, shows, s.told[i]!);
  }
}
