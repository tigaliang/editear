import { defineConfig, devices } from "@playwright/test"
const authEmulator = process.env.EDIT_EAR_TEST_AUTH_EMULATOR
export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:3100",
    ...devices["Desktop Chrome"],
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: [
    {
      command: `cd ../backend && PYTHONPATH=. ${process.env.EDIT_EAR_TEST_PYTHON ?? "python3"} tests/e2e_server.py`,
      env: authEmulator
        ? { EDIT_EAR_BILLING_ENABLED: "1", FIREBASE_AUTH_EMULATOR_HOST: authEmulator }
        : undefined,
      url: "http://127.0.0.1:8100/health",
      reuseExistingServer: false,
      timeout: 30000,
    },
    {
      command:
        "NEXT_PUBLIC_LOCAL_MODE=true NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8100 npm run dev -- --port 3100",
      env: authEmulator
        ? { NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL: `http://${authEmulator}` }
        : undefined,
      url: "http://127.0.0.1:3100",
      reuseExistingServer: false,
      timeout: 60000,
    },
  ],
})
