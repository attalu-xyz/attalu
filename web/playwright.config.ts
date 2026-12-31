import { defineConfig } from "@playwright/test";

const port = Number(process.env.PORT ?? 5199);

export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: `http://localhost:${port}`,
    // Set CHROMIUM to use an installed browser whose revision differs from Playwright's.
    launchOptions: { executablePath: process.env.CHROMIUM },
  },
  webServer: { command: `npx vite --port ${port} --strictPort`, port },
});
