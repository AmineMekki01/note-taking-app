const { test, expect } = require('@playwright/test');

const NOTES = '@morrow/notes-v2';
const T = { timeout: 60_000 };
const stored = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), NOTES);

test('back-to-back quick adds get distinct ids, pin is independent, no duplicate-key warning', async ({ page }) => {
  const warnings = [];
  page.on('console', m => /same key|unique "key"/i.test(m.text()) && warnings.push(m.text()));
  await page.goto('/');
  const input = page.getByTestId('quick-add');
  await expect(input).toBeVisible(T);
  await input.fill('Same ms A'); await input.press('Enter');
  await input.fill('Same ms B'); await input.press('Enter');
  await expect(page.getByText('Same ms A')).toBeVisible();
  await expect(page.getByText('Same ms B')).toBeVisible();
  const mine = (await stored(page)).filter(n => n.title.startsWith('Same ms'));
  expect(new Set(mine.map(n => n.id)).size).toBe(2);
  await page.getByText('Same ms A').locator('xpath=../..').getByLabel('Pin note').click();
  await expect.poll(async () => (await stored(page)).filter(n => n.pinned && n.title.startsWith('Same ms')).map(n => n.title)).toEqual(['Same ms A']);
  expect(warnings).toEqual([]);
});

test('existing ids are kept on edit; duplicate gets a new id', async ({ page }) => {
  const seeded = [{ id: '1700000000000', title: 'Old note', body: 'old', tag: 'Work', updatedAtMs: 1700000000000, pinned: false, archived: false, reminder: 'No reminder' }];
  await page.addInitScript(([k, v]) => { if (!sessionStorage.getItem('s')) { sessionStorage.setItem('s', '1'); localStorage.setItem(k, v); } }, [NOTES, JSON.stringify(seeded)]);
  await page.goto('/');
  await page.getByText('Old note').click();
  await page.getByRole('button', { name: 'Edit note text' }).click();
  await page.getByPlaceholder('Write freely...').fill('edited');
  await page.getByText('Save changes').click();
  await page.reload();
  await expect(page.getByText('edited')).toBeVisible(T);
  expect((await stored(page)).map(n => n.id)).toEqual(['1700000000000']);
  await page.getByText('Old note').click();
  await page.getByText('Duplicate').click();
  await expect.poll(async () => (await stored(page)).length).toBe(2);
  const ids = (await stored(page)).map(n => n.id);
  expect(new Set(ids).size).toBe(2);
  expect(ids).toContain('1700000000000');
});

test('pin on the top card is clickable at the default viewport (not covered by the FAB)', async ({ page }) => {
  await page.goto('/');
  const input = page.getByTestId('quick-add');
  await expect(input).toBeVisible(T);
  await input.fill('Alpha'); await input.press('Enter');
  await input.fill('Beta'); await input.press('Enter');
  await page.getByText('Beta').locator('xpath=../..').getByLabel('Pin note').click({ timeout: 5_000 });
  await expect(page.getByText('Beta').locator('xpath=../..').getByLabel('Unpin note')).toBeVisible();
});
