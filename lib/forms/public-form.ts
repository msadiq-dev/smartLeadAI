import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';

// Looks up ONLY the public-safe business name for an active public form.
// Never exposes tenant_id, slug, emails, or other internal tenant fields.
export async function lookupPublicFormBusinessName(
  formId: string
): Promise<{ businessName: string } | null> {
  const cleanId = formId.trim();
  if (!cleanId || cleanId.length > 128) {
    return null;
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return null;
  }

  const admin = createAdminClient();
  const { data: formRow, error: formError } = await admin
    .from('public_forms')
    .select('tenant_id, active')
    .eq('public_form_id', cleanId)
    .eq('active', true)
    .maybeSingle();

  if (formError || !formRow) {
    return null;
  }

  const { data: tenantRow, error: tenantError } = await admin
    .from('tenants')
    .select('name')
    .eq('id', formRow.tenant_id)
    .maybeSingle();

  if (tenantError || !tenantRow?.name) {
    return null;
  }

  return { businessName: tenantRow.name };
}

// Fetches allowed CORS origins for an active public form without returning tenant internals.
export async function lookupPublicFormAllowedOrigins(
  formId: string
): Promise<string[] | null> {
  const cleanId = formId.trim();
  if (!cleanId || cleanId.length > 128) {
    return null;
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return null;
  }

  const admin = createAdminClient();
  const { data: formRow, error } = await admin
    .from('public_forms')
    .select('allowed_origins, active')
    .eq('public_form_id', cleanId)
    .eq('active', true)
    .maybeSingle();

  if (error || !formRow) {
    return null;
  }

  return Array.isArray(formRow.allowed_origins) ? formRow.allowed_origins : [];
}
