import type { MetadataRoute } from "next"
import {
  languageTag,
  publicLocales,
  publicPages,
  publicPath,
  siteOrigin,
} from "../lib/public-pages"

export default function sitemap(): MetadataRoute.Sitemap {
  if (process.env.NEXT_PUBLIC_LOCAL_MODE === "true") return []
  return publicPages.flatMap((page) =>
    publicLocales.map((locale) => ({
      url: `${siteOrigin}${publicPath(locale, page)}`,
      alternates: {
        languages: {
          ...Object.fromEntries(
            publicLocales.map((value) => [
              languageTag(value),
              `${siteOrigin}${publicPath(value, page)}`,
            ]),
          ),
          "x-default": `${siteOrigin}${publicPath("en", page)}`,
        },
      },
    })),
  )
}
