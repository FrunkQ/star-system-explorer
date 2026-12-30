<!--
  A star with a structure round it, as other systems see it: how it really looks from there, what players are told, and
  "appears as": another look the table is told until they know of the structure. The true look is the kernel's; what is
  told is a cover on the star's `star.seen_from_afar` fact, which players' screens never see marked as one.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { constant, knownAt, readFigure, say, sayLook, sayNumber, SEEN_FROM_AFAR, systemOfPlace, tableOf, type FormHere, type KnownAudience, type StarAfar, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";

  let { session, workspace, form, star }: { session: ViewSession; workspace: Workspace; form: FormHere; star: string } = $props();

  let look = $state.raw<StarAfar | null>(null);
  let onStar = $state.raw<KnownAudience | null>(null);
  let onForm = $state.raw<KnownAudience | null>(null);
  $effect(() => {
    void workspace.revision;
    const { host, address } = form;
    const s = untrack(() => session);
    const at = untrack(() => workspace.time?.view_s);
    const now = BigInt(untrack(() => knownAt(workspace)).at_s);
    let live = true;
    void s.builtForms(systemOfPlace(host) ?? host, null, at).then((r) => live && (look = (r.ok && r.afar?.find((a) => a.star === host)) || null));
    void s.knownTo(host, undefined, now).then((r) => live && (onStar = r.ok ? tableOf(r.value) : null));
    void s.knownTo(address, undefined, now).then((r) => live && (onForm = r.ok ? tableOf(r.value) : null));
    return () => (live = false);
  });

  type Look = { luminosity_w: number; temperature_k: number };
  const told = $derived((onStar?.cover.find((c) => c.field === SEEN_FROM_AFAR)?.value ?? null) as Look | null);
  const secret = $derived(onForm?.landmark === "gm_only");
  const suns = (w: number) => sayNumber(w / constant("L_sun"), 3);
  const warm = (k: number) => say(k, "temperature").text;

  let setting = $state(false);
  let light = $state("");
  let heat = $state("");
  let problem = $state<string | null>(null);
  let busy = $state(false);
  function fill(l: Look) {
    light = suns(l.luminosity_w);
    heat = warm(l.temperature_k);
  }
  function begin() {
    if (!look) return;
    fill(told ?? { luminosity_w: look.own_luminosity_w, temperature_k: look.own_temperature_k });
    problem = null;
    setting = true;
  }
  async function send(value: Look | null) {
    busy = true;
    const r = await session.send({
      kind: "set_known",
      address: form.host,
      audience: onStar?.audience ?? "everyone",
      landmark: null,
      field: SEEN_FROM_AFAR,
      scope: "this",
      // Told while the structure is a secret; the day they know of it, they see the star as it is.
      ...(value ? { told: { value, ...(secret ? { until: form.address } : {}) } } : {}),
      ...knownAt(workspace),
    });
    busy = false;
    problem = r.status === "applied" ? null : r.status === "refused" ? r.reason : r.status === "error" ? r.message : "it waits for the game master's screen";
    if (!problem) setting = false;
  }
  async function tell() {
    const l = Number(light.replaceAll(",", ""));
    if (!(light.trim() && Number.isFinite(l) && l >= 0)) return void (problem = "Say how bright it looks as a number, where the Sun is 1.");
    const t = readFigure(heat, "temperature", { unit: "K" });
    if (!t.ok) return void (problem = t.why);
    if (!(t.si > 0)) return void (problem = "It has to be warmer than nothing at all.");
    await send({ luminosity_w: l * constant("L_sun"), temperature_k: t.si });
  }
</script>

{#if look}
  <section class="fa" data-from-afar={form.host}>
    <h4>{star} from other systems</h4>
    <dl>
      <dt>It really looks</dt>
      <dd data-afar-true>{sayLook(look)}</dd>
      {#if onStar && onForm}
        <dt>Players see</dt>
        <dd data-afar-told>
          {#if told}{sayLook(told)}{secret ? `, until they know of ${form.label}` : ""}{:else if secret}an ordinary star, until they know of {form.label}{:else}it as it really looks{/if}
        </dd>
      {/if}
    </dl>
    {#if onStar && onForm && workspace.mode === "edit"}
      {#if setting}
        <form onsubmit={(e) => (e.preventDefault(), void tell())} data-afar-form>
          <label>Light, where the Sun is 1 <input type="text" inputmode="decimal" bind:value={light} data-afar-light /></label>
          <label>How hot it looks <input type="text" bind:value={heat} data-afar-heat /></label>
          <p class="note" data-afar-note>A player who digs in their browser's data, or already knows what type of star this is, could tell its look was changed.</p>
          <div class="row">
            <button type="submit" disabled={busy} data-afar-tell>Tell players this</button>
            <button type="button" onclick={() => look && fill(look)} data-afar-real>As it really looks</button>
            <button type="button" onclick={() => (setting = false)}>Cancel</button>
          </div>
        </form>
      {:else}
        <div class="row">
          <button type="button" onclick={begin} data-afar-begin>{told ? "Change what they see" : "Make it appear as something else"}</button>
          {#if told}<button type="button" disabled={busy} onclick={() => send(null)} data-afar-stop>Stop telling them that</button>{/if}
        </div>
      {/if}
    {/if}
    {#if problem}<p role="alert">{problem}</p>{/if}
  </section>
{/if}

<style>
  .fa,
  form {
    display: grid;
    gap: 8px;
  }
  h4 {
    margin: 0;
    font-size: 13px;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 2px 12px;
    margin: 0;
  }
  dt {
    color: var(--sse-ink-muted);
  }
  dd,
  p {
    margin: 0;
  }
  p {
    color: var(--sse-accent);
  }
  label {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 4px 12px;
  }
  input {
    width: 9em;
  }
  .note {
    margin: 0;
    font-size: 12px;
    opacity: 0.8;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .row button {
    font: inherit;
    font-size: 13px;
    color: inherit;
    background: none;
    border: 1px solid var(--sse-rule);
    border-radius: 999px;
    padding: 5px 12px;
    cursor: pointer;
  }
  .row button:hover {
    border-color: var(--sse-accent);
  }
</style>
