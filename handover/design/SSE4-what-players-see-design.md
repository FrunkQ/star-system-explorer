# SSE4: what players see (track PV)

Status: **ACCEPTED by Alex, 9 Dec 2026 12:49 UTC** ("Yes to all otherwsie", message cmsg_01GfHXPYo5jriztTyorb19BHG6zRL1F9yAkwbihS4m6waF): questions 1 to 4 and 6 to 12 of section 9 are yes as recommended. **Question 5, the two words, is open**: "A role is a place to send things? Er... must be a better name". Section 9A has the choices put to him. Until he picks, read "station" in this note as the crew job and off-the-shelf set, and "role" as the Switchboard's place to send things; neither word is final and PV3 waits for them. **Built: PV1 and PV2, with PV2a (the GM's own view held, section 4.3)** (9 Dec 2026, thread "Send players the whole view", package log `handover/packages/PV1-PV2-what-players-see.md`). PV3 onwards waits for question 5's words.

Mock-up, clickable: https://claude.ai/artifact/4rrFokVXNyLwEB94chZ3wf (drawn stand-ins, not SSE4 output). It shows the dial on three screens, what each stop gives the player, a live send against a photograph against a GM tool, the GM's hand on a screen's style, stations filling the dial, and the sheet. Its source is in project files at `sse4/handover-screens/PV-screens/source/` (a design canvas artboard, `Main.dc.html`, which needs the canvas to run).

Alex's brief, in his words (6 Dec, 23:32 and 23:44 UTC): "How are we making it easy to present the right player view to the right person. The routing thing is great." "The GM screen is just the screen that has everything available, and we will be creating potentially other screens where everything is available, effectively a GM." "We also want to be able to give them grand zooms and force their screen to point at different outputs at different styles." "We're maybe a little bit weak on what we send to the players, which controls are missing and which aren't." "Tying all of our dozens and dozens and dozens of potential screens and throwing them in front of a user in a fast, efficient, quick, and simple way without overwhelming them or expecting a lot of setup." "Quite a few options available that are probably good off the shelf, but they're capable of being customised somehow with an advanced UI."

## 1. The short answer

**Send what you see. One dial says how much of it is theirs. A station says where they may wander.**

1. **A send is a postcard.** A postcard already holds everything a screen needs: the place, the date, the instrument, the view style, the lens and the camera. Today a send carries only the place. Make the send carry the whole card, and whatever the GM is looking at is what arrives. The GM's own app is the picker, so there is no list of "dozens of screens" to choose from. This is the "photographs" idea, taken as the rule.
2. **One dial per screen, four stops: Watch, Look, Adjust, Roam.** It answers "which controls do they have" in one word, on the Switchboard, beside the interference dial. It replaces Theirs and Read only.
3. **Every screen can be sent from day one.** A screen that can draw live for players goes live. One that cannot yet goes as a photograph, taken on the GM's machine as that role would see it. One that is a GM tool says so and offers the nearest thing that can go. A ladder, never a refusal.
4. **Stations are the off-the-shelf sets.** Wall, Guest, Crew, Free rein, Everything. A station is a dial setting, a list of screens the player may open for themselves, and a list of acts. It is the "what" beside the interface kit's "how it looks". Crew jobs (pilot, navigator, sensors) are more rows of the same table when that design is un-held.
5. **A GM is the station with everything on.** One declaration says what each control and screen is for; a seat reads it through its station. That is the path to one app for both sides, which the architecture review already asks for.
6. **The advanced UI is one sheet**: screens down the side, stations across the top, a dial stop in each cell. Nobody needs it on an ordinary night.

## 2. What is there today (read from main at 53ed8b22, and the permission branch)

