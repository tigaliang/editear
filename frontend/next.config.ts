import type { NextConfig } from "next"
const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  // App Hosting packages the traced Next.js server. Include direct public
  // URLs (flags, logos and demo audio) even when they are not imported by code.
  outputFileTracingIncludes: { "/*": ["./public/**/*"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(process.env.NEXT_PUBLIC_LOCAL_MODE === "true"
            ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
            : []),
        ],
      },
    ]
  },
}
export default config
