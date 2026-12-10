# EX5: an Expanse ship from idea to a shared pack, through the app's own doors

Thread "Build an Expanse fan pack", 9 Dec 2026. Asked for by Alex (9 Dec 11:58 UTC): "Lets build expanse stuff 'in
the ship yard' using the new 'api cntrol layer' if possible. For full end to end testing - from idea to pushing a
pack to teh store to share. Wanna make sure a user can actually do that".

## What it adds

`packages/ui-contract/test/expanse-yard-e2e.test.ts`: one Expanse frigate (the Tachi) made the way a user would
make it, in ten steps, through the doors the app's screens use: Session, the kernel's ops, and the store's pack
check. Where a step has no door, the test does that step by hand and records it with `noDoor(...)`. The test ends by
checking the whole list of gaps, so a step that gains a door must drop off the list in the same change.

1. Add the Expanse fan pack to a campaign (`Session.open` on the base packs plus the bundled pack).
2. Idea: no door.
3. Build: no door (the test writes the recipe the builder would hold).
4. What she can do: `Session.shipSums({build})` gives about 12 g and about 500 t dry, with no gaps.
5. The parts' verdicts: raw `check_set` (no Session door).
6. Keep as a design: `Session.keepDesign`, then `Session.designs`.
7. Make a pack: no door (the test builds the manifest by hand).
8. The store's checks: `checkPack` and `listingOf` (pack-check.ts, the same rules as the store's reader), and raw `pack_fingerprint`.
9. Push: no door. Nothing is sent from a test.
10. Share: a second kernel loads the pack over the Expanse pack and sums the same ship (raw `ship_sums {design}`).

Checked by hand: the store's own reader (Explorers `src/lib/v4/read.ts` `readV4`, main c4ab508) accepts both
the Expanse pack and the made pack. The made pack's listing reads "The Tachi, built in the yard", requires
`fan.expanse-sol ^0.2.0`, and provides 1 design. Set `SSE_E2E_PACK_OUT` to keep the made pack for this check.

## The gaps, with general fixes and owners

| Step | Gap | General fix | Owner |
|---|---|---|---|
| Idea | The broker's "carry what from here to there" sentence (`drawUp`, renderer ship-broker.ts) is screen code | A Shipyard command `broker {job}` that gives the draft recipe | Yard, YD21 |
| Build | Opening a ship, clipping, sizing, removing, painting, crew, shield and fittings all live in `ShipBuilder.svelte` state | One Shipyard command table in DR3a's shape (id, words, typed arguments, why-not, run), shared by the builder's buttons and `drive()` | Yard, YD21 (agreed 9 Dec) |
| Build | The builder's palette is a fetch of `packs/base-parts.json`, not the stack in force, so a pack's parts (`fan.expanse.*`) are never offered, even though `ship_sums` sums them | Read the palette from the loaded stack (the settings door), the base pack as the floor | Yard, with YD3; raised with the coordinator as an early fix |
| Check | Session has no `checkPart`, `checkSet` or `packFingerprint`, so the verdicts reach no screen | Session wrappers for `checkPart` and `checkSet` (in YD19); `packFingerprint` too | Yard (YD19); settings door (fingerprint) |
| Bench | No door keeps an `sse.part/1` in the campaign: parts arrive only in a pack file | The bench, keeping parts in the campaign pack | Yard, YD2 |
| Pack | Nothing turns kept designs and parts into a pack. Campaign design ids (`tachi`) need the maker's segment, and the packs their parts come from must be named, not copied | The push walker: one table of what each key rests on, renaming ids under the maker's segment | Push to the store, PS1 to PS7 |
| Push | The app cannot sign in or upload. The store's `/api/v4/upload` is same-origin, its web form only | Device pairing token and an app upload route, as designed | Push to the store (its questions are with Alex) |
| Share | `Session.shipSums` takes no `design` id, though the kernel's `ship_sums` does | Add `design` to `ShipSumsAsk` | Ship sums owner |

Smaller finding: the store reports the Expanse pack as `fictional: false`. The manifest's `fictional` means the pack
invents physics, so everything downstream is labelled fictional. Setting it here would mislabel all of Sol. A pack
that carries Fictional parts has no listing mark, so a shopper cannot see that the drive is invented. Suggested
fix: the store listing reads the part verdicts that `check_set` gives. Passed to the push design.

## Gates

- `node --test packages/ui-contract/test/expanse-yard-e2e.test.ts` passes. It needs the built kernel (`scripts/build-wasm.sh`), like the other kernel-backed UI tests.
- Seen red: with the drive's part id changed to one off the palette, the sums gap `not_on_palette` failed step 4.
- No golden moved. No screen changed.

## Update 9 Dec (with RO2)
Three gaps closed and dropped from the test's list: the builder's palette lays the stacked packs' parts over the base (PR 1117, the test checks the Epstein drive is offered); the pack is made by the push walker (`planPush` with `make`, PR 1119: the Expanse pack named as a need, the design renamed under the maker); the push goes through the app's own `sendPush` to a stand-in store (nothing leaves a test). Four remain: the broker's sentence, builder commands (YD21), Session checkPart/checkSet (YD19, PR 1120), Session shipSums by pack design id.
