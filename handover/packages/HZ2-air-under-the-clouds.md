# HZ2: the air under the clouds

26 Dec 2026, after HZ1. From the ground Venus's sky was plain grey: the first True pictures on the PC showed it.

## Cause

The cloud deck (`gpu-weather.ts`) was drawn over the finished sky as if nothing lay in front of it, and the ground under
it was lit by the cloud's own white light. The air below the clouds, forty kilometres and most of 92 bars on Venus, did
nothing to either.

## Fix

`airUnderDeck` (`ground-weather.ts`) works out, for any world's own gas, haze and deck height, the light under the deck:
what comes out of its underside, what reaches the ground, what the air there glows with, and for each look upwards how
much of the cloud still shows. The light goes back and forth between the air and the deck. The picture, the camera's
meter, the drops, wet ground and a craft's windows all read it. No world is named.

## Checked

- Light on the ground against a photon count at depths of 0.2, 2 and 8: within 8%. The sky summed over the hemisphere
  gives the ground's light within 12%.
- Venus: an orange sky with the cloud itself hidden, as Venera 13's colour pictures show (Pieters et al. 1986: the
  orange is the light's, not the rock's). Under rain cloud a kilometre up on Earth the ground's light moves by under 3%.

## Left

- Titan's khaki from orbit is not this: no cloud deck is in that picture, only the haze's own colour.
- Sulphur dioxide and sulphur vapour have no visible bands on the data sheet, so Venus keeps a little more blue than
  she should.
