import { fetchJSON } from "./api-client"
import type { CheatsheetTarget } from "./cheatsheet-targets"

export interface Cheatsheet {
  id: string
  target: CheatsheetTarget
  title: string
  body: string
  position: number
  updatedAt: number
}

export interface CheatsheetPatch {
  title?: string
  body?: string
  target?: CheatsheetTarget
  position?: number
}

export const cheatsheetsKey = ["cheatsheets"] as const

export const listCheatsheets = () => fetchJSON<Cheatsheet[]>("/antiseches")

export const createCheatsheet = (input: { target: CheatsheetTarget; title: string; body: string }) =>
  fetchJSON<Cheatsheet>("/antiseches", { method: "POST", body: JSON.stringify(input) })

/** Browsers refuse a keepalive request whose body exceeds 64 KiB; a long cheat sheet is sent normally. */
const KEEPALIVE_MAX_BYTES = 60_000

export function updateCheatsheet(id: string, patch: CheatsheetPatch) {
  const body = JSON.stringify(patch)
  // keepalive: an auto-save flushed on pagehide still reaches the server once the page is gone.
  const keepalive = new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BYTES
  return fetchJSON<Cheatsheet>(`/antiseches/${id}`, { method: "PATCH", body, keepalive })
}

export const deleteCheatsheet = (id: string) => fetchJSON<void>(`/antiseches/${id}`, { method: "DELETE" })
