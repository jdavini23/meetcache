import { expect, test } from '@playwright/test';

test('the landing page exposes the early-access signup flow', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1, name: 'A shared parenting app that remembers your child.' })).toBeVisible();
  await expect(page).toHaveTitle('Cache | The parenting app you share with your partner');
  await expect(page.locator('#nav-cta-button')).toHaveText(/join the waitlist/i);
  await expect(page.getByPlaceholder('your@email.com').first()).toBeVisible();
  await expect(page.getByText(/quiet time skipped this week/i)).toBeVisible();
  await expect(page.getByRole('heading', { name: "You shouldn't have to build your own parenting system inside a blank chat.", exact: true })).toBeVisible();
  await expect(page.getByText("Every new chat starts from zero. You retype their age, the bedtime routine, the thing that helped last Tuesday. Cache keeps the routines, temperament, patterns, and past attempts you save, so each question picks up where the last one left off.", { exact: true })).toBeVisible();
  await expect(page.getByText("General AI assistants are built to help with everything. Cache is built to remember your child.", { exact: true })).toBeVisible();
  await expect(page.getByText('You should not have to build your own parenting system inside a blank chat.')).toHaveCount(0);
  await expect(page.getByText(/chatgpt, claude, and gemini/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Invite your partner' })).toBeVisible();
  await expect(page.getByText(/sam: 20 minutes earlier helped tuesday/i)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hand off what works without writing a manual.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /your context stays in your control/i })).toBeVisible();
});

test('the waitlist signup reaches the survey with a mocked Supabase response', async ({ page }) => {
  await page.route('**/rest/v1/waitlist*', async (route) => {
    await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/');

  const form = page.getByPlaceholder('your@email.com').first().locator('xpath=ancestor::form');
  await form.getByPlaceholder('your@email.com').fill('parent@example.com');
  await form.getByRole('button', { name: /join the waitlist/i }).click();

  await expect(page.getByText(/what would you want cache's help with first/i)).toBeVisible();
});

test('the mobile hero keeps the complete signup form above the fold', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const formContainer = page.locator('#hero-form-container');
  await expect(formContainer).toBeVisible();
  const box = await formContainer.boundingBox();

  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
});

test('the navigation CTA focuses the hero email field', async ({ page }) => {
  await page.goto('/');

  await page.locator('#nav-cta-button').click();
  await expect(page.locator('#hero-email-input')).toBeFocused({ timeout: 2000 });
});

test('the app requests a magic link with a mocked Supabase response', async ({ page }) => {
  await page.route('**/auth/v1/otp*', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/app');

  await page.getByPlaceholder('you@example.com').fill('parent@example.com');
  await page.getByRole('button', { name: /send sign-in link/i }).click();

  await expect(page.getByText('Check your email for a secure sign-in link.')).toBeVisible();
});

test('the privacy page explains account data controls', async ({ page }) => {
  await page.goto('/privacy');

  await expect(page.getByRole('heading', { name: /privacy and your data/i })).toBeVisible();
  await expect(page.getByText(/download a copy of your saved context and chat history/i)).toBeVisible();
});

test('a care guide link opens without signing in and stays out of search', async ({ page }) => {
  const token = 'a'.repeat(43);
  await page.route(`**/api/g/${token}`, async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ guide: {
      recipient_label: 'Grandma Jo',
      sender_name: 'Sam',
      nickname: 'Leo',
      birth_month: 1,
      birth_year: 2023,
      pronouns: null,
      basics: { allergies: 'Peanuts' },
      items: [{ section: 'helps', text: 'Two pajama choices, one book, lights out.' }],
    } }) });
  });
  await page.goto(`/g/${token}`);

  await expect(page.getByRole('heading', { name: 'Caring for Leo' })).toBeVisible();
  await expect(page.getByText('Peanuts')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
});

test('the full landing page has features, pricing, and FAQ reachable from the nav', async ({ page }) => {
  await page.goto('/');

  for (const name of ['How it works', 'Features', 'Pricing', 'FAQ']) {
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/app');

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Pricing', exact: true }).click();
  await expect(page.getByRole('heading', { name: "Free while we're in beta." })).toBeInViewport();
  await expect(page.getByText('$49', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: /monthly/i }).click();
  await expect(page.getByText('$5.99', { exact: true })).toBeVisible();

  await expect(page.getByRole('img', { name: /Cache chat: a parent writes/ })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Bring your partner in with one email.' })).toBeVisible();

  await page.getByText('Does Cache replace our pediatrician?').click();
  await expect(page.getByText(/not medical, mental-health, or emergency care\. If something sounds urgent/)).toBeVisible();

  await page.locator('#pricing-family-cta').click();
  await expect(page.locator('#hero-email-input')).toBeFocused({ timeout: 2000 });
});
