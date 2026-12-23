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
  await page.goto("/compare-audio-files?private=user%40example.invalid")
  await expect
    .poll(async () => await page.evaluate(() => JSON.stringify(window.dataLayer)))
    .toContain('"page_title":"How to compare two audio files for editing changes | EditEar"')
  const guideEvents = await page.evaluate(() => JSON.stringify(window.dataLayer))
  expect(guideEvents).toContain('"page_location":"http://127.0.0.1:3100/compare-audio-files"')
  expect(guideEvents).not.toContain("user%40example.invalid")
  expect(guideEvents).not.toContain("user@example.invalid")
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
      await expect(
        page.locator(".site-footer .footer-group a[href='" + locale + "/privacy']"),
      ).toBeVisible()
      await expect(page.locator(".marketing-nav a[href$='/privacy']")).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      )
    }
  }
})

test("localized guides are crawlable, linked and retain their language", async ({
  page,
  request,
}) => {
  const locales = [
    ["", "en"],
    ["/es", "es"],
    ["/pt", "pt"],
    ["/zh", "zh-CN"],
  ] as const
  const guides = ["compare-audio-files", "podcast-review-checklist"]
  for (const [prefix, lang] of locales) {
    const home = await request.get(prefix || "/")
    expect(await home.text()).toContain(`<html lang="${lang}"`)
    for (const guide of guides) {
      const path = `${prefix}/${guide}`
      const response = await request.get(path)
      expect(response.status()).toBe(200)
      const html = await response.text()
      expect(html).toContain(`<html lang="${lang}"`)
      expect(html).toContain("<article>")
      expect(html).toContain('"@type":"Article"')
      await page.goto(path)
      await expect(page.locator("link[rel='canonical']")).toHaveAttribute(
        "href",
        `https://editear.com${path}`,
      )
      for (const [otherPrefix, otherLang] of locales) {
        await expect(page.locator(`link[hreflang='${otherLang}']`)).toHaveAttribute(
          "href",
          `https://editear.com${otherPrefix}/${guide}`,
        )
        await expect(
          page.locator(`.footer-languages a[href='${otherPrefix}/${guide}']`),
        ).toBeVisible()
      }
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1)
      await page.setViewportSize({ width: 320, height: 740 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      )
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    await page.goto(prefix || "/")
    for (const guide of guides) {
      await expect(page.locator(`main a[href='${prefix}/${guide}']`)).toBeVisible()
    }
  }
  const redirect = await request.get("/en/compare-audio-files", { maxRedirects: 0 })
  expect(redirect.status()).toBe(308)
  expect(redirect.headers().location).toBe("/compare-audio-files")
  expect((await request.get("/es/nonexistent-guide")).status()).toBe(404)
})

test("desktop announcement and waitlist support all locales, retries and anonymous signup", async ({
  page,
}) => {
  for (const locale of ["", "/es", "/pt", "/zh"]) {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(locale || "/")
    const section = page.locator("#desktop")
    if (!locale) await page.getByRole("button", { name: "Decline" }).click()
    await expect(page.locator(".marketing-nav a[href$='#desktop']")).toBeVisible()
    await expect(section.getByRole("heading", { level: 2 })).toBeVisible()
    await expect(section.getByRole("img")).toHaveAttribute("src", "/desktop-preview.webp")
    await expect(section.locator("a[href$='/privacy']")).toHaveAttribute(
      "href",
      `${locale}/privacy`,
    )
    if (process.env.EDIT_EAR_CAPTURE && !locale) {
      await section.screenshot({ path: test.info().outputPath("desktop-announcement.png") })
    }
    await page.setViewportSize({ width: 320, height: 740 })
    await section.scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await expect
      .poll(async () =>
        section.getByRole("img").evaluate((image) => (image as HTMLImageElement).naturalWidth),
      )
      .toBe(2880)
    if (process.env.EDIT_EAR_CAPTURE && !locale) {
      await section.screenshot({ path: test.info().outputPath("desktop-announcement-mobile.png") })
    }
  }
  await page.goto("/")
  const form = page.locator("#desktop form")
  const input = form.getByRole("textbox", { name: "Email" })
  const join = form.getByRole("button", { name: "Join the waitlist" })
  await input.fill("not-an-email")
  await join.click()
  expect(
    await input.evaluate((element) => (element as HTMLInputElement).validity.typeMismatch),
  ).toBe(true)
  await input.fill("invalid@domain")
  await join.click()
  await expect(form.getByRole("status")).toContainText("Enter a valid email address.")
  await expect(input).toBeFocused()
  await input.fill(`preview-${Date.now()}@example.invalid`)
  await page.route("**/v1/desktop-waitlist", (route) =>
    route.fulfill({
      status: 503,
      json: { detail: { code: "request_failed" } },
      headers: { "Access-Control-Allow-Origin": "*" },
    }),
  )
  await join.click()
  await expect(form.getByRole("status")).toContainText("Request failed")
  await expect(input).toHaveValue(/preview-.*@example.invalid/)
  await page.unroute("**/v1/desktop-waitlist")
  const response = page.waitForResponse(
    (response) =>
      response.url().endsWith("/v1/desktop-waitlist") && response.request().method() === "POST",
  )
  await join.click()
  const result = await response
  expect(result.status()).toBe(200)
  expect(result.request().headers()["authorization"]).toBeUndefined()
  await expect(form.getByRole("status")).toContainText("You’re on the list!")
})
