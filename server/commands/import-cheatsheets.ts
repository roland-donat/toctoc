// `bin/toctoc import-cheatsheets`: replaces every cheat sheet by the set of a text file kept outside the
// repository (R22). The server may stay up: the replacement is one short transaction.
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { openDatabase } from "../db/index.ts"
import { ConfigError, loadConfig } from "../lib/config.ts"
import { logError, logInfo } from "../lib/log.ts"
import { CheatsheetFileError, countPerTarget, parseCheatsheetFile, replaceCheatsheets, type CheatsheetFileErrorCode } from "../services/cheatsheet-import.ts"
import { CHEATSHEET_TARGETS } from "../db/schema/cheatsheets.ts"

const HELP = `Usage: bin/toctoc import-cheatsheets <file | -> [--dry-run]

Replaces EVERY cheat sheet of the database by those of the file ("-" reads the standard input), in one transaction.
Sheets edited on the "Antisèches" screen are replaced too: the file is the reference. Importing the same file again
leaves the same sheets. --dry-run checks the file and prints the counts without writing.

Format (see docs/antiseches.md), UTF-8 text:

  ## <target>      one of: ${CHEATSHEET_TARGETS.join(", ")}
  ### <title>      one sheet; sheets are ranked in file order within their target
  <body>           every line up to the next heading

Everything before the first "## " line is ignored.`

const ERRORS: Record<CheatsheetFileErrorCode, string> = {
  unknown_target: `unknown target after "## " (expected one of: ${CHEATSHEET_TARGETS.join(", ")})`,
  duplicate_target: "this target already has a section above",
  unexpected_heading: 'a "# " heading is only allowed before the first target',
  sheet_outside_target: 'a "### " sheet must follow a "## <target>" line',
  text_outside_sheet: 'text between a "## <target>" line and its first "### <title>" line',
  empty_title: "the sheet has no title",
  title_too_long: "the title exceeds 200 characters",
  empty_body: "the sheet has no body",
  body_too_long: "the body exceeds 20000 characters",
  no_sheet: "the file holds no sheet; nothing was changed",
}

export async function importCheatsheetsCommand(args: string[]): Promise<number> {
  if (args.includes("--help") || args.includes("-h")) {
    console.error(HELP)
    return 0
  }
  const dryRun = args.includes("--dry-run")
  const files = args.filter((a) => a !== "--dry-run")
  const [file] = files
  if (file === undefined || files.length !== 1 || (file.startsWith("--") && file !== "-")) {
    console.error(HELP)
    return 2
  }

  let sheets
  try {
    sheets = parseCheatsheetFile(readFileSync(file === "-" ? 0 : file, "utf-8"))
  } catch (err) {
    if (err instanceof CheatsheetFileError) {
      console.error(`import-cheatsheets: ${err.line > 0 ? `line ${err.line}: ` : ""}${ERRORS[err.code]}`)
      return 1
    }
    // Never the message: it would carry the path.
    console.error("import-cheatsheets: the file cannot be read.")
    return 1
  }
  const counts = countPerTarget(sheets)
    .map((t) => `  ${t.target}: ${t.count}`)
    .join("\n")
  if (dryRun) {
    console.error(`File valid, ${sheets.length} sheets (nothing written):\n${counts}`)
    return 0
  }

  let config
  try {
    config = loadConfig()
  } catch (err) {
    if (err instanceof ConfigError) {
      console.error(`import-cheatsheets: ${err.message}`)
      return 1
    }
    throw err
  }
  const { db, sqlite } = openDatabase(resolve(config.dataDir, "toctoc.db"))
  try {
    const r = replaceCheatsheets({ db, config, now: () => new Date() }, sheets)
    logInfo("cheatsheets_imported")
    console.error(`Cheat sheets replaced: ${r.removed} removed, ${r.inserted} imported:\n${counts}`)
    return 0
  } catch (err) {
    logError("cheatsheets_import_failed", err)
    return 1
  } finally {
    sqlite.close()
  }
}
