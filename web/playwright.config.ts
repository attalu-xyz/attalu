import { defineConfig } from "@playwright/test";

const port = Number(process.env.PORT ?? 5199);
// With NETWORK=testnet the specs that need a network play on the test network, so the app must too.
const mode = process.env.NETWORK === "testnet" ? " --mode testnet" : "";

export default defineConfig({
  testDir: "e2e",
  use: {
    baseURL: `http://localhost:${port}`,
    // Set CHROMIUM to use an installed browser whose revision differs from Playwright's.
    launchOptions: { executablePath: process.env.CHROMIUM },
  },
  webServer: { command: `npx vite${mode} --port ${port} --strictPort`, port },
});
