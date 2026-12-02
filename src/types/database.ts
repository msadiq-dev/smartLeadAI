export type BusinessType =
  | 'real_estate'
  | 'property_developer'
  | 'rental_agency'
  | 'service_business'
  | 'other';

export type SupportedLanguage = 'en' | 'ur' | 'roman_ur';
export type TenantRole = 'owner' | 'admin' | 'staff';
export type TenantStatus = 'active' | 'suspended' | 'deleted';
export type MemberStatus = 'active' | 'invited' | 'disabled';
export type StandardPlanCode = 'free' | 'starter' | 'pro' | 'business';
export type PlanCode = StandardPlanCode | (string & {});
export type BillingInterval = 'month' | 'year' | 'custom';
export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'manual_pending'
  | 'paused';
export type SubscriptionProvider = 'internal' | 'manual' | 'gateway' | (string & {});

export interface CanonicalPlanLimits {
  leads_per_month?: number;
  ai_calls_per_month?: number;
  emails_per_month?: number;
  seats?: number;
}

export interface CanonicalPlanFeatures {
  csv_export?: boolean;
  ai_qualification?: boolean;
  auto_send?: boolean;
  followups?: boolean;
  digest?: boolean;
  [key: string]: boolean | undefined;
}

export interface WorkspaceSummary {
  tenantId: string;
  name: string;
  slug: string;
  status: TenantStatus;
  businessType: BusinessType;
  website: string | null;
  timezone: string;
  supportEmail: string | null;
  role: TenantRole;
  planName: string;
  planCode: PlanCode;
  subscriptionStatus: SubscriptionStatus;
  currentPeriodEnd?: string | null;
  autoSendEnabled: boolean;
  aiEnabled: boolean;
  publicKey: string | null;
}

export type LeadStatus =
  | 'new'
  | 'ai_qualified'
  | 'contacted'
  | 'follow_up_due'
  | 'converted'
  | 'closed_lost'
  | 'unsubscribed';

export type LeadPriority = 'low' | 'medium' | 'high' | 'urgent';
export type LeadSource = 'web_form' | 'manual';

export interface LeadMetadata {
  over_quota?: boolean;
  possible_duplicate?: boolean;
  daily_cap_exceeded?: boolean;
  utm?: Record<string, string>;
  [key: string]: unknown;
}

export type ContactChannel = 'whatsapp' | 'email' | 'copy' | 'call' | 'other';

export type AiStatus = 'none' | 'completed' | 'limit_reached' | 'disabled';

