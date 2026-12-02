import 'server-only';
import { z } from 'zod';
import {
  assertNoSecretInPublicEnv,
  inspectPublicEnvIssues,
  isPlaceholderOrEmpty,
  normalizeEnvValue,
  parsePublicEnv,
  type PublicEnv,
} from './env';
import { assertNoE2eMockAiInProduction, isE2eMockAiAllowed } from '@/lib/ai/mock-guard';
import { logDevelopmentStartupSummary, logServerEvent } from '@/lib/observability/logger';
import {
  assertNoPreviewFramingInProduction,
  isProductionRuntimeEnv,
} from '@/lib/security/preview-framing';
import type { ManualBankInstructions, SubscriptionProvider } from '@/types/database';

function normalizedEnvStringSchema<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess((raw) => {
    if (raw === undefined || raw === null) return '';
    if (typeof raw !== 'string') return '';
    return normalizeEnvValue(raw) ?? '';
  }, schema);
}

function optionalNormalizedStringSchema(maxLen: number) {
  return z.preprocess((raw) => {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== 'string') return undefined;
    return normalizeEnvValue(raw);
  }, z.string().max(maxLen).optional());
}

function resolveServiceRoleOrSecretKey(
  envRecord: Record<string, string | undefined>
): string | undefined {
  const primary = normalizeEnvValue(envRecord.SUPABASE_SERVICE_ROLE_KEY);
  if (primary && !isPlaceholderOrEmpty(primary)) {
    return primary;
  }
  const alias = normalizeEnvValue(envRecord.SUPABASE_SECRET_KEY);
  if (alias && !isPlaceholderOrEmpty(alias)) {
    return alias;
  }
  return primary ?? alias;
}

function resolveCronOrN8nInternalSecret(
  envRecord: Record<string, string | undefined>
): string | undefined {
  const primary = normalizeEnvValue(envRecord.N8N_INTERNAL_API_SECRET);
  if (primary && !isPlaceholderOrEmpty(primary)) {
    return primary;
  }
  const fallback = normalizeEnvValue(envRecord.CRON_SECRET);
  if (fallback && !isPlaceholderOrEmpty(fallback)) {
    return fallback;
  }
  return primary ?? fallback;
}

const serviceRoleSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'SUPABASE_SERVICE_ROLE_KEY must be set')
      .pipe(z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is required on the server'))
  ),
});

const geminiEnvSchema = z.object({
  GEMINI_API_KEY: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'GEMINI_API_KEY must be set')
      .pipe(z.string().min(10, 'GEMINI_API_KEY is required on the server'))
  ),
  GEMINI_MODEL: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'GEMINI_MODEL must be set')
      .pipe(z.string().min(1, 'GEMINI_MODEL must be configured in server environment'))
  ),
});

const cronEnvSchema = z.object({
  CRON_SECRET: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'CRON_SECRET must be set')
      .pipe(z.string().min(16, 'CRON_SECRET must be at least 16 characters'))
  ),
});

const n8nInternalEnvSchema = z.object({
  N8N_INTERNAL_API_SECRET: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'N8N_INTERNAL_API_SECRET must be set')
      .pipe(z.string().min(16, 'N8N_INTERNAL_API_SECRET must be at least 16 characters'))
  ),
});

const n8nWebhookEnvSchema = z.object({
  N8N_WEBHOOK_BASE_URL: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'N8N_WEBHOOK_BASE_URL must be set')
      .pipe(z.string().url('N8N_WEBHOOK_BASE_URL must be a valid URL'))
  ),
  N8N_WEBHOOK_SECRET: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'N8N_WEBHOOK_SECRET must be set')
      .pipe(z.string().min(16, 'N8N_WEBHOOK_SECRET must be at least 16 characters'))
  ),
});

const resendEnvSchema = z.object({
  RESEND_API_KEY: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'RESEND_API_KEY must be set')
      .pipe(z.string().min(10, 'RESEND_API_KEY is required on the server'))
  ),
  EMAIL_FROM_ADDRESS: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'EMAIL_FROM_ADDRESS must be set')
      .pipe(z.string().email('EMAIL_FROM_ADDRESS must be a valid email address'))
  ),
  EMAIL_FROM_NAME: optionalNormalizedStringSchema(120),
});

const resendWebhookEnvSchema = z.object({
  RESEND_WEBHOOK_SECRET: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'RESEND_WEBHOOK_SECRET must be set')
      .pipe(z.string().min(16, 'RESEND_WEBHOOK_SECRET must be at least 16 characters'))
  ),
});

