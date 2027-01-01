#!/usr/bin/env node
// The Solar System highlights store pack (`store-packs/sol-highlights`): questions, each answered by a postcard that
// takes you to the place that shows it best. Edit the cards here, never pack.json or postcards.json.
//
// Usage: node scripts/build-sol-highlights.mjs [--check] | --faces [--only=ID,ID] [--looks=DIR]
//   --faces draws the cards' pictures in a browser (after scripts/build-shell.sh) and keeps them in postcards.json. Look
//   at every one afterwards: a picture of a dot or of the dark side is a card to move.
//   --check fails when either file is not what this writes.
//
// A card goes in only when the app shows its answer by its own physics. What is still missing, with the camera that
// shows it is, is in handover/packages/SHL1-sol-highlights.md.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { above, earthFromMoon, from, secs, sub, sunAt, sunFrom, unit, whenHour } from "./sol-highlights/places.mjs";

const DIR = "store-packs/sol-highlights";
const PACK = join(DIR, "pack.json");
const CARDS = join(DIR, "postcards.json");
const VERSION = "0.1.0";
const HERE = "u:sol/sys:sun";
const SET = { schema: "sse.postcards/1", id: "sse.sol-highlights.questions", title: "Solar System highlights", here: HERE };
/** How old the Solar System is at the year 2000 in the app's own sheet, years. */
const AGE_2000 = 4567300000;
const now = secs("2027-01-15T12:00:00Z");
const round = (v) => v.map((x) => Number(x.toFixed(6)));

const card = (id, name, caption, on, at_s, more) => ({
  schema: "sse.postcard/1",
  id: `sse.sol-highlights.${id}`,
  name,
  caption,
  bookmark: {
    schema: "sse.bookmark/2",
    id,
    name,
    scope: HERE,
    at_yr: Number((AGE_2000 + at_s / 31557600).toFixed(6)),
    at_s,
    ...more,
    selected: `${HERE}/${on}`,
  },
  world: { how: "here" },
  credit: ["SSE4"],
});
/** Seen from space, in True at real sizes, with the camera held still while the clock runs. Kept three radii out or more,
 * with a narrow lens to come closer: nearer than that the view tips itself up toward the horizon. */
const space = (id, name, caption, on, at_s, { eye_dir, eye_m, up, look, fov_deg = 40 }) =>
  card(id, name, caption, on, at_s, {
    instrument: "sse.workspace.gm",
    scale: "system",
    view: { style: "true", seen: "free", scale: "real", hud: false },
    pose: { about: `${HERE}/${on}`, eye_dir: round(eye_dir), eye_m, up: round(up), fov_deg, ...(look ? { look: { dir: round(look) } } : {}), exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1], frame: "still" },
  });
/** Stood on the ground at 1.7 m, facing `heading_deg`. */
const ground = (id, name, caption, on, at_s, lat_deg, lon_deg, heading_deg, pitch_deg, height_m = 1.7) =>
  card(id, name, caption, on, at_s, {
    instrument: "sse.workspace.gm.surface",
    scale: "world",
    view: { style: "true", seen: "free", scale: "real", hud: false },
    site: { lat_deg, lon_deg, arrive: { height_m, heading_deg: Number(heading_deg.toFixed(1)), pitch_deg } },
  });
/** Round from the Sun by `phase` degrees and up by `lift`, over a pole. */
const round_from = (planet, at_s, pole, phase, lift, eye_m, more = {}) => ({ eye_dir: from(sunFrom(planet, at_s), pole, phase, lift), up: pole, eye_m, ...more });

// Poles in the ecliptic frame, as the app's own axes give them.
const SATURN = [0.0855, 0.4625, 0.8825];
const ECLIPTIC = [0, 0, 1];

