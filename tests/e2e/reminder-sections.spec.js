const { test, expect } = require('@playwright/test');

// Fixed clock and zone: 'now' is Sat 28 Nov 2026, 10:00 UTC. Runs at 320px, the narrowest supported width.
test.use({ timezoneId: 'UTC', locale: 'en-US', viewport: { width: 320, height: 640 } });
const NOW = Date.UTC(2026, 10, 28, 10, 0);
const H = 36e5;
const T = { timeout: 60_000 };
const KEY = '@morrow/notes-v2';
const tab = (page, name) => page.getByText(name, { exact: true }).last().click();
const hero = page => page.getByText(/^(NEXT REMINDER|A FRESH PAGE)$/).locator('xpath=../..');
const note = (id, title, remindAt, extra = {}) => ({ id, title, body: '', tag: 'Work', updatedAtMs: 1, pinned: false, archived: false, reminder: 'Pick date & time', remindAt, items: [], ...extra });
// Pinned and listed first, but due last: the tab must ignore Pinned first and stored order.
const SEED = [
  note('later', 'Renew passport', NOW + 240 * H, { pinned: true }),
  note('tomorrow', 'Call the dentist', NOW + 24 * H),
  note('today', 'Pick up groceries', NOW + 8 * H),
  note('overdue', 'Pay the rent', NOW - 24 * H),
];

// Seeds only once, so a reload keeps what the app saved.
const open = async (page, notes) => {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, JSON.stringify(notes)]);
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
};

test('sections run Overdue, Today, Tomorrow, Later with cards in time order', async ({ page }) => {
  await open(page, SEED);
  await tab(page, 'Reminders');
  const headings = page.getByRole('heading', { name: /reminders?$/ });
  await expect(headings).toHaveText(['OVERDUE · 1', 'TODAY · 1', 'TOMORROW · 1', 'LATER · 1']);
  await expect(page.getByRole('heading', { name: 'Overdue, 1 reminder' })).toBeVisible();
  const titles = ['Pay the rent', 'Pick up groceries', 'Call the dentist', 'Renew passport'];
  const boxes = await Promise.all(titles.map(t => page.getByText(t, { exact: true }).boundingBox()));
  expect(boxes.map(b => b.y)).toEqual([...boxes.map(b => b.y)].sort((a, b) => a - b));
  // Each header fits on one line at 320px.
  for (const h of await headings.all()) expect((await h.boundingBox()).height).toBeLessThan(20);
});

test('the hero shows the earliest reminder that is not overdue', async ({ page }) => {
  await open(page, SEED);
  await expect(hero(page)).toContainText('Pick up groceries');
});

test('all reminders overdue: the hero shows a fresh page', async ({ page }) => {
  await open(page, [note('overdue', 'Pay the rent', NOW - H)]);
  await expect(hero(page)).toContainText('A FRESH PAGE');
  await expect(page.getByText('reminders', { exact: true }).locator('xpath=preceding-sibling::*[1]')).toHaveText('1');
});

test('Done removes the card and its section, and survives reload', async ({ page }) => {
  await open(page, SEED);
  await tab(page, 'Reminders');
  const card = page.getByText('Pay the rent', { exact: true }).locator('xpath=ancestor::*[.//*[@aria-label="Mark reminder done"]][1]');
  await card.getByRole('button', { name: 'Mark reminder done' }).click();
  await expect(page.getByText('Pay the rent', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^Overdue/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /reminders?$/ })).toHaveCount(3);
  await page.reload();
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await tab(page, 'Reminders');
  await expect(page.getByRole('heading', { name: /^Today/ })).toBeVisible();
  await expect(page.getByText('Pay the rent', { exact: true })).toHaveCount(0);
});

test('search shows only matching sections with matching counts', async ({ page }) => {
  await open(page, SEED);
  await tab(page, 'Reminders');
  await page.getByPlaceholder(/search/i).fill('p');
  await expect(page.getByRole('heading', { name: /reminders?$/ })).toHaveText(['OVERDUE · 1', 'TODAY · 1', 'LATER · 1']);
});

test('an empty tab shows Your day is clear and no headers', async ({ page }) => {
  await open(page, [note('plain', 'Just a note', null, { reminder: 'No reminder' })]);
  await tab(page, 'Reminders');
  await expect(page.getByText('Your day is clear')).toBeVisible();
  await expect(page.getByRole('heading', { name: /reminders?$/ })).toHaveCount(0);
});
