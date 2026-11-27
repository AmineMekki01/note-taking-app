const { test, expect } = require('@playwright/test');

const NOTES = '@morrow/notes-v2';
const PREFS = '@morrow/preferences-v2';
const T = { timeout: 60_000 };
const SORTS = ['Newest', 'Oldest', 'Title A–Z', 'Title Z–A', 'Pinned'];

// 'Cherry' is stored before the newer 'cherry', so only the newest-first tie-break puts 'cherry' ahead.
const SEED = [['Cherry', 100, false], ['Banana', 500, false], ['apple', 400, true], ['cherry', 300, false], ['date', 200, true]]
  .map(([title, updatedAtMs, pinned]) => ({ id: title, title, body: '', tag: 'Work', pinned, archived: false, reminder: 'No reminder', updatedAtMs }));

const ORDER = {
  'Newest': ['Banana', 'apple', 'cherry', 'date', 'Cherry'],
  'Oldest': ['Cherry', 'date', 'cherry', 'apple', 'Banana'],
  'Title A–Z': ['apple', 'Banana', 'cherry', 'Cherry', 'date'],
  'Title Z–A': ['date', 'cherry', 'Cherry', 'Banana', 'apple'],
  'Pinned': ['apple', 'date', 'Banana', 'cherry', 'Cherry'],
};
const PINNED_FIRST = {
  'Newest': ['apple', 'date', 'Banana', 'cherry', 'Cherry'],
  'Oldest': ['date', 'apple', 'Cherry', 'cherry', 'Banana'],
  'Title A–Z': ['apple', 'date', 'Banana', 'cherry', 'Cherry'],
  'Title Z–A': ['date', 'apple', 'cherry', 'Cherry', 'Banana'],
  'Pinned': ['apple', 'date', 'Banana', 'cherry', 'Cherry'],
};

// Seed only on the first load so reloads see whatever the app left behind.
const open = async (page, prefs) => {
  await page.addInitScript(entries => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    Object.entries(entries).forEach(([k, v]) => localStorage.setItem(k, v));
  }, { [NOTES]: JSON.stringify(SEED), ...(prefs && { [PREFS]: JSON.stringify(prefs) }) });
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByRole('tab', { name: 'Notes' }).click();
};
const sortButton = (page, name) => page.getByRole('button', { name: `Sort notes, currently ${name}`, exact: true });
const pickSort = async (page, name) => {
  await page.getByRole('button', { name: /^Sort notes, currently / }).click();
  await page.getByRole('radio', { name, exact: true }).click();
  await expect(page.getByRole('radiogroup')).toBeHidden();
};
const titles = page => page.getByText(/^(apple|Banana|cherry|Cherry|date)$/);
const savedPrefs = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), PREFS);

for (const [label, pinnedFirst, expected] of [['each sort orders the list', false, ORDER], ['pinned first applies on top of every sort', true, PINNED_FIRST]]) {
  test(label, async ({ page }) => {
    await open(page);
    if (pinnedFirst) await page.getByRole('switch', { name: /^Pinned first/ }).click();
    // Newest is already current, so it goes last to be a real change.
    for (const name of [...SORTS.slice(1), SORTS[0]]) {
      await pickSort(page, name);
      await expect(sortButton(page, name)).toBeVisible();
      await expect(titles(page)).toHaveText(expected[name]);
    }
  });
}

for (const name of SORTS) {
  test(`${name} survives a reload`, async ({ page }) => {
    await open(page, { notifications: false, theme: 'Warm' });
    await pickSort(page, name);
    await expect.poll(() => savedPrefs(page)).toEqual({ notifications: false, theme: 'Warm', sort: name });
    await page.reload();
    await page.getByRole('tab', { name: 'Notes' }).click();
    await expect(sortButton(page, name)).toBeVisible(T);
    await expect(titles(page)).toHaveText(ORDER[name]);
    expect(await savedPrefs(page)).toEqual({ notifications: false, theme: 'Warm', sort: name });
  });
}

for (const [label, extra] of [['no sort', {}], ["the old 'Recent'", { sort: 'Recent' }], ['a garbage sort', { sort: 42 }]]) {
  test(`stored prefs with ${label} load as Newest`, async ({ page }) => {
    await open(page, { notifications: false, theme: 'Warm', ...extra });
    await expect(sortButton(page, 'Newest')).toBeVisible();
    await expect(page.getByTestId('storage-banner')).toBeHidden();
    await expect.poll(() => savedPrefs(page)).toEqual({ notifications: false, theme: 'Warm', sort: 'Newest' });
  });
}
