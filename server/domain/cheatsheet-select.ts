// Cheat sheets of a household (R21): a pure rule, applied to one dwelling of a building or to the electors an
// address does not place in a dwelling. The loader lives in server/services/field-doors.ts.
import { AGE_BANDS, CHEATSHEET_TARGETS, type AgeBand, type CheatsheetSituation, type CheatsheetTarget } from "../db/schema/cheatsheets.ts"
import type { VoterLevel } from "./voter-level.ts"

export interface HouseholdVoter {
  level: VoterLevel
  /** Null when the birth date is unknown. */
  band: AgeBand | null
}

/** What is known of a household: its electors of the current list, and what the last contact said. */
export interface Household {
  /** Electors of any level; those out of target (EU complementary lists) never count. */
  voters: readonly HouseholdVoter[]
  /** The latest contact met a household that is not on the electoral list. */
  nonRegisteredMet: boolean
}

export interface TargetedSheet {
  target: CheatsheetTarget
}

const targeted = (h: Household): HouseholdVoter[] => h.voters.filter((v) => v.level !== "hors_cible")

/** Electoral situations of a household, in display order. */
export function householdSituations(h: Household): CheatsheetSituation[] {
  const voters = targeted(h)
  const out: CheatsheetSituation[] = []
  if (voters.length === 0 || h.nonRegisteredMet) out.push("sans_inscrit")
  if (voters.some((v) => v.level === "fort")) out.push("abstention_forte")
  if (voters.some((v) => v.level === "nouvel_inscrit")) out.push("nouvel_inscrit")
  return out
}

/**
 * Targets whose cheat sheets a household gets: its situations first, then the distinct age bands of its targeted
 * voters in band order, or "generale" when no age is known.
 */
export function householdTargets(h: Household): CheatsheetTarget[] {
  const present = new Set(targeted(h).flatMap((v) => (v.band === null ? [] : [v.band])))
  const bands = AGE_BANDS.filter((b) => present.has(b))
  return [...householdSituations(h), ...(bands.length > 0 ? bands : (["generale"] as const))]
}

/** Cheat sheets of a household, in target order; keeps the order of `sheets` within a target. */
export function cheatsheetsForHousehold<T extends TargetedSheet>(h: Household, sheets: readonly T[]): T[] {
  return householdTargets(h).flatMap((t) => sheets.filter((s) => s.target === t))
}

const TARGET_ORDER = new Map<CheatsheetTarget, number>(CHEATSHEET_TARGETS.map((t, i) => [t, i]))

/** Rank of a target in display order: situations, age bands, then "generale". */
export const targetRank = (target: CheatsheetTarget): number => TARGET_ORDER.get(target) ?? CHEATSHEET_TARGETS.length
