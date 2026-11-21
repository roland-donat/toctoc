// What a cheat sheet aims at (R21, R22): an electoral situation of the household, an age band, or "générale".
// Same values and order as CHEATSHEET_TARGETS on the server.
import type { AgeBand } from "./carte-api"

export type CheatsheetSituation = "sans_inscrit" | "abstention_forte" | "nouvel_inscrit"
export type CheatsheetTarget = CheatsheetSituation | AgeBand | "generale"

export interface CheatsheetTargetInfo {
  target: CheatsheetTarget
  /** Heading of the group on the administrator's screen. */
  label: string
  /** When the sheets of the group are shown, for the administrator. */
  hint: string
  /** Label shown to the canvassers, on the phone and on paper: it names the subject, not the household's behaviour. */
  fieldLabel: string
}

export const CHEATSHEET_TARGETS: CheatsheetTargetInfo[] = [
  {
    target: "sans_inscrit",
    label: "Inscription sur les listes",
    hint: "Logement ou adresse sans inscrit, ou foyer rencontré qui n'est pas inscrit.",
    fieldLabel: "Inscription",
  },
  {
    target: "abstention_forte",
    label: "Mobilisation : abstention forte",
    hint: "Logement dont un inscrit n'a voté à aucun des deux tours de 2026.",
    fieldLabel: "Mobilisation",
  },
  {
    target: "nouvel_inscrit",
    label: "Mobilisation : nouvel inscrit",
    hint: "Logement dont un inscrit ne figurait pas sur la liste de 2026.",
    fieldLabel: "Nouvel inscrit",
  },
  { target: "18-25", label: "18-25 ans", hint: "Logement dont un inscrit a entre 18 et 25 ans.", fieldLabel: "18-25 ans" },
  { target: "26-40", label: "26-40 ans", hint: "Logement dont un inscrit a entre 26 et 40 ans.", fieldLabel: "26-40 ans" },
  { target: "41-60", label: "41-60 ans", hint: "Logement dont un inscrit a entre 41 et 60 ans.", fieldLabel: "41-60 ans" },
  { target: "61+", label: "61 ans et plus", hint: "Logement dont un inscrit a 61 ans ou plus.", fieldLabel: "61 ans et plus" },
  {
    target: "generale",
    label: "Générale",
    hint: "À défaut de fiche d'âge : logement ou adresse sans inscrit, ou dont l'âge des inscrits n'est pas connu.",
    fieldLabel: "Générale",
  },
]

const FIELD_LABELS = new Map(CHEATSHEET_TARGETS.map((t) => [t.target, t.fieldLabel]))

export const targetFieldLabel = (target: CheatsheetTarget): string => FIELD_LABELS.get(target) ?? target
