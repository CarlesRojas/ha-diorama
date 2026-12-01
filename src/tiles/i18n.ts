import { WORDS_CS } from '#/tiles/i18n/cs.ts'
import { WORDS_DE } from '#/tiles/i18n/de.ts'
import { WORDS_ES } from '#/tiles/i18n/es.ts'
import { WORDS_FR } from '#/tiles/i18n/fr.ts'
import { WORDS_IT } from '#/tiles/i18n/it.ts'
import { WORDS_NL } from '#/tiles/i18n/nl.ts'
import { WORDS_PL } from '#/tiles/i18n/pl.ts'
import { WORDS_PT } from '#/tiles/i18n/pt.ts'
import { WORDS_SV } from '#/tiles/i18n/sv.ts'

// The words the widgets say, in the language of whoever is looking: the one
// their Home Assistant profile is set to, or the one a card's `language`
// asks for. English is what the code is written in, so an English phrase is
// its own key, and a phrase a language has no word for stays in English.
//
// Every widget on the page speaks the same language: a `language` on any
// Diorama card or widget sets it for all of them, since a dashboard in two
// languages at once is never what anyone wants.

export type Language = 'en' | 'de' | 'fr' | 'nl' | 'it' | 'es' | 'pl' | 'sv' | 'cs' | 'pt'

// The western languages with the most Home Assistant installations, from
// its public analytics.
export const LANGUAGES: Language[] = ['en', 'de', 'fr', 'nl', 'it', 'es', 'pl', 'sv', 'cs', 'pt']

const DICTIONARIES: Record<Exclude<Language, 'en'>, Record<string, string>> = {
  de: WORDS_DE,
  fr: WORDS_FR,
  nl: WORDS_NL,
  it: WORDS_IT,
  es: WORDS_ES,
  pl: WORDS_PL,
  sv: WORDS_SV,
  cs: WORDS_CS,
  pt: WORDS_PT,
}

// What the profile says, and what a card asked for, which wins.
let profile: Language = 'en'
let asked: Language | null = null

// The language a code like de-AT or es stands for, when it is one of ours.
export function languageOf(code: string | null | undefined): Language | null {
  const base = code?.toLowerCase().split(/[-_]/)[0]
  return base && (LANGUAGES as string[]).includes(base) ? (base as Language) : null
}

// Called with whatever Home Assistant says the profile's language is, every
// time it hands the widgets its state.
export function followProfile(hass: { locale?: { language: string }; language?: string } | null | undefined) {
  profile = languageOf(hass?.locale?.language ?? hass?.language) ?? 'en'
}

// Called with a card's `language`, when it has one.
export function askLanguage(code: string | undefined) {
  if (code === undefined) return
  asked = languageOf(code)
}

export const language = (): Language => asked ?? profile

// A phrase in the language in use, with each {name} in it filled from
// `values`, as in t('{count} on', { count: 3 }).
export function t(phrase: string, values?: Record<string, string | number>) {
  const lang = language()
  const said = lang === 'en' ? phrase : (DICTIONARIES[lang][phrase] ?? phrase)
  if (!values) return said
  return said.replace(/\{(\w+)\}/g, (all, name: string) => (name in values ? String(values[name]) : all))
}
