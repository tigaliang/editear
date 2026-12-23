import { notFound } from "next/navigation"
import { RootDocument, rootMetadata } from "../../components/root-document"
import { isLocale, languageTag } from "../../lib/public-pages"

export const metadata = rootMetadata

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  return <RootDocument lang={languageTag(locale)}>{children}</RootDocument>
}
