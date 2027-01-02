// TG10: what the screens make of the kernel's one read of the tags.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tagRoles, tellRole, setTagKnown, findWords, groupAsk, knownWords, litChoices, litMarks, litSystems, matchesQuery, newTagId, offers, saidOf, sameTag, tagColour, tagCounts, tagLabel, tagsAsPack, tagsWithin, typeTag, removeTag, ruleWords, tagWhyWords, carried, dressTag, badgesOfSystems, canLight, shownTags, muteGroup, tagMutes, imageRefs, packLook, tagImage, type TagsRead, tagBlocks, draftTagBlock, dropTagBlock, tagForFlow } from "../src/index.ts";
import { withYours } from "../src/making.ts";
import type { OwnRule } from "../src/own-tag-rules.ts";
import type { PackDoc } from "../src/physics.ts";

const S = "u:t/sys:1";
const read: TagsRead = {
  things: {
    [`${S}/body:a`]: { name: "Orme", on: [{ tag: "owner.Red", by: "gm", tier: "secret" }, { tag: "resource.water", by: "rule", rule: "w", why: [{ field: "body.mass", value: 2e24 }], tier: "scanned" }] },
    [`${S}/body:b`]: { on: [{ tag: "owner.Blue", by: "gm", tier: "obvious", set_tier: true }], held: ["resource.water"] },
    "u:t/sys:2/construct:c": { name: "Lark", on: [{ tag: "owner.Red", by: "gm", tier: "secret" }, { tag: "owner.Blue", by: "gm", tier: "secret" }] },
  },
  tags: [
    { id: "owner.Red", label: "Red Syndicate", group: "owner", pack: "campaign" },
    { id: "owner.Blue", label: "Blue Fleet", group: "owner", colour: "#123456", pack: "campaign" },
    { id: "old", label: "Old", gone: true, pack: "campaign" },
    { id: "plain", label: "Plain", pack: "campaign" },
    { id: "resource.water", label: "water", group: "resource", source: "derived", pack: "sse.base-resources" },
  ],
  groups: [{ id: "owner", label: "Owner", pack: "campaign" }, { id: "resource", label: "Resources", pack: "sse.base-resources" }],
  tiers: ["obvious", "scanned", "surveyed", "secret"],
};

test("a group lights each of its tags in its own colour, on worlds, ships and whole systems", () => {
  const m = litMarks(read, { group: "owner" });
  assert.equal(m.title, "Owner");
  assert.deepEqual(m.key.map((k) => [k.label, k.count]), [["Blue Fleet", 2], ["Red Syndicate", 2]]);
  const [red, blue] = [tagColour(read, "owner.Red"), "#123456"];
  assert.notEqual(red, blue);
  assert.deepEqual(m.marks.get(`${S}/body:a`), [red]);
  assert.deepEqual(m.marks.get("u:t/sys:2/construct:c"), [blue, red], "two owners: both colours, in the key's order");
  assert.deepEqual([...litSystems(m, [S, "u:t/sys:2", "u:t/sys:20"])], [[S, [blue, red]], ["u:t/sys:2", [blue, red]]]);
  // A resource lights the same way, and one tag alone does.
  assert.deepEqual([...litMarks(read, { group: "resource" }).marks.keys()], [`${S}/body:a`]);
  assert.equal(litMarks(read, { tag: "owner.Red" }).marks.size, 2);
  assert.deepEqual(litChoices(read), [{ group: "owner", label: "Owner", count: 3 }, { group: "resource", label: "Resources", count: 1 }]);
});

test("tags of one group that nobody coloured never share a colour", () => {
  const many: TagsRead = { ...read, tags: Array.from({ length: 12 }, (_, i) => ({ id: `owner.t${i}`, label: `t${i}`, group: "owner", pack: "campaign" })) };
  assert.equal(new Set(many.tags.map((t) => tagColour(many, t.id))).size, 12);
});

