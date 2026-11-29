# CM14g: fit-out part 2, weapons

Builder thread, 29 Nov 2026. Follows CM14f (the Fit out tab).

## What it does
- Two weapon parts in the base palette, kind `weapon` (new in ui-contract `PartKind`, listed under Weapons), each carrying `weapon`, what it sends in the kernel's own terms (ui-contract `RangeWeapon`, sse_sense::reach):
  - laser turret: a 1 MW beam on the neodymium line (1.064 um) from a 1 m mirror at 30%;
  - coilgun: a 1 kg slug at 3 km/s with a 0.01 m2 face.
  The figures are set for play (register F-CM14g-weapon-target); the rings are the kernel's physics. No masses: none is cited, so a build with a weapon says "needs part masses".
- Drawn as a mount on the hull and a barrel along the ship; a beam's barrel ends in its mirror (`builder-shapes.ts`).
- The Fit out tab lists each weapon with its rings from `effect_at_range` (in range, marginal, even odds where the target can dodge) and its power draw, read against a ship the build's size and push under 3 mm of aluminium (palette `weapon_target`). Pure aluminium is the skin because the sheet gives it every heat the burn-through block needs; the tank wall alloy has only strength and density.
- Ship width (`buildTotals` across) counts a part standing out at a side port (PR 764's turned bodies) to the rim of its far end.

## Checks
Renderer: across for a habitat at a node's side port is 2 hypot(9, 2) m; it read 14 m before the fix. ui-contract parts list groups gain Weapons. Browser test (desk and phone): a laser turret clipped on the can's hull reads "in range out to" from the kernel. Pictures: `sse4/handover-screens/CM14g-screens/fit-out-weapons-desk.png` (the 1 MW laser in range to 26.3 km, marginal to 52.6 km, drawing 3.33 MW).

## Next
Weapon and fitting masses when cited; a built ship's weapons drawing their rings on the chart (the range ring layer exists, RK12); the target read from a real ship on the chart.