export interface ProfileRecord {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlatformAdminRecord {
  user_id: string;
  created_at: string;
}

export interface PlanRecord {
  id: string;
  code: PlanCode;
  name: string;
  price: number;
  currency: string;
  billing_interval: BillingInterval;
  limits_json: CanonicalPlanLimits;
  features_json: CanonicalPlanFeatures;
  active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface TenantRecord {
  id: string;
  name: string;
  slug: string;
  business_type: string | null;
  website: string | null;
  timezone: string;
  support_email: string | null;
  owner_user_id: string;
  status: TenantStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface TenantMemberRecord {
  id: string;
  tenant_id: string;
  user_id: string;
  role: TenantRole;
  status: MemberStatus;
  invited_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadFormRecord {
  id: string;
  tenant_id: string;
  name: string;
  public_key: string;
  active: boolean;
  allowed_origins: string[];
  success_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionRecord {
  id: string;
  tenant_id: string;
  plan_id: string;
  provider: SubscriptionProvider;
  provider_customer_id: string | null;
  provider_subscription_id: string | null;
  status: SubscriptionStatus;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  grace_until: string | null;
  manual_reference: string | null;
  created_at: string;
  updated_at: string;
}

export interface AutomationSettingsRecord {
  tenant_id: string;
  ai_enabled: boolean;
  auto_send_enabled: boolean;
  followup_enabled: boolean;
  delay_hours: number;
  max_followups: number;
  sender_name: string | null;
  sender_email: string | null;
  reply_to_email: string | null;
  notify_email: string | null;
  digest_enabled: boolean;
  auto_send_tested_at: string | null;
  config_version: number;
  updated_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_user_id: string | null;
  tenant_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface RequestRateLimitRecord {
  key: string;
  window_start: string;
  hits: number;
}

export interface UsageMonthlyRecord {
  id: string;
  tenant_id: string;
  period_start: string;
  leads_count: number;
  ai_calls: number;
  emails_sent: number;
  updated_at: string;
}

export interface LeadRecord {
  id: string;
  tenant_id: string;
  form_id: string | null;
  name: string;
  email: string;
  phone: string | null;
  inquiry: string;
  source: LeadSource;
  status: LeadStatus;
  priority: LeadPriority | null;
  assigned_to: string | null;
  consent_at: string | null;
  consent_text: string | null;
  unsubscribed_at: string | null;
  replied_at: string | null;
  last_contacted_at: string | null;
  closed_at: string | null;
  archived_at: string | null;
  followup_count: number;
  metadata: LeadMetadata;
  ip_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadNoteRecord {
  id: string;
  tenant_id: string;
  lead_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  updated_at: string;
}

export type PaymentEventStatus = 'received' | 'processed' | 'ignored' | 'failed';

export interface PaymentEventRecord {
  id: string;
  provider: SubscriptionProvider;
  provider_event_id: string;
  event_type: string;
  tenant_id: string | null;
  payload: Record<string, unknown>;
  status: PaymentEventStatus;
  error: string | null;
  received_at: string;
  processed_at: string | null;
}

export interface ManualBankInstructions {
  configured: boolean;
  bankName: string | null;
  accountTitle: string | null;
  accountNumber: string | null;
  iban: string | null;
  instructions: string | null;
}

export type SuppressionReason = 'unsubscribed' | 'bounced' | 'complained' | 'manual';

export interface SuppressionListRecord {
  id: string;
  tenant_id: string;
  email: string;
  reason: SuppressionReason;
  created_at: string;
}

export type JobEventType = 'lead_created' | 'send_reply' | 'followup';

export type AutomationJobStatus =
  | 'pending'
  | 'processing'
  | 'succeeded'
  | 'failed'
  | 'dead_letter'
  | 'cancelled';

export interface AutomationJobRecord {
  id: string;
  tenant_id: string;
  lead_id: string;
  event_type: JobEventType;
  status: AutomationJobStatus;
  run_after: string;
  idempotency_key: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  payload: Record<string, unknown>;
  dispatched_at: string | null;
  locked_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type LogStatus = 'success' | 'failed' | 'skipped';

export interface AutomationLogRecord {
  id: string;
  tenant_id: string;
  lead_id: string | null;
  job_id: string | null;
  workflow: string;
  action: string;
  status: LogStatus;
  safe_metadata: Record<string, unknown>;
  correlation_id: string | null;
  created_at: string;
}

export type EmailKind = 'reply' | 'followup' | 'test' | 'digest' | 'notification';
export type EmailMessageStatus =
  | 'queued'
  | 'sent'
  | 'failed'
  | 'delivered'
  | 'bounced'
  | 'complained';

export interface EmailMessageRecord {
  id: string;
  tenant_id: string;
  lead_id: string | null;
  kind: EmailKind;
  to_email: string;
  from_email: string;
  subject: string;
  body_text: string;
  provider: string;
  provider_message_id: string | null;
  status: EmailMessageStatus;
  idempotency_key: string;
  analysis_id: string | null;
  sent_by: 'automation' | 'user';
  sent_by_user: string | null;
  error: string | null;
  created_at: string;
  sent_at: string | null;
}

export interface EmailEventRecord {
  id: string;
  tenant_id: string;
  lead_id: string | null;
  email_message_id: string | null;
  provider_message_id: string | null;
  provider_event_id: string | null;
  event_type: string;
  occurred_at: string;
}

export interface TimelineEntry {
  id: string;
  lead_id: string;
  source: 'note' | 'log' | 'email';
  action: string;
  body: string | null;
  status?: string | null;
  metadata: Record<string, unknown>;
  actor_user_id: string | null;
  actor_display_name?: string;
  created_at: string;
}

export interface PilotMetricsSnapshot {
  medianFirstContactMinutes: number | null;
  uncontactedAfter24hCount: number;
  openedRepliesTotal: number;
  openedRepliesEdited: number;
  openedRepliesAsDrafted: number;
}

export interface TenantMemberOption {
  userId: string;
  displayName: string;
  role: TenantRole;
}

export interface PublicFormSettings {
  id: string;
  publicKey: string;
  name: string;
  active: boolean;
  allowedOrigins: string[];
  successMessage: string | null;
  createdAt: string;
}

export type KnowledgeCategory = 'faq' | 'service' | 'property_info' | 'policy';

export interface BusinessKnowledgeRecord {
  id: string;
  tenant_id: string;
  category: KnowledgeCategory | (string & {});
  question: string;
  answer: string;
  approved: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type LeadAiIntent =
  | 'property_inquiry'
  | 'pricing_question'
  | 'booking_request'
  | 'support'
  | 'complaint'
  | 'partnership'
  | 'spam'
  | 'other';

export type LeadAiPriority = LeadPriority;
export type LeadAiDetectedLanguage = SupportedLanguage | 'unknown';

export interface LeadAiAnalysisRecord {
  id: string;
  tenant_id: string;
  lead_id: string;
  summary: string;
  intent: LeadAiIntent;
  priority: LeadPriority;
  suggested_reply: string | null;
  confidence: number;
  requires_review: boolean;
  review_reasons: string[];
  missing_information: string[];
  model: string;
  prompt_version: string;
  config_version: number | null;
  edited_by: string | null;
  edited_at: string | null;
  created_at: string;
}

export interface LeadAiAnalysisView extends LeadAiAnalysisRecord {
  detected_language: LeadAiDetectedLanguage;
  reply_language: SupportedLanguage;
}
