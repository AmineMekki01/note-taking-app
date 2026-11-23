const { defineConfig } = require('@playwright/test');

const PORT = process.env.PORT || 4100;

module.exports = defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    // CI=1 turns off Metro's file watching/interactive prompts.
    command: `CI=1 npx expo start --web --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
