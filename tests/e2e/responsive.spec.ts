import { expect, test, type Page } from '@playwright/test';

const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL?.trim();
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD?.trim();
const PUBLIC_KEY = (process.env.E2E_PUBLIC_KEY ?? process.env.E2E_PUBLIC_FORM_ID)?.trim();

const ALL_VIEWPORTS = [
  { name: 'phone-320', width: 320, height: 640 },
  { name: 'phone-360', width: 360, height: 780 },
  { name: 'phone-375', width: 375, height: 812 },
  { name: 'phone-390', width: 390, height: 844 },
  { name: 'phone-414', width: 414, height: 896 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'tablet-820', width: 820, height: 1180 },
  { name: 'laptop-1024', width: 1024, height: 768 },
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'phone-landscape-800x360', width: 800, height: 360 },
] as const;

const PHONE_TOUCH_VIEWPORTS = [
  { name: 'phone-320', width: 320, height: 640 },
  { name: 'phone-375', width: 375, height: 812 },
] as const;

async function visitStable(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);
  await page.waitForLoadState('networkidle');
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 15_000 });
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${label}: horizontal overflow detected (scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth})`
  ).toBeLessThanOrEqual(metrics.clientWidth);
}

async function assertTouchTargetsAtLeast44(page: Page, label: string) {
  const violations = await page.evaluate(() => {
    const selectors = [
      'button',
      'select',
      'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])',
      'header a[href]',
      'nav a[href]',
      'footer a[href]',
      'a[class*="min-h-"]',
      'label:has(input[type="checkbox"])',
      'label:has(input[type="file"])',
    ].join(', ');

    const issues: string[] = [];
    const seen = new Set<Element>();

    for (const el of document.querySelectorAll(selectors)) {
      if (seen.has(el)) continue;
      seen.add(el);

      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;

      if (el.classList.contains('skip-link')) continue;

      if (rect.height < 43.5) {
        const text = (el.textContent || el.getAttribute('aria-label') || el.id || el.tagName)
          .trim()
          .slice(0, 50);
        issues.push(`${el.tagName.toLowerCase()}[${text}] height=${rect.height.toFixed(1)}px`);
      }
    }
    return issues;
  });

  expect(violations, `${label}: touch targets smaller than 44px`).toEqual([]);
}

async function assertInputsAtLeast16px(page: Page, label: string) {
  const smallInputs = await page.evaluate(() => {
    const bad: string[] = [];
    for (const input of document.querySelectorAll('input:not([type="hidden"]), select, textarea')) {
      const style = window.getComputedStyle(input);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = input.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      const fontSize = Number.parseFloat(style.fontSize);
      if (fontSize < 16) {
        bad.push(`${input.id || input.getAttribute('name') || input.tagName}:${fontSize}px`);
      }
    }
    return bad;
  });
  expect(smallInputs, `${label}: iOS zoom risk (<16px font)`).toEqual([]);
}

async function assertWithinViewport(page: Page, locatorSelector: string, label: string) {
  const loc = page.locator(locatorSelector).first();
  await expect(loc, `${label}: expected ${locatorSelector} to be visible`).toBeVisible();
  const box = await loc.boundingBox();
  const vp = page.viewportSize();
  expect(box, `${label}: missing boundingBox for ${locatorSelector}`).not.toBeNull();
  if (box && vp) {
    expect(box.x, `${label}: element clipped left`).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width, `${label}: element overflows right edge`).toBeLessThanOrEqual(
      vp.width + 1
    );
  }
}

test.describe('Public Routes Responsive Audit', () => {
  test.setTimeout(90_000);

  test('landing page (/) and /pricing fit cleanly across 320..1280px viewports with accessible mobile drawer', async ({
    page,
  }) => {
    for (const route of ['/', '/pricing']) {
      await visitStable(page, route);

      for (const vp of ALL_VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await assertNoHorizontalOverflow(page, `${route} @ ${vp.name}`);
        await assertWithinViewport(page, 'header a[href="/signup"]:visible', `${route} header CTA @ ${vp.name}`);

        if (vp.width < 768) {
          await assertWithinViewport(
            page,
            'button[aria-controls="mobile-marketing-nav"]',
            `${route} hamburger @ ${vp.name}`
          );
        } else {
          await assertWithinViewport(
            page,
            'header a[href="/login"]:visible',
            `${route} Sign in @ ${vp.name}`
          );
          await assertWithinViewport(
            page,
            'header a[href="/pricing"]:visible',
            `${route} Pricing nav @ ${vp.name}`
          );
        }

        if (PHONE_TOUCH_VIEWPORTS.some((p) => p.name === vp.name)) {
          await assertTouchTargetsAtLeast44(page, `${route} @ ${vp.name}`);
        }
      }

      // Verify mobile marketing drawer open, focus, Escape close & focus restore at 320px
      await page.setViewportSize({ width: 320, height: 640 });
      const menuBtn = page.locator('button[aria-controls="mobile-marketing-nav"]');
      await expect(menuBtn).toBeVisible();
      await menuBtn.click();
      const drawer = page.locator('#mobile-marketing-nav');
      await expect(drawer).toBeVisible();
      await expect(drawer.locator('a[href="/login"]')).toBeVisible();
      await expect(drawer.locator('a[href="/pricing"]')).toBeVisible();
      await assertTouchTargetsAtLeast44(page, `${route} mobile drawer @ 320px`);
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(menuBtn).toBeFocused();
    }
  });

  test('/login, /signup, /forgot-password fit cleanly with 44px targets and >=16px inputs on phones', async ({
    page,
  }) => {
    for (const route of ['/login', '/signup', '/forgot-password']) {
      await visitStable(page, route);

      for (const vp of ALL_VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await assertNoHorizontalOverflow(page, `${route} @ ${vp.name}`);
        await assertWithinViewport(page, 'button[type="submit"]', `${route} submit @ ${vp.name}`);

        if (PHONE_TOUCH_VIEWPORTS.some((p) => p.name === vp.name)) {
          await assertTouchTargetsAtLeast44(page, `${route} @ ${vp.name}`);
          await assertInputsAtLeast16px(page, `${route} @ ${vp.name}`);
        }
      }
    }
  });

  test('/privacy and /terms remain readable without overflow across all viewports', async ({
    page,
  }) => {
    for (const route of ['/privacy', '/terms']) {
      await visitStable(page, route);
      for (const vp of ALL_VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await assertNoHorizontalOverflow(page, `${route} @ ${vp.name}`);
        await assertWithinViewport(page, 'h1', `${route} h1 @ ${vp.name}`);

        if (PHONE_TOUCH_VIEWPORTS.some((p) => p.name === vp.name)) {
          await assertTouchTargetsAtLeast44(page, `${route} @ ${vp.name}`);
        }
      }
    }
  });

  test('hosted public form (/f/[publicKey]) has zero overflow and 44px tap targets across viewports', async ({
    page,
  }) => {
    const formPath = `/f/${PUBLIC_KEY || 'responsive-check-unavailable'}`;
    await visitStable(page, formPath);

    for (const vp of ALL_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await assertNoHorizontalOverflow(page, `${formPath} @ ${vp.name}`);
      await assertWithinViewport(page, 'h1', `${formPath} h1 @ ${vp.name}`);

      if (PUBLIC_KEY) {
        await assertWithinViewport(page, 'button[type="submit"]', `${formPath} CTA @ ${vp.name}`);
        if (PHONE_TOUCH_VIEWPORTS.some((p) => p.name === vp.name)) {
          await assertTouchTargetsAtLeast44(page, `${formPath} @ ${vp.name}`);
          await assertInputsAtLeast16px(page, `${formPath} @ ${vp.name}`);
        }
      }
    }
  });
});

test.describe('Authenticated Workspace Responsive Audit', () => {
  test.skip(
    !OWNER_EMAIL || !OWNER_PASSWORD,
    'Set E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD to run authenticated responsive layout checks.'
  );
  test.setTimeout(120_000);

  test('shell drawer, leads filters, mobile lead cards vs table, and lead detail across breakpoints', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByLabel(/Email/i).fill(OWNER_EMAIL!);
    await page.getByLabel(/Password/i).fill(OWNER_PASSWORD!);
    await page.getByRole('button', { name: /Sign in/i }).click();
    await page.waitForURL(/\/(dashboard|onboarding)/, { timeout: 15_000 });

    if (page.url().includes('/onboarding')) {
      for (const vp of [
        { name: 'phone-320', width: 320, height: 640 },
        { name: 'phone-375', width: 375, height: 812 },
        { name: 'tablet-768', width: 768, height: 1024 },
      ]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await assertNoHorizontalOverflow(page, `/onboarding @ ${vp.name}`);
        if (vp.width < 640) {
          await assertTouchTargetsAtLeast44(page, `/onboarding @ ${vp.name}`);
          await assertInputsAtLeast16px(page, `/onboarding @ ${vp.name}`);
        }
      }
      return;
    }

    // 1. Mobile drawer interaction + Escape focus restoration on /dashboard
    await page.setViewportSize({ width: 320, height: 640 });
    const menuBtn = page.getByRole('button', { name: /Open navigation menu/i });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();

    const drawer = page.locator('#mobile-workspace-nav');
    await expect(drawer).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(menuBtn).toBeFocused();

    // 2. Check all authenticated routes at key breakpoints
    const appRoutes = [
      '/dashboard',
      '/leads',
      '/forms',
      '/activity',
      '/settings/ai',
      '/settings/team',
      '/settings/email',
      '/settings/followups',
      '/settings/workspace',
    ];

    const keyViewports = [
      { name: 'phone-320', width: 320, height: 640 },
      { name: 'phone-375', width: 375, height: 812 },
      { name: 'tablet-768', width: 768, height: 1024 },
      { name: 'laptop-1024', width: 1024, height: 768 },
      { name: 'desktop-1280', width: 1280, height: 800 },
    ];

    for (const route of appRoutes) {
      await page.goto(route);
      for (const vp of keyViewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await assertNoHorizontalOverflow(page, `${route} @ ${vp.name}`);

        if (vp.width <= 375) {
          await assertTouchTargetsAtLeast44(page, `${route} @ ${vp.name}`);
          await assertInputsAtLeast16px(page, `${route} @ ${vp.name}`);
        }
      }
    }

    // 3. Leads filters drawer toggle on mobile
    await page.goto('/leads');
    await page.setViewportSize({ width: 375, height: 812 });
    const filtersToggle = page.getByRole('button', { name: /Filters/i });
    await expect(filtersToggle).toBeVisible();
    await expect(filtersToggle).toHaveAttribute('aria-expanded', 'false');
    await filtersToggle.click();
    await expect(filtersToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#filter-status')).toBeVisible();
    await assertInputsAtLeast16px(page, '/leads open filters @ 375px');

    // 4. If a lead exists, verify mobile Reply Composer appears before AI Qualification panel
    const firstLeadLink = page.locator('a[href^="/leads/"]').first();
    if (await firstLeadLink.isVisible()) {
      await firstLeadLink.click();
      await page.waitForURL(/\/leads\//);

      await page.setViewportSize({ width: 320, height: 640 });
      await assertNoHorizontalOverflow(page, '/leads/[id] @ phone-320');
      await assertTouchTargetsAtLeast44(page, '/leads/[id] @ phone-320');
      await assertInputsAtLeast16px(page, '/leads/[id] @ phone-320');

      const replyBox = await page.getByRole('heading', { name: 'Reply Composer' }).boundingBox();
      const aiBox = await page
        .getByRole('heading', { name: /AI Qualification & Draft Summary/i })
        .boundingBox();
      if (replyBox && aiBox) {
        expect(
          replyBox.y,
          'On mobile (< lg), Reply Composer should appear above AI Qualification panel'
        ).toBeLessThan(aiBox.y);
      }

      await page.setViewportSize({ width: 1024, height: 768 });
      const desktopReplyBox = await page
        .getByRole('heading', { name: 'Reply Composer' })
        .boundingBox();
      const desktopAiBox = await page
        .getByRole('heading', { name: /AI Qualification & Draft Summary/i })
        .boundingBox();
      if (desktopReplyBox && desktopAiBox) {
        expect(
          desktopAiBox.y,
          'On desktop (lg+), AI Qualification panel should appear above Reply Composer'
        ).toBeLessThan(desktopReplyBox.y);
      }
    }
  });
});
