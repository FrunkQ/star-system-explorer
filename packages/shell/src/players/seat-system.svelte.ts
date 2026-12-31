// The system a player's screen is at, set out for the picture the game master's chart draws (SystemPicture). It holds
// what the chart's page holds: the scene, a workspace with the clock, where every body is (orbits-feed) and where every
// ship is (ships-feed). All of it is read from this screen's own kernel, which answers for this seat's own audience, so
// nothing the audience has not been shown is here to be drawn. The game master's machine sends one small fact, the
// campaign's date and how fast it runs, and each screen works out the rest.
import { systemFromPlayer, clockTold, epochSecond, seenSecond, sincePresent, markerFor, subjectOf, type PlayerContext, type PlayerScene, type ShipsAt, type SystemScene, type TableClock, type ViewContext, type ViewSession } from "../../../ui-contract/src/index.ts";
import { createWorkspace } from "../workspace.svelte.ts";
import { OrbitsFeed } from "../chart/orbits-feed.svelte.ts";
import { ShipsFeed } from "../chart/ships-feed.svelte.ts";
import { SHIPPED } from "../symbols.svelte.ts";
import { PLAYER_THEMES } from "../../../skins/player/src/index.ts";

export class SeatSystem {
  readonly #ws = createWorkspace(0);
  readonly #orbits = new OrbitsFeed();
  readonly #ships = new ShipsFeed({ tracks: false });
  readonly #marker = markerFor(SHIPPED[0]!.id, SHIPPED, PLAYER_THEMES[0]!);
  #scene = $state.raw<SystemScene | null>(null);
  #session = $state.raw<ViewSession | null>(null);
  #from: PlayerScene | null = null;

  /** The worlds whose faces this audience knows. */
  faces = $state.raw<ReadonlySet<string>>(new Set());

  /** Whether this device is on its lightest settings. */
  light = $state(false);

  readonly #placed = $derived(this.#scene ? this.#orbits.on(this.#scene) : null);
  readonly #ctx = $derived<ViewContext | null>(
    this.#session
      ? { session: this.#session, workspace: this.#ws, params: {}, mark: (s) => this.#marker.mark(subjectOf(s)), ships: () => this.#ships.view() }
      : null,
  );

  /** What the part draws; null while the screen is nowhere a system can be drawn, or its scene is still being read. */
  get picture(): ReturnType<NonNullable<PlayerContext["picture"]>> {
    return this.#ctx && this.#placed ? { ctx: this.#ctx, scene: this.#placed, faces: this.faces, light: this.light } : null;
  }

  /** Where every craft this audience knows of is now, for the list Find opens (FA1). */
  get craft(): ShipsAt | null {
    return this.#ships.now;
  }

  /** The screen's scene and the campaign's date, whenever either changes. */
  follow(s: ViewSession, scene: PlayerScene | null, told: TableClock): void {
    this.#session = s;
    if (scene !== this.#from) {
      this.#from = scene;
      const next = scene ? systemFromPlayer(scene) : null;
      const moved = next?.system !== this.#scene?.system;
      this.#scene = next;
      if (moved) this.faces = new Set();
      // What changed in the campaign may have changed how a craft looks: the picture reads its builds again.
      this.#ws.notePhysics();
      const system = next?.system;
      if (system)
        void s.openFaces?.(system).then((open) => {
          if (this.#scene?.system === system && (open.length !== this.faces.size || open.some((a) => !this.faces.has(a)))) this.faces = new Set(open);
        });
    }
    const c = clockTold(told);
    if (!c) return;
    if ((this.#ws.clock?.rate ?? 0) !== c.rate) this.#ws.setRate?.(c.rate);
    this.#ws.setClock?.(c);
    const sc = this.#scene;
    if (!sc) return;
    const at = seenSecond(this.#ws);
    this.#orbits.want(s, sc, at, epochSecond(this.#ws));
    // No ship is followed and no pack's history held: a planned course is the game master's own.
    this.#ships.want(s, sc.system, sincePresent(at), null, null);
  }
}
