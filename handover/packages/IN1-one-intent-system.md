# IN1: one intent system, in the kernel

Thread "Build one permission check" (after AC1, PR 1052). Coordinator, 7 Dec: keep the kernel's intent system; an
intent is a command sent through the logged write door and judged there (allow, ask the GM, refuse); `decide()` and
`intentToRequest` leave TypeScript. Built only what does not hang on the open drive-API questions.

## What changed

- **One rule, one translation, in the kernel.** `crates/sse-trigger/src/intents.rs` now declares every kind the screens
  send (`set_values`, `withdraw`, `restore`, `rename`, `set_naming`, `adopt`, `write` joined the built-ins), checks them
  as `checkIntent` does, and translates them (`to_request`). `seat.ts decide` and `intent.ts intentToRequest` are gone,
  and so is the TypeScript copy of the gates (`generated/intent-gates.ts`): nothing on a screen judges any more.
- **Screens ask the kernel.** `Session.send` asks `send_intent` with `check_only` (`Session.judge`), then applies through
  `send_intent`; the kernel carries the intent out with its own request. A logged change from the GM's machine is
  replayed as the GM's (`replay` around `send_intent` as seat `gm`), never re-judged. Only the pack stack is still
  loaded by the session (`stackFor`), because the session holds the stack; the kernel decides it first
  (`applied_by: "session"`).
- **Who is judged.** `set_caller` takes the seat's `rules` (`may_send`, `auto_approve`); a player's kernel judges its own
  seat by them and cannot widen them. The GM's machine judges a player's request by naming the seat it bound that
  screen to (`send_intent.for_seat`, refused from anyone but the GM). The room (`GmHost`) and a player's screen
  (`PlayerReplica`) ask their kernel; a sealed screen has no kernel, so it checks the intent is well formed and the GM's
  machine judges it.
- **`write` carries only a shared write.** The kernel refuses a `write` intent whose op reads or is a door op itself
  (`send_intent`, `intent_decide`, `set_caller`, `replay`).
- **Program commands** are logged `program:<seat>` (ship roles design 4.12, agreed with "Design ship roles and
  autopilot"): replay applies them as recorded and never ticks the program again. A program seat's `auto_approve`
  scope is its `acts_for` (its own construct).
- `send_intent` lost the op table's `gm` flag (it is a seat command; `needs = "seat"` says so).

## Fault found and fixed

The kernel's translation rounded `at_yr` to whole years (`floor(yr + 0.5) * YEAR_S`), the screens' kept the fraction to
the second. An intent judged on one machine and translated on the other would have landed half a year apart. The
kernel now uses the screens' rule (`years_to_seconds`) and an exact `at_s` written out wins; the old kernel test that
encoded whole years (2.5 years = 3) is corrected.

## Goldens

One core golden line: the kernel's `intents_listed` answer now lists the seven kinds above. No other line moves.

## Tests (each seen red without its fix)

- `sse-kernel tests::the_one_intent_door`: a `write` of a read or door op is refused; a player's kernel judges its own
  seat by its rules; a player cannot name `for_seat`, send as another seat, or widen its rules.
- `sse-trigger every_screen_kind_becomes_its_kernel_request`: the SV fixture's changes become its requests exactly;
  names, a paste, a cut and the campaign's now at a cosmic date.
- `ui-contract intent-parity.test.ts`: the shared decide cases go through a real `Session.judge` (the screen's answer is
  the kernel's); a player's kernel judges only itself and a forged seat is refused.
- seats, paste, names, known, sky-clock and shell tests now ask the kernel instead of the removed copies.

## Left for later

- `sees_as` (a short ordered list of audiences, best view wins) for "Works from" lands with anonymous disclosure.
- Narrowed callers (on behalf of, allow-list, cost ceiling) and one `judge(caller, command, args)` wait on the
  drive-API answers.
