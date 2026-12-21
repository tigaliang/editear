import { useEffect, useState } from "react"
import en from "../messages/en.json"
import es from "../messages/es.json"
import pt from "../messages/pt.json"
import zh from "../messages/zh.json"
import type { Locale } from "./types"
const dictionaries = { en, es, pt, zh }
export type Messages = typeof en
export const languages: Record<Locale, string> = {
  en: "English",
  es: "Español",
  pt: "Português",
  zh: "中文",
}
export function messages(locale: Locale): Messages {
  return dictionaries[locale]
}
export function useLocale() {
  const [locale, setLocale] = useState<Locale>("en")
  useEffect(() => {
    const saved = localStorage.getItem("editear-locale") as Locale | null
    const preferred = navigator.language.slice(0, 2) as Locale
    const next = saved && saved in languages ? saved : preferred in languages ? preferred : "en"
    setLocale(next)
    document.documentElement.lang = next === "zh" ? "zh-CN" : next
  }, [])
  function change(value: Locale) {
    setLocale(value)
    localStorage.setItem("editear-locale", value)
    document.documentElement.lang = value
  }
  return [locale, change, messages(locale)] as const
}
export function timecode(ms: number | null | undefined, precise = false) {
  if (ms == null) return "—"
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  const tail = String(seconds % 60).padStart(2, "0")
  const value = hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${tail}`
    : `${String(minutes).padStart(2, "0")}:${tail}`
  return precise ? `${value}.${String(Math.max(0, Math.round(ms)) % 1000).padStart(3, "0")}` : value
}
