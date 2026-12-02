import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import LandingPage from '@/app/(marketing)/page';
import PrivacyPolicyPage from '@/app/(marketing)/privacy/page';
import TermsPage from '@/app/(marketing)/terms/page';
import LoginPage from '@/app/(auth)/login/page';
import SignUpPage from '@/app/(auth)/signup/page';
import ForgotPasswordPage from '@/app/(auth)/forgot-password/page';
import ResetPasswordPage from '@/app/(auth)/reset-password/page';
import HostedPublicFormPage from '@/app/(public-form)/f/[publicKey]/page';
import ProtectedAppLayout from '@/app/(app)/layout';
import AiSettingsPage from '@/app/(app)/settings/ai/page';
import FormsPage from '@/app/(app)/forms/page';
import { diagnoseSignUpUnavailableAction } from '@/actions/auth';
import {
  SIGN_IN_UNAVAILABLE_MESSAGE,
  SIGN_UP_UNAVAILABLE_MESSAGE,
  SignInForm,
  SignUpForm,
  submitSignInAttempt,
  submitSignUpAttempt,
} from '@/components/auth/auth-forms';
import { register as registerInstrumentation } from '@/instrumentation';
import {
  DEFAULT_DEV_APP_URL,
  DEFAULT_SUPPORT_EMAIL_FALLBACK,
  ENV_PLACEHOLDER_VALUE,
  assertNoSecretInPublicEnv,
  getMissingPublicEnvVars,
  getPublicEnv,
  getPublicSupabaseKey,
  getPublicSupportEmail,
  getPublicTurnstileSiteKey,
  isPlaceholderOrEmpty,
  isPublicEnvConfigured,
  normalizeEnvValue,
  parsePublicEnv,
  resolvePublicSupabaseKey,
} from '@/lib/env';
import {
  getGroupedServerSetupIssues,
  getServerSetupIssues,
  parseAiPricingEnv,
  parseAiTunablesEnv,
  parseBillingProviderEnv,
  parseCronEnv,
  parseCsvTunablesEnv,
  parseGeminiEnv,
  parsePublicIntakeTunablesEnv,
  parseServerCoreEnv,
  parseTurnstileEnv,
  parseWorkspaceTunablesEnv,
  validateServerTunablesEnv,
  reportStartupEnvCheck,
} from '@/lib/env.server';
import { evaluateDeepHealth } from '@/lib/observability/health';

const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

// Mock Next.js server-only, router hooks, and workspace/auth queries so Vitest can render all pages in Node.
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/dashboard',
  redirect: (url: string) => mockRedirect(url),
}));
vi.mock('@/lib/supabase/server', () => ({
  getAuthenticatedUser: vi.fn(async () => ({ user: { id: 'user-1', email: 'owner@agency.pk' } })),
}));
vi.mock('@/lib/workspace/queries', () => ({
  getCurrentWorkspaceContext: vi.fn(async () => ({
    userId: 'user-1',
    email: 'owner@agency.pk',
    workspace: {
      tenantId: 'tenant-1',
      name: 'Lahore Estates',
      slug: 'lahore-estates',
      timezone: 'Asia/Karachi',
      role: 'owner',
      planName: 'Starter',
    },
  })),
}));
vi.mock('@/lib/ai/queries', () => ({
  getAiSettingsAndKnowledge: vi.fn(async () => ({
    settings: {
      aiEnabled: false,
      autoSendEnabled: false,
      notifyEmail: '',
      senderName: '',
      replyToEmail: '',
      autoSendTestedAt: null,
      followupEnabled: false,
      delayHours: 48,
      maxFollowups: 1,
      digestEnabled: true,
      configVersion: 1,
    },
    knowledgeItems: [],
    approvedCount: 0,
    approvedChars: 0,
    exceedsPromptCap: false,
    usage: {
      aiCallsUsed: 0,
      aiCallsLimit: 50,
      aiEnabled: false,
    },
  })),
}));
vi.mock('@/lib/leads/queries', () => ({
  getTenantPublicForm: vi.fn(async () => null),
}));

const VALID_BASE = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key-placeholder-with-minimum-length',
  NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
};

function isGitignoredByRules(fileName: string, gitignoreContent: string): boolean {
  let ignored = false;
  for (const rawLine of gitignoreContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const isNegated = line.startsWith('!');
    const pattern = isNegated ? line.slice(1).trim() : line;
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    const regex = new RegExp(`^${escaped}$`);
    if (regex.test(fileName)) {
      ignored = !isNegated;
    }
  }
  return ignored;
}

