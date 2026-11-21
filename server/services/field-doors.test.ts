import { eq, inArray, ne } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"
import { createTestContext } from "../../tests/helpers.ts"
import type { AppContext } from "../context.ts"
import { cheatsheets, dwellingUnits, electors, imports, itineraries, itineraryDoors, registrations } from "../db/schema/index.ts"
import { canvassDoors, usedCheatsheets, type CanvassDoor } from "./field-doors.ts"
import { P, seedAddresses } from "./route-builder.test-support.ts"
import { recordVisit } from "./visits.ts"

// Fictional data only. Cheat sheets per dwelling (R21): each known dwelling of a building gets the sheets of its own
// targeted voters; the electors no dwelling places, and the houses, follow the same rule at the address.
const NOW = new Date("2027-03-01T10:00:00Z")

let ctx: AppContext
let seq = 0

const uuid = (): string => `00000000-0000-4000-8000-${String((seq += 1)).padStart(12, "0")}`

function unit(id: string, addressId: string, label: string, registrationIds: string[], retired = false): void {
  ctx.db
    .insert(dwellingUnits)
    .values({ id, addressId, label, labelKey: label.toLowerCase(), source: "liste", createdAt: 0, retiredAt: retired ? 1 : null })
    .run()
  if (registrationIds.length > 0) ctx.db.update(registrations).set({ dwellingUnitId: id }).where(inArray(registrations.id, registrationIds)).run()
}

function born(electorId: string, birthDate: string): void {
  ctx.db.update(electors).set({ birthDate }).where(eq(electors.id, electorId)).run()
}

function doors(): Map<string, CanvassDoor> {
  return new Map(canvassDoors(ctx, "it", { namesAllowed: false }).map((d) => [d.addressId, d]))
}

const unitSheets = (door: CanvassDoor | undefined): Record<string, string[]> =>
  Object.fromEntries((door?.units ?? []).map((u) => [u.label, u.cheatsheetIds]))

beforeEach(() => {
  ctx = createTestContext({ now: NOW }).ctx
  seq = 0
  // bat: e1 strong abstainer, e2 voter, e3 occasional abstainer, e4 EU voter (out of target), e5 voter.
  // house: e6 voter. empty: nobody.
  seedAddresses(ctx, [
    { id: "bat", at: P(100, 0), voters: ["fort", "votant", "moyen", "hors_cible", "votant"], dwellings: 6 },
    { id: "house", at: P(200, 0), voters: ["votant"] },
    { id: "empty", at: P(300, 0) },
  ])
  born("e1", "2004-05-01") // 18-25
  born("e2", "1950-05-01") // 61+
  born("e4", "2004-05-01") // out of target: its age never counts
  // e3, e5, e6 keep 1980-01-01: 41-60.
  unit("u1", "bat", "Appartement 1", ["r1"])
  unit("u2", "bat", "Appartement 2", ["r2"])
  unit("u3", "bat", "Appartement 3", ["r4"])
  unit("u4", "bat", "Appartement 4", [])
  unit("u9", "bat", "Appartement 9", ["r5"], true)
  ctx.db
    .insert(cheatsheets)
    .values([
      { id: "s-gen", target: "generale", title: "General", body: "x", position: 0, updatedAt: 0 },
      { id: "s-old", target: "61+", title: "Seniors", body: "x", position: 0, updatedAt: 0 },
      { id: "s-mid", target: "41-60", title: "Middle", body: "x", position: 0, updatedAt: 0 },
      { id: "s-young", target: "18-25", title: "Young", body: "x", position: 0, updatedAt: 0 },
      { id: "s-new", target: "nouvel_inscrit", title: "New registrant", body: "x", position: 0, updatedAt: 0 },
      { id: "s-abst", target: "abstention_forte", title: "Mobilization", body: "x", position: 0, updatedAt: 0 },
      { id: "s-reg", target: "sans_inscrit", title: "Registration", body: "x", position: 0, updatedAt: 0 },
    ])
    .run()
  ctx.db
    .insert(itineraries)
    .values({ id: "it", createdAt: NOW.getTime(), name: null, zone: "{}", startLat: 47.6, startLon: -2.75, durationMinutes: 60, totalSeconds: 600 })
    .run()
  ;["bat", "house", "empty"].forEach((addressId, position) =>
    ctx.db
      .insert(itineraryDoors)
      .values({ itineraryId: "it", addressId, position, serviceSeconds: 120, walkSecondsFromPrevious: 60, priority: 10, manual: false })
      .run(),
  )
})