| Question | State | Where |
|---|---|---|
| **Where** does it go? | Strong. Sources, lines, roles, screens, Everyone as a layer, hold, undo, displays on this computer, split, screens kept per computer | `ui-contract/src/board.ts`, `displays.ts`, `shell/src/run/` |
| **How much** may they know? | Strong. Knowledge belongs to the role; one permission check at the kernel door | secrets design; AC1 `access.rs`, `access.ts` |
| **How does it look?** | Good. Looks, four starter kits, palettes | atlas design 11A; `Seat.kit` |
| **What** arrives? | Weak. `Shown` carries a place, a focus and a camera. The bookmark's instrument and view style do not reach players ("the rest of PB3", still next). Players' pages draw 11 parts in 5 shipped layouts; the GM has about 33 instruments in 4 view styles | `seat.ts` `Shown`; `layouts.ts` `SHIPPED_LAYOUTS`; `views/player-stack` |
| **Which controls?** | Scattered. To answer "what can Mira do on that screen?" the GM reads five places: the role card, the layout's per-part switches (AT13), the kit, Theirs or Read only, and the look | `part-controls.ts`, `RoleCard.svelte`, `LayoutEditor.svelte` |
| **Pushing a view** | Partly. The GM can drive a read-only screen. A grand zoom plays only on the GM's own machine; a style cannot be forced without driving | `board.ts` `drive`; `journey.ts` |

So the routing is right and the thing routed is thin. This note is about the payload and the controls, and changes nothing about lines.

## 3. Five ways to do it

Each is a real alternative. The recommendation takes the first as the surface and borrows from the rest.

**A. The dial.** Every screen box on the Switchboard gets one dial of freedom. The GM never thinks about single controls, only "how much is theirs". Good: one glance, one press, no set-up. Weak alone: it says nothing about which other screens a player may open.

**B. Stations.** Players get a console by crew job and serve themselves; the GM rarely sends. Good: in the fiction, little work for the GM during play. Weak alone: needs the crew-roles design (held), and a GM who wants to direct the table still needs a push.

**C. Postcards as the hand.** Everything sendable is a picture card on a tray; players keep an album of what they were shown. Good: visual, no pickers, fits "postcards are the only picture carrier". Weak alone: a tray still has to be filled, and it does not answer controls.

**D. One app, a seat is a desk.** The players' page stops being a second program with its own 11 parts and becomes the same shell with things switched off. Good: every screen is available to players with no per-screen work once it is done; "a GM is the screen with everything". Weak alone: it is a refactor, not something a GM sees.

**E. Ask Orac.** "Put the globe on Bridge, zoom only." Good for the odd case. Cannot be the front door: it needs a key.

## 4. The recommendation

### 4.1 A send is a postcard

- `Shown` carries one record, the bookmark (`sse.bookmark/1`: place, date, instrument, view choice with style and lens, camera, selection), in place of its loose `scope`, `focus` and `pose`. Live is the unsaved one, as now.
- The players' page opens the card's instrument in the box that takes "Whatever is sent". A role's layout and kit still decide what sits round it.
- A lens the role's sensors cannot catch falls to the nearest it can, and says so on the GM's row (the rule already written in the lens design).
- Nothing about knowledge travels. The card says where to look; the role's knowledge says what is there.

### 4.2 The dial

| Stop | The player can | For |
|---|---|---|
| **Watch** | nothing; it is a picture | a wall screen, a stream, a dramatic moment |
| **Look** | turn, tilt, zoom, slide; press a thing to read its card | a guest, a phone, a handout that is alive |
| **Adjust** | also change the view: style, seen from, scale, HUD, lens within their sensors, and the part's own presses (sort, step a page) | a player at their console |
| **Roam** | also leave: step out and in through the places they know, and open the other screens their station reaches | a trusted player, a navigator, solo play |

- **Where it sits.** On every screen box and on each role's heading, next to the interference dial, by the same rule: a role's dial moves all its screens and one screen may differ. A preset may carry a stop. The Send button's arrow offers "Send as: Watch, Look..." for one send.
- **It replaces Theirs and Read only.** Read only is Watch. The GM can still drive any screen; a driven screen is at Watch until let go.
- **One field makes it work.** Each declared control gains a `rung` (look, adjust or roam; adjust if unsaid). The five view controls are adjust; the camera is look; the place line and the rail are roam. A control is drawn when its rung is at or under the dial, the layout has not switched it off, and the station allows it.
- **Acts are not on the dial.** What a player may do to the world (plot, scan, rename, ask the GM) is the station's list, checked by the permission check. An act's button shows from Look upward.
- **Time is not on the dial.** A screen shows the campaign's now, or the date the card fixes. Players never move the clock.
- **The board says it in words.** Each screen box reads, for example, "Mira's tablet · Mars, Globe, True · Look · sees what the Kestrel's crew knows". Hovering a stop lists what it adds on the screen now showing.

