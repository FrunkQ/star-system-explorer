# UB1: the "Getting up and back again" pack

Thread "Build a 'Getting up and back again' pack". Alex, 1 Jan 2027: "maybe we can have an instructional pack on 'getting
up and back again' where it takes users how you can get off planet and land safetly - which systems work where and on which
planets. Guiide users wwhere NOT to land - why mars is hard (braking is hard) and venus (atmisphere is too thick to punch
through - use balloons top get high)." And: "flight 16 being a great example of getting off and landing with what you had...
reuse on an earth like planet".

- `scripts/build-up-and-back.mjs` writes `store-packs/up-and-back`: six pages and nine postcards, each flying a landing or a
  launch. The same few craft are tried on world after world.
- Pages say how air, gravity and ground work. How a craft does on a world is the app's own answer, never typed in a page.
- `lessons.json` beside the pack: what each card must show, for a kernel test to fly.
- Flight 16 is pointed at, in the History of spaceflight pack; nothing of it is copied. Say "recovered" and "built to be
  used again", never "reused".

## State, 2 Jan 2027

Built on main 3518dbc3a, which holds the landing work (PR 1570, through 1627) and the warm high air (1613).

- `crates/sse-kernel/src/lessons_tests.rs` flies `lessons.json`: all nine cards, and the Mars ship on 40 t at Hellas (lands)
  and on 120 t near the top of Olympus Mons (crashes). Seen red with one answer changed.
- The pack was added to the built app with the three packs it needs, and every card pressed. All show what their words say.
- Pictures: `node scripts/build-up-and-back.mjs --faces` presses each card and photographs its own flight.
- Places moved to ground the app reads as smooth (its measured files are rougher than the kernel tests' ground): Hellas
  -38.3, 78.1; Olympus Mons 19.12, -132.31 (18.6 km up); Venus -3.6, -45.9.

## Open

1. Card 2's film ends with the capsule standing on the Moon, though it never comes down; a crash also ends with the craft
   whole (card 4). Reported to the landing thread, 2 Jan.
2. Balloons: a card that starts a launch from a floating height waits for PR 1582. Then the last line of the Venus page goes.
3. The fuel graph (PR 1637): card 6's "Try this" can point at "How much fuel should it carry?" on the Land screen. Work any
   figure out on the main of the day; none goes in a page. That thread finds 27 t and about 170 t as the lightest loads.
4. A store cover, and the upload once the build is live.
5. A practice lander to take parts off in the Shipyard: needs a parachute any craft can carry.

## Fuel, and why cards 5 and 6 are not compared by what they burn

Alex, 1 Jan: "the 40:1 fuel diff seems hard", "one started heavier and was lugging fuel. there is a balance point." The app
flies card 5 with 46 t aboard (its maker's figures) and card 6 with full tanks (its parts). Compare the lightest loads that
land. Too little crashes; too much is burned carrying itself down.
