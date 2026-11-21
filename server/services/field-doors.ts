// Doors of an itinerary as handed to the canvassers, shared by the field link (U12) and the printed sheet (U13)
// so both apply the same name rule (KTD7) and never carry a birthplace (R25).
import { and, asc, eq, inArray } from "drizzle-orm"
import { unitsByAddress, type UnitView } from "./dwelling-units.ts"
import type { AppContext } from "../context.ts"
import type { AgeBand, CheatsheetTarget } from "../db/schema/cheatsheets.ts"
import { addresses, cheatsheets, electors, itineraryDoors, registrations, visits } from "../db/schema/index.ts"
import { ageAt, ageBand } from "../domain/age.ts"
import { cheatsheetsForHousehold, targetRank, type HouseholdVoter } from "../domain/cheatsheet-select.ts"
import type { VoterLevel } from "../domain/voter-level.ts"
import { computeAddressStatuses } from "./address-status.ts"
import { addressLabel, currentRepImportId } from "./current-list.ts"
import { loadCurrentVoterLevels } from "./voter-levels.ts"

export interface DoorVoter {
  birthName: string | null
  usageName: string | null
  firstNames: string | null
}

export interface DoorCheatsheet {
  id: string
  target: CheatsheetTarget
  title: string
  body: string
}

/** Last passage at a door: date and outcome only, never the dwelling nor the remarks (KTD7). */
export interface DoorPassage {
  visitDate: string
  contact: "obtenu" | "absent" | null
  toRevisit: boolean
  toAccompany: boolean
  qualification: "non_habitation" | "logement_vide" | "residence_secondaire" | null
}

export interface CanvassDoor {
  addressId: string
  position: number
  label: string
  lat: number
  lon: number
  dwellings: number | null
  /** Age bands of the targeted voters (hors cible excluded). */
  ageBands: AgeBand[]
  /**
   * Cheat sheets of the electors the address does not place in a dwelling: everyone in a house, the remaining
   * dwellings in a building. Ids of `usedCheatsheets`, in display order.
   */
  cheatsheetIds: string[]
  lastPassage: DoorPassage | null
  /** Dwellings of the building, with their latest feedback (15/10/2026); labels carry no name. */
  units: DoorUnit[]
  /** Time of the latest feedback recorded on the door, any source; null when none. */
  lastRecordedAt: number | null
  /** Names of the targeted voters, empty unless `namesAllowed` was true. */
  voters: DoorVoter[]
}

/**
 * A dwelling with the cheat sheets of its own household. The sheets tell the electoral situation of that household
 * (never who, never why): accepted for the field link and the printed sheet when the criterion was chosen.
 */
export interface DoorUnit extends UnitView {
  cheatsheetIds: string[]
}

type CheatsheetRow = typeof cheatsheets.$inferSelect

/** Cheat sheet order: target (situations, age bands, general), then position, then last update. */
export function compareCheatsheets(a: CheatsheetRow, b: CheatsheetRow): number {
  return targetRank(a.target) - targetRank(b.target) || a.position - b.position || a.updatedAt - b.updatedAt
}

/** Every cheat sheet, in target then position order. */
export function orderedCheatsheets(ctx: AppContext): DoorCheatsheet[] {
  return ctx.db
    .select()
    .from(cheatsheets)
    .all()
    .sort(compareCheatsheets)
    .map((s) => ({ id: s.id, target: s.target, title: s.title, body: s.body }))
}

/** The cheat sheets at least one door or dwelling refers to, in display order. */
export function usedCheatsheets(ctx: AppContext, doors: readonly CanvassDoor[]): DoorCheatsheet[] {
  const used = new Set(doors.flatMap((d) => [...d.cheatsheetIds, ...d.units.flatMap((u) => u.cheatsheetIds)]))
  return orderedCheatsheets(ctx).filter((s) => used.has(s.id))
}

/** Scope of the electors an address does not place in a dwelling. */
const ADDRESS_SCOPE = ""

/**
 * Electors of the current list at each address, grouped by dwelling (key: unit id, or ADDRESS_SCOPE). An elector
 * whose dwelling is unknown or was removed stays at the address. Levels and age bands only, never an identity.
 */
function householdsByAddress(
  ctx: AppContext,
  ids: readonly string[],
  levels: ReadonlyMap<string, VoterLevel>,
  activeUnits: ReadonlySet<string>,
): Map<string, Map<string, HouseholdVoter[]>> {
  const out = new Map<string, Map<string, HouseholdVoter[]>>()
  const importId = currentRepImportId(ctx.db)
  if (importId === null || ids.length === 0) return out
  const now = ctx.now()
  const rows = ctx.db
    .select({
      electorId: registrations.electorId,
      addressId: registrations.addressId,
      unitId: registrations.dwellingUnitId,
      birthDate: electors.birthDate,
    })
    .from(registrations)
    .innerJoin(electors, eq(electors.id, registrations.electorId))
    .where(and(eq(registrations.importId, importId), inArray(registrations.addressId, [...ids])))
    .all()
  // One entry per elector and address; a registration that names a known dwelling wins over one that does not.
  const placed = new Map<string, { addressId: string; scope: string; voter: HouseholdVoter }>()
  for (const r of rows) {
    if (r.addressId === null) continue
    const key = `${r.addressId}\u0000${r.electorId}`
    const scope = r.unitId !== null && activeUnits.has(r.unitId) ? r.unitId : ADDRESS_SCOPE
    const known = placed.get(key)
    if (known && (known.scope !== ADDRESS_SCOPE || scope === ADDRESS_SCOPE)) continue
    const level = levels.get(r.electorId) ?? "inconnu"
    placed.set(key, { addressId: r.addressId, scope, voter: { level, band: ageBand(ageAt(r.birthDate, now)) } })
  }
  for (const { addressId, scope, voter } of placed.values()) {
    const scopes = out.get(addressId) ?? new Map<string, HouseholdVoter[]>()
    scopes.set(scope, [...(scopes.get(scope) ?? []), voter])
    out.set(addressId, scopes)
  }
  return out
}

