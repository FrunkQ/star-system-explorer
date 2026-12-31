// The view modules this shell can mount. Adding a view is adding it here; the
// kernel is never touched (H8.1).
import type { ViewModule } from "../../ui-contract/src/index.ts";
import { systemChart } from "../../views/system-chart/src/index.ts";
import { bodyCard } from "../../views/body-card/src/index.ts";
import { cutaway } from "../../views/cutaway/src/index.ts";
import { body } from "../../views/body/src/index.ts";
import { compare } from "../../views/compare/src/index.ts";
import { POSTCARD_VIEWS } from "./postcards/screens.postcards.svelte.ts";
import { biosphere } from "../../views/biosphere/src/index.ts";
import { timeRuler } from "../../views/time-ruler/src/index.ts";
import { flowEditor } from "../../views/flow-editor/src/index.ts";
import { physicsDraft } from "../../views/physics-draft/src/index.ts";
import { packStack } from "../../views/pack-stack/src/index.ts";
import { screenComposer } from "../../views/screen-composer/src/index.ts";
import { dataViews } from "../../views/data-views/src/index.ts";
import { symbols } from "../../views/symbols/src/index.ts";
import { styles } from "../../views/styles/src/index.ts";
import { reference } from "../../views/reference/src/index.ts";
import { MORE_VIEWS } from "./screens.more.ts";
import { GAME_VIEWS } from "./screens.game.ts";
import { RENDER_VIEWS } from "./screens.renderer.ts";
import { RUN_VIEWS } from "./run/screens.run.ts";
import { EXOTIC_VIEWS } from "./screens.exotic.ts";
import { FORMATION_VIEWS } from "./screens.formation.ts";
import { SMALL_VIEWS } from "./screens.small.ts";
import { BLEND_VIEWS } from "./screens.blends.ts";
import { SYSTEM_EDIT_VIEWS } from "./screens.system-edit.ts";
import { BUILDER_VIEWS } from "./screens.builder.ts";
import { ATLAS_VIEWS } from "./atlas/screens.atlas.ts";
import { ROLLCALL_VIEWS } from "./rollcall/screens.rollcall.svelte.ts";
import { SCENARIO_VIEWS } from "./scenarios/screens.scenarios.svelte.ts";
import { ABOUT_VIEWS } from "./packs/about.svelte.ts";
import { TAG_VIEWS } from "./tags/your-tags.svelte.ts";

export const REGISTRY: readonly ViewModule[] = [systemChart, bodyCard, cutaway, body, compare, biosphere, timeRuler, flowEditor, physicsDraft, packStack, screenComposer, dataViews, symbols, styles, reference, ...MORE_VIEWS, ...GAME_VIEWS, ...RENDER_VIEWS, ...RUN_VIEWS, ...ATLAS_VIEWS, ...ROLLCALL_VIEWS, ...SCENARIO_VIEWS, ...ABOUT_VIEWS, ...TAG_VIEWS, ...POSTCARD_VIEWS, ...EXOTIC_VIEWS, ...FORMATION_VIEWS, ...SMALL_VIEWS, ...BLEND_VIEWS, ...SYSTEM_EDIT_VIEWS, ...BUILDER_VIEWS];