describe('Environment variable validation', () => {
  it('accepts valid public env vars', () => {
    const parsed = parsePublicEnv(VALID_BASE);
    expect(parsed.NEXT_PUBLIC_SUPABASE_URL).toBe('https://example.supabase.co');
    expect(parsed.NEXT_PUBLIC_APP_URL).toBe('http://localhost:3000');
  });

  it('fails fast when required public env vars are missing, malformed, or PASTE_YOUR_VALUE_HERE', () => {
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: 'not-a-url',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'short',
      })
    ).toThrow(/Invalid or missing public environment variables/);

    expect(isPlaceholderOrEmpty(ENV_PLACEHOLDER_VALUE)).toBe(true);
    expect(isPlaceholderOrEmpty('your-supabase-anon-key')).toBe(true);

    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: ENV_PLACEHOLDER_VALUE,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: ENV_PLACEHOLDER_VALUE,
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      })
    ).toThrow(/Invalid or missing public environment variables/);

    expect(
      isPublicEnvConfigured({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: ENV_PLACEHOLDER_VALUE,
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      })
    ).toBe(false);

    expect(
      getMissingPublicEnvVars({
        NEXT_PUBLIC_SUPABASE_URL: ENV_PLACEHOLDER_VALUE,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: ENV_PLACEHOLDER_VALUE,
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      })
    ).toEqual(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY']);
  });

  it('rejects server-only secrets prefixed with NEXT_PUBLIC_', () => {
    expect(() =>
      assertNoSecretInPublicEnv({
        ...VALID_BASE,
        NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: 'secret-value',
      })
    ).toThrow(/Security violation/);

    expect(() =>
      assertNoSecretInPublicEnv({
        ...VALID_BASE,
        NEXT_PUBLIC_GEMINI_API_KEY: 'secret-value',
      })
    ).toThrow(/Security violation/);
  });

  it('allows NEXT_PUBLIC_TURNSTILE_SITE_KEY as a public widget key', () => {
    const parsed = parsePublicEnv({
      ...VALID_BASE,
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: '0x4AAAAAA_public_site_key',
    });
    expect(parsed.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBe('0x4AAAAAA_public_site_key');
  });

  it('fails fast when SUPABASE_SERVICE_ROLE_KEY is missing or PASTE_YOUR_VALUE_HERE', () => {
    expect(() => parseServerCoreEnv(VALID_BASE)).toThrow(
      /Invalid or missing server environment variables/
    );
    expect(() =>
      parseServerCoreEnv({
        ...VALID_BASE,
        SUPABASE_SERVICE_ROLE_KEY: ENV_PLACEHOLDER_VALUE,
      })
    ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it('validates configurable GEMINI_MODEL and GEMINI_API_KEY and rejects placeholders', () => {
    const parsed = parseGeminiEnv({
      GEMINI_API_KEY: 'test-gemini-api-key-placeholder',
      GEMINI_MODEL: 'test-gemini-model',
    });
    expect(parsed.GEMINI_MODEL).toBe('test-gemini-model');

    expect(() =>
      parseGeminiEnv({ GEMINI_API_KEY: 'test-gemini-api-key-placeholder', GEMINI_MODEL: '' })
    ).toThrow(/GEMINI_MODEL/);
    expect(() =>
      parseGeminiEnv({ GEMINI_API_KEY: ENV_PLACEHOLDER_VALUE, GEMINI_MODEL: ENV_PLACEHOLDER_VALUE })
    ).toThrow(/GEMINI_API_KEY/);
  });

  it('validates CRON_SECRET and TURNSTILE_SECRET_KEY and rejects placeholders', () => {
    expect(() => parseCronEnv({ CRON_SECRET: 'too-short' })).toThrow(/CRON_SECRET/);
    expect(() => parseCronEnv({ CRON_SECRET: ENV_PLACEHOLDER_VALUE })).toThrow(/CRON_SECRET/);
    expect(parseCronEnv({ CRON_SECRET: '0123456789abcdef0123' }).CRON_SECRET).toHaveLength(20);
    expect(() => parseTurnstileEnv({ TURNSTILE_SECRET_KEY: ENV_PLACEHOLDER_VALUE })).toThrow(
      /TURNSTILE_SECRET_KEY/
    );
  });

  it('lists missing/placeholder variable names cleanly without exposing values', () => {
    const issues = getServerSetupIssues({
      NEXT_PUBLIC_SUPABASE_URL: ENV_PLACEHOLDER_VALUE,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: ENV_PLACEHOLDER_VALUE,
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      SUPABASE_SERVICE_ROLE_KEY: ENV_PLACEHOLDER_VALUE,
      GEMINI_API_KEY: ENV_PLACEHOLDER_VALUE,
      GEMINI_MODEL: ENV_PLACEHOLDER_VALUE,
      N8N_INTERNAL_API_SECRET: ENV_PLACEHOLDER_VALUE,
      TURNSTILE_SECRET_KEY: 'test-turnstile-secret-at-least-10',
    });

    expect(issues).toEqual([
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'GEMINI_API_KEY',
      'GEMINI_MODEL',
      'N8N_INTERNAL_API_SECRET',
    ]);
  });

  it('never renders any setup banner or env var names on any page in development or production', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const forbiddenTokens = [
      'Setup needed',
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'GEMINI_API_KEY',
      'GEMINI_MODEL',
      'TURNSTILE_SECRET_KEY',
      'N8N_INTERNAL_API_SECRET',
      'CRON_SECRET',
      ENV_PLACEHOLDER_VALUE,
    ];

    try {
      for (const mode of [
        { NODE_ENV: 'development', VERCEL_ENV: '' },
        { NODE_ENV: 'production', VERCEL_ENV: 'production' },
      ]) {
        vi.stubEnv('NODE_ENV', mode.NODE_ENV);
        vi.stubEnv('VERCEL_ENV', mode.VERCEL_ENV);
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', ENV_PLACEHOLDER_VALUE);
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', ENV_PLACEHOLDER_VALUE);
        vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000');
        vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', ENV_PLACEHOLDER_VALUE);
        vi.stubEnv('GEMINI_API_KEY', ENV_PLACEHOLDER_VALUE);
        vi.stubEnv('GEMINI_MODEL', ENV_PLACEHOLDER_VALUE);
        vi.stubEnv('TURNSTILE_SECRET_KEY', ENV_PLACEHOLDER_VALUE);
        vi.stubEnv('N8N_INTERNAL_API_SECRET', ENV_PLACEHOLDER_VALUE);
        vi.stubEnv('CRON_SECRET', ENV_PLACEHOLDER_VALUE);

        const publicHtmls = [
          renderToStaticMarkup(LandingPage()),
          renderToStaticMarkup(PrivacyPolicyPage()),
          renderToStaticMarkup(TermsPage()),
          renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve({}) })),
          renderToStaticMarkup(SignUpPage()),
          renderToStaticMarkup(ForgotPasswordPage()),
          renderToStaticMarkup(
            await HostedPublicFormPage({ params: Promise.resolve({ publicKey: 'form-1' }) })
          ),
        ];

        for (const html of publicHtmls) {
          for (const token of forbiddenTokens) {
            expect(html).not.toContain(token);
          }
        }

        // Protected routes fail closed when Supabase env vars are missing
        await expect(ResetPasswordPage()).rejects.toThrow('NEXT_REDIRECT:/login');
        await expect(ProtectedAppLayout({ children: 'protected' })).rejects.toThrow(
          'NEXT_REDIRECT:/login'
        );

        // Signed-in app pages also render zero setup banners or env var names
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', VALID_BASE.NEXT_PUBLIC_SUPABASE_URL);
        vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', VALID_BASE.NEXT_PUBLIC_SUPABASE_ANON_KEY);

        const appHtmls = [
          renderToStaticMarkup(await ResetPasswordPage()),
          renderToStaticMarkup(await ProtectedAppLayout({ children: 'Dashboard body' })),
          renderToStaticMarkup(await AiSettingsPage()),
          renderToStaticMarkup(await FormsPage()),
        ];

        for (const html of appHtmls) {
          for (const token of forbiddenTokens) {
            expect(html).not.toContain(token);
          }
        }
      }
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it('prints grouped missing variable names ONCE at startup in dev and logs only names in production', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const globalStore = globalThis as Record<string, unknown>;

    try {
      // Development startup via instrumentation register(): logs once with grouped names, never values
      delete globalStore.__smartlead_startup_env_logged__;
      vi.stubEnv('NODE_ENV', 'development');
      vi.stubEnv('VERCEL_ENV', '');
      vi.stubEnv('NEXT_RUNTIME', 'nodejs');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'secret-bad-supabase-url-value');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', ENV_PLACEHOLDER_VALUE);
      vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000');
      vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', ENV_PLACEHOLDER_VALUE);
      vi.stubEnv('GEMINI_API_KEY', 'secret-gemini-value-must-never-log');
      vi.stubEnv('GEMINI_MODEL', ENV_PLACEHOLDER_VALUE);
      vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', ENV_PLACEHOLDER_VALUE);
      vi.stubEnv('TURNSTILE_SECRET_KEY', ENV_PLACEHOLDER_VALUE);
      vi.stubEnv('N8N_INTERNAL_API_SECRET', ENV_PLACEHOLDER_VALUE);
      vi.stubEnv('CRON_SECRET', ENV_PLACEHOLDER_VALUE);

      await registerInstrumentation();
      await registerInstrumentation(); // Second call must not print again

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).not.toHaveBeenCalled();
      const devOutput = String(warnSpy.mock.calls[0]?.[0] ?? '');
      expect(devOutput).toContain('Supabase:');
      expect(devOutput).toContain('NEXT_PUBLIC_SUPABASE_URL');
      expect(devOutput).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY');
      expect(devOutput).toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(devOutput).toContain('Gemini AI:');
      expect(devOutput).toContain('GEMINI_MODEL');
      expect(devOutput).toContain('Turnstile:');
      expect(devOutput).toContain('NEXT_PUBLIC_TURNSTILE_SITE_KEY');
      expect(devOutput).toContain('TURNSTILE_SECRET_KEY');
      expect(devOutput).toContain('Automation:');
      expect(devOutput).toContain('N8N_INTERNAL_API_SECRET');
      expect(devOutput).not.toContain('secret-bad-supabase-url-value');
      expect(devOutput).not.toContain('secret-gemini-value-must-never-log');
      expect(devOutput).not.toContain(ENV_PLACEHOLDER_VALUE);

      // Grouped helper uses exact 4 groups
      expect(
        getGroupedServerSetupIssues(
          {
            NEXT_PUBLIC_SUPABASE_URL: ENV_PLACEHOLDER_VALUE,
            NEXT_PUBLIC_SUPABASE_ANON_KEY: ENV_PLACEHOLDER_VALUE,
            NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
            SUPABASE_SERVICE_ROLE_KEY: ENV_PLACEHOLDER_VALUE,
            GEMINI_API_KEY: ENV_PLACEHOLDER_VALUE,
            GEMINI_MODEL: ENV_PLACEHOLDER_VALUE,
            NEXT_PUBLIC_TURNSTILE_SITE_KEY: ENV_PLACEHOLDER_VALUE,
            TURNSTILE_SECRET_KEY: ENV_PLACEHOLDER_VALUE,
            N8N_INTERNAL_API_SECRET: ENV_PLACEHOLDER_VALUE,
          },
          'all'
        ).map((g) => g.group)
      ).toEqual(['Supabase', 'Gemini AI', 'Turnstile', 'Automation']);

      // Production startup: logs ONLY missing variable names to server error log, no dev console.warn
      for (const prodEnv of [
        { NODE_ENV: 'production', VERCEL_ENV: undefined },
        { NODE_ENV: 'development', VERCEL_ENV: 'production' },
      ]) {
        warnSpy.mockClear();
        errSpy.mockClear();
        const result = reportStartupEnvCheck(
          {
            ...prodEnv,
            NEXT_PUBLIC_SUPABASE_URL: ENV_PLACEHOLDER_VALUE,
            NEXT_PUBLIC_SUPABASE_ANON_KEY: ENV_PLACEHOLDER_VALUE,
            NEXT_PUBLIC_APP_URL: 'https://app.example.com',
            SUPABASE_SERVICE_ROLE_KEY: 'actual-service-role-secret-never-logged',
            GEMINI_API_KEY: 'actual-gemini-secret-never-logged',
            GEMINI_MODEL: ENV_PLACEHOLDER_VALUE,
            TURNSTILE_SECRET_KEY: 'actual-turnstile-secret-never-logged',
            N8N_INTERNAL_API_SECRET: ENV_PLACEHOLDER_VALUE,
          },
          { force: true }
        );

        expect(result.logged).toBe(true);
        expect(result.mode).toBe('production');
        expect(warnSpy).not.toHaveBeenCalled();
        expect(errSpy).toHaveBeenCalledTimes(1);

        const loggedJson = String(errSpy.mock.calls[0]?.[0] ?? '');
        expect(loggedJson).toContain('env.setup.missing_in_production');
        expect(loggedJson).toContain('NEXT_PUBLIC_SUPABASE_URL');
        expect(loggedJson).toContain('GEMINI_MODEL');
        expect(loggedJson).toContain('N8N_INTERNAL_API_SECRET');
        expect(loggedJson).not.toContain(ENV_PLACEHOLDER_VALUE);
        expect(loggedJson).not.toContain('actual-service-role-secret-never-logged');
        expect(loggedJson).not.toContain('actual-gemini-secret-never-logged');
        expect(loggedJson).not.toContain('actual-turnstile-secret-never-logged');
      }

      // Configured env logs nothing
      warnSpy.mockClear();
      errSpy.mockClear();
      const okResult = reportStartupEnvCheck(
        {
          NODE_ENV: 'development',
          ...VALID_BASE,
          SUPABASE_SERVICE_ROLE_KEY: 'b'.repeat(32),
          GEMINI_API_KEY: 'c'.repeat(24),
          GEMINI_MODEL: 'test-gemini-model-id',
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'test-turnstile-site-key-value',
          TURNSTILE_SECRET_KEY: 'test-turnstile-secret-value',
          CRON_SECRET: 'cron_secret_at_least_16_chars',
        },
        { force: true }
      );
      expect(okResult).toEqual({ logged: false, mode: 'ok', groups: [] });
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      delete globalStore.__smartlead_startup_env_logged__;
      warnSpy.mockRestore();
      errSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it('shows a short generic inline message under login and signup forms in production when env is missing and keeps /api/health/deep reporting', async () => {
    const createClientSpy = vi.fn();

    try {
      vi.stubEnv('NODE_ENV', 'production');
      vi.stubEnv('VERCEL_ENV', 'production');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', ENV_PLACEHOLDER_VALUE);
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', ENV_PLACEHOLDER_VALUE);
      vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000');

      const signInResult = await submitSignInAttempt({
        email: 'owner@agency.pk',
        password: 'password123',
        createSupabaseClient: createClientSpy,
      });
      expect(signInResult).toEqual({ ok: false, error: SIGN_IN_UNAVAILABLE_MESSAGE });
      expect(createClientSpy).not.toHaveBeenCalled();

      const signUpResult = await submitSignUpAttempt({
        displayName: 'Ahmed Khan',
        email: 'owner@agency.pk',
        password: 'password123',
        createSupabaseClient: createClientSpy,
      });
      expect(signUpResult).toEqual({ ok: false, error: SIGN_UP_UNAVAILABLE_MESSAGE });
      expect(createClientSpy).not.toHaveBeenCalled();

      if (signInResult.ok || signUpResult.ok) {
        throw new Error('Expected unconfigured auth submission to fail closed');
      }

      const signInHtml = renderToStaticMarkup(
        createElement(SignInForm, { initialError: signInResult.error })
      );
      expect(signInHtml).toContain(SIGN_IN_UNAVAILABLE_MESSAGE);
      expect(signInHtml).toContain('role="alert"');
      expect(signInHtml).not.toContain('NEXT_PUBLIC_');
      expect(signInHtml).not.toContain(ENV_PLACEHOLDER_VALUE);

      const signUpHtml = renderToStaticMarkup(
        createElement(SignUpForm, { initialError: signUpResult.error })
      );
      expect(signUpHtml).toContain(SIGN_UP_UNAVAILABLE_MESSAGE);
      expect(signUpHtml).toContain('role="alert"');
      expect(signUpHtml).not.toContain('NEXT_PUBLIC_');
      expect(signUpHtml).not.toContain(ENV_PLACEHOLDER_VALUE);

      // Server diagnostic action is a strict no-op in production
      const prodWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const prodDiag = await diagnoseSignUpUnavailableAction({
        clientReasonCode: 'ENV_MISSING',
        missingPublicVars: ['NEXT_PUBLIC_APP_URL'],
      });
      expect(prodDiag).toEqual({
        reasonCode: 'UNAVAILABLE',
        varNames: [],
        message: SIGN_UP_UNAVAILABLE_MESSAGE,
      });
      expect(prodWarnSpy).not.toHaveBeenCalled();
      prodWarnSpy.mockRestore();

      // Authenticated /api/health/deep continues reporting config status and missing var names
      const deep = await evaluateDeepHealth('Bearer cron_secret_at_least_16_chars', 'req-deep-vars', {
        env: {
          ...VALID_BASE,
          SUPABASE_SERVICE_ROLE_KEY: 'b'.repeat(32),
          CRON_SECRET: 'cron_secret_at_least_16_chars',
        },
        checkDatabaseAndPlans: async () => ({ dbOk: true, plansOk: true }),
      });
      expect(deep.status).toBe(200);
      expect(deep.report?.components.config).toBe('ok');
      expect(deep.report?.missingEnvVars).toEqual([
        'GEMINI_API_KEY',
        'GEMINI_MODEL',
        'TURNSTILE_SECRET_KEY',
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('logs and displays safe dev-only reason codes (names only, never values or emails) when signup env is missing or misconfigured', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const createClientSpy = vi.fn();
    const dummySecretKey = ['sb', 'secret', 'example_value_must_never_log'].join('_');

    try {
      // Case 1: Fresh clone with only Supabase keys set, NEXT_PUBLIC_APP_URL empty -> defaults to http://localhost:3000 in dev
      vi.stubEnv('NODE_ENV', 'development');
      vi.stubEnv('VERCEL_ENV', '');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_example_key_length_ok');
      vi.stubEnv('NEXT_PUBLIC_APP_URL', '');

      expect(isPublicEnvConfigured()).toBe(true);
      expect(getPublicEnv().NEXT_PUBLIC_APP_URL).toBe(DEFAULT_DEV_APP_URL);

      // Case 1b: Missing Supabase key shows DEV: ENV_MISSING with variable NAME only
      warnSpy.mockClear();
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', '   ');

      const devMissingKey = await submitSignUpAttempt({
        displayName: 'Ahmed Khan',
        email: 'private-owner@agency.pk',
        password: 'password123',
        createSupabaseClient: createClientSpy,
        reportDevDiagnostic: diagnoseSignUpUnavailableAction,
      });

      expect(devMissingKey).toEqual({
        ok: false,
        error: 'DEV: ENV_MISSING: NEXT_PUBLIC_SUPABASE_ANON_KEY',
      });
      expect(createClientSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledTimes(1);

      const logLine = String(warnSpy.mock.calls[0]?.[0] ?? '');
      expect(logLine).toContain('auth.signup.unavailable');
      expect(logLine).toContain('ENV_MISSING');
      expect(logLine).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY');
      expect(logLine).not.toContain('private-owner@agency.pk');

      // Case 1c: Key present with invalid format shows second dev diagnostic message (names only)
      warnSpy.mockClear();
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'not-a-valid-url');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'too-short');

      const devInvalidFormat = await submitSignUpAttempt({
        displayName: 'Ahmed Khan',
        email: 'private-owner@agency.pk',
        password: 'password123',
        createSupabaseClient: createClientSpy,
        reportDevDiagnostic: diagnoseSignUpUnavailableAction,
      });

      expect(devInvalidFormat).toEqual({
        ok: false,
        error:
          'DEV: ENV_INVALID_FORMAT (key present but invalid format): NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY',
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const invalidFormatLog = String(warnSpy.mock.calls[0]?.[0] ?? '');
      expect(invalidFormatLog).toContain('ENV_INVALID_FORMAT');
      expect(invalidFormatLog).toContain('NEXT_PUBLIC_SUPABASE_URL');
      expect(invalidFormatLog).not.toContain('not-a-valid-url');
      expect(invalidFormatLog).not.toContain('too-short');

      // Case 2: NEXT_PUBLIC_APP_URL set, but sb_secret_ mistakenly placed in NEXT_PUBLIC_SUPABASE_ANON_KEY
      warnSpy.mockClear();
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
      vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', dummySecretKey);

      const secretInPublicRes = await submitSignUpAttempt({
        displayName: 'Ahmed Khan',
        email: 'private-owner@agency.pk',
        password: 'password123',
        createSupabaseClient: () => {
          throw new Error('Forbidden use of secret API key in the browser');
        },
        reportDevDiagnostic: diagnoseSignUpUnavailableAction,
      });

      expect(secretInPublicRes).toEqual({
        ok: false,
        error: 'DEV: SECRET_KEY_IN_PUBLIC_ENV: NEXT_PUBLIC_SUPABASE_ANON_KEY',
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const secretLogLine = String(warnSpy.mock.calls[0]?.[0] ?? '');
      expect(secretLogLine).toContain('SECRET_KEY_IN_PUBLIC_ENV');
      expect(secretLogLine).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY');
      expect(secretLogLine).not.toContain(dummySecretKey);
      expect(secretLogLine).not.toContain('private-owner@agency.pk');

      // Case 3: Valid Supabase keys + NEXT_PUBLIC_APP_URL + placeholder Resend values + placeholder Turnstile key
      warnSpy.mockClear();
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'sb_publishable_example_key_length_ok');
      vi.stubEnv('RESEND_API_KEY', 'PASTE_YOUR_VALUE_HERE');
      vi.stubEnv('EMAIL_FROM_ADDRESS', 'PASTE_YOUR_VALUE_HERE');
      vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'your-turnstile-site-key');

      const placeholderTurnstileRes = await submitSignUpAttempt({
        displayName: 'Ahmed Khan',
        email: 'private-owner@agency.pk',
        password: 'password123',
        createSupabaseClient: createClientSpy,
        reportDevDiagnostic: diagnoseSignUpUnavailableAction,
      });

      expect(placeholderTurnstileRes).toEqual({
        ok: false,
        error: 'DEV: ENV_MISSING: NEXT_PUBLIC_TURNSTILE_SITE_KEY',
      });
      expect(createClientSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0]?.[0] ?? '')).toContain('NEXT_PUBLIC_TURNSTILE_SITE_KEY');

      // Case 4: Same valid Supabase keys + NEXT_PUBLIC_APP_URL + placeholder Resend values,
      // but non-placeholder Cloudflare dummy Turnstile site key -> signup is NOT blocked by env check
      const dummyTurnstileSite = ['1x', '0'.repeat(20), 'AA'].join('');
      vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', dummyTurnstileSite);
      expect(isPublicEnvConfigured()).toBe(true);
    } finally {
      warnSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it('supports Supabase publishable and secret key aliases and validates NEXT_PUBLIC_SUPPORT_EMAIL', () => {
    const pubWithAlias = parsePublicEnv({
      NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example_key_length_ok',
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      NEXT_PUBLIC_SUPPORT_EMAIL: 'desk@agency.example',
    });
    expect(pubWithAlias.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe(
      'sb_publishable_example_key_length_ok'
    );
    expect(pubWithAlias.NEXT_PUBLIC_SUPPORT_EMAIL).toBe('desk@agency.example');

    const coreWithSecretAlias = parseServerCoreEnv({
      ...VALID_BASE,
      SUPABASE_SECRET_KEY: 'sb_secret_test_alias_key_length_ok',
    });
    expect(coreWithSecretAlias.SUPABASE_SERVICE_ROLE_KEY).toBe(
      'sb_secret_test_alias_key_length_ok'
    );

    expect(getPublicSupportEmail(DEFAULT_SUPPORT_EMAIL_FALLBACK, {})).toBe(
      DEFAULT_SUPPORT_EMAIL_FALLBACK
    );
    expect(
      getPublicSupportEmail(DEFAULT_SUPPORT_EMAIL_FALLBACK, {
        NEXT_PUBLIC_SUPPORT_EMAIL: 'care@agency.example',
      })
    ).toBe('care@agency.example');
    expect(() =>
      getPublicSupportEmail(DEFAULT_SUPPORT_EMAIL_FALLBACK, {
        NEXT_PUBLIC_SUPPORT_EMAIL: ENV_PLACEHOLDER_VALUE,
      })
    ).toThrow(/NEXT_PUBLIC_SUPPORT_EMAIL/);
    expect(() =>
      getPublicSupportEmail(DEFAULT_SUPPORT_EMAIL_FALLBACK, {
        NEXT_PUBLIC_SUPPORT_EMAIL: 'not-an-email',
      })
    ).toThrow(/NEXT_PUBLIC_SUPPORT_EMAIL/);

    expect(() =>
      assertNoSecretInPublicEnv({
        ...VALID_BASE,
        NEXT_PUBLIC_SB_SECRET: 'bad',
      })
    ).toThrow(/Security violation/);
    expect(() =>
      parseServerCoreEnv({
        ...VALID_BASE,
        SUPABASE_SERVICE_ROLE_KEY: 'b'.repeat(32),
        NEXT_PUBLIC_DATABASE_URL: 'postgres://bad',
      })
    ).toThrow(/Security violation/);
    expect(() =>
      assertNoSecretInPublicEnv({
        ...VALID_BASE,
        NEXT_PUBLIC_WEBHOOK_SECRET: 'bad',
      })
    ).toThrow(/Security violation/);
  });

  it('validates optional AI pricing and server tunables with safe defaults and never echoes invalid values', async () => {
    expect(parseAiPricingEnv({})).toBeNull();
    expect(
      parseAiPricingEnv({
        AI_INPUT_PRICE_PER_MTOK_MINOR: '',
        AI_OUTPUT_PRICE_PER_MTOK_MINOR: '',
      })
    ).toBeNull();
    expect(
      parseAiPricingEnv({
        AI_INPUT_PRICE_PER_MTOK_MINOR: '150',
        AI_OUTPUT_PRICE_PER_MTOK_MINOR: '600',
      })
    ).toEqual({
      inputPricePerMtokMinor: 150,
      outputPricePerMtokMinor: 600,
    });

    const badSecretSentinel = 'SECRET_VALUE_MUST_NOT_APPEAR';
    expect(() =>
      parseAiPricingEnv({
        AI_INPUT_PRICE_PER_MTOK_MINOR: ENV_PLACEHOLDER_VALUE,
        AI_OUTPUT_PRICE_PER_MTOK_MINOR: '100',
      })
    ).toThrow(/AI_INPUT_PRICE_PER_MTOK_MINOR/);
    try {
      parseAiPricingEnv({
        AI_INPUT_PRICE_PER_MTOK_MINOR: badSecretSentinel,
        AI_OUTPUT_PRICE_PER_MTOK_MINOR: '100',
      });
      throw new Error('Expected invalid pricing to throw');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      expect(msg).toContain('AI_INPUT_PRICE_PER_MTOK_MINOR');
      expect(msg).not.toContain(badSecretSentinel);
    }

    expect(parsePublicIntakeTunablesEnv({})).toEqual({
      PUBLIC_INTAKE_MAX_BYTES: 16384,
      PUBLIC_INTAKE_BURST_LIMIT: 5,
      PUBLIC_INTAKE_BURST_WINDOW_SECONDS: 60,
      PUBLIC_DAILY_IP_CAP: 20,
      PUBLIC_DAILY_TENANT_CAP: 200,
      PUBLIC_DAILY_CAP_WINDOW_SECONDS: 86400,
    });
    expect(parseAiTunablesEnv({})).toEqual({
      AI_TIMEOUT_MS: 20000,
      AI_MAX_OUTPUT_TOKENS: 2048,
      AI_MANUAL_RATE_LIMIT: 15,
      AI_MANUAL_RATE_WINDOW_SECONDS: 60,
      AI_MANUAL_DAILY_CAP: 50,
      AI_MANUAL_DAILY_WINDOW_SECONDS: 86400,
    });
    expect(parseCsvTunablesEnv({})).toEqual({
      CSV_EXPORT_BATCH_SIZE: 500,
      CSV_EXPORT_RATE_LIMIT: 5,
      CSV_EXPORT_RATE_WINDOW_SECONDS: 600,
    });
    expect(parseWorkspaceTunablesEnv({})).toEqual({
      WORKSPACE_DELETE_RATE_LIMIT: 5,
      WORKSPACE_DELETE_RATE_WINDOW_SECONDS: 600,
      DIGEST_LOCAL_HOUR: 8,
    });

    expect(
      parseCsvTunablesEnv({
        CSV_EXPORT_BATCH_SIZE: '100',
      })
    ).toMatchObject({
      CSV_EXPORT_BATCH_SIZE: 100,
    });

    expect(() => parseCsvTunablesEnv({ CSV_EXPORT_BATCH_SIZE: ENV_PLACEHOLDER_VALUE })).toThrow(
      /CSV_EXPORT_BATCH_SIZE/
    );
    expect(() => parseAiTunablesEnv({ AI_TIMEOUT_MS: badSecretSentinel })).toThrow(
      /AI_TIMEOUT_MS/
    );
    expect(() => validateServerTunablesEnv({ PUBLIC_INTAKE_BURST_LIMIT: '0' })).toThrow(
      /PUBLIC_INTAKE_BURST_LIMIT/
    );

    const badTunableHealth = await evaluateDeepHealth('Bearer cron_secret_at_least_16_chars', 'req-bad-tunable', {
      env: {
        ...VALID_BASE,
        SUPABASE_SERVICE_ROLE_KEY: 'b'.repeat(32),
        CRON_SECRET: 'cron_secret_at_least_16_chars',
        CSV_EXPORT_BATCH_SIZE: 'not-an-int',
      },
      checkDatabaseAndPlans: async () => ({ dbOk: true, plansOk: true }),
    });
    expect(badTunableHealth.status).toBe(503);
    expect(badTunableHealth.report?.components.config).toBe('failed');
  });

  it('ensures .gitignore ignores .env, .env.local, .env.*.local, .env.development, .env.production, *.pem, and *.key while keeping .env.example tracked', () => {
    const gitignore = fs.readFileSync(path.resolve(process.cwd(), '.gitignore'), 'utf8');

    expect(isGitignoredByRules('.env', gitignore)).toBe(true);
    expect(isGitignoredByRules('.env.local', gitignore)).toBe(true);
    expect(isGitignoredByRules('.env.development', gitignore)).toBe(true);
    expect(isGitignoredByRules('.env.development.local', gitignore)).toBe(true);
    expect(isGitignoredByRules('.env.test.local', gitignore)).toBe(true);
    expect(isGitignoredByRules('.env.production.local', gitignore)).toBe(true);
    expect(isGitignoredByRules('.env.production', gitignore)).toBe(true);
    expect(isGitignoredByRules('server.pem', gitignore)).toBe(true);
    expect(isGitignoredByRules('private.key', gitignore)).toBe(true);
    expect(isGitignoredByRules('.env.example', gitignore)).toBe(false);
    expect(isGitignoredByRules('.env.local.example', gitignore)).toBe(false);
    expect(gitignore).toContain('.aistudio/');
    expect(gitignore).toContain('node_modules/');
    expect(gitignore).toContain('.next/');
    expect(gitignore).toContain('.vercel');
    expect(gitignore).toContain('*.log');
  });

  it('ensures no tracked files or env files contain real secrets, real project URLs, or misplaced Turnstile test keys', () => {
    const secretLikePatterns = [
      /AIza[0-9A-Za-z_-]{10,}/,
      /sk-[A-Za-z0-9_-]{10,}/,
      /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
      /sb_secret_[A-Za-z0-9_-]{10,}/,
      /sbp_[A-Za-z0-9_-]{10,}/,
      /ghp_[A-Za-z0-9_-]{10,}/,
      /xox[baprs]-[A-Za-z0-9_-]{10,}/,
    ];

    const dummyTurnstileSite = ['1x', '0'.repeat(20), 'AA'].join('');
    const dummyTurnstileSecret = ['1x', '0'.repeat(30), 'AA'].join('');

    const collectFiles = (relDir: string): string[] => {
      const absDir = path.resolve(process.cwd(), relDir);
      if (!fs.existsSync(absDir)) return [];
      const out: string[] = [];
      for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
        const rel = path.join(relDir, entry.name).split(path.sep).join('/');
        if (entry.isDirectory()) {
          if (entry.name === 'node_modules' || entry.name === '.next') continue;
          out.push(...collectFiles(rel));
        } else if (entry.isFile()) {
          out.push(rel);
        }
      }
      return out;
    };

    const repoFiles = [
      '.env.example',
      '.env.local',
      '.env',
      'package.json',
      'next.config.ts',
      'playwright.config.ts',
      ...collectFiles('src'),
      ...collectFiles('tests'),
      ...collectFiles('scripts'),
      ...collectFiles('docs'),
      ...collectFiles('supabase'),
    ];

    const allowedDummySupabaseHosts = new Set([
      'your-project-ref.supabase.co',
      'example.supabase.co',
      'demo.supabase.co',
    ]);

    for (const relPath of repoFiles) {
      const normalizedRel = relPath.split(path.sep).join('/');
      const fullPath = path.resolve(process.cwd(), normalizedRel);
      if (!fs.existsSync(fullPath)) continue;
      const content = fs.readFileSync(fullPath, 'utf8');

      for (const pattern of secretLikePatterns) {
        if (normalizedRel === 'tests/unit/env.test.ts') continue;
        expect(content, `${normalizedRel} matched secret pattern ${pattern}`).not.toMatch(pattern);
      }

      const supabaseHosts = content.match(/[a-z0-9-]+\.supabase\.co/gi) ?? [];
      for (const host of supabaseHosts) {
        expect(
          allowedDummySupabaseHosts.has(host.toLowerCase()),
          `${normalizedRel} contains non-placeholder Supabase host "${host}"`
        ).toBe(true);
      }

      if (normalizedRel === '.env.example' || normalizedRel === '.env.local') {
        if (
          content.includes(dummyTurnstileSite) ||
          content.includes(dummyTurnstileSecret)
        ) {
          expect(content).toContain('LOCAL DEVELOPMENT ONLY, NEVER USE IN PRODUCTION');
        }
      } else {
        expect(
          content.includes(dummyTurnstileSite),
          `${normalizedRel} must not embed Cloudflare dummy Turnstile site key`
        ).toBe(false);
        expect(
          content.includes(dummyTurnstileSecret),
          `${normalizedRel} must not embed Cloudflare dummy Turnstile secret key`
        ).toBe(false);
      }
    }
  });

  it('centralizes all src/ process.env reads inside src/lib/env.ts and src/lib/env.server.ts and preserves client/server boundaries', () => {
    const srcFiles: string[] = [];
    const walkSrc = (relDir: string) => {
      const absDir = path.resolve(process.cwd(), relDir);
      for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
        const rel = path.join(relDir, entry.name).split(path.sep).join('/');
        if (entry.isDirectory()) {
          walkSrc(rel);
        } else if (entry.isFile() && /\.(ts|tsx|js|mjs)$/.test(entry.name)) {
          srcFiles.push(rel);
        }
      }
    };
    walkSrc('src');

    const allowedProcessEnvFiles = new Set(['src/lib/env.ts', 'src/lib/env.server.ts']);
    const forbiddenClientImports = [
      '@/lib/env.server',
      '@/lib/supabase/admin',
      '@/lib/supabase/server',
      '@/lib/security/turnstile',
    ];

    for (const relPath of srcFiles) {
      const normalizedRel = relPath.split(path.sep).join('/');
      const content = fs.readFileSync(path.resolve(process.cwd(), normalizedRel), 'utf8');
      if (!allowedProcessEnvFiles.has(normalizedRel)) {
        expect(
          /\bprocess\.env\b/.test(content),
          `${normalizedRel} must not read process.env directly; import from @/lib/env or @/lib/env.server`
        ).toBe(false);
      }

      if (/^['"]use client['"];/m.test(content)) {
        for (const forbidden of forbiddenClientImports) {
          expect(
            content.includes(forbidden),
            `Client component ${normalizedRel} must never import ${forbidden}`
          ).toBe(false);
        }
      }
    }
  });

  it('hardens normalization (empty/whitespace as unset, quotes stripped), key fallback, secret-in-public guard, and dev/prod APP_URL handling', () => {
    const store = globalThis as Record<string, unknown>;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    try {
      // 1. Quotes stripped & empty/whitespace strings treated as unset
      expect(normalizeEnvValue('""')).toBeUndefined();
      expect(normalizeEnvValue("''")).toBeUndefined();
      expect(normalizeEnvValue('   "  "   ')).toBeUndefined();
      expect(normalizeEnvValue(' "https://example.supabase.co" ')).toBe(
        'https://example.supabase.co'
      );
      expect(normalizeEnvValue("'sb_publishable_example_key_length_ok'")).toBe(
        'sb_publishable_example_key_length_ok'
      );

      const quotedParsed = parsePublicEnv({
        NODE_ENV: 'development',
        NEXT_PUBLIC_SUPABASE_URL: '"https://example.supabase.co"',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: '   ',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "'sb_publishable_example_key_length_ok'",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: '   ',
        NEXT_PUBLIC_SUPPORT_EMAIL: '""',
      });
      expect(quotedParsed.NEXT_PUBLIC_SUPABASE_URL).toBe('https://example.supabase.co');
      expect(quotedParsed.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe(
        'sb_publishable_example_key_length_ok'
      );
      expect(quotedParsed.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
      expect(quotedParsed.NEXT_PUBLIC_SUPPORT_EMAIL).toBeUndefined();
      expect(getPublicTurnstileSiteKey({ NEXT_PUBLIC_TURNSTILE_SITE_KEY: '""' })).toBeNull();

      // 2. Public key fallback resolver handles empty & placeholder primary keys
      expect(
        resolvePublicSupabaseKey({
          NEXT_PUBLIC_SUPABASE_ANON_KEY: 'PASTE_YOUR_VALUE_HERE',
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '"sb_publishable_example_key_length_ok"',
        })
      ).toBe('sb_publishable_example_key_length_ok');
      expect(
        getPublicSupabaseKey({
          NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example_key_length_ok',
          NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
        })
      ).toBe('sb_publishable_example_key_length_ok');

      // 3. APP_URL defaults to http://localhost:3000 in dev with dev warning, stays REQUIRED in prod
      delete store.__smartlead_dev_app_url_warned__;
      warnSpy.mockClear();
      const devDefaultParsed = parsePublicEnv({
        NODE_ENV: 'development',
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example_key_length_ok',
        NEXT_PUBLIC_APP_URL: '   ',
      });
      expect(devDefaultParsed.NEXT_PUBLIC_APP_URL).toBe(DEFAULT_DEV_APP_URL);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0]?.[0] ?? '')).toContain('NEXT_PUBLIC_APP_URL');

      expect(() =>
        parsePublicEnv({
          NODE_ENV: 'production',
          NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example_key_length_ok',
          NEXT_PUBLIC_APP_URL: '   ',
        })
      ).toThrow(/NEXT_PUBLIC_APP_URL/);
      expect(
        getMissingPublicEnvVars({
          NODE_ENV: 'production',
          NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example_key_length_ok',
          NEXT_PUBLIC_APP_URL: '',
        })
      ).toContain('NEXT_PUBLIC_APP_URL');

      // 4. Hard secret-in-public guard: sb_secret_ prefix AND service_role JWT claim, never echoes value
      const leakedSecret = ['sb', 'secret', 'topsecretvalue123456'].join('_');
      expect(() =>
        assertNoSecretInPublicEnv({
          ...VALID_BASE,
          NEXT_PUBLIC_ANY_MISCONFIGURED_VAR: `"${leakedSecret}"`,
        })
      ).toThrow(
        /SECURITY: a secret key was found in a NEXT_PUBLIC_ variable \(NEXT_PUBLIC_ANY_MISCONFIGURED_VAR\)/
      );
      try {
        assertNoSecretInPublicEnv({
          ...VALID_BASE,
          NEXT_PUBLIC_ANON_ALIAS: leakedSecret,
        });
        throw new Error('Expected secret guard to throw');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        expect(msg).toContain('NEXT_PUBLIC_ANON_ALIAS');
        expect(msg).not.toContain(leakedSecret);
      }

      const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
        'base64url'
      );
      const serviceRolePayloadB64 = Buffer.from(
        JSON.stringify({ role: ['service', 'role'].join('_'), iss: 'supabase' })
      ).toString('base64url');
      const anonPayloadB64 = Buffer.from(
        JSON.stringify({ role: 'anon', iss: 'supabase' })
      ).toString('base64url');
      const serviceJwt = `${headerB64}.${serviceRolePayloadB64}.signaturepart`;
      const anonJwt = `${headerB64}.${anonPayloadB64}.signaturepart`;

      expect(() =>
        assertNoSecretInPublicEnv({
          ...VALID_BASE,
          NEXT_PUBLIC_CUSTOM_KEY: serviceJwt,
        })
      ).toThrow(/SECURITY: a secret key was found in a NEXT_PUBLIC_ variable \(NEXT_PUBLIC_CUSTOM_KEY\)/);

      expect(() =>
        assertNoSecretInPublicEnv({
          ...VALID_BASE,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: anonJwt,
        })
      ).not.toThrow();

      // 5. Optional server tunables & provider defaults treat empty/whitespace/quoted empty as unset
      expect(
        parseAiTunablesEnv({
          AI_TIMEOUT_MS: '   ',
          AI_MAX_OUTPUT_TOKENS: '""',
        })
      ).toMatchObject({
        AI_TIMEOUT_MS: 20000,
        AI_MAX_OUTPUT_TOKENS: 2048,
      });
      expect(
        parseWorkspaceTunablesEnv({
          DIGEST_LOCAL_HOUR: "''",
          WORKSPACE_DELETE_RATE_LIMIT: '   ',
        })
      ).toMatchObject({
        DIGEST_LOCAL_HOUR: 8,
        WORKSPACE_DELETE_RATE_LIMIT: 5,
      });
      expect(parseBillingProviderEnv({ BILLING_PROVIDER: '   ', PAYMENT_PROVIDER: '""' })).toBe(
        'manual'
      );
      expect(
        parseServerCoreEnv({
          ...VALID_BASE,
          SUPABASE_SERVICE_ROLE_KEY: '   ',
          SUPABASE_SECRET_KEY: `'${'s'.repeat(32)}'`,
        }).SUPABASE_SERVICE_ROLE_KEY
      ).toBe('s'.repeat(32));
    } finally {
      delete store.__smartlead_dev_app_url_warned__;
      warnSpy.mockRestore();
    }
  });
});
