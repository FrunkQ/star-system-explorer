// The alpha note (Alex, 24 Nov 2026): SSE4 is a preview; anyone who wants to use Star System Explorer for real today
// goes to version 3. One address for the start sheet and the players' page.
export const V3_URL = "https://starsystemx.com/";

// How SSE4 is made, by the copyright line (Alex, 24 Nov 2026: "the joke is kinda the point... YES this IS VIBE CODED...
// but that does not mean it is slop"; a placeholder he will fine tune). The support links show only once each has its real address here; none is guessed.
export const MADE_LINE = "Yes, this is vibe-coded, by FrunkQ & Fable/Opus. If it is carefully researched, architected and designed, is it slop?";
/** Asked of anyone filming SSE4, never a term of the licence (Alex, 23 Dec 2026). The README says the same. */
export const VIDEO_CREDIT = 'Free to use in videos, streams and teaching. Please credit "Made with Star System Explorer, starsystemx.com" in your end titles or description.';
/** Said beside it: the pack follows the fair use policy of Mongoose Publishing (packs/traveller/LICENCE.md). */
export const VIDEO_EXCEPTION = "The Traveller pack is the exception: its data is for non-commercial use only (CC BY-NC 4.0).";
export const SUPPORT_LINKS: readonly { label: string; href: string }[] = [
  { label: "Patreon", href: "" },
  { label: "Ko-fi", href: "" },
  // The invite SSE3 already shows (About, the new starmap screen); last, after Help and Report (feedback loop FB1).
  { label: "Discord", href: "https://discord.gg/UAEq4zzjD8" },
].filter((l) => l.href !== "");
