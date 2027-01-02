#!/usr/bin/env node
// "Getting up and back again" (`store-packs/up-and-back`): how to land on a world and leave it, which ways work where,
// and where not to land. Edit the pages and cards here, never pack.json or postcards.json.
//
// Usage: node scripts/build-up-and-back.mjs [--check] | --faces [--only=ID,ID] [--looks=DIR]
//   --faces draws the cards' pictures in a browser (after scripts/build-shell.sh) and keeps them in postcards.json.
//
// Two rules. The pages say how air, gravity and ground work, never how a given craft does on a given world: that is the
// app's own answer, seen by pressing the card. And what each card is meant to show is held in LESSONS, which a kernel
// test flies, so the words cannot outlive the physics.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { stagedRocket } from "../packages/renderer/src/rocket-stages.ts";
import { secs } from "./sol-highlights/places.mjs";

const DIR = "store-packs/up-and-back";
const PACK = join(DIR, "pack.json");
const CARDS = join(DIR, "postcards.json");
const LESSONS = join(DIR, "lessons.json");
const VERSION = "0.1.0";
const HERE = "u:sol/sys:sun";
const AGE_2000 = 4567300000;
const at_s = secs("2027-01-15T12:00:00Z");
const SET = { schema: "sse.postcards/1", id: "sse.up-and-back.lessons", title: "Getting up and back again", here: HERE };
const MARS_SHIP = "fan.starship-to-mars-craft.mars-crew";

/** A landing or a launch at a place. `shows` is what the kernel must answer for the card to stay true; its `same_ship`
 * flies the lander of one card here with that much propellant aboard. */
const fly = (id, name, caption, on, [lat_deg, lon_deg], how, shows) => ({ id, name, caption, on, lat_deg, lon_deg, ...how, shows });
const down = (lander) => ({ lander });
const up = (rocket) => ({ rocket });

const STOPS = [
  fly("moon-down", "1. The Moon: engines all the way", "There is no air to slow you, so a parachute is dead weight and there is no heat to fear. The engines do all of it. Watch how long they burn. Try this: pick the Apollo command module instead.", "body:earth/body:moon", [0.7, 23.5], down("turnstone"), { verdict: "landed" }),
  fly("moon-no-engine", "2. The Moon: nothing to push against", "A heat shield and three good parachutes, and no use for any of them. With no air and no engine lit, it just goes on round. Try this: find a world where this same capsule does well.", "body:earth/body:moon", [0.7, 23.5], down("apollo-cm"), { lands: false }),
  fly("earth-capsule", "3. Earth: let the air do it", "The same capsule at home. Thick air takes off nearly all its speed, the shield takes the heat, and parachutes do the rest. No landing engine at all. Try this: read the log of the way down and find where most of the speed goes.", "body:earth", [47.3, 69.5], down("apollo-cm"), { lands: true }),
  fly("mars-capsule", "4. Mars: the wrong way", "The same capsule again. The air is thick enough to burn you and too thin to stop you: the parachutes open and the ground still arrives much too fast. Try this: read the speed when it hits.", "body:mars", [-38.3, 78.1], down("apollo-cm"), { lands: false }),
  fly("mars-ship", "5. Mars: every way at once", "This ship falls on its belly to use all the air there is, turns upright, then finishes on its engines, on legs. This is Hellas, the lowest ground on Mars, with the most air above it. Try this: open the next card, the same ship on high ground.", "body:mars", [-38.3, 78.1], down(MARS_SHIP), { verdict: "landed", same_ship: { like: "mars-ship", propellant_t: 40, lands: true } }),
  fly("mars-high", "6. Mars: the dear way down", "Near the top of Olympus Mons, above most of the air. The same ship still gets down, but its engines must do what the air did before, so it has to bring several times the fuel. SSE4 sends it down with full tanks here, far more than it needs. Try this: read the log here and on card 5, and see how high and how fast it is when the engines light.", "body:mars", [19.12, -132.31], down(MARS_SHIP), { verdict: "landed", same_ship: { like: "mars-ship", propellant_t: 120, lands: false } }),
  fly("titan-down", "7. Titan: the kindest landing", "More air than Earth and a seventh of the pull. The capsule from the first cards drifts down under its parachutes and touches gently. Try this: compare its speed at the ground with card 3.", "body:saturn/body:titan", [-10.6, 167.7], down("apollo-cm"), { lands: true }),
  fly("venus-down", "8. Venus: easy down", "Air so thick that falling through it is like sinking through water. The touch is soft. Then the heat starts to win: 460 °C, and ninety times the pressure at home. Real landers lasted two hours at best. Now open the next card.", "body:venus", [-3.6, -45.9], down("apollo-cm"), { lands: true }),
  fly("venus-up", "9. Venus: no way up", "One of the largest rockets ever flown, full, on the ground of Venus. The air pushes back into its engines so hard that they cannot lift it. Try this: launch the same rocket from Mars.", "body:venus", [-3.6, -45.9], up("design:saturn-v-apollo"), { verdict: "stays-on-the-pad" }),
];

