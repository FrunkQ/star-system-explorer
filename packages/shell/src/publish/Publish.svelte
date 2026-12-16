<script lang="ts">
  import ReportThis from "../report/ReportThis.svelte";
  // Publish to Explorers (push to the store, PS4; design section 10): one sheet, four short parts, all filled in.
  // 1 What goes (picked, comes with it, needs, stays here), 2 the listing, 3 checks, 4 one statement and Publish.
  // Every press and every change is a screen command through the one door (`drive`), never a direct call.
  import { LICENCES, SCREENS, TICKS } from "../../../ui-contract/src/index.ts";
  import type { PublishSheet } from "./publish.svelte.ts";

  let { sheet, drive }: { sheet: PublishSheet; drive: (id: string, args?: Record<string, unknown>) => unknown } = $props();
  let agreed = $state(false);
  const set = (field: string) => (e: Event) => void drive("publish_set", { field, value: (e.currentTarget as HTMLInputElement).value });
  const tick = (id: string) => (e: Event) => void drive("publish_set", { field: (e.currentTarget as HTMLInputElement).checked ? "tick" : "untick", value: id });
  const words = $derived(sheet.words);
  const live = $derived(sheet.answer?.ok === true && sheet.answer.push.state === "released");
  const staged = $derived(sheet.answer?.ok === true && sheet.answer.push.state !== "released");
</script>

