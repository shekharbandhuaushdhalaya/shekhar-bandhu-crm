import { test, expect, type Page } from '@playwright/test';
import { signIn, rupees } from './helpers';

/**
 * The purchase half of the write path, which had no flow and therefore no proof: a bill is
 * recorded through the app, finalized, and the ledger moves by its gross.
 *
 * Two defects lived here until this flow was written. The form's only destination choice is a
 * manufacturing unit, and it sent that unit's id as `warehouseId`, so finalization could not
 * find a warehouse and answered 404 WAREHOUSE_NOT_FOUND — every purchase bill the app produced
 * was a draft it could never post. The seeded dataset had no unit, no vendor and no material
 * either, so the form could not be filled at all.
 *
 * The assertions are deltas against a reading taken in the same session, so the flow survives a
 * reseed: what it pins is that finalizing a bill raises debits and credits by exactly the amount
 * on the row.
 */
async function trialTotals(page: Page): Promise<{ debit: number; credit: number }> {
  await expect(page.getByText('Debits equal credits').first()).toBeVisible();
  const text = await page.locator('body').innerText();
  const debit = text.match(/TOTAL DEBIT\D*([\d,]+(?:\.\d{1,2})?)/);
  const credit = text.match(/TOTAL CREDIT\D*([\d,]+(?:\.\d{1,2})?)/);
  expect(debit, 'the trial balance prints a total debit').toBeTruthy();
  expect(credit, 'the trial balance prints a total credit').toBeTruthy();
  return { debit: rupees(debit![1]), credit: rupees(credit![1]) };
}

async function openBooks(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^\s*Finance\s*$/ }).first().click();
  await page.getByText('Books', { exact: true }).first().click();
  await expect(page.getByText('Trial balance', { exact: true }).first()).toBeVisible();
}

test('a purchase bill finalizes, and its stock and liability reach the ledger', async ({ page }) => {
  await signIn(page);

  await openBooks(page);
  const before = await trialTotals(page);
  expect(before.debit).toBe(before.credit);

  await page.getByRole('button', { name: /^\s*Purchasing\s*$/ }).first().click();
  await page.getByText('Purchase invoices', { exact: true }).last().click();
  await page.getByRole('button', { name: 'New bill' }).click();

  // The supplier picker is a type-ahead; the option row carries the vendor's GSTIN, which is
  // what tells it apart from the value echoed back in the input.
  await page.getByPlaceholder('Search and select supplier...').fill('Sahyadri');
  await page.getByText(/GSTIN: 27/).first().click();

  const invoiceNo = `BILL-E2E-${Date.now()}`;
  await page.getByPlaceholder('e.g. INV-PURCH-8012').fill(invoiceNo);

  await page.getByPlaceholder('Search material, packaging, SKU...').fill('Cow Ghee');
  await page.getByText(/SKU: DEMO-RM-003/).first().click();

  await page.getByLabel('Quantity for Cow Ghee').fill('2');
  await page.getByLabel('Rate for Cow Ghee').fill('750');
  await page.getByLabel('Batch number for Cow Ghee').fill('RM-E2E-1');
  await page.getByRole('button', { name: 'Save invoice' }).click();

  const row = page.getByText(invoiceNo).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  const amount = rupees(await row.locator('xpath=ancestor::div[3]').innerText().then(t => t.match(/₹([\d,]+(?:\.\d{1,2})?)/)?.[1] ?? null));
  expect(amount, 'the row prints the bill amount').toBeGreaterThan(0);

  // The success toast sits over the row actions for a few seconds and swallows the click.
  await page.waitForTimeout(4_000);
  await page.getByRole('button', { name: /^View$/ }).first().click();
  await page.getByRole('button', { name: /Finalize invoice/ }).first().click();

  // The detail dialog stays open after a successful finalize and its own row is what repaints,
  // so the ledger is the honest assertion: close the dialog and read the books.
  await expect(page.getByRole('button', { name: /Finalize invoice/ })).toHaveCount(0, { timeout: 20_000 });

  await openBooks(page);
  const after = await trialTotals(page);
  expect(after.debit).toBeCloseTo(before.debit + amount, 2);
  expect(after.credit).toBeCloseTo(before.credit + amount, 2);
  expect(after.debit).toBe(after.credit);
});
