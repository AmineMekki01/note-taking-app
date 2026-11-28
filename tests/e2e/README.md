# E2E tests

Run: `npx playwright install chromium` once, then `npm run test:e2e`.

## Seeding state

AsyncStorage on web is backed by `localStorage`, so seed it before the app loads:

```js
await page.addInitScript(() => {
  localStorage.setItem('@morrow/notes-v2', JSON.stringify([/* notes */]));
  localStorage.setItem('@morrow/preferences-v2', JSON.stringify({/* prefs */}));
});
await page.goto('/');
```

Use the same shapes `src/storage/storage.js` stores. Each test gets a fresh browser context, so state never leaks between tests.

## Stored data versions

`@morrow/schema` holds the schema version (no key = version 1); `src/storage/migrate.js` upgrades older data on load.
`fixtures/` holds real older shapes; `migrate.spec.js` seeds each one. When you bump `CURRENT_VERSION`, add a step and a fixture for the old version.