const turnstileEnvSchema = z.object({
  TURNSTILE_SECRET_KEY: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'TURNSTILE_SECRET_KEY must be set')
      .pipe(z.string().min(10, 'TURNSTILE_SECRET_KEY is required on the server'))
  ),
});

const paymentWebhookEnvSchema = z.object({
  PAYMENT_WEBHOOK_SECRET: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'PAYMENT_WEBHOOK_SECRET must be set')
      .pipe(z.string().min(16, 'PAYMENT_WEBHOOK_SECRET must be at least 16 characters'))
  ),
});

const unsubscribeTokenEnvSchema = z.object({
  UNSUBSCRIBE_TOKEN_SECRET: normalizedEnvStringSchema(
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), 'UNSUBSCRIBE_TOKEN_SECRET must be set')
      .pipe(z.string().min(16, 'UNSUBSCRIBE_TOKEN_SECRET must be at least 16 characters'))
  ),
});

const paymentProviderSchema = z.object({
  PAYMENT_PROVIDER: z
    .preprocess((raw) => {
      if (raw === undefined || raw === null || typeof raw !== 'string') return 'manual';
      const normalized = normalizeEnvValue(raw)?.toLowerCase() ?? '';
      if (!normalized || isPlaceholderOrEmpty(normalized)) return 'manual';
      return normalized;
    }, z.enum(['internal', 'manual', 'gateway']))
    .default('manual'),
});

function optionalIntTunable(
  varName: string,
  defaultValue: number,
  bounds: { min: number; max: number }
) {
  return z.preprocess(
    (raw) => {
      if (raw === undefined || raw === null) return defaultValue;
      const normalized =
        typeof raw === 'string' ? normalizeEnvValue(raw) : normalizeEnvValue(String(raw));
      if (!normalized) return defaultValue;
      return normalized;
    },
    z.union([
      z.number().int().min(bounds.min).max(bounds.max),
      z
        .string()
        .refine((v) => !isPlaceholderOrEmpty(v), `${varName} contains an unreplaced placeholder`)
        .refine((v) => /^\d+$/.test(v), `${varName} must be an integer`)
        .transform((v) => Number(v))
        .refine(
          (n) => Number.isSafeInteger(n) && n >= bounds.min && n <= bounds.max,
          `${varName} must be between ${bounds.min} and ${bounds.max}`
        ),
    ])
  );
}

function optionalNonNegativeNumber(varName: string) {
  return z.preprocess(
    (raw) => {
      if (raw === undefined || raw === null) return undefined;
      const normalized =
        typeof raw === 'string' ? normalizeEnvValue(raw) : normalizeEnvValue(String(raw));
      if (!normalized) return undefined;
      return normalized;
    },
    z
      .string()
      .refine((v) => !isPlaceholderOrEmpty(v), `${varName} contains an unreplaced placeholder`)
      .refine((v) => /^\d+(\.\d+)?$/.test(v), `${varName} must be a non-negative number`)
      .transform((v) => Number(v))
      .refine((n) => Number.isFinite(n) && n >= 0, `${varName} must be a non-negative finite number`)
      .optional()
  );
}

const aiPricingSchema = z.object({
  AI_INPUT_PRICE_PER_MTOK_MINOR: optionalNonNegativeNumber('AI_INPUT_PRICE_PER_MTOK_MINOR'),
  AI_OUTPUT_PRICE_PER_MTOK_MINOR: optionalNonNegativeNumber('AI_OUTPUT_PRICE_PER_MTOK_MINOR'),
});

const publicIntakeTunablesSchema = z.object({
  PUBLIC_INTAKE_MAX_BYTES: optionalIntTunable('PUBLIC_INTAKE_MAX_BYTES', 16 * 1024, {
    min: 1024,
    max: 1024 * 1024,
  }),
  PUBLIC_INTAKE_BURST_LIMIT: optionalIntTunable('PUBLIC_INTAKE_BURST_LIMIT', 5, {
    min: 1,
    max: 10_000,
  }),
  PUBLIC_INTAKE_BURST_WINDOW_SECONDS: optionalIntTunable('PUBLIC_INTAKE_BURST_WINDOW_SECONDS', 60, {
    min: 1,
    max: 86_400,
  }),
  PUBLIC_DAILY_IP_CAP: optionalIntTunable('PUBLIC_DAILY_IP_CAP', 20, {
    min: 1,
    max: 100_000,
  }),
  PUBLIC_DAILY_TENANT_CAP: optionalIntTunable('PUBLIC_DAILY_TENANT_CAP', 200, {
    min: 1,
    max: 1_000_000,
  }),
  PUBLIC_DAILY_CAP_WINDOW_SECONDS: optionalIntTunable('PUBLIC_DAILY_CAP_WINDOW_SECONDS', 86_400, {
    min: 60,
    max: 604_800,
  }),
});

