import type { MetadataRoute } from "next"
import { siteOrigin } from "../lib/public-pages"

export default function robots(): MetadataRoute.Robots {
  if (process.env.NEXT_PUBLIC_LOCAL_MODE === "true")
    return { rules: { userAgent: "*", disallow: "/" } }
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${siteOrigin}/sitemap.xml` }
}
