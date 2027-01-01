// Keeping a campaign in the browser (U10). A save is the kernel's own export
// of the open universe (`export_chronicle`, the authority) plus the GM's
// workspace overlay that is not in the kernel yet: values applied to the
// fixture scene (until the kernel builds that scene), the undo and redo
// stacks, and the ruler's time. Reopening imports the export, so the state
// hash after reopening is the hash that was saved.
import type { Json } from "./json.ts";
import type { AppliedEdit } from "./view.ts";
import { exportEvents } from "./chronicle-pack.ts";

/**
 * The campaign file's tag. /2 (7 Dec 2026, launch review 3.6): the campaign's own id, its seat plan, its pictures and
 * other assets, made things scoped to it, and free packs carried whole in a downloaded file. A meaning change bumps the
 * number; a file with a higher number than this app reads is refused in words, never half read. /1 files are still read.
 */
export const CAMPAIGN_SCHEMA = "sse.campaign-save/2";
const CAMPAIGN_TAG = /^sse\.campaign-save\/(\d+)$/;
/** The campaign-save version a tag names, or null when it is not a campaign save. */
export function campaignVersion(schema: unknown): number | null {
  const m = typeof schema === "string" ? CAMPAIGN_TAG.exec(schema) : null;
  return m ? Number(m[1]) : null;
}
const READS_UP_TO = 2;

export interface CampaignSave {
  schema: typeof CAMPAIGN_SCHEMA | "sse.campaign-save/1";
  /** Which campaign this is: a random id made when it started, never changed by a re-save (campaign-id.ts). The
   * identity thread adds the universe and seed it was made from. */
  campaign?: { id: string; universe?: string; seed?: string };
  /** The app and physics that wrote it (filled by the identity work: build is the kernel wasm's SHA-256). */
  made_by?: { app?: string; build?: string; epoch?: number | string };
  /** When it was kept, ISO 8601 (the device's clock; presentation only). */
  saved_at: string;
  /** The campaign's title as the GM saw it. */
  title: string;
  /** The universe it belongs to (`u:<id>`), checked against the export's root. */
  root: string;
  /** State hash when kept: reopening must give the same. */
  state_hash: string;
  /** `sse.chronicle-export/1` as the kernel gave it, its event lists packed (chronicle-pack.ts). */
  export: Json;
  workspace: {
    applied: Record<string, { value: Json; display: string; event_id: string }>;
    undo: AppliedEdit[];
    redo: AppliedEdit[];
    /** The time in view in years, kept for readers of the save; the clock below is the authority. */
    now_yr: number;
    /** The session clock in whole seconds, `sse.clock/2` (TP3; older saves have none and are read from their years). */
    clock?: import("./clock.ts").ClockSaved;
    /** Before TP3: the campaign's now and where its calendar starts (U11), in years. Read on old saves only. */
    campaign_now_yr?: number;
    campaign_epoch_yr?: number;
    /** Where the GM put each pack overlay (overlay.ts), by overlay id (older saves have none). */
    overlay_anchors?: Record<string, import("./overlay.ts").OverlayAnchor>;
    /** "Could be…" suggestions stopped, as "address#record" (older saves have none). */
    could_quiet?: string[];
    /** Things being made by hand and not saved yet (older saves have none). Never published: push-goes.json does not name them. */
    drafts?: import("./making.ts").Draft[];
    /** The readings chosen by pressing a unit, per kind and scale class (older saves have none). */
    unit_choices?: import("./figures.ts").UnitChoices;
    /** The party's ship (older saves have none). */
    party?: import("./party.ts").PartyShip | null;
    /** Bookmarks, `sse.bookmark/1` (older saves have none). */
    bookmarks?: import("./bookmark.ts").Card[];
    /** The Playbook, `sse.playbook/1` (older saves have none). */
    playbook?: import("./playbook.ts").Playbook;
    /** What is on each role's console, `sse.consoles/1` (older saves have none). */
    consoles?: import("./console.ts").Consoles;
    /** Layouts the GM made, `sse.screen/1` with `mine.` ids (older saves have none). */
    layouts?: import("./screen.ts").ScreenDoc[];
    /** How the campaign's old screens look (tube.ts; older saves have none: green and red). */
    old_screens?: import("./tube.ts").OldScreens;
    /** False: films don't say how fast they run (speed-mark.ts; none kept: they do). */
    speed_marks?: boolean;
    /** What a reopening could not read (a newer kind of bookmark, layout or playbook), carried forward untouched. */
    unread?: { bookmarks?: Json[]; layouts?: Json[]; playbook?: Json; drafts?: Json[] };
    /** Whose work is in the campaign (credits.ts): pasted or imported content, and systems' authors. */
    credits?: import("./credits.ts").Credit[];
    /** Where each of the campaign's things was published, so the next push grows the same pack (push.ts PushHome). */
    homes?: import("./push.ts").PushHome[];
    /** What the user made outside the kernel, by kind (made.ts): lenses, styles, symbologies, recipes, composed screens. */
    made?: import("./made.ts").Made;
  };
  /**
   * The packs over the opening stack (Packs screen) and the campaign's own
   * physics pack: the kernel keeps the stack apart from the chronicle, so the
   * save carries it and reopening loads it before the import. `changes` are the campaign's adopted physics change sets
   * in order (track BE): the record. The campaign pack is built from them again at load, never saved a second time,
   * so `campaign` is null whenever they are there.
   */
  stack?: { added: Json[]; campaign: Json | null; changes?: Json[] };
  /** The seat plan (`sse.seats/0`): roles, audiences, kits, layouts per role. Never the live switches or sends. */
  seats?: import("./seats.ts").SeatPlan;
  /** The campaign's pictures and uploaded things (assets.ts), bytes inline: only in a downloaded file; the browser keeps them in its asset store. */
  assets?: import("./assets.ts").AssetsSection;
  /**
   * The GM chose "include GM notes" when downloading (Alex 8 Dec 2026): Explorers keeps `export.record` and
   * `export.record_head` when this file is published, for the GMs who open it. Absent means the store strips them as
   * before. Only a downloaded file carries it, chosen each time; the browser's own copy never does. Players never see the
   * record either way: the shared table sends `publicExport` only.
   */
  record_public?: true;
}

