import { describe, expect, it } from "vitest"
import { distanceMeters, LEAVE_PENALTY_SECONDS, proximityCosts } from "./proximity.ts"

// Fictional points: about 1.1 m per 1e-5 degree of latitude.
const start = { lat: 47.6, lon: -2.75 }
const a = { lat: 47.601, lon: -2.75 }
const aNext = { lat: 47.60115, lon: -2.75 } // ~17 m from a
const far = { lat: 47.602, lon: -2.75 } // ~111 m from a

describe("distanceMeters", () => {
  it("measures a north-south step in metres", () => {
    expect(distanceMeters(start, a)).toBeCloseTo(111.2, 0)
  })
})

describe("proximityCosts", () => {
  const durations = [
    [0, 80, 90, 160],
    [80, 0, 12, 80],
    [90, 12, 0, 70],
    [160, 80, 70, 0],
  ]
  const costs = proximityCosts(durations, [start, a, aNext, far])

  it("adds the leave penalty to legs between doors of different spots", () => {
    expect(costs[1]?.[3]).toBe(80 + LEAVE_PENALTY_SECONDS)
    expect(costs[3]?.[2]).toBe(70 + LEAVE_PENALTY_SECONDS)
  })

  it("keeps the walking time between doors of the same spot", () => {
    expect(costs[1]?.[2]).toBe(12)
    expect(costs[2]?.[1]).toBe(12)
  })

  it("never penalises the legs from or to the start, nor the diagonal", () => {
    expect(costs[0]).toEqual(durations[0])
    expect(costs.map((row) => row[0])).toEqual(durations.map((row) => row[0]))
    expect(costs.map((row, i) => row[i])).toEqual([0, 0, 0, 0])
  })

  it("leaves the durations untouched", () => {
    expect(durations[1]?.[3]).toBe(80)
  })

  it("refuses a matrix whose size does not match the points", () => {
    expect(() => proximityCosts(durations, [start, a])).toThrow()
  })
})