<div class="publish" data-publish>
  <h2>Publish to Explorers</h2>
  <section data-publish-what>
    <h3>What goes</h3>
    {#if sheet.isCampaign}
      <p>The campaign <b>{sheet.title}</b>, built from the store's list of what may leave this device.</p>
      {#each TICKS as t (t.id)}
        <p class="row"><label><input type="checkbox" data-publish-tick={t.id} checked={sheet.ticks.includes(t.id)} onchange={tick(t.id)} /> {t.words}</label></p>
      {/each}
    {:else if words}
      <ul data-publish-goes>{#each words.goes as g (g)}<li>{g}</li>{/each}</ul>
      {#if words.comes.length}<p class="hint">Comes with it:</p><ul data-publish-comes>{#each words.comes as c (c)}<li>{c}</li>{/each}</ul>{/if}
      {#if words.needs.length}<p class="hint">Needs (named, never copied):</p><ul data-publish-needs>{#each words.needs as n (n)}<li>{n}</li>{/each}</ul>{/if}
      {#if words.standard}<p class="hint" data-publish-standard>{words.standard}.</p>{/if}
      {#if words.wholeOnly}<p class="hint">{words.wholeOnly}.</p>{/if}
      {#if sheet.planned?.renamed && Object.keys(sheet.planned.renamed).length}
        <p class="hint" data-publish-renamed>Goes out under your name: {Object.entries(sheet.planned.renamed).map(([a, b]) => `${a} as ${b}`).join(", ")}.</p>
      {/if}
    {/if}
    {#if (words?.stays.length ?? 0) || sheet.left.length}
      <details data-publish-stays><summary>Stays here ({(words?.stays.length ?? 0) + sheet.left.length})</summary>
        <ul>
          {#each words?.stays ?? [] as s (s)}<li>{s}</li>{/each}
          {#each sheet.left as l (l.path)}<li>{l.path}: {l.why}</li>{/each}
        </ul>
      </details>
    {/if}
  </section>

  <section data-publish-listing>
    <h3>The listing</h3>
    <p class="row"><label>Title <input type="text" value={sheet.title} onchange={set("title")} data-publish-title /></label></p>
    <p class="row"><label>Summary <input type="text" value={sheet.summary} onchange={set("summary")} /></label></p>
    {#if sheet.home}
      <p class="hint" data-publish-home>Publish in: <b>{sheet.home.pack}</b>, where it went out before ({sheet.home.version}); this push grows it to {sheet.version}.
        <button type="button" class="link" onclick={() => (void drive("publish_set", { field: "name", value: `${sheet.name}-${sheet.pick.length === 1 ? sheet.pick[0]!.split("/").pop()!.split(".").pop() : "more"}` }), void drive("publish_set", { field: "version", value: "0.1.0" }))}>As its own pack instead</button></p>
    {/if}
    {#if sheet.copied.length}
      <p class="hint" data-publish-copied>Credits the work it was copied from: {sheet.copied.map((b) => `${b.pack} ${b.version}${b.maker ? ` by ${b.maker}` : ""}`).join(", ")}.</p>
    {/if}
    {#if !sheet.isCampaign}
      <p class="row"><label>Pack <input type="text" value={sheet.handle} placeholder="your handle" size="10" onchange={set("handle")} />.<input type="text" value={sheet.name} size="18" onchange={set("name")} /> version <input type="text" value={sheet.version} size="6" onchange={set("version")} /></label></p>
    {/if}
    <p class="row"><label>Licence
      <select value={sheet.licence} onchange={set("licence")} data-publish-licence>
        {#each LICENCES as l (l.id)}<option value={l.id} disabled={!sheet.licences.allowed.some((a) => a.id === l.id)}>{l.words}: others may {l.may}</option>{/each}
      </select>
    </label></p>
    {#if sheet.licences.why}<p class="hint">Only some licences: {sheet.licences.why}.</p>{/if}
    <p class="row"><label>Fan work for <input type="text" value={sheet.fan_setting} placeholder="leave empty if it is not fan work" onchange={set("fan_setting")} /></label></p>
    <p class="row"><label>What changed <input type="text" value={sheet.changes} placeholder="for an update" onchange={set("changes")} /></label></p>
  </section>

  <section data-publish-pictures>
    <h3>Pictures</h3>
    <p class="hint" data-publish-picture-words>{sheet.pictureWords}. Several show as a slideshow on the listing. Frame the view first (True or Wireframe), then take a postcard of it.</p>
    <div class="gallery">
      {#each sheet.gallery as g (g.id)}
        <figure class:cover={sheet.cover === g.id} data-publish-picture={g.id}>
          {#if g.url}<img src={g.url} alt={g.title} />{:else}<div class="blank">{g.look === "vector" ? "Vector" : "Real"} postcard: drawn when chosen</div>{/if}
          <figcaption>
            <label><input type="checkbox" checked={sheet.chosen.includes(g.id)} onchange={(e) => void drive("publish_set", { field: (e.currentTarget as HTMLInputElement).checked ? "picture" : "unpicture", value: g.id })} /> {g.title}{g.look ? ` (${g.look})` : ""}</label>
            <label><input type="radio" name="publish-cover" checked={sheet.cover === g.id} onchange={() => void drive("publish_set", { field: "cover", value: g.id })} /> cover</label>
            <label>Screen <select value={sheet.screens[g.id] ?? ""} onchange={(e) => void drive("publish_set", { field: "screen", value: `${g.id}=${(e.currentTarget as HTMLSelectElement).value}` })}><option value="">as taken</option>{#each SCREENS as sc (sc)}<option value={sc}>{sc}</option>{/each}</select></label>
          </figcaption>
        </figure>
      {/each}
      <figure class:cover={!sheet.cover} data-publish-picture="card">
        <div class="blank">Explorers' diagram card, drawn by the store</div>
        <figcaption>
          <label><input type="radio" name="publish-cover" checked={!sheet.cover} onchange={() => void drive("publish_set", { field: "cover", value: "" })} /> cover</label>
          <label>Screen <select value={sheet.screens.card ?? ""} onchange={(e) => void drive("publish_set", { field: "screen", value: `card=${(e.currentTarget as HTMLSelectElement).value}` })}><option value="">night</option>{#each SCREENS.filter((x) => x !== "night") as sc (sc)}<option value={sc}>{sc}</option>{/each}</select></label>
        </figcaption>
      </figure>
    </div>
    <p class="row">
      <button type="button" data-publish-postcard onclick={() => void drive("publish_postcard")}>Take a postcard of the view</button>
      <button type="button" data-publish-add-pictures onclick={() => void drive("publish_add_pictures")}>Add pictures…</button>
    </p>
    {#each sheet.pictureNotes as n (n)}<p class="hint">Left out: {n}.</p>{/each}
  </section>

  <section data-publish-checks>
    <h3>Checks</h3>
    {#if sheet.status.busy}<p class="hint" aria-live="polite">{sheet.status.busy}…</p>{/if}
    {#each sheet.status.problems as p (p)}<p role="alert" data-publish-problem>{p}<ReportThis error={p} /></p>{/each}
    {#if !sheet.status.busy && !sheet.status.problems.length}<p class="hint">Nothing stops it.</p>{/if}
    {#if sheet.status.note}<p data-publish-note aria-live="polite">{sheet.status.note}</p>{/if}
    {#if sheet.pairing}<p data-publish-code>Your code: <b>{sheet.pairing.user_code}</b>. Approve it at <a href={sheet.pairing.verification_url} target="_blank" rel="noopener">{sheet.pairing.verification_url}</a>.</p>{/if}
  </section>

  <section data-publish-go>
    {#if sheet.connected}
      <p class="row"><label><input type="checkbox" bind:checked={agreed} data-publish-agree /> I made this or have the right to share it, and it may be shown on Explorers under the licence above.</label></p>
      <p class="hint">Published versions stay available to campaigns that use them. You can take a listing off the shelf at any time.</p>
      <p class="row">
        <button type="button" data-publish-send disabled={!agreed || !sheet.files.length || !!sheet.status.busy || live} onclick={() => void drive("publish_send")}>Publish</button>
        <button type="button" disabled={!agreed || !sheet.files.length || !!sheet.status.busy || live} onclick={() => void drive("publish_send", { private: true })}>Look first, privately</button>
        {#if staged}<button type="button" data-publish-release onclick={() => void drive("publish_release")}>Release</button>{/if}
        <button type="button" disabled={!sheet.files.length} onclick={() => void drive("publish_save_file")}>Save the file</button>
        <button type="button" onclick={() => void drive("publish_close")}>Close</button>
      </p>
      <p class="hint">Connected to Explorers{sheet.connected.handle ? ` as ${sheet.connected.handle}` : ""}.</p>
    {:else}
      <p class="row">
        <button type="button" data-publish-connect disabled={!!sheet.pairing} onclick={() => void drive("publish_connect")}>Connect to Explorers</button>
        <button type="button" data-publish-save disabled={!sheet.files.length} onclick={() => void drive("publish_save_file")}>Save the file</button>
        <button type="button" onclick={() => void drive("publish_close")}>Close</button>
      </p>
      <p class="hint">Connecting shows a short code to approve in your browser, once for this device. The saved file is exactly what would be sent; Explorers' upload page takes it.</p>
    {/if}
  </section>
</div>

<style>
  .publish section { margin: 0.6rem 0; }
  .publish ul { margin: 0.2rem 0 0.4rem 1.2rem; padding: 0; }
  .publish h3 { margin: 0.4rem 0 0.2rem; font-size: 1rem; }
  .gallery { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .gallery figure { margin: 0; width: 11rem; border: 2px solid transparent; border-radius: 4px; padding: 2px; }
  .gallery figure.cover { border-color: var(--accent, #E0A030); }
  .gallery img { width: 100%; aspect-ratio: 1200 / 630; object-fit: cover; display: block; border-radius: 2px; }
  .gallery figcaption { font-size: 0.8rem; display: flex; flex-direction: column; }
  .gallery .blank { aspect-ratio: 1200 / 630; display: grid; place-items: center; text-align: center; font-size: 0.75rem; padding: 0.3rem; background: #151619; color: #ECEFF4; border-radius: 2px; }
</style>
