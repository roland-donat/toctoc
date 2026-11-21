import { describe, expect, it } from "vitest"
import { createTestContext } from "../../tests/helpers.ts"
import { cheatsheets } from "../db/schema/index.ts"
import { CheatsheetFileError, parseCheatsheetFile, replaceCheatsheets } from "./cheatsheet-import.ts"

// Fictional content only.
const FILE = `# Fictional set

Free text before the first target is ignored, ### even this.

## 18-25
### First title
Line one.
Line two.

### Second title

Only line.

## sans_inscrit
### Registration
How to register.
`

function codeOf(text: string): [string, number] {
  try {
    parseCheatsheetFile(text)
  } catch (err) {
    if (err instanceof CheatsheetFileError) return [err.code, err.line]
    throw err
  }
  return ["ok", 0]
}

describe("parseCheatsheetFile", () => {
  it("reads target, rank, title and body, in file order", () => {
    expect(parseCheatsheetFile(FILE)).toEqual([
      { target: "18-25", position: 0, title: "First title", body: "Line one.\nLine two." },
      { target: "18-25", position: 1, title: "Second title", body: "Only line." },
      { target: "sans_inscrit", position: 0, title: "Registration", body: "How to register." },
    ])
  })

  it("accepts Windows line ends and a byte order mark", () => {
    expect(parseCheatsheetFile(`\uFEFF## generale\r\n### T\r\nBody\r\n`)).toEqual([{ target: "generale", position: 0, title: "T", body: "Body" }])
  })

  it("refuses what it cannot place, with the line, rather than dropping it", () => {
    expect(codeOf("## 30-50\n### T\nB")).toEqual(["unknown_target", 1])
    expect(codeOf("## 18-25\n### T\nB\n## 18-25\n### U\nC")).toEqual(["duplicate_target", 4])
    expect(codeOf("## 18-25\nstray text\n### T\nB")).toEqual(["text_outside_sheet", 2])
    expect(codeOf("## 18-25\n### T\nB\n# Other part\n")).toEqual(["unexpected_heading", 4])
    expect(codeOf("## 18-25\n###\nB")).toEqual(["empty_title", 2])
    expect(codeOf("## 18-25\n### T\n\n### U\nB")).toEqual(["empty_body", 2])
    expect(codeOf(`## 18-25\n### ${"x".repeat(201)}\nB`)).toEqual(["title_too_long", 2])
    expect(codeOf("Only free text\n")).toEqual(["no_sheet", 0])
    expect(codeOf("## 18-25\n")).toEqual(["no_sheet", 0])
  })
})

describe("replaceCheatsheets", () => {
  it("replaces the whole set and leaves the same rows when the same file is imported again", () => {
    const { ctx } = createTestContext()
    ctx.db.insert(cheatsheets).values({ id: "manual", target: "61+", title: "Old", body: "Old", position: 0, updatedAt: 0 }).run()
    const sheets = parseCheatsheetFile(FILE)

    const first = replaceCheatsheets(ctx, sheets)
    expect(first).toEqual({
      removed: 1,
      inserted: 3,
      perTarget: [
        { target: "sans_inscrit", count: 1 },
        { target: "18-25", count: 2 },
      ],
    })
    const rows = () => ctx.db.select().from(cheatsheets).all().sort((a, b) => a.id.localeCompare(b.id))
    const afterFirst = rows()
    expect(afterFirst.map((r) => [r.id, r.target, r.position, r.title])).toEqual([
      ["import-18-25-0", "18-25", 0, "First title"],
      ["import-18-25-1", "18-25", 1, "Second title"],
      ["import-sans_inscrit-0", "sans_inscrit", 0, "Registration"],
    ])

    expect(replaceCheatsheets(ctx, sheets)).toMatchObject({ removed: 3, inserted: 3 })
    expect(rows()).toEqual(afterFirst)
  })
})
