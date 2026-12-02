import { createAdminClient } from '@/lib/supabase/admin';
import {
  getMissingPublicEnvVars,
  getPublicTurnstileSiteKey,
  isProductionRuntime,
  isPublicEnvConfigured,
} from '@/lib/env';
import { getMissingServiceRoleEnvVars, isServiceRoleConfigured } from '@/lib/env.server';
import { logServerEvent } from '@/lib/observability/logger';
import { PublicInquiryForm } from '@/components/public-form/public-inquiry-form';

export const dynamic = 'force-dynamic';

interface PublicFormPageData {
  publicKey: string;
  formName: string;
  businessName: string;
  successMessage: string | null;
}

async function loadPublicForm(publicKey: string): Promise<PublicFormPageData | null> {
  if (!isPublicEnvConfigured() || !isServiceRoleConfigured()) {
    if (isProductionRuntime()) {
      const missingVars = [
        ...getMissingPublicEnvVars(),
        ...getMissingServiceRoleEnvVars(),
      ];
      logServerEvent('error', 'env.setup.missing_in_production', {
        scope: 'public_form',
        missingVars,
      });
    }
    return null;
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('lead_forms')
    .select('public_key, name, active, success_message, tenants!inner(name, status)')
    .eq('public_key', publicKey)
    .maybeSingle();

  if (error || !data || !data.active) {
    return null;
  }

  const tenantJoin = Array.isArray(data.tenants) ? data.tenants[0] : data.tenants;
  const tenantObj = tenantJoin as { name?: string; status?: string } | null;
  if (!tenantObj || tenantObj.status !== 'active') {
    return null;
  }

  return {
    publicKey: data.public_key as string,
    formName: data.name as string,
    businessName: tenantObj.name ?? 'Inquiry Form',
    successMessage: (data.success_message as string | null) ?? null,
  };
}

export default async function HostedPublicFormPage({
  params,
}: {
  params: Promise<{ publicKey: string }>;
}) {
  const { publicKey } = await params;
  const form = await loadPublicForm(publicKey);

  if (!form) {
    return (
      <div className="py-6 text-center">
        <h1 className="text-xl font-bold text-slate-900">Form unavailable</h1>
        <p className="mt-2 text-sm text-slate-600">
          This inquiry form is unavailable or no longer accepting submissions.
        </p>
      </div>
    );
  }

  const turnstileSiteKey = getPublicTurnstileSiteKey();

  return (
    <div>
      <p className="wrap-anywhere text-xs font-medium text-slate-500">{form.formName}</p>
      <h1 className="mt-1 wrap-anywhere text-2xl font-bold tracking-tight text-slate-900">
        Contact {form.businessName}
      </h1>
      <p className="mt-1.5 text-sm text-slate-600">
        Send your inquiry below and our team will get back to you.
      </p>

      <div className="mt-6">
        <PublicInquiryForm
          publicKey={form.publicKey}
          businessName={form.businessName}
          turnstileSiteKey={turnstileSiteKey}
          successMessage={form.successMessage}
        />
      </div>
    </div>
  );
}
