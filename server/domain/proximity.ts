// Door-to-door proximity (KTD1 addendum): doors a few metres apart are finished before the round moves on.
// The walking-time matrix alone lets the solver leave a building, cross the street and come back later when that
// is a few seconds shorter; volunteers expect the doors of one spot to follow each other.

export interface GeoPoint {
  lat: number
  lon: number
}

/** Two doors closer than this, as the crow flies, belong to the same spot (one building, a small courtyard). */
export const NEIGHBOURHOOD_RADIUS_METERS = 30

/**
 * Cost added to each leg that leaves a spot for a door further than the radius. Measured on generated rounds:
 * 60 s removes almost every return to a spot already visited for about 0.5 % more walking.
 */
export const LEAVE_PENALTY_SECONDS = 60

/** Equirectangular distance in metres, accurate at the scale of a town. */
export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const rad = Math.PI / 180
  const x = (b.lon - a.lon) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  return Math.sqrt(x * x + y * y) * 6_371_000
}

/**
 * Solver costs for the walking matrix of `points` (index 0 is the start and end of the loop): the walking time, plus
 * the leave penalty on each leg between two doors further apart than the radius. Legs from or to the start carry no
 * penalty, so it does not weigh on which doors the session keeps. The durations themselves stay the time model.
 */
export function proximityCosts(durations: readonly (readonly number[])[], points: readonly GeoPoint[]): number[][] {
  if (points.length !== durations.length) throw new Error("proximity costs need one point per matrix row")
  return durations.map((row, a) =>
    row.map((seconds, b) => {
      if (a === b || a === 0 || b === 0) return seconds
      const pa = points[a]
      const pb = points[b]
      if (!pa || !pb) return seconds
      return distanceMeters(pa, pb) > NEIGHBOURHOOD_RADIUS_METERS ? seconds + LEAVE_PENALTY_SECONDS : seconds
    }),
  )
}
