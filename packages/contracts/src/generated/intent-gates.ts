// This file was generated from the kernel's intent gates (GATES, crates/sse-trigger/src/intents.rs). Do not edit it.
// What a player seat's ask of each built-in kind meets: "seat" applies under its auto-approve, "ask" goes to the GM,
// "gm" is refused with its reason. The GM's own seat applies every kind it may send.

export const INTENT_GATES = {
  set_value: { gate: "seat", why: "" },
  add_note: { gate: "seat", why: "" },
  adopt_physics: { gate: "ask", why: "" },
  stack_packs: { gate: "ask", why: "" },
  scan_toggle: { gate: "ask", why: "" },
  grant: { gate: "ask", why: "" },
  set_values: { gate: "ask", why: "" },
  withdraw: { gate: "ask", why: "" },
  restore: { gate: "ask", why: "" },
  rename: { gate: "ask", why: "" },
  set_naming: { gate: "ask", why: "" },
  set_campaign_now: { gate: "ask", why: "" },
  set_known: { gate: "gm", why: "what players know is set by the game master" },
  undo_known: { gate: "gm", why: "what players know is set by the game master" },
  adopt: { gate: "gm", why: "only the game master adds systems to the universe" },
  write: { gate: "gm", why: "the game master writes the shared universe; seats ask" },
} as const;

/** Fields of set_value only the GM sets (prefixes end in "*"). */
export const GM_FIELDS: readonly string[] = ["observe", "observe.*"];
