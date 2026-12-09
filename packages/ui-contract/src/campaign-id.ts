// Which campaign is open (launch review 3.6, 7 Dec 2026). A campaign gets a random id when it starts, kept in its save
// (`CampaignSave.campaign.id`) and never changed by a re-save; opening a file keeps the file's id. Things kept on this
// device for a campaign (what the user made, photographs and other assets) are kept under it, so one campaign's things
// never leak into another's file. Read synchronously from the save kept in this browser, so stores that read at load
// already know the campaign; until a fresh campaign is first saved, the id minted here is the one its save takes.
const KEPT = "sse4.campaign";
let id: string | undefined;

/** A new campaign id: random, never a slug of a name. */
export const newCampaignId = (): string => `c-${crypto.randomUUID()}`;

/** The open campaign's id. */
export function campaignId(): string {
  if (id) return id;
  try {
    const kept = JSON.parse(globalThis.localStorage?.getItem(KEPT) ?? "null") as { campaign?: { id?: unknown } } | null;
    if (typeof kept?.campaign?.id === "string" && kept.campaign.id) id = kept.campaign.id;
  } catch {
    // Unreadable or blocked storage: a fresh id.
  }
  return (id ??= newCampaignId());
}

/** Say which campaign is open (a save reopened with its own id). */
export function setCampaignId(next: string): void {
  id = next;
}