### 4.3 Every screen can be sent

Each instrument declares how it reaches a player, in the one parts registry:

| Declared | Means | Today |
|---|---|---|
| **live** | it draws on the player's own machine from what the role knows | Chart, Globe, System in 3D, Land, Atlas, and the small parts |
| **still** | it can be drawn on the GM's machine as that role sees it; the screen gets a photograph, marked "a still, as sent at 21:43" | most of the rest, as each learns to honour See as |
| **gm** | a tool for making the world (flows, packs, the builders); the row says why and offers the nearest screen that can go | Workshop |

- A photograph is a file sent once, inside the 5 MB already ruled for pictures, so "the GM streams only data" holds. It is the postcard's own front.
- A photograph cannot be turned, so the dial stops at Watch for it and the box says why.
- A ledger test counts `still` and `gm`. The counts may go down, never up, as with the other ledgers. Moving a screen from still to live is ordinary work for its owner thread.
- *Added in building (PV2a, 9 Dec 2026):* until an instrument draws nothing its seen-as role does not know, its photograph is the GM's own view whatever See as says, and goes to no player. The Switchboard's Live card warns, and the GM may tick "Let players see my own view" to send it anyway, captioned "the game master's own view". An instrument that honours See as says `players.sees_as: true`; the ledger counts the rest (`own_view`).

### 4.4 Stations

A station (`sse.station/1`, pack data) is three things: the dial's starting stop, the screens the player may open at Roam, and the acts they may send.

| Station | For | Dial | May open for themselves | Acts |
|---|---|---|---|---|
| **Wall** | a display everyone watches; a stream | Watch | nothing | none |
| **Guest** | a visitor, a new player, a phone | Look | nothing | none |
| **Crew** (the default) | a player | Adjust | the chart, the globe, the sky and the Atlas, for places their role knows | ask the GM |
| **Free rein** | a trusted player, solo play | Roam | every screen that can go to players | ask the GM |
| **Everything** | the GM, a co-GM | all | every screen | all |

- On the role card it is one line at the top, beside the kit: **Station: Crew ▾ · Interface: Hauler ▾**. Choosing a station fills the rest, and any of it can then be changed. A role may hold several stations; it gets the sum.
- **Crew jobs are more rows.** Pilot, Navigator, Sensors, Weapons and Landing party each add screens and acts (flight controls; star maps and Route; scans and sensor views). They wait for the held design and need no new mechanism here: the permission check's `needs` already takes a role name. A game pack can bring its own (a Traveller pack: Pilot, Astrogator, Engineer, Gunner, Steward).
- **Roam looks like the Play desk with less on it**: the place line as the stepper and the rail folded to one button, listing only the station's screens at this level. They are the same two components.

### 4.5 Taking a screen

- **Send is the force.** A send moves a screen wherever it had wandered. Lift, or pressing the preset again, puts it back exactly where the player was. That is today's rule ("nothing sent destroys what it replaced") with the player's own wandering kept under the layer.
- **Arrive by zoom.** When a send moves a screen to another place, the Send button offers "arrive by zoom": the short grand zoom, or the long one with stops when held. The journey is data (`sse.journey/1`), so each screen plays it for itself. Driving Everyone and then travelling on the place line gives the whole table the grand zoom.
- **Change its style without moving it.** Selecting a screen box puts that screen's own view controls on the board (the one `ViewControls` component, bound to that screen). The GM flips Mira's tablet to Wireframe or Infrared from the Switchboard. Off for the player never means off for the GM (AT13 rule 4).
- **Identify.** One button shows each screen's name large on its own glass for three seconds, local or remote, so the GM knows which box is which.

### 4.6 The sheet (the advanced UI)

