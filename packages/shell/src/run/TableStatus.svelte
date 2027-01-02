<!-- The table on the status line (Run desk and players' side, owned by the "Run desk and players' side" build): the
     on-air chip off the Play desk, Send this view, the players' link and the arrival offer. Roles, their links and
     players' requests live on the Switchboard's role cards (PB7); the Seats dialog is gone. -->
<script lang="ts">
  import ArrivalSlip from "./ArrivalSlip.svelte";
  import OnAir from "./OnAir.svelte";
  import { appCopy, checkNewer } from "../device/app-copy.svelte.ts";
  import { noteSent } from "./fired.svelte.ts";
  import type { Share } from "../share.svelte.ts";
  import type { PartyShip, SceneSubject, Shown, ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    share,
    session,
    system,
    title,
    subjects,
    landingUnsent,
    orbitUnsent = false,
    focus,
    here,
    peek,
    prepare,
    onswitchboard,
    ondevice,
    chip = true,
    party,
    now,
    onchange,
  }: {
    share: Share;
    session: ViewSession;
    /** The system in view. */
    system: string;
    title: string;
    subjects: readonly SceneSubject[];
    /** A landing is in view that the table has not been sent. */
    landingUnsent: boolean;
    /** A world's own screen is in view whose "In orbit" send the table has not been sent (LR4). */
    orbitUnsent?: boolean;
    /** The thing selected in view: a send carries it (\`Shown.selected\`), so another one offers Send again. */
    focus?: string;
    /** What "Send this view" sends: the place in view. */
    here: () => Shown;
    /** Where the GM is, read without sending (PV1): what the bar compares with what was sent. */
    peek?: () => Shown;
    /** Made ready before a send (PV2): a photograph of an instrument players cannot draw yet. */
    prepare?: () => Promise<void>;
    /** Open the Switchboard. */
    onswitchboard: () => void;
    /** Open This device, where a kept copy of the app is updated. */
    ondevice?: () => void;
    /** Show the on-air chip here (false where the top bar has it). */
    chip?: boolean;
    /** The party's ship, for the offer to tell the table about a world it arrives at. */
    party: PartyShip | null;
    /** The campaign's now, in years. */
    now: { at_yr: number; at_s: string };
    /** A change the table made (an approved request, a seat's grant): the physics moved. */
    onchange: () => void;
  } = $props();

  // Players open the site's newest build. A game master on an older kept copy (OF1) is told before the links go out.
  let looked = false;
  $effect(() => {
    if (share.state.link && appCopy.inUse && !looked) (looked = true), void checkNewer();
  });
  const behind = $derived(!!share.state.link && appCopy.inUse && (!!appCopy.offered || appCopy.ready));

  // A send is the whole postcard (PV1): another instrument or view style in front is another view to send.
  const sentOther = (s: Shown) => {
    if ("off" in s) return false;
    const h = (peek ?? here)();
    return "scope" in h && ((h.instrument ?? "") !== (s.instrument ?? "") || (h.view?.style ?? "") !== (s.view?.style ?? ""));
  };
</script>

<span class="share" aria-label="Players">
  {#if share.state.link}
    <!-- On air (PB2): in the top bar on the Play desk, here on the others. The one Send of the live view stays here. -->
    {@const shown = share.state.shown}
    {#if chip}<OnAir {share} {onswitchboard} />{/if}
    {#if "off" in shown || shown.scope !== system || (landingUnsent && !shown.landing) || focus !== (shown.selected ?? undefined) || orbitUnsent || sentOther(shown)}<button type="button" class="linkbtn" data-send-view onclick={async () => { await prepare?.(); const h = here(); noteSent(h, "everyone"); share.show(h); }} title="Show every screen {title}, as far as each knows it">Send this view</button>{/if}
    <a class="quietlink" href={share.state.link} target="_blank" rel="noopener" data-players-link={share.state.link}>players' link</a>
    <button type="button" class="linkbtn quiet" data-roles onclick={onswitchboard} title="Roles, their links and requests are on the Switchboard">{share.state.plan.seats.length > 1 ? `${share.state.plan.seats.length} roles` : "Roles"}</button>
    {#if behind}<button type="button" class="linkbtn" data-share-behind onclick={ondevice} title="Players' devices get the newest version from the site, and can't follow an older one">Update before players join</button>{/if}
    <ArrivalSlip {session} {party} {subjects} {now} {onchange} />
  {:else}
    <button type="button" class="linkbtn" onclick={() => window.open(share.start(here()), "_blank", "noopener")}>Share with players</button>
  {/if}
</span>


<style>
  .share {
    display: inline-flex;
    gap: 10px;
    align-items: center;
  }
  .share a {
    font: inherit;
    color: var(--sse-ink);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    padding: 0 8px;
    cursor: pointer;
  }
  .quietlink {
    color: var(--sse-ink-muted);
  }
  .linkbtn {
    color: var(--sse-accent);
    font: inherit;
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;
  }
  .quiet {
    color: var(--sse-ink-muted);
  }
</style>
