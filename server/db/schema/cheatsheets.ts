import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

export const AGE_BANDS = ["18-25", "26-40", "41-60", "61+"] as const
export type AgeBand = (typeof AGE_BANDS)[number]

/**
 * Electoral situations of a household a cheat sheet can aim at, named after the existing categories and levels:
 * - `sans_inscrit`: no targeted voter, or a household met and not registered (registration on the lists);
 * - `abstention_forte`: a voter of level `fort`, absent from both 2026 rounds (mobilization);
 * - `nouvel_inscrit`: a voter of level `nouvel_inscrit`, registered since the 2026 list (mobilization).
 */
export const CHEATSHEET_SITUATIONS = ["sans_inscrit", "abstention_forte", "nouvel_inscrit"] as const
export type CheatsheetSituation = (typeof CHEATSHEET_SITUATIONS)[number]

/** What a cheat sheet aims at, in display order: a situation, then an age band, or "generale". */
export const CHEATSHEET_TARGETS = [...CHEATSHEET_SITUATIONS, ...AGE_BANDS, "generale"] as const
export type CheatsheetTarget = (typeof CHEATSHEET_TARGETS)[number]

/**
 * Talking points per target (R21, R22): an electoral situation, an age band, or "generale" for the households
 * whose age is not known.
 */
export const cheatsheets = sqliteTable("cheatsheets", {
  id: text("id").primaryKey(),
  target: text("target", { enum: CHEATSHEET_TARGETS }).notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  position: integer("position").notNull().default(0),
  updatedAt: integer("updated_at").notNull(),
})
