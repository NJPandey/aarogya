import { test, expect } from '@playwright/test';

const SESSION_KEY = 'aarogya-pages-demo-session-v1';

test('email/password login, draft persistence over reload, and reset to seed', async ({ page }) => {
  const apiCalls: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api')) apiCalls.push(request.url());
  });
  await page.goto('/#/login', { waitUntil: 'networkidle' });
  await page.getByLabel('Work email').fill('ananya@aarogya.health');
  await page.getByLabel('Password', { exact: true }).fill('Aarogya@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/#/doctor');
  await expect(page.locator('h1')).toContainText('Dr. Ananya');
  await expect(page.locator('.demo-local-bar')).toContainText('saved in this browser');

  await page.getByRole('button', { name: 'Start consultation for Sunita Verma' }).click();
  await page.waitForURL(/#\/doctor\/consult\//);
  const complaint = page.getByLabel('Chief complaint');
  const seedComplaint = await complaint.inputValue();
  await complaint.fill('Static demo persistence check');
  await expect(page.locator('.save-status.is-saved').first()).toBeVisible({ timeout: 25_000 });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByLabel('Chief complaint')).toHaveValue('Static demo persistence check');

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await page.waitForURL('**/#/login');
  await expect(page.getByRole('heading', { name: 'Sign in to your clinic' })).toBeVisible();
  await page.getByLabel('Work email').fill('ananya@aarogya.health');
  await page.getByLabel('Password', { exact: true }).fill('Aarogya@2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/#/doctor');
  await page.getByRole('button', { name: 'Start consultation for Sunita Verma' }).click();
  await page.waitForURL(/#\/doctor\/consult\//);
  await expect(page.getByLabel('Chief complaint')).toHaveValue(seedComplaint);
  expect(apiCalls).toEqual([]);
});

test('demo role login persists the session on refresh, and wrong password is rejected', async ({
  page,
}) => {
  await page.goto('/#/login', { waitUntil: 'networkidle' });
  await page.getByLabel('Work email').fill('ananya@aarogya.health');
  await page.getByLabel('Password', { exact: true }).fill('definitely-wrong');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
  await expect(page).toHaveURL(/\/#\/login$/);

  await page.getByTestId('demo-role-nurse').click();
  await page.waitForURL('**/#/nurse');
  await expect(page.locator('h1')).toBeVisible();
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/#\/nurse$/);
  await expect(page.locator('.demo-local-bar')).toBeVisible();
  expect(await page.evaluate((key) => Boolean(localStorage.getItem(key)), SESSION_KEY)).toBe(true);
});
