import { businessInfo } from "../lib/legal"
import { languageTag, publicDescription, publicUrl, siteOrigin } from "../lib/public-pages"
import type { Locale } from "../lib/types"

export const publisherId = `${siteOrigin}/#organization`
export const websiteId = `${siteOrigin}/#website`
export const applicationId = `${siteOrigin}/#software`

export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  )
}

export function HomeSchema({ locale }: { locale: Locale }) {
  const url = publicUrl(locale, "home")
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Organization",
            "@id": publisherId,
            name: "VoyCrew Studio Limited",
            legalName: businessInfo.name,
            url: publicUrl("en", "home"),
            email: businessInfo.supportEmail,
          },
          {
            "@type": "WebSite",
            "@id": websiteId,
            name: "EditEar",
            url: publicUrl("en", "home"),
            publisher: { "@id": publisherId },
            inLanguage: ["en", "es", "pt", "zh-CN"],
          },
          {
            "@type": "WebPage",
            "@id": `${url}#webpage`,
            url,
            name: "EditEar",
            inLanguage: languageTag(locale),
            description: publicDescription(locale, "home"),
            isPartOf: { "@id": websiteId },
            mainEntity: { "@id": applicationId },
          },
          {
            "@type": ["SoftwareApplication", "WebApplication"],
            "@id": applicationId,
            name: "EditEar",
            url: publicUrl("en", "home"),
            description: publicDescription(locale, "home"),
            image: `${siteOrigin}/opengraph-image`,
            applicationCategory: "MultimediaApplication",
            browserRequirements: "Requires a web browser",
            operatingSystem: "Web",
            publisher: { "@id": publisherId },
            offers: [
              {
                "@type": "Offer",
                name: "Free",
                price: 0,
                priceCurrency: "USD",
                url: `${url}#pricing`,
              },
              {
                "@type": "Offer",
                name: "Creator",
                price: 19,
                priceCurrency: "USD",
                priceSpecification: {
                  "@type": "UnitPriceSpecification",
                  price: 19,
                  priceCurrency: "USD",
                  unitCode: "MON",
                },
                url: `${url}#pricing`,
              },
              {
                "@type": "Offer",
                name: "Studio",
                price: 49,
                priceCurrency: "USD",
                priceSpecification: {
                  "@type": "UnitPriceSpecification",
                  price: 49,
                  priceCurrency: "USD",
                  unitCode: "MON",
                },
                url: `${url}#pricing`,
              },
            ],
          },
        ],
      }}
    />
  )
}