Opens from "Customise…" under a station. Screens down the side, grouped as the rail groups them; stations across the top; each cell is the highest stop that station gets on that screen, or off. Opening a row shows that screen's controls with their rungs, to move one up or down. Editing a shipped station makes a copy. The same data is what Orac reads and writes ("Navigator, but no True view on phones"), and what the Reference page "Parts" lists.

### 4.7 Local and network screens

A display on this computer and a tablet on the network are both a Screen; nothing after "Add a screen" treats them differently, except that a camera line may end only on a local one. Built: finding displays, a window on one, Split, and screens kept per computer with "Open my screens" (PB9, AC1). Still to add: a name the GM types for each display, Identify (4.5), and full screen at one press where the browser allows it. Chrome's Window Management permission lets a window go full screen on a chosen display, but a window opened on another display still wants its own press (F) unless Chrome's fullscreen pop-ups are available, which I have not confirmed has left its trial. So one press per window stays the honest fallback.

## 5. One app underneath

This is what makes "dozens of screens" free in the end. Today there are two registries (GM views, and 11 player parts), two layout vocabularies and two screen editors (architecture review, second pass, 3.6). The three desks already read one declaration (`desks` on rail entries and controls, `shows(thing, desk)`). A station is the same idea for a seat: `shows(thing, seat)` reads the control's rung, the station and the dial. Then the players' page is the shell with a seat, a GM is the station Everything with the GM's knowledge, and a second "everything" screen is one more seat. The permission check has already made the kernel answer each read as its caller, which was the hard half.

It comes last (PV6) and is not needed for the dial, the postcard send or photographs.

## 6. What it reuses, and what is new

| Reused as it is | New |
|---|---|
| Lines, roles, screens, Everyone, hold, undo, drive (`board.ts`) | `Shown` carries a bookmark; `freedom` in place of `steer` |
| Bookmarks and postcards (`bookmark.ts`, `postcard.ts`) | `rung` on a declared control; `seat: live, still or gm` on a part |
| Controls that switch, the layout editor (AT13, PB13) | The dial on boxes and headings |
| Kits and palettes (AT14) | `sse.station/1`, five shipped; the role card's Station line |
| The one permission check and its `needs` (AC1) | The photograph fallback |
| The grand zoom's journey (`journey.ts`) | "Arrive by zoom" on a send; followers play it |
| `ViewControls`, the folded rail, the stepper (three desks) | The GM's hand on a selected screen; the players' rail at Roam |
| Screens on this computer, kept screens (PB9, AC1) | Typed names, Identify |
| The Reference "Parts" page and Orac's catalogue | The sheet |

## 7. Standing rules, checked

- **Knowledge never travels.** A card, a dial and a station hold no facts. Only the role's knowledge decides what is drawn, and a photograph is taken through it.
- **Hidden, not secret, unless sealed.** The dial and the station are presentation on the player's own machine. What keeps a secret is the kernel door and the sealed seat, as the permission work says.
- **The GM streams only data.** A photograph is one file, once.
- **Suggest, never refuse.** A screen that cannot go offers the one that can; a lens they lack falls to the nearest.
- **Nothing about players outside the Switchboard.** The dial, stations and the sheet all live there; the chart keeps its one Send.
- **Fill in the detail.** Choosing a station fills the role; pressing Send fills the card.
- **Players never hand-pilot.** Nothing on the dial flies a ship.

## 8. Packages

For "Build Run desk playbook and players' side", after what is in flight.

| Pkg | What |
|---|---|
| **PV1** | `Shown` carries the bookmark; the players' page opens its instrument for the live ones; the dial on boxes and headings with `freedom` on the wire; `rung` on controls with defaults; Theirs and Read only go |
| **PV2** | The `seat` declaration and its ledger; the photograph fallback; the "cannot go" row with its suggestion |
| **PV3** | Stations as data, five shipped; the Station line on the role card; Roam on the players' page (stepper and folded rail) |
| **PV4** | Arrive by zoom; the GM's hand on a selected screen; Identify and typed display names |
| **PV5** | The sheet; Orac's station target |
| **PV6** | One parts registry and the players' page as the shell with a seat (with whoever takes review item 3.6); stills become live one screen at a time |

## 9. Questions for Alex

