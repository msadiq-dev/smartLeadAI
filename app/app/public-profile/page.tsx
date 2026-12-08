import type { Metadata } from 'next';
import {
  PublicProfileEditor,
  type PublicProfileEditorValues,
} from '@/components/app/public-profile/PublicProfileEditor';
import { createClient } from '@/lib/supabase/server';
import { requireCurrentTenant } from '@/lib/tenant';
import { normalizeAgencySlug } from '@/lib/validation/public-profile';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Public Profile',
};

export default async function PublicProfilePage() {
  const membership = await requireCurrentTenant();
  const isOwner = membership.role === 'owner';
  const supabase = await createClient();

  const [profileRes, formRes] = await Promise.all([
    supabase
      .from('public_profiles')
      .select(
        'slug, headline, description, city, areas_served, public_phone, website_url, published'
      )
      .eq('tenant_id', membership.tenant.id)
      .maybeSingle(),
    supabase
      .from('public_forms')
      .select('public_form_id')
      .eq('tenant_id', membership.tenant.id)
      .eq('active', true)
      .limit(1)
      .maybeSingle(),
  ]);

  const row = profileRes.data;
  const initialValues: PublicProfileEditorValues = {
    slug: row?.slug ?? normalizeAgencySlug(membership.tenant.slug),
    headline: row?.headline ?? '',
    description: row?.description ?? '',
    city: row?.city ?? '',
    areas_served: Array.isArray(row?.areas_served) ? row.areas_served : [],
    public_phone: row?.public_phone ?? '',
    website_url: row?.website_url ?? '',
    published: row?.published ?? false,
  };

  return (
    <section aria-labelledby="public-profile-heading" className="space-y-5">
      <div>
        <h1
          id="public-profile-heading"
          className="text-2xl font-semibold tracking-tight text-slate-900"
        >
          Public Agency Profile
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Optionally list {membership.tenant.name} in the public SmartLead AI
          agency directory with an embedded inquiry form.
        </p>
      </div>

      <PublicProfileEditor
        agencyName={membership.tenant.name}
        initialValues={initialValues}
        hasActivePublicForm={Boolean(formRes.data?.public_form_id)}
        isOwner={isOwner}
      />
    </section>
  );
}