/** What each front shows: the craft down, the rocket on its pad, or the way down at this much heat. */
const FACES = {
  "moon-down": "down",
  "moon-no-engine": { view: "above", heat_w_cm2: 0 },
  "earth-capsule": { heat_w_cm2: 30 },
  "mars-capsule": { heat_w_cm2: 2 },
  "mars-ship": "down",
  "mars-high": "down",
  "titan-down": "down",
  "venus-down": "down",
  "venus-up": "pad",
};

const card = (s) => ({
  schema: "sse.postcard/1",
  id: `sse.up-and-back.${s.id}`,
  name: s.name,
  caption: s.caption,
  bookmark: {
    schema: "sse.bookmark/2",
    id: s.id,
    name: s.name,
    scope: HERE,
    at_yr: Number((AGE_2000 + at_s / 31557600).toFixed(6)),
    at_s,
    instrument: "sse.workspace.gm.surface",
    scale: "world",
    view: { style: "true", seen: "tilted", scale: "readable", lens: "eye" },
    world: `${HERE}/${s.on}`,
    selected: `${HERE}/${s.on}`,
    site: { lat_deg: s.lat_deg, lon_deg: s.lon_deg, time: "midday", ...(s.rocket ? { launch: { rocket: s.rocket, pad: "frontier", heading_deg: 90 } } : { lander: s.lander }) },
    travel: { schema: "sse.approach/1", stops: "none", hud: "at_stops", words: "captions", pace: "stately", style: "true", ends: s.rocket ? "launch" : "landing" },
  },
  world: { how: "here" },
  credit: ["SSE4"],
});

const h = (words) => ({ block: "heading", words });
const w = (...words) => ({ block: "words", words: words.length === 1 ? words[0] : words });
const page = (id, title, ...blocks) => ({ schema: "sse.page/1", id, title, blocks });
const LAND = { screen: "surface" };

