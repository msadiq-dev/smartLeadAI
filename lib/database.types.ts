// Starter Supabase Database types matching the SmartLead AI SQL Pack.
// Overwrite this file with your live schema types by running:
//   npx supabase gen types typescript --project-id <YOUR_PROJECT_REF> --schema public > lib/database.types.ts
// or `npm run types` after linking your project.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type TableDef<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: TableDef<{
        id: string;
        display_name: string | null;
        is_super_admin: boolean;
        created_at: string;
        updated_at: string;
      }>;
      plans: TableDef<{
        id: string;
        name: string;
        code?: string;
        slug?: string;
        price_minor?: number;
        price_minor_units?: number;
        currency: string;
        limits: Json;
        active: boolean;
        created_at: string;
      }>;
      tenants: TableDef<{
        id: string;
        name: string;
        slug: string;
        business_type: string;
        timezone: string;
        default_language: string;
        owner_user_id: string;
        website_url: string | null;
        support_email: string | null;
        created_at: string;
      }>;
      tenant_members: TableDef<{
        id: string;
        tenant_id: string;
        user_id: string;
        role: string;
        status: string;
        created_at: string;
      }>;
      subscriptions: {
        Row: {
          id: string;
          tenant_id: string;
          plan_id: string;
          provider: string;
          status: string;
          current_period_start: string | null;
          current_period_end: string | null;
          created_at: string;
        };
        Insert: Partial<{
          id: string;
          tenant_id: string;
          plan_id: string;
          provider: string;
          status: string;
          current_period_start: string | null;
          current_period_end: string | null;
          created_at: string;
        }>;
        Update: Partial<{
          id: string;
          tenant_id: string;
          plan_id: string;
          provider: string;
          status: string;
          current_period_start: string | null;
          current_period_end: string | null;
          created_at: string;
        }>;
        Relationships: [
          {
            foreignKeyName: 'subscriptions_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['id'];
          },
        ];
      };
      public_forms: TableDef<{
        id: string;
        tenant_id: string;
        public_form_id: string;
        active: boolean;
        allowed_origins: string[] | null;
        created_at: string;
      }>;
      public_profiles: TableDef<{
        id: string;
        tenant_id: string;
        slug: string;
        headline: string | null;
        description: string | null;
        city: string | null;
        areas_served: string[] | null;
        public_phone: string | null;
        website_url: string | null;
        published: boolean;
        updated_at: string;
      }>;
      leads: TableDef<{
        id: string;
        tenant_id: string;
        name: string;
        email: string | null;
        phone: string | null;
        inquiry: string | null;
        source: string;
        source_detail: string | null;
        status: string;
        priority: string | null;
        assigned_to: string | null;
        language: string | null;
        consent_at: string | null;
        consent_basis: string | null;
        dedupe_key: string | null;
        possible_duplicate_of: string | null;
        archived_at: string | null;
        created_at: string;
      }>;
      lead_events: TableDef<{
        id: string;
        tenant_id: string;
        lead_id: string;
        event_type: string;
        payload: Json | null;
        actor_user_id: string | null;
        created_at: string;
      }>;
      business_knowledge: TableDef<{
        id: string;
        tenant_id: string;
        category: string;
        question: string;
        answer: string;
        language: string;
        approved: boolean;
        created_at: string;
      }>;
      lead_ai_analyses: TableDef<{
        id: string;
        tenant_id: string;
        lead_id: string;
        summary: string;
        intent: string;
        priority: string;
        suggested_reply: string;
        confidence: number;
        requires_review: boolean;
        detected_language: string;
        reply_language: string;
        model: string;
        prompt_version: string;
        tokens: number | null;
        created_at: string;
      }>;
      automation_settings: TableDef<{
        tenant_id: string;
        ai_enabled: boolean;
        auto_send_enabled: boolean;
        followup_enabled: boolean;
        delay_hours: number;
        updated_at: string;
      }>;
      automation_jobs: TableDef<{
        id: string;
        tenant_id: string;
        lead_id: string | null;
        job_type: string;
        run_after: string;
        status: string;
        attempts: number;
        last_error: string | null;
        idempotency_key: string;
        created_at: string;
      }>;
      email_logs: TableDef<{
        id: string;
        tenant_id: string;
        lead_id: string | null;
        to_email: string;
        subject: string;
        ai_draft: string | null;
        sent_body: string | null;
        status: string;
        provider_message_id: string | null;
        error_text: string | null;
        idempotency_key: string;
        created_at: string;
      }>;
      email_suppressions: TableDef<{
        id: string;
        tenant_id: string;
        email: string;
        reason: string;
        created_at: string;
      }>;
      import_jobs: TableDef<{
        id: string;
        tenant_id: string;
        file_name: string;
        total_rows: number;
        imported: number;
        skipped: number;
        error_report: Json | null;
        status: string;
        created_at: string;
      }>;
      usage_monthly: TableDef<{
        id: string;
        tenant_id: string;
        period_start: string;
        leads_count: number;
        ai_calls: number;
        emails_sent: number;
        estimated_cost_minor_units: number;
      }>;
      audit_logs: TableDef<{
        id: string;
        tenant_id: string | null;
        actor_user_id: string | null;
        action: string;
        details: Json | null;
        created_at: string;
      }>;
      rate_limits: TableDef<{
        key: string;
        count: number;
        window_start: string;
      }>;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      create_workspace: {
        Args: {
          p_name: string;
          p_slug: string;
          p_business_type?: string;
          p_timezone?: string;
          p_default_language?: string;
          p_support_email?: string;
        };
        Returns: string;
      };
      consume_quota: {
        Args: {
          p_tenant_id: string;
          p_metric: string;
          p_amount?: number;
        };
        Returns: boolean;
      };
      ingest_lead: {
        Args: {
          p_public_form_id: string;
          p_name: string;
          p_email?: string | null;
          p_phone?: string | null;
          p_inquiry?: string | null;
          p_source?: string;
          p_source_detail?: string | null;
          p_consent_basis?: string | null;
          p_language?: string | null;
        };
        Returns: Json;
      };
      claim_due_jobs: {
        Args: {
          p_limit?: number;
        };
        Returns: Array<{
          id: string;
          tenant_id: string;
          lead_id: string | null;
          job_type: string;
          run_after: string;
          status: string;
          attempts: number;
          last_error: string | null;
          idempotency_key: string;
          created_at: string;
        }>;
      };
      finish_job: {
        Args: {
          p_job: string;
          p_ok: boolean;
          p_error?: string | null;
        };
        Returns: undefined;
      };
      hit_rate_limit: {
        Args: {
          p_key: string;
          p_max: number;
          p_window_seconds: number;
        };
        Returns: boolean;
      };
      dashboard_stats: {
        Args: {
          p_tenant: string;
        };
        Returns: Json;
      };
      activate_plan: {
        Args:
          | {
              p_tenant: string;
              p_plan_code: string;
              p_days?: number;
            }
          | {
              p_tenant_id: string;
              p_plan_code: string;
              p_days?: number;
            };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
