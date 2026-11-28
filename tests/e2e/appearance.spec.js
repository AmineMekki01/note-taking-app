const { test, expect } = require('@playwright/test');

const PREFS = '@morrow/preferences-v2';
const SCHEMA = '@morrow/schema';
const T = { timeout: 60_000 };
const CANVAS = { light: 'rgb(245, 247, 243)', dark: 'rgb(18, 24, 21)', warm: 'rgb(255, 248, 238)' };

// Seed only on the first load so reloads see what the app saved. No prefs = a fresh install.
const open = async (page, { colorScheme, prefs, schema } = {}) => {
  await page.emulateMedia({ colorScheme });
  await page.addInitScript(([p, s]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    if (p) localStorage.setItem('@morrow/preferences-v2', p);
    if (s) localStorage.setItem('@morrow/schema', s);
  }, [prefs && JSON.stringify(prefs), schema]);
  await page.goto('/');
  await expect(page.getByTestId('quick-add')).toBeVisible(T);
  await page.getByRole('tab', { name: 'Settings' }).click();
};
// The first non-transparent background behind an element: what its text is actually drawn on.
const bgBehind = locator => locator.evaluate(el => {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const bg = getComputedStyle(n).backgroundColor;
    if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg;
  }
  return null;
});
const intro = page => page.getByText('A quieter home for your thoughts', { exact: false });
const canvas = page => bgBehind(intro(page));
const appearanceRow = page => page.getByRole('button', { name: /^Appearance, / });
const savedTheme = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null')?.theme, PREFS);

for (const [colorScheme, expected] of [['dark', CANVAS.dark], ['light', CANVAS.light]]) {
  test(`no saved pref, system ${colorScheme}: renders ${colorScheme} on System`, async ({ page }) => {
    await open(page, { colorScheme });
    await expect.poll(() => canvas(page)).toBe(expected);
    await expect(appearanceRow(page)).toHaveAccessibleName('Appearance, System');
  });
}

test('System follows the OS live, without a reload', async ({ page }) => {
  await open(page, { colorScheme: 'light' });
  await expect.poll(() => canvas(page)).toBe(CANVAS.light);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => canvas(page)).toBe(CANVAS.dark);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => canvas(page)).toBe(CANVAS.light);
});

// Each pick runs under the opposite system scheme, so the result can only come from the pick.
for (const [pick, colorScheme, expected] of [['Dark', 'light', CANVAS.dark], ['Light', 'dark', CANVAS.light], ['Warm', 'dark', CANVAS.warm]]) {
  test(`picking ${pick} under system ${colorScheme} applies at once and survives a reload`, async ({ page }) => {
    await open(page, { colorScheme });
    await appearanceRow(page).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Appearance', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('radio')).toContainText(['System', 'Light', 'Dark', 'Warm']);
    await expect(sheet.getByRole('radio', { name: 'System' })).toBeChecked();
    await sheet.getByRole('radio', { name: pick }).click();
    await expect(page.getByRole('radiogroup', { name: 'Appearance' })).toBeHidden();
    await expect.poll(() => canvas(page)).toBe(expected);
    await expect(appearanceRow(page)).toHaveAccessibleName(`Appearance, ${pick}`);
    await expect.poll(() => savedTheme(page)).toBe(pick);

    await page.reload();
    await expect(page.getByTestId('quick-add')).toBeVisible(T);
    await page.getByRole('tab', { name: 'Settings' }).click();
    await expect.poll(() => canvas(page)).toBe(expected);
    await expect(appearanceRow(page)).toHaveAccessibleName(`Appearance, ${pick}`);
  });
}

test('the close button closes the sheet without changing the look', async ({ page }) => {
  await open(page, { colorScheme: 'dark' });
  await appearanceRow(page).click();
  await page.getByRole('button', { name: 'Close appearance options' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Appearance' })).toBeHidden();
  await expect(appearanceRow(page)).toHaveAccessibleName('Appearance, System');
});

test.describe('saved prefs from older builds (no schema key)', () => {
  test("{ theme: 'Warm' } still loads Warm", async ({ page }) => {
    await open(page, { colorScheme: 'dark', prefs: { notifications: true, theme: 'Warm', sort: 'Newest' } });
    await expect.poll(() => canvas(page)).toBe(CANVAS.warm);
    await expect(appearanceRow(page)).toHaveAccessibleName('Appearance, Warm');
  });
  test("{ theme: 'Light' } (the old default) loads System and is saved as System", async ({ page }) => {
    await open(page, { colorScheme: 'dark', prefs: { notifications: true, theme: 'Light', sort: 'Newest' } });
    await expect.poll(() => canvas(page)).toBe(CANVAS.dark);
    await expect(appearanceRow(page)).toHaveAccessibleName('Appearance, System');
    await expect.poll(() => savedTheme(page)).toBe('System');
    await expect.poll(() => page.evaluate(k => localStorage.getItem(k), SCHEMA)).toBe('2');
  });
  test('an unknown theme loads System', async ({ page }) => {
    await open(page, { colorScheme: 'light', prefs: { notifications: true, theme: 'Neon', sort: 'Newest' } });
    await expect(appearanceRow(page)).toHaveAccessibleName('Appearance, System');
  });
});

test('Dark: ink on canvas and muted on surface pass WCAG AA (4.5:1)', async ({ page }) => {
  await open(page, { colorScheme: 'dark' });
  await expect.poll(() => canvas(page)).toBe(CANVAS.dark);
  const ratio = locator => locator.evaluate(el => {
    const rgb = s => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
    const lum = c => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    let bg = null;
    for (let n = el.parentElement; n && !bg; n = n.parentElement) { const b = getComputedStyle(n).backgroundColor; if (b !== 'rgba(0, 0, 0, 0)') bg = b; }
    const [a, b] = [lum(getComputedStyle(el).color), lum(bg)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  });
  // Header title (ink) on the canvas; a setting subtitle (muted) on the card surface.
  const title = page.getByText('Appearance', { exact: true });
  const subtitle = page.getByText('Match your device, or pick a look', { exact: true });
  expect(await bgBehind(subtitle)).toBe('rgb(28, 37, 32)');
  expect(await ratio(subtitle)).toBeGreaterThanOrEqual(4.5);
  expect(await ratio(title)).toBeGreaterThanOrEqual(4.5);
  await page.getByRole('tab', { name: 'Notes' }).click();
  const heading = page.getByText(/^Notes · \d+$/);
  expect(await bgBehind(heading)).toBe(CANVAS.dark);
  expect(await ratio(heading)).toBeGreaterThanOrEqual(4.5);
});