const PAGES = [
  page("coming-down", "Coming down",
    w("A ship in orbit is moving at thousands of metres a second. Landing is getting rid of that. There are only two ways: push against air, or burn fuel."),
    h("Air is free"),
    w("Air slows a ship without spending fuel. The price is heat, and the ship needs something that can take it. Once it is slow enough, a parachute or wings can finish the job, if there is enough air to hold them."),
    h("Engines work anywhere, nearly"),
    w("Engines need no air, so they are the only way down on most moons. But every tonne of fuel for landing is a tonne you had to bring. In very thick air they hardly push at all."),
    w("And fuel has weight of its own, which has to be stopped too. Bring too little and you crash. Bring too much and you burn the extra just carrying it down. Somewhere between is the best load."),
    h("And something to stand on"),
    w("Legs, wheels, a blunt base, a hull that floats, or a tower that catches you. A ship built with none of these has nowhere to land."),
    { block: "open", words: "Try a ship on the Land screen", opens: LAND }),
  page("world-by-world", "World by world",
    { block: "table", columns: ["World", "Its air", "What stops you", "Leaving again"], rows: [
      ["Moon, Mercury, most moons", "None", "Engines, all the way down", "Easy where the pull is weak"],
      ["Mars", "Enough to burn you, too little to stop you", "Everything in turn: a shield, then a parachute or a broad belly, then engines", "Easier than Earth, if you have fuel"],
      ["Earth", "Thick", "A shield, then parachutes, wings or a short burn", "Hard: it takes a big rocket in stages"],
      ["Titan", "Thicker than Earth's, with a weak pull", "Almost anything. Parachutes take hours", "The pull is weak, but the air goes up a long way"],
      ["Venus", "Crushing", "The air itself. It is the staying that kills", "Not from the ground"],
      ["Jupiter, Saturn, Uranus, Neptune", "Nothing but air", "Nothing. There is no ground", "You float, or you fall"],
    ] },
    w("These are rules of thumb. What your ship does on your world is worked out on the Land screen, and it may surprise you."),
    { block: "open", words: "Open the Land screen", opens: LAND }),
  page("earth", "Earth: up and back in one piece",
    w("Flight 16 is the best example there is. In December 2026 a Starship and its booster both went up and both came home to the tower they left from."),
    { block: "steps", title: "What to watch for", steps: [
      "The booster does the heavy lifting through the thick air, then turns back early, while it still has fuel to land.",
      "The ship comes home on its belly. The air takes off nearly all its speed, for nothing.",
      "It turns upright and its engines do only the last part.",
      "The tower catches it, so it never has to carry legs.",
    ] },
    { block: "open", words: "Open Postcards and press Flight 16: launch and booster catch", opens: { screen: "postcards" } },
    w("Both were recovered, and built to be used again. The climb and the ways down are worked out by SSE4, not SpaceX's own figures."),
    h("Now take it to Mars"),
    w("There is no tower, so it needs legs. The air has about a hundredth of the pressure, so the engines have more to do. And it cannot come home until somebody has made the fuel. That holds for the first ship down on any world.")),
  page("where-not-to-land", "Where not to land",
    { block: "steps", title: "Think twice about", steps: [
      "High ground where the air is thin. On Mars the low plains have the most air above them, and every kilometre up has to be paid for in fuel.",
      "Anywhere your parachutes were not made for. They are cut for one world's air.",
      "Steep or broken ground. The Land screen reads the slope and the rocks for you.",
      "Loose ground under big engines. They dig a hole and throw it about.",
      "The ground of Venus, unless you never mean to leave.",
      "A giant planet. There is no down.",
      "Any world with a strong pull and no fuel waiting. You may land well and still be there for good.",
    ] },
    w("SSE4 never stops you. It tells you what will go wrong and lets you try. Sometimes that is the story.")),
  page("venus", "Venus: go up by balloon",
    w("At the ground a rocket cannot push its way out. But the air that holds it down can also lift it."),
    w("Air gets thinner as you climb. Some 50 km up on Venus the pressure is about what we are used to. A rocket lit there works as it should."),
    h("How to get that high"),
    w("Float. Venus's air is heavy carbon dioxide, and lighter gas rises in it. Even the air we breathe is a lifting gas there. In 1985 two Soviet balloons, from Vega 1 and Vega 2, drifted at about 54 km for nearly two days."),
    h("What a balloon does not do"),
    w("It gives you height, not speed. To reach orbit you still need about 7 km every second, sideways, and the rocket has to find all of it."),
    w("So the best plan may be never to land. Stop at the balloon, live there, and send machines down."),
    w([{ mut: "You cannot launch from a balloon in SSE4 yet. A postcard for it joins this page when you can." }])),
  page("at-the-table", "Five questions before you land",
    { block: "steps", title: "Ask the crew", steps: [
      "Is there air? None, thin, thick or crushing?",
      "What on this ship takes the heat?",
      "What stops us in the last kilometre?",
      "What do we stand on?",
      "How do we leave, and is the fuel for it aboard?",
    ] },
    w("A crew with an answer to all five is probably safe. A crew with four has a story."),
    { block: "open", words: "Put the question to your own ship", opens: LAND }),
];

