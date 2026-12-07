// Keeping a campaign in the browser (U10). A save is the kernel's own export
// of the open universe (`export_chronicle`, the authority) plus the GM's
// workspace overlay that is not in the kernel yet: values applied to the
// fixture scene (until the kernel builds that scene), the undo and redo
// stacks, and the ruler's time. Reopening imports the export, so the state
// hash after reopening is the hash that was saved.
import type { Json } from "./json.ts";
import type { AppliedEdit } from "./view.ts";
import { exportEvents } from "./chronicle-pack.ts";

export const CAMPAIGN_SCHEMA = "sse.campaign-save/1";

export interface CampaignSave {
  schema: typeof CAMPAIGN_SCHEMA;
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
    /** The session clock in whole seconds, `sse.clock/1` (TP3; older saves have none and are read from their years). */
    clock?: import("./clock.ts").ClockSaved;
    /** Before TP3: the campaign's now and where its calendar starts (U11), in years. Read on old saves only. */
    campaign_now_yr?: number;
    campaign_epoch_yr?: number;
    /** Where the GM put each pack overlay (overlay.ts), by overlay id (older saves have none). */
    overlay_anchors?: Record<string, import("./overlay.ts").OverlayAnchor>;
    /** "Could be…" suggestions stopped, as "address#record" (older saves have none). */
    could_quiet?: string[];
    /** The readings chosen by pressing a unit, per kind and scale class (older saves have none). */
    unit_choices?: import("./figures.ts").UnitChoices;
    /** The party's ship (older saves have none). */
    party?: import("./party.ts").PartyShip | null;
    /** Bookmarks, `sse.bookmark/1` (older saves have none). */
    bookmarks?: import("./bookmark.ts").Bookmark[];
    /** The Playbook, `sse.playbook/1` (older saves have none). */
    playbook?: import("./playbook.ts").Playbook;
    /** Layouts the GM made, `sse.screen/1` with `mine.` ids (older saves have none). */
    layouts?: import("./screen.ts").ScreenDoc[];
    /** The fingerprint of the Solar System sheet the campaign entered Sol from (solFingerprint; older saves have none). */
    sol_sheet?: string;
    /** What the user made outside the kernel, by kind (made.ts): lenses, styles, symbologies, recipes, composed screens. */
    made?: import("./made.ts").Made;
  };
  /**
   * The packs over the opening stack (Packs screen) and the campaign's own
   * physics pack: the kernel keeps the stack apart from the chronicle, so the
   * save carries it and reopening loads it before the import.
   */
  stack?: { added: Json[]; campaign: Json | null };
  /** What made the save (launch review 3.1): the app version, the kernel build id and its generator epoch. */
  made_by?: { app: string; build: string; epoch: number | null };
  /**
   * Which campaign and universe it is (launch review 3.2): the campaign's own id (minted once when it starts), and
   * its universe's root and seed. The seed is the universe's identity; the id is a label.
   */
  campaign?: { id?: string; universe?: string; seed?: string };
}

/** Problems with a document offered as a campaign save, as sentences; empty when it can be reopened. */
export function checkCampaignSave(doc: unknown, root?: string): string[] {
  const d = doc as Partial<CampaignSave> | null;
  if (!d || typeof d !== "object") return ["not a campaign save"];
  if (d.schema !== CAMPAIGN_SCHEMA) return [`not a campaign save (expected ${CAMPAIGN_SCHEMA})`];
  const out: string[] = [];
  const ex = d.export as { format?: string; root?: string; events?: unknown } | undefined;
  if (!ex || typeof ex !== "object" || exportEvents(ex) === null) out.push("it holds no chronicle export");
  else if (ex.root !== d.root) out.push("its chronicle belongs to another universe than it says");
  if (root && d.root !== root) out.push(`it belongs to ${d.root}, not this campaign (${root})`);
  if (!d.workspace || typeof d.workspace !== "object" || !Array.isArray(d.workspace.undo) || !Array.isArray(d.workspace.redo)) out.push("its workspace is missing");
  if (typeof d.state_hash !== "string") out.push("its state hash is missing");
  if (d.stack !== undefined && (!d.stack || !Array.isArray(d.stack.added))) out.push("its pack stack is not readable");
  return out;
}

export function makeCampaignSave(x: { title: string; root: string; state_hash: string; export: Json; workspace: CampaignSave["workspace"]; saved_at: string; stack?: CampaignSave["stack"]; made_by?: CampaignSave["made_by"]; campaign?: CampaignSave["campaign"] }): CampaignSave {
  return { schema: CAMPAIGN_SCHEMA, saved_at: x.saved_at, title: x.title, root: x.root, state_hash: x.state_hash, export: x.export, workspace: x.workspace, ...(x.stack ? { stack: x.stack } : {}), ...(x.made_by ? { made_by: x.made_by } : {}), ...(x.campaign ? { campaign: x.campaign } : {}) };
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
