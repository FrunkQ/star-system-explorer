# Licence of the Traveller pack

The Traveller pack's data is licensed under the Creative Commons Attribution-NonCommercial 4.0 International
licence (CC BY-NC 4.0, https://creativecommons.org/licenses/by-nc/4.0/), crediting Alex (FrunkQ) and Star System
Explorer. It is free, unofficial fan work: it may not be sold, and it is never a paid pack.

The pack's data is in three places, and this licence covers all of it:

- `packs/traveller/pack.json`, the pack itself;
- the tables, names and figures written out as literals in `scripts/build-traveller-pack.py`, which writes the pack;
- `scripts/traveller-tags.json`, the tags the generator reads.

The program code of `scripts/build-traveller-pack.py` (its functions and logic, as opposed to the data it holds)
stays under Apache-2.0, like the rest of the repository. These are the only parts of the repository under a
non-commercial licence.

Why: Mongoose Publishing's Traveller Fair Use Policy (2025) allows fan work for personal, non-commercial use and
asks it to carry Mongoose's notice. The pack carries that notice word for word in `provides.other.notice`, and the
Packs screen shows it:

> The Traveller, 2300AD, Twilight: 2000 and Dark Conspiracy games in all forms are owned by Mongoose Publishing.
> Copyright 1977 - 2025 Mongoose Publishing. Traveller is a registered trademark of Mongoose Publishing. Mongoose
> Publishing permits web sites and fanzines for this game, provided it contains this notice, that Mongoose
> Publishing is notified, and subject to a withdrawal of permission on 90 days notice. The contents of this site
> are for personal, non-commercial use only. Any use of Mongoose Publishing's copyrighted material or trademarks
> anywhere on this web site and its files should not be viewed as a challenge to those copyrights or trademarks.
> In addition, any program/articles/file on this site cannot be republished or distributed without the consent
> of the author who contributed it.

Source: https://www.mongoosepublishing.com/pages/traveller-licensing

## Credits

- Task difficulty, skills, the ship weapons' tech levels, optimum bands and damage, and the world creation
  numbers: the Cepheus Engine System Reference Document (Samardan Press), used under the Open Game License
  version 1.0a. Numbers and names only, no rules text. The licence text, its copyright notice and the
  designation of Open Game Content are in `OGL-1.0a.txt` beside this file. https://www.orffenspace.com/cepheus-srd/
- The idea of an extended world profile beside the UWP (code sheet `traveller.extended`): Roy Martin's
  TravellerSystemGenerator (GPL-3.0), https://github.com/rtrm/TravellerSystemGenerator. Ideas only: no code or
  tables from it are used, and every figure here is read off SSE4's own physics.

## Setting names

The pack carries one piece of official setting material: the Imperial calendar's name, its year count from 1105,
the day named Holiday and the week day names (Wonday to Senday). These are names only, so a campaign can date
events the way a Traveller table does. It carries no official maps, worlds, histories, characters or text.
