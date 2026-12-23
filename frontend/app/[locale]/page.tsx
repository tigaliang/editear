import { HomeResources } from "../../components/home-resources"
import { HomeSchema } from "../../components/public-schema"
import { notFound, permanentRedirect } from "next/navigation"
import { MarketingHome } from "../../components/marketing-home"
import { isLocale, publicLocales, publicMetadata } from "../../lib/public-pages"

type Props = { params: Promise<{ locale: string }> }
export const dynamicParams = false
export function generateStaticParams() {
  return publicLocales.map((locale) => ({ locale }))
}
export async function generateMetadata({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  return publicMetadata(locale, "home")
}
export default async function LocalizedHome({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  if (locale === "en") permanentRedirect("/")
  return (
    <MarketingHome locale={locale}>
      <HomeSchema locale={locale} />
      <HomeResources locale={locale} />
    </MarketingHome>
  )
}
