import type { Metadata } from "next"
import "./globals.css"
import { siteOrigin } from "../lib/public-pages"
import { AnalyticsConsent } from "../components/analytics-consent"
export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: "EditEar — Podcast edit review",
  description: "Compare podcast versions, listen to changes and send timecoded feedback.",
  ...(process.env.NEXT_PUBLIC_LOCAL_MODE === "true"
    ? { robots: { index: false, follow: false } }
    : {}),
}
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        {children}
        <AnalyticsConsent />
      </body>
    </html>
  )
}
