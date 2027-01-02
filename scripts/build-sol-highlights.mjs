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
const VERSION = "0.2.0";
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
const space = (id, name, caption, on, at_s, { eye_dir, eye_m, up, look, fov_deg = 40, ev }) =>
  card(id, name, caption, on, at_s, {
    instrument: "sse.workspace.gm",
    scale: "system",
    view: { style: "true", seen: "free", scale: "real", hud: false, ...(ev ? { ev } : {}) },
    pose: { about: `${HERE}/${on}`, eye_dir: round(eye_dir), eye_m, up: round(up), fov_deg, ...(look ? { look: { dir: round(look) } } : {}), exposure: { mode: "eye", ev: 0 }, keep: [0, 0, 1, 1], frame: "still" },
  });
/** Stood on the ground at 1.7 m, facing `heading_deg`; `time` ("midday") picks the hour where the date alone may be night. */
const ground = (id, name, caption, on, at_s, lat_deg, lon_deg, heading_deg, pitch_deg, view = {}, time) =>
  card(id, name, caption, on, at_s, {
    instrument: "sse.workspace.gm.surface",
    scale: "world",
    view: { style: "true", seen: "free", scale: "real", hud: false, ...view },
    site: { lat_deg, lon_deg, ...(time ? { time } : {}), arrive: { height_m: 1.7, heading_deg: Number(heading_deg.toFixed(1)), pitch_deg } },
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
  const edge = secs("2025-04-06T00:00:00Z");
  const eclipse = secs("2027-08-02T10:07:00Z");
  const quarter = secs("2027-01-15T20:00:00Z");
  const uranus = secs("2027-01-16T12:00:00Z");
  const over = sub("earth", eclipse);
  const earth = earthFromMoon(quarter);
  // In the Moon's shadow, 20,000 km out from Luxor toward the Sun: a narrow lens from there sees what Luxor sees.
  const sunward = sunFrom("earth", eclipse);
  const luxor = above("earth", eclipse, 25.7, 32.6).eye_dir.map((x, i) => 6.37e6 * x + 2e7 * sunward[i]);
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
      "Titan, Saturn's largest moon, and no other. Its air is thicker than ours, and an orange haze hides the Sun and Saturn. It is so cold, 180 °C below freezing, that the lakes near its poles are liquid natural gas. The Huygens probe landed on this spot in 2005. Try this: press Play and watch the light change. One day here lasts sixteen of ours.",
      "body:saturn/body:titan", now, -10.6, 167.7, 90, 4, {}, "midday"),
    ground("biggest-raindrops", "Where are the biggest raindrops?",
      "On Titan. It rains liquid methane there, in drops about 6 mm wide, and some grow past a centimetre. They would burst on Earth, but here the pull is weak and the air is thick, so they drift down no faster than you walk. Try this: press Play and watch them fall. This place may wait centuries for the next storm.",
      "body:saturn/body:titan", secs("2000-02-10T00:00:00Z"), -45, 91, 0, 8),
    space("moon-shadow", "Where will day turn to night in August 2027?",
      "Along this dark spot: the Moon's shadow, crossing North Africa on 2 August 2027. Near Luxor in Egypt the Sun will be hidden for more than six minutes, one of the longest total eclipses of the century. Try this: step the clock a few minutes each way and follow the shadow from Spain to Arabia.",
      "body:earth", eclipse, { ...above("earth", eclipse, over.lat, over.lon + 6), eye_m: 2.2e7 }),
    space("total-eclipse", "What does a total eclipse look like?",
      "A hole in the sky with a pale glow round it. The black disc is the Moon and the glow is the corona, the Sun's own thin air, always there but lost in daylight. This is the same moment as the last card, seen through a telescope high over Egypt. Try this: step the clock ten minutes either way.",
      "body:earth", eclipse, { eye_dir: unit(luxor), eye_m: Math.round(Math.hypot(...luxor)), look: sunward, up: ECLIPTIC, fov_deg: 8, ev: -1 }),
    ground("best-auroras", "Where are the best auroras?",
      "In a ring round each pole, where a planet's magnetism lets the solar wind in. This is the north of Hudson Bay in Canada, while a storm from this app's Sun is blowing. The green is oxygen, glowing 100 km up, and the orange is the summer Sun just under the horizon. The camera's shutter is open for eight minutes, as a photographer's would be. Try this: set the camera back to Auto and see it as it is.",
      "body:earth", secs("2026-08-04T06:00:00Z"), 59.5, -88, 0, 27, { camera: "manual", shutter_s: 480 }),
    space("earth-from-the-moon", "What does the Earth look like from the Moon?",
      "A small blue half-circle in a black sky. Everyone who has ever lived is on it, except the few who stood down here. Both are half lit, from the same side, by the same Sun. Try this: press the Earth, go there, and look back at the Moon.",
      "body:earth/body:moon", quarter, { eye_dir: moonEye, eye_m: 5.2e6, look: unit(earth.map((x, i) => x * 3.84e8 - moonEye[i] * 5.2e6)), up: ECLIPTIC, fov_deg: 24, ev: 2.333 }),
    space("best-rings", "Who has the best rings?",
      "Saturn. They are 270,000 km across and, in most places, no thicker than a house is tall. This is 24 May 2017, midsummer in Saturn's north, when the rings are tipped furthest toward the Sun. Look for their shadow on the planet, and the planet's shadow on them. Try this: open the next card and compare.",
      "body:saturn", open, { ...round_from("saturn", open, SATURN, 20, 24, 5.2e8) }),
    space("rings-go-dark", "When do Saturn's rings go dark?",
      "Every 15 years or so, when the Sun shines on them exactly edge-on, as it did on 6 May 2025. This is a month before. So little sunlight lands on them that they show best as dark bands across the planet, and their shadow has shrunk to the thin line above. Try this: step forward a month, then a year at a time, and watch the light go and come back.",
      "body:saturn", edge, { ...round_from("saturn", edge, SATURN, 20, 12, 5.2e8) }),
    space("moon-that-sprays", "Which moon sprays its sea into space?",
      "Enceladus, a white moon of Saturn only 500 km wide. Jets at its south pole throw out water vapour and ice from a salty sea under the crust. They show best from behind, with the Sun beyond, like breath on a cold morning. Try this: go round to the sunny side and see them vanish.",
      "body:saturn/body:enceladus", now, { eye_dir: [0.929223, -0.355607, -0.10044], up: SATURN, eye_m: 1.0e6, fov_deg: 46, ev: 3 }),
    space("planet-on-its-side", "Which planet lies on its side?",
      "Uranus. It is tipped over by 98 degrees, so it rolls round the Sun more than it spins, and each season lasts about 21 years. Its thin dark rings stand up like a hoop round a barrel. Try this: step forward 21 years at a time and see which end faces the Sun.",
      "body:uranus", uranus, { ...round_from("uranus", uranus, ECLIPTIC, 40, 8, 1.5e8) }),
    space("falling-moon", "Which moon is falling?",
      "Phobos, the larger moon of Mars. It goes round three times a day and comes nearly two metres closer every century. In some tens of millions of years it will break up, and Mars may have rings of its own. Try this: run the clock for eight hours, which is a whole month here. The deep bowl at one end is Stickney, 9 km wide.",
      "body:mars/body:phobos", now, { eye_dir: [0.92646, -0.123506, -0.355553], up: [0.433691, -0.043413, 0.900015], eye_m: 5.0e4, fov_deg: 42 }),
    space("most-volcanoes", "Where are the most volcanoes?",
      "On Io, a moon of Jupiter about the size of our own, with more than 400 alive at once. Jupiter's pull squeezes it out of shape and back on every trip round, and the rubbing melts its rock. The rings are what the tallest fountains have dropped. Look for a blue one over the edge, lower left. Try this: go round to the night side and find the glowing lava.",
      "body:jupiter/body:io", secs("2026-11-26T12:00:00Z"), { eye_dir: [0.536854, -0.718989, -0.44141], up: [-0.014233, -0.036296, 0.99924], eye_m: 7.0e6, fov_deg: 38 }),
    space("most-water", "Where is there more water than on Earth?",
      "Inside Europa, a moon of Jupiter smaller than ours. Under a shell of ice some 20 km thick lies a salty sea, with about twice the water of all our oceans. The brown lines are cracks where the ice has opened and closed. Try this: open Europa and look at what it is made of.",
      "body:jupiter/body:europa", now, { eye_dir: [0.756655, -0.648546, 0.082833], up: [-0.019783, -0.029829, 0.999359], eye_m: 5.3e6 }),
    space("two-faces", "Which moon has two faces?",
      "Iapetus, a moon of Saturn. One half is as dark as coal and the other nearly as bright as snow. The dark side leads the way round Saturn and sweeps up dust, like flies on a windscreen. The dust warms in the sunlight and drives the frost round to the other side. Try this: run the clock. One turn takes 79 days.",
      "body:saturn/body:iapetus", secs("2027-02-06T05:00:00Z"), { eye_dir: [-0.660464, 0.749057, 0.051972], up: [0.192224, 0.21948, 0.956493], eye_m: 2.5e6 }),
    space("tallest-cliff", "Where is the tallest cliff?",
      "Probably on Miranda, a moon of Uranus only 470 km wide. Its cliffs stand 10 km high or more, and the pull is so weak that a dropped stone would fall for eight minutes. The ice split as the sea inside it froze and swelled. Try this: go down to the top of one and look over.",
      "body:uranus/body:miranda", now, { eye_dir: [0.741192, -0.322943, 0.588509], up: [0.28642, 0.948502, -0.135305], eye_m: 9.0e5 }),
    space("backwards-moon", "Which big moon goes round backwards?",
      "Triton, Neptune's largest. Every other big moon goes round the way its planet spins, so Triton was not born here. It was a small world like Pluto that Neptune caught. Its ground is frozen nitrogen, the gas that fills our air. Try this: step back to see Neptune, run the clock and watch which way each one turns.",
      "body:neptune/body:triton", secs("2027-01-18T10:00:00Z"), { eye_dir: [-0.702609, -0.200103, 0.682861], up: [-0.527879, 0.568737, -0.630779], eye_m: 5.0e6 }),
    space("world-with-a-heart", "Which world has a heart?",
      "Pluto. The heart is a plain of nitrogen ice, soft enough to flow and about 1,600 km across with the bright ground beside it. That is Charon behind, a moon half as wide as Pluto itself. Each keeps one face to the other for ever. Try this: run the clock for six days, one day here.",
      "body:pluto", secs("2027-01-20T03:00:00Z"), { eye_dir: [-0.184015, 0.745597, 0.640488], up: [-0.677968, 0.624498, -0.387766], eye_m: 4.5e6, fov_deg: 42 }),
    space("comet-that-returns", "Which comet comes back in a lifetime?",
      "Halley's Comet, every 76 years or so. This is 14 March 1986, the night the Giotto probe flew past it. The violet tail is gas, blown straight back by the solar wind. The pale one is dust, falling behind in a curve. Both point away from the Sun, whichever way the comet flies. Try this: set the clock to the summer of 2061.",
      "body:halley", secs("1986-03-14T00:00:00Z"), { eye_dir: unit([0.3, 0.2, 0.93]), up: unit([-0.35, 0.9, 0]), eye_m: 1.3e11, fov_deg: 26, ev: 2 }),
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
        "Raindrops on Titan from Ralph Lorenz, The life, death and afterlife of a raindrop on Titan, Planetary and Space Science 41, 1993.",
        "Moons, Pluto and Halley's Comet from their pages on Wikipedia, https://en.wikipedia.org .",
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
