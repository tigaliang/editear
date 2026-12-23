import { GuideFrame } from "./guide-frame"
import { JsonLd, publisherId, websiteId } from "./public-schema"
import { guides } from "../lib/public-guides"
import {
  languageTag,
  publicDescription,
  publicUrl,
  type GuidePage as GuideRoute,
} from "../lib/public-pages"
import type { Locale } from "../lib/types"

export function GuidePage({ locale, page }: { locale: Locale; page: GuideRoute }) {
  const guide = guides[locale][page]
  const url = publicUrl(locale, page)
  return (
    <GuideFrame locale={locale} page={page}>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          "@id": `${url}#article`,
          headline: guide.title,
          description: publicDescription(locale, page),
          inLanguage: languageTag(locale),
          url,
          mainEntityOfPage: url,
          isPartOf: { "@id": websiteId },
          author: {
            "@type": "Organization",
            "@id": publisherId,
            name: "VoyCrew Studio Limited",
            url: publicUrl("en", "home"),
          },
          publisher: { "@id": publisherId },
        }}
      />
      <article>
        <header>
          <h1>{guide.title}</h1>
          <p className="privacy-lead">{guide.intro}</p>
        </header>
        {guide.sections.map(({ heading, text, items, ordered }) => {
          const List = ordered ? "ol" : "ul"
          return (
            <section key={heading}>
              <h2>{heading}</h2>
              {text && <p>{text}</p>}
              {items && (
                <List>
                  {items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </List>
              )}
            </section>
          )
        })}
      </article>
    </GuideFrame>
  )
}
