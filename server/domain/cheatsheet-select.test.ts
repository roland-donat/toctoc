import { describe, expect, it } from "vitest"
import { cheatsheetsForHousehold, householdSituations, householdTargets, type HouseholdVoter } from "./cheatsheet-select.ts"

const sheets = [
  { id: "a", target: "18-25" as const },
  { id: "b", target: "26-40" as const },
  { id: "c", target: "61+" as const },
  { id: "d", target: "61+" as const },
  { id: "e", target: "generale" as const },
  { id: "r", target: "sans_inscrit" as const },
  { id: "m", target: "abstention_forte" as const },
  { id: "n", target: "nouvel_inscrit" as const },
]

const voter = (level: HouseholdVoter["level"], band: HouseholdVoter["band"]): HouseholdVoter => ({ level, band })
const ids = (voters: HouseholdVoter[], nonRegisteredMet = false) =>
  cheatsheetsForHousehold({ voters, nonRegisteredMet }, sheets).map((s) => s.id)

describe("cheatsheetsForHousehold", () => {
  it("returns the 18-25 and 61+ sheets for a household with a 22-year-old and a 70-year-old", () => {
    expect(ids([voter("votant", "61+"), voter("votant", "18-25")])).toEqual(["a", "c", "d"])
  })

  it("does not duplicate a band present several times", () => {
    expect(ids([voter("votant", "61+"), voter("moyen", "61+")])).toEqual(["c", "d"])
  })

  it("returns the registration and general sheets for a household without a targeted voter", () => {
    expect(ids([])).toEqual(["r", "e"])
  })

  it("never counts an elector out of target, neither for the age nor for the situation", () => {
    expect(ids([voter("hors_cible", "18-25")])).toEqual(["r", "e"])
    expect(ids([voter("hors_cible", "18-25"), voter("votant", "26-40")])).toEqual(["b"])
  })

  it("puts the mobilization sheets of a strong abstainer and of a new registrant before the age sheets", () => {
    expect(ids([voter("fort", "26-40")])).toEqual(["m", "b"])
    expect(ids([voter("nouvel_inscrit", "18-25")])).toEqual(["n", "a"])
    expect(ids([voter("fort", "61+"), voter("nouvel_inscrit", "18-25")])).toEqual(["m", "n", "a", "c", "d"])
  })

  it("gives no situation sheet to a voter or to an occasional abstainer", () => {
    expect(householdSituations({ voters: [voter("votant", "26-40"), voter("moyen", "26-40"), voter("inconnu", null)], nonRegisteredMet: false })).toEqual([])
  })

  it("adds the registration sheet when the household met is not registered, voters or not", () => {
    expect(ids([voter("votant", "26-40")], true)).toEqual(["r", "b"])
    expect(ids([], true)).toEqual(["r", "e"])
  })

  it("falls back to the general sheets when no targeted voter has a known age", () => {
    expect(householdTargets({ voters: [voter("fort", null)], nonRegisteredMet: false })).toEqual(["abstention_forte", "generale"])
  })
})
