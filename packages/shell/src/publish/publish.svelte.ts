// The "Publish to Explorers" sheet's state (push to the store, PS4; design section 10). One sheet from any pick: a
// campaign, a whole pack (`pack:<id>`), or things (`designs/<id>`, `palette/parts/<id>`...). Every step is a screen
// command (screen-commands.ts `publish*`), so a person, a test, Orac or a guided walk drives it the same way; this
// class holds what the sheet shows and does the work each command asks. Nothing goes to the store until `send`.
import {
  CAMPAIGN_DESIGNS,
  DEFAULT_LICENCE,
  allowedLicences,
  campaignFile,
  connection,
  keepConnection,
  licenceOf,
  listingUrl,
  packFile,
  placeOf,
  planWords,
  pollPairing,
  pushSlug,
  releasePush,
  sendPush,
  startPairing,
  statedFigures,
  builtOnOf,
  type CampaignSave,
  type Connected,
  type Left,
  type PackDoc,
  type Pairing,
  type PushFile,
  type PushMake,
  type PushPlace,
  type PushPlanned,
  type ViewSession,
  type BuiltOn,
  PUBLISH_FIELDS,
  type StoreAnswer,
  lookOfView,
  picturesForPush,
  SCREENS,
  type Asset,
  type Holds,
  type PictureChoice,
  type PictureLook,
  type Screen,
  type Sketch,
  homeOfPick,
  copiedFrom,
  homesAfter,
  nextVersion,
  type PushHome,
} from "../../../ui-contract/src/index.ts";
import { fitCanvas, shrinkPicture } from "./pictures.ts";

export type PublishField = (typeof PUBLISH_FIELDS)[number];

export interface PublishHost {
  session: () => ViewSession | null;
  /** The campaign as it is now (full events), for a campaign push. */
  save: () => Promise<CampaignSave | null>;
  /** The save as a downloaded file carries it (free packs whole, pictures inline). */
  fileSave: (s: CampaignSave) => Promise<CampaignSave>;
  /** Whether an open pack came from Explorers. */
  fromStore: (doc: PackDoc) => boolean;
  /** Offer bytes as a download. */
  offer: (bytes: Uint8Array, name: string) => void;
  appVersion?: string;
  /** The campaign's postcards (the one camera's pictures), and one drawn at full size by its own still. */
  postcards?: () => { id: string; name: string; style?: string; stamp?: string }[];
  drawPostcard?: (id: string) => Promise<HTMLCanvasElement | string>;
  /** Take a postcard of the view as it is now ("Take a postcard", the only picture action); its id, or why not. */
  takePostcard?: () => string | { id: string };
  /** What the campaign holds, and its system as a sketch, for the store's card and Diagram cover. */
  holds?: () => Promise<Holds>;
  sketch?: () => Sketch | null;
  /** The campaign's own pictures (photos taken in the app, uploaded art), the gallery's first source. */
  pictures?: () => Promise<Asset[]>;
  /** Keep a picture the maker added as the campaign's art (one store for pictures); its asset id, or why not. */
  keepPicture?: (blob: Blob, name: string) => Promise<Asset | string>;
  /** Where the campaign's things were published (PS3), and keeping them after a release. */
  homes?: () => PushHome[];
  keepHomes?: (h: PushHome[]) => void;
}

/** A gallery candidate as the sheet shows it. */
export interface GalleryItem {
  id: string;
  title: string;
  /** A small picture for the sheet (a postcard's stamp, a picture's object URL); null when it is drawn only once chosen. */
  url: string | null;
  look?: PictureLook;
}

type Status = { busy: string | null; note: string | null; problems: string[] };