function cards() {
  const olympus = whenHour("mars", now, -133.8, -58);
  const valles = whenHour("mars", now, -68, 48);
  const sunset = whenHour("mars", now, -5.5, 86);
  const mercury = secs("2027-02-02T06:00:00Z");
  const venus = whenHour("venus", now, -60, -30, 20000);
  const open = secs("2017-05-24T00:00:00Z");
  const edge = secs("2025-05-06T00:00:00Z");
  const eclipse = secs("2027-08-02T10:07:00Z");
  const quarter = secs("2027-01-15T20:00:00Z");
  // No moon's shadow falls on the planet then; today's moons keep the wrong plane there, and cast one they should not.
  const uranus = secs("2027-01-16T12:00:00Z");
  const over = sub("earth", eclipse);
  const earth = earthFromMoon(quarter);
  const moonEye = unit([-earth[0], -earth[1], -earth[2] + 0.42]);
  return [
    space("tallest-mountain", "Where is the tallest mountain?",
      "Olympus Mons, on Mars: a volcano 22 km high and wide enough to cover France. Only the peak in the middle of the asteroid Vesta's giant crater comes close, and nobody is sure which wins. Try this: go down to the ground at its foot and look for the top.",
      "body:mars", olympus, { ...above("mars", olympus, 18.65, -133.8), eye_m: 1.04e7, fov_deg: 14 }),
    space("grandest-canyon", "Where is the grandest canyon?",
      "Valles Marineris, on Mars: more than 3,000 km long and up to 10 km deep. On Earth it would reach from one side of the United States to the other. Try this: run the clock and watch evening shadow creep along the floor.",
      "body:mars", valles, { ...above("mars", valles, -9, -68), eye_m: 1.04e7, fov_deg: 32 }),
    ground("blue-sunset", "Where is the sunset blue?",
      "On Mars. The dust in the air is just the right size to let blue light carry on straight past it, so the sky glows blue round the Sun and brown everywhere else. Try this: run the clock until the Sun has gone.",
      "body:mars", sunset, -2, -5.5, sunAt("mars", sunset, -2, -5.5).heading, 6),
    ground("double-sunrise", "Where does the Sun rise twice in one day?",
      "On Mercury. Here the Sun has just come up and is about to change its mind. Near its closest to the Sun, Mercury moves round its orbit faster than it turns, so the Sun stops, sinks back, then rises again. Try this: run the clock for two weeks and keep your eye on the horizon.",
      "body:mercury", mercury, 0, -90.1, sunAt("mercury", mercury, 0, -90.1).heading, 3),
    ground("hottest-ground", "Where is the hottest ground?",
      "On Venus, not on Mercury, though Mercury is nearer the Sun. Its thick air traps the heat: 467 °C at the ground, day and night, with the air pressing 93 times harder than at home. Clouds cover the whole sky and turn the daylight orange. Try this: open the planet's air and take some carbon dioxide away.",
      "body:venus", venus, 7, -60, 90, 2),
    ground("moon-with-a-sky", "Which moon has a real sky?",
      "Titan, Saturn's largest moon, and no other. Its air is thicker than ours, and an orange haze hides the Sun and Saturn. It is so cold, 180 °C below freezing, that the lakes near its poles are liquid natural gas. Try this: press Play and watch the light change. One day here lasts sixteen of ours.",
      "body:saturn/body:titan", now, 72, -110, 90, 4),
    space("moon-shadow", "Where will day turn to night in August 2027?",
      "Along this dark spot: the Moon's shadow, crossing North Africa on 2 August 2027. Near Luxor in Egypt the Sun will be hidden for more than six minutes, one of the longest total eclipses of the century. Try this: step the clock a few minutes each way and follow the shadow from Spain to Arabia.",
      "body:earth", eclipse, { ...above("earth", eclipse, over.lat, over.lon + 6), eye_m: 2.2e7 }),
    space("earth-from-the-moon", "What does the Earth look like from the Moon?",
      "A small blue half-circle in a black sky. Everyone who has ever lived is on it, except the few who stood down here. Both are half lit, from the same side, by the same Sun. Try this: press the Earth, go there, and look back at the Moon.",
      "body:earth/body:moon", quarter, { eye_dir: moonEye, eye_m: 5.2e6, look: unit(earth.map((x, i) => x * 3.84e8 - moonEye[i] * 5.2e6)), up: ECLIPTIC, fov_deg: 24 }),
    space("best-rings", "Who has the best rings?",
      "Saturn. They are 270,000 km across and, in most places, no thicker than a house is tall. This is 24 May 2017, midsummer in Saturn's north, when the rings are tipped furthest toward the Sun. Look for their shadow on the planet, and the planet's shadow on them. Try this: open the next card and compare.",
      "body:saturn", open, { ...round_from("saturn", open, SATURN, 20, 24, 5.2e8) }),
    space("rings-go-dark", "When do Saturn's rings go dark?",
      "Every 15 years or so, when the Sun shines on them exactly edge-on. This is 6 May 2025. The rings are still there, but almost no sunlight lands on them, and their shadow on the planet has shrunk to a thin line. Try this: step forward a year at a time and watch the light come back.",
      "body:saturn", edge, { ...round_from("saturn", edge, SATURN, 20, 12, 5.2e8) }),
    space("moon-that-sprays", "Which moon sprays its sea into space?",
      "Enceladus, a white moon of Saturn only 500 km wide. Jets at its south pole throw out water vapour and ice from a salty sea under the crust. They show best from behind, with the Sun beyond, like breath on a cold morning. Try this: go round to the sunny side and see them vanish.",
      "body:saturn/body:enceladus", now, { ...round_from("saturn", now, SATURN, 150, -10, 1.0e6) }),
    space("planet-on-its-side", "Which planet lies on its side?",
      "Uranus. It is tipped over by 98 degrees, so it rolls round the Sun more than it spins, and each season lasts about 21 years. Its thin dark rings stand up like a hoop round a barrel. Try this: step forward 21 years at a time and see which end faces the Sun.",
      "body:uranus", uranus, { ...round_from("uranus", uranus, ECLIPTIC, 40, 8, 1.5e8) }),
    space("falling-moon", "Which moon is falling?",
      "Phobos, the larger moon of Mars. It goes round three times a day and comes nearly two metres closer every century. In some tens of millions of years it will break up, and Mars may have rings of its own. Try this: run the clock for eight hours, which is a whole month here.",
      "body:mars/body:phobos", now, { ...round_from("mars", now, ECLIPTIC, 40, 10, 5.0e4) }),
  ];
}

