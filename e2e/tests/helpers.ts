import { expect, type Page } from '@playwright/test';

export const EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@demo.example';
export const PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'E2ePassw0rd-long';

/**
 * The web build keeps the access token in memory, so a `page.goto` mid-flow is a sign-out.
 * Every step after this one navigates by clicking, the way a person does.
 */
export async function signIn(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByText('Secure sign-in', { exact: false })).toBeVisible();

  const inputs = page.locator('input');
  await inputs.nth(0).fill(EMAIL);
  await inputs.nth(1).fill(PASSWORD);
  await page.getByRole('button', { name: /^Sign in$/ }).click();

  await expect(page.getByText('Sales & payments this period')).toBeVisible();
}

/** A rupee amount as the tiles print it, as a number. */
export function rupees(text: string | null): number {
  if (!text) return Number.NaN;
  const cleaned = text.replace(/[^0-9.]/g, '');
  return cleaned ? Number(cleaned) : Number.NaN;
}

/** The value beside a tile label, e.g. `₹5,75,368.55` for `Receivables`. */
export async function tileValue(page: Page, label: string): Promise<string | null> {
  const tile = page.locator('div').filter({ hasText: new RegExp(`^${label}$`) }).first();
  const container = tile.locator('xpath=..');
  const text = await container.innerText();
  return text.replace(label, '').trim() || null;
}

export async function openNav(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^\\s*${name}\\s*$`) }).first().click();
}
