// The ship's own two-colour display for a whole flight (RG2): the climb, the cruise, an orbit and the way between the stars.
export { default as ClimbDisplay } from "./ClimbDisplay.svelte";
export { default as CruiseDisplay } from "./CruiseDisplay.svelte";
export { default as DeepDisplay } from "./DeepDisplay.svelte";
export { climbOf, climbFrame, climbLens, type Climb } from "./climb.ts";
export { GREEN_AND_RED, type DisplayInks } from "./inks.ts";
