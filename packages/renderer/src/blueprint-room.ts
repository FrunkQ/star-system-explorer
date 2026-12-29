// The sizes of the blueprint a build stands in: how far its walls stand off and how tall its lettering is, metres. A
// build ten metres or more across keeps a margin and a letter height it can never go under; a smaller one has them in
// proportion, so half a metre of probe has a drawing of its own size and not the lettering of a lander.

export interface RoomSizes {
  /** Past the build's nose and stern, to the end walls. */
  pad: number;
  /** From the build's middle line to the side walls, the floor and the top. */
  half: number;
  /** The lettering's height. */
  letter: number;
  /** How far a drawing, a line or a letter stands off its wall, as a share of what a large build has. */
  off: number;
}

/** For a build `len` long, `hy` across and `hz` high. */
export function roomSizes(len: number, hy: number, hz: number): RoomSizes {
  const small = Math.min(1, Math.max(len, hy, hz) / 10);
  return { pad: Math.max(2 * small, len * 0.2), half: Math.max(hy, hz) / 2 + Math.max(2 * small, len * 0.22), letter: Math.max(0.6 * small, len * 0.036), off: small };
}
