import { notFound, permanentRedirect } from "next/navigation"
import { LegalPage } from "../../../components/legal-page"
import { GuidePage } from "../../../components/guide-page"
import {
  isLocale,
  isLegalPage,
  isGuidePage,
  guidePages,
  legalPages,
  publicLocales,
  publicMetadata,
  publicPath,
} from "../../../lib/public-pages"

type Props = { params: Promise<{ locale: string; page: string }> }
export const dynamicParams = false
export function generateStaticParams() {
  return publicLocales.flatMap((locale) =>
    [...legalPages, ...guidePages].map((page) => ({ locale, page })),
  )
}
export async function generateMetadata({ params }: Props) {
  const { locale, page } = await params
  if (!isLocale(locale) || !(isLegalPage(page) || isGuidePage(page))) notFound()
  return publicMetadata(locale, page)
}
export default async function Page({ params }: Props) {
  const { locale, page } = await params
  if (!isLocale(locale) || !(isLegalPage(page) || isGuidePage(page))) notFound()
  if (locale === "en") permanentRedirect(publicPath(locale, page))
  return isGuidePage(page) ? (
    <GuidePage locale={locale} page={page} />
  ) : (
    <LegalPage locale={locale} page={page} />
  )
}
