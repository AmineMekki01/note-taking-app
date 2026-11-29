const { test, expect } = require('@playwright/test');

const NOTES = '@morrow/notes-v2';
const PREFS = '@morrow/preferences-v2';
const TAGS = '@morrow/tags';
const T = { timeout: 60_000 };

const seed = (page, entries) => page.addInitScript(e => {
  // Seed only on the first load so reloads see whatever the app left behind.
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  Object.entries(e).forEach(([k, v]) => localStorage.setItem(k, v));
}, entries);
const get = (page, key) => page.evaluate(k => localStorage.getItem(k), key);
const quickAdd = async (page, text) => {
  await page.getByTestId('quick-add').fill(text);
  await page.getByTestId('quick-add').press('Enter');
  await expect(page.getByText(text).first()).toBeVisible();
};

for (const [name, entries, key] of [
  ['invalid notes JSON', { [NOTES]: '{oops' }, NOTES],
  ['notes that are not an array', { [NOTES]: '{}' }, NOTES],
  ['invalid prefs JSON', { [PREFS]: 'nope' }, PREFS],
  ['invalid tags JSON', { [TAGS]: '[oops' }, TAGS],
  ['tags that are not a tag list', { [TAGS]: '[{"id":1,"name":"Work"}]' }, TAGS],
]) {
  test(`${name}: banner shown, stored value never overwritten`, async ({ page }) => {
    await seed(page, entries);
    await page.goto('/');
    await expect(page.getByTestId('storage-banner')).toBeVisible(T);
    await quickAdd(page, 'Should not persist');
    await page.getByText('Settings', { exact: true }).click();
    await expect(page.getByTestId('storage-banner')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('storage-banner')).toBeVisible(T);
    expect(await get(page, key)).toBe(entries[key]);
  });
}

test('reset: cancel keeps banner and data, accept restores starter and saving resumes', async ({ page }) => {
  await seed(page, { [NOTES]: '{oops' });
  await page.goto('/');
  await expect(page.getByTestId('storage-banner')).toBeVisible(T);

  const messages = [];
  let accept = false;
  page.on('dialog', d => { messages.push(d.message()); accept ? d.accept() : d.dismiss(); });
  await page.getByTestId('storage-reset').click();
  await expect.poll(() => messages.length).toBe(1);
  expect(messages[0]).toContain('Reset saved data?');
  await expect(page.getByTestId('storage-banner')).toBeVisible();
  expect(await get(page, NOTES)).toBe('{oops');

  accept = true;
  await page.getByTestId('storage-reset').click();
  await expect(page.getByTestId('storage-banner')).toBeHidden();
  await expect(page.getByText('Project Atlas kickoff').first()).toBeVisible();
  await quickAdd(page, 'After reset');
  await page.reload();
  await expect(page.getByText('After reset').first()).toBeVisible(T);
  await expect(page.getByTestId('storage-banner')).toBeHidden();
});

test('valid empty array: no banner, empty state, new note persists', async ({ page }) => {
  await seed(page, { [NOTES]: '[]' });
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await expect(page.getByTestId('storage-banner')).toBeHidden();
  await expect(page.getByText('Project Atlas kickoff')).toHaveCount(0);
  await quickAdd(page, 'First real note');
  await page.reload();
  await expect(page.getByText('First real note').first()).toBeVisible(T);
});

test('first launch: starter notes, no banner', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Project Atlas kickoff').first()).toBeVisible(T);
  await expect(page.getByText('Ideas for the weekend').first()).toBeVisible();
  await expect(page.getByText('Books I want to remember').first()).toBeVisible();
  await expect(page.getByTestId('storage-banner')).toBeHidden();
});
