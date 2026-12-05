# FC5 part 2 and FC6: roll, Frame these, Follow and Fly (5 Dec 2026)

Track FC (`handover/status/free-camera.md`, section "FC5 part 2 and FC6"); design
`handover/design/SSE4-free-camera-design.md` sections 4.2 and 4.4. Builder thread "Build the free camera for Explore".

- Renderer: `Camera.roll` and `basis(eye, look, roll)` in `frames.ts`; both drawing paths read the one basis.
- ui-contract: `setSphere`, `shotForSet` (`framing.ts`); `upOfRoll`, `rollFor`, `rollWords`, `flySpeed`,
  `FLY_SHARE_PER_S`, `FLY_FAST`, `FLY_KEEP_OUT` (`free-camera.ts`); `ViewModule.controlsFor` was PR 993's.
- System 3D: roll state on the camera and the record's `up`; Level the horizon; the Frame these panel; Follow; the
  Fly move, its keys (kept from the shell's while flying) and the stick.
- System chart: the record keeps `up` from a rolled camera and hands it back on a bookmark's aim.
- Postcards: a star's card re-looks with the star's controls.
- Goldens: none changed (presentation only, never in the state hash).
