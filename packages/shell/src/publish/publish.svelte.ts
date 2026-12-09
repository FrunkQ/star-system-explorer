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
} from "../../../ui-contract/src/index.ts";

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

  /** Every built-on entry the copied packs carry, merged (the list only grows). */
  builtOn(): BuiltOn[] {
    const out: BuiltOn[] = [];
    for (const p of this.#packs()) for (const b of builtOnOf(p.pack)) if (!out.some((x) => x.pack === b.pack && x.version === b.version)) out.push(b);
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
      if (this.isCampaign) return await this.#campaign();
      return await this.#pack(s);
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
    // The figures as published come from the pack as made, under its new ids.
    const figures = r.planned.pack ? statedFigures(r.planned.pack) : {};
    if (Object.keys(figures).length) {
      const again = await s.planPush({ pick: [...this.pick], packs, make: { ...make, figures } });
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
    const a = await sendPush(this.connected.token, $state.snapshot(this.files) as PushFile[], listing, { release });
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
    const links = a.released?.length ? a.released.map((r) => r.url) : a.items.map((i) => listingUrl(i.listing || i.slug));
    this.status = { busy: null, note: live ? `Published: ${links.join(", ")}` : `Staged privately until ${a.push.expiresAt}: look, then Release`, problems };
    if (problems.length) return problems[0];
  }

  close(): void {
    this.open = false;
    this.pairing = null;
  }

  /** Whether the campaign's own designs are in what goes (they get new ids on the first push). */
  get renamesDesigns(): boolean {
    return !!this.planned?.plan.goes.some((g) => g.pack === CAMPAIGN_DESIGNS);
  }
}
