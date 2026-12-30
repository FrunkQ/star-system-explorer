<!--
  Use it in your work (US2; Alex, 30 Dec 2026): what SSE4's pictures are good for outside a game, the credit to copy, and
  the credits to pass on. A public page beside the acknowledgements, opened from Help and from Save picture. Every picture
  was drawn by the app. What the app cannot do yet says Coming: take a line off that list when it lands.
-->
<script lang="ts">
  import { EXPLORERS_ORIGIN } from "../../../ui-contract/src/index.ts";
  import { themeCss, THEMES } from "../../../skins/chart-room/src/index.ts";
  import { loadPref } from "../prefs.ts";
  import { SUPPORT_LINKS } from "../alpha.ts";
  import { CREDIT_LINES, PASS_ON } from "./credits.ts";
  import europa from "./pictures/europa.webp";
  import high from "./pictures/high.webp";
  import refinery from "./pictures/refinery.webp";
  import dome from "./pictures/dome.webp";
  import slope from "./pictures/slope.webp";
  import vector from "./pictures/vector.webp";
  import web from "./pictures/web.webp";
  import titan from "./pictures/titan.webp";
  import giant from "./pictures/giant.webp";
  import suns from "./pictures/suns.webp";
  import plants from "./pictures/plants.webp";
  import sizes from "./pictures/sizes.webp";
  import ixora from "./pictures/ixora.webp";
  import white from "./pictures/star-system-explorer-white.png";
  import colour from "./pictures/star-system-explorer-colour.jpg";

  const theme = loadPref("theme") === "night-chart" ? "night-chart" : "chart-room";
  const root = document.documentElement;
  root.setAttribute("style", themeCss(theme));
  root.style.colorScheme = THEMES.find((t) => t.id === theme)?.mode ?? "light";
  root.dataset.theme = theme;

  const talk = SUPPORT_LINKS.find((l) => l.label === "Discord")?.href;
  const NOW = ["Fill the screen: press F on the Play desk", "Labels off: turn off HUD", "Black, green or any plain colour behind a world: turn off Sky, then pick one", "Time running at the speed you pick"];
  const COMING = ["A loop with no visible join", "Save a clip. For now, record your screen"];
  const ALSO = [
    { src: titan, alt: "A huge storage tank in orange haze on Titan", title: "Fan films and indie sci-fi", words: "Establishing shots, landings and places you could never film." },
    { src: giant, alt: "A swollen star on the horizon of a burnt world", title: "Explainer videos", words: "Orbits, climates and “what if” worlds. This is a sun near the end of its life." },
    { src: suns, alt: "Sunset over a bay with a second bright star above the sun", title: "Novels and stories", words: "Check seasons, travel times and what stands in the sky." },
    { src: plants, alt: "Tall blue-green alien plants", title: "Game art", words: "Skies, plants and star systems that agree with each other." },
    { src: sizes, alt: "The Sun and planets in a row at true relative size", title: "Lessons and museums", words: "Live demos, or a display left running." },
    { src: ixora, alt: "A blue, cloudy, made-up planet", title: "Science news", words: "A quick picture of a new planet. Say it is an illustration.", mark: "Illustration" },
  ];

  let copied = $state<string | null>(null);
  let refused = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function copy(id: string, text: string) {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(text);
      [copied, refused] = [id, false];
      timer = setTimeout(() => (copied = null), 2000);
    } catch {
      // The words are on the page and select whole with one press.
      [copied, refused] = [null, true];
    }
  }
</script>