test("a tag named for a colour has it, and a pack's colour is a colour or nothing", () => {
  assert.equal(tagColour(read, "owner.Red"), "#c0392b");
  const bad: TagsRead = { ...read, tags: [{ id: "x", label: "X", colour: "red}</style><script>", pack: "p" }] };
  assert.match(tagColour(bad, "x"), /^#[0-9a-f]{6}$/);
});

test("why a tag is on, and a rule of one's own, are said in the reader's units", () => {
  assert.equal(tagWhyWords([{ field: "body.obliquity", value: 3.0955 }]), "tilt of the spin axis from the orbit's pole: 177°");
  assert.match(ruleWords({ if: "range", field: "body.mass", above: 2.9860839338956896e25 }), /^mass is above 5(\.00)? M⊕$/);
});

test("Find matches a thing by a tag's words, any word of them, and its group", () => {
  const item = { label: "Orme", tags: findWords(read, `${S}/body:a`) };
  for (const q of ["#red", "#syndicate", "#red syndicate", "#owner/", "#water", "#owner.red"]) assert.ok(matchesQuery(item, q), q);
  assert.ok(!matchesQuery(item, "#blue"));
});

test("offers leave out what is on, held off, taken off the list or a pack's to work out", () => {
  assert.deepEqual(offers(read, `${S}/body:a`, "").map((t) => t.id), ["owner.Blue", "plain"]);
  assert.deepEqual(offers(read, `${S}/body:a`, "own").map((t) => t.id), ["owner.Blue"], "a group's name finds its tags");
});

test("a typed tag gets an id with no spaces, never one in use, in its group", () => {
  assert.equal(newTagId(read, "Gas  giants / rich", "owner"), "owner.gas-giants-rich");
  assert.equal(newTagId(read, "plain"), "plain-2");
  assert.equal(newTagId(read, "Émile Zola"), "emile-zola");
  assert.equal(newTagId(read, "赤い星"), "tag", "another alphabet: the label keeps the words");
  assert.deepEqual(groupAsk(read, " owner "), { group: "owner" });
  assert.deepEqual(groupAsk(read, "Trade"), { group: "trade-2", group_label: "Trade" });
  assert.equal(groupAsk(read, "  "), null);
  assert.equal(sameTag(read, "#red syndicate")?.id, "owner.Red");
});

test("who knows, and what the GM has said", () => {
  const [a, b] = [read.things[`${S}/body:a`]!, read.things[`${S}/body:b`]!];
  assert.equal(knownWords(read, a.on[0]!), "only you");
  assert.equal(knownWords(read, b.on[0]!), "everyone");
  assert.equal(knownWords(read, a.on[1]!), "players who have it scanned");
  assert.deepEqual([saidOf(read, `${S}/body:a`, "owner.Red"), saidOf(read, `${S}/body:b`, "resource.water"), saidOf(read, `${S}/body:a`, "resource.water")], [true, false, null]);
  assert.equal(tagLabel(read, "faction.Lost-Boys"), "Lost Boys");
  assert.equal(tagCounts(tagsWithin(read, S)).get("owner.Red"), 1);
});

test("typing a tag makes it, then puts it on; removing it takes it off everything in one Undo", async () => {
  const sent: unknown[] = [];
  const s = {
    seat: { authority: "gm" },
    send: async (i: unknown) => (sent.push(i), { status: "applied", event_id: "e" }),
    editTag: async (t: unknown) => (sent.push(t), { ok: true }),
  } as never;
  const noted: unknown[] = [];
  const ws = { desk: "build", noteApplied: (e: unknown) => noted.push(e) } as never;
  assert.equal(await typeTag(s, ws, read, `${S}/body:a`, "#Green Hand", "Owner"), null);
  assert.deepEqual(sent[0], { id: "owner.green-hand", label: "Green Hand", gone: false, colour: "#1f9d55", group: "owner" });
  assert.equal((sent[1] as { field: string }).field, "tag.owner.green-hand");
  assert.match((await typeTag(s, ws, read, `${S}/body:b`, "Water"))!, /worked out by a pack/);
  sent.length = noted.length = 0;
  assert.equal(await removeTag(s, ws, read, "owner.Red"), null);
  assert.equal((sent[0] as { edits: unknown[] }).edits.length, 2);
  assert.deepEqual(sent[1], { id: "owner.Red", gone: true });
  assert.equal(noted.length, 1);
});

test("an automatic tag and its declaration are kept and taken back together, and go in the pack to share", () => {
  const rule: OwnRule = { id: "yours.climate.Cold", tag: "climate.Cold", label: "Cold", when: { if: "range", field: "planet.surface_temperature", below: 150 }, applies_to: ["body"], group: { id: "climate", label: "Climate" } };
  const page = { id: "campaign.yours", version: "0.0.1", provides: { other: { pages: [{ id: "page-1" }] } } } as unknown as PackDoc;
  const on = withYours([page], "tag_rules", rule.id, { at: 0, doc: rule as never });
  const other = (on[0]!.provides as unknown as { other: Record<string, unknown> }).other;
  assert.deepEqual(other.tags, { groups: [{ id: "climate", label: "Climate" }], tags: [{ id: "climate.Cold", label: "Cold", source: "either", group: "climate" }] });
  assert.ok(other.pages, "what else is yours stays");
  assert.deepEqual(Object.keys((withYours(on, "tag_rules", rule.id, null)[0]!.provides as unknown as { other: object }).other), ["pages"]);
  const p = tagsAsPack(read, [rule], "Tags of Kestrel") as unknown as { id: string; provides: { other: { tags: { groups: { id: string }[]; tags: { id: string; pack?: string }[] }; tag_rules: object[] } } };
  assert.equal(p.id, "local.tags-of-kestrel");
  assert.deepEqual(p.provides.other.tags.tags.map((t) => t.id), ["owner.Red", "owner.Blue", "plain", "climate.Cold"], "a tag taken off the list and a pack's own stay behind");
  assert.deepEqual(p.provides.other.tags.groups.map((g) => g.id), ["owner", "climate"]);
  assert.ok(p.provides.other.tags.tags.every((t) => t.pack === undefined));
});

test("one role is told of a tag, or kept from it; telling everyone or no one takes such words back", async () => {
  const a = `${S}/body:a`;
  const sent: Record<string, unknown>[] = [];
  const row = (audience: string, label: string, landmark: string) => ({ audience, label, landmark, rung: "", rung_label: "", top: false, exceptions: [], cover: [] });
  const s = {
    seat: { authority: "gm" },
    knownTo: async (_: string, field: string) => (assert.equal(field, "tag.owner.Red"), { ok: true, value: { address: a, at_s: 0, audiences: [row("everyone", "The table", "gm_only"), row("nav", "Navigator", "known"), row("gun", "Gunner", "gm_only")] } }),
    send: async (i: Record<string, unknown>) => (sent.push(i), { status: "applied", event_id: "1", state_hash: "", affected: [] }),
  } as unknown as Parameters<typeof tagRoles>[0];
  const ws = {} as Parameters<typeof tagRoles>[1];
  const on = { tag: "owner.Red", by: "gm" as const, tier: "secret", told: { nav: true } };
  const [nav, gun] = await tagRoles(s, ws, a, on);
  assert.deepEqual([nav, gun], [{ audience: "nav", label: "Navigator", sees: true, told: true }, { audience: "gun", label: "Gunner", sees: false }]);
  assert.equal(await tellRole(s, ws, a, on, gun!), null);
  assert.equal(await tellRole(s, ws, a, on, nav!), null);
  assert.deepEqual(sent.map((i) => [i.kind, i.audience, i.field, i.landmark]), [["set_known", "gun", "tag.owner.Red", "known"], ["set_known", "nav", "tag.owner.Red", null]]);
  sent.length = 0;
  await setTagKnown(s, ws, read, a, on, "all").catch(() => null);
  assert.deepEqual([sent[0]!.kind, sent[0]!.audience, sent[0]!.landmark], ["set_known", "nav", null]);
});

test("a flow's tag block is drafted, changed and taken out as edits of the one draft", () => {
  const doc = { id: "f", nodes: [{ id: "law", atom: "x" }, { id: "t", atom: "tag.add", params: { above: 1 }, config: { tag: "plain", unit: "km" } }], wires: [{ from: "law.y", to: "t.value" }], inputs: [], publishes: [] };
  assert.deepEqual(tagBlocks(doc), [{ node: "t", tag: "plain", off: false, from: "law.y", above: 1 }]);
  const ws = { notePhysics() {} } as never as { changes?: { draft: { items: unknown[] } | null } } & Parameters<typeof draftTagBlock>[1];
  const s = { flowDoc: () => ({ doc, pack: "p" }) } as never;
  // Changed: the pack's own unit stays.
  draftTagBlock(s, ws, "f", { node: "t", tag: "old", off: true, from: "law.y", above: 3 });
  const changed = [{ do: "remove_node", id: "t" }, { do: "add_node", id: "t", atom: "tag.remove", params: { above: 3 }, config: { tag: "old", unit: "km" } }, { do: "wire", from: "law.y", to: "t.value" }];
  assert.deepEqual(ws.changes!.draft!.items, [{ flow: "f", edits: changed }]);
  // Two new ones of one name keep apart, and leave the first alone.
  assert.equal(draftTagBlock(s, ws, "f", { tag: "owner.Red", off: false, from: "law.y", above: 0 }), "tag-Red");
  assert.equal(draftTagBlock(s, ws, "f", { tag: "owner.Red", off: false, from: "law.y", above: 9 }), "tag-Red-2");
  assert.equal((ws.changes!.draft!.items[0] as { edits: unknown[] }).edits.length, 7);
  dropTagBlock(ws, "f", "t");
  assert.deepEqual((ws.changes!.draft!.items[0] as { edits: { do: string; id?: string }[] }).edits.filter((e) => e.id === "t"), [{ do: "remove_node", id: "t" }]);
});

test("a flow may put on a tag a pack declares, by its label, or a new one of the campaign's", async () => {
  const made: unknown[] = [];
  const s = { editTag: async (t: unknown) => (made.push(t), { ok: true }) } as never;
  assert.deepEqual(await tagForFlow(s, read, "Water"), { ok: true, id: "resource.water" });
  assert.equal(made.length, 0);
  assert.deepEqual(await tagForFlow(s, read, "#Long year"), { ok: true, id: "long-year" });
  assert.equal(made.length, 1);
  assert.equal((await tagForFlow(s, read, "  ")).ok, false);
});

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const dressed: TagsRead = {
  ...read,
  tags: [
    { id: "owner.Earth", label: "Earth", group: "owner", colour: "#2244cc", carries: { image: "asset:earth" }, pack: "campaign" },
    { id: "owner.Mars", label: "Mars", group: "owner", pack: "campaign" },
  ],
  groups: [{ id: "owner", label: "Political control", colour: "#ffffff", carries: { image: "builtin:seal", style: "glass towers" }, pack: "campaign" }],
  things: {
    [`${S}/body:a`]: { on: [{ tag: "owner.Earth", by: "gm", tier: "secret" }] },
    [`${S}/body:b`]: { on: [{ tag: "owner.Mars", by: "gm", tier: "secret" }] },
  },
  images: { "asset:earth": { src: PNG }, "builtin:seal": { src: PNG.replace("Ggo", "Ggp"), mono: true } },
};

test("a group's colour and picture are its tags' until one has its own, and any other kind the same way", () => {
  assert.deepEqual(["owner.Earth", "owner.Mars"].map((t) => tagColour(dressed, t)), ["#2244cc", "#ffffff"]);
  assert.equal(tagImage(dressed, "owner.Earth")?.src, PNG);
  assert.equal(tagImage(dressed, "owner.Mars")?.mono, true);
  assert.equal(carried(dressed, "owner.Earth", "style"), "glass towers");
  assert.deepEqual(imageRefs(dressed), ["asset:earth", "builtin:seal"]);
  // Not held, or not a picture: a dot, never a broken or a running one.
  const svg = "data:image/svg+xml;base64,PHN2Zz4=";
  for (const image of ["asset:gone", svg, "https://example.com/x.png"]) assert.equal(tagImage({ ...dressed, groups: [], tags: [{ id: "x", label: "X", carries: { image }, pack: "p" }] }, "x"), undefined, image);
  const m = litMarks(dressed, { group: "owner" });
  assert.equal(m.badges.get(`${S}/body:a`)?.[0]?.picture?.src, PNG);
  assert.equal(badgesOfSystems(m, [S, "u:t/sys:9"]).get(S)?.length, 2);
  assert.equal(badgesOfSystems(m, [S, "u:t/sys:9"]).size, 1);
});

test("a category mutes its names, colours and images on the map, one by one", async () => {
  const muted = (mute: string): TagsRead => ({ ...dressed, groups: dressed.groups.map((g) => (g.id === "owner" ? { ...g, carries: { ...g.carries, mute } } : g)) });
  const at = (r: TagsRead) => { const m = litMarks(r, { group: "owner" }); return [m.marks.get(`${S}/body:a`)?.length ?? 0, m.badges.get(`${S}/body:a`)?.[0]]; };
  const picture = { src: PNG };
  assert.deepEqual(at(dressed), [1, { tag: "owner.Earth", picture, name: "Earth" }]);
  assert.deepEqual(at(muted("names")), [1, { tag: "owner.Earth", picture }]);
  assert.deepEqual(at(muted("colours images")), [0, { tag: "owner.Earth", name: "Earth" }]);
  assert.deepEqual(at(muted("names colours images")), [0, undefined]);
  assert.equal(litMarks(muted("names colours images"), { group: "owner" }).key.length, 2, "the key still says what is lit");
  assert.equal(tagMutes(muted("none"), "owner.Earth").size, 0);
  const sent: unknown[] = [];
  const s = { editTagGroup: async (t: unknown) => (sent.push(t), { ok: true }) } as never;
  const own = (pack: string) => ({ id: "g", label: "G", pack });
  await muteGroup(s, own("campaign"), new Set(["images", "names"]));
  await muteGroup(s, own("campaign"), new Set());
  await muteGroup(s, own("some.pack"), new Set());
  assert.deepEqual(sent, ["names images", "", "none"].map((mute) => ({ id: "g", carries: { mute } })));
});

test("a tag typed into a group with a colour takes none of its own; dressing asks for what changed only", async () => {
  const sent: unknown[] = [];
  const s = {
    seat: { authority: "gm" },
    send: async () => ({ status: "applied", event_id: "e" }),
    editTag: async (t: unknown) => (sent.push(t), { ok: true }),
    editTagGroup: async (t: unknown) => (sent.push(t), { ok: true }),
  } as never;
  assert.equal(await typeTag(s, { desk: "build", noteApplied: () => {} } as never, dressed, `${S}/body:a`, "Ceres", "Political control"), null);
  assert.deepEqual(sent.pop(), { id: "owner.ceres", label: "Ceres", gone: false, group: "owner" });
  await dressTag(s, { tag: "owner.Mars" }, { colour: "#cc2200" });
  await dressTag(s, { group: "owner" }, { image: "" });
  assert.deepEqual(sent, [{ id: "owner.Mars", colour: "#cc2200" }, { id: "owner", carries: { image: "" } }]);
});

test("tags shared as a pack take their pictures with them, and a pack's own look is known apart from the GM's", () => {
  const p = tagsAsPack(dressed, [], "Flags") as unknown as { provides: { other: { tags: { groups: { carries: object }[]; tags: { carries?: object }[] } } } };
  assert.deepEqual(p.provides.other.tags.tags.map((t) => t.carries), [{ image: PNG }, undefined]);
  assert.deepEqual(p.provides.other.tags.groups[0]!.carries, { style: "glass towers", image: "builtin:seal" });
  assert.equal(packLook([p as unknown as PackDoc], { tag: "owner.Earth" }).colour, "#2244cc");
  assert.deepEqual(packLook([], { tag: "owner.Earth" }), {});
});

test("a group turned off appears nowhere a screen reads, and is still there to be turned on", async () => {
  const off: TagsRead = { ...dressed, groups: dressed.groups.map((g) => (g.id === "owner" ? { ...g, carries: { ...g.carries, off: "yes" } } : g)) };
  const r = shownTags(off);
  assert.equal(shownTags(dressed), dressed, "nothing off: the read as it is");
  assert.equal(r.groups.some((g) => g.id === "owner") || r.tags.some((t) => t.id.startsWith("owner.")) || JSON.stringify(r.things).includes("owner."), false);
  assert.equal(litChoices(r).some((c) => c.group === "owner"), false);
  assert.deepEqual(offers(r, `${S}/body:b`, "Earth"), []);
  assert.equal(canLight(r, { group: "owner" }) || canLight(r, { tag: "owner.Earth" }), false);
  assert.equal(r.whole, off);
  // Typing one of its tags says where it went, and makes no second one.
  const s = { seat: { authority: "gm" }, editTag: async () => assert.fail("made"), send: async () => assert.fail("put on") } as never;
  for (const [words, group] of [["Earth", ""], ["Ceres", "Political control"]] as const) assert.match((await typeTag(s, { desk: "build" } as never, r, `${S}/body:b`, words, group))!, /turned off in this world/);
});