export class PublishSheet {
  open = $state(false);
  /** What was picked: ["campaign"], ["pack:<id>"] or things. */
  pick = $state<string[]>([]);
  title = $state("");
  summary = $state("");
  /** The pack's name segment (`<handle>.<name>`). */
  name = $state("");
  version = $state("0.1.0");
  licence = $state(DEFAULT_LICENCE);
  handle = $state("");
  fan_setting = $state("");
  changes = $state("");
  ticks = $state<string[]>([]);
  /** Packs the person says are their own (a file pack of theirs, opened from disk). */
  mine = $state<string[]>([]);
  planned = $state<PushPlanned | null>(null);
  left = $state<Left[]>([]);
  files = $state<PushFile[]>([]);
  connected = $state<Connected | null>(connection());
  pairing = $state<Pairing | null>(null);
  answer = $state<StoreAnswer | null>(null);
  status = $state<Status>({ busy: null, note: null, problems: [] });
  /** The listing's pictures: postcards and the campaign's own, which are chosen, which is the cover ("" for the
   * store's diagram card), and the store's screen for each and for the card. */
  gallery = $state<GalleryItem[]>([]);
  chosen = $state<string[]>([]);
  cover = $state<string>("");
  screens = $state<Record<string, Screen>>({});
  /** The pack the picked things already live in, when they have one (PS3). */
  home = $state<{ pack: string; version: string } | null>(null);
  /** Packs the picked designs were copied from (PS6), credited in built_on. */
  copied = $state<BuiltOn[]>([]);
  pictureNotes = $state<string[]>([]);
  #choices: PictureChoice[] = [];
  #assets = new Map<string, Asset>();
  #urls: string[] = [];
  #bytes: { name: string; bytes: Uint8Array }[] = [];

  constructor(private host: PublishHost) {
    if (this.connected?.handle) this.handle = this.connected.handle;
  }

  get isCampaign(): boolean {
    return this.pick.length === 1 && this.pick[0] === "campaign";
  }

  /** The pack id it goes out as. */
  get packId(): string {
    return `${this.handle || "local"}.${pushSlug(this.name || this.title || "pack")}`;
  }

  /** The licences on offer, given what the work is built on (PS6), and why some are not. */
  get licences() {
    return allowedLicences(this.builtOn());
  }

  get words() {
    return this.planned ? planWords(this.planned.plan) : null;
  }

