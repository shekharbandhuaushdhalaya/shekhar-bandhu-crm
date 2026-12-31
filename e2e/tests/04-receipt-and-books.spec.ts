import { test, expect, type Page } from '@playwright/test';
import { signIn, rupees } from './helpers';

/**
 * The money half of the write path: a receipt is recorded through the app, and the number it
 * moves is the one the dashboard reads and the one the ledger holds.
 *
 * Every assertion is a delta against a reading taken minutes earlier in the same session, so
 * the flow does not depend on the seeded figures — a reseeded database moves the baseline, not
 * the expectation. That matters because three of these screens cache their answer
 * (`useRetainedQuery`) and only refetch when the cache epoch moves: a receipt that posts but
 * does not invalidate would leave the tiles reading the old total, which is exactly the failure
 * the dashboard once shipped as `₹0` revenue.
 *
 * The ledger half is asserted on the trial balance rather than the P&L. A receipt is a
 * settlement, not income, so it must not appear as revenue; what it must do is post a balanced
 * journal (cash in, debtors out). Debits equal credits before and after is the invariant that
 * survives whatever else the fixture holds.
 */
async function tile(page: Page, label: string): Promise<number> {
  const button = page.getByRole('button', { name: new RegExp(`^${label}: `) });
  await expect(button).toBeVisible();
  return rupees(await button.getAttribute('aria-label'));
}

/** The Payments screen's own total, as the tile prints it, once the screen has answered. */
async function totalReceived(page: Page): Promise<number> {
  await expect(page.getByRole('button', { name: /^Receive payment$/ })).toBeVisible();
  let value = Number.NaN;
  await expect
    .poll(async () => {
      const text = await page.locator('body').innerText();
      const match = text.match(/TOTAL RECEIVED\D*([\d,]+(?:\.\d{1,2})?)/);
      value = match ? rupees(match[1]) : Number.NaN;
      return Number.isNaN(value) ? 'not yet' : 'read';
    }, { timeout: 20_000 })
    .toBe('read');
  return value;
}

async function trialTotals(page: Page): Promise<{ debit: number; credit: number }> {
  await expect(page.getByText('Debits equal credits').first()).toBeVisible();
  const text = await page.locator('body').innerText();
  const debit = text.match(/TOTAL DEBIT\D*([\d,]+(?:\.\d{1,2})?)/);
  const credit = text.match(/TOTAL CREDIT\D*([\d,]+(?:\.\d{1,2})?)/);
  expect(debit, 'the trial balance prints a total debit').toBeTruthy();
  expect(credit, 'the trial balance prints a total credit').toBeTruthy();
  return { debit: rupees(debit![1]), credit: rupees(credit![1]) };
}

test('a receipt moves the money and leaves the books balanced', async ({ page }) => {
  await signIn(page);

  const collectionsBefore = await tile(page, 'Collections');
  const receivablesBefore = await tile(page, 'Receivables');

  // Payments and Books are two tabs of one screen; the dashboard's "Record payment" is the
  // in-app way in, which also keeps the flow off the address bar (the session is in memory).
  await page.getByRole('button', { name: 'Record payment' }).first().click();
  const receivedBefore = await totalReceived(page);

  await page.getByText('Books', { exact: true }).first().click();
  await expect(page.getByText('Trial balance', { exact: true }).first()).toBeVisible();
  const before = await trialTotals(page);
  expect(before.debit).toBe(before.credit);

  await page.getByText('Payments', { exact: true }).first().click();
  await totalReceived(page);
  await page.getByRole('button', { name: /^Receive payment$/ }).first().click();

  await page.getByPlaceholder('Search customer').fill('Ravi');
  await page.getByRole('button', { name: /^Ravi Traders/ }).first().click();
  await page.getByPlaceholder('0.00').fill('100');
  await page.getByRole('button', { name: /^Save payment$/ }).click();

  // The newest receipt is the first row: the list is ordered by date, and this one is today's.
  await expect(page.getByText('+ ₹100.00').first()).toBeVisible();
  expect(await totalReceived(page)).toBeCloseTo(receivedBefore + 100, 2);

  await page.getByRole('button', { name: /^\s*Dashboard\s*$/ }).first().click();
  await expect(page.getByText('Sales & payments this period')).toBeVisible();
  expect(await tile(page, 'Collections')).toBeCloseTo(collectionsBefore + 100, 2);
  expect(await tile(page, 'Receivables')).toBeCloseTo(receivablesBefore - 100, 2);

  await page.getByRole('button', { name: 'Record payment' }).first().click();
  await page.getByText('Books', { exact: true }).first().click();
  const after = await trialTotals(page);
  expect(after.debit).toBeCloseTo(before.debit + 100, 2);
  expect(after.credit).toBeCloseTo(before.credit + 100, 2);
  expect(after.debit).toBe(after.credit);
});
