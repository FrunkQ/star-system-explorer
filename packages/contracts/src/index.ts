// Generated protocol types (crates/sse-kernel/src/protocol.rs via ts-rs).
export type { Request } from "./generated/Request";
export type { Response } from "./generated/Response";
export type { Cost } from "./generated/Cost";
export type { TierDef } from "./generated/TierDef";
export type { OpInfo } from "./generated/OpInfo";
// The op table (Request::TABLE), written by the kernel's tests: each op's cost, reads, gm and answers.
export { OPS, readsOnly, needsOf, touchesOf, ALL_SCOPES } from "./generated/ops.ts";
export type { Op, Ask, Answer, Scope } from "./generated/ops.ts";
export { FACTS, FACT_FAMILIES, factRow } from "./generated/facts.ts";
export type { FactName, FactRow, FactShape, FactStability } from "./generated/facts.ts";
export type { InputSpec } from "./generated/InputSpec";
export type { AuthoredEdit } from "./generated/AuthoredEdit";
export type { JobSpec } from "./generated/JobSpec";
export type { DerivedValue } from "./generated/DerivedValue";
export type { EventSummary } from "./generated/EventSummary";
export type { FateEvent } from "./generated/FateEvent";
export type { FateSnapshot } from "./generated/FateSnapshot";
export type { FateStar } from "./generated/FateStar";
export type { FatePlanet } from "./generated/FatePlanet";
export type { FormationRequest } from "./generated/FormationRequest";
export type { TileRequest } from "./generated/TileRequest";
