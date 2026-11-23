const { defineConfig } = require('@playwright/test');

const PORT = process.env.PORT || 4100;

module.exports = defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    // Static export + tiny server: avoids Expo's dev-server port probing, which fails in some environments.
    command: `npx expo export --platform web && PORT=${PORT} node tests/e2e/serve.js`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
