import type { Metadata } from "next"
import "../app/globals.css"
import { siteOrigin } from "../lib/public-pages"
import { AnalyticsConsent } from "./analytics-consent"
export const rootMetadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: "EditEar — Podcast edit review",
  description: "Compare podcast versions, listen to changes and send timecoded feedback.",
  ...(process.env.NEXT_PUBLIC_LOCAL_MODE === "true"
    ? { robots: { index: false, follow: false } }
    : {}),
}
export function RootDocument({
  children,
  lang,
}: Readonly<{ children: React.ReactNode; lang: string }>) {
  return (
    <html lang={lang} data-scroll-behavior="smooth">
      <body>
        {children}
        <AnalyticsConsent />
      </body>
    </html>
  )
}
