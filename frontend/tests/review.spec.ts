import { test, expect } from "@playwright/test"
import en from "../messages/en.json"
import es from "../messages/es.json"
import pt from "../messages/pt.json"
import zh from "../messages/zh.json"
import { correspondingTime } from "../lib/playback"
import type { Change } from "../lib/types"

function wav(frequency: number, count = 32000) {
  const buffer = Buffer.alloc(44 + count * 2)
  buffer.write("RIFF", 0)
  buffer.writeUInt32LE(buffer.length - 8, 4)
  buffer.write("WAVEfmt ", 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(16000, 24)
  buffer.writeUInt32LE(32000, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write("data", 36)
  buffer.writeUInt32LE(count * 2, 40)
  for (let i = 0; i < count; i++)
    buffer.writeInt16LE(
      Math.round(12000 * Math.sin((2 * Math.PI * frequency * i) / 16000)),
      44 + i * 2,
    )
  return buffer
}
test("A/B correspondence respects edit anchors and verified shared intervals", () => {
  const mapping = {
    acousticMapping: [{ oldStartMs: 40000, oldEndMs: 40500, newStartMs: 43000, newEndMs: 43500 }],
  }
  const removed: Change = {
    id: "deletion",
    kind: "deleted",
    evidenceClass: "suspected",
    severity: "normal",
    evidence: [],
    reviewStatus: "pending",
    note: "",
    oldSpan: { startMs: 7000, endMs: 9000, text: "remove this", precision: "word" },
    newSpan: { startMs: 10000, endMs: 10000, text: null, precision: "anchor" },
  }
  expect(correspondingTime(mapping, removed, "old", 6000)).toBe(9000)
  expect(correspondingTime(mapping, removed, "old", 8000)).toBe(10000)
  expect(correspondingTime(mapping, removed, "old", 9500)).toBe(10500)
  expect(correspondingTime(mapping, removed, "new", 10000)).toBe(7000)
  expect(correspondingTime(mapping, removed, "old", 40250)).toBe(43250)
  expect(correspondingTime(mapping, removed, "new", 43250)).toBe(40250)
  expect(correspondingTime(mapping, removed, "old", 25000)).toBeNull()
})
for (const [locale, m] of Object.entries({ en, es, pt, zh })) {
  test(`full review workflow in ${locale}`, async ({ page }) => {
    await page.goto("/workspace")
    await page.getByLabel(en.interfaceLanguage).selectOption(locale)
    await expect(page.getByRole("heading", { name: m.selectEpisode })).toBeVisible()
    await page.getByRole("button", { name: m.newEpisode, exact: true }).last().click()
    await page.getByLabel(m.episodeName).fill(`Test episode ${locale}`)
    await page.getByRole("button", { name: m.create, exact: true }).click()
    await expect(page.getByRole("heading", { name: `Test episode ${locale}` })).toBeVisible()
    await page
      .locator("input[type=file]")
      .setInputFiles({ name: "old.wav", mimeType: "audio/wav", buffer: wav(200) })
    await expect(page.getByText("old.wav", { exact: true })).toBeVisible()
    await expect(page.getByText(m.ready, { exact: true })).toHaveCount(1)
    await page
      .locator("input[type=file]")
      .setInputFiles({ name: "new.wav", mimeType: "audio/wav", buffer: wav(500) })
    await expect(page.getByText(m.ready, { exact: true })).toHaveCount(2)
    await page.getByRole("combobox", { name: m.contentLanguage, exact: true }).selectOption(locale)
    await page.getByRole("textbox", { name: m.revisionRequests, exact: true }).fill("Check amount")
    await page.getByRole("button", { name: m.startComparison, exact: true }).click()
    await expect(page.getByRole("heading", { name: "V1 → V2" })).toBeVisible({ timeout: 30000 })
    await expect(page.getByRole("heading", { name: m.evidence })).toBeVisible()
    await expect(page.getByRole("button", { name: m.play, exact: true })).toBeEnabled()
    await expect
      .poll(async () =>
        page
          .locator("audio")
          .evaluateAll((elements) =>
            elements.every(
              (e) =>
                (e as HTMLAudioElement).readyState >= 1 && (e as HTMLAudioElement).error === null,
            ),
          ),
      )
      .toBe(true)
    await page.getByRole("button", { name: m.play, exact: true }).click()
    await expect(page.getByRole("button", { name: m.pause, exact: true })).toBeVisible()
    await page.getByRole("button", { name: m.pause, exact: true }).click()
    await expect(page.getByText(m.mediaUnavailable, { exact: true })).toHaveCount(0)
    if (process.env.EDIT_EAR_CAPTURE)
      await page.screenshot({ path: test.info().outputPath("review.png"), fullPage: true })
    if (locale === "zh") {
      await page.setViewportSize({ width: 390, height: 844 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        390,
      )
      await page.setViewportSize({ width: 1280, height: 720 })
    }
    await expect(page.getByRole("button", { name: m.approve })).toBeDisabled()
    await page.getByRole("button", { name: m.confirmChange, exact: true }).click()
    await expect(page.getByRole("button", { name: m.confirmChange })).toHaveClass(/success-action/)
    const request = page.locator(".request-card")
    await request.locator("select").last().selectOption("completed")
    await request.getByRole("button", { name: m.save, exact: true }).click()
    await expect(page.getByRole("button", { name: m.approve })).toBeEnabled()
    await page.getByRole("button", { name: m.approve }).click()
    await expect(page.locator(".report")).toContainText(`Test episode ${locale}`)
    await expect(page.getByRole("dialog")).toBeVisible()
    await page.getByRole("dialog").getByRole("button", { name: m.close }).click()
    await expect(
      page.locator(".review-heading").getByText(m.approved, { exact: true }),
    ).toBeVisible()
    await page.reload()
    await expect(
      page.locator(".review-heading").getByText(m.approved, { exact: true }),
    ).toBeVisible()
  })
}
test("review seeks to deletion anchors, loops and preserves playback after media renewal", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const set = window.setInterval
    window.setInterval = function (callback: TimerHandler, timeout?: number, ...args: unknown[]) {
      if (timeout === 15 * 60 * 1000 && typeof callback === "function") {
        ;(window as Window & { refreshReviewMedia?: () => void }).refreshReviewMedia = () =>
          callback()
      }
      return Reflect.apply(set, window, [callback, timeout, ...args])
    } as typeof window.setInterval
  })
  let renewals = 0
  await page.route("**/v1/comparisons/*/media-url", async (route) => {
    if (route.request().method() !== "POST") return route.continue()
    const response = await route.fetch()
    const media = await response.json()
    renewals += 1
    await route.fulfill({
      response,
      json: {
        old: media.old + "&testRenewal=" + renewals,
        new: media.new + "&testRenewal=" + renewals,
      },
    })
  })
  await page.goto("/workspace")
  await page.getByLabel(en.interfaceLanguage).selectOption("en")
  await page.getByRole("button", { name: en.newEpisode, exact: true }).last().click()
  await page.getByLabel(en.episodeName).fill("Aligned listening")
  await page.getByRole("button", { name: en.create, exact: true }).click()
  await expect(page.getByRole("heading", { name: "Aligned listening" })).toBeVisible()
  const upload = page.locator("input[type=file]")
  await upload.setInputFiles({
    name: "old.wav",
    mimeType: "audio/wav",
    buffer: wav(200, 16000 * 16),
  })
  await expect(page.getByText(en.ready, { exact: true })).toHaveCount(1)
  await upload.setInputFiles({
    name: "new.wav",
    mimeType: "audio/wav",
    buffer: wav(500, 16000 * 14),
  })
  await expect(page.getByText(en.ready, { exact: true })).toHaveCount(2)
  await page.getByRole("combobox", { name: en.contentLanguage, exact: true }).selectOption("en")
  await page.getByRole("button", { name: en.startComparison, exact: true }).click()
  const player = page.locator(".player")
  const old = player.locator("audio").nth(0),
    newer = player.locator("audio").nth(1)
  const deleted = page.locator(".change-row").filter({ hasText: en.removed })
  await expect(deleted).toBeVisible({ timeout: 30000 })
  await deleted.click()
  await expect
    .poll(() => newer.evaluate((element) => (element as HTMLAudioElement).readyState))
    .toBeGreaterThan(0)
  await expect
    .poll(() => old.evaluate((element) => (element as HTMLAudioElement).readyState))
    .toBeGreaterThan(0)
  const seek = (side: "old" | "new", ms: number) =>
    player
      .locator('input[type="range"]')
      .nth(side === "old" ? 0 : 1)
      .fill(String(ms))
  const position = (track: typeof old) =>
    track.evaluate((element) => (element as HTMLAudioElement).currentTime)
  await seek("old", 8000)
  await player.getByRole("button", { name: "A → B" }).click()
  await expect.poll(() => position(newer)).toBeCloseTo(10, 1)
  await player.getByRole("button", { name: "B → A" }).click()
  await expect.poll(() => position(old)).toBeCloseTo(7, 1)
  await seek("new", 13900)
  await player.getByRole("button", { name: en.play, exact: true }).click()
  await expect.poll(() => position(newer)).toBeLessThan(6.5)
  await expect(player.getByRole("button", { name: en.pause, exact: true })).toBeVisible()
  const before = await position(newer)
  const urlBefore = await newer.evaluate((e) => (e as HTMLAudioElement).currentSrc)
  const renewalsBefore = renewals
  await page.evaluate(() =>
    (window as Window & { refreshReviewMedia?: () => void }).refreshReviewMedia?.(),
  )
  await expect.poll(() => renewals).toBeGreaterThan(renewalsBefore)
  await expect
    .poll(() => newer.evaluate((e) => (e as HTMLAudioElement).currentSrc))
    .not.toBe(urlBefore)
  await expect.poll(() => position(newer)).toBeGreaterThan(before)
  await expect.poll(() => newer.evaluate((e) => (e as HTMLAudioElement).paused)).toBe(false)
  await player.getByRole("button", { name: en.pause, exact: true }).click()

  // The first response is deliberately held until the revised transcript has rendered.
  let releaseOld!: () => void
  const release = new Promise<void>((resolve) => {
    releaseOld = resolve
  })
  let ready = false
  await page.route("**/v1/comparisons/*/transcript?**", async (route) => {
    if (new URL(route.request().url()).searchParams.get("side") === "old") {
      const response = await route.fetch()
      ready = true
      await release
      await route.fulfill({ response })
      return
    }
    await route.continue()
  })
  await page.getByRole("button", { name: en.transcript }).click()
  await expect.poll(() => ready).toBe(true)
  const transcript = page.locator(".transcript-browser")
  await transcript.getByRole("button", { name: en.revised, exact: true }).click()
  await expect(transcript.locator(".token")).toHaveCount(2)
  const stale = page.waitForResponse((response) => response.url().includes("transcript?side=old"))
  releaseOld()
  await stale
  await expect(transcript.locator(".token")).toHaveCount(2)
  await expect(transcript.getByRole("button", { name: "remove", exact: true })).toHaveCount(0)
  await transcript.getByRole("button", { name: "outro", exact: true }).click()
  await expect.poll(() => position(newer)).toBeCloseTo(10, 1)
  await expect(player.getByRole("button", { name: en.fullEpisode })).toBeVisible()
  await deleted.click()
  await expect(player.getByRole("button", { name: en.loop })).toBeVisible()
  await expect.poll(() => position(newer)).toBeCloseTo(5, 1)
})
test("an interrupted upload resumes the original version across browser sessions", async ({
  page,
}) => {
  await page.goto("/workspace")
  await page.getByLabel(en.interfaceLanguage).selectOption("en")
  await page.getByRole("button", { name: en.newEpisode, exact: true }).last().click()
  await page.getByLabel(en.episodeName).fill("Interrupted upload")
  await page.getByRole("button", { name: en.create, exact: true }).click()
  await expect(page.getByRole("heading", { name: "Interrupted upload" })).toBeVisible()
  const buffer = wav(200, 2 * 1024 * 1024)
  const file = { name: "interrupted.wav", mimeType: "audio/wav", buffer }
  let created = 0
  await page.route("**/v1/episodes/*/versions", async (route) => {
    if (route.request().method() === "POST") {
      created += 1
      if (created === 1) {
        const response = await route.fetch()
        expect(response.status()).toBe(201)
        await route.abort("failed")
        return
      }
    }
    await route.continue()
  })
  const ranges: string[] = []
  await page.route("**/v1/episodes/*/versions/*/upload", async (route) => {
    if (route.request().method() === "PUT") {
      ranges.push(route.request().headers()["content-range"])
      if (ranges.length === 1) {
        const response = await route.fetch()
        expect(response.status()).toBe(308)
        await route.abort("failed")
        return
      }
    }
    await route.continue()
  })
  const input = page.locator("input[type=file]")
  await input.setInputFiles(file)
  await expect(page.getByText(en.upload_failed, { exact: true })).toBeVisible()
  await expect(page.getByText(en.uploading, { exact: true })).toHaveCount(1)

  await input.setInputFiles(file)
  await expect.poll(() => ranges.length).toBe(1)
  await expect(page.getByText(en.upload_failed, { exact: true })).toBeVisible()
  await page.evaluate(() => sessionStorage.clear())
  await input.setInputFiles(file)
  await expect(page.getByText(en.ready, { exact: true })).toHaveCount(1)
  await expect(page.getByText("interrupted.wav", { exact: true })).toHaveCount(1)
  expect(ranges).toEqual([
    `bytes 0-4194303/${buffer.length}`,
    `bytes 4194304-${buffer.length - 1}/${buffer.length}`,
  ])
  expect(created).toBe(2) // new-tab resume replays the same creation ID
})
test("landing works on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  const plans = page.locator(".plan-card")
  await expect(plans).toHaveCount(3)
  await expect(plans.filter({ hasText: en.studioPlan })).toContainText("$49")
  await expect(plans.filter({ hasText: en.studioPlan })).toContainText(en.studioPlanBody)
  await expect(page.getByRole("link", { name: en.subscribeStudio })).toHaveAttribute(
    "href",
    "/workspace?billing=studio",
  )
  if (process.env.EDIT_EAR_CAPTURE)
    await page.screenshot({ path: test.info().outputPath("mobile.png"), fullPage: true })
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(390)
  await page.getByRole("link", { name: en.openWorkspace }).first().click()
  await expect(page.getByRole("heading", { name: en.selectEpisode })).toBeVisible()
})

