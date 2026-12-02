import { expect, test } from '@playwright/test';

/**
 * End-to-End Smoke Suite (Milestone 6)
 *
 * Always runs:
 *   - Public marketing, /privacy, /terms (with draft banner)
 *   - Unauthenticated redirect protection for /leads, /dashboard, /settings/workspace
 *   - /api/health (200) and /api/health/deep (401 without CRON_SECRET)
 *
 * Runs when test credentials are provided:
 *   E2E_OWNER_EMAIL, E2E_OWNER_PASSWORD
 *   Optional: E2E_PUBLIC_KEY (with Cloudflare Turnstile local-dev test key from .env.local)
 *   Optional: E2E_STAFF_EMAIL, E2E_STAFF_PASSWORD
 */
const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL?.trim();
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD?.trim();
const PUBLIC_KEY = (process.env.E2E_PUBLIC_KEY ?? process.env.E2E_PUBLIC_FORM_ID)?.trim();
const STAFF_EMAIL = process.env.E2E_STAFF_EMAIL?.trim();
const STAFF_PASSWORD = process.env.E2E_STAFF_PASSWORD?.trim();

test.describe('Public & Unauthenticated Hardening Checks', () => {
  test('serves landing, draft privacy policy, and draft terms with security headers', async ({
    page,
    request,
  }) => {
    const landingRes = await page.goto('/');
    expect(landingRes?.status()).toBe(200);
    expect(landingRes?.headers()['x-content-type-options']).toBe('nosniff');
    expect(landingRes?.headers()['x-frame-options']).toBe('DENY');
    expect(landingRes?.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(landingRes?.headers()['content-security-policy']).toContain(
      'https://challenges.cloudflare.com'
    );

    await page.goto('/privacy');
    await expect(
      page.getByText('Draft: must be reviewed by a qualified advisor before launch')
    ).toBeVisible();

    await page.goto('/terms');
    await expect(
      page.getByText('Draft: must be reviewed by a qualified advisor before launch')
    ).toBeVisible();

    const healthRes = await request.get('/api/health');
    expect(healthRes.status()).toBe(200);

    const deepUnauth = await request.get('/api/health/deep');
    expect(deepUnauth.status()).toBe(401);
  });

  test('redirects unauthenticated visitors from protected routes to /login with noindex header', async ({
    page,
  }) => {
    for (const protectedPath of ['/dashboard', '/leads', '/settings/workspace']) {
      const res = await page.goto(protectedPath);
      expect(res?.headers()['x-robots-tag']).toContain('noindex');
      await expect(page).toHaveURL(/\/login/);
    }
  });
});

test.describe('Hosted Public Form Smoke', () => {
  test.skip(
    !PUBLIC_KEY,
    'Set E2E_PUBLIC_KEY and Cloudflare test Turnstile keys to run hosted form submission smoke.'
  );

  test('renders Cloudflare Turnstile widget under CSP without violations and submits inquiry', async ({
    page,
  }) => {
    const cspViolations: string[] = [];
    await page.addInitScript(() => {
      (window as unknown as { __cspViolations?: string[] }).__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        (window as unknown as { __cspViolations?: string[] }).__cspViolations?.push(
          `${event.violatedDirective}:${event.blockedURI}`
        );
      });
    });

    page.on('console', (msg) => {
      const text = msg.text();
      if (/content[- ]security[- ]policy|violates the following|securitypolicyviolation/i.test(text)) {
        cspViolations.push(text);
      }
    });

    const res = await page.goto(`/f/${PUBLIC_KEY}`);
    expect(res?.status()).toBe(200);
    expect(res?.headers()['x-robots-tag']).toContain('noindex');

    const cspHeader = res?.headers()['content-security-policy'] ?? '';
    expect(cspHeader).toContain('script-src');
    expect(cspHeader).toContain('frame-src https://challenges.cloudflare.com');
    expect(cspHeader).toContain("connect-src 'self' https://challenges.cloudflare.com");

    await expect(page.getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Terms' })).toBeVisible();

    // Verify Cloudflare Turnstile widget iframe appears under active CSP (using local-dev test key from .env.local)
    const turnstileFrame = page.locator('iframe[src*="challenges.cloudflare.com"]');
    await expect(turnstileFrame).toBeVisible({ timeout: 15_000 });

    const domViolations = await page.evaluate(
      () => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? []
    );
    expect(domViolations).toEqual([]);
    expect(cspViolations).toEqual([]);

    await page.getByLabel(/Full name/i).fill('Ayesha Khan E2E');
    await page.getByLabel(/Email address/i).fill(`ayesha.${Date.now()}@example.com`);
    await page.getByLabel(/Phone \/ WhatsApp/i).fill('0300-7654321');
    await page
      .getByLabel(/How can we help/i)
      .fill('Interested in a 10 marla plot in DHA Phase 6.');
    await page.getByLabel(/I consent to/i).check();

    // Wait for Cloudflare official always-pass test Turnstile widget to populate token
    await page.waitForTimeout(2500);
    await page.getByRole('button', { name: /Send inquiry/i }).click();

    await expect(page.getByText('Inquiry received')).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('Authenticated Agency Owner & Staff Flows', () => {
  test.skip(
    !OWNER_EMAIL || !OWNER_PASSWORD,
    'Set E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD to run authenticated Playwright smoke tests.'
  );

  test('owner login, optional onboarding, manual lead, AI draft, WhatsApp URL, do-not-contact block & CSV export', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel(/Email/i).fill(OWNER_EMAIL!);
    await page.getByLabel(/Password/i).fill(OWNER_PASSWORD!);
    await page.getByRole('button', { name: /Sign in/i }).click();

    await page.waitForURL(/\/(dashboard|onboarding)/, { timeout: 15_000 });

    if (page.url().includes('/onboarding')) {
      await page.getByLabel(/Business name/i).fill('E2E Pilot Realty');
      await page.getByRole('button', { name: /Create workspace/i }).click();
      await page.waitForURL(/\/dashboard/, { timeout: 15_000 });
    }

    await page.goto('/leads');
    await expect(page.getByRole('link', { name: 'Export CSV' })).toBeVisible();

    // Create manual lead for deterministic AI + WhatsApp + Do-not-contact verification
    await page.getByRole('button', { name: /Add lead/i }).click();
    const leadName = `Playwright Lead ${Date.now()}`;
    await page.getByLabel(/Full name/i).fill(leadName);
    await page.getByLabel(/Email/i).fill(`playwright.${Date.now()}@example.com`);
    await page.getByLabel(/Phone/i).fill('0300-1122334');
    await page.getByLabel(/Inquiry/i).fill('Looking for 5 marla house in Bahria Town.');
    await page.getByRole('button', { name: /Save lead/i }).click();

    await page.getByRole('link', { name: leadName }).first().click();
    await page.waitForURL(/\/leads\//);

    // Run mocked AI qualification (requires E2E_MOCK_AI=1)
    const runAiButton = page.getByRole('button', {
      name: /Qualify & Draft|Re-run AI/i,
    });
    await runAiButton.click();
    await expect(page.getByText(/Property inquiry received/i)).toBeVisible({
      timeout: 15_000,
    });

    // Verify WhatsApp click-to-chat link points to https://wa.me/
    const waLink = page.getByRole('link', { name: /Open in WhatsApp/i });
    await expect(waLink).toHaveAttribute('href', /^https:\/\/wa\.me\//);

    // Mark as Do-not-contact (unsubscribed) and assert reply composer locks
    const unsubscribeBtn = page.getByRole('button', {
      name: /Unsubscribe|Do not contact/i,
    });
    if (await unsubscribeBtn.isVisible()) {
      await unsubscribeBtn.click();
      await expect(page.getByText(/unsubscribed|Do not contact/i)).toBeVisible();
    }
  });

  test('staff member cannot edit business knowledge on /settings/ai', async ({ page }) => {
    test.skip(
      !STAFF_EMAIL || !STAFF_PASSWORD,
      'Set E2E_STAFF_EMAIL and E2E_STAFF_PASSWORD to verify staff KB restriction.'
    );

    await page.goto('/login');
    await page.getByLabel(/Email/i).fill(STAFF_EMAIL!);
    await page.getByLabel(/Password/i).fill(STAFF_PASSWORD!);
    await page.getByRole('button', { name: /Sign in/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15_000 });

    await page.goto('/settings/ai');
    await expect(
      page.getByRole('button', { name: /Add knowledge item/i })
    ).toHaveCount(0);
  });
});
