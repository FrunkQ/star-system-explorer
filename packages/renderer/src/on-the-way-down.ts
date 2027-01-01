// What is left of a craft as it comes down (LA6): its shield and shell fall away as its engines light, its bags fill, its
// lines pay out, and what let it down flies off. All read from its parts' own figures, so nothing here knows one craft. Pure.
import type { Part, PartsPalette } from "../../ui-contract/src/index.ts";
import type { BuildRecipe } from "./ship-build.ts";

/** `whole`: as it came in. `braking`: its engines are lit, or its blades have its weight. `let-go`: falling the last of it by itself. `down`: on the ground. */
export type WayDown = "whole" | "braking" | "let-go" | "down";

const fig = (p: Part | undefined, id: string): number | undefined => p?.figures[id]?.v;
/** A ball, as a lathe draws one: where along it, and how wide there as a share of its widest. */
const BALL: [number, number][] = Array.from({ length: 17 }, (_, i) => [(1 - Math.cos((Math.PI * i) / 16)) / 2, Math.sin((Math.PI * i) / 16)]);

/** A paid-out line as drawn, metres: a bundle of its cords, so it still shows. */
const CORD_M = 0.05;

/** The build as it is at this point of the way down, and the palette with its bags and lines as they are then. The same two where nothing of it changes. */
export function wayDown(build: BuildRecipe, palette: PartsPalette, at: WayDown): { build: BuildRecipe; palette: PartsPalette } {
  if (at === "whole") return { build, palette };
  const parts = new Map(palette.parts.map((p) => [p.id, p]));
  const on = new Map(build.parts.map((b) => [b.key, b]));
  const under = (key: string, tops: ReadonlySet<string>): boolean => {
    for (let b = on.get(key); b; b = b.on !== undefined ? on.get(b.on) : undefined) if (tops.has(b.key)) return true;
    return false;
  };
  const having = (id: string) => build.parts.filter((b) => (fig(parts.get(b.part), id) ?? 0) > 0);
  const bags = having("cushion_across_m");
  const lines = having("lowers_m");
  const held = having("lets_go_m")[0];
  const falls = new Set(having("drops_at_burn").filter((b) => b.on !== undefined).map((b) => b.key));
  if (!bags.length && !lines.length && !held && !falls.size) return { build, palette };
  let left = build.parts.filter((b) => !under(b.key, falls));
  // What is let go, or stands at the end of its lines, is all that is left: the first of it stands where the build begins.
  const only = at !== "braking" && held ? new Set([held.key]) : at === "down" && lines.length ? new Set(left.filter((b) => lines.some((l) => l.key === b.on)).map((b) => b.key)) : null;
  if (only?.size) {
    // What is let go leaves all that is clipped to it behind: that is what held it.
    left = left.filter((b) => only.has(b.key) || (!held && under(b.key, only)));
    left = left.map((b) => {
      if (!only.has(b.key)) return b;
      const { on: _on, place: _place, along: _along, clock_deg: _clock, out_m: _out, ...alone } = b;
      void [_on, _place, _along, _clock, _out];
      return alone;
    });
  }
  const open = new Map<string, Part>();
  for (const b of [...bags, ...lines]) {
    const p = parts.get(b.part)!;
    const across = fig(p, "cushion_across_m");
    const { form: _form, mesh: _mesh, ...plain } = p as Part & { form?: unknown; mesh?: unknown };
    void [_form, _mesh];
    const long = across ?? fig(p, "lowers_m")!;
    const shape = { ...p.shape, length_m: long, ...(across ? { hint: "lathe" as const, radius_m: across / 2, profile: BALL } : { radius_m: Math.min(p.shape.radius_m, CORD_M) }) };
    // Its far end goes with it.
    const points = p.points.map((q) => ({ ...q, at: [(q.at[0] / p.shape.length_m) * long, q.at[1], q.at[2]] as [number, number, number] }));
    open.set(p.id, { ...plain, shape, points });
  }
  return { build: { ...build, parts: left }, palette: { ...palette, parts: palette.parts.map((p) => open.get(p.id) ?? p) } };
}

/** Where a flight is on its way down, from the kernel's own events. */
export function wayDownAt(events: readonly { kind: string; t_s: number }[], t_s: number, down: boolean): WayDown {
  if (down) return "down";
  const since = (kind: string) => events.some((e) => e.kind === kind && e.t_s <= t_s);
  return since("let-go") ? "let-go" : since("burn") || since("blades") ? "braking" : "whole";
}
