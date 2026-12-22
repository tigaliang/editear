import { test, expect } from "@playwright/test"
import { randomUUID } from "node:crypto"
import en from "../messages/en.json"

test("email link flow through confirmation, account terms and deletion", async ({
  page,
  browser,
}) => {
  test.skip(!process.env.EDIT_EAR_TEST_AUTH_EMULATOR, "Requires the local Firebase Auth Emulator")
  const email = `auth-ui-${randomUUID()}@example.invalid`
  await page.goto("/workspace")
  await page.getByRole("button", { name: en.rejectAnalytics }).click()
  await expect(page.getByRole("heading", { name: en.privateWorkspace })).toBeVisible()
  const send = page.getByRole("button", { name: en.sendLink })
  await expect(send).toBeDisabled()
  await page.getByRole("textbox", { name: en.email, exact: true }).fill(email)
  await send.click()
  await expect(page.getByRole("heading", { name: en.checkInbox })).toBeVisible()
  await expect(page.getByRole("status").filter({ hasText: email })).toBeVisible()
  await expect(page.getByRole("button", { name: en.resendSignInLink })).toBeEnabled()
  await expect(page.getByRole("button", { name: en.useDifferentEmail })).toBeEnabled()
  const link = page.getByRole("link", { name: en.openTestLink })
  await expect(link).toBeVisible()
  if (process.env.EDIT_EAR_CAPTURE)
    await page
      .locator(".access-card")
      .screenshot({ path: test.info().outputPath("email-sent.png") })
  const href = await link.getAttribute("href")
  expect(href).toBeTruthy()
  const other = await browser.newContext({
    locale: "en-US",
    viewport: { width: 1440, height: 900 },
  })
  try {
    const confirmation = await other.newPage()
    await confirmation.goto(href!)
    await expect(confirmation.getByRole("heading", { name: en.confirmEmail })).toBeVisible()
    await expect(confirmation.getByText(en.emailConfirmationCopy)).toBeVisible()
    const complete = confirmation.getByRole("button", { name: en.completeSignIn })
    await expect(complete).toBeDisabled()
    await confirmation.getByRole("button", { name: en.rejectAnalytics }).click()
    if (process.env.EDIT_EAR_CAPTURE)
      await confirmation.screenshot({
        path: test.info().outputPath("confirm-email-desktop.png"),
        fullPage: true,
      })
    await confirmation.setViewportSize({ width: 320, height: 740 })
    expect(
      await confirmation.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320)
    if (process.env.EDIT_EAR_CAPTURE)
      await confirmation.screenshot({
        path: test.info().outputPath("confirm-email-mobile.png"),
        fullPage: true,
      })
    await confirmation.getByRole("textbox", { name: en.email, exact: true }).fill(email)
    await complete.click()
    await expect(confirmation.getByRole("heading", { name: en.termsAcceptance })).toBeVisible()
    const accept = confirmation.getByRole("button", { name: en.termsAccept })
    const agreement = confirmation.getByRole("checkbox", { name: en.termsAgreement })
    await expect(agreement).not.toBeChecked()
    await expect(accept).toBeDisabled()
    for (const name of [en.terms, en.privacy, en.refunds, en.support]) {
      await expect(confirmation.getByRole("link", { name, exact: true })).toHaveCount(1)
    }
    if (process.env.EDIT_EAR_CAPTURE) {
      await confirmation.screenshot({
        path: test.info().outputPath("terms-mobile.png"),
        fullPage: true,
      })
      await confirmation.setViewportSize({ width: 1440, height: 900 })
      await confirmation.screenshot({
        path: test.info().outputPath("terms-desktop.png"),
        fullPage: true,
      })
      await confirmation.setViewportSize({ width: 320, height: 740 })
    }
    await agreement.check()
    await expect(accept).toBeEnabled()
    await agreement.uncheck()
    await expect(accept).toBeDisabled()
    await agreement.check()
    await confirmation.reload()
    await expect(agreement).not.toBeChecked()
    await expect(accept).toBeDisabled()
    await agreement.check()
    await accept.click()
    await expect(confirmation.locator(".account-profile")).toContainText(email)
    await expect(confirmation).not.toHaveURL(/oobCode=/)
    await confirmation.locator(".sidebar .brand").click()
    await expect(confirmation.locator(".nav-account")).toContainText(email)
    await confirmation.locator(".nav-account").click()
    await confirmation.getByRole("button", { name: en.accountSettings }).click()
    await confirmation.getByRole("checkbox", { name: en.deleteAccountConfirm }).check()
    await confirmation.getByRole("button", { name: en.confirmDeletion }).click()
    await expect(confirmation.locator(".nav-signin")).toBeVisible()
  } finally {
    await other.close()
  }
})
