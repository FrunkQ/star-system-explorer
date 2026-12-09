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
  coverStyle,
  coverWords,
  picturesForPush,
  type Asset,
  type CoverStyle,
  type PartsPalette,
  type PictureChoice,
  homeOfPick,
  copiedFrom,
  homesAfter,
  nextVersion,
  type PushHome,
} from "../../../ui-contract/src/index.ts";
import type { BuildRecipe } from "../../../renderer/src/index.ts";
import { drawCover, shrinkPicture } from "./cover.ts";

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
  /** The view as the GM sees it, drawn off screen at this size (a campaign's auto cover); null where it cannot. */
  view?: (width: number, height: number) => Promise<HTMLCanvasElement | null>;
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
  /** An object URL for the small picture on the sheet. */
  url: string;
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
  /** The listing's pictures: the auto cover ("auto") and the maker's own, which are chosen, and which is the cover. */
  gallery = $state<GalleryItem[]>([]);
  chosen = $state<string[]>(["auto"]);
  cover = $state<string>("auto");
  coverStyle = $state<CoverStyle | null>(null);
  /** The pack the picked things already live in, when they have one (PS3). */
  home = $state<{ pack: string; version: string } | null>(null);
  /** Packs the picked designs were copied from (PS6), credited in built_on. */
  copied = $state<BuiltOn[]>([]);
  pictureNotes = $state<string[]>([]);
  #choices: PictureChoice[] = [];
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
      this.chosen = ["auto"];
      this.cover = "auto";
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
      this.chosen = [...new Set([...this.chosen, value])];
      return this.#pictures();
    } else if (field === "unpicture") {
      this.chosen = this.chosen.filter((c) => c !== value);
      if (this.cover === value) this.cover = this.chosen[0] ?? "";
      return this.#pictures();
    } else if (field === "cover") {
      if (value !== "" && !this.gallery.some((g) => g.id === value)) return `No picture ${value} on the sheet`;
      this.cover = value;
      if (value) this.chosen = [...new Set([value, ...this.chosen])];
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
    const c = await campaignFile(withStack, { ticks: this.ticks, licence: this.licence, built_on: this.builtOn(), title: this.title });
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

  /** The auto cover drawn again, and the campaign's own pictures offered beside it. */
  async #gallery(): Promise<void> {
    const pack = this.planned?.pack ?? null;
    const style = coverStyle(this.isCampaign, pack);
    this.coverStyle = style;
    const designs = style.style === "ships" ? designsOf(pack, style.designs) : [];
    const palette = style.style === "ships" ? await this.#palette(pack) : undefined;
    const n = this.planned ? this.planned.plan.goes.length + this.planned.plan.comes.length : 0;
    const holds = this.isCampaign ? "a campaign for SSE4" : n ? `${n} ${n === 1 ? "thing" : "things"} for SSE4` : "";
    const auto = await drawCover({
      style,
      title: this.title,
      ...(this.handle ? { maker: this.handle } : {}),
      ...(holds ? { holds } : {}),
      ...(this.host.view ? { view: () => this.host.view!(1200, 630) } : {}),
      designs,
      ...(palette ? { palette } : {}),
    }).catch(() => null);
    const own = (await this.host.pictures?.().catch(() => [] as Asset[])) ?? [];
    const choices: PictureChoice[] = auto ? [{ id: "auto", picture: auto, title: "Drawn cover" }] : [];
    for (const a of own) {
      if (!a.blob || !a.mime.startsWith("image/")) continue;
      const p = await shrinkPicture(a.blob);
      if (p) choices.push({ id: a.id, title: a.title ?? a.name ?? a.caption ?? a.id, picture: { base64: p.base64, mime: p.mime, ...(a.caption ? { caption: a.caption } : {}) } });
    }
    for (const u of this.#urls) URL.revokeObjectURL(u);
    this.#urls = [];
    this.#choices = choices;
    this.gallery = choices.map((c) => {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(c.picture.base64), (ch) => ch.charCodeAt(0))], { type: c.picture.mime }));
      this.#urls.push(url);
      return { id: c.id, title: c.title ?? c.id, url };
    });
    // Choices that went away (a removed picture) leave the list; the cover falls back to the drawn one.
    this.chosen = this.chosen.filter((id) => choices.some((c) => c.id === id));
    if (this.cover && !this.chosen.includes(this.cover)) this.cover = this.chosen[0] ?? "";
    this.#pictures();
  }

  /** The palette the pack's ships are drawn from: the standard parts the kernel names as used, the stack's palettes,
   * the pack's own parts. */
  async #palette(pack: unknown): Promise<PartsPalette | undefined> {
    const parts = [...((this.planned?.drawn ?? []) as PartsPalette["parts"])];
    const add = (doc: unknown) => {
      const pal = (doc as { provides?: { other?: { palette?: PartsPalette } } } | null)?.provides?.other?.palette;
      for (const p of pal?.parts ?? []) if (!parts.some((x) => x.id === p.id)) parts.push(p);
    };
    for (const p of this.#packs()) add(p.pack);
    add(pack);
    return parts.length ? ({ parts } as PartsPalette) : undefined;
  }

  /** What the pictures would be as sent now, and anything left out, in words. */
  #pictures(): void {
    const r = picturesForPush(this.#choices, this.chosen, this.cover || null);
    this.pictureNotes = r.left;
  }

  get pictureWords(): string {
    const n = picturesForPush(this.#choices, this.chosen, this.cover || null).pictures.length;
    const cover = this.cover === "auto" && this.coverStyle ? `the drawn cover (${coverWords(this.coverStyle)})` : this.cover ? (this.gallery.find((g) => g.id === this.cover)?.title ?? this.cover) : "Explorers' own plain card";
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
    this.chosen = [...new Set([...this.chosen, ...added])];
    await this.#gallery();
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
    const listing = { title: this.title, ...(this.summary ? { summary: this.summary } : {}), licence: this.licence, ...(this.fan_setting ? { fanSetting: this.fan_setting } : {}), ...(this.changes ? { whatChanged: this.changes } : {}) };
    const { pictures } = picturesForPush(this.#choices, this.chosen, this.cover || null);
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

/** The designs of a made pack to draw on its cover, each with the build it is made from. */
function designsOf(pack: unknown, ids: readonly string[]): { id: string; name: string; build: BuildRecipe }[] {
  const list = ((pack as { provides?: { other?: { designs?: unknown[] } } } | null)?.provides?.other?.designs ?? []) as { id?: string; name?: string; made?: { build?: BuildRecipe } }[];
  return ids.flatMap((id) => {
    const d = list.find((x) => x.id === id);
    return d?.made?.build ? [{ id, name: d.name ?? id, build: d.made.build }] : [];
  });
}
