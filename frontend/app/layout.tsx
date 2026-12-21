import type { Metadata } from "next"
import "./globals.css"
export const metadata: Metadata = {
  title: "EditEar — Podcast edit review",
  description: "Compare podcast versions, listen to changes and send timecoded feedback.",
}
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  )
}
