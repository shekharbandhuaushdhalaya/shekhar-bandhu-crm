import { test, expect, type Page } from '@playwright/test';
import { signIn, openNav, rupees } from './helpers';

/**
 * The flow that writes, from order to revenue: quick sale → draft challan → finalize →
 * invoice → finalize the invoice → the P&L.
 *
 * It is the cheapest end-to-end proof that the write path works at all — every screen in the
 * app ends in a document, and a document that cannot be created is a screen nobody can use.
 * The pickers are `ResponsiveSelect`s, so choosing a customer is also a check that its option
 * rows are reachable by role and name rather than only by pixels.
 *
 * Finalize is where the two hard invariants meet: stock moves (FEFO issue, so the pack of the
 * lot decides the box count) and the ledger posts inside the same transaction. A draft is only
 * a promise; this is the flow that keeps it.
 *
 * The second half is why the invoice book is asserted on. `Create invoice` writes a *draft*,
 * and only `Finalize invoice` posts the sale journal — so the chain is not finished until the
 * row is finalised and the money shows up as income.
 */

/** The income figure on the P&L, read once the screen has answered. */
async function incomeOnPnl(page: Page): Promise<number> {
  await openNav(page, 'Finance');
  await page.getByText('Books', { exact: true }).first().click();
  await expect(page.getByText('Trial balance', { exact: true }).first()).toBeVisible();
  await page.getByText('Profit & loss', { exact: true }).first().click();

  let value = Number.NaN;
  await expect
    .poll(async () => {
      const text = await page.locator('body').innerText();
      const match = text.match(/INCOME\s*\D*([\d,]+(?:\.\d{1,2})?)/);
      value = match ? rupees(match[1]) : Number.NaN;
      return Number.isNaN(value) ? 'not yet' : 'read';
    }, { timeout: 20_000 })
    .toBe('read');
  return value;
}
test('a quick sale becomes a finalized invoice, and finalizing it books revenue', async ({ page }) => {
  await signIn(page);
  const incomeBefore = await incomeOnPnl(page);

  await openNav(page, 'Sales');
  await page.getByRole('button', { name: 'New sale' }).click();
  await expect(page.getByText('Prepare a Sales Order and draft Sale Challan together.')).toBeVisible();

  await page.getByRole('button', { name: 'Select customer' }).click();
  await page.getByRole('button', { name: /^Ravi Traders/ }).click();

  await page.getByRole('button', { name: 'Select warehouse' }).click();
  await page.getByRole('button', { name: /^Demo Warehouse/ }).click();

  await page.getByRole('button', { name: 'Select product' }).click();
  await page.getByRole('button', { name: /^Brahmi Ghrita/ }).click();

  await page.getByPlaceholder('Quantity').fill('2');
  await page.getByRole('button', { name: 'Prepare sale' }).click();

  await expect(page.getByText(/Quick Sale: Draft Challan CH-\d+/)).toBeVisible();
  await expect(page.getByText('Prepare a Sales Order and draft Sale Challan together.')).toBeHidden();

  const toast = await page.getByText(/Quick Sale: Draft Challan CH-\d+/).innerText();
  const challanNo = toast.match(/CH-\d+/)?.[0];
  expect(challanNo).toBeTruthy();

  await page.getByText(/^Challans$/).first().click();

  // The row is addressed by its own id. A `div` filtered on text also matches every ancestor,
  // and once two posted challans are on the page the ancestor holds both copies of the label.
  const row = page.getByTestId(`challan-row-${challanNo}`);
  await expect(row).toBeVisible();
  await expect(row.getByText('No stock moved yet')).toBeVisible();

  await row.getByRole('button', { name: 'Finalize' }).click();
  await expect(page.getByText('Challan: Challan finalized.')).toBeVisible();
  await expect(row.getByText('Ready for invoice')).toBeVisible();

  await row.getByRole('button', { name: 'Create invoice' }).click();
  await expect(page.getByText('Challan: Sale Invoice created from Challan.')).toBeVisible();
  const invoiceCell = row.getByText(/^Invoice INV\//);
  await expect(invoiceCell).toBeVisible();
  await expect(row.getByRole('button', { name: 'Create invoice' })).toBeHidden();
  const invoiceNo = (await invoiceCell.innerText()).replace('Invoice ', '').trim();

  // The invoice the app just wrote must be in the invoice book, and it must be a draft: the
  // list used to ask the server for `regular` invoices only, and a challan's invoice is
  // `pakka`, so the document — and with it the only Finalize control — was invisible.
  await page.getByText('Sales invoices', { exact: true }).last().click();
  const invoiceCellInBook = page.getByText(invoiceNo, { exact: true }).first();
  await expect(invoiceCellInBook).toBeVisible();
  const invoiceRow = invoiceCellInBook.locator('xpath=ancestor::*[.//button][1]');
  const rowText = await invoiceRow.innerText();
  expect(rowText).toMatch(/DRAFT/);
  const gross = rupees(rowText.match(/₹([\d,]+(?:\.\d{1,2})?)/)?.[1] ?? null);
  expect(Number.isNaN(gross)).toBe(false);

  await invoiceCellInBook.click();
  await page.getByRole('button', { name: 'Finalize invoice' }).click();

  // Finalize closes the dialog; the row refreshes through the invoice-updated event.
  await expect(invoiceRow.getByText('FINALIZED')).toBeVisible({ timeout: 20_000 });

  const incomeAfter = await incomeOnPnl(page);
  const booked = incomeAfter - incomeBefore;
  expect(incomeAfter, 'revenue is booked once the invoice is finalized').toBeGreaterThan(incomeBefore);
  // Revenue books net of tax, so the delta is positive and never more than the gross.
  expect(booked).toBeLessThanOrEqual(gross + 0.01);
  await expect(page.getByText('Sales - goods').first()).toBeVisible();
});