  /** The pack documents open now, each with its place. */
  #packs(): { pack: PackDoc; place: PushPlace }[] {
    const s = this.host.session();
    if (!s) return [];
    const st = s.stack();
    const docs = [...(st.campaign ? [st.campaign] : []), ...(st.added as PackDoc[])] as PackDoc[];
    return docs.map((d) => ({ pack: d, place: this.mine.includes(d.id) ? "mine" : placeOf(d.id, { explorers: this.host.fromStore(d), handle: this.handle || null }) }));
  }

  /** Every built-on entry the copied packs carry, and the packs the picked designs were copied from, merged (the list
   * only grows). */
  builtOn(): BuiltOn[] {
    const out: BuiltOn[] = [];
    for (const p of this.#packs()) for (const b of builtOnOf(p.pack)) if (!out.some((x) => x.pack === b.pack && x.version === b.version)) out.push(b);
    for (const b of this.copied) if (!out.some((x) => x.pack === b.pack && x.version === b.version)) out.push(b);
    return out;
  }

  /** Open the sheet on a pick, filled in. */
  async start(pick: string[]): Promise<string | void> {
    const next = pick.length ? pick : ["campaign"];
    // A new pick starts its own listing; the same pick again keeps what was typed.
    if (next.join(",") !== this.pick.join(",")) {
      this.title = "";
      this.name = "";
      this.summary = "";
      this.changes = "";
      this.version = "0.1.0";
      this.chosen = [];
      this.cover = "";
      this.screens = {};
      this.copied = [];
    }
    this.pick = next;
    this.answer = null;
    this.planned = null;
    this.files = [];
    this.status = { busy: null, note: null, problems: [] };
    this.connected = connection();
    if (this.connected?.handle && !this.handle) this.handle = this.connected.handle;
    const first = this.pick[0]!;
    const s = this.host.session();
    if (!this.title) {
      if (this.isCampaign) this.title = (await this.host.save())?.title ?? "My campaign";
      else if (first.startsWith("pack:")) this.title = (this.#packs().find((p) => p.pack.id === first.slice(5))?.pack as { about?: { title?: string } } | undefined)?.about?.title ?? first.slice(5).split(".").slice(1).join(" ");
      else this.title = first.slice(first.lastIndexOf("/") + 1).split(".").pop()!.replace(/-/g, " ");
    }
    // One home (PS3): things already published grow the pack they went out in, by a version.
    const home = this.isCampaign ? null : homeOfPick(this.host.homes?.() ?? [], this.pick);
    this.home = home;
    if (home) {
      const dot = home.pack.indexOf(".");
      if (!this.handle) this.handle = home.pack.slice(0, dot);
      this.name = home.pack.slice(dot + 1);
      this.version = nextVersion(home.version);
    }
    if (!this.name) this.name = pushSlug(this.title);
    if (first.startsWith("pack:") && this.version === "0.1.0") this.version = "1.0.0";
    this.open = true;
    if (!s) return this.#problem("The campaign is still opening: try again in a moment");
    return this.refresh();
  }

  /** Set a field, then plan again. */
  async set(field: PublishField, value: string): Promise<string | void> {
    if (field === "tick") this.ticks = [...new Set([...this.ticks, value])];
    else if (field === "untick") this.ticks = this.ticks.filter((t) => t !== value);
    else if (field === "mine") this.mine = [...new Set([...this.mine, value])];
    else if (field === "picture") {
      if (!this.gallery.some((g) => g.id === value)) return `No picture ${value} on the sheet`;
      const why = await this.#ready(value);
      if (why) return this.#problem(why);
      this.chosen = [...new Set([...this.chosen, value])];
      return this.#pictures();
    } else if (field === "unpicture") {
      this.chosen = this.chosen.filter((c) => c !== value);
      if (this.cover === value) this.cover = "";
      return this.#pictures();
    } else if (field === "cover") {
      if (value !== "" && !this.gallery.some((g) => g.id === value)) return `No picture ${value} on the sheet`;
      if (value) {
        const why = await this.#ready(value);
        if (why) return this.#problem(why);
        this.chosen = [...new Set([value, ...this.chosen])];
      }
      this.cover = value;
      return this.#pictures();
    } else if (field === "screen") {
      // "<picture id or card>=<screen>", or with nothing after "=" for as taken.
      const eq = value.lastIndexOf("=");
      const id = eq < 0 ? value : value.slice(0, eq);
      const sc = eq < 0 ? "" : value.slice(eq + 1);
      if (id !== "card" && !this.gallery.some((g) => g.id === id)) return `No picture ${id} on the sheet`;
      if (sc && !(SCREENS as readonly string[]).includes(sc)) return `${sc} is not a screen: ${SCREENS.join(", ")}`;
      const next = { ...this.screens };
      if (sc) next[id] = sc as Screen;
      else delete next[id];
      this.screens = next;
      return this.#pictures();
    }
    else if (field === "licence") {
      if (!this.licences.allowed.some((l) => l.id === value)) return this.licences.refused ?? `${licenceOf(value).words} cannot be chosen: ${this.licences.why ?? "it is not on the list"}`;
      this.licence = value;
    } else this[field] = value;
    if (this.open) return this.refresh();
  }

  /** Work out the plan and the files that would go, as they are now. */
  async refresh(): Promise<string | void> {
    const s = this.host.session();
    if (!s) return this.#problem("The campaign is still opening: try again in a moment");
    this.status = { busy: "Working out what goes", note: null, problems: [] };
    const allowed = this.licences;
    if (allowed.refused) {
      this.status = { busy: null, note: null, problems: [allowed.refused] };
      return allowed.refused;
    }
    if (!allowed.allowed.some((l) => l.id === this.licence)) this.licence = allowed.allowed[0]!.id;
    try {
      const why = this.isCampaign ? await this.#campaign() : await this.#pack(s);
      await this.#gallery();
      return why;
    } finally {
      this.status = { ...this.status, busy: null };
    }
  }

  async #campaign(): Promise<string | void> {
    const save = await this.host.save();
    if (!save) return this.#problem("The campaign could not be read to send it");
    const full = await this.host.fileSave(save);
    // Packs from a file that are not the person's own stay: nobody else could fetch them (design section 4).
    const packs = this.#packs();
    const added = (full.stack?.added ?? []).filter((p) => {
      const id = (p as { id?: string }).id ?? "";
      const place = packs.find((x) => x.pack.id === id)?.place ?? placeOf(id, { handle: this.handle || null });
      return place !== "file";
    });
    const stays = (full.stack?.added ?? []).length - added.length;
    const withStack: CampaignSave = full.stack ? { ...full, stack: { ...full.stack, added } } : full;
    const holds = (await this.host.holds?.().catch(() => ({}))) ?? {};
    const sketch = this.host.sketch?.() ?? null;
    const c = await campaignFile(withStack, { ticks: this.ticks, licence: this.licence, built_on: this.builtOn(), title: this.title, holds, sketch });
    this.files = [c.file];
    this.#bytes = [{ name: c.file.name, bytes: c.bytes }];
    this.left = [...c.left, ...(stays ? [{ path: "stack.added", why: `${stays} ${stays === 1 ? "pack" : "packs"} from a file stay: nobody else could fetch them` }] : [])];
    this.planned = null;
  }

  async #pack(s: ViewSession): Promise<string | void> {
    const packs = this.#packs().map((p) => ({ pack: $state.snapshot(p.pack), place: p.place }));
    const make: PushMake = {
      id: this.packId,
      version: this.version,
      title: this.title,
      ...(this.summary ? { summary: this.summary } : {}),
      licence: this.licence,
      ...(this.handle ? { maker: { name: this.handle, handle: this.handle } } : {}),
      ...(this.fan_setting ? { fan_setting: this.fan_setting } : {}),
      ...(this.changes ? { changes: this.changes } : {}),
      ...(this.builtOn().length ? { built_on: this.builtOn() } : {}),
    };
    let r = await s.planPush({ pick: [...this.pick], packs, make });
    if (!r.ok) return this.#problem(r.message);
    // The figures as published come from the pack as made, under its new ids; and a design copied from someone
    // else's pack credits that pack (PS6), which may narrow the licences on offer.
    const figures = r.planned.pack ? statedFigures(r.planned.pack) : {};
    const copied = r.planned.pack ? copiedFrom(r.planned.pack, this.#packs()) : [];
    this.copied = copied;
    if (Object.keys(figures).length || copied.length) {
      const built_on = this.builtOn();
      const allowed = allowedLicences(built_on);
      if (allowed.refused) return this.#problem(allowed.refused);
      if (!allowed.allowed.some((l) => l.id === this.licence)) this.licence = allowed.allowed[0]!.id;
      const again = await s.planPush({ pick: [...this.pick], packs, make: { ...make, licence: this.licence, ...(built_on.length ? { built_on } : {}), ...(Object.keys(figures).length ? { figures } : {}) } });
      if (again.ok) r = again;
    }
    this.planned = r.planned;
    if (!this.handle) this.status = { ...this.status, problems: ["Connect to Explorers, or type your Explorers handle, so the pack goes out under your own name"] };
    else if (r.planned.refused) this.status = { ...this.status, problems: [r.planned.refused] };
    if (!r.planned.pack) {
      this.files = [];
      return r.planned.refused ?? undefined;
    }
    const f = packFile(r.planned.pack, r.planned.fingerprint);
    this.files = [f.file];
    this.#bytes = [{ name: f.file.name, bytes: f.bytes }];
    this.left = f.left;
  }

  /** The pictures on offer: the campaign's postcards (the one camera, drawn at full size once chosen) and its own
   * photos and art. The cover is the store's card (its Diagram cover) unless one of these is chosen. */
  async #gallery(): Promise<void> {
    const items: GalleryItem[] = [];
    for (const p of this.host.postcards?.() ?? []) items.push({ id: `postcard:${p.id}`, title: p.name, url: p.stamp ?? null, look: lookOfView(p.style) });
    for (const u of this.#urls) URL.revokeObjectURL(u);
    this.#urls = [];
    const own = (await this.host.pictures?.().catch(() => [] as Asset[])) ?? [];
    for (const a of own) {
      if (!a.blob || !a.mime.startsWith("image/")) continue;
      const url = URL.createObjectURL(a.blob);
      this.#urls.push(url);
      items.push({ id: a.id, title: a.title ?? a.name ?? a.caption ?? a.id, url });
      this.#assets.set(a.id, a);
    }
    this.gallery = items;
    this.chosen = this.chosen.filter((id) => items.some((g) => g.id === id));
    if (this.cover && !this.chosen.includes(this.cover)) this.cover = "";
    this.#pictures();
  }

  /** A picture made ready to send (a postcard drawn, a photo shrunk), once; why not, in words. */
  async #ready(id: string): Promise<string | null> {
    if (this.#choices.some((c) => c.id === id)) return null;
    const item = this.gallery.find((g) => g.id === id);
    if (!item) return `No picture ${id} on the sheet`;
    if (id.startsWith("postcard:")) {
      if (!this.host.drawPostcard) return "Postcards cannot be drawn here";
      this.status = { ...this.status, busy: `Drawing ${item.title}` };
      try {
        const c = await this.host.drawPostcard(id.slice("postcard:".length));
        if (typeof c === "string") return `${item.title}: ${c}`;
        const p = await fitCanvas(c);
        if (!p) return `${item.title} could not be made small enough`;
        this.#choices.push({ id, title: item.title, picture: { ...p, ...(item.look ? { look: item.look } : {}) } });
        // Once drawn, the sheet shows it.
        const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(p.base64), (ch) => ch.charCodeAt(0))], { type: p.mime }));
        this.#urls.push(url);
        this.gallery = this.gallery.map((g) => (g.id === id ? { ...g, url } : g));
      } finally {
        this.status = { ...this.status, busy: null };
      }
      return null;
    }
    const a = this.#assets.get(id);
    if (!a?.blob) return `${item.title} has no picture to send`;
    const p = await shrinkPicture(a.blob);
    if (!p) return `${item.title} could not be read as a picture`;
    this.#choices.push({ id, title: item.title, picture: { base64: p.base64, mime: p.mime, ...(a.caption ? { caption: a.caption } : {}) } });
    return null;
  }

  /** Take a postcard of the view as it is now and choose it (the maker framed it, in True or Wireframe). */
  async shoot(): Promise<string | void> {
    if (!this.host.takePostcard) return "Postcards cannot be taken here";
    const r = this.host.takePostcard();
    if (typeof r === "string") return this.#problem(r);
    await this.#gallery();
    return this.set("picture", `postcard:${r.id}`);
  }

  /** The pictures as they would be sent, each with its screen. */
  #sent(): ReturnType<typeof picturesForPush> {
    const choices = this.#choices.map((c) => (this.screens[c.id] ? { ...c, picture: { ...c.picture, screen: this.screens[c.id] } } : c));
    return picturesForPush(choices, this.chosen, this.cover || null);
  }

  /** What the pictures would be as sent now, and anything left out, in words. */
  #pictures(): void {
    this.pictureNotes = this.#sent().left;
  }

  get pictureWords(): string {
    const n = this.#sent().pictures.length;
    const cover = this.cover ? (this.gallery.find((g) => g.id === this.cover)?.title ?? this.cover) : "Explorers' own diagram card";
    return `${n} ${n === 1 ? "picture" : "pictures"}; cover: ${cover}`;
  }

  /** Add the maker's own pictures (files): kept as the campaign's art, so they travel with it too, then chosen. */
  async addPictures(files: readonly File[]): Promise<string | void> {
    if (!this.host.keepPicture) return "Pictures cannot be added here";
    const bad: string[] = [];
    const added: string[] = [];
    for (const f of files) {
      if (!f.type.startsWith("image/")) {
        bad.push(`${f.name} is not a picture`);
        continue;
      }
      const a = await this.host.keepPicture(f, f.name);
      if (typeof a === "string") bad.push(`${f.name}: ${a}`);
      else added.push(a.id);
    }
    await this.#gallery();
    for (const id of added) {
      const why = await this.#ready(id);
      if (why) bad.push(why);
      else this.chosen = [...new Set([...this.chosen, id])];
    }
    this.#pictures();
    if (bad.length) return this.#problem(bad.join("; "));
  }

  #problem(why: string): string {
    this.status = { busy: null, note: null, problems: [why] };
    return why;
  }

  /** Save the file instead: exactly what would have been sent. The web upload page takes it. */
  saveFile(): string | void {
    if (!this.#bytes.length) return this.status.problems[0] ?? "Nothing to save yet";
    for (const b of this.#bytes) this.host.offer(b.bytes, b.name);
    this.status = { ...this.status, note: `Saved ${this.#bytes.map((b) => b.name).join(" and ")}` };
  }

  /** Connect this device to Explorers: a short code to approve in the browser, then the token comes back once. */
  async connect(): Promise<string | void> {
    const st = await startPairing(fetch, this.host.appVersion);
    if (!st.ok) return this.#problem(st.why);
    this.pairing = st.pairing;
    this.status = { ...this.status, note: `Approve the code ${st.pairing.user_code} at ${st.pairing.verification_url}`, problems: [] };
    window.open(st.pairing.verification_url, "_blank", "noopener");
    const until = Date.now() + st.pairing.expires_in * 1000;
    let wait = Math.max(1, st.pairing.interval) * 1000;
    while (this.pairing && Date.now() < until) {
      await new Promise((r) => setTimeout(r, wait));
      const p = await pollPairing(st.pairing.device_code);
      if (p.status === "ready") {
        this.connected = p.connected;
        keepConnection(p.connected);
        if (p.connected.handle) this.handle = p.connected.handle;
        this.pairing = null;
        this.status = { ...this.status, note: `Connected${p.connected.handle ? ` as ${p.connected.handle}` : ""}` };
        if (this.open) await this.refresh();
        return;
      }
      if (p.status === "slow_down") wait += 1000;
      if (p.status === "expired" || p.status === "failed") break;
    }
    this.pairing = null;
    return this.#problem("The code was not approved in time: connect again");
  }

  /** Forget this device's connection. */
  disconnect(): void {
    keepConnection(null);
    this.connected = null;
  }

  /** Send the files to the store, staged privately; with `release` (the one press), public at once when the store finds nothing wrong. */
  async send(release: boolean): Promise<string | void> {
    if (!this.connected) return "Connect to Explorers first, or save the file instead";
    if (!this.files.length) return this.status.problems[0] ?? "Nothing to send yet";
    this.status = { busy: release ? "Publishing" : "Sending for a private look", note: null, problems: [] };
    const listing = { title: this.title, ...(this.summary ? { summary: this.summary } : {}), licence: this.licence, ...(this.fan_setting ? { fanSetting: this.fan_setting } : {}), ...(this.changes ? { whatChanged: this.changes } : {}), ...(this.screens.card ? { screen: this.screens.card } : {}) };
    const { pictures } = this.#sent();
    const a = await sendPush(this.connected.token, $state.snapshot(this.files) as PushFile[], listing, { release, pictures });
    return this.#answered(a);
  }

  /** Release what was staged: every file public in one act, or none. */
  async release(): Promise<string | void> {
    if (!this.connected) return "Connect to Explorers first";
    const id = this.answer?.ok ? this.answer.push.id : null;
    if (!id) return "Nothing is waiting to be released";
    this.status = { busy: "Publishing", note: null, problems: [] };
    return this.#answered(await releasePush(this.connected.token, id));
  }

  #answered(a: StoreAnswer): string | void {
    this.answer = a;
    if (!a.ok) {
      if (a.status === 401) this.disconnect();
      this.status = { busy: null, note: null, problems: [a.why, ...(a.problems ?? [])] };
      return a.why;
    }
    const problems = [...a.problems, ...a.items.flatMap((i) => i.problems.map((p) => `${i.title}: ${p}`))];
    const live = a.push.state === "released";
    if (live && this.planned && !this.isCampaign && this.host.keepHomes) this.host.keepHomes(homesAfter(this.host.homes?.() ?? [], this.planned.plan, this.planned.renamed ?? {}, this.packId, this.version, new Date().toISOString()));
    const links = a.released?.length ? a.released.map((r) => r.url) : a.items.map((i) => listingUrl(i.listing || i.slug));
    this.status = { busy: null, note: live ? `Published: ${links.join(", ")}` : `Staged privately until ${a.push.expiresAt}: look, then Release`, problems };
    if (problems.length) return problems[0];
  }

  close(): void {
    this.open = false;
    this.pairing = null;
    for (const u of this.#urls) URL.revokeObjectURL(u);
    this.#urls = [];
    this.gallery = [];
  }

  /** Whether the campaign's own designs are in what goes (they get new ids on the first push). */
  get renamesDesigns(): boolean {
    return !!this.planned?.plan.goes.some((g) => g.pack === CAMPAIGN_DESIGNS);
  }
}

