"use client"
import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { messages } from "./locale"
import { languageTag, publicPath, type PublicPage } from "./public-pages"
import type { Locale } from "./types"

export function usePublicLocale(locale: Locale, page: PublicPage) {
  const router = useRouter()
  useEffect(() => {
    localStorage.setItem("editear-locale", locale)
    document.documentElement.lang = languageTag(locale)
  }, [locale])
  return [
    messages(locale),
    (next: Locale) => {
      localStorage.setItem("editear-locale", next)
      router.push(publicPath(next, page))
    },
  ] as const
}