const aiTunablesSchema = z.object({
  AI_TIMEOUT_MS: optionalIntTunable('AI_TIMEOUT_MS', 20_000, {
    min: 1_000,
    max: 120_000,
  }),
  AI_MAX_OUTPUT_TOKENS: optionalIntTunable('AI_MAX_OUTPUT_TOKENS', 2048, {
    min: 128,
    max: 65_536,
  }),
  AI_MANUAL_RATE_LIMIT: optionalIntTunable('AI_MANUAL_RATE_LIMIT', 15, {
    min: 1,
    max: 10_000,
  }),
  AI_MANUAL_RATE_WINDOW_SECONDS: optionalIntTunable('AI_MANUAL_RATE_WINDOW_SECONDS', 60, {
    min: 1,
    max: 86_400,
  }),
  AI_MANUAL_DAILY_CAP: optionalIntTunable('AI_MANUAL_DAILY_CAP', 50, {
    min: 1,
    max: 100_000,
  }),
  AI_MANUAL_DAILY_WINDOW_SECONDS: optionalIntTunable('AI_MANUAL_DAILY_WINDOW_SECONDS', 86_400, {
    min: 60,
    max: 604_800,
  }),
});

const csvTunablesSchema = z.object({
  CSV_EXPORT_BATCH_SIZE: optionalIntTunable('CSV_EXPORT_BATCH_SIZE', 500, {
    min: 10,
    max: 5_000,
  }),
  CSV_EXPORT_RATE_LIMIT: optionalIntTunable('CSV_EXPORT_RATE_LIMIT', 5, {
    min: 1,
    max: 10_000,
  }),
  CSV_EXPORT_RATE_WINDOW_SECONDS: optionalIntTunable('CSV_EXPORT_RATE_WINDOW_SECONDS', 600, {
    min: 1,
    max: 86_400,
  }),
});

const workspaceTunablesSchema = z.object({
  WORKSPACE_DELETE_RATE_LIMIT: optionalIntTunable('WORKSPACE_DELETE_RATE_LIMIT', 5, {
    min: 1,
    max: 1_000,
  }),
  WORKSPACE_DELETE_RATE_WINDOW_SECONDS: optionalIntTunable(
    'WORKSPACE_DELETE_RATE_WINDOW_SECONDS',
    600,
    {
      min: 1,
      max: 86_400,
    }
  ),
  DIGEST_LOCAL_HOUR: optionalIntTunable('DIGEST_LOCAL_HOUR', 8, {
    min: 0,
    max: 23,
  }),
});

export type PublicIntakeTunables = z.infer<typeof publicIntakeTunablesSchema>;
export type AiTunables = z.infer<typeof aiTunablesSchema>;
export type CsvTunables = z.infer<typeof csvTunablesSchema>;
export type WorkspaceTunables = z.infer<typeof workspaceTunablesSchema>;

function formatZodIssuesWithoutValues(issues: z.ZodIssue[]): string {
  return issues
    .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('; ');
}

export type ServerCoreEnv = PublicEnv & z.infer<typeof serviceRoleSchema>;

export function parseServerCoreEnv(
  envRecord: Record<string, string | undefined>
): ServerCoreEnv {
  for (const key of Object.keys(envRecord)) {
    if (key.startsWith('NEXT_PUBLIC_') && /DATABASE_URL/i.test(key)) {
      throw new Error(
        `Security violation: "${key}" must never use the NEXT_PUBLIC_ prefix.`
      );
    }
  }
  assertNoE2eMockAiInProduction(envRecord);
  assertNoPreviewFramingInProduction(envRecord);
  const pub = parsePublicEnv(envRecord);
  const srv = serviceRoleSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: resolveServiceRoleOrSecretKey(envRecord),
  });

  if (!srv.success) {
    throw new Error(
      `Invalid or missing server environment variables: ${formatZodIssuesWithoutValues(srv.error.issues)}`
    );
  }

  return {
    ...pub,
    ...srv.data,
  };
}

