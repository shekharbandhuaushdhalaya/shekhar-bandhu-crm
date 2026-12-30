import { test, expect } from '@playwright/test';
import { signIn, rupees } from './helpers';

/**
 * The flow the plan asked for, first slice: sign in and read the money the seeded firm
 * actually holds.
 *
 * The revenue assertion is the one that earns its keep. The dashboard's two retained
 * queries read permissions that arrive after the first paint, and a key that did not move
 * when they arrived kept the first, permissionless answer — ₹0 revenue beside ₹5.7L of
 * receivables, for the whole session, until the screen was left and re-entered. A test
 * that only checked "the tile exists" passed straight through that.
 */
test('sign-in lands on a dashboard that reads the seeded money', async ({ page }) => {
  await signIn(page);

  const revenue = page.getByRole('button', { name: /^Sales revenue: / });
  await expect(revenue).toBeVisible();
  expect(rupees(await revenue.getAttribute('aria-label'))).toBeGreaterThan(0);

  const receivables = page.getByRole('button', { name: /^Receivables: / });
  await expect(receivables).toBeVisible();
  expect(rupees(await receivables.getAttribute('aria-label'))).toBeGreaterThan(0);

  const collections = page.getByRole('button', { name: /^Collections: / });
  await expect(collections).toBeVisible();
  expect(rupees(await collections.getAttribute('aria-label'))).toBeGreaterThan(0);
});
