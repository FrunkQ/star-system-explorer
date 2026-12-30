// The credits the "Use it in your work" page gives to copy, and the terms it passes on (US2). Asked for, never required.
export const CREDIT_LINES = [
  { id: "video", label: "Video description", text: "Space scenes made with Star System Explorer, free at https://starsystemx.com" },
  { id: "screen", label: "Line on screen", text: "Made with Star System Explorer, starsystemx.com" },
  { id: "end", label: "End credit", text: "Space visuals created with Star System Explorer by FrunkQ, starsystemx.com" },
] as const;

export const PASS_ON = [
  { what: "Real spacecraft and rockets", do: "Add: “Spacecraft data: GCAT, Jonathan C. McDowell, CC BY 4.0”" },
  { what: "A pack from the store", do: "Credit its maker, and follow the licence on its page." },
  { what: "The Traveller pack", do: "Not for paid work. Include the notice from the pack." },
  { what: "Fan packs", do: "The names and stories belong to their owners. Ask them before paid work." },
  { what: "The Solar System's real ground", do: "Nothing to add. The height maps are public domain." },
] as const;
