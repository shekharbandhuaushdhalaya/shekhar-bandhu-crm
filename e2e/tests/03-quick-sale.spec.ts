import { test, expect } from '@playwright/test';
import { signIn, openNav } from './helpers';

/**
 * The one flow that writes, from order to invoice: quick sale → draft challan → finalize → invoice.
 *
 * It is the cheapest end-to-end proof that the write path works at all — every screen in the
 * app ends in a document, and a document that cannot be created is a screen nobody can use.
 * The pickers are `ResponsiveSelect`s, so choosing a customer is also a check that its option
 * rows are reachable by role and name rather than only by pixels.
 *
 * Finalize is where the two hard invariants meet: stock moves (FEFO issue, so the pack of the
 * lot decides the box count) and the ledger posts inside the same transaction. A draft is only
 * a promise; this is the flow that keeps it.
 */
test('a quick sale prepares a draft challan, finalizes it and creates the invoice', async ({ page }) => {
  await signIn(page);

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
  await expect(row.getByText(/^Invoice INV\//)).toBeVisible();
  await expect(row.getByRole('button', { name: 'Create invoice' })).toBeHidden();
});
