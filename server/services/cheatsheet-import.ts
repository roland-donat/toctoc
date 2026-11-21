// Import of a whole set of cheat sheets from a text file kept outside the repository (R22), for
// `bin/toctoc import-cheatsheets`. The format is described in docs/antiseches.md.
import type { AppContext } from "../context.ts"
import { CHEATSHEET_TARGETS, cheatsheets, type CheatsheetTarget } from "../db/schema/cheatsheets.ts"

export const MAX_TITLE_LENGTH = 200
export const MAX_BODY_LENGTH = 20000

export interface ImportedSheet {
  target: CheatsheetTarget
  /** Rank within the target, from 0, in file order. */
  position: number
  title: string
  body: string
}

export type CheatsheetFileErrorCode =
  | "unknown_target"
  | "duplicate_target"
  | "unexpected_heading"
  | "sheet_outside_target"
  | "text_outside_sheet"
  | "empty_title"
  | "title_too_long"
  | "empty_body"
  | "body_too_long"
  | "no_sheet"

/** A file that cannot be imported; `line` is 1-based, 0 when the whole file is at fault. Never carries content. */
export class CheatsheetFileError extends Error {
  readonly code: CheatsheetFileErrorCode
  readonly line: number
  constructor(code: CheatsheetFileErrorCode, line: number) {
    super(`${code} at line ${line}`)
    this.name = "CheatsheetFileError"
    this.code = code
    this.line = line
  }
}

const isTarget = (value: string): value is CheatsheetTarget => CHEATSHEET_TARGETS.some((t) => t === value)

/**
 * Reads the sheets of a file:
 *
 *     ## <target>          one of CHEATSHEET_TARGETS, each at most once
 *     ### <title>          one sheet, ranked in file order within its target
 *     <body>               every line up to the next heading, blank edges trimmed
 *
 * Everything before the first `## ` line is free text and ignored. Anything else is refused rather than dropped,
 * so a typo never loses a sheet silently.
 */
export function parseCheatsheetFile(text: string): ImportedSheet[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/)
  const sheets: ImportedSheet[] = []
  const seen = new Set<CheatsheetTarget>()
  let target: CheatsheetTarget | null = null
  let started = false
  let open: { title: string; line: number; body: string[] } | null = null

  const close = () => {
    if (open === null || target === null) return
    const body = open.body.join("\n").trim()
    if (body === "") throw new CheatsheetFileError("empty_body", open.line)
    if (body.length > MAX_BODY_LENGTH) throw new CheatsheetFileError("body_too_long", open.line)
    sheets.push({ target, position: sheets.filter((s) => s.target === target).length, title: open.title, body })
    open = null
  }

  lines.forEach((raw, i) => {
    const line = i + 1
    const targetHeading = /^##\s+(.*)$/.exec(raw)
    if (targetHeading) {
      close()
      const name = (targetHeading[1] ?? "").trim()
      if (!isTarget(name)) throw new CheatsheetFileError("unknown_target", line)
      if (seen.has(name)) throw new CheatsheetFileError("duplicate_target", line)
      seen.add(name)
      target = name
      started = true
      return
    }
    if (!started) return
    if (/^#\s/.test(raw)) throw new CheatsheetFileError("unexpected_heading", line)
    const sheetHeading = /^###\s*(.*)$/.exec(raw)
    if (sheetHeading && !raw.startsWith("####")) {
      close()
      if (target === null) throw new CheatsheetFileError("sheet_outside_target", line)
      const title = (sheetHeading[1] ?? "").trim()
      if (title === "") throw new CheatsheetFileError("empty_title", line)
      if (title.length > MAX_TITLE_LENGTH) throw new CheatsheetFileError("title_too_long", line)
      open = { title, line, body: [] }
      return
    }
    if (open !== null) open.body.push(raw)
    else if (raw.trim() !== "") throw new CheatsheetFileError("text_outside_sheet", line)
  })
  close()
  if (sheets.length === 0) throw new CheatsheetFileError("no_sheet", 0)
  return sheets
}

export interface ReplaceResult {
  removed: number
  inserted: number
  /** Sheets per target, in display order, targets without a sheet left out. */
  perTarget: { target: CheatsheetTarget; count: number }[]
}

export function countPerTarget(sheets: readonly ImportedSheet[]): ReplaceResult["perTarget"] {
  return CHEATSHEET_TARGETS.map((target) => ({ target, count: sheets.filter((s) => s.target === target).length })).filter(
    (t) => t.count > 0,
  )
}

/**
 * Replaces every cheat sheet by the given set, in one transaction. Ids derive from the target and the rank, so
 * importing the same file again leaves the same rows.
 */
export function replaceCheatsheets(ctx: AppContext, sheets: readonly ImportedSheet[]): ReplaceResult {
  const updatedAt = ctx.now().getTime()
  const removed = ctx.db.transaction((tx) => {
    const before = tx.delete(cheatsheets).returning({ id: cheatsheets.id }).all().length
    for (const s of sheets) {
      tx.insert(cheatsheets)
        .values({ id: `import-${s.target}-${s.position}`, target: s.target, title: s.title, body: s.body, position: s.position, updatedAt })
        .run()
    }
    return before
  })
  return { removed, inserted: sheets.length, perTarget: countPerTarget(sheets) }
}