/** Problems with a document offered as a campaign save, as sentences; empty when it can be reopened. */
export function checkCampaignSave(doc: unknown, root?: string): string[] {
  const d = doc as Partial<CampaignSave> | null;
  if (!d || typeof d !== "object") return ["not a campaign save"];
  const v = campaignVersion(d.schema);
  if (v === null) return [`not a campaign save (expected ${CAMPAIGN_SCHEMA})`];
  if (v > READS_UP_TO) return [`it was saved by a newer SSE4 (campaign file version ${v}; this one reads up to ${READS_UP_TO}): reload to get the newest SSE4, then open it again`];
  const out: string[] = [];
  const ex = d.export as { format?: string; root?: string; events?: unknown } | undefined;
  if (!ex || typeof ex !== "object" || exportEvents(ex) === null) out.push("it holds no chronicle export");
  else if (ex.root !== d.root) out.push("its chronicle belongs to another universe than it says");
  if (root && d.root !== root) out.push(`it belongs to ${d.root}, not this campaign (${root})`);
  if (!d.workspace || typeof d.workspace !== "object" || !Array.isArray(d.workspace.undo) || !Array.isArray(d.workspace.redo)) out.push("its workspace is missing");
  if (typeof d.state_hash !== "string") out.push("its state hash is missing");
  if (d.stack !== undefined && (!d.stack || !Array.isArray(d.stack.added))) out.push("its pack stack is not readable");
  if (d.campaign !== undefined && (!d.campaign || typeof d.campaign.id !== "string" || !d.campaign.id)) out.push("its campaign id is not readable");
  if (d.seats !== undefined && (!d.seats || !Array.isArray(d.seats.seats) || !Array.isArray(d.seats.audiences))) out.push("its seat plan is not readable");
  if (d.assets !== undefined && (!d.assets || !Array.isArray((d.assets as { items?: unknown }).items))) out.push("its pictures are not readable");
  return out;
}

export function makeCampaignSave(x: { title: string; root: string; state_hash: string; export: Json; workspace: CampaignSave["workspace"]; saved_at: string; stack?: CampaignSave["stack"]; campaign?: CampaignSave["campaign"]; made_by?: CampaignSave["made_by"]; seats?: CampaignSave["seats"]; assets?: CampaignSave["assets"] }): CampaignSave {
  return { schema: CAMPAIGN_SCHEMA, ...(x.campaign ? { campaign: x.campaign } : {}), ...(x.made_by ? { made_by: x.made_by } : {}), saved_at: x.saved_at, title: x.title, root: x.root, state_hash: x.state_hash, export: x.export, workspace: x.workspace, ...(x.stack ? { stack: x.stack } : {}), ...(x.seats ? { seats: x.seats } : {}), ...(x.assets ? { assets: x.assets } : {}) };
}

/** How many events a save holds, for the words beside it. */
export function savedEvents(s: CampaignSave): number {
  return exportEvents(s.export) ?? 0;
}

/** A file name for a downloaded save, gzipped (save size, 6 Dec 2026): "sse-campaign-kestrel-reach-2026-11-19.json.gz". */
export function saveFileName(title: string, saved_at: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "campaign";
  return `sse-campaign-${slug}-${saved_at.slice(0, 10)}.json.gz`;
}

/**
 * The part of an export that may travel to players' screens: the universe's
 * events only. The campaign record (GM notes, kept values, actors: J1, design
 * 8A) rides in the same export as `record` and `record_head` and must never
 * go on the shared manifest; seats get their share through disclosures on
 * their own channel. The universe's state hash does not depend on the record.
 */
export function publicExport(ex: Json): Json {
  if (!ex || typeof ex !== "object" || Array.isArray(ex)) return ex;
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(ex as Record<string, Json>)) if (k !== "record" && k !== "record_head") out[k] = v;
  return out;
}