test("desktop landing layout", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  if (process.env.EDIT_EAR_CAPTURE)
    await page.screenshot({ path: test.info().outputPath("landing.png"), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440)
})

test("loading actions stay disabled and the marketing footer is distinct", async ({ page }) => {
  await page.goto("/")
  await page.getByLabel(en.interfaceLanguage).selectOption("zh")
  await expect(page.locator('.language-picker img[src="/flags/zh.png"]').first()).toBeVisible()
  await expect(page.locator(".site-footer")).toBeVisible()
  expect(
    await page.locator(".site-footer").evaluate((e) => getComputedStyle(e).backgroundColor),
  ).not.toBe(await page.locator("body").evaluate((e) => getComputedStyle(e).backgroundColor))
  await page.getByLabel(zh.interfaceLanguage).selectOption("en")
  await expect(page.getByLabel(en.interfaceLanguage)).toBeVisible()
  await page.goto("/workspace")
  await page.getByRole("button", { name: en.newEpisode, exact: true }).last().click()
  await page.getByLabel(en.episodeName).fill("Loading state check")
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  let creates = 0
  await page.route("**/v1/episodes", async (route) => {
    if (route.request().method() === "POST") {
      creates++
      await hold
    }
    await route.continue()
  })
  const create = page.getByRole("button", { name: en.create, exact: true })
  await create.click()
  await expect(create).toBeDisabled()
  await expect(create.locator(".spinner")).toBeVisible()
  expect(creates).toBe(1)
  release()
  await expect(page.getByRole("heading", { name: "Loading state check" })).toBeVisible()
  expect(creates).toBe(1)
})

test("brand is visible on the main routes", async ({ page }) => {
  for (const path of ["/", "/privacy", "/workspace"]) {
    await page.goto(path)
    await expect(page.locator(".brand").first()).toBeVisible()
  }
})
