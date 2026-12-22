import { test, expect } from "@playwright/test"

test("legal pages and localized marketing have canonical public metadata", async ({
  page,
  request,
}) => {
  await page.goto("/es")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Compara ediciones de pódcast.")
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://editear.com/es",
  )
  await expect(page.locator('link[hreflang="zh-CN"]')).toHaveAttribute(
    "href",
    "https://editear.com/zh",
  )
  await page.goto("/pt/terms")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Termos de serviço")
  await expect(page.getByText(/VOYCREW STUDIO LIMITED/).first()).toBeVisible()
  await page.goto("/zh/refunds")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("退款与取消订阅")
  await page.goto("/support")
  await expect(
    page.locator("main").getByRole("link", { name: "support@editear.com" }),
  ).toBeVisible()
  await page.goto("/workspace")
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/)
  const sitemap = await request.get("/sitemap.xml")
  expect(sitemap.status()).toBe(200)
  expect(await sitemap.text()).not.toContain("/workspace")
})

test("analytics is opt-in and local measurements do not contact Google", async ({ page }) => {
  const outgoing: string[] = []
  page.on("request", (request) => {
    if (/google-analytics\.com|googletagmanager\.com/.test(request.url()))
      outgoing.push(request.url())
  })
  await page.goto("/?utm_source=launch&private=user%40example.invalid")
  await expect(page.getByRole("button", { name: "Accept analytics" })).toBeVisible()
  expect(await page.evaluate(() => window.dataLayer?.length ?? 0)).toBe(0)
  await page.getByRole("button", { name: "Decline" }).click()
  expect(await page.evaluate(() => localStorage.getItem("editear-analytics-consent-v1"))).toBe(
    "denied",
  )
  await page.getByRole("button", { name: "Analytics preferences" }).click()
  await page.getByRole("button", { name: "Accept analytics" }).click()
  await expect
    .poll(async () => await page.evaluate(() => JSON.stringify(window.dataLayer)))
    .toContain("page_view")
  const events = await page.evaluate(() => JSON.stringify(window.dataLayer))
  expect(events).not.toContain("user%40example.invalid")
  expect(events).not.toContain("user@example.invalid")
  expect(outgoing).toEqual([])
  await page.getByRole("button", { name: "Analytics preferences" }).click()
  await page.getByRole("button", { name: "Decline" }).click()
  expect(await page.evaluate(() => localStorage.getItem("editear-analytics-consent-v1"))).toBe(
    "denied",
  )
})

test("public images and all demo audio files load", async ({ page, request }) => {
  await page.goto("/")
  await expect
    .poll(async () =>
      page
        .locator("img.brand-mark, img.language-flag")
        .evaluateAll(
          (images) =>
            images.length > 0 &&
            images.every(
              (image) =>
                (image as HTMLImageElement).complete &&
                (image as HTMLImageElement).naturalWidth > 0,
            ),
        ),
    )
    .toBe(true)
  const assets = [
    ["/editear-mark.svg", "image/svg+xml"],
    ...["en", "es", "pt", "zh"].map((locale) => [`/flags/${locale}.png`, "image/png"]),
    ["/google-g.png", "image/png"],
    ...["qualification", "duplicate", "amount"].flatMap((id) =>
      ["old", "new"].map((side) => [`/demo-audio/${id}-${side}.mp3`, "audio/mpeg"]),
    ),
  ]
  for (const [path, mime] of assets) {
    const response = await request.get(path)
    expect(response.status(), path).toBe(200)
    expect(response.headers()["content-type"], path).toContain(mime)
    expect((await response.body()).length, path).toBeGreaterThan(0)
  }
})

test("marketing navigation and footer remain usable in all languages", async ({ page }) => {
  const locales = ["", "/es", "/pt", "/zh"]
  for (const locale of locales) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(locale || "/")
    await expect(page.locator(".marketing-nav a[href$='/privacy']")).toHaveCount(0)
    const footer = page.locator(".site-footer")
    await expect(footer.locator(".footer-group")).toHaveCount(3)
    for (const path of ["terms", "privacy", "refunds", "support"]) {
      await expect(footer.locator(`a[href='${locale}/${path}']`)).toBeVisible()
    }
    await expect(footer.getByRole("link", { name: "support@editear.com" })).toBeVisible()
    if (!locale) {
      await page.setViewportSize({ width: 320, height: 740 })
      await page.evaluate(() =>
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }),
      )
      await footer.getByRole("link", { name: "support@editear.com" }).click({ trial: true })
      await page.getByRole("button", { name: "Decline" }).click()
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    if (process.env.EDIT_EAR_CAPTURE && !locale) {
      await footer.screenshot({ path: test.info().outputPath("footer-desktop.png") })
    }
    await page.setViewportSize({ width: 320, height: 740 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    if (process.env.EDIT_EAR_CAPTURE && !locale) {
      await footer.screenshot({ path: test.info().outputPath("footer-mobile.png") })
    }
    for (const route of ["terms", "privacy", "refunds", "support"]) {
      await page.goto(`${locale}/${route}`)
      await expect(page.locator(".site-footer .footer-group")).toHaveCount(3)
      await expect(page.locator(".site-footer a[href$='#pricing']")).toHaveAttribute(
        "href",
        `${locale || "/"}#pricing`,
      )
      await expect(page.locator(".site-footer a[href='" + locale + "/privacy']")).toBeVisible()
      await expect(page.locator(".marketing-nav a[href$='/privacy']")).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      )
    }
  }
})