const pack = (list) => ({
  format: "sse.pack/2",
  id: "sse.up-and-back",
  version: VERSION,
  kind: ["universe"],
  requires: [
    { id: "sse.base-sol", range: "^0.1" },
    { id: "sse.spaceflight-parts", range: "^0.1.11" },
    { id: "sse.sol-today", range: "^0.8.8" },
    { id: "fan.starship-to-mars-craft", range: "^0.1.4" },
  ],
  kernel_range: "^0.1",
  licence: "CC-BY-4.0 AND Apache-2.0",
  provides: {
    other: {
      about: {
        label: "Getting up and back again",
        text: "How to land on a world and how to leave it: what works where, and where not to try. Why is Mars so hard to land on? Why does a rocket stay on the ground on Venus? Press a postcard and watch it go right, or wrong.",
        fictional: false,
        note: "Uses the Solar System that comes with the app and real craft from three other packs. It adds pages and postcards, and changes nothing in your campaign.",
      },
      introduction: {
        what: "How to land on a world, and how to get off it again. The same few craft are tried on world after world, so you can see what air and gravity do to each. Every flight is worked out as you watch. Some of them crash, and that is the point.",
        how: [
          "Press the postcards in order. Guess first: will it land?",
          "Read World by world, then Where not to land.",
          "Each card ends with one thing to try. Most need only another ship or another place on the Land screen.",
          "Then bring your own ship and ask the five questions on the last page.",
        ],
        opens: { screen: "about-pack" },
      },
      credits: [
        "The Vega balloons' height and time aloft from https://en.wikipedia.org/wiki/Vega_program .",
        "Venera 13's two hours on Venus from https://en.wikipedia.org/wiki/Venera_13 .",
      ],
      pages: PAGES,
      postcard_sets: [{ ...SET, cards: list }],
    },
  },
});

const had = existsSync(CARDS) ? JSON.parse(readFileSync(CARDS, "utf8")) : {};
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
/** A rocket of the spaceflight pack by the numbers the Take off screen flies it on. */
const flown = (ref) => {
  const dir = "store-packs/spaceflight-parts";
  const o = json(`${dir}/pack.json`).provides.other;
  const base = json("packs/base-parts/pack.json").provides.other.palette;
  const parts = [...base.parts, ...o.builds.parts.flatMap((f) => json(`${dir}/${f}`).parts)];
  return stagedRocket(o.designs.find((d) => `design:${d.id}` === ref).made.build, { ...base, parts }).flown;
};
const lessons = STOPS.map(({ id, on, lat_deg, lon_deg, lander, rocket, shows }) => ({ id, on, lat_deg, lon_deg, at_s, ...(lander ? { lander } : { rocket: flown(rocket) }), shows }));
const write = (stamps) => [
  [CARDS, `${JSON.stringify(stamps, null, 1)}\n`],
  [LESSONS, `${JSON.stringify(lessons, null, 1)}\n`],
  [PACK, `${JSON.stringify(pack(STOPS.map((s) => ({ ...card(s), ...(stamps[s.id] ? { stamp: stamps[s.id] } : {}) }))), null, 1)}\n`],
];
if (process.argv.includes("--check")) {
  const bad = STOPS.filter((s) => !had[s.id]).map((s) => `${s.name}: no picture`);
  for (const [f, text] of write(had)) if (!existsSync(f) || readFileSync(f, "utf8") !== text) bad.push(`${f} is stale: run node scripts/build-up-and-back.mjs`);
  console.log(bad.length ? bad.join("\n") : `up-and-back: ${STOPS.length} postcards, each with its picture`);
  process.exit(bad.length ? 1 : 0);
}
mkdirSync(DIR, { recursive: true });
const save = (stamps) => write(stamps).forEach(([f, text]) => writeFileSync(f, text));
if (process.argv.includes("--faces")) {
  const { faces } = await import("./up-and-back/faces.mjs");
  const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
  const only = arg("only")?.split(",");
  const looks = arg("looks");
  if (looks) mkdirSync(looks, { recursive: true });
  await faces(STOPS.filter((s) => !only || only.includes(s.id)).map(({ id, name }) => ({ id, name, face: FACES[id] })), looks, (id, stamp) => {
    had[id] = stamp;
    save(had);
  });
} else save(had);
