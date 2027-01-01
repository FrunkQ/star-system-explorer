#!/usr/bin/env node
// A film's soundtrack in one step, for any film script: any craft, any world, any camera (docs/film-sound.md). The script
// asks the page what is heard at each picture; the same code the app plays through makes the sound afterwards. Nothing is
// placed by hand.
//
//   const sound = new FilmSound(page);
//   await sound.take(second_of_the_film);              // after each picture
//   sound.save("DIR/film", length_s, "DIR/film.mp4");  // film.heard.json, film.wav, and laid on the video
//
// Made again from what was kept, after the sound code has changed, with no filming:
//   node scripts/trailer/film-sound.mjs DIR/film.heard.json [--video DIR/film.mp4] [--ffmpeg PATH]
import { execFileSync } from "node:child_process";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { soundtrack, wavFile } from "../../packages/sound/src/film-sound.ts";

/** AAC gives a crackle back up to 1.5 dB taller than it was: turned down by that, nothing clips. */
const ROOM_FOR_AAC = "volume=-2.3dB,apad"; // and padded, so that -shortest ends the sound with the picture and never cuts the picture

export class FilmSound {
  constructor(page) {
    this.page = page;
    this.pictures = [];
  }
  /** Keep what is heard at this picture. */
  async take(film_s) {
    const got = await this.page.evaluate((first) => {
      const g = globalThis;
      const h = g.sseHeard?.() ?? null;
      const place = JSON.stringify(h?.place ?? null);
      const changed = first || place !== g.sseHeardPlace;
      g.sseHeardPlace = place;
      return { ...(changed ? { place: h?.place ?? null } : {}), ...(h ? { now: h.now } : {}) };
    }, !this.pictures.length);
    this.pictures.push({ film_s, ...got });
  }
  /** Write NAME.heard.json and NAME.wav, and lay the sound on a video if there is one. */
  save(name, length_s, video, ffmpeg = "ffmpeg") {
    writeFileSync(`${name}.heard.json`, JSON.stringify({ length_s, pictures: this.pictures }));
    return makeSound(`${name}.heard.json`, video, ffmpeg);
  }
}

export function makeSound(heard, video, ffmpeg = "ffmpeg") {
  const { length_s, pictures } = JSON.parse(readFileSync(heard, "utf8"));
  const wav = heard.replace(/\.heard\.json$/, "") + ".wav";
  writeFileSync(wav, wavFile(soundtrack(pictures, length_s)));
  if (video) {
    const out = video.replace(/(\.\w+)$/, ".sound$1");
    execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-i", video, "-i", wav, "-map", "0:v", "-map", "1:a", "-af", ROOM_FOR_AAC, "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", out]);
    renameSync(out, video);
  }
  return wav;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [heard, ...rest] = process.argv.slice(2);
  const arg = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : undefined);
  if (!heard) throw new Error("which .heard.json?");
  console.log(makeSound(heard, arg("--video"), arg("--ffmpeg")));
}
