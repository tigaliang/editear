import type { Metadata } from "next"
import type { Locale } from "./types"

export const siteOrigin = "https://editear.com"
export const publicLocales = ["en", "es", "pt", "zh"] as const
export const legalPages = ["privacy", "terms", "refunds", "support"] as const
export type LegalPage = (typeof legalPages)[number]
export type PublicPage = "home" | LegalPage
export const publicPages: PublicPage[] = ["home", ...legalPages]

export function isLocale(value: string): value is Locale {
  return publicLocales.some((locale) => locale === value)
}
export function isLegalPage(value: string): value is LegalPage {
  return legalPages.some((page) => page === value)
}
export function publicPath(locale: Locale, page: PublicPage) {
  const prefix = locale === "en" ? "" : `/${locale}`
  return `${prefix}${page === "home" ? "" : `/${page}`}` || "/"
}
export function languageTag(locale: Locale) {
  return locale === "zh" ? "zh-CN" : locale
}
const descriptions: Record<Locale, string> = {
  en: "Compare podcast versions, listen to what changed and send timecoded feedback before publishing.",
  es: "Compara versiones de tu pódcast, escucha los cambios y envía comentarios con marcas de tiempo antes de publicar.",
  pt: "Compare versões do seu podcast, ouça as alterações e envie comentários com marcações de tempo antes de publicar.",
  zh: "比较播客剪辑的不同版本，试听实际改动，在发布前发送带时间码的反馈。",
}
const titles: Record<Locale, Record<PublicPage, string>> = {
  en: {
    home: "Podcast edit review",
    privacy: "Privacy and data",
    terms: "Terms of service",
    refunds: "Refunds and cancellation",
    support: "Support",
  },
  es: {
    home: "Revisión de edición de pódcasts",
    privacy: "Privacidad y datos",
    terms: "Términos del servicio",
    refunds: "Reembolsos y cancelación",
    support: "Soporte",
  },
  pt: {
    home: "Revisão de edição de podcasts",
    privacy: "Privacidade e dados",
    terms: "Termos de serviço",
    refunds: "Reembolsos e cancelamento",
    support: "Suporte",
  },
  zh: {
    home: "播客剪辑返稿验收",
    privacy: "隐私与数据",
    terms: "服务条款",
    refunds: "退款与取消订阅",
    support: "获取帮助",
  },
}
export function publicMetadata(locale: Locale, page: PublicPage): Metadata {
  const title = `EditEar — ${titles[locale][page]}`
  const description = page === "home" ? descriptions[locale] : `${titles[locale][page]} · EditEar`
  const url = `${siteOrigin}${publicPath(locale, page)}`
  const languages = Object.fromEntries(
    publicLocales.map((value) => [languageTag(value), `${siteOrigin}${publicPath(value, page)}`]),
  )
  languages["x-default"] = `${siteOrigin}${publicPath("en", page)}`
  return {
    title,
    description,
    alternates: { canonical: url, languages },
    openGraph: {
      title,
      description,
      url,
      siteName: "EditEar",
      type: "website",
      locale: languageTag(locale),
      images: [
        {
          url: `${siteOrigin}/opengraph-image`,
          width: 1200,
          height: 630,
          alt: "EditEar — Podcast edit review",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${siteOrigin}/opengraph-image`],
    },
  }
}
