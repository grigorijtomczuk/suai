import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:3107";

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  use: { baseURL },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run start -- --port 3107",
    url: `${baseURL}/start`,
    reuseExistingServer: false,
  },
});
