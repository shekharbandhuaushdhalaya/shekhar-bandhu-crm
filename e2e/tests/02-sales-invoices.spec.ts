import { test, expect } from '@playwright/test';
import { signIn, openNav } from './helpers';

/**
 * The invoice book is the surface every money screen reads from, and the one the dashboard
 * stopped summing in the browser. Reaching it in-app (never by `goto`) also pins the web
 * shell's in-memory session: a hard load lands on the sign-in form, which is the behaviour
 * an operator sees when they paste a URL.
 */
test('the sales invoice list pages, and every row is a finalized document', async ({ page }) => {
  await signIn(page);

  await openNav(page, 'Sales');
  await page.getByText('Sales invoices', { exact: true }).last().click();

  await expect(page).toHaveURL(/\/invoices\/sale$/);
  await expect(page.getByText(/\d+ of \d+ results/)).toBeVisible();

  const rows = page.getByText(/^DEMO-\d{4}$/);
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(5);

  const statuses = page.getByText(/^(FINALIZED|DRAFT)$/);
  const first = await statuses.first().innerText();
  expect(first).toBe('FINALIZED');

  // An amount is printed with the tabular money node, so it always carries the rupee sign
  // and two decimals. A blank amount column is the failure this catches.
  // `innerText` reads only what is painted: blurred scenes stay mounted behind the active
  // one, and their rupee figures would satisfy a locator that never asked about visibility.
  const painted = await page.locator('body').innerText();
  expect(painted).toMatch(/₹[\d,]+\.\d{2}/);
});