1. **The dial, four stops (Watch, Look, Adjust, Roam), in place of Theirs and Read only**, with the per-control switches kept as the advanced layer? Recommended: yes. The four words are yours to change.
2. **A send is a postcard**: instrument, style, lens and camera travel with every send, so what you see is what they get? Recommended: yes.
3. **Photographs as the fallback**, so every screen can be sent now and each becomes live later? Recommended: yes.
4. **Stations as off-the-shelf pack data**, shipping Wall, Guest, Crew, Free rein and Everything now, with crew jobs as more rows when you un-hold that design? Recommended: yes.
5. **Two words.** The Switchboard already calls Bridge and Telescope "roles". Keep "role" for a place to send things, and call a crew job (pilot, navigator) a "station"? Recommended: yes. If you would rather keep "role" for crew jobs, the Switchboard's word should change instead; one word each.
6. **A new player role starts as Crew, at Adjust?** Recommended: yes. It is closest to what Theirs gives today.
7. **Arrive by zoom**: on by default for sends to Everyone and while driving, the short form unless held? Recommended: yes.
8. **The GM's hand on any screen**: selecting a screen box shows that screen's view controls on the board? Recommended: yes.
9. **Players keep what they were shown as postcards** (an album to go back to, from Look upward, a switch on the role)? Recommended: yes, after PV4.
10. **One app underneath (PV6)** as the direction, done last as a proper refactor and not a work-round? Recommended: yes.
11. **A second "everything" screen.** A second window on the GM's own computer works now. A co-GM on another machine needs the room to admit a second GM key, which is the permission thread's. Wanted for 4.0? Recommended: the second window now, the second machine later.
12. **Local displays**: add typed names and Identify, and accept one press per window for full screen where the browser insists? Recommended: yes.

## 9A. Answers, and the two words (9 Dec 2026)

Alex, 9 Dec 12:49 UTC: yes to every question but 5. On 5: "A role is a place to send things? Er... must be a better name".

What the words have to carry, and what is already taken:

- **(a) A place to send things**: Bridge, Telescope, Stream, Wall. It has a name, whose knowledge it shows, a look and a layout, and one or more screens. The Switchboard calls it a "role" today (about 240 mentions in `shell/src/run/`, words and code together); the code calls it a seat.
- **(b) What the person at a screen does**: Guest, Crew, Pilot, Navigator, the GM. This note called it a "station". Alex's own word for it on 6 Dec was "roles - like pilot... navigator".
- **Taken**: "station" is a space station ("Ships and stations" on the rail), so this note's "station" has to go whatever is chosen. "Ship role" is what a ship does (explorer, courier, trader; voyages design). "Desk", "screen", "line", "layout", "look", "audience" and "output" all mean something already.

Put to Alex, the first recommended:

1. **Channel and role.** A channel is the place to send things: "send to the Bridge channel", a screen is "on the Bridge channel". It is the word a video router uses, and it sits with On air, Signal lost and No carrier. A role is what the person does (Guest, Crew, Pilot, Everything), written "crew role" in full where it sits near "ship role". So "role" keeps the meaning Alex gave it, and only the Switchboard's word changes.
2. **Console and role.** "The Bridge console", "the Telescope console". Reads well for a player's set of screens; weaker for a wall television or a stream.
3. **Seat and role.** "Seat" is already the code's word and the tabletop's, so nothing is renamed underneath. Weaker where one seat is three screens, or a wall nobody sits at. It was dropped from the interface on 24 Nov for that reason.

Whichever is chosen is a change of words only: the code keeps `Seat`, and PV1 and PV2 show neither word.

## 10. Picking this up without the chat

Read the Playbook and Switchboard design first (`handover/design/SSE4-playbook-and-switchboard-design.md`); this note adds to its sections 4A, 5.3 and 7.3 and changes only 5.3 (Theirs and Read only become the dial). Then atlas design 11A (parts, controls, kits), the three desks design section 10 (the one declaration), and the permission package log (`handover/packages/AC1-one-permission-check.md`, on its branch until merged). The crew-roles design is held (project memory `sse4-player-roles-design`); this note leaves it a slot and designs none of it. PV is a code only, never shown in the product.