const pack = (list) => ({
  format: "sse.pack/2",
  id: "sse.sol-highlights",
  version: VERSION,
  kind: ["universe"],
  requires: [{ id: "sse.base-sol", range: "^0.1" }],
  kernel_range: "^0.1",
  licence: "CC-BY-4.0 AND Apache-2.0",
  provides: {
    other: {
      about: {
        label: "Solar System highlights",
        text: `${list.length} questions about the strange and beautiful places near home, each answered by a postcard that takes you there. Where is the tallest mountain? Where is the sunset blue? Which moon sprays its sea into space?`,
        fictional: false,
        note: "Uses the Solar System that comes with the app. It adds postcards only, and changes nothing in your campaign.",
      },
      introduction: {
        what: `${list.length} questions about the Solar System, each answered by going to see. Every view is worked out from the real physics on the real date. None is a painting, so you can look round, run the clock and change things.`,
        how: [
          "Open Postcards and pick a question. Try to guess the answer first.",
          "Press the picture to go there. Press the name to read about it.",
          "Drag to look round and scroll to move closer.",
          "Each card ends with one thing to try. Most need only Play on the ruler.",
          "Then change something: a planet's air, its tilt, its distance from the Sun. Undo puts it back.",
        ],
        opens: { screen: "postcards" },
      },
      credits: [
        "Figures checked against NASA's planet and moon pages, https://science.nasa.gov/solar-system/ .",
        "Mountain heights from the List of tallest mountains in the Solar System, https://en.wikipedia.org/wiki/List_of_tallest_mountains_in_the_Solar_System .",
        "The eclipse of 2 August 2027 from https://en.wikipedia.org/wiki/Solar_eclipse_of_August_2,_2027 .",
      ],
      postcard_sets: [{ ...SET, cards: list }],
    },
  },
});

const had = existsSync(CARDS) ? JSON.parse(readFileSync(CARDS, "utf8")) : {};
const write = (stamps) => {
  const list = cards().map((c) => ({ ...c, ...(stamps[c.bookmark.id] ? { stamp: stamps[c.bookmark.id] } : {}) }));
  return [[CARDS, `${JSON.stringify(stamps, null, 1)}\n`], [PACK, `${JSON.stringify(pack(list), null, 1)}\n`]];
};
if (process.argv.includes("--check")) {
  const bad = cards().filter((c) => !had[c.bookmark.id]).map((c) => `${c.name}: no picture`);
  for (const [f, text] of write(had)) if (!existsSync(f) || readFileSync(f, "utf8") !== text) bad.push(`${f} is stale: run node scripts/build-sol-highlights.mjs`);
  console.log(bad.length ? bad.join("\n") : `sol-highlights: ${cards().length} postcards, each with its picture`);
  process.exit(bad.length ? 1 : 0);
}
const save = (stamps) => write(stamps).forEach(([f, text]) => writeFileSync(f, text));
if (process.argv.includes("--faces")) {
  const { faces } = await import("./sol-highlights/faces.mjs");
  const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
  const only = arg("only")?.split(",");
  const looks = arg("looks");
  if (looks) mkdirSync(looks, { recursive: true });
  await faces(cards().filter((c) => !only || only.includes(c.bookmark.id)), looks, (id, stamp) => {
    had[id] = stamp;
    save(had);
  });
} else save(had);
