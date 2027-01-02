// Everything the app asks of anything outside this device (OF1; Alex, 2 Jan 2027: "It proves to them that there is no
// server and I'm collecting no information"). Shown word for word under This device, so it must stay true: a new request
// to anywhere else gets its line here in the same change. outside.test.ts holds every address in the app's code to this
// list, and tests/ui/offline.e2e.mjs opens the app and sees that it asks nobody else.
export interface Outside {
  id: string;
  /** Who is asked. */
  who: string;
  /** What makes it happen. */
  when: string;
  /** What goes, and why. */
  what: string;
  /** Host names this line answers for. */
  hosts: string[];
}

/** Happens without a press. */
export const UNASKED: readonly Outside[] = [
  {
    id: "site",
    who: "The site the app comes from",
    when: "Each time you open it. Once the app is kept on this device, only the browser's own look for a newer version is left, and with no connection that is skipped.",
    what: "The app's own files. Cloudflare serves them and, like any web host, sees your address and which file was asked for. Nothing of yours is in the request.",
    hosts: ["v4.starsystemx.com", "starsystemx.com"],
  },
];

/** Happens only when the person does the thing named. */
export const ASKED: readonly Outside[] = [
  {
    id: "explorers",
    who: "Explorers, our store",
    when: "You look at its packs here, open something from it, add a pack or open a campaign that needs a pack this device does not have, or publish.",
    what: "The names of the packs wanted. Publishing sends what you chose to publish, under your Explorers account. Explorers counts downloads, not who made them.",
    hosts: ["explorers.starsystemx.com"],
  },
  {
    id: "players",
    who: "Our relay for players' screens",
    when: "You press Share with players, or open a player's link.",
    what: "Everything the players' screens show, passed from your screen to theirs through a server of ours, for as long as you share. It keeps no campaign: only a scrambled key for each screen, for a week.",
    hosts: ["v4.starsystemx.com"],
  },
  {
    id: "reports",
    who: "GitHub, and Explorers if you connected it",
    when: "You open Report a problem, send a report, or tick the box there that looks for replies each time the app opens.",
    what: "Reading known problems and replies sends the codes of your own reports. A report sends the words and details you see before you send it, and goes on GitHub for anyone to read.",
    hosts: ["api.github.com", "github.com"],
  },
  {
    id: "agents",
    who: "The AI provider you chose",
    when: "You set one up under Ask, and then ask it something.",
    what: "Your question, the facts it needs to answer, and your own key. It goes straight from here to them, never through us. With LM Studio or Ollama it stays on this computer.",
    hosts: ["openrouter.ai", "localhost"],
  },
  {
    id: "sectors",
    who: "The Traveller Map, through our site",
    when: "You press Fetch on the Traveller sector screen.",
    what: "The sector's name.",
    hosts: ["travellermap.com"],
  },
  {
    id: "addresses",
    who: "Any web address you put on a screen",
    when: "You give a player's screen a picture or a page by its web address, or a campaign or pack you opened did.",
    what: "That site sees the screen ask for it, as with any web page.",
    hosts: [],
  },
  {
    id: "links",
    who: "Any link you press",
    when: "You press it.",
    what: "It opens in your browser as a page of its own.",
    hosts: ["discord.gg", "convert.starsystemx.com", "www.wikidata.org"],
  },
];