export function getServerCoreEnv(): ServerCoreEnv {
  return parseServerCoreEnv(process.env);
}

export function getRawServerEnvRecord(): Record<string, string | undefined> {
  return process.env;
}

export function isServiceRoleConfigured(
  envRecord: Record<string, string | undefined> = process.env
): boolean {
  return serviceRoleSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: resolveServiceRoleOrSecretKey(envRecord),
  }).success;
}

export function getMissingServiceRoleEnvVars(
  envRecord: Record<string, string | undefined> = process.env
): string[] {
  return isServiceRoleConfigured(envRecord) ? [] : ['SUPABASE_SERVICE_ROLE_KEY'];
}

export function parseGeminiEnv(
  envRecord: Record<string, string | undefined>
): z.infer<typeof geminiEnvSchema> {
  const parsed = geminiEnvSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing Gemini environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function parseCronEnv(
  envRecord: Record<string, string | undefined>
): z.infer<typeof cronEnvSchema> {
  const candidate = resolveCronOrN8nInternalSecret(envRecord);
  const parsed = cronEnvSchema.safeParse({ CRON_SECRET: candidate });
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing internal/cron environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getCronEnv(): z.infer<typeof cronEnvSchema> {
  return parseCronEnv(process.env);
}

export function parseN8nInternalApiSecret(
  envRecord: Record<string, string | undefined>
): string {
  const candidate = resolveCronOrN8nInternalSecret(envRecord);
  const parsed = n8nInternalEnvSchema.safeParse({ N8N_INTERNAL_API_SECRET: candidate });
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing N8N internal API secret: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data.N8N_INTERNAL_API_SECRET;
}

export function getN8nInternalApiSecret(): string {
  return parseN8nInternalApiSecret(process.env);
}

export function parseN8nWebhookEnv(
  envRecord: Record<string, string | undefined>
): z.infer<typeof n8nWebhookEnvSchema> {
  const parsed = n8nWebhookEnvSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing n8n webhook environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getN8nWebhookEnv(): z.infer<typeof n8nWebhookEnvSchema> {
  return parseN8nWebhookEnv(process.env);
}

export function parseResendEnv(
  envRecord: Record<string, string | undefined>
): z.infer<typeof resendEnvSchema> {
  const parsed = resendEnvSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing email environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getResendEnv(): z.infer<typeof resendEnvSchema> {
  return parseResendEnv(process.env);
}

export function parseResendWebhookSecret(
  envRecord: Record<string, string | undefined>
): string {
  const parsed = resendWebhookEnvSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing Resend webhook secret: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data.RESEND_WEBHOOK_SECRET;
}

export function getResendWebhookSecret(): string {
  return parseResendWebhookSecret(process.env);
}

export function getIpHashSalt(
  envRecord: Record<string, string | undefined> = process.env
): string {
  const explicit = readOptionalEnvText(envRecord, 'IP_HASH_SALT');
  if (explicit) return explicit;
  const fallback = readOptionalEnvText(envRecord, 'UNSUBSCRIBE_TOKEN_SECRET');
  if (fallback) return fallback;
  return 'smartlead-dev-ip-salt';
}

export function getPlatformAdminAlertEmail(
  envRecord: Record<string, string | undefined> = process.env
): string | null {
  const raw = readOptionalEnvText(envRecord, 'PLATFORM_ADMIN_ALERT_EMAIL');
  if (!raw) return null;
  const parsed = z.string().email().safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function parseTurnstileEnv(
  envRecord: Record<string, string | undefined>
): z.infer<typeof turnstileEnvSchema> {
  const parsed = turnstileEnvSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing Turnstile environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getTurnstileSecretKey(): string {
  return parseTurnstileEnv(process.env).TURNSTILE_SECRET_KEY;
}

export function getGeminiEnv(): z.infer<typeof geminiEnvSchema> {
  return parseGeminiEnv(process.env);
}

export function parsePaymentWebhookEnv(
  envRecord: Record<string, string | undefined>
): z.infer<typeof paymentWebhookEnvSchema> {
  const parsed = paymentWebhookEnvSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing payment webhook environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getPaymentWebhookSecret(): string {
  return parsePaymentWebhookEnv(process.env).PAYMENT_WEBHOOK_SECRET;
}

export function parseUnsubscribeTokenEnv(
  envRecord: Record<string, string | undefined>
): z.infer<typeof unsubscribeTokenEnvSchema> {
  const parsed = unsubscribeTokenEnvSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing unsubscribe token environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getUnsubscribeTokenSecret(): string {
  return parseUnsubscribeTokenEnv(process.env).UNSUBSCRIBE_TOKEN_SECRET;
}

export function parseBillingProviderEnv(
  envRecord: Record<string, string | undefined>
): 'internal' | 'manual' | 'gateway' {
  const primary = normalizeEnvValue(envRecord.PAYMENT_PROVIDER);
  const candidate =
    primary && !isPlaceholderOrEmpty(primary) ? primary : normalizeEnvValue(envRecord.BILLING_PROVIDER);
  const parsed = paymentProviderSchema.safeParse({ PAYMENT_PROVIDER: candidate });
  if (!parsed.success) {
    return 'manual';
  }
  return parsed.data.PAYMENT_PROVIDER;
}

export function getConfiguredBillingProviderName(): SubscriptionProvider {
  return parseBillingProviderEnv(process.env);
}

export type { ManualBankInstructions };

function readOptionalEnvText(
  envRecord: Record<string, string | undefined>,
  key: string
): string | null {
  const normalized = normalizeEnvValue(envRecord[key]);
  if (!normalized || isPlaceholderOrEmpty(normalized)) return null;
  return normalized;
}

export function parseManualBillingInstructions(
  envRecord: Record<string, string | undefined>
): ManualBankInstructions {
  const bankName = readOptionalEnvText(envRecord, 'BILLING_BANK_NAME');
  const accountTitle = readOptionalEnvText(envRecord, 'BILLING_BANK_ACCOUNT_TITLE');
  const accountNumber = readOptionalEnvText(envRecord, 'BILLING_BANK_ACCOUNT_NUMBER');
  const iban = readOptionalEnvText(envRecord, 'BILLING_BANK_IBAN');
  const instructions = readOptionalEnvText(envRecord, 'BILLING_BANK_INSTRUCTIONS');

  const configured = Boolean(
    bankName || accountTitle || accountNumber || iban || instructions
  );

  return {
    configured,
    bankName,
    accountTitle,
    accountNumber,
    iban,
    instructions,
  };
}

export function getManualBillingInstructions(): ManualBankInstructions {
  return parseManualBillingInstructions(process.env);
}

export interface AiTokenPricing {
  inputPricePerMtokMinor: number;
  outputPricePerMtokMinor: number;
}

export function parseAiPricingEnv(
  envRecord: Record<string, string | undefined>
): AiTokenPricing | null {
  const parsed = aiPricingSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid AI pricing environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }

  const inputPrice = parsed.data.AI_INPUT_PRICE_PER_MTOK_MINOR;
  const outputPrice = parsed.data.AI_OUTPUT_PRICE_PER_MTOK_MINOR;

  if (inputPrice === undefined || outputPrice === undefined) {
    return null;
  }

  return {
    inputPricePerMtokMinor: inputPrice,
    outputPricePerMtokMinor: outputPrice,
  };
}

export function getAiPricingEnv(): AiTokenPricing | null {
  return parseAiPricingEnv(process.env);
}

export function parsePublicIntakeTunablesEnv(
  envRecord: Record<string, string | undefined>
): PublicIntakeTunables {
  const parsed = publicIntakeTunablesSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid public intake tunable environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getPublicIntakeTunablesEnv(): PublicIntakeTunables {
  return parsePublicIntakeTunablesEnv(process.env);
}

export function parseAiTunablesEnv(
  envRecord: Record<string, string | undefined>
): AiTunables {
  const parsed = aiTunablesSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid AI tunable environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getAiTunablesEnv(): AiTunables {
  return parseAiTunablesEnv(process.env);
}

export function parseCsvTunablesEnv(
  envRecord: Record<string, string | undefined>
): CsvTunables {
  const parsed = csvTunablesSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid CSV tunable environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getCsvTunablesEnv(): CsvTunables {
  return parseCsvTunablesEnv(process.env);
}

export function parseWorkspaceTunablesEnv(
  envRecord: Record<string, string | undefined>
): WorkspaceTunables {
  const parsed = workspaceTunablesSchema.safeParse(envRecord);
  if (!parsed.success) {
    throw new Error(
      `Invalid workspace tunable environment variables: ${formatZodIssuesWithoutValues(parsed.error.issues)}`
    );
  }
  return parsed.data;
}

export function getWorkspaceTunablesEnv(): WorkspaceTunables {
  return parseWorkspaceTunablesEnv(process.env);
}

export function validateServerTunablesEnv(
  envRecord: Record<string, string | undefined> = process.env
): void {
  parseAiPricingEnv(envRecord);
  parsePublicIntakeTunablesEnv(envRecord);
  parseAiTunablesEnv(envRecord);
  parseCsvTunablesEnv(envRecord);
  parseWorkspaceTunablesEnv(envRecord);
}

export function assertNoE2eMockAiInProductionRuntime(): void {
  assertNoE2eMockAiInProduction(process.env);
}

export function isE2eMockAiAllowedRuntime(): boolean {
  return isE2eMockAiAllowed(process.env);
}

export type SetupScope = 'auth' | 'supabase' | 'ai_settings' | 'forms' | 'all';

export type SetupGroupName = 'Supabase' | 'Gemini AI' | 'Turnstile' | 'Automation';

export interface SetupNoticeGroup {
  group: SetupGroupName;
  vars: string[];
}

const STARTUP_ENV_LOGGED_KEY = '__smartlead_startup_env_logged__';

/**
 * Returns ONLY variable NAMES (never values) for any missing or placeholder
 * environment variable needed for full local/dev operation.
 */
export function getServerSetupIssues(
  envRecord: Record<string, string | undefined> = process.env,
  scope: SetupScope = 'all'
): string[] {
  const missing = new Set<string>();

  if (scope === 'auth' || scope === 'supabase' || scope === 'all') {
    const pubIssues = inspectPublicEnvIssues(envRecord);
    for (const key of [...pubIssues.missing, ...pubIssues.invalidFormat]) {
      if (key === 'NEXT_PUBLIC_TURNSTILE_SITE_KEY' && scope !== 'all') continue;
      if (key === 'NEXT_PUBLIC_SUPPORT_EMAIL' && scope !== 'all') continue;
      missing.add(key);
    }
  }

  if (scope === 'supabase' || scope === 'all') {
    if (!isServiceRoleConfigured(envRecord)) {
      missing.add('SUPABASE_SERVICE_ROLE_KEY');
    }
  }

  if (scope === 'ai_settings' || scope === 'all') {
    const geminiParsed = geminiEnvSchema.safeParse(envRecord);
    if (!geminiParsed.success) {
      for (const issue of geminiParsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === 'string') missing.add(key);
      }
    }

    if (
      !n8nInternalEnvSchema.safeParse({
        N8N_INTERNAL_API_SECRET: resolveCronOrN8nInternalSecret(envRecord),
      }).success
    ) {
      missing.add('N8N_INTERNAL_API_SECRET');
    }
  }

  if (scope === 'forms' || scope === 'all') {
    if (
      scope === 'forms' &&
      isPlaceholderOrEmpty(envRecord.NEXT_PUBLIC_TURNSTILE_SITE_KEY)
    ) {
      missing.add('NEXT_PUBLIC_TURNSTILE_SITE_KEY');
    }
    if (!turnstileEnvSchema.safeParse(envRecord).success) {
      missing.add('TURNSTILE_SECRET_KEY');
    }
  }

  return Array.from(missing);
}

export function getGroupedServerSetupIssues(
  envRecord: Record<string, string | undefined> = process.env,
  scope: SetupScope = 'all'
): SetupNoticeGroup[] {
  const missing = new Set(getServerSetupIssues(envRecord, scope));
  const groups: Array<{ group: SetupGroupName; candidates: string[] }> = [
    {
      group: 'Supabase',
      candidates: [
        'NEXT_PUBLIC_SUPABASE_URL',
        'NEXT_PUBLIC_SUPABASE_ANON_KEY',
        'NEXT_PUBLIC_APP_URL',
        'SUPABASE_SERVICE_ROLE_KEY',
      ],
    },
    {
      group: 'Gemini AI',
      candidates: ['GEMINI_API_KEY', 'GEMINI_MODEL'],
    },
    {
      group: 'Turnstile',
      candidates: ['NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'],
    },
    {
      group: 'Automation',
      candidates: ['N8N_INTERNAL_API_SECRET'],
    },
  ];

  return groups
    .map((entry) => ({
      group: entry.group,
      vars: entry.candidates.filter((name) => missing.has(name)),
    }))
    .filter((entry) => entry.vars.length > 0);
}

export function formatDevelopmentStartupEnvWarning(groups: SetupNoticeGroup[]): string {
  const lines = [
    '[SmartLead AI] Missing or placeholder environment variables in .env.local:',
    ...groups.map((entry) => `  ${entry.group}: ${entry.vars.join(', ')}`),
  ];
  return lines.join('\n');
}

export function reportStartupEnvCheck(
  envRecord: Record<string, string | undefined> = process.env,
  options?: { force?: boolean }
): {
  logged: boolean;
  mode: 'ok' | 'development' | 'production';
  groups: SetupNoticeGroup[];
} {
  const globalStore = globalThis as Record<string, unknown>;
  if (!options?.force && globalStore[STARTUP_ENV_LOGGED_KEY]) {
    return { logged: false, mode: 'ok', groups: [] };
  }

  const groups = getGroupedServerSetupIssues(envRecord, 'all');
  if (!options?.force) {
    globalStore[STARTUP_ENV_LOGGED_KEY] = true;
  }

  if (groups.length === 0) {
    return { logged: false, mode: 'ok', groups: [] };
  }

  if (isProductionRuntimeEnv(envRecord)) {
    const missingVars = groups.flatMap((g) => g.vars);
    logServerEvent('error', 'env.setup.missing_in_production', {
      scope: 'startup',
      missingVars,
      nodeEnv: envRecord.NODE_ENV ?? 'unset',
      vercelEnv: envRecord.VERCEL_ENV ?? 'unset',
    });
    return { logged: true, mode: 'production', groups };
  }

  logDevelopmentStartupSummary(formatDevelopmentStartupEnvWarning(groups));
  return { logged: true, mode: 'development', groups };
}

export function runServerStartupChecks(): void {
  assertNoSecretInPublicEnv(process.env);
  assertNoE2eMockAiInProduction(process.env);
  assertNoPreviewFramingInProduction(process.env);
  if (process.env.NEXT_RUNTIME !== 'edge') {
    reportStartupEnvCheck(process.env);
  }
}

export interface SignupServerDiagnostic {
  reasonCode:
    | 'ENV_MISSING'
    | 'ENV_INVALID_FORMAT'
    | 'FORBIDDEN_PUBLIC_ENV_KEY'
    | 'SECRET_KEY_IN_PUBLIC_ENV'
    | 'ENV_CONFIG_ERROR';
  varNames: string[];
}

/**
 * Inspects public signup configuration on the server and returns ONLY a safe reason code
 * and variable NAMES (never values, never keys, never emails).
 */
export function inspectSignupServerDiagnostics(
  envRecord: Record<string, string | undefined> = process.env
): SignupServerDiagnostic | null {
  const issues = inspectPublicEnvIssues(envRecord);
  if (issues.forbiddenKeys.length > 0) {
    return {
      reasonCode: 'FORBIDDEN_PUBLIC_ENV_KEY',
      varNames: issues.forbiddenKeys,
    };
  }

  const secretInPublicSet = new Set(issues.secretInPublic);
  const serviceRoleVal = normalizeEnvValue(envRecord.SUPABASE_SERVICE_ROLE_KEY) ?? '';
  const secretKeyVal = normalizeEnvValue(envRecord.SUPABASE_SECRET_KEY) ?? '';
  for (const keyName of ['NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY']) {
    const val = normalizeEnvValue(envRecord[keyName]);
    if (!val || isPlaceholderOrEmpty(val)) continue;
    if (
      (serviceRoleVal && !isPlaceholderOrEmpty(serviceRoleVal) && val === serviceRoleVal) ||
      (secretKeyVal && !isPlaceholderOrEmpty(secretKeyVal) && val === secretKeyVal)
    ) {
      secretInPublicSet.add(keyName);
    }
  }

  if (secretInPublicSet.size > 0) {
    return {
      reasonCode: 'SECRET_KEY_IN_PUBLIC_ENV',
      varNames: Array.from(secretInPublicSet),
    };
  }

  if (issues.missing.length > 0) {
    return {
      reasonCode: 'ENV_MISSING',
      varNames: issues.missing,
    };
  }

  if (issues.invalidFormat.length > 0) {
    return {
      reasonCode: 'ENV_INVALID_FORMAT',
      varNames: issues.invalidFormat,
    };
  }

  return null;
}