/** Names of the targeted voters of each address (never the birthplace, never the hors cible electors). */
function votersByAddress(ctx: AppContext, ids: readonly string[], levels: ReadonlyMap<string, VoterLevel>): Map<string, DoorVoter[]> {
  const out = new Map<string, DoorVoter[]>()
  const importId = currentRepImportId(ctx.db)
  if (importId === null || ids.length === 0) return out
  const rows = ctx.db
    .select({
      electorId: registrations.electorId,
      addressId: registrations.addressId,
      birthName: electors.birthName,
      usageName: electors.usageName,
      firstNames: electors.firstNames,
    })
    .from(registrations)
    .innerJoin(electors, eq(electors.id, registrations.electorId))
    .where(and(eq(registrations.importId, importId), inArray(registrations.addressId, [...ids])))
    .orderBy(asc(registrations.bureau), asc(registrations.orderNumber))
    .all()
  const seen = new Set<string>()
  for (const r of rows) {
    if (r.addressId === null || seen.has(r.electorId)) continue
    seen.add(r.electorId)
    if ((levels.get(r.electorId) ?? "inconnu") === "hors_cible") continue
    const list = out.get(r.addressId) ?? []
    list.push({ birthName: r.birthName, usageName: r.usageName, firstNames: r.firstNames })
    out.set(r.addressId, list)
  }
  return out
}

/** Ordered doors of an itinerary. Callers still pass the result through `anonymize` as a second guard. */
export function canvassDoors(ctx: AppContext, itineraryId: string, options: { namesAllowed: boolean }): CanvassDoor[] {
  const doors = ctx.db
    .select({
      addressId: itineraryDoors.addressId,
      position: itineraryDoors.position,
      number: addresses.number,
      rep: addresses.rep,
      streetName: addresses.streetName,
      lat: addresses.lat,
      lon: addresses.lon,
    })
    .from(itineraryDoors)
    .innerJoin(addresses, eq(addresses.id, itineraryDoors.addressId))
    .where(eq(itineraryDoors.itineraryId, itineraryId))
    .orderBy(asc(itineraryDoors.position))
    .all()
  const ids = doors.map((d) => d.addressId)
  const statuses = new Map(computeAddressStatuses(ctx, { addressIds: ids }).map((s) => [s.addressId, s]))
  const sheets = orderedCheatsheets(ctx)

  const units = unitsByAddress(ctx, ids)
  const activeUnits = new Set([...units.values()].flatMap((list) => list.map((u) => u.id)))

  type VisitRow = typeof visits.$inferSelect
  const later = (v: VisitRow, than: VisitRow | undefined): boolean =>
    !than || v.visitDate > than.visitDate || (v.visitDate === than.visitDate && v.recordedAt > than.recordedAt)
  const last = new Map<string, VisitRow>()
  const latestRecorded = new Map<string, number>()
  // Latest feedback that met someone, per dwelling (unit id) or per address for those that name no known dwelling:
  // it says whether the household met is registered. An absence at a later visit does not erase it.
  const lastMet = new Map<string, VisitRow>()
  if (ids.length > 0) {
    for (const v of ctx.db.select().from(visits).where(inArray(visits.addressId, ids)).all()) {
      if (v.qualification === "annulation") continue
      latestRecorded.set(v.addressId, Math.max(latestRecorded.get(v.addressId) ?? 0, v.recordedAt))
      if (later(v, last.get(v.addressId))) last.set(v.addressId, v)
      if (v.contact === "obtenu" || v.nonRegistered) {
        const scope = v.dwellingUnitId !== null && activeUnits.has(v.dwellingUnitId) ? v.dwellingUnitId : v.addressId
        if (later(v, lastMet.get(scope))) lastMet.set(scope, v)
      }
    }
  }
  const levels = loadCurrentVoterLevels(ctx.db)
  const voters = options.namesAllowed ? votersByAddress(ctx, ids, levels) : new Map<string, DoorVoter[]>()
  const households = householdsByAddress(ctx, ids, levels, activeUnits)
  const sheetIds = (scopes: Map<string, HouseholdVoter[]> | undefined, scope: string, visitScope: string): string[] =>
    cheatsheetsForHousehold({ voters: scopes?.get(scope) ?? [], nonRegisteredMet: lastMet.get(visitScope)?.nonRegistered ?? false }, sheets).map(
      (s) => s.id,
    )

  return doors.map((d) => {
    const status = statuses.get(d.addressId)
    const bands = status?.ageBands ?? []
    const p = last.get(d.addressId)
    const scopes = households.get(d.addressId)
    return {
      addressId: d.addressId,
      position: d.position,
      label: addressLabel(d),
      lat: d.lat,
      lon: d.lon,
      dwellings: status?.dwellings ?? null,
      ageBands: bands,
      cheatsheetIds: sheetIds(scopes, ADDRESS_SCOPE, d.addressId),
      lastPassage: p
        ? {
            visitDate: p.visitDate,
            contact: p.contact,
            toRevisit: p.toRevisit,
            toAccompany: p.toAccompany,
            qualification: p.qualification === "annulation" ? null : p.qualification,
          }
        : null,
      units: (units.get(d.addressId) ?? []).map((u) => ({ ...u, cheatsheetIds: sheetIds(scopes, u.id, u.id) })),
      lastRecordedAt: latestRecorded.get(d.addressId) ?? null,
      voters: voters.get(d.addressId) ?? [],
    }
  })
}
