import type { Metadata } from "next"
import type { Locale } from "./types"

export const siteOrigin = "https://editear.com"
export const publicLocales = ["en", "es", "pt", "zh"] as const
export const legalPages = ["privacy", "terms", "refunds", "support"] as const
export const guidePages = ["compare-audio-files", "podcast-review-checklist"] as const
export type LegalPage = (typeof legalPages)[number]
export type GuidePage = (typeof guidePages)[number]
export type PublicPage = "home" | LegalPage | GuidePage
export const publicPages: PublicPage[] = ["home", ...guidePages, ...legalPages]

export function isLocale(value: string): value is Locale {
  return publicLocales.some((locale) => locale === value)
}
export function isLegalPage(value: string): value is LegalPage {
  return legalPages.some((page) => page === value)
}
export function isGuidePage(value: string): value is GuidePage {
  return guidePages.some((page) => page === value)
}
export function publicPath(locale: Locale, page: PublicPage) {
  const prefix = locale === "en" ? "" : `/${locale}`
  return `${prefix}${page === "home" ? "" : `/${page}`}` || "/"
}
export function publicUrl(locale: Locale, page: PublicPage) {
  return `${siteOrigin}${publicPath(locale, page)}`
}
export function languageTag(locale: Locale) {
  return locale === "zh" ? "zh-CN" : locale
}
const openGraphLocales: Record<Locale, string> = {
  en: "en_US",
  es: "es_ES",
  pt: "pt_BR",
  zh: "zh_CN",
}
const descriptions: Record<Locale, Record<PublicPage, string>> = {
  en: {
    home: "Compare original and revised podcast audio, find changes in spoken content, A/B listen to both versions and send timecoded feedback. Start with 30 free audio minutes.",
    "compare-audio-files":
      "Learn how to compare two MP3, WAV, M4A or FLAC files for changes in spoken content, even when edits shift their timestamps.",
    "podcast-review-checklist":
      "A practical podcast quality-control checklist for reviewing revised edits, checking requested cuts, verifying names and numbers, and recording final approval.",
    privacy:
      "Learn how EditEar processes recordings, transcripts and account data, how long audio is stored, and how to delete your content.",
    terms:
      "Read EditEar's terms of service, account and content rules, subscription allowances and billing conditions.",
    refunds:
      "Learn how EditEar handles subscription cancellation, plan changes, refunds and billing support.",
    support:
      "Get help with EditEar audio comparisons, your account, subscriptions and privacy requests.",
  },
  es: {
    home: "Compara el audio original y editado de un pódcast, detecta cambios en lo que se dice, escucha ambas versiones y envía comentarios con marcas de tiempo. 30 minutos gratis.",
    "compare-audio-files":
      "Aprende a comparar dos archivos MP3, WAV, M4A o FLAC para detectar cambios en el contenido hablado, aunque la edición desplace los tiempos.",
    "podcast-review-checklist":
      "Lista de control de calidad de pódcasts para revisar versiones editadas, comprobar cortes, verificar nombres y cifras y registrar la aprobación.",
    privacy:
      "Conoce cómo EditEar procesa grabaciones, transcripciones y datos de cuenta, los plazos de conservación y cómo eliminar contenido.",
    terms:
      "Consulta las condiciones de uso de EditEar, las reglas de cuenta y contenido, los límites de los planes y la facturación.",
    refunds:
      "Consulta las condiciones de cancelación, cambios de plan, reembolsos y ayuda con la facturación de EditEar.",
    support:
      "Obtén ayuda con las comparaciones de audio, tu cuenta, las suscripciones y las solicitudes de privacidad.",
  },
  pt: {
    home: "Compare o áudio original e editado de um podcast, identifique mudanças na fala, ouça as duas versões e envie feedback com marcações de tempo. 30 minutos grátis.",
    "compare-audio-files":
      "Saiba como comparar dois arquivos MP3, WAV, M4A ou FLAC para detectar mudanças na fala, mesmo quando os cortes alteram os tempos.",
    "podcast-review-checklist":
      "Checklist de controle de qualidade para revisar edições de podcasts, conferir cortes, verificar nomes e números e registrar a aprovação final.",
    privacy:
      "Saiba como o EditEar trata gravações, transcrições e dados da conta, por quanto tempo guarda o áudio e como excluir conteúdo.",
    terms:
      "Leia os termos de serviço do EditEar, as regras de conta e conteúdo, os limites dos planos e as condições de cobrança.",
    refunds:
      "Veja as condições de cancelamento, mudanças de plano, reembolsos e suporte de cobrança do EditEar.",
    support:
      "Receba ajuda com comparações de áudio, sua conta, assinaturas e solicitações de privacidade.",
  },
  zh: {
    home: "EditEar 是播客剪辑返稿验收和音频对比工具。上传原版与新版，定位语音内容的增删、替换和移动，A/B 试听并生成带时间码的反馈。首次免费 30 分钟。",
    "compare-audio-files":
      "了解如何对比两份 MP3、WAV、M4A 或 FLAC 音频文件，查找剪辑造成的语音内容差异，即使剪辑后时间轴发生变化。",
    "podcast-review-checklist":
      "一份播客发布前的质量审核清单，用于核对剪辑返稿、修改要求、敏感内容、姓名和数字，并记录人工验收结论。",
    privacy: "了解 EditEar 如何处理录音、转录和账号数据，音频保留期限以及内容删除方式。",
    terms: "查阅 EditEar 服务条款，包括账号与内容规则、订阅额度和计费条件。",
    refunds: "了解 EditEar 订阅取消、套餐变更、退款及账单支持规则。",
    support: "获取 EditEar 音频对比、账号、订阅和隐私请求方面的帮助。",
  },
}
const titles: Record<Locale, Record<PublicPage, string>> = {
  en: {
    home: "Podcast edit review & audio comparison",
    "compare-audio-files": "How to compare two audio files for editing changes",
    "podcast-review-checklist": "Podcast review & quality control checklist",
    privacy: "Privacy and data",
    terms: "Terms of service",
    refunds: "Refunds and cancellation",
    support: "Support",
  },
  es: {
    home: "Comparación de audio y revisión de pódcasts",
    "compare-audio-files": "Cómo comparar dos archivos de audio y detectar cambios",
    "podcast-review-checklist": "Lista de revisión y control de calidad de pódcasts",
    privacy: "Privacidad y datos",
    terms: "Términos del servicio",
    refunds: "Reembolsos y cancelación",
    support: "Soporte",
  },
  pt: {
    home: "Comparação de áudio e revisão de podcasts",
    "compare-audio-files": "Como comparar dois arquivos de áudio e detectar mudanças",
    "podcast-review-checklist": "Checklist de revisão e qualidade de podcasts",
    privacy: "Privacidade e dados",
    terms: "Termos de serviço",
    refunds: "Reembolsos e cancelamento",
    support: "Suporte",
  },
  zh: {
    home: "播客剪辑返稿验收与音频对比工具",
    "compare-audio-files": "如何对比两份音频文件并查找剪辑差异",
    "podcast-review-checklist": "播客剪辑返稿验收与发布前质量审核清单",
    privacy: "隐私与数据",
    terms: "服务条款",
    refunds: "退款与取消订阅",
    support: "获取帮助",
  },
}
export function publicDescription(locale: Locale, page: PublicPage) {
  return descriptions[locale][page]
}
export function publicMetadata(locale: Locale, page: PublicPage): Metadata {
  const title = `${titles[locale][page]} | EditEar`
  const description = publicDescription(locale, page)
  const url = publicUrl(locale, page)
  const languages = Object.fromEntries(
    publicLocales.map((value) => [languageTag(value), publicUrl(value, page)]),
  )
  languages["x-default"] = publicUrl("en", page)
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
      locale: openGraphLocales[locale],
      alternateLocale: publicLocales
        .filter((value) => value !== locale)
        .map((value) => openGraphLocales[value]),
      images: [{ url: `${siteOrigin}/opengraph-image`, width: 1200, height: 630, alt: "EditEar" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${siteOrigin}/opengraph-image`],
    },
  }
}
