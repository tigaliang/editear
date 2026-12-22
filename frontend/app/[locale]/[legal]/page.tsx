import { notFound, redirect } from "next/navigation"
import { LegalPage } from "../../../components/legal-page"
import {
  isLocale,
  isLegalPage,
  legalPages,
  publicLocales,
  publicMetadata,
  publicPath,
} from "../../../lib/public-pages"

type Props = { params: Promise<{ locale: string; legal: string }> }
export const dynamicParams = false
export function generateStaticParams() {
  return publicLocales.flatMap((locale) => legalPages.map((legal) => ({ locale, legal })))
}
export async function generateMetadata({ params }: Props) {
  const { locale, legal } = await params
  if (!isLocale(locale) || !isLegalPage(legal)) notFound()
  return publicMetadata(locale, legal)
}
export default async function Page({ params }: Props) {
  const { locale, legal } = await params
  if (!isLocale(locale) || !isLegalPage(legal)) notFound()
  if (locale === "en") redirect(publicPath(locale, legal))
  return <LegalPage locale={locale} page={legal} />
}