describe("canvassDoors, cheat sheets per dwelling", () => {
  it("gives each known dwelling the sheets of its own targeted voters, situations first", () => {
    const bat = doors().get("bat")
    expect(unitSheets(bat)).toEqual({
      // The strong abstainer aged 18-25: mobilization, then the age.
      "Appartement 1": ["s-abst", "s-young"],
      // A voter aged 61+: the age only.
      "Appartement 2": ["s-old"],
      // Only an EU voter, who is never a target: as a dwelling without a voter.
      "Appartement 3": ["s-reg", "s-gen"],
      // Known dwelling without anyone on the list.
      "Appartement 4": ["s-reg", "s-gen"],
    })
  })

  it("keeps at the address the electors no dwelling places, a removed dwelling included", () => {
    // e3 (no dwelling) and e5 (removed dwelling), both 41-60, neither a strong abstainer.
    expect(doors().get("bat")?.cheatsheetIds).toEqual(["s-mid"])
  })

  it("keeps the rule of the address for a house and for an address without a voter", () => {
    const all = doors()
    expect(all.get("house")?.cheatsheetIds).toEqual(["s-mid"])
    expect(all.get("house")?.units).toEqual([])
    expect(all.get("empty")?.cheatsheetIds).toEqual(["s-reg", "s-gen"])
  })

  it("adds the registration sheet where the household met is not registered, for the dwelling or the house only", () => {
    recordVisit(ctx, { id: uuid(), addressId: "bat", source: "lien", visitDate: "2027-02-20", contact: "obtenu", dwellingUnitId: "u2", nonRegistered: true })
    recordVisit(ctx, { id: uuid(), addressId: "house", source: "lien", visitDate: "2027-02-20", contact: "obtenu", nonRegistered: true })
    let all = doors()
    expect(unitSheets(all.get("bat"))["Appartement 2"]).toEqual(["s-reg", "s-old"])
    expect(unitSheets(all.get("bat"))["Appartement 1"]).toEqual(["s-abst", "s-young"])
    expect(all.get("bat")?.cheatsheetIds).toEqual(["s-mid"])
    expect(all.get("house")?.cheatsheetIds).toEqual(["s-reg", "s-mid"])

    // An absence later does not erase it; a later contact without the mention does.
    recordVisit(ctx, { id: uuid(), addressId: "house", source: "lien", visitDate: "2027-02-22", contact: "absent" })
    expect(doors().get("house")?.cheatsheetIds).toEqual(["s-reg", "s-mid"])
    recordVisit(ctx, { id: uuid(), addressId: "house", source: "lien", visitDate: "2027-02-24", contact: "obtenu" })
    all = doors()
    expect(all.get("house")?.cheatsheetIds).toEqual(["s-mid"])
  })

  it("gives the new registrant sheet to the dwelling of an elector absent from the 2026 list", () => {
    // The emargement was matched against an older list on which everyone but e2 was registered.
    ctx.db.insert(imports).values({ id: "rep-ref", kind: "rep", importedAt: 0, rowCount: 0, isCurrent: false }).run()
    ctx.db.insert(imports).values({ id: "em", kind: "emargement", importedAt: 1, rowCount: 0, isCurrent: true, referenceImportId: "rep-ref" }).run()
    const current = ctx.db.select().from(registrations).where(ne(registrations.electorId, "e2")).all()
    for (const r of current) ctx.db.insert(registrations).values({ ...r, id: `ref-${r.id}`, importId: "rep-ref", dwellingUnitId: null }).run()
    expect(unitSheets(doors().get("bat"))["Appartement 2"]).toEqual(["s-new", "s-old"])
  })

  it("lists once, in display order, the sheets the doors and dwellings refer to", () => {
    ctx.db.insert(cheatsheets).values({ id: "s-unused", target: "26-40", title: "Unused", body: "x", position: 0, updatedAt: 0 }).run()
    const used = usedCheatsheets(ctx, [...doors().values()])
    expect(used.map((s) => s.id)).toEqual(["s-reg", "s-abst", "s-young", "s-mid", "s-old", "s-gen"])
  })

  it("carries no name with the sheets of a dwelling", () => {
    const text = JSON.stringify(canvassDoors(ctx, "it", { namesAllowed: false }))
    expect(/NOM\d|Prenom\d/.test(text)).toBe(false)
  })
})
