import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Localized } from '../lib/manifest'
import { en, type Dictionary } from './en'
import { fr } from './fr'

export type Lang = 'en' | 'fr'

interface I18n {
  lang: Lang
  t: Dictionary
  setLang(lang: Lang): void
  number(value: number, digits?: number): string
  percent(value: number, digits?: number): string
  date(timestamp: number): string
  pick(text: Localized): string
}

const Context = createContext<I18n | null>(null)

const stored = (): Lang => {
  try {
    return localStorage.getItem('lang') === 'fr' ? 'fr' : 'en'
  } catch {
    return 'en'
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(stored)
  useEffect(() => {
    document.documentElement.lang = lang
    try {
      localStorage.setItem('lang', lang)
    } catch {
      // Private browsing: the choice lasts for this visit.
    }
  }, [lang])
  const value = useMemo<I18n>(() => {
    const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
    const fixed = (digits: number) => ({ minimumFractionDigits: digits, maximumFractionDigits: digits })
    return {
      lang,
      t: lang === 'fr' ? fr : en,
      setLang,
      number: (v, digits = 2) => v.toLocaleString(locale, fixed(digits)),
      percent: (v, digits = 0) => v.toLocaleString(locale, { style: 'percent', ...fixed(digits) }),
      date: (ts) => new Date(ts).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }),
      pick: (text) => text[lang],
    }
  }, [lang])
  return <Context value={value}>{children}</Context>
}

export function useI18n(): I18n {
  const value = useContext(Context)
  if (!value) throw new Error('useI18n outside I18nProvider')
  return value
}
