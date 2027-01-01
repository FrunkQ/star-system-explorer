# CN2: ready-made roles, and one screen that plays several

Thread "Build what each player sees", 1 January 2027. Second step after CN1. Alex, 11:32: the roles ("pilot, cartographer and all the tools they can potentially get access to") are "all predefined by us", and "you could wire multiple roles to one user so they can do multiple ones in a solo game ... route everything to one remote instance. That is our complex example, and still usable".

## What
- **Ready-made roles** (`ui-contract/src/ready-roles.ts`, `run/ready.ts`): Pilot, Cartographer, Sensors, at a press each in "Add a role". Each is an ordinary role: a name, a shipped layout, what the table knows besides its own (`Seat.with_table`), and a tag its console fills from (Destination, Charted, Contact). Tag a world "Contact" and it is on the Sensors' screen. `Seat.roles` holds its job (`fly`, `plot`, `scan`), which the tools of the next steps will ask for; it is also how a renamed role is known for what it is.
- **One screen, several roles** (`Seat.plays`, a list or every one): on any role's card, "Its screen also plays". The screen gets a tab for each (`players/RoleTabs.svelte`), each with that role's own sends, screen and console. A send to one role brings its tab to the front; one to everyone leaves the tab in front.
- **"One player, every role"** on the Switchboard: the table plays every role, later ones too, so the players' ordinary link is the whole crew. Pressed again, it is the table.
- **It knows what any of them knows.** An audience may be several joined with `+` (`sse_core::access::JOIN`, `members`; TS `joinAudiences`, `membersOf`). `build_scene_through` builds each member's scene and joins them, so a joined scene holds nothing that no member's does; notes, links, lights and holdings go by `sees`. No campaign data changed: each role keeps its own knowledge, and a reveal names one role (a joined name is refused), so a game can go from one player to five and back.

## Settled here
- Of one fact told two ways the fuller stays: the true value, then what they are told instead, then a range, then a placeholder.
- One thing the GM kept by hand from any one of the roles is not put in the copy unasked for the others (`excepted`, copy.rs): a picture may lack it, nothing leaks.
- Sealed roles and other GM screens are never played by another screen, and play only themselves.
- The Pilot opens on the system in 3D, not on the Ship's display: that one keeps itself whatever is sent, so a tab opened there would show nothing. It is a choice on the card for a voyage.

## Traps
- `Seat.audience` in the plan is always the role's own (who is told). What its screen sees as is `asPlayed(plan, seat).audience`: use that for anything sent or drawn, the other for `set_known`.
- Reveals to "everyone" do not reach a role with its own audience (as before); `with_table` is what makes a crew member hear them.
- "Known to" on a thing's card lists each role's own knowledge, so a crew member may read "not told" where the table was.

## Checks
- Kernel: `a_screen_playing_two_roles_knows_what_either_knows_and_no_more` (every fact, tag and note of the joined scene is in one of the two; nothing of either is lost; the copy holds no third thing; the player's machine draws the same). Seven shared access cases.
- `packages/ui-contract/test/played-roles.test.ts` (5).
- `tests/ui/roles.e2e.mjs`; `consoles.e2e.mjs` adds the example's secret: off the table's page, there when it plays the Sensors, gone when it stops.
- Screenshots: project files `sse4/handover-screens/CN2-screens/`.

## Not done
- The roles' tools: setting a destination, choosing a course, a sweep; each "ask me first" or "let it happen".
- Books and reports on a console; colours and images of tags on tabs (thread "Give tags colours, flags and more").