{#snippet pair(a: { src: string; alt: string; words: string }, b: { src: string; alt: string; words: string })}
  <div class="two">
    {#each [a, b] as p (p.src)}<figure><img src={p.src} alt={p.alt} loading="lazy" /><figcaption>{p.words}</figcaption></figure>{/each}
  </div>
{/snippet}

<main>
  <header>
    <p class="back"><a href="./">Star System Explorer</a></p>
    <h1>Use it in your work</h1>
    <p class="lead">Pictures and clips you make here are yours to use in films, games, books, lessons and videos. Paid work is fine too. We ask for a small credit, and it is a request, not a condition.</p>
    <p><a class="button" href="#credit">Copy the credit</a></p>
    <figure><img class="wide" src={europa} alt="Round gas tanks on the ice of Europa at dusk" /><figcaption>A gas works on Europa at dusk. Every picture on this page was made in the app.</figcaption></figure>
  </header>

  <section>
    <h2>Plan your shots (previz)</h2>
    <p>Block out a space scene before you pay for effects. Real sizes, real sunlight, and a camera with real lenses.</p>
    <p>Take a postcard of a world, a system or a ship, turn it over and save it square, wide (1920 × 1080) or in 4K. From the ground, fill the screen and take a screenshot for now.</p>
    {@render pair({ src: high, alt: "A Moon refinery seen from above", words: "The wide: a Moon refinery from the air" }, { src: refinery, alt: "Refinery tanks on the Moon at dusk, from ground level", words: "The low angle: tanks at dusk, from the ground" })}
  </section>

  <section>
    <h2>Write and illustrate a scenario</h2>
    <p>For pen and paper games. Build the place, then write from it: how cold it is, how long the trip takes, what the sky does at night. Take a postcard for each scene and put it in your handout.</p>
    {@render pair({ src: dome, alt: "A domed town on Mars", words: "The town the party must reach" }, { src: slope, alt: "A base dug into a slope on Mars", words: "The base nobody has heard from" })}
  </section>

  <section data-use-share>
    <h2>Share your finished campaign</h2>
    <p><a href={EXPLORERS_ORIGIN}>Explorers</a> is a free storefront for your world. Put your campaign there and any game master can find it and run it. It is still your file, so you can also send it to friends or host it yourself.</p>
    {#if talk}<p>We are thinking about letting makers earn from their work. Would that interest you? <a href={talk} target="_blank" rel="noopener">Let's talk</a>.</p>{/if}
    <p class="muted">The file includes your secrets, so share it with game masters, not your players.</p>
  </section>

  <section>
    <h2>Put it on a screen in the background</h2>
    <p>A star map on the bridge, a planet behind a presenter, a slow view on a stream.</p>
    {@render pair({ src: vector, alt: "Orbits of a made-up system drawn as white lines on black", words: "Wireframe, for a ship's console" }, { src: web, alt: "Glowing threads of galaxies, purple and blue on black", words: "The cosmic web, for behind a speaker" })}
    <div class="two lists">
      <div><h3>Works today</h3><ul>{#each NOW as x (x)}<li>{x}</li>{/each}</ul></div>
      <div><h3>On the way</h3><ul>{#each COMING as x (x)}<li>{x} <span class="tag">Coming</span></li>{/each}</ul></div>
    </div>
  </section>

  <section>
    <h2>Also good for</h2>
    <div class="three">
      {#each ALSO as a (a.src)}
        <div><div class="pic"><img src={a.src} alt={a.alt} loading="lazy" />{#if a.mark}<span class="mark">{a.mark}</span>{/if}</div><h3>{a.title}</h3><p>{a.words}</p></div>
      {/each}
    </div>
  </section>

  <section id="credit">
    <h2>Credit us</h2>
    <p>Pick the one that fits. In a video, the description is enough. A line on screen the first time it appears is even better.</p>
    <div class="three credits">
      {#each CREDIT_LINES as c (c.id)}
        <div class="card"><h3>{c.label}</h3><p class="line" data-credit-line={c.id}>{c.text}</p><button type="button" class="button" data-credit-copy={c.id} onclick={() => void copy(c.id, c.text)}>{copied === c.id ? "Copied" : "Copy"}</button></div>
      {/each}
    </div>
    <p class="said" role="status">{refused ? "Your browser would not copy it. Press the words to select them." : copied ? "Copied." : ""}</p>
    <div class="two">
      <div><div class="logo dark"><img src={white} alt="Star System Explorer logo in white" loading="lazy" /></div><a href={white} download="star-system-explorer-white.png">White logo, clear background (PNG)</a></div>
      <div><div class="logo"><img src={colour} alt="Star System Explorer logo in colour" loading="lazy" /></div><a href={colour} download="star-system-explorer-colour.jpg">Colour logo (JPG)</a></div>
    </div>
  </section>

  <section>
    <h2>Credits to pass on</h2>
    <p>Some packs hold other people's work, on their own terms. If your picture shows one of these, those terms apply.</p>
    <dl>{#each PASS_ON as p (p.what)}<div><dt>{p.what}</dt><dd>{p.do}</dd></div>{/each}</dl>
    <p>Everything we build on is on the <a href="./acknowledgements.html">acknowledgements page</a>.</p>
  </section>

  <section>
    <h2>Say it is an illustration</h2>
    <p>Nothing here is a photograph. The app works out each scene from physics and draws it. In news, lessons and science videos, please label it “Illustration”, above all when it shows a real place.</p>
  </section>
</main>

<style>
  :global(html, body) {
    margin: 0;
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
    font-size: 16px;
    line-height: 1.5;
  }
  :global(*:focus-visible) {
    outline: 2px solid var(--sse-accent);
    outline-offset: 2px;
  }
  main {
    max-width: 1120px;
    margin: 0 auto;
    padding: 24px 20px 80px;
  }
  .back {
    margin: 0 0 20px;
    font-size: 14px;
  }
  h1,
  h2 {
    font-family: var(--sse-font-display);
    font-weight: 600;
    line-height: 1.2;
  }
  h1 {
    margin: 0;
    font-size: clamp(36px, 6vw, 52px);
  }
  h2 {
    margin: 0 0 6px;
    font-size: clamp(25px, 4vw, 30px);
  }
  h3 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  section {
    margin-top: 56px;
    padding-top: 20px;
    border-top: var(--sse-line) solid var(--sse-ink);
  }
  p {
    max-width: 720px;
    margin: 0 0 14px;
  }
  .lead {
    margin: 12px 0 16px;
    font-size: 19px;
  }
  a {
    color: var(--sse-accent-ink);
    text-underline-offset: 3px;
  }
  .muted,
  figcaption {
    color: var(--sse-ink-muted);
  }
  .button {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 18px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ink);
    color: var(--sse-ground);
    font: inherit;
    font-weight: 500;
    text-decoration: none;
    cursor: pointer;
  }
  .button:hover {
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
  }
  figure {
    margin: 0;
  }
  figcaption {
    padding-top: 8px;
    font-size: 14px;
  }
  img {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
  }
  img.wide {
    aspect-ratio: 2.2;
  }
  .two,
  .three {
    display: grid;
    gap: 20px;
  }
  .two {
    grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr));
  }
  .three {
    grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
    gap: 28px 20px;
  }
  .three p {
    margin: 4px 0 0;
  }
  .three h3 {
    margin-top: 10px;
  }
  .pic {
    position: relative;
  }
  .mark {
    position: absolute;
    left: 10px;
    bottom: 10px;
    padding: 3px 8px;
    background: #14181c;
    color: #fff;
    font-size: 14px;
  }
  .lists {
    margin-top: 24px;
    gap: 24px 32px;
  }
  ul {
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    padding: 10px 0;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  .tag {
    flex: none;
    padding: 3px 6px;
    border: 1px solid currentColor;
    color: var(--sse-accent-ink);
    font-size: 13px;
    line-height: 1;
  }
  .card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 16px;
    border: var(--sse-line) solid var(--sse-ink);
    background: var(--sse-ground-raised);
  }
  .card h3 {
    margin: 0;
  }
  .card .line {
    margin: 0;
    font-family: var(--sse-font-mono);
    font-size: 15px;
    overflow-wrap: anywhere;
    user-select: all;
  }
  .card .button {
    margin-top: auto;
  }
  .said {
    min-height: 24px;
    margin: 8px 0;
    font-size: 14px;
  }
  .logo {
    display: grid;
    place-items: center;
    height: 190px;
    margin-bottom: 8px;
    background: var(--sse-ground-raised);
  }
  .logo.dark {
    background: #0b0f13;
  }
  .logo img {
    width: auto;
    height: 150px;
    max-width: 90%;
    aspect-ratio: auto;
    object-fit: contain;
  }
  dl {
    margin: 0 0 16px;
  }
  dl div {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
    gap: 4px 32px;
    padding: 12px 0;
    border-top: var(--sse-line) solid var(--sse-rule);
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0;
  }
</style>
